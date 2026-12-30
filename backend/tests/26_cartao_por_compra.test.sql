create function t.nu(p jsonb, p_month date) returns uuid language sql as $$ select public.save_purchase(t.id('nu'), p, p_month) $$;
grant execute on all functions in schema t to public;

select t.as_user(t.id('cris'));
select public.save_card('{"name":"Nu","due_day":10,"closing_day":3,"expires_on":"2030-08-15"}', '2027-01-01');
select t.put('nu', t.entry(t.month('2027-01-01'), 'Nu') ->> 'series_id');
select t.eq('guarda o fechamento', t.entry(t.month('2027-01-01'), 'Nu') ->> 'closing_day', '3');
select t.eq('e a validade no dia 1', t.entry(t.month('2027-01-01'), 'Nu') ->> 'expires_on', '2030-08-01');
select t.fails('ninguém grava direto na tabela', $q$ insert into public.entries (series_id) values (gen_random_uuid()) $q$, '%permission denied%');

-- Compra feita antes do cadastro do cartão: já entra na parcela certa
select t.put('sofa', t.nu('{"name":"Sofá","amount_cents":120000,"installments":12,"bought_on":"2026-10-05","first_month":"2026-11-01"}', '2027-01-01')::text);
select t.eq('janeiro é a 3ª de 12', t.item(t.month('2027-01-01'), 'Nu', 'Sofá') ->> 'number', '3');
select t.eq('com a data da compra', t.item(t.month('2027-01-01'), 'Nu', 'Sofá') ->> 'bought_on', '2026-10-05');
select t.eq('e a 1ª fatura', t.item(t.month('2027-05-01'), 'Nu', 'Sofá') ->> 'first_month', '2026-11-01');
select t.eq('gera até a última sozinha', t.item(t.month('2027-10-01'), 'Nu', 'Sofá') ->> 'number', '12');
select t.eq('e para', t.item(t.month('2027-11-01'), 'Nu', 'Sofá'), null::jsonb);

-- Compra que só cai na fatura seguinte
select t.nu('{"name":"Fone","amount_cents":20000,"installments":2,"bought_on":"2027-01-20","first_month":"2027-02-01"}', '2027-01-01');
select t.eq('não aparece na fatura fechada', t.item(t.month('2027-01-01'), 'Nu', 'Fone'), null::jsonb);
select t.eq('aparece na próxima', t.item(t.month('2027-02-01'), 'Nu', 'Fone') ->> 'number', '1');

-- Corrigir a data move todas as parcelas
select t.nu(jsonb_build_object('id', t.get('sofa'), 'name', 'Sofá', 'amount_cents', 120000, 'installments', 12, 'bought_on', '2026-12-05', 'first_month', '2027-01-01'), '2027-01-01');
select t.eq('corrigir a data refaz as parcelas', t.item(t.month('2027-01-01'), 'Nu', 'Sofá') ->> 'number', '1');
select t.eq('até o novo fim', t.item(t.month('2027-12-01'), 'Nu', 'Sofá') ->> 'number', '12');

-- Mudar o cartão no meio mantém as compras
select public.save_card(jsonb_build_object('id', t.entry(t.month('2027-03-01'), 'Nu') ->> 'id', 'name', 'Nu', 'due_day', 15, 'closing_day', 8), '2027-03-01');
select t.eq('vencimento novo', t.entry(t.month('2027-03-01'), 'Nu') ->> 'due_day', '15');
select t.eq('com as mesmas parcelas', t.item(t.month('2027-03-01'), 'Nu', 'Sofá') ->> 'number', '3');
select t.eq('e o passado igual', t.entry(t.month('2027-02-01'), 'Nu') ->> 'due_day', '10');

select t.fails('compra que terminou antes do cartão', $q$ select t.nu('{"name":"X","amount_cents":100,"installments":2,"first_month":"2026-01-01"}', '2027-01-01') $q$, '%anterior ao cadastro%');
select t.fails('data absurda', $q$ select t.nu('{"name":"X","amount_cents":100,"installments":1,"first_month":"1990-01-01"}', '2027-01-01') $q$, '%Confira a data%');

-- Apagar a compra inteira
select t.as_user(t.id('leo'));
select t.fails('estranho não apaga', format('select public.delete_purchase(%L, ''2027-03-01'')', t.id('sofa')), '%não encontrado%');
select t.fails('estranho não muda o cartão', format('select public.save_card(%L, ''2027-01-01'')', jsonb_build_object('id', (select value from t.ctx where key = 'nu'), 'name', 'X', 'due_day', 1)), '%não encontrado%');
select t.as_user(t.id('ana'));
select public.delete_purchase(t.id('sofa'), '2027-03-01');
select t.eq('some também das anteriores', t.item(t.month('2027-01-01'), 'Nu', 'Sofá'), null::jsonb);
reset role;
