-- Divisão de uma compra só, num cartão que é de uma pessoa.
--
-- Sem group_id, a compra segue o cartão. Com group_id, vale a divisão em
-- card_purchase_shares, e o grupo vê essa compra mesmo que o dono do cartão não
-- mostre as próprias finanças. O resto da fatura continua escondido.

alter table public.card_purchases
  add column group_id uuid references public.groups on delete set null;
create index card_purchases_group on public.card_purchases (group_id) where group_id is not null;

create table public.card_purchase_shares (
  purchase_id uuid not null references public.card_purchases on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  basis_points int not null check (basis_points between 1 and 10000),
  primary key (purchase_id, user_id)
);
create index card_purchase_shares_user on public.card_purchase_shares (user_id);

-- Parte de cada pessoa numa compra. A diferença de centavos fica com o dono do cartão.
create function app.split_purchase(p_entry uuid, p_purchase uuid, p_own boolean, p_amount bigint)
returns table (user_id uuid, basis_points int, cents bigint)
language sql stable security definer rows 3 set search_path = ''
as $$
  with parts as (
    select s.user_id, s.basis_points, p_amount * s.basis_points / 10000 as base,
           row_number() over (order by s.user_id <> e.owner_id, s.basis_points desc, s.user_id) as n
    from public.card_purchase_shares s join public.entries e on e.id = p_entry
    where p_own and s.purchase_id = p_purchase
  )
  select p.user_id, p.basis_points,
         p.base + case when p.n = 1 then p_amount - sum(p.base) over () else 0 end::bigint
  from parts p
  union all
  select s.user_id, s.basis_points, s.cents from app.split(p_entry, p_amount) s where not p_own
$$;

-- O Postgres supõe 1000 linhas por função, o que estragava o plano da consulta.
alter function app.split(uuid, bigint) rows 3;
alter function app.card_items(uuid, date) rows 30;

-- p_purchase: o mesmo de save_purchase, mais group_id? e shares? [{user_id, basis_points}].
create function public.save_card_purchase(p_card uuid, p_purchase jsonb, p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := public.save_purchase(p_card, p_purchase, p_month);
  v_group uuid := nullif(p_purchase ->> 'group_id', '')::uuid;
  v_card public.entries;
begin
  delete from public.card_purchase_shares where purchase_id = v_id;
  update public.card_purchases set group_id = v_group where id = v_id;
  if v_group is null then return v_id; end if;

  perform app.require_member(v_group);
  select * into v_card from public.entries e
  where e.series_id = p_card and app.is_active(e.start_month, e.end_month, app.month_of(p_month));
  if v_card.group_id is not null then
    raise exception 'Este cartão já é dividido, então a compra segue o cartão.';
  end if;
  insert into public.card_purchase_shares (purchase_id, user_id, basis_points)
  select v_id, s.user_id, s.basis_points
  from jsonb_to_recordset(coalesce(p_purchase -> 'shares', '[]')) as s(user_id uuid, basis_points int)
  where s.basis_points <> 0;
  if (select coalesce(sum(basis_points), 0) from public.card_purchase_shares where purchase_id = v_id) <> 10000 then
    raise exception 'A divisão precisa somar 100%%.';
  end if;
  if exists (
    select 1 from (
      select user_id from public.card_purchase_shares where purchase_id = v_id
      union select v_card.owner_id) u
    where not exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = u.user_id)
  ) then
    raise exception 'A divisão tem alguém que não está no grupo.';
  end if;
  return v_id;
end $$;

---------------------------------------------------------------------
-- Resumo do mês
---------------------------------------------------------------------

