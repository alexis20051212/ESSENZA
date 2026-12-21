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

// El pago se completó: marca los pedidos como pagados y transfiere a cada vendedor su parte
// (total − 5 % de comisión). La comisión se queda en la cuenta de la página.
export async function fulfillCheckout(sessionId: string) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  if (session.payment_status !== "paid") return { paid: false };

  const pi = session.payment_intent as Stripe.PaymentIntent | null;
  if (!pi) return { paid: false };
  const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;

  const db = createAdminClient();
  // Solo las filas que pasan de "pendiente" a "pagado" en ESTA llamada se procesan.
  const { data: orders } = await db
    .from("orders")
    .update({ payment_status: "pagado", stripe_payment_intent: pi.id, paid_at: new Date().toISOString() })
    .eq("stripe_session_id", sessionId)
    .eq("payment_status", "pendiente")
    .select("id, seller_id, status, total, seller_amount, stripe_transfer_id");

  for (const o of (orders ?? []) as PaidOrder[]) {
    if (o.status === "cancelado") {
      // El vendedor canceló mientras el cliente pagaba: se devuelve ese importe.
      await refundOrder(o.id);
      continue;
    }
    await transferToSeller(o, chargeId);
  }
  return { paid: true };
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

// Devuelve el dinero de un pedido pagado con tarjeta: recupera la parte del vendedor
// (si ya se le había transferido) y reembolsa al comprador el total del pedido.
export async function refundOrder(orderId: string) {
  const db = createAdminClient();
  const { data: o } = await db
    .from("orders")
    .select("id, total, seller_amount, payment_status, stripe_payment_intent, stripe_transfer_id")
    .eq("id", orderId)
    .single();
  if (!o || o.payment_status !== "pagado" || !o.stripe_payment_intent) return;

  const stripe = getStripe();
  if (o.stripe_transfer_id) {
    try {
      await stripe.transfers.createReversal(
        o.stripe_transfer_id,
        { amount: toCents(o.seller_amount ?? o.total) },
        { idempotencyKey: `reversal-${o.id}` },
      );
    } catch (e) {
      console.error("No se pudo recuperar la transferencia del vendedor", o.id, e);
    }
  }
  const refund = await stripe.refunds.create(
    { payment_intent: o.stripe_payment_intent, amount: toCents(o.total), metadata: { order_id: o.id } },
    { idempotencyKey: `refund-${o.id}` },
  );
  await db.from("orders").update({ payment_status: "reembolsado", stripe_refund_id: refund.id }).eq("id", o.id);
}

// Lee de Stripe si la cuenta del vendedor ya puede recibir dinero y lo guarda.
export async function syncSellerAccount(accountId: string) {
  const account = await getStripe().accounts.retrieve(accountId);
  const ready = Boolean(account.details_submitted && account.capabilities?.transfers === "active");
  await createAdminClient().from("profiles").update({ stripe_ready: ready }).eq("stripe_account_id", accountId);
  return ready;
}
