-- =====================================================================
--  ESSENZA · Pruebas de seguridad de la base de datos
--  Pégalo en Supabase → SQL Editor y ejecútalo.
--  Crea usuarios y datos de prueba, intenta ataques reales como si fuera cada
--  usuario, y al final TODO SE DESHACE (el bloque termina con un error a propósito).
--  Resultado esperado:  "RESULTADO: N/N pruebas OK"
--  Si algo falla verás:  "RESULTADO: FALLARON ... → <lista>"
-- =====================================================================
do $$
declare
  buyer   uuid := gen_random_uuid();
  buyer2  uuid := gen_random_uuid();
  seller  uuid := gen_random_uuid();
  seller2 uuid := gen_random_uuid();
  prod    uuid;
  prod2   uuid;
  oid     uuid;
  n       int;
  total   int := 0;
  fails   text[] := '{}';
  img     text;
begin
  -- ---------- Preparación (como administrador de la base) ----------
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (buyer,   'b1-'||buyer||'@test.invalid',  '{"full_name":"Comprador","role":"admin"}', 'authenticated', 'authenticated'),
    (buyer2,  'b2-'||buyer2||'@test.invalid', '{"full_name":"Otro comprador"}', 'authenticated', 'authenticated'),
    (seller,  's1-'||seller||'@test.invalid', '{"full_name":"Vendedor","role":"vendedor","store_name":"Tienda A","has_store":true,"store_address":"Calle 1"}', 'authenticated', 'authenticated'),
    (seller2, 's2-'||seller2||'@test.invalid','{"full_name":"Vendedor 2","role":"vendedor","store_name":"Tienda B"}', 'authenticated', 'authenticated');
  update profiles set phone = '5550001', address = 'Casa secreta 123' where id in (buyer, seller, seller2);

  img := 'https://dqrcyvaaovswgtppwgnz.supabase.co/storage/v1/object/public/perfumes/' || seller || '/a.png';
  insert into products (seller_id, name, brand, ml, price, stock, images, authenticity_status)
    values (seller, 'Test A', 'Marca', 100, 500, 5, array[img], 'pendiente') returning id into prod;
  insert into products (seller_id, name, brand, ml, price, stock, authenticity_status)
    values (seller2, 'Test B', 'Marca', 50, 300, 5, 'verificado') returning id into prod2;

  -- ===================== 1. Registro =====================
  total := total + 1;
  if (select role from profiles where id = buyer) <> 'cliente' then fails := array_append(fails, 'registrarse como admin'); end if;

  -- ===================== 2. Como COMPRADOR =====================
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;

  total := total + 1;  -- escalar privilegios
  update profiles set role = 'admin', account_status = 'activo', stripe_ready = true, stripe_account_id = 'acct_x' where id = buyer;
  if exists (select 1 from profiles where id = buyer and (role = 'admin' or stripe_ready or stripe_account_id is not null)) then
    fails := array_append(fails, 'autoasignarse admin o Stripe'); end if;

  total := total + 1;  -- leer datos privados de otros
  if exists (select 1 from profiles where id <> buyer) then fails := array_append(fails, 'leer perfiles ajenos'); end if;

  total := total + 1;  -- editar el perfil de otro
  update profiles set full_name = 'hackeado' where id = seller;
  reset role;
  if (select full_name from profiles where id = seller) = 'hackeado' then fails := array_append(fails, 'editar perfil ajeno'); end if;
  set local role authenticated;

  total := total + 1;  -- crear un pedido directamente con precio inventado
  begin
    insert into orders (buyer_id, seller_id, product_id, product_name, quantity, unit_price, total, delivery_method, payment_method)
      values (buyer, seller, prod, 'x', 1, 1, 1, 'recoger', 'efectivo');
    fails := array_append(fails, 'insertar pedido directo');
  exception when others then null; end;

  total := total + 1;  -- comprar: el precio lo pone la base, no el cliente
  oid := place_order(prod, 2, 'recoger', null, 'efectivo');
  if (select o.total from orders o where o.id = oid) <> 1000 then fails := array_append(fails, 'precio del pedido manipulable'); end if;

  total := total + 1;  -- cantidades inválidas
  begin perform place_order(prod, 0, 'recoger', null, 'efectivo'); fails := array_append(fails, 'cantidad 0');
  exception when others then null; end;
  begin perform place_order(prod, -5, 'recoger', null, 'efectivo'); fails := array_append(fails, 'cantidad negativa');
  exception when others then null; end;
  begin perform place_order(prod, 999, 'recoger', null, 'efectivo'); fails := array_append(fails, 'comprar más del stock');
  exception when others then null; end;

  total := total + 1;  -- método de pago o entrega inválidos
  begin perform place_order(prod, 1, 'teletransporte', null, 'efectivo'); fails := array_append(fails, 'entrega inválida');
  exception when others then null; end;
  begin perform place_order(prod, 1, 'recoger', null, 'bitcoin'); fails := array_append(fails, 'pago inválido');
  exception when others then null; end;

  total := total + 1;  -- tarjeta con vendedor sin Stripe
  begin perform place_order(prod, 1, 'recoger', null, 'tarjeta'); fails := array_append(fails, 'tarjeta sin Stripe');
  exception when others then null; end;

  total := total + 1;  -- marcar su pedido como pagado / entregado
  update orders set payment_status = 'pagado', status = 'entregado' where id = oid;
  if (select status from orders where id = oid) <> 'pendiente' then fails := array_append(fails, 'editar pedido directo'); end if;
  begin perform update_order_status(oid, 'vendido'); fails := array_append(fails, 'comprador cambia estado');
  exception when others then null; end;

  total := total + 1;  -- calificar antes de recibir
  begin
    insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer, 1, 1);
    fails := array_append(fails, 'calificar sin entrega');
  exception when others then null; end;

  total := total + 1;  -- liberar pedidos (solo el servidor)
  begin perform release_unpaid_orders(array[oid]); fails := array_append(fails, 'release_unpaid_orders accesible');
  exception when others then null; end;

  total := total + 1;  -- publicar siendo cliente
  begin
    insert into products (seller_id, name, brand, ml, price) values (buyer, 'x', 'x', 1, 1);
    fails := array_append(fails, 'cliente publica');
  exception when others then null; end;

  total := total + 1;  -- tocar productos ajenos
  update products set price = 1 where id = prod;
  delete from products where id = prod2;
  reset role;
  if (select price from products where id = prod) <> 500 or not exists (select 1 from products where id = prod2) then
    fails := array_append(fails, 'modificar producto ajeno'); end if;
  set local role authenticated;

  total := total + 1;  -- reportar en nombre de otro / a sí mismo / con estado resuelto
  begin
    insert into reports (reporter_id, reported_user_id, reason, description) values (buyer2, seller, 'otro', 'suplantación');
    fails := array_append(fails, 'reportar como otro');
  exception when others then null; end;
  begin
    insert into reports (reporter_id, reported_user_id, reason, description) values (buyer, buyer, 'otro', 'a mí mismo');
    fails := array_append(fails, 'reportarse a sí mismo');
  exception when others then null; end;
  insert into reports (reporter_id, reported_user_id, reason, description, status, admin_note)
    values (buyer, seller, 'producto_falso', 'prueba de reporte', 'resuelto', 'ok');
  if exists (select 1 from reports where reporter_id = buyer and status <> 'pendiente') then fails := array_append(fails, 'reporte con estado forzado'); end if;

  total := total + 1;  -- el admin es el único que modera reportes
  update reports set status = 'descartado' where reporter_id = buyer;
  if exists (select 1 from reports where reporter_id = buyer and status = 'descartado') then fails := array_append(fails, 'moderar reporte propio'); end if;

  total := total + 1;  -- subir archivos a la carpeta de otro
  begin
    insert into storage.objects (bucket_id, name, owner) values ('perfumes', seller || '/hack.png', buyer);
    fails := array_append(fails, 'subir a carpeta ajena');
  exception when others then null; end;

  total := total + 1;  -- ver facturas privadas de otro
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into storage.objects (bucket_id, name, owner) values ('pruebas', seller || '/factura.png', seller);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if exists (select 1 from storage.objects where bucket_id = 'pruebas' and name like seller || '/%') then
    fails := array_append(fails, 'leer factura ajena'); end if;

  -- ===================== 3. Como VENDEDOR =====================
  perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true);

  total := total + 1;  -- autoverificar su perfume
  update products set authenticity_status = 'verificado' where id = prod;
  if (select authenticity_status from products where id = prod) = 'verificado' then fails := array_append(fails, 'autoverificarse'); end if;

  total := total + 1;  -- conservar la insignia cambiando el perfume (el de seller2 está verificado)
  perform set_config('request.jwt.claims', json_build_object('sub', seller2, 'role', 'authenticated')::text, true);
  update products set name = 'Otro perfume' where id = prod2;
  if (select authenticity_status from products where id = prod2) = 'verificado' then fails := array_append(fails, 'insignia tras cambiar el perfume'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true);

  total := total + 1;  -- imágenes externas (rastreo)
  begin
    update products set images = array['https://evil.example/pixel.png'] where id = prod;
    fails := array_append(fails, 'imagen externa');
  exception when others then null; end;
  begin
    update products set images = array[replace(img, 'dqrcyvaaovswgtppwgnz', 'otroproyecto')] where id = prod;
    fails := array_append(fails, 'imagen de otro proyecto Supabase');
  exception when others then null; end;

  total := total + 1;  -- textos gigantes
  begin
    update products set description = repeat('x', 100000) where id = prod;
    fails := array_append(fails, 'texto sin límite');
  exception when others then null; end;

  total := total + 1;  -- ver la identidad de quien lo reportó
  if exists (select 1 from reports) then fails := array_append(fails, 'ver reportes recibidos con autor'); end if;
  select count(*) into n from reports_received;
  if n <> 1 then fails := array_append(fails, 'vista de reportes recibidos'); end if;

  total := total + 1;  -- el vendedor ve su venta, no las de otros vendedores
  if not exists (select 1 from orders where id = oid) then fails := array_append(fails, 'vendedor no ve su venta'); end if;

  total := total + 1;  -- marcar entregado saltándose "vendido"
  begin perform update_order_status(oid, 'entregado'); fails := array_append(fails, 'saltarse estados');
  exception when others then null; end;

  total := total + 1;  -- ver o cambiar pedidos de otro vendedor
  perform set_config('request.jwt.claims', json_build_object('sub', seller2, 'role', 'authenticated')::text, true);
  begin perform update_order_status(oid, 'vendido'); fails := array_append(fails, 'cambiar pedido de otro vendedor');
  exception when others then null; end;
  if exists (select 1 from orders where id = oid) then fails := array_append(fails, 'ver pedido de otro vendedor'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true);

  total := total + 1;  -- flujo correcto y no cancelar tras entregar
  perform update_order_status(oid, 'vendido');
  perform update_order_status(oid, 'entregado');
  begin perform update_order_status(oid, 'cancelado'); fails := array_append(fails, 'cancelar tras entregar');
  exception when others then null; end;

  -- ===================== 4. Calificaciones =====================
  perform set_config('request.jwt.claims', json_build_object('sub', buyer2, 'role', 'authenticated')::text, true);
  total := total + 1;  -- calificar un pedido ajeno
  begin
    insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer2, 5, 5);
    fails := array_append(fails, 'calificar pedido ajeno');
  exception when others then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  total := total + 1;  -- estrellas fuera de rango
  begin
    insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer, 99, 5);
    fails := array_append(fails, 'estrellas fuera de rango');
  exception when others then null; end;

  total := total + 1;  -- calificar dos veces el mismo pedido
  insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer, 5, 5);
  begin
    insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer, 5, 5);
    fails := array_append(fails, 'calificar dos veces');
  exception when others then null; end;

  -- ===================== 5. Cuenta suspendida =====================
  reset role;
  perform set_config('request.jwt.claims', '', true);  -- actuar como la base, no como un usuario
  update profiles set account_status = 'suspendido', suspended_until = now() + interval '7 days' where id = seller;
  perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true);
  set local role authenticated;

  total := total + 1;
  begin
    insert into products (seller_id, name, brand, ml, price) values (seller, 'x', 'x', 1, 1);
    fails := array_append(fails, 'suspendido publica');
  exception when others then null; end;
  begin
    update products set price = 1 where id = prod;
    fails := array_append(fails, 'suspendido edita');
  exception when others then null; end;

  total := total + 1;  -- quitarse la suspensión
  update profiles set account_status = 'activo', suspended_until = null where id = seller;
  reset role;
  if (select account_status from profiles where id = seller) <> 'suspendido' then fails := array_append(fails, 'quitarse la suspensión'); end if;

  total := total + 1;  -- comprarle a un vendedor suspendido
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform place_order(prod, 1, 'recoger', null, 'efectivo'); fails := array_append(fails, 'comprar a suspendido');
  exception when others then null; end;

  -- ===================== 6. Sin sesión (anon) =====================
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  total := total + 1;
  if exists (select 1 from profiles) or exists (select 1 from orders) or exists (select 1 from reports) then
    fails := array_append(fails, 'anon lee datos privados'); end if;
  begin perform place_order(prod2, 1, 'domicilio', 'x', 'efectivo'); fails := array_append(fails, 'anon compra');
  exception when others then null; end;

  reset role;
  if cardinality(fails) = 0 then
    raise exception 'RESULTADO: %/% pruebas OK (todo se deshizo)', total, total;
  else
    raise exception 'RESULTADO: FALLARON % de % → %', cardinality(fails), total, array_to_string(fails, ' | ');
  end if;
end $$;
