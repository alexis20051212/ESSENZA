-- Mapa de entregas y chat. Ejecutar después de hardening.sql.

-- ---------- Ubicaciones ----------
alter table public.profiles
  add column if not exists address_lat double precision,
  add column if not exists address_lng double precision,
  add column if not exists store_lat double precision,
  add column if not exists store_lng double precision;
alter table public.orders
  add column if not exists dest_lat double precision,
  add column if not exists dest_lng double precision;

create or replace function public.valid_point(lat double precision, lng double precision)
returns boolean language sql immutable set search_path = '' as $$
  select (lat is null and lng is null)
      or (lat is not null and lng is not null and lat between -90 and 90 and lng between -180 and 180);
$$;
alter table public.profiles drop constraint if exists profiles_address_point, drop constraint if exists profiles_store_point;
alter table public.profiles
  add constraint profiles_address_point check (public.valid_point(address_lat, address_lng)),
  add constraint profiles_store_point check (public.valid_point(store_lat, store_lng));
alter table public.orders drop constraint if exists orders_dest_point;
alter table public.orders add constraint orders_dest_point check (public.valid_point(dest_lat, dest_lng));

-- El punto de la tienda es público (como su dirección); el del cliente nunca sale en estas vistas.
create or replace view public.seller_public as
 select p.id, p.full_name, p.avatar_url, p.store_name, p.has_store, p.store_address, p.delivers, p.created_at,
    round(avg(r.seller_rating), 1) as seller_rating,
    count(r.id)::integer as seller_reviews,
    p.stripe_ready as accepts_card,
    case when p.has_store then p.store_lat end as store_lat,
    case when p.has_store then p.store_lng end as store_lng
   from profiles p left join reviews r on r.seller_id = p.id
  where p.role = 'vendedor'::user_role
  group by p.id;

create or replace view public.product_listing as
 select pr.id, pr.seller_id, pr.name, pr.brand, pr.summary, pr.description, pr.notes, pr.seasons, pr.ml, pr.price,
    pr.stock, pr.images, pr.authenticity_status, pr.created_at,
    s.full_name as seller_name, s.store_name, s.avatar_url as seller_avatar, s.has_store, s.store_address, s.delivers,
    s.seller_rating, s.seller_reviews,
    (select round(avg(reviews.rating), 1) from reviews where reviews.product_id = pr.id) as rating,
    (select count(*)::integer from reviews where reviews.product_id = pr.id) as review_count,
    s.accepts_card, s.store_lat, s.store_lng
   from products pr
     join seller_public s on s.id = pr.seller_id
     join profiles sp on sp.id = pr.seller_id
  where pr.is_active and sp.account_status <> 'baneado';

-- place_order con el punto exacto (opcional: quien llame sin él sigue funcionando).
drop function if exists public.place_order(uuid, integer, text, text, text);
create or replace function public.place_order(
  p_product_id uuid, p_quantity integer, p_delivery_method text, p_delivery_address text, p_payment_method text,
  p_lat double precision default null, p_lng double precision default null)
