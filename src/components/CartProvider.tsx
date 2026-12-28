"use client";

import { createContext, useContext, useEffect, useState } from "react";

export type CartItem = {
  productId: string;
  sellerId: string;
  name: string;
  brand: string;
  image: string | null;
  price: number;
  ml: number;
  stock: number;
  quantity: number;
  storeName: string | null;
  hasStore: boolean;
  delivers: boolean;
  storeAddress: string | null;
  acceptsCard?: boolean; // el vendedor ya conectó Stripe
};

type CartCtx = {
  items: CartItem[];
  add: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  count: number;
  loaded: boolean; // ya se leyó el carrito guardado
};

const Ctx = createContext<CartCtx | null>(null);
const KEY = "essenza-cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leer el carrito guardado al montar
      if (raw) setItems(JSON.parse(raw));
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(items));
  }, [items, loaded]);

  // Si el carrito cambia en otra pestaña (por ejemplo, al pagar), esta se actualiza.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      try {
        setItems(e.newValue ? JSON.parse(e.newValue) : []);
      } catch {}
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const value: CartCtx = {
    items,
    loaded,
    count: items.reduce((n, i) => n + i.quantity, 0),
    add: (item, qty = 1) =>
      setItems((prev) => {
        const found = prev.find((i) => i.productId === item.productId);
        if (found)
          return prev.map((i) =>
            i.productId === item.productId ? { ...i, quantity: Math.min(i.quantity + qty, item.stock) } : i,
          );
        return [...prev, { ...item, quantity: Math.min(qty, item.stock) }];
      }),
    setQty: (id, qty) =>
      setItems((prev) =>
        prev.map((i) => (i.productId === id ? { ...i, quantity: Math.max(1, Math.min(qty, i.stock)) } : i)),
      ),
    remove: (id) => setItems((prev) => prev.filter((i) => i.productId !== id)),
    clear: () => setItems([]),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart fuera de CartProvider");
  return c;
}
