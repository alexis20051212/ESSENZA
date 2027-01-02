-- Pruebas de privacidad del mapa y del chat. Pégalo en Supabase → SQL Editor.
-- Todo se deshace al terminar. Resultado esperado: "RESULTADO: N/N pruebas OK".
do $$
declare
  buyer uuid := gen_random_uuid(); spy uuid := gen_random_uuid(); seller uuid := gen_random_uuid(); seller2 uuid := gen_random_uuid();
  prod uuid; oid uuid; chat uuid; n int; total int := 0; fails text[] := '{}'; i int;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (buyer, 'b-'||buyer||'@test.invalid', '{"full_name":"Ana Compradora"}', 'authenticated', 'authenticated'),
    (spy, 'e-'||spy||'@test.invalid', '{"full_name":"Espia"}', 'authenticated', 'authenticated'),
    (seller, 's-'||seller||'@test.invalid', '{"full_name":"Vendedor","role":"vendedor","store_name":"Tienda A","has_store":true,"store_address":"Calle 1"}', 'authenticated', 'authenticated'),
    (seller2, 't-'||seller2||'@test.invalid', '{"full_name":"Vendedor 2","role":"vendedor","store_name":"Tienda B"}', 'authenticated', 'authenticated');
  update profiles set delivers = true, store_lat = 19.4, store_lng = -99.1 where id = seller;
  insert into products (seller_id, name, brand, summary, description, ml, price, stock, images)
  values (seller, 'P', 'M', 'r', 'd', 100, 500, 5, array['https://dqrcyvaaovswgtppwgnz.supabase.co/storage/v1/object/public/perfumes/' || seller || '/a.png']) returning id into prod;

  -- Comprador: compra con punto y abre chat
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update profiles set address_lat = 19.5, address_lng = -99.2 where id = buyer;
  oid := place_order(prod, 1, 'domicilio', 'Casa 1', 'efectivo', 19.5, -99.2);
  total := total + 1; if (select dest_lat from orders where id = oid) is distinct from 19.5 then fails := array_append(fails, 'no guarda el punto'); end if;
  total := total + 1; if (select store_lat from product_listing where id = prod) is distinct from 19.4 then fails := array_append(fails, 'no muestra la tienda'); end if;
  total := total + 1; begin perform place_order(prod, 1, 'domicilio', 'x', 'efectivo', 500, 0); fails := array_append(fails, 'acepta punto inválido'); exception when others then null; end;
  total := total + 1; begin perform share_order_location(oid, 1, 1); fails := array_append(fails, 'comprador falsea ubicación'); exception when others then null; end;
  chat := open_chat(prod, null);
  total := total + 1; if open_chat(null, oid) <> chat then fails := array_append(fails, 'chat duplicado'); end if;
  perform send_message(chat, '  hola  ');
  total := total + 1; if (select body from messages where conversation_id = chat) <> 'hola' then fails := array_append(fails, 'no envía'); end if;
  total := total + 1; begin perform send_message(chat, repeat('x', 1001)); fails := array_append(fails, 'mensaje larguísimo'); exception when others then null; end;
  total := total + 1; begin insert into messages (conversation_id, sender_id, body) values (chat, seller, 'falso'); fails := array_append(fails, 'suplanta al vendedor'); exception when others then null; end;
  total := total + 1; begin update messages set body = 'editado'; fails := array_append(fails, 'edita mensajes'); exception when others then null; end;

  -- Vendedor: lee, responde y comparte ubicación
  reset role; perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true); set local role authenticated;
  total := total + 1; if unread_messages() <> 1 then fails := array_append(fails, 'contador sin leer'); end if;
  total := total + 1; if (select other_name from my_chats() where id = chat) <> 'Ana' then fails := array_append(fails, 'muestra más que el nombre'); end if;
  perform mark_chat_read(chat);
  total := total + 1; if unread_messages() <> 0 then fails := array_append(fails, 'no marca leído'); end if;
  total := total + 1; begin perform share_order_location(oid, 19.45, -99.15); fails := array_append(fails, 'comparte sin estar en camino'); exception when others then null; end;
  perform update_order_status(oid, 'vendido');
  perform share_order_location(oid, 19.45, -99.15);
  total := total + 1; begin update order_locations set lat = 0; fails := array_append(fails, 'escribe directo'); exception when others then null; end;
  total := total + 1; begin for i in 1..21 loop perform send_message(chat, 'm'||i); end loop; fails := array_append(fails, 'sin límite de mensajes'); exception when others then null; end;
  total := total + 1; if exists (select 1 from profiles where id = buyer) then fails := array_append(fails, 'vendedor lee el perfil del cliente'); end if;

  -- Comprador ve la ubicación en vivo
  reset role; perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true); set local role authenticated;
  total := total + 1; if (select lat from order_locations where order_id = oid) is distinct from 19.45 then fails := array_append(fails, 'comprador no ve el camino'); end if;

  -- Ajenos: otro cliente y otro vendedor
  foreach chat in array array[chat] loop
    for i in 1..2 loop
      reset role; perform set_config('request.jwt.claims', json_build_object('sub', case i when 1 then spy else seller2 end, 'role', 'authenticated')::text, true); set local role authenticated;
      total := total + 1;
      select (select count(*) from orders where id = oid) + (select count(*) from order_locations) + (select count(*) from messages) + (select count(*) from conversations) + (select count(*) from my_chats()) into n;
      if n <> 0 then fails := array_append(fails, 'un ajeno ve datos'); end if;
      total := total + 1; begin perform send_message(chat, 'x'); fails := array_append(fails, 'ajeno escribe'); exception when others then null; end;
      total := total + 1; begin perform open_chat(null, oid); fails := array_append(fails, 'ajeno abre chat del pedido'); exception when others then null; end;
      total := total + 1; begin perform share_order_location(oid, 1, 1); fails := array_append(fails, 'ajeno falsea ubicación'); exception when others then null; end;
    end loop;
  end loop;

  -- Posición vieja y suspendidos
  reset role; update order_locations set updated_at = now() - interval '31 minutes' where order_id = oid;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true); set local role authenticated;
  total := total + 1; if exists (select 1 from order_locations) then fails := array_append(fails, 'muestra posición vieja'); end if;
  reset role; perform set_config('request.jwt.claims', '', true); update profiles set account_status = 'baneado' where id = buyer;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true); set local role authenticated;
  total := total + 1; begin perform send_message(chat, 'x'); fails := array_append(fails, 'baneado escribe'); exception when others then null; end;

  -- Al entregar se borra la ubicación
  reset role; perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true); set local role authenticated;
  perform update_order_status(oid, 'entregado');
  reset role;
  total := total + 1; if exists (select 1 from order_locations where order_id = oid) then fails := array_append(fails, 'no borra la ubicación'); end if;

  -- Sin sesión
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true); set local role anon;
  total := total + 1; begin perform count(*) from messages; fails := array_append(fails, 'anon lee mensajes'); exception when others then null; end;
  total := total + 1; begin perform count(*) from order_locations; fails := array_append(fails, 'anon lee ubicaciones'); exception when others then null; end;
  total := total + 1; begin perform my_chats(); fails := array_append(fails, 'anon usa el chat'); exception when others then null; end;
  reset role;
  if cardinality(fails) = 0 then raise exception 'RESULTADO: %/% pruebas OK (todo se deshizo)', total, total;
  else raise exception 'RESULTADO: FALLARON % de % → %', cardinality(fails), total, array_to_string(fails, ' | '); end if;
end $$;
