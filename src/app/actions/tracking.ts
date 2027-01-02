"use server";

import { requireUser } from "@/lib/auth";
import { isUuid, toPoint } from "@/lib/geo";

// El vendedor comparte dónde va el pedido. La base comprueba que sea suyo y que esté en camino.
export async function shareLocation(orderId: string, lat: number, lng: number): Promise<{ error?: string }> {
  const { supabase } = await requireUser(["vendedor"]);
  const p = toPoint(lat, lng);
  if (!isUuid(orderId) || !p) return { error: "La ubicación no es válida." };
  const { error } = await supabase.rpc("share_order_location", { p_order_id: orderId, p_lat: p.lat, p_lng: p.lng });
  return error ? { error: "Este pedido ya no está en camino." } : {};
}

export async function stopLocation(orderId: string): Promise<{ error?: string }> {
  const { supabase } = await requireUser(["vendedor"]);
  if (!isUuid(orderId)) return { error: "Pedido no válido." };
  const { error } = await supabase.rpc("stop_order_location", { p_order_id: orderId });
  return error ? { error: "No se pudo dejar de compartir." } : {};
}
