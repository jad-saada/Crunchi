-- Notifications: in-app inbox + Web Push to phones.
create table if not exists public.notifications (id text primary key default replace(gen_random_uuid()::text, '-', ''), parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.notifications enable row level security;
create index if not exists notifications_uid_idx on public.notifications ((data->>'uid'));
drop policy if exists "notifications read" on public.notifications;
create policy "notifications read" on public.notifications for select using (data->>'uid' = 'all' or data->>'uid' = auth.uid()::text);
drop policy if exists "notifications admin write" on public.notifications;
create policy "notifications admin write" on public.notifications for all using (private.is_admin()) with check (private.is_admin());

-- Push subscriptions (one row per device). Only reachable through the functions below and by the server.
create table if not exists public.push_subs (id text primary key, uid text, sub jsonb not null, created_at timestamptz not null default now());
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;
create index if not exists push_subs_uid_idx on public.push_subs (uid);

-- Server-only settings (VAPID keys, hook secret). RLS on with no policies = only the service role can read.
create table if not exists public.push_config (k text primary key, v text not null);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
insert into public.push_config values ('vapid_public', 'BOY2FOnnEuyJvNvnSZSODWXXd0VpxwTX2KA6Kv-C46HGbiwVEAm1VNHX6qwKZROBrLuYUNKOBQyYMcl2Xen1WpE'), ('vapid_private', '<set in dashboard: VAPID private key>'), ('hook_secret', '<random secret>'), ('subject', 'mailto:crunchi.lb@gmail.com')
  on conflict (k) do update set v = excluded.v;

create or replace function public.save_push_sub(p_sub jsonb) returns void language plpgsql security definer set search_path = public as $$
declare ep text := p_sub->>'endpoint';
begin
  if ep is null or ep !~ '^https://' or length(ep) > 1000 or jsonb_typeof(p_sub->'keys') <> 'object' or length(p_sub::text) > 3000 then raise exception 'Invalid subscription'; end if;
  insert into public.push_subs (id, uid, sub) values (md5(ep), auth.uid()::text, jsonb_build_object('endpoint', ep, 'keys', p_sub->'keys'))
  on conflict (id) do update set uid = excluded.uid, sub = excluded.sub, created_at = now();
end $$;
create or replace function public.remove_push_sub(p_endpoint text) returns void language sql security definer set search_path = public as
$$ delete from public.push_subs where id = md5(p_endpoint) $$;
revoke all on function public.save_push_sub(jsonb), public.remove_push_sub(text) from public;
grant execute on function public.save_push_sub(jsonb), public.remove_push_sub(text) to anon, authenticated;

-- Let the app's generic API read the notifications collection.
create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- ---------- creating notifications ----------
create or replace function private.notify(p_uid text, p_type text, p_title text, p_title_ar text, p_body text, p_body_ar text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (data) values (jsonb_build_object('uid', p_uid, 'type', p_type, 'title', p_title, 'titleAr', coalesce(nullif(p_title_ar, ''), p_title),
    'body', p_body, 'bodyAr', coalesce(nullif(p_body_ar, ''), p_body), 'link', p_link, 'createdAt', jsonb_build_object('_ts', floor(extract(epoch from clock_timestamp()) * 1000))));
$$;
create or replace function private.en(s text) returns text language sql immutable as $$ select trim(split_part(coalesce(s, ''), ' / ', 1)) $$;
create or replace function private.ar(s text) returns text language sql immutable as $$ select trim(coalesce(nullif(split_part(coalesce(s, ''), ' / ', 2), ''), split_part(coalesce(s, ''), ' / ', 1))) $$;

create or replace function private.on_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.data->>'active')::boolean, true) and (tg_op = 'INSERT' or not coalesce((old.data->>'active')::boolean, true)) then
    perform private.notify('all', 'item', 'New on the menu: ' || private.en(new.data->>'name'), 'جديد في القائمة: ' || private.ar(new.data->>'name'),
      'Come try it today!', 'تعال وجرّبه اليوم!', '#sec-' || coalesce(new.data->>'section', ''));
  end if; return new;
