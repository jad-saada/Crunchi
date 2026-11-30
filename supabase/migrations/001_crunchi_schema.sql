-- Crunchi app schema for Supabase.
-- Each collection is a table of (id, parent, data jsonb). Security is enforced with RLS + guard triggers.

-- ---------- tables ----------
do $$
declare t text;
begin
  foreach t in array array['settings','items','offers','customers','orders','posts','comments','feedback','admins','counters'] loop
    execute format('create table if not exists public.%I (id text primary key, parent text, data jsonb not null default ''{}''::jsonb, updated_at timestamptz not null default now())', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
create index if not exists comments_parent_idx on public.comments (parent);
create index if not exists orders_uid_idx on public.orders ((data->>'uid'));
create index if not exists orders_status_idx on public.orders ((data->>'status'));
create index if not exists posts_status_idx on public.posts ((data->>'status'));
create index if not exists customers_phone_idx on public.customers ((data->>'phone'));
create index if not exists customers_member_idx on public.customers ((data->>'memberId'));

-- Owner phone numbers: they become admins when they register. Not readable by anyone but the server.
create table if not exists public.owner_phones (phone text primary key);
alter table public.owner_phones enable row level security;

-- ---------- helpers ----------
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select auth.uid() is not null and exists (select 1 from public.admins where id = auth.uid()::text) $$;
create or replace function public.is_member() returns boolean language sql stable security definer set search_path = public as
$$ select auth.uid() is not null and exists (select 1 from public.customers where id = auth.uid()::text) $$;
create or replace function public.approval_on() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select (data->>'communityApproval')::boolean from public.settings where id = 'site'), true) $$;
create or replace function public.post_is_published(p text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.posts where id = p and data->>'status' = 'published') $$;
create or replace function public.own_completed_order(p text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.orders where id = p and data->>'uid' = auth.uid()::text and data->>'status' = 'completed') $$;

