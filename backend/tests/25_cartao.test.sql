-- Parte de um item na fatura de um cartão.
create function t.item(o jsonb, p_card text, p_item text) returns jsonb language sql as $$
  select i from jsonb_array_elements(t.entry(o, p_card) -> 'items') i where i ->> 'name' = p_item $$;
create function t.month(p_month date) returns jsonb language sql as $$ select public.month_overview(t.id('casal'), p_month) $$;
create function t.buy(p jsonb, p_month date) returns uuid language sql as $$ select public.save_purchase(t.id('visa'), p, p_month) $$;
create function t.pay_all(p_month date, p_paid boolean) returns void language sql as $$
  select public.set_purchase_paid((i ->> 'id')::uuid, p_month, p_paid)
  from jsonb_array_elements(t.entry(t.month(p_month), 'Visa') -> 'items') i $$;
grant execute on all functions in schema t to public;

select t.as_user(t.id('cris'));
select public.save_entry(jsonb_build_object('kind', 'card', 'name', 'Visa', 'due_day', 10), '2027-01-01');
select t.put('visa', t.entry(t.month('2027-01-01'), 'Visa') ->> 'series_id');

-- Parcelas
select t.put('tv', t.buy('{"name":"TV","category":"Lazer","amount_cents":100000,"amount_is":"total","installments":3}', '2027-01-01')::text);
select t.eq('a 1ª parcela leva o centavo que sobra', t.item(t.month('2027-01-01'), 'Visa', 'TV') ->> 'cents', '33334');
select t.eq('as outras são iguais', t.item(t.month('2027-02-01'), 'Visa', 'TV') ->> 'cents', '33333');
select t.eq('número da parcela', t.item(t.month('2027-03-01'), 'Visa', 'TV') ->> 'number', '3');
select t.eq('acaba na última', t.item(t.month('2027-04-01'), 'Visa', 'TV'), null::jsonb);
select t.eq('falta pagar na 1ª é tudo', t.item(t.month('2027-01-01'), 'Visa', 'TV') ->> 'remaining_cents', '100000');
select t.eq('falta pagar na 2ª', t.item(t.month('2027-02-01'), 'Visa', 'TV') ->> 'remaining_cents', '66666');
select t.eq('sem total informado, vale a soma dos itens', t.entry(t.month('2027-02-01'), 'Visa') ->> 'amount_cents', '33333');
select t.eq('mês sem item volta a faltar', t.entry(t.month('2027-04-01'), 'Visa') -> 'amount_cents', 'null'::jsonb);

-- Compra que já estava andando, com o valor da parcela
select t.buy('{"name":"Celular","amount_cents":15000,"amount_is":"installment","installments":10,"number":4}', '2027-01-01');
select t.eq('entra na 4ª de 10', t.item(t.month('2027-01-01'), 'Visa', 'Celular') ->> 'number', '4');
select t.eq('total calculado', t.item(t.month('2027-01-01'), 'Visa', 'Celular') ->> 'total_cents', '150000');
select t.eq('termina em julho', t.item(t.month('2027-01-01'), 'Visa', 'Celular') ->> 'last_month', '2027-07-01');
select t.eq('não aparece antes de cadastrar', t.entry(t.month('2026-12-01'), 'Visa'), null::jsonb);

-- Assinatura que muda de preço
select t.put('stream', t.buy('{"name":"Streaming","amount_cents":4000,"installments":null}', '2027-01-01')::text);
select t.buy(jsonb_build_object('id', t.get('stream'), 'name', 'Streaming', 'amount_cents', 5000, 'installments', null), '2027-03-01');
select t.eq('assinatura mantém o preço antigo antes', t.item(t.month('2027-02-01'), 'Visa', 'Streaming') ->> 'cents', '4000');
select t.eq('e usa o novo depois', t.item(t.month('2028-02-01'), 'Visa', 'Streaming') ->> 'cents', '5000');

-- Fatura: 33334 + 15000 + 4000
select t.eq('fatura soma os itens', t.entry(t.month('2027-01-01'), 'Visa') ->> 'amount_cents', '52334');
select t.eq('e cai para o dono do cartão', t.share(t.month('2027-01-01'), 'Visa', t.id('cris')), 52334::bigint);
select public.set_card_bill(t.id('visa'), '2027-01-01', 60000);
select t.eq('o total informado vale mais que a soma', t.entry(t.month('2027-01-01'), 'Visa') ->> 'amount_cents', '60000');

