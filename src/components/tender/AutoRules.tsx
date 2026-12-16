"use client";
// AVTO-TƏKLİF QAYDALARI — satıcı məhsul üçün qiymət aralığı qoyur (normal və minimum).
// Uyğun alış sorğusu gələndə sistem onun adından normal qiymətlə təklif verir və rəqiblər
// ucuzlaşdırdıqca minimuma qədər addım-addım endirir — satıcı saytda olmasa da.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { REQUEST_STORE_GROUPS } from "@/lib/storeCategories";
import { WARRANTY_AZ, money } from "@/lib/tender";

export interface AutoRule {
  id: number; keywords: string; category: string; startPrice: number; minPrice: number; step: number;
  condition: "NEW" | "USED"; warranty: string; delivery: boolean; message: string | null; isActive: boolean; usedCount: number;
}
const EMPTY = { keywords: "", category: "Elektronika", startPrice: "", minPrice: "", step: "10", condition: "NEW", warranty: "NONE", delivery: false, message: "" };
const FIELD = "h-10 w-full rounded-xl border border-card-border bg-card px-3 text-sm outline-none focus:border-[var(--brand-from)]";
const CAP = "block text-[11px] font-semibold text-muted mb-1";
const num = (v: string) => v.replace(/[^\d.]/g, "");

