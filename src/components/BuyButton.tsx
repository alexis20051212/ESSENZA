"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Listing } from "@/lib/types";
import { useCart } from "./CartProvider";

type Props = {
  listing: Listing;
  loggedIn: boolean;
  isOwner?: boolean;
  withQty?: boolean;
  className?: string;
};

// "Comprar": agrega al carrito y lleva al carrito. Sin sesión, manda a iniciar sesión.
export default function BuyButton({ listing, loggedIn, isOwner, withQty, className = "btn" }: Props) {
  const router = useRouter();
  const { add } = useCart();
  const [qty, setQty] = useState(1);

  if (listing.stock <= 0) return <button disabled className={className}>Agotado</button>;
  if (isOwner) return <button disabled className={className}>Es tu publicación</button>;

  function buy(goToCart: boolean) {
    if (!loggedIn) {
      router.push(`/login?next=/perfume/${listing.id}`);
      return;
    }
    add(
      {
        productId: listing.id,
        sellerId: listing.seller_id,
        name: listing.name,
        brand: listing.brand,
        image: listing.images[0] ?? null,
        price: Number(listing.price),
        ml: listing.ml,
        stock: listing.stock,
        storeName: listing.store_name ?? listing.seller_name,
        hasStore: listing.has_store,
        delivers: listing.delivers,
        storeAddress: listing.store_address,
        acceptsCard: listing.accepts_card,
      },
      qty,
    );
    if (goToCart) router.push("/carrito");
  }

  if (!withQty)
    return (
      <button onClick={() => buy(true)} className={className}>
        Comprar
      </button>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <span className="label mb-0">Cantidad</span>
        <div className="flex items-center border border-line">
          <button className="px-3 py-2" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
          <span className="w-8 text-center text-sm">{qty}</span>
          <button className="px-3 py-2" onClick={() => setQty((q) => Math.min(listing.stock, q + 1))}>+</button>
        </div>
        <span className="text-xs text-muted">{listing.stock} disponibles</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button onClick={() => buy(true)} className="btn">Comprar</button>
        <button onClick={() => buy(false)} className="btn-outline">Añadir al carrito</button>
      </div>
    </div>
  );
}
