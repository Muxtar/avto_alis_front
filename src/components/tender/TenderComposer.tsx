"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { AZ_CITIES } from "@/lib/cities";
import { CATEGORIES } from "@/lib/categories";
import { DURATION_MAX, DURATION_MIN, DURATION_UNITS, toMinutes, type DurationUnit, type TenderKind } from "@/lib/tender";

// Sorğuya uyğun olmayan kateqoriyalar (əmlak, iş, xidmət və s. ayrıca axınlardır).
const SKIP = new Set(["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"]);
const CATS = CATEGORIES.filter((c) => !SKIP.has(c.name)).map((c) => c.name);

const CELL = "flex flex-col gap-1 rounded-2xl border border-card-border bg-card px-3 py-2 transition focus-within:border-[var(--brand-from)]";
const CAP = "text-[10px] font-semibold uppercase tracking-wide text-muted";
const CTRL = "w-full min-w-0 bg-transparent border-0 p-0 text-sm font-semibold outline-none";

/** Sorğu pəncərəsi: böyük axtarış sətri + altında süzgəclər. Mərkəzdə dayanır. */
export default function TenderComposer({ onCreated }: { onCreated?: (id: number) => void }) {
  const { isLoggedIn, token, user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [kind, setKind] = useState<TenderKind>("BUY");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Elektronika");
  const [city, setCity] = useState<string>((user as { city?: string } | null)?.city || "Bakı");
  const [condition, setCondition] = useState("ANY");
  const [quantity, setQuantity] = useState("1");
  const [askPrice, setAskPrice] = useState("");
  const [details, setDetails] = useState("");
  const [durValue, setDurValue] = useState("4");
  const [durUnit, setDurUnit] = useState<DurationUnit>("hour");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const buy = kind === "BUY";
  const minutes = toMinutes(durValue, durUnit);
  const durOk = minutes >= DURATION_MIN && minutes <= DURATION_MAX;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !token) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.push("/"); return; }
    if (title.trim().length < 3) { toast("Məhsulun adını yazın", "error"); return; }
    if (!buy && !(Number(askPrice) > 0)) { toast("Satış qiymətini yazın", "error"); return; }
    if (!durOk) { toast("Müddət 10 dəqiqədən 7 günə qədər ola bilər", "error"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", kind); fd.set("title", title.trim()); fd.set("category", category); fd.set("city", city);
      fd.set("condition", buy ? condition : condition === "ANY" ? "USED" : condition);
      fd.set("quantity", quantity || "1"); fd.set("durationMinutes", String(minutes));
      if (askPrice) fd.set("askPrice", askPrice);
      if (details.trim()) fd.set("details", details.trim());
      if (!buy) files.slice(0, 5).forEach((f) => fd.append("images", f));
      const r = await fetch(`${API}/tenders`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }).then((x) => x.json());
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return; }
      toast(buy ? `Sorğu göndərildi — ${r.targetCount} satıcıya çatdırıldı` : `Satışa çıxarıldı — ${r.targetCount} alıcıya çatdırıldı`, "success");
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]);
      onCreated?.(r.tender.id);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="w-full max-w-2xl mx-auto">
      {/* Almaq / Satmaq */}
      <div className="flex justify-center">
        <div className="tx-seg inline-grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border">
          {(["BUY", "SELL"] as TenderKind[]).map((k) => (
            <button key={k} type="button" onClick={() => { setKind(k); if (k === "SELL" && condition === "ANY") setCondition("USED"); }}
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
          placeholder={buy ? "Nə almaq istəyirsiniz? məs. iPhone 17 Pro Max" : "Nə satırsınız? məs. iPhone 15 Pro 128GB"}
          className="flex-1 min-w-0 h-full bg-transparent border-0 text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted" />
        <button type="submit" disabled={busy}
          className="shrink-0 h-11 px-5 text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">
          {busy ? "Göndərilir…" : "Göndər"}
        </button>
      </div>

      {/* Süzgəclər */}
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className={CELL}><span className={CAP}>Kateqoriya</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={CTRL}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </label>
        <label className={CELL}><span className={CAP}>Şəhər</span>
          <select value={city} onChange={(e) => setCity(e.target.value)} className={CTRL}>{AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </label>
        <label className={CELL}><span className={CAP}>Vəziyyət</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value)} className={CTRL}>
            {buy && <option value="ANY">Fərq etmir</option>}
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
        <label className={CELL}><span className={CAP}>Say</span>
          <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={CTRL} />
        </label>
        <div className={`${CELL} ${durOk ? "" : "!border-red-400"}`}><span className={CAP}>Müddət</span>
          <span className="flex items-center gap-2">
            <input value={durValue} onChange={(e) => setDurValue(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" aria-label="Müddət" className={`${CTRL} !w-12`} />
            <select value={durUnit} onChange={(e) => setDurUnit(e.target.value as DurationUnit)} aria-label="Vahid" className={CTRL}>
              {DURATION_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
          </span>
        </div>
        <label className={`${CELL} ${buy ? "col-span-2 sm:col-span-3" : "sm:col-span-2"}`}><span className={CAP}>Qeyd (istəyə görə)</span>
          <input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder={buy ? "rəng, yaddaş, zəmanət…" : "vəziyyəti, komplekt, batareya…"} className={`${CTRL} placeholder:font-normal`} />
        </label>
        {!buy && (
          <>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
            <button type="button" onClick={() => fileRef.current?.click()}
              className="col-span-2 sm:col-span-1 min-h-[54px] px-3 border border-dashed border-input-border bg-card text-sm font-semibold hover:border-[var(--brand-from)] transition truncate">
              {files.length ? `${files.length} şəkil seçildi` : "+ Şəkil əlavə et"}
            </button>
          </>
        )}
      </div>

      <p className="mt-3 text-center text-xs text-muted">
        {durOk
          ? buy ? "Satıcılar təyin etdiyiniz müddətdə qiymət verir — ən ucuz təklif qazanır." : "Alıcılar təyin etdiyiniz müddətdə qiymət verir — ən yüksək təklif qazanır."
          : "Müddət 10 dəqiqədən 7 günə qədər ola bilər."}
        {" "}Telefon nömrəniz göstərilmir.
      </p>
    </form>
  );
}
