// SORĞU / TƏKLİF (tender) — ümumi tiplər və köməkçilər. Backend: routes/tenders.ts.
export type TenderKind = "BUY" | "SELL";
export type TenderStatus = "OPEN" | "SELECTING" | "AWARDED" | "COMPLETED" | "EXPIRED" | "CANCELLED" | "FAILED";

export interface TenderCardData {
  id: number; kind: TenderKind; title: string; category: string; categories?: string[]; condition: "NEW" | "USED" | "ANY";
  subCategory?: string | null; specs?: Record<string, string> | null;
  /** PURCHASE — alış, BOOKING — bron, RESERVE — rezerv (yalnız BUY üçün fərqlənir). */
  purpose?: "PURCHASE" | "BOOKING" | "RESERVE"; wantedAt?: string | null; people?: number | null;
  details: string | null; quantity: number; city: string; countrywide?: boolean; askPrice: number | null; images: string[];
  durationHours: number; endsAt: string; selectDeadline?: string | null; status: TenderStatus; createdAt: string; payDeadline: string | null;
  bidCount: number; bestPrice: number | null; isOwner: boolean;
  // Birgə alış: sorğunu açan + pulsuz qoşulanlar; satıcılar ümumi sayı görür.
  buyers?: number; totalQuantity?: number; joined?: { quantity: number } | null;
  myBid: { id: number; price: number; status: string; rank: number | null } | null;
  isNew?: boolean;
}

export interface TenderBidView {
  id: number; rank: number; price: number; status: string; mine: boolean; updatedAt: string;
  message: string | null;
  // Təklifin şərtləri (BUY sorğusunda satıcı doldurur).
  condition?: "NEW" | "USED" | null; warranty?: "OFFICIAL" | "STORE" | "NONE" | null; delivery?: boolean; images?: string[];
  listing: { id: number; title: string; image: string | null; online: boolean } | null;
  bidder: { id: number; name: string; avgRating: number | null; ratingCount: number; done: number; strikes: number } | null;
  autoMin?: number | null; autoStep?: number | null;   // avto-endirmə — yalnız öz təklifimdə gəlir
  selectable?: boolean;   // sahib bu təklifi indi qalib seçə bilər
}

export interface TenderQuestionView { id: number; text: string; answer: string | null; mine: boolean; createdAt: string }

export const WARRANTY_AZ: Record<string, string> = { OFFICIAL: "Rəsmi zəmanət", STORE: "Mağaza zəmanəti", NONE: "Zəmanətsiz" };
/** Təklifin şərtləri qısa etiketlər kimi: «Yeni», «Rəsmi zəmanət», «Çatdırılma var». */
export function bidTerms(b: Pick<TenderBidView, "condition" | "warranty" | "delivery">): string[] {
  const out: string[] = [];
  if (b.condition) out.push(b.condition === "NEW" ? "Yeni" : "İşlənmiş");
  if (b.warranty) out.push(WARRANTY_AZ[b.warranty] || b.warranty);
  if (b.condition) out.push(b.delivery ? "Çatdırılma var" : "Çatdırılma yoxdur");
  return out;
}
/** Etibar: «12 sövdələşmə tamamlayıb · 1 dəfə sözünü tutmayıb». */
export function trustText(t: { done: number; strikes: number }): string {
  const a = t.done ? `${t.done} sövdələşmə tamamlayıb` : "hələ tamamlanmış sövdələşməsi yoxdur";
  return t.strikes ? `${a} · ${t.strikes} dəfə sözünü tutmayıb` : a;
}

// Müddət — hazır seçimlər (dəqiqə ilə göndərilir).
export const DURATION_PRESETS: { minutes: number; label: string }[] = [
  { minutes: 60, label: "1 saat" },
  { minutes: 240, label: "4 saat" },
  { minutes: 1440, label: "1 gün" },
  { minutes: 4320, label: "3 gün" },
];

export const CONDITION_AZ: Record<string, string> = { NEW: "Yeni", USED: "İşlənmiş", ANY: "Hamısı" };

export const STATUS_AZ: Record<TenderStatus, { label: string; cls: string }> = {
  OPEN: { label: "Təkliflər qəbul olunur", cls: "bg-emerald-500/12 text-emerald-600" },
  SELECTING: { label: "Qalib seçilir", cls: "bg-amber-500/12 text-amber-600" },
  AWARDED: { label: "Qalib müəyyən olub", cls: "bg-indigo-500/12 text-indigo-600" },
  COMPLETED: { label: "Tamamlandı", cls: "bg-emerald-500/12 text-emerald-600" },
  EXPIRED: { label: "Təklif gəlmədi", cls: "bg-slate-500/12 text-slate-500" },
  CANCELLED: { label: "Ləğv edildi", cls: "bg-slate-500/12 text-slate-500" },
  FAILED: { label: "Alış baş tutmadı", cls: "bg-red-500/12 text-red-500" },
};

/** Qalan vaxt: {text: "3 s 12 dəq" | "04:59", urgent, done}. */
export function timeLeft(endsAt: string, now = Date.now()) {
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return { text: "Vaxt bitdi", urgent: false, done: true, ms: 0 };
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const text = h > 0 ? `${h} s ${pad(m)} dəq` : `${pad(m)}:${pad(sec)}`;
  return { text, urgent: ms < 10 * 60 * 1000, done: false, ms };
}

export const money = (n: number | null | undefined) =>
  n == null ? "—" : `${Number(n).toLocaleString("az-AZ", { maximumFractionDigits: 2 })} ₼`;

/** Sorğunun bütün mağaza tipləri (köhnə sorğularda yalnız bir kateqoriya var). */
export const tenderCats = (t: { category: string; categories?: string[] }): string[] => (t.categories?.length ? t.categories : [t.category]);
