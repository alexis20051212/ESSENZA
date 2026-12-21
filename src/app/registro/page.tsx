"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signUp } from "@/app/actions/auth";

export default function RegistroPage() {
  const [state, action, pending] = useActionState(signUp, undefined);
  const [role, setRole] = useState<"cliente" | "vendedor">("cliente");
  const [hasStore, setHasStore] = useState(false);

  return (
    <div className="mx-auto max-w-lg py-16">
      <p className="eyebrow mb-3">Nueva cuenta</p>
      <h1 className="heading mb-10">Crear cuenta</h1>

      <div className="mb-10 grid grid-cols-2 border border-ink">
        {(["cliente", "vendedor"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`py-3 text-xs uppercase tracking-[0.18em] ${role === r ? "bg-ink text-white" : ""}`}
          >
            {r === "cliente" ? "Quiero comprar" : "Quiero vender"}
          </button>
        ))}
      </div>

      <form action={action} className="space-y-6">
        <input type="hidden" name="role" value={role} />
        <div>
          <label className="label">Nombre completo</label>
          <input name="full_name" required className="field" />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label className="label">Correo electrónico</label>
            <input name="email" type="email" required className="field" />
          </div>
          <div>
            <label className="label">Teléfono</label>
            <input name="phone" type="tel" className="field" />
          </div>
        </div>
        <div>
          <label className="label">Contraseña (mín. 8 caracteres)</label>
          <input name="password" type="password" minLength={8} required className="field" />
        </div>
        {role === "cliente" && (
          <div>
            <label className="label">Dirección de entrega (opcional)</label>
            <input name="address" className="field" />
          </div>
        )}

        {role === "vendedor" && (
          <div className="space-y-6 border-t border-line pt-8">
            <p className="eyebrow">Datos de tu tienda</p>
            <div>
              <label className="label">Nombre de tu tienda o marca</label>
              <input name="store_name" required className="field" />
            </div>
            <div>
              <label className="label">¿Tienes tienda física?</label>
              <div className="mt-2 flex gap-3">
                {[
                  ["si", "Sí, tengo tienda"],
                  ["no", "No, solo reparto a domicilio"],
                ].map(([v, l]) => (
                  <label
                    key={v}
                    className={`flex-1 cursor-pointer border px-3 py-3 text-center text-xs uppercase tracking-[0.12em] ${
                      (v === "si") === hasStore ? "border-ink bg-ink text-white" : "border-line"
                    }`}
                  >
                    <input
                      type="radio"
                      name="has_store"
                      value={v}
                      checked={(v === "si") === hasStore}
                      onChange={() => setHasStore(v === "si")}
                      className="sr-only"
                    />
                    {l}
                  </label>
                ))}
              </div>
            </div>
            {hasStore && (
              <>
                <div>
                  <label className="label">Dirección de la tienda (para recoger pedidos)</label>
                  <input name="store_address" required className="field" />
                </div>
                <label className="flex items-center gap-3 text-sm">
                  <input type="checkbox" name="delivers" defaultChecked className="accent-black" />
                  También reparto a domicilio
                </label>
              </>
            )}
            <div className="bg-soft p-5 text-sm leading-relaxed">
              <p className="eyebrow mb-2">Compromiso de autenticidad</p>
              <p className="text-muted">
                Cada perfume que publiques debe incluir el código de lote y una foto de la factura o ticket de compra.
                El administrador revisa estas pruebas y otorga la insignia <strong className="text-ink">Original verificado</strong>.
                Los compradores pueden reportar perfumes falsos y tu cuenta puede ser suspendida.
              </p>
              <label className="mt-4 flex items-start gap-3">
                <input type="checkbox" name="accept_authenticity" required className="mt-1 accent-black" />
                <span>Acepto vender únicamente perfumes originales.</span>
              </label>
            </div>
          </div>
        )}

        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && <p className="text-sm text-green-800">{state.ok}</p>}
        <button disabled={pending} className="btn w-full">
          {pending ? "Creando…" : role === "vendedor" ? "Crear cuenta de vendedor" : "Crear cuenta"}
        </button>
      </form>

      <p className="mt-8 text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="text-ink underline underline-offset-4">
          Inicia sesión
        </Link>
      </p>
    </div>
  );
}
