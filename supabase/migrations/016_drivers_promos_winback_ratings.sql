-- Drivers, promo codes, win-back messages, ratings.

-- Owner-only tables: promo codes, and private config (drivers, win-back, ratings)
create table if not exists public.promos (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists public.config (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.promos enable row level security;
alter table public.config enable row level security;
create policy "promos admin" on public.promos for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "config admin" on public.config for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "config staff read drivers" on public.config for select to authenticated using (id = 'drivers' and private.is_staff());

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts','ingredients','recipes','stock_moves','expenses','client_errors','promos','config') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- Stamp completion time (used by ratings), whoever completes the order
create or replace function private.orders_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.data->>'status' = 'completed' and (tg_op = 'INSERT' or old.data->>'status' is distinct from 'completed') and not (new.data ? 'completedAt') then
    new.data := new.data || jsonb_build_object('completedAt', private.ms(now()));
  end if;
  return new;
end $$;
create or replace trigger orders_stamp before insert or update on public.orders for each row execute function private.orders_stamp();

-- ---------- promo codes ----------
create or replace function private.promo_eval(p_code text, p_uid text, p_sub numeric) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_code, ''))); pr jsonb; used int; mine int; amt numeric;
begin
  if c = '' then return jsonb_build_object('ok', false, 'error', 'Enter a code.'); end if;
  select data into pr from public.promos where id = c;
  if pr is null or not coalesce((pr->>'active')::boolean, true) then return jsonb_build_object('ok', false, 'error', 'This code is not valid.'); end if;
  if coalesce(pr->>'expires', '') <> '' and (now() at time zone 'Asia/Beirut')::date > (pr->>'expires')::date then return jsonb_build_object('ok', false, 'error', 'This code has expired.'); end if;
  if coalesce((pr->>'minOrder')::numeric, 0) > coalesce(p_sub, 0) then return jsonb_build_object('ok', false, 'error', 'This code needs an order of at least $' || (pr->>'minOrder') || '.'); end if;
  if coalesce((pr->>'maxUses')::int, 0) > 0 then
    select count(*) into used from public.orders where data->>'promo' = c and coalesce(data->>'status', '') <> 'cancelled';
    if used >= (pr->>'maxUses')::int then return jsonb_build_object('ok', false, 'error', 'This code has been fully used.'); end if;
  end if;
  if coalesce((pr->>'perCustomer')::int, 1) > 0 and coalesce(p_uid, '') <> '' then
    select count(*) into mine from public.orders where data->>'promo' = c and data->>'uid' = p_uid and coalesce(data->>'status', '') <> 'cancelled';
    if mine >= coalesce((pr->>'perCustomer')::int, 1) then return jsonb_build_object('ok', false, 'error', 'You already used this code.'); end if;
  end if;
  amt := case when pr->>'type' = 'amount' then coalesce((pr->>'value')::numeric, 0) else round(coalesce(p_sub, 0) * least(100, greatest(0, coalesce((pr->>'value')::numeric, 0))) / 100, 2) end;
  amt := least(round(amt, 2), coalesce(p_sub, 0));
  return jsonb_build_object('ok', true, 'code', c, 'amount', amt, 'label', case when pr->>'type' = 'amount' then '$' || (pr->>'value') || ' off' else (pr->>'value') || '% off' end);
end $$;

create or replace function public.check_promo(p_code text, p_subtotal numeric) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not private.is_member() then raise exception 'Please sign in.'; end if;
  return private.promo_eval(p_code, auth.uid()::text, p_subtotal);
end $$;
revoke all on function public.check_promo(text, numeric) from public, anon; grant execute on function public.check_promo(text, numeric) to authenticated;

create or replace function private.orders_promo() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; sub numeric;
begin
  if coalesce(new.data->>'source', '') in ('pos', 'counter') then return new; end if;
  if coalesce(trim(new.data->>'promo'), '') = '' then
    if new.data ? 'discount' then new.data := new.data - 'discount' - 'promo'; end if;   -- discounts only come from codes
    return new;
  end if;
  sub := coalesce((new.data->>'subtotal')::numeric, 0);
  r := private.promo_eval(new.data->>'promo', new.data->>'uid', sub);
  if not (r->>'ok')::boolean then raise exception '%', r->>'error'; end if;
  new.data := new.data || jsonb_build_object('promo', r->>'code', 'discount', (r->>'amount')::numeric,
    'total', round(sub - (r->>'amount')::numeric + coalesce((new.data->>'deliveryFee')::numeric, 0), 2));
  return new;
end $$;
create or replace trigger orders_promo before insert on public.orders for each row execute function private.orders_promo();

