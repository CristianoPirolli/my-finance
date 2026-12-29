-- Módulo: compras (conversa com itens que dá para marcar).

create table public.shopping_messages (
  -- O id vem do celular: reenviar a mesma mensagem não duplica.
  id uuid primary key,
  group_id uuid not null references public.groups on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('item', 'note')),
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  checked_by uuid references public.profiles on delete set null,
  -- Preenchido quando a notificação já saiu.
  notified_at timestamptz
);
create index shopping_group on public.shopping_messages (group_id, created_at desc);
create index shopping_pending_push on public.shopping_messages (group_id, author_id) where notified_at is null;

-- p_messages: [{id, body}]
create function public.send_shopping(p_group uuid, p_kind text, p_messages jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_message record;
begin
  perform app.require_member(p_group);
  if p_kind is null or p_kind not in ('item', 'note') then raise exception 'Escolha item ou recado.'; end if;
  if jsonb_typeof(p_messages) is distinct from 'array' or jsonb_array_length(p_messages) not between 1 and 50 then
    raise exception 'Envie de 1 a 50 itens por vez.';
  end if;
  for v_message in select * from jsonb_to_recordset(p_messages) as m(id uuid, body text) loop
    if char_length(btrim(coalesce(v_message.body, ''))) not between 1 and 300 then
      raise exception 'Cada mensagem pode ter de 1 a 300 letras.';
    end if;
    insert into public.shopping_messages (id, group_id, author_id, kind, body, created_at)
    values (v_message.id, p_group, auth.uid(), p_kind, btrim(v_message.body), clock_timestamp())
    on conflict (id) do nothing;
  end loop;
end $$;

-- Recebe o estado final, não um "inverter": repetir a chamada não desfaz nada.
create function public.set_item_checked(p_id uuid, p_checked boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.shopping_messages
                 where id = p_id and kind = 'item' and app.is_member(group_id)) then
    raise exception 'Item não encontrado.' using errcode = 'P0002';
  end if;
  update public.shopping_messages
  set checked_at = case when p_checked then now() end,
      checked_by = case when p_checked then auth.uid() end
  -- Se já estava marcado, fica o nome de quem pegou primeiro.
  where id = p_id and (checked_at is not null) is distinct from p_checked;
end $$;

create function public.delete_shopping(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.shopping_messages
  where id = p_id and author_id = auth.uid() and app.is_member(group_id);
  if not found then raise exception 'Só quem escreveu pode apagar.'; end if;
end $$;

-- As últimas 200 mensagens e todo item que ainda falta, mesmo antigo.
create function public.list_shopping(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.require_member(p_group);
  return (
    with recent as (
      (select * from public.shopping_messages where group_id = p_group
       order by created_at desc limit 200)
      union
      select * from public.shopping_messages
      where group_id = p_group and kind = 'item' and checked_at is null
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'body', r.body, 'created_at', r.created_at,
      'author_id', r.author_id, 'author', a.name,
      'checked', r.checked_at is not null, 'checked_by', c.name)
      order by r.created_at), '[]')
    from recent r
    join public.profiles a on a.id = r.author_id
    left join public.profiles c on c.id = r.checked_by);
end $$;
