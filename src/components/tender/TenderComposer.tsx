"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { AZ_CITIES } from "@/lib/cities";
import { CATEGORIES } from "@/lib/categories";
import { DURATIONS, type TenderKind } from "@/lib/tender";

// Sorğuya uyğun olmayan kateqoriyalar (əmlak, iş, xidmət və s. ayrıca axınlardır).
const SKIP = new Set(["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"]);
const CATS = CATEGORIES.filter((c) => !SKIP.has(c.name)).map((c) => c.name);

const LABEL = "block text-[11px] font-semibold uppercase tracking-wide text-muted mb-1.5";
const FIELD = "w-full h-11 px-3.5 bg-input-bg border border-input-border text-sm outline-none transition focus:border-[var(--brand-from)] focus:ring-2 focus:ring-[var(--brand-from)]/20";

/** Sorğu forması — «Almaq istəyirəm» / «Satmaq istəyirəm». Ekranın tam enini tutur. */
export default function TenderComposer({ onCreated }: { onCreated?: () => void }) {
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
  const [hours, setHours] = useState(4);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const buy = kind === "BUY";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !token) { toast("Sorğu göndərmək üçün daxil olun", "error"); router.push("/"); return; }
    if (title.trim().length < 3) { toast("Məhsulun adını yazın", "error"); return; }
    if (!buy && !(Number(askPrice) > 0)) { toast("Başlanğıc qiyməti yazın", "error"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", kind); fd.set("title", title.trim()); fd.set("category", category); fd.set("city", city);
      fd.set("condition", buy ? condition : condition === "ANY" ? "USED" : condition);
      fd.set("quantity", quantity || "1"); fd.set("durationHours", String(hours));
      if (askPrice) fd.set("askPrice", askPrice);
      if (details.trim()) fd.set("details", details.trim());
      if (!buy) files.slice(0, 5).forEach((f) => fd.append("images", f));
      const r = await fetch(`${API}/tenders`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }).then((x) => x.json());
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return; }
      toast(buy ? `Sorğu göndərildi — ${r.targetCount} satıcıya çatdırıldı` : `Satışa çıxarıldı — ${r.targetCount} alıcıya çatdırıldı`, "success");
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]);
      onCreated?.();
      router.push(`/sorgu/${r.tender.id}`);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="rounded-3xl border border-card-border bg-card shadow-sm overflow-hidden">
      {/* Başlıq zolağı: növ seçimi + müddət */}
      <div className="flex flex-wrap items-center gap-3 px-4 sm:px-6 py-3.5 border-b border-card-border bg-input-bg/40">
        <div className="tx-seg inline-grid grid-cols-2 gap-1 p-1 bg-card border border-card-border w-full sm:w-auto">
          {(["BUY", "SELL"] as TenderKind[]).map((k) => (
            <button key={k} type="button" onClick={() => { setKind(k); if (k === "SELL" && condition === "ANY") setCondition("USED"); }}
              className={`h-10 px-5 text-sm font-bold whitespace-nowrap transition ${kind === k ? "text-white shadow bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "text-muted hover:text-foreground"}`}>
              {k === "BUY" ? "Almaq istəyirəm" : "Satmaq istəyirəm"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          <span className="text-xs font-semibold text-muted">Müddət</span>
          <div className="tx-seg inline-flex gap-1 p-1 bg-card border border-card-border">
            {DURATIONS.map((h) => (
              <button key={h} type="button" onClick={() => setHours(h)}
                className={`h-8 px-3 text-xs font-bold transition ${hours === h ? "text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "text-muted hover:text-foreground"}`}>
                {h} saat
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        {/* Əsas sətir: ad + kateqoriya + şəhər + vəziyyət + qiymət + say */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="col-span-2 lg:col-span-4">
            <label className={LABEL}>{buy ? "Nə almaq istəyirsiniz?" : "Nə satırsınız?"}</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoComplete="off"
              placeholder={buy ? "məs. iPhone 17 Pro Max 256GB" : "məs. iPhone 15 Pro 128GB"} className={`${FIELD} font-semibold`} />
          </div>
          <div className="lg:col-span-2">
            <label className={LABEL}>Kateqoriya</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={FIELD}>
              {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className={LABEL}>Şəhər</label>
            <select value={city} onChange={(e) => setCity(e.target.value)} className={FIELD}>
              {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className={LABEL}>Vəziyyət</label>
            <select value={condition} onChange={(e) => setCondition(e.target.value)} className={FIELD}>
              {buy && <option value="ANY">Fərq etmir</option>}
              <option value="NEW">Yeni</option>
              <option value="USED">İşlənmiş</option>
            </select>
          </div>
          <div className="lg:col-span-1">
            <label className={LABEL}>{buy ? "Büdcə" : "Qiymət"}</label>
            <div className="relative">
              <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={buy ? "—" : "1500"} className={`${FIELD} pr-7`} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">₼</span>
            </div>
          </div>
          <div className="lg:col-span-1">
            <label className={LABEL}>Say</label>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={FIELD} />
          </div>
        </div>

        {/* İkinci sətir: təfərrüat + şəkil + göndər */}
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className={buy ? "lg:col-span-9" : "lg:col-span-7"}>
            <label className={LABEL}>Təfərrüat <span className="normal-case font-medium">(istəyə görə)</span></label>
            <input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000}
              placeholder={buy ? "rəng, yaddaş, zəmanət…" : "vəziyyəti, komplekt, batareya…"} className={FIELD} />
          </div>
          {!buy && (
            <div className="lg:col-span-2">
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
              <button type="button" onClick={() => fileRef.current?.click()}
                className="w-full h-11 px-3 border border-dashed border-input-border bg-input-bg text-sm font-semibold hover:border-[var(--brand-from)] transition truncate">
                {files.length ? `${files.length} şəkil seçildi` : "+ Şəkil əlavə et"}
              </button>
            </div>
          )}
          <div className="lg:col-span-3">
            <button type="submit" disabled={busy}
              className="w-full h-11 text-white font-bold text-sm bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition shadow-md shadow-[var(--brand-to)]/25">
              {busy ? "Göndərilir…" : buy ? "Sorğunu göndər" : "Satışa çıxar"}
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted">
          {buy
            ? `${city} şəhərindəki «${category}» satıcıları ${hours} saat ərzində qiymət verir — ən ucuz təklif qazanır.`
            : `Alıcılar ${hours} saat ərzində qiymət verir — ən yüksək təklif qazanır.`}
          {" "}Telefon nömrəniz göstərilmir.
        </p>
      </div>
    </form>
  );
}
