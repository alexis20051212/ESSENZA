-- =====================================================================
--  ESSENZA · Marketplace de perfumes
--  Ejecuta este archivo completo en Supabase → SQL Editor → New query.
-- =====================================================================

-- ---------- Perfiles y roles (Módulo 1) ----------
create type public.user_role as enum ('cliente', 'vendedor', 'admin');

create table public.profiles (
  id              uuid primary key references auth.users on delete cascade,
  role            public.user_role not null default 'cliente',
  full_name       text not null default '',
  avatar_url      text,
  phone           text,
  address         text,
  -- Datos del vendedor
  has_store       boolean not null default false,  -- tiene tienda física
  store_name      text,
  store_address   text,
  delivers        boolean not null default true,   -- reparte a domicilio
  -- Moderación (solo admin)
  account_status  text not null default 'activo'
                  check (account_status in ('activo', 'suspendido', 'baneado')),
  suspended_until timestamptz,
  sanction_note   text,
  created_at      timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_active_user(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = uid
      and (account_status = 'activo'
           or (account_status = 'suspendido' and suspended_until is not null and suspended_until < now()))
  );
$$;

-- Crea el perfil al registrarse. Nadie puede registrarse como admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  r public.user_role := case when meta->>'role' = 'vendedor' then 'vendedor' else 'cliente' end;
begin
  insert into profiles (id, role, full_name, phone, address, has_store, store_name, store_address, delivers)
  values (
    new.id, r,
    coalesce(meta->>'full_name', ''),
    meta->>'phone',
    meta->>'address',
    coalesce((meta->>'has_store')::boolean, false),
    meta->>'store_name',
    meta->>'store_address',
    coalesce((meta->>'delivers')::boolean, true)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- Un usuario no puede cambiarse el rol ni quitarse una sanción.
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role            := old.role;
    new.account_status  := old.account_status;
    new.suspended_until := old.suspended_until;
    new.sanction_note   := old.sanction_note;
  end if;
  return new;
end $$;

create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile_columns();

alter table public.profiles enable row level security;
create policy "ver mi perfil o admin" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy "editar mi perfil o admin" on public.profiles for update
  using (id = auth.uid() or public.is_admin());

-- ---------- Publicaciones de perfumes (Módulo 5) ----------
create table public.products (
  id                   uuid primary key default gen_random_uuid(),
  seller_id            uuid not null references public.profiles on delete cascade,
  name                 text not null,
  brand                text not null,
  summary              text not null default '',      -- mini resumen para la tarjeta
  description          text not null default '',
  notes                text[] not null default '{}',  -- notas olfativas
  seasons              text[] not null default '{}',  -- primavera, verano, otoño, invierno
  ml                   integer not null check (ml > 0),
  price                numeric(10,2) not null check (price >= 0),
  stock                integer not null default 0 check (stock >= 0),
  images               text[] not null default '{}',
  -- Autenticidad: código de lote + foto de factura/ticket que revisa el admin
  batch_code           text,
  proof_path           text,
  authenticity_status  text not null default 'pendiente'
                       check (authenticity_status in ('pendiente', 'verificado', 'rechazado')),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.products enable row level security;
create policy "ver activos, propios o admin" on public.products for select
  using (is_active or seller_id = auth.uid() or public.is_admin());
create policy "vendedor activo publica" on public.products for insert
  with check (
    seller_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'vendedor')
    and public.is_active_user(auth.uid())
  );
create policy "vendedor edita lo suyo, admin todo" on public.products for update
  using (seller_id = auth.uid() or public.is_admin());
create policy "vendedor o admin elimina" on public.products for delete
  using (seller_id = auth.uid() or public.is_admin());

-- El vendedor no puede marcar su propio perfume como verificado.
create or replace function public.protect_product_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.authenticity_status := 'pendiente';
    else
      new.authenticity_status := case
        when new.proof_path is distinct from old.proof_path or new.batch_code is distinct from old.batch_code
          then 'pendiente' else old.authenticity_status end;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger protect_product before insert or update on public.products
  for each row execute function public.protect_product_columns();

-- ---------- Pedidos (Módulos 3 y 7) ----------
create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  buyer_id          uuid not null references public.profiles on delete cascade,
  seller_id         uuid not null references public.profiles on delete cascade,
  product_id        uuid references public.products on delete set null,
  product_name      text not null,
  product_image     text,
  buyer_name        text,
  buyer_phone       text,
  seller_name       text,
  seller_phone      text,
  quantity          integer not null check (quantity > 0),
  unit_price        numeric(10,2) not null,
  total             numeric(10,2) not null,
  delivery_method   text not null check (delivery_method in ('recoger', 'domicilio')),
  delivery_address  text,
  payment_method    text not null check (payment_method in ('paypal', 'tarjeta', 'efectivo')),
  status            text not null default 'pendiente'
                    check (status in ('pendiente', 'vendido', 'entregado', 'cancelado')),
  created_at        timestamptz not null default now(),
  delivered_at      timestamptz
);

alter table public.orders enable row level security;
create policy "comprador, vendedor o admin ven el pedido" on public.orders for select
  using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin());
