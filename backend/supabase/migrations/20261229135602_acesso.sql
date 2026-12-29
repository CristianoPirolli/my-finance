-- Regras de acesso. Fica por último para valer sobre tudo o que veio antes.
--
-- 1. Ninguém escreve direto em tabela: só pelas funções acima.
-- 2. A leitura direta existe para o Realtime, e segue as regras abaixo.
-- 3. Só quem entrou na conta chama funções, e as internas ficam fora do alcance.

do $$
declare t text; f regprocedure;
begin
  foreach t in array array['profiles', 'groups', 'group_members', 'categories', 'invites',
    'invite_failures', 'entries', 'entry_shares', 'series_months', 'shopping_messages', 'push_subscriptions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;

  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
             and p.proowner = current_user::regrole
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- Funções criadas em migrações futuras também nascem fechadas.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

grant execute on function
  public.my_home(), public.create_group(text, text), public.set_sharing(uuid, text),
  public.leave_group(uuid), public.update_my_name(text),
  public.create_invite(uuid), public.redeem_invite(text, text),
  public.answer_invite(uuid, boolean), public.cancel_invite(uuid),
  public.save_entry(jsonb, date), public.stop_entry(uuid, date),
  public.set_card_bill(uuid, date, bigint), public.set_paid(uuid, date, boolean),
  public.month_overview(uuid, date), public.list_categories(uuid),
  public.add_category(uuid, text), public.change_category(uuid, text),
  public.send_shopping(uuid, text, jsonb), public.set_item_checked(uuid, boolean),
  public.delete_shopping(uuid), public.list_shopping(uuid),
  public.save_push_subscription(text, text, text), public.remove_push_subscription(text),
  public.export_my_data()
to authenticated;

-- Usadas pelas regras de leitura abaixo.
grant execute on function
  app.is_member(uuid), app.can_access_user(uuid, text[]), app.can_view_user(uuid),
  app.can_view_entry(uuid, uuid)
to authenticated;

grant execute on function public.claim_shopping_push(uuid, uuid, int) to service_role;
grant select, delete on public.push_subscriptions to service_role;

grant select on public.group_members, public.invites, public.entries,
  public.series_months, public.shopping_messages to authenticated;

create policy read_members on public.group_members for select to authenticated
  using (app.is_member(group_id));
create policy read_invites on public.invites for select to authenticated
  using (requested_by = (select auth.uid()) or app.is_member(group_id));
create policy read_entries on public.entries for select to authenticated
  using (app.can_view_entry(owner_id, group_id));
create policy read_series_months on public.series_months for select to authenticated
  using (exists (select 1 from public.entries e where e.series_id = series_months.series_id));
create policy read_shopping on public.shopping_messages for select to authenticated
  using (app.is_member(group_id));

-- Tabelas que avisam o app quando mudam.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;
alter publication supabase_realtime add table
  public.group_members, public.invites, public.entries, public.series_months, public.shopping_messages;
