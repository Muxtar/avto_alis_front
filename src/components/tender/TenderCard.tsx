"use client";
import Link from "next/link";
import Countdown from "./Countdown";
import CategoryIcon from "@/components/CategoryIcon";
import { imgUrl } from "@/lib/api";
import { storeGroupOf } from "@/lib/storeCategories";
import { CONDITION_AZ, STATUS_AZ, money, tenderCats, type TenderCardData } from "@/lib/tender";

/** Sorğu kartı — lentdə, «Sorğularım»da və «Gələn sorğular»da eyni görünüş. */
export default function TenderCard({ t, onDone }: { t: TenderCardData; onDone?: () => void }) {
  const buy = t.kind === "BUY";
  const open = t.status === "OPEN";
  const st = STATUS_AZ[t.status];
  const leading = t.myBid?.rank === 1;
  return (
    <Link href={`/sorgu/${t.id}`}
      className="group relative flex flex-col rounded-2xl border border-card-border bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-xl hover:border-[var(--brand-from)]/50">
      {t.isNew && <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold shadow">YENİ</span>}
      <div className="flex items-start gap-3">
        <div className={`shrink-0 w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden ${buy ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-amber-500/12 text-amber-600"}`}>
          {t.images?.[0]
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={imgUrl(t.images[0])} alt="" className="w-full h-full object-cover" />
            : <CategoryIcon name={storeGroupOf(t.category)} className="w-5 h-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${buy ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-amber-500/15 text-amber-600"}`}>
              {buy ? "Alış sorğusu" : "Satılır"}
            </span>
            {!open && <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>}
            {t.isOwner && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-input-bg text-muted">Mənim</span>}
          </div>
          <p className="mt-1 font-semibold leading-snug line-clamp-2 group-hover:text-[var(--brand-to)] transition-colors">{t.title}</p>
          {/* Təfərrüat «Qeyd»də yazılır (köhnə sorğularda ayrı sahələr ola bilər). */}
          {(t.details || (t.specs && Object.keys(t.specs).length > 0)) && (
            <p className="mt-0.5 text-xs font-medium text-foreground/80 line-clamp-2">{t.details || Object.values(t.specs || {}).join(" · ")}</p>
          )}
          <p className="mt-0.5 text-xs text-muted truncate">
            {t.purpose === "BOOKING" ? "🗓 Bron · " : t.purpose === "RESERVE" ? "📦 Rezerv · " : ""}{t.wantedAt ? `${new Date(t.wantedAt).toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ` : ""}{t.people ? `${t.people} nəfər · ` : ""}📍 {t.city}{t.countrywide ? " (bütün ölkə)" : ""} · {tenderCats(t).join(", ")} · {CONDITION_AZ[t.condition]}{(t.totalQuantity ?? t.quantity) > 1 ? ` · ${t.totalQuantity ?? t.quantity} ədəd` : ""}
          </p>
          {(t.buyers ?? 1) > 1 && <p className="mt-0.5 text-xs font-bold text-emerald-600">👥 Birgə alış · {t.buyers} alıcı{t.joined ? " · siz də qoşulmusunuz" : ""}</p>}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-input-bg/70 px-2 py-2">
          <p className="text-[10px] text-muted">{buy ? "Ən ucuz" : "Ən yüksək"}</p>
          <p className="text-sm font-extrabold tabular-nums">{t.bestPrice != null ? money(t.bestPrice) : "—"}</p>
        </div>
        <div className="rounded-xl bg-input-bg/70 px-2 py-2">
          <p className="text-[10px] text-muted">Təklif</p>
          <p className="text-sm font-extrabold tabular-nums">{t.bidCount}</p>
        </div>
        <div className="rounded-xl bg-input-bg/70 px-2 py-2">
          <p className="text-[10px] text-muted">{open ? "Qalan vaxt" : "Vəziyyət"}</p>
          {open ? <Countdown endsAt={t.endsAt} onDone={onDone} className="text-sm" /> : <p className="text-xs font-bold">{t.status === "SELECTING" ? "Seçim gedir" : "Bağlanıb"}</p>}
        </div>
      </div>

      {(t.myBid || t.askPrice != null) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {t.askPrice != null
            ? <span className="text-muted">{buy ? "Büdcə" : "Başlanğıc"}: <b className="text-foreground">{money(t.askPrice)}</b></span>
            : <span />}
          {t.myBid && (
            <span className={`px-2 py-1 rounded-lg font-bold ${t.myBid.status === "WON" ? "bg-emerald-500/15 text-emerald-600" : leading ? "bg-emerald-500/12 text-emerald-600" : "bg-amber-500/12 text-amber-600"}`}>
              {t.myBid.status === "WON" ? "🏆 Qazandınız" : t.myBid.status === "LOST" ? "Qazanmadı" : `Təklifim ${money(t.myBid.price)} · ${t.myBid.rank}-ci yer`}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