end $$;
create or replace function private.on_offer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.data->>'active')::boolean, false) and (tg_op = 'INSERT' or not coalesce((old.data->>'active')::boolean, false)) then
    perform private.notify('all', 'offer', 'New offer: ' || private.en(new.data->>'title'), 'عرض جديد: ' || private.ar(new.data->>'title'),
      coalesce(new.data->>'desc', ''), coalesce(new.data->>'descAr', ''), '#offers');
  end if; return new;
end $$;
create or replace function private.on_post() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := coalesce(nullif(new.data->>'name', ''), 'Someone'); snippet text := left(coalesce(new.data->>'text', ''), 90);
begin
  if new.data->>'status' = 'published' and (tg_op = 'INSERT' or coalesce(old.data->>'status', '') <> 'published') then
    if coalesce((new.data->>'official')::boolean, false) then
      perform private.notify('all', 'post', 'Crunchi posted in the community', 'نشرت Crunchi في المجتمع', snippet, snippet, '#community');
    else
      perform private.notify('all', 'post', who || ' shared a new post', who || ' شارك منشوراً جديداً', snippet, snippet, '#community');
      if tg_op = 'UPDATE' and coalesce(new.data->>'uid', '') <> '' then
        perform private.notify(new.data->>'uid', 'approved', 'Your post is live!', 'منشورك أصبح منشوراً!', 'Thanks for sharing with the community.', 'شكراً لمشاركتك مع المجتمع.', '#community');
      end if;
    end if;
  end if; return new;
end $$;
create or replace function private.on_points() returns trigger language plpgsql security definer set search_path = public as $$
declare got int := coalesce((new.data->>'points')::int, 0) - case when tg_op = 'INSERT' then 0 else coalesce((old.data->>'points')::int, 0) end;
begin
  if got > 0 then
    perform private.notify(new.id, 'points', 'You received ' || got || ' points! 🎉', 'حصلت على ' || got || ' نقطة! 🎉',
      'Your balance is now ' || coalesce(new.data->>'points', '0') || ' points.', 'رصيدك الآن ' || coalesce(new.data->>'points', '0') || ' نقطة.', '#account');
  end if; return new;
end $$;
create or replace function private.on_order() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; summary text;
begin
  select string_agg((x->>'q') || '× ' || (x->>'name'), ', ') into summary from jsonb_array_elements(new.data->'items') x;
  for a in select id from public.admins loop
    perform private.notify(a.id, 'order', '🛎 New order #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      '🛎 طلب جديد #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      coalesce(new.data->>'name', '') || ' · ' || coalesce(new.data->>'mode', '') || ' · ' || left(coalesce(summary, ''), 120), null, 'admin.html#orders');
  end loop; return new;
end $$;

drop trigger if exists notify_item on public.items;
create trigger notify_item after insert or update on public.items for each row execute function private.on_item();
drop trigger if exists notify_offer on public.offers;
create trigger notify_offer after insert or update on public.offers for each row execute function private.on_offer();
drop trigger if exists notify_post on public.posts;
create trigger notify_post after insert or update on public.posts for each row execute function private.on_post();
drop trigger if exists notify_points on public.customers;
create trigger notify_points after insert or update on public.customers for each row execute function private.on_points();
drop trigger if exists notify_order on public.orders;
create trigger notify_order after insert on public.orders for each row execute function private.on_order();

-- ---------- sending to phones ----------
create or replace function private.push_out() returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(url := 'https://lzedaryvcgqbivzwyese.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('id', new.id, 'secret', (select v from public.push_config where k = 'hook_secret')),
    headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 20000);
  return new;
exception when others then return new; -- never block the original action because of a push problem
end $$;
drop trigger if exists push_out on public.notifications;
create trigger push_out after insert on public.notifications for each row execute function private.push_out();

do $$ begin
  begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
end $$;

alter function private.en(text) set search_path = pg_catalog;
alter function private.ar(text) set search_path = pg_catalog;
