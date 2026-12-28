"use client";

import { useEffect } from "react";
import { useCart } from "./CartProvider";

const DONE_KEY = "essenza-ultimo-pago";

// Al volver de Stripe con el pago confirmado, quita del carrito los perfumes que se pagaron.
// La lista viene del servidor (los pedidos de ese pago). Cada pago se procesa una sola vez,
// para que recargar la página no borre un perfume que el cliente volvió a agregar.
export default function ClearPaidCart({ sessionId, productIds }: { sessionId: string; productIds: string[] }) {
  const { remove, loaded } = useCart();
  useEffect(() => {
    if (!loaded || localStorage.getItem(DONE_KEY) === sessionId) return;
    localStorage.setItem(DONE_KEY, sessionId);
    productIds.forEach((id) => remove(id));
  }, [remove, loaded, sessionId, productIds]);
  return null;
}
