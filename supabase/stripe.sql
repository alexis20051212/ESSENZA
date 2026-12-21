-- =====================================================================
--  ESSENZA · Pagos con tarjeta (Stripe Connect) y comisión de la página
--  Ejecuta este archivo después de schema.sql.
-- =====================================================================

-- ---------- Cuenta Stripe del vendedor ----------
alter table public.profiles
  add column if not exists stripe_account_id text unique,
  add column if not exists stripe_ready boolean not null default false; -- ya puede recibir pagos

-- Ni el vendedor ni el admin pueden fingir que su cuenta Stripe está lista:
-- solo el servidor (con la clave de servicio, sin auth.uid()) cambia estas columnas.
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.stripe_account_id := old.stripe_account_id;
    new.stripe_ready      := old.stripe_ready;
    if not public.is_admin() then
      new.role            := old.role;
      new.account_status  := old.account_status;
      new.suspended_until := old.suspended_until;
      new.sanction_note   := old.sanction_note;
    end if;
  end if;
  return new;
end $$;

-- ---------- Pago y comisión de cada pedido ----------
alter table public.orders
  add column if not exists payment_status text not null default 'no_aplica'
    check (payment_status in ('no_aplica', 'pendiente', 'pagado', 'reembolsado')),
  add column if not exists commission_rate numeric(5,4) not null default 0,
  add column if not exists commission_amount numeric(10,2) not null default 0,
  add column if not exists seller_amount numeric(10,2),
  add column if not exists stripe_session_id text,
  add column if not exists stripe_payment_intent text,
  add column if not exists stripe_transfer_id text,
  add column if not exists stripe_refund_id text,
  add column if not exists paid_at timestamptz;

update public.orders set seller_amount = total where seller_amount is null;
create index if not exists orders_stripe_session_idx on public.orders (stripe_session_id);

-- Comisión de la página sobre los pagos con tarjeta.
create or replace function public.card_commission_rate()
returns numeric language sql immutable as $$ select 0.05::numeric $$;

