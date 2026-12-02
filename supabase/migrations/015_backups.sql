-- Weekly snapshots of all business data (kept 8), owner can download any snapshot or take one now.
create extension if not exists pg_cron;
create table if not exists private.backups (id bigserial primary key, at timestamptz not null default now(), kind text not null default 'auto', bytes int, data jsonb not null);
revoke all on private.backups from public, anon, authenticated;

create or replace function private.take_backup(p_kind text default 'auto') returns bigint
language plpgsql security definer set search_path = public as $$
declare t text; snap jsonb := '{}'::jsonb; part jsonb; bid bigint;
begin
  foreach t in array array['settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','staff','shifts','ingredients','recipes','stock_moves','expenses'] loop
    execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''parent'', parent, ''data'', data, ''updated_at'', updated_at)), ''[]''::jsonb) from public.%I', t) into part;
    snap := snap || jsonb_build_object(t, part);
  end loop;
  if to_regclass('public.promos') is not null then execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''data'', data)), ''[]''::jsonb) from public.promos' into part; snap := snap || jsonb_build_object('promos', part); end if;
  if to_regclass('public.config') is not null then execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''data'', data)), ''[]''::jsonb) from public.config' into part; snap := snap || jsonb_build_object('config', part); end if;
  insert into private.backups (kind, bytes, data) values (p_kind, length(snap::text), jsonb_build_object('app', 'crunchi', 'version', 1, 'takenAt', now(), 'tables', snap)) returning id into bid;
  delete from private.backups where id not in (select id from private.backups order by at desc limit 8);
  return bid;
end $$;

create or replace function public.admin_backup_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not private.is_admin() then raise exception 'Not allowed.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'kind', kind, 'bytes', bytes) order by at desc) from private.backups), '[]'::jsonb);
end $$;

create or replace function public.admin_backup_get(p_id bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bid bigint := p_id;
begin
  if not private.is_admin() then raise exception 'Not allowed.'; end if;
  if bid is null then bid := private.take_backup('manual'); end if;
  return (select data from private.backups where id = bid);
end $$;
revoke all on function public.admin_backup_list() from public, anon; grant execute on function public.admin_backup_list() to authenticated;
revoke all on function public.admin_backup_get(bigint) from public, anon; grant execute on function public.admin_backup_get(bigint) to authenticated;

-- Sundays 04:00 Beirut (02:00 UTC)
select cron.schedule('crunchi-weekly-backup', '0 2 * * 0', $c$select private.take_backup('auto')$c$);
