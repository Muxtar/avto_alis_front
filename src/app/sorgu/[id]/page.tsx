"use client";
// SORĞUNUN SƏHİFƏSİ — sayğac, təkliflər, sual-cavab, qalibin seçilməsi və sövdələşmənin nəticəsi.
//  • Sahib (sorğunu açan): təklif verənin adını, reytinqini və etibarını görür. Vaxt bitmədən
//    istənilən təklifi qəbul edə bilər; vaxt bitəndə ilk 3 təklifdən birini seçir.
//  • Təklif verən: qiymətlə yanaşı şərtlərini yazır (yeni/işlənmiş, zəmanət, çatdırılma, şəkil);
//    rəqiblərin qiymətini, şərtlərini və öz sırasını görür (adlar gizlidir).
//  • Heç kim heç kimin telefon nömrəsini görmür.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { getSocket } from "@/lib/callSocket";
import Countdown from "@/components/tender/Countdown";
import { tenderCats, CONDITION_AZ, STATUS_AZ, WARRANTY_AZ, bidTerms, money, trustText, type TenderBidView, type TenderCardData, type TenderQuestionView } from "@/lib/tender";

import { loginUrl } from "@/lib/authNav";
type Detail = TenderCardData & {
  winnerBidId: number | null; priceOfferId: number | null; extendedCount: number;
  owner?: { total: number; done: number; strikes: number }; canOffer?: boolean; dealSellerId?: number | null;
};
type MyListing = { id: number; title: string; price: number; image: string | null; online: boolean };
const BOX = "rounded-3xl border border-card-border bg-card p-4 sm:p-6";
const BTN = "text-white font-bold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60 transition";
const INPUT = "w-full px-3.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-sm outline-none focus:border-[var(--brand-from)]";

