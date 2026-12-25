// El hosting consulta esta ruta para saber si el sitio está vivo.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
