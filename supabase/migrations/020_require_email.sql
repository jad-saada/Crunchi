-- When Admin turns on "Require a verified email before ordering", app orders from unverified accounts are refused.
-- Counter orders (pos, counter) are never affected.
create or replace function private.orders_email_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if coalesce(new.data->>'source', '') in ('pos', 'counter') then return new; end if;
  select data into s from public.settings where id = 'site';
  if coalesce((s->>'requireEmail')::boolean, false) and coalesce((s->>'emailVerifyEnabled')::boolean, false)
     and not coalesce((select (c.data->>'emailVerified')::boolean from public.customers c where c.id = new.data->>'uid'), false) then
    raise exception 'Please verify your email before ordering (My Crunchi › Email).';
  end if;
  return new;
end $$;
create or replace trigger orders_email_guard before insert on public.orders for each row execute function private.orders_email_guard();
