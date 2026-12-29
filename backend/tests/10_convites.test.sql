select t.as_user(t.id('cris'));
select t.put('casal', public.create_group('Casal', 'edit')::text);
select t.put('chave', public.create_invite(t.id('casal')) ->> 'code');
select t.eq('chave tem o formato XXXXX-XXXXX', t.get('chave') ~ '^[0-9A-Z]{5}-[0-9A-Z]{5}$', true);

select t.as_user(t.id('intruso'));
select t.eq('chave errada é recusada', public.redeem_invite('AAAAA-AAAAA', 'none') ->> 'status', 'invalid');
select t.fails('estranho não gera chave do grupo', format('select public.create_invite(%L)', t.id('casal')), '%não faz parte%');

select t.as_user(t.id('ana'));
select t.eq('chave aceita minúscula e sem traço',
  public.redeem_invite(' ' || lower(replace(t.get('chave'), '-', ' ')), 'edit') ->> 'status', 'waiting');
select t.eq('usar a chave ainda não coloca no grupo', jsonb_array_length(public.my_home() -> 'groups'), 0);
select t.fails('sem confirmação não vê o mês', format('select public.month_overview(%L, ''2027-01-01'')', t.id('casal')), '%não faz parte%');
select t.eq('quem pediu vê que está esperando', public.my_home() #>> '{requests,0,group_name}', 'Casal');
select t.put('pedido', public.my_home() #>> '{requests,0,id}');
select t.fails('quem pediu não se aprova sozinha', format('select public.answer_invite(%L, true)', t.id('pedido')), '%não encontrado%');

select t.as_user(t.id('leo'));
select t.eq('chave só vale uma vez', public.redeem_invite(t.get('chave'), 'none') ->> 'status', 'invalid');

select t.as_user(t.id('cris'));
select t.eq('grupo vê o nome de quem pediu', public.my_home() #>> '{groups,0,invites,0,requester}', 'Ana');
select public.answer_invite(t.id('pedido'), true);
select t.eq('confirmado, são duas pessoas', jsonb_array_length(public.my_home() #> '{groups,0,members}'), 2);
select t.fails('pedido não é respondido duas vezes', format('select public.answer_invite(%L, false)', t.id('pedido')), '%já foi respondido%');

-- Recusa
select t.put('chave', public.create_invite(t.id('casal')) ->> 'code');
select t.as_user(t.id('leo'));
select public.redeem_invite(t.get('chave'), 'none');
select t.put('pedido', public.my_home() #>> '{requests,0,id}');
select t.as_user(t.id('ana'));
select t.eq('membro que usa chave do próprio grupo', public.redeem_invite(public.create_invite(t.id('casal')) ->> 'code', 'none') ->> 'status', 'already_member');
select public.answer_invite(t.id('pedido'), false);
select t.as_user(t.id('leo'));
select t.eq('recusado não entra', jsonb_array_length(public.my_home() -> 'groups'), 0);

-- Expirada e cancelada
select t.as_user(t.id('cris'));
select t.put('chave', public.create_invite(t.id('casal')) ->> 'code');
reset role;
update public.invites set expires_at = now() - interval '1 second' where code_hash = app.hash_code(t.get('chave'));
select t.as_user(t.id('leo'));
select t.eq('chave expirada é recusada', public.redeem_invite(t.get('chave'), 'none') ->> 'status', 'invalid');
select t.as_user(t.id('cris'));
select t.put('convite', public.create_invite(t.id('casal'))::text);
select public.cancel_invite((t.get('convite')::jsonb ->> 'id')::uuid);
select t.as_user(t.id('leo'));
select t.eq('chave cancelada é recusada', public.redeem_invite(t.get('convite')::jsonb ->> 'code', 'none') ->> 'status', 'invalid');

-- Limite de tentativas
select t.as_user(t.id('intruso'));
select public.redeem_invite('BBBBB-BBBBB', 'none') from generate_series(1, 9);
select t.eq('trava depois de 10 chaves erradas', public.redeem_invite('AAAAA-AAAAA', 'none') ->> 'status', 'blocked');
reset role;
select t.eq('perfil sem nome usa o começo do e-mail', (select name from public.profiles where id = t.id('intruso')), 'intruso');
