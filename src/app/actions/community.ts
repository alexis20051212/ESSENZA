"use server";

import { revalidatePath } from "next/cache";
import { isBlocked, requireUser } from "@/lib/auth";
import { REPORT_REASONS } from "@/lib/types";
import type { FormState } from "./auth";

// Módulo 6: reportes
export async function createReport(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const reason = String(formData.get("reason") ?? "");
  if (!(reason in REPORT_REASONS)) return { error: "Motivo inválido." };
  const description = String(formData.get("description") ?? "").trim();
  if (description.length < 5) return { error: "Describe el problema con un poco más de detalle." };
  if (description.length > 2000) return { error: "La descripción es demasiado larga (máx. 2000 caracteres)." };

  const { error } = await supabase.from("reports").insert({
    reporter_id: user.id,
    reported_user_id: String(formData.get("reported_user_id")),
    product_id: (formData.get("product_id") as string) || null,
    order_id: (formData.get("order_id") as string) || null,
    reason,
    description,
  });
  if (error)
    return { error: error.message.includes("Demasiados") ? error.message : "No se pudo enviar el reporte." };
  revalidatePath("/perfil");
  return { ok: "Reporte enviado. El administrador lo revisará." };
}

// Módulo 7: calificación después de la entrega
export async function createReview(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user, profile } = await requireUser();
  if (isBlocked(profile)) return { error: "Tu cuenta está suspendida." };
  const comment = String(formData.get("comment") ?? "").trim();
  if (comment.length > 1000) return { error: "El comentario es demasiado largo (máx. 1000 caracteres)." };
  const orderId = String(formData.get("order_id"));
  const rating = Number(formData.get("rating"));
  const sellerRating = Number(formData.get("seller_rating"));
  if (!(rating >= 1 && rating <= 5) || !(sellerRating >= 1 && sellerRating <= 5))
    return { error: "Elige de 1 a 5 estrellas para el perfume y el vendedor." };

  const { data: order } = await supabase
    .from("orders")
    .select("id, product_id, seller_id, status, buyer_id")
    .eq("id", orderId)
    .single();
  if (!order || order.buyer_id !== user.id || order.status !== "entregado")
    return { error: "Solo puedes calificar pedidos entregados." };

  const { error } = await supabase.from("reviews").insert({
    order_id: order.id,
    product_id: order.product_id,
    seller_id: order.seller_id,
    buyer_id: user.id,
    rating,
    seller_rating: sellerRating,
    comment: comment || null,
  });
  if (error) return { error: error.code === "23505" ? "Ya calificaste este pedido." : "No se pudo guardar." };
  revalidatePath("/perfil");
  revalidatePath("/");
  return { ok: "¡Gracias por tu calificación!" };
}
