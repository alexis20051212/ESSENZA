"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sendMessage } from "@/app/actions/chat";
import type { ChatMessage } from "@/lib/types";

export default function ChatBox({ chatId, me, initial, blocked }: { chatId: string; me: string; initial: ChatMessage[]; blocked: boolean }) {
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const last = useRef(initial.at(-1)?.id ?? 0);
  const list = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/mensajes/${chatId}?after=${last.current}`, { cache: "no-store" });
      if (!r.ok) return;
      const fresh = ((await r.json()) as { messages: ChatMessage[] }).messages;
      if (!fresh.length) return;
      last.current = Math.max(last.current, fresh[fresh.length - 1].id);
      // Dos consultas pueden cruzarse: no se repite ningún mensaje.
      setMessages((old) => [...old, ...fresh.filter((m) => !old.some((x) => x.id === m.id))].sort((a, b) => a.id - b.id));
    } catch {} // sin conexión: se reintenta solo
  }, [chatId]);

  useEffect(() => {
    const t = setInterval(() => !document.hidden && load(), 4_000);
    const seen = () => !document.hidden && load();
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [load]);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const r = await sendMessage(chatId, body).catch(() => ({ error: "No se pudo enviar. Revisa tu conexión." }));
    setError(r.error ?? "");
    if (!r.error) {
      setText("");
      await load();
    }
    setSending(false);
  }

  return (
    <>
      <ul ref={list} aria-live="polite" className="h-[50vh] space-y-3 overflow-y-auto py-5">
        {!messages.length && <li className="text-center text-sm text-muted">Escribe el primer mensaje.</li>}
        {messages.map((m) => (
          <li key={m.id} className={`flex ${m.sender_id === me ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] px-4 py-2.5 text-sm ${m.sender_id === me ? "bg-ink text-white" : "bg-soft"}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className="mt-1 text-right text-[10px] opacity-60">
                {new Date(m.created_at).toLocaleString("es-MX", {
                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City",
                })}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {blocked ? (
        <p className="border-t border-line pt-4 text-sm text-muted">Tu cuenta está suspendida: no puedes enviar mensajes.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="flex items-end gap-3 border-t border-line pt-4"
        >
          <textarea
            aria-label="Mensaje"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            rows={2}
            maxLength={1000}
            placeholder="Escribe un mensaje"
            className="field resize-none"
          />
          <button disabled={sending || !text.trim()} className="btn">Enviar</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </>
  );
}
