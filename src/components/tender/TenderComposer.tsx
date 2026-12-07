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

/** Əsas səhifənin mərkəzi: «Almaq istəyirəm» / «Satmaq istəyirəm» forması. */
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
  const [more, setMore] = useState(false);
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
      toast(buy ? `Sorğu göndərildi — ${r.targetCount} satıcıya çatdırıldı` : `Satış elanı açıldı — ${r.targetCount} alıcıya çatdırıldı`, "success");
      setTitle(""); setDetails(""); setAskPrice(""); setFiles([]);
      onCreated?.();
      router.push(`/sorgu/${r.tender.id}`);
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  const field = "w-full px-3.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-sm outline-none focus:border-[var(--brand-from)] focus:ring-2 focus:ring-[var(--brand-from)]/25 transition";
  return (
    <form onSubmit={submit} className="rounded-3xl border border-card-border bg-card/90 backdrop-blur-xl shadow-2xl shadow-[var(--brand-to)]/10 p-4 sm:p-6">
      {/* Almaq / Satmaq */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-input-bg border border-card-border mb-4">
        {(["BUY", "SELL"] as TenderKind[]).map((k) => (
          <button key={k} type="button" onClick={() => { setKind(k); if (k === "SELL" && condition === "ANY") setCondition("USED"); }}
            className={`py-2.5 rounded-xl text-sm font-bold transition ${kind === k ? "text-white shadow-lg bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "text-muted hover:text-foreground"}`}>
            {k === "BUY" ? "🛒 Almaq istəyirəm" : "💰 Satmaq istəyirəm"}
          </button>
        ))}
      </div>

      <label className="block text-xs font-semibold text-muted mb-1.5">{buy ? "Nə almaq istəyirsiniz?" : "Nə satırsınız?"}</label>
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoComplete="off"
        placeholder={buy ? "məs. iPhone 17 Pro Max 256GB" : "məs. iPhone 15 Pro 128GB, ideal vəziyyətdə"}
        className={`${field} text-base font-semibold py-3.5`} />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3">
        <div>
          <label className="block text-[11px] font-semibold text-muted mb-1">Kateqoriya</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-muted mb-1">Şəhər</label>
          <select value={city} onChange={(e) => setCity(e.target.value)} className={field}>
            {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-muted mb-1">Vəziyyət</label>
          <select value={condition} onChange={(e) => setCondition(e.target.value)} className={field}>
            {buy && <option value="ANY">Fərq etmir</option>}
            <option value="NEW">Yeni</option>
            <option value="USED">İşlənmiş</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-muted mb-1">{buy ? "Maks. büdcə (istəyə görə)" : "Başlanğıc qiymət"}</label>
          <div className="relative">
            <input value={askPrice} onChange={(e) => setAskPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={buy ? "—" : "məs. 1500"} className={`${field} pr-8`} />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">₼</span>
          </div>
        </div>
      </div>

      {/* Müddət */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-muted mr-1">Təklif müddəti:</span>
        {DURATIONS.map((h) => (
          <button key={h} type="button" onClick={() => setHours(h)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${hours === h ? "border-transparent text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]" : "border-card-border bg-input-bg text-foreground/80 hover:border-[var(--brand-from)]"}`}>
            {h} saat
          </button>
        ))}
        <button type="button" onClick={() => setMore((v) => !v)} className="ml-auto text-xs font-semibold text-[var(--brand-to)] hover:opacity-80">
          {more ? "− Az göstər" : "+ Əlavə məlumat"}
        </button>
      </div>

      {(more || !buy) && (
        <div className="mt-3 grid sm:grid-cols-[1fr_120px] gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-muted mb-1">Təfərrüat (rəng, yaddaş, zəmanət…)</label>
            <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={2} className={`${field} resize-none`} placeholder={buy ? "məs. Natural Titanium, rəsmi zəmanətli, qutusu açılmamış" : "məs. 1 il işlənib, batareya 92%, qutusu və adapteri var"} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-muted mb-1">Say</label>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={field} />
          </div>
        </div>
      )}

      {!buy && (
        <div className="mt-3">
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
          <button type="button" onClick={() => fileRef.current?.click()} className="px-3.5 py-2 rounded-xl border border-dashed border-card-border bg-input-bg text-xs font-semibold hover:border-[var(--brand-from)] transition">
            📷 {files.length ? `${files.length} şəkil seçildi` : "Şəkil əlavə et (5-ə qədər)"}
          </button>
        </div>
      )}

      <button type="submit" disabled={busy}
        className="mt-4 w-full py-3.5 rounded-2xl text-white font-bold text-[15px] bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition shadow-lg shadow-[var(--brand-to)]/30">
        {busy ? "Göndərilir…" : buy ? "Sorğunu satıcılara göndər" : "Satışa çıxar"}
      </button>
      <p className="mt-2.5 text-[11px] text-muted text-center">
        {buy
          ? `${city} şəhərindəki «${category}» satıcıları ${hours} saat ərzində qiymət verəcək — ən ucuz təklif qazanır.`
          : `Alış pəncərəsi açıq olan mağazalar və alıcılar ${hours} saat ərzində qiymət verəcək — ən yüksək təklif qazanır.`}
        {" "}Telefon nömrəniz heç kimə göstərilmir.
      </p>
    </form>
  );
}
