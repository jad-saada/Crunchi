-- Offline counter support: a member list the counter can keep (phones only as SHA-256 hashes),
-- and duplicate-safe versions of paid-out and waste that can be queued offline and synced later.

create or replace function public.pos_member_list() returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select case when private.is_staff() then coalesce(jsonb_agg(jsonb_build_object('uid', id, 'memberId', data->>'memberId', 'name', data->>'name',
    'points', coalesce((data->>'points')::int, 0), 'ph', encode(extensions.digest(coalesce(data->>'phone', ''), 'sha256'), 'hex'))), '[]'::jsonb) else '[]'::jsonb end
  from public.customers where coalesce(data->>'memberId', '') <> '';
$$;

create or replace function public.pos_paid_out(p_amount numeric, p_currency text, p_category text, p_note text, p_client_id text, p_at bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := auth.uid()::text; sh record; rate numeric; at bigint;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  if p_client_id is null or p_client_id !~ '^[a-z0-9-]{8,40}$' then raise exception 'Invalid id.'; end if;
  if exists (select 1 from public.expenses where id = p_client_id) then return jsonb_build_object('id', p_client_id, 'duplicate', true); end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount paid out.'; end if;
  if p_currency not in ('USD', 'LBP') then raise exception 'Choose USD or LBP.'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Write what the money was for.'; end if;
  select id, data into sh from public.shifts where data->>'staffId' = me and data->>'status' = 'open' limit 1;
  if sh.id is null then raise exception 'Open a shift first.'; end if;
  rate := coalesce((select (data->'pos'->>'lbpRate')::numeric from public.settings where id = 'site'), 89500);
  at := least(greatest(coalesce(p_at, private.ms(now())), (sh.data->'openedAt'->>'_ts')::bigint), private.ms(now()) + 60000);
  insert into public.expenses (id, data) values (p_client_id, jsonb_build_object('date', to_char(to_timestamp(at / 1000.0) at time zone 'Asia/Beirut', 'YYYY-MM-DD'),
    'category', coalesce(nullif(trim(p_category), ''), 'Other'), 'amount', p_amount, 'currency', p_currency, 'rate', rate,
    'amountUsd', round(case when p_currency = 'USD' then p_amount else p_amount / rate end, 2), 'note', left(p_note, 200),
    'paidFrom', 'drawer', 'shiftId', sh.id, 'staffId', me, 'by', private.staff_name(me), 'at', jsonb_build_object('_ts', at)));
  return jsonb_build_object('id', p_client_id);
end $$;

create or replace function public.stock_adjust(p_ing text, p_delta numeric, p_type text, p_note text, p_client_id text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('waste', 'adjust') then raise exception 'Unknown adjustment.'; end if;
  if p_type = 'waste' and not private.is_staff() then raise exception 'Not allowed.'; end if;
  if p_type = 'adjust' and not private.is_admin() then raise exception 'Only the owner can adjust stock.'; end if;
  if p_client_id is null or p_client_id !~ '^[a-z0-9-]{8,40}$' then raise exception 'Invalid id.'; end if;
  if exists (select 1 from public.stock_moves where data->>'ref' = 'c:' || p_client_id) then return jsonb_build_object('duplicate', true); end if;
  if p_type = 'waste' and (p_delta is null or p_delta >= 0) then raise exception 'Enter how much was wasted.'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'Enter a quantity.'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Please write a reason.'; end if;
  if not exists (select 1 from public.ingredients where id = p_ing) then raise exception 'Ingredient not found.'; end if;
  perform private.stock_move(p_ing, p_delta, p_type, 'c:' || p_client_id, p_note);
  return (select jsonb_build_object('stock', data->'stock') from public.ingredients where id = p_ing);
end $$;

revoke all on function public.pos_member_list(), public.pos_paid_out(numeric, text, text, text, text, bigint), public.stock_adjust(text, numeric, text, text, text) from public, anon;
grant execute on function public.pos_member_list(), public.pos_paid_out(numeric, text, text, text, text, bigint), public.stock_adjust(text, numeric, text, text, text) to authenticated;
