"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { API } from "@/lib/api";
import { loadActiveAds, trackImpressions, adImg, type PublicAd, type BannerRow } from "@/components/HomeCarousel";

// Bazarın ana səhifəsində elanların üstündəki nazik «Reklam» zolağı.
// Karusel və yan bannerlər götürüləndən sonra ödənişli reklamların göstərildiyi yer budur:
// «Ana karusel» paketi zolaqda öndə və böyük kartla, «Yan banner» paketi ardınca adi kartla çıxır.
// Reklam yoxdursa zolaq ümumiyyətlə görünmür.
const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

export default function AdStrip() {
  const [ads, setAds] = useState<PublicAd[]>([]);
  const [banners, setBanners] = useState<BannerRow[]>([]);   // adminin öz şəkil bannerləri — ödənişli reklamlardan sonra
  const seen = useRef(false);

  useEffect(() => {
    let alive = true;
    loadActiveAds().then((all) => {
      if (!alive) return;
      const main = shuffle(all.filter((a) => a.placement === "MAIN"));
      const side = shuffle(all.filter((a) => a.placement !== "MAIN"));
      setAds([...main, ...side].slice(0, 12));
    });
    fetch(`${API}/banners`).then((r) => r.json())
      .then((d) => {
        if (!alive || !d?.success) return;
        const rows: BannerRow[] = (d.banners || []).filter((b: BannerRow) => b.kind !== "SITE" && b.active !== false && !!b.image);
        setBanners(rows.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).slice(0, 6));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Göstərilmə yalnız zolaq həqiqətən ekrana düşəndə və yalnız bir dəfə sayılır.
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !ads.length || seen.current) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { seen.current = true; trackImpressions(ads.map((a) => a.id)); io.disconnect(); }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [ads]);

  if (!ads.length && !banners.length) return null;

  const click = (id: number) => {
    try { navigator.sendBeacon?.(`${API}/ads/${id}/click`, new Blob(["{}"], { type: "application/json" })); } catch { /* keç */ }
  };

  return (
    <section ref={ref} aria-label="Reklam" className="mb-5">
      <div className="flex items-center justify-between mb-2 px-1">
        <p className="text-[11px] font-bold uppercase tracking-[.12em] text-muted">Reklam</p>
        <Link href="/reklam" className="text-xs font-semibold text-[var(--brand-to)] hover:underline">Reklam ver</Link>
      </div>
      <div className="ad-strip flex gap-3 overflow-x-auto pb-1 snap-x">
        {ads.map((a) => {
          const big = a.placement === "MAIN";
          const img = adImg(a.productImage || a.image);
          return (
            <a key={a.id} href={a.href} onClick={() => click(a.id)}
              className={`snap-start shrink-0 ${big ? "w-[300px] sm:w-[340px]" : "w-[240px] sm:w-[260px]"} flex items-center gap-3 p-2.5 rounded-2xl bg-card border border-card-border hover:border-[var(--brand-to)] transition-colors`}>
              <span className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-input-bg flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {img ? <img src={img} alt="" className="w-full h-full object-cover" /> : <span aria-hidden className="text-xl">📣</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-semibold text-muted">{a.sellerKind === "BUSINESS" ? "Sahibkar" : "Fərdi"}{a.city ? ` · ${a.city}` : ""}</span>
                <span className="block text-sm font-bold leading-snug line-clamp-2 text-foreground">{a.headline}</span>
                {typeof a.price === "number" && a.price > 0 && (
                  <span className="block text-sm font-extrabold text-[var(--brand-to)] mt-0.5">{a.price} <span className="text-[10px] font-semibold text-muted">AZN</span></span>
                )}
              </span>
            </a>
          );
        })}
        {banners.map((b) => {
          const ext = !!b.link && /^https?:/.test(b.link);
          return (
            <a key={`b${b.id}`} href={b.link || "#"} target={ext ? "_blank" : undefined} rel={ext ? "noreferrer" : undefined}
              className="snap-start shrink-0 w-[240px] sm:w-[260px] flex items-center gap-3 p-2.5 rounded-2xl bg-card border border-card-border hover:border-[var(--brand-to)] transition-colors">
              <span className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-input-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={adImg(b.image)} alt="" className="w-full h-full object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-semibold text-muted">tradixai</span>
                <span className="block text-sm font-bold leading-snug line-clamp-2 text-foreground">{b.title || "Kampaniya"}</span>
                {b.subtitle && <span className="block text-xs text-muted line-clamp-1 mt-0.5">{b.subtitle}</span>}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
