-- Redeemed rewards (line ref {k:'r', label}) use the reward's recipe.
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
    union all select l.q, r.d->'offers'->(l.f->>'id') from l, r where l.f->>'k' = 'o'
    union all select l.q, r.d->'rewards'->(l.f->>'label') from l, r where l.f->>'k' = 'r')
  select e->>'ing', sum((e->>'qty')::numeric * parts.q)
  from parts, jsonb_array_elements(case when jsonb_typeof(parts.rec) = 'array' then parts.rec else '[]'::jsonb end) e
  where e->>'ing' is not null and jsonb_typeof(e->'qty') = 'number'
  group by 1 having sum((e->>'qty')::numeric * parts.q) <> 0;
$$;
