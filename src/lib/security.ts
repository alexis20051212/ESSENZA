// Funciones de seguridad puras (sin dependencias), probadas en tests/security.test.ts.

// Destino tras iniciar sesión: solo rutas internas. Evita redirecciones a otros sitios
// (p. ej. "//x.com", "/\x.com", "https://x.com" o con caracteres de control).
export function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "";
  if (!n.startsWith("/") || n.startsWith("//") || n.includes("\\") || /[\u0000-\u001f\u007f]/.test(n)) return "/";
  try {
    const u = new URL(n, "http://localhost");
    return u.origin === "http://localhost" ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}

// Texto del buscador: solo letras, números, espacios, apóstrofo y guion, máx. 60 caracteres.
// Así nada puede alterar el filtro que se manda a la base de datos.
export function cleanSearch(q: unknown): string {
  if (typeof q !== "string") return "";
  return q.normalize("NFC").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
