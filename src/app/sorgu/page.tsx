"use client";
// SORĞU / TƏKLİF mərkəzi (hələlik test ünvanı; sonda əsas səhifə olacaq).
//   • Yuxarıda: sorğu forması (Almaq / Satmaq) — ekranın tam enində.
//   • Aşağıda İKİ pəncərə, bir-birinə keçidlə:
//       GƏLƏN SORĞULAR — başqalarının sorğuları (mən təklif verirəm)
//       GEDƏN SORĞULAR — mənim göndərdiklərim (mənə təklif verirlər)
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useLive } from "@/lib/live";
import { API } from "@/lib/api";
import { CATEGORIES } from "@/lib/categories";
import TenderComposer from "@/components/tender/TenderComposer";
import TenderCard from "@/components/tender/TenderCard";
import type { TenderCardData } from "@/lib/tender";

type Tab = "incoming" | "outgoing";
const BUY_CATS = CATEGORIES.map((c) => c.name).filter((n) => !["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"].includes(n));

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className={`rounded-full px-3.5 h-8 text-xs font-bold border transition ${on ? "bg-foreground text-background border-transparent" : "border-card-border bg-card text-foreground/75 hover:border-[var(--brand-from)]"}`}>{children}</button>
);

function Hub() {
  const { isLoggedIn, token, authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab: Tab = sp.get("tab") === "outgoing" ? "outgoing" : "incoming";
  const setTab = (t: Tab) => router.replace(t === "incoming" ? "/sorgu" : "/sorgu?tab=outgoing", { scroll: false });

  const [incoming, setIncoming] = useState<TenderCardData[]>([]);   // mənə göndərilən + təklif verdiklərim
  const [feed, setFeed] = useState<TenderCardData[]>([]);           // bütün açıq sorğular
  const [outgoing, setOutgoing] = useState<TenderCardData[]>([]);   // mənim sorğularım
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"mine" | "all">("all");        // gələn: mənə göndərilən / hamısı
  const [kind, setKind] = useState<"" | "BUY" | "SELL">("");
  const [state, setState] = useState<"open" | "closed">("open");    // gedən: aktiv / bitmiş
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyCats, setBuyCats] = useState<string[]>([]);

  const load = useCallback(async () => {
    const h: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    const get = (p: string) => fetch(`${API}${p}`, { headers: h }).then((x) => x.json()).catch(() => null);
    const [f, i, o] = await Promise.all([get("/tenders/feed"), token ? get("/tenders/incoming") : null, token ? get("/tenders/my") : null]);
    if (f?.tenders) setFeed(f.tenders);
    if (i?.tenders) setIncoming(i.tenders);
    if (o?.tenders) setOutgoing(o.tenders);
    setLoading(false);
  }, [token]);

  // İlk yükləmə növbəti tikdə — effekt gövdəsində birbaşa setState olmasın.
  useEffect(() => { if (authLoading) return; const id = setTimeout(load, 0); return () => clearTimeout(id); }, [load, authLoading]);
  // Canlı: bildiriş gələndə və hər 20 saniyədən bir yenilə.
  useLive(["notification"], load);
  useEffect(() => { const id = setInterval(load, 20000); return () => clearInterval(id); }, [load]);
  useEffect(() => {
    if (!token) return;
    fetch(`${API}/tenders/buy-settings`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setBuyCats(r.categories || [])).catch(() => {});
  }, [token]);

  const toggleCat = async (c: string) => {
    if (!token) return;
    const next = buyCats.includes(c) ? buyCats.filter((x) => x !== c) : [...buyCats, c];
    setBuyCats(next);
    try {
      const r = await fetch(`${API}/tenders/buy-settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ categories: next }) }).then((x) => x.json());
      if (!r.success) toast(r.message || "Xəta", "error");
    } catch { toast("Xəta baş verdi", "error"); }
  };

  // Gələn: «mənə göndərilən» siyahısı və ya bütün açıq sorğular (öz sorğularım çıxılır).
  const inRows = (scope === "mine" ? incoming : feed.filter((t) => !t.isOwner)).filter((t) => !kind || t.kind === kind);
  const outRows = outgoing.filter((t) => (state === "open" ? t.status === "OPEN" : t.status !== "OPEN"));
  const rows = tab === "incoming" ? inRows : outRows;
  const newCount = incoming.filter((t) => t.isNew && t.status === "OPEN").length;
  const outOpen = outgoing.filter((t) => t.status === "OPEN").length;
  const needLogin = !isLoggedIn && !authLoading && (tab === "outgoing" || scope === "mine");

  const tabBtn = (id: Tab, label: string, hint: string, count: number, badge?: number) => (
    <button onClick={() => setTab(id)} role="tab" aria-selected={tab === id}
      className={`relative flex-1 min-w-0 text-left px-4 sm:px-6 py-4 border-b-2 transition ${tab === id ? "border-[var(--brand-to)] bg-card" : "border-transparent bg-input-bg/50 hover:bg-card/70"}`}>
      <span className="flex items-center gap-2">
        <span className={`text-base sm:text-lg font-extrabold tracking-tight ${tab === id ? "text-foreground" : "text-muted"}`}>{label}</span>
        <span className={`rounded-full min-w-6 h-6 px-2 text-xs font-bold flex items-center justify-center ${tab === id ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-card text-muted"}`}>{count}</span>
        {!!badge && <span className="rounded-full h-5 px-2 bg-red-500 text-white text-[10px] font-bold flex items-center">{badge} yeni</span>}
      </span>
      <span className="hidden sm:block mt-0.5 text-xs text-muted truncate">{hint}</span>
    </button>
  );

  return (
    <div className="tx w-full px-3 sm:px-5 lg:px-8 py-4 sm:py-6">
      <TenderComposer onCreated={load} />

      {/* ── İKİ PƏNCƏRƏ: Gələn / Gedən ── */}
      <section className="mt-5 rounded-3xl border border-card-border bg-card overflow-hidden min-h-[60vh]">
        <div role="tablist" className="flex border-b border-card-border">
          {tabBtn("incoming", "Gələn sorğular", "Başqalarının sorğuları — təklif verin", inRows.length, newCount)}
          <span className="w-px bg-card-border" />
          {tabBtn("outgoing", "Gedən sorğular", "Sizin göndərdikləriniz — təkliflərə baxın", outgoing.length, 0)}
        </div>

        <div className="p-3 sm:p-5">
          {/* Süzgəclər */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {tab === "incoming" ? (
              <>
                <Chip on={scope === "all"} onClick={() => setScope("all")}>Bütün açıq sorğular</Chip>
                <Chip on={scope === "mine"} onClick={() => setScope("mine")}>Mənə göndərilən{newCount ? ` · ${newCount}` : ""}</Chip>
                <span className="w-px h-5 bg-card-border mx-1" />
                <Chip on={kind === ""} onClick={() => setKind("")}>Hamısı</Chip>
                <Chip on={kind === "BUY"} onClick={() => setKind("BUY")}>Alış sorğuları</Chip>
                <Chip on={kind === "SELL"} onClick={() => setKind("SELL")}>Satılanlar</Chip>
                {isLoggedIn && (
                  <button onClick={() => setBuyOpen((v) => !v)} className={`ml-auto h-8 px-3.5 text-xs font-bold border transition ${buyOpen || buyCats.length ? "border-[var(--brand-from)] text-[var(--brand-to)] bg-[var(--brand-soft)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                    Alış pəncərəsi{buyCats.length ? ` · ${buyCats.length} aktiv` : " · deaktiv"}
                  </button>
                )}
              </>
            ) : (
              <>
                <Chip on={state === "open"} onClick={() => setState("open")}>Aktiv · {outOpen}</Chip>
                <Chip on={state === "closed"} onClick={() => setState("closed")}>Bitmiş · {outgoing.length - outOpen}</Chip>
              </>
            )}
          </div>

          {tab === "incoming" && buyOpen && isLoggedIn && (
            <div className="mb-4 rounded-2xl border border-card-border bg-input-bg/40 p-4">
              <p className="text-sm font-bold">Alış pəncərəsi — müştərilərdən mal alıram</p>
              <p className="text-xs text-muted mt-0.5">Seçdiyiniz kateqoriyalarda kimsə malını satışa çıxaranda sizə bildiriş gəlir.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {BUY_CATS.map((c) => {
                  const on = buyCats.includes(c);
                  return <button key={c} onClick={() => toggleCat(c)} className={`rounded-full h-8 px-3 text-xs font-bold border transition ${on ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>{on ? "✓ " : ""}{c}</button>;
                })}
              </div>
            </div>
          )}

          {needLogin ? (
            <div className="py-16 text-center">
              <p className="font-semibold">Bu bölmə üçün hesabınıza daxil olun</p>
              <Link href="/" className="inline-block mt-3 px-5 py-2.5 rounded-xl text-white text-sm font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Daxil ol</Link>
            </div>
          ) : loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-44 rounded-2xl bg-input-bg/60 animate-pulse" />)}
            </div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-semibold">
                {tab === "outgoing" ? (state === "open" ? "Aktiv sorğunuz yoxdur" : "Bitmiş sorğunuz yoxdur") : scope === "mine" ? "Sizə göndərilən sorğu yoxdur" : "Hazırda açıq sorğu yoxdur"}
              </p>
              <p className="text-sm text-muted mt-1">
                {tab === "outgoing" ? "Yuxarıdakı formadan sorğu göndərin." : scope === "mine" ? "Şəhərinizdə fəaliyyət sahənizə uyğun sorğu açılanda burada görünəcək." : "Yeni sorğular burada canlı görünəcək."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {rows.map((t) => <TenderCard key={t.id} t={t} onDone={load} />)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function SorguPage() {
  return <Suspense fallback={null}><Hub /></Suspense>;
}
