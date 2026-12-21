"use server";

import { revalidatePath } from "next/cache";
import { requireUser, isBlocked } from "@/lib/auth";

export type CheckoutLine = {
  productId: string;
  quantity: number;
  deliveryMethod: "recoger" | "domicilio";
};

export type CheckoutResult = {
  ok: string[]; // productIds comprados
  errors: { productId: string; message: string }[];
};

// Módulo 3: crea un pedido por perfume. La función place_order valida stock y descuenta.
export async function placeOrders(
  lines: CheckoutLine[],
  address: string,
  paymentMethod: "paypal" | "tarjeta" | "efectivo",
): Promise<CheckoutResult> {
  const { supabase, profile } = await requireUser();
  if (isBlocked(profile)) return { ok: [], errors: lines.map((l) => ({ productId: l.productId, message: "Tu cuenta está suspendida." })) };
  if (!["paypal", "tarjeta", "efectivo"].includes(paymentMethod))
    return { ok: [], errors: [{ productId: "", message: "Método de pago inválido." }] };

  const result: CheckoutResult = { ok: [], errors: [] };
  for (const l of lines) {
    const { error } = await supabase.rpc("place_order", {
      p_product_id: l.productId,
      p_quantity: l.quantity,
      p_delivery_method: l.deliveryMethod,
      p_delivery_address: address,
      p_payment_method: paymentMethod,
    });
    if (error) result.errors.push({ productId: l.productId, message: error.message });
    else result.ok.push(l.productId);
  }
  revalidatePath("/perfil");
  revalidatePath("/");
  return result;
}

// Módulo 7: el vendedor marca vendido / entregado (o cancela y se repone el stock).
export async function setOrderStatus(formData: FormData) {
  const { supabase } = await requireUser(["vendedor", "admin"]);
  await supabase.rpc("update_order_status", {
    p_order_id: String(formData.get("order_id")),
    p_status: String(formData.get("status")),
  });
  revalidatePath("/perfil");
}
