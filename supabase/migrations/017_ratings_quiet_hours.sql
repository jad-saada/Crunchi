-- Rating requests only between 10:00 and 23:00 Beirut; late orders are asked the next morning (window 18h).
create or replace function private.ask_ratings() returns int language plpgsql security definer set search_path = public as $$
declare cfg jsonb; d int; o record; n int := 0; nowms bigint := private.ms(now()); h int := extract(hour from now() at time zone 'Asia/Beirut');
begin
  select data into cfg from public.config where id = 'ratings';
  if not coalesce((cfg->>'enabled')::boolean, true) then return 0; end if;
  if h < 10 or h >= 23 then return 0; end if;
  d := greatest(10, coalesce((cfg->>'delayMin')::int, 60));
  for o in select id, data from public.orders
     where data->>'status' = 'completed' and coalesce(data->>'uid', '') <> '' and not (data ? 'rateAsked') and not (data ? 'rating')
       and coalesce((data->>'completedAt')::bigint, (data->'createdAt'->>'_ts')::bigint, 0) between nowms - 18 * 3600000::bigint and nowms - d * 60000::bigint
     limit 200 loop
    perform private.notify(o.data->>'uid', 'rate', '⭐ How was your order #' || upper(right(o.id, 5)) || '?', '⭐ كيف كان طلبك #' || upper(right(o.id, 5)) || '؟',
      'Tap to rate it. It takes 5 seconds and helps us a lot.', 'اضغط لتقييمه. يأخذ ٥ ثوانٍ ويساعدنا كثيراً.', '#rate-' || o.id);
    update public.orders set data = data || '{"rateAsked":true}'::jsonb where id = o.id;
    n := n + 1;
  end loop;
  return n;
end $$;
