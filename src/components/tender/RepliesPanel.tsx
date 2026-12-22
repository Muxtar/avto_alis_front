"use client";
// «Cavablar» paneli — göndərdiyim sorğular və onlara gələn qiymət təklifləri.
// Sorğuya klikləyəndə altında təkliflər açılır (canlı yenilənir), bəyəndiyimi qəbul edirəm.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { getSocket } from "@/lib/callSocket";
import Countdown from "@/components/tender/Countdown";
import MiniChat from "@/components/tender/MiniChat";
import { STATUS_AZ, bidTerms, money, trustText, type TenderBidView, type TenderCardData } from "@/lib/tender";

function Bids({ t, onChanged }: { t: TenderCardData; onChanged: () => void }) {
  const { token } = useAuth();
  const { toast } = useToast();
  const [bids, setBids] = useState<TenderBidView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState<number | null>(null);   // hansı cavab verənlə yazışma açıqdır
  const buy = t.kind === "BUY";
  const open = t.status === "OPEN";
  const selecting = t.status === "SELECTING";

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch(`${API}/tenders/${t.id}`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (r.success) setBids(r.bids || []);
    } catch { /* şəbəkə xətası — köhnə görünüş qalır */ }
  }, [t.id, token]);

  useEffect(() => {
    if (!token) return;
    const first = setTimeout(load, 0);
    const iv = setInterval(load, 10000);
    const s = getSocket(token);
    const on = (e: { id: number }) => { if (e?.id === t.id) load(); };
    s.on("tender:update", on);
    return () => { clearTimeout(first); clearInterval(iv); s.off("tender:update", on); };
  }, [load, token, t.id]);

  const accept = async (b: TenderBidView) => {
    if (!confirm(`${money(b.price)} təklifini seçirsiniz? Sorğu bağlanacaq və bu təklif qalib olacaq.`)) return;
    setBusy(true);
    try {
      const r = await fetch(`${API}/tenders/${t.id}/accept/${b.id}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return; }
      toast("Qalib seçildi", "success"); await load(); onChanged();
    } catch { toast("Xəta baş verdi", "error"); } finally { setBusy(false); }
  };

  return (
    <div className="px-3 pb-3">
      {bids === null ? (
        <div className="h-14 rounded-xl bg-input-bg/60 animate-pulse" />
      ) : bids.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted">{open ? "Hələ cavab yoxdur — qiymət verilən kimi burada görünəcək." : "Bu sorğuya təklif gəlmədi."}</p>
      ) : (
        <>
        {selecting && <p className="mb-2 rounded-lg border border-amber-400/60 bg-amber-500/10 px-2.5 py-2 text-xs font-semibold">Vaxt bitdi — ilk 3 təklifdən birini seçin. Seçməsəniz {buy ? "ən ucuz" : "ən yüksək"} təklif qazanacaq.</p>}
        <ol className="flex flex-col gap-1.5">
          {bids.map((b) => (
            <li key={b.id}>
            <div className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${b.status === "WON" ? "border-emerald-500/60 bg-emerald-500/5" : "border-card-border bg-background"}`}>
              <span className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold ${b.rank === 1 ? "text-white bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]" : "bg-input-bg text-muted"}`}>{b.status === "WON" ? "✓" : b.rank}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {b.bidder?.name || `${buy ? "Satıcı" : "Alıcı"} #${b.rank}`}
                  {b.bidder?.avgRating ? <span className="ml-1.5 text-xs text-amber-500 font-bold">★ {b.bidder.avgRating.toFixed(1)}</span> : null}
                </p>
                {bidTerms(b).length > 0 && <p className="text-[11px] font-semibold text-foreground/80 truncate">{bidTerms(b).join(" · ")}</p>}
                {b.bidder && (b.bidder.done > 0 || b.bidder.strikes > 0) && <p className={`text-[11px] truncate ${b.bidder.strikes ? "text-amber-600 font-semibold" : "text-muted"}`}>{trustText(b.bidder)}</p>}
                {b.message && <p className="text-xs text-muted line-clamp-2">{b.message}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-extrabold tabular-nums">{money(b.price)}</p>
                {b.selectable && (
                  <button disabled={busy} onClick={() => accept(b)} className="mt-1 h-7 px-2.5 text-[11px] font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60">{selecting ? "Bunu seç" : "Qəbul et"}</button>
                )}
                {b.bidder?.id && token ? (
                  <button type="button" onClick={() => setChat(chat === b.bidder!.id ? null : b.bidder!.id)} aria-expanded={chat === b.bidder.id}
                    className="mt-1 ml-1 h-7 px-2.5 rounded-lg border border-card-border text-[11px] font-bold hover:border-[var(--brand-from)]">Yaz</button>
                ) : null}
              </div>
            </div>
            {b.bidder?.id && token && chat === b.bidder.id && (
              <MiniChat partnerId={b.bidder.id} name={b.bidder.name || `${buy ? "Satıcı" : "Alıcı"} #${b.rank}`} topic={t.title} token={token} onClose={() => setChat(null)} />
            )}
            </li>
          ))}
        </ol>
        </>
      )}
      <Link href={`/sorgu/${t.id}`} className="mt-2 block text-center text-xs font-semibold text-[var(--brand-to)] hover:underline">Sorğunun səhifəsi →</Link>
    </div>
  );
}

export default function RepliesPanel({ tenders, selected, onSelect, onChanged }: {
  tenders: TenderCardData[]; selected: number | null; onSelect: (id: number | null) => void; onChanged: () => void;
}) {
  const replies = tenders.reduce((n, t) => n + (t.status === "OPEN" || t.status === "SELECTING" ? t.bidCount : 0), 0);
  return (
    <aside className="rounded-3xl border border-card-border bg-card overflow-hidden lg:sticky lg:top-24">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-card-border">
        <h2 className="font-extrabold tracking-tight">Cavablar</h2>
        <span className="rounded-full h-6 px-2.5 flex items-center text-xs font-bold bg-[var(--brand-soft)] text-[var(--brand-to)]">{replies} təklif</span>
      </div>
      {tenders.length === 0 && (
        <div className="px-6 py-14 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-to)] flex items-center justify-center">
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
          </div>
          <p className="mt-3 text-sm font-bold">Hələ cavab yoxdur</p>
          <p className="mt-1 text-xs text-muted">Sorğunu göndərin — satıcıların qiymət təklifləri burada görünəcək.</p>
        </div>
      )}
      <ul className="max-h-[70vh] overflow-y-auto divide-y divide-card-border">
        {tenders.map((t) => {
          const on = selected === t.id;
          const open = t.status === "OPEN";
          return (
            <li key={t.id} className={on ? "bg-input-bg/50" : ""}>
              <button onClick={() => onSelect(on ? null : t.id)} aria-expanded={on} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-input-bg/50 transition">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold truncate">{t.title}</p>
                                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    <span>{t.kind === "BUY" ? "Alış" : "Satış"}</span><span>·</span>
                    {open ? <Countdown endsAt={t.endsAt} onDone={onChanged} className="text-xs" />
                      : t.status === "SELECTING" ? <span className="font-bold text-amber-600">Qalibi seçin</span>
                      : <span>{STATUS_AZ[t.status].label}</span>}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-extrabold tabular-nums">{t.bestPrice != null ? money(t.bestPrice) : "—"}</p>
                  <p className="text-[11px] text-muted">{t.bidCount} təklif</p>
                </div>
                <svg className={`w-4 h-4 shrink-0 text-muted transition-transform ${on ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              {on && <Bids key={t.id} t={t} onChanged={onChanged} />}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
