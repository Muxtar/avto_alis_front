"use client";
// İnternet axtarışının SAHƏSİ — axtarış yalnız həmin sahənin saytlarında aparılır
// (backend: POST /search/web `scope`). İnternet axtarışı ÖZÜ BAŞLAMIR: istifadəçi
// «İnternetdə axtar» düyməsini basır (value=null → sahə hələ təyin olunmayıb).
// Sahələr və saytları backend reyestri ilə eynidir: backend/src/services/webSources.ts.
// İstifadəçi seçməsə sahə sorğudan TƏYİN OLUNUR ("iphone 17" → Elektronika) və seçili
// göstərilir; istəsə başqasına keçir.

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
    <div role="radiogroup" aria-label="Axtarış sahəsi" className={`flex flex-wrap gap-2 ${className}`}>
      {WEB_SCOPES.map((s) => {
        const on = value === s.id;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(s.id)} title={s.sites}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-colors ${
              on ? "bg-orange-500 border-orange-500 text-white" : "bg-input-bg border-input-border text-foreground hover:border-orange-500/60"
            }`}>
            <span aria-hidden>{s.icon}</span>{s.label}
          </button>
        );
      })}
    </div>
  );
}
