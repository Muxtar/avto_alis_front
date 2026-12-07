"use client";
// SORĞU / TƏKLİF mərkəzi (hələlik test ünvanı; sonda əsas səhifə olacaq).
//   İki başlıq:
//     GEDƏN SORĞULAR (ilkin) — mərkəzdə sorğu pəncərəsi (sətir + süzgəclər);
//                              sorğu göndəriləndən sonra sağda «Cavablar» paneli.
//     GƏLƏN SORĞULAR         — başqalarının sorğuları (mən təklif verirəm).
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useLive } from "@/lib/live";
import { API } from "@/lib/api";
import { CATEGORIES } from "@/lib/categories";
import TenderComposer from "@/components/tender/TenderComposer";
import CategoryIcon from "@/components/CategoryIcon";
import TenderCard from "@/components/tender/TenderCard";
import RepliesPanel from "@/components/tender/RepliesPanel";
import type { TenderCardData } from "@/lib/tender";

type Tab = "outgoing" | "incoming";
const BUY_CATS = CATEGORIES.map((c) => c.name).filter((n) => !["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"].includes(n));

const Seg = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} aria-pressed={on} className={`h-9 px-3.5 text-xs sm:text-sm font-bold whitespace-nowrap transition ${on ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{children}</button>
);

const CatChip = ({ on, onClick, count, children }: { on: boolean; onClick: () => void; count: number; children: React.ReactNode }) => (
  <button onClick={onClick} aria-pressed={on}
    className={`shrink-0 rounded-full h-9 pl-3.5 pr-2 inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold border whitespace-nowrap transition ${on ? "bg-foreground text-background border-transparent" : "border-card-border bg-card text-foreground/80 hover:border-[var(--brand-from)]"}`}>
    {children}
    <span className={`rounded-full h-5 min-w-5 px-1.5 inline-flex items-center justify-center text-[10px] tabular-nums ${on ? "bg-background/20" : "bg-input-bg text-muted"}`}>{count}</span>
  </button>
);

function Hub() {
  const { isLoggedIn, token, authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab: Tab = sp.get("tab") === "incoming" ? "incoming" : "outgoing";
  const setTab = (t: Tab) => router.replace(t === "outgoing" ? "/sorgu" : "/sorgu?tab=incoming", { scroll: false });

  const [incoming, setIncoming] = useState<TenderCardData[]>([]);   // mənə göndərilən + təklif verdiklərim
  const [feed, setFeed] = useState<TenderCardData[]>([]);           // bütün açıq sorğular
  const [outgoing, setOutgoing] = useState<TenderCardData[]>([]);   // mənim sorğularım
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"mine" | "all">("all");        // gələn: mənə göndərilən / hamısı
  const [kind, setKind] = useState<"" | "BUY" | "SELL">("");
  const [cat, setCat] = useState("");                               // gələn: kateqoriya ("" = hamısı)
  const [picked, setPicked] = useState<number | null | undefined>(undefined);   // undefined = hələ seçilməyib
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
  const baseRows = (scope === "mine" ? incoming : feed.filter((t) => !t.isOwner)).filter((t) => !kind || t.kind === kind);
  // Kateqoriya bölmələri — yalnız siyahıda sorğusu olan kateqoriyalar, sayı ilə (çoxdan aza).
  const catCounts = new Map<string, number>();
  for (const t of baseRows) catCounts.set(t.category, (catCounts.get(t.category) || 0) + 1);
  const cats = [...catCounts.entries()].sort((a, b) => b[1] - a[1]);
  const activeCat = catCounts.has(cat) ? cat : "";
  const inRows = activeCat ? baseRows.filter((t) => t.category === activeCat) : baseRows;
  const newCount = incoming.filter((t) => t.isNew && t.status === "OPEN").length;
  // Gedən: açıq sorğular yuxarıda. Heç nə seçilməyibsə, ilk açıq sorğunun cavabları açıq olur.
  const outRows = [...outgoing].sort((a, b) => Number(b.status === "OPEN") - Number(a.status === "OPEN"));
  const selected = picked === undefined ? outRows.find((t) => t.status === "OPEN")?.id ?? null : picked;

  const head = (id: Tab, label: string, badge?: number) => (
    <button onClick={() => setTab(id)} role="tab" aria-selected={tab === id}
      className={`relative rounded-full h-11 px-5 sm:px-7 text-sm sm:text-base font-extrabold tracking-tight transition ${tab === id ? "bg-foreground text-background shadow" : "text-muted hover:text-foreground"}`}>
      {label}
      {!!badge && <span className="absolute -top-1 -right-1 rounded-full min-w-5 h-5 px-1.5 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{badge}</span>}
    </button>
  );

  return (
    <div className="tx w-full px-3 sm:px-5 lg:px-8 py-5 sm:py-8">
      {/* ── İKİ BAŞLIQ ── */}
      <div role="tablist" className="mx-auto w-fit flex gap-1 p-1 rounded-full border border-card-border bg-card">
        {head("outgoing", "Gedən sorğular")}
        {head("incoming", "Gələn sorğular", newCount)}
      </div>

      {tab === "outgoing" ? (
        <div className="mt-6 mx-auto max-w-7xl grid lg:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
          {/* SOL: sorğu pəncərəsi */}
          <div className="rounded-3xl border border-card-border bg-card/60 p-4 sm:p-6">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Sorğunuzu yazın</h1>
            <p className="mt-1 mb-5 text-sm text-muted">Nə istədiyinizi dəqiq göstərin — satıcılar qiymət verir, cavablar «Cavablar» panelində görünür.</p>
            <TenderComposer onCreated={(id) => { setPicked(id); load(); }} />
          </div>
          {/* SAĞ: gələn cavablar */}
          <RepliesPanel tenders={isLoggedIn ? outRows : []} selected={selected} onSelect={setPicked} onChanged={load} />
        </div>
      ) : (
        <section className="mt-6 mx-auto max-w-7xl rounded-3xl border border-card-border bg-card/60 shadow-sm overflow-hidden">
          {/* Panel başlığı */}
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 sm:px-6 pt-4 sm:pt-6">
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold tracking-tight">
                Gələn sorğular
                {!loading && <span className="rounded-full h-6 min-w-6 px-2 inline-flex items-center justify-center text-xs font-bold bg-[var(--brand-soft)] text-[var(--brand-to)] tabular-nums">{inRows.length}</span>}
              </h1>
              <p className="mt-1 text-sm text-muted">Sorğunu açın və qiymətinizi yazın — ən yaxşı təklif qazanır.</p>
            </div>
            {isLoggedIn && (
              <button onClick={() => setBuyOpen((v) => !v)} aria-expanded={buyOpen}
                className={`h-10 px-4 inline-flex items-center gap-2 text-sm font-bold border transition ${buyOpen || buyCats.length ? "border-[var(--brand-from)] text-[var(--brand-to)] bg-[var(--brand-soft)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                <span className={`w-2 h-2 rounded-full ${buyCats.length ? "bg-emerald-500" : "bg-muted/50"}`} />
                Alış pəncərəsi{buyCats.length ? ` · ${buyCats.length} aktiv` : ""}
              </button>
            )}
          </header>

          {/* Süzgəclər */}
          <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-4 border-b border-card-border">
            <div className="tx-seg inline-grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border max-sm:w-full">
              <Seg on={scope === "all"} onClick={() => setScope("all")}>Bütün açıq</Seg>
              <Seg on={scope === "mine"} onClick={() => setScope("mine")}>Mənə göndərilən{newCount ? ` · ${newCount}` : ""}</Seg>
            </div>
            <div className="tx-seg inline-grid grid-cols-3 gap-1 p-1 bg-input-bg border border-card-border max-sm:w-full">
              <Seg on={kind === ""} onClick={() => setKind("")}>Hamısı</Seg>
              <Seg on={kind === "BUY"} onClick={() => setKind("BUY")}>Alış</Seg>
              <Seg on={kind === "SELL"} onClick={() => setKind("SELL")}>Satılanlar</Seg>
            </div>
          </div>

          {/* Kateqoriyalar */}
          {cats.length > 0 && (
            <div className="flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-card-border overflow-x-auto [scrollbar-width:none]">
              <CatChip on={!activeCat} onClick={() => setCat("")} count={baseRows.length}>Bütün kateqoriyalar</CatChip>
              {cats.map(([c, n]) => (
                <CatChip key={c} on={activeCat === c} onClick={() => setCat(c)} count={n}><CategoryIcon name={c} className="w-4 h-4" />{c}</CatChip>
              ))}
            </div>
          )}

          {buyOpen && isLoggedIn && (
            <div className="px-4 sm:px-6 py-4 border-b border-card-border bg-[var(--brand-soft)]/40">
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

          {/* Sorğular */}
          <div className="p-4 sm:p-6">
            {!isLoggedIn && !authLoading && scope === "mine" ? (
              <div className="py-14 text-center">
                <p className="font-semibold">Bu bölmə üçün hesabınıza daxil olun</p>
                <Link href="/" className="inline-block mt-3 px-5 py-2.5 rounded-xl text-white text-sm font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Daxil ol</Link>
              </div>
            ) : loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-44 rounded-2xl bg-input-bg/60 animate-pulse" />)}
              </div>
            ) : inRows.length === 0 ? (
              <div className="py-14 text-center rounded-2xl border border-dashed border-card-border">
                <p className="font-semibold">{scope === "mine" ? "Sizə göndərilən sorğu yoxdur" : "Hazırda açıq sorğu yoxdur"}</p>
                <p className="text-sm text-muted mt-1">{scope === "mine" ? "Şəhərinizdə fəaliyyət sahənizə uyğun sorğu açılanda burada görünəcək." : "Yeni sorğular burada canlı görünəcək."}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {inRows.map((t) => <TenderCard key={t.id} t={t} onDone={load} />)}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function SorguPage() {
  return <Suspense fallback={null}><Hub /></Suspense>;
}
