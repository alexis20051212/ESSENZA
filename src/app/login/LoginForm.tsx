"use client";

import { useActionState } from "react";
import { signIn } from "@/app/actions/auth";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label">Correo electrónico</label>
        <input name="email" type="email" required className="field" autoComplete="email" />
      </div>
      <div>
        <label className="label">Contraseña</label>
        <input name="password" type="password" required className="field" autoComplete="current-password" />
      </div>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className="btn w-full">
        {pending ? "Entrando…" : "Iniciar sesión"}
      </button>
    </form>
  );
}
