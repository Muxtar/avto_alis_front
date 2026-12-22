"use client";
// STATUS — çatın dördüncü bölməsi: 24 saatlıq paylaşım (mətn, şəkil və ya video).
// Yalnız yazışdığınız şəxslər görür; server nömrə qaytarmır.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { API, imgUrl } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import Avatar from "@/components/Avatar";

type Item = { id: number; type: "TEXT" | "IMAGE" | "VIDEO"; text: string | null; bg: string | null; mediaUrl: string | null; createdAt: string; expiresAt: string; seen?: boolean; viewCount?: number };
type Person = { id: number; name: string | null; avatar: string | null };
type Group = { user: Person; items: Item[]; unseen: number };
type Viewer = { user: Person; at: string };

const BGS = ["#4348f8", "#059669", "#d97706", "#db2777", "#0f172a", "#7c3aed"];
const MAX_TEXT = 500;
const SLIDE_MS = 5000;

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "indicə";
  if (m < 60) return `${m} dəq əvvəl`;
  return `${Math.floor(m / 60)} saat əvvəl`;
};

function Overlay({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setReady(true), 0); return () => clearTimeout(id); }, []);
  if (!ready) return null;
  return createPortal(children, document.body);
}

export default function StatusPanel({ onMessage, onUnseen }: {
  /** «Cavab yaz» — həmin şəxslə söhbəti açır. */
  onMessage: (u: Person) => void;
  /** Baxılmamış statusu olan şəxslərin sayı (bölmə nişanı üçün). */
  onUnseen?: (n: number) => void;
}) {
  const { token, user } = useAuth();
  const { toast } = useToast();
  const [mine, setMine] = useState<Item[]>([]);
  const [feed, setFeed] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [compose, setCompose] = useState(false);
  const [view, setView] = useState<{ group: Group; own: boolean; idx: number } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const r = await fetch(`${API}/statuses`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
    if (r?.success) {
      setMine(r.mine || []);
      setFeed(r.feed || []);
      onUnseen?.(Number(r.unseen) || 0);
    }
    setLoading(false);
  }, [token, onUnseen]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 60000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [load]);

  const me: Person = { id: (user as { id?: number } | null)?.id || 0, name: user?.name || "Mən", avatar: (user as { avatar?: string | null } | null)?.avatar || null };
  const ring = (unseen: boolean) => `p-[2.5px] rounded-full ${unseen ? "bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]" : "bg-card-border"}`;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      {/* Mənim statusum */}
      <div className="flex items-center gap-3 px-3 py-3 border-b border-card-border/40">
        <button type="button" onClick={() => (mine.length ? setView({ group: { user: me, items: mine, unseen: 0 }, own: true, idx: 0 }) : setCompose(true))}
          className="flex items-center gap-3 flex-1 min-w-0 text-left">
          <span className={`relative shrink-0 ${mine.length ? ring(true) : ""}`}>
            <span className="block rounded-full bg-card p-[2px]"><Avatar name={me.name} src={me.avatar} className="w-11 h-11" rounded="rounded-full" /></span>
          </span>
          <span className="min-w-0">
            <span className="block font-semibold text-sm">Mənim statusum</span>
            <span className="block text-xs text-muted truncate">
              {mine.length ? `${mine.length} paylaşım · ${ago(mine[mine.length - 1].createdAt)}` : "24 saatlıq paylaşım əlavə edin"}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => setCompose(true)} title="Yeni status"
          className="shrink-0 w-9 h-9 rounded-full text-white cta-gradient flex items-center justify-center hover:brightness-110 active:scale-95 transition">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>

      <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted">Son yeniləmələr</p>
      {loading ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-[var(--brand-to)] border-t-transparent rounded-full animate-spin" /></div>
      ) : feed.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted leading-snug">Hələ status yoxdur. Yazışdığınız şəxslər status paylaşanda burada görünəcək.</p>
      ) : feed.map((g) => (
        <button key={g.user.id} type="button" onClick={() => setView({ group: g, own: false, idx: Math.max(0, g.items.findIndex((i) => !i.seen)) })}
          className="w-full flex items-center gap-3 px-3 py-2.5 border-b border-card-border/30 hover:bg-input-bg/50 text-left transition-colors">
          <span className={`shrink-0 ${ring(g.unseen > 0)}`}>
            <span className="block rounded-full bg-card p-[2px]"><Avatar name={g.user.name} src={g.user.avatar} className="w-11 h-11" rounded="rounded-full" /></span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block text-sm truncate ${g.unseen > 0 ? "font-bold" : "font-medium"}`}>{g.user.name || "İstifadəçi"}</span>
            <span className="block text-xs text-muted">{ago(g.items[g.items.length - 1].createdAt)}</span>
          </span>
          {g.unseen > 0 && <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--brand-to)] text-white text-[10.5px] font-bold flex items-center justify-center">{g.unseen}</span>}
        </button>
      ))}
      <p className="px-4 py-3 text-[11px] text-muted leading-snug">Statusunuzu yalnız yazışdığınız şəxslər görür. 24 saatdan sonra özü silinir.</p>

      {compose && <Composer token={token} onClose={() => setCompose(false)} onDone={() => { setCompose(false); load(); toast("Status paylaşıldı", "success"); }} />}
      {view && (
        <StatusViewer key={`${view.group.user.id}:${view.own}`} token={token} group={view.group} own={view.own} start={view.idx}
          onClose={() => { setView(null); load(); }}
          onReply={() => { const u = view.group.user; setView(null); onMessage(u); }}
          onDeleted={() => { setView(null); load(); toast("Status silindi", "success"); }} />
      )}
    </div>
  );
}

function Composer({ token, onClose, onDone }: { token: string | null; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [bg, setBg] = useState(BGS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (f: File | null) => {
    if (f && !/^(image|video)\//.test(f.type)) { toast("Yalnız şəkil və ya video əlavə etmək olar", "error"); return; }
    if (f && f.size > 30 * 1024 * 1024) { toast("Fayl 30 MB-dan böyük olmamalıdır", "error"); return; }
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : "");
  };

  const submit = async () => {
    if (busy || !token) return;
    if (!file && !text.trim()) { toast("Mətn yazın və ya şəkil əlavə edin", "error"); return; }
    const fd = new FormData();
    fd.set("text", text.trim());
    fd.set("bg", bg);
    if (file) fd.set("media", file);
    setBusy(true);
    const r = await fetch(`${API}/statuses`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }).then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (!r?.success) { toast(r?.message || "Status paylaşılmadı", "error"); return; }
    onDone();
  };

  return (
    <Overlay>
      <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4" onClick={onClose}>
        <div className="tx w-full sm:max-w-md bg-card text-foreground rounded-t-3xl sm:rounded-3xl border border-card-border shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between px-4 h-14 border-b border-card-border">
            <p className="font-bold">Yeni status</p>
            <button type="button" onClick={onClose} aria-label="Bağla" className="w-9 h-9 rounded-full text-muted hover:bg-input-bg flex items-center justify-center">✕</button>
          </div>
          <div className="p-4 space-y-3">
            {/* Önizləmə */}
            <div className="relative h-56 rounded-2xl overflow-hidden flex items-center justify-center" style={{ background: file ? "#000" : bg }}>
              {file && preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                file.type.startsWith("video/") ? <video src={preview} className="max-h-full max-w-full" muted controls /> : <img src={preview} alt="" className="max-h-full max-w-full object-contain" />
              ) : (
                <p className="px-5 text-center text-white text-lg font-semibold whitespace-pre-wrap break-words">{text.trim() || "Mətniniz burada görünəcək"}</p>
              )}
              {file && <button type="button" onClick={() => pick(null)} className="absolute top-2 right-2 h-8 px-3 rounded-full bg-black/60 text-white text-xs font-bold">Faylı sil</button>}
            </div>
            <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, MAX_TEXT))} rows={2} aria-label="Status mətni"
              placeholder={file ? "Şəklin altına yazı (istəyə bağlı)" : "Nə paylaşmaq istəyirsiniz?"}
              className="w-full px-3 py-2.5 bg-input-bg border border-input-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-from)]/40 resize-none" />
            <div className="flex items-center gap-2">
              {!file && BGS.map((c) => (
                <button key={c} type="button" onClick={() => setBg(c)} aria-label="Fon rəngi" aria-pressed={bg === c}
                  className={`w-7 h-7 rounded-full transition ${bg === c ? "ring-2 ring-offset-2 ring-offset-card ring-[var(--brand-to)]" : ""}`} style={{ background: c }} />
              ))}
              <span className="flex-1" />
              <span className="text-xs text-muted tabular-nums">{text.length}/{MAX_TEXT}</span>
            </div>
            <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0] || null); e.target.value = ""; }} />
            <div className="flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="h-11 px-4 border border-card-border bg-card text-sm font-bold hover:bg-input-bg">
                {file ? "Başqa fayl" : "Şəkil / video"}
              </button>
              <button type="button" onClick={submit} disabled={busy} className="flex-1 h-11 brand-gradient text-white text-sm font-bold disabled:opacity-60">
                {busy ? "Paylaşılır…" : "Paylaş"}
              </button>
            </div>
            <p className="text-[11px] text-muted">Yalnız yazışdığınız şəxslər görəcək · 24 saatdan sonra silinir.</p>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

function StatusViewer({ token, group, own, start, onClose, onReply, onDeleted }: {
  token: string | null; group: Group; own: boolean; start: number;
  onClose: () => void; onReply: () => void; onDeleted: () => void;
}) {
  const [idx, setIdx] = useState(Math.min(start, group.items.length - 1));
  const [viewers, setViewers] = useState<Viewer[] | null>(null);   // null = siyahı bağlıdır
  const item = group.items[idx];
  const paused = viewers !== null;

  // onClose hər render-də yeni funksiyadır — ref-də saxlanır ki, 5 saniyəlik taymer sıfırlanmasın.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const total = group.items.length;
  const next = useCallback(() => {
    if (idx + 1 < total) setIdx(idx + 1); else closeRef.current();
  }, [idx, total]);

  // Baxıldı qeydi (öz statusum üçün yox).
  useEffect(() => {
    if (own || !token || !item) return;
    fetch(`${API}/statuses/${item.id}/view`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }, [own, token, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mətn və şəkil 5 saniyə görünür; video bitəndə növbətiyə keçir.
  useEffect(() => {
    if (!item || item.type === "VIDEO" || paused) return;
    const id = setTimeout(next, SLIDE_MS);
    return () => clearTimeout(id);
  }, [item?.id, item?.type, paused, next]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next]);

  const openViewers = async () => {
    setViewers([]);
    const r = await fetch(`${API}/statuses/${item.id}/views`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
    if (r?.success) setViewers(r.views || []);
  };
  const remove = async () => {
    if (!confirm("Bu status silinsin?")) return;
    const r = await fetch(`${API}/statuses/${item.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
    if (r?.success) onDeleted();
  };

  if (!item) return null;
  return (
    <Overlay>
      <div className="fixed inset-0 z-[90] bg-black flex items-center justify-center" role="dialog" aria-label="Status">
        <div className="relative w-full h-full sm:max-w-md sm:h-[min(92vh,820px)] sm:rounded-3xl overflow-hidden flex flex-col" style={{ background: item.type === "TEXT" ? (item.bg || BGS[0]) : "#000" }}>
          {/* İrəliləmə zolaqları */}
          <div className="absolute top-0 inset-x-0 z-10 p-2.5 pt-3 bg-gradient-to-b from-black/55 to-transparent text-white">
            <div className="flex gap-1">
              {group.items.map((it, i) => (
                <span key={it.id} className="flex-1 h-[3px] rounded-full bg-white/30 overflow-hidden">
                  <span key={i === idx ? `run${idx}${paused}` : "s"} className={`block h-full bg-white ${i < idx ? "w-full" : i > idx ? "w-0" : item.type === "VIDEO" || paused ? "w-full" : "status-run"}`} />
                </span>
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <Avatar name={group.user.name} src={group.user.avatar} className="w-9 h-9" rounded="rounded-full" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{own ? "Mənim statusum" : group.user.name || "İstifadəçi"}</p>
                <p className="text-xs opacity-80">{ago(item.createdAt)}</p>
              </div>
              {own && <button type="button" onClick={remove} title="Sil" className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" /></svg>
              </button>}
              <button type="button" onClick={onClose} aria-label="Bağla" className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-lg">✕</button>
            </div>
          </div>

          {/* Məzmun */}
          <div className="flex-1 min-h-0 flex items-center justify-center">
            {item.type === "TEXT" ? (
              <p className="px-7 text-center text-white text-2xl font-semibold leading-snug whitespace-pre-wrap break-words">{item.text}</p>
            ) : item.type === "VIDEO" ? (
              <video key={item.id} src={imgUrl(item.mediaUrl)} className="max-h-full max-w-full" autoPlay playsInline controls={false} onEnded={next} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imgUrl(item.mediaUrl)} alt="" className="max-h-full max-w-full object-contain" />
            )}
          </div>
          {/* Əvvəlki / növbəti — ekranın sol və sağ yarısı */}
          <button type="button" aria-label="Əvvəlki" onClick={() => setIdx((i) => Math.max(0, i - 1))} className="absolute left-0 top-20 bottom-24 w-1/3" />
          <button type="button" aria-label="Növbəti" onClick={next} className="absolute right-0 top-20 bottom-24 w-1/3" />

          {/* Alt hissə */}
          <div className="absolute bottom-0 inset-x-0 z-10 p-3 pt-8 bg-gradient-to-t from-black/65 to-transparent text-white">
            {item.type !== "TEXT" && item.text && <p className="mb-2.5 text-center text-sm whitespace-pre-wrap break-words">{item.text}</p>}
            {own ? (
              <button type="button" onClick={openViewers} className="mx-auto flex items-center gap-2 h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-sm font-bold">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                {item.viewCount || 0} nəfər baxıb
              </button>
            ) : (
              <button type="button" onClick={onReply} className="mx-auto flex items-center h-10 px-5 rounded-full bg-white text-slate-900 text-sm font-bold">Cavab yaz</button>
            )}
          </div>

          {/* Baxanlar */}
          {viewers !== null && (
            <div className="absolute inset-x-0 bottom-0 z-20 max-h-[60%] bg-card text-foreground rounded-t-3xl flex flex-col">
              <div className="flex items-center justify-between px-4 h-12 border-b border-card-border shrink-0">
                <p className="font-bold text-sm">Baxanlar · {viewers.length}</p>
                <button type="button" onClick={() => setViewers(null)} aria-label="Bağla" className="w-8 h-8 rounded-full text-muted hover:bg-input-bg">✕</button>
              </div>
              <div className="overflow-y-auto">
                {viewers.length === 0 ? <p className="px-4 py-5 text-sm text-muted">Hələ heç kim baxmayıb.</p> : viewers.map((v) => (
                  <div key={v.user.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-card-border/40">
                    <Avatar name={v.user.name} src={v.user.avatar} className="w-9 h-9" rounded="rounded-full" />
                    <p className="flex-1 min-w-0 text-sm font-medium truncate">{v.user.name || "İstifadəçi"}</p>
                    <span className="text-xs text-muted">{ago(v.at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
