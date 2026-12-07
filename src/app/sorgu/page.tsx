"use client";
// ƏSAS SƏHİFƏ — sorğu / təklif mərkəzi.
//   • Yuxarıda: «Almaq istəyirəm / Satmaq istəyirəm» forması.
//   • Aşağıda panellər: Canlı sorğular · Sorğularım (alıcı paneli) ·
//     Gələn sorğular (satıcı paneli) · Alış pəncərəsi (mağaza müştəridən mal alır).
// Məhsullar səhifəsi (/elanlar) qalır, amma əsas səhifə budur.
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useLive } from "@/lib/live";
import { API } from "@/lib/api";
import { AZ_CITIES } from "@/lib/cities";
import { CATEGORIES } from "@/lib/categories";
import TenderComposer from "@/components/tender/TenderComposer";
import TenderCard from "@/components/tender/TenderCard";
import type { TenderCardData } from "@/lib/tender";

type Tab = "feed" | "my" | "incoming" | "buy";
const TABS: { id: Tab; label: string; icon: string; auth?: boolean }[] = [
  { id: "feed", label: "Canlı sorğular", icon: "⚡" },
  { id: "my", label: "Sorğularım", icon: "🧾", auth: true },
  { id: "incoming", label: "Gələn sorğular", icon: "📥", auth: true },
  { id: "buy", label: "Alış pəncərəsi", icon: "🏪", auth: true },
];
const BUY_CATS = CATEGORIES.map((c) => c.name).filter((n) => !["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"].includes(n));

