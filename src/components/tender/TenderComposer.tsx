"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { REQUEST_STORE_GROUPS, TENDER_MAX_CATEGORIES } from "@/lib/storeCategories";
import StoreTypePicker from "@/components/StoreTypePicker";
import TenderObjectPicker, { ALL_CITIES, type NearMe, type PickedPlace } from "@/components/tender/TenderObjectPicker";
import { AZ_CITIES } from "@/lib/cities";
import Link from "next/link";
import { DURATION_PRESETS, money, type TenderCardData, type TenderKind } from "@/lib/tender";

import { loginUrl } from "@/lib/authNav";
type Mode = "BUY" | "SELL" | "BOOKING" | "RESERVE";
const MODES: { id: Mode; label: string; hint: string; find: string; ask: string; send: string }[] = [
  { id: "BUY", label: "Almaq", hint: "Mal və ya xidmət axtarıram — yerlər mənə qiymət yazsın", find: "Nə axtarırsınız? məs. aptek, telefon mağazası", ask: "məs. Samsung S24 Ultra, 256 GB", send: "Sorğunu göndər" },
  { id: "SELL", label: "Satmaq", hint: "Malımı satıram — alan yerlər mənə qiymət versin", find: "Malınızı kim alsın? məs. telefon mağazası", ask: "məs. iPhone 15 Pro 128 GB", send: "Satışa çıxar" },
  { id: "BOOKING", label: "Bron", hint: "Masa, usta və ya salon üçün vaxt tuturam", find: "Harada bron edək? məs. restoran, bərbər", ask: "məs. 4 nəfərlik masa", send: "Bron sorğusunu göndər" },
  { id: "RESERVE", label: "Rezerv", hint: "Malı mənim üçün saxlasınlar — gəlib götürəcəyəm", find: "Hansı mağazada saxlasınlar? məs. idman mağazası", ask: "məs. Nike Air Max, 42 ölçü", send: "Rezerv sorğusunu göndər" },
];
const RADII = [3, 5, 10, 25];
const EXAMPLES = ["aptek", "telefon mağazası", "restoran", "avtoservis", "mebel", "gül mağazası"];
const DRAFT = "tenderDraft";   // ödəniş səhifəsinə gedəndə yazılanlar itməsin

