import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, toCents } from "@/lib/stripe";

// Lógica de cobro compartida por el webhook y por las páginas de regreso de Stripe.
// Todo es idempotente: si el webhook y la página llegan a la vez, nada se cobra ni transfiere dos veces.

type PaidOrder = {
  id: string;
  seller_id: string;
  status: string;
  total: number;
  seller_amount: number | null;
  stripe_transfer_id: string | null;
};

// El pago se completó: marca los pedidos como pagados. El dinero se queda retenido en la
// cuenta de la página y al vendedor se le transfiere su parte (total − 5 %) solo cuando
// marca el pedido como «entregado» (ver releaseToSeller). Así, si se cancela antes, el
// reembolso al comprador sale íntegro del dinero retenido.
export async function fulfillCheckout(sessionId: string) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  if (session.payment_status !== "paid") return { paid: false };

  const pi = session.payment_intent as Stripe.PaymentIntent | null;
  if (!pi) return { paid: false };

  const db = createAdminClient();
  // Solo las filas que pasan de "pendiente" a "pagado" en ESTA llamada se procesan.
  const { data: orders } = await db
    .from("orders")
    .update({ payment_status: "pagado", stripe_payment_intent: pi.id, paid_at: new Date().toISOString() })
    .eq("stripe_session_id", sessionId)
    .eq("payment_status", "pendiente")
    .select("id, status");

  for (const o of orders ?? []) {
    // El vendedor canceló mientras el cliente pagaba: se devuelve ese importe.
    if (o.status === "cancelado") await refundOrder(o.id);
  }
  return { paid: true };
}

// El pedido se entregó: se transfiere al vendedor su parte del cobro.
export async function releaseToSeller(orderId: string) {
  const db = createAdminClient();
  const { data: o } = await db
    .from("orders")
    .select("id, seller_id, status, total, seller_amount, stripe_transfer_id, payment_status, stripe_payment_intent")
    .eq("id", orderId)
    .single();
  if (!o || o.status !== "entregado" || o.payment_status !== "pagado" || !o.stripe_payment_intent) return;
  const pi = await getStripe().paymentIntents.retrieve(o.stripe_payment_intent);
  const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;
  await transferToSeller(o as PaidOrder, chargeId);
}

async function transferToSeller(o: PaidOrder, chargeId: string | undefined) {
  if (o.stripe_transfer_id || !chargeId) return;
  const db = createAdminClient();
  const { data: seller } = await db.from("profiles").select("stripe_account_id").eq("id", o.seller_id).single();
  if (!seller?.stripe_account_id) return;
  try {
    const transfer = await getStripe().transfers.create(
      {
        amount: toCents(o.seller_amount ?? o.total),
        currency: "mxn",
        destination: seller.stripe_account_id,
        source_transaction: chargeId,
        metadata: { order_id: o.id },
      },
      { idempotencyKey: `transfer-${o.id}` },
    );
    await db.from("orders").update({ stripe_transfer_id: transfer.id }).eq("id", o.id);
  } catch (e) {
    // Queda pagado sin transferir: aparece en Stripe y se puede reintentar desde el panel.
    console.error("No se pudo transferir al vendedor", o.id, e);
  }
}

// El pago se canceló o venció: libera el stock reservado.
export async function releaseCheckout(sessionId: string) {
  const db = createAdminClient();
  const { data } = await db.from("orders").select("id").eq("stripe_session_id", sessionId).eq("payment_status", "pendiente");
  const ids = (data ?? []).map((o) => o.id);
  if (ids.length) await db.rpc("release_unpaid_orders", { p_order_ids: ids });
}

// Devuelve al comprador el total de un pedido pagado con tarjeta que se canceló.
// Solo ocurre antes de la entrega, cuando el dinero sigue retenido en la página.
export async function refundOrder(orderId: string) {
  const db = createAdminClient();
  const { data: o } = await db
    .from("orders")
    .select("id, total, seller_amount, payment_status, stripe_payment_intent, stripe_transfer_id")
    .eq("id", orderId)
    .single();
  if (!o || o.payment_status !== "pagado" || !o.stripe_payment_intent) return;

  // Si ya se pagó al vendedor no se reembolsa automáticamente: lo revisa el admin.
  if (o.stripe_transfer_id) {
    console.error("Pedido ya transferido al vendedor: reembolso manual", o.id);
    return;
  }
  const refund = await getStripe().refunds.create(
    { payment_intent: o.stripe_payment_intent, amount: toCents(o.total), metadata: { order_id: o.id } },
    { idempotencyKey: `refund-${o.id}` },
  );
  await db.from("orders").update({ payment_status: "reembolsado", stripe_refund_id: refund.id }).eq("id", o.id);
}

// Reintenta lo que quedó a medias en las ventas de un vendedor: entregas sin transferir y
// cancelaciones sin reembolsar (Stripe falló o no estaba configurado en ese momento).
// Es seguro repetirlo: cada transferencia y reembolso lleva su clave de idempotencia.
export async function settlePendingOrders(sellerId: string) {
  const { data } = await createAdminClient()
    .from("orders")
    .select("id, status")
    .eq("seller_id", sellerId)
    .eq("payment_method", "tarjeta")
    .eq("payment_status", "pagado")
    .in("status", ["entregado", "cancelado"])
    .is("stripe_transfer_id", null)
    .limit(20);
  for (const o of data ?? []) {
    try {
      await (o.status === "entregado" ? releaseToSeller(o.id) : refundOrder(o.id));
    } catch (e) {
      console.error("Sigue pendiente el dinero del pedido", o.id, o.status, e);
    }
  }
}

// Lee de Stripe si la cuenta del vendedor ya puede recibir dinero y lo guarda.
export async function syncSellerAccount(accountId: string) {
  const account = await getStripe().accounts.retrieve(accountId);
  const ready = Boolean(account.details_submitted && account.capabilities?.transfers === "active");
  await createAdminClient().from("profiles").update({ stripe_ready: ready }).eq("stripe_account_id", accountId);
  return ready;
}
