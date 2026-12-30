-- Módulo: itens da fatura do cartão, com parcelas, e previsão dos próximos meses.

create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  -- A série do cartão em entries: o cartão pode ter várias versões.
  card_series uuid not null,
  name text not null,
  category text not null,
  -- Compra parcelada: o valor de todas as parcelas. Assinatura: o valor do mês.
  total_cents bigint not null check (total_cents between 1 and 100000000000),
  -- 1 = à vista. Vazio = assinatura, que se repete todo mês.
  installments smallint check (installments between 1 and 120),
  -- Número da parcela em start_month. Permite cadastrar uma compra já na 4ª de 10.
  first_number smallint not null default 1,
  start_month date not null check (extract(day from start_month) = 1),
  -- Último mês em que aparece. Vazio só em assinatura sem fim.
  end_month date check (end_month >= start_month and extract(day from end_month) = 1),
  created_at timestamptz not null default now(),
  check (first_number between 1 and coalesce(installments, 1)),
  check (installments is null or (end_month is not null and total_cents >= installments))
);
create index card_purchases_card on public.card_purchases (card_series, start_month);

-- Parcelas marcadas como pagas.
create table public.card_purchase_months (
  purchase_id uuid not null references public.card_purchases on delete cascade,
  month date not null check (extract(day from month) = 1),
  paid_at timestamptz not null default now(),
  paid_by uuid references public.profiles on delete set null,
  primary key (purchase_id, month)
);

---------------------------------------------------------------------
-- Auxiliares
---------------------------------------------------------------------

create function app.months_between(p_from date, p_to date) returns int
language sql immutable set search_path = ''
as $$
  select ((extract(year from p_to) - extract(year from p_from)) * 12
    + extract(month from p_to) - extract(month from p_from))::int
$$;

create function app.add_months(p_month date, p_count int) returns date
language sql immutable set search_path = ''
as $$ select (p_month + make_interval(months => p_count))::date $$;