-- Los pedidos solo se crean / actualizan con las funciones de abajo.

create or replace function public.place_order(
  p_product_id uuid, p_quantity integer, p_delivery_method text,
  p_delivery_address text, p_payment_method text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  prod products%rowtype;
  seller profiles%rowtype;
  buyer profiles%rowtype;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not is_active_user(auth.uid()) then raise exception 'Tu cuenta está suspendida'; end if;
  if p_quantity < 1 then raise exception 'Cantidad inválida'; end if;

  select * into prod from products where id = p_product_id and is_active for update;
  if not found then raise exception 'El perfume ya no está disponible'; end if;
  if prod.seller_id = auth.uid() then raise exception 'No puedes comprar tu propio perfume'; end if;
  if prod.stock < p_quantity then raise exception 'Stock insuficiente para %', prod.name; end if;

  select * into seller from profiles where id = prod.seller_id;
  select * into buyer from profiles where id = auth.uid();
  if p_delivery_method = 'recoger' and not seller.has_store then
    raise exception '% no tiene tienda para recoger', coalesce(seller.store_name, 'El vendedor');
  end if;
  if p_delivery_method = 'domicilio' and not seller.delivers then
    raise exception '% solo entrega en tienda', coalesce(seller.store_name, 'El vendedor');
  end if;
  if p_delivery_method = 'domicilio' and coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'Indica la dirección de entrega';
  end if;

  update products set stock = stock - p_quantity where id = prod.id;

  insert into orders (buyer_id, seller_id, product_id, product_name, product_image,
                      buyer_name, buyer_phone, seller_name, seller_phone, quantity,
                      unit_price, total, delivery_method, delivery_address, payment_method)
  values (auth.uid(), prod.seller_id, prod.id, prod.brand || ' · ' || prod.name, prod.images[1],
          buyer.full_name, buyer.phone, coalesce(seller.store_name, seller.full_name), seller.phone,
          p_quantity, prod.price, prod.price * p_quantity, p_delivery_method,
          case when p_delivery_method = 'recoger' then seller.store_address else p_delivery_address end,
          p_payment_method)
  returning id into new_id;
  return new_id;
end $$;

-- El vendedor marca "vendido" y luego "entregado" (esto habilita la calificación).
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
  if p_status = 'cancelado' and o.product_id is not null then
    update products set stock = stock + o.quantity where id = o.product_id;
  end if;
  update orders set status = p_status,
         delivered_at = case when p_status = 'entregado' then now() else delivered_at end
  where id = p_order_id;
end $$;

-- ---------- Calificaciones (Módulo 7) ----------
create table public.reviews (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null unique references public.orders on delete cascade,
  product_id     uuid references public.products on delete set null,
  seller_id      uuid not null references public.profiles on delete cascade,
  buyer_id       uuid not null references public.profiles on delete cascade,
  rating         integer not null check (rating between 1 and 5),        -- perfume
  seller_rating  integer not null check (seller_rating between 1 and 5), -- vendedor
  comment        text,
  created_at     timestamptz not null default now()
);

alter table public.reviews enable row level security;
create policy "reseñas públicas" on public.reviews for select using (true);
create policy "solo quien recibió el pedido califica" on public.reviews for insert
  with check (
    buyer_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.buyer_id = auth.uid() and o.status = 'entregado'
        and o.seller_id = reviews.seller_id
        and o.product_id is not distinct from reviews.product_id
    )
  );
