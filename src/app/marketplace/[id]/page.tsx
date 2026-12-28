"use client";
import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { useLive } from "@/lib/live";
import { useCart } from "@/lib/CartContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { formatPrice, formatPriceShort, formatPostedAt } from "@/lib/format";
import { countryLabel } from "@/lib/countries";
import { getCategoryAttrs, parseCat, getListingFields, catToSlugs } from "@/lib/categories";
import OrderMap from "@/components/OrderMapWrapper";
import ShareButton from "@/components/ShareButton";
import QtyInput from "@/components/QtyInput";
import ListingCard from "@/components/ListingCard";
import ComplaintButton from "@/components/ComplaintButton";
import SellerReputation from "@/components/SellerReputation";
import SellerReply from "@/components/SellerReply";
import { recordView } from "@/lib/recentlyViewed";
import InstallmentCalculator from "@/components/InstallmentCalculator";
import ReferralSellCard from "@/components/ReferralSellCard";
import CheaperOfferModal from "@/components/CheaperOfferModal";
import ProDiscountInfo from "@/components/ProDiscountInfo";
import { useMyProDiscounts } from "@/lib/proDiscount";
import BarcodePrices from "@/components/BarcodePrices";
import { listingInstallmentAllowed, monthsForListing, useInstallmentConfig } from "@/lib/installment";


import { loginUrl } from "@/lib/authNav";
/** «2 gün 04:12:33» — birgə alış pəncərəsinin geri sayımı. */
function countdown(until: string | Date, now: number): string {
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return "bitdi";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return d > 0 ? `${d} gün ${h}:${m}:${sec}` : `${h}:${m}:${sec}`;
}

