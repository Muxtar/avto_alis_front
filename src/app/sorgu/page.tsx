"use client";
// SORĞU / TƏKLİF mərkəzi (hələlik test ünvanı; sonda əsas səhifə olacaq).
//   İki başlıq:
//     GEDƏN SORĞULAR (ilkin) — mərkəzdə sorğu pəncərəsi (sətir + süzgəclər);
//                              sorğu göndəriləndən sonra sağda «Cavablar» paneli.
//     GƏLƏN SORĞULAR         — başqalarının sorğuları (mən təklif verirəm).
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useLive } from "@/lib/live";
import { API } from "@/lib/api";
import { REQUEST_STORE_CATEGORIES } from "@/lib/storeCategories";
import { AZ_CITIES } from "@/lib/cities";
import TenderComposer from "@/components/tender/TenderComposer";
import CategoryIcon from "@/components/CategoryIcon";
import TenderCard from "@/components/tender/TenderCard";
import RepliesPanel from "@/components/tender/RepliesPanel";
import AutoRules from "@/components/tender/AutoRules";
import type { TenderCardData } from "@/lib/tender";

type Tab = "outgoing" | "incoming";

// VÖEN-siz şəxsi obyekt (əksərən ev ünvanı) — bu kateqoriyalarda alış sorğuları sahibinə göndərilir.
//   activityAreas — SATIRAM: alış sorğuları gəlir;  buyAreas — ALIRAM: satılan mallar haqqında xəbər gəlir.
//   Şəxsiyyət vəsiqəsi yoxlanılana qədər (status PENDING) obyekt işləmir.
interface PersonalObject { id: number; name: string; address: string; city: string; activityAreas: string[]; buyAreas: string[]; isActive: boolean; status: "PENDING" | "APPROVED" | "REJECTED"; rejectionReason: string | null }
const EMPTY_OBJ = { name: "", city: "Bakı", address: "", activityAreas: [] as string[], buyAreas: [] as string[] };
const OBJ_ST: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Yoxlanılır", cls: "bg-amber-500/15 text-amber-600" },
  APPROVED: { label: "Təsdiqli", cls: "bg-emerald-500/15 text-emerald-600" },
  REJECTED: { label: "Rədd edilib", cls: "bg-red-500/15 text-red-500" },
};
const FIELD = "h-10 w-full rounded-xl border border-card-border bg-card px-3 text-sm outline-none focus:border-[var(--brand-from)]";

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
  const [objOpen, setObjOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [autoCount, setAutoCount] = useState(0);
  const [objects, setObjects] = useState<PersonalObject[]>([]);
  const [objForm, setObjForm] = useState<typeof EMPTY_OBJ & { id?: number }>(EMPTY_OBJ);
  const [objBusy, setObjBusy] = useState(false);
  const [idFile, setIdFile] = useState<File | null>(null);
  const idRef = useRef<HTMLInputElement>(null);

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
    fetch(`${API}/me/personal-objects`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setObjects(r.objects || [])).catch(() => {});
  }, [token]);

  const objReq = async (path: string, method: string, body?: unknown) => {
    const form = body instanceof FormData;
    const r = await fetch(`${API}/me/personal-objects${path}`, { method, headers: { ...(form ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${token}` }, body: form ? body : body ? JSON.stringify(body) : undefined }).then((x) => x.json()).catch(() => null);
    if (!r?.success) { toast(r?.message || "Xəta baş verdi", "error"); return null; }
    return r;
  };
  const verified = objects.some((o) => o.status === "APPROVED");   // şəxsiyyət artıq təsdiqlənib — vəsiqə təkrar istənilmir
  const editing = objects.find((o) => o.id === objForm.id);
  const needId = editing ? editing.status === "REJECTED" : !verified;
  const saveObj = async () => {
    if (!token || objBusy) return;
    if (objForm.name.trim().length < 2) { toast("Obyektin adını yazın", "error"); return; }
    if (objForm.address.trim().length < 3) { toast("Ünvanı yazın", "error"); return; }
    if (!objForm.activityAreas.length && !objForm.buyAreas.length) { toast("Ən azı bir kateqoriya seçin — nə satırsınız və ya nə alırsınız", "error"); return; }
    if (needId && !idFile) { toast("Şəxsiyyət vəsiqənizin şəklini əlavə edin", "error"); return; }
    const fd = new FormData();
    fd.set("name", objForm.name); fd.set("city", objForm.city); fd.set("address", objForm.address);
    fd.set("activityAreas", JSON.stringify(objForm.activityAreas)); fd.set("buyAreas", JSON.stringify(objForm.buyAreas));
    if (idFile) fd.set("idImage", idFile);
    setObjBusy(true);
    const r = await objReq(objForm.id ? `/${objForm.id}` : "", objForm.id ? "PUT" : "POST", fd);
    setObjBusy(false);
    if (!r) return;
    setObjects((p) => (objForm.id ? p.map((o) => (o.id === r.object.id ? r.object : o)) : [...p, r.object]));
    setObjForm(EMPTY_OBJ); setIdFile(null);
    toast(r.object.status === "APPROVED" ? "Obyekt yadda saxlanıldı" : "Obyekt yoxlamaya göndərildi — təsdiqdən sonra sorğular sizə gələcək", "success");
  };
  const toggleObj = async (o: PersonalObject) => {
    const r = await objReq(`/${o.id}`, "PUT", { isActive: !o.isActive });
    if (r) setObjects((p) => p.map((x) => (x.id === o.id ? r.object : x)));
  };
  const removeObj = async (o: PersonalObject) => {
    if (!window.confirm(`«${o.name}» obyekti silinsin?`)) return;
    const r = await objReq(`/${o.id}`, "DELETE");
    if (r) { setObjects((p) => p.filter((x) => x.id !== o.id)); if (objForm.id === o.id) setObjForm(EMPTY_OBJ); }
  };
  const flip = (key: "activityAreas" | "buyAreas", c: string) =>
    setObjForm((f) => ({ ...f, [key]: f[key].includes(c) ? f[key].filter((x) => x !== c) : [...f[key], c] }));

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
  const selected = picked === undefined ? (outRows.find((t) => t.status === "SELECTING") || outRows.find((t) => t.status === "OPEN"))?.id ?? null : picked;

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
              <button onClick={() => setAutoOpen((v) => !v)} aria-expanded={autoOpen}
                className={`h-10 px-4 inline-flex items-center gap-2 text-sm font-bold border transition ${autoOpen || autoCount ? "border-[var(--brand-from)] text-[var(--brand-to)] bg-[var(--brand-soft)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                <span className={`w-2 h-2 rounded-full ${autoCount ? "bg-emerald-500" : "bg-muted/50"}`} />
                Avto-təklif{autoCount ? ` · ${autoCount}` : ""}
              </button>
            )}
            {isLoggedIn && (
              <button onClick={() => setObjOpen((v) => !v)} aria-expanded={objOpen}
                className={`h-10 px-4 inline-flex items-center gap-2 text-sm font-bold border transition ${objOpen || objects.length ? "border-[var(--brand-from)] text-[var(--brand-to)] bg-[var(--brand-soft)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
                <span className={`w-2 h-2 rounded-full ${objects.some((o) => o.isActive && o.status === "APPROVED") ? "bg-emerald-500" : objects.length ? "bg-amber-500" : "bg-muted/50"}`} />
                Obyektim{objects.length ? ` · ${objects.length}` : ""}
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

          {/* Həmişə yüklənir ki, düymədəki say görünsün; panel yalnız açılanda göstərilir. */}
          {isLoggedIn && <div className={autoOpen ? "" : "hidden"}><AutoRules onCount={setAutoCount} /></div>}

          {objOpen && isLoggedIn && (
            <div className="px-4 sm:px-6 py-4 border-b border-card-border bg-[var(--brand-soft)]/40">
              <p className="text-sm font-bold">Obyektim — VÖEN-siz şəxsi obyekt</p>
              <p className="text-xs text-muted mt-0.5">
                Biznes hesabı olmadan öz ünvanınızı (məs. ev) obyekt kimi qeyd edin. «Satıram» kateqoriyalarında şəhərinizdəki alış sorğuları, «Alıram» kateqoriyalarında satışa çıxan mallar sizə göndərilir.
                {" "}VÖEN-li mağaza üçün <Link href="/business" className="font-semibold text-[var(--brand-to)] hover:underline">biznes kabineti</Link>.
              </p>
              {objects.length > 0 && (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {objects.map((o) => (
                    <li key={o.id} className="rounded-2xl border border-card-border bg-card p-3">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold truncate">{o.name}</p>
                          <p className="text-xs text-muted truncate">📍 {o.city}, {o.address}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${!o.isActive ? "bg-input-bg text-muted" : OBJ_ST[o.status].cls}`}>{!o.isActive ? "Dayandırılıb" : OBJ_ST[o.status].label}</span>
                      </div>
                      {o.status === "PENDING" && <p className="mt-2 text-xs text-amber-600">Vəsiqəniz yoxlanılır — təsdiqdən sonra sorğular gələcək.</p>}
                      {o.status === "REJECTED" && <p className="mt-2 text-xs text-red-500">Səbəb: {o.rejectionReason || "vəsiqə şəkli aydın deyil"}. «Düzəlt» ilə yeni şəkil yükləyin.</p>}
                      {o.activityAreas.length > 0 && <p className="mt-2 text-xs line-clamp-2"><b>Satıram:</b> {o.activityAreas.join(" · ")}</p>}
                      {o.buyAreas.length > 0 && <p className="mt-1 text-xs line-clamp-2"><b>Alıram:</b> {o.buyAreas.join(" · ")}</p>}
                      <div className="mt-2 flex gap-3 text-xs font-bold">
                        <button onClick={() => { setObjForm({ id: o.id, name: o.name, city: o.city, address: o.address, activityAreas: o.activityAreas, buyAreas: o.buyAreas }); setIdFile(null); }} className="text-[var(--brand-to)] hover:underline">Düzəlt</button>
                        <button onClick={() => toggleObj(o)} className="text-muted hover:text-foreground">{o.isActive ? "Dayandır" : "Aktiv et"}</button>
                        <button onClick={() => removeObj(o)} className="text-red-500 hover:underline ml-auto">Sil</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {(objForm.id || objects.length < 3) && (
                <div className="mt-3 rounded-2xl border border-card-border bg-card/70 p-3">
                  <p className="text-xs font-bold text-muted">{objForm.id ? "Obyekti düzəlt" : "Yeni obyekt"}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input value={objForm.name} onChange={(e) => setObjForm({ ...objForm, name: e.target.value })} maxLength={80} placeholder="Obyektin adı (məs. Evdən satış)" aria-label="Obyektin adı" className={FIELD} />
                    <select value={objForm.city} onChange={(e) => setObjForm({ ...objForm, city: e.target.value })} aria-label="Şəhər" className={FIELD}>{AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                    <input value={objForm.address} onChange={(e) => setObjForm({ ...objForm, address: e.target.value })} maxLength={200} placeholder="Ünvan (küçə, bina)" aria-label="Ünvan" className={FIELD} />
                  </div>
                  {([["activityAreas", "Satıram", "bu kateqoriyalarda alış sorğuları sizə gələcək"], ["buyAreas", "Alıram", "bu kateqoriyalarda satışa çıxan mallar haqqında xəbər gələcək"]] as const).map(([key, title, hint]) => (
                    <div key={key}>
                      <p className="mt-3 text-xs font-bold">{title} <span className="font-medium text-muted">— {hint}</span></p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {REQUEST_STORE_CATEGORIES.map((c) => {
                          const on = objForm[key].includes(c);
                          return <button key={c} type="button" aria-pressed={on} onClick={() => flip(key, c)}
                            className={`rounded-full h-8 px-3 text-xs font-bold border transition ${on ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>{on ? "✓ " : ""}{c}</button>;
                        })}
                      </div>
                    </div>
                  ))}
                  {needId && (
                    <div className="mt-3">
                      <input ref={idRef} type="file" accept="image/*" className="hidden" onChange={(e) => setIdFile(e.target.files?.[0] || null)} />
                      <button type="button" onClick={() => idRef.current?.click()} className="w-full sm:w-auto min-h-10 px-4 border border-dashed border-input-border bg-card text-sm font-semibold hover:border-[var(--brand-from)] transition">
                        {idFile ? `✓ ${idFile.name}` : "+ Şəxsiyyət vəsiqəsinin şəkli (ön tərəf)"}
                      </button>
                      <p className="mt-1 text-[11px] text-muted">Saxta satıcıların qarşısını almaq üçün vəsiqə yoxlanılır. Şəkli yalnız moderator görür; obyekt təsdiqdən sonra işləyir.</p>
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button onClick={saveObj} disabled={objBusy} className="h-10 px-5 text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">{objBusy ? "Saxlanılır…" : objForm.id ? "Yadda saxla" : "Obyekti əlavə et"}</button>
                    {objForm.id && <button onClick={() => { setObjForm(EMPTY_OBJ); setIdFile(null); }} className="text-sm text-muted hover:text-foreground">Ləğv</button>}
                    <span className="text-xs text-muted">Ünvanınız və telefon nömrəniz başqalarına göstərilmir.</span>
                  </div>
                </div>
              )}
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
