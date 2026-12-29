-- Lança um gasto com menos texto.
create function t.save(p jsonb, p_month date) returns uuid language sql as $$ select public.save_entry(p, p_month) $$;
grant execute on function t.save(jsonb, date) to public;

select t.as_user(t.id('cris'));
select t.save(jsonb_build_object('kind', 'income', 'name', 'Salário Cris', 'amount_cents', 300000, 'due_day', 5), '2027-01-01');
select t.save(jsonb_build_object('kind', 'income', 'name', 'Salário Ana', 'amount_cents', 250000, 'due_day', 5, 'owner_id', t.id('ana')), '2027-01-01');
select t.put('aluguel', t.save(jsonb_build_object('kind', 'expense', 'name', 'Aluguel', 'amount_cents', 100001, 'due_day', 31,
  'category', 'Moradia', 'group_id', t.id('casal'),
  'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('cris'), 'basis_points', 5000), jsonb_build_object('user_id', t.id('ana'), 'basis_points', 5000))), '2027-01-15')::text);
select t.save(jsonb_build_object('kind', 'expense', 'name', 'Pix mercado', 'amount_cents', 8000, 'due_day', 12, 'category', 'Mercado', 'recurring', false), '2027-01-01');
select t.save(jsonb_build_object('kind', 'card', 'name', 'Cartão Cris', 'due_day', 10), '2027-01-01');

select t.put('m', public.month_overview(t.id('casal'), '2027-01-01')::text);
select t.eq('centavo que sobra fica com quem cadastrou', t.share(t.get('m')::jsonb, 'Aluguel', t.id('cris')), 50001::bigint);
select t.eq('a outra parte arredonda para baixo', t.share(t.get('m')::jsonb, 'Aluguel', t.id('ana')), 50000::bigint);
select t.eq('fatura não lançada vem vazia', t.entry(t.get('m')::jsonb, 'Cartão Cris') -> 'amount_cents', 'null'::jsonb);
select t.eq('dia 31 em fevereiro vira 28', t.entry(public.month_overview(t.id('casal'), '2027-02-01'), 'Aluguel') ->> 'due_date', '2027-02-28');
select t.eq('gasto avulso não repete', t.entry(public.month_overview(t.id('casal'), '2027-02-01'), 'Pix mercado'), null::jsonb);
select t.eq('nada aparece antes do primeiro mês', jsonb_array_length(public.month_overview(t.id('casal'), '2026-12-01') -> 'entries'), 0);

-- Fatura e pagamento
select t.put('cartao', t.entry(t.get('m')::jsonb, 'Cartão Cris') ->> 'series_id');
select public.set_card_bill(t.id('cartao'), '2027-01-01', 70000);
select public.set_paid(t.id('cartao'), '2027-01-01', true);
select t.as_user(t.id('ana'));
select t.put('m', public.month_overview(t.id('casal'), '2027-01-01')::text);
select t.eq('Ana vê a fatura do Cris', t.entry(t.get('m')::jsonb, 'Cartão Cris') ->> 'amount_cents', '70000');
select t.eq('e quem pagou', t.entry(t.get('m')::jsonb, 'Cartão Cris') ->> 'paid_by', 'Cris');
select t.eq('fatura de fevereiro continua faltando', t.entry(public.month_overview(t.id('casal'), '2027-02-01'), 'Cartão Cris') -> 'amount_cents', 'null'::jsonb);

-- Mudança de valor de março em diante
select t.save(jsonb_build_object('id', t.get('aluguel'), 'kind', 'expense', 'name', 'Aluguel', 'amount_cents', 120000, 'due_day', 5,
  'category', 'Moradia', 'group_id', t.id('casal'),
  'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('cris'), 'basis_points', 6000), jsonb_build_object('user_id', t.id('ana'), 'basis_points', 4000))), '2027-03-01');
select t.eq('fevereiro mantém o valor antigo', t.entry(public.month_overview(t.id('casal'), '2027-02-01'), 'Aluguel') ->> 'amount_cents', '100001');
select t.eq('março tem o novo', t.entry(public.month_overview(t.id('casal'), '2027-03-01'), 'Aluguel') ->> 'amount_cents', '120000');
select t.eq('e a nova divisão', t.share(public.month_overview(t.id('casal'), '2027-03-01'), 'Aluguel', t.id('ana')), 48000::bigint);
select t.eq('fevereiro mantém a divisão antiga', t.share(public.month_overview(t.id('casal'), '2027-02-01'), 'Aluguel', t.id('ana')), 50000::bigint);

-- Encerrar de maio em diante
select public.stop_entry((t.entry(public.month_overview(t.id('casal'), '2027-05-01'), 'Aluguel') ->> 'id')::uuid, '2027-05-01');
select t.eq('abril continua', t.entry(public.month_overview(t.id('casal'), '2027-04-01'), 'Aluguel') ->> 'amount_cents', '120000');
select t.eq('maio não tem mais', t.entry(public.month_overview(t.id('casal'), '2027-05-01'), 'Aluguel'), null::jsonb);

-- Gasto avulso muda de mês e leva a marca de pago
select t.put('pix', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Pix mercado')::text);
select public.set_paid((t.get('pix')::jsonb ->> 'series_id')::uuid, '2027-01-01', true);
select t.save(t.get('pix')::jsonb - 'shares', '2027-02-01');
select t.eq('avulso saiu de janeiro', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Pix mercado'), null::jsonb);
select t.eq('avulso chegou pago em fevereiro', t.entry(public.month_overview(t.id('casal'), '2027-02-01'), 'Pix mercado') ->> 'paid_by', 'Ana');

-- Validações
select t.fails('divisão que não soma 100%', format('select public.save_entry(%L, ''2027-01-01'')', jsonb_build_object('kind', 'expense', 'name', 'X', 'amount_cents', 100, 'due_day', 1,
  'group_id', t.id('casal'), 'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('cris'), 'basis_points', 5000)))), '%somar 100%%');
select t.fails('divisão com gente de fora', format('select public.save_entry(%L, ''2027-01-01'')', jsonb_build_object('kind', 'expense', 'name', 'X', 'amount_cents', 100, 'due_day', 1,
  'group_id', t.id('casal'), 'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('leo'), 'basis_points', 10000)))), '%não está no grupo%');
select t.fails('valor zero', $q$ select public.save_entry('{"kind":"expense","name":"X","amount_cents":0,"due_day":1}', '2027-01-01') $q$, '%maior que zero%');

-- Níveis de compartilhamento
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'view');
select t.as_user(t.id('ana'));
select t.eq('em "só ver" o salário aparece', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Salário Cris') ->> 'editable', 'false');
select t.fails('mas não dá para mexer', format('select public.stop_entry(%L, ''2027-01-01'')', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Salário Cris') ->> 'id'), '%não encontrado%');
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'none');
select t.as_user(t.id('ana'));
select t.eq('em "nada" o salário some', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Salário Cris'), null::jsonb);
select t.eq('e a pessoa vem marcada como oculta', t.person(public.month_overview(t.id('casal'), '2027-01-01'), t.id('cris')) ->> 'visible', 'false');
select t.eq('gasto dividido continua', t.entry(public.month_overview(t.id('casal'), '2027-01-01'), 'Aluguel') ->> 'name', 'Aluguel');
select t.eq('leitura direta também esconde', (select count(*) from public.entries where owner_id = t.id('cris') and group_id is null), 0::bigint);
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'edit');

-- Segundo grupo: três pessoas, um centavo de diferença
select t.put('rep', public.create_group('República', 'none')::text);
reset role;
insert into public.group_members values (t.id('rep'), t.id('leo'), 'none'), (t.id('rep'), t.id('intruso'), 'none');
select t.as_user(t.id('leo'));
select t.save(jsonb_build_object('kind', 'expense', 'name', 'Luz', 'amount_cents', 10000, 'due_day', 8, 'category', 'Moradia', 'group_id', t.id('rep'),
  'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('cris'), 'basis_points', 3334), jsonb_build_object('user_id', t.id('leo'), 'basis_points', 3333),
    jsonb_build_object('user_id', t.id('intruso'), 'basis_points', 3333))), '2027-01-01');
select t.eq('Leo não vê o salário do Cris', t.entry(public.month_overview(t.id('rep'), '2027-01-01'), 'Salário Cris'), null::jsonb);
select t.as_user(t.id('ana'));
select t.put('m', public.month_overview(t.id('casal'), '2027-01-01')::text);
select t.eq('Ana vê só o total do Cris em outros grupos', t.person(t.get('m')::jsonb, t.id('cris')) ->> 'other_groups_cents', '3334');
select t.eq('sem ver o detalhe', t.entry(t.get('m')::jsonb, 'Luz'), null::jsonb);
select t.as_user(t.id('cris'));
select t.eq('em "só eu" aparecem os dois grupos',
  (select count(*) from jsonb_array_elements(public.month_overview(null, '2027-01-01') -> 'entries') e where e ->> 'group_id' is not null), 2::bigint);

-- Quem sai do grupo
select t.as_user(t.id('intruso'));
select public.leave_group(t.id('rep'));
select t.fails('quem saiu não vê mais', format('select public.month_overview(%L, ''2027-01-01'')', t.id('rep')), '%não faz parte%');
select t.as_user(t.id('leo'));
select t.eq('a parte de quem saiu continua visível', t.person(public.month_overview(t.id('rep'), '2027-01-01'), t.id('intruso')) ->> 'active', 'false');

-- Categorias
select t.as_user(t.id('ana'));
select public.add_category(t.id('casal'), 'Pet');
select t.save(jsonb_build_object('kind', 'expense', 'name', 'Ração', 'amount_cents', 5000, 'due_day', 3, 'category', 'Pet'), '2027-01-01');
select t.put('pet', (select c ->> 'id' from jsonb_array_elements(public.list_categories(t.id('casal'))) c where c ->> 'name' = 'Pet'));
select public.change_category(t.id('pet'), 'Bichos');
select t.eq('renomear leva os gastos', t.entry(public.month_overview(null, '2027-01-01'), 'Ração') ->> 'category', 'Bichos');
select public.change_category(t.id('pet'), null);
select t.eq('apagar manda para Outros', t.entry(public.month_overview(null, '2027-01-01'), 'Ração') ->> 'category', 'Outros');
select t.fails('Outros é fixa', format('select public.change_category(%L, null)',
  (select c ->> 'id' from jsonb_array_elements(public.list_categories(null)) c where c ->> 'name' = 'Outros')), '%fixa%');
select t.fails('nome repetido', format('select public.add_category(%L, ''moradia'')', t.id('casal')), '%Já existe%');
select t.eq('backup leva os gastos', jsonb_array_length(public.export_my_data() -> 'entries') > 0, true);
reset role;
