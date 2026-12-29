-- Todas as tabelas com regra de acesso ligada e sem escrita direta.
select t.eq('RLS ligado em todas as tabelas',
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0::bigint);
select t.eq('ninguém escreve direto em tabela',
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'), 0::bigint);
select t.eq('quem não entrou não chama nada',
  (select count(*) from pg_proc where pronamespace in ('public'::regnamespace, 'app'::regnamespace)
    and has_function_privilege('anon', oid, 'execute')), 0::bigint);
create function public.t_future() returns int language sql as 'select 1';
select t.eq('função futura nasce fechada', has_function_privilege('authenticated', 'public.t_future()', 'execute'), false);

select t.as_user(t.id('intruso'));
select t.eq('intruso não lê lançamentos', (select count(*) from public.entries), 0::bigint);
select t.eq('nem faturas', (select count(*) from public.series_months), 0::bigint);
select t.eq('nem compras', (select count(*) from public.shopping_messages), 0::bigint);
select t.eq('nem pessoas dos grupos', (select count(*) from public.group_members), 0::bigint);
select t.fails('nem perfis', 'select * from public.profiles', '%permission denied%');
select t.fails('nem aparelhos', 'select * from public.push_subscriptions', '%permission denied%');

-- Última pessoa a sair apaga o grupo e o que era dele.
select t.as_user(t.id('leo'));
select public.leave_group(t.id('rep'));
select t.as_user(t.id('cris'));
select public.leave_group(t.id('rep'));
reset role;
select t.eq('grupo vazio é apagado', (select count(*) from public.groups where id = t.id('rep')), 0::bigint);
select t.eq('com os gastos dele', (select count(*) from public.entries where name = 'Luz'), 0::bigint);
select t.eq('sem deixar meses órfãos', (select count(*) from public.series_months s
  where not exists (select 1 from public.entries e where e.series_id = s.series_id)), 0::bigint);
