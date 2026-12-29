-- Módulo: finanças (salários, gastos, cartões e o resumo do mês).

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  -- Mudar uma conta mensal encerra a versão antiga e cria outra na mesma série.
  -- Assim os meses anteriores não mudam.
  series_id uuid not null,
  kind text not null check (kind in ('income', 'expense', 'card')),
  owner_id uuid not null references public.profiles on delete cascade,
  -- Preenchido = dividido no grupo. Vazio = só da pessoa.
  group_id uuid references public.groups on delete cascade,
  name text not null,
  -- Vazio no cartão: a fatura muda todo mês e fica em series_months.
  amount_cents bigint check (amount_cents between 1 and 100000000000),
  category text,
  due_day smallint not null check (due_day between 1 and 31),
  recurring boolean not null,
  start_month date not null check (extract(day from start_month) = 1),
  end_month date check (end_month >= start_month and extract(day from end_month) = 1),
  created_at timestamptz not null default now(),
  check ((kind = 'card') = (amount_cents is null)),
  check (kind <> 'card' or recurring),
  check (kind <> 'income' or group_id is null),
  check ((kind = 'expense') = (category is not null)),
  check (recurring or end_month = start_month)
);
create index entries_owner on public.entries (owner_id, start_month);
create index entries_group on public.entries (group_id, start_month) where group_id is not null;
create index entries_series on public.entries (series_id);

create table public.entry_shares (
  entry_id uuid not null references public.entries on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  basis_points int not null check (basis_points between 1 and 10000),
  primary key (entry_id, user_id)
);
create index entry_shares_user on public.entry_shares (user_id);

-- O que muda a cada mês: valor da fatura e pagamento.
create table public.series_months (
  series_id uuid not null,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint check (amount_cents between 0 and 100000000000),
  paid_at timestamptz,
  paid_by uuid references public.profiles on delete set null,
  primary key (series_id, month)
);

create function app.clean_series() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.series_months s
  where s.series_id = old.series_id
    and not exists (select 1 from public.entries e where e.series_id = old.series_id);
  return null;
end $$;
create trigger clean_series after delete on public.entries
for each row execute function app.clean_series();

---------------------------------------------------------------------
-- Auxiliares
---------------------------------------------------------------------

create function app.can_view_entry(p_owner uuid, p_group uuid) returns boolean
language sql stable set search_path = ''
as $$
  select case when p_group is null then app.can_view_user(p_owner) else app.is_member(p_group) end
$$;

create function app.can_edit_entry(p_owner uuid, p_group uuid) returns boolean
language sql stable set search_path = ''
as $$
  select case when p_group is null then app.can_edit_user(p_owner) else app.is_member(p_group) end
$$;

create function app.is_active(p_start date, p_end date, p_month date) returns boolean
language sql immutable set search_path = ''
as $$ select p_start <= p_month and (p_end is null or p_end >= p_month) $$;

-- Parte de cada pessoa em centavos. A soma sempre fecha com o total:
-- arredonda para baixo e dá a diferença a quem cadastrou (ou à maior parte).
create function app.split(p_entry uuid, p_amount bigint)
returns table (user_id uuid, basis_points int, cents bigint)
language sql stable security definer set search_path = ''
as $$
  with parts as (
    select s.user_id, s.basis_points, p_amount * s.basis_points / 10000 as base,
           row_number() over (order by s.user_id <> e.owner_id, s.basis_points desc, s.user_id) as n
    from public.entry_shares s join public.entries e on e.id = s.entry_id
    where s.entry_id = p_entry
  )
  select p.user_id, p.basis_points,
         p.base + case when p.n = 1 then p_amount - sum(p.base) over () else 0 end::bigint
  from parts p
  union all
  select e.owner_id, 10000, p_amount from public.entries e
  where e.id = p_entry and e.group_id is null
$$;

create function app.write_shares(p_entry uuid, p_group uuid, p_shares jsonb)
returns void language plpgsql set search_path = ''
as $$
begin
  delete from public.entry_shares where entry_id = p_entry;
  if p_group is null then return; end if;
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' then
    raise exception 'Escolha como dividir o gasto.';
  end if;
  insert into public.entry_shares (entry_id, user_id, basis_points)
  select p_entry, s.user_id, s.basis_points
  from jsonb_to_recordset(p_shares) as s(user_id uuid, basis_points int)
  where s.basis_points <> 0;
  if (select coalesce(sum(basis_points), 0) from public.entry_shares where entry_id = p_entry) <> 10000 then
    raise exception 'A divisão precisa somar 100%%.';
  end if;
  if exists (
    select 1 from public.entry_shares s
    where s.entry_id = p_entry and not exists (
      select 1 from public.group_members m where m.group_id = p_group and m.user_id = s.user_id)
  ) then
    raise exception 'A divisão tem alguém que não está no grupo.';
  end if;
