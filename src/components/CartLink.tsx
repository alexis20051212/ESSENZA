"use client";

import Link from "next/link";
import { useCart } from "./CartProvider";

export default function CartLink() {
  const { count } = useCart();
  return (
    <Link href="/carrito" className="hover:opacity-60">
      Carrito ({count})
    </Link>
  );
}
