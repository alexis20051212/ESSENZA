// Pruebas de seguridad contra el servidor en marcha y la API pública de Supabase.
// Requiere `npm run dev` corriendo. Ejecutar: npm run test:security
// Solo LEE o hace intentos que no cambian nada aunque fallara una regla: no crea cuentas
// ni datos. Los ataques de escritura están en supabase/tests/security_tests.sql,
// que se ejecuta dentro de una transacción y se deshace al terminar.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

// Lee la URL y la clave pública de Supabase de .env.local (la clave publishable es pública).
const env: Record<string, string> = {};
try {
  for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
} catch {}
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const ZERO = "00000000-0000-0000-0000-000000000000";

let serverUp = false;
before(async () => {
  try {
    await fetch(BASE, { signal: AbortSignal.timeout(60_000) });
    serverUp = true;
  } catch {}
});
const page = (path: string, init?: RequestInit) => fetch(BASE + path, { redirect: "manual", ...init });
const sb = (path: string, init: RequestInit = {}) =>
  fetch(`${SB_URL}${path}`, {
    ...init,
    headers: { apikey: SB_KEY!, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...init.headers },
  });
const hasSb = () => Boolean(SB_URL && SB_KEY);

// ---------- Cabeceras de seguridad ----------
test("cabeceras: CSP, anti-iframe, nosniff y sin X-Powered-By", async (t) => {
  if (!serverUp) return t.skip("el servidor no está corriendo");
  const r = await page("/");
  const csp = r.headers.get("content-security-policy") ?? "";
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.doesNotMatch(csp, /\*\.supabase\.co/, "la CSP no debe aceptar cualquier proyecto de Supabase");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-powered-by"), null);
});

// ---------- Rutas privadas sin sesión ----------
test("rutas privadas redirigen a /login sin sesión", async (t) => {
  if (!serverUp) return t.skip("el servidor no está corriendo");
  for (const path of ["/perfil", "/carrito", "/vender", "/admin", "/mensajes", `/mensajes/${ZERO}`, `/pedido/${ZERO}`, `/perfume/${ZERO}`]) {
    const r = await page(path);
    assert.ok([302, 303, 307, 308].includes(r.status), `${path} devolvió ${r.status}`);
    assert.match(r.headers.get("location") ?? "", /\/login\?next=/, `${path} no manda a login`);
  }
});

// ---------- Webhook de Stripe ----------
test("webhook: rechaza llamadas sin firma o con firma falsa", async (t) => {
  if (!serverUp) return t.skip("el servidor no está corriendo");
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_test_falso" } } });
  assert.equal((await page("/api/stripe/webhook", { method: "POST", body })).status, 400);
  const falsa = await page("/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": "t=1,v1=deadbeef" } });
  assert.equal(falsa.status, 400);
  assert.equal((await page("/api/stripe/webhook")).status, 405);
});

// ---------- Buscador ----------
test("buscador: entradas maliciosas no rompen la página ni se reflejan", async (t) => {
  if (!serverUp) return t.skip("el servidor no está corriendo");
  for (const q of ["a,brand.eq.x", "*)or(price.lt.1", "' OR 1=1--", "<script>alert(1)</script>", '"><img src=x onerror=alert(1)>']) {
    const r = await page(`/?q=${encodeURIComponent(q)}&min=abc&max=NaN&q=otro`);
    // En producción, el firewall del hosting (Cloudflare) puede bloquear el ataque antes de llegar al sitio.
    if (r.status === 403 && r.headers.get("server") === "cloudflare") continue;
    assert.equal(r.status, 200, `q=${q}`);
    const html = await r.text();
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>|<img src=x onerror/, "se reflejó HTML sin escapar");
  }
});

// ---------- API de Supabase sin sesión (lo que podría intentar cualquiera) ----------
test("Supabase: sin sesión no se leen perfiles, pedidos ni reportes", async (t) => {
  if (!hasSb()) return t.skip("faltan las variables de Supabase");
  for (const table of ["profiles", "orders", "reports", "reports_received", "order_locations", "conversations", "messages"]) {
    const r = await sb(`/rest/v1/${table}?select=*&limit=5`);
    const data = r.ok ? await r.json() : [];
    assert.ok(!r.ok || (Array.isArray(data) && data.length === 0), `${table} expuso ${JSON.stringify(data).slice(0, 120)}`);
  }
});

test("Supabase: el catálogo público no expone datos privados", async (t) => {
  if (!hasSb()) return t.skip("faltan las variables de Supabase");
  const privados = ["phone", "address", "seller_phone", "buyer_phone", "stripe_account_id", "proof_path", "batch_code", "buyer_id", "account_status", "sanction_note"];
  for (const view of ["product_listing", "seller_public", "review_listing"]) {
    const r = await sb(`/rest/v1/${view}?select=*&limit=3`);
    assert.ok(r.ok, `${view} respondió ${r.status}`);
    for (const row of (await r.json()) as Record<string, unknown>[])
      for (const k of privados) assert.ok(!(k in row), `${view} expone ${k}`);
  }
});

test("Supabase: sin sesión no se pueden usar las funciones protegidas", async (t) => {
  if (!hasSb()) return t.skip("faltan las variables de Supabase");
  // Todas apuntan a un id que no existe: aunque una regla fallara, no cambiarían nada.
  const intentos: [string, object][] = [
    ["place_order", { p_product_id: ZERO, p_quantity: 1, p_delivery_method: "recoger", p_delivery_address: "", p_payment_method: "efectivo" }],
    ["update_order_status", { p_order_id: ZERO, p_status: "entregado" }],
    ["release_unpaid_orders", { p_order_ids: [ZERO] }],
    ["is_active_user", { uid: ZERO }],
  ];
  for (const [fn, args] of intentos) {
    const r = await sb(`/rest/v1/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
    assert.ok(!r.ok, `${fn} se pudo llamar sin sesión (${r.status})`);
  }
});

test("Supabase: las facturas privadas no se pueden leer ni listar sin sesión", async (t) => {
  if (!hasSb()) return t.skip("faltan las variables de Supabase");
  const list = await sb("/storage/v1/object/list/pruebas", { method: "POST", body: JSON.stringify({ prefix: "", limit: 10 }) });
  const items = list.ok ? await list.json() : [];
  assert.ok(!list.ok || (Array.isArray(items) && items.length === 0), "se pudieron listar las pruebas");
  assert.ok(!(await fetch(`${SB_URL}/storage/v1/object/public/pruebas/x.png`)).ok, "el bucket de pruebas es público");
});

// ---------- Mapa y chat ----------
test("mapa y chat: sin sesión no dan datos", async (t) => {
  if (!serverUp) return t.skip("el servidor no está corriendo");
  for (const path of [`/api/pedido/${ZERO}/ubicacion`, `/api/mensajes/${ZERO}`, "/api/mensajes/sin-leer"])
    assert.equal((await page(path)).status, 401, path);
  if (!hasSb()) return;
  for (const fn of ["my_chats", "unread_messages"]) {
    const r = await sb(`/rest/v1/rpc/${fn}`, { method: "POST", body: "{}" });
    assert.ok([401, 403, 404].includes(r.status), `${fn} devolvió ${r.status}`);
  }
});