end $$;

---------------------------------------------------------------------
-- Escrita
---------------------------------------------------------------------

-- Cria ou altera um lançamento. Em conta mensal, a mudança vale de p_month em diante.
-- p_entry: { id?, kind, owner_id, group_id?, name, amount_cents?, category?,
--            due_day, recurring, shares?: [{user_id, basis_points}] }
create function public.save_entry(p_entry jsonb, p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app.require_login();
  v_month date := app.month_of(p_month);
  v_old public.entries;
  v_new public.entries;
begin
  if v_month is null then raise exception 'Informe o mês.'; end if;
  if nullif(p_entry ->> 'id', '') is not null then
    select * into v_old from public.entries where id = (p_entry ->> 'id')::uuid for update;
    if not found or not app.can_edit_entry(v_old.owner_id, v_old.group_id) then
      raise exception 'Lançamento não encontrado.' using errcode = '42501';
    end if;
    if v_old.kind <> p_entry ->> 'kind' then
      raise exception 'Não dá para mudar o tipo do lançamento.';
    end if;
    if v_old.recurring and not app.is_active(v_old.start_month, v_old.end_month, v_month) then
      raise exception 'Esta conta não existe no mês escolhido.';
    end if;
  end if;

  v_new.kind := p_entry ->> 'kind';
  v_new.group_id := nullif(p_entry ->> 'group_id', '')::uuid;
  v_new.owner_id := case
    when v_new.group_id is not null then coalesce(v_old.owner_id, v_me)
    else coalesce(nullif(p_entry ->> 'owner_id', '')::uuid, v_me) end;
  v_new.name := app.valid_name(p_entry ->> 'name', 60);
  v_new.amount_cents := case when v_new.kind = 'card' then null else (p_entry ->> 'amount_cents')::bigint end;
  v_new.category := case when v_new.kind = 'expense'
    then coalesce(nullif(btrim(p_entry ->> 'category'), ''), 'Outros') end;
  v_new.due_day := (p_entry ->> 'due_day')::smallint;
  v_new.recurring := v_new.kind = 'card' or coalesce((p_entry ->> 'recurring')::boolean, true);

  if not app.can_edit_entry(v_new.owner_id, v_new.group_id) then
    raise exception 'Você não pode lançar gastos para esta pessoa ou grupo.' using errcode = '42501';
  end if;
  if v_new.kind <> 'card' and coalesce(v_new.amount_cents, 0) <= 0 then
    raise exception 'Informe um valor maior que zero.';
  end if;
  if v_new.kind = 'income' and v_new.group_id is not null then
    raise exception 'Salário é sempre de uma pessoa.';
  end if;

  if v_old.id is not null and v_old.recurring and v_old.start_month < v_month then
    -- Conta mensal mudando no meio do caminho: preserva o passado.
    update public.entries set end_month = (v_month - interval '1 month')::date where id = v_old.id;
    v_new.id := gen_random_uuid();
    v_new.series_id := v_old.series_id;
  else
    v_new.id := coalesce(v_old.id, gen_random_uuid());
    v_new.series_id := coalesce(v_old.series_id, v_new.id);
  end if;

  v_new.start_month := v_month;
  v_new.end_month := case
    when not v_new.recurring then v_month
    when v_old.recurring then v_old.end_month end;

  if v_old.id is not null and v_old.recurring and not v_new.recurring then
    delete from public.entries where series_id = v_old.series_id and start_month > v_month;
    delete from public.series_months where series_id = v_old.series_id and month > v_month;
  elsif v_old.id is not null and not v_old.recurring and v_old.start_month <> v_month then
    -- Gasto avulso que mudou de mês leva junto a marca de pago.
    update public.series_months set month = v_month where series_id = v_old.series_id;
  end if;

  insert into public.entries as e (id, series_id, kind, owner_id, group_id, name, amount_cents,
    category, due_day, recurring, start_month, end_month)
  values (v_new.id, v_new.series_id, v_new.kind, v_new.owner_id, v_new.group_id, v_new.name,
    v_new.amount_cents, v_new.category, v_new.due_day, v_new.recurring, v_new.start_month, v_new.end_month)
  on conflict (id) do update set
    owner_id = excluded.owner_id, group_id = excluded.group_id, name = excluded.name,
    amount_cents = excluded.amount_cents, category = excluded.category, due_day = excluded.due_day,
    recurring = excluded.recurring, start_month = excluded.start_month, end_month = excluded.end_month;

  perform app.write_shares(v_new.id, v_new.group_id, p_entry -> 'shares');
  return v_new.id;
end $$;

-- Apaga um gasto avulso, ou encerra uma conta mensal de p_month em diante.
create function public.stop_entry(p_id uuid, p_month date) returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.entries; v_month date := app.month_of(p_month);
begin
  select * into v from public.entries where id = p_id for update;
  if not found or not app.can_edit_entry(v.owner_id, v.group_id) then
    raise exception 'Lançamento não encontrado.' using errcode = '42501';
  end if;
  if not v.recurring then
    delete from public.entries where id = p_id;
    return;
  end if;
  if not app.is_active(v.start_month, v.end_month, v_month) then
    raise exception 'Esta conta não existe no mês escolhido.';
  end if;
  delete from public.series_months where series_id = v.series_id and month >= v_month;
  delete from public.entries where series_id = v.series_id and start_month >= v_month;
  update public.entries set end_month = (v_month - interval '1 month')::date
  where id = p_id;
end $$;

create function app.require_series(p_series uuid, p_month date, p_kinds text[]) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.entries e
    where e.series_id = p_series and e.kind = any (p_kinds)
      and app.is_active(e.start_month, e.end_month, p_month)
      and app.can_edit_entry(e.owner_id, e.group_id)
  ) then
    raise exception 'Lançamento não encontrado.' using errcode = '42501';
  end if;
