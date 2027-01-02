-- ESSENZA · Pruebas de compra con cada método de pago (SQL Editor).
-- Todo se deshace al final. Esperado: el «error» "COMPRAS: 12/12 pruebas OK".
-- No llama a Stripe: simula su confirmación para probar pedidos, stock y comisión.
do $$
declare
  buyer uuid := gen_random_uuid(); seller uuid := gen_random_uuid();
  prod uuid; o orders%rowtype; oid uuid; metodo text; total int := 0; fails text[] := '{}';
  como_buyer text := json_build_object('sub', buyer, 'role', 'authenticated')::text;
  como_seller text := json_build_object('sub', seller, 'role', 'authenticated')::text;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (buyer, 'b-'||buyer||'@test.invalid', '{"full_name":"Comprador"}', 'authenticated', 'authenticated'),
    (seller, 's-'||seller||'@test.invalid', '{"full_name":"Vendedor","role":"vendedor","store_name":"Tienda","has_store":true,"store_address":"Calle 1"}', 'authenticated', 'authenticated');
  update profiles set stripe_ready = true, delivers = true where id = seller;
  insert into products (seller_id, name, brand, ml, price, stock)
    values (seller, 'Prueba', 'Marca', 100, 510, 10) returning id into prod;

  -- 1-6. Efectivo y PayPal: comprar (recoger y domicilio), entregar y calificar.
  foreach metodo in array array['efectivo', 'paypal'] loop
    perform set_config('request.jwt.claims', como_buyer, true);
    set local role authenticated;
    total := total + 1;
    oid := place_order(prod, 1, 'recoger', null, metodo);
    select * into o from orders where id = oid;
    if o.total <> 510 or o.payment_method <> metodo or o.commission_amount <> 0 or o.seller_amount <> 510
       or o.payment_status <> 'no_aplica' or o.delivery_address <> 'Calle 1' then
      fails := array_append(fails, metodo || ': datos del pedido en tienda'); end if;

    total := total + 1;
    perform set_config('request.jwt.claims', como_seller, true);
    perform update_order_status(oid, 'vendido');
    perform update_order_status(oid, 'entregado');
    perform set_config('request.jwt.claims', como_buyer, true);
    insert into reviews (order_id, product_id, seller_id, buyer_id, rating, seller_rating) values (oid, prod, seller, buyer, 5, 4);
    select * into o from orders where id = oid;
    if o.status <> 'entregado' or o.delivered_at is null then fails := array_append(fails, metodo || ': entrega'); end if;

    total := total + 1;
    oid := place_order(prod, 2, 'domicilio', 'Mi casa 5', metodo);
    select * into o from orders where id = oid;
    if o.total <> 1020 or o.delivery_address <> 'Mi casa 5' then fails := array_append(fails, metodo || ': domicilio'); end if;
    reset role;
  end loop;

  total := total + 1;  -- 7. stock: 10 - (1+2) - (1+2) = 4
  if (select stock from products where id = prod) <> 4 then fails := array_append(fails, 'stock tras comprar'); end if;

  total := total + 1;  -- 8. cancelar repone el stock
  perform set_config('request.jwt.claims', como_seller, true);
  set local role authenticated;
  perform update_order_status(oid, 'cancelado');
  reset role;
  if (select stock from products where id = prod) <> 6 then fails := array_append(fails, 'stock tras cancelar'); end if;

  total := total + 1;  -- 9. tarjeta: 12 % de comisión y pago pendiente
  perform set_config('request.jwt.claims', como_buyer, true);
  set local role authenticated;
  oid := place_order(prod, 1, 'recoger', null, 'tarjeta');
  select * into o from orders where id = oid;
  if o.total <> 510 or o.commission_amount <> 61.20 or o.seller_amount <> 448.80 or o.payment_status <> 'pendiente' then
    fails := array_append(fails, 'tarjeta: comisión'); end if;

  total := total + 1;  -- 10. no se puede avanzar sin pagar
  perform set_config('request.jwt.claims', como_seller, true);
  begin perform update_order_status(oid, 'vendido'); fails := array_append(fails, 'tarjeta: avanza sin pago');
  exception when others then null; end;

  total := total + 1;  -- 11. pago confirmado → entregar
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update orders set payment_status = 'pagado', paid_at = now() where id = oid;
  perform set_config('request.jwt.claims', como_seller, true);
  set local role authenticated;
  perform update_order_status(oid, 'vendido');
  perform update_order_status(oid, 'entregado');
  if (select status from orders where id = oid) <> 'entregado' then fails := array_append(fails, 'tarjeta: entrega'); end if;

  total := total + 1;  -- 12. pago abandonado → se cancela y vuelve el stock
  perform set_config('request.jwt.claims', como_buyer, true);
  oid := place_order(prod, 3, 'recoger', null, 'tarjeta');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role service_role;
  perform release_unpaid_orders(array[oid]);
  perform release_unpaid_orders(array[oid]);  -- repetirlo no debe reponer dos veces
  reset role;
  if (select status from orders where id = oid) <> 'cancelado' or (select stock from products where id = prod) <> 5 then
    fails := array_append(fails, 'tarjeta: pago abandonado'); end if;

  if cardinality(fails) = 0 then
    raise exception 'COMPRAS: %/% pruebas OK (todo se deshizo)', total, total;
  else
    raise exception 'COMPRAS: FALLARON % de % → %', cardinality(fails), total, array_to_string(fails, ' | ');
  end if;
end $$;
