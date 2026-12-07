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
import TenderCard from "@/components/tender/TenderCard";
import RepliesPanel from "@/components/tender/RepliesPanel";
import type { TenderCardData } from "@/lib/tender";

type Tab = "outgoing" | "incoming";
const BUY_CATS = CATEGORIES.map((c) => c.name).filter((n) => !["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"].includes(n));

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className={`rounded-full px-3.5 h-8 text-xs font-bold border transition ${on ? "bg-foreground text-background border-transparent" : "border-card-border bg-card text-foreground/75 hover:border-[var(--brand-from)]"}`}>{children}</button>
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
  const inRows = (scope === "mine" ? incoming : feed.filter((t) => !t.isOwner)).filter((t) => !kind || t.kind === kind);
  const newCount = incoming.filter((t) => t.isNew && t.status === "OPEN").length;
  // Gedən: açıq sorğular yuxarıda. Heç nə seçilməyibsə, ilk açıq sorğunun cavabları açıq olur.
  const outRows = [...outgoing].sort((a, b) => Number(b.status === "OPEN") - Number(a.status === "OPEN"));
  const selected = picked === undefined ? outRows.find((t) => t.status === "OPEN")?.id ?? null : picked;
  const hasPanel = isLoggedIn && outRows.length > 0;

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
        <div className={`mt-8 mx-auto ${hasPanel ? "max-w-6xl grid lg:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start" : "max-w-2xl sm:mt-[10vh]"}`}>
          <div className={hasPanel ? "lg:pt-6" : ""}>
            <h1 className="text-center text-2xl sm:text-3xl font-extrabold tracking-tight">Sorğunuzu yazın</h1>
            <p className="mt-1.5 mb-6 text-center text-sm text-muted">Satıcılar qiymət verir, cavablar {hasPanel ? "«Cavablar» panelində" : "burada"} görünür.</p>
            <TenderComposer onCreated={(id) => { setPicked(id); load(); }} />
          </div>
          {hasPanel && <RepliesPanel tenders={outRows} selected={selected} onSelect={setPicked} onChanged={load} />}
        </div>
      ) : (
        <section className="mt-6">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Chip on={scope === "all"} onClick={() => setScope("all")}>Bütün açıq sorğular</Chip>
            <Chip on={scope === "mine"} onClick={() => setScope("mine")}>Mənə göndərilən{newCount ? ` · ${newCount}` : ""}</Chip>
            <span className="w-px h-5 bg-card-border mx-1" />
            <Chip on={kind === ""} onClick={() => setKind("")}>Hamısı</Chip>
            <Chip on={kind === "BUY"} onClick={() => setKind("BUY")}>Alış sorğuları</Chip>
            <Chip on={kind === "SELL"} onClick={() => setKind("SELL")}>Satılanlar</Chip>
            {isLoggedIn && (
              <button onClick={() => setBuyOpen((v) => !v)} className={`sm:ml-auto h-8 px-3.5 text-xs font-bold border transition ${buyOpen || buyCats.length ? "border-[var(--brand-from)] text-[var(--brand-to)] bg-[var(--brand-soft)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                Alış pəncərəsi{buyCats.length ? ` · ${buyCats.length} aktiv` : " · deaktiv"}
              </button>
            )}
          </div>

          {buyOpen && isLoggedIn && (
            <div className="mb-4 rounded-2xl border border-card-border bg-card p-4">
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

          {!isLoggedIn && !authLoading && scope === "mine" ? (
            <div className="py-16 text-center">
              <p className="font-semibold">Bu bölmə üçün hesabınıza daxil olun</p>
              <Link href="/" className="inline-block mt-3 px-5 py-2.5 rounded-xl text-white text-sm font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Daxil ol</Link>
            </div>
          ) : loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-44 rounded-2xl bg-input-bg/60 animate-pulse" />)}
            </div>
          ) : inRows.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-semibold">{scope === "mine" ? "Sizə göndərilən sorğu yoxdur" : "Hazırda açıq sorğu yoxdur"}</p>
              <p className="text-sm text-muted mt-1">{scope === "mine" ? "Şəhərinizdə fəaliyyət sahənizə uyğun sorğu açılanda burada görünəcək." : "Yeni sorğular burada canlı görünəcək."}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {inRows.map((t) => <TenderCard key={t.id} t={t} onDone={load} />)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function SorguPage() {
  return <Suspense fallback={null}><Hub /></Suspense>;
}
