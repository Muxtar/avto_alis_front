"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { TENDER_MAX_CATEGORIES } from "@/lib/storeCategories";
import StoreTypePicker from "@/components/StoreTypePicker";
import TenderObjectPicker, { ALL_CITIES, type PickedPlace } from "@/components/tender/TenderObjectPicker";
import Link from "next/link";
import { DURATION_PRESETS, money, type TenderCardData, type TenderKind } from "@/lib/tender";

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
  const [kind, setKind] = useState<TenderKind>("BUY");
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
      if (!buy || q.length < 3 || catKey === "[]") { setSimilar([]); return; }
      fetch(`${API}/tenders/similar?title=${encodeURIComponent(q)}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(city)}`, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => setSimilar(r?.tenders || [])).catch(() => {});
    }, 500);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [buy, title, catKey, city, token]);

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !token) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.push("/"); return; }
    if (title.trim().length < 3) { toast("Məhsulun adını yazın", "error"); return; }
    if (!buy && !(Number(askPrice) > 0)) { toast("Satış qiymətini yazın", "error"); return; }
    if (!categories.length) { toast(buy ? "Sorğunun hansı mağazalara gedəcəyini seçin" : "Mağaza tipini seçin", "error"); catRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (needPay) { await pay(); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", kind); fd.set("title", title.trim()); fd.set("categories", catKey); fd.set("city", city);
      fd.set("condition", buy ? condition : condition === "ANY" ? "USED" : condition);
      fd.set("quantity", quantity || "1"); fd.set("durationMinutes", String(minutes));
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
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]); setCategories([]); setPicked([]); setPlaces([]);
      if (r.outreachCount) toast(`Saytda olmayan ${r.outreachCount} mağazaya yoxlamadan sonra SMS ilə xəbər veriləcək`, "success");
      onCreated?.(r.tender.id);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="w-full">
      {/* Almaq / Satmaq */}
      <div className="flex">
        <div className="tx-seg inline-grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border">
          {(["BUY", "SELL"] as TenderKind[]).map((k) => (
            <button key={k} type="button" onClick={() => { if (k !== kind) { setPicked([]); setPlaces([]); setCountrywide(k === "SELL"); } setKind(k); if (k === "SELL" && condition === "ANY") setCondition("USED"); }}
              className={`h-9 px-6 text-sm font-bold transition ${kind === k ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>
              {k === "BUY" ? "Almaq" : "Satmaq"}
            </button>
          ))}
        </div>
      </div>

      {/* Əsas sətir */}
      <div className="mt-4 flex items-center gap-2 h-14 pl-4 pr-1.5 rounded-2xl border border-card-border bg-card shadow-lg shadow-black/5 transition focus-within:border-[var(--brand-from)] focus-within:ring-4 focus-within:ring-[var(--brand-from)]/15">
        <svg className="w-5 h-5 shrink-0 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoComplete="off" autoFocus
          placeholder={buy ? "Nə almaq istəyirsiniz? məs. Samsung S24 Ultra" : "Nə satırsınız? məs. iPhone 15 Pro 128GB"}
          className="tx-bare flex-1 min-w-0 h-full bg-transparent border-0 text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
        <button type="submit" disabled={busy}
          className="shrink-0 h-11 px-5 text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">
          {busy ? "Göndərilir…" : needPay ? `Ödə və göndər · ${money(fee!.amount)}` : "Göndər"}
        </button>
      </div>

      {/* Birgə alış: eyni məhsul üçün açıq sorğu varsa, haqq ödəmədən ona qoşulmaq olar */}
      {buy && similar.length > 0 && (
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

      {/* Mağaza tipləri — sorğu yalnız seçilmiş tiplərdəki mağazalara gedir */}
      <div ref={catRef} className="mt-3 rounded-2xl border border-card-border bg-card p-3">
        <p className="text-sm font-bold">{buy ? "Sorğu hansı mağazalara getsin?" : "Malınız hansı sahədə alanlara getsin?"}</p>
        <p className="mt-0.5 mb-2 text-xs text-muted">Qrupa toxunun və bir və ya bir neçə mağaza tipi seçin (ən çox {TENDER_MAX_CATEGORIES}).</p>
        <StoreTypePicker value={categories} onChange={setCategories} max={TENDER_MAX_CATEGORIES} label="Mağaza tipləri" />
      </div>

      {/* Uyğun obyektlər: siyahı + xəritə; şəhər burada seçilir */}
      <TenderObjectPicker kind={kind} catKey={catKey} city={city} onCity={(c) => { if (c === ALL_CITIES) setCountrywide(true); else { setCity(c); setCountrywide(false); } setPicked([]); setPlaces([]); }} allCountry={countrywide}
        token={token} value={picked} onChange={setPicked} places={places} onPlaces={setPlaces} />

      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className={CELL}><span className={CAP}>Vəziyyət</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value)} className={CTRL}>
            {buy && <option value="ANY">Hamısı</option>}
            <option value="NEW">Yeni</option>
            <option value="USED">İşlənmiş</option>
          </select>
        </label>
        <label className={CELL}><span className={CAP}>{buy ? "Büdcə (istəyə görə)" : "Satış qiyməti"}</span>
          <span className="flex items-center gap-1">
            <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={buy ? "limitsiz" : "1500"} className={`${CTRL} placeholder:font-normal`} />
            <span className="text-sm text-muted">₼</span>
          </span>
        </label>
        <label className={`${CELL} col-span-2 sm:col-span-1`}><span className={CAP}>Say</span>
          <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={CTRL} />
        </label>
        <div className={`${CELL} col-span-2 sm:col-span-3`}><span className={CAP}>Müddət — təkliflər nə qədər qəbul olunsun</span>
          <div className="tx-seg mt-0.5 grid grid-cols-4 gap-1 p-1 bg-input-bg border border-card-border" role="radiogroup" aria-label="Müddət">
            {DURATION_PRESETS.map((d) => (
              <button key={d.minutes} type="button" role="radio" aria-checked={minutes === d.minutes} onClick={() => setMinutes(d.minutes)}
                className={`h-8 text-xs sm:text-sm font-bold transition ${minutes === d.minutes ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{d.label}</button>
            ))}
          </div>
        </div>
        <label className={`${CELL} col-span-2 sm:col-span-3`}><span className={CAP}>Qeyd — məhsul haqqında ətraflı</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3}
            placeholder={buy ? "Nə istədiyinizi ətraflı yazın: model, rəng, yaddaş, zəmanət, çatdırılma…" : "Malı ətraflı təsvir edin: model, vəziyyəti, komplekt, batareya, qüsurlar…"}
            className={`${CTRL} !font-normal resize-y min-h-[64px] leading-relaxed`} />
        </label>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
        <button type="button" onClick={() => fileRef.current?.click()}
          className="col-span-2 sm:col-span-3 min-h-[48px] px-3 border border-dashed border-input-border bg-card text-sm font-semibold hover:border-[var(--brand-from)] transition truncate">
          {files.length ? `${files.length} şəkil seçildi` : buy ? "+ İstədiyiniz məhsulun şəkli (istəyə görə)" : "+ Malın şəklini əlavə et"}
        </button>
      </div>

      {/* Sorğu kimə çatacaq */}
      {reach && picked.length > 0 && (
        <p className="mt-2 rounded-2xl border border-card-border bg-card px-3 py-2.5 text-sm font-semibold">
          {buy ? `Sorğu işarələdiyiniz ${picked.length} obyektə gedəcək` : `Bildiriş işarələdiyiniz ${picked.length} obyektə gedəcək`}
        </p>
      )}
      {buy && places.length > 0 && (
        <p className="mt-2 rounded-2xl border border-card-border bg-card px-3 py-2.5 text-sm">
          <b>Saytda olmayan {places.length} mağaza seçilib</b> — onlara yoxlamadan sonra SMS ilə xəbər veriləcək. Cavab verməyə bilərlər.
        </p>
      )}
      {reach && !picked.length && (
        <div className={`mt-2 rounded-2xl border px-3 py-2.5 text-sm ${reachNow ? "border-card-border bg-card" : "border-amber-400/60 bg-amber-500/10"}`}>
          {buy ? (
            <>
              <p className="font-semibold">
                {wide ? `Bütün ölkədə seçdiyiniz tiplər üzrə ${reach.country} obyekt bu sorğunu alacaq`
                  : reach.city ? `${city} şəhərində seçdiyiniz tiplər üzrə ${reach.city} obyekt bu sorğunu alacaq`
                  : `${city} şəhərində seçdiyiniz tiplər üzrə hələ obyekt yoxdur`}
              </p>
              {(reach.country > reach.city || wide) && (
                <label className="mt-1.5 flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
                  <input type="checkbox" checked={countrywide} onChange={(e) => setCountrywide(e.target.checked)} className="w-4 h-4 accent-[var(--brand-from)]" />
                  Bütün Azərbaycana göndər — çatdırılma ilə ({reach.country} obyekt)
                </label>
              )}
              {!reach.country && <p className="mt-1 text-xs text-muted">Sorğu yenə də açıq lentdə görünəcək, amma heç kimə bildiriş getməyəcək.</p>}
            </>
          ) : (
            <p className="font-semibold">{reach.country ? `Bu malı alan ${reach.country} obyektə bildiriş gedəcək` : `Bu sahədə alan obyekt hələ yoxdur — malınız açıq lentdə görünəcək`}</p>
          )}
        </div>
      )}

      {buy && fee?.required && (
        <p className={`mt-2 rounded-2xl border px-3 py-2.5 text-sm ${fee.paid ? "border-emerald-500/40 bg-emerald-500/10" : "border-card-border bg-card"}`}>
          {fee.paid ? <><b>Sorğu haqqı ödənilib ✓</b> — bu sorğunu göndərə bilərsiniz.</>
            : <><b>Sorğu haqqı: {money(fee.amount)}</b> — hər alış sorğusu üçün bir dəfə ödənilir və qaytarılmır. Başqasının açıq sorğusuna qoşulmaq pulsuzdur.</>}
        </p>
      )}

      <p className="mt-3 text-xs text-muted">
        {buy ? "Satıcılar qiymət və şərtlərini yazır. Vaxt bitəndə ən yaxşı 3 təklifdən birini özünüz seçirsiniz; seçməsəniz ən ucuz təklif qazanır."
          : "Alıcılar qiymət verir. Vaxt bitəndə ən yaxşı 3 təklifdən birini özünüz seçirsiniz; seçməsəniz ən yüksək təklif qazanır."}
        {" "}Telefon nömrəniz göstərilmir.
      </p>
    </form>
  );
}
