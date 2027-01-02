import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isUuid } from "@/lib/geo";

const noStore = { headers: { "Cache-Control": "no-store" } };

// Mensajes nuevos de un chat (después del último que ya tiene el navegador).
// Las reglas de la base solo los dan a los dos participantes.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0);
  const { supabase, user } = await getSession();
  if (!user) return NextResponse.json({ error: "Inicia sesión" }, { status: 401, ...noStore });
  if (!isUuid(id) || !Number.isSafeInteger(after) || after < 0)
    return NextResponse.json({ error: "No encontrado" }, { status: 404, ...noStore });
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body, created_at")
    .eq("conversation_id", id)
    .gt("id", after)
    .order("id")
    .limit(100);
  if (error) return NextResponse.json({ error: "No disponible" }, { status: 500, ...noStore });
  if (data.some((m) => m.sender_id !== user.id)) await supabase.rpc("mark_chat_read", { p_conversation_id: id });
  return NextResponse.json({ messages: data }, noStore);
}
