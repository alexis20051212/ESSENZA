-- =====================================================================
--  ESSENZA · Ajustes de seguridad (ejecutar después de schema.sql y stripe.sql)
-- =====================================================================

-- 1) La insignia "verificado" se pierde si cambia la identidad del perfume.
create or replace function public.protect_product_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.authenticity_status := 'pendiente';
    else
      new.authenticity_status := case
        when new.proof_path is distinct from old.proof_path
          or new.batch_code is distinct from old.batch_code
          or new.name is distinct from old.name
          or new.brand is distinct from old.brand
          or new.ml is distinct from old.ml
          or new.images is distinct from old.images
          then 'pendiente' else old.authenticity_status end;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.protect_product_columns() from public, anon, authenticated;

-- 2) Un vendedor suspendido no puede editar ni republicar.
drop policy if exists "vendedor edita lo suyo, admin todo" on public.products;
create policy "vendedor edita lo suyo, admin todo" on public.products for update
  using (seller_id = auth.uid() or public.is_admin())
  with check (public.is_admin() or (seller_id = auth.uid() and public.is_active_user(auth.uid())));

-- 3) Quien recibe un reporte no ve quién lo hizo.
drop policy if exists "ver reportes hechos, recibidos o admin" on public.reports;
create policy "ver reportes hechos o admin" on public.reports for select
  using (reporter_id = auth.uid() or public.is_admin());

create or replace view public.reports_received as
select r.id, r.reported_user_id, r.product_id, r.order_id, r.reason, r.description,
       r.status, r.admin_note, r.created_at
from public.reports r
where r.reported_user_id = auth.uid();
revoke all on public.reports_received from anon;
grant select on public.reports_received to authenticated;

-- 4) Las pruebas de autenticidad no se pueden sobrescribir (solo subir nuevas).
drop policy if exists "actualizar mi carpeta" on storage.objects;
create policy "actualizar mi carpeta" on storage.objects for update to authenticated
  using (bucket_id in ('perfumes', 'avatars')
         and (storage.foldername(name))[1] = auth.uid()::text);

-- 5) La prueba debe estar en la carpeta del propio vendedor.
alter table public.products drop constraint if exists proof_en_carpeta_del_vendedor;
alter table public.products add constraint proof_en_carpeta_del_vendedor
  check (proof_path is null or split_part(proof_path, '/', 1) = seller_id::text) not valid;

-- 6) Un pedido cuyo dinero ya se transfirió al vendedor no se puede cancelar
--    (ver update_order_status en la migración no_cancel_after_transfer).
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
  if p_status = 'cancelado' and o.stripe_transfer_id is not null then
    raise exception 'Este pedido ya se pagó al vendedor; repórtalo para que lo revise el administrador';
  end if;
  if p_status = 'cancelado' and o.product_id is not null then
    update products set stock = stock + o.quantity where id = o.product_id;
  end if;
  update orders set status = p_status,
         delivered_at = case when p_status = 'entregado' then now() else delivered_at end
  where id = p_order_id;
end $$;
revoke execute on function public.update_order_status(uuid, text) from public, anon;
grant execute on function public.update_order_status(uuid, text) to authenticated;