-- Itens da fatura de um mês. Os centavos que sobram da divisão vão na 1ª parcela.
create function app.card_items(p_series uuid, p_month date)
returns table (id uuid, name text, category text, cents bigint, number int, installments int,
  total_cents bigint, remaining_cents bigint, last_month date, started_before boolean,
  paid_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.category,
    p.total_cents / coalesce(p.installments, 1)
      + case when n.number = 1 then p.total_cents % coalesce(p.installments, 1) else 0 end,
    case when p.installments is not null then n.number end,
    p.installments::int,
    p.total_cents,
    -- Desta parcela até a última.
    case when p.installments is not null then
      p.total_cents / p.installments * (app.months_between(p_month, p.end_month) + 1)
        + case when n.number = 1 then p.total_cents % p.installments else 0 end end,
    p.end_month,
    p.start_month < p_month,
    m.paid_at,
    p.created_at
  from public.card_purchases p
  cross join lateral (select p.first_number + app.months_between(p.start_month, p_month) as number) n
  left join public.card_purchase_months m on m.purchase_id = p.id and m.month = p_month
  where p.card_series = p_series and app.is_active(p.start_month, p.end_month, p_month)
$$;

-- Item que a pessoa pode mexer, travado para a mudança.
create function app.require_purchase(p_id uuid, p_month date) returns public.card_purchases
language plpgsql security definer set search_path = ''
as $$
declare v public.card_purchases;
begin
  select * into v from public.card_purchases where id = p_id for update;
  if not found or not app.is_active(v.start_month, v.end_month, p_month) then
    raise exception 'Item não encontrado nesta fatura.' using errcode = '42501';
  end if;
  perform app.require_series(v.card_series, p_month, array['card']);
  return v;
end $$;

---------------------------------------------------------------------
-- Escrita
---------------------------------------------------------------------

-- Cria ou altera um item da fatura de p_month.
-- p_purchase: { id?, name, category, amount_cents, amount_is: 'total' | 'installment',
--               installments (vazio = todo mês), number (parcela que cai em p_month) }
create function public.save_purchase(p_card uuid, p_purchase jsonb, p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := app.month_of(p_month);
  v_old public.card_purchases;
  v public.card_purchases;
  v_amount bigint := (p_purchase ->> 'amount_cents')::bigint;
  v_number int := coalesce((p_purchase ->> 'number')::int, 1);
begin
  perform app.require_login();
  if v_month is null then raise exception 'Informe o mês.'; end if;
  perform app.require_series(p_card, v_month, array['card']);
  if nullif(p_purchase ->> 'id', '') is not null then
    v_old := app.require_purchase((p_purchase ->> 'id')::uuid, v_month);
    if v_old.card_series <> p_card then
      raise exception 'Item não encontrado nesta fatura.' using errcode = '42501';
    end if;
  end if;

  v.name := app.valid_name(p_purchase ->> 'name', 60);
  v.category := coalesce(nullif(btrim(p_purchase ->> 'category'), ''), 'Outros');
  v.installments := (p_purchase ->> 'installments')::smallint;
  if v.installments not between 1 and 120 then raise exception 'Use de 1 a 120 parcelas.'; end if;
  if v_number not between 1 and coalesce(v.installments, 1) then
    raise exception 'A parcela deste mês não pode passar do total de parcelas.';
  end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Informe um valor maior que zero.'; end if;
  v.total_cents := case when p_purchase ->> 'amount_is' = 'installment'
    then v_amount * coalesce(v.installments, 1) else v_amount end;
  if v.total_cents < v.installments then raise exception 'O valor é pequeno demais para tantas parcelas.'; end if;

  v.id := coalesce(v_old.id, gen_random_uuid());
  v.start_month := coalesce(v_old.start_month, v_month);
  v.first_number := 1;
  if v_old.id is not null and v_old.installments is null and v_old.start_month < v_month then
    -- Assinatura que mudou de preço: os meses anteriores ficam como estavam.
    update public.card_purchases set end_month = app.add_months(v_month, -1) where id = v_old.id;
    v.id := gen_random_uuid();
    v.start_month := v_month;
  end if;
  if v.installments is null then
    v.end_month := case when v_old.installments is null then v_old.end_month end;
  else
    v.first_number := v_number - app.months_between(v.start_month, v_month);
    if v.first_number < 1 then
      v.start_month := app.add_months(v_month, 1 - v_number);
      v.first_number := 1;
    end if;
    v.end_month := app.add_months(v.start_month, v.installments - v.first_number);
  end if;

  insert into public.card_purchases as p (id, card_series, name, category, total_cents, installments,
    first_number, start_month, end_month)
  values (v.id, p_card, v.name, v.category, v.total_cents, v.installments, v.first_number, v.start_month, v.end_month)
  on conflict (id) do update set name = excluded.name, category = excluded.category,
    total_cents = excluded.total_cents, installments = excluded.installments,
    first_number = excluded.first_number, start_month = excluded.start_month, end_month = excluded.end_month;

  if v_old.id is null then
    -- Item novo numa fatura já paga entra como pago.
    insert into public.card_purchase_months (purchase_id, month, paid_at, paid_by)
    select v.id, s.month, s.paid_at, s.paid_by from public.series_months s
    where s.series_id = p_card and s.paid_at is not null
      and app.is_active(v.start_month, v.end_month, s.month);
  elsif v.id <> v_old.id then
    update public.card_purchase_months set purchase_id = v.id
    where purchase_id = v_old.id and month >= v_month;
  end if;
  delete from public.card_purchase_months
  where purchase_id = v.id and not app.is_active(v.start_month, v.end_month, month);
  return v.id;
end $$;

-- Tira o item desta fatura e das próximas. As anteriores continuam com ele.
create function public.stop_purchase(p_id uuid, p_month date) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_month date := app.month_of(p_month); v public.card_purchases := app.require_purchase(p_id, v_month);
begin
  if v.start_month >= v_month then
    delete from public.card_purchases where id = p_id;
  else
    delete from public.card_purchase_months where purchase_id = p_id and month >= v_month;
    update public.card_purchases set end_month = app.add_months(v_month, -1) where id = p_id;
  end if;
end $$;

-- Marca a parcela do mês. Com todas marcadas, a fatura também fica paga.
create function public.set_purchase_paid(p_id uuid, p_month date, p_paid boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := app.month_of(p_month);
  v public.card_purchases := app.require_purchase(p_id, v_month);
  v_typed bigint;
begin
  if not p_paid then
    delete from public.card_purchase_months where purchase_id = p_id and month = v_month;
    update public.series_months set paid_at = null, paid_by = null
    where series_id = v.card_series and month = v_month;
    return;
  end if;
  insert into public.card_purchase_months (purchase_id, month, paid_by)
  values (p_id, v_month, auth.uid()) on conflict do nothing;
  select amount_cents into v_typed from public.series_months
  where series_id = v.card_series and month = v_month;
  -- Com um total informado maior que os itens, ainda há algo por detalhar.
  if (select bool_and(i.paid_at is not null) and sum(i.cents) >= coalesce(v_typed, 0)
      from app.card_items(v.card_series, v_month) i) then
    insert into public.series_months as s (series_id, month, paid_at, paid_by)
    values (v.card_series, v_month, now(), auth.uid())
    on conflict (series_id, month) do update
      set paid_at = excluded.paid_at, paid_by = excluded.paid_by where s.paid_at is null;
  end if;
end $$;

-- Pagar a fatura marca todos os itens dela. Desmarcar desfaz.
create or replace function public.set_paid(p_series uuid, p_month date, p_paid boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_month date := app.month_of(p_month);
begin
  perform app.require_series(p_series, v_month, array['expense', 'card']);
  insert into public.series_months (series_id, month, paid_at, paid_by)
  values (p_series, v_month,
          case when p_paid then now() end, case when p_paid then auth.uid() end)
  on conflict (series_id, month) do update
    set paid_at = excluded.paid_at, paid_by = excluded.paid_by;
  if p_paid then
    insert into public.card_purchase_months (purchase_id, month, paid_by)
    select i.id, v_month, auth.uid() from app.card_items(p_series, v_month) i
    on conflict do nothing;
  else
    delete from public.card_purchase_months m using public.card_purchases p
    where p.id = m.purchase_id and p.card_series = p_series and m.month = v_month;
  end if;
end $$;

create or replace function app.clean_series() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.entries e where e.series_id = old.series_id) then
    delete from public.series_months s where s.series_id = old.series_id;
    delete from public.card_purchases p where p.card_series = old.series_id;
  end if;
  return null;
end $$;

---------------------------------------------------------------------
-- Resumo do mês, agora com os itens de cada cartão
---------------------------------------------------------------------

create or replace function public.month_overview(p_group uuid, p_month date) returns jsonb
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
      select e.*, sm.amount_cents as typed, sm.paid_at, sm.paid_by,
             -- Cartão: vale o total informado; sem ele, a soma dos itens.
             coalesce(e.amount_cents, sm.amount_cents, (
               select sum(i.cents)::bigint from app.card_items(e.series_id, v_month) i
               where e.kind = 'card')) as value
      from public.entries e
      left join public.series_months sm on sm.series_id = e.series_id and sm.month = v_month
      where app.is_active(e.start_month, e.end_month, v_month)
        and (e.group_id = p_group
          or (e.group_id is null and e.owner_id in (select id from people))
          or exists (select 1 from public.entry_shares s
                     where s.entry_id = e.id and s.user_id in (select id from people)))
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
          'typed_cents', case when l.kind = 'card' then l.typed end,
          'items', case when l.kind = 'card' then (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', i.id, 'name', i.name, 'category', i.category, 'cents', i.cents,
              'number', i.number, 'installments', i.installments, 'total_cents', i.total_cents,
              'remaining_cents', i.remaining_cents, 'last_month', i.last_month,
              'started_before', i.started_before, 'paid', i.paid_at is not null)
              order by i.installments is null, i.created_at), '[]')
            from app.card_items(l.series_id, v_month) i) else '[]' end,
          'paid_at', l.paid_at,
          'paid_by', (select name from public.profiles where id = l.paid_by),
          'editable', app.can_edit_entry(l.owner_id, l.group_id),
          'shares', (select jsonb_agg(jsonb_build_object(
              'user_id', s.user_id, 'basis_points', s.basis_points, 'cents', s.cents))
            from app.split(l.id, l.value) s))
          order by app.due_date(v_month, l.due_day), l.created_at)
        from listed l), '[]')));