-- Pagamento, com a Ana, que pode editar
select t.as_user(t.id('ana'));
select t.pay_all('2027-01-01', true);
select t.eq('itens pagos não quitam o que falta detalhar', t.entry(t.month('2027-01-01'), 'Visa') -> 'paid_at', 'null'::jsonb);
select t.pay_all('2027-02-01', true);
select t.eq('todos os itens pagos quitam a fatura', t.entry(t.month('2027-02-01'), 'Visa') ->> 'paid_by', 'Ana');
select t.eq('só a parcela do mês', t.item(t.month('2027-03-01'), 'Visa', 'TV') ->> 'paid', 'false');
select t.buy('{"name":"Esquecido","amount_cents":900,"installments":1}', '2027-02-01');
select t.eq('item novo em fatura paga entra pago', t.item(t.month('2027-02-01'), 'Visa', 'Esquecido') ->> 'paid', 'true');
select public.set_purchase_paid(t.id('tv'), '2027-02-01', false);
select t.eq('desmarcar um item reabre a fatura', t.entry(t.month('2027-02-01'), 'Visa') -> 'paid_at', 'null'::jsonb);
select public.set_paid(t.id('visa'), '2027-03-01', true);
select t.eq('pagar a fatura marca os itens', t.item(t.month('2027-03-01'), 'Visa', 'TV') ->> 'paid', 'true');
select public.set_paid(t.id('visa'), '2027-03-01', false);
select t.eq('e desfazer desmarca', t.item(t.month('2027-03-01'), 'Visa', 'TV') ->> 'paid', 'false');

-- Correção e encerramento
select t.buy(jsonb_build_object('id', t.get('tv'), 'name', 'TV', 'category', 'Lazer', 'amount_cents', 50000, 'amount_is', 'total', 'installments', 5, 'number', 2), '2027-02-01');
select t.eq('corrigir parcelas ajusta o fim', t.item(t.month('2027-05-01'), 'Visa', 'TV') ->> 'number', '5');
select t.eq('e mantém o começo', t.item(t.month('2027-01-01'), 'Visa', 'TV') ->> 'number', '1');
select public.stop_purchase(t.id('tv'), '2027-03-01');
select t.eq('encerrar guarda o passado', t.item(t.month('2027-02-01'), 'Visa', 'TV') ->> 'number', '2');
select t.eq('e tira do futuro', t.item(t.month('2027-03-01'), 'Visa', 'TV'), null::jsonb);
select t.fails('parcela maior que o total', $q$ select t.buy('{"name":"X","amount_cents":100,"installments":2,"number":3}', '2027-01-01') $q$, '%não pode passar%');
select t.fails('valor zero', $q$ select t.buy('{"name":"X","amount_cents":0,"installments":1}', '2027-01-01') $q$, '%maior que zero%');
select t.fails('item não entra em conta comum', format('select public.save_purchase(%L, ''{"name":"X","amount_cents":1,"installments":1}'', ''2027-01-01'')',
  t.entry(t.month('2027-01-01'), 'Salário Ana') ->> 'series_id'), '%não encontrado%');

-- Painel, categorias e backup
select t.eq('vários meses de uma vez', jsonb_array_length(public.months_overview(t.id('casal'), '2027-01-01', 6)), 6);
select t.eq('na ordem', public.months_overview(t.id('casal'), '2027-01-01', 6) #>> '{5,month}', '2027-06-01');
select t.fails('no máximo 12', format('select public.months_overview(%L, ''2027-01-01'', 13)', t.id('casal')), '%1 a 12%');
select public.change_category((select c ->> 'id' from jsonb_array_elements(public.list_categories(t.id('casal'))) c where c ->> 'name' = 'Lazer')::uuid, 'Diversão');
select t.eq('renomear categoria alcança os itens', t.item(t.month('2027-01-01'), 'Visa', 'TV') ->> 'category', 'Diversão');
select t.eq('backup leva os itens', jsonb_array_length(public.export_my_data() -> 'card_purchases') > 0, false);
select t.as_user(t.id('cris'));
select t.eq('para o dono do cartão', jsonb_array_length(public.export_my_data() -> 'card_purchases') > 0, true);

-- Acesso
select t.as_user(t.id('leo'));
select t.fails('estranho não lança item', format('select public.save_purchase(%L, ''{"name":"X","amount_cents":1,"installments":1}'', ''2027-01-01'')', t.id('visa')), '%não encontrado%');
select t.fails('estranho não marca parcela', format('select public.set_purchase_paid(%L, ''2027-01-01'', true)', t.id('tv')), '%não encontrado%');
select t.fails('estranho não encerra', format('select public.stop_purchase(%L, ''2027-01-01'')', t.id('tv')), '%não encontrado%');
select t.eq('nem lê direto', (select count(*) from public.card_purchases), 0::bigint);
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'view');
select t.as_user(t.id('ana'));
select t.eq('em "só ver" os itens aparecem', t.item(t.month('2027-01-01'), 'Visa', 'TV') ->> 'name', 'TV');
select t.fails('mas não dá para mexer', format('select public.set_purchase_paid(%L, ''2027-01-01'', true)', t.id('tv')), '%não encontrado%');
select t.as_user(t.id('cris'));
select public.set_sharing(t.id('casal'), 'edit');

-- Apagar o cartão leva os itens
select public.save_entry('{"kind":"card","name":"Temporário","due_day":1}', '2027-01-01');
select public.save_purchase((t.entry(t.month('2027-01-01'), 'Temporário') ->> 'series_id')::uuid, '{"name":"Some","amount_cents":1,"installments":1}', '2027-01-01');
select public.stop_entry((t.entry(t.month('2027-01-01'), 'Temporário') ->> 'id')::uuid, '2027-01-01');
reset role;
select t.eq('sem deixar item órfão', (select count(*) from public.card_purchases where name = 'Some'), 0::bigint);
