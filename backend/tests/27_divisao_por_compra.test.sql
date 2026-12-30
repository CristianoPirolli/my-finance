-- Cris tem um cartão só dele. Casal: Cris e Ana. República (rep): Cris e Leo.
create function t.half(p_a uuid, p_b uuid) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('user_id', p_a, 'basis_points', 5000), jsonb_build_object('user_id', p_b, 'basis_points', 5000)) $$;
create function t.master(p jsonb) returns uuid language sql as $$ select public.save_card_purchase(t.id('master'), p, '2027-01-01') $$;
create function t.ishare(o jsonb, p_card text, p_item text, p_user uuid) returns bigint language sql as $$
  select (s ->> 'cents')::bigint from jsonb_array_elements(t.item(o, p_card, p_item) -> 'shares') s where (s ->> 'user_id')::uuid = p_user $$;
grant execute on all functions in schema t to public;

select t.as_user(t.id('cris'));
select public.save_card('{"name":"Master","due_day":20,"closing_day":13}', '2027-01-01');
select t.put('master', t.entry(t.month('2027-01-01'), 'Master') ->> 'series_id');
select t.master('{"name":"Meu","amount_cents":10000,"installments":1}');
select t.put('feira', t.master(jsonb_build_object('name', 'Feira', 'amount_cents', 20001, 'installments', 1, 'group_id', t.id('casal'), 'shares', t.half(t.id('cris'), t.id('ana'))))::text);
select t.master(jsonb_build_object('name', 'Presente dela', 'amount_cents', 6000, 'installments', 3, 'group_id', t.id('casal'),
  'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('ana'), 'basis_points', 10000))));

select t.eq('a fatura continua inteira', t.entry(t.month('2027-01-01'), 'Master') ->> 'amount_cents', '32001');
select t.eq('dono: a dele, metade e o centavo', t.share(t.month('2027-01-01'), 'Master', t.id('cris')), 20001::bigint);
select t.eq('Ana: metade e a que é só dela', t.share(t.month('2027-01-01'), 'Master', t.id('ana')), 12000::bigint);
select t.eq('parte por compra', t.ishare(t.month('2027-01-01'), 'Master', 'Feira', t.id('ana')), 10000::bigint);
select t.eq('parcela seguinte segue dividida', t.share(t.month('2027-02-01'), 'Master', t.id('ana')), 2000::bigint);
select t.eq('em "só eu" conta só a minha parte', t.share(public.month_overview(null, '2027-01-01'), 'Master', t.id('cris')), 20001::bigint);

select t.as_user(t.id('ana'));
select t.eq('Ana sozinha vê o que dividiu', t.share(public.month_overview(null, '2027-01-01'), 'Cartão de Cris', t.id('ana')), 12000::bigint);
select t.eq('sem ver a compra que é só do Cris', t.item(public.month_overview(null, '2027-01-01'), 'Cartão de Cris', 'Meu'), null::jsonb);

-- Cris para de mostrar as finanças ao casal
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'none');
select t.as_user(t.id('ana'));
select t.put('m', t.month('2027-01-01')::text);
select t.eq('o cartão some pelo nome', t.entry(t.get('m')::jsonb, 'Master'), null::jsonb);
select t.eq('fica só o que é dividido', jsonb_array_length(t.entry(t.get('m')::jsonb, 'Cartão de Cris') -> 'items'), 2);
select t.eq('com a soma só delas', t.entry(t.get('m')::jsonb, 'Cartão de Cris') ->> 'amount_cents', '22001');
select t.eq('e sem poder mexer', t.entry(t.get('m')::jsonb, 'Cartão de Cris') ->> 'editable', 'false');
select t.eq('a parte dela não muda', t.share(t.get('m')::jsonb, 'Cartão de Cris', t.id('ana')), 12000::bigint);
select t.eq('leitura direta: só as divididas', (select count(*) from public.card_purchases where card_series = t.id('master')), 2::bigint);
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'edit');

-- Outro grupo do Cris, onde ele mostra as finanças
select public.set_sharing(t.id('rep'), 'view');
select t.as_user(t.id('leo'));
select t.put('m', public.month_overview(t.id('rep'), '2027-01-01')::text);
select t.eq('Leo vê a compra que é só do Cris', t.item(t.get('m')::jsonb, 'Master', 'Meu') ->> 'cents', '10000');
select t.eq('mas não a dividida com a Ana', t.item(t.get('m')::jsonb, 'Master', 'Feira'), null::jsonb);
select t.eq('que entra só como total: metade da feira e do aluguel', t.person(t.get('m')::jsonb, t.id('cris')) ->> 'other_groups_cents', (10001 + 50001)::text);
select t.eq('e a Ana nem é citada', t.person(t.get('m')::jsonb, t.id('ana')), null::jsonb);
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('rep'), 'none');

-- Validações
select t.fails('soma diferente de 100%', format('select t.master(%L)', jsonb_build_object('name', 'X', 'amount_cents', 100, 'installments', 1, 'group_id', t.id('casal'),
  'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('ana'), 'basis_points', 4000)))), '%somar 100%%');
select t.fails('gente de fora do grupo', format('select t.master(%L)', jsonb_build_object('name', 'X', 'amount_cents', 100, 'installments', 1, 'group_id', t.id('casal'), 'shares', t.half(t.id('cris'), t.id('leo')))), '%não está no grupo%');
select t.as_user(t.id('leo'));
select t.fails('estranho não divide no cartão dos outros', format('select t.master(%L)', jsonb_build_object('name', 'X', 'amount_cents', 100, 'installments', 1)), '%não encontrado%');

-- Voltar a ser só de uma pessoa
select t.as_user(t.id('ana'));
select t.master(jsonb_build_object('id', t.get('feira'), 'name', 'Feira', 'amount_cents', 20001, 'installments', 1, 'first_month', '2027-01-01', 'group_id', null));
select t.eq('sem divisão, volta para o dono', t.share(t.month('2027-01-01'), 'Master', t.id('ana')), 2000::bigint);
select t.as_user(t.id('cris'));
select t.eq('backup guarda a divisão', (select count(*) from jsonb_array_elements(public.export_my_data() -> 'card_purchases') p where jsonb_array_length(p -> 'shares') > 0), 1::bigint);
reset role;
