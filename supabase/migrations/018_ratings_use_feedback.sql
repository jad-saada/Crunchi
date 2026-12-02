-- Ratings reuse the existing feedback list (id = order id): skip orders already rated there; alert the owner on low ratings.
create or replace function private.ask_ratings() returns int language plpgsql security definer set search_path = public as $$
declare cfg jsonb; d int; o record; n int := 0; nowms bigint := private.ms(now()); h int := extract(hour from now() at time zone 'Asia/Beirut');
begin
  select data into cfg from public.config where id = 'ratings';
  if not coalesce((cfg->>'enabled')::boolean, true) then return 0; end if;
  if h < 10 or h >= 23 then return 0; end if;
  d := greatest(10, coalesce((cfg->>'delayMin')::int, 60));
  for o in select x.id, x.data from public.orders x
     where x.data->>'status' = 'completed' and coalesce(x.data->>'uid', '') <> '' and not (x.data ? 'rateAsked')
       and not exists (select 1 from public.feedback f where f.id = x.id)
       and coalesce((x.data->>'completedAt')::bigint, (x.data->'createdAt'->>'_ts')::bigint, 0) between nowms - 18 * 3600000::bigint and nowms - d * 60000::bigint
     limit 200 loop
    perform private.notify(o.data->>'uid', 'rate', '⭐ How was your order #' || upper(right(o.id, 5)) || '?', '⭐ كيف كان طلبك #' || upper(right(o.id, 5)) || '؟',
      'Tap to rate it. It takes 5 seconds and helps us a lot.', 'اضغط لتقييمه. يأخذ ٥ ثوانٍ ويساعدنا كثيراً.', '#rate-' || o.id);
    update public.orders set data = data || '{"rateAsked":true}'::jsonb where id = o.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function private.on_feedback() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; s int := coalesce((new.data->>'rating')::int, 5); txt text := left(coalesce(new.data->>'text', ''), 140);
begin
  if s <= 3 then
    for a in select id from public.admins loop
      perform private.notify(a.id, 'review', repeat('⭐', s) || ' Low rating · order #' || upper(right(new.id, 5)), repeat('⭐', s) || ' تقييم منخفض · طلب #' || upper(right(new.id, 5)),
        coalesce(new.data->>'name', '') || case when txt <> '' then ': ' || txt else '' end, null, 'admin.html#reviews');
    end loop;
  end if;
  return new;
end $$;
create or replace trigger notify_feedback after insert on public.feedback for each row execute function private.on_feedback();
