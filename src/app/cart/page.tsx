"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { useCart } from "@/lib/CartContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import InstallmentCalculator from "@/components/InstallmentCalculator";
import ConsentBox from "@/components/ConsentBox";
import { installmentAllowed, monthsForListings, useInstallmentConfig, feePercentFor } from "@/lib/installment";
import LocationPicker from "@/components/LocationPickerWrapper";
import ShareButton from "@/components/ShareButton";
import QtyInput from "@/components/QtyInput";

import { loginUrl } from "@/lib/authNav";
/** Razılaşdırılmış qiymətin son tarixi: «28.09, 14:30». */
function fmtUntil(d: string | Date): string {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return x.toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Yango çatdırılma növləri. Backend (/yango/quote) çəkiyə uyğun olanları qiyməti ilə qaytarır.
// «Kuryer» sinfində piyada / velosiped / moto arasında seçimi Yango özü edir — API-də ayrıca parametr yoxdur.
type YangoOption = { key: "courier" | "express" | "cargo"; fee: number; eta?: number | null; cargoType?: string };
const YANGO_MAX_KG = 1400;
const YANGO_KIND: Record<YangoOption["key"], { icon: string; label: string; hint: string }> = {
  courier: { icon: "🛵", label: "Kuryer", hint: "piyada / velosiped / moto · kiçik əşya, 10 kq-a qədər" },
  express: { icon: "🚗", label: "Maşın", hint: "baqaja sığan yük, 20 kq-a qədər" },
  cargo: { icon: "🚚", label: "Yük maşını", hint: "iri və ağır yük" },
};
const CARGO_SIZE: Record<string, string> = { van: "S · 300 kq-a qədər", lcv_m: "M · 700 kq-a qədər", lcv_l: "L · 1400 kq-a qədər" };

export default function CartPage() {
  const { t, locale } = useLanguage();
  const { toast } = useToast();
  const { user, token, isLoggedIn, authLoading } = useAuth();
  const { refreshCart } = useCart();
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showCheckout, setShowCheckout] = useState(false);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  // Qeydiyyatlı nömrəni dəyişmək istəyəndə sahə açılır.
  const [phoneEdit, setPhoneEdit] = useState(false);
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(false);

  // Yeni Bolt Food benzeri ozellikler
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [deliveryType, setDeliveryType] = useState<"DELIVERY" | "PICKUP">("DELIVERY");
  const [deliveryMethod, setDeliveryMethod] = useState<"COURIER" | "SELF">("COURIER"); // çatdırılmada: Yango / satıcı özü
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [city, setCity] = useState("");
  // Yango növləri (kuryer / maşın / yük maşını) — qiymətləri ilə; alıcı özü seçir.
  const [yangoOptions, setYangoOptions] = useState<YangoOption[]>([]);
  const [yangoClass, setYangoClass] = useState<YangoOption["key"] | null>(null);
  const [yangoMsg, setYangoMsg] = useState<string | null>(null); // çatdıra bilməyəndə səbəb (koordinat yox / coverage)
  const [quoting, setQuoting] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false); // ödəniş şərtlərini qəbul (bank tələbi)
  // Qaydaların qəbulu (hüquqi) — server də yoxlayır, bu yalnız interfeys qapısıdır.
  const [rulesAccepted, setRulesAccepted] = useState(false);
  // Biznes adına alış — canBuy səlahiyyətli işçi obyekt seçə bilər.
  const [buyOptions, setBuyOptions] = useState<{ id: number; label: string }[]>([]);
  const [buyerObjectId, setBuyerObjectId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "WALLET">("CASH");
  // Hissəli alış planı (ay). null = taksitsiz.
  const [installMonths, setInstallMonths] = useState<number | null>(null);
  // Saxlanmış kartlar (token serverdə qalır — burada yalnız id və maska).
  const [savedCards, setSavedCards] = useState<any[]>([]);
  const [savedCardId, setSavedCardId] = useState<number | null>(null);
  const [paymentTouched, setPaymentTouched] = useState(false); // istifadəçi ödəniş üsulunu əl ilə dəyişib?
  const [promoCode, setPromoCode] = useState("");
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [promoValidated, setPromoValidated] = useState(false);
  const [promoError, setPromoError] = useState("");
  const [usePoints, setUsePoints] = useState(0);
  const [userPoints, setUserPoints] = useState(0);
  // Kart ödənişi — bankın səhifəsi iframe modal-da
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const payOrderIdRef = useRef<number | null>(null); // ödəniş modalı açıq olan sifarişin id-si (qayıtmada təsdiq üçün)
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // Səbəti göndərmə: çatdırılma alıcıya (RECIPIENT) yoxsa mənə (SENDER) — göndərən seçir.
  // Paylaşım bloku YIĞILI açılır. Əvvəl həmişə açıq idi və içindəki xəritə +
  // telefon sahəsi səbətə girən kimi görünürdü — istifadəçi "Sifariş ver"
  // düyməsindən ƏVVƏL xəritə görüb qarışdırırdı (sifariş xəritəsi ilə eyni
  // görünür, amma başqa şeydir). Paylaşım ikinci dərəcəli xüsusiyyətdir.
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMode, setShareMode] = useState<"RECIPIENT" | "SENDER">("SENDER");
  const [shareLoc, setShareLoc] = useState<{ city: string; address: string; latitude: number | null; longitude: number | null }>({ city: "", address: "", latitude: null, longitude: null });
  const [sharePhone, setSharePhone] = useState("");
  // Məhsul KİMƏ gedəcək: "ME" — özümə, "FRIEND" — seçdiyim QEYDİYYATLI dosta.
  // (Ödəyən istənilən şəxs ola bilər və qeydiyyat tələb olunmur — o, ayrı məsələdir.)
  const [shareTo, setShareTo] = useState<"ME" | "FRIEND">("ME");
  const [friend, setFriend] = useState<{ id: number; name: string; avatar?: string | null } | null>(null);
  const [friendQuery, setFriendQuery] = useState("");
  const [contacts, setContacts] = useState<{ id: number; name: string; user: { id: number; name: string; avatar: string | null } | null }[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  // RECIPIENT rejimində: adi səbət linki (CART) və ya 📋 paket/resept (BUNDLE).
  const [shareKind, setShareKind] = useState<"CART" | "BUNDLE">("CART");
  // SENDER rejimində çatdırılma: Yango kuryeri / satıcı özü / mağazadan götürmə.
  const [shareDelivery, setShareDelivery] = useState<"COURIER" | "SELF" | "PICKUP">("COURIER");
  const [sharePhoneEdit, setSharePhoneEdit] = useState(false);
  // Paket: ümumi qeyd + hər məhsula istifadə qeydi (cart item id → qeyd).
  const [shareNote, setShareNote] = useState("");
  const [shareNotes, setShareNotes] = useState<Record<number, string>>({});
  const [shareRemove, setShareRemove] = useState(true);
  const [shareResult, setShareResult] = useState<{ referral: boolean; sentTo: string | null; bundle: boolean; summary?: any } | null>(null);
  // Seçim dəyişəndə paylaş düyməsini sıfırlamaq üçün (köhnə link yadda qalmasın).
  const [shareGen, setShareGen] = useState(0);
  // Məhsul seçimi (checkbox) — seçilənləri al və ya faktura göndər
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const prevIdsRef = useRef<Set<number>>(new Set());

  const headers: any = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // Stokda yoxdur — kimsə axırıncı ədədi sizdən əvvəl alıb (stock<=0). Belə məhsul
  // səbətdə qalır, amma seçilə/alına bilməz; stok bərpa olunanda yenidən alına bilər.
  const isOut = (it: any) => typeof it?.listing?.stock === "number" && it.listing.stock <= 0;

  // Yeni məhsul əlavə olunanda avtomatik seçili (stokda varsa); mövcud seçim qorunur;
  // silinən və ya stokda qalmayan seçimdən atılır (stokda olmayan seçili qala bilməz).
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set<number>();
      for (const it of items) {
        if (isOut(it)) continue; // stokda yoxdursa seçmə/seçimi sil
        if (!prevIdsRef.current.has(it.id)) next.add(it.id);
        else if (prev.has(it.id)) next.add(it.id);
      }
      return next;
    });
    prevIdsRef.current = new Set(items.map((i) => i.id));
  }, [items]);

  const toggleSel = (id: number) => {
    const it = items.find((x) => x.id === id);
    if (it && isOut(it)) return; // stokda olmayanı seçmək olmaz
    setSelected((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };
  const inStockItems = items.filter((i) => !isOut(i));
  const allSelected = inStockItems.length > 0 && inStockItems.every((i) => selected.has(i.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(inStockItems.map((i) => i.id)));
  const selItems = items.filter((i) => selected.has(i.id) && !isOut(i));
  // Razılaşdırılmış qiymət (qiymət təklifi) olan sətirdə server hesabladığı
  // lineTotal götürülür — yoxsa yekunda siyahı qiyməti görünərdi.
  // Server sətir cəmini (pillə, təklif, ixtisas endirimi daxil) hesablayır — onu götürürük.
  const selTotal = selItems.reduce((s, i) => s + (i.lineTotal != null ? Number(i.lineTotal) : (i.listing?.price || 0) * i.quantity), 0);

  // Ödəniləcək məhsullar (seçim varsa onlar, yoxsa hamısı) biznesə (VÖEN) bağlıdırsa
  // kartla ödəniş mümkündür. VÖEN məhsulunda ödəniş üsulu avtomatik KART seçilir.
  const checkoutItems = selItems.length ? selItems : inStockItems;
  const cardAllowed = checkoutItems.length > 0 && checkoutItems.every((i) => !!(i.listing?.businessId || i.listing?.businessObjectId));
  // Satıcıların icazə verdiyi taksit ayları (ən dar məhdudiyyət qalır).
  // Planlar admin paneldən gəlir; şlüz taksiti dəstəkləmirsə (available=false) seçim göstərilmir.
  const instCfg = useInstallmentConfig();
  const installMonthOptions = instCfg?.available ? monthsForListings(checkoutItems.map((i) => i.listing), instCfg.months) : [];
  const instFeePct = installMonths != null && instCfg?.buyerPaysFee ? feePercentFor(instCfg, installMonths) : 0;
  useEffect(() => {
    if (!cardAllowed) { setPaymentMethod((m) => (m === "CARD" ? "CASH" : m)); return; }
    if (!paymentTouched) setPaymentMethod("CARD"); // VÖEN → default kart
  }, [cardAllowed, paymentTouched]);

  // Saxlanmış kartları yüklə — kartla ödəniş seçiləndə lazım olur.
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    fetch(`${API}/me/cards`, { headers })
      .then((r) => r.json())
      .then((d) => {
        const list = d?.cards || [];
        setSavedCards(list);
        // Əsas kart varsa avtomatik seçilir — bir kliklə ödəniş.
        const def = list.find((c: any) => c.isDefault) || list[0];
        if (def) setSavedCardId(def.id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, token]);

  // Saxlanmış kartı sil — idarəetmə burada, çünki kartlar yalnız burada işlədilir.
  const removeCard = async (id: number) => {
    if (!confirm("Bu kart silinsin?")) return;
    try {
      const r = await fetch(`${API}/me/cards/${id}`, { method: "DELETE", headers }).then((x) => x.json());
      if (!r.success) { toast(r.message || t("error"), "error"); return; }
      setSavedCards((prev) => {
        const rest = prev.filter((c) => c.id !== id);
        setSavedCardId((cur) => (cur === id ? (rest[0]?.id ?? null) : cur));
        return rest;
      });
      toast("Kart silindi", "success");
    } catch { toast(t("error"), "error"); }
  };

  // Kontaktlardan yalnız saytda QEYDİYYATLI olanlar — alıcı yalnız qeydiyyatlı
  // şəxs ola bilər (sifariş, bildiriş və ünvan hesaba bağlanır).
  const loadContacts = async () => {
    try {
      const d = await fetch(`${API}/me/contacts`, { headers }).then((r) => r.json());
      if (d?.success) setContacts(d.contacts || []);
    } catch { /* kontakt yoxdur */ } finally { setContactsLoaded(true); }
  };
  const registeredContacts = contacts
    .filter((c) => c.user)
    .filter((c) => {
      const q = friendQuery.trim().toLowerCase();
      return !q || (c.user!.name || c.name || "").toLowerCase().includes(q);
    })
    .slice(0, 30);

  // Səbəti link kimi paylaş — linki yaradır və path qaytarır (paylaşım menyusu üçün).
  // Paylaşım seçimi dəyişəndə köhnə link/nəticə sıfırlanır (yeni link yaradılmalıdır).
  const pickShareOption = (mode: "SENDER" | "RECIPIENT", to: "ME" | "FRIEND", kind: "CART" | "BUNDLE") => {
    setShareMode(mode); setShareTo(to); setShareKind(kind);
    setShareLink(null); setShareResult(null); setShareGen((g) => g + 1);
    if ((to === "FRIEND" || kind === "BUNDLE") && !contactsLoaded) loadContacts();
  };

  const shareCart = async (): Promise<string | null> => {
    if (selItems.length === 0) { toast("Ən azı bir məhsul seçin", "error"); return null; }
    const isBundle = shareMode === "RECIPIENT" && shareKind === "BUNDLE";
    const phoneVal = (sharePhone.trim() || user?.phone || "").trim();
    if (shareMode === "SENDER") {
      if (shareTo === "FRIEND" && !friend) { toast("Dostunuzu seçin (saytda qeydiyyatlı olmalıdır)", "error"); return null; }
      if (shareDelivery !== "PICKUP" && !shareLoc.address.trim()) { toast("Çatdırılma ünvanını seçin", "error"); return null; }
      if (shareDelivery === "COURIER" && (shareLoc.latitude == null || shareLoc.longitude == null)) { toast("Yango çatdırılması üçün xəritədən konum seçin", "error"); return null; }
      if (!phoneVal) { toast("Əlaqə telefonunu yazın", "error"); return null; }
    }
    setSharing(true);
    try {
      const ids = selItems.map((i) => i.id);
      const body: any = { itemIds: ids, deliveryMode: shareMode };
      if (shareMode === "SENDER") {
        body.deliveryType = shareDelivery === "PICKUP" ? "PICKUP" : "DELIVERY";
        if (shareDelivery !== "PICKUP") {
          body.deliveryMethod = shareDelivery;
          body.address = shareLoc.address; body.city = shareLoc.city;
          body.latitude = shareLoc.latitude; body.longitude = shareLoc.longitude;
        }
        body.phone = phoneVal;
        // Dosta göndərilirsə alıcı O olur (sifariş, bildiriş və tarixçə ona bağlanır).
        if (shareTo === "FRIEND" && friend) body.recipientUserId = friend.id;
      } else {
        body.kind = shareKind;
        if (isBundle) {
          if (shareNote.trim()) body.note = shareNote.trim();
          const notes: Record<number, string> = {};
          for (const id of ids) { const n = (shareNotes[id] || "").trim(); if (n) notes[id] = n; }
          if (Object.keys(notes).length) body.notes = notes;
          if (friend) body.recipientUserId = friend.id;
          body.removeFromCart = shareRemove;
        }
      }
      await flushQty();
      const res = await fetch(`${API}/cart/share`, { method: "POST", headers, body: JSON.stringify(body) });
      const data = await res.json();
      if (res.ok && data.success) {
        const path = `/shared/${data.token}`;
        setShareLink(`${window.location.origin}${path}`);
        setShareResult({ referral: !!data.referral, sentTo: isBundle && friend ? friend.name : null, bundle: isBundle, summary: data.summary || null });
        if (isBundle && shareRemove) {
          // Göndərilən məhsullar səbətdən çıxarıldı — siyahını və nişanı yenilə.
          const sent = new Set(ids);
          setItems((prev) => prev.filter((it) => !sent.has(it.id)));
          setShareNotes({});
          refreshCart();
        }
        return path;
      }
      toast(data.message || t("error"), "error");
      return null;
    } catch { toast(t("error"), "error"); return null; } finally { setSharing(false); }
  };

  // Bankın iframe-i ödənişdən sonra /payment/return-dən postMessage göndərir.
  useEffect(() => {
    const onMsg = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type !== "kapital-payment") return;
      setPayUrl(null);
      refreshCart();
      // YIĞIM tələbi: get-payment yalnız CALLBACK gəldikdən sonra işləməlidir. Ona görə
      // burada birbaşa təsdiq etmirik — server callback-i gözləyib statusu POLL edirik.
      // Callback sifarişi settle edən kimi status PAID/FAILED olur; ~24s gözləyirik.
      let status = e.data.status;
      const oid = payOrderIdRef.current;
      if (oid) {
        for (let i = 0; i < 12; i++) {
          try {
            const r = await fetch(`${API}/payment/status/${oid}`, { headers }).then((x) => x.json());
            if (r?.paymentStatus === "PAID") { status = "success"; break; }
            if (r?.paymentStatus === "FAILED") { status = "failed"; break; }
          } catch { /* keç */ }
          // Hələ PENDING — YIĞIM callback-inin gəlməsini gözlə.
          await new Promise((res) => setTimeout(res, 2000));
        }
      }
      router.push(`/orders?payment=${status}`);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { router.replace(loginUrl()); return; }
    fetchCart();
    setPhone(user?.phone || "");
    fetchAddresses();
    fetchUserPoints();
  }, [isLoggedIn, authLoading]);

  const fetchCart = () => {
    setLoading(true);
    fetch(`${API}/cart`, { headers })
      .then((r) => r.json())
      .then((d) => {
        setItems(d.cart?.items || []);
        setTotal(d.total || 0);
      })
      .catch(() => { toast(t('error'), 'error'); })
      .finally(() => setLoading(false));
  };

  const fetchAddresses = () => {
    fetch(`${API}/addresses`, { headers })
      .then(r => r.json())
      .then(d => {
        setSavedAddresses(d.addresses || []);
        const def = (d.addresses || []).find((a: any) => a.isDefault);
        if (def) {
          setSelectedAddressId(def.id);
          setAddress(def.address);
          if (def.phone) setPhone(def.phone);
        }
      }).catch(() => {});
  };

  const fetchUserPoints = () => {
    fetch(`${API}/me`, { headers })
      .then(r => r.json())
      .then(d => setUserPoints(d.user?.loyaltyPoints || 0))
      .catch(() => {});
  };

  const selectAddress = (id: number) => {
    const a = savedAddresses.find(x => x.id === id);
    if (a) {
      setSelectedAddressId(id);
      setAddress(a.address);
      if (a.phone) setPhone(a.phone);
    }
  };

  /* SAY DƏYİŞİMİ — ekranda dərhal dəyişir, serverə isə istifadəçi dayanandan
     sonra TƏK sorğu gedir. Əvvəl hər «+» ayrı PUT + GET göndərirdi: sürətli
     basanda gec çatan köhnə cavab sayı geri atırdı (11 → 8 → 11) və böyük say
     seçmək mümkün olmurdu. */
  const qtyPending = useRef<Map<number, { qty: number; timer: ReturnType<typeof setTimeout> }>>(new Map());
  const qtySeq = useRef(0);
  const syncQty = async (id: number, qty: number) => {
    qtyPending.current.delete(id);
    const seq = ++qtySeq.current;
    try {
      const res = await fetch(`${API}/cart/item/${id}`, { method: "PUT", headers, body: JSON.stringify({ quantity: qty }) });
      const r = await res.json().catch(() => null);
      if (!res.ok || r?.success === false) toast(r?.message || t('error'), 'error');
      refreshCart();
      // Dəqiq rəqəmlər (pillə, ixtisas endiriminin ədəd limiti) serverdən — spinnersiz.
      const d = await fetch(`${API}/cart`, { headers }).then((x) => x.json());
      // Bu arada yeni dəyişiklik olubsa köhnə cavabı tətbiq etmə.
      if (seq !== qtySeq.current || qtyPending.current.size > 0) return;
      if (d?.cart) { setItems(d.cart.items || []); setTotal(d.total || 0); }
    } catch { toast(t('error'), 'error'); fetchCart(); }
  };
  /** Gözləyən say dəyişikliklərini dərhal göndər (sifariş / paylaşımdan əvvəl). */
  const flushQty = async () => {
    const pend = Array.from(qtyPending.current.entries());
    for (const [, p] of pend) clearTimeout(p.timer);
    await Promise.all(pend.map(([id, p]) => syncQty(id, p.qty)));
  };
  useEffect(() => () => { for (const p of qtyPending.current.values()) clearTimeout(p.timer); }, []);

  const updateQty = (id: number, qty: number) => {
    if (!Number.isFinite(qty) || qty < 1) return;
    // Stokdan çox seçməyə icazə vermə (satıcının qoyduğu say maksimumdur).
    const it0 = items.find((it) => it.id === id);
    if (it0?.offer) { toast("Sayı dəyişmək üçün yeni təklif göndərin", "error"); return; }
    const max = it0?.listing?.stock;
    if (typeof max === "number" && qty > max) { toast(`Bu məhsuldan maksimum ${max} ədəd var`, "error"); qty = max; if (qty < 1 || qty === it0?.quantity) return; }
    // Optimistik yeniləmə — səhifə yenilənmədən (spinner göstərmədən) dərhal dəyişir.
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, quantity: qty, lineTotal: it.unitPrice != null ? Math.round(it.unitPrice * qty * 100) / 100 : it.lineTotal } : it)));
    const old = qtyPending.current.get(id);
    if (old) clearTimeout(old.timer);
    qtyPending.current.set(id, { qty, timer: setTimeout(() => syncQty(id, qty), 450) });
  };

  const removeItem = async (id: number) => {
    // Optimistik silmə — dərhal yox olur, tam yenilənmə yoxdur.
    setItems((prev) => prev.filter((it) => it.id !== id));
    setSelected((prev) => { const n = new Set(prev); n.delete(id); return n; });
    try {
      await fetch(`${API}/cart/item/${id}`, { method: "DELETE", headers });
      refreshCart();
    } catch { toast(t('error'), 'error'); fetchCart(); }
  };

  const validatePromo = async () => {
    if (!promoCode.trim()) return;
    setPromoError("");
    try {
      const res = await fetch(`${API}/promo/validate`, {
        method: "POST", headers,
        body: JSON.stringify({ code: promoCode.trim(), orderAmount: selTotal }),
      });
      const data = await res.json();
      if (data.success) {
        setPromoDiscount(data.discount);
        setPromoValidated(true);
        toast(`${t('promoApplied')}: -${data.discount} AZN`, 'success');
      } else {
        setPromoError(data.message);
        setPromoDiscount(0);
        setPromoValidated(false);
      }
    } catch { toast(t('error'), 'error'); }
  };

  const pointsDiscount = usePoints * 0.01;
  // Sifariş çəkisi (kq) — yalnız SEÇİLMİŞ məhsullar üzrə (Yango növ limitləri üçün).
  const cartWeight = selItems.reduce((s, i) => s + i.quantity * (i.listing?.weightKg || 0), 0);
  const yangoBlocked = cartWeight > YANGO_MAX_KG; // ən böyük yük maşınından da ağır — Yango mümkün deyil
  // Seçilmiş növ (siyahıda yoxdursa — ən ucuzu; siyahı ucuzdan bahaya gəlir).
  const yangoPick = yangoOptions.find((o) => o.key === yangoClass) || yangoOptions[0] || null;
  const yangoFee = yangoPick ? yangoPick.fee : null;
  const allSelfAllowed = selItems.length > 0 && selItems.every((i) => i.listing?.allowSelfDelivery);
  // Seçilmişlərdən biri "yalnız götürmə" isə çatdırılma mümkün deyil — alıcı özü götürməlidir.
  const anyPickupOnly = selItems.some((i) => (i.listing as any)?.pickupOnly);
  const pickupOnlyTitle = selItems.find((i) => (i.listing as any)?.pickupOnly)?.listing?.title;
  // Yango çatdırılma haqqı yalnız çatdırılma + kuryer + limit daxilində cəmə əlavə olunur.
  const deliveryFee = deliveryType === "DELIVERY" && deliveryMethod === "COURIER" && !yangoBlocked && yangoFee ? yangoFee : 0;
  const finalTotal = Math.max(0, selTotal - promoDiscount - pointsDiscount) + deliveryFee;

  // Ağır yük olduqda kuryerdən satıcı çatdırmasına keç (icazə varsa).
  useEffect(() => {
    if (yangoBlocked && deliveryType === "DELIVERY" && deliveryMethod === "COURIER" && allSelfAllowed) setDeliveryMethod("SELF");
    // eslint-disable-next-line
  }, [yangoBlocked, deliveryType]);

  // "Yalnız götürmə" məhsulu seçiləndə çatdırılmanı bağla — məcburi götürmə.
  useEffect(() => {
    if (anyPickupOnly && deliveryType === "DELIVERY") setDeliveryType("PICKUP");
    // eslint-disable-next-line
  }, [anyPickupOnly]);

  // Yango qiymət təxmini — konum/metod dəyişəndə yenilənir (limit daxilində).
  useEffect(() => {
    if (deliveryType !== "DELIVERY" || deliveryMethod !== "COURIER" || yangoBlocked || lat == null || lng == null) { setYangoOptions([]); return; }
    const base = selItems.length ? selItems : inStockItems;
    const objId = base.find((i) => i.listing?.businessObjectId)?.listing?.businessObjectId;
    // Obyekt yoxdursa (fərdi satıcı) — götürmə yeri kimi satıcının konumu istifadə olunur.
    const sellerId = base[0]?.listing?.user?.id;
    if (!objId && !sellerId) { setYangoOptions([]); return; }
    let cancelled = false;
    setQuoting(true);
    fetch(`${API}/yango/quote`, { method: "POST", headers, body: JSON.stringify({ businessObjectId: objId || undefined, sellerId: objId ? undefined : sellerId, latitude: lat, longitude: lng, weight: cartWeight }) })
      .then((r) => r.json()).then((d) => {
        if (cancelled) return;
        // Köhnə backend yalnız `fee` qaytarır — onda tək "kuryer" seçimi kimi göstərilir.
        const opts: YangoOption[] = !d?.available ? [] : Array.isArray(d.options) && d.options.length ? d.options : [{ key: "courier", fee: d.fee, eta: d.eta ?? null }];
        setYangoOptions(opts);
        // Seçim hələ də mümkündürsə saxlanılır, yoxsa ən ucuz uyğun növə keçir.
        setYangoClass((cur) => (cur && opts.some((o) => o.key === cur) ? cur : opts[0]?.key ?? null));
        setYangoMsg(d?.available ? null : (d?.message || null));
      })
      .catch(() => { if (!cancelled) { setYangoOptions([]); setYangoMsg("Yango xidmətinə qoşulmaq alınmadı"); } }).finally(() => { if (!cancelled) setQuoting(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, [deliveryType, deliveryMethod, lat, lng, items.length, yangoBlocked, cartWeight]);

  // canBuy səlahiyyətli işçiliklərdən "biznes adına alış" seçimlərini qur.
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    fetch(`${API}/me/employment`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => {
        const opts: { id: number; label: string }[] = [];
        (d.memberships || []).filter((m: any) => m.status === "ACTIVE" && m.canBuy).forEach((m: any) => {
          if (m.object) opts.push({ id: m.object.id, label: `${m.business.name} — ${m.object.name}` });
          else (m.business.objects || []).forEach((o: any) => opts.push({ id: o.id, label: `${m.business.name} — ${o.name}` }));
        });
        // Dublikatları çıxar.
        setBuyOptions(opts.filter((o, i) => opts.findIndex((x) => x.id === o.id) === i));
      })
      .catch(() => {});
    // eslint-disable-next-line
  }, [isLoggedIn, token]);

  // Ödəniş şərtləri qutusunun mətnləri (bank tələbi, çoxdilli).
  const termsLbl: any = {
    az: { accept: "Ödəniş şərtləri ilə tanış oldum və qəbul edirəm", terms: "İstifadə şərtləri", cancel: "Ləğv və ödəmə", privacy: "Məxfilik", need: "Davam etmək üçün ödəniş şərtlərini qəbul edin" },
    en: { accept: "I have read and accept the payment terms", terms: "Terms of Use", cancel: "Cancellation & Payment", privacy: "Privacy", need: "Please accept the payment terms to continue" },
    ru: { accept: "Я ознакомился и принимаю условия оплаты", terms: "Условия", cancel: "Отмена и оплата", privacy: "Конфиденциальность", need: "Примите условия оплаты, чтобы продолжить" },
  };
  const tl = termsLbl[locale] || termsLbl.az;

  const checkout = async () => {
    if (!acceptedTerms) { toast(tl.need, 'error'); return; }
    if (deliveryType === "DELIVERY" && !address) {
      toast(t('deliveryAddress'), 'error'); return;
    }
    if (deliveryType === "DELIVERY" && deliveryMethod === "COURIER" && yangoBlocked) {
      toast(`Sifariş ${YANGO_MAX_KG} kq-dan ağırdır — Yango mümkün deyil. Götürmə və ya satıcı çatdırması seçin.`, 'error'); return;
    }
    if (deliveryType === "DELIVERY" && deliveryMethod === "COURIER" && (lat == null || lng == null)) {
      toast("Yango çatdırılması üçün xəritədən konum seçin", 'error'); return;
    }
    setPlacing(true);
    try {
      await flushQty();   // son say dəyişikliyi serverə çatmamış sifariş getməsin
      const res = await fetch(`${API}/cart/checkout`, {
        method: "POST", headers,
        body: JSON.stringify({
          address: deliveryType === "DELIVERY" ? address : null,
          phone, note,
          deliveryType,
          deliveryMethod: deliveryType === "DELIVERY" ? deliveryMethod : null,
          yangoClass: deliveryType === "DELIVERY" && deliveryMethod === "COURIER" ? (yangoPick?.key ?? null) : null,
          buyerObjectId: buyerObjectId || null,
          latitude: lat, longitude: lng,
          scheduledAt: scheduledAt || null,
          paymentMethod,
          promoCode: promoValidated ? promoCode : null,
          usePoints,
          // Hissəli alış — yalnız kartla və biznes məhsullarında qəbul olunur
          // (server də eyni şərti yenidən yoxlayır).
          installmentMonths: paymentMethod === "CARD" ? installMonths : null,
          // Taksitdə kart bankın səhifəsində seçilir — saxlanmış kartla taksit mümkün deyil.
          savedCardId: paymentMethod === "CARD" && installMonths == null ? savedCardId : null,
          itemIds: [...selected], // yalnız seçilmiş məhsullar alınır
        }),
      });
      const data = await res.json();
      // Server qaydaların qəbulunu tələb edir — qutu yuxarıda görünür.
      if (res.status === 451 || data?.code === "CONSENT_REQUIRED") {
        setRulesAccepted(false);
        toast("Sifariş üçün qaydaları qəbul edin", "error");
        return;
      }
      if (res.ok && data.success) {
        // Kart ödənişi: bankın səhifəsini saytda modal (iframe) içində aç.
        if (data.paymentUrl) {
          payOrderIdRef.current = data.orders?.[0]?.id ?? null;
          setPayUrl(data.paymentUrl);
          return;
        }
        setPlaced(true);
        refreshCart();
        toast(`${t('orderPlaced')} ${data.pointsEarned > 0 ? `(+${data.pointsEarned} ${t('points')})` : ''}`, 'success');
        setTimeout(() => router.push("/orders"), 1500);
      } else {
        toast(data.message || t('error'), 'error');
      }
    } catch { toast(t('error'), 'error'); } finally { setPlacing(false); }
  };

  if (authLoading || loading) {
    return <div className="min-h-[calc(100vh-64px)] flex items-center justify-center"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  const inputCls = "w-full px-4 py-3 bg-input-bg border border-input-border rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/50 placeholder-muted-foreground text-foreground text-sm";

  const isBundleShare = shareMode === "RECIPIENT" && shareKind === "BUNDLE";
  const shareLinkPath = shareLink ? shareLink.replace(/^https?:\/\/[^/]+/, "") : null;

  // Qeydiyyatlı kontakt seçici — dosta çatdırılma və paket alıcısı üçün ortaq.
  const renderFriendPicker = (hint: string) => (
    <div className="rounded-xl border border-input-border p-2 space-y-2">
      {friend ? (
        <div className="flex items-center gap-2">
          {friend.avatar
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={imgUrl(friend.avatar)} alt="" className="w-8 h-8 rounded-full object-cover" />
            : <span className="w-8 h-8 rounded-full bg-input-bg flex items-center justify-center text-xs font-bold">{friend.name.slice(0, 1).toUpperCase()}</span>}
          <span className="text-xs font-semibold flex-1 truncate">{friend.name}</span>
          <button onClick={() => { setFriend(null); setShareLink(null); setShareResult(null); setShareGen((g) => g + 1); }} className="text-[11px] text-muted hover:text-foreground">Dəyiş</button>
        </div>
      ) : (
        <>
          <input value={friendQuery} onChange={(e) => setFriendQuery(e.target.value)} placeholder="Kontaktlarınızda axtarın…"
            className="w-full px-3 py-2 bg-input-bg border border-input-border rounded-lg text-xs" />
          <div className="max-h-40 overflow-y-auto divide-y divide-card-border">
            {registeredContacts.length === 0 ? (
              <p className="text-[11px] text-muted py-2">
                {contactsLoaded ? "Kontaktlarınız arasında saytda qeydiyyatlı şəxs tapılmadı." : "Yüklənir…"}
              </p>
            ) : registeredContacts.map((c) => (
              <button key={c.id} onClick={() => { setFriend(c.user!); setShareLink(null); setShareResult(null); setShareGen((g) => g + 1); }}
                className="w-full flex items-center gap-2 py-1.5 text-left hover:bg-input-bg rounded-lg px-1">
                {c.user!.avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={imgUrl(c.user!.avatar)} alt="" className="w-7 h-7 rounded-full object-cover" />
                  : <span className="w-7 h-7 rounded-full bg-input-bg flex items-center justify-center text-[10px] font-bold">{(c.user!.name || c.name).slice(0, 1).toUpperCase()}</span>}
                <span className="text-xs truncate flex-1">{c.user!.name || c.name}</span>
                <span className="text-[10px] text-green-600 font-semibold shrink-0">✓ qeydiyyatlı</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted">{hint}</p>
        </>
      )}
    </div>
  );

  // Link yaradıldıqdan sonra: göndərildi mesajı, link + kopyala/paylaş, müddət və referal qeydi.
  const shareDoneBlock = shareLink ? (
    <div className="mt-3 space-y-1.5">
      {shareResult?.sentTo && (
        <p className="px-3 py-2 rounded-lg bg-green-500/10 text-green-600 text-xs font-semibold">Göndərildi ✓ — söhbətdə {shareResult.sentTo}-ə link getdi</p>
      )}
      {shareResult?.bundle && !shareResult.sentTo && (
        <p className="px-3 py-2 rounded-lg bg-green-500/10 text-green-600 text-xs font-semibold">Paket hazırdır ✓ — linki kopyalayıb göndərin</p>
      )}
      <div className="flex gap-2 items-stretch">
        <input readOnly value={shareLink} className="flex-1 min-w-0 px-3 py-2 bg-input-bg border border-input-border rounded-lg text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button onClick={() => { navigator.clipboard?.writeText(shareLink); toast("Kopyalandı ✓", "success"); }} className="px-3 py-2 bg-orange-500/10 text-orange-500 rounded-lg text-xs font-semibold">Kopyala</button>
        <ShareButton key={`done-${shareGen}`} title={shareResult?.bundle ? "Məhsul paketi" : "Səbətdəki məhsullar"} text={shareResult?.bundle ? "Sizin üçün məhsul paketi — tradixai" : "Səbətimə bax — tradixai"}
          path={shareLinkPath || undefined} compact className="w-9 rounded-lg bg-input-bg border border-input-border flex items-center justify-center text-orange-500 hover:bg-orange-500/10 transition-colors" />
      </div>
      <p className="text-[11px] text-muted">⏳ 30 gün etibarlıdır</p>
      {/* Kim nə qədər ödəyir / qazanır. İxtisas endirimi yalnız ALANIN öz ixtisasına
          görədir: məhsulu başqasına yönləndirəndə endirim ötürülmür, paylaşan komissiya qazanır. */}
      {shareResult?.summary && shareResult.summary.goodsTotal > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-input-bg/60 border border-input-border px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-muted">{shareMode === "SENDER" ? "Ödəyən ödəyəcək" : "Alıcı ödəyəcək"}</p>
            <p className="text-sm font-bold">{Number(shareResult.summary.payerTotal).toFixed(2)} AZN</p>
            <p className="text-[10px] text-muted">
              {shareResult.summary.deliveryFee > 0 ? `məhsul ${Number(shareResult.summary.goodsTotal).toFixed(2)} + çatdırılma ${Number(shareResult.summary.deliveryFee).toFixed(2)}` : "məhsulların qiyməti"}
            </p>
          </div>
          {shareResult.summary.commission > 0 ? (
            <div className="rounded-xl bg-orange-500/10 border border-orange-500/20 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-orange-600">Sizin qazancınız</p>
              <p className="text-sm font-bold text-orange-600">≈ {Number(shareResult.summary.commission).toFixed(2)} AZN</p>
              <p className="text-[10px] text-muted">referal komissiyası · {shareResult.summary.commissionItems} məhsul</p>
            </div>
          ) : shareResult.summary.proDiscount > 0 ? (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-emerald-600">İxtisas endirimi</p>
              <p className="text-sm font-bold text-emerald-600">−{Number(shareResult.summary.proDiscount).toFixed(2)} AZN</p>
              <p className="text-[10px] text-muted">{shareResult.summary.proDiscountProfession || "ixtisas"} — məhsul sizə gəlir</p>
            </div>
          ) : (
            <div className="rounded-xl bg-input-bg/60 border border-input-border px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-muted">Komissiya</p>
              <p className="text-sm font-bold">—</p>
              <p className="text-[10px] text-muted">{shareResult.summary.selfBuy ? "öz alışınızdan komissiya olmur" : "bu məhsullarda referal yoxdur"}</p>
            </div>
          )}
        </div>
      )}
      {shareResult?.referral && (
        <p className="text-[11px] text-orange-600">🤝 Alıcı tam qiymət ödəyir (sizin ixtisas endiriminiz ona keçmir); satış olsa komissiya sizə yazılacaq — çatdırılma və qaytarma müddətindən sonra.</p>
      )}
      <button onClick={() => { setShareLink(null); setShareResult(null); setShareGen((g) => g + 1); }} className="text-[11px] text-muted hover:text-foreground underline">Yeni link yarat</button>
    </div>
  ) : null;

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
      <h1 className="text-xl sm:text-2xl font-bold mb-6">{t("cart")}</h1>

      {placed && (
        <div className="mb-4 px-4 py-3 bg-green-500/10 border border-green-500/20 rounded-xl text-green-500 text-center font-medium">
          {t("orderPlaced")} ✓
        </div>
      )}

      {items.length === 0 && shareLink && <div className="surface p-3 sm:p-4 mb-4">{shareDoneBlock}</div>}

      {items.length === 0 ? (
        <div className="text-center py-20 surface">
          <svg className="w-16 h-16 text-muted-foreground/20 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272" /></svg>
          <p className="text-muted mb-4">{t("cartEmpty")}</p>
          <Link href="/elanlar" className="inline-block px-6 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-medium">{t("marketplace")}</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-6">
          <div className="lg:col-span-2 space-y-4">
            {/* Səbəti paylaş */}
            <div className="surface p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button type="button" onClick={() => setShareOpen((v) => !v)} className="flex items-center gap-2 text-left min-w-0">
                  <span className="text-sm font-medium">🔗 Paylaş — başqası ödəsin və ya paket göndər</span>
                  <span className="text-muted text-xs">{shareOpen ? "⌄" : "›"}</span>
                </button>
                {shareOpen && (
                  /* Tək paylaş ikonu — link yoxdursa əvvəlcə yaradır, sonra tətbiqdə/xaricdə seçimi açır */
                  <ShareButton key={shareGen} title={isBundleShare ? "Məhsul paketi" : "Səbətdəki məhsullar"} text={isBundleShare ? "Sizin üçün məhsul paketi — tradixai" : "Səbətimə bax — tradixai"}
                    path={shareLinkPath || undefined} beforeShare={shareLinkPath ? undefined : shareCart}
                    disabled={sharing || (!shareLinkPath && selItems.length === 0)} compact className="w-10 h-10 rounded-xl bg-input-bg border border-input-border flex items-center justify-center text-orange-500 hover:bg-orange-500/10 transition-colors" />
                )}
              </div>
              {!shareOpen && (
                <p className="text-[11px] text-muted mt-1">Linki göndərin — qarşı tərəf ödəsin, ya da məhsul paketi / resept göndərin.</p>
              )}
              {shareOpen && (
              <>
              {/* MƏHSUL KİMƏ GEDƏCƏK? — bütün fərq buradadır:
                  • Mənə / Dostuma  → çatdırılmanı İNDİ mən seçirəm, linki açan yalnız ödəyir
                                       (onun saytda hesabı olmasına ehtiyac yoxdur)
                  • Linki açana / Paket → linki açan məhsulları ÖZ səbətinə əlavə edib adi qaydada alır */}
              <p className="text-[11px] font-semibold mt-3 mb-1">Necə paylaşırsınız?</p>
              <div className="space-y-1">
                <button onClick={() => pickShareOption("SENDER", "ME", "CART")}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-[11px] transition-colors ${shareMode === "SENDER" && shareTo === "ME" ? "border-orange-500 bg-orange-500/10" : "border-input-border hover:bg-input-bg"}`}>
                  <span className="font-bold block">🙋 Mənə gəlsin</span>
                  <span className="text-muted">Çatdırılmanı və ünvanı mən seçirəm · linki açan yalnız kartla ödəyir (hesab lazım deyil)</span>
                </button>
                <button onClick={() => pickShareOption("SENDER", "FRIEND", "CART")}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-[11px] transition-colors ${shareMode === "SENDER" && shareTo === "FRIEND" ? "border-orange-500 bg-orange-500/10" : "border-input-border hover:bg-input-bg"}`}>
                  <span className="font-bold block">🎁 Seçdiyim dosta gəlsin</span>
                  <span className="text-muted">Çatdırılmanı mən seçirəm · dost qeydiyyatlı olmalıdır · linki açan yalnız ödəyir</span>
                </button>
                <button onClick={() => pickShareOption("RECIPIENT", "ME", "CART")}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-[11px] transition-colors ${shareMode === "RECIPIENT" && shareKind === "CART" ? "border-orange-500 bg-orange-500/10" : "border-input-border hover:bg-input-bg"}`}>
                  <span className="font-bold block">📬 Linki açan özü alsın</span>
                  <span className="text-muted">Linki açan məhsulları öz səbətinə əlavə edir və adi qaydada alır (öz ünvanı, çatdırılma, ödəniş)</span>
                </button>
                <button onClick={() => pickShareOption("RECIPIENT", "ME", "BUNDLE")}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-[11px] transition-colors ${isBundleShare ? "border-orange-500 bg-orange-500/10" : "border-input-border hover:bg-input-bg"}`}>
                  <span className="font-bold block">📋 Paket / resept göndər</span>
                  <span className="text-muted">Məhsulları seçin, istifadə qeydi yazın və şəxsə göndərin — o öz ünvanı ilə alacaq</span>
                </button>
              </div>

              {shareMode === "SENDER" ? (
                <div className="mt-2 space-y-2">
                  {shareTo === "FRIEND" && renderFriendPicker("Dostunuz saytda qeydiyyatlı olmalıdır — sifariş və bildiriş onun hesabına bağlanır.")}

                  {/* Çatdırılma — paylaşan seçir; ödəyən yalnız ödəyir */}
                  <p className="text-[11px] font-semibold">Çatdırılma:</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { k: "COURIER", label: "🚕 Yango kuryeri", off: anyPickupOnly, why: "yalnız götürmə" },
                      { k: "SELF", label: "🚚 Satıcı özü çatdırır", off: anyPickupOnly || !allSelfAllowed, why: anyPickupOnly ? "yalnız götürmə" : "satıcı təklif etmir" },
                      { k: "PICKUP", label: "🏪 Mağazadan götürmə", off: false, why: "" },
                    ] as const).map((o) => (
                      <button key={o.k} type="button" disabled={o.off} onClick={() => { setShareDelivery(o.k); setShareLink(null); setShareResult(null); setShareGen((g) => g + 1); }}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-medium text-left ${o.off ? "opacity-40 cursor-not-allowed border-input-border bg-input-bg" : shareDelivery === o.k ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-input-border bg-input-bg"}`}>
                        {o.label}
                        {o.off && <span className="block text-[10px] text-muted font-normal">{o.why}</span>}
                      </button>
                    ))}
                  </div>
                  {anyPickupOnly && <p className="text-[11px] text-orange-500">🏠 «{pickupOnlyTitle}» yalnız mağazadan götürmə ilə satılır.</p>}
                  <p className="text-[11px] text-muted">
                    Linki açan yalnız kartla ödəyəcək — heç nə seçmir.
                    {shareDelivery === "COURIER" && " Yango çatdırılma haqqı ödəniş zamanı məbləğə əlavə olunur."}
                  </p>

                  {/* Telefon hamısı üçün MƏCBURİDİR. Qeydiyyatlı nömrə varsa göstəririk, "Dəyiş" ilə başqa nömrə. */}
                  {user?.phone && !sharePhoneEdit ? (
                    <p className="text-[11px] text-muted">Əlaqə: <b className="text-foreground">{sharePhone || user.phone}</b>{" "}
                      <button type="button" onClick={() => { setSharePhone(sharePhone || user.phone || ""); setSharePhoneEdit(true); }} className="font-semibold text-orange-500">Dəyiş</button>
                    </p>
                  ) : (
                    <input value={sharePhone} onChange={(e) => setSharePhone(e.target.value)} placeholder="Əlaqə telefonu (məcburi)" inputMode="tel" className="w-full px-3 py-2 bg-input-bg border border-input-border rounded-lg text-xs" />
                  )}

                  {shareDelivery !== "PICKUP" && (
                    <>
                      <p className="text-[11px] text-muted">
                        {shareTo === "ME" ? "Çatdırılma ünvanınız:" : "Çatdırılma ünvanı:"}
                        {shareDelivery === "COURIER" && " (Yango üçün xəritədən konum seçin)"}
                      </p>
                      <LocationPicker city={shareLoc.city} address={shareLoc.address} latitude={shareLoc.latitude} longitude={shareLoc.longitude} onChange={(n: any) => setShareLoc(n)} height="200px" />
                      {shareDelivery === "COURIER" && shareLoc.latitude != null && shareLoc.longitude != null && <p className="text-[11px] text-green-500">✓ Konum seçildi</p>}
                    </>
                  )}
                </div>
              ) : isBundleShare ? (
                <div className="mt-2 space-y-2">
                  <p className="text-[11px] font-semibold">Kimə göndərirsiniz? <span className="text-muted font-normal">(istəyə bağlı — seçməsəniz linki özünüz göndərə bilərsiniz)</span></p>
                  {renderFriendPicker("Seçdiyiniz şəxsə söhbətdə link və bildiriş gedəcək.")}
                  <textarea value={shareNote} onChange={(e) => setShareNote(e.target.value)} maxLength={1000} rows={3}
                    placeholder="Ümumi qeyd (məs.: müalicə 10 gün davam etsin…)"
                    className="w-full px-3 py-2 bg-input-bg border border-input-border rounded-lg text-xs resize-none" />
                  {selItems.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold">Hər məhsul üçün istifadə qeydi:</p>
                      {selItems.map((it) => (
                        <div key={it.id}>
                          <p className="text-[11px] text-muted truncate">{it.listing?.title} · {it.quantity} ədəd</p>
                          <input value={shareNotes[it.id] || ""} maxLength={300}
                            onChange={(e) => { const v = e.target.value; setShareNotes((p) => ({ ...p, [it.id]: v })); }}
                            placeholder="məs.: gündə 2 dəfə, yeməkdən sonra"
                            className="w-full px-3 py-1.5 bg-input-bg border border-input-border rounded-lg text-xs" />
                        </div>
                      ))}
                    </div>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input type="checkbox" checked={shareRemove} onChange={(e) => setShareRemove(e.target.checked)} className="w-4 h-4 accent-orange-500" />
                    Göndərdikdən sonra bu məhsulları səbətimdən çıxar
                  </label>
                </div>
              ) : (
                <p className="text-[11px] text-muted mt-2">
                  Linki açan şəxs məhsulları <b>öz səbətinə əlavə edəcək</b> və adi qaydada — öz ünvanı, çatdırılma və ödəniş üsulu ilə — alacaq.
                  Bunun üçün saytda <b>daxil olmalıdır</b>.
                </p>
              )}

              {!shareLink && (
                <button onClick={() => { shareCart(); }} disabled={sharing || selItems.length === 0}
                  className="w-full mt-3 py-2.5 rounded-xl text-white text-sm font-semibold bg-gradient-to-r from-orange-500 to-orange-600 disabled:opacity-50">
                  {sharing ? "Hazırlanır…" : isBundleShare ? (friend ? `📋 ${friend.name}-ə göndər` : "📋 Paket linki yarat") : "🔗 Link yarat"}
                  {selItems.length > 0 && !sharing && <span className="font-normal opacity-80"> · {selItems.length} məhsul</span>}
                </button>
              )}
              {shareDoneBlock}
              <div className="mt-2 text-right">
                <Link href="/shared-links" className="text-[11px] font-semibold text-orange-500 hover:underline">Paylaşdığım linklər →</Link>
              </div>
              </>
              )}
            </div>

            {/* Hamısını seç / ləğv et */}
            {items.length > 0 && (
              <label className="surface px-3 py-2 flex items-center gap-2 cursor-pointer text-sm">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 accent-orange-500" />
                <span>Hamısını seç <span className="text-muted">({selItems.length}/{inStockItems.length})</span></span>
              </label>
            )}

            {/* Mağazaya görə qruplar — eyni mağaza birlikdə çatdırılır */}
            {(() => {
              // Qrup = satıcı (sifariş də satıcı üzrə bölünür). Başlıqda sahibin şəxsi
              // adı yox, mağazanın (obyekt / biznes) adı göstərilir.
              const groups = new Map<number, { name: string; owner: string; shops: string[]; items: any[] }>();
              for (const it of items) {
                const sid = it.listing.user?.id ?? it.listing.userId ?? 0;
                const owner = it.listing.user?.name || "";
                const shop = it.listing.businessObject?.name || it.listing.business?.name || "";
                const g = groups.get(sid) || { name: "", owner, shops: [] as string[], items: [] as any[] };
                if (shop && !g.shops.includes(shop)) g.shops.push(shop);
                g.name = g.shops.join(", ") || owner || "Satıcı";
                g.items.push(it); groups.set(sid, g);
              }
              const list = Array.from(groups.values());
              return list.map((g, gi) => {
                const live = g.items.filter((i) => !isOut(i));
                const sub = live.reduce((x, i) => x + (i.lineTotal != null ? Number(i.lineTotal) : (i.listing?.price || 0) * i.quantity), 0);
                const allOn = live.length > 0 && live.every((i) => selected.has(i.id));
                return (
                <div key={gi} className="surface overflow-hidden">
                  <div className="flex items-center gap-2.5 px-3 sm:px-4 py-2.5 border-b border-card-border bg-[color-mix(in_srgb,var(--brand-to)_7%,transparent)]">
                    <input type="checkbox" checked={allOn} disabled={live.length === 0} aria-label={`${g.name} — hamısını seç`}
                      onChange={() => setSelected((prev) => { const n = new Set(prev); for (const i of live) { if (allOn) n.delete(i.id); else n.add(i.id); } return n; })}
                      className="w-4 h-4 accent-orange-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-wider text-muted leading-none mb-1">Satıcı {list.length > 1 ? `${gi + 1}/${list.length}` : ""}</p>
                      <p className="text-sm font-bold truncate">🏪 {g.name}</p>
                      {g.owner && g.owner !== g.name && <p className="text-[11px] text-muted truncate">{g.owner}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold">{sub.toFixed(2)} AZN</p>
                      <p className="text-[11px] text-muted">{g.items.length} məhsul{g.items.length > 1 ? " · birlikdə çatdırılır" : ""}</p>
                    </div>
                  </div>
                  <div className="p-3 sm:p-4">
                  <div className="space-y-3">
                    {g.items.map((item) => {
                      const out = isOut(item);
                      return (
                      <div key={item.id} className={`flex gap-3 sm:gap-4 items-start transition-opacity ${out ? "opacity-55" : ""}`}>
                        <input type="checkbox" checked={selected.has(item.id)} disabled={out} onChange={() => toggleSel(item.id)} className="w-4 h-4 accent-orange-500 mt-1 shrink-0 disabled:cursor-not-allowed" />
                        <Link href={`/marketplace/${item.listing.id}`} aria-disabled={out} tabIndex={out ? -1 : undefined} className={`w-16 h-16 sm:w-20 sm:h-20 bg-input-bg rounded-xl shrink-0 flex items-center justify-center overflow-hidden ${out ? "pointer-events-none grayscale" : ""}`}>
                          {item.listing.images?.[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.listing.images[0].startsWith('http') ? item.listing.images[0] : `${imgUrl(item.listing.images[0])}`} alt={item.listing.title} loading="lazy" className="w-full h-full object-cover" />
                          ) : null}
                        </Link>
                        <div className="flex-1 min-w-0">
                          <Link href={`/marketplace/${item.listing.id}`} aria-disabled={out} tabIndex={out ? -1 : undefined} className={`font-medium text-sm block truncate ${out ? "pointer-events-none text-muted" : "hover:text-orange-500"}`}>{item.listing.title}</Link>
                          {/* Referal linkindən gələn məhsul — tövsiyə edənə komissiya gedir. */}
                          {item.referralCartId && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-lg bg-orange-500/10 text-orange-600 text-[11px] font-semibold" title="Bu məhsul referal linki ilə əlavə olunub">🤝 Referal ilə</span>
                          )}
                          {/* BİRGƏ ALIŞ — elanda açıqdırsa alış avtomatik pəncərəyə qoşulur. */}
                          {item.groupRefundLater && (
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-lg bg-orange-500/10 text-orange-600 text-[11px] font-bold">👥 Birgə alış</span>
                              {item.groupStartsNow ? (
                                <span className="text-[11px] text-muted">
                                  siz başladırsınız — {item.groupWindowDays || 3} günlük geri sayım
                                </span>
                              ) : (
                                <>
                                  {typeof item.groupTotalQty === "number" && (
                                    <span className="text-[11px] text-muted">pəncərədə {item.groupTotalQty + item.quantity} ədəd</span>
                                  )}
                                  {item.groupCode && (
                                    <a href={`/g/${item.groupCode}`} className="text-[11px] font-semibold text-orange-500 hover:underline">pəncərəni aç →</a>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                          {/* Paylaş — daha ucuz olsun: pəncərəyə nə qədər çox adam qoşulsa qiymət o qədər düşür. */}
                          {item.groupRefundLater && (
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap rounded-xl border border-orange-500/25 bg-orange-500/5 px-2.5 py-2">
                              <p className="text-[11px] flex-1 min-w-[150px]"><b className="text-orange-600">Paylaş — daha ucuz olsun</b><span className="block text-muted">Dostlar qoşulduqca qiymət düşür. Məcburi deyil.</span></p>
                              <ShareButton title={`Birgə alış: ${item.listing.title}`} text="Birlikdə alaq — daha ucuz olsun! tradixai" label="Paylaş"
                                path={item.groupCode ? `/g/${item.groupCode}` : `/marketplace/${item.listing.id}`} listingId={item.listing.id}
                                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 text-white text-xs font-semibold hover:bg-orange-600 transition-colors" />
                            </div>
                          )}
                          {item.groupRefundLater && (
                            <p className="mt-1 text-[11px] text-muted">
                              İndi tam qiymət ödənilir · pəncərə bitib {item.returnWindowDays || 14} günlük qaytarma
                              müddəti keçəndən sonra endirim fərqi kartınıza qaytarılır
                              {item.pricing?.discountPercent > 0 && <span className="text-green-600 font-semibold"> (gözlənilən: −{item.pricing.discountPercent}%)</span>}
                            </p>
                          )}
                          {!item.groupRefundLater && item.pricing?.discountPercent > 0 && (
                            <div className="mt-1.5 text-[11px] text-green-600 font-semibold">
                              📉 Çox alanda ucuz: −{item.pricing.discountPercent}%
                            </div>
                          )}
                          {/* İXTİSAS ENDİRİMİ — alıcının sənədlə təsdiqli ixtisasına görə mağazanın endirimi. */}
                          {item.proDiscount && (
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 border border-emerald-500/25 text-[11px] font-bold">🎓 İxtisas endirimi −{item.proDiscount.percent}%</span>
                              <span className="text-[11px] text-muted">{item.proDiscount.profession} · −{formatPrice(item.proDiscount.amount)} ₼</span>
                            </div>
                          )}
                          {/* QİYMƏT TƏKLİFİ — satıcı ilə razılaşdırılmış qiymət, say sabitdir. */}
                          {item.offer && (
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-lg bg-green-500/10 text-green-600 border border-green-500/25 text-[11px] font-bold">🤝 Razılaşdırılmış qiymət</span>
                              <span className="text-[11px] text-muted">
                                <s>{formatPrice(item.offer.listPrice)} ₼</s> → <b className="text-green-600">{formatPrice(item.offer.finalPrice)} ₼</b>/əd
                                {item.offer.acceptedUntil && item.offer.valid && <> · {fmtUntil(item.offer.acceptedUntil)} tarixinədək</>}
                              </span>
                            </div>
                          )}
                          {item.offer && !item.offer.valid && (
                            <div className="mt-1.5 inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-600 border border-red-500/20 text-[11px] font-semibold leading-snug">
                              <span>⏰</span>
                              <span>Razılaşdırılmış qiymətin müddəti bitib</span>
                            </div>
                          )}
                          {out ? (
                            /* Stokda yoxdur — kimsə əvvəl alıb. Klik yoxdur, seçilə bilməz; stok gələndə yenidən alınar. */
                            <div className="mt-1.5 inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-600 border border-red-500/20 text-[11px] font-semibold leading-snug">
                              <span>⚠️</span>
                              <span>Stokda yoxdur — biri sizdən əvvəl aldı. Stok bərpa olunanda yenidən ala biləcəksiniz.</span>
                            </div>
                          ) : (
                            item.offer ? (
                            <div className="flex items-center gap-2 mt-2" title="Sayı dəyişmək üçün yeni təklif göndərin">
                              <button disabled className="w-7 h-7 bg-input-bg border border-input-border rounded-lg text-sm opacity-40 cursor-not-allowed">−</button>
                              <span className="text-sm font-medium w-8 text-center">{item.quantity}</span>
                              <button disabled className="w-7 h-7 bg-input-bg border border-input-border rounded-lg text-sm opacity-40 cursor-not-allowed">+</button>
                              <span className="text-[11px] text-muted ml-1">🔒 say sabitdir</span>
                            </div>
                            ) : (
                            <div className="flex items-center gap-2 mt-2">
                              <button onClick={() => updateQty(item.id, item.quantity - 1)} disabled={item.quantity <= 1} className="w-7 h-7 shrink-0 bg-input-bg border border-input-border rounded-lg hover:opacity-80 text-sm disabled:opacity-40 disabled:cursor-not-allowed">−</button>
                              <QtyInput value={item.quantity} max={typeof item.listing?.stock === "number" ? item.listing.stock : null}
                                onCommit={(q) => updateQty(item.id, q)} onOver={(m) => toast(`Bu məhsuldan maksimum ${m} ədəd var`, "error")} />
                              <button onClick={() => updateQty(item.id, item.quantity + 1)} disabled={typeof item.listing?.stock === "number" && item.quantity >= item.listing.stock} title={typeof item.listing?.stock === "number" && item.quantity >= item.listing.stock ? `Maksimum ${item.listing.stock} ədəd` : ""} className="w-7 h-7 shrink-0 bg-input-bg border border-input-border rounded-lg hover:opacity-80 text-sm disabled:opacity-40 disabled:cursor-not-allowed">+</button>
                              {typeof item.listing?.stock === "number" && <span className="text-[11px] text-muted ml-1 whitespace-nowrap">stok: {item.listing.stock}</span>}
                            </div>
                            )
                          )}
                        </div>
                        <div className="text-right flex flex-col justify-between items-end">
                          <div className="text-right">
                            <p className={`font-bold text-sm ${out ? "text-muted line-through" : "text-orange-500"}`}>{Number(item.lineTotal ?? item.listing.price * item.quantity).toFixed(2)} AZN</p>
                            {!item.offer && !item.groupRefundLater && item.unitPrice != null && item.unitPrice < item.listing.price && (
                              <p className="text-[11px] text-muted"><s>{item.listing.price} AZN</s> → <b>{item.unitPrice} AZN</b>/əd</p>
                            )}
                          </div>
                          <button onClick={() => removeItem(item.id)} className="flex items-center gap-1 text-red-500 text-xs hover:text-red-400 mt-1">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            {t("remove")}
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                  </div>
                </div>
                );
              });
            })()}
          </div>

          <div className="lg:col-span-1">
            <div className="surface p-5 sticky top-20 space-y-3">
              <h3 className="font-semibold">{t("cartTotal")}</h3>

              <div className="flex justify-between text-sm">
                <span className="text-muted">{selItems.length} {t("items")}</span>
                <span>{selTotal.toFixed(2)} AZN</span>
              </div>

              {promoDiscount > 0 && (
                <div className="flex justify-between text-sm text-green-500">
                  <span>{t("promoDiscount")}</span>
                  <span>−{promoDiscount.toFixed(2)} AZN</span>
                </div>
              )}

              {pointsDiscount > 0 && (
                <div className="flex justify-between text-sm text-blue-500">
                  <span>{t("pointsDiscount")} ({usePoints} pt)</span>
                  <span>−{pointsDiscount.toFixed(2)} AZN</span>
                </div>
              )}
              {/* Çatdırılma haqqı — həmişə görünür: götürmə=Pulsuz, Yango=+haqq (məhsulun üstünə gəlir) */}
              {deliveryType === "PICKUP" ? (
                <div className="flex justify-between text-sm">
                  <span className="text-muted">🏪 Özü götürmə</span>
                  <span className="text-green-600 font-medium">Pulsuz</span>
                </div>
              ) : deliveryMethod === "SELF" ? (
                <div className="flex justify-between text-sm">
                  <span className="text-muted">🚚 Satıcı çatdırır</span>
                  <span className="text-muted">satıcı ilə razılaşın</span>
                </div>
              ) : quoting ? (
                <div className="flex justify-between text-sm text-muted">
                  <span>🛵 Yango çatdırılma</span>
                  <span className="animate-pulse">hesablanır…</span>
                </div>
              ) : deliveryFee > 0 ? (
                <div className="flex justify-between text-sm text-muted">
                  <span>{yangoPick ? YANGO_KIND[yangoPick.key].icon : "🛵"} Yango · {yangoPick ? YANGO_KIND[yangoPick.key].label.toLowerCase() : "çatdırılma"}</span>
                  <span className="font-medium text-foreground">+{deliveryFee.toFixed(2)} AZN</span>
                </div>
              ) : (lat == null || lng == null) ? (
                <div className="flex justify-between text-sm text-amber-600">
                  <span>🛵 Yango çatdırılma</span>
                  <span>çatdırılma ünvanını seçin</span>
                </div>
              ) : (
                <div className="text-sm text-red-500">
                  <div className="flex justify-between">
                    <span>🛵 Yango çatdırılma</span>
                    <span>çatdıra bilmir</span>
                  </div>
                  {yangoMsg && <p className="text-[11px] text-red-500/80 mt-0.5">Səbəb: {yangoMsg}</p>}
                  <p className="text-[11px] text-muted mt-0.5">Alternativ: satıcı çatdırması və ya özü götürmə seçin.</p>
                </div>
              )}

              <div className="flex justify-between pt-3 border-t border-card-border">
                <span className="font-semibold">{t("cartTotal")}</span>
                <span className="text-xl font-bold text-orange-500">{finalTotal.toFixed(2)} AZN</span>
              </div>

              {!showCheckout ? (
                <button onClick={() => setShowCheckout(true)} disabled={selItems.length === 0}
                  className="w-full py-3 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-semibold disabled:opacity-50">
                  {selItems.length === 0 ? "Məhsul seçin" : `${t("checkout")} (${selItems.length})`}
                </button>
              ) : (
                <div className="space-y-3 pt-2">
                  {/* Delivery Type */}
                  <div>
                    <label className="block text-xs text-muted mb-1">{t("deliveryType")}</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button disabled={anyPickupOnly} onClick={() => setDeliveryType("DELIVERY")} className={`py-2 rounded-lg text-xs font-medium ${deliveryType === "DELIVERY" ? 'bg-orange-500 text-white' : 'bg-input-bg border border-input-border'} ${anyPickupOnly ? 'opacity-40 cursor-not-allowed' : ''}`}>
                        🚚 {t("delivery")}
                      </button>
                      <button onClick={() => setDeliveryType("PICKUP")} className={`py-2 rounded-lg text-xs font-medium ${deliveryType === "PICKUP" ? 'bg-orange-500 text-white' : 'bg-input-bg border border-input-border'}`}>
                        🏪 {t("pickup")}
                      </button>
                    </div>
                    {anyPickupOnly && (
                      <p className="text-[11px] text-orange-500 mt-1.5">🏠 «{pickupOnlyTitle}» yalnız götürmə ilə satılır — çatdırılma mümkün deyil, alıcı özü götürməlidir.</p>
                    )}
                  </div>

                  {/* Saved Addresses */}
                  {deliveryType === "DELIVERY" && savedAddresses.length > 0 && (
                    <div>
                      <label className="block text-xs text-muted mb-1">{t("savedAddresses")}</label>
                      <select value={selectedAddressId || ""} onChange={e => selectAddress(Number(e.target.value))} className={inputCls}>
                        <option value="">— {t("newAddress")} —</option>
                        {savedAddresses.map(a => <option key={a.id} value={a.id}>{a.label}: {a.address}</option>)}
                      </select>
                    </div>
                  )}

                  {deliveryType === "DELIVERY" && (
                    <div>
                      {/* Ünvan yalnız bir dəfə — LocationPicker özü küçə ünvanı + şəhər
                          sahələrini göstərir (əvvəl üstdə ayrıca ünvan input-u da vardı,
                          eyni `address` state-inə bağlı olub təkrarlanırdı → silindi). */}
                      <label className="block text-xs text-muted mb-1">{t("deliveryAddress")}</label>
                      <div>
                        <p className="text-[11px] text-muted mb-1">📍 Çatdırılma konumunu seçin (Yango kuryeri üçün vacibdir):</p>
                        <LocationPicker
                          city={city}
                          address={address}
                          latitude={lat}
                          longitude={lng}
                          onChange={(n: any) => { setCity(n.city || city); if (n.address) setAddress(n.address); setLat(n.latitude); setLng(n.longitude); setSelectedAddressId(null); }}
                          height="220px"
                        />
                        {lat != null && lng != null && <p className="text-[11px] text-green-500 mt-1">✓ Konum seçildi</p>}
                      </div>

                      {/* Çatdırılma metodu seçimi */}
                      <div className="mt-3">
                        <label className="block text-xs text-muted mb-1">Çatdırılma üsulu {cartWeight > 0 && <span className="text-muted">· {cartWeight.toFixed(1)} kq</span>}</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" disabled={yangoBlocked} onClick={() => !yangoBlocked && setDeliveryMethod("COURIER")}
                            className={`py-2 px-2 rounded-lg text-xs font-medium border ${yangoBlocked ? "opacity-40 cursor-not-allowed border-input-border bg-input-bg" : deliveryMethod === "COURIER" ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-input-border bg-input-bg"}`}>
                            🛵 Yango kuryer{yangoBlocked ? (
                              <span className="block text-[10px] text-red-500">{YANGO_MAX_KG} kq-dan ağır</span>
                            ) : deliveryMethod === "COURIER" && (
                              /* Etiket ƏSL vəziyyəti göstərməlidir. Əvvəl qiymət
                                 alınmayan HƏR halda "konum seçin" yazırdı — konum
                                 onsuz da seçilmiş olsa belə. İstifadəçi nə etməli
                                 olduğunu anlamırdı. İndi hər hal ayrıdır. */
                              quoting ? <span className="block text-[10px] text-muted">hesablanır…</span>
                              : yangoFee != null ? <span className="block text-[10px] text-muted">{yangoOptions.length > 1 ? `${yangoOptions[0].fee.toFixed(2)} AZN-dən` : `${yangoFee.toFixed(2)} AZN`}</span>
                              : (lat == null || lng == null) ? <span className="block text-[10px] text-muted">əvvəlcə konumu seçin</span>
                              : <span className="block text-[10px] text-red-500">bu ünvana çatdıra bilmir</span>
                            )}
                          </button>
                          {allSelfAllowed && (
                            <button type="button" onClick={() => setDeliveryMethod("SELF")}
                              className={`py-2 px-2 rounded-lg text-xs font-medium border ${deliveryMethod === "SELF" ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-input-border bg-input-bg"}`}>
                              🚗 Satıcı özü<span className="block text-[10px] text-muted">satıcı çatdırır</span>
                            </button>
                          )}
                        </div>
                        {yangoBlocked && (
                          <p className="text-[11px] text-red-500 mt-1.5">
                            ⚖️ Sifariş {YANGO_MAX_KG} kq-dan ağırdır — Yango mümkün deyil. {allSelfAllowed ? "Satıcı çatdırması seçildi." : "Yuxarıdan “🏪 Götürmə”ni seçin (satıcı bu məhsulda özü çatdırma təklif etmir)."}
                          </p>
                        )}
                        {/* Yango NÖVÜ — alıcı özü seçir. Yalnız bu çəkiyə uyğun və Yango-nun
                            qiymət verdiyi növlər gəlir (ucuzdan bahaya); defolt — ən ucuzu. */}
                        {!yangoBlocked && deliveryMethod === "COURIER" && !quoting && yangoOptions.length > 0 && (
                          <div className="mt-2" role="radiogroup" aria-label="Yango çatdırılma növü">
                            <label className="block text-xs text-muted mb-1">Yango çatdırılma növü</label>
                            <div className="space-y-1.5">
                              {yangoOptions.map((o, idx) => {
                                const k = YANGO_KIND[o.key];
                                const on = yangoPick?.key === o.key;
                                return (
                                  <button key={o.key} type="button" role="radio" aria-checked={on} onClick={() => setYangoClass(o.key)}
                                    className={`w-full flex items-center gap-2 py-2 px-2.5 rounded-lg text-left border ${on ? "border-orange-500 bg-orange-500/10" : "border-input-border bg-input-bg"}`}>
                                    <span className="text-base leading-none shrink-0">{k.icon}</span>
                                    <span className="flex-1 min-w-0">
                                      <span className={`block text-xs font-medium ${on ? "text-orange-500" : ""}`}>
                                        {k.label}{o.key === "cargo" && o.cargoType ? ` (${CARGO_SIZE[o.cargoType] || o.cargoType})` : ""}
                                        {idx === 0 && yangoOptions.length > 1 && <span className="ml-1.5 text-[10px] font-normal text-green-600">ən ucuz</span>}
                                      </span>
                                      <span className="block text-[10px] text-muted">{k.hint}{o.eta != null ? ` · yol ~${o.eta} dəq` : ""}</span>
                                    </span>
                                    <span className="text-xs font-semibold shrink-0">{o.fee.toFixed(2)} AZN</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {/* Yango qiymət verə bilmirsə SƏBƏBİ elə burada — istifadəçinin
                            baxdığı yerdə — yazılır. Səbəb aşağıdakı yekun bölməsində də
                            görünürdü, amma orada gözdən qaçırdı. */}
                        {!yangoBlocked && deliveryMethod === "COURIER" && !quoting && yangoFee == null && lat != null && lng != null && (
                          <p className="text-[11px] text-red-500 mt-1.5">
                            🛵 Yango bu ünvana çatdıra bilmir{yangoMsg ? ` — ${yangoMsg}` : ""}.
                            <span className="text-muted"> Satıcı çatdırması və ya “🏪 Götürmə” seçin.</span>
                          </p>
                        )}
                        {/* Satıcının öz çatdırma qeydi/qiyməti */}
                        {deliveryMethod === "SELF" && (() => {
                          const notes = Array.from(new Map(selItems.filter((i) => i.listing?.selfDeliveryNote).map((i) => [`${i.listing.user?.id}|${i.listing.selfDeliveryNote}`, { seller: i.listing.user?.name, note: i.listing.selfDeliveryNote }])).values());
                          if (!notes.length) return null;
                          return (
                            <div className="mt-2 space-y-1">
                              {notes.map((n: any, i: number) => (
                                <div key={i} className="px-3 py-2 rounded-lg bg-orange-500/5 border border-orange-500/20 text-[11px]">
                                  🚗 <b>{n.seller}</b> çatdırma qeydi: <span className="text-muted">{n.note}</span>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  {/* ƏLAQƏ TELEFONU.
                      Qeydiyyatlı istifadəçinin nömrəsi onsuz da bizdədir (üzvlük
                      nömrəsi) — yenidən yazdırmırıq, sadəcə göstəririk.
                      Başqa nömrə lazımdırsa "Dəyiş" ilə açılır.
                      Nömrəsi olmayan hallarda sahə birbaşa göstərilir. */}
                  <div>
                    <label className="block text-xs text-muted mb-1">{t("phone")}</label>
                    {user?.phone && !phoneEdit ? (
                      <div className="flex items-center gap-2 px-3 py-2 bg-input-bg border border-input-border rounded-xl">
                        <span className="text-sm font-medium flex-1 truncate">{phone || user.phone}</span>
                        <button type="button" onClick={() => setPhoneEdit(true)}
                          className="text-[11px] font-semibold text-[var(--brand-to)] shrink-0">Dəyiş</button>
                      </div>
                    ) : (
                      <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} autoFocus={phoneEdit} />
                    )}
                  </div>

                  {/* Biznes adına alış — yalnız canBuy səlahiyyətli işçilərə görünür */}
                  {buyOptions.length > 0 && (
                    <div>
                      <label className="block text-xs text-muted mb-1">🏢 Kimin adına alırsınız?</label>
                      <select value={buyerObjectId} onChange={(e) => setBuyerObjectId(e.target.value)} className={inputCls}>
                        <option value="">Şəxsi alış (özüm üçün)</option>
                        {buyOptions.map((o) => <option key={o.id} value={o.id}>Biznes üçün: {o.label}</option>)}
                      </select>
                      {buyerObjectId && <p className="text-[11px] text-muted mt-1">Bu sifariş seçilmiş obyektin adına qeyd olunacaq.</p>}
                    </div>
                  )}

                  {/* Scheduled */}
                  <div>
                    <label className="block text-xs text-muted mb-1">{t("scheduledDelivery")}</label>
                    <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} className={inputCls} min={new Date().toISOString().slice(0,16)} />
                  </div>

                  {/* Payment */}
                  <div>
                    <label className="block text-xs text-muted mb-1">{t("paymentMethod")}</label>
                    <div className="grid grid-cols-3 gap-2">
                      <button onClick={() => { setPaymentTouched(true); setPaymentMethod("CASH"); }} className={`py-2 rounded-lg text-xs ${paymentMethod === "CASH" ? 'bg-orange-500 text-white' : 'bg-input-bg border border-input-border'}`}>💵 {t("cash")}</button>
                      <button onClick={() => { if (cardAllowed) { setPaymentTouched(true); setPaymentMethod("CARD"); } }} disabled={!cardAllowed} title={cardAllowed ? "" : (t("cardOnlyBusiness") || "Yalnız biznes məhsulları kartla")} className={`py-2 rounded-lg text-xs ${paymentMethod === "CARD" ? 'bg-orange-500 text-white' : 'bg-input-bg border border-input-border'} ${!cardAllowed ? 'opacity-40 cursor-not-allowed' : ''}`}>💳 {t("card")}</button>
                      <button onClick={() => { setPaymentTouched(true); setPaymentMethod("WALLET"); }} className={`py-2 rounded-lg text-xs ${paymentMethod === "WALLET" ? 'bg-orange-500 text-white' : 'bg-input-bg border border-input-border'}`}>👝 {t("wallet")}</button>
                    </div>
                    {!cardAllowed
                      ? <p className="text-[11px] text-muted mt-1.5">{t("cardOnlyBusinessHint") || "Bu məhsullar fərdi satıcılara aiddir — yalnız nağd/əldən. Kart yalnız biznes məhsullarında işləyir."}</p>
                      : paymentMethod === "CARD" && <p className="text-[11px] text-muted mt-1.5">💳 Kartla ödəniş — təsdiqdən sonra bankın təhlükəsiz ödəniş səhifəsi açılacaq.</p>}

                    {/* Hissəli alış — yalnız kartla və biznes məhsullarında */}
                    {/* Saxlanmış kartlar — kart məlumatını hər dəfə yazmağa ehtiyac yoxdur.
                        Seçilirsə ödəniş bank səhifəsinə keçmədən dərhal icra olunur. */}
                    {paymentMethod === "CARD" && savedCards.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <p className="text-xs text-muted">Kartla ödə</p>
                        {savedCards.map((c) => (
                          <label key={c.id} className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-input-border cursor-pointer hover:bg-input-bg/50">
                            <input type="radio" name="paycard" checked={savedCardId === c.id}
                              onChange={() => setSavedCardId(c.id)} className="accent-orange-500" />
                            <span className="text-sm font-semibold">{c.brand || "Kart"} ···· {(c.maskedPan || "").slice(-4)}</span>
                            <span className="text-[11px] text-muted">{c.expiry ? `${c.expiry.slice(0, 2)}/${c.expiry.slice(2)}` : ""}</span>
                            {c.isDefault && <span className="ml-auto text-[10px] font-bold text-[var(--brand-to)]">əsas</span>}
                            <button type="button" title="Kartı sil"
                              onClick={(e) => { e.preventDefault(); removeCard(c.id); }}
                              className={`${c.isDefault ? "" : "ml-auto"} w-7 h-7 rounded-lg text-muted hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center shrink-0`}>
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-.9 13a2 2 0 0 1-2 1.9H7.9a2 2 0 0 1-2-1.9L5 6" /></svg>
                            </button>
                          </label>
                        ))}
                        <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-input-border cursor-pointer hover:bg-input-bg/50">
                          <input type="radio" name="paycard" checked={savedCardId == null}
                            onChange={() => setSavedCardId(null)} className="accent-orange-500" />
                          <span className="text-sm">Yeni kartla ödə</span>
                        </label>
                      </div>
                    )}


                    {/* Taksit — səbətdəki BÜTÜN məhsullar icazə verirsə.
                        Ay variantları ən dar məhdudiyyətə görə kəsilir: bir
                        məhsulda satıcı «ən çox 6 ay» qoyubsa 9/12/18 çıxmır. */}
                    {paymentMethod === "CARD" && installmentAllowed(selTotal, cardAllowed, instCfg?.minAmount) && installMonthOptions.length > 0 && (
                      <div className="mt-3">
                        <label className="flex items-center gap-2 mb-2 cursor-pointer">
                          <input type="checkbox" checked={installMonths != null}
                            onChange={(e) => setInstallMonths(e.target.checked ? (installMonthOptions.includes(6) ? 6 : installMonthOptions[0]) : null)}
                            className="w-4 h-4 accent-orange-500" />
                          <span className="text-xs font-semibold">Hissəli (taksitlə) almaq istəyirəm</span>
                        </label>
                        {installMonths != null && (
                          <>
                            <InstallmentCalculator amount={selTotal} value={installMonths} onChange={setInstallMonths} months={installMonthOptions} compact />
                            {instFeePct > 0 && (
                              <p className="text-[11px] text-amber-600 mt-1.5">Taksit komissiyası: +{instFeePct}% ({(selTotal * instFeePct / 100).toFixed(2)} AZN) ödəniləcək məbləğə əlavə olunur.</p>
                            )}
                            {savedCards.length > 0 && <p className="text-[11px] text-muted mt-1">Taksitlə ödənişdə kart bankın səhifəsində seçilir.</p>}
                            {instCfg?.monthsChosenOnBankPage && <p className="text-[11px] text-muted mt-1">«Sifarişi tamamla»dan sonra açılan ödəniş səhifəsində «Taksitlə ödəniş» bölməsini seçin.</p>}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Promo Code */}
                  <div>
                    <label className="block text-xs text-muted mb-1">{t("promoCode")}</label>
                    <div className="flex gap-2">
                      <input value={promoCode} onChange={e => { setPromoCode(e.target.value); setPromoValidated(false); setPromoDiscount(0); }} placeholder="YANGO" className={inputCls + " flex-1"} />
                      <button onClick={validatePromo} disabled={!promoCode.trim() || promoValidated} className="px-3 py-2 bg-input-bg border border-input-border rounded-lg text-xs">
                        {promoValidated ? "✓" : t("apply")}
                      </button>
                    </div>
                    {promoError && <p className="text-red-500 text-xs mt-1">{promoError}</p>}
                  </div>

                  {/* Loyalty Points */}
                  {userPoints > 0 && (
                    <div>
                      <label className="block text-xs text-muted mb-1">
                        {t("useLoyaltyPoints")} ({userPoints} pt)
                      </label>
                      <input type="number" min={0} max={userPoints} value={usePoints} onChange={e => setUsePoints(Math.min(Math.max(0, Number(e.target.value)), userPoints))} className={inputCls} />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-muted mb-1">{t("orderNote")}</label>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={inputCls + " resize-none"} />
                  </div>

                  {/* Qaydaların qəbulu — qeydiyyatda keçilibsə burada məcburidir.
                      Server də yoxlayır (451 CONSENT_REQUIRED), yəni bu qutunu
                      keçmək sifariş verməyə imkan vermir. */}
                  <ConsentBox mode="hard" onChange={setRulesAccepted} />

                  {/* Ödəniş şərtlərinin qəbulu — bank tələbi */}
                  <label className="flex items-start gap-2.5 px-1 cursor-pointer">
                    <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="w-4 h-4 mt-0.5 accent-orange-500 shrink-0" />
                    <span className="text-xs text-muted leading-relaxed">
                      {tl.accept} (
                      <Link href="/terms" target="_blank" className="text-orange-500 hover:underline">{tl.terms}</Link>
                      {" · "}
                      <Link href="/cancellation" target="_blank" className="text-orange-500 hover:underline">{tl.cancel}</Link>
                      {" · "}
                      <Link href="/privacy" target="_blank" className="text-orange-500 hover:underline">{tl.privacy}</Link>
                      )
                    </span>
                  </label>

                  <button onClick={checkout} disabled={placing || !acceptedTerms || !rulesAccepted} className="w-full py-3 bg-gradient-to-r from-green-500 to-emerald-600 rounded-xl text-white text-sm font-semibold disabled:opacity-50">
                    {placing ? "..." : `${t("confirmOrder")} • ${finalTotal.toFixed(2)} AZN`}
                  </button>
                  <button onClick={() => setShowCheckout(false)} className="w-full py-2 text-muted text-xs">{t("adminCancel")}</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kart ödənişi — bankın səhifəsi saytda iframe modal içində */}
      {payUrl && (
        <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-card w-full max-w-md h-[640px] max-h-[92vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-card-border shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-base">🔒</span>
                <span className="font-semibold text-sm">{t("securePayment") || "Təhlükəsiz ödəniş"}</span>
              </div>
              <button onClick={() => setPayUrl(null)} className="w-8 h-8 rounded-full hover:bg-input-bg flex items-center justify-center" aria-label="close">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <iframe src={payUrl} title="payment" className="flex-1 w-full border-0 bg-white" />
            <div className="px-4 py-2 border-t border-card-border text-center shrink-0">
              <p className="text-[11px] text-muted">
                {t("paymentNotOpening") || "Forma açılmırsa"}{" "}
                <a href={payUrl} className="text-orange-500 font-medium hover:underline">{t("openFullPage") || "tam səhifədə açın"}</a>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
