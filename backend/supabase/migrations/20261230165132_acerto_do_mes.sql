-- Acerto do mês: quanto uma pessoa do grupo deve para a outra.
--
-- Quem adiantou o dinheiro:
--   * compra dividida num cartão pessoal: o dono do cartão, desde que ela cai na fatura;
--   * conta do grupo: quem consta como pagador, depois de marcada como paga.
-- A dívida é sempre calculada. Só o pagamento dela é gravado, em settlements.
-- Se uma conta mudar depois do acerto, sobra apenas a diferença.

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  month date not null check (extract(day from month) = 1),
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index settlements_group on public.settlements (group_id, month);
create index settlements_from on public.settlements (from_user);
create index settlements_to on public.settlements (to_user);

-- Tudo o que é dividido no grupo, com a parte de cada pessoa.
-- payer vazio = ainda não foi pago. fixed = o pagador é o dono do cartão e não muda.
create function app.shared_costs(p_group uuid, p_month date)
returns table (series_id uuid, line_id uuid, name text, payer uuid, fixed boolean,
  total_cents bigint, user_id uuid, cents bigint)
language sql stable security definer rows 50 set search_path = ''
as $$
  -- Contas do grupo
  select e.series_id, e.id, e.name, m.paid_by, false, e.amount_cents, s.user_id, s.cents
  from public.entries e
  left join public.series_months m on m.series_id = e.series_id and m.month = p_month and m.paid_at is not null
  cross join lateral app.split(e.id, e.amount_cents) s
  where e.group_id = p_group and e.kind = 'expense' and app.is_active(e.start_month, e.end_month, p_month)
  union all
  -- Compras em cartão do grupo
  select e.series_id, i.id, i.name, m.paid_by, false, i.cents, s.user_id, s.cents
  from public.entries e
  cross join lateral app.card_items(e.series_id, p_month) i
  left join public.card_purchase_months m on m.purchase_id = i.id and m.month = p_month
  cross join lateral app.split(e.id, i.cents) s
  where e.group_id = p_group and e.kind = 'card' and app.is_active(e.start_month, e.end_month, p_month)
  union all
  -- Total digitado em versões antigas do app: a diferença para a soma das compras
  select e.series_id, e.id, e.name, case when m.paid_at is not null then m.paid_by end, false, r.rest, s.user_id, s.cents
  from public.entries e
  join public.series_months m on m.series_id = e.series_id and m.month = p_month and m.amount_cents is not null
  cross join lateral (
    select m.amount_cents - coalesce(sum(i.cents), 0)::bigint as rest from app.card_items(e.series_id, p_month) i) r
  cross join lateral app.split(e.id, r.rest) s
  where e.group_id = p_group and e.kind = 'card' and r.rest <> 0
    and app.is_active(e.start_month, e.end_month, p_month)
  union all
  -- Compras divididas em cartão de uma pessoa
  select e.series_id, i.id, i.name, e.owner_id, true, i.cents, s.user_id, s.cents
  from (select distinct p.card_series from public.card_purchases p where p.group_id = p_group) c
  join public.entries e on e.series_id = c.card_series and e.group_id is null
    and app.is_active(e.start_month, e.end_month, p_month)
  cross join lateral app.card_items(e.series_id, p_month) i
  join public.card_purchases p on p.id = i.id and p.group_id = p_group
  cross join lateral app.split_purchase(e.id, i.id, true, i.cents) s
$$;

-- O que cada linha põe na conta entre mim e outra pessoa. Positivo: ela me deve.
create function app.debts_with_me(p_group uuid, p_month date)
returns table (person uuid, series_id uuid, line_id uuid, name text, payer uuid, fixed boolean,
  total_cents bigint, cents bigint)
language sql stable security definer rows 50 set search_path = ''
as $$
  select case when c.payer = auth.uid() then c.user_id else c.payer end,
    c.series_id, c.line_id, c.name, c.payer, c.fixed, c.total_cents,
    case when c.payer = auth.uid() then c.cents else -c.cents end
  from app.shared_costs(p_group, p_month) c
  where c.cents <> 0 and c.payer <> c.user_id and auth.uid() in (c.payer, c.user_id)
$$;

-- Saldo com uma pessoa, já com os acertos feitos. Positivo: ela me deve.
create function app.balance_with(p_group uuid, p_month date, p_person uuid) returns bigint
language sql stable security definer set search_path = ''
as $$
  select (coalesce((select sum(d.cents) from app.debts_with_me(p_group, p_month) d where d.person = p_person), 0)
    + coalesce((select sum(case when s.from_user = auth.uid() then s.amount_cents else -s.amount_cents end)
      from public.settlements s
      where s.group_id = p_group and s.month = p_month
        and ((s.from_user = auth.uid() and s.to_user = p_person)
          or (s.to_user = auth.uid() and s.from_user = p_person))), 0))::bigint
$$;

