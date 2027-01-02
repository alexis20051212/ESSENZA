import Link from "next/link";
import { Suspense } from "react";
import { getSession, isBlocked } from "@/lib/auth";
import { signOut } from "@/app/actions/auth";
import SearchBar from "./SearchBar";
import MessagesLink from "./MessagesLink";
import CartLink from "./CartLink";

export default async function Navbar() {
  const { user, profile } = await getSession();
  const blocked = isBlocked(profile);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      {blocked && (
        <div className="bg-ink px-4 py-2 text-center text-[11px] uppercase tracking-[0.18em] text-white">
          Tu cuenta está {profile?.account_status}
          {profile?.suspended_until && profile.account_status === "suspendido"
            ? ` hasta el ${new Date(profile.suspended_until).toLocaleDateString("es")}`
            : ""}
          {profile?.sanction_note ? ` · ${profile.sanction_note}` : ""}
        </div>
      )}
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-8">
        <Link href="/" className="text-xl font-light tracking-[0.45em]">
          ESSENZA
        </Link>

        <div className="order-3 w-full lg:order-none lg:w-auto lg:flex-1">
          <Suspense fallback={<div className="h-9 border-b border-ink" />}>
            <SearchBar />
          </Suspense>
        </div>

        <nav className="ml-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-[11px] uppercase tracking-[0.18em]">
          {user && profile ? (
            <>
              {profile.role === "vendedor" && (
                <Link href="/vender" className="hover:opacity-60">
                  Publicar
                </Link>
              )}
              {profile.role === "admin" && (
                <Link href="/admin" className="hover:opacity-60">
                  Admin
                </Link>
              )}
              <Link href="/perfil" className="hover:opacity-60">
                Perfil
              </Link>
              <MessagesLink />
              <CartLink />
              <form action={signOut}>
                <button className="uppercase tracking-[0.18em] hover:opacity-60">Cerrar sesión</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:opacity-60">
                Iniciar sesión
              </Link>
              <Link href="/registro" className="border border-ink px-3 py-2 hover:bg-ink hover:text-white">
                Registrarse
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
