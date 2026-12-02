-- Counter sales record where the order came from: walk-in, WhatsApp, phone call or Instagram (app orders are 'App').
create or replace function public.pos_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := auth.uid()::text; sid text := p->>'id'; sh record; site jsonb; ln jsonb; sub numeric := 0; d jsonb := coalesce(p->'discount', '{}'::jsonb);
  damt numeric := 0; tot numeric; pay jsonb := coalesce(p->'payment', '{}'::jsonb); meth text; rate numeric; cin jsonb; cout jsonb; net numeric;
  cuid text := nullif(p->>'customerUid', ''); cdata jsonb; ch text := coalesce(nullif(p->>'channel', ''), 'walkin'); rd jsonb := p->'redeem'; rpts int := 0; pts int := 0; bal int; n bigint; rno text; at bigint; maxpct numeric; ex jsonb;
begin
  if not private.is_staff() then raise exception 'Only cashiers can record sales.'; end if;
  if sid is null or sid !~ '^[a-z0-9-]{8,40}$' then raise exception 'Invalid sale id.'; end if;
  if ch not in ('walkin', 'whatsapp', 'phone', 'instagram') then ch := 'walkin'; end if;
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
    'source', 'pos', 'channel', ch, 'mode', 'Counter', 'status', 'completed', 'paid', true, 'receiptNo', rno,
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