end $$;

-- Lança a fatura do mês. Valor vazio volta para "falta lançar".
create function public.set_card_bill(p_series uuid, p_month date, p_amount bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_series(p_series, app.month_of(p_month), array['card']);
  if p_amount < 0 then raise exception 'A fatura não pode ser negativa.'; end if;
  insert into public.series_months (series_id, month, amount_cents)
  values (p_series, app.month_of(p_month), p_amount)
  on conflict (series_id, month) do update set amount_cents = excluded.amount_cents;
end $$;

create function public.set_paid(p_series uuid, p_month date, p_paid boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_series(p_series, app.month_of(p_month), array['expense', 'card']);
  insert into public.series_months (series_id, month, paid_at, paid_by)
  values (p_series, app.month_of(p_month),
          case when p_paid then now() end, case when p_paid then auth.uid() end)
  on conflict (series_id, month) do update
    set paid_at = excluded.paid_at, paid_by = excluded.paid_by;
end $$;

---------------------------------------------------------------------
-- Resumo do mês
---------------------------------------------------------------------

-- p_group vazio: só eu, com minha parte em todos os grupos.
-- p_group preenchido: gastos do grupo mais as finanças pessoais de quem as mostra.
-- Gastos divididos em outros grupos entram só como total, sem detalhes.
create function public.month_overview(p_group uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := app.require_login();
  v_month date := app.month_of(p_month);
begin
  if p_group is not null then perform app.require_member(p_group); end if;
  return (
    with people as (
      select v_me as id, true as visible, true as editable, true as active
      where p_group is null
      union all
      select m.user_id, m.user_id = v_me or m.sharing <> 'none',
             m.user_id = v_me or m.sharing = 'edit', true
      from public.group_members m where m.group_id = p_group
    ),
    active as (
      select e.*, coalesce(e.amount_cents, sm.amount_cents) as value, sm.paid_at, sm.paid_by
      from public.entries e
      left join public.series_months sm on sm.series_id = e.series_id and sm.month = v_month
      where app.is_active(e.start_month, e.end_month, v_month)
    ),
    listed as (
      select a.* from active a
      where case
        when p_group is not null then
          a.group_id = p_group
          or (a.group_id is null and a.owner_id in (select id from people where visible))
        else
          (a.group_id is null and a.owner_id = v_me)
          or (app.is_member(a.group_id) and exists (
                select 1 from public.entry_shares s where s.entry_id = a.id and s.user_id = v_me))
      end
    ),
    everyone as (
      select * from people
      union all
      -- Quem saiu do grupo, mas ainda aparece em alguma divisão.
      select distinct s.user_id, false, false, false
      from listed l join public.entry_shares s on s.entry_id = l.id
      where s.user_id not in (select id from people)
    ),
    others as (
      select p.id, coalesce(sum(x.cents), 0) as cents, bool_or(a.value is null) as missing
      from people p
      join public.entry_shares s on s.user_id = p.id
      join active a on a.id = s.entry_id and a.group_id <> p_group
      join public.group_members gm on gm.group_id = a.group_id and gm.user_id = p.id
      left join lateral app.split(a.id, a.value) x on x.user_id = p.id
      where p_group is not null and p.visible
      group by p.id
    )
    select jsonb_build_object(
      'month', v_month,
      'people', (
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'name', pr.name, 'me', e.id = v_me,
          'visible', e.visible, 'editable', e.editable, 'active', e.active,
          'other_groups_cents', coalesce(o.cents, 0),
          'other_groups_missing', coalesce(o.missing, false))
          order by e.id <> v_me, not e.active, pr.name)
        from everyone e join public.profiles pr on pr.id = e.id
        left join others o on o.id = e.id),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'series_id', l.series_id, 'kind', l.kind, 'name', l.name,
          'category', l.category, 'owner_id', l.owner_id, 'group_id', l.group_id,
          'recurring', l.recurring, 'due_day', l.due_day,
          'due_date', app.due_date(v_month, l.due_day),
          'amount_cents', l.value,
          'paid_at', l.paid_at,
          'paid_by', (select name from public.profiles where id = l.paid_by),
          'editable', app.can_edit_entry(l.owner_id, l.group_id),
          'shares', (select jsonb_agg(jsonb_build_object(
              'user_id', s.user_id, 'basis_points', s.basis_points, 'cents', s.cents))
            from app.split(l.id, l.value) s))
          order by app.due_date(v_month, l.due_day), l.created_at)
        from listed l), '[]')));
