"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string } | undefined;

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  // Solo rutas internas: evita redirecciones a otros sitios (p. ej. "//x.com" o "/\x.com").
  if (!n.startsWith("/") || n.startsWith("//") || n.includes("\\") || /[\u0000-\u001f]/.test(n)) return "/";
  try {
    const u = new URL(n, "http://localhost");
    return u.origin === "http://localhost" ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (error)
    return { error: error.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Correo o contraseña incorrectos." };
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const role = formData.get("role") === "vendedor" ? "vendedor" : "cliente";
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const full_name = String(formData.get("full_name") ?? "").trim();

  if (!full_name) return { error: "Escribe tu nombre." };
  if (full_name.length > 80 || email.length > 254) return { error: "El nombre o el correo son demasiado largos." };
  if (password.length < 8 || password.length > 72) return { error: "La contraseña debe tener entre 8 y 72 caracteres." };
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password))
    return { error: "La contraseña debe tener al menos una letra y un número." };

  const meta: Record<string, unknown> = {
    role,
    full_name,
    phone: String(formData.get("phone") ?? "").trim() || null,
    address: String(formData.get("address") ?? "").trim() || null,
  };

  if (role === "vendedor") {
    const has_store = formData.get("has_store") === "si";
    const delivers = formData.get("delivers") === "on" || !has_store;
    const store_name = String(formData.get("store_name") ?? "").trim();
    const store_address = String(formData.get("store_address") ?? "").trim();
    if (!store_name) return { error: "Escribe el nombre de tu tienda o marca." };
    if (store_name.length > 80 || store_address.length > 200) return { error: "El nombre o la dirección de la tienda son demasiado largos." };
    if (has_store && !store_address) return { error: "Escribe la dirección de tu tienda." };
    if (formData.get("accept_authenticity") !== "on")
      return { error: "Debes aceptar el compromiso de autenticidad." };
    Object.assign(meta, { has_store, delivers, store_name, store_address: has_store ? store_address : null });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: meta } });
  // Mensaje genérico: no revela si el correo ya tiene cuenta.
  if (error) {
    if (error.code === "weak_password") return { error: "Esa contraseña es muy débil o aparece en filtraciones. Elige otra." };
    if (error.status === 429) return { error: "Demasiados intentos. Espera unos minutos." };
    return { error: "No se pudo crear la cuenta. Revisa tus datos o inicia sesión si ya tienes una." };
  }

  // Si el proyecto pide confirmar el correo, no habrá sesión todavía.
  if (!data.session) return { ok: "Te enviamos un correo para confirmar tu cuenta. Luego inicia sesión." };

  revalidatePath("/", "layout");
  redirect(role === "vendedor" ? "/vender" : "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