-- ---------- drivers + order actions ----------
create or replace function public.pos_order_action(p_id text, p_action text, p_settle jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me text := auth.uid()::text; o jsonb; c jsonb; site jsonb; rf jsonb; p int := 0; refuid text; bonus boolean := false; sh text; meth text; rate numeric; cin jsonb; cout jsonb; net numeric; drv text;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  select data into o from public.orders where id = p_id for update;
  if o is null or coalesce(o->>'source', '') = 'pos' then raise exception 'Order not found.'; end if;
  if p_action in ('preparing', 'ready') then
    if o->>'status' in ('completed', 'cancelled') then raise exception 'This order is already %.', o->>'status'; end if;
    update public.orders set updated_at = now(), data = data || jsonb_build_object('status', p_action, 'handledBy', private.staff_name(me)) where id = p_id;
  elsif p_action = 'out' then
    if o->>'status' in ('completed', 'cancelled') then raise exception 'This order is already %.', o->>'status'; end if;
    if coalesce(o->>'mode', '') <> 'Delivery' then raise exception 'Only delivery orders go out with a driver.'; end if;
    drv := left(trim(coalesce(p_settle->>'driver', '')), 40);
    if drv = '' then raise exception 'Choose the driver.'; end if;
    update public.orders set updated_at = now(), data = data || jsonb_build_object('status', 'out', 'driver', drv, 'outAt', private.ms(now()), 'handledBy', private.staff_name(me)) where id = p_id;
  elsif p_action in ('paid', 'unpaid') then
    update public.orders set updated_at = now(), data = data || jsonb_build_object('paid', p_action = 'paid') where id = p_id;
  elsif p_action = 'cancelled' then
    if o->>'status' = 'completed' and not private.is_admin() then raise exception 'Only the owner can cancel a completed order.'; end if;
    update public.orders set updated_at = now(), data = data || jsonb_build_object('status', 'cancelled', 'handledBy', private.staff_name(me)) where id = p_id;
  elsif p_action = 'completed' then
    if o->>'status' = 'completed' then return jsonb_build_object('points', 0, 'already', true); end if;
    if o->>'status' = 'cancelled' then raise exception 'This order was cancelled.'; end if;
    select data into site from public.settings where id = 'site';
    if p_settle is not null and jsonb_typeof(p_settle) = 'object' and p_settle ? 'method' then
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
    if not coalesce((o->>'pointsAwarded')::boolean, false) and coalesce(o->>'uid', '') <> '' then
      select data into c from public.customers where id = o->>'uid' for update;
      if c is not null then
        p := floor(greatest(0, coalesce((o->>'subtotal')::numeric, (o->>'total')::numeric, 0) - coalesce((o->>'discount')::numeric, 0)) * coalesce((site->>'pointsPerDollar')::numeric, 0));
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

-- Customer messages: delivery "on its way" now fires when the driver leaves
create or replace function private.on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare n text := upper(right(new.id, 5)); dlv boolean := coalesce(new.data->>'mode', '') = 'Delivery'; s text := new.data->>'status';
begin
  if coalesce(new.data->>'source', '') = 'pos' or coalesce(new.data->>'uid', '') = '' or s is not distinct from old.data->>'status' then return new; end if;
  if s = 'preparing' then
    perform private.notify(new.data->>'uid', 'orderStatus', '👩‍🍳 We''re preparing your order #' || n, '👩‍🍳 نحضّر طلبك #' || n,
      'Thanks for ordering from Crunchi!', 'شكراً لطلبك من Crunchi!', '#account');
  elsif s = 'ready' and not dlv then
    perform private.notify(new.data->>'uid', 'orderStatus', '✅ Your order #' || n || ' is ready', '✅ طلبك #' || n || ' جاهز', 'You can pick it up now.', 'يمكنك استلامه الآن.', '#account');
  elsif s = 'out' then
    perform private.notify(new.data->>'uid', 'orderStatus', '🛵 Your order #' || n || ' is on its way', '🛵 طلبك #' || n || ' في الطريق إليك', 'It will be with you soon.', 'سيصلك قريباً.', '#account');
  elsif s = 'cancelled' then
    perform private.notify(new.data->>'uid', 'orderStatus', 'Your order #' || n || ' was cancelled', 'تم إلغاء طلبك #' || n,
      'Contact us on WhatsApp if you have any question.', 'تواصل معنا على واتساب لأي سؤال.', '#account');
  end if;
  return new;
end $$;

-- ---------- ratings ----------
create or replace function private.ask_ratings() returns int language plpgsql security definer set search_path = public as $$
declare cfg jsonb; d int; o record; n int := 0; nowms bigint := private.ms(now());
begin
  select data into cfg from public.config where id = 'ratings';
  if not coalesce((cfg->>'enabled')::boolean, true) then return 0; end if;
  d := greatest(10, coalesce((cfg->>'delayMin')::int, 60));
  for o in select id, data from public.orders
     where data->>'status' = 'completed' and coalesce(data->>'uid', '') <> '' and not (data ? 'rateAsked') and not (data ? 'rating')
       and coalesce((data->>'completedAt')::bigint, (data->'createdAt'->>'_ts')::bigint, 0) between nowms - (d + 300) * 60000::bigint and nowms - d * 60000::bigint
     limit 200 loop
    perform private.notify(o.data->>'uid', 'rate', '⭐ How was your order #' || upper(right(o.id, 5)) || '?', '⭐ كيف كان طلبك #' || upper(right(o.id, 5)) || '؟',
      'Tap to rate it. It takes 5 seconds and helps us a lot.', 'اضغط لتقييمه. يأخذ ٥ ثوانٍ ويساعدنا كثيراً.', '#rate-' || o.id);
    update public.orders set data = data || '{"rateAsked":true}'::jsonb where id = o.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.rate_order(p_id text, p_stars int, p_comment text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb; a record; cm text := left(trim(coalesce(p_comment, '')), 500);
begin
  select data into o from public.orders where id = p_id for update;
  if o is null or o->>'uid' is distinct from auth.uid()::text then raise exception 'Order not found.'; end if;
  if o->>'status' <> 'completed' then raise exception 'You can rate an order once it is delivered.'; end if;
  if o ? 'rating' then raise exception 'You already rated this order. Thank you!'; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars.'; end if;
  update public.orders set updated_at = now(), data = data || jsonb_build_object('rating', jsonb_build_object('stars', p_stars, 'comment', cm, 'at', private.ms(now()))) where id = p_id;
  if p_stars <= 3 then
    for a in select id from public.admins loop
      perform private.notify(a.id, 'review', repeat('⭐', p_stars) || ' Low rating · order #' || upper(right(p_id, 5)), repeat('⭐', p_stars) || ' تقييم منخفض · طلب #' || upper(right(p_id, 5)),
        coalesce(o->>'name', '') || case when cm <> '' then ': ' || left(cm, 140) else '' end, null, 'admin.html#reviews');
    end loop;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rate_order(text, int, text) from public, anon; grant execute on function public.rate_order(text, int, text) to authenticated;

-- ---------- win-back ----------
create or replace function private.run_winback() returns int language plpgsql security definer set search_path = public as $$
declare cfg jsonb; d int; c record; n int := 0; nowms bigint := private.ms(now());
begin
  select data into cfg from public.config where id = 'winback';
  if not coalesce((cfg->>'enabled')::boolean, false) then return 0; end if;
  d := greatest(7, coalesce((cfg->>'days')::int, 30));
  perform set_config('crunchi.pos', '1', true);
  for c in select cu.id from public.customers cu
     where coalesce((cu.data->>'winbackAt')::bigint, 0) < nowms - d * 86400000::bigint
       and exists (select 1 from public.orders o where o.data->>'uid' = cu.id)
       and not exists (select 1 from public.orders o where o.data->>'uid' = cu.id and coalesce(o.data->>'status', '') <> 'cancelled'
                         and coalesce((o.data->'createdAt'->>'_ts')::bigint, private.ms(o.updated_at)) > nowms - d * 86400000::bigint)
     limit 200 loop
    perform private.notify(c.id, 'promo', coalesce(nullif(cfg->>'title', ''), 'We miss you! 💛'), coalesce(nullif(cfg->>'titleAr', ''), 'اشتقنالك! 💛'),
      coalesce(nullif(cfg->>'body', ''), 'Come back for something sweet.') || case when coalesce(cfg->>'code', '') <> '' then ' Code: ' || upper(cfg->>'code') else '' end,
      coalesce(nullif(cfg->>'bodyAr', ''), 'تعال لشي حلو.') || case when coalesce(cfg->>'code', '') <> '' then ' الكود: ' || upper(cfg->>'code') else '' end, '#menu');
    update public.customers set data = data || jsonb_build_object('winbackAt', nowms) where id = c.id;
    n := n + 1;
  end loop;
  perform set_config('crunchi.pos', '', true);
  return n;
end $$;

select cron.schedule('crunchi-ratings', '*/10 * * * *', $c$select private.ask_ratings()$c$);
select cron.schedule('crunchi-winback', '0 13 * * *', $c$select private.run_winback()$c$);  -- 15:00 Beirut, opening time
