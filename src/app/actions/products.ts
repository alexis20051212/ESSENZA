"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isBlocked, requireUser } from "@/lib/auth";
import { checkImage } from "@/lib/uploads";
import { SEASONS } from "@/lib/types";
import type { FormState } from "./auth";

const MAX_IMAGES = 6;

// Módulo 5: crear o editar una publicación.
export async function saveProduct(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user, profile } = await requireUser(["vendedor"]);
  if (isBlocked(profile)) return { error: "Tu cuenta está suspendida: no puedes publicar." };

  const id = (formData.get("id") as string) || null;
  const name = String(formData.get("name") ?? "").trim();
  const brand = String(formData.get("brand") ?? "").trim();
  const ml = Number(formData.get("ml"));
  const price = Number(formData.get("price"));
  const stock = Number(formData.get("stock"));
  if (!name || !brand) return { error: "Nombre y marca son obligatorios." };
  if (name.length > 120 || brand.length > 80) return { error: "El nombre o la marca son demasiado largos." };
  if (!(ml > 0 && ml <= 5000 && Number.isInteger(ml)) || !(price > 0 && price <= 1_000_000) || !(stock >= 0 && stock <= 10_000) || !Number.isInteger(stock))
    return { error: "Revisa mililitros, precio y stock." };
  const description = String(formData.get("description") ?? "").trim();
  if (description.length > 4000) return { error: "La descripción es demasiado larga (máx. 4000 caracteres)." };
  const batchCode = String(formData.get("batch_code") ?? "").trim();
  if (batchCode.length > 60) return { error: "El código de lote es demasiado largo." };

  const notes = String(formData.get("notes") ?? "")
    .split(",")
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n && n.length <= 40)
    .slice(0, 15);
  const seasons = formData.getAll("seasons").map(String).filter((s) => SEASONS.includes(s));

  // Al editar, la prueba y las fotos actuales se leen de la base (no del formulario).
  let current: { images: string[]; proof_path: string | null } | null = null;
  if (id) {
    const { data } = await supabase.from("products").select("images, proof_path").eq("id", id).eq("seller_id", user.id).maybeSingle();
    if (!data) return { error: "Publicación no encontrada." };
    current = data;
  }

  // Fotos: las que se conservan (solo si ya eran de esta publicación) + nuevas
  const images = formData.getAll("keep_images").map(String).filter((u) => current?.images.includes(u));
  const files = formData.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (images.length + files.length > MAX_IMAGES) return { error: `Máximo ${MAX_IMAGES} fotos.` };
  for (const file of files) {
    const img = await checkImage(file);
    if ("error" in img) return { error: img.error };
    const path = `${user.id}/${crypto.randomUUID()}.${img.ext}`;
    const { error } = await supabase.storage.from("perfumes").upload(path, img.body, { contentType: img.contentType });
    if (error) return { error: "No se pudo subir una de las fotos." };
    images.push(supabase.storage.from("perfumes").getPublicUrl(path).data.publicUrl);
  }
  if (images.length === 0) return { error: "Agrega al menos una foto del perfume." };
  if (images.length > MAX_IMAGES) return { error: `Máximo ${MAX_IMAGES} fotos.` };

  // Prueba de autenticidad (factura / ticket), privada: solo la ve el admin.
  let proof_path = current?.proof_path ?? null;
  const proof = formData.get("proof");
  if (proof instanceof File && proof.size > 0) {
    const doc = await checkImage(proof, { allowPdf: true });
    if ("error" in doc) return { error: doc.error };
    proof_path = `${user.id}/${crypto.randomUUID()}.${doc.ext}`;
    const { error } = await supabase.storage.from("pruebas").upload(proof_path, doc.body, { contentType: doc.contentType });
    if (error) return { error: "No se pudo subir la prueba de autenticidad." };
  }

  const row = {
    seller_id: user.id,
    name,
    brand,
    summary: String(formData.get("summary") ?? "").trim().slice(0, 160),
    description,
    notes,
    seasons,
    ml,
    price,
    stock,
    images,
    batch_code: batchCode || null,
    proof_path,
  };

  const { error } = id
    ? await supabase.from("products").update(row).eq("id", id).eq("seller_id", user.id)
    : await supabase.from("products").insert(row);
  if (error) return { error: "No se pudo guardar la publicación." };

  revalidatePath("/");
  revalidatePath("/vender");
  redirect("/vender?ok=1");
}

// Archivar o republicar una publicación.
export async function setProductActive(formData: FormData) {
  const { supabase, user, profile } = await requireUser(["vendedor"]);
  if (isBlocked(profile)) return;
  await supabase
    .from("products")
    .update({ is_active: formData.get("active") === "true" })
    .eq("id", String(formData.get("id")))
    .eq("seller_id", user.id);
  revalidatePath("/");
  revalidatePath("/vender");
}

export async function deleteProduct(formData: FormData) {
  const { supabase, user, profile } = await requireUser(["vendedor"]);
  if (isBlocked(profile)) return;
  await supabase.from("products").delete().eq("id", String(formData.get("id"))).eq("seller_id", user.id);
  revalidatePath("/");
  redirect("/vender");
}
