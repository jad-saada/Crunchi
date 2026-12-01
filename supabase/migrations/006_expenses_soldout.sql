-- Expenses (incl. cash paid out of the drawer) and "sold out" items.

create table if not exists public.expenses (id text primary key default replace(gen_random_uuid()::text, '-', ''), parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.expenses enable row level security;
create policy "expenses admin" on public.expenses for all using (private.is_admin()) with check (private.is_admin());
create policy "expenses cashier read own drawer" on public.expenses for select using (data->>'staffId' = auth.uid()::text and private.is_staff());
create index if not exists expenses_shift_idx on public.expenses ((data->>'shiftId'));

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts','ingredients','recipes','stock_moves','expenses') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- Cash paid out of the drawer during a shift (delivery driver, ice, small supplies…). Lowers the expected drawer cash.
create or replace function public.pos_paid_out(p_amount numeric, p_currency text, p_category text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := auth.uid()::text; sh record; rate numeric; nid text := replace(gen_random_uuid()::text, '-', '');
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount paid out.'; end if;
  if p_currency not in ('USD', 'LBP') then raise exception 'Choose USD or LBP.'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Write what the money was for.'; end if;
  select id, data into sh from public.shifts where data->>'staffId' = me and data->>'status' = 'open' limit 1;
  if sh.id is null then raise exception 'Open a shift first.'; end if;
  rate := coalesce((select (data->'pos'->>'lbpRate')::numeric from public.settings where id = 'site'), 89500);
  insert into public.expenses (id, data) values (nid, jsonb_build_object('date', to_char(now() at time zone 'Asia/Beirut', 'YYYY-MM-DD'),
    'category', coalesce(nullif(trim(p_category), ''), 'Other'), 'amount', p_amount, 'currency', p_currency, 'rate', rate,
    'amountUsd', round(case when p_currency = 'USD' then p_amount else p_amount / rate end, 2), 'note', left(p_note, 200),
    'paidFrom', 'drawer', 'shiftId', sh.id, 'staffId', me, 'by', private.staff_name(me), 'at', jsonb_build_object('_ts', private.ms(now()))));
  return jsonb_build_object('id', nid);
end $$;

-- Shift summary now subtracts paid-outs from the expected drawer cash.
create or replace function private.shift_summary(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  with sh as (select data from public.shifts where id = p_id),
  o as (select data d, data->>'status' st from public.orders where data->>'shiftId' = p_id and data->>'source' = 'pos'),
  ok as (select d from o where st = 'completed'),
  m as (select d->'payment'->>'method' k, sum((d->>'total')::numeric) v, count(*) n from ok group by 1),
  po as (select data e from public.expenses where data->>'shiftId' = p_id and data->>'paidFrom' = 'drawer'),
  pu as (select coalesce(sum(case when e->>'currency' = 'USD' then (e->>'amount')::numeric end), 0) usd, coalesce(sum(case when e->>'currency' = 'LBP' then (e->>'amount')::numeric end), 0) lbp, count(*) n from po)
  select jsonb_build_object(
    'sales', (select count(*) from ok),
    'gross', coalesce((select sum((d->>'subtotal')::numeric) from ok), 0),
    'discounts', coalesce((select sum(coalesce((d->'discount'->>'amount')::numeric, 0)) from ok), 0),
    'net', coalesce((select sum((d->>'total')::numeric) from ok), 0),
    'byMethod', coalesce((select jsonb_object_agg(k, jsonb_build_object('total', v, 'count', n)) from m), '{}'::jsonb),
    'cashIn', jsonb_build_object('usd', coalesce((select sum(private.num(d->'payment'->'cashIn', 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(d->'payment'->'cashIn', 'lbp')) from ok), 0)),
    'changeOut', jsonb_build_object('usd', coalesce((select sum(private.num(d->'payment'->'changeOut', 'usd')) from ok), 0), 'lbp', coalesce((select sum(private.num(d->'payment'->'changeOut', 'lbp')) from ok), 0)),
    'paidOut', (select jsonb_build_object('usd', usd, 'lbp', lbp, 'count', n) from pu),
    'voids', (select count(*) from o where st = 'cancelled'),
    'voidTotal', coalesce((select sum((d->>'total')::numeric) from o where st = 'cancelled'), 0),
    'expected', jsonb_build_object(
      'usd', (select private.num(data->'opening', 'usd') from sh) + coalesce((select sum(private.num(d->'payment'->'cashIn', 'usd')) - sum(private.num(d->'payment'->'changeOut', 'usd')) from ok), 0) - (select usd from pu),
      'lbp', (select private.num(data->'opening', 'lbp') from sh) + coalesce((select sum(private.num(d->'payment'->'cashIn', 'lbp')) - sum(private.num(d->'payment'->'changeOut', 'lbp')) from ok), 0) - (select lbp from pu)));
$$;

-- Sold out: soldOut = set by staff/owner, autoOut = set by the system when a recipe ingredient runs out (if enabled).
create or replace function public.pos_set_sold_out(p_item text, p_sold boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  update public.items set updated_at = now(), data = data || jsonb_build_object('soldOut', coalesce(p_sold, false)) where id = p_item;
  if not found then raise exception 'Item not found.'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function private.refresh_auto_out(p_ing text) returns void language plpgsql security definer set search_path = public as $$
declare r jsonb; it record; outs boolean;
begin
  if not coalesce((select (data->'pos'->>'autoSoldOut')::boolean from public.settings where id = 'site'), false) then return; end if;
  select data into r from public.recipes where id = 'all';
  if r is null then return; end if;
  for it in select id, data from public.items where (r->'items'->id)::text like '%' || p_ing || '%' loop
    -- out if a base ingredient is at 0 or below, or every size recipe has one that is
    outs := exists (select 1 from jsonb_array_elements(coalesce(r->'items'->it.id->'base', '[]'::jsonb)) e join public.ingredients i on i.id = e->>'ing' where coalesce((i.data->>'stock')::numeric, 0) <= 0)
      or (jsonb_typeof(r->'items'->it.id->'sizes') = 'object' and (select count(*) from jsonb_object_keys(r->'items'->it.id->'sizes')) > 0
          and not exists (select 1 from jsonb_each(r->'items'->it.id->'sizes') s
                          where not exists (select 1 from jsonb_array_elements(s.value) e join public.ingredients i on i.id = e->>'ing' where coalesce((i.data->>'stock')::numeric, 0) <= 0)));
    if coalesce((it.data->>'autoOut')::boolean, false) is distinct from outs then
      update public.items set updated_at = now(), data = data || jsonb_build_object('autoOut', outs) where id = it.id;
    end if;
  end loop;
end $$;

-- Re-check sold-out items whenever an ingredient crosses zero.
create or replace function private.stock_move(p_ing text, p_delta numeric, p_type text, p_ref text, p_note text, p_unit_cost numeric default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare i jsonb; before numeric; after numeric; low numeric; cost numeric; a record;
begin
  select data into i from public.ingredients where id = p_ing for update;
  if i is null then return 0; end if;
  before := coalesce((i->>'stock')::numeric, 0); after := round(before + p_delta, 3);
  cost := coalesce(p_unit_cost, (i->>'cost')::numeric, 0);
  perform set_config('crunchi.stock', '1', true);
  update public.ingredients set updated_at = now(), data = data || jsonb_build_object('stock', after) where id = p_ing;
  perform set_config('crunchi.stock', '', true);
  insert into public.stock_moves (data) values (jsonb_build_object('ing', p_ing, 'ingName', i->>'name', 'unit', i->>'unit', 'delta', round(p_delta, 3), 'after', after,
    'unitCost', cost, 'type', p_type, 'ref', coalesce(p_ref, ''), 'note', left(coalesce(p_note, ''), 200),
    'by', case when auth.uid() is null then 'system' else private.staff_name(auth.uid()::text) end, 'at', jsonb_build_object('_ts', private.ms(now()))));
  low := (i->>'lowAt')::numeric;
  if low is not null and before > low and after <= low then
    for a in select id from public.admins loop
      perform private.notify(a.id, 'stock', '⚠ Low stock: ' || (i->>'name'), '⚠ مخزون منخفض: ' || (i->>'name'),
        'Only ' || trim(to_char(after, 'FM999999990.###')) || ' ' || coalesce(i->>'unit', '') || ' left.', null, 'admin.html#stock');
    end loop;
  end if;
  if (before > 0) <> (after > 0) then perform private.refresh_auto_out(p_ing); end if;
  return round(abs(p_delta) * cost, 4);
end $$;

-- App orders with a sold-out item are refused when placed (the counter screen blocks them in the UI).
create or replace function private.orders_sold_out_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare bad text;
begin
  if tg_op = 'INSERT' and coalesce(new.data->>'source', '') <> 'pos' then
    select string_agg(distinct i.data->>'name', ', ') into bad from jsonb_array_elements(coalesce(new.data->'items', '[]'::jsonb)) x
      join public.items i on i.id = x->'ref'->>'id' and x->'ref'->>'k' = 'i'
      where coalesce((i.data->>'soldOut')::boolean, false) or coalesce((i.data->>'autoOut')::boolean, false);
    if bad is not null then raise exception 'Sorry, sold out right now: %', split_part(bad, ' / ', 1); end if;
  end if;
  return new;
end $$;
create or replace trigger orders_sold_out_guard before insert on public.orders for each row execute function private.orders_sold_out_guard();

revoke all on function public.pos_paid_out(numeric, text, text, text), public.pos_set_sold_out(text, boolean) from public, anon;
grant execute on function public.pos_paid_out(numeric, text, text, text), public.pos_set_sold_out(text, boolean) to authenticated;
