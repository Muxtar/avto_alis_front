"use client";
// ANA SƏHİFƏ — saytın qarşılama səhifəsi. Sorğu pəncərəsi (alət) ayrıca /sorgu səhifəsindədir;
// buradakı axtarış, növ düymələri və kateqoriya kartları onu hazır sözlə açır.
// Giriş forması /giris səhifəsindədir — qonaq da bu səhifəni görür.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { API } from "@/lib/api";
import type { TenderCardData } from "@/lib/tender";
import TenderCard from "@/components/tender/TenderCard";
import ListingCard from "@/components/ListingCard";

type Listing = React.ComponentProps<typeof ListingCard>["listing"];

const MODES = [
  { id: "BUY", icon: "🛒", label: "Almaq", hint: "Yerlər sizə qiymət yazsın" },
  { id: "SELL", icon: "💰", label: "Satmaq", hint: "Alan yerlər qiymət versin" },
  { id: "BOOKING", icon: "🗓", label: "Bron", hint: "Masa, usta, salon üçün vaxt" },
  { id: "RESERVE", icon: "📦", label: "Rezerv", hint: "Malı sizin üçün saxlasınlar" },
];

const CATS = [
  { q: "aptek", icon: "💊", label: "Aptek" },
  { q: "telefon mağazası", icon: "📱", label: "Telefon" },
  { q: "restoran", icon: "🍽", label: "Restoran" },
  { q: "avtoservis", icon: "🔧", label: "Avtoservis" },
  { q: "mebel", icon: "🛋", label: "Mebel" },
  { q: "gül mağazası", icon: "💐", label: "Gül" },
  { q: "məişət texnikası", icon: "🧺", label: "Məişət texnikası" },
  { q: "tikinti materialları", icon: "🧱", label: "Tikinti" },
];

const STEPS = [
  { n: 1, t: "Axtarın", d: "Nə lazım olduğunu yazın — məsələn «aptek» və ya «telefon mağazası»." },
  { n: 2, t: "Yerləri seçin", d: "Xəritədə və siyahıda uyğun yerləri işarələyin." },
  { n: 3, t: "Bir sorğu göndərin", d: "Hamısına eyni anda gedir, cavablar və qiymətlər sizə gəlir." },
];

