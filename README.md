# ESSENZA · Marketplace de perfumes

Next.js 16 + Supabase. Diseño minimalista en blanco y negro, al estilo de las tiendas de moda.

## Puesta en marcha

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **SQL Editor** pega y ejecuta todo `supabase/schema.sql` (tablas, roles, seguridad RLS, funciones y buckets de fotos).
3. Copia `.env.local.example` a `.env.local` y pon la URL y la *publishable key* (Project Settings → API).
4. `npm install` y `npm run dev` → http://localhost:3000
5. Para pruebas puedes desactivar la confirmación de correo en Authentication → Providers → Email.
6. Administrador: regístrate y ejecuta el `update` que está al final de `schema.sql` con tu correo.

## Módulos

| Módulo | Dónde |
|---|---|
| 1. Registro / login con roles cliente, vendedor y admin | `src/app/registro`, `src/app/login`, `src/app/actions/auth.ts` |
| 2. Home con menú, buscador y filtros (notas, precio, mejor valorados), detalle del perfume | `src/app/page.tsx`, `src/components/SearchBar.tsx`, `src/app/perfume/[id]` |
| 3. Carrito: recoger en tienda o domicilio, otra ubicación, PayPal / tarjeta / efectivo | `src/app/carrito` |
| 4. Perfil: compras, ventas, perfumes publicados, tienda, datos, reportes | `src/app/perfil` |
| 5. Publicaciones: crear, editar stock, archivar / republicar, eliminar | `src/app/vender` |
| 6. Reportes de comprador y vendedor | `src/components/ReportForm.tsx` |
| 7. Calificación (1–5 al perfume y al vendedor) tras «entregado» | `src/app/perfil/forms.tsx` |
| Admin: reportes, autenticidad, suspender / banear, borrar publicaciones | `src/app/admin` |

## Autenticidad

Cada publicación lleva el código de lote y una foto de la factura o ticket (bucket privado `pruebas`).
El admin la revisa en **Admin → Autenticidad** y, si la aprueba, aparece la insignia «Original verificado».
Si el vendedor cambia la prueba, vuelve a quedar pendiente.

## Pendiente

- PayPal y tarjeta son de demostración: el pedido se registra pero no se cobra. Falta conectar una pasarela (PayPal / Stripe / Mercado Pago).