export default function TenderPage() {
  const { id } = useParams<{ id: string }>();
  const { token, authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [t, setT] = useState<Detail | null>(null);
  const [bids, setBids] = useState<TenderBidView[]>([]);
  const [questions, setQuestions] = useState<TenderQuestionView[]>([]);
  const [rules, setRules] = useState({ snipeMinutes: 5, minStep: 1, selectTop: 3, selectHours: 2, maxQuestions: 3 });
  const [missing, setMissing] = useState(false);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [cond, setCond] = useState<"" | "NEW" | "USED">("");
  const [warranty, setWarranty] = useState("NONE");
  const [delivery, setDelivery] = useState(false);
  const [autoMin, setAutoMin] = useState("");   // avto-endirmə: bu qiymətə qədər sistem özü endirir
  const [files, setFiles] = useState<File[]>([]);
  const [listingId, setListingId] = useState<number | null>(null);
  const [myListings, setMyListings] = useState<MyListing[]>([]);
  const [joinQty, setJoinQty] = useState("1");   // birgə alış: neçə ədəd istəyirəm
  const [qText, setQText] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const prefilled = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${API}/tenders/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then((x) => x.json());
      if (!r.success) { setMissing(true); return; }
      setT(r.tender); setBids(r.bids || []); setQuestions(r.questions || []); if (r.rules) setRules((p) => ({ ...p, ...r.rules }));
    } catch { /* şəbəkə xətası — köhnə görünüş qalır */ }
  }, [id, token]);

  useEffect(() => { if (authLoading) return; const first = setTimeout(load, 0); return () => clearTimeout(first); }, [load, authLoading]);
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
  const selecting = t?.status === "SELECTING";
  const mine = bids.find((b) => b.mine);
  const joined = t?.joined || null;                                  // birgə alışa qoşulmuşam
  const canBid = !!t && open && !t.isOwner && !joined;
  const canJoin = !!t && buy && open && !t.isOwner && !mine;
  const fixedCond = t && t.condition !== "ANY" ? (t.condition as "NEW" | "USED") : null;   // alıcı konkret vəziyyət istəyir

  // BUY: satıcı öz elanını bağlaya bilər (onlayn alış üçün).
  useEffect(() => {
    if (!token || !canBid || !buy) return;
    fetch(`${API}/tenders/my-listings`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).then((r) => setMyListings(r.listings || [])).catch(() => {});
  }, [token, canBid, buy]);
  // Əvvəlki təklifim varsa, formanı bir dəfə onunla doldur.
  useEffect(() => {
    if (!mine || prefilled.current) return;
    prefilled.current = true;
    const id = setTimeout(() => {
      if (mine.listing) setListingId(mine.listing.id);
      if (mine.condition) setCond(mine.condition);
      if (mine.warranty) setWarranty(mine.warranty);
      setDelivery(!!mine.delivery);
      if (mine.message) setMessage(mine.message);
      if (mine.autoMin) setAutoMin(String(mine.autoMin));
    }, 0);
    return () => clearTimeout(id);
  }, [mine]);

  const call = async (path: string, init: RequestInit, ok: string) => {
    if (!token) { toast("Əvvəlcə daxil olun", "error"); router.replace(loginUrl()); return null; }
    setBusy(true);
    try {
      const form = init.body instanceof FormData;
      const r = await fetch(`${API}/tenders/${id}${path}`, { ...init, headers: { ...(form ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (!r.success) { toast(r.message || "Xəta baş verdi", "error"); return null; }
      toast(ok, "success"); await load(); return r;
    } catch { toast("Xəta baş verdi", "error"); return null; } finally { setBusy(false); }
  };

  const submitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number(price) || (mine ? mine.price : 0);
    if (!(p > 0)) { toast("Qiyməti yazın", "error"); return; }
    const c = fixedCond || cond;
    if (buy && !c) { toast("Məhsulun vəziyyətini seçin: yeni və ya işlənmiş", "error"); return; }
    const fd = new FormData();
    fd.set("price", String(p)); fd.set("message", message);
    if (listingId) fd.set("listingId", String(listingId));
    if (buy) { fd.set("condition", c); fd.set("warranty", warranty); fd.set("delivery", delivery ? "1" : "0"); }
    if (buy && Number(autoMin) > 0) {
      if (Number(autoMin) > p) { toast("Minimum qiymət təklif etdiyiniz qiymətdən yuxarı ola bilməz", "error"); return; }
      fd.set("autoMin", autoMin);
    }
    files.slice(0, 3).forEach((f) => fd.append("images", f));
    if (await call("/bid", { method: "POST", body: fd }, mine ? "Təklif yeniləndi" : "Təklifiniz göndərildi")) { setPrice(""); setFiles([]); }
  };
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qText.trim().length < 3) { toast("Sualınızı yazın", "error"); return; }
    if (await call("/questions", { method: "POST", body: JSON.stringify({ text: qText }) }, "Sualınız göndərildi")) setQText("");
  };
  const answer = async (qid: number) => {
    const a = (answers[qid] || "").trim();
    if (!a) { toast("Cavabı yazın", "error"); return; }
    if (await call(`/questions/${qid}/answer`, { method: "POST", body: JSON.stringify({ answer: a }) }, "Cavab göndərildi")) setAnswers((p) => ({ ...p, [qid]: "" }));
  };
  const accept = (b: TenderBidView) => {
    if (confirm(`${money(b.price)} təklifini seçirsiniz? Sorğu bağlanacaq və bu təklif qalib olacaq.`)) call(`/accept/${b.id}`, { method: "POST" }, "Qalib seçildi");
  };
  const deal = (result: "done" | "failed", question: string, ok: string) => {
    if (confirm(question)) call("/deal", { method: "POST", body: JSON.stringify({ result }) }, ok);
  };
  const join = async () => {
    if (!token) { toast("Qoşulmaq üçün daxil olun", "error"); router.replace(loginUrl()); return; }
    await call("/join", { method: "POST", body: JSON.stringify({ quantity: Number(joinQty) || 1 }) }, joined ? "Say dəyişdirildi" : "Sorğuya qoşuldunuz — haqq ödəmədən");
  };
  const leave = () => { if (confirm("Birgə alışdan çıxırsınız?")) call("/join", { method: "DELETE" }, "Sorğudan çıxdınız"); };
  const repeat = async () => {
    const r = await call("/repeat", { method: "POST" }, "Sorğu yenidən göndərildi");
    if (r?.tender?.id) router.push(`/sorgu/${r.tender.id}`);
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
  const bestWord = buy ? "ən ucuz" : "ən yüksək";
  // Təklif verən üçün ipucu: önə keçmək üçün lazım olan qiymət.
  const hint = best && !best.mine ? (buy ? best.price - rules.minStep : best.price + rules.minStep) : null;
  const closed = ["EXPIRED", "CANCELLED", "FAILED", "COMPLETED"].includes(t.status);
  const chips = [`📍 ${t.city}${t.countrywide ? " · bütün ölkə, çatdırılma ilə" : ""}`, t.subCategory ? `${t.category} › ${t.subCategory}` : `🏪 ${tenderCats(t).join(", ")}`, CONDITION_AZ[t.condition], (t.buyers ?? 1) > 1 ? `👥 ${t.buyers} alıcı · cəmi ${t.totalQuantity} ədəd` : `${t.quantity} ədəd`];

  return (
    <div className="tx w-full px-3 sm:px-5 lg:px-8 py-4 sm:py-6">
      <Link href="/sorgu" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">← Sorğular</Link>

      <div className="mt-3 grid lg:grid-cols-[1fr_380px] gap-4 items-start">
        {/* ── SOL: sorğu + təkliflər + suallar ── */}
        <div className="space-y-4 min-w-0">
          <div className={BOX}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${buy ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-amber-500/15 text-amber-600"}`}>{buy ? "Alış sorğusu" : "Satılır"}</span>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              <span className="text-xs text-muted ml-auto">№{t.id}</span>
            </div>
            <h1 className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">{t.title}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {chips.map((x) => <span key={x} className="px-2.5 py-1 rounded-lg bg-input-bg border border-card-border font-medium">{x}</span>)}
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
                  <a key={im} href={imgUrl(im)} target="_blank" rel="noreferrer" className="shrink-0"><img src={imgUrl(im)} alt="" className="h-28 w-28 rounded-xl object-cover border border-card-border" /></a>
                ))}
              </div>
            )}
            {/* Sahibin etibarı — satıcı boş sorğuya vaxt itirməsin */}
            {!t.isOwner && t.owner && (
              <p className={`mt-4 pt-3 border-t border-card-border text-xs ${t.owner.strikes ? "text-amber-600" : "text-muted"}`}>
                <b className="text-foreground">Sorğu sahibi:</b> {t.owner.total} sorğu açıb · {trustText(t.owner)}
              </p>
            )}
          </div>

          <div className={BOX}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Təkliflər <span className="text-muted font-semibold">({bids.length})</span></h2>
              <span className="text-[11px] text-muted">{buy ? "ucuzdan bahaya" : "yüksəkdən aşağıya"}</span>
            </div>
            {t.isOwner && selecting && (
              <p className="mt-3 rounded-xl border border-amber-400/60 bg-amber-500/10 px-3 py-2.5 text-sm font-semibold">
                Vaxt bitdi. İlk {rules.selectTop} təklifdən birini seçin — qiymətə, şərtlərə və satıcının etibarına baxın. Seçməsəniz {bestWord} təklif avtomatik qazanacaq.
              </p>
            )}
            {bids.length === 0 ? (
              <p className="mt-4 text-sm text-muted py-6 text-center">Hələ təklif yoxdur.{canBid ? " İlk təklifi siz verin." : ""}</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-2">
                {bids.map((b) => {
                  const lead = b.rank === 1;
                  const won = b.status === "WON";
                  const terms = bidTerms(b);
                  return (
                    <li key={b.id} className={`rounded-2xl border p-3 transition ${won ? "border-emerald-500/60 bg-emerald-500/5" : b.selectable && selecting ? "border-amber-400/70 bg-amber-500/5" : b.mine ? "border-[var(--brand-from)]/60 bg-[var(--brand-soft)]" : "border-card-border bg-input-bg/40"}`}>
                      <div className="flex items-center gap-3">
                        <span className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-sm font-extrabold ${lead ? "text-white bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)]" : "bg-card border border-card-border text-muted"}`}>{won ? "🏆" : b.rank}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold truncate">
                            {b.mine ? "Sizin təklifiniz" : b.bidder ? b.bidder.name : `${buy ? "Satıcı" : "Alıcı"} #${b.rank}`}
                            {b.bidder?.avgRating ? <span className="ml-1.5 text-xs text-amber-500 font-bold">★ {b.bidder.avgRating.toFixed(1)} <span className="text-muted font-medium">({b.bidder.ratingCount})</span></span> : null}
                          </p>
                          {b.bidder && <p className={`text-[11px] truncate ${b.bidder.strikes ? "text-amber-600 font-semibold" : "text-muted"}`}>{trustText(b.bidder)}</p>}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-base font-extrabold tabular-nums">{money(b.price)}</p>
                          {b.selectable && (
                            <button disabled={busy} onClick={() => accept(b)} className={`mt-1 px-2.5 py-1 rounded-lg text-[11px] ${BTN}`}>{selecting ? "Bunu seç" : "Qəbul et"}</button>
                          )}
                        </div>
                      </div>
                      {terms.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {terms.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-card border border-card-border text-[11px] font-semibold">{x}</span>)}
                        </div>
                      )}
                      {b.listing && <Link href={`/marketplace/${b.listing.id}`} className="mt-2 text-xs text-[var(--brand-to)] hover:underline truncate block">🔗 {b.listing.title}{b.listing.online ? " · onlayn alış" : ""}</Link>}
                      {b.message && <p className="mt-1.5 text-xs text-muted whitespace-pre-line">{b.message}</p>}
                      {(b.images?.length || 0) > 0 && (
                        <div className="mt-2 flex gap-2">
                          {b.images!.map((im) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <a key={im} href={imgUrl(im)} target="_blank" rel="noreferrer"><img src={imgUrl(im)} alt="Təklifin şəkli" className="h-16 w-16 rounded-lg object-cover border border-card-border" /></a>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {!t.isOwner && bids.length > 0 && <p className="mt-3 text-[11px] text-muted">Rəqiblərin adı gizlidir — yalnız qiymət, şərtlər və sıra görünür.</p>}
          </div>

          {/* Sual-cavab: təfərrüat sərbəst mətndir, satıcı təklifdən əvvəl soruşa bilir */}
          {(questions.length > 0 || canBid) && (
            <div className={BOX}>
              <h2 className="font-bold">Suallar <span className="text-muted font-semibold">({questions.length})</span></h2>
              <p className="mt-0.5 text-[11px] text-muted">Sualı kimin verdiyi göstərilmir; sual və cavabı hamı görür.</p>
              {questions.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2">
                  {questions.map((q) => (
                    <li key={q.id} className="rounded-2xl border border-card-border bg-input-bg/40 p-3">
                      <p className="text-sm font-semibold">{q.mine ? "Sizin sualınız: " : "Sual: "}<span className="font-normal">{q.text}</span></p>
                      {q.answer ? (
                        <p className="mt-1.5 text-sm text-foreground/85 whitespace-pre-line"><b className="text-[var(--brand-to)]">Cavab:</b> {q.answer}</p>
                      ) : t.isOwner ? (
                        <div className="mt-2 flex gap-2">
                          <input value={answers[q.id] || ""} onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))} maxLength={500} placeholder="Cavabınız" aria-label="Cavab" className={INPUT} />
                          <button disabled={busy} onClick={() => answer(q.id)} className={`shrink-0 px-4 rounded-xl text-sm ${BTN}`}>Cavabla</button>
                        </div>
                      ) : <p className="mt-1 text-xs text-muted">Cavab gözlənilir…</p>}
                    </li>
                  ))}
                </ul>
              )}
              {canBid && t.canOffer && (
                <form onSubmit={ask} className="mt-3 flex gap-2">
                  <input value={qText} onChange={(e) => setQText(e.target.value)} maxLength={300} placeholder={buy ? "Alıcıdan soruşun: rəng, yaddaş, nə vaxt lazımdır…" : "Satıcıdan soruşun: vəziyyəti, komplekt…"} aria-label="Sual" className={INPUT} />
                  <button type="submit" disabled={busy} className={`shrink-0 px-4 rounded-xl text-sm ${BTN}`}>Soruş</button>
                </form>
              )}
            </div>
          )}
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
            ) : selecting ? (
              <>
                <p className="text-xs font-semibold text-muted">{t.isOwner ? "Qalibi seçmək üçün qalan vaxt" : "Sorğu sahibi qalibi seçir"}</p>
                {t.selectDeadline && <Countdown endsAt={t.selectDeadline} onDone={load} className="text-3xl justify-center mt-1" />}
                <p className="mt-2 text-[11px] text-muted">Seçim olmasa, {bestWord} təklif avtomatik qazanır.</p>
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

          {/* Qalibdən sonra növbəti addım və nəticə */}
          {t.status === "AWARDED" && (t.isOwner || iWon) && (
            <div className="rounded-3xl border border-emerald-500/50 bg-emerald-500/5 p-5">
              <p className="font-bold">✅ Alqı-satqı başladı</p>
              {t.priceOfferId ? (
                (buy ? t.isOwner : iWon) ? (
                  <>
                    <p className="text-sm text-muted mt-1">Razılaşdırılmış qiymətlə indi sifariş verə bilərsiniz.</p>
                    <Link href={`/offers?id=${t.priceOfferId}`} className={`mt-3 block text-center py-3 rounded-2xl ${BTN}`}>Sifarişi tamamla →</Link>
                  </>
                ) : <p className="text-sm text-muted mt-1">Alıcı sifarişi rəsmiləşdirəndə «Sifarişlər» bölməsində görünəcək.</p>
              ) : (
                <>
                  <p className="text-sm text-muted mt-1">Qarşı tərəflə sayt daxili söhbətdə görüş, çatdırılma və ödənişi razılaşın. Telefon nömrələri paylaşılmır.</p>
                  <Link href="/" className={`mt-3 block text-center py-3 rounded-2xl ${BTN}`}>Söhbətə keç →</Link>
                  <div className="mt-4 pt-4 border-t border-emerald-500/30">
                    <p className="text-xs font-bold">Sövdələşmə necə bitdi?</p>
                    {t.isOwner ? (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button disabled={busy} onClick={() => deal("done", "Alqı-satqı baş tutdu?", "Sövdələşmə tamamlandı")} className="py-2.5 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:brightness-110 disabled:opacity-60">Baş tutdu</button>
                        <button disabled={busy} onClick={() => deal("failed", "Qalib sözünü tutmadı? Ona xəbərdarlıq yazılacaq və qalan təkliflər yenidən seçimə çıxacaq.", "Qeyd olundu — qalan təkliflərə baxın")}
                          className="py-2.5 rounded-xl text-sm font-bold border border-card-border bg-card hover:border-red-400 hover:text-red-500 disabled:opacity-60">Qalib imtina etdi</button>
                      </div>
                    ) : (
                      <button disabled={busy} onClick={() => deal("failed", "Qarşı tərəf alqı-satqını tamamlamadı? Ona xəbərdarlıq yazılacaq və sorğu bağlanacaq.", "Qeyd olundu")}
                        className="mt-2 w-full py-2.5 rounded-xl text-sm font-bold border border-card-border bg-card hover:border-red-400 hover:text-red-500 disabled:opacity-60">Qarşı tərəf imtina etdi</button>
                    )}
                    <p className="mt-2 text-[11px] text-muted">{t.isOwner ? "Baş tutduğunu siz təsdiqləyirsiniz. " : ""}İmtina edən tərəfin etibar göstəricisində bu qeyd olunur.</p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Birgə alış — başqasının sorğusuna pulsuz qoşulma */}
          {canJoin && (
            <div className="rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-5">
              <p className="font-bold">{joined ? `👥 Bu sorğuya qoşulmusunuz — ${joined.quantity} ədəd` : "👥 Siz də almaq istəyirsiniz? Pulsuz qoşulun"}</p>
              <p className="mt-1 text-sm text-muted">
                {joined ? "Qalib təklif seçiləndə eyni satıcıdan eyni qiymətə alacaqsınız — satıcı ilə söhbət avtomatik açılacaq."
                  : "Sorğu haqqı ödəmirsiniz. Alıcı çox olduqca satıcılar qiyməti endirir; qalib qiymət sizə də keçərli olur."}
              </p>
              <div className="mt-3 flex gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-card-border bg-card px-3 text-sm font-semibold">
                  Say
                  <input value={joinQty} onChange={(e) => setJoinQty(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" aria-label="Neçə ədəd" className="tx-bare w-12 bg-transparent border-0 p-0 text-center font-bold outline-none" />
                </label>
                <button disabled={busy} onClick={join} className={`flex-1 py-3 rounded-2xl ${BTN}`}>{joined ? "Sayı dəyiş" : "Sorğuya qoşul"}</button>
              </div>
              {joined && <button disabled={busy} onClick={leave} className="mt-2 w-full text-xs font-semibold text-muted hover:text-red-500">Birgə alışdan çıx</button>}
            </div>
          )}
          {joined && !open && (
            <div className="rounded-3xl border border-card-border bg-card p-5">
              <p className="font-bold">👥 Birgə alış — {joined.quantity} ədəd</p>
              {t.dealSellerId && winner ? (
                <>
                  <p className="mt-1 text-sm text-muted">Qalib qiymət <b className="text-foreground">{money(winner.price)}</b> sizə də keçərlidir.</p>
                  <Link href={`/?chat=${t.dealSellerId}&seg=BUSINESS`} className={`mt-3 block py-3 rounded-2xl text-center ${BTN}`}>Satıcı ilə söhbətə keç</Link>
                </>
              ) : <p className="mt-1 text-sm text-muted">{selecting ? "Sorğu sahibi qalibi seçir — nəticə bildirişlə gələcək." : "Bu sorğu qalibsiz bağlandı."}</p>}
            </div>
          )}

          {/* Təklif vermə */}
          {canBid && !token && (
            <div className="rounded-3xl border border-card-border bg-card p-5 text-center">
              <p className="font-bold">Təklif vermək üçün daxil olun</p>
              <Link href="/giris" className={`mt-3 block py-3 rounded-2xl ${BTN}`}>Daxil ol</Link>
            </div>
          )}
          {canBid && !!token && !t.canOffer && (
            <div className="rounded-3xl border border-amber-400/60 bg-amber-500/10 p-5">
              <p className="font-bold">Bu sorğuya təklif vermək üçün obyekt lazımdır</p>
              <p className="mt-1 text-sm text-muted">«{tenderCats(t).join("», «")}» tipində mağazanız və ya təsdiqlənmiş şəxsi obyektiniz olmalıdır.</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-center text-sm font-bold">
                <Link href="/sorgu?tab=incoming" className="py-2.5 rounded-xl border border-card-border bg-card hover:border-[var(--brand-from)]">Şəxsi obyekt</Link>
                <Link href="/business" className="py-2.5 rounded-xl border border-card-border bg-card hover:border-[var(--brand-from)]">Biznes kabineti</Link>
              </div>
            </div>
          )}
          {canBid && !!token && t.canOffer && (
            <form onSubmit={submitBid} className="rounded-3xl border border-card-border bg-card p-5">
              <p className="font-bold">{mine ? "Təklifinizi dəyişin" : buy ? "Qiymət və şərtlərinizi yazın" : "Alış qiyməti təklif edin"}</p>
              {mine?.autoMin != null && <p className="mt-1.5 text-xs font-semibold text-[var(--brand-to)]">⚙ Avto-endirmə aktivdir: sistem {money(mine.autoMin)}-ə qədər özü endirir.</p>}
              {mine && (
                <p className={`mt-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg inline-block ${mine.rank === 1 ? "bg-emerald-500/12 text-emerald-600" : "bg-amber-500/12 text-amber-600"}`}>
                  {mine.rank === 1 ? "🥇 Hazırda birincisiniz" : `Siz ${mine.rank}-ci yerdəsiniz — ${bestWord} ${money(best.price)}`}
                </p>
              )}
              <div className="relative mt-3">
                <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" aria-label="Qiymət"
                  placeholder={mine ? `${mine.price} (dəyişmək üçün yazın)` : hint && hint > 0 ? `önə keçmək üçün ${buy ? "≤" : "≥"} ${hint}` : "Qiymət"}
                  className="w-full px-4 py-3.5 pr-10 rounded-2xl bg-input-bg border border-input-border text-lg font-bold outline-none focus:border-[var(--brand-from)] focus:ring-2 focus:ring-[var(--brand-from)]/25" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted font-bold">₼</span>
              </div>
              <p className="mt-1 text-[11px] text-muted">{(t.totalQuantity ?? t.quantity) > 1 ? `1 ədədin qiyməti (cəmi ${t.totalQuantity ?? t.quantity} ədəd${(t.buyers ?? 1) > 1 ? `, ${t.buyers} alıcı` : ""}). ` : ""}{mine ? `Yeni qiymət ən azı ${rules.minStep} ₼ ${buy ? "ucuz" : "yüksək"} olmalıdır.` : ""}</p>

              {/* Şərtlər — alıcı təklifləri yalnız qiymətlə yox, bunlarla müqayisə edir */}
              {buy && (
                <div className="mt-3 space-y-3">
                  <div>
                    <p className="text-[11px] font-semibold text-muted mb-1">Məhsulun vəziyyəti</p>
                    <div className="tx-seg grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border" role="radiogroup" aria-label="Məhsulun vəziyyəti">
                      {(["NEW", "USED"] as const).map((c) => {
                        const on = (fixedCond || cond) === c;
                        return <button key={c} type="button" role="radio" aria-checked={on} disabled={!!fixedCond && fixedCond !== c} onClick={() => setCond(c)}
                          className={`h-9 text-sm font-bold transition disabled:opacity-40 ${on ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{c === "NEW" ? "Yeni" : "İşlənmiş"}</button>;
                      })}
                    </div>
                    {fixedCond && <p className="mt-1 text-[11px] text-muted">Alıcı yalnız {fixedCond === "NEW" ? "yeni" : "işlənmiş"} məhsul istəyir.</p>}
                  </div>
                  <div>
                    <label htmlFor="bid-warranty" className="block text-[11px] font-semibold text-muted mb-1">Zəmanət</label>
                    <select id="bid-warranty" value={warranty} onChange={(e) => setWarranty(e.target.value)} className={INPUT}>
                      {Object.entries(WARRANTY_AZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                    <input type="checkbox" checked={delivery} onChange={(e) => setDelivery(e.target.checked)} className="w-4 h-4 accent-[var(--brand-from)]" />
                    Çatdırılma var
                  </label>
                  <div>
                    <label htmlFor="bid-automin" className="block text-[11px] font-semibold text-muted mb-1">Avto-endirmə — minimum qiymət (istəyə görə)</label>
                    <div className="relative">
                      <input id="bid-automin" value={autoMin} onChange={(e) => setAutoMin(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="məs. 2200" className={`pr-9 ${INPUT}`} />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted font-bold">₼</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">Rəqib ucuz təklif verəndə sistem qiymətinizi bu həddə qədər özü endirir — siz saytda olmasanız da. Minimumu heç kim görmür.</p>
                  </div>
                </div>
              )}
              {buy && myListings.length > 0 && (
                <div className="mt-3">
                  <label htmlFor="bid-listing" className="block text-[11px] font-semibold text-muted mb-1">Elanınızı bağlayın (onlayn ödəniş üçün)</label>
                  <select id="bid-listing" value={listingId ?? ""} onChange={(e) => setListingId(e.target.value ? Number(e.target.value) : null)} className={INPUT}>
                    <option value="">— elansız (alış söhbətdə tamamlanır) —</option>
                    {myListings.map((l) => <option key={l.id} value={l.id}>{l.title} · {money(l.price)}{l.online ? "" : " (fərdi)"}</option>)}
                  </select>
                </div>
              )}
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={2} placeholder="Qeyd (model, rəng, komplekt, çatdırılma müddəti…) — istəyə görə" aria-label="Qeyd"
                className={`mt-3 resize-none ${INPUT}`} />
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 3))} />
              <button type="button" onClick={() => fileRef.current?.click()} className="mt-2 w-full py-2.5 rounded-xl border border-dashed border-input-border text-sm font-semibold hover:border-[var(--brand-from)] transition">
                {files.length ? `${files.length} şəkil seçildi` : (mine?.images?.length || 0) > 0 ? `${mine!.images!.length} şəkil var — dəyişmək üçün seçin` : "+ Məhsulun şəkli (3-ə qədər)"}
              </button>
              <button type="submit" disabled={busy} className={`mt-3 w-full py-3.5 rounded-2xl ${BTN}`}>
                {busy ? "Göndərilir…" : mine ? "Təklifi yenilə" : "Təklif ver"}
              </button>
              {mine && (
                <button type="button" disabled={busy} onClick={() => { if (confirm("Təklifinizi geri götürürsünüz?")) call("/bid", { method: "DELETE" }, "Təklif geri götürüldü"); }}
                  className="mt-2 w-full py-2 text-xs font-semibold text-muted hover:text-red-500">Təklifi geri götür</button>
              )}
              <p className="mt-2 text-[11px] text-muted text-center">Vaxt bitəndə sorğu sahibi ilk {rules.selectTop} təklifdən birini seçir; seçməsə {bestWord} təklif qazanır.</p>
            </form>
          )}

          {t.isOwner && open && (
            <div className="rounded-3xl border border-card-border bg-card p-5">
              <p className="text-sm text-muted">Vaxt bitəndə ilk {rules.selectTop} təklifdən birini {rules.selectHours} saat ərzində özünüz seçəcəksiniz. Gözləmək istəmirsinizsə, bəyəndiyiniz təklifi indi qəbul edin.</p>
              {bids.length === 0 && (
                <button disabled={busy} onClick={() => { if (confirm("Sorğunu ləğv edirsiniz?")) call("/cancel", { method: "POST" }, "Sorğu ləğv edildi"); }}
                  className="mt-3 w-full py-2.5 rounded-xl border border-card-border text-sm font-semibold text-muted hover:text-red-500 hover:border-red-400">Sorğunu ləğv et</button>
              )}
            </div>
          )}
          {t.isOwner && closed && (
            <div className="rounded-3xl border border-card-border bg-card p-5">
              <p className="text-sm text-muted">Bu sorğu bağlanıb. Eyni məhsulu eyni şərtlərlə bir kliklə yenidən soruşa bilərsiniz.</p>
              <button disabled={busy} onClick={repeat} className={`mt-3 w-full py-3 rounded-2xl ${BTN}`}>↻ Yenidən göndər</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
