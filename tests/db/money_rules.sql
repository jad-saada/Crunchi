-- Crunchi money & stock rules — repeatable check against the real database.
-- Safe on production: everything runs in one block that ALWAYS ends with an exception, so nothing is saved.
-- Result: "CRUNCHI TESTS PASSED (n checks, rolled back)"  — or the first failed check, e.g. "assertion failed: points after member sale".
-- Run: paste into the Supabase SQL editor (or execute_sql). Needs at least 1 admin and 1 other customer.
do $$
declare
  n int := 0; aid text; cid text; mid text; item text; sh jsonb; r jsonb; s jsonb; p0 int; ok boolean;
begin
  select id into aid from public.admins limit 1;
  select c.id into cid from public.customers c where not exists (select 1 from public.admins a where a.id = c.id) limit 1;
  assert aid is not null and cid is not null, 'need an admin and a customer';
  select id into item from public.items limit 1;
  mid := aid; -- the owner's own customer account is used as the "member" buyer
  update public.settings set data = data || jsonb_build_object('pointsPerDollar', 1, 'rewards', '[{"label":"Free crepe / كريب مجاني","points":100}]'::jsonb,
    'pos', coalesce(data->'pos', '{}'::jsonb) || '{"lbpRate":89500,"maxDiscountPct":20,"autoSoldOut":true}'::jsonb) where id = 'site';
  update public.customers set data = data || '{"points":200}' where id = mid;
  update public.items set data = data - 'soldOut' - 'autoOut' where id = item;
  insert into public.staff (id, data) values (cid, '{"name":"Test Cashier","active":true}') on conflict (id) do update set data = excluded.data;

  -- ===== as the owner: ingredients, recipes, purchases =====
  perform set_config('request.jwt.claims', json_build_object('sub', aid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.ingredients (id, data) values ('t-nut', '{"name":"T Nutella","unit":"g","lowAt":500}'), ('t-bat', '{"name":"T Batter","unit":"ml"}');
  insert into public.recipes (id, data) values ('all', jsonb_build_object('items', jsonb_build_object(item, jsonb_build_object('base', '[{"ing":"t-nut","qty":40},{"ing":"t-bat","qty":120}]'::jsonb)),
    'rewards', '{"Free crepe":[{"ing":"t-bat","qty":120}]}'::jsonb)) on conflict (id) do update set data = excluded.data;
  perform public.stock_receive('t-nut', 1000, 12, 'a'); perform public.stock_receive('t-nut', 1000, 14, 'b'); perform public.stock_receive('t-bat', 5000, 5, 'c');
  assert (select (data->>'cost')::numeric from public.ingredients where id = 't-nut') = 0.013, 'weighted average cost'; n := n + 1;
  update public.ingredients set data = data || '{"stock":99999}' where id = 't-nut';
  assert (select (data->>'stock')::numeric from public.ingredients where id = 't-nut') = 2000, 'stock cannot be edited directly'; n := n + 1;
  execute 'reset role';

  -- ===== as a cashier =====
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert (public.pos_me()->>'staff')::boolean, 'cashier recognised'; n := n + 1;
  assert public.pos_find_customer('1')->>'memberId' = 'CR-00001' and public.pos_find_customer('cr 1')->>'memberId' = 'CR-00001' and public.pos_find_customer('999999') is null, 'member lookup formats'; n := n + 1;
  sh := public.pos_open_shift('{"usd":20,"lbp":500000}');
  -- member sale, 3 items x $7.5 = 22.5, paid 2,100,000 LBP (=23.46$), change 85,000 LBP
  r := public.pos_sale(jsonb_build_object('id','t-sale-0001','shiftId',sh->>'id','customerUid',mid,
        'items', jsonb_build_array(jsonb_build_object('name','Crepe','price',7.5,'q',3,'ref',jsonb_build_object('k','i','id',item))),
        'payment','{"method":"cash","rate":89500,"cashIn":{"usd":0,"lbp":2100000},"changeOut":{"usd":0,"lbp":85000}}'::jsonb));
  assert (r->>'total')::numeric = 22.5 and (r->>'pointsGiven')::int = 22, 'member sale total/points'; n := n + 1;
  assert (select (data->>'cogs')::numeric from public.orders where id = 't-sale-0001') = 1.92, 'cost of goods on sale'; n := n + 1;
  execute 'reset role';
  assert (select (data->>'stock')::numeric from public.ingredients where id = 't-nut') = 1880, 'stock deducted'; n := n + 1;
  execute 'set local role authenticated';
  r := public.pos_sale(jsonb_build_object('id','t-sale-0001','shiftId',sh->>'id','items','[{"name":"x","price":1,"q":1}]'::jsonb));
  assert (r->>'duplicate')::boolean, 'offline resend counted once'; n := n + 1;
  begin perform public.pos_sale(jsonb_build_object('id','t-sale-0002','shiftId',sh->>'id','items','[{"name":"W","price":10,"q":1}]'::jsonb,'discount','{"type":"pct","value":50,"reason":"x"}'::jsonb,'payment','{"method":"card"}'::jsonb)); ok := false;
  exception when others then ok := true; end; assert ok, 'discount above limit refused'; n := n + 1;
  begin perform public.pos_sale(jsonb_build_object('id','t-sale-0003','shiftId',sh->>'id','items','[{"name":"W","price":10,"q":1}]'::jsonb,'discount','{"type":"pct","value":10}'::jsonb,'payment','{"method":"card"}'::jsonb)); ok := false;
  exception when others then ok := true; end; assert ok, 'discount without reason refused'; n := n + 1;
  begin perform public.pos_sale(jsonb_build_object('id','t-sale-0004','shiftId',sh->>'id','items','[{"name":"W","price":10,"q":1}]'::jsonb,'payment','{"method":"cash","rate":89500,"cashIn":{"usd":5},"changeOut":{}}'::jsonb)); ok := false;
  exception when others then ok := true; end; assert ok, 'underpaid cash refused'; n := n + 1;
  -- reward redemption uses its recipe
  r := public.pos_sale(jsonb_build_object('id','t-sale-0005','shiftId',sh->>'id','customerUid',mid,'redeem','{"label":"Free crepe / كريب مجاني","points":100}'::jsonb,
        'items','[{"name":"Free crepe","price":0,"q":1,"ref":{"k":"r","label":"Free crepe"}}]'::jsonb,'payment','{"method":"card"}'::jsonb));
  execute 'reset role';
  assert (select (data->>'stock')::numeric from public.ingredients where id = 't-bat') = 5000 - 360 - 120, 'reward uses stock'; n := n + 1;
  execute 'set local role authenticated';
  -- void puts stock & points back
  r := public.pos_sale(jsonb_build_object('id','t-sale-0006','shiftId',sh->>'id','customerUid',mid,'items', jsonb_build_array(jsonb_build_object('name','Crepe','price',7.5,'q',1,'ref',jsonb_build_object('k','i','id',item))),'payment','{"method":"card"}'::jsonb));
  p0 := (r->>'customerPoints')::int;
  perform public.pos_void('t-sale-0006', 'test');
  execute 'reset role';
  assert (select (data->>'points')::int from public.customers where id = mid) = p0 - 7, 'void takes points back'; n := n + 1;
  assert (select (data->>'stock')::numeric from public.ingredients where id = 't-nut') = 1880, 'void returns stock'; n := n + 1;
  execute 'set local role authenticated';
  -- paid-out (duplicate-safe) and waste
  perform public.pos_paid_out(5, 'USD', 'Supplies', 'Ice', 't-po-00001', null); perform public.pos_paid_out(5, 'USD', 'Supplies', 'Ice', 't-po-00001', null);
  assert (select count(*) from public.expenses where id = 't-po-00001') = 1, 'paid-out counted once'; n := n + 1;
  perform public.stock_adjust('t-nut', -30, 'waste', 'dropped', 't-ws-00001'); perform public.stock_adjust('t-nut', -30, 'waste', 'dropped', 't-ws-00001');
  execute 'reset role';
  assert (select (data->>'stock')::numeric from public.ingredients where id = 't-nut') = 1850, 'waste counted once'; n := n + 1;
  execute 'set local role authenticated';
  execute 'reset role';

  -- ===== online order: status messages, completion at the counter, sold-out =====
  insert into public.orders (id, data) values ('t-web-00001', jsonb_build_object('uid', mid, 'name','Jad','mode','Pickup','status','new','payment','cash','paid',false,'subtotal',15,'total',15,
    'items', jsonb_build_array(jsonb_build_object('name','Crepe','price',7.5,'q',2,'ref',jsonb_build_object('k','i','id',item))),'createdAt',jsonb_build_object('_ts', private.ms(now()))));
  assert exists (select 1 from public.notifications where data->>'uid' = cid and data->>'link' = 'pos.html#online' and data->>'body' like 'Jad%'), 'cashier alerted of new order'; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.pos_order_action('t-web-00001', 'preparing');
  execute 'reset role';
  p0 := (select (data->>'points')::int from public.customers where id = mid);
  execute 'set local role authenticated';
  r := public.pos_order_action('t-web-00001', 'completed', '{"method":"cash","rate":89500,"cashIn":{"usd":20},"changeOut":{"usd":5}}');
  assert (r->>'points')::int = 15, 'online order points'; n := n + 1;
  r := public.pos_order_action('t-web-00001', 'completed');
  assert (r->>'already')::boolean, 'online order completed once'; n := n + 1;
  s := public.pos_shift_summary(sh->>'id');
  assert (s->'summary'->'expected'->>'usd')::numeric = 20 - 5 + 15 and (s->'summary'->'expected'->>'lbp')::numeric = 500000 + 2100000 - 85000, 'drawer expected (sales, change, paid-out, online cash)'; n := n + 1;
  execute 'reset role';
  assert (select (data->>'points')::int from public.customers where id = mid) = p0 + 15, 'customer got online points'; n := n + 1;
  assert (select count(*) from public.notifications where data->>'uid' = mid and data->>'type' = 'orderStatus') >= 1, 'customer told order is being prepared'; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.pos_set_sold_out(item, true);
  execute 'reset role';
  begin insert into public.orders (id, data) values ('t-web-00002', jsonb_build_object('status','new','items', jsonb_build_array(jsonb_build_object('name','Crepe','price',7.5,'q',1,'ref',jsonb_build_object('k','i','id',item))))); ok := false;
  exception when others then ok := true; end; assert ok, 'sold-out item refused for app orders'; n := n + 1;
  update public.items set data = data || '{"soldOut":false}' where id = item;

  -- ===== promo codes, drivers, ratings =====
  insert into public.promos (id, data) values ('TPROMO10', '{"type":"pct","value":10,"perCustomer":1}');
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.orders (id, data) values ('t-web-00003', jsonb_build_object('uid', cid, 'name','Cust','mode','Delivery','area','X','address','Y','status','new','payment','cash','paid',false,
    'subtotal',20,'deliveryFee',2,'total',1,'promo','tpromo10','items','[{"name":"Crepe","price":10,"q":2}]'::jsonb,'createdAt',jsonb_build_object('_ts', private.ms(now()))));
  begin insert into public.orders (id, data) values ('t-web-00004', jsonb_build_object('uid', cid, 'status','new','subtotal',20,'total',18,'promo','TPROMO10','items','[{"name":"C","price":10,"q":2}]'::jsonb)); ok := false;
  exception when others then ok := true; end; assert ok, 'promo code once per customer'; n := n + 1;
  insert into public.orders (id, data) values ('t-web-00005', jsonb_build_object('uid', cid, 'status','new','subtotal',20,'total',5,'discount',15,'items','[{"name":"C","price":10,"q":2}]'::jsonb));
  execute 'reset role';
  assert (select (data->>'total')::numeric = 20 and (data->>'discount')::numeric = 2 from public.orders where id = 't-web-00003'), 'promo total calculated by the server'; n := n + 1;
  assert (select not (data ? 'discount') from public.orders where id = 't-web-00005'), 'discount without a code removed'; n := n + 1;
  execute 'set local role authenticated';
  begin perform public.pos_order_action('t-web-00003', 'out', '{}'); ok := false; exception when others then ok := true; end; assert ok, 'driver required'; n := n + 1;
  perform public.pos_order_action('t-web-00003', 'out', '{"driver":"Hassan"}');
  r := public.pos_order_action('t-web-00003', 'completed', '{"method":"cash","rate":89500,"cashIn":{"usd":20},"changeOut":{"usd":0}}');
  assert (r->>'points')::int = 18, 'points on the amount after the promo'; n := n + 1;
  insert into public.feedback (id, data) values ('t-web-00003', jsonb_build_object('uid', cid, 'orderId', 't-web-00003', 'name', 'Cust', 'rating', 2, 'text', 'cold'));
  execute 'reset role';
  assert (select data->>'driver' = 'Hassan' and data ? 'completedAt' and data ? 'outAt' from public.orders where id = 't-web-00003'), 'driver + times recorded'; n := n + 1;
  assert exists (select 1 from public.notifications where data->>'uid' = aid and data->>'type' = 'review'), 'owner alerted of low rating'; n := n + 1;

  -- ===== cash-up =====
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  s := public.pos_close_shift(sh->>'id', '{"usd":50,"lbp":2510000}', 'test');  -- +20 cash from the delivered promo order
  assert (s->'diff'->>'usd')::numeric = 0 and (s->'diff'->>'lbp')::numeric = -5000, 'cash-up difference'; n := n + 1;
  begin perform public.pos_sale(jsonb_build_object('id','t-sale-0009','shiftId',sh->>'id','items','[{"name":"x","price":1,"q":1}]'::jsonb,'payment','{"method":"card"}'::jsonb)); ok := false;
  exception when others then ok := true; end; assert ok, 'no sales after closing'; n := n + 1;
  execute 'reset role';

  -- ===== a regular customer can't do staff things or see private data =====
  delete from public.staff where id = cid;
  perform set_config('request.jwt.claims', json_build_object('sub', cid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert not (public.pos_me()->>'staff')::boolean, 'customer is not staff'; n := n + 1;
  begin perform public.pos_find_customer('1'); ok := false; exception when others then ok := true; end; assert ok, 'customer cannot look up members'; n := n + 1;
  begin perform public.stock_receive('t-nut', 1, 1, ''); ok := false; exception when others then ok := true; end; assert ok, 'customer cannot receive stock'; n := n + 1;
  begin update public.customers set data = data || '{"points":99999}' where id = cid; ok := not exists (select 1 from public.customers where id = cid and (data->>'points')::int = 99999);
  exception when others then ok := true; end; assert ok, 'customer cannot change own points'; n := n + 1;
  assert (select count(*) from public.ingredients) = 0 and (select count(*) from public.expenses) = 0 and (select count(*) from public.client_errors) = 0, 'customer sees no costs, expenses or errors'; n := n + 1;
  assert (select count(*) from public.promos) = 0 and (select count(*) from public.config) = 0, 'customer sees no promo codes or private settings'; n := n + 1;
  begin perform public.admin_backup_list(); ok := false; exception when others then ok := true; end; assert ok, 'customer cannot read backups'; n := n + 1;
  execute 'reset role';

  raise exception 'CRUNCHI TESTS PASSED (% checks, rolled back)', n;
end $$;