-- ---------- policies ----------
-- menu content: everyone reads, admins write
do $$
declare t text;
begin
  foreach t in array array['settings','items','offers'] loop
    execute format('create policy "%1$s read" on public.%1$I for select using (true)', t);
    execute format('create policy "%1$s admin write" on public.%1$I for all using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

create policy "admins read" on public.admins for select using (public.is_admin() or id = auth.uid()::text);
create policy "admins write" on public.admins for all using (public.is_admin()) with check (public.is_admin());
create policy "counters admin" on public.counters for all using (public.is_admin()) with check (public.is_admin());

create policy "customers read" on public.customers for select using (public.is_admin() or id = auth.uid()::text);
create policy "customers update" on public.customers for update using (public.is_admin() or id = auth.uid()::text) with check (public.is_admin() or id = auth.uid()::text);
create policy "customers admin insert" on public.customers for insert with check (public.is_admin());
create policy "customers admin delete" on public.customers for delete using (public.is_admin());

create policy "orders read" on public.orders for select using (public.is_admin() or data->>'uid' = auth.uid()::text);
create policy "orders create" on public.orders for insert with check (
  public.is_member() and data->>'uid' = auth.uid()::text and data->>'status' = 'new'
  and coalesce((data->>'pointsAwarded')::boolean, false) = false and coalesce((data->>'paid')::boolean, false) = false
  and coalesce(data->>'payment', 'cash') in ('cash', 'whish')
  and jsonb_typeof(data->'items') = 'array' and jsonb_array_length(data->'items') between 1 and 50);
create policy "orders admin update" on public.orders for update using (public.is_admin()) with check (public.is_admin());
create policy "orders admin delete" on public.orders for delete using (public.is_admin());

create policy "posts read" on public.posts for select using (data->>'status' = 'published' or public.is_admin() or data->>'uid' = auth.uid()::text);
create policy "posts create" on public.posts for insert with check (
  public.is_admin() or (
    public.is_member() and data->>'uid' = auth.uid()::text
    and coalesce((data->>'official')::boolean, false) = false and coalesce((data->>'pinned')::boolean, false) = false
    and coalesce(data->>'offerId', '') = '' and coalesce(data->>'award', '') = ''
    and coalesce(jsonb_array_length(data->'likes'), 0) = 0 and coalesce((data->>'commentCount')::int, 0) = 0
    and length(coalesce(data->>'text', '')) <= 1000
    and coalesce((data->>'rating')::int, 0) between 0 and 5
    and (data->>'status' = 'pending' or (data->>'status' = 'published' and not public.approval_on()))));
create policy "posts update" on public.posts for update using (public.is_admin() or (public.is_member() and data->>'status' = 'published')) with check (public.is_admin() or public.is_member());
create policy "posts delete" on public.posts for delete using (public.is_admin() or data->>'uid' = auth.uid()::text);

create policy "comments read" on public.comments for select using (true);
create policy "comments create" on public.comments for insert with check (
  public.is_admin() or (
    public.is_member() and data->>'uid' = auth.uid()::text and coalesce((data->>'official')::boolean, false) = false
    and data->>'status' = 'published' and length(coalesce(data->>'text', '')) between 1 and 500
    and public.post_is_published(parent)));
create policy "comments admin update" on public.comments for update using (public.is_admin()) with check (public.is_admin());
create policy "comments delete" on public.comments for delete using (public.is_admin() or data->>'uid' = auth.uid()::text);

create policy "feedback read" on public.feedback for select using (public.is_admin() or data->>'uid' = auth.uid()::text);
create policy "feedback create" on public.feedback for insert with check (
  public.is_member() and data->>'uid' = auth.uid()::text and data->>'orderId' = id and public.own_completed_order(id)
  and coalesce((data->>'rating')::int, 0) between 1 and 5 and length(coalesce(data->>'text', '')) <= 1000);
create policy "feedback admin delete" on public.feedback for delete using (public.is_admin());

-- ---------- guard triggers (what a customer may change) ----------
create or replace function public.customers_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.id <> old.id or (new.data - 'name' - 'birthday') <> (old.data - 'name' - 'birthday') then raise exception 'You can only change your name and birthday.'; end if;
  if length(coalesce(new.data->>'name', '')) not between 1 and 60 then raise exception 'Please enter a name (up to 60 characters).'; end if;
  if coalesce(old.data->>'birthday', '') <> '' and new.data->>'birthday' is distinct from old.data->>'birthday' then raise exception 'Birthday can only be set once.'; end if;
  return new;
end $$;
create trigger customers_guard before update on public.customers for each row execute function public.customers_guard();

create or replace function public.posts_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare me jsonb := to_jsonb(auth.uid()::text); added int; removed int;
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.id <> old.id or (new.data - 'likes' - 'commentCount') <> (old.data - 'likes' - 'commentCount') then raise exception 'Not allowed.'; end if;
  select count(*) into added from jsonb_array_elements(coalesce(new.data->'likes', '[]')) e where not coalesce(old.data->'likes', '[]') @> jsonb_build_array(e) and e <> me;
  select count(*) into removed from jsonb_array_elements(coalesce(old.data->'likes', '[]')) e where not coalesce(new.data->'likes', '[]') @> jsonb_build_array(e) and e <> me;
  if added > 0 or removed > 0 then raise exception 'You can only like or unlike for yourself.'; end if;
  if coalesce((new.data->>'commentCount')::int, 0) not in (coalesce((old.data->>'commentCount')::int, 0), coalesce((old.data->>'commentCount')::int, 0) + 1) then raise exception 'Not allowed.'; end if;
  return new;
end $$;
create trigger posts_guard before update on public.posts for each row execute function public.posts_guard();

-- ---------- generic document API used by the app ----------
create or replace function public.fs_table(p text) returns text language plpgsql immutable as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- applies {"__sts":1} (server time), {"__inc":n}, {"__union":[..]}, {"__remove":[..]}
create or replace function public.fs_apply(cur jsonb, patch jsonb) returns jsonb language plpgsql volatile as $$
declare k text; v jsonb; res jsonb := coalesce(cur, '{}'::jsonb);
begin
  for k, v in select * from jsonb_each(coalesce(patch, '{}'::jsonb)) loop
    if jsonb_typeof(v) = 'object' and v ? '__sts' then
      res := res || jsonb_build_object(k, jsonb_build_object('_ts', floor(extract(epoch from clock_timestamp()) * 1000)));
    elsif jsonb_typeof(v) = 'object' and v ? '__inc' then
      res := res || jsonb_build_object(k, coalesce((res->>k)::numeric, 0) + (v->>'__inc')::numeric);
    elsif jsonb_typeof(v) = 'object' and v ? '__union' then
      res := res || jsonb_build_object(k, coalesce((select jsonb_agg(distinct e) from jsonb_array_elements(coalesce(res->k, '[]'::jsonb) || (v->'__union')) e), '[]'::jsonb));
    elsif jsonb_typeof(v) = 'object' and v ? '__remove' then
      res := res || jsonb_build_object(k, coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(res->k, '[]'::jsonb)) e where not (v->'__remove') @> jsonb_build_array(e)), '[]'::jsonb));
    else
      res := res || jsonb_build_object(k, v);
    end if;
  end loop;
  return res;
