"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { Ico } from "@/components/ChatIcons";

// Mesajlaşmada şəxsi kontakt kitabçası — saytın yeni dili (brend zolaq, çiplər, seq. tablar).
// İstifadəçi istədiyi nömrəni əlavə edir. Nömrə platformada qeydiyyatlıdırsa
// profil linki + birbaşa mesaj; deyilsə — yazılanlar qeydiyyata qədər gözləyir.
type Filter = "ALL" | "ON" | "OFF";

const initials = (n: string) => n.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default function ContactsPanel({ onMessage, onPending }: {
  onMessage?: (user: { id: number; name: string; avatar?: string | null }) => void;
  /** Qeydiyyatsız nömrəyə yaz — mesajlar qeydiyyata qədər gözləyir. */
  onPending?: (c: { name: string; phone: string }) => void;
}) {
  const { token } = useAuth();
  const { toast } = useToast();
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  const headers: any = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const load = useCallback(() => {
    fetch(`${API}/me/contacts`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.success) setContacts(d.contacts || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line
  }, [token]);

  useEffect(() => { if (token) load(); }, [token, load]);

  const addContact = async () => {
    if (!name.trim()) { toast("Ad yazın", "error"); return; }
    if (phone.replace(/\D/g, "").length < 7) { toast("Düzgün nömrə yazın", "error"); return; }
    setBusy(true);
    try {
      const r = await fetch(`${API}/me/contacts`, { method: "POST", headers, body: JSON.stringify({ name, phone }) }).then((x) => x.json());
      if (r.success) { toast(r.contact?.user ? "Kontakt əlavə olundu — platformadadır ✓" : "Kontakt əlavə olundu ✓", "success"); setName(""); setPhone(""); setShowAdd(false); load(); }
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  const saveName = async (c: any) => {
    const n = editName.trim();
    if (!n || n === c.name) { setEditId(null); return; }
    const r = await fetch(`${API}/me/contacts/${c.id}`, { method: "PUT", headers, body: JSON.stringify({ name: n }) }).then((x) => x.json()).catch(() => null);
    if (r?.success) { setContacts((p) => p.map((x) => (x.id === c.id ? { ...x, name: n } : x))); setEditId(null); }
    else toast(r?.message || "Xəta", "error");
  };

  const removeContact = async (id: number) => {
    if (!confirm("Kontaktı silmək istədiyinizə əminsiniz?")) return;
    try {
      const r = await fetch(`${API}/me/contacts/${id}`, { method: "DELETE", headers }).then((x) => x.json());
      if (r.success) { setContacts((p) => p.filter((c) => c.id !== id)); }
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta baş verdi", "error"); }
  };

  const onCount = contacts.filter((c) => c.user).length;
  const offCount = contacts.length - onCount;

  // Axtarış + süzgəc + əlifba qrupları (A, B, Ç…).
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qd = q.replace(/\D/g, "");
    const list = contacts
      .filter((c) => filter === "ALL" || (filter === "ON" ? !!c.user : !c.user))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (qd && c.phone.replace(/\D/g, "").includes(qd)))
      .sort((a, b) => a.name.localeCompare(b.name, "az"));
    const map = new Map<string, any[]>();
    for (const c of list) {
      const L = (c.name.trim()[0] || "#").toLocaleUpperCase("az");
      const key = /\p{L}/u.test(L) ? L : "#";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    return [...map.entries()];
  }, [contacts, search, filter]);
  const shown = groups.reduce((n, [, l]) => n + l.length, 0);

  return (
    <div className="modern-page flex flex-col h-full">
      {/* ── Başlıq zolağı ── */}
      <div className="p-3 pb-2 space-y-2.5 border-b border-card-border">
        <div className="brand-band rounded-2xl px-4 py-3 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-white/15 ring-1 ring-white/25 flex items-center justify-center shrink-0">
            <Ico.Users className="w-5 h-5" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="brand-band-kicker">tradixai · kontaktlar</p>
            <p className="text-[15px] font-bold leading-tight">{contacts.length} kontakt</p>
            <p className="text-[11px] opacity-85">{onCount} platformada · {offCount} qeydiyyatsız</p>
          </div>
          <button onClick={() => setShowAdd((v) => !v)} aria-expanded={showAdd}
            className="shrink-0 h-9 px-3 bg-white text-[var(--brand-to)] text-xs font-bold flex items-center gap-1 shadow-md hover:brightness-95">
            {showAdd ? <Ico.Close className="w-4 h-4" /> : <Ico.Plus className="w-4 h-4" />}{showAdd ? "Bağla" : "Yeni"}
          </button>
        </div>

        {/* Əlavə formu */}
        {showAdd && (
          <div className="rounded-2xl border border-card-border bg-input-bg/40 p-3 space-y-2">
            <label className="block">
              <span className="id-field-label">Ad</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="məs. Orxan usta" autoFocus
                className="mt-1 w-full px-3 py-2.5 bg-card border border-input-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/30" />
            </label>
            <label className="block">
              <span className="id-field-label">Nömrə</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+994 50 123 45 67" type="tel" inputMode="tel"
                onKeyDown={(e) => e.key === "Enter" && addContact()}
                className="mt-1 w-full px-3 py-2.5 bg-card border border-input-border rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/30" />
            </label>
            <button onClick={addContact} disabled={busy}
              className="w-full py-2.5 text-white text-sm font-semibold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] disabled:opacity-50">
              {busy ? "…" : "Kontakt əlavə et"}
            </button>
            <p className="text-[10.5px] text-muted leading-snug">Nömrə platformada olmasa belə ona yaza, Rəy istəyə bilərsiniz — qeydiyyatdan keçəndə hamısı ona çatacaq.</p>
          </div>
        )}

        {/* Axtarış */}
        <div className="relative">
          <Ico.Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ad və ya nömrə axtar…"
            className="w-full pl-9 pr-8 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/30" />
          {search && (
            <button onClick={() => setSearch("")} aria-label="Təmizlə" className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-card text-muted flex items-center justify-center">
              <Ico.Close className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Süzgəc */}
        <div className="seg-tabs" role="tablist" aria-label="Kontakt süzgəci">
          {([["ALL", "Hamısı", contacts.length], ["ON", "Platformada", onCount], ["OFF", "Qeydiyyatsız", offCount]] as [Filter, string, number][]).map(([k, label, n]) => (
            <button key={k} onClick={() => setFilter(k)} role="tab" aria-selected={filter === k} className={`seg-tab ${filter === k ? "is-active" : ""}`}>
              {label}<span className={`ml-1 text-[10px] ${filter === k ? "opacity-80" : "text-muted"}`}>{n}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Siyahı ── */}
      <div className="flex-1 overflow-y-auto pb-20">
        {loading ? (
          <div className="p-6 text-center"><div className="w-6 h-6 border-2 border-[var(--brand-to)] border-t-transparent rounded-full animate-spin mx-auto" /></div>
        ) : shown === 0 ? (
          <div className="px-6 py-10 text-center">
            <span className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-to)] flex items-center justify-center"><Ico.Users className="w-7 h-7" /></span>
            <p className="text-sm font-semibold">{contacts.length === 0 ? "Hələ kontakt yoxdur" : "Uyğun kontakt tapılmadı"}</p>
            <p className="text-xs text-muted mt-1">{contacts.length === 0 ? "«Yeni» düyməsi ilə nömrə əlavə edin." : "Axtarışı və ya süzgəci dəyişin."}</p>
          </div>
        ) : (
          groups.map(([letter, list]) => (
            <div key={letter}>
              <p className="sticky top-0 z-[1] px-4 py-1 text-[10px] font-bold tracking-[.14em] text-[var(--brand-to)] bg-card/95 backdrop-blur border-b border-card-border/50">{letter}</p>
              {list.map((c) => (
                <div key={c.id} className="group px-3 py-2.5 border-b border-card-border/40 hover:bg-[var(--brand-soft)]/60 transition-colors">
                  <div className="flex items-center gap-3">
                    {/* Avatar — qeydiyyatlıdırsa şəkli/brend, yoxsa boz baş hərflər */}
                    <span className="relative shrink-0">
                      {c.user?.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imgUrl(c.user.avatar)} alt={c.name} className="w-11 h-11 rounded-2xl object-cover" />
                      ) : (
                        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center text-white font-bold text-sm ${c.user ? "bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]" : "bg-gradient-to-br from-slate-400 to-slate-500"}`}>
                          {initials(c.name)}
                        </span>
                      )}
                      {c.user && <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 ring-2 ring-card text-white text-[9px] flex items-center justify-center" title="Platformada">✓</span>}
                    </span>

                    <div className="flex-1 min-w-0">
                      {editId === c.id ? (
                        <input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus
                          onKeyDown={(e) => { if (e.key === "Enter") saveName(c); if (e.key === "Escape") setEditId(null); }}
                          onBlur={() => saveName(c)}
                          className="w-full px-2 py-1 bg-card border border-[var(--brand-to)]/40 rounded-lg text-sm font-semibold focus:outline-none" />
                      ) : (
                        <p className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold truncate">{c.name}</span>
                          {!c.user && <span className="shrink-0 px-1.5 py-px rounded-md bg-amber-500/15 text-amber-700 text-[9.5px] font-bold" title="Qeydiyyatsız — yazdıqlarınız qoşulanda çatacaq">⏳</span>}
                        </p>
                      )}
                      <p className="text-[11.5px] text-muted truncate font-mono">{c.phone || "nömrə gizlidir"}</p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {c.user ? (
                        <>
                          {onMessage && (
                            <button onClick={() => onMessage(c.user)} title="Mesaj yaz"
                              className="w-9 h-9 bg-[var(--brand-soft)] text-[var(--brand-to)] flex items-center justify-center hover:bg-gradient-to-br hover:from-[var(--brand-from)] hover:to-[var(--brand-to)] hover:text-white transition-colors">
                              <Ico.Chat className="w-[18px] h-[18px]" />
                            </button>
                          )}
                          <Link href={`/seller/${c.user.id}`} title="Profilə bax"
                            className="w-9 h-9 rounded-xl bg-input-bg text-muted flex items-center justify-center hover:text-[var(--brand-to)]">
                            <Ico.User className="w-[18px] h-[18px]" />
                          </Link>
                        </>
                      ) : (
                        <>
                          {onPending && (
                            <button onClick={() => onPending({ name: c.name, phone: c.phone })} title="Mesaj yaz / Rəy istə — qeydiyyatdan keçəndə çatacaq"
                              className="w-9 h-9 bg-[var(--brand-soft)] text-[var(--brand-to)] flex items-center justify-center hover:bg-gradient-to-br hover:from-[var(--brand-from)] hover:to-[var(--brand-to)] hover:text-white transition-colors">
                              <Ico.Chat className="w-[18px] h-[18px]" />
                            </button>
                          )}
                          <a href={`tel:${c.phone.replace(/\s/g, "")}`} title="Zəng et"
                            className="w-9 h-9 rounded-xl bg-input-bg text-muted flex items-center justify-center hover:text-[var(--brand-to)]">
                            <Ico.Phone className="w-[17px] h-[17px]" />
                          </a>
                        </>
                      )}
                      {/* Redaktə / sil — masaüstündə üzərinə gələndə görünür */}
                      <button onClick={() => { setEditId(c.id); setEditName(c.name); }} title="Adı dəyiş"
                        className="w-7 h-9 text-muted hover:text-[var(--brand-to)] flex items-center justify-center sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16.86 4.49l2.65 2.65M4 20l4.24-.94L19.5 7.8a1.87 1.87 0 00-2.65-2.65L5.6 16.4 4 20z" /></svg>
                      </button>
                      <button onClick={() => removeContact(c.id)} title="Sil"
                        className="w-7 h-9 text-muted hover:text-red-500 flex items-center justify-center sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <Ico.Trash className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