end $$;

-- Vários meses de uma vez, para o painel.
create function public.months_overview(p_group uuid, p_from date, p_count int) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_count is null or p_count not between 1 and 12 then raise exception 'Peça de 1 a 12 meses.'; end if;
  return (
    select jsonb_agg(public.month_overview(p_group, app.add_months(app.month_of(p_from), n)) order by n)
    from generate_series(0, p_count - 1) n);
end $$;

---------------------------------------------------------------------
-- Categorias e backup, agora com os itens do cartão
---------------------------------------------------------------------

-- Lançamentos que uma categoria alcança e que a pessoa pode editar.
create function app.category_reaches(p_category public.categories, p_owner uuid, p_group uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_category.group_id is null
    then p_group is null and p_owner = p_category.owner_id
    else coalesce(p_group = p_category.group_id, false)
      or (p_group is null and app.can_edit_user(p_owner) and exists (
            select 1 from public.group_members m
            where m.group_id = p_category.group_id and m.user_id = p_owner
              and (m.user_id = auth.uid() or m.sharing = 'edit')))
  end
$$;

create or replace function app.recategorize(p_category public.categories, p_to text) returns void
language sql security definer set search_path = ''
as $$
  update public.entries e set category = p_to
  where lower(e.category) = lower(p_category.name)
    and app.category_reaches(p_category, e.owner_id, e.group_id);
  update public.card_purchases p set category = p_to
  where lower(p.category) = lower(p_category.name)
    and exists (select 1 from public.entries e where e.series_id = p.card_series
                  and app.category_reaches(p_category, e.owner_id, e.group_id));
$$;

create or replace function public.export_my_data() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select e.* from public.entries e
    where (e.group_id is null and e.owner_id = auth.uid()) or app.is_member(e.group_id)
  )
  select jsonb_build_object(
    'exported_at', now(),
    'home', public.my_home(),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(m) || jsonb_build_object('shares', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'basis_points', s.basis_points))
        from public.entry_shares s where s.entry_id = m.id), '[]'))) from mine m), '[]'),
    'months', coalesce((
      select jsonb_agg(to_jsonb(sm)) from public.series_months sm
      where sm.series_id in (select series_id from mine)), '[]'),
    'card_purchases', coalesce((
      select jsonb_agg(to_jsonb(cp) || jsonb_build_object('paid_months', coalesce((
        select jsonb_agg(pm.month order by pm.month)
        from public.card_purchase_months pm where pm.purchase_id = cp.id), '[]')))
      from public.card_purchases cp where cp.card_series in (select series_id from mine)), '[]'),
    'shopping', coalesce((
      select jsonb_agg(to_jsonb(s) - 'notified_at') from public.shopping_messages s
      where app.is_member(s.group_id)), '[]'))
