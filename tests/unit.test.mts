// Pruebas de seguridad del código (sin servidor ni base de datos).
// Ejecutar: npm run test:security
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSearch, safeNext } from "../src/lib/security.ts";
import { checkImage, MAX_IMAGE_BYTES } from "../src/lib/uploads.ts";

// ---------- Redirección abierta tras iniciar sesión ----------
test("safeNext: bloquea redirecciones a otros sitios", () => {
  const ataques = [
    "https://evil.com",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/%5Cevil.com",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\u0000//evil.com",
    " //evil.com",
    "evil.com",
    // Se vuelven "//evil.com" al normalizar la ruta.
    "/.//evil.com",
    "/..//evil.com",
    "/%2e//evil.com",
    "/x/..//evil.com",
    "",
    null,
    123,
    ["/perfil"],
  ];
  for (const a of ataques) {
    const r = safeNext(a);
    assert.ok(r.startsWith("/") && !r.startsWith("//"), `"${String(a)}" → ${r}`);
    assert.ok(!/evil\.com/.test(new URL(r, "http://localhost").host), `"${String(a)}" sale del sitio: ${r}`);
  }
});

test("safeNext: conserva las rutas internas", () => {
  assert.equal(safeNext("/perfil"), "/perfil");
  assert.equal(safeNext("/perfume/123?x=1#y"), "/perfume/123?x=1#y");
  assert.equal(safeNext("/carrito"), "/carrito");
});

// ---------- Inyección en el filtro del buscador (PostgREST) ----------
test("cleanSearch: no deja pasar sintaxis de filtros ni comodines", () => {
  const ataques = [
    "a,brand.eq.x",
    "x%,seller_id.neq.0",
    "*",
    "a)or(price.lt.1",
    '"quoted"',
    "a.b:c;d",
    "<script>alert(1)</script>",
    "' OR 1=1 --",
    "%00",
    "\\x",
  ];
  for (const a of ataques) {
    const r = cleanSearch(a);
    assert.ok(!/[,().%*"<>;:\\]/.test(r), `"${a}" → "${r}"`);
  }
});

test("cleanSearch: acepta búsquedas normales y limita el largo", () => {
  assert.equal(cleanSearch("Tropical Vibe"), "Tropical Vibe");
  assert.equal(cleanSearch("Acqua di Giò"), "Acqua di Giò");
  assert.equal(cleanSearch("x".repeat(500)).length, 60);
  assert.equal(cleanSearch(["a", "b"]), "");
  assert.equal(cleanSearch(undefined), "");
});

// ---------- Subida de archivos ----------
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const PDF = new TextEncoder().encode("%PDF-1.7\n");
const file = (bytes: Uint8Array | string, name: string, type: string) => new File([bytes], name, { type });

test("checkImage: acepta JPG, PNG y WEBP reales", async () => {
  for (const [b, ext] of [[PNG, "png"], [JPG, "jpg"], [WEBP, "webp"]] as const) {
    const r = await checkImage(file(b, "foto", "application/octet-stream"));
    assert.ok(!("error" in r), `rechazó ${ext}`);
    if (!("error" in r)) assert.equal(r.ext, ext);
  }
});

test("checkImage: rechaza archivos disfrazados de imagen", async () => {
  const ataques = [
    file('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "foto.svg", "image/svg+xml"),
    file("<html><script>alert(1)</script></html>", "foto.png", "image/png"),
    file("<?php system($_GET['c']); ?>", "foto.jpg", "image/jpeg"),
    file("GIF89a<script>", "foto.gif", "image/gif"),
    file("MZ\u0090\u0000", "foto.exe.png", "image/png"),
    file("", "vacia.png", "image/png"),
  ];
  for (const f of ataques) {
    const r = await checkImage(f);
    assert.ok("error" in r, `aceptó ${f.name}`);
  }
});

test("checkImage: la extensión la decide el servidor, no el nombre", async () => {
  const r = await checkImage(file(PNG, "foto.html", "text/html"));
  assert.ok(!("error" in r));
  if (!("error" in r)) {
    assert.equal(r.ext, "png");
    assert.equal(r.contentType, "image/png");
  }
});

test("checkImage: PDF solo se acepta como prueba de autenticidad", async () => {
  assert.ok("error" in (await checkImage(file(PDF, "f.pdf", "application/pdf"))));
  assert.ok(!("error" in (await checkImage(file(PDF, "f.pdf", "application/pdf"), { allowPdf: true }))));
});

test("checkImage: rechaza archivos de más de 5 MB", async () => {
  const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
  big.set(PNG);
  assert.ok("error" in (await checkImage(file(big, "grande.png", "image/png"))));
});

// ---------- Ubicaciones ----------
test("geo: acepta puntos válidos y rechaza vacíos o fuera de rango", async () => {
  const { toPoint, distanceKm, isUuid } = await import("../src/lib/geo.ts");
  assert.deepEqual(toPoint("19.4326", "-99.1332"), { lat: 19.4326, lng: -99.1332 });
  for (const [a, b] of [["", ""], [null, null], [91, 0], [0, 181], ["x", "1"], [NaN, 1], [undefined, 3], [[1], [2]]])
    assert.equal(toPoint(a, b), null);
  const km = distanceKm({ lat: 19.4326, lng: -99.1332 }, { lat: 20.6597, lng: -103.3496 });
  assert.ok(km > 450 && km < 475, `CDMX-Guadalajara: ${km}`);
  assert.equal(isUuid("1 or 1=1"), false);
});
