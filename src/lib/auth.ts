import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Profile, Role } from "./types";

export async function getSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null as Profile | null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  return { supabase, user, profile: profile as Profile | null };
}

/** Exige sesión (y opcionalmente un rol); si no, redirige. */
export async function requireUser(roles?: Role[]) {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login");
  if (roles && !roles.includes(s.profile.role)) redirect("/");
  return s as { supabase: typeof s.supabase; user: NonNullable<typeof s.user>; profile: Profile };
}

export function isBlocked(p: Profile | null) {
  if (!p) return false;
  if (p.account_status === "baneado") return true;
  if (p.account_status === "suspendido") {
    return !p.suspended_until || new Date(p.suspended_until) > new Date();
  }
  return false;
}