end $$;

create or replace function public.fs_write(p_col text, p_id text, p_parent text, p_mode text, p_data jsonb)
returns text language plpgsql volatile security invoker set search_path = public as $$
declare t text := public.fs_table(p_col); nid text; n int; ex boolean;
begin
  if p_mode = 'delete' then
    execute format('delete from public.%I where id = %L', t, p_id);
    if t = 'posts' then delete from public.comments where parent = p_id; end if;
    return p_id;
  end if;
  if p_mode = 'add' then
    nid := coalesce(p_id, replace(gen_random_uuid()::text, '-', ''));
    execute format('insert into public.%I (id, parent, data) values (%L, %L, public.fs_apply(''{}''::jsonb, $1))', t, nid, p_parent) using p_data;
    return nid;
  end if;
  if p_mode = 'update' then
    execute format('update public.%I set data = public.fs_apply(data, $1), updated_at = now() where id = %L', t, p_id) using p_data;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Not found or not allowed'; end if;
    return p_id;
  end if;
  -- set (replace) / merge
  execute format('select exists (select 1 from public.%I where id = %L)', t, p_id) into ex;
  if not ex then
    execute format('insert into public.%I (id, parent, data) values (%L, %L, public.fs_apply(''{}''::jsonb, $1))', t, p_id, p_parent) using p_data;
  else
    execute format('update public.%I set data = public.fs_apply(%s, $1), updated_at = now() where id = %L', t, case when p_mode = 'merge' then 'data' else '''{}''::jsonb' end, p_id) using p_data;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Not allowed'; end if;
  end if;
  return p_id;
end $$;

create or replace function public.fs_query(p_col text, p_parent text default null, p_filters jsonb default '[]'::jsonb, p_orders jsonb default '[]'::jsonb, p_limit int default null)
returns setof jsonb language plpgsql stable security invoker set search_path = public as $$
declare t text := public.fs_table(p_col); w text := 'true'; o text := ''; f jsonb; fld text; op text; v jsonb;
begin
  if p_parent is not null then w := w || format(' and parent = %L', p_parent); end if;
  for f in select * from jsonb_array_elements(coalesce(p_filters, '[]'::jsonb)) loop
    fld := f->>0; op := f->>1; v := f->2;
    if fld = '__id' then w := w || format(' and id = %L', v #>> '{}');
    elsif op = '==' then w := w || format(' and data->%L = %L::jsonb', fld, v);
    elsif op = 'in' then w := w || format(' and (data->%L) in (select jsonb_array_elements(%L::jsonb))', fld, v);
    elsif op in ('>=', '<=', '>', '<') then
      if jsonb_typeof(v) = 'object' then w := w || format(' and (data->%L->>''_ts'')::numeric %s %s', fld, op, (v->>'_ts')::numeric);
      elsif jsonb_typeof(v) = 'number' then w := w || format(' and (data->>%L)::numeric %s %s', fld, op, (v #>> '{}')::numeric);
      else w := w || format(' and data->>%L %s %L', fld, op, v #>> '{}'); end if;
    elsif op = 'array-contains' then w := w || format(' and data->%L @> jsonb_build_array(%L::jsonb)', fld, v);
    else raise exception 'Unsupported operator %', op; end if;
  end loop;
  for f in select * from jsonb_array_elements(coalesce(p_orders, '[]'::jsonb)) loop
    o := o || case when o = '' then ' order by ' else ', ' end
      || format('coalesce(data->%L->''_ts'', data->%L) %s nulls last', f->>0, f->>0, case when f->>1 = 'desc' then 'desc' else 'asc' end);
  end loop;
  return query execute format('select jsonb_build_object(''id'', id, ''data'', data) from public.%I where %s%s%s', t, w, o,
    case when p_limit is not null then ' limit ' || greatest(p_limit, 0) else '' end);
end $$;

create or replace function public.fs_count(p_col text) returns bigint language plpgsql stable security invoker set search_path = public as $$
declare t text := public.fs_table(p_col); n bigint;
begin execute format('select count(*) from public.%I', t) into n; return n; end $$;

grant execute on function public.fs_write(text, text, text, text, jsonb), public.fs_query(text, text, jsonb, jsonb, int), public.fs_count(text) to anon, authenticated;

-- ---------- registration (called only by the server function) ----------
create or replace function public.create_customer(p_uid uuid, p_phone text, p_name text, p_birthday text, p_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare nxt int; mid text; is_owner boolean;
begin
  insert into public.counters (id, data) values ('members', '{"next": 1}') on conflict (id) do nothing;
  update public.counters set data = jsonb_build_object('next', (data->>'next')::int + 1) where id = 'members' returning (data->>'next')::int - 1 into nxt;
  mid := 'CR-' || lpad(nxt::text, 5, '0');
  insert into public.customers (id, data) values (p_uid::text, jsonb_build_object(
    'memberId', mid, 'phone', p_phone, 'name', left(p_name, 60), 'birthday', coalesce(p_birthday, ''), 'points', 0, 'birthdayUsedYear', 0,
    'termsAccepted', true, 'referredBy', left(coalesce(p_ref, ''), 12), 'referralDone', false,
    'createdAt', jsonb_build_object('_ts', floor(extract(epoch from now()) * 1000))));
  select exists (select 1 from public.owner_phones where phone = p_phone) into is_owner;
  if is_owner then
    insert into public.admins (id, data) values (p_uid::text, jsonb_build_object('phone', p_phone, 'name', p_name, 'addedAt', jsonb_build_object('_ts', floor(extract(epoch from now()) * 1000)))) on conflict do nothing;
  end if;
  return jsonb_build_object('memberId', mid, 'admin', is_owner);
end $$;
revoke all on function public.create_customer(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_customer(uuid, text, text, text, text) to service_role;
revoke execute on function public.is_admin(), public.is_member(), public.approval_on(), public.post_is_published(text), public.own_completed_order(text) from public;
grant execute on function public.is_admin(), public.is_member(), public.approval_on(), public.post_is_published(text), public.own_completed_order(text) to anon, authenticated, service_role;

-- ---------- live updates ----------
alter publication supabase_realtime add table public.settings, public.items, public.offers, public.customers, public.orders, public.posts, public.comments, public.feedback;

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "media upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'media' and (
    public.is_admin()
    or ((storage.foldername(name))[1] = 'posts' and (storage.foldername(name))[2] = auth.uid()::text)));
create policy "media admin manage" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_admin());
