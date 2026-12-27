"use server";

import { redirect } from "next/navigation";
import { isBlocked, requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, siteUrl, stripeConfigured } from "@/lib/stripe";

// El vendedor conecta (o termina de configurar) su cuenta de Stripe para cobrar con tarjeta.
// Stripe pide sus datos y su cuenta bancaria en su propia página: aquí no se guarda nada de eso.
export async function connectStripe() {
  const { user, profile } = await requireUser(["vendedor"]);
  if (isBlocked(profile) || !stripeConfigured()) redirect("/perfil?tab=tienda&stripe=error");

  let url: string;
  try {
    const stripe = getStripe();
    let accountId = profile.stripe_account_id;
    if (!accountId) {
      // Cuenta v2 con panel Express: «recipient» le permite recibir las transferencias de la página.
      // Stripe exige que los cobros propios (merchant) y las responsabilidades queden a su cargo.
      const account = await stripe.v2.core.accounts.create(
        {
          contact_email: user.email,
          display_name: profile.store_name ?? profile.full_name,
          dashboard: "express",
          identity: { country: "mx" },
          defaults: { currency: "mxn", responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
          configuration: {
            merchant: { capabilities: { card_payments: { requested: true } } },
            recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
          },
          metadata: { profile_id: user.id },
        },
        { idempotencyKey: `seller-${user.id}` }, // un doble clic no crea dos cuentas
      );
      accountId = account.id;
      const { error } = await createAdminClient().from("profiles").update({ stripe_account_id: accountId }).eq("id", user.id);
      if (error) throw error;
    }

    const base = await siteUrl();
    const link = await stripe.v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: `${base}/perfil?tab=tienda&stripe=reintentar`,
          return_url: `${base}/perfil?tab=tienda&stripe=listo`,
        },
      },
    });
    url = link.url;
  } catch (e) {
    console.error("No se pudo abrir el alta en Stripe", e);
    url = "/perfil?tab=tienda&stripe=error";
  }
  redirect(url);
}

// Abre el panel de Stripe del vendedor (ver pagos recibidos y depósitos a su banco).
export async function openStripeDashboard() {
  const { profile } = await requireUser(["vendedor"]);
  if (!profile.stripe_account_id || !stripeConfigured()) redirect("/perfil?tab=tienda");
  const login = await getStripe().accounts.createLoginLink(profile.stripe_account_id);
  redirect(login.url);
}
