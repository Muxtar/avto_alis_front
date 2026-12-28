"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import ListingCard from "@/components/ListingCard";
import ComplaintButton from "@/components/ComplaintButton";
import SellerReputation from "@/components/SellerReputation";
import ReviewsSection from "@/components/ReviewsSection";
import ShareButton from "@/components/ShareButton";
import QRShare from "@/components/QRShare";
import { API, imgUrl } from "@/lib/api";
import { groupSelectedParts } from "@/lib/sellerCategories";
import { SOCIAL_META } from "@/lib/social";
import SocialIcon from "@/components/SocialIcon";
import OfferModal, { type OfferTarget } from "@/components/OfferModal";

import { loginUrl } from "@/lib/authNav";
/** Şəxsin tam profili. Həm /seller/[id] səhifəsi, həm də çatın sağ paneli (`embedded`) bunu göstərir.
 *  Düzülüş ekranın yox, ÖZ qabının eninə görə dəyişir (@container) — dar paneldə telefon görünüşü alınır. */
export default function SellerProfile({ id, embedded = false }: { id: string | number; embedded?: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { token, isLoggedIn, user: me } = useAuth();
  // Öz profilində "Mesaj yaz" göstərilmir.
  const meId = me?.id ?? null;
  const router = useRouter();
  const params = { id: String(id) };
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const reqBusy: number | null = null;
  // İxtisas bölməsindən gəlibsə (?from=ixtisas) VƏ YA şəxs rəy (konsultasiya) təklif edirsə →
  // məhsul satışı və telefon gizlədilir; rəy yönümlü kompakt profil (platformadan kənar əlaqə olmasın).
  const [fromIxtisas, setFromIxtisas] = useState(false);
  // Qapı QR kodu (?ev=1) — evin qapısındakı QR skan edilib: ünvan + fərdi elanlar.
  const [evMode, setEvMode] = useState<boolean | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setFromIxtisas(sp.get("from") === "ixtisas");
    setEvMode(sp.get("ev") === "1");
  }, []);

  // Alıcı neçə blok almaq istəyir (məs. 1 saatlıq təklifdən 2 ədəd = 2 saat).
  const [qty, setQty] = useState<{ [offerId: number]: number }>({});
  const getQty = (id: number) => qty[id] || 1;

  // «Rəy al» — əvvəl ödəniş, sonra qəbul (OfferModal). Paket və ya öz təklifin.
  const [offerTarget, setOfferTarget] = useState<OfferTarget | null>(null);
  const requestConsultation = (offerId: number) => {
    if (!isLoggedIn) { router.replace(loginUrl()); return; }
    const o = data?.user?.consultationOffers?.find((x: any) => x.id === offerId);
    if (!o) return;
    setOfferTarget({ kind: "package", offerId, name: data.user.name, title: o.title, price: o.price, minutes: o.durationMinutes, quantity: getQty(offerId) });
  };

  useEffect(() => {
    if (evMode === null) return;
    fetch(`${API}/sellers/${params.id}${evMode ? "?ev=1" : ""}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => { toast(t('error'), 'error'); })
      .finally(() => setLoading(false));
  }, [params.id, evMode]);

  if (loading) {
    return (
      <div className={`${embedded ? "py-16" : "min-h-[calc(100vh-64px)]"} flex items-center justify-center`}>
        <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data?.user) {
    return (
      <div className={`${embedded ? "py-16" : "min-h-[calc(100vh-64px)]"} flex items-center justify-center`}>
        <p className="text-muted">{t("adminNoData")}</p>
      </div>
    );
  }

  const { user, listings, stats } = data;
  // Rəy təklif edən şəxs → profili həmişə rəy rejimində (telefon + məhsullar gizli, ayrı kimlik).
  const ixtisasMode = fromIxtisas || (user?.consultationOffers?.length > 0);
  const typeLabel = user.type === "MECHANIC" ? t("tabMechanic") : user.type === "PARTS_SELLER" ? t("tabPartsSeller") : t("tabCarOwner");
  const typeColor = user.type === "MECHANIC" ? "from-green-500 to-emerald-600" : user.type === "PARTS_SELLER" ? "from-purple-500 to-violet-600" : "from-blue-500 to-blue-600";
  const memberDate = new Date(user.createdAt).toLocaleDateString("az-AZ", { year: "numeric", month: "long", day: "numeric" });

  const computeAge = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso); const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
    return a >= 0 && a < 130 ? a : null;
  };
  const age = computeAge(user.birthDate);

  const filteredListings = typeFilter === "all" ? listings : listings.filter((l: any) => l.type === typeFilter);

  return (
    <div className="@container">
    <div className={`${ixtisasMode ? "max-w-3xl" : "max-w-7xl"} mx-auto px-3 @2xl:px-6 @5xl:px-8 py-4 @2xl:py-6`}>
      {/* Geri qayıtma qlobal BackButton ilə edilir (layout) */}
      {offerTarget && <OfferModal target={offerTarget} onClose={() => setOfferTarget(null)} />}

      {/* Qapı QR kodu — evdə satılan məhsullar */}
      {data.home && (
        <div className="mb-4 rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 @2xl:p-5 flex flex-col @2xl:flex-row @2xl:items-center gap-3">
          <span className="w-12 h-12 rounded-xl bg-orange-500/15 text-2xl flex items-center justify-center shrink-0">🏠</span>
          <div className="flex-1 min-w-0">
            <p className="font-bold">Bu evdə satılan məhsullar</p>
            <p className="text-sm text-muted break-words">{data.home.address}</p>
          </div>
          {data.home.lat != null && data.home.lng != null && (
            <a href={`https://www.google.com/maps?q=${data.home.lat},${data.home.lng}`} target="_blank" rel="noopener noreferrer"
              className="shrink-0 px-3.5 py-2 rounded-xl text-sm font-semibold bg-input-bg border border-input-border hover:border-orange-500/50">📍 Xəritədə</a>
          )}
        </div>
      )}

      {/* Seller Profile Card */}
      <div className="bg-card border border-card-border rounded-2xl p-5 @2xl:p-8 mb-6">
        <div className="flex flex-col @2xl:flex-row items-start gap-5">
          {/* Avatar */}
          {user.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${imgUrl(user.avatar)}`} alt={user.name} className="w-20 h-20 @2xl:w-24 @2xl:h-24 object-cover rounded-full shrink-0 shadow-lg ring-4 ring-card" />
          ) : (
            <div className={`w-20 h-20 @2xl:w-24 @2xl:h-24 bg-gradient-to-br ${typeColor} rounded-full flex items-center justify-center text-white font-bold text-2xl @2xl:text-3xl shrink-0 shadow-lg ring-4 ring-card`}>
              {user.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
            </div>
          )}

          {/* Info */}
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h1 className="text-xl @2xl:text-2xl font-bold">{user.name}</h1>
              {user.type !== "CAR_OWNER" && (
                <span className={`px-3 py-1 bg-gradient-to-r ${typeColor} rounded-lg text-xs font-medium text-white`}>
                  {typeLabel}
                </span>
              )}
              {user.idVerifyStatus === "APPROVED" && (
                <span className="px-2.5 py-1 bg-green-500/10 text-green-500 rounded-lg text-xs font-medium">✓ Təsdiqlənmiş</span>
              )}
              {!ixtisasMode && data.reputation && <SellerReputation reputation={data.reputation} />}
              {/* İxtisas profilində paylaşım İxtisas kontekstini saxlayır (?from=ixtisas) —
                  qarşı tərəf də eyni rəy yönümlü profili görsün (telefon/məhsullar gizli). */}
              {/* Mesaj yaz — sayt daxili chat. Telefon göstərilmədiyi üçün əlaqənin
                  əsas yoludur. Öz profilində göstərilmir. */}
              {user.id !== meId && !embedded && (
                <button
                  onClick={() => {
                    if (!isLoggedIn || !token) { router.push(`/?next=/seller/${params.id}`); return; }
                    router.push(`/?chat=${user.id}&name=${encodeURIComponent(user.name || "")}`);
                  }}
                  className="ml-auto shrink-0 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl text-white text-sm font-bold cta-gradient hover:opacity-90 transition-opacity">
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" /></svg>
                  Mesaj yaz
                </button>
              )}
              <ShareButton title={user.name} text={`${user.name}${user.profession ? ` — ${user.profession}` : ""} · tradixai`} path={ixtisasMode ? `/seller/${params.id}?from=ixtisas` : `/seller/${params.id}`} compact className={`${user.id !== meId ? "" : "ml-auto "}shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-xl bg-input-bg border border-input-border text-muted hover:text-orange-500 hover:border-orange-500/50 transition-all`} />
              <QRShare path={ixtisasMode ? `/seller/${params.id}?from=ixtisas` : `/seller/${params.id}`} title={user.name} subtitle={ixtisasMode ? (user.profession ? `${user.profession} · İxtisas` : "İxtisas profili") : (user.profession || "Profil")} compact className="shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-xl bg-input-bg border border-input-border text-muted hover:text-orange-500 hover:border-orange-500/50 transition-all" />
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted mb-4">
              {/* Telefon nömrəsi göstərilmir — əlaqə yalnız sayt daxili chat ilə. */}
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                </svg>
                {t("sellerMember")}: {memberDate}
              </span>
              {user.gender && (
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" /></svg>
                  {user.gender}{age !== null ? `, ${age} yaş` : ""}
                </span>
              )}
              {!user.gender && age !== null && (
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" /></svg>
                  {age} yaş
                </span>
              )}
              {(user.professions?.length ? user.professions : (user.profession ? [user.profession] : [])).length > 0 && (
                <span className="flex items-center gap-1.5 flex-wrap">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z" /></svg>
                  {(user.professions?.length ? user.professions : [user.profession]).map((pr: string) => (
                    <span key={pr} className="px-2 py-0.5 rounded-lg text-xs font-semibold bg-orange-500/10 text-orange-500">{pr}</span>
                  ))}
                </span>
              )}
            </div>

            {user.bio && (
              <p className="text-sm text-foreground/80 mb-4 whitespace-pre-line max-w-prose">{user.bio}</p>
            )}

            {/* Rəsmi işçilik — yalnız hər iki tərəfin təsdiqlədiyi (ACTIVE) üzvlüklər */}
            {user.businessMemberships?.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-4">
                {user.businessMemberships.map((m: any) => (
                  <span key={m.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 text-blue-500 border border-blue-500/20 rounded-xl text-xs font-semibold">
                    🏢 Rəsmi işçi: {m.business.name}{m.object ? ` — ${m.object.name}` : ""}
                  </span>
                ))}
              </div>
            )}

            {/* Rəy konsultasiyası təklifləri (çoxlu) — detallı kartlar */}
            {user.consultationOffers?.length > 0 && (
              <div className="mb-4">
                <p className="text-xs font-semibold text-muted flex items-center gap-1.5 mb-2">🗣️ Rəy konsultasiyası</p>
                <div className="space-y-2.5">
                  {user.consultationOffers.map((o: any) => (
                    <div key={o.id} className="rounded-2xl border border-orange-500/30 bg-orange-500/5 overflow-hidden">
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-[15px] leading-tight">{o.title || "Rəy konsultasiyası"}</p>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted bg-input-bg border border-input-border rounded-md px-2 py-0.5">
                                ⏱ {o.durationMinutes * getQty(o.id)} dəq
                              </span>
                              <span className="text-lg font-extrabold text-orange-500">
                                {Math.round(o.price * getQty(o.id) * 100) / 100} <span className="text-xs font-bold">AZN</span>
                              </span>
                              {getQty(o.id) > 1 && (
                                <span className="text-[11px] text-muted">({getQty(o.id)} × {o.durationMinutes} dəq · {o.price} AZN)</span>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            {/* Neçə blok? — qiymət və müddət avtomatik vurulur */}
                            <div className="flex items-center bg-input-bg border border-input-border rounded-xl overflow-hidden">
                              <button type="button" onClick={() => setQty((p) => ({ ...p, [o.id]: Math.max(1, getQty(o.id) - 1) }))}
                                className="w-8 h-9 text-lg font-bold text-muted hover:text-foreground">−</button>
                              <span className="w-7 text-center text-sm font-bold">{getQty(o.id)}</span>
                              <button type="button" onClick={() => setQty((p) => ({ ...p, [o.id]: Math.min(24, getQty(o.id) + 1) }))}
                                className="w-8 h-9 text-lg font-bold text-muted hover:text-foreground">+</button>
                            </div>
                            <button onClick={() => requestConsultation(o.id)} disabled={reqBusy === o.id} className="px-5 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50 shadow-sm">
                              {reqBusy === o.id ? "..." : "Rəy al"}
                            </button>
                          </div>
                        </div>
                        {o.description && <p className="text-[13px] text-foreground/80 mt-2.5 whitespace-pre-line leading-snug">{o.description}</p>}
                      </div>
                    </div>
                  ))}
                </div>
                <button onClick={() => { if (!isLoggedIn) { router.replace(loginUrl()); return; } setOfferTarget({ kind: "user", id: user.id, name: user.name, avatar: user.avatar }); }}
                  className="mt-2.5 w-full py-2.5 rounded-xl border border-dashed border-orange-500/50 text-orange-600 text-sm font-semibold hover:bg-orange-500/5">
                  ✍️ Öz təklifini yaz (müddət + qiymət)
                </button>
                <p className="text-[11px] text-muted mt-2">ℹ️ Ödəniş əvvəlcədən alınır və platformada saxlanılır. Peşəkar qəbul edəndə söhbət açılır; öz qiymətini təklif edə bilər. 7 gün cavab gəlməsə pul avtomatik qaytarılır.</p>
              </div>
            )}

            {/* Profil haqqında şikayət */}
            <div className="mb-3">
              <ComplaintButton targetUserId={Number(params.id)} label="⚠ Bu profil haqqında şikayət et" className="text-xs text-muted hover:text-red-500" />
            </div>

            {/* Workplaces */}
            {user.workplaces?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {user.workplaces.map((w: any) => (
                  <div key={w.id} className="flex items-center gap-1.5 px-3 py-1.5 bg-input-bg border border-input-border rounded-lg text-xs">
                    <svg className="w-3.5 h-3.5 text-orange-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                    </svg>
                    <span className="font-medium">{w.name}</span>
                    <span className="text-muted">- {w.address}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Təsdiqlənmiş sosial media hesabları */}
            {user.socialLinks?.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {user.socialLinks.map((s: any) => {
                  const meta = SOCIAL_META[s.platform] || { label: s.platform, icon: "🔗" };
                  return (
                    <a key={s.platform} href={s.url} target="_blank" rel="noreferrer"
                       title={`Bu hesabın ${user.name} şəxsinə məxsus olduğu tradixai tərəfindən təsdiqlənib${s.verifiedAt ? ` (${new Date(s.verifiedAt).toLocaleDateString("az-AZ")})` : ""}`}
                       className="flex items-center gap-2 pl-1.5 pr-3 py-1.5 bg-input-bg border border-input-border rounded-xl text-xs hover:border-green-500/50 transition-colors">
                      <span className="w-6 h-6 rounded-lg bg-card flex items-center justify-center"><SocialIcon platform={s.platform} className="w-4 h-4" /></span>
                      <span className="min-w-0">
                        <span className="block font-semibold leading-tight">{meta.label}</span>
                        <span className="block text-[10px] text-muted leading-tight truncate max-w-[140px]">{s.url.replace(/^https?:\/\/(www\.)?[^/]+\/?/, "").replace(/^@?/, "@") || s.url.replace(/^https?:\/\//, "")}</span>
                      </span>
                      <span className="text-[10px] font-bold text-green-600 bg-green-500/10 rounded-full px-1.5 py-0.5">✓ təsdiqli</span>
                    </a>
                  );
                })}
              </div>
            )}

            {/* Xidmət markaları */}
            {(user.serviceAllBrands || user.serviceBrands?.length > 0) && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-muted mb-1.5">{t("serviceBrandsTitle")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {user.serviceAllBrands ? (
                    <span className="px-2.5 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg text-xs font-medium text-orange-500">
                      {t("allBrands")}
                    </span>
                  ) : (
                    user.serviceBrands.map((b: string) => (
                      <span key={b} className="px-2.5 py-1 bg-input-bg border border-input-border rounded-lg text-xs font-medium">{b}</span>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* İxtisas kateqoriyaları */}
            {user.serviceCategories?.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold text-muted">{t("serviceCategoriesTitle")}</p>
                {groupSelectedParts(user.serviceCategories).map(({ category, parts }) => (
                  <div key={category.id}>
                    <p className="text-xs font-medium mb-1">{category.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {parts.map((p) => (
                        <span key={p.id} className="px-2.5 py-1 bg-input-bg border border-input-border rounded-lg text-[11px] text-muted">{p.name}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Stats — İxtisas rejimində məhsul saylarını göstərmirik (kompakt) */}
          {!ixtisasMode && (
          <div className="flex gap-4 @2xl:gap-6 shrink-0">
            <div className="text-center">
              <p className="text-2xl font-bold text-orange-500">{stats.totalListings}</p>
              <p className="text-xs text-muted">{t("sellerAllListings")}</p>
            </div>
            {stats.totalProducts > 0 && (
              <div className="text-center">
                <p className="text-2xl font-bold text-orange-400">{stats.totalProducts}</p>
                <p className="text-xs text-muted">{t("productsFilter")}</p>
              </div>
            )}
            {stats.totalServices > 0 && (
              <div className="text-center">
                <p className="text-2xl font-bold text-green-400">{stats.totalServices}</p>
                <p className="text-xs text-muted">{t("servicesFilter")}</p>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* İctimai CV və peşə sənədləri */}
      {(user.cvFile || user.professionDocuments?.length > 0) && (
        <div className="bg-card border border-card-border rounded-2xl p-5 @2xl:p-6 mb-6">
          <h2 className="text-base font-semibold mb-3">Sənədlər və ixtisas</h2>
          <div className="flex flex-wrap gap-2.5">
            {user.cvFile && (
              <a href={`${imgUrl(user.cvFile)}`} target="_blank" rel="noreferrer"
                 className="flex items-center gap-2 px-3.5 py-2 bg-input-bg border border-input-border rounded-xl text-sm hover:border-orange-500/50 transition-colors">
                <span>📄 CV-yə bax</span>
                <span className="px-1.5 py-0.5 bg-green-500/10 text-green-500 rounded text-[11px] font-bold">YES</span>
              </a>
            )}
            {user.professionDocuments?.map((d: any) => (
              <a key={d.id} href={`${imgUrl(d.image)}`} target="_blank" rel="noreferrer"
                 className="flex items-center gap-2 px-3.5 py-2 bg-input-bg border border-input-border rounded-xl text-sm hover:border-orange-500/50 transition-colors">
                <span className="font-medium">{d.title}</span>
                {d.documentType && <span className="text-[11px] text-muted">· {d.documentType}</span>}
                <span className="px-1.5 py-0.5 bg-green-500/10 text-green-500 rounded text-[11px] font-bold">YES</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* İxtisas rejimi: məhsul satışı yox — yalnız Rəy konsultasiyası */}
      {ixtisasMode ? (
        <div className="text-center py-8 text-muted text-sm bg-card border border-card-border rounded-2xl">
          {user.consultationOffers?.length > 0
            ? <>🗣️ Bu peşəkarla əlaqə <b className="text-foreground">Rəy konsultasiyası</b> üzərindən qurulur. Yuxarıdakı təklifdən «Rəy al» düyməsinə basın.</>
            : <>🗣️ Bu peşəkar hələ <b className="text-foreground">Rəy konsultasiyası</b> təklifi yaratmayıb. Daha sonra yenidən yoxlayın.</>}
        </div>
      ) : (
        <>
          {/* Filter + Listings */}
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">{t("sellerListings")}</h2>
            <div className="flex gap-1 bg-input-bg border border-input-border rounded-xl p-1">
              {[
                { id: "all", label: t("all") },
                { id: "PRODUCT", label: t("productsFilter") },
                { id: "SERVICE", label: t("servicesFilter") },
              ].map((btn) => (
                <button
                  key={btn.id}
                  onClick={() => setTypeFilter(btn.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    typeFilter === btn.id ? "bg-orange-500 text-white shadow-sm" : "text-muted hover:text-foreground"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {filteredListings.length === 0 ? (
            <div className="text-center py-16 text-muted">{t("noResults")}</div>
          ) : (
            <div className="grid grid-cols-2 @2xl:grid-cols-2 @5xl:grid-cols-3 @7xl:grid-cols-4 gap-3 @2xl:gap-4">
              {filteredListings.map((listing: any) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          )}
        </>
      )}

      {/* İxtisas / rəy profili rəyləri — yalnız peşəkardan rəy/konsultasiya alan yaza bilər */}
      {user?.profession && <ReviewsSection base={`/professionals/${params.id}`} title="İxtisas / rəy rəyləri" ownerId={Number(params.id)} />}
    </div>
    </div>
  );
}
