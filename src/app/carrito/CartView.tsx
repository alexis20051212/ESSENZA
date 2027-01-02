"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useCart, type CartItem } from "@/components/CartProvider";
import { PerfumeImage } from "@/components/ui";
import LocationPicker from "@/components/map/LocationPicker";
import type { Point } from "@/lib/geo";
import { money } from "@/lib/types";
import { placeOrders, type CheckoutResult } from "@/app/actions/orders";

type Delivery = "recoger" | "domicilio";
// PayPal no se ofrece hasta que cobre de verdad (la base de datos ya lo admite).
const PAYMENTS = [
  { id: "tarjeta", label: "Tarjeta de crédito / débito" },
  { id: "efectivo", label: "Efectivo al recibir / recoger" },
] as const;

export default function CartView({
  defaultAddress,
  defaultPlace,
  cardEnabled,
  cancelled,
}: {
  defaultAddress: string;
  defaultPlace: Point | null;
  cardEnabled: boolean;
  cancelled: boolean;
}) {
  const { items, setQty, remove } = useCart();
  const [delivery, setDelivery] = useState<Record<string, Delivery>>({});
  const [useOther, setUseOther] = useState(!defaultAddress);
  const [otherAddress, setOtherAddress] = useState("");
  const [savedPlace, setSavedPlace] = useState(defaultPlace);
  const [otherPlace, setOtherPlace] = useState<Point | null>(null);
  const [payment, setPayment] = useState<(typeof PAYMENTS)[number]["id"]>("efectivo");
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [pending, start] = useTransition();

  // Agrupa por vendedor: cada vendedor puede tener tienda (recoger) o solo envío.
  const groups = useMemo(() => {
    const m = new Map<string, CartItem[]>();
    items.forEach((i) => m.set(i.sellerId, [...(m.get(i.sellerId) ?? []), i]));
    return [...m.entries()];
  }, [items]);

  const methodFor = (sellerId: string, hasStore: boolean): Delivery =>
    delivery[sellerId] ?? (hasStore ? "recoger" : "domicilio");
  const needsAddress = groups.some(([sid, g]) => methodFor(sid, g[0].hasStore) === "domicilio");
  const address = useOther ? otherAddress : defaultAddress;
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
  // Vendedores del carrito que todavía no aceptan tarjeta.
  const noCard = [...new Set(items.filter((i) => i.acceptsCard === false).map((i) => i.storeName ?? "Un vendedor"))];
  const cardReason = !cardEnabled
    ? "El pago con tarjeta aún no está disponible."
    : noCard.length
      ? `${noCard.join(", ")} aún no acepta${noCard.length > 1 ? "n" : ""} tarjeta.`
      : null;
  const selectedPayment = payment === "tarjeta" && cardReason ? "efectivo" : payment;

  function checkout() {
    if (needsAddress && !address.trim()) {
      setResult({ ok: [], errors: [{ productId: "", message: "Indica la dirección de entrega." }] });
      return;
    }
    start(async () => {
      const r = await placeOrders(
        items.map((i) => ({ productId: i.productId, quantity: i.quantity, deliveryMethod: methodFor(i.sellerId, i.hasStore) })),
        address,
        selectedPayment,
        useOther ? otherPlace : savedPlace,
      );
      if (r.redirectUrl) {
        // Se paga en Stripe. El carrito se vacía al volver con el pago hecho.
        window.location.href = r.redirectUrl;
        return;
      }
      r.ok.forEach((id) => remove(id));
      setResult(r);
    });
  }

  if (items.length === 0)
    return (
      <div className="mx-auto max-w-xl py-24 text-center">
        <h1 className="heading">Tu carrito está vacío</h1>
        {result?.ok.length ? (
          <p className="mt-4 text-sm text-muted">
            ¡Compra realizada! El vendedor confirmará tu pedido. Puedes seguirlo en{" "}
            <Link href="/perfil?tab=compras" className="text-ink underline">tu perfil</Link>.
          </p>
        ) : null}
        <Link href="/" className="btn mt-8">Seguir comprando</Link>
      </div>
    );

  return (
    <div className="pt-10">
      <h1 className="heading mb-10">Carrito</h1>
      {cancelled && (
        <p className="mb-8 border border-line bg-soft px-4 py-3 text-sm">
          Cancelaste el pago con tarjeta. No se te cobró nada y tus perfumes siguen en el carrito.
        </p>
      )}
      <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-10">
          {groups.map(([sellerId, g]) => {
            const method = methodFor(sellerId, g[0].hasStore);
            return (
              <section key={sellerId} className="border-t border-ink pt-5">
                <p className="eyebrow mb-4">Vendido por {g[0].storeName}</p>
                <ul className="divide-y divide-line">
                  {g.map((i) => (
                    <li key={i.productId} className="flex gap-4 py-4">
                      <PerfumeImage src={i.image} alt={i.name} className="aspect-[3/4] w-20" />
                      <div className="flex flex-1 flex-col">
                        <p className="eyebrow">{i.brand}</p>
                        <p className="text-sm uppercase tracking-[0.08em]">{i.name}</p>
                        <p className="text-xs text-muted">{i.ml} ml</p>
                        <div className="mt-auto flex items-center gap-4">
                          <div className="flex items-center border border-line">
                            <button className="px-2.5 py-1" onClick={() => setQty(i.productId, i.quantity - 1)}>−</button>
                            <span className="w-7 text-center text-sm">{i.quantity}</span>
                            <button className="px-2.5 py-1" onClick={() => setQty(i.productId, i.quantity + 1)}>+</button>
                          </div>
                          <button onClick={() => remove(i.productId)} className="btn-link text-muted">Quitar</button>
                        </div>
                      </div>
                      <p className="text-sm">{money(i.price * i.quantity)}</p>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Option
                    active={method === "recoger"}
                    disabled={!g[0].hasStore}
                    onClick={() => setDelivery((d) => ({ ...d, [sellerId]: "recoger" }))}
                    title="Recoger en tienda"
                    sub={g[0].hasStore ? g[0].storeAddress ?? "" : "Este vendedor no tiene tienda"}
                  />
                  <Option
                    active={method === "domicilio"}
                    disabled={g[0].delivers === false}
                    onClick={() => setDelivery((d) => ({ ...d, [sellerId]: "domicilio" }))}
                    title="Entrega a domicilio"
                    sub={g[0].delivers === false ? "Este vendedor solo entrega en tienda" : "El vendedor lo lleva a tu dirección"}
                  />
                </div>
              </section>
            );
          })}
        </div>

        <aside className="h-fit space-y-8 bg-soft p-6 lg:sticky lg:top-28">
          {needsAddress && (
            <div>
              <p className="eyebrow mb-3">Dirección de entrega</p>
              {defaultAddress && (
                <label className="mb-2 flex items-center gap-2 text-sm">
                  <input type="radio" checked={!useOther} onChange={() => setUseOther(false)} className="accent-black" />
                  {defaultAddress}
                </label>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={useOther} onChange={() => setUseOther(true)} className="accent-black" />
                Otra ubicación
              </label>
              {useOther && (
                <input
                  value={otherAddress}
                  onChange={(e) => setOtherAddress(e.target.value)}
                  placeholder="Calle, número, colonia, ciudad"
                  className="field mt-2"
                />
              )}
              <p className="label mb-2 mt-5">Marca el punto exacto (recomendado)</p>
              <LocationPicker
                key={useOther ? "otra" : "guardada"}
                kind="cliente"
                value={useOther ? otherPlace : savedPlace}
                onChange={useOther ? setOtherPlace : setSavedPlace}
              />
            </div>
          )}

          <div>
            <p className="eyebrow mb-3">Método de pago</p>
            <div className="space-y-2">
              {PAYMENTS.map((p) => {
                const disabled = p.id === "tarjeta" && !!cardReason;
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-3 border bg-white px-4 py-3 text-sm ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"} ${selectedPayment === p.id ? "border-ink" : "border-line"}`}
                  >
                    <input
                      type="radio"
                      name="pay"
                      disabled={disabled}
                      checked={selectedPayment === p.id}
                      onChange={() => setPayment(p.id)}
                      className="accent-black"
                    />
                    <span>
                      {p.label}
                      {disabled && <span className="mt-0.5 block text-xs text-muted">{cardReason}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            {selectedPayment === "tarjeta" && (
              <p className="mt-2 text-xs text-muted">
                Pagarás en la página segura de Stripe. Tus datos de tarjeta no pasan por ESSENZA.
              </p>
            )}
          </div>

          <div className="border-t border-line pt-5">
            <div className="flex justify-between text-sm">
              <span className="eyebrow">Total</span>
              <span className="text-lg">{money(total)}</span>
            </div>
            {result?.errors.length ? (
              <ul className="mt-3 space-y-1 text-xs text-red-700">
                {result.errors.map((e, idx) => (
                  <li key={idx}>{e.message}</li>
                ))}
              </ul>
            ) : null}
            <button onClick={checkout} disabled={pending} className="btn mt-5 w-full">
              {pending ? "Procesando…" : selectedPayment === "tarjeta" ? "Pagar con tarjeta" : "Finalizar compra"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Option(props: { active: boolean; disabled?: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={`border px-4 py-3 text-left disabled:opacity-40 ${props.active ? "border-ink" : "border-line"}`}
    >
      <span className="block text-xs uppercase tracking-[0.14em]">{props.title}</span>
      <span className="mt-1 block truncate text-xs text-muted">{props.sub}</span>
    </button>
  );
}