const TYPES = REQUEST_STORE_GROUPS.flatMap((g) => g.types);
const KNOWN = new Set([...TYPES, ...REQUEST_STORE_GROUPS.map((g) => g.name)]);
const fold = (s: string) => s.toLowerCase().replace(/[əıöüşçğ]/g, (c) => ({ ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g" })[c] || c).replace(/[^a-z0-9]+/g, " ").trim();
/** Axtarış sözünə uyğun mağaza tipləri («telefon» → «Telefon və telefon aksesuarları»). */
const guessTypes = (term: string): string[] => {
  const f = fold(term);
  if (f.length < 3) return [];
  return TYPES.filter((t) => fold(t).split(" ").some((w) => w.startsWith(f)) || fold(t).includes(f)).slice(0, 3);
};

const FIELD = "block text-sm font-semibold";
const INPUT = "mt-1 w-full h-11 rounded-xl border border-card-border bg-input-bg px-3 text-sm outline-none focus:border-[var(--brand-from)]";

/**
 * Sorğu pəncərəsi — üç addım, ekranda həmişə biri: axtar (yuxarıdakı sətir) → xəritədə / siyahıda yer seç →
 * qısa sorğu yaz. Sorğunun kateqoriyası axtarış sözündən və ya seçilmiş yerlərdən tapılır; tapılmasa formada soruşulur.
 */
export default function TenderComposer({ onCreated, lead }: {
  onCreated?: (id: number) => void;
  /** İlk sətrin solunda göstərilən element (səhifənin «Gedən / Gələn» keçidi). */
  lead?: React.ReactNode;
}) {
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
  const [term, setTerm] = useState("");
  const [showCats, setShowCats] = useState(false);
  // Ekran: yer seçimi → forma → «göndərildi».
  const [stage, setStage] = useState<"pick" | "form" | "done">("pick");
  const [derived, setDerived] = useState<string[]>([]);   // seçilmiş sayt yerlərinin sahələri
  const [sent, setSent] = useState<{ targets: number; outreach: number } | null>(null);
  const [title, setTitle] = useState("");
  // Sorğunun hansı mağazalara gedəcəyini istifadəçi özü seçir (bir və ya bir neçə mağaza tipi).
  const [categories, setCategories] = useState<string[]>([]);
  const catKey = JSON.stringify(categories);
  const q = term.trim();
  // Sorğunun kateqoriyası: əllə seçilən → axtarış sözündən tapılan → seçilmiş yerlərin sahələri.
  const guessed = guessTypes(q);
  const cats = categories.length ? categories : guessed.length ? guessed : derived.filter((a) => KNOWN.has(a)).slice(0, TENDER_MAX_CATEGORIES);
  const effKey = JSON.stringify(cats);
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
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const buy = kind === "BUY";
  // Sorğu haqqı (yalnız alış sorğusu; tarif admin paneldə, 0 = pulsuz) və oxşar açıq sorğular (pulsuz qoşulmaq üçün).
  const [fee, setFee] = useState<{ amount: number; required: boolean; paid: boolean } | null>(null);
  const [similar, setSimilar] = useState<TenderCardData[]>([]);
  // Ana səhifədən gələn söz və növ: /sorgu?q=aptek&mode=BOOKING
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q0 = (sp.get("q") || "").trim().slice(0, 80);
    const m0 = sp.get("mode");
    if (!q0 && !m0) return;
    const id = setTimeout(() => {
      if (m0 && MODES.some((m) => m.id === m0)) setMode(m0 as Mode);
      if (q0) setTerm(q0);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  // Axtarış sözünə uyğun hazır elanların sayı — «Bazar»a keçid üçün.
  const [ready, setReady] = useState<{ q: string; total: number } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (q.length < 2) { setReady(null); return; }
      fetch(`${API}/listings?search=${encodeURIComponent(q)}&limit=1`, { signal: ctl.signal }).then((x) => x.json())
        .then((r) => setReady({ q, total: Number(r?.total) || 0 })).catch(() => {});
    }, 700);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q]);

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
          setTerm(d.term || ""); setDerived(Array.isArray(d.derived) ? d.derived : []); setStage("form");
        }
      } catch { /* zədəli qaralama — nəzərə alınmır */ }
    }, 0);
    return () => clearTimeout(id);
  }, [token]);

  useEffect(() => {
    const ctl = new AbortController();
    const name = title.trim();
    const id = setTimeout(() => {
      if (mode !== "BUY" || stage !== "form" || name.length < 3 || effKey === "[]") { setSimilar([]); return; }
      fetch(`${API}/tenders/similar?title=${encodeURIComponent(name)}&categories=${encodeURIComponent(effKey)}&city=${encodeURIComponent(city)}`, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => setSimilar(r?.tenders || [])).catch(() => {});
    }, 500);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [mode, stage, title, effKey, city, token]);

  const needPay = buy && !!fee?.required && !fee.paid;
  const pay = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${API}/tenders/fee/pay`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (r?.code === "ALREADY_PAID") { setFee((f) => (f ? { ...f, paid: true } : f)); toast("Haqq artıq ödənilib — sorğunu göndərə bilərsiniz", "success"); return; }
      if (!r?.success || !r.redirectUrl) { toast(r?.message || "Ödəniş başlamadı", "error"); return; }
      sessionStorage.setItem(DRAFT, JSON.stringify({ title, categories, city, condition, quantity, askPrice, details, minutes, countrywide, picked, places, term, derived }));
      window.location.href = r.redirectUrl;
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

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
    if ((m === "SELL") !== (mode === "SELL")) { resetPicks(); setCountrywide(m === "SELL"); setStage("pick"); }
    if (m === "SELL" && condition === "ANY") setCondition("USED");
    setMode(m);
  };
  const info = MODES.find((m) => m.id === mode)!;
  const count = picked.length + places.length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !token) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.replace(loginUrl()); return; }
    if (title.trim().length < 3) { toast("Nə istədiyinizi yazın", "error"); return; }
    if (!buy && !(Number(askPrice) > 0)) { toast("Satış qiymətini yazın", "error"); return; }
    if (!cats.length) { toast("Sorğunun sahəsini seçin", "error"); return; }
    if (needPay) { await pay(); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", kind); fd.set("title", title.trim()); fd.set("categories", effKey); fd.set("city", city);
      fd.set("condition", mode === "BOOKING" ? "ANY" : buy ? condition : condition === "ANY" ? "USED" : condition);
      if (mode === "BOOKING" || mode === "RESERVE") {
        fd.set("purpose", mode);
        if (wantedAt) fd.set("wantedAt", new Date(wantedAt).toISOString());
        if (mode === "BOOKING" && people) fd.set("people", people);
      }
      fd.set("quantity", mode === "BOOKING" ? "1" : quantity || "1"); fd.set("durationMinutes", String(minutes));
      if (askPrice) fd.set("askPrice", askPrice);
      if (details.trim()) fd.set("details", details.trim());
      if (buy && countrywide) fd.set("countrywide", "1");
      if (picked.length) fd.set("objects", JSON.stringify(picked));
      if (buy && places.length) fd.set("places", JSON.stringify(places));
      files.slice(0, 5).forEach((f) => fd.append("images", f));
      const r = await fetch(`${API}/tenders`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }).then((x) => x.json());
      if (r.needsFee) { setFee({ amount: r.amount, required: true, paid: false }); toast(r.message, "error"); return; }
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return; }
      if (buy) setFee((f) => (f?.required ? { ...f, paid: false } : f));   // haqq bu sorğuya xərcləndi
      setSent({ targets: r.targetCount || 0, outreach: r.outreachCount || 0 }); setStage("done");
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]); setPicked([]); setPlaces([]); setWantedAt(""); setPeople(""); setDerived([]);
      onCreated?.(r.tender.id);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };
  const again = () => { setSent(null); setStage("pick"); setTerm(""); setCategories([]); };

  const panel = stage === "done" && sent ? (
    <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
      <p className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-2xl font-bold text-white">✓</p>
      <h2 className="mt-3 text-lg font-extrabold">{sent.targets ? `Sorğunuz ${sent.targets} yerə getdi` : "Sorğunuz yerləşdirildi"}</h2>
      <p className="mt-1 text-sm text-muted">
        {sent.outreach ? `Saytda olmayan ${sent.outreach} yerə yoxlamadan sonra SMS ilə xəbər veriləcək. ` : ""}
        {sent.targets || sent.outreach ? "Cavablar gəldikcə sizə bildiriş gələcək." : "Hələ uyğun yer yoxdur — sorğu açıq lentdə görünür."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => document.getElementById("cavablar")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="h-11 px-5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110">Cavablara bax</button>
        <button type="button" onClick={again} className="h-11 px-5 rounded-xl border border-card-border bg-card text-sm font-bold hover:border-[var(--brand-from)]">Yeni sorğu</button>
      </div>
    </div>
  ) : stage === "form" ? (
    <form onSubmit={submit} className="rounded-2xl border border-card-border bg-card p-4">
      <button type="button" onClick={() => setStage("pick")} className="text-sm font-bold text-[var(--brand-to)] hover:underline">← Yerlərə qayıt</button>
      <h2 className="mt-2 text-lg font-extrabold">Sorğunuzu yazın</h2>
      <p className="text-sm text-muted">{count ? `${count} yerə gedəcək` : "Seçilmiş yer yoxdur — sorğu açıq lentdə görünəcək"}{places.length ? ` · ${places.length}-nə SMS ilə` : ""}</p>

      <label className={`${FIELD} mt-4`}>{mode === "SELL" ? "Nə satırsınız?" : mode === "BOOKING" ? "Nə bron edirsiniz?" : mode === "RESERVE" ? "Nəyi saxlasınlar?" : "Nə istəyirsiniz?"}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoComplete="off" autoFocus aria-label="Sorğunun adı"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder={info.ask} className={`${INPUT} h-12 text-base`} />
      </label>

      {/* Birgə alış: eyni məhsul üçün açıq sorğu varsa, haqq ödəmədən ona qoşulmaq olar */}
      {mode === "BUY" && similar.length > 0 && (
        <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
          <p className="text-sm font-bold">Bu məhsul üçün açıq sorğu var — pulsuz qoşula bilərsiniz</p>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {similar.map((s) => (
              <li key={s.id}>
                <Link href={`/sorgu/${s.id}`} className="flex items-center gap-3 rounded-xl border border-card-border bg-card px-3 py-2 hover:border-[var(--brand-from)] transition">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-sm truncate">{s.title}</span>
                    <span className="block text-xs text-muted truncate">{s.city} · {s.buyers ?? 1} alıcı · {s.bidCount} təklif{s.bestPrice != null ? ` · ən ucuz ${money(s.bestPrice)}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-[var(--brand-to)]">{s.joined ? "Qoşulmusunuz →" : "Qoşul →"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(mode === "BOOKING" || mode === "RESERVE") && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className={`${FIELD} ${mode === "BOOKING" ? "" : "col-span-2"}`}>{mode === "BOOKING" ? "Tarix və saat" : "Nə vaxt götürəcəksiniz?"}
            <input type="datetime-local" value={wantedAt} onChange={(e) => setWantedAt(e.target.value)} className={INPUT} />
          </label>
          {mode === "BOOKING" && (
            <label className={FIELD}>Neçə nəfər
              <input value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="məs. 4" className={INPUT} />
            </label>
          )}
        </div>
      )}
      {!buy && (
        <label className={`${FIELD} mt-3`}>Satış qiyməti (₼)
          <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="1500" className={INPUT} />
        </label>
      )}

      <label className={`${FIELD} mt-3`}>Qeyd <span className="font-normal text-muted">(istəyə görə)</span>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={2}
          placeholder={mode === "BOOKING" ? "məs. pəncərə yanı, uşaq oturacağı" : buy ? "məs. rəng, model, zəmanət, çatdırılma" : "məs. vəziyyəti, komplekt, qüsurlar"}
          className={`${INPUT} h-auto py-2 resize-y min-h-[64px] leading-relaxed`} />
      </label>

      {/* Sahə: tapılıbsa bir sətir, tapılmayıbsa soruşulur */}
      {cats.length ? (
        <p className="mt-3 text-sm text-muted">Sahə: <span className="text-foreground">{cats.join(", ")}</span> · <button type="button" onClick={() => { setShowCats(true); setCategories(cats); }} className="font-bold text-[var(--brand-to)] hover:underline">dəyiş</button></p>
      ) : null}
      {(!cats.length || showCats) && (
        <div className="mt-3">
          <p className={FIELD}>Sorğu hansı sahəyə aiddir?</p>
          <div className="mt-1"><StoreTypePicker value={categories} onChange={setCategories} max={TENDER_MAX_CATEGORIES} label="Mağaza tipləri" /></div>
        </div>
      )}

      <details className="mt-3 rounded-xl border border-card-border">
        <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-bold">Əlavə seçimlər</summary>
        <div className="grid grid-cols-2 gap-3 px-3 pb-3">
          {buy && (
            <label className={FIELD}>Büdcə (₼)
              <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="limitsiz" className={INPUT} />
            </label>
          )}
          {mode !== "BOOKING" && (
            <label className={FIELD}>Vəziyyət
              <select value={condition} onChange={(e) => setCondition(e.target.value)} className={INPUT}>
                {buy && <option value="ANY">Fərq etmir</option>}
                <option value="NEW">Yeni</option>
                <option value="USED">İşlənmiş</option>
              </select>
            </label>
          )}
          {mode !== "BOOKING" && (
            <label className={FIELD}>Say
              <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={INPUT} />
            </label>
          )}
          <label className={FIELD}>Cavab müddəti
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={INPUT}>
              {DURATION_PRESETS.map((d) => <option key={d.minutes} value={d.minutes}>{d.label}</option>)}
            </select>
          </label>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
          <button type="button" onClick={() => fileRef.current?.click()}
            className="col-span-2 h-11 rounded-xl border border-dashed border-input-border text-sm font-semibold hover:border-[var(--brand-from)] transition truncate">
            {files.length ? `${files.length} şəkil seçildi` : "+ Şəkil əlavə et"}
          </button>
        </div>
      </details>

      {buy && fee?.required && (
        <p className="mt-3 text-sm text-muted">{fee.paid ? "Sorğu haqqı ödənilib ✓" : <>Sorğu haqqı: <b className="text-foreground">{money(fee.amount)}</b> · qaytarılmır</>}</p>
      )}

      <button type="submit" disabled={busy}
        className="mt-4 h-12 w-full rounded-xl text-base font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">
        {busy ? "Göndərilir…" : needPay ? `Ödə və göndər · ${money(fee!.amount)}` : info.send}
      </button>
      <p className="mt-2 text-xs text-muted">Telefon nömrəniz göstərilmir.{" "}
        <span className="underline decoration-dotted cursor-help" title={buy ? "Yerlər qiymət və şərtlərini yazır. Vaxt bitəndə ən yaxşı 3 cavabdan birini özünüz seçirsiniz; seçməsəniz ən ucuz təklif qazanır." : "Alıcılar qiymət verir. Vaxt bitəndə ən yaxşı 3 təklifdən birini özünüz seçirsiniz; seçməsəniz ən yüksək təklif qazanır."}>Necə işləyir? ⓘ</span>
      </p>
    </form>
  ) : null;

  return (
    <div className="w-full">
      {/* Sorğunun növü — «Almaq» əsasdır, qalanları sakit görünür */}
      {/* İlk sətir: səhifənin «Sorğu göndər / Gələn sorğular» keçidi; kompüterdə sağda sorğunun növü */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {lead}
        <div className="ml-auto hidden lg:flex items-center gap-1" role="tablist" aria-label="Sorğunun növü">
          <span className="mr-1 text-sm text-muted">Sorğunun növü:</span>
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => switchMode(m.id)} title={m.hint}
              className={`h-8 px-3 rounded-full text-sm transition ${mode === m.id ? "font-bold border border-card-border bg-card shadow-sm" : "text-muted hover:text-foreground"}`}>{m.label}</button>
          ))}
        </div>
      </div>

      {/* Telefonda: bir cümlə ilə nə etmək lazım olduğu (kompüterdə bunu soldakı üç addım deyir) */}
      <div className="mt-3 lg:hidden">
        <h2 className="text-xl font-extrabold tracking-tight">Nə lazımdır?</h2>
        <p className="mt-0.5 text-sm text-muted">Axtarın, xəritədə yerləri seçin və hamısına bir sorğu göndərin.</p>
      </div>

      {/* Axtarış sətri: nə · harada */}
      <div className="mt-2 flex flex-wrap items-stretch gap-2">
        <div className="flex flex-1 min-w-[min(100%,18rem)] items-center gap-2 h-14 px-4 rounded-2xl border border-card-border bg-card shadow-lg shadow-black/5 transition focus-within:border-[var(--brand-from)] focus-within:ring-4 focus-within:ring-[var(--brand-from)]/15">
          <svg className="w-5 h-5 shrink-0 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={term} onChange={(e) => { setTerm(e.target.value); if (stage !== "pick") setStage("pick"); }} maxLength={60} autoComplete="off" aria-label="Axtarış"
            placeholder={info.find} className="tx-bare flex-1 min-w-0 h-full bg-transparent border-0 text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
          {term && <button type="button" onClick={() => setTerm("")} aria-label="Axtarışı təmizlə" className="text-muted hover:text-foreground">✕</button>}
        </div>
        <select value={near ? "" : countrywide ? ALL_CITIES : city} onChange={(e) => pickCity(e.target.value)} aria-label="Şəhər"
          className="h-14 min-w-[9rem] flex-1 sm:flex-none rounded-2xl border border-card-border bg-card px-3 text-sm font-semibold outline-none focus:border-[var(--brand-from)]">
          {near && <option value="" disabled>Şəhər</option>}
          <option value={ALL_CITIES}>Bütün şəhərlər</option>
          {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" onClick={nearMe} disabled={geoBusy} aria-pressed={!!near}
          className={`h-14 px-4 flex-1 sm:flex-none rounded-2xl border text-sm font-bold transition disabled:opacity-60 ${near ? "border-[var(--brand-from)] bg-[var(--brand-from)]/10 text-[var(--brand-to)]" : "border-card-border bg-card hover:border-[var(--brand-from)]"}`}>
          {geoBusy ? "Təyin olunur…" : near ? "Mənə yaxın ✓" : "Mənə yaxın"}
        </button>
        {near && (
          <select value={near.radiusKm} onChange={(e) => { setNear({ ...near, radiusKm: Number(e.target.value) }); resetPicks(); }} aria-label="Radius"
            className="h-14 rounded-2xl border border-card-border bg-card px-3 text-sm font-semibold outline-none">
            {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        )}
      </div>

      {/* Telefonda: sorğunun növü — başlıqlı, dörd bərabər düymə və seçilənin izahı */}
      <div className="mt-3 lg:hidden">
        <p className="text-sm font-semibold">Sorğunun növü</p>
        <div className="tx-seg mt-1 grid grid-cols-4 gap-1 p-1 bg-input-bg border border-card-border" role="tablist" aria-label="Sorğunun növü">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => switchMode(m.id)}
              className={`h-9 text-sm font-bold transition ${mode === m.id ? "bg-card text-foreground shadow-sm" : "text-muted"}`}>{m.label}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">{info.hint}</p>
      </div>

      {/* Nümunələr və kateqoriya ilə seçim */}
      <div className="mt-3 flex items-center gap-1.5 text-sm overflow-x-auto lg:flex-wrap lg:overflow-visible [scrollbar-width:none]">
        {!q && !categories.length && <span className="shrink-0 text-muted">Məsələn:</span>}
        {!q && !categories.length && EXAMPLES.map((x) => (
          <button key={x} type="button" onClick={() => setTerm(x)} className="shrink-0 h-8 px-3 rounded-full bg-input-bg text-sm whitespace-nowrap hover:bg-[var(--brand-from)]/10 transition">{x}</button>
        ))}
        {categories.map((c) => (
          <button key={c} type="button" onClick={() => setCategories(categories.filter((x) => x !== c))} className="shrink-0 inline-flex h-8 items-center gap-1 px-3 rounded-full bg-[var(--brand-from)]/10 text-sm font-semibold whitespace-nowrap">
            <span className="truncate max-w-[14rem]">{c}</span><span aria-hidden>✕</span>
          </button>
        ))}
        <button type="button" onClick={() => setShowCats((v) => !v)} aria-expanded={showCats}
          className="shrink-0 h-8 px-3 rounded-full border border-card-border text-sm font-semibold whitespace-nowrap hover:border-[var(--brand-from)] transition">
          {showCats ? "Kateqoriyaları gizlət" : "Kateqoriya ilə seç"}
        </button>
        {ready && ready.total > 0 && ready.q === q && (
          <Link href={`/elanlar?search=${encodeURIComponent(q)}`} className="shrink-0 lg:ml-auto h-8 inline-flex items-center px-2 text-sm font-bold whitespace-nowrap text-[var(--brand-to)] hover:underline">
            Bazarda {ready.total} hazır elan var →
          </Link>
        )}
      </div>
      {showCats && stage !== "form" && (
        <div className="mt-2 rounded-2xl border border-card-border bg-card p-3">
          <StoreTypePicker value={categories} onChange={setCategories} max={TENDER_MAX_CATEGORIES} label="Mağaza tipləri" />
        </div>
      )}

      <div className="mt-4">
        <TenderObjectPicker kind={kind} catKey={catKey} term={q} city={city} allCountry={countrywide} near={near}
          token={token} value={picked} onChange={setPicked} places={places} onPlaces={setPlaces} invite={buy}
          onCompose={(areas) => {
            if (!isLoggedIn) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.replace(loginUrl()); return; }
            setDerived(areas); setStage("form");
          }}>
          {panel}
        </TenderObjectPicker>
      </div>
    </div>
  );
}
