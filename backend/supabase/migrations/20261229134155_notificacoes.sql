-- Módulo: notificações (aparelhos inscritos e avisos pendentes).

create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

-- Um aparelho pertence a quem entrou nele por último.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql security definer set search_path = ''
as $$
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, app.require_login(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
$$;

create function public.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Só a Edge Function chama. Se a pessoa ainda está escrevendo, devolve vazio:
-- a chamada da última mensagem leva todas de uma vez.
create function public.claim_shopping_push(p_group uuid, p_author uuid, p_quiet_seconds int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_items text[]; v_notes text[];
begin
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_author) then
    return null;
  end if;
  if exists (select 1 from public.shopping_messages
             where group_id = p_group and author_id = p_author and notified_at is null
               and created_at > clock_timestamp() - make_interval(secs => p_quiet_seconds)) then
    return null;
  end if;
  with claimed as (
    update public.shopping_messages set notified_at = now()
    where group_id = p_group and author_id = p_author and notified_at is null
    returning kind, body, created_at, checked_at
  )
  select array_agg(body order by created_at) filter (where kind = 'item' and checked_at is null),
         array_agg(body order by created_at) filter (where kind = 'note')
  into v_items, v_notes from claimed;
  if v_items is null and v_notes is null then return null; end if;

  return jsonb_build_object(
    'author', (select name from public.profiles where id = p_author),
    'group', (select name from public.groups where id = p_group),
    'items', coalesce(to_jsonb(v_items), '[]'),
    'notes', coalesce(to_jsonb(v_notes), '[]'),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.group_members m on m.user_id = s.user_id
      where m.group_id = p_group and s.user_id <> p_author), '[]'));
end $$;
