"use client";
// SORĞUNUN SƏHİFƏSİ — sayğac, təkliflərin sıralaması, təklif vermə / qəbul etmə.
//  • Sahib (sorğunu açan): təklif verənin adını və reytinqini görür, istəsə vaxt
//    bitmədən təklifi qəbul edir.
//  • Təklif verən: rəqiblərin QİYMƏTİNİ və öz sırasını görür (adlar gizlidir),
//    qiymətini dəyişə bilir.
//  • Heç kim heç kimin telefon nömrəsini görmür.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { getSocket } from "@/lib/callSocket";
import Countdown from "@/components/tender/Countdown";
import { CONDITION_AZ, STATUS_AZ, money, type TenderBidView, type TenderCardData } from "@/lib/tender";

type Detail = TenderCardData & { winnerBidId: number | null; priceOfferId: number | null; extendedCount: number };
type MyListing = { id: number; title: string; price: number; image: string | null; online: boolean };

export default function TenderPage() {
  const { id } = useParams<{ id: string }>();
  const { token, authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [t, setT] = useState<Detail | null>(null);
  const [bids, setBids] = useState<TenderBidView[]>([]);
  const [rules, setRules] = useState({ snipeMinutes: 5, minStep: 1 });
  const [missing, setMissing] = useState(false);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [listingId, setListingId] = useState<number | null>(null);
  const [myListings, setMyListings] = useState<MyListing[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API}/tenders/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then((x) => x.json());
      if (!r.success) { setMissing(true); return; }
      setT(r.tender); setBids(r.bids || []); if (r.rules) setRules(r.rules);
    } catch { /* şəbəkə xətası — köhnə görünüş qalır */ }
  }, [id, token]);

  useEffect(() => { if (!authLoading) load(); }, [load, authLoading]);
  // Canlı yenilənmə: server «tender:update» göndərir; ehtiyat üçün 10 saniyədən bir sorğu.
  useEffect(() => {
    const iv = setInterval(load, 10000);
    if (!token) return () => clearInterval(iv);
    const s = getSocket(token);
    const on = (e: { id: number }) => { if (String(e?.id) === String(id)) load(); };
    s.on("tender:update", on);
    return () => { clearInterval(iv); s.off("tender:update", on); };
  }, [load, token, id]);

  const buy = t?.kind === "BUY";
  const open = t?.status === "OPEN";
  const mine = bids.find((b) => b.mine);
  const canBid = !!t && open && !t.isOwner;

  // BUY: satıcı öz elanını bağlaya bilər (onlayn alış üçün).
  useEffect(() => {
    if (!token || !canBid || !buy) return;
    fetch(`${API}/tenders/my-listings`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setMyListings(r.listings || [])).catch(() => {});
  }, [token, canBid, buy]);
  useEffect(() => { if (mine?.listing) setListingId(mine.listing.id); }, [mine?.listing]);

  const call = async (path: string, init: RequestInit, ok: string) => {
    if (!token) { toast("Əvvəlcə daxil olun", "error"); router.push("/"); return false; }
    setBusy(true);
    try {
      const r = await fetch(`${API}/tenders/${id}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (!r.success) {
        toast(r.message || "Xəta baş verdi", "error");
        if (r.needsVerification) router.push("/profile");
        return false;
      }
      toast(ok, "success"); await load(); return true;
    } catch { toast("Xəta baş verdi", "error"); return false; } finally { setBusy(false); }
  };

  const submitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number(price);
    if (!(p > 0)) { toast("Qiyməti yazın", "error"); return; }
    if (await call("/bid", { method: "POST", body: JSON.stringify({ price: p, message, listingId }) }, mine ? "Təklif yeniləndi" : "Təklifiniz göndərildi")) setPrice("");
  };

  if (missing) return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <p className="text-4xl mb-3">🔎</p><p className="font-semibold">Sorğu tapılmadı</p>
      <Link href="/sorgu" className="inline-block mt-4 text-[var(--brand-to)] font-semibold">← Sorğulara qayıt</Link>
    </div>
  );
  if (!t) return <div className="max-w-4xl mx-auto px-4 py-10"><div className="h-64 rounded-3xl bg-card border border-card-border animate-pulse" /></div>;

  const st = STATUS_AZ[t.status];
  const best = bids[0];
  const winner = bids.find((b) => b.id === t.winnerBidId);
  const iWon = !!mine && mine.status === "WON";
  // Təklif verən üçün ipucu: lider olmaq üçün lazım olan qiymət.
  const hint = best && !best.mine ? (buy ? best.price - rules.minStep : best.price + rules.minStep) : null;

  return (
    <div className="tx w-full px-3 sm:px-5 lg:px-8 py-4 sm:py-6">
      <Link href="/sorgu" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">← Sorğular</Link>

      <div className="mt-3 grid lg:grid-cols-[1fr_380px] gap-4 items-start">
        {/* ── SOL: sorğu + təkliflər ── */}
        <div className="space-y-4 min-w-0">
          <div className="rounded-3xl border border-card-border bg-card p-4 sm:p-6">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${buy ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-amber-500/15 text-amber-600"}`}>{buy ? "Alış sorğusu" : "Satılır"}</span>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              <span className="text-xs text-muted ml-auto">№{t.id}</span>
            </div>
            <h1 className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">{t.title}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {[`📍 ${t.city}`, [t.category, t.subCategory].filter(Boolean).join(" › "), CONDITION_AZ[t.condition], `${t.quantity} ədəd`].map((x) => (
                <span key={x} className="px-2.5 py-1 rounded-lg bg-input-bg border border-card-border font-medium">{x}</span>
              ))}
              {t.askPrice != null && <span className="px-2.5 py-1 rounded-lg bg-input-bg border border-card-border font-medium">{buy ? "Büdcə" : "Başlanğıc"}: <b>{money(t.askPrice)}</b></span>}
            </div>
            {t.specs && Object.keys(t.specs).length > 0 && (
              <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(t.specs).map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-card-border bg-input-bg/50 px-3 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted">{k}</dt>
                    <dd className="text-sm font-bold truncate">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {t.details && <p className="mt-3 text-sm text-foreground/85 whitespace-pre-line leading-relaxed">{t.details}</p>}
            {t.images?.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {t.images.map((im) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={im} src={imgUrl(im)} alt="" className="h-28 w-28 shrink-0 rounded-xl object-cover border border-card-border" />
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-card-border bg-card p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Təkliflər <span className="text-muted font-semibold">({bids.length})</span></h2>
              <span className="text-[11px] text-muted">{buy ? "ucuzdan bahaya" : "yüksəkdən aşağıya"}</span>
            </div>
            {bids.length === 0 ? (
              <p className="mt-4 text-sm text-muted py-6 text-center">Hələ təklif yoxdur.{canBid ? " İlk təklifi siz verin." : ""}</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-2">
                {bids.map((b) => {
                  const lead = b.rank === 1;
                  const won = b.status === "WON";
                  return (
                    <li key={b.id} className={`flex items-center gap-3 rounded-2xl border p-3 transition ${won ? "border-emerald-500/60 bg-emerald-500/5" : b.mine ? "border-[var(--brand-from)]/60 bg-[var(--brand-soft)]" : "border-card-border bg-input-bg/40"}`}>
                      <span className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-sm font-extrabold ${lead ? "text-white bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]" : "bg-card border border-card-border text-muted"}`}>{won ? "🏆" : b.rank}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">
                          {b.mine ? "Sizin təklifiniz" : b.bidder ? b.bidder.name : `${buy ? "Satıcı" : "Alıcı"} #${b.rank}`}
                          {b.bidder?.avgRating ? <span className="ml-1.5 text-xs text-amber-500 font-bold">★ {b.bidder.avgRating.toFixed(1)} <span className="text-muted font-medium">({b.bidder.ratingCount})</span></span> : null}
                        </p>
                        {b.listing && <Link href={`/marketplace/${b.listing.id}`} className="text-xs text-[var(--brand-to)] hover:underline truncate block">🔗 {b.listing.title}{b.listing.online ? " · onlayn alış" : ""}</Link>}
                        {b.message && <p className="text-xs text-muted line-clamp-2">{b.message}</p>}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-base font-extrabold tabular-nums">{money(b.price)}</p>
                        {t.isOwner && open && (
                          <button disabled={busy} onClick={() => { if (confirm(`${money(b.price)} təklifini qəbul edirsiniz? Sorğu dərhal bağlanacaq.`)) call(`/accept/${b.id}`, { method: "POST" }, "Təklif qəbul edildi"); }}
                            className="mt-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60">Qəbul et</button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {!t.isOwner && bids.length > 0 && <p className="mt-3 text-[11px] text-muted">Rəqiblərin adı gizlidir — yalnız qiymət və sıra görünür.</p>}
          </div>
        </div>

        {/* ── SAĞ: sayğac + əməliyyat ── */}
        <div className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-3xl border border-card-border bg-card p-5 text-center">
            {open ? (
              <>
                <p className="text-xs font-semibold text-muted">Qalan vaxt</p>
                <Countdown endsAt={t.endsAt} onDone={load} className="text-3xl justify-center mt-1" />
                <p className="mt-2 text-[11px] text-muted">Son {rules.snipeMinutes} dəqiqədə təklif gəlsə, vaxt {rules.snipeMinutes} dəqiqə uzanır.{t.extendedCount > 0 ? ` (${t.extendedCount} dəfə uzadılıb)` : ""}</p>
              </>
            ) : (
              <>
                <p className="text-2xl">{t.status === "AWARDED" || t.status === "COMPLETED" ? "🏆" : "⏱"}</p>
                <p className="font-bold mt-1">{st.label}</p>
                {winner && <p className="text-sm text-muted mt-1">Qalib qiymət: <b className="text-foreground">{money(winner.price)}</b></p>}
              </>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-input-bg/70 py-2"><p className="text-[10px] text-muted">{buy ? "Ən ucuz" : "Ən yüksək"}</p><p className="font-extrabold tabular-nums">{best ? money(best.price) : "—"}</p></div>
              <div className="rounded-xl bg-input-bg/70 py-2"><p className="text-[10px] text-muted">Təklif sayı</p><p className="font-extrabold tabular-nums">{bids.length}</p></div>
            </div>
          </div>

          {/* Qalibdən sonra növbəti addım */}
          {t.status === "AWARDED" && (t.isOwner || iWon) && (
            <div className="rounded-3xl border border-emerald-500/50 bg-emerald-500/5 p-5">
              <p className="font-bold">✅ Alqı-satqı başladı</p>
              {t.priceOfferId ? (
                (buy ? t.isOwner : iWon) ? (
                  <>
                    <p className="text-sm text-muted mt-1">Razılaşdırılmış qiymətlə indi sifariş verə bilərsiniz.</p>
                    <Link href={`/offers?id=${t.priceOfferId}`} className="mt-3 block text-center py-3 rounded-2xl text-white font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Sifarişi tamamla →</Link>
                  </>
                ) : <p className="text-sm text-muted mt-1">Alıcı sifarişi rəsmiləşdirəndə «Sifarişlər» bölməsində görünəcək.</p>
              ) : (
                <>
                  <p className="text-sm text-muted mt-1">Qarşı tərəflə sayt daxili söhbətdə görüş, çatdırılma və ödənişi razılaşın. Telefon nömrələri paylaşılmır.</p>
                  <Link href="/messages" className="mt-3 block text-center py-3 rounded-2xl text-white font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Söhbətə keç →</Link>
                </>
              )}
            </div>
          )}

          {/* Təklif vermə */}
          {canBid && (
            <form onSubmit={submitBid} className="rounded-3xl border border-card-border bg-card p-5">
              <p className="font-bold">{mine ? "Təklifinizi dəyişin" : buy ? "Qiymət təklif edin" : "Alış qiyməti təklif edin"}</p>
              {mine && (
                <p className={`mt-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg inline-block ${mine.rank === 1 ? "bg-emerald-500/12 text-emerald-600" : "bg-amber-500/12 text-amber-600"}`}>
                  {mine.rank === 1 ? "🥇 Hazırda birincisiniz" : `Siz ${mine.rank}-ci yerdəsiniz — ${buy ? "ən ucuz" : "ən yüksək"} ${money(best.price)}`}
                </p>
              )}
              <div className="relative mt-3">
                <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal"
                  placeholder={hint && hint > 0 ? `lider olmaq üçün ${buy ? "≤" : "≥"} ${hint}` : mine ? String(mine.price) : "Qiymət"}
                  className="w-full px-4 py-3.5 pr-10 rounded-2xl bg-input-bg border border-input-border text-lg font-bold outline-none focus:border-[var(--brand-from)] focus:ring-2 focus:ring-[var(--brand-from)]/25" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted font-bold">₼</span>
              </div>
              <p className="mt-1 text-[11px] text-muted">{t.quantity > 1 ? `1 ədədin qiyməti (cəmi ${t.quantity} ədəd). ` : ""}{mine ? `Yeni qiymət ən azı ${rules.minStep} ₼ ${buy ? "ucuz" : "yüksək"} olmalıdır.` : ""}</p>
              {buy && myListings.length > 0 && (
                <div className="mt-3">
                  <label className="block text-[11px] font-semibold text-muted mb-1">Elanınızı bağlayın (onlayn ödəniş üçün)</label>
                  <select value={listingId ?? ""} onChange={(e) => setListingId(e.target.value ? Number(e.target.value) : null)} className="w-full px-3 py-2.5 rounded-xl bg-input-bg border border-input-border text-sm outline-none">
                    <option value="">— elansız (alış söhbətdə tamamlanır) —</option>
                    {myListings.map((l) => <option key={l.id} value={l.id}>{l.title} · {money(l.price)}{l.online ? "" : " (fərdi)"}</option>)}
                  </select>
                </div>
              )}
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={2} placeholder="Qeyd (zəmanət, çatdırılma, rəng…) — istəyə görə"
                className="mt-3 w-full px-3.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-sm outline-none resize-none focus:border-[var(--brand-from)]" />
              <button type="submit" disabled={busy}
                className="mt-3 w-full py-3.5 rounded-2xl text-white font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition">
                {busy ? "Göndərilir…" : mine ? "Təklifi yenilə" : "Təklif ver"}
              </button>
              {mine && (
                <button type="button" disabled={busy} onClick={() => { if (confirm("Təklifinizi geri götürürsünüz?")) call("/bid", { method: "DELETE" }, "Təklif geri götürüldü"); }}
                  className="mt-2 w-full py-2 text-xs font-semibold text-muted hover:text-red-500">Təklifi geri götür</button>
              )}
              <p className="mt-2 text-[11px] text-muted text-center">Vaxt bitəndə {buy ? "ən ucuz" : "ən yüksək"} təklif avtomatik qazanır.</p>
            </form>
          )}

          {t.isOwner && open && (
            <div className="rounded-3xl border border-card-border bg-card p-5">
              <p className="text-sm text-muted">Vaxt bitəndə {buy ? "ən ucuz" : "ən yüksək"} təklif avtomatik qazanacaq. Gözləmək istəmirsinizsə, bəyəndiyiniz təklifi indi qəbul edin.</p>
              {bids.length === 0 && (
                <button disabled={busy} onClick={() => { if (confirm("Sorğunu ləğv edirsiniz?")) call("/cancel", { method: "POST" }, "Sorğu ləğv edildi"); }}
                  className="mt-3 w-full py-2.5 rounded-xl border border-card-border text-sm font-semibold text-muted hover:text-red-500 hover:border-red-400">Sorğunu ləğv et</button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
