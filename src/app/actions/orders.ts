"use server";

import { revalidatePath } from "next/cache";
import { requireUser, isBlocked } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, siteUrl, stripeConfigured, toCents } from "@/lib/stripe";
import { toPoint, type Point } from "@/lib/geo";
import { productsPayableByCard, refundOrder, releaseToSeller } from "@/lib/payments";

export type CheckoutLine = {
  productId: string;
  quantity: number;
  deliveryMethod: "recoger" | "domicilio";
};

export type CheckoutResult = {
  ok: string[]; // productIds comprados (o reservados mientras se paga con tarjeta)
  errors: { productId: string; message: string }[];
  redirectUrl?: string; // página de pago de Stripe
};

// Módulo 3: crea un pedido por perfume. La función place_order valida stock y descuenta.
// Con tarjeta, los pedidos quedan "pago pendiente" y se manda al cliente a pagar en Stripe.
export async function placeOrders(
  lines: CheckoutLine[],
  address: string,
  paymentMethod: "tarjeta" | "efectivo",
  place: Point | null = null, // punto exacto de la entrega a domicilio
): Promise<CheckoutResult> {
  const { supabase, user, profile } = await requireUser();
  if (isBlocked(profile)) return { ok: [], errors: lines.map((l) => ({ productId: l.productId, message: "Tu cuenta está suspendida." })) };
  if (!["tarjeta", "efectivo"].includes(paymentMethod))
    return { ok: [], errors: [{ productId: "", message: "Método de pago inválido." }] };
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 30)
    return { ok: [], errors: [{ productId: "", message: "El carrito no es válido." }] };
  if (typeof address !== "string" || address.length > 200)
    return { ok: [], errors: [{ productId: "", message: "La dirección es demasiado larga." }] };
  if (paymentMethod === "tarjeta" && !stripeConfigured())
    return { ok: [], errors: [{ productId: "", message: "El pago con tarjeta aún no está configurado en la página." }] };

  const point = toPoint(place?.lat, place?.lng);

  const result: CheckoutResult = { ok: [], errors: [] };
  const orderIds: string[] = [];
  const payable = paymentMethod === "tarjeta" ? await productsPayableByCard(lines.map((l) => String(l?.productId))) : null;
  for (const l of lines) {
    if (payable && !payable.has(l.productId)) {
      result.errors.push({ productId: l.productId, message: "Esta tienda no acepta pagos con tarjeta por ahora. Elige efectivo." });
      continue;
    }
    const { data, error } = await supabase.rpc("place_order", {
      p_product_id: l.productId,
      p_quantity: l.quantity,
      p_delivery_method: l.deliveryMethod,
      p_delivery_address: address,
      p_payment_method: paymentMethod,
      ...(point && l.deliveryMethod === "domicilio" ? { p_lat: point.lat, p_lng: point.lng } : {}),
    });
    if (error) result.errors.push({ productId: l.productId, message: error.message });
    else {
      result.ok.push(l.productId);
      orderIds.push(data as string);
    }
  }

  if (paymentMethod === "tarjeta" && orderIds.length) {
    const db = createAdminClient();
    try {
      const { data: orders } = await db
        .from("orders")
        .select("id, product_name, unit_price, quantity")
        .in("id", orderIds)
        .eq("buyer_id", user.id);
      const base = await siteUrl();
      const session = await getStripe().checkout.sessions.create({
        mode: "payment",
        currency: "mxn",
        customer_email: user.email,
        line_items: (orders ?? []).map((o) => ({
          quantity: o.quantity,
          price_data: { currency: "mxn", unit_amount: toCents(o.unit_price), product_data: { name: o.product_name } },
        })),
        payment_intent_data: { transfer_group: orderIds[0], metadata: { buyer_id: user.id } },
        metadata: { buyer_id: user.id },
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60, // 30 min para pagar; después se libera el stock
        success_url: `${base}/perfil?tab=compras&pago=ok&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/carrito?pago=cancelado&session_id={CHECKOUT_SESSION_ID}`,
      });
      await db.from("orders").update({ stripe_session_id: session.id }).in("id", orderIds);
      result.redirectUrl = session.url ?? undefined;
    } catch (e) {
      console.error("No se pudo crear el pago en Stripe", e);
      await db.rpc("release_unpaid_orders", { p_order_ids: orderIds });
      return { ok: [], errors: [{ productId: "", message: "No se pudo iniciar el pago con tarjeta. Inténtalo de nuevo." }] };
    }
  }

  revalidatePath("/perfil");
  revalidatePath("/");
  return result;
}

// Módulo 7: el vendedor marca vendido / entregado (o cancela y se repone el stock).
// Con tarjeta: al cancelar se reembolsa al cliente; al entregar se paga al vendedor.
export async function setOrderStatus(formData: FormData) {
  const { supabase } = await requireUser(["vendedor", "admin"]);
  const orderId = String(formData.get("order_id"));
  const status = String(formData.get("status"));
  const { error } = await supabase.rpc("update_order_status", { p_order_id: orderId, p_status: status });
  if (!error && stripeConfigured()) {
    try {
      if (status === "cancelado") await refundOrder(orderId);
      if (status === "entregado") await releaseToSeller(orderId);
    } catch (e) {
      console.error("No se pudo procesar el pago del pedido", orderId, status, e);
    }
  }
  revalidatePath("/perfil");
}
