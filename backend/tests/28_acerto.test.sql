-- Novembro de 2027, longe dos outros testes. Casal: Cris e Ana.
create function t.balance(p_user uuid) returns bigint language sql as $$
  select (p ->> 'balance_cents')::bigint from jsonb_array_elements(public.month_settlement(t.id('casal'), '2027-11-01') -> 'people') p
  where (p ->> 'id')::uuid = p_user $$;
create function t.waits(p_name text) returns boolean language sql as $$
  select public.month_settlement(t.id('casal'), '2027-11-01') -> 'waiting' ? p_name $$;
grant execute on all functions in schema t to public;

select t.as_user(t.id('cris'));
select t.eq('sem nada pago, ninguém deve', t.balance(t.id('ana')), null::bigint);

-- Compra dividida no cartão do Cris: a Ana deve a parte dela desde já
select public.save_card('{"name":"Elo","due_day":20,"closing_day":13}', '2027-11-01');
select t.put('elo', t.entry(t.month('2027-11-01'), 'Elo') ->> 'series_id');
select public.save_card_purchase(t.id('elo'), jsonb_build_object('name', 'Jantar', 'amount_cents', 10001, 'installments', 1,
  'group_id', t.id('casal'), 'shares', t.half(t.id('cris'), t.id('ana'))), '2027-11-01');
select public.save_card_purchase(t.id('elo'), '{"name":"Só meu","amount_cents":7000,"installments":1}', '2027-11-01');
select t.eq('metade do jantar', t.balance(t.id('ana')), 5000::bigint);

-- Conta do grupo: espera ser paga, e conta para quem pagou
select t.put('gas', t.save(jsonb_build_object('kind', 'expense', 'name', 'Gás', 'amount_cents', 12000, 'due_day', 8, 'category', 'Moradia',
  'recurring', false, 'group_id', t.id('casal'), 'shares', t.half(t.id('cris'), t.id('ana'))), '2027-11-01')::text);
select t.eq('conta não paga fica esperando', t.waits('Gás'), true);
select t.eq('sem mudar o saldo', t.balance(t.id('ana')), 5000::bigint);
select t.as_user(t.id('ana'));
select public.set_paid(t.id('gas'), '2027-11-01', true);
select t.eq('Ana pagou o gás: 60 a receber menos 50', t.balance(t.id('cris')), 1000::bigint);
select t.eq('e a conta sai da espera', t.waits('Gás'), false);
select t.as_user(t.id('cris'));
select t.eq('para o Cris, o mesmo com sinal trocado', t.balance(t.id('ana')), -1000::bigint);

-- Quem marcou não foi quem pagou
select public.set_payer(t.id('gas'), '2027-11-01', t.id('ana'), t.id('cris'));
select t.eq('com o pagador corrigido, Ana deve tudo', t.balance(t.id('ana')), 11000::bigint);
select t.fails('pagador de fora do grupo', $q$select public.set_payer(t.id('gas'), '2027-11-01', t.id('cris'), t.id('leo'))$q$, '%alguém do grupo%');
select t.fails('cartão pessoal é do dono', $q$select public.set_payer(t.id('elo'), '2027-11-01', t.id('cris'), t.id('ana'))$q$, '%quem paga é o dono%');

-- Acerto
select t.fails('valor desatualizado não grava', $q$select public.settle_up(t.id('casal'), '2027-11-01', t.id('ana'), 5000)$q$, '%mudou%');
select public.settle_up(t.id('casal'), '2027-11-01', t.id('ana'), 11000);
select t.eq('acertado', t.balance(t.id('ana')), 0::bigint);
select t.as_user(t.id('ana'));
select t.fails('o outro não registra duas vezes', $q$select public.settle_up(t.id('casal'), '2027-11-01', t.id('cris'), -11000)$q$, '%mudou%');
select t.save(jsonb_build_object('id', t.get('gas'), 'kind', 'expense', 'name', 'Gás', 'amount_cents', 13000, 'due_day', 8, 'category', 'Moradia',
  'recurring', false, 'group_id', t.id('casal'), 'shares', t.half(t.id('cris'), t.id('ana'))), '2027-11-01');
select t.eq('conta mudou: sobra só a diferença', t.balance(t.id('cris')), -500::bigint);
select public.settle_up(t.id('casal'), '2027-11-01', t.id('cris'), -500);
select t.eq('Ana registra o que pagou', t.balance(t.id('cris')), 0::bigint);
select t.put('acerto', (select id::text from public.settlements where amount_cents = 500));
select public.undo_settlement(t.id('acerto'));
select t.eq('desfazer traz a dívida de volta', t.balance(t.id('cris')), -500::bigint);

-- Cartão do grupo: cada compra conta para quem a pagou
select public.save_card(jsonb_build_object('name', 'Conjunto', 'due_day', 20, 'closing_day', 13, 'group_id', t.id('casal'),
  'shares', t.half(t.id('cris'), t.id('ana'))), '2027-11-01');
select t.put('conjunto', t.entry(t.month('2027-11-01'), 'Conjunto') ->> 'series_id');
select t.put('p1', public.save_card_purchase(t.id('conjunto'), '{"name":"Cinema","amount_cents":4000,"installments":1}', '2027-11-01')::text);
select public.save_card_purchase(t.id('conjunto'), '{"name":"Pizza","amount_cents":6000,"installments":1}', '2027-11-01');
select public.set_purchase_paid(t.id('p1'), '2027-11-01', true);
select t.eq('só a compra paga entra', t.balance(t.id('cris')), 1500::bigint);
select t.eq('a outra espera', t.waits('Pizza'), true);

-- Privacidade
select t.as_user(t.id('leo'));
select t.fails('gente de fora não vê o acerto', $q$select public.month_settlement(t.id('casal'), '2027-11-01')$q$, '%');
select t.fails('nem registra', $q$select public.settle_up(t.id('casal'), '2027-11-01', t.id('ana'), 100)$q$, '%');
select t.fails('nem desfaz', $q$select public.undo_settlement((select value::uuid from t.ctx where key = 'acerto'))$q$, '%não encontrado%');
select t.eq('nem lê a tabela', (select count(*) from public.settlements), 0::bigint);
select t.as_user(t.id('cris'));
select t.eq('compra só do dono não aparece no acerto', public.month_settlement(t.id('casal'), '2027-11-01')::text like '%Só meu%', false);
select t.eq('backup guarda o acerto', jsonb_array_length(public.export_my_data() -> 'settlements'), 1);
reset role;