export default function ListingDetailPage() {
  const { t, locale } = useLanguage();
  const { toast } = useToast();
  const { user, token, isLoggedIn } = useAuth();
  const instCfg = useInstallmentConfig();
  const { addToCart } = useCart();
  const params = useParams();
  const router = useRouter();
  const [listing, setListing] = useState<any>(null);
  const [related, setRelated] = useState<any[]>([]);
  const [sellerListings, setSellerListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msgText, setMsgText] = useState("");
  const [msgSent, setMsgSent] = useState(false);
  const [msgSending, setMsgSending] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentRating, setCommentRating] = useState(0); // 5 ulduzlu rəy
  const [commentSending, setCommentSending] = useState(false);
  const [cartQty, setCartQty] = useState(1);
  /* ── ÇOX ALANDA UCUZ + BİRGƏ ALIŞ ──
     Qiymət düsturu YALNIZ serverdədir: seçilən say üçün qiyməti /listings/:id/price
     qaytarır (hər yerdə eyni hesablansın).
     BİRGƏ ALIŞ AVTOMATİKDİR: satıcı açıbsa ilk sifariş pəncərəni başladır və
     burada geri sayım göstərilir — hamı eyni sayı və eyni qiyməti görür. */
  const [tierPrice, setTierPrice] = useState<any>(null);
  const { forListing: proFor } = useMyProDiscounts();
  const [gb, setGb] = useState<any>(null);          // /listings/:id/group-buy
  const [nowTs, setNowTs] = useState(() => Date.now()); // geri sayım üçün saniyə döyüntüsü
  // Hissəli alış planı — səbətə əlavə edərkən ötürülür.
  const [installMonths, setInstallMonths] = useState<number | null>(6);
  const [cartAdding, setCartAdding] = useState(false);
  const [cartAdded, setCartAdded] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [isFavorited, setIsFavorited] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  // Bron / rezervasiya
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bk, setBk] = useState({ date: "", time: "", checkIn: "", checkOut: "", guests: "1", rooms: "1", note: "", contactName: "", contactPhone: "" });

  const submitBooking = async () => {
    if (!isLoggedIn) { router.replace(loginUrl()); return; }
    if (!bk.contactPhone.trim()) { toast("Əlaqə nömrəsi tələb olunur", "error"); return; }
    const isStay = listing.bookingType === "STAY";
    if (isStay) {
      if (!bk.checkIn || !bk.checkOut) { toast("Giriş və çıxış tarixini seçin", "error"); return; }
    } else if (!bk.date) { toast("Tarix seçin", "error"); return; }
    setBookingBusy(true);
    try {
      const r = await fetch(`${API}/bookings`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.id, guests: bk.guests, note: bk.note, contactName: bk.contactName, contactPhone: bk.contactPhone,
          ...(isStay ? { checkIn: bk.checkIn, checkOut: bk.checkOut, rooms: bk.rooms } : { date: bk.date, time: bk.time }),
        }),
      }).then((x) => x.json());
      if (r.success) { toast("Bron sorğusu göndərildi ✓", "success"); setBookingOpen(false); router.push("/bookings"); }
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta baş verdi", "error"); } finally { setBookingBusy(false); }
  };

  // Seçilmiş statusunu yoxla.
  useEffect(() => {
    if (!listing || !token || !isLoggedIn) return;
    fetch(`${API}/favorites/check`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ listingIds: [listing.id] }),
    }).then((r) => r.json()).then((d) => setIsFavorited((d.favorites || []).includes(listing.id))).catch(() => {});
  }, [listing, token, isLoggedIn]);

  const toggleFavorite = async () => {
    if (!isLoggedIn || !listing) { toast(t("loginRequired"), "error"); return; }
    setFavBusy(true);
    try {
      if (isFavorited) {
        await fetch(`${API}/favorites/${listing.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
        setIsFavorited(false);
      } else {
        await fetch(`${API}/favorites`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ listingId: listing.id }) });
        setIsFavorited(true);
      }
      window.dispatchEvent(new Event("favorites-changed"));
    } catch { toast(t("error"), "error"); } finally { setFavBusy(false); }
  };

  // Seçilən say dəyişəndə qiyməti serverdən al (pillə varsa).
  useEffect(() => {
    if (!listing?.id) return;
    const t = setTimeout(() => {
      fetch(`${API}/listings/${listing.id}/price?qty=${cartQty}`)
        .then((r) => r.json()).then((d) => { if (d?.success) setTierPrice(d); }).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [listing?.id, cartQty]);

  // ── BİRGƏ ALIŞ PƏNCƏRƏSİ ──
  // Serverdən oxunur: açıq pəncərə varsa nə qədər vaxt qalıb, indiyə qədər
  // neçə ədəd alınıb və gözlənilən qiymət nədir.
  const loadGroupBuy = useCallback(async () => {
    if (!listing?.id) return;
    try {
      const r = await fetch(`${API}/listings/${listing.id}/group-buy`).then((x) => x.json());
      if (r?.success) setGb(r);
    } catch { /* şəbəkə */ }
  }, [listing?.id]);

  useEffect(() => { loadGroupBuy(); }, [loadGroupBuy]);
  // Kimsə alanda say/qiymət dərhal yenilənsin + hər 30 saniyədən bir yoxla.
  useLive(["order"], () => loadGroupBuy());
  useEffect(() => {
    if (!gb?.group) return;
    const iv = setInterval(loadGroupBuy, 30000);
    return () => clearInterval(iv);
  }, [gb?.group?.code, loadGroupBuy]);
  // Geri sayım — saniyədə bir yenilənir (pəncərə açıq olduqca).
  useEffect(() => {
    if (!gb?.group) return;
    const iv = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [gb?.group?.code]);

  const handleAddToCart = async () => {
    if (!listing) return;
    setCartAdding(true);
    const result = await addToCart(listing.id, cartQty);
    if (result.success) {
      setCartAdded(true);
      setTimeout(() => setCartAdded(false), 3000);
    }
    setCartAdding(false);
  };

  // Sahib öz elanını silir (detal səhifəsindən).
  const [deleting, setDeleting] = useState(false);
  const handleDeleteListing = async () => {
    if (!listing) return;
    if (!confirm("Bu elanı silmək istədiyinizə əminsiniz? Bu əməliyyat geri qaytarıla bilməz.")) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/me/listings/${listing.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { toast("Elan silindi", "success"); router.push("/account"); }
      else { const e = await res.json().catch(() => ({})); toast(e.message || t("error"), "error"); setDeleting(false); }
    } catch { toast(t("error"), "error"); setDeleting(false); }
  };

  // Sahib müddəti bitmiş (və ya bitməyə 1 gün qalmış) elanını yeniləyir —
  // «müddət bitdi» bildirişindən bura gəlir. Elan yenidən 20 gün aktiv olur.
  const [renewing, setRenewing] = useState(false);
  const handleRenewListing = async () => {
    if (!listing) return;
    setRenewing(true);
    try {
      const r = await fetch(`${API}/me/listings/${listing.id}/reactivate`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
      if (r.success) {
        setListing((p: any) => ({ ...p, expiresAt: r.listing?.expiresAt }));
        toast("Elan yeniləndi — 20 gün aktivdir ✓", "success");
        router.replace(`/marketplace/${listing.id}`);
      } else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setRenewing(false); }
  };

  // Sahib üçün: elan saytda görünürmü (görünmürsə səbəbi) — «profilimdə var,
  // ana səhifədə yoxdur» sualının cavabı.
  const [visInfo, setVisInfo] = useState<{ visible: boolean; reasons: string[]; note: string | null } | null>(null);
  useEffect(() => {
    if (!listing?.id || !token || !isLoggedIn || user?.id !== listing?.user?.id) return;
    fetch(`${API}/me/listings/${listing.id}/visibility`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json()).then((d) => { if (d?.success) setVisInfo({ visible: d.visible, reasons: d.reasons || [], note: d.note }); }).catch(() => {});
  }, [listing?.id, listing?.user?.id, listing?.status, token, isLoggedIn, user?.id]);

  // VIP — sahib elanını ödənişli önə çıxarır (siyahıda həmişə əvvəldə).
  const [vipOpen, setVipOpen] = useState(false);
  const [vipPackages, setVipPackages] = useState<{ days: number; price: number }[]>([]);
  const [vipBusy, setVipBusy] = useState<number | null>(null);
  const openVip = async () => {
    setVipOpen(true);
    if (!vipPackages.length) {
      const r = await fetch(`${API}/vip/packages`).then((x) => x.json()).catch(() => null);
      if (r?.packages) setVipPackages(r.packages);
    }
  };
  const buyVip = async (days: number) => {
    if (!listing) return;
    setVipBusy(days);
    try {
      const r = await fetch(`${API}/me/listings/${listing.id}/vip`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ days }),
      }).then((x) => x.json());
      if (!r?.success) { toast(r?.message || t("error"), "error"); return; }
      if (r.free) {
        setListing((p: any) => ({ ...p, isVip: r.listing?.isVip, vipUntil: r.listing?.vipUntil, expiresAt: r.listing?.expiresAt }));
        setVipOpen(false);
        toast("Elan VIP oldu 👑", "success");
        return;
      }
      // Bank səhifəsinə — qayıdanda /payment/return bura yönləndirir.
      try { sessionStorage.setItem("vipPay", String(listing.id)); } catch { /* bloklanıb */ }
      window.location.href = r.redirectUrl;
    } catch { toast(t("error"), "error"); } finally { setVipBusy(null); }
  };
  // Ödənişdən qayıdış (?vip=success|failed) və «VIP bitdi» bildirişi (?vip=renew).
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vip");
    if (!v) return;
    if (v === "success") toast("Ödəniş qəbul edildi — elan bir neçə saniyəyə VIP olacaq 👑", "success");
    else if (v === "renew") openVip();
    else toast("VIP ödənişi tamamlanmadı", "error");
    router.replace(`/marketplace/${params.id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Qiymət təklifi pəncərəsi — daxil olmayana giriş təklif olunur.
  const [offerOpen, setOfferOpen] = useState(false);
  const openOffer = () => {
    if (!isLoggedIn) { toast(t("loginRequired"), "error"); router.replace(loginUrl()); return; }
    setOfferOpen(true);
  };

  // İndi al — səbətə əlavə edib birbaşa səbətə (ödəniş/sifariş) keçir.
  const handleBuyNow = async () => {
    if (!listing) return;
    setCartAdding(true);
    const result = await addToCart(listing.id, cartQty);
    setCartAdding(false);
    if (result.success) router.push("/cart");
    else if (result.message) toast(result.message, "error");
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !user || !token) return;
    setCommentSending(true);
    try {
      const res = await fetch(`${API}/listings/${params.id}/comments`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText, rating: commentRating || undefined }),
      });
      if (res.ok) {
        const data = await res.json();
        setListing({ ...listing, comments: [data.comment, ...(listing.comments || [])] });
        setCommentText(""); setCommentRating(0);
      } else {
        const err = await res.json().catch(() => ({}));
        toast(err.message || t('error'), 'error');
      }
    } catch { toast(t('error'), 'error'); } finally { setCommentSending(false); }
  };

  // Rəy sahibinin öz rəyini dəyişməsi/silməsi.
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);

  const saveEditedComment = async () => {
    if (editingCommentId == null || !editingText.trim()) return;
    setCommentBusy(true);
    try {
      const res = await fetch(`${API}/comments/${editingCommentId}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content: editingText.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setListing({ ...listing, comments: (listing.comments || []).map((c: any) => (c.id === editingCommentId ? data.comment : c)) });
        setEditingCommentId(null); setEditingText("");
        toast("Rəy yeniləndi ✓", "success");
      } else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setCommentBusy(false); }
  };

  const deleteComment = async (id: number) => {
    if (!confirm("Rəyi silmək istədiyinizə əminsiniz?")) return;
    setCommentBusy(true);
    try {
      const res = await fetch(`${API}/comments/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (res.ok && data.success) {
        setListing({ ...listing, comments: (listing.comments || []).filter((c: any) => c.id !== id) });
        toast("Rəy silindi", "success");
      } else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setCommentBusy(false); }
  };

  const handleSendMessage = async () => {
    if (!msgText.trim() || !listing) return;
    setMsgSending(true);
    try {
      await fetch(`${API}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ receiverId: listing.user.id, listingId: listing.id, content: msgText }),
      });
      setMsgSent(true);
      setMsgText("");
      setTimeout(() => setMsgSent(false), 3000);
    } catch { toast(t('error'), 'error'); } finally { setMsgSending(false); }
  };

  useEffect(() => {
    // Token GÖNDƏRİLİR — backend canReview-i giriş etmiş istifadəçiyə görə
    // hesablayır (fərdi elanda rəy formu, VÖEN-də alış yoxlaması). Token
    // olmadan reviewerId=null olub canReview həmişə false qalırdı → rəy
    // formu heç vaxt görünmürdü.
    fetch(`${API}/listings/${params.id}`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      .then((r) => r.json())
      .then((d) => {
        // Silinmiş/olmayan elanda backend {success:false} qaytarır — onu elan kimi qəbul etmə («Elan tapılmadı» göstər).
        setListing(d?.id ? d : null);
        // Əvvəl baxılanlara yaz (ana səhifədə "Əvvəl baxdıqlarınız" üçün).
        if (d?.id) recordView({ id: d.id, title: d.title, price: d.price, image: d.images?.[0] || null, type: d.type });
        // Satıcının/obyektin DİGƏR elanları — VÖEN-də obyekt üzrə, fərdidə satıcı üzrə.
        const sellerQ = d?.businessObjectId ? `objectId=${d.businessObjectId}` : `sellerId=${d?.user?.id}`;
        if (d?.user?.id) {
          fetch(`${API}/listings?${sellerQ}&limit=12`)
            .then((r) => r.json())
            .then((rd) => setSellerListings((rd.listings || []).filter((x: any) => x.id !== d.id).slice(0, 10)))
            .catch(() => {});
        }
        // Eyni kateqoriyada BAŞQA satıcıların elanları (cari satıcı istisna).
        const mainCat = parseCat(d?.category).main;
        if (mainCat) {
          fetch(`${API}/listings?category=${encodeURIComponent(mainCat)}&limit=16`)
            .then((r) => r.json())
            .then((rd) => setRelated((rd.listings || []).filter((x: any) => x.id !== d.id && x.user?.id !== d?.user?.id).slice(0, 10)))
            .catch(() => {});
        }
      })
      .catch(() => { toast(t('error'), 'error'); })
      .finally(() => setLoading(false));
    // token deps-də — async yüklənəndə yenidən çəkilib canReview düzgün gəlsin.
  }, [params.id, token]);

  // ANLIQ: sahib öz elanına baxarkən admin onu təsdiqləsə / redaktə etsə —
  // səhifə yenilənmədən dəyişir (bu hadisə yalnız elanın sahibinə gəlir).
  useLive(["listing"], (e) => {
    if (e?.id != null && String(e.id) !== String(params.id)) return;
    fetch(`${API}/listings/${params.id}`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      .then((r) => r.json())
      .then((d) => { if (d?.id) setListing(d); })
      .catch(() => {});
  });

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[var(--brand-to)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <p className="text-muted">Elan tapılmadı</p>
      </div>
    );
  }

  const isService = listing.type === "SERVICE";
  const isOwner = isLoggedIn && user?.id === listing.user?.id;
  // İxtisas endirimi — mənim üçün qiymət (birgə alış məhsullarına tətbiq olunmur).
  const proPrice = !isOwner && !((listing.groupBuyDays || 0) > 0 && listing.priceTiers?.length > 0) ? proFor(listing) : null;
  const expiresMs = listing.expiresAt ? new Date(listing.expiresAt).getTime() : null;
  const isExpired = expiresMs != null && expiresMs <= Date.now();
  const expiringSoon = expiresMs != null && !isExpired && expiresMs - Date.now() <= 24 * 60 * 60 * 1000;
  const isVip = !!listing.isVip && (!listing.vipUntil || new Date(listing.vipUntil).getTime() > Date.now());

  return (
    <div className="page-wrap py-4 sm:py-6">
      {/* Breadcrumb — kateqoriya yolu (birmarket üslubu) */}
      {(() => {
        const { main, sub, leaf } = parseCat(listing.category);
        const slugs = catToSlugs(listing.category);
        if (!main) return null;
        return (
          <nav className="flex items-center gap-1.5 text-xs text-muted mb-3 flex-wrap">
            <Link href="/elanlar" className="hover:text-[var(--brand-to)] transition-colors">Bazar</Link>
            <span className="text-muted-foreground/50">›</span>
            <Link href={`/elanlar/${slugs[0]}`} className="hover:text-[var(--brand-to)] transition-colors">{main}</Link>
            {sub && (<><span className="text-muted-foreground/50">›</span><Link href={`/elanlar/${slugs[0]}/${slugs[1]}`} className="hover:text-[var(--brand-to)] transition-colors">{sub}</Link></>)}
            {leaf && (<><span className="text-muted-foreground/50">›</span><Link href={`/elanlar/${slugs[0]}/${slugs[1]}/${slugs[2]}`} className="hover:text-[var(--brand-to)] transition-colors">{leaf}</Link></>)}
          </nav>
        );
      })()}

      {/* Müddət bitib / bitmək üzrədir — yalnız sahib görür, buradan yeniləyir. */}
      {isOwner && (isExpired || expiringSoon) && (
        <div className={`mb-4 flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border ${isExpired ? "bg-red-500/10 border-red-500/30" : "bg-amber-500/10 border-amber-500/30"}`}>
          <div className="flex-1 min-w-0">
            <p className={`font-semibold ${isExpired ? "text-red-500" : "text-amber-600"}`}>
              {isExpired ? "Elanınızın müddəti bitib" : "Elanınızın müddəti bitmək üzrədir"}
            </p>
            <p className="text-sm text-muted">
              {isExpired
                ? `${new Date(expiresMs!).toLocaleDateString("az-AZ")} tarixindən saytda görünmür. Yeniləsəniz elan yenidən 20 gün aktiv olacaq.`
                : `${new Date(expiresMs!).toLocaleString("az-AZ")} tarixində bitir. İndi yeniləyib 20 gün uzada bilərsiniz.`}
            </p>
          </div>
          <button
            onClick={handleRenewListing}
            disabled={renewing}
            className="shrink-0 px-5 py-2.5 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl font-semibold text-white hover:brightness-110 transition-all disabled:opacity-50"
          >
            {renewing ? "Yenilənir..." : "🔄 Elanı yenilə"}
          </button>
        </div>
      )}

      {/* Görünməmə səbəbi — yalnız sahib görür. */}
      {isOwner && visInfo && !visInfo.visible && !isExpired && (
        <div className="mb-4 p-4 rounded-xl border bg-red-500/10 border-red-500/30">
          <p className="font-semibold text-red-500">⚠️ Elanınız hazırda ana səhifədə və axtarışda görünmür</p>
          <ul className="text-sm text-muted mt-1 list-disc pl-5">{visInfo.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          {listing.isVip && <p className="text-xs text-muted mt-1">VIP müddəti davam edir, amma elan görünənə qədər siyahıda çıxmayacaq.</p>}
        </div>
      )}
      {isOwner && visInfo?.visible && visInfo.note && (
        <div className="mb-4 p-3 rounded-xl border bg-input-bg border-card-border text-sm text-muted">ℹ️ {visInfo.note}</div>
      )}

      {/* VIP — yalnız sahib görür: önə çıxar / uzat. Görünməyən elana VIP təklif edilmir. */}
      {isOwner && !isExpired && listing.status === "APPROVED" && visInfo?.visible !== false && (
        <div className={`mb-4 flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border ${isVip ? "bg-amber-400/10 border-amber-400/40" : "bg-input-bg border-card-border"}`}>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">{isVip ? "👑 Elanınız VIP-dir" : "👑 Elanı VIP et"}</p>
            <p className="text-sm text-muted">
              {isVip
                ? `${new Date(listing.vipUntil).toLocaleString("az-AZ", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} tarixinədək siyahılarda ən öndə göstərilir.`
                : "VIP elanlar bütün siyahılarda həmişə ən öndə göstərilir və kartda VIP nişanı olur."}
            </p>
          </div>
          <button onClick={openVip} className="shrink-0 px-5 py-2.5 bg-gradient-to-r from-amber-400 to-yellow-500 text-amber-950 rounded-xl font-bold hover:brightness-105 transition-all">
            {isVip ? "Müddəti uzat" : "VIP et"}
          </button>
        </div>
      )}

      {vipOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setVipOpen(false)}>
          <div className="surface w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-lg font-bold">👑 VIP paket seçin</h3>
              <button onClick={() => setVipOpen(false)} className="text-muted hover:text-foreground text-xl leading-none">×</button>
            </div>
            <p className="text-sm text-muted mb-4">{isVip ? "Yeni müddət qalan VIP vaxtının üstünə gəlir." : "Elan seçdiyiniz müddətdə siyahılarda ən öndə olacaq."}</p>
            {vipPackages.length === 0 ? (
              <div className="py-6 flex justify-center"><div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" /></div>
            ) : (
              <div className="space-y-2">
                {vipPackages.map((p) => (
                  <button key={p.days} onClick={() => buyVip(p.days)} disabled={vipBusy != null}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-card-border hover:border-amber-400 hover:bg-amber-400/5 transition-all disabled:opacity-50">
                    <span className="font-semibold">{p.days} gün</span>
                    <span className="font-bold text-amber-600">{vipBusy === p.days ? "..." : p.price > 0 ? `${formatPrice(p.price)} AZN` : "Pulsuz"}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6 lg:items-start">
        {/* SOL SÜTUN: şəkillər + məhsul məlumatları TƏK sütunda təbii axınla.
            (Əvvəl ayrı grid sıralarında idi — alış qutusu hündür olduqda sol sıralar
            dartılıb bir şəkildə boşluq yaradırdı; indi axın təbii, boşluq yoxdur.) */}
        <div className="order-1 lg:col-span-3 space-y-4 sm:space-y-6 min-w-0">
          {/* ── QALEREYA (eBay quruluşu) ──
              Kiçik şəkillər ŞƏKLİN ALTINDA yox, SOLUNDA — yuxarıdan aşağı.
              Əsas şəkil `object-contain` ilə göstərilir: `object-cover` məhsulu
              kəsirdi və `aspect-video` onu həddən artıq iri edirdi.
              Telefonda şaquli zolaq dar gəldiyi üçün kiçiklər aşağıda üfüqi qalır. */}
          <div className="bg-card border border-card-border rounded-2xl p-3">
            <div className="flex gap-3">
              {/* Kiçik şəkillər — masaüstündə solda, şaquli */}
              {listing.images?.length > 1 && (
                <div className="hidden sm:flex flex-col gap-2 w-[68px] shrink-0 max-h-[520px] overflow-y-auto">
                  {listing.images.map((img: string, idx: number) => {
                    const src = img.startsWith('http') ? img : `${imgUrl(img)}`;
                    const isActive = idx === Math.min(activeImageIdx, listing.images.length - 1);
                    return (
                      <button key={idx} type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        onMouseEnter={() => setActiveImageIdx(idx)}
                        className={`relative shrink-0 w-[68px] h-[68px] overflow-hidden border transition-all bg-white ${
                          isActive ? "border-[var(--brand-to)] ring-1 ring-[var(--brand-to)]" : "border-card-border hover:border-[var(--brand-to)]/60"
                        }`}
                        aria-label={`Şəkil ${idx + 1}`}>
                        <img src={src} alt="" loading="lazy" className="w-full h-full object-contain" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Əsas şəkil */}
              <div className="relative flex-1 min-w-0 aspect-square max-h-[520px] tile-soft flex items-center justify-center group overflow-hidden">
                {listing.images?.length > 0 ? (
                  <>
                    <img
                      src={(() => {
                        const img = listing.images[Math.min(activeImageIdx, listing.images.length - 1)];
                        return img.startsWith('http') ? img : `${imgUrl(img)}`;
                      })()}
                      loading="lazy"
                      alt={listing.title}
                      className="w-full h-full object-contain"
                    />
                    {listing.images.length > 1 && (
                      <>
                        <span className="absolute bottom-3 right-3 px-2.5 py-1 bg-black/60 backdrop-blur text-white text-xs font-semibold rounded-lg">
                          {Math.min(activeImageIdx, listing.images.length - 1) + 1} / {listing.images.length}
                        </span>
                        <button type="button" aria-label="Əvvəlki şəkil"
                          onClick={() => setActiveImageIdx((i) => (i - 1 + listing.images.length) % listing.images.length)}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow-md text-foreground flex items-center justify-center transition-all sm:opacity-0 sm:group-hover:opacity-100">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
                        </button>
                        <button type="button" aria-label="Növbəti şəkil"
                          onClick={() => setActiveImageIdx((i) => (i + 1) % listing.images.length)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow-md text-foreground flex items-center justify-center transition-all sm:opacity-0 sm:group-hover:opacity-100">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <div className="text-center">
                    <svg className="w-20 h-20 text-muted-foreground/20 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      {isService ? (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M21.75 6.75a4.5 4.5 0 01-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 11-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 016.336-4.486l-3.276 3.276a3.004 3.004 0 002.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852z" />
                      ) : (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                      )}
                    </svg>
                  </div>
                )}
              </div>
            </div>

            {/* Telefonda kiçiklər aşağıda üfüqi */}
            {listing.images?.length > 1 && (
              <div className="sm:hidden flex gap-2 pt-3 overflow-x-auto">
                {listing.images.map((img: string, idx: number) => {
                  const src = img.startsWith('http') ? img : `${imgUrl(img)}`;
                  const isActive = idx === Math.min(activeImageIdx, listing.images.length - 1);
                  return (
                    <button key={idx} type="button" onClick={() => setActiveImageIdx(idx)}
                      className={`relative shrink-0 w-16 h-16 overflow-hidden border bg-white ${isActive ? "border-[var(--brand-to)] ring-1 ring-[var(--brand-to)]" : "border-card-border"}`}
                      aria-label={`Şəkil ${idx + 1}`}>
                      <img src={src} alt="" loading="lazy" className="w-full h-full object-contain" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Məhsul məlumatları + təsvir + rəylər — şəkil ilə eyni sütunda (təbii axın) */}
          <div>
          {/* Specifications */}
          {!isService && (
            <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6">
              <h3 className="font-semibold mb-3">{t("productInfo")}</h3>
              {/* Telefonda da 2 sütun — məlumat yığcam və oxunaqlı olsun */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 text-sm">
                {listing.attributes && Object.entries(listing.attributes).map(([k, v]) => {
                  if (v === null || v === undefined || String(v).trim() === "") return null;
                  const def = getCategoryAttrs(parseCat(listing.category).main).find((a) => a.key === k);
                  return (
                    <div key={k}>
                      <p className="text-muted text-xs mb-1">{def?.label || k}</p>
                      <p className="font-medium">{String(v)}{def?.suffix ? ` ${def.suffix}` : ""}</p>
                    </div>
                  );
                })}
                {listing.type !== "SERVICE" && getListingFields(parseCat(listing.category).main).includes("condition") && listing.condition && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("condition")}</p>
                    <p className={`font-medium ${listing.condition === 'NEW' ? 'text-green-500' : listing.condition === 'USED' ? 'text-[var(--brand-to)]' : 'text-blue-500'}`}>
                      {listing.condition === 'NEW' ? t("conditionNew") : listing.condition === 'USED' ? t("conditionUsed") : t("conditionRefurbished")}
                    </p>
                  </div>
                )}
                {listing.brand && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("partBrand") || t("brand")}</p>
                    <p className="font-medium">🏷️ {listing.brand}</p>
                  </div>
                )}
                {listing.country && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("countryOfOrigin")}</p>
                    <p className="font-medium">{countryLabel(listing.country, locale)}</p>
                  </div>
                )}
                {listing.year && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("manufacturingYear")}</p>
                    <p className="font-medium">📅 {listing.year}</p>
                  </div>
                )}
                {listing.model && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("vehicleModel")}</p>
                    <p className="font-medium">{listing.model}</p>
                  </div>
                )}
                {listing.city && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("city")}</p>
                    <p className="font-medium">📍 {listing.city}</p>
                  </div>
                )}
                {listing.fuelType && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("fuelType")}</p>
                    <p className="font-medium">⛽ {t(`fuel${listing.fuelType.charAt(0) + listing.fuelType.slice(1).toLowerCase()}` as any)}</p>
                  </div>
                )}
                {listing.paymentType && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("paymentType")}</p>
                    <p className="font-medium">💳 {t(`payment${listing.paymentType.charAt(0) + listing.paymentType.slice(1).toLowerCase()}` as any)}</p>
                  </div>
                )}
                {listing.forVehicle && (
                  <div className="col-span-2 sm:col-span-3">
                    <p className="text-muted text-xs mb-1">{t("forVehicle")}</p>
                    <p className="font-medium flex items-center gap-1.5">
                      <svg className="w-4 h-4 text-[var(--brand-to)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.125-.504 1.125-1.125v-3.375" /></svg>
                      {listing.forVehicle}
                    </p>
                  </div>
                )}
                {listing.unit && listing.unitValue && (
                  <div>
                    <p className="text-muted text-xs mb-1">{t("unitValue")}</p>
                    <p className="font-medium text-[var(--brand-to)]">
                      {listing.unitValue} {listing.unit === 'LITER' ? t("unitLiter") : listing.unit === 'KG' ? t("unitKg") : listing.unit === 'ML' ? t("unitMl") : listing.unit === 'PIECE' ? t("unitPiece") : listing.unit === 'METER' ? t("unitMeter") : listing.unit}
                    </p>
                  </div>
                )}
                {getListingFields(parseCat(listing.category).main).includes("stock") && (
                <div>
                  <p className="text-muted text-xs mb-1">{t("stock")}</p>
                  <p className={`font-medium ${listing.stock > 0 ? 'text-green-500' : 'text-red-500'}`}>
                    {listing.stock > 0 ? `${listing.stock} ${t("items")}` : t("outOfStock")}
                  </p>
                </div>
                )}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 mt-4">
            <h3 className="font-semibold mb-3">{t("description")}</h3>
            <p className="text-foreground/80 text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap">{listing.description}</p>
          </div>
          {listing.barcode && <BarcodePrices barcode={listing.barcode} price={listing.price} />}

          {/* Statistika zolağı — №, tarix, baxış, rəy (bir kartda) */}
          {(() => {
            const d = new Date(listing.createdAt);
            const time = d.toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" });
            const today = new Date();
            const yest = new Date(); yest.setDate(today.getDate() - 1);
            const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
            const azMonths = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
            const dateLabel = sameDay(d, today) ? `Bu gün, ${time}` : sameDay(d, yest) ? `Dünən, ${time}` : `${d.getDate()} ${azMonths[d.getMonth()]} ${d.getFullYear()}`;
            const Cell = ({ icon, label, value }: any) => (
              <div className="flex-1 min-w-[100px] text-center py-1">
                <p className="text-base leading-none mb-1">{icon}</p>
                <p className="text-sm font-semibold">{value}</p>
                <p className="text-[10px] text-muted uppercase tracking-wide">{label}</p>
              </div>
            );
            return (
              <div className="flex flex-wrap items-center divide-x divide-card-border mt-4 p-3 bg-card border border-card-border rounded-2xl">
                <Cell icon="🔖" label="Elan №" value={listing.id} />
                <Cell icon="👁️" label={t("views")} value={listing.viewCount || 0} />
                <Cell icon="💬" label={t("comments")} value={listing._count?.comments || listing.comments?.length || 0} />
                <Cell icon="🗓️" label="Tarix" value={dateLabel} />
              </div>
            );
          })()}

          {/* Comments */}
          <div id="reviews" className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 mt-4 scroll-mt-20">
            <h3 className="font-semibold mb-4 flex items-center gap-2 flex-wrap">
              <svg className="w-5 h-5 text-[var(--brand-to)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
              <span className="capitalize">{t("comments")}</span> ({listing.comments?.length || 0})
              {(() => {
                const rs = (listing.comments || []).map((c: any) => c.rating).filter((r: number) => r >= 1 && r <= 5);
                if (!rs.length) return null;
                const pct = Math.round(rs.reduce((a: number, b: number) => a + b, 0) / rs.length / 5 * 100);
                return <span className="text-xs px-2 py-0.5 rounded-lg bg-green-500/10 text-green-600 font-semibold">👍 {pct}% məmnun ({rs.length})</span>;
              })()}
            </h3>

            {!isLoggedIn ? (
              <div className="mb-4 text-center py-3 bg-input-bg border border-input-border rounded-xl text-muted text-sm">
                <Link href="/giris" className="text-[var(--brand-to)] hover:opacity-80">{t("loginToComment")}</Link>
              </div>
            ) : (listing.comments || []).some((c: any) => c.user?.id === user?.id) ? (
              <div className="mb-4 text-center py-2.5 bg-input-bg border border-input-border rounded-xl text-muted text-xs">Bu məhsula rəyinizi yazmısınız — aşağıdan dəyişə/silə bilərsiniz</div>
            ) : listing.canReview ? (
              // VÖEN-li elan: yalnız məhsulu alan. Fərdi (VÖEN-siz) elan: hər kəs
              // almadan da rəy yaza bilər (bir dəfə, dəyişilə bilər).
              <div className="mb-4 space-y-2">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" onClick={() => setCommentRating(n)} className="text-2xl leading-none">
                      <span className={n <= commentRating ? "text-[var(--brand-to)]" : "text-muted/40"}>★</span>
                    </button>
                  ))}
                  <span className="text-xs text-muted ml-1">{commentRating ? `${commentRating}/5` : "reytinq (istəyə bağlı)"}</span>
                </div>
                <div className="flex gap-2">
                  <input type="text" value={commentText} onChange={(e) => setCommentText(e.target.value)}
                    placeholder={t("commentPlaceholder")}
                    className="flex-1 px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/50 placeholder-muted-foreground" />
                  <button onClick={handleAddComment} disabled={!commentText.trim() || commentSending}
                    className="px-4 py-2.5 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl text-white text-sm font-medium hover:brightness-110 transition-all disabled:opacity-50">
                    {t("addComment")}
                  </button>
                </div>
              </div>
            ) : user?.id !== listing.user.id && (
              // VÖEN-li elan: rəy yalnız məhsulu aldıqdan sonra yazıla bilər.
              // Ayrıca "Satıcıdan soruş" inputu YOXDUR — aşağıda "Mesaj yaz"
              // kartı onsuz da mövcuddur (istifadəçi tələbi).
              <div className="mb-4 flex items-center gap-2 text-xs text-muted bg-input-bg border border-input-border rounded-xl px-3 py-2.5">
                <svg className="w-4 h-4 text-[var(--brand-to)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                Rəyi məhsulu aldıqdan sonra yaza bilərsiniz. Sualınız varsa aşağıdan satıcıya mesaj yazın.
              </div>
            )}

            {listing.comments?.length === 0 ? (
              <div className="text-center py-8">
                <span className="text-3xl block mb-2">💬</span>
                <p className="text-muted text-sm">{listing.canReview ? "İlk rəyi siz yazın" : "Hələ rəy yoxdur"}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {listing.comments?.map((c: any) => {
                  const isMine = isLoggedIn && user?.id === c.user.id;
                  const isEditing = editingCommentId === c.id;
                  return (
                    <div key={c.id} className={`flex gap-3 p-3.5 rounded-2xl border transition-colors ${isMine ? "bg-[var(--brand-soft)] border-[var(--brand-to)]/15" : "bg-input-bg/50 border-transparent"}`}>
                      {c.user.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${imgUrl(c.user.avatar)}`} alt={c.user.name} className="w-10 h-10 rounded-full object-cover shrink-0 shadow-sm" />
                      ) : (
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">
                          {c.user.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <Link href={`/seller/${c.user.id}`} className="font-semibold text-sm hover:text-[var(--brand-to)] transition-colors truncate">{c.user.name}</Link>
                          {isMine && <span className="px-1.5 py-0.5 bg-[var(--brand-soft)] text-[var(--brand-to)] rounded text-[9px] font-bold shrink-0">SİZ</span>}
                          <span className="text-muted text-[11px] shrink-0 ml-auto">{new Date(c.createdAt).toLocaleDateString("az-AZ", { day: "numeric", month: "short" })}</span>
                        </div>
                        {isEditing ? (
                          <div className="mt-1.5 space-y-2">
                            <textarea value={editingText} onChange={(e) => setEditingText(e.target.value)} rows={2} autoFocus
                              className="w-full px-3 py-2 bg-card border border-[var(--brand-to)]/40 rounded-xl text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/40" />
                            <div className="flex gap-2">
                              <button onClick={saveEditedComment} disabled={commentBusy || !editingText.trim()}
                                className="px-3.5 py-1.5 bg-[var(--brand-to)] text-white rounded-lg text-xs font-semibold disabled:opacity-50">{commentBusy ? "..." : "Yadda saxla"}</button>
                              <button onClick={() => { setEditingCommentId(null); setEditingText(""); }}
                                className="px-3.5 py-1.5 bg-input-bg border border-input-border rounded-lg text-xs">İmtina</button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-foreground/85 text-sm leading-relaxed break-words">{c.content}</p>
                        )}
                        {/* Öz rəyində: dəyiş / sil */}
                        {isMine && !isEditing && (
                          <div className="flex gap-3 mt-1.5">
                            <button onClick={() => { setEditingCommentId(c.id); setEditingText(c.content); }}
                              className="text-[11px] text-muted hover:text-[var(--brand-to)] font-medium transition-colors">✎ Dəyiş</button>
                            <button onClick={() => deleteComment(c.id)} disabled={commentBusy}
                              className="text-[11px] text-muted hover:text-red-500 font-medium transition-colors disabled:opacity-50">✕ Sil</button>
                          </div>
                        )}
                        {/* Satıcının ictimai cavabı; elan sahibi burada cavab yaza/dəyişə bilər */}
                        <SellerReply
                          comment={c}
                          canReply={isLoggedIn && !isMine && user?.id === listing.user?.id}
                          onChange={(patch) => setListing((l: any) => ({ ...l, comments: (l.comments || []).map((x: any) => (x.id === c.id ? { ...x, ...patch } : x)) }))}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>

        {/* Alış qutusu — masaüstündə sağ sütun (col 4-5), yapışıq (sticky).
            TELEFONDA məhsul məlumatından sonra (order-2). */}
        <div className="order-2 lg:col-span-2 space-y-4 lg:sticky lg:top-4 lg:self-start">
          {/* Price Card */}
          <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6">
            <div className={`inline-block px-2.5 py-1 rounded-lg text-xs font-medium mb-3 ${
              isService ? "bg-green-500/10 text-green-500" : "bg-[var(--brand-soft)] text-[var(--brand-to)]"
            }`}>
              {isService ? t("service") : t("product")}
            </div>
            <div className="flex items-start justify-between gap-2 mb-2">
              <h1 className="text-xl sm:text-2xl font-bold">
                {isVip && <span className="inline-flex align-middle mr-2 px-2 py-0.5 rounded-full text-xs font-extrabold bg-gradient-to-r from-amber-400 to-yellow-500 text-amber-950">👑 VIP</span>}
                {listing.title}
              </h1>
              <ShareButton title={listing.title} text={`${listing.title} — tradixai`} path={`/marketplace/${listing.id}`} listingId={listing.id} compact className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl bg-input-bg border border-input-border text-muted hover:text-[var(--brand-to)] hover:border-[var(--brand-to)]/50 transition-all" />
            </div>
            {(listing.city || listing.createdAt) && (
              <p className="text-xs text-muted mb-2">📍 {[listing.city, formatPostedAt(listing.createdAt)].filter(Boolean).join(", ")}</p>
            )}
            {/* Reytinq + məhsulun kodu (birmarket üslubu) */}
            <div className="flex items-center gap-3 mb-3 flex-wrap">
              {(() => {
                const rs = (listing.comments || []).map((c: any) => c.rating).filter((r: number) => r >= 1 && r <= 5);
                if (!rs.length) return null;
                const avg = rs.reduce((a: number, b: number) => a + b, 0) / rs.length;
                return (
                  <a href="#reviews" className="flex items-center gap-1">
                    <span className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <svg key={i} className={`w-4 h-4 ${i <= Math.round(avg) ? "text-amber-400" : "text-muted-foreground/25"}`} fill="currentColor" viewBox="0 0 24 24"><path d="M12 17.3L5.8 21l1.6-7L2 9.2l7.2-.6L12 2l2.8 6.6 7.2.6-5.4 4.8 1.6 7z" /></svg>
                      ))}
                    </span>
                    <span className="text-xs text-muted font-medium">{avg.toFixed(1)} · {rs.length} rəy</span>
                  </a>
                );
              })()}
              <span className="text-xs text-muted-foreground">Kod: №{listing.id}</span>
            </div>

            {/* eBay üslubu satıcı/obyekt sətri — etibar məlumatı (% müsbət · digər elanları · mesaj) qiymətin üstündə */}
            {(() => {
              const isVoen = !!listing.businessObject;
              const prof = isVoen ? listing.businessObject : listing.user;
              const profHref = isVoen ? `/object/${listing.businessObject.id}` : `/seller/${listing.user.id}`;
              const objRating = isVoen ? listing.businessObject.rating : null;
              const posPercent = isVoen
                ? (objRating?.likePercent ?? objRating?.percent ?? null)
                : (listing.user.avgRating ? Math.round((listing.user.avgRating / 5) * 100) : null);
              const ratingCount = isVoen ? (objRating?.count ?? 0) : (listing.user.ratingCount ?? 0);
              const avatarUrl = !isVoen && listing.user.avatar ? imgUrl(listing.user.avatar) : null;
              const initials = (prof.name || "?").split(" ").map((n: string) => n[0]).join("").slice(0, 2);
              const canMsg = isLoggedIn && user?.id !== listing.user.id;
              return (
                <div className="flex items-center gap-3 mb-4 pb-4 border-b border-card-border">
                  <Link href={profHref} className="shrink-0">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatarUrl} alt={prof.name} className="w-11 h-11 rounded-full object-cover" />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] flex items-center justify-center text-white text-sm font-bold">{isVoen ? "🏪" : initials}</div>
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={profHref} className="font-semibold text-sm hover:text-[var(--brand-to)] transition-colors truncate block">
                      {prof.name}{isVoen ? ` (№${listing.businessObject.id})` : ""}
                    </Link>
                    <div className="flex items-center gap-1.5 text-xs flex-wrap mt-0.5">
                      {posPercent != null && ratingCount > 0 ? (
                        <span className="text-green-600 font-semibold">👍 {posPercent}% müsbət</span>
                      ) : (
                        <span className="text-muted">Yeni satıcı</span>
                      )}
                      {listing.sellerReputation?.score != null && <SellerReputation reputation={listing.sellerReputation} />}
                      <span className="text-muted-foreground/50">·</span>
                      <Link href={profHref} className="text-muted hover:text-[var(--brand-to)] underline-offset-2 hover:underline">Digər elanları</Link>
                      {canMsg && (
                        <>
                          <span className="text-muted-foreground/50">·</span>
                          <a href="#message" className="text-muted hover:text-[var(--brand-to)] underline-offset-2 hover:underline">Chat</a>
                        </>
                      )}
                    </div>
                  </div>
                  <Link href={profHref} className="shrink-0 text-muted hover:text-[var(--brand-to)]" aria-label="Profilə bax">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </Link>
                </div>
              );
            })()}

            {/* Çox böyük qiymətlər qutudan daşmasın: qısa format + tam dəyər title-da */}
            {proPrice ? (
              /* İXTİSAS ENDİRİMİ: bu alıcı üçün qiymət — adi qiymət üstündən xətlə */
              <div className="mb-3 min-w-0">
                <div className="flex items-baseline flex-wrap gap-x-2 min-w-0">
                  <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-600 break-words min-w-0">{formatPriceShort(proPrice.price)}</span>
                  <span className="text-foreground/70 text-base font-semibold">{t("azn")}{listing.forRent ? " / icarə" : ""}</span>
                  <span className="text-muted text-lg line-through">{formatPriceShort(listing.price)} {t("azn")}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-white text-xs font-bold">−{proPrice.percent}%</span>
                </div>
                <p className="text-xs font-semibold text-emerald-600 mt-1">🎓 Sizin üçün endirimli qiymət — «{proPrice.profession}» ixtisasına görə {formatPrice(listing.price - proPrice.price)} {t("azn")} ucuz</p>
              </div>
            ) : (
            <div className="flex items-baseline flex-wrap gap-x-1.5 mb-3 min-w-0" title={`${formatPrice(listing.price)} ${t("azn")}`}>
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] bg-clip-text text-transparent break-words min-w-0">
                {formatPriceShort(listing.price)}
              </span>
              <span className="text-foreground/70 text-base font-semibold">{t("azn")}{listing.forRent ? " / icarə" : ""}</span>
            </div>
            )}
            {(listing.forRent || listing.barter || listing.bookable || listing.weightKg) && (
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                {listing.forRent && <span className="px-2.5 py-1 bg-indigo-500/10 text-indigo-500 rounded-lg text-xs font-semibold">🔑 İcarəyə verilir</span>}
                {listing.barter && <span className="px-2.5 py-1 bg-purple-500/10 text-purple-500 rounded-lg text-xs font-semibold">🔄 Barter (dəyiş-düş) qəbul olunur</span>}
                {listing.bookable && <span className="px-2.5 py-1 bg-[var(--brand-soft)] text-[var(--brand-to)] rounded-lg text-xs font-semibold">📅 {listing.bookingType === "STAY" ? "Gecələmə bronu" : "Rezervasiya"}</span>}
                {listing.weightKg ? <span className="px-2.5 py-1 bg-input-bg text-muted rounded-lg text-xs font-semibold">⚖️ {listing.weightKg} kq</span> : null}
              </div>
            )}
            {/* Vəziyyət — eBay üslubu: qiymətin altında açıq göstərilir (yalnız uyğun kateqoriyalarda) */}
            {listing.type !== "SERVICE" && getListingFields(parseCat(listing.category).main).includes("condition") && listing.condition && (
              <div className="flex items-center gap-2 text-sm mb-3">
                <span className="text-muted">{t("condition")}:</span>
                <span className={`font-semibold ${listing.condition === 'NEW' ? 'text-green-600' : listing.condition === 'USED' ? 'text-[var(--brand-to)]' : 'text-blue-500'}`}>
                  {listing.condition === 'NEW' ? t("conditionNew") : listing.condition === 'USED' ? t("conditionUsed") : t("conditionRefurbished")}
                </span>
              </div>
            )}
            <div className="flex items-center gap-2 text-muted text-sm mb-4">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
              </svg>
              {listing.category}
            </div>

            {/* Hissəli alış — BİZNES məhsulu + SATICI icazə veribsə.
                Satıcı elanda taksiti bağlaya və ya ay limiti qoya bilər. */}
            {listingInstallmentAllowed(listing, listing.price * cartQty, instCfg) && (
              <div className="mb-4">
                <InstallmentCalculator
                  amount={listing.price * cartQty}
                  value={installMonths}
                  onChange={setInstallMonths}
                  months={monthsForListing(listing, instCfg?.months)}
                />
              </div>
            )}

            {/* Owner actions — redaktə + sil */}
            {isLoggedIn && user?.id === listing.user.id && (
              <div className="flex gap-2 mb-3">
                <Link
                  href={`/account?edit=${listing.id}`}
                  className="flex-1 flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl font-semibold text-white hover:brightness-110 transition-all shadow-lg shadow-[var(--brand-to)]/20"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  {t("editListing")}
                </Link>
                <button
                  onClick={handleDeleteListing}
                  disabled={deleting}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-red-500/10 text-red-500 border border-red-500/30 rounded-xl font-semibold hover:bg-red-500/20 transition-all disabled:opacity-50"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  {t("delete") || "Sil"}
                </button>
              </div>
            )}

            {/* Bron / rezervasiya — sahib olmayanlar üçün */}
            {listing.bookable && user?.id !== listing.user.id && (
              <button onClick={() => { if (!isLoggedIn) { router.replace(loginUrl()); return; } setBk((p) => ({ ...p, contactPhone: p.contactPhone || (user?.phone || "") })); setBookingOpen(true); }}
                className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl font-semibold text-white hover:brightness-110 transition-all shadow-lg shadow-[var(--brand-to)]/20 mb-3">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                {listing.bookingType === "STAY" ? "Otağı bron et" : "Bron et / Rezervasiya"}
              </button>
            )}

            {/* Stock Status & Add to Cart */}
            {!isService && (
              <>
                <div className={`flex items-center gap-2 mb-3 text-sm font-medium ${listing.stock > 0 ? 'text-green-500' : 'text-red-500'}`}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  {listing.stock > 0 ? (listing.stock <= 5 ? `${t("onlyLeft")} ${listing.stock} ${t("items")}` : t("inStock")) : t("outOfStock")}
                </div>

                {/* VÖEN-siz (fərdi) elanlarda sayt üzərindən alış yoxdur — yalnız əlaqə (tap.az üslubu). */}
                {!listing.businessId && (
                  <>
                    <div className="mb-2 px-3 py-2 bg-input-bg border border-input-border rounded-xl text-muted text-xs text-center">
                      Bu fərdi elandır — satıcı ilə birbaşa əlaqə saxlayın (sayt üzərindən ödəniş yoxdur).
                    </div>
                    {user?.id !== listing.user.id && (
                      <button onClick={toggleFavorite} disabled={favBusy}
                        className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold transition-all mb-2 disabled:opacity-50 ${isFavorited ? "bg-[var(--brand-soft)] text-[var(--brand-to)] border border-[var(--brand-to)]/40" : "bg-input-bg border border-input-border text-foreground hover:border-[var(--brand-to)]/50"}`}>
                        <svg className="w-5 h-5" fill={isFavorited ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" /></svg>
                        {isFavorited ? "Seçilmişlərdədir ✓" : "Seçilmişlərə əlavə et"}
                      </button>
                    )}
                  </>
                )}
                {/* Etibar plitələri — referans dizayn */}
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {[
                    { icon: "🛡️", label: "Təhlükəsiz ödəniş", cls: "bg-emerald-500/10 text-emerald-600" },
                    { icon: "🚚", label: "Tez göndərmə", cls: "bg-sky-500/10 text-sky-600" },
                    { icon: "↩️", label: "Alıcı qoruması", cls: "bg-[var(--brand-soft)] text-[var(--brand-to)]" },
                  ].map((f) => (
                    <div key={f.label} className={`rounded-xl px-2 py-2.5 text-center ${f.cls}`}>
                      <div className="text-base leading-none mb-1">{f.icon}</div>
                      <div className="text-[10px] font-semibold leading-tight">{f.label}</div>
                    </div>
                  ))}
                </div>

                {/* ── İXTİSAS ENDİRİMİ (mağazanın, sənədlə təsdiqli alıcıya) ── */}
                {listing.businessObjectId && !isOwner && <ProDiscountInfo listingId={listing.id} price={listing.price} />}
                {/* ── ÇOX ALANDA UCUZ ── */}
                {(listing.priceTiers?.length > 0) && (
                  <div className="mb-3 rounded-2xl border border-orange-500/30 bg-orange-500/5 p-3">
                    <p className="text-sm font-bold text-orange-600">📉 Çox alanda ucuz</p>
                    <div className="mt-2 space-y-1">
                      {listing.priceTiers.map((tr: any) => (
                        <div key={tr.minQty} className="flex items-center justify-between text-xs">
                          <span className="text-muted">{tr.minQty} ədəddən</span>
                          <span className="font-bold">{formatPrice(tr.price)} {t("azn")} <span className="text-muted font-normal">/ ədəd</span></span>
                        </div>
                      ))}
                    </div>
                    {tierPrice && (
                      <div className="mt-2 pt-2 border-t border-orange-500/20 text-xs">
                        <p>
                          <b>{cartQty} ədəd</b> üçün qiymət:{" "}
                          <b className="text-orange-600">{formatPrice(tierPrice.unitPrice)} {t("azn")}</b> / ədəd
                          {tierPrice.saved > 0 && <span className="text-green-600 font-semibold"> · {formatPrice(tierPrice.saved)} {t("azn")} qənaət</span>}
                        </p>
                        {tierPrice.nextTier && (
                          <p className="text-muted mt-0.5">
                            Daha {tierPrice.nextTier.need} ədəd alsanız qiymət {formatPrice(tierPrice.nextTier.price)} {t("azn")} olacaq.
                          </p>
                        )}
                      </div>
                    )}
                    {/* ── BİRGƏ ALIŞ (avtomatik pəncərə) ── */}
                    {gb?.enabled && (
                      <div className="mt-3 rounded-xl bg-card border border-card-border p-3">
                        {gb.group ? (
                          <>
                            <p className="text-sm font-bold">
                              👥 Birgə alış davam edir
                              <span className="ml-1 font-normal text-muted">· {gb.group.windowDays} günlük</span>
                            </p>
                            {/* Geri sayım — 4 plitə, telefonda da bir sətrə sığır (əvvəl başlığın
                                yanında idi, dar ekranda sürüşüb sətri pozurdu). */}
                            {(() => {
                              const ms = Math.max(0, new Date(gb.group.expiresAt).getTime() - nowTs);
                              const sec = Math.floor(ms / 1000);
                              const parts = [
                                { v: Math.floor(sec / 86400), l: "gün" },
                                { v: Math.floor((sec % 86400) / 3600), l: "saat" },
                                { v: Math.floor((sec % 3600) / 60), l: "dəq" },
                                { v: sec % 60, l: "san" },
                              ];
                              return (
                                <div className="mt-2 grid grid-cols-4 gap-1.5" aria-label={`Qalan vaxt: ${countdown(gb.group.expiresAt, nowTs)}`}>
                                  {parts.map((p) => (
                                    <div key={p.l} className={`rounded-lg text-white text-center py-1.5 min-w-0 ${ms < 3600000 ? "bg-gradient-to-b from-red-500 to-rose-600" : "bg-gradient-to-b from-emerald-500 to-teal-600"}`}>
                                      <p className="text-base sm:text-lg font-extrabold tabular-nums leading-none">{String(p.v).padStart(2, "0")}</p>
                                      <p className="text-[9.5px] uppercase tracking-wider opacity-85 mt-0.5">{p.l}</p>
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                            <p className="mt-0.5 text-[11px] text-muted">
                              Endirimi bu <b>{gb.group.windowDays} günlük</b> geri sayım müəyyən edir — vaxt bitəndə
                              qiymət yekunlaşır.
                            </p>
                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded-lg bg-input-bg p-2">
                                <p className="text-muted">Bu pəncərədə alınıb</p>
                                <p className="font-bold text-sm">{gb.group.totalQty} ədəd</p>
                              </div>
                              <div className="rounded-lg bg-input-bg p-2">
                                <p className="text-muted">Gözlənilən qiymət</p>
                                <p className="font-bold text-sm text-orange-600">
                                  {formatPrice(gb.group.pricing.unitPrice)} {t("azn")}
                                  {gb.group.pricing.discountPercent > 0 && (
                                    <span className="ml-1 text-green-600">−{gb.group.pricing.discountPercent}%</span>
                                  )}
                                </p>
                              </div>
                            </div>
                            {gb.group.pricing.nextTier && (
                              <p className="mt-2 text-[11px] text-muted">
                                Daha {gb.group.pricing.nextTier.need} ədəd alınsa qiymət{" "}
                                {formatPrice(gb.group.pricing.nextTier.price)} {t("azn")} olacaq — hamı üçün.
                              </p>
                            )}
                            <p className="mt-2 text-[11px] text-muted leading-relaxed">
                              İndi <b>tam qiymət</b> ({formatPrice(listing.price)} {t("azn")}) ödənilir. Geri sayım
                              bitəndə bu pəncərədə alınan ümumi saya görə son qiymət hesablanır. Sonrakı{" "}
                              <b>{gb.returnWindowDays} gün</b> yalnız qaytarma müddətidir (qaytaran qrupdan çıxır) —
                              o da bitəndən sonra fərq kartınıza qaytarılır.
                            </p>
                            <Link href={`/g/${gb.group.code}`} className="mt-2 inline-block text-[11px] font-bold text-orange-600 hover:underline">
                              Pəncərəni tam gör →
                            </Link>
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-bold">👥 Birgə alış</p>
                            <p className="mt-1 text-[11px] text-muted leading-relaxed">
                              İlk alan <b>{gb.windowDays} günlük</b> geri sayımı başladır: həmin müddətdə bu elandan
                              nə qədər çox alınsa, qiymət yuxarıdakı cədvələ görə hamı üçün bir o qədər ucuz olur.
                              Hər kəs əvvəlcə tam qiyməti ödəyir, fərq sonra kartа qaytarılır (yalnız kartla ödəniş).
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {listing.businessId && isLoggedIn && user?.id !== listing.user.id && listing.stock > 0 && (
                  <>
                    {cartAdded && <div className="mb-2 px-3 py-2 bg-green-500/10 border border-green-500/20 rounded-lg text-green-500 text-xs text-center">{t("addedToCart")}</div>}
                    <div className="flex items-center gap-2 mb-3">
                      <button onClick={() => setCartQty(Math.max(1, cartQty - 1))} className="w-8 h-8 bg-input-bg border border-input-border rounded-lg flex items-center justify-center hover:opacity-80">−</button>
                      <div className="flex-1 flex items-center justify-center gap-2">
                        <QtyInput value={cartQty} max={listing.stock} onCommit={setCartQty} className="!h-8 !w-16"
                          onOver={(m) => toast(`Bu məhsuldan maksimum ${m} ədəd var`, "error")} />
                        <span className="text-[11px] text-muted">stok: {listing.stock}</span>
                      </div>
                      <button onClick={() => setCartQty(Math.min(listing.stock, cartQty + 1))} className="w-8 h-8 bg-input-bg border border-input-border rounded-lg flex items-center justify-center hover:opacity-80">+</button>
                    </div>
                    <button onClick={handleBuyNow} disabled={cartAdding}
                      className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl cta-gradient font-bold text-[15px] shadow-lg shadow-[var(--cta-from)]/25 mb-2">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12A1.125 1.125 0 0119.75 21.75H4.25a1.125 1.125 0 01-1.119-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z" /></svg>
                      {t("buyNow")} — {formatPrice((tierPrice?.totalPrice ?? listing.price * cartQty) * (proPrice ? 1 - proPrice.percent / 100 : 1))} {t("azn")}
                    </button>
                    <button onClick={handleAddToCart} disabled={cartAdding}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-input-bg border border-input-border rounded-xl font-semibold text-foreground hover:border-[var(--brand-to)]/50 transition-all disabled:opacity-50 mb-2">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" /></svg>
                      {t("addToCart")}
                    </button>
                    {/* Watchlist (Seçilmişlər) — eBay üslubu üçüncü düymə */}
                    <button onClick={toggleFavorite} disabled={favBusy}
                      className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold transition-all disabled:opacity-50 ${isFavorited ? "bg-[var(--brand-soft)] text-[var(--brand-to)] border border-[var(--brand-to)]/40" : "bg-input-bg border border-input-border text-foreground hover:border-[var(--brand-to)]/50"}`}>
                      <svg className="w-5 h-5" fill={isFavorited ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" /></svg>
                      {isFavorited ? "Seçilmişlərdədir ✓" : "Seçilmişlərə əlavə et"}
                    </button>
                  </>
                )}
              </>
            )}
            {/* ── DAHA UCUZ TƏKLİF ET — istənilən elana (biznes və fərdi, məhsul və xidmət):
                satıcıya öz qiymətini təklif et və ya başqa satıcılardan daha ucuzunu istə ── */}
            {!isOwner && listing.status === "APPROVED" && !isExpired && !gb?.enabled && !(listing.type === "PRODUCT" && (listing.groupBuyDays || 0) > 0 && listing.stock > 1 && listing.priceTiers?.length > 0) && (
              <button type="button" onClick={openOffer}
                className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold border border-dashed border-[var(--brand-to)]/45 text-[var(--brand-to)] bg-transparent hover:bg-[var(--brand-soft)] hover:border-solid transition-all">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M3 7l6 6 4-4 8 8m0 0v-6m0 6h-6" /></svg>
                Daha ucuz təklif et
              </button>
            )}
          </div>

          {/* Referal satış — sahib olmayan daxil olmuş istifadəçiyə yığcam kart (proqram yoxdursa görünmür). */}
          {isLoggedIn && !isOwner && <ReferralSellCard listingId={listing.id} maxQty={listing.stock > 0 ? listing.stock : undefined} />}

          {/* Satıcı / Obyekt kartı — VÖEN (obyektə bağlı) elanda OBYEKT məlumatı,
              fərdi (VÖEN-siz) elanda isə şəxsin məlumatı göstərilir. */}
          {listing.businessObject ? (
            <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6">
              <h3 className="font-semibold mb-4">Obyekt məlumatı</h3>
              <Link href={`/object/${listing.businessObject.id}`} className="flex items-center gap-3 mb-4 group">
                <div className="w-12 h-12 bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl flex items-center justify-center text-white text-xl shrink-0 group-hover:shadow-lg group-hover:shadow-[var(--brand-to)]/20 transition-all">🏪</div>
                <div className="min-w-0">
                  <p className="font-medium group-hover:text-[var(--brand-to)] transition-colors truncate">{listing.businessObject.name}</p>
                  <p className="text-muted text-xs truncate">
                    Obyekt №{listing.businessObject.id}{listing.businessObject.business?.name ? ` · ${listing.businessObject.business.name}` : ""}
                  </p>
                </div>
              </Link>

              {/* Obyektin reytinqi — obyekti açmadan burada görünür (5 ulduz + bəyən/bəyənmə %) */}
              {listing.businessObject.rating && listing.businessObject.rating.count > 0 ? (
                <Link href={`/object/${listing.businessObject.id}`} className="block mb-4 rounded-xl border border-card-border bg-input-bg/40 p-3 hover:border-[var(--brand-to)]/40 transition-colors">
                  <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1.5">
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={`text-sm leading-none ${n <= Math.round(listing.businessObject.rating.avg || 0) ? "text-amber-400" : "text-muted/30"}`}>★</span>
                      ))}
                    </span>
                    <span className="font-bold text-sm">{(listing.businessObject.rating.avg || 0).toFixed(1)}</span>
                    <span className="text-xs text-muted">({listing.businessObject.rating.count} rəy)</span>
                    {listing.businessObject.rating.likePercent != null && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-green-500/10 text-green-600">👍 {listing.businessObject.rating.likePercent}% müsbət</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-muted">
                    <span className="text-green-600 font-medium">👍 {listing.businessObject.rating.likes}</span>
                    <span className="text-red-500 font-medium">👎 {listing.businessObject.rating.dislikes}</span>
                    <span className="ml-auto text-[var(--brand-to)]">Rəyləri gör →</span>
                  </div>
                </Link>
              ) : (
                <p className="text-xs text-muted mb-4">⭐ Obyektin hələ reytinqi yoxdur</p>
              )}

              {(listing.businessObject.address || listing.businessObject.city) && (
                <div className="flex items-start gap-2 text-sm text-muted mb-3">
                  <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                  </svg>
                  <div className="flex-1">
                    {listing.businessObject.city && (
                      <Link href={`/locations/${encodeURIComponent(listing.businessObject.city)}`} className="font-medium text-foreground hover:text-[var(--brand-to)] transition-colors">
                        {listing.businessObject.city}
                      </Link>
                    )}
                    {listing.businessObject.address && <p className="text-xs">{listing.businessObject.address}</p>}
                  </div>
                </div>
              )}

              {(listing.businessObject.latitude && listing.businessObject.longitude) && (
                <div className="mb-4">
                  <OrderMap
                    sellerLat={listing.businessObject.latitude}
                    sellerLng={listing.businessObject.longitude}
                    sellerLabel={listing.businessObject.name}
                    height="180px"
                  />
                </div>
              )}

            </div>
          ) : (
          <div className="bg-card border border-card-border rounded-2xl p-4 sm:p-6">
            <h3 className="font-semibold mb-4">{t("sellerInfo")}</h3>
            <Link href={`/seller/${listing.user.id}`} className="flex items-center gap-3 mb-4 group">
              {listing.user.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${imgUrl(listing.user.avatar)}`} alt={listing.user.name} className="w-12 h-12 rounded-xl object-cover shrink-0 group-hover:shadow-lg group-hover:shadow-[var(--brand-to)]/20 transition-all" />
              ) : (
                <div className="w-12 h-12 bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0 group-hover:shadow-lg group-hover:shadow-[var(--brand-to)]/20 transition-all">
                  {listing.user.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                </div>
              )}
              <div>
                <p className="font-medium group-hover:text-[var(--brand-to)] transition-colors">{listing.user.name}</p>
                <p className="text-muted text-xs">{t("sellerProfile")} &rarr;</p>
              </div>
            </Link>
            {listing.sellerReputation && (
              <div className="mb-3">
                <SellerReputation reputation={listing.sellerReputation} />
              </div>
            )}
            {isLoggedIn && user?.id !== listing.user.id && (
              <div className="mb-3">
                <ComplaintButton listingId={listing.id} label="⚠ Bu məhsul haqqında şikayət et" className="text-xs text-red-500 hover:underline" />
              </div>
            )}
            {(listing.location || listing.city || listing.user.city) && (
              <div className="flex items-start gap-2 text-sm text-muted mb-3">
                <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                </svg>
                <div className="flex-1">
                  {(listing.city || listing.user.city) && (
                    <Link
                      href={`/locations/${encodeURIComponent(listing.city || listing.user.city)}`}
                      className="font-medium text-foreground hover:text-[var(--brand-to)] transition-colors"
                    >
                      {listing.city || listing.user.city}
                    </Link>
                  )}
                  {listing.location && <p className="text-xs">{listing.location}</p>}
                </div>
              </div>
            )}

            {/* Mini-map: shows where the seller is located. Uses listing's own
                lat/lng if set (e.g. workplace branch), otherwise falls back to
                the seller's profile pin. */}
            {((listing.latitude && listing.longitude) || (listing.user.latitude && listing.user.longitude)) && (
              <div className="mb-4">
                <OrderMap
                  sellerLat={listing.latitude || listing.user.latitude}
                  sellerLng={listing.longitude || listing.user.longitude}
                  sellerLabel={listing.user.name}
                  height="180px"
                />
              </div>
            )}

          </div>
          )}

          {/* Message Card */}
          <div id="message" className="bg-card border border-card-border rounded-2xl p-4 sm:p-6 scroll-mt-20">
            <h3 className="font-semibold mb-3 flex items-center gap-2">
              <svg className="w-5 h-5 text-[var(--brand-to)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" /></svg>
              {t("sendMessage")}
            </h3>
            {isLoggedIn && user?.id !== listing.user.id ? (
              <>
                {msgSent && (
                  <div className="mb-3 px-3 py-2 bg-green-500/10 border border-green-500/20 rounded-lg text-green-500 text-sm text-center">
                    {t("messageSent")}
                  </div>
                )}
                <textarea
                  rows={3}
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder={t("messagePlaceholder")}
                  className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[var(--brand-to)]/50 placeholder-muted-foreground resize-none mb-3"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={msgSending || !msgText.trim()}
                  className="w-full py-2.5 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] rounded-xl font-medium text-white text-sm hover:brightness-110 transition-all disabled:opacity-50"
                >
                  {msgSending ? "..." : t("sendMessage")}
                </button>
              </>
            ) : !isLoggedIn ? (
              <Link href="/giris" className="block text-center py-3 bg-input-bg border border-input-border rounded-xl text-sm text-muted hover:text-foreground transition-colors">
                {t("loginToMessage")}
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {/* 1) Elanı paylaşanın (satıcı/obyekt) DİGƏR elanları — məhsul məlumatından
          sonra. Başlıq "əvvəl baxdıqlarınız" stilində: kiçik, solğun, adsız. */}
      {sellerListings.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 px-1 text-base sm:text-lg font-bold text-foreground">Satıcının digər elanları</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {sellerListings.map((l) => <ListingCard key={l.id} listing={l} />)}
          </div>
        </section>
      )}

      {/* 2) Eyni kateqoriyada BAŞQA satıcıların elanları — ən altda */}
      {related.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 px-1 text-base sm:text-lg font-bold text-foreground">eyni kateqoriyada başqa elanlar</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {related.map((l) => <ListingCard key={l.id} listing={l} />)}
          </div>
        </section>
      )}

      {/* ── Daha ucuz təklif et pəncərəsi (kartdakı ilə eyni) ── */}
      {offerOpen && (
        <CheaperOfferModal
          onClose={() => setOfferOpen(false)}
          initialQty={cartQty}
          listing={{
            id: listing.id, title: listing.title, price: listing.price, stock: listing.stock, images: listing.images, type: listing.type,
            city: listing.city, ownerId: listing.user?.id, personal: !listing.businessId && !listing.businessObjectId,
          }}
        />
      )}

      {/* ── Bron modalı ── */}
      {bookingOpen && listing.bookable && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4" onClick={() => setBookingOpen(false)}>
          <div className="bg-card border border-card-border w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg">📅 {listing.bookingType === "STAY" ? "Gecələmə bronu" : "Rezervasiya"}</h3>
              <button onClick={() => setBookingOpen(false)} className="text-muted hover:text-foreground text-2xl leading-none">×</button>
            </div>
            <p className="text-xs text-muted mb-4 truncate">{listing.title}{listing.openTime && listing.bookingType === "RESERVATION" ? ` · ${listing.openTime}–${listing.closeTime || ""}` : ""}</p>

            <div className="space-y-3">
              {listing.bookingType === "STAY" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Giriş tarixi</label>
                      <input type="date" value={bk.checkIn} onChange={(e) => setBk({ ...bk, checkIn: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Çıxış tarixi</label>
                      <input type="date" value={bk.checkOut} onChange={(e) => setBk({ ...bk, checkOut: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Qonaq sayı</label>
                      <input type="number" min={1} value={bk.guests} onChange={(e) => setBk({ ...bk, guests: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Otaq sayı</label>
                      <input type="number" min={1} value={bk.rooms} onChange={(e) => setBk({ ...bk, rooms: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Tarix</label>
                      <input type="date" value={bk.date} onChange={(e) => setBk({ ...bk, date: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">Saat</label>
                      <input type="time" value={bk.time} onChange={(e) => setBk({ ...bk, time: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">Nəfər sayı</label>
                    <input type="number" min={1} value={bk.guests} onChange={(e) => setBk({ ...bk, guests: e.target.value })} className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-medium text-muted mb-1">Ad (istəyə bağlı)</label>
                <input value={bk.contactName} onChange={(e) => setBk({ ...bk, contactName: e.target.value })} placeholder="Adınız" className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">Əlaqə nömrəsi *</label>
                <input value={bk.contactPhone} onChange={(e) => setBk({ ...bk, contactPhone: e.target.value })} placeholder="+994..." className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">Qeyd (istəyə bağlı)</label>
                <textarea value={bk.note} onChange={(e) => setBk({ ...bk, note: e.target.value })} rows={2} placeholder="Əlavə istəklər..." className="w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm resize-none" />
              </div>

              <div className="px-3 py-2 bg-input-bg rounded-xl text-[11px] text-muted">ℹ️ Bu, bron sorğusudur — sahib təsdiqlədikdən sonra qüvvəyə minir. Ödəniş yerində olur.</div>

              <button onClick={submitBooking} disabled={bookingBusy}
                className="w-full py-3 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] text-white rounded-xl font-semibold disabled:opacity-50">
                {bookingBusy ? "..." : "Bron sorğusu göndər"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