$$;

---------------------------------------------------------------------
-- Acesso
---------------------------------------------------------------------

alter table public.card_purchases enable row level security;
alter table public.card_purchase_months enable row level security;
revoke all on public.card_purchases, public.card_purchase_months from public, anon, authenticated;
grant select on public.card_purchases, public.card_purchase_months to authenticated;

create policy read_card_purchases on public.card_purchases for select to authenticated
  using (exists (select 1 from public.entries e where e.series_id = card_purchases.card_series));
create policy read_card_purchase_months on public.card_purchase_months for select to authenticated
  using (exists (select 1 from public.card_purchases p where p.id = card_purchase_months.purchase_id));

revoke all on function
  app.months_between(date, date), app.add_months(date, int), app.card_items(uuid, date),
  app.require_purchase(uuid, date), app.category_reaches(public.categories, uuid, uuid),
  public.save_purchase(uuid, jsonb, date), public.stop_purchase(uuid, date),
  public.set_purchase_paid(uuid, date, boolean), public.months_overview(uuid, date, int)
from public, anon, authenticated;
grant execute on function
  public.save_purchase(uuid, jsonb, date), public.stop_purchase(uuid, date),
  public.set_purchase_paid(uuid, date, boolean), public.months_overview(uuid, date, int)
to authenticated;

alter publication supabase_realtime add table public.card_purchases, public.card_purchase_months;
