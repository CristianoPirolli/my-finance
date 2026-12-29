-- Módulo: backup dos dados da pessoa.

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select e.* from public.entries e
    where (e.group_id is null and e.owner_id = auth.uid()) or app.is_member(e.group_id)
  )
  select jsonb_build_object(
    'exported_at', now(),
    'home', public.my_home(),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(m) || jsonb_build_object('shares', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'basis_points', s.basis_points))
        from public.entry_shares s where s.entry_id = m.id), '[]'))) from mine m), '[]'),
    'months', coalesce((
      select jsonb_agg(to_jsonb(sm)) from public.series_months sm
      where sm.series_id in (select series_id from mine)), '[]'),
    'shopping', coalesce((
      select jsonb_agg(to_jsonb(s) - 'notified_at') from public.shopping_messages s
      where app.is_member(s.group_id)), '[]'))
$$;
