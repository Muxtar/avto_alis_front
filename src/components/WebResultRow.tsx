"use client";
// İnternet axtarışının BİR nəticə sətri — başlıqdakı axtarış pəncərəsində və /elanlar
// səhifəsində eyni görünüş. Nəticələr alt-alta, ucuzdan bahaya düzülür (sıranı backend verir).
//   SOLDA  — hansı saytdandır (nişan + ad), İSTİFADƏÇİ TƏLƏBİ: sayt adı kartın solunda;
//   ORTADA — məhsulun adı;
//   SAĞDA  — həmin saytdakı qiymət.
import type { ReactNode } from "react";

export interface WebRow {
  title: string; url: string; site?: string; price?: number | null; currency?: string;
  priceFromIndex?: boolean; sourceType?: "store" | "classified"; image?: string | null;
}

// Saytın tanış adı (yoxdursa domen olduğu kimi).
const SITE_NAMES: Record<string, string> = {
  "kontakt.az": "Kontakt", "irshad.az": "İrşad", "bakuelectronics.az": "Baku Electronics", "soliton.az": "Soliton",
  "smartelectronics.az": "Smart Electronics", "mgstore.az": "Music Gallery", "texnohome.az": "Texno Home",
  "bytelecom.az": "Bytelecom", "birmarket.az": "Birmarket", "embawood.az": "Embawood", "bazarstore.az": "Bazarstore",
  "alinino.az": "Alinino", "kitabevim.az": "Kitabevim", "bakubookcenter.az": "Baku Book Center",
  "tap.az": "Tap.az", "lalafo.az": "Lalafo", "turbo.az": "Turbo.az", "bina.az": "Bina.az", "autonet.az": "AutoNet",
  "ustalar.az": "Ustalar.az", "taya.az": "Taya.az",
};

export function siteName(site: string): string {
  return SITE_NAMES[site] || site;
}

export default function WebResultRow({ r, rank, onNavigate, action }: { r: WebRow; rank: number; onNavigate?: () => void; action?: ReactNode }) {
  let site = r.site || "";
  if (!site) { try { site = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keç */ } }
  const cur = r.currency && r.currency !== "AZN" ? r.currency : "₼";
  const store = r.sourceType === "store";
  return (
    // Hər nəticə ÖZ KARTIdır (öz çərçivəsi, aralarında boşluq); ən ucuz olan vurğulanır.
    <li className={`group flex items-stretch gap-2 rounded-2xl border bg-card transition-all duration-150 hover:shadow-md hover:-translate-y-px ${
      rank === 0 && r.price != null ? "border-orange-500/60 ring-1 ring-orange-500/20" : "border-card-border hover:border-[var(--brand-to)]/50"
    }`}>
      <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className="flex items-stretch gap-3 p-2 min-w-0 flex-1">
        {/* SOL: platforma — öz çərçivəsi olan ayrıca blok */}
        <span className="w-[92px] sm:w-32 shrink-0 flex flex-col items-center justify-center gap-1 rounded-xl border border-card-border bg-input-bg px-2 py-2 text-center">
          <span className="w-7 h-7 rounded-lg bg-card border border-card-border flex items-center justify-center overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://${site}/favicon.ico`} alt="" width={18} height={18} loading="lazy" referrerPolicy="no-referrer"
              className="w-[18px] h-[18px] object-contain"
              onError={(e) => { const el = e.currentTarget as HTMLImageElement; el.style.display = "none"; if (el.parentElement) el.parentElement.textContent = siteName(site).slice(0, 1).toUpperCase(); }} />
          </span>
          <span className="block w-full text-[12px] font-bold leading-tight truncate">{siteName(site)}</span>
          <span className={`px-1.5 py-px rounded-full text-[9px] font-semibold leading-tight ${store ? "bg-emerald-500/10 text-emerald-600" : "bg-card border border-card-border text-muted"}`}>{store ? "mağaza · yeni" : "elan"}</span>
        </span>
        {/* ORTA: məhsul */}
        <span className="min-w-0 flex-1 flex flex-col justify-center">
          <span className="block text-sm font-semibold leading-snug line-clamp-2">{r.title || r.url}</span>
          {rank === 0 && r.price != null && <span className="mt-1 self-start px-1.5 py-px rounded-full bg-orange-500 text-white text-[9px] font-bold uppercase tracking-wide">Ən ucuz</span>}
        </span>
        {/* SAĞ: qiymət */}
        <span className="shrink-0 flex flex-col items-end justify-center pr-1">
          <span className="block text-base font-extrabold text-orange-500 tabular-nums whitespace-nowrap">{r.price != null ? `${r.price} ${cur}` : "saytda baxın"}</span>
          {r.priceFromIndex && r.price != null && <span className="block text-[10px] text-muted">dəyişə bilər</span>}
          <span className="mt-0.5 text-[11px] font-semibold text-[var(--brand-to)] opacity-0 group-hover:opacity-100 transition-opacity">Sayta keç →</span>
        </span>
      </a>
      {action && <span className="flex items-center">{action}</span>}
    </li>
  );
}
