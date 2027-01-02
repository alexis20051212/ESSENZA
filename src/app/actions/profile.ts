"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { toPoint } from "@/lib/geo";
import { checkImage } from "@/lib/uploads";
import type { FormState } from "./auth";

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user, profile } = await requireUser();
  const full_name = String(formData.get("full_name") ?? "").trim();
  if (!full_name) return { error: "El nombre no puede estar vacío." };
  const phone = String(formData.get("phone") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  if (full_name.length > 80 || phone.length > 30 || address.length > 200)
    return { error: "Algún dato es demasiado largo." };

  const place = toPoint(formData.get("address_lat"), formData.get("address_lng"));

  let avatar_url = profile.avatar_url;
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    const img = await checkImage(file);
    if ("error" in img) return { error: img.error };
    const path = `${user.id}/avatar-${crypto.randomUUID()}.${img.ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, img.body, { contentType: img.contentType });
    if (error) return { error: "No se pudo subir la foto." };
    avatar_url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name,
      phone: phone || null,
      address: address || null,
      address_lat: place?.lat ?? null,
      address_lng: place?.lng ?? null,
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
  if (store_name.length > 80 || store_address.length > 200) return { error: "El nombre o la dirección son demasiado largos." };
  if (has_store && !store_address) return { error: "Escribe la dirección de la tienda." };
  if (!has_store && !delivers) return { error: "Si no tienes tienda física debes repartir a domicilio." };

  const place = has_store ? toPoint(formData.get("store_lat"), formData.get("store_lng")) : null;
  const { error } = await supabase
    .from("profiles")
    .update({
      store_name,
      has_store,
      store_address: has_store ? store_address : null,
      store_lat: place?.lat ?? null,
      store_lng: place?.lng ?? null,
      delivers,
    })
    .eq("id", user.id);
  if (error) return { error: "No se pudo guardar." };
  revalidatePath("/", "layout");
  return { ok: "Tienda actualizada." };
}
