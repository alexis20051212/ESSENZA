"use client";

import { useActionState } from "react";
import { openChat } from "@/app/actions/chat";

export function ChatButton({ productId, orderId, label, link }: { productId?: string; orderId?: string; label: string; link?: boolean }) {
  const [state, action, pending] = useActionState(openChat, undefined);
  return (
    <form action={action}>
      {productId && <input type="hidden" name="product_id" value={productId} />}
      {orderId && <input type="hidden" name="order_id" value={orderId} />}
      <button disabled={pending} className={link ? "btn-link" : "btn-outline w-full"}>{pending ? "Abriendo…" : label}</button>
      {state?.error && <p role="alert" className="mt-1 text-xs text-red-700">{state.error}</p>}
    </form>
  );
}