create policy "admin borra reseñas" on public.reviews for delete using (public.is_admin());

-- ---------- Reportes (Módulo 6) ----------
create table public.reports (
  id                uuid primary key default gen_random_uuid(),
  reporter_id       uuid not null references public.profiles on delete cascade,
  reported_user_id  uuid not null references public.profiles on delete cascade,
  product_id        uuid references public.products on delete set null,
  order_id          uuid references public.orders on delete set null,
  reason            text not null check (reason in (
                      'producto_falso', 'producto_danado', 'problema_vendedor',
                      'entrega_tarde', 'no_entregado', 'robo', 'problema_comprador', 'otro')),
  description       text not null default '',
  status            text not null default 'pendiente'
                    check (status in ('pendiente', 'en_revision', 'resuelto', 'descartado')),
  admin_note        text,
  created_at        timestamptz not null default now()
);

alter table public.reports enable row level security;
create policy "crear reporte propio" on public.reports for insert
  with check (reporter_id = auth.uid() and reported_user_id <> auth.uid());
create policy "ver reportes hechos, recibidos o admin" on public.reports for select
  using (reporter_id = auth.uid() or reported_user_id = auth.uid() or public.is_admin());
create policy "admin gestiona reportes" on public.reports for update using (public.is_admin());

-- ---------- Vistas públicas (Home) ----------
-- Datos del vendedor que sí puede ver cualquiera (sin dirección ni teléfono personal).
create or replace view public.seller_public as
select p.id, p.full_name, p.avatar_url, p.store_name, p.has_store, p.store_address, p.delivers,
       p.created_at,
       round(avg(r.seller_rating)::numeric, 1) as seller_rating,
       count(r.id)::int as seller_reviews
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
       (select count(*)::int from public.reviews where product_id = pr.id) as review_count
from public.products pr
join public.seller_public s on s.id = pr.seller_id
join public.profiles sp on sp.id = pr.seller_id
where pr.is_active and sp.account_status <> 'baneado';

grant select on public.seller_public, public.product_listing to anon, authenticated;

-- Nombre visible de quien dejó la reseña.
create or replace view public.review_listing as
select r.id, r.product_id, r.seller_id, r.rating, r.seller_rating, r.comment, r.created_at,
       coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'Comprador') as buyer_name
from public.reviews r join public.profiles p on p.id = r.buyer_id;
grant select on public.review_listing to anon, authenticated;

-- ---------- Storage: fotos y pruebas de autenticidad ----------
insert into storage.buckets (id, name, public) values
  ('perfumes', 'perfumes', true),
  ('avatars', 'avatars', true),
  ('pruebas', 'pruebas', false)
on conflict (id) do nothing;

create policy "subir a mi carpeta" on storage.objects for insert to authenticated
  with check (bucket_id in ('perfumes', 'avatars', 'pruebas')
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "actualizar mi carpeta" on storage.objects for update to authenticated
  using (bucket_id in ('perfumes', 'avatars', 'pruebas')
         and (storage.foldername(name))[1] = auth.uid()::text);
create policy "borrar mi carpeta" on storage.objects for delete to authenticated
  using (bucket_id in ('perfumes', 'avatars', 'pruebas')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "pruebas: dueño o admin" on storage.objects for select to authenticated
  using (bucket_id = 'pruebas'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- Permisos de funciones ----------
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_profile_columns() from public, anon, authenticated;
revoke execute on function public.protect_product_columns() from public, anon, authenticated;
revoke execute on function public.place_order(uuid, integer, text, text, text) from public, anon;
revoke execute on function public.update_order_status(uuid, text) from public, anon;
grant execute on function public.place_order(uuid, integer, text, text, text) to authenticated;
grant execute on function public.update_order_status(uuid, text) to authenticated;

-- ---------- Crear el administrador ----------
-- 1) Regístrate en la web con el correo del administrador.
-- 2) Ejecuta (cambiando el correo):
--    update public.profiles set role = 'admin'
--    where id = (select id from auth.users where email = 'admin@tucorreo.com');