-- Só o que envolve quem pergunta. Contas entre outras duas pessoas não aparecem.
create function public.month_settlement(p_group uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  v_me uuid := app.require_login();
  v_month date := app.month_of(p_month);
begin
  perform app.require_member(p_group);
  return (
    with debts as materialized (select * from app.debts_with_me(p_group, v_month)),
    done as materialized (
      select s.*, case when s.from_user = v_me then s.to_user else s.from_user end as person
      from public.settlements s
      where s.group_id = p_group and s.month = v_month and v_me in (s.from_user, s.to_user)
    ),
    people as (select person from debts union select person from done)
    select jsonb_build_object(
      'people', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.person, 'name', pr.name,
          'balance_cents', app.balance_with(p_group, v_month, p.person),
          'lines', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', d.line_id, 'series_id', d.series_id, 'name', d.name, 'payer', d.payer,
              'fixed', d.fixed, 'total_cents', d.total_cents, 'cents', d.cents)
              order by d.name, d.line_id)
            from debts d where d.person = p.person), '[]'),
          'payments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', x.id, 'mine', x.from_user = v_me, 'amount_cents', x.amount_cents, 'created_at', x.created_at)
              order by x.created_at)
            from done x where x.person = p.person), '[]'))
          order by pr.name)
        from people p join public.profiles pr on pr.id = p.person), '[]'),
      'waiting', coalesce((
        select jsonb_agg(w.name order by w.name)
        from (select distinct c.line_id, c.name from app.shared_costs(p_group, v_month) c
              where c.payer is null and c.total_cents > 0) w), '[]')));
end $$;

-- Registra que o saldo com a pessoa foi pago. p_balance é o saldo que estava na tela:
-- se ele mudou, ou se a outra pessoa já registrou, nada é gravado.
create function public.settle_up(p_group uuid, p_month date, p_person uuid, p_balance bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app.require_login();
  v_month date := app.month_of(p_month);
begin
  perform app.require_member(p_group);
  perform 1 from public.groups where id = p_group for update;
  if coalesce(p_balance, 0) = 0 or app.balance_with(p_group, v_month, p_person) <> p_balance then
    raise exception 'O valor do acerto mudou. Confira e tente de novo.';
  end if;
  insert into public.settlements (group_id, month, from_user, to_user, amount_cents, created_by)
  values (p_group, v_month,
    case when p_balance > 0 then p_person else v_me end,
    case when p_balance > 0 then v_me else p_person end, abs(p_balance), v_me);
end $$;

create function public.undo_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.settlements s
  where s.id = p_id and auth.uid() in (s.from_user, s.to_user) and app.is_member(s.group_id);
  if not found then raise exception 'Acerto não encontrado.' using errcode = '42501'; end if;
end $$;

-- Corrige quem pagou uma conta do grupo. Num cartão, troca as compras pagas por p_from.
create function public.set_payer(p_series uuid, p_month date, p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := app.month_of(p_month);
  v_group uuid;
begin
  perform app.require_series(p_series, v_month, array['expense', 'card']);
  select e.group_id into v_group from public.entries e
  where e.series_id = p_series and app.is_active(e.start_month, e.end_month, v_month);
  if v_group is null then raise exception 'Num cartão pessoal, quem paga é o dono.'; end if;
  if not exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = p_to) then
    raise exception 'Escolha alguém do grupo.';
  end if;
  update public.series_months set paid_by = p_to
  where series_id = p_series and month = v_month and paid_at is not null and paid_by = p_from;
  update public.card_purchase_months m set paid_by = p_to
  from public.card_purchases p
  where p.id = m.purchase_id and p.card_series = p_series and m.month = v_month and m.paid_by = p_from;
end $$;

-- Backup com os acertos.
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
      select jsonb_agg(to_jsonb(cp) || jsonb_build_object(
        'paid_months', coalesce((
          select jsonb_agg(pm.month order by pm.month)
          from public.card_purchase_months pm where pm.purchase_id = cp.id), '[]'),
        'shares', coalesce((
          select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'basis_points', s.basis_points))
          from public.card_purchase_shares s where s.purchase_id = cp.id), '[]')))
      from public.card_purchases cp
      where cp.card_series in (select series_id from mine) or app.is_member(cp.group_id)), '[]'),
    'settlements', coalesce((
      select jsonb_agg(to_jsonb(s)) from public.settlements s
      where auth.uid() in (s.from_user, s.to_user)), '[]'),
    'shopping', coalesce((
      select jsonb_agg(to_jsonb(s) - 'notified_at') from public.shopping_messages s
      where app.is_member(s.group_id)), '[]'))
$$;

---------------------------------------------------------------------
-- Acesso
---------------------------------------------------------------------

alter table public.settlements enable row level security;
revoke all on public.settlements from public, anon, authenticated;
grant select on public.settlements to authenticated;
create policy read_settlements on public.settlements for select to authenticated
  using ((select auth.uid()) in (from_user, to_user) and app.is_member(group_id));
alter publication supabase_realtime add table public.settlements;

revoke all on function app.shared_costs(uuid, date), app.debts_with_me(uuid, date),
  app.balance_with(uuid, date, uuid), public.month_settlement(uuid, date),
  public.settle_up(uuid, date, uuid, bigint), public.undo_settlement(uuid),
  public.set_payer(uuid, date, uuid, uuid) from public, anon, authenticated;
grant execute on function public.month_settlement(uuid, date),
  public.settle_up(uuid, date, uuid, bigint), public.undo_settlement(uuid),
  public.set_payer(uuid, date, uuid, uuid) to authenticated;
