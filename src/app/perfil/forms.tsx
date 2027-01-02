"use client";

import { useActionState, useState } from "react";
import { updateProfile, updateStore } from "@/app/actions/profile";
import { createReview } from "@/app/actions/community";
import type { Profile } from "@/lib/types";
import { toPoint } from "@/lib/geo";
import { LocationField } from "@/components/map/LocationPicker";

function Msg({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error) return <p className="text-xs text-red-700">{state.error}</p>;
  if (state?.ok) return <p className="text-xs text-green-800">{state.ok}</p>;
  return null;
}

export function ProfileForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(updateProfile, undefined);
  return (
    <form action={action} className="space-y-5">
      <div>
        <label className="label">Nombre</label>
        <input name="full_name" defaultValue={profile.full_name} className="field" required />
      </div>
      <div>
        <label className="label">Teléfono</label>
        <input name="phone" defaultValue={profile.phone ?? ""} className="field" />
      </div>
      <div>
        <label className="label">Mi ubicación / dirección</label>
        <input name="address" defaultValue={profile.address ?? ""} className="field" />
      </div>
      <div>
        <span className="label mb-2">Punto exacto en el mapa (opcional)</span>
        <LocationField name="address" kind="cliente" initial={toPoint(profile.address_lat, profile.address_lng)} />
        <p className="mt-1 text-xs text-muted">Solo lo ve el vendedor al que le compras con entrega a domicilio.</p>
      </div>
      <div>
        <label className="label">Foto de perfil</label>
        <input name="avatar" type="file" accept="image/*" className="text-xs" />
      </div>
      <Msg state={state} />
      <button disabled={pending} className="btn">Guardar</button>
    </form>
  );
}

export function StoreForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(updateStore, undefined);
  const [hasStore, setHasStore] = useState(profile.has_store);
  return (
    <form action={action} className="space-y-5">
      <div>
        <label className="label">Nombre de la tienda</label>
        <input name="store_name" defaultValue={profile.store_name ?? ""} className="field" required />
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="has_store" checked={hasStore} onChange={(e) => setHasStore(e.target.checked)} className="accent-black" />
        Tengo tienda física (los clientes pueden recoger)
      </label>
      {hasStore && (
        <>
          <div>
            <label className="label">Dirección de la tienda</label>
            <input name="store_address" defaultValue={profile.store_address ?? ""} className="field" required />
          </div>
          <div>
            <span className="label mb-2">Punto exacto de la tienda (opcional)</span>
            <LocationField name="store" kind="tienda" initial={toPoint(profile.store_lat, profile.store_lng)} />
            <p className="mt-1 text-xs text-muted">Es público: los clientes lo verán en tus perfumes.</p>
          </div>
        </>
      )}
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="delivers" defaultChecked={profile.delivers} className="accent-black" />
        Reparto a domicilio
      </label>
      <Msg state={state} />
      <button disabled={pending} className="btn">Guardar tienda</button>
    </form>
  );
}

function StarPicker({ name, label }: { name: string; label: string }) {
  const [v, setV] = useState(0);
  return (
    <div>
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={v} />
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" onClick={() => setV(i)} aria-label={`${i} estrellas`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill={i <= v ? "#111" : "none"} stroke="#111" strokeWidth="1.3">
              <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

// Módulo 7: aparece cuando el vendedor marcó el pedido como entregado.
export function ReviewForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(createReview, undefined);
  if (state?.ok) return <p className="text-xs text-green-800">{state.ok}</p>;
  return (
    <form action={action} className="mt-3 space-y-4 bg-soft p-4">
      <p className="eyebrow">Califica tu compra</p>
      <input type="hidden" name="order_id" value={orderId} />
      <div className="flex flex-wrap gap-8">
        <StarPicker name="rating" label="Perfume" />
        <StarPicker name="seller_rating" label="Vendedor" />
      </div>
      <textarea name="comment" rows={2} placeholder="Cuéntanos qué te pareció (opcional)" className="field resize-none" />
      <Msg state={state} />
      <button disabled={pending} className="btn px-4 py-2">Enviar calificación</button>
    </form>
  );
}
