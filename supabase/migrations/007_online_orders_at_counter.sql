-- Online (app) orders handled from the counter: cashiers can see and progress them; completing awards points;
-- cash taken for them at the counter is recorded on the open shift so the drawer count stays right.

create policy "orders cashier read app orders" on public.orders for select
  using (coalesce(data->>'source', '') <> 'pos' and private.is_staff());

create or replace function public.pos_order_action(p_id text, p_action text, p_settle jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := auth.uid()::text; o jsonb; c jsonb; site jsonb; rf jsonb; p int := 0; refuid text; bonus boolean := false; sh text; meth text; rate numeric; cin jsonb; cout jsonb; net numeric;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  select data into o from public.orders where id = p_id for update;
  if o is null or coalesce(o->>'source', '') = 'pos' then raise exception 'Order not found.'; end if;
  if p_action in ('preparing', 'ready') then
    if o->>'status' in ('completed', 'cancelled') then raise exception 'This order is already %.', o->>'status'; end if;
    update public.orders set updated_at = now(), data = data || jsonb_build_object('status', p_action, 'handledBy', private.staff_name(me)) where id = p_id;
  elsif p_action in ('paid', 'unpaid') then
    update public.orders set updated_at = now(), data = data || jsonb_build_object('paid', p_action = 'paid') where id = p_id;
  elsif p_action = 'cancelled' then
    if o->>'status' = 'completed' and not private.is_admin() then raise exception 'Only the owner can cancel a completed order.'; end if;
    update public.orders set updated_at = now(), data = data || jsonb_build_object('status', 'cancelled', 'handledBy', private.staff_name(me)) where id = p_id;
  elsif p_action = 'completed' then
    if o->>'status' = 'completed' then return jsonb_build_object('points', 0, 'already', true); end if;
    if o->>'status' = 'cancelled' then raise exception 'This order was cancelled.'; end if;
    select data into site from public.settings where id = 'site';
    -- payment taken at the counter (optional): recorded on the cashier's open shift
    if p_settle is not null and jsonb_typeof(p_settle) = 'object' then
      select id into sh from public.shifts where data->>'staffId' = me and data->>'status' = 'open' limit 1;
      if sh is null then raise exception 'Open a shift to take payment at the counter.'; end if;
      meth := coalesce(p_settle->>'method', 'cash');
      if meth not in ('cash', 'whish', 'card') then raise exception 'Unknown payment method.'; end if;
      rate := case when jsonb_typeof(p_settle->'rate') = 'number' and (p_settle->>'rate')::numeric > 0 then (p_settle->>'rate')::numeric else coalesce((site->'pos'->>'lbpRate')::numeric, 89500) end;
      cin := jsonb_build_object('usd', private.num(p_settle->'cashIn', 'usd'), 'lbp', private.num(p_settle->'cashIn', 'lbp'));
      cout := jsonb_build_object('usd', private.num(p_settle->'changeOut', 'usd'), 'lbp', private.num(p_settle->'changeOut', 'lbp'));
      if meth = 'cash' then
        net := (cin->>'usd')::numeric + (cin->>'lbp')::numeric / rate - (cout->>'usd')::numeric - (cout->>'lbp')::numeric / rate;
        if net < coalesce((o->>'total')::numeric, 0) - 0.15 then raise exception 'Cash received is less than the total.'; end if;
      else cin := '{"usd":0,"lbp":0}'; cout := '{"usd":0,"lbp":0}'; end if;
      o := o || jsonb_build_object('paid', true, 'shiftId', sh, 'settle', jsonb_build_object('method', meth, 'cashIn', cin, 'changeOut', cout, 'rate', rate, 'ref', left(coalesce(p_settle->>'ref', ''), 60), 'by', private.staff_name(me)));
    end if;
    -- points (same rule as the admin "Complete + points" button), once per order
    if not coalesce((o->>'pointsAwarded')::boolean, false) and coalesce(o->>'uid', '') <> '' then
      select data into c from public.customers where id = o->>'uid' for update;
      if c is not null then
        p := floor(coalesce((o->>'subtotal')::numeric, (o->>'total')::numeric, 0) * coalesce((site->>'pointsPerDollar')::numeric, 0));
        rf := coalesce(site->'referral', '{}'::jsonb);
        if coalesce((rf->>'enabled')::boolean, false) and coalesce(c->>'referredBy', '') <> '' and not coalesce((c->>'referralDone')::boolean, false) then
          select id into refuid from public.customers where data->>'memberId' = c->>'referredBy' and id <> o->>'uid' limit 1;
          bonus := refuid is not null;
        end if;
        perform set_config('crunchi.pos', '1', true);
        update public.customers set updated_at = now(), data = data || jsonb_build_object('points', coalesce((data->>'points')::int, 0) + p + case when bonus then coalesce((rf->>'newPoints')::int, 0) else 0 end, 'phoneVerified', true)
          || case when bonus then '{"referralDone":true}'::jsonb else '{}'::jsonb end where id = o->>'uid';
        if bonus then update public.customers set updated_at = now(), data = data || jsonb_build_object('points', coalesce((data->>'points')::int, 0) + coalesce((rf->>'referrerPoints')::int, 0)) where id = refuid; end if;
        perform set_config('crunchi.pos', '', true);
      end if;
      o := o || jsonb_build_object('pointsAwarded', true, 'pointsGiven', p);
    end if;
    update public.orders set updated_at = now(), data = o || jsonb_build_object('status', 'completed', 'handledBy', private.staff_name(me)) where id = p_id;
  else raise exception 'Unknown action.'; end if;
  return jsonb_build_object('points', p, 'referral', bonus);
end $$;
revoke all on function public.pos_order_action(text, text, jsonb) from public, anon;
grant execute on function public.pos_order_action(text, text, jsonb) to authenticated;

-- New online orders also alert active cashiers (not only owners).
create or replace function private.on_order() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; summary text;
begin
  if new.data->>'source' = 'pos' then return new; end if;
  select string_agg((x->>'q') || '× ' || (x->>'name'), ', ') into summary from jsonb_array_elements(new.data->'items') x;
  for a in select id, 'admin.html#orders' link from public.admins
           union select s.id, 'pos.html#online' from public.staff s where coalesce((s.data->>'active')::boolean, true) and not exists (select 1 from public.admins x where x.id = s.id) loop
    perform private.notify(a.id, 'order', '🛎 New order #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      '🛎 طلب جديد #' || upper(right(new.id, 5)) || ' · $' || coalesce(new.data->>'total', '0'),
      coalesce(new.data->>'name', '') || ' · ' || coalesce(new.data->>'mode', '') || ' · ' || left(coalesce(summary, ''), 120), null, a.link);
  end loop; return new;
end $$;

-- Shift totals include online orders settled at the counter during the shift (their cash goes in the drawer).
create or replace function private.shift_summary(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  with sh as (select data from public.shifts where id = p_id),
  o as (select data d, data->>'status' st, coalesce(data->>'source', '') = 'pos' ispos,
          coalesce(data->'payment'->>'method', data->'settle'->>'method', data->>'payment', 'cash') meth,
          coalesce(case when jsonb_typeof(data->'payment') = 'object' then data->'payment'->'cashIn' end, data->'settle'->'cashIn') cin,
          coalesce(case when jsonb_typeof(data->'payment') = 'object' then data->'payment'->'changeOut' end, data->'settle'->'changeOut') cout
        from public.orders where data->>'shiftId' = p_id),
  ok as (select * from o where st = 'completed'),
  m as (select meth k, sum((d->>'total')::numeric) v, count(*) n from ok group by 1),
  po as (select data e from public.expenses where data->>'shiftId' = p_id and data->>'paidFrom' = 'drawer'),
  pu as (select coalesce(sum(case when e->>'currency' = 'USD' then (e->>'amount')::numeric end), 0) usd, coalesce(sum(case when e->>'currency' = 'LBP' then (e->>'amount')::numeric end), 0) lbp, count(*) n from po)
  select jsonb_build_object(
    'sales', (select count(*) from ok),
    'online', jsonb_build_object('count', (select count(*) from ok where not ispos), 'total', coalesce((select sum((d->>'total')::numeric) from ok where not ispos), 0)),
    'gross', coalesce((select sum(coalesce((d->>'subtotal')::numeric, (d->>'total')::numeric)) from ok), 0),
    'discounts', coalesce((select sum(coalesce((d->'discount'->>'amount')::numeric, 0)) from ok), 0),
    'net', coalesce((select sum((d->>'total')::numeric) from ok), 0),
    'byMethod', coalesce((select jsonb_object_agg(k, jsonb_build_object('total', v, 'count', n)) from m), '{}'::jsonb),
    'cashIn', jsonb_build_object('usd', coalesce((select sum(private.num(cin, 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(cin, 'lbp')) from ok), 0)),
    'changeOut', jsonb_build_object('usd', coalesce((select sum(private.num(cout, 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(cout, 'lbp')) from ok), 0)),
    'paidOut', (select jsonb_build_object('usd', usd, 'lbp', lbp, 'count', n) from pu),
    'voids', (select count(*) from o where st = 'cancelled' and ispos),
    'voidTotal', coalesce((select sum((d->>'total')::numeric) from o where st = 'cancelled' and ispos), 0),
    'expected', jsonb_build_object(
      'usd', (select private.num(data->'opening', 'usd') from sh) + coalesce((select sum(private.num(cin, 'usd')) - sum(private.num(cout, 'usd')) from ok), 0) - (select usd from pu),
      'lbp', (select private.num(data->'opening', 'lbp') from sh) + coalesce((select sum(private.num(cin, 'lbp')) - sum(private.num(cout, 'lbp')) from ok), 0) - (select lbp from pu)));
$$;