function Hub() {
  const { isLoggedIn, token, authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab = (TABS.find((t) => t.id === sp.get("tab"))?.id || "feed") as Tab;
  const setTab = (t: Tab) => router.replace(t === "feed" ? "/sorgu" : `/sorgu?tab=${t}`, { scroll: false });

  const [rows, setRows] = useState<TenderCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<"" | "BUY" | "SELL">("");
  const [city, setCity] = useState("");
  const [unread, setUnread] = useState(0);
  const [buyCats, setBuyCats] = useState<string[]>([]);
  const [savingCats, setSavingCats] = useState(false);

  const load = useCallback(async () => {
    if (tab !== "feed" && !token) { setRows([]); setLoading(false); return; }
    try {
      const h: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const qs = new URLSearchParams();
      let url = `${API}/tenders/feed`;
      if (tab === "feed") { if (kind) qs.set("kind", kind); if (city) qs.set("city", city); }
      else if (tab === "my") url = `${API}/tenders/my`;
      else if (tab === "incoming") url = `${API}/tenders/incoming`;
      else { url = `${API}/tenders/feed`; qs.set("kind", "SELL"); }
      const r = await fetch(`${url}${qs.toString() ? `?${qs}` : ""}`, { headers: h }).then((x) => x.json());
      setRows(r.tenders || []);
      if (tab === "incoming") setUnread(0);
    } catch { /* şəbəkə xətası — köhnə siyahı qalır */ } finally { setLoading(false); }
  }, [tab, token, kind, city]);

  useEffect(() => { if (!authLoading) { setLoading(true); load(); } }, [load, authLoading]);
  // Canlı: yeni sorğu / təklif bildirişi gələndə və hər 20 saniyədən bir yenilə.
  useLive(["notification"], load);
  useEffect(() => { const id = setInterval(load, 20000); return () => clearInterval(id); }, [load]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/tenders/unread-count`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setUnread(r.count || 0)).catch(() => {});
    fetch(`${API}/tenders/buy-settings`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setBuyCats(r.categories || [])).catch(() => {});
  }, [token]);

  const toggleCat = async (c: string) => {
    if (!token) return;
    const next = buyCats.includes(c) ? buyCats.filter((x) => x !== c) : [...buyCats, c];
    setBuyCats(next); setSavingCats(true);
    try {
      const r = await fetch(`${API}/tenders/buy-settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ categories: next }) }).then((x) => x.json());
      if (!r.success) toast(r.message || "Xəta", "error");
    } catch { toast("Xəta baş verdi", "error"); } finally { setSavingCats(false); }
  };

  const steps = [
    { n: "1", t: "Sorğunu yazın", d: "Nə almaq (və ya satmaq) istədiyinizi, şəhəri və müddəti seçin." },
    { n: "2", t: "Təkliflər yarışır", d: "Satıcılar qiymət verir və bir-birinin qiymətini görür — qiymət aşağı düşür." },
    { n: "3", t: "Ən yaxşı qiymət qazanır", d: "Vaxt bitəndə qalib avtomatik seçilir və alış başlayır. Nömrələr gizli qalır." },
  ];
  const needLogin = TABS.find((t) => t.id === tab)?.auth && !isLoggedIn && !authLoading;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 -left-32 w-[30rem] h-[30rem] rounded-full bg-gradient-to-br from-[var(--brand-from)]/25 to-indigo-500/10 blur-3xl" />
        <div className="absolute top-20 -right-32 w-[26rem] h-[26rem] rounded-full bg-gradient-to-br from-violet-500/20 to-sky-400/10 blur-3xl" />
      </div>

      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-6 sm:pt-10 pb-16">
        {/* ── HERO ── */}
        <div className="grid lg:grid-cols-[.9fr_1.1fr] gap-6 lg:gap-10 items-start">
          <div className="pt-1 lg:pt-6 text-center lg:text-left">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--brand-soft)] border border-card-border text-[12px] font-semibold">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70 animate-ping" /><span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" /></span>
              Canlı qiymət yarışı
            </span>
            <h1 className="mt-4 text-[2rem] leading-[1.1] sm:text-5xl font-extrabold tracking-tight">
              Siz yazın, <span className="bg-gradient-to-r from-[var(--brand-from)] via-indigo-500 to-[var(--brand-to)] bg-clip-text text-transparent">mağazalar yarışsın</span>
            </h1>
            <p className="mt-3 text-muted text-[15px] sm:text-lg leading-relaxed max-w-md mx-auto lg:mx-0">
              Almaq istədiyiniz məhsulu yazın — şəhərinizdəki satıcılar qiymət təklif etsin. Ən ucuz təklif qazanır.
            </p>
            <div className="mt-6 hidden lg:grid gap-3">
              {steps.map((s) => (
                <div key={s.n} className="flex items-start gap-3">
                  <span className="shrink-0 w-8 h-8 rounded-xl flex items-center justify-center text-white text-sm font-extrabold bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]">{s.n}</span>
                  <div><p className="font-bold text-sm">{s.t}</p><p className="text-xs text-muted leading-relaxed">{s.d}</p></div>
                </div>
              ))}
            </div>
            <Link href="/elanlar" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-to)] hover:opacity-80">
              🛍️ Hazır məhsullara bax →
            </Link>
          </div>
          <TenderComposer onCreated={load} />
        </div>

        {/* ── PANELLƏR ── */}
        <div className="mt-10 flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`relative shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl text-sm font-bold border transition ${tab === t.id ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] shadow-lg shadow-[var(--brand-to)]/25" : "border-card-border bg-card text-foreground/80 hover:border-[var(--brand-from)]"}`}>
              <span>{t.icon}</span>{t.label}
              {t.id === "incoming" && unread > 0 && <span className="ml-1 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[11px] flex items-center justify-center">{unread}</span>}
            </button>
          ))}
        </div>

        {tab === "feed" && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {([["", "Hamısı"], ["BUY", "Alış sorğuları"], ["SELL", "Satılanlar"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${kind === k ? "bg-foreground text-background border-transparent" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>{l}</button>
            ))}
            <select value={city} onChange={(e) => setCity(e.target.value)} className="ml-auto px-3 py-1.5 rounded-full text-xs font-semibold bg-card border border-card-border outline-none">
              <option value="">Bütün şəhərlər</option>
              {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}

        {tab === "buy" && isLoggedIn && (
          <div className="mt-4 rounded-2xl border border-card-border bg-card p-4 sm:p-5">
            <p className="font-bold">Alış pəncərəsi — müştərilərdən mal alıram</p>
            <p className="text-xs text-muted mt-1">Seçdiyiniz kateqoriyalarda kimsə malını satışa çıxaranda sizə bildiriş gələcək və qiymət təklif edə biləcəksiniz. {savingCats ? "Yadda saxlanılır…" : buyCats.length ? `${buyCats.length} kateqoriya aktivdir.` : "Hazırda deaktivdir."}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {BUY_CATS.map((c) => {
                const on = buyCats.includes(c);
                return (
                  <button key={c} onClick={() => toggleCat(c)} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${on ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "border-card-border bg-input-bg hover:border-[var(--brand-from)]"}`}>
                    {on ? "✓ " : ""}{c}
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-xs font-bold text-muted uppercase tracking-wide">Hazırda satılanlar</p>
          </div>
        )}

        <div className="mt-4">
          {needLogin ? (
            <div className="rounded-2xl border border-card-border bg-card p-8 text-center">
              <p className="font-semibold">Bu bölmə üçün hesabınıza daxil olun</p>
              <Link href="/" className="inline-block mt-3 px-5 py-2.5 rounded-xl text-white text-sm font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Daxil ol</Link>
            </div>
          ) : loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-44 rounded-2xl bg-card border border-card-border animate-pulse" />)}
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-card-border bg-card/60 p-10 text-center">
              <p className="text-3xl mb-2">{tab === "my" ? "🧾" : tab === "incoming" ? "📥" : "⚡"}</p>
              <p className="font-semibold">{tab === "my" ? "Hələ sorğunuz yoxdur" : tab === "incoming" ? "Sizə gələn sorğu yoxdur" : tab === "buy" ? "Hazırda satılan mal yoxdur" : "Hazırda açıq sorğu yoxdur"}</p>
              <p className="text-sm text-muted mt-1">{tab === "incoming" ? "Şəhərinizdə fəaliyyət sahənizə uyğun sorğu açılanda burada görünəcək." : "Yuxarıdakı formadan ilk sorğunu siz göndərin."}</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {rows.map((t) => <TenderCard key={t.id} t={t} onDone={load} />)}
            </div>
          )}
        </div>

        {/* Telefonda «necə işləyir» */}
        <div className="mt-10 grid sm:grid-cols-3 gap-3 lg:hidden">
          {steps.map((s) => (
            <div key={s.n} className="rounded-2xl border border-card-border bg-card p-4">
              <span className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-sm font-extrabold bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]">{s.n}</span>
              <p className="mt-2 font-bold text-sm">{s.t}</p><p className="text-xs text-muted leading-relaxed">{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function SorguPage() {
  return <Suspense fallback={null}><Hub /></Suspense>;
}
