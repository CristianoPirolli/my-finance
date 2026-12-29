-- Ajudas dos testes. t.as_user troca de pessoa como a API faria.
create schema t;
grant usage on schema t to public;
create table t.ctx (key text primary key, value text);
grant all on t.ctx to public;

create function t.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p)::text, false);
  perform set_config('role', 'authenticated', false);
end $$;

create function t.eq(p_name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FALHOU: % | veio % | esperado %', p_name, got, want; end if;
  raise notice 'ok  %', p_name;
end $$;

create function t.fails(p_name text, p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm like p_like then raise notice 'ok  %', p_name; return; end if;
    raise exception 'FALHOU: % | erro diferente: %', p_name, sqlerrm;
  end;
  raise exception 'FALHOU: % | deveria dar erro', p_name;
end $$;

create function t.put(k text, v text) returns void language sql as
$$ insert into t.ctx values (k, v) on conflict (key) do update set value = excluded.value $$;
create function t.get(k text) returns text language sql stable as $$ select value from t.ctx where key = k $$;
create function t.id(k text) returns uuid language sql stable as $$ select value::uuid from t.ctx where key = k $$;

-- Parte da pessoa em um lançamento do resumo.
create function t.share(o jsonb, p_name text, p_user uuid) returns bigint language sql as $$
  select (s ->> 'cents')::bigint from jsonb_array_elements(o -> 'entries') e, jsonb_array_elements(e -> 'shares') s
  where e ->> 'name' = p_name and (s ->> 'user_id')::uuid = p_user $$;
create function t.entry(o jsonb, p_name text) returns jsonb language sql as $$
  select e from jsonb_array_elements(o -> 'entries') e where e ->> 'name' = p_name $$;
create function t.person(o jsonb, p_user uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(o -> 'people') e where (e ->> 'id')::uuid = p_user $$;

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'cris@teste.local', '{"name":"Cris"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ana@teste.local', '{"name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000c', 'leo@teste.local', '{"name":"Leo"}'),
  ('00000000-0000-0000-0000-00000000000d', 'intruso@teste.local', '{}');
select t.put('cris', '00000000-0000-0000-0000-00000000000a'), t.put('ana', '00000000-0000-0000-0000-00000000000b'),
       t.put('leo', '00000000-0000-0000-0000-00000000000c'), t.put('intruso', '00000000-0000-0000-0000-00000000000d');

-- As migrações fecham funções novas por padrão. Estas são só dos testes.
grant execute on all functions in schema t to public;
