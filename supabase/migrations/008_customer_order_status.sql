-- Tell the customer when their app order moves along (accepted, ready / on the way, cancelled).
create or replace function private.on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare n text := upper(right(new.id, 5)); dlv boolean := coalesce(new.data->>'mode', '') = 'Delivery'; s text := new.data->>'status';
begin
  if coalesce(new.data->>'source', '') = 'pos' or coalesce(new.data->>'uid', '') = '' or s is not distinct from old.data->>'status' then return new; end if;
  if s = 'preparing' then
    perform private.notify(new.data->>'uid', 'orderStatus', '👩‍🍳 We''re preparing your order #' || n, '👩‍🍳 نحضّر طلبك #' || n,
      'Thanks for ordering from Crunchi!', 'شكراً لطلبك من Crunchi!', '#account');
  elsif s = 'ready' then
    if dlv then
      perform private.notify(new.data->>'uid', 'orderStatus', '🛵 Your order #' || n || ' is on its way', '🛵 طلبك #' || n || ' في الطريق إليك', 'It will be with you soon.', 'سيصلك قريباً.', '#account');
    else
      perform private.notify(new.data->>'uid', 'orderStatus', '✅ Your order #' || n || ' is ready', '✅ طلبك #' || n || ' جاهز', 'You can pick it up now.', 'يمكنك استلامه الآن.', '#account');
    end if;
  elsif s = 'cancelled' then
    perform private.notify(new.data->>'uid', 'orderStatus', 'Your order #' || n || ' was cancelled', 'تم إلغاء طلبك #' || n,
      'Contact us on WhatsApp if you have any question.', 'تواصل معنا على واتساب لأي سؤال.', '#account');
  end if;
  return new;
end $$;
create or replace trigger notify_order_status after update on public.orders for each row execute function private.on_order_status();
