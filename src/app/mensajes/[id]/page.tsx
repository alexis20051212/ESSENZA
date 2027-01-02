import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isBlocked, requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/geo";
import type { Chat, ChatMessage } from "@/lib/types";
import ReportForm from "@/components/ReportForm";
import { Avatar } from "@/components/ui";
import ChatBox from "./ChatBox";

export const metadata: Metadata = { title: "Chat", robots: { index: false } };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, profile } = await requireUser();
  if (!isUuid(id)) notFound();
  const [{ data: chats }, { data: messages }] = await Promise.all([
    supabase.rpc("my_chats"),
    supabase.from("messages").select("id, sender_id, body, created_at").eq("conversation_id", id).order("id", { ascending: false }).limit(100),
  ]);
  const chat = ((chats ?? []) as Chat[]).find((c) => c.id === id);
  if (!chat) notFound();
  if (chat.unread) await supabase.rpc("mark_chat_read", { p_conversation_id: id });

  return (
    <div className="mx-auto max-w-2xl pt-8">
      <Link href="/mensajes" className="btn-link">← Mensajes</Link>
      <div className="mt-6 flex items-center gap-4 border-b border-line pb-5">
        <Avatar src={chat.other_avatar} name={chat.other_name} size={48} />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm uppercase tracking-[0.14em]">{chat.other_name}</h1>
          {chat.product_id && chat.product_name && (
            <Link href={`/perfume/${chat.product_id}`} className="block truncate text-xs text-muted hover:underline">{chat.product_name}</Link>
          )}
        </div>
      </div>
      <ChatBox key={id} chatId={id} me={user.id} initial={((messages ?? []) as ChatMessage[]).reverse()} blocked={isBlocked(profile)} />
      <p className="mt-4 text-xs text-muted">
        Por tu seguridad, paga solo dentro de ESSENZA y no compartas contraseñas, códigos ni datos de tu tarjeta.
      </p>
      <div className="mt-3">
        <ReportForm
          reportedUserId={chat.other_id}
          reasons={chat.i_am_seller ? ["problema_comprador", "otro"] : ["problema_vendedor", "otro"]}
          label="Reportar esta conversación"
        />
      </div>
    </div>
  );
}
