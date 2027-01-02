import { requireUser } from "@/lib/auth";
import { stripeConfigured, getStripe } from "@/lib/stripe";
import { fulfillCheckout, releaseCheckout } from "@/lib/payments";
import { toPoint } from "@/lib/geo";
import CartView from "./CartView";

export default async function CarritoPage({
  searchParams,
}: {
  searchParams: Promise<{ pago?: string; session_id?: string }>;
}) {
  const { supabase, user, profile } = await requireUser();
  const { pago, session_id } = await searchParams;

  // El cliente volvió de Stripe sin pagar: se cierra ese pago y se libera el stock reservado.
  let cancelled = false;
  if (pago === "cancelado" && session_id && stripeConfigured()) {
    const { data: mine } = await supabase.from("orders").select("id").eq("stripe_session_id", session_id).eq("buyer_id", user.id).limit(1);
    if (mine?.length) {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(session_id);
      if (session.payment_status === "paid") {
        await fulfillCheckout(session_id); // sí alcanzó a pagar
      } else {
        if (session.status === "open") await stripe.checkout.sessions.expire(session_id);
        await releaseCheckout(session_id);
        cancelled = true;
      }
    }
  }

  return (
    <CartView
      defaultAddress={profile.address ?? ""}
      defaultPlace={toPoint(profile.address_lat, profile.address_lng)}
      cardEnabled={stripeConfigured()}
      cancelled={cancelled}
    />
  );
}
