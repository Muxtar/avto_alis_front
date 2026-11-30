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
  return (
    <li className="flex items-center gap-2 border-b border-card-border last:border-b-0 hover:bg-input-bg transition-colors">
      <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className="flex items-center gap-3 px-3 sm:px-4 py-2.5 min-w-0 flex-1">
        {/* SOL: sayt nişanı + adı */}
        <span className="w-24 sm:w-36 shrink-0 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://${site}/favicon.ico`} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer"
            className="w-5 h-5 shrink-0 rounded-sm object-contain"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} />
          <span className="min-w-0">
            <span className="block text-[13px] font-bold leading-tight truncate">{siteName(site)}</span>
            <span className="block text-[10px] text-muted leading-tight">{r.sourceType === "store" ? "mağaza · yeni" : "elan"}</span>
          </span>
        </span>
        {/* ORTA: məhsul */}
        <span className="min-w-0 flex-1">
          <span className="block text-sm line-clamp-2 sm:line-clamp-1">{r.title || r.url}</span>
          {rank === 0 && r.price != null && <span className="text-[10px] font-bold text-orange-500 uppercase">Ən ucuz</span>}
        </span>
        {/* SAĞ: qiymət */}
        <span className="shrink-0 text-right">
          <span className="block text-sm font-bold text-orange-500 tabular-nums whitespace-nowrap">{r.price != null ? `${r.price} ${cur}` : "saytda baxın"}</span>
          {r.priceFromIndex && r.price != null && <span className="block text-[10px] text-muted">dəyişə bilər</span>}
        </span>
      </a>
      {action}
    </li>
  );
}
