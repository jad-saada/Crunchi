-- Customers can change an app order within 60 seconds of placing it (while the shop hasn't accepted it yet).
-- The server stamps placedAt itself on insert, so the phone's clock can't extend the window.
create or replace function private.orders_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.data := new.data || jsonb_build_object('placedAt', private.ms(now())); end if;
  if new.data->>'status' = 'completed' and (tg_op = 'INSERT' or old.data->>'status' is distinct from 'completed') and not (new.data ? 'completedAt') then
    new.data := new.data || jsonb_build_object('completedAt', private.ms(now()));
  end if;
  return new;
end $$;

-- Reopen the order for editing: cancels it (marked editedByCustomer) and returns it so the app can refill the cart.
create or replace function public.customer_edit_order(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb; a record; n text := upper(right(p_id, 5));
begin
  select data into o from public.orders where id = p_id for update;
  if o is null or o->>'uid' is distinct from auth.uid()::text or coalesce(o->>'source', '') in ('pos', 'counter') then raise exception 'Order not found.'; end if;
  if o->>'status' <> 'new' then raise exception 'The shop already started your order, so it can''t be changed here. Message us on WhatsApp.'; end if;
  if private.ms(now()) - coalesce((o->>'placedAt')::bigint, 0) > 70000 then raise exception 'The 60 seconds to change this order are over. Message us on WhatsApp if you need a change.'; end if;
  update public.orders set updated_at = now(), data = data || jsonb_build_object('status', 'cancelled', 'editedByCustomer', true, 'cancelReason', 'Customer changed the order') where id = p_id;
  for a in select id, 'admin.html#orders' link from public.admins
           union select s.id, 'pos.html#online' from public.staff s where coalesce((s.data->>'active')::boolean, true) and not exists (select 1 from public.admins x where x.id = s.id) loop
    perform private.notify(a.id, 'order', '✏️ Order #' || n || ' is being changed', '✏️ الطلب #' || n || ' قيد التعديل',
      coalesce(o->>'name', '') || ': don''t prepare it, a new order is coming.', coalesce(o->>'name', '') || ': لا تحضّره، طلب جديد قادم.', a.link);
  end loop;
  return o;
end $$;
revoke all on function public.customer_edit_order(text) from public, anon; grant execute on function public.customer_edit_order(text) to authenticated;

-- no "your order was cancelled" message when the customer is just editing
create or replace function private.on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare n text := upper(right(new.id, 5)); dlv boolean := coalesce(new.data->>'mode', '') = 'Delivery'; s text := new.data->>'status';
begin
  if coalesce(new.data->>'source', '') = 'pos' or coalesce(new.data->>'uid', '') = '' or s is not distinct from old.data->>'status' then return new; end if;
  if s = 'preparing' then
    perform private.notify(new.data->>'uid', 'orderStatus', '👩‍🍳 We''re preparing your order #' || n, '👩‍🍳 نحضّر طلبك #' || n,
      'Thanks for ordering from Crunchi!', 'شكراً لطلبك من Crunchi!', '#account');
  elsif s = 'ready' and not dlv then
    perform private.notify(new.data->>'uid', 'orderStatus', '✅ Your order #' || n || ' is ready', '✅ طلبك #' || n || ' جاهز', 'You can pick it up now.', 'يمكنك استلامه الآن.', '#account');
  elsif s = 'out' then
    perform private.notify(new.data->>'uid', 'orderStatus', '🛵 Your order #' || n || ' is on its way', '🛵 طلبك #' || n || ' في الطريق إليك', 'It will be with you soon.', 'سيصلك قريباً.', '#account');
  elsif s = 'cancelled' and not coalesce((new.data->>'editedByCustomer')::boolean, false) then
    perform private.notify(new.data->>'uid', 'orderStatus', 'Your order #' || n || ' was cancelled', 'تم إلغاء طلبك #' || n,
      'Contact us on WhatsApp if you have any question.', 'تواصل معنا على واتساب لأي سؤال.', '#account');
  end if;
  return new;
end $$;
