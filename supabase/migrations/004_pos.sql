-- Counter (POS): cashiers, shifts, sales, voids, cash-up. All money rules are enforced here, not in the browser.

create table if not exists public.staff (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.staff enable row level security;
create policy "staff read" on public.staff for select using (private.is_admin() or id = auth.uid()::text);
create policy "staff admin write" on public.staff for all using (private.is_admin()) with check (private.is_admin());

create table if not exists public.shifts (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.shifts enable row level security;
create policy "shifts read" on public.shifts for select using (private.is_admin() or data->>'staffId' = auth.uid()::text);
create index if not exists orders_shift_idx on public.orders ((data->>'shiftId'));

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

create or replace function private.is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select private.is_admin() or exists (select 1 from public.staff where id = auth.uid()::text and coalesce((data->>'active')::boolean, true));
$$;

-- Customers may not change their own points, except through a counter sale (flag set inside pos_sale / pos_void only).
create or replace function private.customers_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or private.is_admin() or current_setting('crunchi.pos', true) = '1' then return new; end if;
  if new.id <> old.id or (new.data - 'name' - 'birthday' - 'addresses') <> (old.data - 'name' - 'birthday' - 'addresses') then
    raise exception 'You can only change your name, birthday and addresses.';
  end if;
  if length(coalesce(new.data->>'name', '')) not between 1 and 60 then raise exception 'Please enter a name (up to 60 characters).'; end if;
  if coalesce(old.data->>'birthday', '') <> '' and new.data->>'birthday' is distinct from old.data->>'birthday' then raise exception 'Birthday can only be set once.'; end if;
  if new.data ? 'addresses' then
    if jsonb_typeof(new.data->'addresses') <> 'array' or jsonb_array_length(new.data->'addresses') > 10 then
      raise exception 'You can save up to 10 addresses.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(new.data->'addresses') a
      where jsonb_typeof(a) <> 'object'
         or exists (select 1 from jsonb_object_keys(a) k where k not in ('id', 'label', 'area', 'details', 'lat', 'lng'))
         or length(coalesce(a->>'id', '')) not between 1 and 20
         or length(coalesce(a->>'label', '')) not between 1 and 30
         or length(coalesce(a->>'area', '')) > 80
         or length(coalesce(a->>'details', '')) not between 1 and 200
         or (a ? 'lat' and jsonb_typeof(a->'lat') not in ('number', 'null'))
         or (a ? 'lng' and jsonb_typeof(a->'lng') not in ('number', 'null'))
    ) then
      raise exception 'Please check the address: a name (up to 30 characters) and details (up to 200) are required.';
    end if;
  end if;
  return new;
end $$;

-- Counter sales should not ping the owner's phone like online orders do.
create or replace function private.on_order() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; summary text;
begin
  if new.data->>'source' = 'pos' then return new; end if;
  select string_agg((x->>'q') || '× ' || (x->>'name'), ', ') into summary from jsonb_array_elements(new.data->'items') x;
  for a in select id from public.admins loop
    perform private.notify(a.id, 'order', '🛎 New order #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      '🛎 طلب جديد #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      coalesce(new.data->>'name', '') || ' · ' || coalesce(new.data->>'mode', '') || ' · ' || left(coalesce(summary, ''), 120), null, 'admin.html#orders');
  end loop; return new;
end $$;

create or replace function private.staff_name(p_uid text) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select data->>'name' from public.staff where id = p_uid), ''), (select data->>'name' from public.customers where id = p_uid), 'Owner');
$$;
create or replace function private.num(j jsonb, k text) returns numeric language sql immutable set search_path = pg_catalog as $$
  select case when jsonb_typeof(j->k) = 'number' then greatest((j->>k)::numeric, 0) else 0 end;
$$;
create or replace function private.ms(t timestamptz) returns bigint language sql immutable set search_path = pg_catalog as $$ select floor(extract(epoch from t) * 1000)::bigint $$;

