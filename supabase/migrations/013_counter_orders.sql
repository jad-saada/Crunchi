-- Orders taken at the counter for later (WhatsApp / phone / Instagram delivery or pickup).
-- They become open orders (source 'counter') handled exactly like app orders: prepare → ready → complete with payment.

create or replace function public.pos_create_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := auth.uid()::text; oid text := p->>'id'; ln jsonb; sub numeric := 0; site jsonb; mode text := coalesce(p->>'mode', 'Delivery');
  ch text := coalesce(nullif(p->>'channel', ''), 'whatsapp'); d jsonb := coalesce(p->'delivery', '{}'::jsonb); fee numeric := 0; area jsonb; cuid text := nullif(p->>'customerUid', ''); c jsonb; loc text;
begin
  if not private.is_staff() then raise exception 'Only cashiers can take orders.'; end if;
  if oid is null or oid !~ '^[a-z0-9-]{8,40}$' then raise exception 'Invalid order id.'; end if;
  if exists (select 1 from public.orders where id = oid) then return jsonb_build_object('id', oid, 'duplicate', true); end if;
  if mode not in ('Delivery', 'Pickup') then raise exception 'Choose delivery or pickup.'; end if;
  if ch not in ('walkin', 'whatsapp', 'phone', 'instagram') then ch := 'whatsapp'; end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') not between 1 and 100 then raise exception 'The order has no items.'; end if;
  for ln in select * from jsonb_array_elements(p->'items') loop
    if jsonb_typeof(ln->'price') <> 'number' or (ln->>'price')::numeric not between 0 and 1000 or jsonb_typeof(ln->'q') <> 'number'
       or (ln->>'q')::numeric <> floor((ln->>'q')::numeric) or (ln->>'q')::int not between 1 and 99 or length(coalesce(ln->>'name', '')) not between 1 and 160 then
      raise exception 'Invalid item in the order.';
    end if;
    sub := sub + (ln->>'price')::numeric * (ln->>'q')::int;
  end loop;
  if length(trim(coalesce(d->>'name', ''))) = 0 then raise exception 'Enter the customer''s name.'; end if;
  if length(regexp_replace(coalesce(d->>'phone', ''), '\D', '', 'g')) < 7 then raise exception 'Enter the customer''s phone number.'; end if;
  select data into site from public.settings where id = 'site';
  if mode = 'Delivery' then
    if length(trim(coalesce(d->>'address', ''))) = 0 then raise exception 'Enter the delivery address.'; end if;
    select a into area from jsonb_array_elements(coalesce(site->'delivery'->'areas', '[]'::jsonb)) a where trim(split_part(a->>'name', ' / ', 1)) = trim(coalesce(d->>'area', '')) limit 1;
    if area is null and jsonb_array_length(coalesce(site->'delivery'->'areas', '[]'::jsonb)) > 0 then raise exception 'Choose the delivery area.'; end if;
    fee := coalesce((area->>'fee')::numeric, 0);  -- fee always from the owner's settings, never typed
  end if;
  loc := case when coalesce(d->>'location', '') ~ '^https://(maps\.google\.com|www\.google\.com/maps|maps\.app\.goo\.gl|goo\.gl/maps)/' then left(d->>'location', 300) else '' end;
  if cuid is not null then select data into c from public.customers where id = cuid; if c is null then cuid := null; end if; end if;
  insert into public.orders (id, data) values (oid, jsonb_build_object(
    'source', 'counter', 'channel', ch, 'mode', mode, 'status', 'preparing', 'paid', false, 'payment', 'cash',
    'uid', coalesce(cuid, ''), 'memberId', coalesce(c->>'memberId', ''), 'name', left(trim(d->>'name'), 60), 'phone', left(trim(d->>'phone'), 30),
    'area', case when mode = 'Delivery' then left(coalesce(d->>'area', ''), 80) else '' end, 'address', case when mode = 'Delivery' then left(trim(d->>'address'), 300) else '' end, 'location', loc,
    'items', p->'items', 'subtotal', round(sub, 2), 'deliveryFee', fee, 'total', round(sub + fee, 2), 'notes', left(coalesce(p->>'note', ''), 200),
    'pointsAwarded', false, 'takenBy', private.staff_name(me), 'handledBy', private.staff_name(me), 'createdAt', jsonb_build_object('_ts', private.ms(now()))));
  return jsonb_build_object('id', oid, 'total', round(sub + fee, 2), 'deliveryFee', fee);
end $$;
revoke all on function public.pos_create_order(jsonb) from public, anon;
grant execute on function public.pos_create_order(jsonb) to authenticated;

-- Orders the cashier typed in don't need to ring the cashier's own phone.
create or replace function private.on_order() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; summary text;
begin
  if new.data->>'source' in ('pos', 'counter') then return new; end if;
  select string_agg((x->>'q') || '× ' || (x->>'name'), ', ') into summary from jsonb_array_elements(new.data->'items') x;
  for a in select id, 'admin.html#orders' link from public.admins
           union select s.id, 'pos.html#online' from public.staff s where coalesce((s.data->>'active')::boolean, true) and not exists (select 1 from public.admins x where x.id = s.id) loop
    perform private.notify(a.id, 'order', '🛎 New order #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      '🛎 طلب جديد #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      coalesce(new.data->>'name', '') || ' · ' || coalesce(new.data->>'mode', '') || ' · ' || left(coalesce(summary, ''), 120), null, a.link);
  end loop; return new;
end $$;
