-- =====================================================================
--  ESSENZA · Endurecimiento general (ejecutar después de security.sql)
--  Las reglas viven en la base para que valgan aunque alguien llame a la API
--  de Supabase directamente, sin pasar por la página.
-- =====================================================================

-- ---------- Archivos: solo imágenes (y PDF en pruebas), máx. 5 MB ----------
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id in ('perfumes', 'avatars');
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
where id = 'pruebas';

-- ---------- Las fotos solo pueden venir del almacenamiento propio ----------
-- (evita que alguien ponga enlaces a imágenes de otros sitios para rastrear visitantes)
-- ⚠ Cambia "dqrcyvaaovswgtppwgnz" por la referencia de TU proyecto de Supabase.
create or replace function public.own_storage_url(url text, bucket text, owner uuid)
returns boolean language sql immutable set search_path = public as $$
  select url ~ ('^https://dqrcyvaaovswgtppwgnz\.supabase\.co/storage/v1/object/public/'
                || bucket || '/' || owner::text || '/[A-Za-z0-9._-]+$')
     and url !~ '\.\.'
$$;

create or replace function public.all_own_images(urls text[], owner uuid)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(bool_and(public.own_storage_url(u, 'perfumes', owner)), true)
  from unnest(urls) u
$$;

alter table public.products drop constraint if exists imagenes_propias;
alter table public.products add constraint imagenes_propias
  check (cardinality(images) <= 6 and public.all_own_images(images, seller_id)) not valid;

alter table public.profiles drop constraint if exists avatar_propio;
alter table public.profiles add constraint avatar_propio
  check (avatar_url is null or public.own_storage_url(avatar_url, 'avatars', id)) not valid;

-- ---------- Largo máximo de los textos ----------
alter table public.profiles drop constraint if exists largos_perfil;
alter table public.profiles add constraint largos_perfil check (
  char_length(full_name) <= 80 and char_length(coalesce(phone, '')) <= 30
  and char_length(coalesce(address, '')) <= 200 and char_length(coalesce(store_name, '')) <= 80
  and char_length(coalesce(store_address, '')) <= 200 and char_length(coalesce(sanction_note, '')) <= 500
) not valid;

alter table public.products drop constraint if exists largos_producto;
alter table public.products add constraint largos_producto check (
  char_length(name) <= 120 and char_length(brand) <= 80 and char_length(summary) <= 160
  and char_length(description) <= 4000 and char_length(coalesce(batch_code, '')) <= 60
  and cardinality(notes) <= 15 and cardinality(seasons) <= 4
  and price <= 1000000 and stock <= 10000 and ml <= 5000
) not valid;

alter table public.reviews drop constraint if exists largo_comentario;
alter table public.reviews add constraint largo_comentario
  check (char_length(coalesce(comment, '')) <= 1000) not valid;

alter table public.reports drop constraint if exists largos_reporte;
alter table public.reports add constraint largos_reporte check (
  char_length(description) <= 2000 and char_length(coalesce(admin_note, '')) <= 1000
) not valid;

-- ---------- Reportes: solo cuentas activas, del propio pedido y con tope diario ----------
create or replace function public.check_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if not public.is_active_user(auth.uid()) then
    raise exception 'Tu cuenta está suspendida';
  end if;
  if (select count(*) from reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Demasiados reportes hoy. Inténtalo mañana';
  end if;
  -- Si menciona un pedido, quien reporta debe ser parte de ese pedido y reportar a la otra parte.
  if new.order_id is not null and not exists (
    select 1 from orders o where o.id = new.order_id
      and ((o.buyer_id = auth.uid() and o.seller_id = new.reported_user_id)
        or (o.seller_id = auth.uid() and o.buyer_id = new.reported_user_id))
  ) then
    raise exception 'Pedido no válido para este reporte';
  end if;
  -- Si menciona un perfume, debe ser del usuario reportado.
  if new.product_id is not null and not exists (
    select 1 from products p where p.id = new.product_id and p.seller_id = new.reported_user_id
  ) then
    raise exception 'Perfume no válido para este reporte';
  end if;
  new.status := 'pendiente';
  new.admin_note := null;
  return new;
end $$;

drop trigger if exists check_report on public.reports;
create trigger check_report before insert on public.reports
  for each row execute function public.check_report();

-- ---------- Calificar: solo cuentas activas ----------
drop policy if exists "solo quien recibió el pedido califica" on public.reviews;
create policy "solo quien recibió el pedido califica" on public.reviews for insert
  with check (
    buyer_id = auth.uid()
    and public.is_active_user(auth.uid())
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.buyer_id = auth.uid() and o.status = 'entregado'
        and o.seller_id = reviews.seller_id
        and o.product_id is not distinct from reviews.product_id
    )
  );

-- ---------- Validar las restricciones sobre los datos existentes ----------
-- (si alguna falla, corrige primero las filas que no cumplen)
alter table public.products validate constraint imagenes_propias;
alter table public.products validate constraint largos_producto;
alter table public.products validate constraint proof_en_carpeta_del_vendedor;
alter table public.profiles validate constraint avatar_propio;
alter table public.profiles validate constraint largos_perfil;
alter table public.reviews validate constraint largo_comentario;
alter table public.reports validate constraint largos_reporte;

-- ---------- Funciones ----------
create or replace function public.card_commission_rate()
returns numeric language sql immutable set search_path = public as $$ select 0.05::numeric $$;

-- is_active_user no hace falta sin sesión (evita consultar si una cuenta está suspendida).
revoke execute on function public.is_active_user(uuid) from public, anon;
grant execute on function public.is_active_user(uuid) to authenticated;
revoke execute on function public.check_report() from public, anon, authenticated;