create or replace function public.pos_me() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me text := auth.uid()::text; sh jsonb;
begin
  if me is null or not private.is_staff() then return jsonb_build_object('staff', false); end if;
  select jsonb_build_object('id', id) || data into sh from public.shifts where data->>'staffId' = me and data->>'status' = 'open' order by updated_at desc limit 1;
  return jsonb_build_object('staff', true, 'admin', private.is_admin(), 'uid', me, 'name', private.staff_name(me), 'shift', sh);
end $$;

create or replace function public.pos_open_shift(p_opening jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := auth.uid()::text; sh jsonb; nid text := replace(gen_random_uuid()::text, '-', '');
begin
  if not private.is_staff() then raise exception 'This account is not a cashier. Ask the owner to add you as staff.'; end if;
  select jsonb_build_object('id', id) || data into sh from public.shifts where data->>'staffId' = me and data->>'status' = 'open' limit 1;
  if sh is not null then return sh; end if;
  insert into public.shifts (id, data) values (nid, jsonb_build_object('staffId', me, 'staffName', private.staff_name(me), 'status', 'open',
    'opening', jsonb_build_object('usd', private.num(p_opening, 'usd'), 'lbp', private.num(p_opening, 'lbp')),
    'openedAt', jsonb_build_object('_ts', private.ms(now()))));
  return (select jsonb_build_object('id', id) || data from public.shifts where id = nid);
end $$;

create or replace function private.shift_summary(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  with sh as (select data from public.shifts where id = p_id),
  o as (select data d, data->>'status' st from public.orders where data->>'shiftId' = p_id and data->>'source' = 'pos'),
  ok as (select d from o where st = 'completed'),
  m as (select d->'payment'->>'method' k, sum((d->>'total')::numeric) v, count(*) n from ok group by 1)
  select jsonb_build_object(
    'sales', (select count(*) from ok),
    'gross', coalesce((select sum((d->>'subtotal')::numeric) from ok), 0),
    'discounts', coalesce((select sum(coalesce((d->'discount'->>'amount')::numeric, 0)) from ok), 0),
    'net', coalesce((select sum((d->>'total')::numeric) from ok), 0),
    'byMethod', coalesce((select jsonb_object_agg(k, jsonb_build_object('total', v, 'count', n)) from m), '{}'::jsonb),
    'cashIn', jsonb_build_object('usd', coalesce((select sum(private.num(d->'payment'->'cashIn', 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(d->'payment'->'cashIn', 'lbp')) from ok), 0)),
    'changeOut', jsonb_build_object('usd', coalesce((select sum(private.num(d->'payment'->'changeOut', 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(d->'payment'->'changeOut', 'lbp')) from ok), 0)),
    'voids', (select count(*) from o where st = 'cancelled'),
    'voidTotal', coalesce((select sum((d->>'total')::numeric) from o where st = 'cancelled'), 0),
    'expected', jsonb_build_object(
      'usd', (select private.num(data->'opening', 'usd') from sh) + coalesce((select sum(private.num(d->'payment'->'cashIn', 'usd')) - sum(private.num(d->'payment'->'changeOut', 'usd')) from ok), 0),
      'lbp', (select private.num(data->'opening', 'lbp') from sh) + coalesce((select sum(private.num(d->'payment'->'cashIn', 'lbp')) - sum(private.num(d->'payment'->'changeOut', 'lbp')) from ok), 0)));
$$;

create or replace function public.pos_shift_summary(p_id text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sh jsonb;
begin
  select jsonb_build_object('id', id) || data into sh from public.shifts where id = p_id;
  if sh is null or not private.is_staff() or (sh->>'staffId' <> auth.uid()::text and not private.is_admin()) then raise exception 'Shift not found.'; end if;
  return sh || jsonb_build_object('summary', private.shift_summary(p_id));
end $$;

create or replace function public.pos_close_shift(p_id text, p_counted jsonb, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare sh jsonb; s jsonb; c jsonb := jsonb_build_object('usd', private.num(p_counted, 'usd'), 'lbp', private.num(p_counted, 'lbp'));
begin
  select jsonb_build_object('id', id) || data into sh from public.shifts where id = p_id for update;
  if sh is null or not private.is_staff() or (sh->>'staffId' <> auth.uid()::text and not private.is_admin()) then raise exception 'Shift not found.'; end if;
  if sh->>'status' <> 'open' then raise exception 'This shift is already closed.'; end if;
  s := private.shift_summary(p_id);
  update public.shifts set updated_at = now(), data = data || jsonb_build_object('status', 'closed', 'closedAt', jsonb_build_object('_ts', private.ms(now())),
    'closedBy', private.staff_name(auth.uid()::text), 'counted', c, 'summary', s, 'note', left(coalesce(p_note, ''), 300),
    'diff', jsonb_build_object('usd', (c->>'usd')::numeric - (s->'expected'->>'usd')::numeric, 'lbp', (c->>'lbp')::numeric - (s->'expected'->>'lbp')::numeric))
  where id = p_id;
  return (select jsonb_build_object('id', id) || data from public.shifts where id = p_id);
end $$;

create or replace function public.pos_find_customer(p_q text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := upper(trim(coalesce(p_q, ''))); digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); rid text; rd jsonb;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  if q ~ '^CR-?\d+$' then
    select id, data into rid, rd from public.customers where data->>'memberId' = 'CR-' || lpad(regexp_replace(q, '\D', '', 'g'), 5, '0');
  elsif length(digits) >= 7 then
    if digits like '961%' then digits := '+' || digits; else digits := '+961' || ltrim(digits, '0'); end if;
    select id, data into rid, rd from public.customers where data->>'phone' = digits;
  end if;
  if rid is null then return null; end if;
  return jsonb_build_object('uid', rid, 'name', rd->>'name', 'memberId', rd->>'memberId', 'points', coalesce((rd->>'points')::int, 0));
end $$;

create or replace function public.pos_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := auth.uid()::text; sid text := p->>'id'; sh record; site jsonb; ln jsonb; sub numeric := 0; d jsonb := coalesce(p->'discount', '{}'::jsonb);
  damt numeric := 0; tot numeric; pay jsonb := coalesce(p->'payment', '{}'::jsonb); meth text; rate numeric; cin jsonb; cout jsonb; net numeric;
  cuid text := nullif(p->>'customerUid', ''); cdata jsonb; rd jsonb := p->'redeem'; rpts int := 0; pts int := 0; bal int; n bigint; rno text; at bigint; maxpct numeric; ex jsonb;
begin
  if not private.is_staff() then raise exception 'Only cashiers can record sales.'; end if;
  if sid is null or sid !~ '^[a-z0-9-]{8,40}$' then raise exception 'Invalid sale id.'; end if;
  select data into ex from public.orders where id = sid;
  if ex is not null then -- already synced (offline retry)
    return jsonb_build_object('id', sid, 'receiptNo', ex->>'receiptNo', 'total', ex->'total', 'pointsGiven', ex->'pointsGiven', 'duplicate', true);
  end if;
  select * into sh from public.shifts where id = p->>'shiftId' for update;
  if sh.id is null or sh.data->>'status' <> 'open' then raise exception 'This shift is closed. Open a new shift to keep selling.'; end if;
  if sh.data->>'staffId' <> me and not private.is_admin() then raise exception 'This shift belongs to another cashier.'; end if;

  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') not between 1 and 100 then raise exception 'The sale has no items.'; end if;
  for ln in select * from jsonb_array_elements(p->'items') loop
    if jsonb_typeof(ln->'price') <> 'number' or (ln->>'price')::numeric not between 0 and 1000 or jsonb_typeof(ln->'q') <> 'number'
       or (ln->>'q')::numeric <> floor((ln->>'q')::numeric) or (ln->>'q')::int not between 1 and 99 or length(coalesce(ln->>'name', '')) not between 1 and 160 then
      raise exception 'Invalid item in the sale.';
    end if;
    sub := sub + (ln->>'price')::numeric * (ln->>'q')::int;
  end loop;
  sub := round(sub, 2);

  select data into site from public.settings where id = 'site';
  if jsonb_typeof(d->'value') = 'number' and (d->>'value')::numeric > 0 then
    damt := case when d->>'type' = 'pct' then round(sub * least((d->>'value')::numeric, 100) / 100, 2) else least(round((d->>'value')::numeric, 2), sub) end;
    maxpct := coalesce((site->'pos'->>'maxDiscountPct')::numeric, 20);
    if not private.is_admin() and damt > round(sub * maxpct / 100, 2) + 0.001 then raise exception 'Discounts above % percent need the owner.', maxpct; end if;
    if length(trim(coalesce(d->>'reason', ''))) = 0 then raise exception 'Please write a reason for the discount.'; end if;
  end if;
  tot := round(sub - damt, 2);

  meth := coalesce(pay->>'method', 'cash');
  if meth not in ('cash', 'whish', 'card') then raise exception 'Unknown payment method.'; end if;
  rate := case when jsonb_typeof(pay->'rate') = 'number' and (pay->>'rate')::numeric > 0 then (pay->>'rate')::numeric else coalesce((site->'pos'->>'lbpRate')::numeric, 89500) end;
  cin := jsonb_build_object('usd', private.num(pay->'cashIn', 'usd'), 'lbp', private.num(pay->'cashIn', 'lbp'));
  cout := jsonb_build_object('usd', private.num(pay->'changeOut', 'usd'), 'lbp', private.num(pay->'changeOut', 'lbp'));
  if meth = 'cash' then
    net := (cin->>'usd')::numeric + (cin->>'lbp')::numeric / rate - (cout->>'usd')::numeric - (cout->>'lbp')::numeric / rate;
    if net < tot - 0.15 then raise exception 'Cash received is less than the total.'; end if;
  else
    cin := '{"usd":0,"lbp":0}'; cout := '{"usd":0,"lbp":0}';
  end if;

  perform set_config('crunchi.pos', '1', true);
  if cuid is not null then
    select data into cdata from public.customers where id = cuid for update;
    if cdata is null then raise exception 'Customer not found.'; end if;
    if rd is not null and jsonb_typeof(rd) = 'object' then
      rpts := coalesce((rd->>'points')::int, 0);
      if rpts <= 0 or not exists (select 1 from jsonb_array_elements(coalesce(site->'rewards', '[]'::jsonb)) r where r->>'label' = rd->>'label' and (r->>'points')::int = rpts) then
        raise exception 'This reward does not exist anymore.';
      end if;
      if coalesce((cdata->>'points')::int, 0) < rpts then raise exception 'The customer does not have enough points for this reward.'; end if;
    else rd := null; end if;
    pts := floor(tot * coalesce((site->>'pointsPerDollar')::numeric, 0));
    bal := coalesce((cdata->>'points')::int, 0) - rpts + pts;
    update public.customers set updated_at = now(), data = data || jsonb_build_object('points', bal) where id = cuid;
  end if;
  perform set_config('crunchi.pos', '', true);
  if cuid is null then rd := null; end if;

  update public.counters set data = jsonb_set(data, '{next}', to_jsonb(coalesce((data->>'next')::bigint, 1) + 1)) where id = 'receipts' returning (data->>'next')::bigint - 1 into n;
  if n is null then insert into public.counters (id, data) values ('receipts', '{"next":2}'); n := 1; end if;
  rno := 'R' || lpad(n::text, 6, '0');
  at := case when jsonb_typeof(p->'at') = 'number' then least(greatest((p->>'at')::bigint, (sh.data->'openedAt'->>'_ts')::bigint), private.ms(now()) + 60000) else private.ms(now()) end;

  insert into public.orders (id, data) values (sid, jsonb_build_object(
    'source', 'pos', 'mode', 'Counter', 'status', 'completed', 'paid', true, 'receiptNo', rno,
    'items', p->'items', 'subtotal', sub, 'total', tot,
    'discount', jsonb_build_object('type', coalesce(d->>'type', 'amt'), 'value', coalesce(d->'value', '0'::jsonb), 'amount', damt, 'reason', left(coalesce(d->>'reason', ''), 120)),
    'payment', jsonb_build_object('method', meth, 'cashIn', cin, 'changeOut', cout, 'rate', rate, 'ref', left(coalesce(pay->>'ref', ''), 60)),
    'shiftId', sh.id, 'staffId', me, 'staffName', private.staff_name(me),
    'uid', coalesce(cuid, ''), 'name', coalesce(cdata->>'name', 'Walk-in'), 'memberId', coalesce(cdata->>'memberId', ''),
    'pointsAwarded', true, 'pointsGiven', pts, 'redeem', rd, 'note', left(coalesce(p->>'note', ''), 200),
    'offline', coalesce((p->>'offline')::boolean, false), 'createdAt', jsonb_build_object('_ts', at)));
  return jsonb_build_object('id', sid, 'receiptNo', rno, 'subtotal', sub, 'discount', damt, 'total', tot, 'pointsGiven', pts, 'redeemed', rpts,
    'customerPoints', bal, 'customerName', cdata->>'name', 'memberId', cdata->>'memberId');
end $$;

create or replace function public.pos_void(p_id text, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o jsonb; sh jsonb; back int;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Please write why this sale is cancelled.'; end if;
  select data into o from public.orders where id = p_id for update;
  if o is null or o->>'source' <> 'pos' then raise exception 'Sale not found.'; end if;
  if o->>'status' <> 'completed' then raise exception 'This sale is already cancelled.'; end if;
  select data into sh from public.shifts where id = o->>'shiftId';
  if not private.is_admin() and (sh->>'status' <> 'open' or sh->>'staffId' <> auth.uid()::text) then
    raise exception 'Only the owner can cancel a sale from a closed shift or another cashier.';
  end if;
  update public.orders set updated_at = now(), data = data || jsonb_build_object('status', 'cancelled',
    'void', jsonb_build_object('by', private.staff_name(auth.uid()::text), 'reason', left(p_reason, 200), 'at', jsonb_build_object('_ts', private.ms(now())))) where id = p_id;
  if coalesce(o->>'uid', '') <> '' then
    back := coalesce((o->'redeem'->>'points')::int, 0) - coalesce((o->>'pointsGiven')::int, 0);
    perform set_config('crunchi.pos', '1', true);
    update public.customers set updated_at = now(), data = data || jsonb_build_object('points', greatest(coalesce((data->>'points')::int, 0) + back, 0)) where id = o->>'uid';
    perform set_config('crunchi.pos', '', true);
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.pos_me(), public.pos_open_shift(jsonb), public.pos_shift_summary(text), public.pos_close_shift(text, jsonb, text),
  public.pos_find_customer(text), public.pos_sale(jsonb), public.pos_void(text, text) from public, anon;
grant execute on function public.pos_me(), public.pos_open_shift(jsonb), public.pos_shift_summary(text), public.pos_close_shift(text, jsonb, text),
  public.pos_find_customer(text), public.pos_sale(jsonb), public.pos_void(text, text) to authenticated;

insert into public.counters (id, data) values ('receipts', '{"next":1}') on conflict (id) do nothing;
alter publication supabase_realtime add table public.shifts;

-- Cashiers can read their own counter sales (Sales list, reprints).
create policy "orders cashier read own counter sales" on public.orders for select
  using (data->>'source' = 'pos' and data->>'staffId' = auth.uid()::text and private.is_staff());

-- Member lookup also accepts just the number (42 -> CR-00042).
create or replace function public.pos_find_customer(p_q text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := upper(regexp_replace(trim(coalesce(p_q, '')), '\s', '', 'g')); digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); rid text; rd jsonb;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  if q ~ '^(CR-?)?\d{1,6}$' then
    select id, data into rid, rd from public.customers where data->>'memberId' = 'CR-' || lpad(digits, 5, '0');
  elsif length(digits) >= 7 then
    if digits like '961%' then digits := '+' || digits; else digits := '+961' || ltrim(digits, '0'); end if;
    select id, data into rid, rd from public.customers where data->>'phone' = digits;
  end if;
  if rid is null then return null; end if;
  return jsonb_build_object('uid', rid, 'name', rd->>'name', 'memberId', rd->>'memberId', 'points', coalesce((rd->>'points')::int, 0));
end $$;
