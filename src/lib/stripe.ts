import Stripe from "stripe";
import { headers } from "next/headers";

// Stripe solo se usa en el servidor: la clave secreta nunca llega al navegador.
let client: Stripe | null = null;

export function stripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Falta STRIPE_SECRET_KEY en .env.local");
  client ??= new Stripe(key);
  return client;
}

// Pesos → centavos (Stripe trabaja con la unidad más pequeña de la moneda).
export const toCents = (n: number) => Math.round(Number(n) * 100);

// Dirección pública del sitio, para las URLs de regreso de Stripe.
export async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  // Render publica aquí la dirección del sitio; es más fiable que las cabeceras de la petición.
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
