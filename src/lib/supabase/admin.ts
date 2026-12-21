import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./server";

// Cliente con la clave de servicio: se salta RLS. Úsalo SOLO en el servidor
// (acciones, rutas API) y solo para lo que el usuario no puede hacer por sí mismo:
// marcar pedidos pagados, guardar la cuenta Stripe del vendedor, liberar stock.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en .env.local");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