export default function Home() {
  const router = useRouter();
  const { isLoggedIn, authLoading, token, user, unreadMessages } = useAuth();
  const [term, setTerm] = useState("");
  const [mine, setMine] = useState<TenderCardData[]>([]);
  const [incoming, setIncoming] = useState<TenderCardData[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);

  useEffect(() => {
    let off = false;
    fetch(`${API}/listings?limit=6`).then((r) => r.json()).then((d) => { if (!off) setListings((d?.listings || []).slice(0, 6)); }).catch(() => {});
    return () => { off = true; };
  }, []);

  useEffect(() => {
    if (authLoading || !token) return;
    let off = false;
    const get = (p: string) => fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).catch(() => null);
    Promise.all([get("/tenders/my"), get("/tenders/incoming")]).then(([o, i]) => {
      if (off) return;
      setMine(o?.tenders || []);
      setIncoming(i?.tenders || []);
    });
    return () => { off = true; };
  }, [authLoading, token]);

  const go = (params: Record<string, string>) => {
    const q = new URLSearchParams(params).toString();
    router.push(q ? `/sorgu?${q}` : "/sorgu");
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); const q = term.trim(); go(q ? { q } : {}); };

  const openMine = mine.filter((t) => t.status === "OPEN").length;
  const newIncoming = incoming.filter((t) => t.isNew).length;
  const firstName = (user?.name || "").split(" ")[0];

  const sections = [
    { href: "/sorgu", icon: "🔎", t: "Sorğu", d: "Xəritədə yerləri seçin və hamısına bir sorğu göndərin." },
    { href: "/elanlar", icon: "🛍️", t: "Bazar", d: "Hazır elanlar: mal və xidmətləri birbaşa alın." },
    { href: isLoggedIn ? "#ai" : "/giris", icon: "✨", t: "AI köməkçi", d: "Nə axtardığınızı yazın — köməkçi tapmağa kömək etsin." },
    { href: isLoggedIn ? "/messages" : "/giris", icon: "💬", t: "Mesajlar", d: "Satıcı və alıcılarla yazışmalarınız bir yerdə." },
  ];

  const H2 = "text-lg sm:text-xl font-extrabold tracking-tight";

  return (
    <div className="tx w-full pb-10">
      {/* 1 — Qarşılama zolağı */}
      <section className="brand-band">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-12 text-center">
          <h1 className="text-[1.75rem] leading-tight sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            {isLoggedIn && firstName ? `Salam, ${firstName}. Nə lazımdır?` : "Nə lazımdır?"}
          </h1>
          <p className="mt-2 sm:mt-3 text-sm sm:text-lg opacity-90">Yazın, yerləri seçin — onlar sizə qiymət göndərsin.</p>

          <form onSubmit={submit} className="mt-5 sm:mt-7 mx-auto max-w-2xl flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-xl">
            <svg className="ml-2.5 w-5 h-5 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input value={term} onChange={(e) => setTerm(e.target.value)} maxLength={80} aria-label="Axtarış"
              placeholder="məs. aptek, telefon mağazası"
              className="home-search min-w-0 flex-1 h-11 sm:h-12 bg-transparent text-base text-slate-900 placeholder:text-slate-400 outline-none" />
            <button type="submit" className="shrink-0 h-11 sm:h-12 px-4 sm:px-6 rounded-xl brand-gradient text-white text-sm sm:text-base font-bold">Axtar</button>
          </form>

          <div className="mt-4 mx-auto max-w-2xl grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MODES.map((m) => (
              <button key={m.id} type="button" onClick={() => go(m.id === "BUY" ? {} : { mode: m.id })}
                className="rounded-xl bg-white/12 ring-1 ring-white/20 hover:bg-white/22 transition px-3 py-2.5 text-left">
                <span className="flex items-center gap-1.5 text-sm font-bold"><span aria-hidden>{m.icon}</span>{m.label}</span>
                <span className="mt-0.5 block text-[11.5px] leading-snug opacity-85">{m.hint}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-3 sm:px-5 lg:px-8">
        {/* 3 — Sizin üçün (daxil olmuş istifadəçi) */}
        {isLoggedIn && (
          <section className="mt-6 sm:mt-8">
            <h2 className={H2}>Sizin üçün</h2>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { href: "/sorgu", n: openMine, l: "açıq sorğunuz", e: "Sorğu göndər" },
                { href: "/sorgu?tab=incoming", n: newIncoming, l: "yeni gələn sorğu", e: "Gələn sorğular" },
                { href: "/messages", n: unreadMessages, l: "oxunmamış mesaj", e: "Mesajlar" },
              ].map((x) => (
                <Link key={x.href} href={x.href} className="rounded-2xl border border-card-border bg-card p-3 sm:p-4 transition hover:border-[var(--brand-from)]/60 hover:shadow-lg">
                  <span className={`block text-2xl sm:text-3xl font-extrabold tabular-nums ${x.n > 0 ? "text-[var(--brand-to)]" : "text-muted"}`}>{x.n}</span>
                  <span className="block text-xs sm:text-sm text-muted">{x.l}</span>
                  <span className="mt-1.5 block text-xs sm:text-sm font-bold">{x.e} →</span>
                </Link>
              ))}
            </div>
            {mine.length > 0 && (
              <>
                <div className="mt-5 flex items-baseline justify-between gap-3">
                  <h3 className="text-base font-bold">Son sorğularım</h3>
                  <Link href="/sorgu#cavablar" className="text-sm font-bold text-[var(--brand-to)] hover:underline">Hamısı →</Link>
                </div>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {mine.slice(0, 3).map((t) => <TenderCard key={t.id} t={t} />)}
                </div>
              </>
            )}
          </section>
        )}

        {/* 2 — Bölmələr */}
        <section className="mt-6 sm:mt-8">
          <h2 className={H2}>Saytda nə edə bilərsiniz</h2>
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            {sections.map((s) => {
              const inner = (
                <>
                  <span className="flex w-11 h-11 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-xl" aria-hidden>{s.icon}</span>
                  <span className="mt-3 block text-base font-extrabold">{s.t}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">{s.d}</span>
                </>
              );
              const cls = "block h-full text-left rounded-2xl border border-card-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-[var(--brand-from)]/60 hover:shadow-lg";
              return s.href === "#ai"
                ? <button key={s.t} type="button" onClick={() => window.dispatchEvent(new Event("toggle-inquiry-chat"))} className={cls}>{inner}</button>
                : <Link key={s.t} href={s.href} className={cls}>{inner}</Link>;
            })}
          </div>
        </section>

        {/* 4 — Kateqoriyalar */}
        <section className="mt-6 sm:mt-8">
          <h2 className={H2}>Nə axtarırsınız?</h2>
          <div className="mt-3 grid grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-3">
            {CATS.map((c) => (
              <button key={c.q} type="button" onClick={() => go({ q: c.q })}
                className="rounded-2xl border border-card-border bg-card px-1 py-3 sm:py-4 text-center transition hover:-translate-y-0.5 hover:border-[var(--brand-from)]/60 hover:shadow-lg">
                <span className="block text-2xl sm:text-3xl" aria-hidden>{c.icon}</span>
                <span className="mt-1.5 block text-xs sm:text-sm font-semibold leading-tight">{c.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 5 — Bazardan seçmələr */}
        {listings.length > 0 && (
          <section className="mt-6 sm:mt-8">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={H2}>Bazardan seçmələr</h2>
              <Link href="/elanlar" className="text-sm font-bold text-[var(--brand-to)] hover:underline whitespace-nowrap">Bazara keç →</Link>
            </div>
            <div className="mt-3 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
              {listings.map((l) => <ListingCard key={l.id} listing={l} />)}
            </div>
          </section>
        )}

        {/* 6 — Necə işləyir */}
        <section className="mt-6 sm:mt-8 rounded-3xl border border-card-border bg-card/60 p-4 sm:p-6">
          <h2 className={H2}>Sorğu necə işləyir</h2>
          <ol className="mt-3 grid gap-3 sm:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-3">
                <span className="shrink-0 w-9 h-9 rounded-full brand-gradient text-white font-extrabold flex items-center justify-center">{s.n}</span>
                <span>
                  <span className="block font-bold">{s.t}</span>
                  <span className="block text-sm text-muted leading-snug">{s.d}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/sorgu" className="h-11 px-5 inline-flex items-center rounded-xl brand-gradient text-white text-sm font-bold">Sorğu göndər</Link>
            {!authLoading && !isLoggedIn && (
              <Link href="/giris" className="h-11 px-5 inline-flex items-center rounded-xl border border-card-border bg-card text-sm font-bold">Daxil ol və ya qeydiyyatdan keç</Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
