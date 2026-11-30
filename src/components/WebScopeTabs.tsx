"use client";
// İnternet axtarışının SAHƏSİ — axtarış yalnız həmin sahənin saytlarında aparılır
// (backend: POST /search/web `scope`). İnternet axtarışı ÖZÜ BAŞLAMIR: istifadəçi
// «İnternetdə axtar» düyməsini basır (value=null → sahə hələ təyin olunmayıb).
// Sahələr və saytları backend reyestri ilə eynidir: backend/src/services/webSources.ts.
// Kateqoriyanı HƏMİŞƏ istifadəçi özü seçir (istifadəçi tələbi, 2026-11-30) — sistem
// sorğudan təxmin etmir; axtarış yalnız seçimdən sonra başlayır.

export type WebScope = "electronics" | "car" | "realestate" | "services" | "agro" | "home" | "other";

export const WEB_SCOPES: { id: WebScope; icon: string; label: string; sites: string }[] = [
  { id: "electronics", icon: "📱", label: "Elektronika", sites: "kontakt · irshad · bakuelectronics · soliton · smartelectronics · mgstore · texnohome · bytelecom · birmarket · tap.az · lalafo.az" },
  { id: "car", icon: "🚗", label: "Maşın", sites: "turbo.az · tap.az · autonet.az" },
  { id: "realestate", icon: "🏠", label: "Daşınmaz əmlak", sites: "bina.az · tap.az" },
  { id: "services", icon: "🛠️", label: "Xidmətlər", sites: "ustalar.az · tap.az · lalafo.az" },
  { id: "agro", icon: "🌾", label: "Kənd təsərrüfatı", sites: "taya.az · tap.az · lalafo.az" },
  { id: "home", icon: "🛋️", label: "Ev və mebel", sites: "embawood · birmarket · tap.az · lalafo.az" },
  { id: "other", icon: "📦", label: "Digər", sites: "birmarket · bazarstore · alinino · kitabevim · bakubookcenter · tap.az · lalafo.az" },
];

export default function WebScopeTabs({ value, onChange, className = "" }: { value: WebScope | null; onChange: (s: WebScope) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Axtarış kateqoriyası" className={`flex flex-wrap gap-2 ${className}`}>
      {WEB_SCOPES.map((s) => {
        const on = value === s.id;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(s.id)}
            className={`group inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full border text-[13px] font-semibold transition-all duration-150 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-to)]/40 ${
              on
                ? "border-transparent text-white shadow-md bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]"
                : "bg-card border-card-border text-foreground hover:border-[var(--brand-to)]/60 hover:shadow-sm hover:-translate-y-px"
            }`}>
            <span aria-hidden className={`w-7 h-7 rounded-full flex items-center justify-center text-sm transition-colors ${on ? "bg-white/20" : "bg-input-bg group-hover:bg-[var(--brand-soft)]"}`}>{s.icon}</span>
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
