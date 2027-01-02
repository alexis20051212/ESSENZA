# ESSENZA · Marketplace de perfumes

Next.js 16 + Supabase. Diseño minimalista en blanco y negro, al estilo de las tiendas de moda.

## Puesta en marcha

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **SQL Editor** ejecuta, en este orden, `supabase/schema.sql` (tablas, roles, RLS, funciones y buckets), `supabase/stripe.sql` (pagos y comisión), `supabase/security.sql`, `supabase/hardening.sql` y `supabase/mapa-chat.sql`.
3. Copia `.env.local.example` a `.env.local` y pon la URL y la *publishable key* (Project Settings → API).
4. `npm install` y `npm run dev` → http://localhost:3000
5. Para pruebas puedes desactivar la confirmación de correo en Authentication → Providers → Email.
6. Administrador: regístrate y ejecuta el `update` que está al final de `schema.sql` con tu correo.

## Módulos

| Módulo | Dónde |
|---|---|
| 1. Registro / login con roles cliente, vendedor y admin | `src/app/registro`, `src/app/login`, `src/app/actions/auth.ts` |
| 2. Home con menú, buscador y filtros (notas, precio, mejor valorados), detalle del perfume | `src/app/page.tsx`, `src/components/SearchBar.tsx`, `src/app/perfume/[id]` |
| 3. Carrito: recoger en tienda o domicilio, otra ubicación, tarjeta / efectivo | `src/app/carrito` |
| 4. Perfil: compras, ventas, perfumes publicados, tienda, datos, reportes | `src/app/perfil` |
| 5. Publicaciones: crear, editar stock, archivar / republicar, eliminar | `src/app/vender` |
| 6. Reportes de comprador y vendedor | `src/components/ReportForm.tsx` |
| 7. Calificación (1–5 al perfume y al vendedor) tras «entregado» | `src/app/perfil/forms.tsx` |
| Admin: reportes, autenticidad, suspender / banear, borrar publicaciones | `src/app/admin` |

## Autenticidad

Cada publicación lleva el código de lote y una foto de la factura o ticket (bucket privado `pruebas`).
El admin la revisa en **Admin → Autenticidad** y, si la aprueba, aparece la insignia «Original verificado».
Si el vendedor cambia la prueba, vuelve a quedar pendiente.

## Pagos con tarjeta (Stripe Connect, 12 % de comisión)

- El comprador paga en la página segura de Stripe (Checkout). Los datos de la tarjeta nunca pasan por ESSENZA.
- El cobro entra a la cuenta Stripe de la página y queda retenido. Cuando el vendedor marca el pedido como
  **entregado**, se le transfiere su parte:
  **total − 12 %** (`card_commission_rate()` en la base y `CARD_COMMISSION` en `src/lib/types.ts`).
  La tarifa de Stripe por procesar la tarjeta la paga la página, de su comisión.
- Cada vendedor conecta su cuenta en **Perfil → Mi tienda → Conectar con Stripe**. Hasta entonces sus perfumes solo se pagan en efectivo.
- El stock se reserva 30 min mientras se paga; si el pago se cancela o vence, se libera.
- Si el pedido se cancela antes de entregarse, se reembolsa el total al comprador (el dinero seguía retenido).
- En efectivo no hay comisión.

Configuración (modo prueba):

1. Crea una cuenta en [stripe.com](https://stripe.com), activa **Connect** (Settings → Connect) y copia la clave secreta de prueba (`sk_test_…`).
2. En `.env.local` pon `STRIPE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys) y `STRIPE_WEBHOOK_SECRET`.
3. En local, instala la [Stripe CLI](https://docs.stripe.com/stripe-cli) y ejecuta
   `stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`.
   Copia el `whsec_…` que muestra en `STRIPE_WEBHOOK_SECRET` y reinicia `npm run dev`.
4. En producción, crea el webhook en Stripe → Developers → Webhooks apuntando a `https://TU-DOMINIO/api/stripe/webhook`
   con los eventos `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed` y `account.updated` (este último «de cuentas conectadas»).
5. Tarjeta de prueba: `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC.

## Seguridad

- **Base de datos (RLS):** cada usuario solo ve y cambia lo suyo; rol, sanciones, verificación y cuenta Stripe no se pueden autoasignar.
- **Archivos:** solo JPG, PNG o WEBP (y PDF para las facturas), máximo 5 MB; se revisa el contenido real del archivo, no su nombre.
  Las fotos solo pueden venir del almacenamiento propio del vendedor.
- **Textos:** largo máximo en todos los campos, tanto en la página como en la base.
- **Reportes:** solo cuentas activas, máximo 10 al día, y solo sobre pedidos propios. Quien recibe un reporte no ve quién lo hizo.
- **Pagos:** la tarjeta solo pasa por Stripe; el dinero se retiene hasta la entrega; webhook firmado.
- **Navegador:** cabeceras de seguridad (CSP, anti-iframe, HSTS en producción) en `next.config.ts`.
- **Cuentas:** contraseñas de 8+ caracteres con letras y números; mensajes que no revelan si un correo ya existe.
  Activa en Supabase → Authentication → **Leaked password protection** para rechazar contraseñas filtradas.

### Pruebas de seguridad

- `npm run test:security` (con `npm run dev` abierto en otra terminal): archivos disfrazados, redirecciones, buscador,
  cabeceras, webhook y acceso sin sesión. Para probar otro sitio, define `BASE_URL`.
- `supabase/tests/security_tests.sql` (SQL Editor): 34 ataques como comprador, vendedor, suspendido y visitante.
  Todo se deshace al final; el resultado esperado es el «error» `RESULTADO: 34/34 pruebas OK`.

- `supabase/tests/purchase_tests.sql` (SQL Editor): compra, entrega y cancelación con efectivo, PayPal y tarjeta (sin llamar a Stripe).

## Publicar gratis (Docker + Render)

Publicado en https://essenza-perfumes-coh2.onrender.com

`Dockerfile` crea el contenedor y `render.yaml` le dice a Render cómo publicarlo.

1. Entra a [render.com](https://render.com) con tu cuenta de GitHub.
2. **New → Blueprint** y elige el repositorio `ESSENZA`.
3. Pulsa **Deploy Blueprint**. El plan es **Free** y los datos públicos de Supabase ya están en `render.yaml`.
4. En Supabase → Authentication → URL Configuration, pon la dirección `https://….onrender.com` como **Site URL**.
5. Para cobrar con tarjeta, añade en Render → Environment `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `SUPABASE_SERVICE_ROLE_KEY`.

Con el plan gratuito, el sitio se duerme tras 15 min sin visitas y la siguiente visita tarda cerca de un minuto.
Cada `git push` a `main` vuelve a publicar.

Para probar el contenedor en tu computadora (con Docker instalado):
`docker build --build-arg NEXT_PUBLIC_SUPABASE_URL=… --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… -t essenza .`
y `docker run -p 3000:3000 --env-file .env.local essenza`.

## Google

`robots.txt` y `sitemap.xml` se generan solos. La dirección pública está en `src/lib/site.ts`; cámbiala si compras un dominio.
Solo se indexan el inicio y el registro, porque el detalle de cada perfume pide iniciar sesión.

## Pendiente

- PayPal está oculto en el carrito y el servidor lo rechaza, porque todavía no cobra.
- Comisión sobre pagos en efectivo (hoy no se cobra).
