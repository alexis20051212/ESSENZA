import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { fulfillCheckout, releaseCheckout, syncSellerAccount } from "@/lib/payments";

// Stripe avisa aquí cuando un pago se completa o vence, y cuando cambia la cuenta de un vendedor.
// La firma se comprueba con STRIPE_WEBHOOK_SECRET: nadie más puede marcar un pedido como pagado.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) return new Response("Webhook no configurado", { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return new Response("Firma inválida", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await fulfillCheckout(event.data.object.id);
        break;
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed":
        await releaseCheckout(event.data.object.id);
        break;
      case "account.updated":
        await syncSellerAccount(event.data.object.id);
        break;
    }
  } catch (e) {
    console.error("Error procesando el webhook de Stripe", event.type, e);
    return new Response("Error", { status: 500 }); // Stripe lo reintentará
  }
  return Response.json({ received: true });
}
