"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { TENDER_MAX_CATEGORIES } from "@/lib/storeCategories";
import StoreTypePicker from "@/components/StoreTypePicker";
import TenderObjectPicker, { ALL_CITIES, type NearMe, type PickedPlace } from "@/components/tender/TenderObjectPicker";
import { AZ_CITIES } from "@/lib/cities";
import Link from "next/link";
import { DURATION_PRESETS, money, type TenderCardData, type TenderKind } from "@/lib/tender";

type Mode = "BUY" | "SELL" | "BOOKING" | "RESERVE";
const MODES: { id: Mode; label: string; hint: string; ask: string }[] = [
  { id: "BUY", label: "Almaq", hint: "Mal almaq istəyirəm — satıcılar qiymət versin", ask: "Nə almaq istəyirsiniz? məs. Samsung S24 Ultra" },
  { id: "SELL", label: "Satmaq", hint: "Malımı satıram — alıcılar qiymət versin", ask: "Nə satırsınız? məs. iPhone 15 Pro 128GB" },
  { id: "BOOKING", label: "Bron", hint: "Yer və ya xidmət üçün vaxt bron edirəm (masa, usta, salon)", ask: "Nə bron edirsiniz? məs. 4 nəfərlik masa" },
  { id: "RESERVE", label: "Rezerv", hint: "Malı mənim üçün saxlasınlar — gəlib götürəcəyəm", ask: "Nəyi rezerv edirsiniz? məs. Nike Air Max 42 ölçü" },
];
const RADII = [3, 5, 10, 25];
const STEP = "flex items-center gap-2 text-sm font-bold";
const NUM = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-from)] text-xs font-extrabold text-white";

const DRAFT = "tenderDraft";   // ödəniş səhifəsinə gedəndə yazılanlar itməsin

const CELL = "flex flex-col gap-1 rounded-2xl border border-card-border bg-card px-3 py-2 transition focus-within:border-[var(--brand-from)]";
const CAP = "text-[10px] font-semibold uppercase tracking-wide text-muted";
const CTRL = "tx-bare w-full min-w-0 bg-transparent border-0 p-0 text-sm font-semibold outline-none";

/**
 * Sorğu pəncərəsi: məhsulun adı əllə yazılır, sorğunun hansı MAĞAZA TİPLƏRİNƏ gedəcəyini istifadəçi özü seçir
 * (bir və ya bir neçə). Məhsulun təfərrüatı (model, rəng, yaddaş…)
 * ayrı sahələrlə yox, «Qeyd» hissəsində sərbəst yazılır.
 */
