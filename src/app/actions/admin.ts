"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

async function admin() {
  return requireUser(["admin"]);
}

export async function updateReport(formData: FormData) {
  const { supabase } = await admin();
  const status = String(formData.get("status"));
  if (!["pendiente", "en_revision", "resuelto", "descartado"].includes(status)) return;
  await supabase
    .from("reports")
    .update({ status, admin_note: String(formData.get("admin_note") ?? "").trim().slice(0, 1000) || null })
    .eq("id", String(formData.get("id")));
  revalidatePath("/admin");
}

// Suspender X días, banear o reactivar una cuenta.
export async function sanctionUser(formData: FormData) {
  const { supabase, user } = await admin();
  const id = String(formData.get("id"));
  if (id === user.id) return;
  const action = String(formData.get("action"));
  if (!["suspender", "banear", "reactivar"].includes(action)) return;
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;
  const days = Math.min(365, Math.max(1, Math.floor(Number(formData.get("days")) || 7)));

  const update =
    action === "suspender"
      ? { account_status: "suspendido", suspended_until: new Date(Date.now() + days * 864e5).toISOString(), sanction_note: note }
      : action === "banear"
        ? { account_status: "baneado", suspended_until: null, sanction_note: note }
        : { account_status: "activo", suspended_until: null, sanction_note: null };

  await supabase.from("profiles").update(update).eq("id", id);
  // Una cuenta baneada deja de mostrar sus perfumes.
  if (action === "banear") await supabase.from("products").update({ is_active: false }).eq("seller_id", id);
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function adminDeleteProduct(formData: FormData) {
  const { supabase } = await admin();
  await supabase.from("products").delete().eq("id", String(formData.get("id")));
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function setAuthenticity(formData: FormData) {
  const { supabase } = await admin();
  const status = String(formData.get("status"));
  if (!["verificado", "rechazado", "pendiente"].includes(status)) return;
  await supabase.from("products").update({ authenticity_status: status }).eq("id", String(formData.get("id")));
  revalidatePath("/admin");
  revalidatePath("/");
}
