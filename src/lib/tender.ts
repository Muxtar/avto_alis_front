// SORĞU / TƏKLİF (tender) — ümumi tiplər və köməkçilər. Backend: routes/tenders.ts.
export type TenderKind = "BUY" | "SELL";
export type TenderStatus = "OPEN" | "AWARDED" | "COMPLETED" | "EXPIRED" | "CANCELLED" | "FAILED";

export interface TenderCardData {
  id: number; kind: TenderKind; title: string; category: string; condition: "NEW" | "USED" | "ANY";
  subCategory?: string | null; specs?: Record<string, string> | null;
  details: string | null; quantity: number; city: string; askPrice: number | null; images: string[];
  durationHours: number; endsAt: string; status: TenderStatus; createdAt: string; payDeadline: string | null;
  bidCount: number; bestPrice: number | null; isOwner: boolean;
  myBid: { id: number; price: number; status: string; rank: number | null } | null;
  isNew?: boolean;
}

export interface TenderBidView {
  id: number; rank: number; price: number; status: string; mine: boolean; updatedAt: string;
  message: string | null;
  listing: { id: number; title: string; image: string | null; online: boolean } | null;
  bidder: { id: number; name: string; avgRating: number | null; ratingCount: number } | null;
}

// Müddəti istifadəçi özü təyin edir: rəqəm + vahid. Server dəqiqə qəbul edir (10 dəq – 7 gün).
export type DurationUnit = "min" | "hour" | "day";
export const DURATION_UNITS: { id: DurationUnit; label: string; minutes: number }[] = [
  { id: "min", label: "dəqiqə", minutes: 1 },
  { id: "hour", label: "saat", minutes: 60 },
  { id: "day", label: "gün", minutes: 1440 },
];
export const DURATION_MIN = 10;
export const DURATION_MAX = 7 * 1440;
export const toMinutes = (value: string, unit: DurationUnit) =>
  Math.round((Number(value) || 0) * (DURATION_UNITS.find((u) => u.id === unit)?.minutes || 60));

export const CONDITION_AZ: Record<string, string> = { NEW: "Yeni", USED: "İşlənmiş", ANY: "Fərq etmir" };

export const STATUS_AZ: Record<TenderStatus, { label: string; cls: string }> = {
  OPEN: { label: "Təkliflər qəbul olunur", cls: "bg-emerald-500/12 text-emerald-600" },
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
