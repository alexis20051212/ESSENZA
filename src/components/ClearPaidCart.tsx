"use client";

import { useEffect } from "react";
import { useCart } from "./CartProvider";

export const PENDING_KEY = "essenza-pago-pendiente";

// Al volver de Stripe con el pago hecho, quita del carrito los perfumes que se pagaron.
export default function ClearPaidCart() {
  const { remove, loaded } = useCart();
  useEffect(() => {
    if (!loaded) return;
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return;
    sessionStorage.removeItem(PENDING_KEY);
    try {
      (JSON.parse(raw) as string[]).forEach((id) => remove(id));
    } catch {}
  }, [remove, loaded]);
  return null;
}
