"use client";

/* eslint-disable @next/next/no-img-element */
import { useActionState, useState } from "react";
import { saveProduct } from "@/app/actions/products";
import { CARD_COMMISSION, SEASONS, money, type Product } from "@/lib/types";

export default function ProductForm({ product }: { product?: Product }) {
  const [state, action, pending] = useActionState(saveProduct, undefined);
  const [keep, setKeep] = useState<string[]>(product?.images ?? []);
  const [previews, setPreviews] = useState<string[]>([]);
  const [price, setPrice] = useState(product?.price ? String(product.price) : "");
  const priceNum = Number(price);

  return (
    <form action={action} className="grid gap-10 lg:grid-cols-[1fr_1fr]">
      {product && <input type="hidden" name="id" value={product.id} />}
      {keep.map((src) => (
        <input key={src} type="hidden" name="keep_images" value={src} />
      ))}

      <div className="space-y-6">
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label className="label">Nombre del perfume</label>
            <input name="name" defaultValue={product?.name} required className="field" />
          </div>
          <div>
            <label className="label">Marca</label>
            <input name="brand" defaultValue={product?.brand} required className="field" />
          </div>
        </div>
        <div>
          <label className="label">Resumen corto (se ve en la tarjeta del Home)</label>
          <input name="summary" maxLength={160} defaultValue={product?.summary} className="field" />
        </div>
        <div>
          <label className="label">Descripción</label>
          <textarea name="description" rows={5} defaultValue={product?.description} className="field resize-y" />
        </div>
        <div>
          <label className="label">Notas olfativas (separadas por coma)</label>
          <input name="notes" defaultValue={product?.notes.join(", ")} placeholder="bergamota, vainilla, ámbar" className="field" />
        </div>
        <div>
          <label className="label">¿En qué estación va bien?</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {SEASONS.map((s) => (
              <label key={s} className="cursor-pointer">
                <input type="checkbox" name="seasons" value={s} defaultChecked={product?.seasons.includes(s)} className="peer sr-only" />
                <span className="chip capitalize peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white">{s}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-6">
          <div>
            <label className="label">Mililitros</label>
            <input name="ml" type="number" min={1} defaultValue={product?.ml} required className="field" />
          </div>
          <div>
            <label className="label">Precio</label>
            <input
              name="price"
              type="number"
              min={0}
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
              className="field"
            />
            {priceNum > 0 && (
              <p className="mt-1 text-[11px] text-muted">
                Con tarjeta recibes {money(priceNum * (1 - CARD_COMMISSION))} (comisión {Math.round(CARD_COMMISSION * 100)} %).
              </p>
            )}
          </div>
          <div>
            <label className="label">Stock</label>
            <input name="stock" type="number" min={0} step={1} defaultValue={product?.stock ?? 1} required className="field" />
          </div>
        </div>
      </div>

      <div className="space-y-8">
        <div>
          <label className="label">Fotos del perfume (máx. 6)</label>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {keep.map((src) => (
              <div key={src} className="relative">
                <img src={src} alt="" className="aspect-[3/4] w-full bg-soft object-cover" />
                <button
                  type="button"
                  onClick={() => setKeep((k) => k.filter((x) => x !== src))}
                  className="absolute right-1 top-1 bg-white px-1.5 text-xs"
                  aria-label="Quitar foto"
                >
                  ×
                </button>
              </div>
            ))}
            {previews.map((src) => (
              <img key={src} src={src} alt="" className="aspect-[3/4] w-full bg-soft object-cover opacity-80" />
            ))}
          </div>
          <input
            name="images"
            type="file"
            accept="image/*"
            multiple
            className="mt-3 text-xs"
            onChange={(e) => setPreviews(Array.from(e.target.files ?? []).map((f) => URL.createObjectURL(f)))}
          />
        </div>

        <div className="bg-soft p-5">
          <p className="eyebrow mb-1">Prueba de autenticidad</p>
          <p className="mb-4 text-xs text-muted">
            Sube la factura o ticket de compra y el código de lote (impreso en la caja y el frasco). Solo el administrador lo ve.
            Si se aprueba, tu publicación mostrará «Original verificado».
          </p>
          <div className="space-y-4">
            <div>
              <label className="label">Código de lote (batch code)</label>
              <input name="batch_code" defaultValue={product?.batch_code ?? ""} className="field" />
            </div>
            <div>
              <label className="label">Factura / ticket {product?.proof_path && "(ya subida — sube otra para reemplazar)"}</label>
              <input name="proof" type="file" accept="image/*,application/pdf" className="text-xs" />
            </div>
            {product && (
              <p className="text-xs">
                Estado: <strong className="uppercase">{product.authenticity_status}</strong>
              </p>
            )}
          </div>
        </div>

        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        <button disabled={pending} className="btn w-full">
          {pending ? "Guardando…" : product ? "Guardar cambios" : "Publicar perfume"}
        </button>
      </div>
    </form>
  );
}
