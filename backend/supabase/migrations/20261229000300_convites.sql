-- Módulo: convites.
--
-- Troca em duas etapas:
--   1. create_invite  gera uma chave (48 h, uso único). Só o hash fica no banco.
--   2. redeem_invite  a outra pessoa usa a chave e vira um pedido.
--   3. answer_invite  alguém do grupo vê o nome dela e confirma ou recusa.

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  created_by uuid not null references public.profiles on delete cascade,
  code_hash text not null unique,
  status text not null default 'open'
    check (status in ('open', 'waiting', 'accepted', 'refused', 'cancelled')),
  expires_at timestamptz not null default now() + interval '48 hours',
  requested_by uuid references public.profiles on delete cascade,
  requested_sharing text check (requested_sharing in ('none', 'view', 'edit')),
  created_at timestamptz not null default now()
);
create index invites_group on public.invites (group_id, status);
create index invites_requester on public.invites (requested_by) where requested_by is not null;

-- Chaves erradas, para travar quem tenta adivinhar.
create table public.invite_failures (
  user_id uuid not null references public.profiles on delete cascade,
  at timestamptz not null default now()
);
create index invite_failures_user on public.invite_failures (user_id, at);

-- Aceita minúsculas, espaços e traços, e corrige letras parecidas com números.
create function app.hash_code(p_code text) returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(
    translate(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 'OIL', '011'),
    'UTF8')), 'hex')
$$;

create function public.create_invite(p_group uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  -- 32 símbolos, sem I, L, O e U. Com 10 símbolos são 50 bits de sorteio.
  c_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code text := '';
  v_id uuid;
  v_expires timestamptz;
begin
  perform app.require_member(p_group);
  if (select count(*) from public.invites
      where group_id = p_group and status = 'open' and expires_at > now()) >= 10 then
    raise exception 'Este grupo já tem 10 chaves abertas. Cancele alguma antes.';
  end if;
  for i in 0..9 loop
    v_code := v_code || substr(c_alphabet, get_byte(v_bytes, i) % 32 + 1, 1);
  end loop;
  insert into public.invites (group_id, created_by, code_hash)
  values (p_group, auth.uid(), app.hash_code(v_code))
  returning id, expires_at into v_id, v_expires;
  return jsonb_build_object(
    'id', v_id,
    'code', substr(v_code, 1, 5) || '-' || substr(v_code, 6),
    'expires_at', v_expires);
end $$;

-- Devolve o resultado em vez de erro: um erro desfaria o registro da tentativa.
create function public.redeem_invite(p_code text, p_sharing text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_login(); v public.invites;
begin
  perform app.valid_sharing(p_sharing);
  -- Uma tentativa por vez para cada pessoa, para o limite não ser driblado.
  perform 1 from public.profiles where id = v_me for update;
  if (select count(*) from public.invite_failures
      where user_id = v_me and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('status', 'blocked');
  end if;

  select * into v from public.invites
  where code_hash = app.hash_code(p_code) and status = 'open' and expires_at > now()
  for update;
  if not found then
    insert into public.invite_failures (user_id) values (v_me);
    return jsonb_build_object('status', 'invalid');
  end if;
  if app.is_member(v.group_id) then
    return jsonb_build_object('status', 'already_member');
  end if;

  update public.invites
  set status = 'waiting', requested_by = v_me, requested_sharing = p_sharing
  where id = v.id;
  return jsonb_build_object('status', 'waiting',
    'group_name', (select name from public.groups where id = v.group_id));
end $$;

create function public.answer_invite(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.invites;
begin
  select * into v from public.invites where id = p_id for update;
  if not found or not app.is_member(v.group_id) then
    raise exception 'Pedido não encontrado.';
  end if;
  if v.status <> 'waiting' then
    raise exception 'Este pedido já foi respondido.';
  end if;
  update public.invites
  set status = case when p_accept then 'accepted' else 'refused' end where id = p_id;
  if p_accept then
    insert into public.group_members (group_id, user_id, sharing)
    values (v.group_id, v.requested_by, v.requested_sharing)
    on conflict do nothing;
  end if;
end $$;

-- O grupo cancela uma chave aberta. Quem pediu para entrar pode desistir.
create function public.cancel_invite(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.invites set status = 'cancelled'
  where id = p_id and (
    (status = 'open' and app.is_member(group_id))
    or (status = 'waiting' and requested_by = auth.uid()));
  if not found then raise exception 'Convite não encontrado.'; end if;
end $$;

-- Tudo o que o app precisa ao abrir: perfil, grupos, pessoas e convites.
create function public.my_home() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'me', (select jsonb_build_object('id', id, 'name', name)
           from public.profiles where id = auth.uid()),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'members', (
          select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'sharing', m.sharing)
                           order by p.id <> auth.uid(), m.joined_at)
          from public.group_members m join public.profiles p on p.id = m.user_id
          where m.group_id = g.id),
        'invites', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', i.id, 'status', i.status, 'expires_at', i.expires_at,
            'requester', (select name from public.profiles where id = i.requested_by))
            order by i.created_at)
          from public.invites i
          where i.group_id = g.id
            and (i.status = 'waiting' or (i.status = 'open' and i.expires_at > now()))), '[]'))
        order by g.created_at)
      from public.groups g
      where app.is_member(g.id)), '[]'),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'group_name', g.name) order by i.created_at)
      from public.invites i join public.groups g on g.id = i.group_id
      where i.requested_by = auth.uid() and i.status = 'waiting'), '[]'))
$$;
