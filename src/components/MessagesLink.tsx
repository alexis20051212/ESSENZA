"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Enlace a los chats con el número de mensajes sin leer (se revisa al navegar y cada 30 s).
export default function MessagesLink() {
  const path = usePathname();
  const [n, setN] = useState(0);
  useEffect(() => {
    let gone = false;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/mensajes/sin-leer", { cache: "no-store" });
        if (r.ok && !gone) setN(((await r.json()) as { unread: number }).unread);
      } catch {}
    };
    const first = setTimeout(check, 800); // deja que el chat abierto se marque como leído
    const t = setInterval(check, 30_000);
    return () => {
      gone = true;
      clearTimeout(first);
      clearInterval(t);
    };
  }, [path]);
  return (
    <Link href="/mensajes" className="hover:opacity-60" aria-label={n ? `Mensajes, ${n} sin leer` : "Mensajes"}>
      Mensajes{n > 0 && ` (${n > 99 ? "99+" : n})`}
    </Link>
  );
}
