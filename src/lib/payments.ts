import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, toCents } from "@/lib/stripe";
import { isBlocked } from "@/lib/auth";
import type { Profile } from "@/lib/types";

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
// cuenta de la página y al vendedor se le transfiere su parte (total − comisión) solo cuando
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
  // Si ese cobro ya tiene un reembolso de este pedido (o uno hecho a mano), no se paga al vendedor.
  if (await findRefund(o.stripe_payment_intent, o.id)) {
    console.error("El cobro tiene un reembolso: revisar a mano antes de pagar al vendedor", o.id);
    return;
  }
  await transferToSeller(o as PaidOrder, chargeId, pi.transfer_group);
}

// Guarda en el pedido el resultado de Stripe. Si falla se avisa: el siguiente intento lo
// encontrará en Stripe (ver findTransfer y findRefund) y no volverá a mover dinero.
async function saveOrder(id: string, values: Record<string, string>) {
  const { error } = await createAdminClient().from("orders").update(values).eq("id", id);
  if (error) console.error("Stripe se completó pero no se guardó en el pedido", id, values, error.message);
}

// Las claves de idempotencia de Stripe caducan, así que antes de mover dinero se busca en
// Stripe si ya se hizo para este pedido.
async function findTransfer(group: string, destination: string, orderId: string) {
  for await (const t of getStripe().transfers.list({ transfer_group: group, destination, limit: 100 }))
    if (t.metadata?.order_id === orderId) return t;
  return null;
}

// Reembolso de este pedido, o uno hecho a mano en Stripe (sin pedido anotado).
async function findRefund(paymentIntent: string, orderId: string) {
  for await (const r of getStripe().refunds.list({ payment_intent: paymentIntent, limit: 100 })) {
    if (r.status === "failed" || r.status === "canceled") continue;
    if (!r.metadata?.order_id || r.metadata.order_id === orderId) return r;
  }
  return null;
}

async function transferToSeller(o: PaidOrder, chargeId: string | undefined, group: string | null) {
  if (o.stripe_transfer_id || !chargeId) return;
  if (!group) {
    console.error("Cobro sin grupo de transferencias: revisar a mano", o.id);
    return;
  }
  const db = createAdminClient();
  const { data: seller } = await db.from("profiles").select("stripe_account_id, account_status, suspended_until").eq("id", o.seller_id).single();
  if (!seller?.stripe_account_id) return;
  // A una cuenta suspendida o baneada no se le paga; queda retenido para que lo revise el admin.
  if (isBlocked(seller as unknown as Profile)) {
    console.error("Vendedor bloqueado: pago retenido", o.id);
    return;
  }
  try {
    const done = await findTransfer(group, seller.stripe_account_id, o.id);
    const transfer = done ?? await getStripe().transfers.create(
      {
        amount: toCents(o.seller_amount ?? o.total),
        currency: "mxn",
        destination: seller.stripe_account_id,
        source_transaction: chargeId,
        metadata: { order_id: o.id },
      },
      { idempotencyKey: `transfer-${o.id}` },
    );
    await saveOrder(o.id, { stripe_transfer_id: transfer.id });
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
  const done = await findRefund(o.stripe_payment_intent, o.id);
  if (done && !done.metadata?.order_id) {
    console.error("El cobro ya tiene un reembolso hecho a mano: revisar", o.id);
    return;
  }
  const refund = done ?? await getStripe().refunds.create(
    { payment_intent: o.stripe_payment_intent, amount: toCents(o.total), metadata: { order_id: o.id } },
    { idempotencyKey: `refund-${o.id}` },
  );
  await saveOrder(o.id, { payment_status: "reembolsado", stripe_refund_id: refund.id });
}

// Respaldo del webhook: el cliente pudo pagar y cerrar la ventana antes de volver a la página.
// Pregunta a Stripe por los pagos sin confirmar de un comprador o vendedor y los pone al día.
// Los cancelados también se miran: si se pagaron mientras se cancelaban, hay que reembolsar.
export async function confirmPendingPayments(role: "buyer_id" | "seller_id", userId: string) {
  const { data } = await createAdminClient()
    .from("orders")
    .select("stripe_session_id")
    .eq(role, userId)
    .eq("payment_method", "tarjeta")
    .eq("payment_status", "pendiente")
    .not("stripe_session_id", "is", null)
    .gte("created_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
    .order("status", { ascending: false }) // primero vendido y pendiente; al final, cancelado
    .order("created_at", { ascending: false })
    .limit(30);
  const sessions = [...new Set((data ?? []).map((o) => o.stripe_session_id as string))].slice(0, 10);
  await Promise.all(
    sessions.map(async (id) => {
      try {
        const session = await getStripe().checkout.sessions.retrieve(id);
        if (session.payment_status === "paid") await fulfillCheckout(id);
        else if (session.status === "expired") await releaseCheckout(id);
      } catch (e) {
        console.error("No se pudo revisar un pago sin confirmar", id, e);
      }
    }),
  );
}

// Reintenta lo que quedó a medias en las ventas de un vendedor: entregas sin transferir y
// cancelaciones sin reembolsar (Stripe falló o no estaba configurado en ese momento).
// Es seguro repetirlo: antes de mover dinero se busca en Stripe si ya se hizo.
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

async function accountReady(accountId: string) {
  const account = await getStripe().accounts.retrieve(accountId);
  return Boolean(account.details_submitted && account.capabilities?.transfers === "active");
}

// De estos perfumes, cuáles se pueden cobrar con tarjeta aquí. La base se comparte entre la página
// publicada (Stripe real) y el entorno de prueba, así que stripe_ready no basta: la cuenta del
// vendedor tiene que existir en el Stripe de ESTA página. Si no, el cliente pagaría dinero real
// que nunca podría llegar a una tienda de prueba. Ante cualquier duda, no se cobra.
export async function productsPayableByCard(productIds: string[]) {
  const db = createAdminClient();
  const { data: products } = await db.from("products").select("id, seller_id").in("id", productIds);
  const sellerIds = [...new Set((products ?? []).map((p) => p.seller_id as string))];
  const { data: sellers } = await db.from("profiles").select("id, stripe_account_id").in("id", sellerIds);
  const ready = new Set<string>();
  await Promise.all(
    (sellers ?? []).map(async (s) => {
      try {
        if (s.stripe_account_id && (await accountReady(s.stripe_account_id))) ready.add(s.id);
      } catch (e) {
        console.error("La cuenta del vendedor no está disponible en este Stripe", s.id, e instanceof Error ? e.message : e);
      }
    }),
  );
  return new Set((products ?? []).filter((p) => ready.has(p.seller_id)).map((p) => p.id as string));
}

// Lee de Stripe si la cuenta del vendedor ya puede recibir dinero y lo guarda.
export async function syncSellerAccount(accountId: string) {
  const ready = await accountReady(accountId);
  await createAdminClient().from("profiles").update({ stripe_ready: ready }).eq("stripe_account_id", accountId);
  return ready;
}
