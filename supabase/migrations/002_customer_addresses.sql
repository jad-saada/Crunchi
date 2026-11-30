-- Customers may also manage their own saved delivery addresses (up to 10).
create or replace function private.customers_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or private.is_admin() then return new; end if;
  if new.id <> old.id or (new.data - 'name' - 'birthday' - 'addresses') <> (old.data - 'name' - 'birthday' - 'addresses') then
    raise exception 'You can only change your name, birthday and addresses.';
  end if;
  if length(coalesce(new.data->>'name', '')) not between 1 and 60 then raise exception 'Please enter a name (up to 60 characters).'; end if;
  if coalesce(old.data->>'birthday', '') <> '' and new.data->>'birthday' is distinct from old.data->>'birthday' then raise exception 'Birthday can only be set once.'; end if;
  if new.data ? 'addresses' then
    if jsonb_typeof(new.data->'addresses') <> 'array' or jsonb_array_length(new.data->'addresses') > 10 then
      raise exception 'You can save up to 10 addresses.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(new.data->'addresses') a
      where jsonb_typeof(a) <> 'object'
         or exists (select 1 from jsonb_object_keys(a) k where k not in ('id', 'label', 'area', 'details', 'lat', 'lng'))
         or length(coalesce(a->>'id', '')) not between 1 and 20
         or length(coalesce(a->>'label', '')) not between 1 and 30
         or length(coalesce(a->>'area', '')) > 80
         or length(coalesce(a->>'details', '')) not between 1 and 200
         or (a ? 'lat' and jsonb_typeof(a->'lat') not in ('number', 'null'))
         or (a ? 'lng' and jsonb_typeof(a->'lng') not in ('number', 'null'))
    ) then
      raise exception 'Please check the address: a name (up to 30 characters) and details (up to 200) are required.';
    end if;
  end if;
  return new;
end $$;
