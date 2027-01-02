"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/geo";

// Abre el chat desde un perfume o un pedido. La base comprueba que el usuario pueda hacerlo.
export async function openChat(_: { error?: string } | undefined, formData: FormData): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const product = formData.get("product_id");
  const order = formData.get("order_id");
  if (!isUuid(product) && !isUuid(order)) return { error: "No se puede abrir este chat." };
  const { data, error } = await supabase.rpc("open_chat", {
    p_product_id: isUuid(product) ? product : null,
    p_order_id: isUuid(order) ? order : null,
  });
  if (error) return { error: error.code === "P0001" ? error.message : "No se puede abrir este chat." };
  redirect(`/mensajes/${data}`);
}

export async function sendMessage(chatId: string, body: string): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  if (!isUuid(chatId) || typeof body !== "string" || !body.trim()) return { error: "Escribe un mensaje." };
  if (body.length > 1100) return { error: "El mensaje es demasiado largo (máx. 1000 caracteres)." };
  const { error } = await supabase.rpc("send_message", { p_conversation_id: chatId, p_body: body });
  // P0001 son los avisos escritos en la función de la base; lo demás no se muestra.
  if (error) return { error: error.code === "P0001" ? error.message : "No se pudo enviar. Inténtalo de nuevo." };
  return {};
}