export default function AutoRules({ onCount }: { onCount?: (active: number) => void }) {
  const { token } = useAuth();
  const { toast } = useToast();
  const [rules, setRules] = useState<AutoRule[]>([]);
  const [form, setForm] = useState<typeof EMPTY & { id?: number }>(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/tenders/auto-rules`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setRules(r.rules || [])).catch(() => {});
  }, [token]);
  useEffect(() => { onCount?.(rules.filter((r) => r.isActive).length); }, [rules, onCount]);

  const req = async (path: string, method: string, body?: unknown) => {
    const r = await fetch(`${API}/tenders/auto-rules${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }).then((x) => x.json()).catch(() => null);
    if (!r?.success) { toast(r?.message || "Xəta baş verdi", "error"); return null; }
    return r;
  };
  const save = async () => {
    if (busy) return;
    const start = Number(form.startPrice), min = Number(form.minPrice);
    if (form.keywords.trim().length < 3) { toast("Məhsulun adını yazın (məs. iphone 17 pro max)", "error"); return; }
    if (!(start > 0) || !(min > 0)) { toast("Normal və minimum qiyməti yazın", "error"); return; }
    if (min > start) { toast("Minimum qiymət normal qiymətdən yuxarı ola bilməz", "error"); return; }
    setBusy(true);
    const r = await req(form.id ? `/${form.id}` : "", form.id ? "PUT" : "POST", { ...form, startPrice: start, minPrice: min, step: Number(form.step) || 10 });
    setBusy(false);
    if (!r) return;
    setRules((p) => (form.id ? p.map((x) => (x.id === r.rule.id ? r.rule : x)) : [r.rule, ...p]));
    setForm(EMPTY);
    toast("Qayda yadda saxlanıldı — uyğun sorğu gələndə sistem özü təklif verəcək", "success");
  };
  const toggle = async (x: AutoRule) => { const r = await req(`/${x.id}`, "PUT", { isActive: !x.isActive }); if (r) setRules((p) => p.map((y) => (y.id === x.id ? r.rule : y))); };
  const remove = async (x: AutoRule) => {
    if (!window.confirm(`«${x.keywords}» qaydası silinsin?`)) return;
    if (await req(`/${x.id}`, "DELETE")) { setRules((p) => p.filter((y) => y.id !== x.id)); if (form.id === x.id) setForm(EMPTY); }
  };
  const edit = (x: AutoRule) => setForm({ id: x.id, keywords: x.keywords, category: x.category, startPrice: String(x.startPrice), minPrice: String(x.minPrice), step: String(x.step), condition: x.condition, warranty: x.warranty, delivery: x.delivery, message: x.message || "" });

  const start = Number(form.startPrice), min = Number(form.minPrice), step = Number(form.step) || 10;
  // Nümunə: rəqib aralığın ortasında qiymət versə, sizin təklif ondan bir addım aşağı düşür.
  const ok = start > 0 && min > 0 && min <= start;
  const rival = ok ? Math.round((start + min) / 2) : 0;
  const mine = ok ? Math.max(min, Math.round((rival - step) * 100) / 100) : 0;

  return (
    <div className="px-4 sm:px-6 py-4 border-b border-card-border bg-[var(--brand-soft)]/40">
      <p className="text-sm font-bold">Avto-təklif — sistem sizin yerinizə qiymət verir</p>
      <p className="text-xs text-muted mt-0.5">
        Satdığınız məhsul üçün normal və minimum qiymət qoyun. Uyğun alış sorğusu gələndə sistem normal qiymətlə təklif verir; rəqib ucuz təklif edəndə qiymətinizi ondan bir addım aşağı salır, amma minimumdan aşağı düşmür. Siz saytda olmasanız da işləyir.
        {" "}Bu mağaza tipində <Link href="/business" className="font-semibold text-[var(--brand-to)] hover:underline">obyektiniz</Link> olmalıdır.
      </p>

      {rules.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rules.map((x) => (
            <li key={x.id} className="rounded-2xl border border-card-border bg-card p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold truncate">{x.keywords}</p>
                  <p className="text-xs text-muted truncate">{x.category} · {x.condition === "NEW" ? "Yeni" : "İşlənmiş"} · {WARRANTY_AZ[x.warranty]}{x.delivery ? " · çatdırılma var" : ""}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${x.isActive ? "bg-emerald-500/15 text-emerald-600" : "bg-input-bg text-muted"}`}>{x.isActive ? "Aktiv" : "Dayandırılıb"}</span>
              </div>
              <p className="mt-2 text-sm font-extrabold tabular-nums">{money(x.startPrice)} <span className="text-muted font-semibold">→</span> {money(x.minPrice)} <span className="text-xs font-semibold text-muted">addım {money(x.step)}</span></p>
              <p className="text-[11px] text-muted">{x.usedCount ? `${x.usedCount} sorğuya avtomatik təklif verilib` : "Hələ uyğun sorğu gəlməyib"}</p>
              <div className="mt-2 flex gap-3 text-xs font-bold">
                <button onClick={() => edit(x)} className="text-[var(--brand-to)] hover:underline">Düzəlt</button>
                <button onClick={() => toggle(x)} className="text-muted hover:text-foreground">{x.isActive ? "Dayandır" : "Aktiv et"}</button>
                <button onClick={() => remove(x)} className="text-red-500 hover:underline ml-auto">Sil</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 rounded-2xl border border-card-border bg-card/70 p-3">
        <p className="text-xs font-bold text-muted">{form.id ? "Qaydanı düzəlt" : "Yeni qayda"}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="sm:col-span-2"><span className={CAP}>Məhsul — sorğuda bu sözlərin hamısı olmalıdır</span>
            <input value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} maxLength={120} placeholder="məs. iphone 17 pro max qırmızı" className={FIELD} />
          </label>
          <label><span className={CAP}>Mağaza tipi</span>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={FIELD}>{REQUEST_STORE_GROUPS.map((g) => <optgroup key={g.name} label={g.name}><option value={g.name}>{g.name} — hamısı</option>{g.types.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>)}</select>
          </label>
          <label><span className={CAP}>Vəziyyət</span>
            <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} className={FIELD}><option value="NEW">Yeni</option><option value="USED">İşlənmiş</option></select>
          </label>
          <label><span className={CAP}>Normal qiymət (ilk təklif), ₼</span>
            <input value={form.startPrice} onChange={(e) => setForm({ ...form, startPrice: num(e.target.value) })} inputMode="decimal" placeholder="2400" className={FIELD} />
          </label>
          <label><span className={CAP}>Minimum qiymət (bundan aşağı düşmür), ₼</span>
            <input value={form.minPrice} onChange={(e) => setForm({ ...form, minPrice: num(e.target.value) })} inputMode="decimal" placeholder="2200" className={FIELD} />
          </label>
          <label><span className={CAP}>Addım — rəqibdən neçə ₼ ucuz</span>
            <input value={form.step} onChange={(e) => setForm({ ...form, step: num(e.target.value) })} inputMode="decimal" placeholder="10" className={FIELD} />
          </label>
          <label><span className={CAP}>Zəmanət</span>
            <select value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} className={FIELD}>{Object.entries(WARRANTY_AZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="sm:col-span-2 lg:col-span-3"><span className={CAP}>Təklifə yazılacaq qeyd (istəyə görə)</span>
            <input value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} maxLength={500} placeholder="məs. qutusu açılmamış, 1 il rəsmi zəmanət" className={FIELD} />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer self-end h-10">
            <input type="checkbox" checked={form.delivery} onChange={(e) => setForm({ ...form, delivery: e.target.checked })} className="w-4 h-4 accent-[var(--brand-from)]" />
            Çatdırılma var
          </label>
        </div>
        {ok && start > min && (
          <p className="mt-3 text-xs text-foreground/80">
            <b>Necə işləyəcək:</b> sistem {money(start)} təklif edir. Rəqib {money(rival)} versə, sizin qiymət {money(mine)} olur; heç kim daha ucuz verməsə, bu qiymətə satılır. Rəqib {money(min)}-dən aşağı düşsə, sistem {money(min)}-də dayanır.
          </p>
        )}
        <div className="mt-3 flex items-center gap-3">
          <button onClick={save} disabled={busy} className="h-10 px-5 text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">{busy ? "Saxlanılır…" : form.id ? "Yadda saxla" : "Qaydanı əlavə et"}</button>
          {form.id && <button onClick={() => setForm(EMPTY)} className="text-sm text-muted hover:text-foreground">Ləğv</button>}
          <span className="text-xs text-muted">Minimum qiymətinizi nə alıcı, nə də rəqiblər görür.</span>
        </div>
      </div>
    </div>
  );
}
