"use client";
// Söhbətdəki şəxsin profili — çatın sağında açılan, bağlana bilən panel (WhatsApp «əlaqə məlumatı» kimi).
// Ayrıca səhifəyə keçmir; nömrə göstərilmir.
import { useEffect, useState } from "react";
import Link from "next/link";
import { API, imgUrl } from "@/lib/api";
import Avatar from "@/components/Avatar";
import SellerReputation, { type Reputation } from "@/components/SellerReputation";
import SellerProfile from "@/components/SellerProfile";

type Listing = { id: number; title: string; price: number | null; images?: string[]; type?: string };
type Profile = {
  user: {
    id: number; name: string | null; avatar: string | null; type: string; createdAt: string;
    profession?: string | null; professions?: string[] | null; bio?: string | null;
    sellerVerified?: boolean; idVerifyStatus?: string | null;
    consultationOffers?: { id: number; title: string; price: number; durationMinutes: number }[];
    socialLinks?: { platform: string; url: string }[];
    businessMemberships?: { id: number; business: { id: number; name: string }; object?: { id: number; name: string } | null }[];
  };
  listings: Listing[];
  stats: { totalListings: number; totalProducts: number; totalServices: number };
  reputation?: Reputation | null;
};

// Ay adları əl ilə — bəzi brauzerlərdə az-AZ lokalı «M03» kimi çıxır.
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const since = (iso: string) => { const d = new Date(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

export default function ProfilePanel({ userId, fallbackName, fallbackAvatar, onClose }: {
  userId: number; fallbackName?: string; fallbackAvatar?: string | null; onClose: () => void;
}) {
  const [data, setData] = useState<Profile | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [full, setFull] = useState(false);   // «Tam profil» — panel genişlənir, bütün detallar burada

  useEffect(() => {
    let alive = true;
    fetch(`${API}/sellers/${userId}?limit=6`).then((r) => r.json())
      .then((d) => { if (!alive) return; if (d?.user) { setData(d); setState("ok"); } else setState("error"); })
      .catch(() => { if (alive) setState("error"); });
    return () => { alive = false; };
  }, [userId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const u = data?.user;
  const name = u?.name || fallbackName || "İstifadəçi";
  const professions = [...new Set([u?.profession, ...(u?.professions || [])].filter(Boolean) as string[])];
  const verified = !!u && (u.sellerVerified || u.idVerifyStatus === "APPROVED");

  return (
    <aside aria-label="Profil" className={`fixed inset-0 z-[80] bg-card flex flex-col lg:static lg:z-auto ${full ? "lg:w-[28rem] xl:w-[34rem]" : "lg:w-80 xl:w-[22rem]"} lg:shrink-0 lg:border-l lg:border-card-border transition-[width] duration-200`}>
      <div className="flex items-center gap-2 p-3 border-b border-card-border">
        <button onClick={onClose} title="Bağla" aria-label="Profili bağla"
          className="w-9 h-9 rounded-xl text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <p className="font-semibold text-sm flex-1">{full ? "Tam profil" : "Profil"}</p>
        {full && <button onClick={() => setFull(false)} className="h-9 px-3 rounded-xl text-xs font-bold text-muted hover:text-foreground hover:bg-input-bg">Qısa görünüş</button>}
      </div>

      {full ? (
        <div className="flex-1 min-h-0 overflow-y-auto"><SellerProfile id={userId} embedded /></div>
      ) : (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="flex flex-col items-center text-center px-5 pt-6 pb-5 border-b border-card-border">
          <Avatar name={name} src={u?.avatar ?? fallbackAvatar} className="w-24 h-24 text-2xl" rounded="rounded-full" />
          <p className="mt-3 font-bold text-lg leading-tight flex items-center gap-1.5">
            {name}
            {verified && <span title="Təsdiqlənmiş" className="w-4.5 h-4.5 rounded-full bg-[var(--brand-to)] text-white text-[10px] inline-flex items-center justify-center px-1">✓</span>}
          </p>
          {professions.length > 0 && <p className="mt-0.5 text-sm text-muted">{professions.join(" · ")}</p>}
          {u && <p className="mt-1 text-xs text-muted">{since(u.createdAt)}-dən tradixai-da</p>}
          {data?.reputation && <SellerReputation reputation={data.reputation} className="mt-3" />}
        </div>

        {state === "loading" && <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-[var(--brand-to)] border-t-transparent rounded-full animate-spin" /></div>}
        {state === "error" && <p className="px-5 py-6 text-sm text-muted text-center">Profil yüklənmədi.</p>}

        {u && data && (
          <>
            {u.bio && (
              <section className="px-5 py-4 border-b border-card-border">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-1">Haqqında</p>
                <p className="text-sm whitespace-pre-wrap break-words">{u.bio}</p>
              </section>
            )}

            {!!u.businessMemberships?.length && (
              <section className="px-5 py-4 border-b border-card-border">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-1.5">İş yeri</p>
                <div className="space-y-1">
                  {u.businessMemberships.map((m) => (
                    <p key={m.id} className="text-sm">{m.business.name}{m.object ? <span className="text-muted"> · {m.object.name}</span> : null}</p>
                  ))}
                </div>
              </section>
            )}

            {!!u.consultationOffers?.length && (
              <section className="px-5 py-4 border-b border-card-border">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-1.5">Rəy (konsultasiya)</p>
                <div className="space-y-1.5">
                  {u.consultationOffers.map((o) => (
                    <div key={o.id} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">{o.title}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{o.price} ₼ <span className="text-muted font-normal">/ {o.durationMinutes} dəq</span></span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="px-5 py-4 border-b border-card-border">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Elanları · {data.stats.totalListings}</p>
              </div>
              {data.listings.length === 0 ? (
                <p className="text-sm text-muted">Aktiv elanı yoxdur.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {data.listings.slice(0, 6).map((l) => (
                    <Link key={l.id} href={`/marketplace/${l.id}`} title={l.title} className="group block min-w-0">
                      <span className="block aspect-square rounded-xl overflow-hidden bg-input-bg border border-card-border">
                        {l.images?.[0]
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={imgUrl(l.images[0])} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          : <span className="w-full h-full flex items-center justify-center text-muted text-xs">şəkil yox</span>}
                      </span>
                      <span className="block mt-1 text-[11px] leading-tight truncate">{l.title}</span>
                      {l.price != null && <span className="block text-[11px] font-bold tabular-nums">{l.price} ₼</span>}
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {!!u.socialLinks?.length && (
              <section className="px-5 py-4 border-b border-card-border">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-1.5">Təsdiqlənmiş hesablar</p>
                <div className="flex flex-wrap gap-1.5">
                  {u.socialLinks.map((s) => (
                    <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-full bg-input-bg border border-card-border text-xs font-medium hover:text-[var(--brand-to)]">{s.platform}</a>
                  ))}
                </div>
              </section>
            )}

            <div className="p-4">
              <button type="button" onClick={() => setFull(true)} className="w-full flex items-center justify-center h-11 border border-card-border bg-card text-sm font-bold hover:bg-input-bg">
                Tam profili gör
              </button>
            </div>
          </>
        )}
      </div>
      )}
    </aside>
  );
}
