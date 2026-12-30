-- Cartão como cadastro próprio, e compra lançada pela data.
--
-- O cartão ganha dia de fechamento e validade. A compra guarda quando foi feita
-- e em que fatura cai a 1ª parcela. As outras saem daí, sem novos lançamentos.

alter table public.entries
  add column closing_day smallint check (closing_day between 1 and 31),
  -- Validade impressa no cartão, no dia 1 do mês.
  add column expires_on date check (extract(day from expires_on) = 1),
  add constraint entries_card_fields check (kind = 'card' or (closing_day is null and expires_on is null));
alter table public.card_purchases add column bought_on date;

-- p_card: o mesmo de save_entry, mais closing_day e expires_on.
create function public.save_card(p_card jsonb, p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  v_id := public.save_entry(p_card || '{"kind": "card"}', p_month);
  update public.entries
  set closing_day = nullif(p_card ->> 'closing_day', '')::smallint,
      expires_on = app.month_of(nullif(p_card ->> 'expires_on', '')::date)
  where id = v_id;
  return v_id;
end $$;

-- Itens da fatura de um mês. Os centavos que sobram da divisão vão na 1ª parcela.
drop function app.card_items(uuid, date);
create function app.card_items(p_series uuid, p_month date)
returns table (id uuid, name text, category text, cents bigint, number int, installments int,
  total_cents bigint, remaining_cents bigint, last_month date, started_before boolean,
  first_month date, bought_on date,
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
    app.add_months(p.start_month, 1 - p.first_number),
    p.bought_on,
    m.paid_at,
    p.created_at
  from public.card_purchases p
  cross join lateral (select p.first_number + app.months_between(p.start_month, p_month) as number) n
  left join public.card_purchase_months m on m.purchase_id = p.id and m.month = p_month
  where p.card_series = p_series and app.is_active(p.start_month, p.end_month, p_month)
$$;

-- Cria ou altera uma compra. first_month é a fatura da 1ª parcela.
-- p_purchase: { id?, name, category, amount_cents, amount_is, installments (vazio = todo mês),
--               bought_on?, first_month? }
-- Sem first_month vale o formato antigo: number diz qual parcela cai em p_month.
create or replace function public.save_purchase(p_card uuid, p_purchase jsonb, p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := app.month_of(p_month);
  v_old public.card_purchases;
  v public.card_purchases;
  v_amount bigint := (p_purchase ->> 'amount_cents')::bigint;
  v_number int := coalesce((p_purchase ->> 'number')::int, 1);
  v_first date := app.month_of(nullif(p_purchase ->> 'first_month', '')::date);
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

  if v_first not between app.add_months(v_month, -120) and app.add_months(v_month, 24) then
    raise exception 'Confira a data da compra.';
  end if;

  v.id := coalesce(v_old.id, gen_random_uuid());
  v.bought_on := nullif(p_purchase ->> 'bought_on', '')::date;
  v.start_month := coalesce(v_first, v_old.start_month, v_month);
  v.first_number := 1;
  if v_old.id is not null and v_old.installments is null and v_old.start_month < v_month then
    -- Assinatura que mudou de preço: os meses anteriores ficam como estavam.
    update public.card_purchases set end_month = app.add_months(v_month, -1) where id = v_old.id;
    v.id := gen_random_uuid();
    v.start_month := v_month;
  end if;
  if v.installments is null then
    v.end_month := case when v_old.installments is null then v_old.end_month end;
  elsif v_first is not null then
    v.end_month := app.add_months(v_first, v.installments - 1);
    v.start_month := v_first;
  else
    v.first_number := v_number - app.months_between(v.start_month, v_month);
    if v.first_number < 1 then
      v.start_month := app.add_months(v_month, 1 - v_number);
      v.first_number := 1;
    end if;
    v.end_month := app.add_months(v.start_month, v.installments - v.first_number);
  end if;

  if v.end_month < (select min(e.start_month) from public.entries e where e.series_id = p_card) then
    raise exception 'A última parcela dessa compra é anterior ao cadastro do cartão.';
  end if;

  insert into public.card_purchases as p (id, card_series, name, category, total_cents, installments,
    first_number, start_month, end_month, bought_on)
  values (v.id, p_card, v.name, v.category, v.total_cents, v.installments, v.first_number, v.start_month, v.end_month, v.bought_on)
  on conflict (id) do update set name = excluded.name, category = excluded.category,
    total_cents = excluded.total_cents, installments = excluded.installments,
    first_number = excluded.first_number, start_month = excluded.start_month, end_month = excluded.end_month,
    bought_on = excluded.bought_on;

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

-- Apaga a compra inteira, inclusive as parcelas de faturas anteriores.
create function public.delete_purchase(p_id uuid, p_month date) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_purchase(p_id, app.month_of(p_month));
  delete from public.card_purchases where id = p_id;
end $$;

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
             -- Cartão: a soma das compras, ou o total digitado em versões antigas do app.
             coalesce(e.amount_cents, sm.amount_cents, (
               select sum(i.cents)::bigint from app.card_items(e.series_id, v_month) i
               where e.kind = 'card'), 0) as value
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
          'closing_day', l.closing_day, 'expires_on', l.expires_on,
          'typed_cents', case when l.kind = 'card' then l.typed end,
          'items', case when l.kind = 'card' then (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', i.id, 'name', i.name, 'category', i.category, 'cents', i.cents,
              'number', i.number, 'installments', i.installments, 'total_cents', i.total_cents,
              'remaining_cents', i.remaining_cents, 'last_month', i.last_month,
              'started_before', i.started_before, 'first_month', i.first_month,
              'bought_on', i.bought_on, 'paid', i.paid_at is not null)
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

revoke all on function app.card_items(uuid, date), public.save_card(jsonb, date),
  public.delete_purchase(uuid, date) from public, anon, authenticated;
grant execute on function public.save_card(jsonb, date), public.delete_purchase(uuid, date) to authenticated;
