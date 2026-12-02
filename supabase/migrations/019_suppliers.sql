-- Suppliers: list, purchases (stock and/or expenses), payments, balance owed.
create table if not exists public.suppliers (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists public.supplier_moves (id text primary key, parent text, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.suppliers enable row level security;
alter table public.supplier_moves enable row level security;
create policy "suppliers admin" on public.suppliers for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "supplier moves admin" on public.supplier_moves for all to authenticated using (private.is_admin()) with check (private.is_admin());

create or replace function public.fs_table(p text) returns text language plpgsql immutable set search_path = public as $$
begin
  if p in ('settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','notifications','staff','shifts','ingredients','recipes','stock_moves','expenses','client_errors','promos','config','suppliers','supplier_moves') then return p; end if;
  raise exception 'Unknown collection %', p;
end $$;

-- One purchase = one supplier bill. Ingredient lines go into stock (weighted cost); other lines become expenses.
-- p: {id, supplierId, date, invoice, note, currency USD|LBP, rate, lines:[{ing, qty, cost}], others:[{category, amount, note}], paid, method}
create or replace function public.supplier_purchase(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sup jsonb; cur text := case when p->>'currency' = 'LBP' then 'LBP' else 'USD' end; rate numeric; l jsonb; tot numeric := 0; c numeric; usd numeric;
  bid text := left(coalesce(nullif(p->>'id', ''), replace(gen_random_uuid()::text, '-', '')), 40); paid numeric; d date; lines jsonb := '[]'::jsonb; eid text; sname text; n int := 0;
begin
  if not private.is_admin() then raise exception 'Only the owner can record purchases.'; end if;
  if exists (select 1 from public.supplier_moves where id = bid) then return jsonb_build_object('id', bid, 'duplicate', true); end if;
  select data into sup from public.suppliers where id = p->>'supplierId';
  if sup is null then raise exception 'Choose the supplier.'; end if;
  sname := coalesce(sup->>'name', '');
  d := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Asia/Beirut')::date);
  rate := case when cur = 'LBP' then coalesce(nullif(p->>'rate', '')::numeric, (select (data->'pos'->>'lbpRate')::numeric from public.settings where id = 'site'), 89500) else 1 end;
  if rate <= 0 then raise exception 'Enter the exchange rate.'; end if;
  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    c := coalesce((l->>'cost')::numeric, -1);
    if coalesce((l->>'qty')::numeric, 0) <= 0 or c < 0 then raise exception 'Each ingredient line needs a quantity and a cost.'; end if;
    usd := round(c / rate, 4);
    perform public.stock_receive(l->>'ing', (l->>'qty')::numeric, usd, left(sname || coalesce(' · inv ' || nullif(p->>'invoice', ''), ''), 200));
    lines := lines || jsonb_build_array(jsonb_build_object('ing', l->>'ing', 'name', (select data->>'name' from public.ingredients where id = l->>'ing'), 'qty', (l->>'qty')::numeric, 'cost', c));
    tot := tot + c; n := n + 1;
  end loop;
  for l in select * from jsonb_array_elements(coalesce(p->'others', '[]'::jsonb)) loop
    c := coalesce((l->>'amount')::numeric, 0);
    if c <= 0 then raise exception 'Each other line needs an amount.'; end if;
    eid := bid || '-e' || n;
    insert into public.expenses (id, data) values (eid, jsonb_build_object('date', d::text, 'category', coalesce(nullif(l->>'category', ''), 'Supplies'), 'amount', c, 'currency', cur, 'rate', rate,
      'amountUsd', round(c / rate, 2), 'note', left(sname || coalesce(' · ' || nullif(l->>'note', ''), '') || coalesce(' · inv ' || nullif(p->>'invoice', ''), ''), 200), 'paidFrom', 'supplier', 'supplierId', p->>'supplierId',
      'by', private.staff_name(auth.uid()::text), 'at', jsonb_build_object('_ts', private.ms(now()))));
    lines := lines || jsonb_build_array(jsonb_build_object('category', coalesce(nullif(l->>'category', ''), 'Supplies'), 'note', l->>'note', 'cost', c, 'expenseId', eid));
    tot := tot + c; n := n + 1;
  end loop;
  if n = 0 then raise exception 'Add at least one line.'; end if;
  insert into public.supplier_moves (id, data) values (bid, jsonb_build_object('supplierId', p->>'supplierId', 'type', 'bill', 'date', d::text, 'amount', round(tot, 2), 'currency', cur, 'rate', rate,
    'amountUsd', round(tot / rate, 2), 'invoice', left(coalesce(p->>'invoice', ''), 60), 'note', left(coalesce(p->>'note', ''), 200), 'lines', lines,
    'by', private.staff_name(auth.uid()::text), 'at', jsonb_build_object('_ts', private.ms(now()))));
  paid := least(greatest(coalesce((p->>'paid')::numeric, 0), 0), tot);
  if paid > 0 then
    insert into public.supplier_moves (id, data) values (bid || '-p', jsonb_build_object('supplierId', p->>'supplierId', 'type', 'payment', 'date', d::text, 'amount', round(paid, 2), 'currency', cur, 'rate', rate,
      'amountUsd', round(paid / rate, 2), 'method', coalesce(nullif(p->>'method', ''), 'cash'), 'note', 'Paid with invoice' || coalesce(' ' || nullif(p->>'invoice', ''), ''), 'billId', bid,
      'by', private.staff_name(auth.uid()::text), 'at', jsonb_build_object('_ts', private.ms(now()))));
  end if;
  return jsonb_build_object('id', bid, 'totalUsd', round(tot / rate, 2), 'paidUsd', round(paid / rate, 2));
end $$;

create or replace function public.supplier_payment(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur text := case when p->>'currency' = 'LBP' then 'LBP' else 'USD' end; rate numeric; amt numeric := coalesce((p->>'amount')::numeric, 0);
  pid text := left(coalesce(nullif(p->>'id', ''), replace(gen_random_uuid()::text, '-', '')), 40);
begin
  if not private.is_admin() then raise exception 'Only the owner can record supplier payments.'; end if;
  if exists (select 1 from public.supplier_moves where id = pid) then return jsonb_build_object('id', pid, 'duplicate', true); end if;
  if not exists (select 1 from public.suppliers where id = p->>'supplierId') then raise exception 'Choose the supplier.'; end if;
  if amt <= 0 then raise exception 'Enter the amount paid.'; end if;
  rate := case when cur = 'LBP' then coalesce(nullif(p->>'rate', '')::numeric, (select (data->'pos'->>'lbpRate')::numeric from public.settings where id = 'site'), 89500) else 1 end;
  insert into public.supplier_moves (id, data) values (pid, jsonb_build_object('supplierId', p->>'supplierId', 'type', 'payment', 'date', coalesce(nullif(p->>'date', ''), ((now() at time zone 'Asia/Beirut')::date)::text),
    'amount', round(amt, 2), 'currency', cur, 'rate', rate, 'amountUsd', round(amt / rate, 2), 'method', coalesce(nullif(p->>'method', ''), 'cash'), 'note', left(coalesce(p->>'note', ''), 200),
    'by', private.staff_name(auth.uid()::text), 'at', jsonb_build_object('_ts', private.ms(now()))));
  return jsonb_build_object('id', pid, 'amountUsd', round(amt / rate, 2));
end $$;
revoke all on function public.supplier_purchase(jsonb) from public, anon; grant execute on function public.supplier_purchase(jsonb) to authenticated;
revoke all on function public.supplier_payment(jsonb) from public, anon; grant execute on function public.supplier_payment(jsonb) to authenticated;

-- include suppliers in the weekly backups
create or replace function private.take_backup(p_kind text default 'auto') returns bigint
language plpgsql security definer set search_path = public as $$
declare t text; snap jsonb := '{}'::jsonb; part jsonb; bid bigint;
begin
  foreach t in array array['settings','items','offers','customers','orders','posts','comments','feedback','admins','counters','staff','shifts','ingredients','recipes','stock_moves','expenses','promos','config','suppliers','supplier_moves'] loop
    execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''parent'', parent, ''data'', data, ''updated_at'', updated_at)), ''[]''::jsonb) from public.%I', t) into part;
    snap := snap || jsonb_build_object(t, part);
  end loop;
  insert into private.backups (kind, bytes, data) values (p_kind, length(snap::text), jsonb_build_object('app', 'crunchi', 'version', 1, 'takenAt', now(), 'tables', snap)) returning id into bid;
  delete from private.backups where id not in (select id from private.backups order by at desc limit 8);
  return bid;
end $$;
