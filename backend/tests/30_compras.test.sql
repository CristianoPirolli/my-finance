select t.as_user(t.id('ana'));
select t.put('leite', gen_random_uuid()::text), t.put('cafe', gen_random_uuid()::text), t.put('recado', gen_random_uuid()::text);
select public.send_shopping(t.id('casal'), 'item', jsonb_build_array(
  jsonb_build_object('id', t.id('leite'), 'body', 'leite'), jsonb_build_object('id', t.id('cafe'), 'body', ' café ')));
select public.send_shopping(t.id('casal'), 'item', jsonb_build_array(jsonb_build_object('id', t.id('leite'), 'body', 'leite')));
select t.eq('reenviar não duplica', jsonb_array_length(public.list_shopping(t.id('casal'))), 2);
select t.eq('itens na ordem escrita', public.list_shopping(t.id('casal')) #>> '{1,body}', 'café');

select t.as_user(t.id('cris'));
select public.set_item_checked(t.id('leite'), true);
select t.as_user(t.id('ana'));
select public.set_item_checked(t.id('leite'), true);
select t.eq('fica o nome de quem pegou primeiro', public.list_shopping(t.id('casal')) #>> '{0,checked_by}', 'Cris');
select public.set_item_checked(t.id('leite'), false);
select t.eq('dá para desmarcar', public.list_shopping(t.id('casal')) #>> '{0,checked}', 'false');
select public.send_shopping(t.id('casal'), 'note', jsonb_build_array(jsonb_build_object('id', t.id('recado'), 'body', 'passo às 19h')));
select t.fails('recado não tem checkbox', format('select public.set_item_checked(%L, true)', t.id('recado')), '%não encontrado%');

select t.as_user(t.id('cris'));
select t.fails('só quem escreveu apaga', format('select public.delete_shopping(%L)', t.id('cafe')), '%Só quem escreveu%');
select t.as_user(t.id('leo'));
select t.fails('estranho não lê a lista', format('select public.list_shopping(%L)', t.id('casal')), '%não faz parte%');
select t.fails('estranho não marca item', format('select public.set_item_checked(%L, true)', t.id('cafe')), '%não encontrado%');
select t.fails('estranho não escreve', format('select public.send_shopping(%L, ''item'', ''[{"id":"00000000-0000-0000-0000-000000000099","body":"x"}]'')', t.id('casal')), '%não faz parte%');

-- Notificações
select t.as_user(t.id('cris'));
select public.save_push_subscription('https://web.push.apple.com/cris', 'k', 'a');
select t.as_user(t.id('ana'));
select public.save_push_subscription('https://web.push.apple.com/ana', 'k', 'a');
select t.fails('app não chama a função interna', format('select public.claim_shopping_push(%L, %L, 0)', t.id('casal'), t.id('ana')), '%permission denied%');
reset role;
set role service_role;
select t.eq('ainda escrevendo: espera', public.claim_shopping_push(t.id('casal'), t.id('ana'), 60), null::jsonb);
select t.put('aviso', public.claim_shopping_push(t.id('casal'), t.id('ana'), 0)::text);
select t.eq('um aviso leva todos os itens', jsonb_array_length(t.get('aviso')::jsonb -> 'items'), 2);
select t.eq('e o recado', t.get('aviso')::jsonb #>> '{notes,0}', 'passo às 19h');
select t.eq('só avisa os outros', t.get('aviso')::jsonb -> 'subscriptions' @> '[{"endpoint":"https://web.push.apple.com/cris"}]'
  and jsonb_array_length(t.get('aviso')::jsonb -> 'subscriptions') = 1, true);
select t.eq('não avisa duas vezes', public.claim_shopping_push(t.id('casal'), t.id('ana'), 0), null::jsonb);
reset role;