returns uuid language plpgsql security definer set search_path = public as $$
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
  if not valid_point(p_lat, p_lng) then raise exception 'La ubicación no es válida'; end if;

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
                      payment_status, commission_rate, commission_amount, seller_amount, dest_lat, dest_lng)
  values (auth.uid(), prod.seller_id, prod.id, prod.brand || ' · ' || prod.name, prod.images[1],
          buyer.full_name, buyer.phone, coalesce(seller.store_name, seller.full_name), seller.phone,
          p_quantity, prod.price, v_total, p_delivery_method,
          case when p_delivery_method = 'recoger' then seller.store_address else p_delivery_address end,
          p_payment_method,
          case when p_payment_method = 'tarjeta' then 'pendiente' else 'no_aplica' end,
          v_rate, v_commission, v_total - v_commission,
          case when p_delivery_method = 'recoger' then seller.store_lat else p_lat end,
          case when p_delivery_method = 'recoger' then seller.store_lng else p_lng end)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.place_order(uuid, integer, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.place_order(uuid, integer, text, text, text, double precision, double precision) to authenticated, service_role;

-- ---------- Ubicación en vivo del pedido ----------
-- Solo la última posición (sin historial). Se borra al entregar o cancelar, y deja de verse a los 30 min.
create table if not exists public.order_locations (
  order_id uuid primary key references public.orders(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);
alter table public.order_locations enable row level security;
revoke all on public.order_locations from anon, authenticated;
grant select on public.order_locations to authenticated;
drop policy if exists "ubicación: solo comprador, vendedor o admin" on public.order_locations;
create policy "ubicación: solo comprador, vendedor o admin" on public.order_locations for select to authenticated
  using (updated_at > now() - interval '30 minutes' and exists (
    select 1 from public.orders o where o.id = order_id and o.status = 'vendido'
      and (o.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid()) or public.is_admin())));

create or replace function public.share_order_location(p_order_id uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lat is null or p_lng is null or not valid_point(p_lat, p_lng) then raise exception 'La ubicación no es válida'; end if;
  if not is_active_user(auth.uid()) then raise exception 'Tu cuenta está suspendida'; end if;
  perform 1 from orders where id = p_order_id and seller_id = auth.uid()
     and status = 'vendido' and delivery_method = 'domicilio' for share;
  if not found then raise exception 'Este pedido no está en camino'; end if;
  insert into order_locations (order_id, lat, lng, updated_at) values (p_order_id, p_lat, p_lng, now())
  on conflict (order_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();
end $$;

create or replace function public.stop_order_location(p_order_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from order_locations l using orders o
   where l.order_id = p_order_id and o.id = l.order_id and o.seller_id = auth.uid();
$$;

create or replace function public.clear_order_location()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from order_locations where order_id = new.id;
  return new;
end $$;
drop trigger if exists clear_location on public.orders;
create trigger clear_location after update of status on public.orders
  for each row when (new.status <> 'vendido') execute function public.clear_order_location();

-- ---------- Chat ----------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  buyer_read bigint not null default 0,
  seller_read bigint not null default 0,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (buyer_id, seller_id),
  check (buyer_id <> seller_id)
);
create index if not exists conversations_seller on public.conversations (seller_id);
create index if not exists conversations_product on public.conversations (product_id);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation on public.messages (conversation_id, id);
create index if not exists messages_sender on public.messages (sender_id, created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
-- Solo lectura para los participantes; se escribe únicamente con las funciones de abajo.
revoke all on public.conversations, public.messages from anon, authenticated;
grant select on public.conversations, public.messages to authenticated;
drop policy if exists "chat: solo participantes" on public.conversations;
create policy "chat: solo participantes" on public.conversations for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));
drop policy if exists "mensajes: solo participantes" on public.messages;
create policy "mensajes: solo participantes" on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id
    and (c.buyer_id = (select auth.uid()) or c.seller_id = (select auth.uid()))));