create or replace function public.place_order(
  p_product_id uuid, p_quantity integer, p_delivery_method text,
  p_delivery_address text, p_payment_method text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  prod products%rowtype;
  seller profiles%rowtype;
  buyer profiles%rowtype;
  new_id uuid;
  v_total numeric(10,2);
  v_rate numeric(5,4) := 0;
  v_commission numeric(10,2) := 0;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not is_active_user(auth.uid()) then raise exception 'Tu cuenta está suspendida'; end if;
  if p_quantity < 1 then raise exception 'Cantidad inválida'; end if;
  if p_payment_method not in ('paypal', 'tarjeta', 'efectivo') then raise exception 'Método de pago inválido'; end if;

  select * into prod from products where id = p_product_id and is_active for update;
  if not found then raise exception 'El perfume ya no está disponible'; end if;
  if prod.seller_id = auth.uid() then raise exception 'No puedes comprar tu propio perfume'; end if;
  if prod.stock < p_quantity then raise exception 'Stock insuficiente para %', prod.name; end if;

  select * into seller from profiles where id = prod.seller_id;
  select * into buyer from profiles where id = auth.uid();
  if not is_active_user(prod.seller_id) then raise exception 'Este vendedor no está disponible por ahora'; end if;
  if p_delivery_method = 'recoger' and not seller.has_store then
    raise exception '% no tiene tienda para recoger', coalesce(seller.store_name, 'El vendedor');
  end if;
  if p_delivery_method = 'domicilio' and not seller.delivers then
    raise exception '% solo entrega en tienda', coalesce(seller.store_name, 'El vendedor');
  end if;
  if p_delivery_method = 'domicilio' and coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'Indica la dirección de entrega';
  end if;
  if p_payment_method = 'tarjeta' and not seller.stripe_ready then
    raise exception '% aún no acepta pagos con tarjeta', coalesce(seller.store_name, 'El vendedor');
  end if;

  v_total := prod.price * p_quantity;
  if p_payment_method = 'tarjeta' then
    v_rate := card_commission_rate();
    v_commission := round(v_total * v_rate, 2);
  end if;

  update products set stock = stock - p_quantity where id = prod.id;

  insert into orders (buyer_id, seller_id, product_id, product_name, product_image,
                      buyer_name, buyer_phone, seller_name, seller_phone, quantity,
                      unit_price, total, delivery_method, delivery_address, payment_method,
                      payment_status, commission_rate, commission_amount, seller_amount)
  values (auth.uid(), prod.seller_id, prod.id, prod.brand || ' · ' || prod.name, prod.images[1],
          buyer.full_name, buyer.phone, coalesce(seller.store_name, seller.full_name), seller.phone,
          p_quantity, prod.price, v_total, p_delivery_method,
          case when p_delivery_method = 'recoger' then seller.store_address else p_delivery_address end,
          p_payment_method,
          case when p_payment_method = 'tarjeta' then 'pendiente' else 'no_aplica' end,
          v_rate, v_commission, v_total - v_commission)
  returning id into new_id;
  return new_id;
end $$;

-- El vendedor no puede avanzar un pedido con tarjeta hasta que Stripe confirme el pago.
create or replace function public.update_order_status(p_order_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare o orders%rowtype;
begin
  select * into o from orders where id = p_order_id for update;
  if not found or (o.seller_id <> auth.uid() and not is_admin()) then
    raise exception 'Pedido no encontrado';
  end if;
  if not ((o.status = 'pendiente' and p_status in ('vendido', 'cancelado'))
       or (o.status = 'vendido' and p_status in ('entregado', 'cancelado'))) then
    raise exception 'Cambio de estado no permitido';
  end if;
  if o.payment_status = 'pendiente' and p_status <> 'cancelado' then
    raise exception 'El pago con tarjeta aún no se ha confirmado';
  end if;
  if p_status = 'cancelado' and o.product_id is not null then
    update products set stock = stock + o.quantity where id = o.product_id;
  end if;
  update orders set status = p_status,
         delivered_at = case when p_status = 'entregado' then now() else delivered_at end
  where id = p_order_id;
end $$;

-- Libera los pedidos con tarjeta que nunca se pagaron (pago cancelado o vencido)
-- y devuelve el stock. Solo la llama el servidor con la clave de servicio.
create or replace function public.release_unpaid_orders(p_order_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare o orders%rowtype;
begin
  for o in
    select * from orders
    where id = any(p_order_ids) and payment_status = 'pendiente' and status <> 'cancelado'
    for update
  loop
    if o.product_id is not null then
      update products set stock = stock + o.quantity where id = o.product_id;
    end if;
    update orders set status = 'cancelado' where id = o.id;
  end loop;
end $$;

-- ---------- Vistas públicas: ¿el vendedor acepta tarjeta? ----------
create or replace view public.seller_public as
select p.id, p.full_name, p.avatar_url, p.store_name, p.has_store, p.store_address, p.delivers,
       p.created_at,
       round(avg(r.seller_rating)::numeric, 1) as seller_rating,
       count(r.id)::int as seller_reviews,
       p.stripe_ready as accepts_card
from public.profiles p
left join public.reviews r on r.seller_id = p.id
where p.role = 'vendedor'
group by p.id;

create or replace view public.product_listing as
select pr.id, pr.seller_id, pr.name, pr.brand, pr.summary, pr.description, pr.notes, pr.seasons,
       pr.ml, pr.price, pr.stock, pr.images, pr.authenticity_status, pr.created_at,
       s.full_name as seller_name, s.store_name, s.avatar_url as seller_avatar,
       s.has_store, s.store_address, s.delivers,
       s.seller_rating, s.seller_reviews,
       (select round(avg(rating)::numeric, 1) from public.reviews where product_id = pr.id) as rating,
       (select count(*)::int from public.reviews where product_id = pr.id) as review_count,
       s.accepts_card
from public.products pr
join public.seller_public s on s.id = pr.seller_id
join public.profiles sp on sp.id = pr.seller_id
where pr.is_active and sp.account_status <> 'baneado';

-- ---------- Permisos ----------
revoke execute on function public.release_unpaid_orders(uuid[]) from public, anon, authenticated;
grant execute on function public.release_unpaid_orders(uuid[]) to service_role;
revoke execute on function public.protect_profile_columns() from public, anon, authenticated;
revoke execute on function public.place_order(uuid, integer, text, text, text) from public, anon;
revoke execute on function public.update_order_status(uuid, text) from public, anon;
grant execute on function public.place_order(uuid, integer, text, text, text) to authenticated;
grant execute on function public.update_order_status(uuid, text) to authenticated;
