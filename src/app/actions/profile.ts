"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { FormState } from "./auth";

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user, profile } = await requireUser();
  const full_name = String(formData.get("full_name") ?? "").trim();
  if (!full_name) return { error: "El nombre no puede estar vacío." };

  let avatar_url = profile.avatar_url;
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/")) return { error: "La foto debe ser una imagen." };
    const path = `${user.id}/avatar-${Date.now()}.${file.name.split(".").pop() || "jpg"}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (error) return { error: "No se pudo subir la foto." };
    avatar_url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name,
      phone: String(formData.get("phone") ?? "").trim() || null,
      address: String(formData.get("address") ?? "").trim() || null,
      avatar_url,
    })
    .eq("id", user.id);
  if (error) return { error: "No se pudo guardar." };
  revalidatePath("/", "layout");
  return { ok: "Datos guardados." };
}

// Vendedor: cambiar nombre de tienda, añadir tienda física, reparto.
export async function updateStore(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await requireUser(["vendedor"]);
  const store_name = String(formData.get("store_name") ?? "").trim();
  const has_store = formData.get("has_store") === "on";
  const store_address = String(formData.get("store_address") ?? "").trim();
  const delivers = formData.get("delivers") === "on";
  if (!store_name) return { error: "Escribe el nombre de tu tienda." };
  if (has_store && !store_address) return { error: "Escribe la dirección de la tienda." };
  if (!has_store && !delivers) return { error: "Si no tienes tienda física debes repartir a domicilio." };

  const { error } = await supabase
    .from("profiles")
    .update({ store_name, has_store, store_address: has_store ? store_address : null, delivers })
    .eq("id", user.id);
  if (error) return { error: "No se pudo guardar." };
  revalidatePath("/", "layout");
  return { ok: "Tienda actualizada." };
}