export default function TenderComposer({ onCreated }: { onCreated?: (id: number) => void }) {
  const { isLoggedIn, token, user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  // Sorğunun növü: mal alışı, satışı, bron (yer / xidmət vaxtı) və ya rezerv (malı saxlatmaq).
  // Bron və rezerv serverdə alış sorğusudur (kind = BUY), yalnız məqsədi (purpose) fərqlidir.
  const [mode, setMode] = useState<Mode>("BUY");
  const kind: TenderKind = mode === "SELL" ? "SELL" : "BUY";
  const [wantedAt, setWantedAt] = useState("");
  const [people, setPeople] = useState("");
  // «Mənə yaxın»: brauzerin yer məlumatı + radius. Seçiləndə şəhər əvəzinə məsafə işləyir.
  const [near, setNear] = useState<NearMe | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [title, setTitle] = useState("");
  // Sorğunun hansı mağazalara gedəcəyini istifadəçi özü seçir (bir və ya bir neçə mağaza tipi).
  const [categories, setCategories] = useState<string[]>([]);
  const catKey = JSON.stringify(categories);
  const catRef = useRef<HTMLDivElement>(null);
  const [city, setCity] = useState<string>((user as { city?: string } | null)?.city || "Bakı");
  const [condition, setCondition] = useState("ANY");
  const [quantity, setQuantity] = useState("1");
  const [askPrice, setAskPrice] = useState("");
  const [details, setDetails] = useState("");
  const [minutes, setMinutes] = useState(240);
  const [countrywide, setCountrywide] = useState(false);
  // İşarələnmiş obyektlər («b12», «p5»). Boşdursa sorğu seçilmiş tiplərdəki bütün obyektlərə gedir.
  const [picked, setPicked] = useState<string[]>([]);
  // Saytda olmayan (Google) obyektlər — admin yoxlamasından sonra SMS ilə xəbər verilir (ən çox 3).
  const [places, setPlaces] = useState<PickedPlace[]>([]);
  const [reach, setReach] = useState<{ city: number; country: number } | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const buy = kind === "BUY";
  // Sorğu haqqı (yalnız alış sorğusu; tarif admin paneldə, 0 = pulsuz) və oxşar açıq sorğular (pulsuz qoşulmaq üçün).
  const [fee, setFee] = useState<{ amount: number; required: boolean; paid: boolean } | null>(null);
  const [similar, setSimilar] = useState<TenderCardData[]>([]);

  useEffect(() => {
    if (!token) return;
    const id = setTimeout(() => {
      fetch(`${API}/tenders/fee`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => { if (r?.success) setFee({ amount: r.amount, required: r.required, paid: r.paid }); }).catch(() => {});
      // Ödənişdən qayıdanda yarımçıq sorğunu bərpa et.
      try {
        const d = JSON.parse(sessionStorage.getItem(DRAFT) || "null");
        if (d) {
          sessionStorage.removeItem(DRAFT);
          setTitle(d.title || ""); setCategories(Array.isArray(d.categories) ? d.categories : []); setCity(d.city || "Bakı");
          setCondition(d.condition || "ANY"); setQuantity(d.quantity || "1"); setAskPrice(d.askPrice || ""); setDetails(d.details || ""); setMinutes(d.minutes || 240); setCountrywide(!!d.countrywide); setPicked(Array.isArray(d.picked) ? d.picked : []); setPlaces(Array.isArray(d.places) ? d.places : []);
        }
      } catch { /* zədəli qaralama — nəzərə alınmır */ }
    }, 0);
    return () => clearTimeout(id);
  }, [token]);

  useEffect(() => {
    const ctl = new AbortController();
    const q = title.trim();
    const id = setTimeout(() => {
      if (mode !== "BUY" || q.length < 3 || catKey === "[]") { setSimilar([]); return; }
      fetch(`${API}/tenders/similar?title=${encodeURIComponent(q)}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(city)}`, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => setSimilar(r?.tenders || [])).catch(() => {});
    }, 500);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [mode, title, catKey, city, token]);

  const needPay = buy && !!fee?.required && !fee.paid;
  const pay = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${API}/tenders/fee/pay`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (r?.code === "ALREADY_PAID") { setFee((f) => (f ? { ...f, paid: true } : f)); toast("Haqq artıq ödənilib — sorğunu göndərə bilərsiniz", "success"); return; }
      if (!r?.success || !r.redirectUrl) { toast(r?.message || "Ödəniş başlamadı", "error"); return; }
      sessionStorage.setItem(DRAFT, JSON.stringify({ title, categories, city, condition, quantity, askPrice, details, minutes, countrywide, picked, places }));
      window.location.href = r.redirectUrl;
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  // Göndərməzdən əvvəl: seçilmiş mağaza tiplərində neçə obyekt sorğunu alacaq (şəhərdə və bütün ölkədə).
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (catKey === "[]") { setReach(null); return; }
      fetch(`${API}/tenders/reach?kind=${kind}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(city)}`, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => setReach(r?.success ? { city: r.city || 0, country: r.country || 0 } : null)).catch(() => {});
    }, 0);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [kind, catKey, city, token]);
  const wide = buy && countrywide;
  const reachNow = reach ? (buy && !wide ? reach.city : reach.country) : null;

  const resetPicks = () => { setPicked([]); setPlaces([]); };
  const pickCity = (c: string) => { setNear(null); if (c === ALL_CITIES) setCountrywide(true); else { setCity(c); setCountrywide(false); } resetPicks(); };
  const nearMe = () => {
    if (near) { setNear(null); resetPicks(); return; }
    if (typeof navigator === "undefined" || !navigator.geolocation) { toast("Brauzer yer məlumatını dəstəkləmir — şəhər seçin", "error"); return; }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setGeoBusy(false); setNear({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, radiusKm: 5 }); resetPicks(); },
      () => { setGeoBusy(false); toast("Yeriniz alınmadı — brauzerdə icazə verin və ya şəhər seçin", "error"); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    );
  };
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    if ((m === "SELL") !== (mode === "SELL")) { resetPicks(); setCountrywide(m === "SELL"); }
    if (m === "SELL" && condition === "ANY") setCondition("USED");
    setMode(m);
  };
  const info = MODES.find((m) => m.id === mode)!;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !token) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.push("/"); return; }
    if (title.trim().length < 3) { toast("Məhsulun adını yazın", "error"); return; }
    if (!buy && !(Number(askPrice) > 0)) { toast("Satış qiymətini yazın", "error"); return; }
    if (near && !picked.length && !places.length) { toast("«Mənə yaxın» rejimində sorğunun gedəcəyi obyektləri işarələyin", "error"); return; }
    if (!categories.length) { toast(buy ? "Sorğunun hansı mağazalara gedəcəyini seçin" : "Mağaza tipini seçin", "error"); catRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (needPay) { await pay(); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", kind); fd.set("title", title.trim()); fd.set("categories", catKey); fd.set("city", city);
      fd.set("condition", mode === "BOOKING" ? "ANY" : buy ? condition : condition === "ANY" ? "USED" : condition);
      if (mode === "BOOKING" || mode === "RESERVE") {
        fd.set("purpose", mode);
        if (wantedAt) fd.set("wantedAt", new Date(wantedAt).toISOString());
        if (mode === "BOOKING" && people) fd.set("people", people);
      }
      fd.set("quantity", mode === "BOOKING" ? "1" : quantity || "1"); fd.set("durationMinutes", String(minutes));
      if (askPrice) fd.set("askPrice", askPrice);
      if (details.trim()) fd.set("details", details.trim());
      if (wide) fd.set("countrywide", "1");
      if (picked.length) fd.set("objects", JSON.stringify(picked));
      if (buy && places.length) fd.set("places", JSON.stringify(places));
      files.slice(0, 5).forEach((f) => fd.append("images", f));
      const r = await fetch(`${API}/tenders`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }).then((x) => x.json());
      if (r.needsFee) { setFee({ amount: r.amount, required: true, paid: false }); toast(r.message, "error"); return; }
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return; }
      if (buy) setFee((f) => (f?.required ? { ...f, paid: false } : f));   // haqq bu sorğuya xərcləndi
      toast(!r.targetCount ? "Sorğu yerləşdirildi, amma bu mağaza tipində hələ obyekt yoxdur — açıq lentdə görünəcək" : buy ? `Sorğu göndərildi — ${r.targetCount} mağazaya çatdırıldı` : `Satışa çıxarıldı — ${r.targetCount} alıcıya çatdırıldı`, "success");
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]); setCategories([]); setPicked([]); setPlaces([]); setWantedAt(""); setPeople("");
      if (r.outreachCount) toast(`Saytda olmayan ${r.outreachCount} mağazaya yoxlamadan sonra SMS ilə xəbər veriləcək`, "success");
      onCreated?.(r.tender.id);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="w-full grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] gap-x-5 gap-y-4 items-start">
      {/* SOL (yuxarı): növ, yer, tip */}
      <div className="lg:col-start-1 lg:row-start-1">
      {/* Sorğunun növü */}
      <div className="tx-seg inline-grid grid-cols-4 gap-1 p-1 bg-input-bg border border-card-border max-w-full" role="tablist" aria-label="Sorğunun növü">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => switchMode(m.id)}
            className={`h-9 px-3 sm:px-6 text-sm font-bold transition ${mode === m.id ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{m.label}</button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted">{info.hint}</p>

      {/* 1 · Harada */}
      <div className="mt-4 rounded-2xl border border-card-border bg-card p-3">
        <p className={STEP}><span className={NUM}>1</span>Harada axtaraq?</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={near ? "" : countrywide ? ALL_CITIES : city} onChange={(e) => pickCity(e.target.value)} aria-label="Şəhər"
            className="h-10 min-w-[10rem] rounded-xl border border-card-border bg-input-bg px-3 text-sm font-semibold outline-none focus:border-[var(--brand-from)]">
            {near && <option value="" disabled>Şəhər seçin</option>}
            <option value={ALL_CITIES}>Bütün şəhərlər</option>
            {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <span className="text-xs text-muted">və ya</span>
          <button type="button" onClick={nearMe} disabled={geoBusy} aria-pressed={!!near}
            className={`h-10 px-4 rounded-xl border text-sm font-bold transition disabled:opacity-60 ${near ? "border-[var(--brand-from)] bg-[var(--brand-from)]/10 text-[var(--brand-to)]" : "border-card-border hover:border-[var(--brand-from)]"}`}>
            {geoBusy ? "Yeriniz təyin olunur…" : near ? "📍 Mənə yaxın ✓" : "📍 Mənə yaxın"}
          </button>
          {near && (
            <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">Radius
              <select value={near.radiusKm} onChange={(e) => { setNear({ ...near, radiusKm: Number(e.target.value) }); resetPicks(); }} aria-label="Radius"
                className="h-10 rounded-xl border border-card-border bg-input-bg px-2 text-sm font-semibold text-foreground outline-none">
                {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* 2 · Mağaza tipi */}
      <div ref={catRef} className="mt-3 rounded-2xl border border-card-border bg-card p-3">
        <p className={STEP}><span className={NUM}>2</span>{buy ? "Hansı obyektləri axtarırsınız?" : "Malınız hansı sahədə alanlara getsin?"}</p>
        <p className="mt-0.5 mb-2 text-xs text-muted">Qrupa toxunun və bir və ya bir neçə tip seçin (ən çox {TENDER_MAX_CATEGORIES}) — uyğun obyektlər aşağıda xəritədə görünəcək.</p>
        <StoreTypePicker value={categories} onChange={setCategories} max={TENDER_MAX_CATEGORIES} label="Mağaza tipləri" />
      </div>

      </div>

      {/* SAĞ: xəritə — həmişə görünür (kompüterdə səhifə sürüşəndə yerində qalır); telefonda tipdən sonra gəlir */}
      <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-32">
        <p className={`${STEP} mb-2`}><span className={NUM}>3</span>Obyektləri işarələyin — tək-tək və ya hamısını</p>
        <TenderObjectPicker kind={kind} catKey={catKey} city={city} allCountry={countrywide} near={near}
          token={token} value={picked} onChange={setPicked} places={places} onPlaces={setPlaces} invite={buy} />
      </div>

      {/* SOL (aşağı): sorğunun özü */}
      <div className="lg:col-start-1 lg:row-start-2">
      {/* 4 · Sorğunun özü */}
      <p className={STEP}><span className={NUM}>4</span>Sorğunuzu yazın</p>
      <div className="mt-2 flex items-center gap-2 h-14 px-4 rounded-2xl border border-card-border bg-card shadow-lg shadow-black/5 transition focus-within:border-[var(--brand-from)] focus-within:ring-4 focus-within:ring-[var(--brand-from)]/15">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoComplete="off" aria-label="Sorğunun adı"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder={info.ask}
          className="tx-bare flex-1 min-w-0 h-full bg-transparent border-0 text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
      </div>

      {/* Birgə alış: eyni məhsul üçün açıq sorğu varsa, haqq ödəmədən ona qoşulmaq olar */}
      {mode === "BUY" && similar.length > 0 && (
        <div className="mt-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3">
          <p className="text-sm font-bold">👥 Bu məhsul üçün artıq açıq sorğu var — pulsuz qoşulun</p>
          <p className="text-xs text-muted mt-0.5">Yeni sorğu açmaq əvəzinə başqasının sorğusuna qoşulun: haqq ödəmirsiniz, alıcı çox olduqca satıcılar qiyməti endirir və siz də eyni qiymətə alırsınız.</p>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {similar.map((s) => (
              <li key={s.id}>
                <Link href={`/sorgu/${s.id}`} className="flex items-center gap-3 rounded-xl border border-card-border bg-card px-3 py-2 hover:border-[var(--brand-from)] transition">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-sm truncate">{s.title}</span>
                    <span className="block text-xs text-muted truncate">📍 {s.city} · {s.buyers ?? 1} alıcı · {s.totalQuantity ?? s.quantity} ədəd · {s.bidCount} təklif{s.bestPrice != null ? ` · ən ucuz ${money(s.bestPrice)}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-xs font-bold text-[var(--brand-to)]">{s.joined ? "Qoşulmusunuz →" : "Qoşul →"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
        {(mode === "BOOKING" || mode === "RESERVE") && (
          <label className={`${CELL} col-span-2 sm:col-span-1`}><span className={CAP}>{mode === "BOOKING" ? "Nə vaxta (tarix və saat)" : "Nə vaxt götürəcəksiniz"}</span>
            <input type="datetime-local" value={wantedAt} onChange={(e) => setWantedAt(e.target.value)} className={CTRL} />
          </label>
        )}
        {mode === "BOOKING" && (
          <label className={CELL}><span className={CAP}>Neçə nəfər</span>
            <input value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="məs. 4" className={`${CTRL} placeholder:font-normal`} />
          </label>
        )}
        {mode !== "BOOKING" && (
          <label className={CELL}><span className={CAP}>Vəziyyət</span>
            <select value={condition} onChange={(e) => setCondition(e.target.value)} className={CTRL}>
              {buy && <option value="ANY">Hamısı</option>}
              <option value="NEW">Yeni</option>
              <option value="USED">İşlənmiş</option>
            </select>
          </label>
        )}
        <label className={CELL}><span className={CAP}>{buy ? "Büdcə (istəyə görə)" : "Satış qiyməti"}</span>
          <span className="flex items-center gap-1">
            <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={buy ? "limitsiz" : "1500"} className={`${CTRL} placeholder:font-normal`} />
            <span className="text-sm text-muted">₼</span>
          </span>
        </label>
        {mode !== "BOOKING" && (
          <label className={CELL}><span className={CAP}>Say</span>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={CTRL} />
          </label>
        )}
        <div className={`${CELL} col-span-2 sm:col-span-3`}><span className={CAP}>Müddət — cavablar nə qədər qəbul olunsun</span>
          <div className="tx-seg mt-0.5 grid grid-cols-4 gap-1 p-1 bg-input-bg border border-card-border" role="radiogroup" aria-label="Müddət">
            {DURATION_PRESETS.map((d) => (
              <button key={d.minutes} type="button" role="radio" aria-checked={minutes === d.minutes} onClick={() => setMinutes(d.minutes)}
                className={`h-8 text-xs sm:text-sm font-bold transition ${minutes === d.minutes ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{d.label}</button>
            ))}
          </div>
        </div>
        <label className={`${CELL} col-span-2 sm:col-span-3`}><span className={CAP}>Qeyd — ətraflı</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3}
            placeholder={mode === "BOOKING" ? "İstəklərinizi yazın: pəncərə yanı, uşaq oturacağı, hansı xidmət…" : mode === "RESERVE" ? "Hansı model, ölçü, rəng — və nə qədər saxlasınlar" : buy ? "Nə istədiyinizi ətraflı yazın: model, rəng, yaddaş, zəmanət, çatdırılma…" : "Malı ətraflı təsvir edin: model, vəziyyəti, komplekt, batareya, qüsurlar…"}
            className={`${CTRL} !font-normal resize-y min-h-[64px] leading-relaxed`} />
        </label>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
        <button type="button" onClick={() => fileRef.current?.click()}
          className="col-span-2 sm:col-span-3 min-h-[48px] px-3 border border-dashed border-input-border bg-card text-sm font-semibold hover:border-[var(--brand-from)] transition truncate">
          {files.length ? `${files.length} şəkil seçildi` : buy ? "+ Şəkil əlavə et (istəyə görə)" : "+ Malın şəklini əlavə et"}
        </button>
      </div>

      {/* Sorğu kimə çatacaq */}
      {(picked.length > 0 || places.length > 0) ? (
        <p className="mt-2 rounded-2xl border border-card-border bg-card px-3 py-2.5 text-sm">
          <b>Sorğu işarələdiyiniz {picked.length + places.length} obyektə gedəcək</b>
          {places.length > 0 && <> — onlardan {places.length}-i saytda yoxdur, onlara yoxlamadan sonra SMS ilə xəbər veriləcək</>}.
          {!picked.length && !near && reachNow ? <> Saytdakı obyekt işarələmədiyiniz üçün sorğu seçdiyiniz tiplərdəki {reachNow} obyektə də gedəcək.</> : null}
        </p>
      ) : near ? (
        <p className="mt-2 rounded-2xl border border-amber-400/60 bg-amber-500/10 px-3 py-2.5 text-sm font-semibold">«Mənə yaxın» rejimində sorğu yalnız xəritədə işarələdiyiniz obyektlərə gedir — «Hamısını işarələ» basın və ya tək-tək seçin.</p>
      ) : reach ? (
        <p className={`mt-2 rounded-2xl border px-3 py-2.5 text-sm font-semibold ${reachNow ? "border-card-border bg-card" : "border-amber-400/60 bg-amber-500/10"}`}>
          {reachNow ? `Heç bir obyekt işarələməmisiniz — sorğu ${wide || !buy ? "bütün ölkədə" : `${city} şəhərində`} seçdiyiniz tiplərdəki ${reachNow} obyektə gedəcək`
            : "Seçdiyiniz tiplərdə saytda hələ obyekt yoxdur — sorğu açıq lentdə görünəcək, amma heç kimə bildiriş getməyəcək"}
        </p>
      ) : null}

      {buy && fee?.required && (
        <p className={`mt-2 rounded-2xl border px-3 py-2.5 text-sm ${fee.paid ? "border-emerald-500/40 bg-emerald-500/10" : "border-card-border bg-card"}`}>
          {fee.paid ? <><b>Sorğu haqqı ödənilib ✓</b> — bu sorğunu göndərə bilərsiniz.</>
            : <><b>Sorğu haqqı: {money(fee.amount)}</b> — hər sorğu üçün bir dəfə ödənilir və qaytarılmır. Başqasının açıq sorğusuna qoşulmaq pulsuzdur.</>}
        </p>
      )}

      <button type="submit" disabled={busy}
        className="mt-3 h-12 w-full sm:w-auto sm:min-w-[16rem] px-8 text-base font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">
        {busy ? "Göndərilir…" : needPay ? `Ödə və göndər · ${money(fee!.amount)}` : mode === "BOOKING" ? "Bron sorğusunu göndər" : mode === "RESERVE" ? "Rezerv sorğusunu göndər" : buy ? "Sorğunu göndər" : "Satışa çıxar"}
      </button>

      <p className="mt-3 text-xs text-muted">
        {mode === "BOOKING" ? "Obyektlər cavab və qiymətini yazır. Vaxt bitəndə ən yaxşı 3 cavabdan birini özünüz seçirsiniz."
          : mode === "RESERVE" ? "Mağazalar malın olub-olmadığını və qiymətini yazır. Vaxt bitəndə ən yaxşı 3 cavabdan birini özünüz seçirsiniz."
          : buy ? "Satıcılar qiymət və şərtlərini yazır. Vaxt bitəndə ən yaxşı 3 təklifdən birini özünüz seçirsiniz; seçməsəniz ən ucuz təklif qazanır."
          : "Alıcılar qiymət verir. Vaxt bitəndə ən yaxşı 3 təklifdən birini özünüz seçirsiniz; seçməsəniz ən yüksək təklif qazanır."}
        {" "}Telefon nömrəniz göstərilmir.
      </p>
      </div>
    </form>
  );
}
