"use client";
// Sorğunun içində qısa yazışma: cavab verən tərəflə səhifədən çıxmadan danışmaq üçün.
// Eyni mesajlar «Mesajlar» səhifəsində (iş söhbətləri) də görünür — ayrı çat sistemi deyil.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { API } from "@/lib/api";
import { getSocket } from "@/lib/callSocket";

interface Msg { id: number; senderId: number; receiverId: number | null; content: string; type?: string; createdAt: string; deletedAt?: string | null; }

export default function MiniChat({ partnerId, name, topic, token, onClose }: {
  partnerId: number; name: string;
  /** Sorğunun adı — ilk mesajın əvvəlinə yazılır ki, qarşı tərəf nə barədə olduğunu bilsin. */
  topic: string; token: string; onClose: () => void;
}) {
  const [rows, setRows] = useState<Msg[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API}/messages/${partnerId}?segment=BUSINESS&limit=30`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (Array.isArray(r?.messages)) setRows(r.messages);
    } catch { /* şəbəkə xətası — köhnə görünüş qalır */ }
  }, [partnerId, token]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const iv = setInterval(load, 15000);
    const s = getSocket(token);
    const on = (m: { senderId?: number; receiverId?: number | null }) => { if (m?.senderId === partnerId || m?.receiverId === partnerId) load(); };
    s.on("chat:message", on);
    return () => { clearTimeout(first); clearInterval(iv); s.off("chat:message", on); };
  }, [load, token, partnerId]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [rows]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr("");
    try {
      const content = rows && rows.length === 0 ? `«${topic}» sorğusu: ${body}` : body;
      const r = await fetch(`${API}/messages`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ receiverId: partnerId, content, segment: "BUSINESS" }) }).then((x) => x.json());
      if (r?.success === false) { setErr(r.message || "Mesaj getmədi"); return; }
      setText(""); await load();
    } catch { setErr("Mesaj getmədi"); } finally { setBusy(false); }
  };

  return (
    <div className="mt-1.5 rounded-xl border border-[var(--brand-from)]/40 bg-card">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-card-border">
        <p className="min-w-0 flex-1 text-sm font-bold truncate">{name}</p>
        <Link href={`/messages?chat=${partnerId}&seg=BUSINESS&name=${encodeURIComponent(name)}`} className="shrink-0 text-xs font-semibold text-[var(--brand-to)] hover:underline">Tam çat ↗</Link>
        <button type="button" onClick={onClose} aria-label="Bağla" className="shrink-0 h-7 w-7 rounded-full text-muted hover:bg-input-bg">✕</button>
      </div>
      <div ref={box} className="max-h-56 overflow-y-auto px-3 py-2 flex flex-col gap-1.5">
        {rows === null ? <div className="h-10 rounded-lg bg-input-bg/60 animate-pulse" />
          : rows.length === 0 ? <p className="py-3 text-center text-sm text-muted">Hələ yazışma yoxdur. Sualınızı yazın.</p>
          : rows.map((m) => {
            const mine = m.senderId !== partnerId;
            return (
              <p key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm whitespace-pre-wrap break-words ${mine ? "self-end text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "self-start bg-input-bg"}`}>
                {m.deletedAt ? "Mesaj silinib" : m.type && m.type !== "TEXT" && !m.content ? "Fayl — tam çatda baxın" : m.content}
              </p>
            );
          })}
      </div>
      <form onSubmit={send} className="flex items-center gap-2 px-2 py-2 border-t border-card-border">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} autoComplete="off" autoFocus aria-label="Mesaj" placeholder="Mesaj yazın…"
          className="h-10 flex-1 min-w-0 rounded-xl border border-card-border bg-input-bg px-3 text-sm outline-none focus:border-[var(--brand-from)]" />
        <button type="submit" disabled={busy || !text.trim()} className="h-10 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-40">Göndər</button>
      </form>
      {err && <p className="px-3 pb-2 text-xs font-semibold text-red-500">{err}</p>}
    </div>
  );
}
