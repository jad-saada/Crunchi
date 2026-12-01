-- Stock & costs: ingredients, recipes, a movement ledger, and automatic deduction when a sale is completed.

create table if not exists public.ingredients (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create table if not exists public.recipes (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create table if not exists public.stock_moves (id text primary key default replace(gen_random_uuid()::text, '-', ''), parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.ingredients enable row level security;
alter table public.recipes enable row level security;
alter table public.stock_moves enable row level security;
-- Only the owner sees stock, costs and recipes. Stock quantities change only through the functions below.
create policy "ingredients admin read" on public.ingredients for select using (private.is_admin());
create policy "ingredients admin insert" on public.ingredients for insert with check (private.is_admin() and coalesce((data->>'stock')::numeric, 0) = 0);
create policy "ingredients admin update" on public.ingredients for update using (private.is_admin()) with check (private.is_admin());
create policy "recipes admin" on public.recipes for all using (private.is_admin()) with check (private.is_admin());
create policy "stock moves admin read" on public.stock_moves for select using (private.is_admin());
create index if not exists stock_moves_ref_idx on public.stock_moves ((data->>'ref'));
create index if not exists stock_moves_ing_idx on public.stock_moves ((data->>'ing'));

-- Editing an ingredient in the admin form may change name, unit, cost and alert level, never the quantity.
create or replace function private.ingredients_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('crunchi.stock', true) = '1' then return new; end if;
  if tg_op = 'UPDATE' and (new.data->'stock') is distinct from (old.data->'stock') then
    new.data := jsonb_set(new.data, '{stock}', coalesce(old.data->'stock', '0'::jsonb));
  end if;
  return new;
end $$;
create or replace trigger ingredients_guard before update on public.ingredients for each row execute function private.ingredients_guard();

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts','ingredients','recipes','stock_moves') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- What one order uses, from the recipes. Lines carry ref = {k:'i',id,size,flavor} | {k:'b',base,flavor,tops[]} | {k:'o',id}.
create or replace function private.order_usage(p_items jsonb) returns table (ing text, qty numeric) language sql stable security definer set search_path = public as $$
  with r as (select coalesce((select data from public.recipes where id = 'all'), '{}'::jsonb) d),
  l as (select x, x->'ref' f, greatest(coalesce((x->>'q')::int, 1), 0) q from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x where jsonb_typeof(x->'ref') = 'object'),
  parts as (
    select l.q, r.d->'items'->(l.f->>'id')->'base' rec from l, r where l.f->>'k' = 'i'
    union all select l.q, r.d->'items'->(l.f->>'id')->'sizes'->(l.f->>'size') from l, r where l.f->>'k' = 'i' and l.f->>'size' is not null
    union all select l.q, r.d->'items'->(l.f->>'id')->'flavors'->(l.f->>'flavor') from l, r where l.f->>'k' = 'i' and l.f->>'flavor' is not null
    union all select l.q, r.d->'builder'->'bases'->(l.f->>'base') from l, r where l.f->>'k' = 'b'
    union all select l.q, r.d->'builder'->'flavors'->(l.f->>'flavor') from l, r where l.f->>'k' = 'b' and l.f->>'flavor' is not null
    union all select l.q, r.d->'builder'->'toppings'->t from l, r, jsonb_array_elements_text(case when jsonb_typeof(l.f->'tops') = 'array' then l.f->'tops' else '[]'::jsonb end) t where l.f->>'k' = 'b'
    union all select l.q, r.d->'offers'->(l.f->>'id') from l, r where l.f->>'k' = 'o')
  select e->>'ing', sum((e->>'qty')::numeric * parts.q)
  from parts, jsonb_array_elements(case when jsonb_typeof(parts.rec) = 'array' then parts.rec else '[]'::jsonb end) e
  where e->>'ing' is not null and jsonb_typeof(e->'qty') = 'number'
  group by 1 having sum((e->>'qty')::numeric * parts.q) <> 0;
$$;

-- Move stock for one ingredient, write the ledger, and alert the owner when it crosses the low level.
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
  return round(abs(p_delta) * cost, 4);
end $$;

-- Deduct stock when an order becomes completed (counter or app); put it back if a completed order is cancelled.
create or replace function private.orders_stock() returns trigger language plpgsql security definer set search_path = public as $$
declare u record; cogs numeric := 0;
begin
  if new.data->>'status' = 'completed' and not coalesce((new.data->>'stockApplied')::boolean, false) then
    for u in select * from private.order_usage(new.data->'items') loop
      cogs := cogs + private.stock_move(u.ing, -u.qty, 'sale', new.id, coalesce(new.data->>'receiptNo', 'Order ' || upper(right(new.id, 5))));
    end loop;
    new.data := new.data || jsonb_build_object('stockApplied', true, 'cogs', round(cogs, 2));
  elsif tg_op = 'UPDATE' and coalesce((old.data->>'stockApplied')::boolean, false) and new.data->>'status' <> 'completed' then
    for u in select data->>'ing' ing, sum((data->>'delta')::numeric) d from public.stock_moves where data->>'ref' = new.id group by 1 loop
      if u.d <> 0 then perform private.stock_move(u.ing, -u.d, 'return', new.id, 'Cancelled ' || coalesce(new.data->>'receiptNo', 'order ' || upper(right(new.id, 5)))); end if;
    end loop;
    new.data := new.data || jsonb_build_object('stockApplied', false, 'cogs', 0);
  end if;
  return new;
end $$;
create or replace trigger orders_stock before insert or update on public.orders for each row execute function private.orders_stock();

-- Owner/cashier actions. Purchases update the average cost.
create or replace function public.stock_receive(p_ing text, p_qty numeric, p_total_cost numeric, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare i jsonb; have numeric; oldc numeric; newc numeric;
begin
  if not private.is_admin() then raise exception 'Only the owner can receive stock.'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Enter the quantity received.'; end if;
  if p_total_cost is null or p_total_cost < 0 then raise exception 'Enter what you paid (0 if free).'; end if;
  select data into i from public.ingredients where id = p_ing for update;
  if i is null then raise exception 'Ingredient not found.'; end if;
  have := greatest(coalesce((i->>'stock')::numeric, 0), 0); oldc := coalesce((i->>'cost')::numeric, 0);
  newc := case when have + p_qty > 0 then (have * oldc + p_total_cost) / (have + p_qty) else oldc end;
  update public.ingredients set data = data || jsonb_build_object('cost', round(newc, 6), 'lastPrice', round(p_total_cost / p_qty, 6)) where id = p_ing;
  perform private.stock_move(p_ing, p_qty, 'purchase', '', coalesce(p_note, ''), round(p_total_cost / p_qty, 6));
  return (select data from public.ingredients where id = p_ing);
end $$;

create or replace function public.stock_adjust(p_ing text, p_delta numeric, p_type text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('waste', 'adjust') then raise exception 'Unknown adjustment.'; end if;
  if p_type = 'waste' and not private.is_staff() then raise exception 'Not allowed.'; end if;
  if p_type = 'adjust' and not private.is_admin() then raise exception 'Only the owner can adjust stock.'; end if;
  if p_type = 'waste' and (p_delta is null or p_delta >= 0) then raise exception 'Enter how much was wasted.'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'Enter a quantity.'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Please write a reason.'; end if;
  if not exists (select 1 from public.ingredients where id = p_ing) then raise exception 'Ingredient not found.'; end if;
  perform private.stock_move(p_ing, p_delta, p_type, '', p_note);
  return (select jsonb_build_object('stock', data->'stock') from public.ingredients where id = p_ing);
end $$;

-- Physical count: set real quantities, the differences go to the ledger.
create or replace function public.stock_count(p_counts jsonb, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb; have numeric; n int := 0; diffv numeric := 0;
begin
  if not private.is_admin() then raise exception 'Only the owner can record a stock count.'; end if;
  for c in select * from jsonb_array_elements(coalesce(p_counts, '[]'::jsonb)) loop
    if jsonb_typeof(c->'qty') <> 'number' or (c->>'qty')::numeric < 0 then continue; end if;
    select coalesce((data->>'stock')::numeric, 0) into have from public.ingredients where id = c->>'ing';
    if have is null then continue; end if;
    if (c->>'qty')::numeric <> have then
      diffv := diffv + ((c->>'qty')::numeric - have) * coalesce((select (data->>'cost')::numeric from public.ingredients where id = c->>'ing'), 0);
      perform private.stock_move(c->>'ing', (c->>'qty')::numeric - have, 'count', '', coalesce(nullif(p_note, ''), 'Stock count'));
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('changed', n, 'valueDiff', round(diffv, 2));
end $$;

-- Cashiers need the ingredient names (not costs) to log waste.
create or replace function public.stock_list_for_staff() returns jsonb language sql stable security definer set search_path = public as $$
  select case when private.is_staff() then coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', data->>'name', 'unit', data->>'unit') order by data->>'name'), '[]'::jsonb) else '[]'::jsonb end
  from public.ingredients where coalesce((data->>'active')::boolean, true);
$$;

revoke all on function public.stock_receive(text, numeric, numeric, text), public.stock_adjust(text, numeric, text, text), public.stock_count(jsonb, text), public.stock_list_for_staff() from public, anon;
grant execute on function public.stock_receive(text, numeric, numeric, text), public.stock_adjust(text, numeric, text, text), public.stock_count(jsonb, text), public.stock_list_for_staff() to authenticated;
