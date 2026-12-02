-- Errors from customers' phones, the counter and admin, so problems are visible to the owner.
create table if not exists public.client_errors (id text primary key default replace(gen_random_uuid()::text, '-', ''), parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.client_errors enable row level security;
create policy "client errors admin read" on public.client_errors for select using (private.is_admin());
create policy "client errors admin delete" on public.client_errors for delete using (private.is_admin());

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts','ingredients','recipes','stock_moves','expenses','client_errors') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

create or replace function public.log_client_error(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare msg text := left(coalesce(p->>'message', ''), 500); pg text := left(coalesce(p->>'page', ''), 40); ex text;
begin
  if length(trim(msg)) = 0 then return; end if;
  if (select count(*) from public.client_errors where updated_at > now() - interval '1 hour') > 300 then return; end if;
  select id into ex from public.client_errors where data->>'message' = msg and data->>'page' = pg and updated_at > now() - interval '30 minutes' limit 1;
  if ex is not null then
    update public.client_errors set updated_at = now(), data = data || jsonb_build_object('count', coalesce((data->>'count')::int, 1) + 1, 'last', jsonb_build_object('_ts', private.ms(now()))) where id = ex;
    return;
  end if;
  insert into public.client_errors (data) values (jsonb_build_object('message', msg, 'page', pg, 'source', left(coalesce(p->>'source', ''), 300),
    'stack', left(coalesce(p->>'stack', ''), 2000), 'ua', left(coalesce(p->>'ua', ''), 300), 'version', left(coalesce(p->>'version', ''), 20),
    'user', case when auth.uid() is null then '' else private.staff_name(auth.uid()::text) end, 'count', 1,
    'at', jsonb_build_object('_ts', private.ms(now())), 'last', jsonb_build_object('_ts', private.ms(now()))));
end $$;
revoke all on function public.log_client_error(jsonb) from public;
grant execute on function public.log_client_error(jsonb) to anon, authenticated;
