"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useCart } from "@/lib/CartContext";
import { API } from "@/lib/api";

interface Msg { role: "user" | "assistant"; content: string; at?: number }
interface Pending { type: string; endpoint: string; method: string; body: any; summary: string }

// Mətndəki daxili linkləri (/marketplace/12, /object/3, /seller/5) kliklənən edir.
function renderText(text: string) {
  const parts = text.split(/(\/(?:marketplace|object|seller)\/\d+)/g);
  return parts.map((p, i) =>
    /^\/(?:marketplace|object|seller)\/\d+$/.test(p)
      ? <Link key={i} href={p} className="text-orange-500 underline underline-offset-2 hover:text-orange-400">{p}</Link>
      : <span key={i}>{p}</span>
  );
}

const EMOJIS = ["😀","😂","😊","😍","👍","🙏","👏","🔥","🎉","❤️","🤔","😎","😢","😮","✅","❌"];
const hhmm = (ts?: number) => ts ? new Date(ts).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" }) : "";

/** AI köməkçi söhbəti. `embedded` — çat pəncərəsinin içində: başlığı ChatApp verir,
 *  mesaj sahəsi və yazı sətri adi istifadəçi söhbəti ilə eyni görünüşdədir. */
export default function AIChat({ embedded = false }: { embedded?: boolean }) {
  const { token, isLoggedIn } = useAuth();
  const { toast } = useToast();
  const { refreshCart } = useCart();
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const loadedRef = useRef(false);

  // Söhbət bu brauzer sessiyasında yadda qalır — başqa söhbətə keçib qayıdanda itmir.
  useEffect(() => {
    const id = setTimeout(() => {
      try { const raw = sessionStorage.getItem("aiChat"); if (raw) setMessages(JSON.parse(raw)); } catch { /* pozulmuş qeyd */ }
      loadedRef.current = true;
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!loadedRef.current) return;
    try { sessionStorage.setItem("aiChat", JSON.stringify(messages.slice(-60))); } catch { /* yer yoxdur */ }
  }, [messages]);

  const listRef = useRef<HTMLDivElement>(null);
  // Çatın içində yalnız mesaj sahəsi sürüşür — bütün səhifə yox.
  useEffect(() => {
    if (embedded) { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }
    else endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending, busy, embedded]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    if (!isLoggedIn) { toast("Əvvəlcə daxil olun", "error"); return; }
    setPending(null);
    const next = [...messages, { role: "user" as const, content: q, at: Date.now() }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch(`${API}/ai/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })) }),
      });
      let d: any = null;
      try { d = await res.json(); } catch { /* qeyri-JSON cavab (məs. 404 HTML) */ }
      if (res.ok && d?.success) {
        setMessages((m) => [...m, { role: "assistant", content: d.reply || "...", at: Date.now() }]);
        if (d.pendingAction) setPending(d.pendingAction);
        // Təsdiqsiz icra olunan əməllər (səbət, seçilmişlər, bildiriş) —
        // header sayğacları dərhal yenilənsin, istifadəçi nəticəni görsün.
        if (Array.isArray(d.executed) && d.executed.length) {
          refreshCart();
          toast(`✓ ${d.executed[d.executed.length - 1].summary}`, "success");
        }
      } else {
        const detail = d?.message || `cavab alınmadı (HTTP ${res.status})`;
        setMessages((m) => [...m, { role: "assistant", content: `⚠️ ${detail}` }]);
      }
    } catch (e: any) {
      setMessages((m) => [...m, { role: "assistant", content: `⚠️ Şəbəkə xətası: ${e?.message || "əlaqə yoxdur"}` }]);
    } finally { setBusy(false); }
  };

  // Təsdiqlənmiş əməli MÖVCUD real endpoint ilə icra et (AI özü icra etmir).
  const confirmAction = async () => {
    if (!pending) return;
    setConfirming(true);
    try {
      const res = await fetch(`${API}${pending.endpoint}`, {
        method: pending.method || "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(pending.body),
      });
      const d = await res.json();
      if (res.ok && d.success !== false) {
        toast("İcra olundu ✓", "success");
        setMessages((m) => [...m, { role: "assistant", content: "✓ Tamamlandı.", at: Date.now() }]);
        setPending(null);
      } else {
        toast(d.message || "Alınmadı", "error");
      }
    } catch { toast("Xəta baş verdi", "error"); } finally { setConfirming(false); }
  };

  if (embedded) {
    const mine = "bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-br-md";
    const theirs = "bg-input-bg border border-input-border text-foreground rounded-bl-md";
    return (
      <>
        <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 space-y-3">
          <div className="flex justify-start">
            <div className="max-w-[75%] min-w-0"><div className={`px-3.5 py-2.5 rounded-2xl text-sm break-words ${theirs}`}>Salam! Mən tradixai AI köməkçisiyəm 👋 Məhsul tapmaq, sifarişlərinizə baxmaq və ya mesaj göndərmək üçün yazın.</div></div>
          </div>
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className="max-w-[75%] min-w-0">
                <div className={`px-3.5 py-2.5 rounded-2xl text-sm break-words whitespace-pre-wrap ${m.role === "user" ? mine : theirs}`}>
                  {m.role === "assistant" ? renderText(m.content) : m.content}
                  {m.at && <p className={`text-[10px] mt-1 ${m.role === "user" ? "text-white/50 text-right" : "text-muted"}`}>{hhmm(m.at)}</p>}
                </div>
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className={`px-4 py-3 rounded-2xl flex items-center gap-1 ${theirs}`}>
                <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" />
                <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" style={{ animationDelay: "0.15s" }} />
                <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" style={{ animationDelay: "0.3s" }} />
              </div>
            </div>
          )}
          {pending && (
            <div className="max-w-[75%] bg-input-bg border border-orange-500/40 p-4 rounded-2xl rounded-bl-md">
              <p className="text-sm font-semibold mb-1">⚠️ Təsdiq tələb olunur</p>
              <p className="text-sm text-muted mb-3">{pending.summary}</p>
              <div className="flex gap-2 flex-wrap">
                <button onClick={confirmAction} disabled={confirming} className="px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">
                  {confirming ? "İcra olunur…" : "Təsdiqlə və icra et"}
                </button>
                <button onClick={() => setPending(null)} disabled={confirming} className="px-4 py-2 bg-card border border-input-border rounded-xl text-sm">Ləğv et</button>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
        <div className="p-3 border-t border-card-border">
          <div className="flex gap-2 items-center relative min-w-0">
            <button onClick={() => setEmojiOpen((v) => !v)} title="Emoji" className="w-10 h-10 rounded-xl bg-input-bg border border-input-border flex items-center justify-center shrink-0 text-muted hover:text-orange-500 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" strokeWidth={1.8} /><path strokeLinecap="round" strokeWidth={1.8} d="M8.8 14.5a4.5 4.5 0 0 0 6.4 0M9 9.8h.01M15 9.8h.01" /></svg>
            </button>
            {emojiOpen && (<>
              <div className="fixed inset-0 z-[15]" onClick={() => setEmojiOpen(false)} />
              <div className="absolute bottom-12 left-0 bg-card border border-card-border rounded-xl p-2 z-20 shadow-lg grid grid-cols-8 gap-0.5">
                {EMOJIS.map((e) => <button key={e} onClick={() => { setInput((v) => v + e); setEmojiOpen(false); }} className="w-8 h-8 rounded-lg hover:bg-input-bg text-xl flex items-center justify-center">{e}</button>)}
              </div>
            </>)}
            <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="AI köməkçiyə mesaj"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              placeholder="Mesaj yazın…"
              className="flex-1 min-w-0 px-5 py-3 bg-input-bg border border-input-border rounded-full text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/40 placeholder-muted-foreground" />
            <button onClick={() => send(input)} disabled={busy || !input.trim()} aria-label="Göndər" className="w-11 h-11 rounded-full bg-gradient-to-r from-orange-500 to-orange-600 text-white flex items-center justify-center shrink-0 disabled:opacity-50 hover:brightness-110 active:scale-95 transition">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col min-h-[calc(100vh-64px)]">
      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center text-white text-lg shrink-0">✨</div>
        <div>
          <h1 className="text-lg sm:text-xl font-bold">AI Köməkçi</h1>
          <p className="text-xs text-muted">Təbii dildə soruş — məhsul tap, sifarişlərinə bax, mesaj göndər.</p>
        </div>
      </div>

      {/* Söhbət */}
      <div className="flex-1 space-y-3 mb-3">
        {messages.length === 0 && (
          <div className="surface p-4 text-sm text-muted">Salam! Mən tradixai AI köməkçisiyəm 👋 Sizə necə kömək edə bilərəm?</div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap break-words ${
              m.role === "user" ? "bg-orange-500 text-white rounded-br-md" : "surface rounded-bl-md"
            }`}>
              {m.role === "assistant" ? renderText(m.content) : m.content}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="surface px-4 py-3 rounded-2xl rounded-bl-md flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" />
              <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" style={{ animationDelay: "0.15s" }} />
              <span className="w-1.5 h-1.5 bg-muted rounded-full animate-bounce" style={{ animationDelay: "0.3s" }} />
            </div>
          </div>
        )}

        {/* Təsdiq kartı — AI əməli icra etmir, istifadəçi təsdiqləyir */}
        {pending && (
          <div className="surface border-orange-500/40 p-4 rounded-2xl">
            <p className="text-sm font-semibold mb-1 flex items-center gap-1.5">⚠️ Təsdiq tələb olunur</p>
            <p className="text-sm text-muted mb-3">{pending.summary}</p>
            <div className="flex gap-2">
              <button onClick={confirmAction} disabled={confirming} className="px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">
                {confirming ? "İcra olunur…" : "Təsdiqlə və icra et"}
              </button>
              <button onClick={() => setPending(null)} disabled={confirming} className="px-4 py-2 bg-input-bg border border-input-border rounded-xl text-sm">Ləğv et</button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Giriş */}
      {!isLoggedIn ? (
        <button onClick={() => router.push("/giris")} className="w-full py-3 surface rounded-xl text-sm text-muted">AI köməkçidən istifadə üçün daxil olun</button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2 sticky bottom-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Sualını yaz…"
            className="flex-1 px-4 py-3 bg-input-bg border border-input-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
          <button type="submit" disabled={busy || !input.trim()} className="px-5 py-3 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">Göndər</button>
        </form>
      )}
    </div>
  );
}