end $$;

---------------------------------------------------------------------
-- Categorias
---------------------------------------------------------------------

create function app.require_category_scope(p_group uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if p_group is null then perform app.require_login(); else perform app.require_member(p_group); end if;
end $$;

create function public.list_categories(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.require_category_scope(p_group);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'fixed', fixed)
                                    order by fixed, lower(name)), '[]')
          from public.categories
          where case when p_group is null then owner_id = auth.uid() else group_id = p_group end);
end $$;

create function public.add_category(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_category_scope(p_group);
  insert into public.categories (group_id, owner_id, name)
  values (p_group, case when p_group is null then auth.uid() end, app.valid_name(p_name, 30));
exception when unique_violation then
  raise exception 'Já existe uma categoria com esse nome.';
end $$;

-- Troca o nome da categoria nos gastos que ela alcança e que a pessoa pode editar.
create function app.recategorize(p_category public.categories, p_to text) returns void
language sql security definer set search_path = ''
as $$
  update public.entries e set category = p_to
  where lower(e.category) = lower(p_category.name)
    and case when p_category.group_id is null
      then e.group_id is null and e.owner_id = p_category.owner_id
      else e.group_id = p_category.group_id
        or (e.group_id is null and app.can_edit_user(e.owner_id) and exists (
              select 1 from public.group_members m
              where m.group_id = p_category.group_id and m.user_id = e.owner_id
                and (m.user_id = auth.uid() or m.sharing = 'edit')))
    end
$$;

-- p_name vazio apaga a categoria e manda os gastos para "Outros".
create function public.change_category(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.categories;
begin
  select * into v from public.categories
  where id = p_id and (owner_id = auth.uid() or app.is_member(group_id)) for update;
  if not found then raise exception 'Categoria não encontrada.'; end if;
  if v.fixed then raise exception 'A categoria Outros é fixa.'; end if;
  if p_name is null then
    perform app.recategorize(v, 'Outros');
    delete from public.categories where id = p_id;
  else
    perform app.recategorize(v, app.valid_name(p_name, 30));
    update public.categories set name = app.valid_name(p_name, 30) where id = p_id;
  end if;
exception when unique_violation then
  raise exception 'Já existe uma categoria com esse nome.';
end $$;
