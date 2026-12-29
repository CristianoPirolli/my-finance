-- Módulo: perfis e grupos.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  -- O que esta pessoa mostra dos próprios salários e gastos neste grupo.
  sharing text not null default 'none' check (sharing in ('none', 'view', 'edit')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on public.group_members (user_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups on delete cascade,
  owner_id uuid references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  -- "Outros" recebe os gastos de categorias apagadas, por isso é fixa.
  fixed boolean not null default false,
  check (num_nonnulls(group_id, owner_id) = 1)
);
create unique index categories_group on public.categories (group_id, lower(name)) where group_id is not null;
create unique index categories_owner on public.categories (owner_id, lower(name)) where owner_id is not null;

---------------------------------------------------------------------
-- Permissões (usadas pelas regras de acesso e pelas funções)
---------------------------------------------------------------------

create function app.is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = auth.uid()
  )
$$;

-- Quem pode ver (ou editar) as finanças pessoais de p_user:
-- a própria pessoa, ou alguém com quem ela compartilha em algum grupo.
create function app.can_access_user(p_user uuid, p_levels text[]) returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user = auth.uid() or exists (
    select 1
    from public.group_members theirs
    join public.group_members mine using (group_id)
    where theirs.user_id = p_user
      and mine.user_id = auth.uid()
      and theirs.sharing = any (p_levels)
  )
$$;

create function app.can_view_user(p_user uuid) returns boolean
language sql stable set search_path = ''
as $$ select app.can_access_user(p_user, array['view', 'edit']) $$;

create function app.can_edit_user(p_user uuid) returns boolean
language sql stable set search_path = ''
as $$ select app.can_access_user(p_user, array['edit']) $$;

create function app.require_login() returns uuid
language plpgsql stable set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para continuar.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function app.require_member(p_group uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not app.is_member(p_group) then
    raise exception 'Você não faz parte deste grupo.' using errcode = '42501';
  end if;
end $$;

create function app.valid_name(p_name text, p_max int) returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := btrim(coalesce(p_name, ''));
begin
  if v = '' then raise exception 'Preencha o nome.'; end if;
  if char_length(v) > p_max then
    raise exception 'O nome pode ter no máximo % letras.', p_max;
  end if;
  return v;
end $$;

create function app.valid_sharing(p_sharing text) returns text
language plpgsql immutable set search_path = ''
as $$
begin
  if p_sharing is null or p_sharing not in ('none', 'view', 'edit') then
    raise exception 'Escolha o que você quer mostrar ao grupo.';
  end if;
  return p_sharing;
end $$;

---------------------------------------------------------------------
-- Categorias iniciais e criação do perfil
---------------------------------------------------------------------

create function app.seed_categories(p_group uuid, p_owner uuid) returns void
language sql set search_path = ''
as $$
  insert into public.categories (group_id, owner_id, name, fixed)
  select p_group, p_owner, c, c = 'Outros'
  from unnest(array['Moradia', 'Mercado', 'Transporte', 'Saúde', 'Lazer', 'Outros']) c
$$;

create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    'Sem nome'), 40));
  perform app.seed_categories(null, new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function app.handle_new_user();

---------------------------------------------------------------------
-- Funções chamadas pelo app
---------------------------------------------------------------------

create function public.create_group(p_name text, p_sharing text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_login(); v_id uuid;
begin
  if (select count(*) from public.group_members where user_id = v_me) >= 20 then
    raise exception 'Você já está em 20 grupos, que é o limite.';
  end if;
  insert into public.groups (name, created_by)
  values (app.valid_name(p_name, 40), v_me) returning id into v_id;
  insert into public.group_members (group_id, user_id, sharing)
  values (v_id, v_me, app.valid_sharing(p_sharing));
  perform app.seed_categories(v_id, null);
  return v_id;
end $$;

create function public.set_sharing(p_group uuid, p_sharing text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_member(p_group);
  update public.group_members set sharing = app.valid_sharing(p_sharing)
  where group_id = p_group and user_id = auth.uid();
end $$;

-- Sai do grupo. Quando sai a última pessoa, o grupo é apagado.
create function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_member(p_group);
  -- Trava o grupo para duas saídas ao mesmo tempo não deixarem um grupo vazio.
  perform 1 from public.groups where id = p_group for update;
  delete from public.group_members where group_id = p_group and user_id = auth.uid();
  if not exists (select 1 from public.group_members where group_id = p_group) then
    delete from public.groups where id = p_group;
  end if;
end $$;

create function public.update_my_name(p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set name = app.valid_name(p_name, 40)
  where id = app.require_login();
end $$;
