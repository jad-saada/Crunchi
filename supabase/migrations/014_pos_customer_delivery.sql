-- Counter: load a member's phone + saved addresses for a delivery order (staff only, one customer at a time)
create or replace function public.pos_customer_delivery(p_uid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rd jsonb;
begin
  if not private.is_staff() then raise exception 'Not allowed.'; end if;
  select data into rd from public.customers where id = p_uid;
  if rd is null then return null; end if;
  return jsonb_build_object('uid', p_uid, 'name', rd->>'name', 'memberId', rd->>'memberId', 'points', coalesce((rd->>'points')::int, 0),
    'phone', coalesce(rd->>'phone', ''),
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('label', a->>'label', 'area', a->>'area', 'details', a->>'details', 'lat', a->'lat', 'lng', a->'lng'))
                           from jsonb_array_elements(case when jsonb_typeof(rd->'addresses') = 'array' then rd->'addresses' else '[]'::jsonb end) a), '[]'::jsonb));
end $$;
revoke all on function public.pos_customer_delivery(text) from public, anon;
grant execute on function public.pos_customer_delivery(text) to authenticated;