-- Abre (o recupera) el chat desde un perfume publicado o desde un pedido propio.
-- Un vendedor solo puede escribir primero a quien ya le compró.
create or replace function public.open_chat(p_product_id uuid default null, p_order_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_buyer uuid; v_seller uuid; v_product uuid; v_id uuid;
begin
  if auth.uid() is null or not is_active_user(auth.uid()) then raise exception 'Tu cuenta está suspendida'; end if;
  if p_order_id is not null then
    select buyer_id, seller_id, product_id into v_buyer, v_seller, v_product from orders
     where id = p_order_id and auth.uid() in (buyer_id, seller_id);
  else
    select auth.uid(), seller_id, id into v_buyer, v_seller, v_product from products
     where id = p_product_id and is_active and seller_id <> auth.uid() and is_active_user(seller_id);
  end if;
  if v_seller is null then raise exception 'No se puede abrir este chat'; end if;

  select id into v_id from conversations where buyer_id = v_buyer and seller_id = v_seller;
  if v_id is null then
    if (select count(*) from conversations where auth.uid() in (buyer_id, seller_id)
          and created_at > now() - interval '1 day') >= 30 and p_order_id is null then
      raise exception 'Abriste demasiados chats hoy. Inténtalo mañana';
    end if;
    insert into conversations (buyer_id, seller_id, product_id) values (v_buyer, v_seller, v_product)
    on conflict (buyer_id, seller_id) do update set product_id = excluded.product_id returning id into v_id;
  else
    update conversations set product_id = v_product where id = v_id and v_product is not null;
  end if;
  return v_id;
end $$;

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_body text := btrim(p_body, E' \n\r\t'); v_id bigint;
begin
  if not is_active_user(auth.uid()) then raise exception 'Tu cuenta está suspendida'; end if;
  perform 1 from conversations where id = p_conversation_id and auth.uid() in (buyer_id, seller_id) for update;
  if not found then raise exception 'Chat no encontrado'; end if;
  if coalesce(v_body, '') = '' then raise exception 'Escribe un mensaje'; end if;
  if char_length(v_body) > 1000 then raise exception 'El mensaje es demasiado largo (máx. 1000 caracteres)'; end if;
  if (select count(*) from messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Vas muy rápido. Espera un momento';
  end if;
  insert into messages (conversation_id, sender_id, body) values (p_conversation_id, auth.uid(), v_body) returning id into v_id;
  update conversations set last_message_at = now(),
         buyer_read = case when buyer_id = auth.uid() then v_id else buyer_read end,
         seller_read = case when seller_id = auth.uid() then v_id else seller_read end
   where id = p_conversation_id;
  return v_id;
end $$;

create or replace function public.mark_chat_read(p_conversation_id uuid)
returns void language sql security definer set search_path = public as $$
  update conversations c set
    buyer_read = case when c.buyer_id = auth.uid() then greatest(c.buyer_read, m.last) else c.buyer_read end,
    seller_read = case when c.seller_id = auth.uid() then greatest(c.seller_read, m.last) else c.seller_read end
  from (select coalesce(max(id), 0) as last from messages where conversation_id = p_conversation_id) m
  where c.id = p_conversation_id and auth.uid() in (c.buyer_id, c.seller_id);
$$;

-- Lista de chats con el nombre de la otra persona (sin teléfono, dirección ni correo).
create or replace function public.my_chats()
returns table (id uuid, other_id uuid, other_name text, other_avatar text, i_am_seller boolean,
               product_id uuid, product_name text, last_body text, last_message_at timestamptz, unread integer)
language sql stable security definer set search_path = public as $$
  select c.id, o.id,
    case when c.seller_id = o.id then coalesce(o.store_name, o.full_name)
         else coalesce(nullif(split_part(o.full_name, ' ', 1), ''), 'Cliente') end,
    o.avatar_url, c.seller_id = auth.uid(), c.product_id, pr.brand || ' · ' || pr.name,
    (select m.body from messages m where m.conversation_id = c.id order by m.id desc limit 1),
    c.last_message_at,
    (select count(*)::integer from messages m where m.conversation_id = c.id and m.sender_id <> auth.uid()
       and m.id > case when c.buyer_id = auth.uid() then c.buyer_read else c.seller_read end)
  from conversations c
  join profiles o on o.id = case when c.buyer_id = auth.uid() then c.seller_id else c.buyer_id end
  left join products pr on pr.id = c.product_id
  where auth.uid() in (c.buyer_id, c.seller_id)
  order by c.last_message_at desc nulls last, c.created_at desc;
$$;

create or replace function public.unread_messages()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from conversations c join messages m on m.conversation_id = c.id
  where auth.uid() in (c.buyer_id, c.seller_id) and m.sender_id <> auth.uid()
    and m.id > case when c.buyer_id = auth.uid() then c.buyer_read else c.seller_read end;
$$;

revoke all on function public.share_order_location(uuid, double precision, double precision), public.stop_order_location(uuid),
  public.clear_order_location(), public.open_chat(uuid, uuid), public.send_message(uuid, text), public.mark_chat_read(uuid),
  public.my_chats(), public.unread_messages() from public, anon, authenticated;
grant execute on function public.share_order_location(uuid, double precision, double precision), public.stop_order_location(uuid),
  public.open_chat(uuid, uuid), public.send_message(uuid, text), public.mark_chat_read(uuid),
  public.my_chats(), public.unread_messages() to authenticated;