-- p_group vazio: só eu, com minha parte em todos os grupos.
-- p_group preenchido: gastos do grupo mais as finanças pessoais de quem as mostra.
-- O que é dividido em outros grupos entra só como total, sem detalhes.
-- Sem JIT: a consulta leva milissegundos, e compilá-la levava segundos.
create or replace function public.month_overview(p_group uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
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
    base as (
      select e.*, sm.amount_cents as typed, sm.paid_at, sm.paid_by,
        -- Aberto: a pessoa vê o lançamento inteiro. Um cartão fechado ainda pode
        -- aparecer, só com as compras divididas com ela.
        coalesce(case
          when p_group is not null then
            e.group_id = p_group
            or (e.group_id is null and e.owner_id in (select id from people where visible))
          else
            (e.group_id is null and e.owner_id = v_me)
            or (app.is_member(e.group_id) and exists (
                  select 1 from public.entry_shares s where s.entry_id = e.id and s.user_id = v_me))
        end, false) as open
      from public.entries e
      left join public.series_months sm on sm.series_id = e.series_id and sm.month = v_month
      where app.is_active(e.start_month, e.end_month, v_month)
        and (e.group_id = p_group
          or (e.group_id is null and e.owner_id in (select id from people))
          or exists (select 1 from public.entry_shares s
                     where s.entry_id = e.id and s.user_id in (select id from people))
          or (e.kind = 'card' and exists (
                select 1 from public.card_purchases p join public.card_purchase_shares s on s.purchase_id = p.id
                where p.card_series = e.series_id and s.user_id in (select id from people))))
    ),
    items as (
      select b.id as entry_id, i.*, x.split,
        coalesce(case
          when b.open then x.split is null or x.split = p_group or b.owner_id = v_me or app.is_member(x.split)
          when p_group is not null then x.split = p_group
          else app.is_member(x.split) and exists (
            select 1 from public.card_purchase_shares s where s.purchase_id = i.id and s.user_id = v_me)
        end, false) as shown
      from base b
      cross join lateral app.card_items(b.series_id, v_month) i
      -- Cartão dividido manda na divisão de tudo o que está nele.
      cross join lateral (select case when b.group_id is null then p.group_id end as split
                          from public.card_purchases p where p.id = i.id) x
      where b.kind = 'card'
    ),
    item_shares as (
      select it.entry_id, it.id as purchase_id, it.split, it.shown, s.user_id, s.basis_points, s.cents
      from items it
      cross join lateral app.split_purchase(it.entry_id, it.id, it.split is not null, it.cents) s
    ),
    sums as (
      select b.id,
        coalesce(sum(it.cents) filter (where it.shown), 0)::bigint as shown_cents,
        count(*) filter (where it.shown) as shown_count,
        -- Total digitado em versões antigas do app: a diferença segue o cartão.
        case when b.typed is not null then b.typed - coalesce(sum(it.cents), 0)::bigint else 0 end as rest
      from base b left join items it on it.entry_id = b.id
      where b.kind = 'card'
      group by b.id, b.typed
    ),
    listed as (
      select b.*, coalesce(b.amount_cents, t.shown_cents + case when b.open then t.rest else 0 end) as value,
             coalesce(t.rest, 0) as rest
      from base b left join sums t on t.id = b.id
      where b.open or t.shown_count > 0
    ),
    shares as (
      select l.id as entry_id, s.user_id, s.basis_points, s.cents
      from listed l cross join lateral app.split(l.id, l.value) s
      where l.kind <> 'card'
      union all
      select u.entry_id, u.user_id, max(u.basis_points), sum(u.cents)::bigint
      from (
        select i.entry_id, i.user_id, 0 as basis_points, i.cents from item_shares i where i.shown
        union all
        select l.id, s.user_id, s.basis_points, s.cents
        from listed l cross join lateral app.split(l.id, l.rest) s
        where l.kind = 'card' and l.open
      ) u
      group by u.entry_id, u.user_id
    ),
    everyone as (
      select * from people
      union all
      -- Quem saiu do grupo, mas ainda aparece em alguma divisão.
      select distinct s.user_id, false, false, false
      from shares s where s.user_id not in (select id from people)
    ),
    others as (
      select u.user_id as id, sum(u.cents)::bigint as cents
      from (
        -- Contas de outros grupos.
        select s.user_id, s.cents, b.group_id
        from base b cross join lateral app.split(b.id, b.amount_cents) s
        where b.group_id <> p_group and b.kind <> 'card'
        union all
        select i.user_id, i.cents, b.group_id
        from base b join item_shares i on i.entry_id = b.id
        where b.group_id <> p_group
        union all
        select s.user_id, s.cents, b.group_id
        from base b join sums t on t.id = b.id cross join lateral app.split(b.id, t.rest) s
        where b.group_id <> p_group
        union all
        -- Compras de cartões pessoais divididas em outro grupo, que aqui não aparecem.
        select i.user_id, i.cents, case when i.user_id = b.owner_id then null else i.split end
        from base b join item_shares i on i.entry_id = b.id
        where b.group_id is null and i.split is not null and not i.shown
      ) u
      join people p on p.id = u.user_id and p.visible
      where p_group is not null and (u.group_id is null or exists (
        select 1 from public.group_members m where m.group_id = u.group_id and m.user_id = u.user_id))
      group by u.user_id
    )
    select jsonb_build_object(
      'month', v_month,
      'people', (
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'name', pr.name, 'me', e.id = v_me,
          'visible', e.visible, 'editable', e.editable, 'active', e.active,
          'other_groups_cents', coalesce(o.cents, 0),
          'other_groups_missing', false)
          order by e.id <> v_me, not e.active, pr.name)
        from everyone e join public.profiles pr on pr.id = e.id
        left join others o on o.id = e.id),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'series_id', l.series_id, 'kind', l.kind,
          'name', case when l.open then l.name
            else 'Cartão de ' || (select name from public.profiles where id = l.owner_id) end,
          'category', l.category, 'owner_id', l.owner_id, 'group_id', l.group_id,
          'recurring', l.recurring, 'due_day', l.due_day,
          'due_date', app.due_date(v_month, l.due_day),
          'amount_cents', l.value,
          'closing_day', l.closing_day,
          'expires_on', case when l.open then l.expires_on end,
          'typed_cents', case when l.kind = 'card' and l.open then l.typed end,
          'items', case when l.kind = 'card' then (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', i.id, 'name', i.name, 'category', i.category, 'cents', i.cents,
              'number', i.number, 'installments', i.installments, 'total_cents', i.total_cents,
              'remaining_cents', i.remaining_cents, 'last_month', i.last_month,
              'started_before', i.started_before, 'first_month', i.first_month,
              'bought_on', i.bought_on, 'paid', i.paid_at is not null, 'group_id', i.split,
              'shares', (select jsonb_agg(jsonb_build_object(
                  'user_id', s.user_id, 'basis_points', s.basis_points, 'cents', s.cents))
                from item_shares s where s.purchase_id = i.id))
              order by i.installments is null, i.created_at), '[]')
            from items i where i.entry_id = l.id and i.shown) else '[]' end,
          'paid_at', l.paid_at,
          'paid_by', (select name from public.profiles where id = l.paid_by),
          'editable', l.open and app.can_edit_entry(l.owner_id, l.group_id),
          'shares', (select jsonb_agg(jsonb_build_object(
              'user_id', s.user_id, 'basis_points', s.basis_points, 'cents', s.cents))
            from shares s where s.entry_id = l.id))
          order by app.due_date(v_month, l.due_day), l.created_at)
        from listed l), '[]')));
end $$;

-- Backup com a divisão de cada compra.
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
    'shopping', coalesce((
      select jsonb_agg(to_jsonb(s) - 'notified_at') from public.shopping_messages s
      where app.is_member(s.group_id)), '[]'))
$$;

---------------------------------------------------------------------
-- Acesso
---------------------------------------------------------------------

alter table public.card_purchase_shares enable row level security;
revoke all on public.card_purchase_shares from public, anon, authenticated;

-- O grupo também é avisado ao vivo das compras divididas com ele.
alter policy read_card_purchases on public.card_purchases
  using (app.is_member(group_id)
    or exists (select 1 from public.entries e where e.series_id = card_purchases.card_series));

revoke all on function app.split_purchase(uuid, uuid, boolean, bigint),
  public.save_card_purchase(uuid, jsonb, date) from public, anon, authenticated;
grant execute on function public.save_card_purchase(uuid, jsonb, date) to authenticated;
