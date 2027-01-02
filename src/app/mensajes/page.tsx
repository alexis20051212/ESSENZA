import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import type { Chat } from "@/lib/types";
import { Avatar, Empty } from "@/components/ui";

export const metadata: Metadata = { title: "Mensajes", robots: { index: false } };

export default async function MensajesPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("my_chats");
  const chats = ((data ?? []) as Chat[]).filter((c) => c.last_body);
  return (
    <div className="mx-auto max-w-2xl pt-10">
      <h1 className="heading mb-8">Mensajes</h1>
      {!chats.length ? (
        <Empty>Aún no tienes mensajes. Escribe al vendedor desde la página de un perfume o desde un pedido.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {chats.map((c) => (
            <li key={c.id}>
              <Link href={`/mensajes/${c.id}`} className="flex items-center gap-4 py-4 hover:bg-soft">
                <Avatar src={c.other_avatar} name={c.other_name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-[0.14em]">{c.other_name}</p>
                  {c.product_name && <p className="truncate text-[11px] text-muted">{c.product_name}</p>}
                  <p className={`truncate text-sm ${c.unread ? "font-medium" : "text-muted"}`}>{c.last_body}</p>
                </div>
                {c.unread > 0 && <span className="bg-ink px-2 py-1 text-[11px] text-white" aria-label={`${c.unread} sin leer`}>{c.unread}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
