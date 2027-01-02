import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isUuid } from "@/lib/geo";

const noStore = { headers: { "Cache-Control": "no-store" } };

// Estado y última posición del vendedor. Las reglas de la base solo la dan al comprador, vendedor o admin.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getSession();
  if (!user) return NextResponse.json({ error: "Inicia sesión" }, { status: 401, ...noStore });
  if (!isUuid(id)) return NextResponse.json({ error: "No encontrado" }, { status: 404, ...noStore });
  const [{ data: order }, { data: location }] = await Promise.all([
    supabase.from("orders").select("status").eq("id", id).maybeSingle(),
    supabase.from("order_locations").select("lat, lng, updated_at").eq("order_id", id).maybeSingle(),
  ]);
  if (!order) return NextResponse.json({ error: "No encontrado" }, { status: 404, ...noStore });
  return NextResponse.json({ status: order.status, location }, noStore);
}
