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
  if (error) return { error: "Correo o contraseña incorrectos." };
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const role = formData.get("role") === "vendedor" ? "vendedor" : "cliente";
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const full_name = String(formData.get("full_name") ?? "").trim();

  if (!full_name) return { error: "Escribe tu nombre." };
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };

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
    if (has_store && !store_address) return { error: "Escribe la dirección de tu tienda." };
    if (formData.get("accept_authenticity") !== "on")
      return { error: "Debes aceptar el compromiso de autenticidad." };
    Object.assign(meta, { has_store, delivers, store_name, store_address: has_store ? store_address : null });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: meta } });
  if (error) return { error: error.message };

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
