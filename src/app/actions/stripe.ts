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

  const stripe = getStripe();
  let accountId = profile.stripe_account_id;
  if (!accountId) {
    const account = await stripe.accounts.create({
      type: "express",
      country: "MX",
      email: user.email,
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      business_profile: { name: profile.store_name ?? profile.full_name, product_description: "Venta de perfumes" },
      metadata: { profile_id: user.id },
    });
    accountId = account.id;
    await createAdminClient().from("profiles").update({ stripe_account_id: accountId }).eq("id", user.id);
  }

  const base = await siteUrl();
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${base}/perfil?tab=tienda&stripe=reintentar`,
    return_url: `${base}/perfil?tab=tienda&stripe=listo`,
  });
  redirect(link.url);
}

// Abre el panel de Stripe del vendedor (ver pagos recibidos y depósitos a su banco).
export async function openStripeDashboard() {
  const { profile } = await requireUser(["vendedor"]);
  if (!profile.stripe_account_id || !stripeConfigured()) redirect("/perfil?tab=tienda");
  const login = await getStripe().accounts.createLoginLink(profile.stripe_account_id);
  redirect(login.url);
}
