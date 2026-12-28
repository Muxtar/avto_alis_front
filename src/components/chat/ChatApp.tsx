"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import AIChat from "./AIChat";
import StatusPanel from "./StatusPanel";
import ProfilePanel from "./ProfilePanel";
import NotificationBell from "@/components/NotificationBell";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import { getSocket } from "@/lib/callSocket";
import ContactsPanel from "@/components/ContactsPanel";
import { type InviteTarget, inviteKey, inviteBody, inviteToMsg, PLATFORM_LABEL } from "@/lib/invites";
import OfferModal, { type OfferTarget } from "@/components/OfferModal";
import OfferBar from "@/components/OfferBar";
import ChatPeopleSearch from "@/components/ChatPeopleSearch";
import Avatar from "@/components/Avatar";
import { useCall } from "@/lib/CallContext";
import { Ico } from "@/components/ChatIcons";
import { listingInstallmentAllowed, useInstallmentConfig } from "@/lib/installment";

import { loginUrl } from "@/lib/authNav";
const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const CHAT_EMOJIS = ["😀","😁","😂","🤣","😊","😍","😘","😎","🤩","🥳","😉","🙂","😇","🤗","🤔","😴","😭","😡","😱","😳","🥰","😜","🤪","😏","🙄","😤","😢","😅","😬","🤯","🤒","🤕","👍","👎","👌","🙏","👏","🙌","💪","🤝","👋","✌️","🤟","🫶","❤️","🧡","💛","💚","💙","💜","🖤","🔥","✨","🎉","🎊","💯","⭐","🌟","💥","💐","🌹","☀️","🌙","⚡","☕","🍰","🍕","🎁","💰","✅","❌","❗","❓","💬","📍","🚗","⚽"];
const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const onlyDigits = (s?: string) => (s || "").replace(/\D/g, "");
// Söhbət sətrindəki tarix — bugünkü mesajda saat, əks halda qısa tarix.
const rowDate = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("az-AZ", { day: "numeric", month: "short" });
};

// ── SÖHBƏT SEQMENTİ ────────────────────────────────────────────────────────
// Mesaj ya şəxsi profil üzərindən, ya da məhsul/biznes obyekti üzərindən gəlir.
// Serverdəki ayrımın eynisi (backend: segOf) — real-time gələn mesajı açıq
// söhbətə əlavə etməzdən əvvəl seqmenti burada da yoxlamalıyıq, yoxsa "iş"
// mesajı açıq "şəxsi" söhbətə düşərdi.
const CONSULT_STATUS: Record<string, string> = { REQUESTED: "təsdiq gözlənilir", ACCEPTED: "ödəniş gözlənilir", PAID: "ödənilib", ACTIVE: "aktiv", PAUSED: "dayandırılıb", ENDED: "bitib", REJECTED: "rədd edilib", PENDING_VOEN: "VÖEN gözlənilir", OFFERED: "🔒 təklif — cavab gözlənilir", COUNTERED: "💬 qarşı təklif", EXPIRED: "müddət bitdi, pul qaytarıldı", CANCELLED: "ləğv edildi" };
// PAID — «Rəy» konsultasiyası ilə yaranan ödənişli yazışma (öz sətrində).
type Seg = "PERSONAL" | "BUSINESS" | "PAID";
const segOfMsg = (m: any): Seg => (m?.consultationId ? "PAID" : m?.isBusiness || m?.businessObjectId || m?.listingId ? "BUSINESS" : "PERSONAL");
// Mətndəki linkləri klikləyilə bilən et — paylaşılan məhsul/profil linkləri açılsın.
function linkify(text: string): React.ReactNode {
  if (!text) return text;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return text.split(/(https?:\/\/[^\s]+)/g).map((p, i) => {
    if (!/^https?:\/\//.test(p)) return <span key={i}>{p}</span>;
    const internal = origin && p.startsWith(origin);
    return <a key={i} href={p} onClick={(e) => e.stopPropagation()} {...(internal ? {} : { target: "_blank", rel: "noreferrer" })} className="underline break-all font-medium">{p}</a>;
  });
}

// Modalları birbaşa <body>-yə render et — mobil tam-ekran chat overlay-inin (fixed, z-70)
// altında qalmasınlar. Bu, stacking-context problemini birdəfəlik həll edir.
function Portal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

// Brauzerin dəstəklədiyi ilk yazma formatını seç (Safari/iOS webm dəstəkləmir → mp4).
// Yanlış formatda yazma səs/video göndərməni sındırır.
const AUDIO_MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg;codecs=opus", "audio/ogg"];
const VIDEO_MIME_CANDIDATES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
function extForMime(m: string): string {
  if (/mp4/i.test(m)) return /audio/i.test(m) ? "m4a" : "mp4";
  if (/mpeg/i.test(m)) return "mp3";
  if (/ogg/i.test(m)) return "ogg";
  if (/wav/i.test(m)) return "wav";
  return "webm";
}
function pickRecorderMime(candidates: string[]): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const c of candidates) {
    try { if (MediaRecorder.isTypeSupported(c)) return c; } catch { /* keç */ }
  }
  return ""; // brauzer default seçsin
}

// Sosial profil üzərindən yazılmış (hələ çatdırılmamış) söhbət — «Instagram (gözlənilir)».
// Şəxs qeydiyyatdan keçib həmin hesabı təsdiqləyəndə söhbət adi söhbətə çevrilir.
const SOCIAL_CHIP: Record<string, string> = {
  instagram: "bg-gradient-to-r from-fuchsia-500 to-orange-400 text-white",
  facebook: "bg-blue-600 text-white",
  linkedin: "bg-sky-700 text-white",
  twitter: "bg-neutral-900 text-white", x: "bg-neutral-900 text-white",
  tiktok: "bg-neutral-900 text-white", youtube: "bg-red-600 text-white", telegram: "bg-sky-500 text-white",
};
function PendingSocialChip({ platform }: { platform: string }) {
  const p = platform.toLowerCase();
  return (
    <span className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9.5px] font-bold whitespace-nowrap ${SOCIAL_CHIP[p] || "bg-input-bg text-muted"}`}
      title="Hələ platformada deyil — şəxs qeydiyyatdan keçib bu hesabı təsdiqləyəndə mesajlar çatacaq">
      {PLATFORM_LABEL[p] || platform} (gözlənilir)
    </span>
  );
}

/**
 * ÇAT — saytın əsası (WhatsApp düzəni). Geniş ekranda qabıqda (SiteChrome) DAİMİ durur:
 *   · side = false → tam çat: solda siyahı, sağda seçilmiş söhbət;
 *   · side = true  → yalnız EYNİ siyahı (Sorğu / Bazar pəncərəsi sağda açıq olanda).
 * Komponent səhifələr arasında sökülmür, ona görə siyahı, axtarış və açıq söhbət dəyişmir.
 */
function ArchiveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
    </svg>
  );
}

export default function ChatApp({ side = false }: { side?: boolean }) {
  const search = useSearchParams();
  const chatParam = search.get("chat");
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user, token, isLoggedIn, authLoading } = useAuth();
  const instCfg = useInstallmentConfig();
  const router = useRouter();
  const [directConvs, setDirectConvs] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  // AI köməkçi siyahıda adi söhbət kimi durur; seçiləndə sağda AI söhbəti açılır.
  const [aiOpen, setAiOpen] = useState(false);
  const [active, setActive] = useState<any>(null); // { type:'direct'|'group', id, name, phone?, partnerType?, memberCount? }
  const [messages, setMessages] = useState<any[]>([]);
  const [newMsg, setNewMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sideTab, setSideTab] = useState<"chats" | "contacts" | "calls" | "status">("chats");
  const [profileId, setProfileId] = useState<number | null>(null);   // sağda açıq profil paneli
  const [contactAdd, setContactAdd] = useState(false);   // «Yeni kontakt» forması (Kontaktlar bölməsi)
  // ARXİV — söhbəti yalnız özündə əsas siyahıdan gizlədir (serverdə saxlanır, cihazlar arasında eynidir).
  const [archived, setArchived] = useState<Set<string>>(new Set());
  const [showArchived, setShowArchived] = useState(false);
  // Sətirdəki ox → kiçik menyu (arxiv / qrupdan çıx / sil). Siyahı scroll olduğuna görə ekrana görə yerləşir.
  const [rowMenu, setRowMenu] = useState<{ chat: any; x: number; y: number } | null>(null);
  const [statusUnseen, setStatusUnseen] = useState(0);   // baxılmamış statusu olan şəxslərin sayı
  // ── ZƏNGLƏR sekməsi (WhatsApp üslubu): 1:1 zəng tarixçəsi.
  const [calls, setCalls] = useState<any[]>([]);
  const [missedCalls, setMissedCalls] = useState(0);
  const [callFilter, setCallFilter] = useState<"all" | "missed">("all");
  const [callsLoading, setCallsLoading] = useState(false);
  const fetchCallsRef = useRef<() => void>(() => {});
  // ── ÇOXLU SEÇİM: bir, bir neçə və ya bütün mesajları silmək üçün.
  const [selMode, setSelMode] = useState(false);
  const [selIds, setSelIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Axtarış üçün kontakt siyahısı (id + ad + avatar).
  const [contactPeople, setContactPeople] = useState<{ id: number; name: string; avatar?: string | null; sub?: string }[]>([]);
  // Söhbət siyahısının seqmenti: hamısı / şəxsi / iş.
  // Çat bölmələri: «Ödənişsiz» (şəxsi + iş + qruplar + qeydiyyatsız nömrələr) və «Ödənişli» (Rəy).
  const [segTab, setSegTab] = useState<"FREE" | "PAID">("FREE");
  // Şəxs axtarışı gedir — nəticələr sol panelin bütün hündürlüyünü tutur,
  // «Ödənişsiz / Ödənişli» sekmələri və söhbət siyahısı gizlənir.
  const [peopleSearch, setPeopleSearch] = useState(false);
  const searchFill = peopleSearch && sideTab === "chats";
  // Qeydiyyatsız nömrəyə yazılmış (gözləyən) söhbətlər və açıq olan.
  const [pendingThreads, setPendingThreads] = useState<any[]>([]);
  // «Rəy istə» pəncərəsi (platformada olmayan şəxsə) — qeyd + müddət.
  // Ödənişli Rəy təklifi (əvvəl ödəniş, sonra qəbul) — pəncərə, açıq söhbətin təklifi və
  // hələ platformada olmayan şəxslərə göndərdiyim təkliflər (chat-da ayrıca sətir).
  const [offerTarget, setOfferTarget] = useState<OfferTarget | null>(null);
  const [activeConsult, setActiveConsult] = useState<any>(null);
  const [myOffers, setMyOffers] = useState<any[]>([]);
  const { startCall, startGroupCall } = useCall();
  const [replyTo, setReplyTo] = useState<any>(null);
  const [editingMsg, setEditingMsg] = useState<any>(null);
  const [selectedMsg, setSelectedMsg] = useState<any>(null);
  const [partnerTyping, setPartnerTyping] = useState(false);
  // Online/son-görülmə vəziyyəti — userId -> { online, lastSeen }.
  const [presence, setPresence] = useState<Record<number, { online: boolean; lastSeen: string | null }>>({});
  const lastSeenText = (ls: string | null) => {
    if (!ls) return "";
    const d = new Date(ls); const min = Math.floor((Date.now() - d.getTime()) / 60000);
    if (min < 1) return "indicə onlayn idi";
    if (min < 60) return `${min} dəq əvvəl onlayn`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} saat əvvəl onlayn`;
    const day = Math.floor(hr / 24);
    if (day === 1) return "dünən onlayn idi";
    if (day < 7) return `${day} gün əvvəl onlayn`;
    return `son görülmə ${d.toLocaleDateString("az")}`;
  };
  const [attachOpen, setAttachOpen] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [sendingLocation, setSendingLocation] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [pickerContacts, setPickerContacts] = useState<any[]>([]);
  const [contactSel, setContactSel] = useState<Set<number>>(new Set()); // çoxlu kontakt seçimi (paylaşma)
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [videoRecOpen, setVideoRecOpen] = useState(false);
  const [videoRecording, setVideoRecording] = useState(false);
  const [videoSeconds, setVideoSeconds] = useState(0);
  // Qrup (Faza 3)
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupSelected, setGroupSelected] = useState<number[]>([]);
  const [groupContacts, setGroupContacts] = useState<any[]>([]);
  const [contactDigits, setContactDigits] = useState<Set<string>>(new Set()); // öz kontaktlarımın nömrələri (rəqəmlər)
  const [contactUserIds, setContactUserIds] = useState<Set<number>>(new Set()); // kontaktlarımın istifadəçi id-ləri (chat-dan əlavə üçün)
  const [blockedIds, setBlockedIds] = useState<Set<number>>(new Set()); // bloklağım istifadəçilər
  const [infoOpen, setInfoOpen] = useState(false);
  // Sağ "Təsvir" paneli — söhbətin aid olduğu məhsul. Geniş ekranda açıq gəlir.
  const [infoOpenRight, setInfoOpenRight] = useState(true);
  // Başlıqdakı "+" menyusu (kontaktlar / yeni qrup).
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [groupInfo, setGroupInfo] = useState<any>(null);
  const [addMemberMode, setAddMemberMode] = useState(false);
  // Qrupda aktiv səsli/görüntülü zəng — conversationId üzrə (gec qoşulma bannerı üçün).
  const [groupCallState, setGroupCallState] = useState<Record<number, { active: boolean; count: number; kind: string }>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Callback ref — chat-shell DOM-a bağlanan kimi --chat-top-u zəmanətlə
  // yeniləyir. Əvvəl useEffect box hələ render olmadan işlədiyi üçün dəyər
  // boş qalıb qutu alt naviqasiyanın altına girirdi.
  const attachBox = useCallback((el: HTMLDivElement | null) => {
    boxRef.current = el;
    if (!el || typeof window === "undefined") return;
    requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top;
      document.documentElement.style.setProperty("--chat-top", `${Math.max(0, Math.round(top))}px`);
    });
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  // Telefonda kamera ilə dərhal şəkil çəkmək üçün ayrıca input.
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<any>(null);
  const userIdRef = useRef<number | undefined>(undefined);
  const typingSentRef = useRef(false);
  const typingClearRef = useRef<any>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<any>(null);
  const recordSecondsRef = useRef(0);
  const cancelledRef = useRef(false);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoTimerRef = useRef<any>(null);
  const videoSecondsRef = useRef(0);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  const headers: any = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => { userIdRef.current = user?.id; }, [user?.id]);
  useEffect(() => () => {
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  // Yalnız mesaj siyahısını aşağı sürüşdür — bütün səhifəni yox (əks halda ekran aşağı tullanır).
  const scrollToEnd = (smooth = true) => setTimeout(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, 60);

  // Chat açıqkən səhifə sürüşməsini kilidlə — mesaj sahəsi sabit qalsın, oynamasın.
  // Yan siyahı rejimində (Sorğu / Bazar səhifələri) kilid YOXDUR — sağdakı səhifə sürüşməlidir.
  useEffect(() => {
    if (side) return;
    const b = document.body, h = document.documentElement;
    const pb = b.style.overflow, ph = h.style.overflow, pob = (b.style as any).overscrollBehavior;
    b.style.overflow = "hidden"; h.style.overflow = "hidden"; (b.style as any).overscrollBehavior = "none";
    return () => { b.style.overflow = pb; h.style.overflow = ph; (b.style as any).overscrollBehavior = pob; };
  }, [side]);

  // Görünən viewport-u CSS dəyişənlərinə köçür (--vvh/--vvt). Mobil aktiv chat bu
  // dəyərlərlə tam ekran overlay kimi yerləşir — bütün telefonlarda eyni davranış,
  // klaviatura/brauzer paneli fərqi olmadan (getBoundingClientRect ölçmə fəndi yoxdur).
  useEffect(() => {
    const vv = (typeof window !== "undefined" ? window.visualViewport : null) as VisualViewport | null;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const vh = vv ? vv.height : window.innerHeight;
        const offsetTop = vv ? vv.offsetTop : 0;
        root.style.setProperty("--vvh", `${Math.round(vh)}px`);
        root.style.setProperty("--vvt", `${Math.round(offsetTop)}px`);
        // Chat qutusunun hündürlüyü sabit rəqəmlə hesablanırdı (100dvh-180px) —
        // başlıq hündürlüyü dəyişəndə mesaj yazma sahəsi ekranın altında qalırdı.
        // İndi qutunun REAL yuxarı ofseti ölçülür, ona görə başlıq dəyişsə də
        // hesablama özü-özünü düzəldir.
        const box = boxRef.current;
        if (box) {
          const top = box.getBoundingClientRect().top;
          root.style.setProperty("--chat-top", `${Math.max(0, Math.round(top))}px`);
        }
      });
    };
    apply();
    // Box mount olduqdan sonra --chat-top-u zəmanətlə set et (ilk apply-da
    // ref hələ dolmamış ola bilər → dəyər boş qalıb fallback işə düşürdü,
    // qutu bir az uzun olub alt naviqasiyanın altına girirdi).
    const t1 = setTimeout(apply, 60);
    const t2 = setTimeout(apply, 200);
    vv?.addEventListener("resize", apply);
    vv?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    window.addEventListener("scroll", apply, { passive: true });
    window.addEventListener("orientationchange", apply);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1); clearTimeout(t2);
      vv?.removeEventListener("resize", apply);
      vv?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("scroll", apply);
      window.removeEventListener("orientationchange", apply);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvt");
      // --chat-top-u burada silmirik — onu callback ref (attachBox) idarə edir.
      // Silinsə, re-render-dəki cleanup dəyəri təmizləyib fallback-a salırdı.
    };
    // authLoading/active dəyişəndə yenidən qur — chat-shell yalnız auth
    // yüklənəndən sonra render olunur, ona görə ölçmə o vaxt işə düşməlidir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, active, aiOpen]);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { router.replace(loginUrl()); return; }
    fetchAll();
    // Öz kontaktlarımın nömrələrini yüklə — chat-də "kontakta əlavə et" düyməsini
    // yalnız kontaktda OLMAYAN şəxsdə göstərmək üçün.
    fetch(`${API}/me/contacts`, { headers }).then((r) => r.json())
      .then((d) => {
        const list = d.contacts || (Array.isArray(d) ? d : []);
        setContactDigits(new Set(list.map((c: any) => onlyDigits(c.phone)).filter(Boolean)));
        setContactUserIds(new Set(list.map((c: any) => c.user?.id).filter((x: any) => typeof x === "number")));
        // Axtarışda kontaktlar da görünsün: əvvəl yalnız MÖVCUD söhbətlər
        // süzülürdü, ona görə heç yazışmadığım kontakt tapılmırdı.
        setContactPeople(list
          .filter((c: any) => c.user?.id)
          .map((c: any) => ({ id: c.user.id, name: c.name || c.user.name, avatar: c.user.avatar, sub: "kontakt" })));
      })
      .catch(() => {});
    fetch(`${API}/me/blocked`, { headers }).then((r) => r.json())
      .then((d) => { if (d.success) setBlockedIds(new Set(d.blocked || [])); }).catch(() => {});
  }, [isLoggedIn, authLoading]);

  // ── Real-time socket ──
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    const socket = getSocket(token);
    const me = () => userIdRef.current;
    const belongs = (m: any) => {
      const a = activeRef.current; if (!a) return false;
      if (a.type === "group") return m.conversationId === a.id;
      if (m.conversationId) return false;
      const between = (m.senderId === a.id && m.receiverId === me()) || (m.senderId === me() && m.receiverId === a.id);
      // Seqment də uyğun gəlməlidir: "iş" mesajı açıq "şəxsi" söhbətə düşməsin.
      // (a.segment yoxdursa — dərin linklə açılmış birləşik görünüş — hamısı keçir.)
      return between && (!a.segment || segOfMsg(m) === a.segment);
    };
    const upsert = (m: any) => setMessages((prev) => {
      const i = prev.findIndex((x) => x.id === m.id);
      if (i >= 0) { const cp = [...prev]; cp[i] = { ...cp[i], ...m }; return cp; }
      return [...prev, m];
    });
    const onMessage = (m: any) => {
      if (belongs(m)) {
        upsert(m); scrollToEnd();
        // Söhbət AÇIQDIR və istifadəçi baxır — mesaj dərhal oxunmuş sayılsın.
        // Əvvəl göstərilirdi, amma serverə «oxundu» getmirdi: menyudakı və
        // zəngdəki «1» səhifə yenilənənə qədər qalırdı.
        const a = activeRef.current;
        if (a?.type === "direct" && m.senderId === a.id && document.visibilityState === "visible") {
          fetch(threadUrl(a).replace("limit=50", "limit=1"), { headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
        }
      }
      fetchAll();
      if (m.type === "CALL") fetchCallsRef.current();
    };
    const onUpdated = (m: any) => { if (belongs(m)) upsert(m); };
    const onDeleted = (p: { id: number }) => setMessages((prev) => prev.map((x) => x.id === p.id ? { ...x, deletedAt: new Date().toISOString(), content: "", reactions: [], type: "TEXT" } : x));
    const onReaction = (p: { id: number; reactions: any[] }) => setMessages((prev) => prev.map((x) => x.id === p.id ? { ...x, reactions: p.reactions } : x));
    const onRead = (p: { by: number }) => { const a = activeRef.current; if (a?.type === "direct" && p.by === a.id) setMessages((prev) => prev.map((x) => x.senderId === me() ? { ...x, read: true } : x)); };
    const onDelivered = (p: { ids: number[] }) => setMessages((prev) => prev.map((x) => p.ids.includes(x.id) ? { ...x, deliveredAt: x.deliveredAt || new Date().toISOString() } : x));
    const onTyping = (p: { from: number }) => { const a = activeRef.current; if (a?.type === "direct" && p.from === a.id) { setPartnerTyping(true); clearTimeout(typingClearRef.current); typingClearRef.current = setTimeout(() => setPartnerTyping(false), 4000); } };
    const onStopTyping = (p: { from: number }) => { const a = activeRef.current; if (a?.type === "direct" && p.from === a.id) setPartnerTyping(false); };
    const onGroupChanged = () => fetchGroups();
    const onPresenceList = (list: any[]) => setPresence((prev) => {
      const cp = { ...prev };
      for (const p of Array.isArray(list) ? list : []) if (p && typeof p.userId === "number") cp[p.userId] = { online: !!p.online, lastSeen: p.lastSeen || null };
      return cp;
    });
    const onPresenceUpdate = (p: any) => { if (p && typeof p.userId === "number") setPresence((prev) => ({ ...prev, [p.userId]: { online: !!p.online, lastSeen: p.lastSeen || null } })); };

    socket.on("chat:message", onMessage);
    socket.on("chat:updated", onUpdated);
    socket.on("chat:deleted", onDeleted);
    socket.on("chat:reaction", onReaction);
    socket.on("chat:read", onRead);
    socket.on("chat:delivered", onDelivered);
    socket.on("chat:typing", onTyping);
    socket.on("chat:stopTyping", onStopTyping);
    socket.on("chat:groupChanged", onGroupChanged);
    socket.on("presence:list", onPresenceList);
    socket.on("presence:update", onPresenceUpdate);
    const onGroupCallState = (p: any) => setGroupCallState((m) => ({ ...m, [p.conversationId]: { active: !!p.active, count: p.count || 0, kind: p.kind || "audio" } }));
    socket.on("groupcall:state", onGroupCallState);
    return () => {
      socket.off("chat:message", onMessage);
      socket.off("chat:updated", onUpdated);
      socket.off("chat:deleted", onDeleted);
      socket.off("chat:reaction", onReaction);
      socket.off("chat:read", onRead);
      socket.off("chat:delivered", onDelivered);
      socket.off("chat:typing", onTyping);
      socket.off("chat:stopTyping", onStopTyping);
      socket.off("chat:groupChanged", onGroupChanged);
      socket.off("presence:list", onPresenceList);
      socket.off("presence:update", onPresenceUpdate);
      socket.off("groupcall:state", onGroupCallState);
    };
  }, [isLoggedIn, token]);

  // Qrup açılanda aktiv zəng olub-olmadığını soruş (gec qoşulma bannerı üçün).
  useEffect(() => {
    if (active?.type === "group" && token) getSocket(token).emit("groupcall:status", { conversationId: active.id });
  }, [active, token]);

  // Qaralamanı saxla — göndərilməmiş mətn həmin söhbətə bağlı qalır (girəndə qaytarılır).
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const k = `draft:${active.type}:${active.key || active.id}`;
    if (newMsg.trim()) localStorage.setItem(k, newMsg); else localStorage.removeItem(k);
  }, [newMsg, active]);

  // Söhbət siyahısı dəyişəndə tərəflərin online vəziyyətini soruş (təzələnir).
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    const ids = directConvs.map((c: any) => c?.partner?.id).filter((n: any) => typeof n === "number");
    if (!ids.length) return;
    getSocket(token).emit("presence:get", { ids });
  }, [directConvs, isLoggedIn, token]);

  // Açıq söhbətin (xüsusən kontaktdan yeni açılanın) statusunu dərhal soruş.
  useEffect(() => {
    if (!isLoggedIn || !token || active?.type !== "direct" || typeof active?.id !== "number") return;
    getSocket(token).emit("presence:get", { ids: [active.id] });
  }, [active, isLoggedIn, token]);

  useEffect(() => {
    if (!isLoggedIn) return;
    const interval = setInterval(() => fetchAll(), 15000);
    return () => clearInterval(interval);
  }, [isLoggedIn, token]);

  const fetchDirect = () => fetch(`${API}/messages/conversations`, { headers }).then((r) => r.json()).then((d) => setDirectConvs(d.conversations || [])).catch(() => {});
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    fetch(`${API}/me/chat-archive`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
      .then((d) => { if (Array.isArray(d?.keys)) setArchived(new Set(d.keys)); }).catch(() => {});
  }, [isLoggedIn, token]);
  useEffect(() => {
    if (!rowMenu) return;
    const close = () => setRowMenu(null);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("resize", close); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("resize", close); window.removeEventListener("keydown", key); };
  }, [rowMenu]);

  const fetchGroups = () => {
    fetchProGroups();
    return fetch(`${API}/groups`, { headers }).then((r) => r.json()).then((d) => setGroups(d.groups || [])).catch(() => {});
  };
  // PEŞƏ QRUPLARI — «Bakı · Həkim»: qoşulma / çıxma təklifləri (şəhər və ya ixtisas dəyişəndə).
  const [proInfo, setProInfo] = useState<any>(null);
  const [proBusy, setProBusy] = useState<string | null>(null);
  const fetchProGroups = () => fetch(`${API}/me/pro-groups`, { headers }).then((r) => r.json()).then((d) => { if (d?.success) setProInfo(d); }).catch(() => {});
  const proAction = async (key: string, url: string, body?: any, okMsg?: string) => {
    setProBusy(key);
    try {
      const r = await fetch(`${API}${url}`, { method: "POST", headers, body: body ? JSON.stringify(body) : undefined }).then((x) => x.json());
      if (!r?.success) { toast(r?.message || t("error"), "error"); return; }
      if (okMsg) toast(okMsg, "success");
      await Promise.all([fetchProGroups(), fetch(`${API}/groups`, { headers }).then((x) => x.json()).then((d) => setGroups(d.groups || []))]);
    } finally { setProBusy(null); }
  };
  const fetchPending = () => fetch(`${API}/me/invites`, { headers }).then((r) => r.json()).then((d) => { if (d?.success) setPendingThreads(d.threads || []); }).catch(() => {});
  const fetchMyOffers = () => fetch(`${API}/me/consultations`, { headers }).then((r) => r.json()).then((d) => {
    if (!d?.success) return;
    setMyOffers((d.sessions || []).filter((x: any) => x.flow === "OFFER" && !x.professional && x.role === "buyer" && x.paymentStatus !== "UNPAID" && x.paymentStatus !== "FAILED"));
  }).catch(() => {});
  const fetchAll = () => { fetchDirect(); fetchGroups(); fetchPending(); fetchMyOffers(); setLoading(false); };

  // Platformada olmayan şəxs — adi söhbət sətri/pəncərəsi kimi (type: "pending").
  const pendingChat = (t: InviteTarget) => ({
    type: "pending", id: inviteKey(t), key: `p${inviteKey(t)}`, segment: "PERSONAL" as Seg, name: t.name, target: t,
    avatar: t.kind === "social" && t.avatar ? `${API}/avatar-proxy?url=${encodeURIComponent(t.avatar)}` : null,
  });

  const offerChat = (o: any) => ({
    type: "offer", id: `o${o.id}`, key: `o${o.id}`, segment: "PAID" as Seg, name: o.target?.name || "Təklif", consultation: o,
    avatar: o.target?.avatar ? `${API}/avatar-proxy?url=${encodeURIComponent(o.target.avatar)}` : null,
    lastMessage: offerMsg(o), unreadCount: 0, lastAt: o.createdAt,
  });
  const offerMsg = (o: any) => ({
    id: -o.id, pending: ["OFFERED", "COUNTERED"].includes(o.status), senderId: user?.id, type: "TEXT", createdAt: o.createdAt, consultationId: o.id,
    content: `🗣️ Ödənişli təklif: ${Math.round(o.durationSeconds / 60)} dəq / ${o.price} AZN${o.offerMessage ? `\n\n${o.offerMessage}` : ""}`,
  });

  // Birləşmiş siyahı (1:1 + qruplar), son fəaliyyətə görə sıralı.
  //
  // Eyni şəxs həm dost, həm müştəri ola bilər — server bizə onu İKİ ayrı söhbət
  // kimi qaytarır (şəxsi + iş). Ona görə sətrin şəxsiyyəti artıq təkcə `id` deyil,
  // `key` sahəsidir; draft, silmə, seçim — hamısı ona bağlanır.
  const chatList: any[] = [
    ...directConvs.map((c) => ({
      type: "direct", id: c.partner.id, key: c.key || `${c.partner.id}:PERSONAL`,
      segment: (c.segment || "PERSONAL") as Seg,
      businessObject: c.businessObject || null, listing: c.listing || null,
      name: c.partner.name, partnerType: c.partner.type, avatar: c.partner.avatar,
      lastMessage: c.lastMessage, unreadCount: c.unreadCount, lastAt: c.lastMessage?.createdAt,
      consultation: c.consultation || null,
    })),
    // Qruplar həmişə şəxsi tərəfdədir — biznes obyektinə bağlı qrup anlayışı yoxdur.
    ...groups.map((g) => ({ type: "group", id: g.id, key: `g${g.id}`, segment: "PERSONAL" as Seg, kind: g.kind, name: g.name, avatar: g.avatar, memberCount: g.memberCount, lastMessage: g.lastMessage, unreadCount: g.unreadCount, lastAt: g.lastAt })),
    // Qeydiyyatsız nömrə — yazılanlar o qeydiyyatdan keçəndə çatdırılacaq.
    // Görünüşcə adi söhbətdir; yalnız mesajların saatı yanında 🕓 olur.
    ...pendingThreads.map((p) => ({
      ...pendingChat((p.social
        ? { kind: "social", platform: p.platform, url: p.url, name: p.name, avatar: p.avatar, handle: String(p.social).split(":")[1] }
        : { kind: "phone", phone: p.phone, name: p.name }) as InviteTarget),
      lastMessage: inviteToMsg(p.last, user?.id), unreadCount: 0, lastAt: p.last?.createdAt,
    })),
    // Hələ platformada olmayan şəxsə ödənişli təklif — «Ödənişli»də adi sətir (🔒).
    ...myOffers.map((o) => offerChat(o)),
  ].sort((a, b) => new Date(b.lastAt || 0).getTime() - new Date(a.lastAt || 0).getTime());

  // Seqment üzrə oxunmamış saylar — tab başlığındakı nişanlar.
  const segUnread = (s: "FREE" | "PAID") => chatList.filter((c) => (c.segment === "PAID") === (s === "PAID")).reduce((n, c) => n + (c.unreadCount || 0), 0);
  const archKey = (c: any) => `${c.type}-${c.key}`;
  const canArchive = (c: any) => c.type === "direct" || c.type === "group";
  const isArchived = (c: any) => canArchive(c) && archived.has(archKey(c));
  const segChats = chatList.filter((c) => (c.segment === "PAID") === (segTab === "PAID"));
  const archivedCount = segChats.filter(isArchived).length;
  const inArchive = showArchived && archivedCount > 0;
  const visibleChats = segChats.filter((c) => isArchived(c) === inArchive);

  // İki söhbət eyni sətir sayılırmı. İd kifayət etmir — seqment də uyğun olmalıdır.
  // Açar bəzi girişlərdə (qrup yaradılması, kontaktdan açma) verilmir, ona görə
  // burada eyni qayda ilə hesablanır.
  // Açıq söhbətin məhsulu: söhbət sətrindən gəlir, yoxdursa mesajlardan
  // geriyə doğru ilk dolu `listing` götürülür (dərin linklə açılan hallar).
  const activeListing: any =
    active?.listing || [...messages].reverse().find((m) => m.listing)?.listing || null;

  const chatKey = (c: any) => !c ? "" : (c.key || (c.type === "group" ? `g${c.id}` : `${c.id}:${c.segment || "ALL"}`));
  const sameChat = (a: any, b: any) => !!a && !!b && a.type === b.type && chatKey(a) === chatKey(b);

  const threadUrl = (chat: any, before?: number) =>
    chat.type === "group"
      ? `${API}/groups/${chat.id}/messages?limit=50${before ? `&before=${before}` : ""}`
      : `${API}/messages/${chat.id}?limit=50${chat.segment ? `&segment=${chat.segment}` : ""}${before ? `&before=${before}` : ""}`;

  // Mobil chat açıqkən saytın header-ini TAMAMİLƏ gizlət.
  //
  // Səbəb: chat overlay-i `position: fixed; top: 0; z-70` ilə header-i örtür və
  // masaüstü brauzerdə bu qüsursuz işləyir (ölçülüb). Amma iOS-da (xüsusən
  // iPhone Chrome) URL zolağı yığılanda vizual viewport layout viewport-dan
  // sürüşür; `fixed` elementlər LAYOUT viewport-a görə yerləşdiyi üçün overlay
  // bir neçə on piksel yerindən oynayır və header-in bir hissəsi üstdən görünür.
  // Header ümumiyyətlə render olunmasa, hansı ofset olursa-olsun görünə bilməz.
  useEffect(() => {
    const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
    // AI köməkçi də adi söhbət kimi tam ekran açılır.
    if ((active || aiOpen) && mobile && !side) document.body.classList.add("chat-fullscreen");
    else document.body.classList.remove("chat-fullscreen");
    // Səhifədən çıxanda mütləq təmizlə — əks halda header itmiş qalardı.
    return () => document.body.classList.remove("chat-fullscreen");
  }, [active, aiOpen, side]);

  const openDirect = (u: { id: number; name: string; avatar?: string | null }) =>
    openChat({ type: "direct", id: u.id, name: u.name, avatar: u.avatar, segment: "PERSONAL", key: `${u.id}:PERSONAL` });
  // Göndərmə cavabı: server mesajı və ya gözləyən element. Şəxs artıq platformadadırsa adi söhbət açılır.
  const pushSent = (d: any) => {
    if (d?.code === "REGISTERED" && d.user) { toast(`${d.user.name || "Bu şəxs"} artıq platformadadır — söhbət açılır`, "success"); fetchAll(); openDirect(d.user); return false; }
    const m = d?.message && typeof d.message === "object" ? d.message : d?.item ? inviteToMsg(d.item, user?.id) : null;
    if (!m) return false;
    setMessages((prev) => prev.some((x) => x.id === m.id) ? prev : [...prev, m]);
    return true;
  };
  const removePending = async (msg: any) => {
    if (!confirm("Bu mesaj hələ çatdırılmayıb. Geri götürülsün?")) return;
    const r = await fetch(`${API}/me/invites/item/${msg.inviteId}`, { method: "DELETE", headers }).then((x) => x.json()).catch(() => null);
    if (r?.success) { setMessages((prev) => prev.filter((x) => x.id !== msg.id)); fetchPending(); }
  };
  const inviteText = (tg: InviteTarget) => {
    const site = typeof window !== "undefined" ? window.location.origin : "https://www.tradixai.io";
    return tg.kind === "social"
      ? `Salam! Sizə tradixai-da mesaj yazmışam. ${site} saytında qeydiyyatdan keçin və profilinizdə bu ${PLATFORM_LABEL[tg.platform] || tg.platform} hesabını təsdiqləyin — mesajlarım sizə çatacaq.`
      : `Salam! Sizə tradixai-da mesaj yazmışam. Bu nömrə ilə qeydiyyatdan keçin, mesajlarım sizə çatacaq: ${site}`;
  };
  const sendInvite = async () => {
    setAttachOpen(false);
    const tg: InviteTarget | undefined = active?.target;
    if (!tg) return;
    const text = inviteText(tg);
    if (tg.kind === "phone") {
      const d = tg.phone.replace(/\D/g, "");
      const wa = d.length === 9 ? `994${d}` : d.length === 10 && d.startsWith("0") ? `994${d.slice(1)}` : d;
      window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      return;
    }
    try { await navigator.clipboard.writeText(text); toast("Dəvət mətni kopyalandı — profildə ona göndərin", "success"); } catch { /* keç */ }
    window.open(tg.url, "_blank", "noopener");
  };
  const askAdminNotify = async () => {
    setAttachOpen(false);
    const tg: InviteTarget | undefined = active?.target;
    if (!tg || tg.kind !== "social") return;
    const last = [...messages].reverse().find((m) => m.pending && m.content)?.content;
    const r = await fetch(`${API}/social-outreach`, { method: "POST", headers, body: JSON.stringify({
      targetUrl: tg.url, targetPlatform: tg.platform, targetHandle: tg.handle || inviteKey(tg).split(":")[1], targetName: tg.name, targetAvatar: tg.avatar || null,
      message: `${inviteText(tg)}${last ? `\n\nMesaj: «${String(last).slice(0, 600)}»` : ""}`,
    }) }).then((x) => x.json()).catch(() => null);
    toast(r?.success ? "Adminlər bu profilə xəbər verəcək ✓" : r?.message || t("error"), r?.success ? "success" : "error");
  };

  const openChat = (chat: any) => {
    if (side) router.push("/");   // siyahı yan paneldədir — söhbət ana səhifədə açılır
    setActive(chat);
    setActiveConsult(chat.type === "offer" ? chat.consultation : null);
    if (chat.type === "offer") {
      setMessages([offerMsg(chat.consultation)]); setHasMore(false); setReplyTo(null); setEditingMsg(null); setSelectedMsg(null); setAttachOpen(false); setSideTab("chats");
      return;
    }
    if (chat.type === "pending") {
      // Gözləyən söhbət — yazılanlar serverdə saxlanır, şəxs qoşulanda çatır.
      setNewMsg(typeof window !== "undefined" ? (localStorage.getItem(`draft:pending:${chat.key}`) || "") : "");
      setMessages([]); setHasMore(false); setReplyTo(null); setEditingMsg(null); setSelectedMsg(null); setPartnerTyping(false); setAttachOpen(false); setSideTab("chats");
      const tg: InviteTarget = chat.target;
      const url = tg.kind === "phone"
        ? `${API}/me/invites/${encodeURIComponent(tg.phone.replace(/\D/g, ""))}`
        : `${API}/me/invites/social?platform=${encodeURIComponent(tg.platform)}&url=${encodeURIComponent(tg.url)}`;
      fetch(url, { headers }).then((r) => r.json()).then((d) => {
        if (d?.registered) { openDirect(d.registered); return; }
        setMessages((d?.items || []).map((i: any) => inviteToMsg(i, user?.id)));
        scrollToEnd(false);
      }).catch(() => toast(t("error"), "error"));
      return;
    }
    // Qaralama: göndərilməmiş mətn həmin söhbətdə saxlanır — girəndə inputa qaytarılır.
    setNewMsg(typeof window !== "undefined" ? (localStorage.getItem(`draft:${chat.type}:${chat.key || chat.id}`) || "") : "");
    setHasMore(false); setReplyTo(null); setEditingMsg(null); setSelectedMsg(null); setPartnerTyping(false); setAttachOpen(false); setSideTab("chats");
    fetch(threadUrl(chat), { headers })
      .then((r) => r.json())
      .then((d) => {
        setMessages(d.messages || []);
        setHasMore(d.hasMore || false);
        if (chat.type === "direct" && d.partner) setActive((a: any) => a && sameChat(a, chat) ? { ...a, name: a.name || d.partner.name, partnerType: a.partnerType || d.partner.type, avatar: a.avatar ?? d.partner.avatar } : a);
        scrollToEnd(false);
        // Oxunmuşu YALNIZ açılan seqmentdə sıfırla — "şəxsi"yə baxmaq "iş"
        // sətrindəki oxunmamış nişanı söndürməməlidir.
        if (chat.type === "direct") setDirectConvs((prev) => prev.map((c) => (c.key || `${c.partner.id}:PERSONAL`) === chat.key ? { ...c, unreadCount: 0 } : c));
        else setGroups((prev) => prev.map((g) => g.id === chat.id ? { ...g, unreadCount: 0 } : g));
      })
      .catch(() => { toast(t('error'), 'error'); });
  };

  // Status bölməsinin nişanı — bölmə açıq olmayanda da baxılmamış say bilinsin.
  useEffect(() => {
    if (!isLoggedIn || !token) return;
    const pull = () => fetch(`${API}/statuses`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
      .then((d) => { if (d?.success) setStatusUnseen(Number(d.unseen) || 0); }).catch(() => {});
    const first = setTimeout(pull, 0);
    const id = setInterval(pull, 120000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [isLoggedIn, token]);

  // Sol menyu zolağı (AppSidebar) ilə əlaqə: «AI köməkçi» / «Söhbətlər» basılanda səhifə yenidən yüklənmir.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d === "ai") { setActive(null); setAiOpen(true); }
      else if (d === "list") setAiOpen(false);
    };
    window.addEventListener("chat-open", on);
    return () => window.removeEventListener("chat-open", on);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("chat-ai-open", { detail: aiOpen && !active }));
    return () => { window.dispatchEvent(new CustomEvent("chat-ai-open", { detail: false })); };
  }, [aiOpen, active]);

  // Deep-link: /?chat=<userId>&name=<ad> → birbaşa həmin söhbəti aç
  // (məs. sifariş səhifəsindən "Satıcıya mesaj" düyməsi).
  // Komponent daimidir, ona görə ünvan hər dəyişəndə yoxlanır (yalnız ilk açılışda yox).
  useEffect(() => {
    if (!isLoggedIn || !chatParam) return;
    const sp = new URLSearchParams(window.location.search);
    const id = setTimeout(() => {
      if (chatParam === "ai") { setActive(null); setAiOpen(true); }
      else {
        const chatId = parseInt(chatParam);
        if (chatId > 0) {
          // `seg` — hansı axına düşməli olduğu. Sifariş səhifəsindən gələn link
          // BUSINESS verir; verilməsə birləşik görünüş açılır (köhnə linklər).
          const seg = sp.get("seg") === "BUSINESS" ? "BUSINESS" as Seg : undefined;
          openChat({ type: "direct", id: chatId, name: sp.get("name") || "", segment: seg, key: `${chatId}:${seg || "ALL"}` });
        }
      }
      router.replace(window.location.pathname, { scroll: false }); // geri qayıdanda təkrar açılmasın
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line
  }, [isLoggedIn, chatParam]);

  const loadOlderMessages = () => {
    if (!active || !messages.length || loadingMore) return;
    const oldestId = messages[0]?.id;
    setLoadingMore(true);
    fetch(threadUrl(active, oldestId), { headers })
      .then((r) => r.json())
      .then((d) => {
        const older = d.messages || [];
        if (older.length > 0) setMessages((prev) => [...older, ...prev]);
        if (older.length < 50) setHasMore(false);
      })
      .catch(() => { toast(t('error'), 'error'); })
      .finally(() => setLoadingMore(false));
  };

  // Göndərmə hədəfi (1:1 → receiverId, qrup → conversationId).
  // `segment` göndərilir ki, "iş" sekmesindəki cavab da iş axınında qalsın —
  // server konteksti (obyekt/məhsul) keçmişdən bərpa edib mesaja yazır.
  const sendTarget = (): any => active?.type === "group"
    ? { conversationId: active.id }
    : active?.type === "pending"
      ? { pending: inviteBody(active.target) }
      : { receiverId: active.id, segment: active?.segment || undefined };

  const emitTyping = () => {
    const socket = token ? getSocket(token) : null;
    if (!socket || active?.type !== "direct") return;
    if (!typingSentRef.current) { socket.emit("chat:typing", { to: active.id }); typingSentRef.current = true; }
    clearTimeout(typingClearRef.current);
    typingClearRef.current = setTimeout(() => { socket.emit("chat:stopTyping", { to: active.id }); typingSentRef.current = false; }, 2500);
  };

  const handleSend = async () => {
    if (!newMsg.trim() || !active) return;
    setEmojiOpen(false); setAttachOpen(false); // göndərəndən sonra popover-lar bağlansın
    setSending(true);
    try {
      if (editingMsg) {
        const res = await fetch(`${API}/messages/${editingMsg.id}`, { method: "PATCH", headers, body: JSON.stringify({ content: newMsg }) });
        const d = await res.json();
        if (res.ok && d.success) { setMessages((prev) => prev.map((x) => x.id === editingMsg.id ? d.message : x)); setEditingMsg(null); setNewMsg(""); }
        else toast(d.message || t('error'), 'error');
      } else {
        const res = active.type === "pending"
          ? await fetch(`${API}/me/invites`, { method: "POST", headers, body: JSON.stringify({ ...inviteBody(active.target), content: newMsg }) })
          : await fetch(`${API}/messages`, { method: "POST", headers, body: JSON.stringify({ ...sendTarget(), content: newMsg, replyToId: replyTo?.id }) });
        const d = await res.json();
        if (d?.code === "REGISTERED") pushSent(d);
        else if (res.ok && d.success) {
          setNewMsg(""); setReplyTo(null);
          pushSent(d);
          scrollToEnd(); fetchAll();
        } else toast(d.message || t('error'), 'error');
      }
      if (active?.type === "direct") { const socket = token ? getSocket(token) : null; socket?.emit("chat:stopTyping", { to: active.id }); typingSentRef.current = false; }
    } catch { toast(t('error'), 'error'); } finally { setSending(false); }
  };

  const sendMedia = async (file: File, type: string, duration = 0) => {
    if (!active) { toast("Söhbət seçilməyib", "error"); return; }
    if (!file || !file.size) { toast("Fayl boşdur — göndərilmədi", "error"); return; }
    setAttachOpen(false); setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append("media", file);
      if (active.type === "group") fd.append("conversationId", String(active.id));
      else if (active.type === "pending") fd.append("pending", JSON.stringify(inviteBody(active.target)));
      else { fd.append("receiverId", String(active.id)); if (active.segment) fd.append("segment", active.segment); }
      fd.append("type", type);
      if (duration) fd.append("duration", String(duration));
      if (replyTo) fd.append("replyToId", String(replyTo.id));
      const res = await fetch(`${API}/messages/media`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
      const d = await res.json().catch(() => ({}));
      if (d?.code === "REGISTERED") pushSent(d);
      else if (res.ok && d.success) { pushSent(d); setReplyTo(null); scrollToEnd(); fetchAll(); }
      else toast(d.message || `Göndərilmədi (${res.status})`, 'error');
    } catch { toast("Şəbəkə xətası — media göndərilmədi", 'error'); } finally { setUploadingMedia(false); }
  };
  const onPickImage = (f: File | null) => { if (f) sendMedia(f, "IMAGE"); };
  const onPickFile = (f: File | null) => { if (f) sendMedia(f, "FILE"); };

  // Konum paylaş — cari GPS mövqeyini mesaj kimi göndər.
  const sendLocation = () => {
    setAttachOpen(false);
    if (!active) { toast("Söhbət seçilməyib", "error"); return; }
    if (typeof navigator === "undefined" || !navigator.geolocation) { toast("Cihaz konumu dəstəkləmir", "error"); return; }
    setSendingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const body: any = { ...sendTarget(), latitude: pos.coords.latitude, longitude: pos.coords.longitude, replyToId: replyTo?.id };
          const res = await fetch(`${API}/messages/location`, { method: "POST", headers, body: JSON.stringify(body) });
          const d = await res.json().catch(() => ({}));
          if (d?.code === "REGISTERED") pushSent(d);
          else if (res.ok && d.success) { pushSent(d); setReplyTo(null); scrollToEnd(); fetchAll(); }
          else toast(d.message || `Göndərilmədi (${res.status})`, "error");
        } catch { toast("Konum göndərilmədi", "error"); } finally { setSendingLocation(false); }
      },
      () => { setSendingLocation(false); toast("Konum icazəsi verilmədi", "error"); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Emoji seçimi — mesaj mətninə əlavə edir.
  const addEmoji = (e: string) => { setNewMsg((m) => m + e); inputRef.current?.focus(); };

  const openContactPicker = () => {
    setAttachOpen(false);
    setContactSel(new Set());
    fetch(`${API}/me/contacts`, { headers }).then((r) => r.json())
      .then((d) => { setPickerContacts(d.contacts || (Array.isArray(d) ? d : [])); setContactPickerOpen(true); })
      .catch(() => toast(t('error'), 'error'));
  };
  const toggleContactSel = (id: number) => setContactSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // Seçilmiş bir və ya bir neçə kontaktı qarşı tərəfə göndər.
  const sendSelectedContacts = async () => {
    const chosen = pickerContacts.filter((c) => contactSel.has(c.id));
    if (!chosen.length || !active) return;
    setContactPickerOpen(false);
    for (const c of chosen) {
      try {
        const res = await fetch(`${API}/messages/contact`, { method: "POST", headers, body: JSON.stringify({ ...sendTarget(), contactName: c.name, contactPhone: c.phone, contactUserId: c.user?.id || null }) });
        const d = await res.json();
        if (res.ok && d.success) pushSent(d);
      } catch { /* keç */ }
    }
    setContactSel(new Set()); scrollToEnd(); fetchAll();
    toast(`${chosen.length} kontakt göndərildi ✓`, "success");
  };
  const sendContact = async (c: any) => {
    setContactPickerOpen(false);
    if (!active) return;
    try {
      const res = await fetch(`${API}/messages/contact`, { method: "POST", headers, body: JSON.stringify({ ...sendTarget(), contactName: c.name, contactPhone: c.phone, contactUserId: c.user?.id || null, replyToId: replyTo?.id }) });
      const d = await res.json();
      if (d?.code === "REGISTERED") pushSent(d);
      else if (res.ok && d.success) { pushSent(d); setReplyTo(null); scrollToEnd(); fetchAll(); }
      else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };

  // Səs mesajı
  const startVoice = async () => {
    try {
      if (typeof MediaRecorder === "undefined") { toast("Bu brauzer səs yazmağı dəstəkləmir", "error"); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream; chunksRef.current = []; cancelledRef.current = false;
      const mime = pickRecorderMime(AUDIO_MIME_CANDIDATES);
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = mr;
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        recordStreamRef.current?.getTracks().forEach((t) => t.stop()); recordStreamRef.current = null;
        clearInterval(recordTimerRef.current);
        const secs = recordSecondsRef.current;
        setRecording(false); setRecordSeconds(0);
        if (cancelledRef.current) return;
        // Boş yazma — səssiz uğursuzluq əvəzinə istifadəçiyə bildir.
        if (!chunksRef.current.length) { toast("Səs yazıla bilmədi — yenidən cəhd edin", "error"); return; }
        const outMime = mr.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: outMime });
        if (!blob.size) { toast("Səs yazıla bilmədi — yenidən cəhd edin", "error"); return; }
        sendMedia(new File([blob], `voice-${Date.now()}.${extForMime(outMime)}`, { type: blob.type }), "AUDIO", secs);
      };
      // Timeslice (250ms) — Safari/iOS-da ondataavailable etibarlı işə düşsün deyə.
      mr.start(250);
      setRecording(true); setRecordSeconds(0); recordSecondsRef.current = 0;
      recordTimerRef.current = setInterval(() => { recordSecondsRef.current += 1; setRecordSeconds((s) => s + 1); }, 1000);
    } catch { toast("Mikrofon icazəsi verilmədi", "error"); }
  };
  const stopVoiceSend = () => {
    cancelledRef.current = false;
    const mr = recorderRef.current;
    if (!mr) return;
    // Dayanmadan əvvəl qalan datanı flush et (bəzi brauzerlərdə vacibdir).
    try { if (mr.state === "recording") mr.requestData(); } catch { /* keç */ }
    try { mr.stop(); } catch { /* keç */ }
  };
  const cancelVoice = () => { cancelledRef.current = true; recorderRef.current?.stop(); };

  // Video mesaj
  const openVideoRec = async () => {
    setAttachOpen(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      videoStreamRef.current = stream; setVideoRecOpen(true);
      setTimeout(() => { if (videoPreviewRef.current) { videoPreviewRef.current.srcObject = stream; videoPreviewRef.current.play().catch(() => {}); } }, 60);
    } catch { toast("Kamera icazəsi verilmədi", "error"); }
  };
  const startVideoRec = () => {
    const stream = videoStreamRef.current; if (!stream) return;
    videoChunksRef.current = [];
    const mime = pickRecorderMime(VIDEO_MIME_CANDIDATES);
    const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    videoRecorderRef.current = mr;
    mr.ondataavailable = (e) => { if (e.data.size) videoChunksRef.current.push(e.data); };
    mr.onstop = () => {
      const secs = videoSecondsRef.current;
      const outMime = mr.mimeType || mime || "video/webm";
      const blob = new Blob(videoChunksRef.current, { type: outMime });
      videoStreamRef.current?.getTracks().forEach((t) => t.stop()); videoStreamRef.current = null;
      clearInterval(videoTimerRef.current);
      setVideoRecOpen(false); setVideoRecording(false); setVideoSeconds(0);
      if (videoChunksRef.current.length) sendMedia(new File([blob], `video-${Date.now()}.${extForMime(outMime)}`, { type: blob.type }), "VIDEO", secs);
    };
    mr.start();
    setVideoRecording(true); setVideoSeconds(0); videoSecondsRef.current = 0;
    videoTimerRef.current = setInterval(() => { videoSecondsRef.current += 1; setVideoSeconds((s) => s + 1); if (videoSecondsRef.current >= 30) stopVideoSend(); }, 1000);
  };
  const stopVideoSend = () => { videoRecorderRef.current?.stop(); };
  const closeVideoRec = () => { videoStreamRef.current?.getTracks().forEach((t) => t.stop()); videoStreamRef.current = null; setVideoRecOpen(false); setVideoRecording(false); setVideoSeconds(0); };

  const startEdit = (msg: any) => { setEditingMsg(msg); setReplyTo(null); setNewMsg(msg.content); setSelectedMsg(null); setTimeout(() => inputRef.current?.focus(), 50); };
  const startReply = (msg: any) => { setReplyTo(msg); setEditingMsg(null); setSelectedMsg(null); setTimeout(() => inputRef.current?.focus(), 50); };
  const deleteMessage = async (msg: any) => {
    setSelectedMsg(null);
    if (!confirm("Bu mesajı hamı üçün silmək istəyirsiniz?")) return;
    try {
      const res = await fetch(`${API}/messages/${msg.id}`, { method: "DELETE", headers });
      if (res.ok) setMessages((prev) => prev.map((x) => x.id === msg.id ? { ...x, deletedAt: new Date().toISOString(), content: "", reactions: [], type: "TEXT" } : x));
      else toast(t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  // Yalnız məndə sil — mesaj yalnız bu istifadəçidən itir (qarşı tərəfdə qalır).
  const hideMessage = async (msg: any) => {
    setSelectedMsg(null);
    try {
      const res = await fetch(`${API}/messages/${msg.id}/hide`, { method: "POST", headers });
      if (res.ok) setMessages((prev) => prev.filter((x) => x.id !== msg.id));
      else toast(t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  // Söhbəti sil (məndə) — şəxs/qrup siyahıdan çıxır, bütün mesajlar məndə gizlənir.
  const toggleArchive = async (chat: any) => {
    const key = archKey(chat); const on = !archived.has(key);
    const apply = (v: boolean) => setArchived((prev) => { const n = new Set(prev); if (v) n.add(key); else n.delete(key); return n; });
    apply(on);
    const r = await fetch(`${API}/me/chat-archive`, { method: "PUT", headers, body: JSON.stringify({ key, archived: on }) }).then((x) => x.json()).catch(() => null);
    if (!r?.success) { apply(!on); toast(r?.message || t("error"), "error"); }
    else toast(on ? "Söhbət arxivə atıldı" : "Söhbət arxivdən çıxarıldı");
  };
  const leaveGroupRow = async (chat: any) => {
    if (!user || !confirm(`«${chat.name}» qrupundan çıxmaq istəyirsiniz?`)) return;
    const res = await (chat.kind === "PRO_CITY"
      ? fetch(`${API}/me/pro-groups/${chat.id}/leave`, { method: "POST", headers })
      : fetch(`${API}/groups/${chat.id}/members/${user.id}`, { method: "DELETE", headers })).catch(() => null);
    if (res?.ok) { if (sameChat(active, chat)) { setActive(null); setMessages([]); } fetchGroups(); toast("Qrupdan çıxdınız"); }
    else toast(t("error"), "error");
  };

  const deleteThread = async (chat: any) => {
    if (chat.type === "pending") {
      if (!confirm(`"${chat.name}" ilə söhbət silinsin? Hələ çatdırılmamış mesajlar da geri götürüləcək.`)) return;
      const r = await fetch(`${API}/me/invites/thread/${encodeURIComponent(chat.id)}`, { method: "DELETE", headers }).then((x) => x.json()).catch(() => null);
      if (r?.success) { if (sameChat(active, chat)) { setActive(null); setMessages([]); } fetchPending(); }
      else toast(r?.message || t("error"), "error");
      return;
    }
    const what = chat.segment === "BUSINESS" ? `"${chat.name}" ilə İŞ söhbəti` : `"${chat.name}" ilə söhbət`;
    if (!confirm(`${what} sizdə silinsin? (Qarşı tərəfdə qalacaq)`)) return;
    try {
      // Yalnız həmin seqment silinir — iş söhbətini silmək şəxsi yazışmanı saxlayır.
      const url = chat.type === "group"
        ? `${API}/messages/group/${chat.id}`
        : `${API}/messages/thread/${chat.id}${chat.segment ? `?segment=${chat.segment}` : ""}`;
      const res = await fetch(url, { method: "DELETE", headers });
      if (res.ok) {
        if (chat.type === "group") setGroups((prev) => prev.filter((g) => g.id !== chat.id));
        else setDirectConvs((prev) => prev.filter((c) => (c.key || `${c.partner.id}:PERSONAL`) !== chat.key));
        if (sameChat(active, chat)) { setActive(null); setMessages([]); }
        toast("Söhbət silindi", "success");
      } else toast(t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  /**
   * BÜTÜN SÖHBƏTLƏRİ MƏNDƏ SİL.
   * Aktiv sekməyə hörmət edir: «İş» sekməsində yalnız iş yazışmaları,
   * «Şəxsi»də yalnız şəxsi söhbətlər silinir, «Hamısı»nda isə qruplar da
   * daxil olmaqla hər şey. Qarşı tərəfdə mesajlar qalır; qrupdan çıxılmır.
   */
  const [wipeBusy, setWipeBusy] = useState(false);
  const deleteAllThreads = async () => {
    const total = visibleChats.length;
    if (!total) { toast("Silinəcək söhbət yoxdur", "info"); return; }
    const what = segTab === "PAID" ? "BÜTÜN ÖDƏNİŞLİ (Rəy) söhbətləri" : "BÜTÜN ödənişsiz söhbətlər (qruplar daxil)";
    if (!confirm(`${what} sizdə silinsin? (${total} söhbət)\n\nQarşı tərəfdə mesajlar qalacaq, qruplardan çıxmırsınız.`)) return;
    setWipeBusy(true);
    try {
      const qs = new URLSearchParams();
      qs.set("segment", segTab);
      qs.set("scope", segTab === "PAID" ? "direct" : "all");
      const r = await fetch(`${API}/messages/threads/all?${qs.toString()}`, { method: "DELETE", headers })
        .then((x) => x.json()).catch(() => null);
      if (!r?.success) { toast(r?.message || t('error'), 'error'); return; }
      setActive(null); setMessages([]);
      await fetchAll();
      toast(`${total} söhbət silindi ✓`, "success");
    } finally { setWipeBusy(false); }
  };

  // ── Çoxlu seçim ──
  const exitSelect = () => { setSelMode(false); setSelIds(new Set()); };
  const startSelect = (msg?: any) => {
    setSelectedMsg(null); setSelMode(true);
    setSelIds(new Set(msg && !msg.deletedAt ? [msg.id] : []));
  };
  const toggleSel = (id: number) => setSelIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectable = messages.filter((m) => m.id > 0);
  const allSelected = selectable.length > 0 && selectable.every((m) => selIds.has(m.id));
  const selectAll = () => setSelIds(allSelected ? new Set() : new Set(selectable.map((m) => m.id)));
  const selMsgs = messages.filter((m) => selIds.has(m.id));
  // «Hamı üçün» yalnız hamısı MƏNİM və silinməmiş mesajlar olduqda.
  const canDeleteForAll = selMsgs.length > 0 && selMsgs.every((m) => m.senderId === user?.id && !m.deletedAt);
  // Seçilmiş mesajları sil: mode 'me' — yalnız məndə; 'everyone' — hamı üçün.
  const bulkDelete = async (mode: "me" | "everyone") => {
    const ids = [...selIds];
    if (!ids.length) return;
    const q = mode === "everyone"
      ? `${ids.length} mesaj HAMI ÜÇÜN silinsin? Qarşı tərəf də görməyəcək.`
      : `${ids.length} mesaj sizdə silinsin? (Qarşı tərəfdə qalacaq)`;
    if (!confirm(q)) return;
    setBulkBusy(true);
    try {
      for (let i = 0; i < ids.length; i += 500) {
        const r = await fetch(`${API}/messages/bulk-delete`, { method: "POST", headers, body: JSON.stringify({ ids: ids.slice(i, i + 500), mode }) })
          .then((x) => x.json()).catch(() => null);
        if (!r?.success) { toast(r?.message || t('error'), 'error'); return; }
      }
      const set = new Set(ids);
      if (mode === "me") setMessages((prev) => prev.filter((x) => !set.has(x.id)));
      else setMessages((prev) => prev.map((x) => set.has(x.id) ? { ...x, deletedAt: new Date().toISOString(), content: "", reactions: [], type: "TEXT" } : x));
      toast(`${ids.length} mesaj silindi ✓`, "success");
      exitSelect(); fetchAll();
    } finally { setBulkBusy(false); }
  };
  // Açıq söhbət dəyişəndə seçim sıfırlansın.
  useEffect(() => { setSelMode(false); setSelIds(new Set()); }, [active?.type, active?.id, active?.segment]);

  // «Ödənişli» söhbət: son Rəy təklifinin vəziyyəti (🔒 / qəbul / qarşı təklif). Status dəyişəndə
  // chat-a sistem mesajı düşür — ona görə mesaj sayı dəyişəndə yenidən oxunur.
  useEffect(() => {
    if (!active || active.type === "offer") return;
    if (active.type !== "direct" || active.segment !== "PAID") { setActiveConsult(null); return; }
    const cid = [...messages].reverse().find((m) => m.consultationId)?.consultationId;
    if (!cid) return;
    fetch(`${API}/consultations/${cid}`, { headers }).then((r) => r.json()).then((d) => { if (d?.success) setActiveConsult(d.session); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.key, active?.type, messages.length]);
  const onConsultChange = (x: any) => {
    setActiveConsult(x);
    fetchAll();
    if (active?.type === "offer") setActive((a: any) => a && { ...a, consultation: x });
    else if (active) fetch(threadUrl(active), { headers }).then((r) => r.json()).then((d) => { setMessages(d.messages || []); scrollToEnd(); }).catch(() => {});
  };

  // Ödənişdən qayıdış: /?consult=<id>&paid=success|failed → həmin söhbəti aç.
  useEffect(() => {
    if (!isLoggedIn || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const cid = parseInt(sp.get("consult") || "");
    if (!(cid > 0)) return;
    const paid = sp.get("paid");
    window.history.replaceState({}, "", window.location.pathname);
    setSegTab("PAID");
    if (paid === "success") toast("Ödəniş qəbul edildi ✓", "success");
    else if (paid) toast("Ödəniş tamamlanmadı — təklif göndərilmədi", "error");
    // Şlüzün təsdiqi (callback) bir neçə saniyə gecikə bilər — ödəniş görünənə qədər təkrar yoxla.
    let tries = 0, opened = false;
    const load = () => fetch(`${API}/consultations/${cid}`, { headers }).then((r) => r.json()).then((d) => {
      const x = d?.session;
      if (!x) return;
      const otherId = x.role === "buyer" ? x.professionalId : x.buyerId;
      if (!opened || (otherId && x.paymentStatus === "PAID")) {
        if (otherId) openChat({ type: "direct", id: otherId, name: "", segment: "PAID", key: `${otherId}:PAID` });
        else openChat(offerChat({ ...x, professional: null }));
        opened = true;
      }
      setActiveConsult(x);
      if (paid === "success" && x.paymentStatus !== "PAID" && ++tries < 8) setTimeout(load, 2500);
      else fetchAll();
    }).catch(() => {});
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn]);

  // ── Zənglər ──
  const fetchCalls = async () => {
    if (!token) return;
    setCallsLoading((v) => v || calls.length === 0);
    try {
      const r = await fetch(`${API}/me/calls`, { headers }).then((x) => x.json()).catch(() => null);
      if (r?.success) { setCalls(r.calls || []); setMissedCalls(r.missedCount || 0); }
    } finally { setCallsLoading(false); }
  };
  fetchCallsRef.current = fetchCalls;
  useEffect(() => { if (token) fetchCalls(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearCalls = async (ids?: number[]) => {
    if (!ids && !confirm("Bütün zəng tarixçəsi sizdə silinsin?")) return;
    const r = await fetch(`${API}/me/calls/clear`, { method: "POST", headers, body: JSON.stringify(ids ? { ids } : {}) })
      .then((x) => x.json()).catch(() => null);
    if (!r?.success) { toast(r?.message || t('error'), 'error'); return; }
    if (ids) setCalls((prev) => prev.filter((c) => !ids.includes(c.id)));
    else setCalls([]);
    fetchCalls();
  };
  // Yeni buraxılmış zənglər nişanı — «Zənglər» açılanda sıfırlanır (WhatsApp kimi).
  const [callsSeenAt, setCallsSeenAt] = useState<number>(() => {
    try { return Number(localStorage.getItem("callsSeenAt") || 0); } catch { return 0; }
  });
  const markCallsSeen = () => { const n = Date.now(); setCallsSeenAt(n); try { localStorage.setItem("callsSeenAt", String(n)); } catch {} };
  const newMissed = calls.filter((c) => c.missed && !c.outgoing && new Date(c.createdAt).getTime() > callsSeenAt).length;
  const visibleCalls = callFilter === "missed" ? calls.filter((c) => c.missed) : calls;
  const callDay = (iso: string) => {
    const d = new Date(iso); const now = new Date();
    const y = new Date(now); y.setDate(now.getDate() - 1);
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return `Bu gün, ${time}`;
    if (d.toDateString() === y.toDateString()) return `Dünən, ${time}`;
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}, ${time}`;
  };

  // Söhbətdəki şəxsi kontaktlarıma əlavə et (userId ilə — telefon bilinməsə də işləyir, WhatsApp üslubu).
  const saveContact = async () => {
    if (!active || active.type !== "direct") return;
    const name = (prompt("Kontakt adı:", active.name) ?? active.name)?.trim() || active.name;
    try {
      const res = await fetch(`${API}/me/contacts/from-user`, { method: "POST", headers, body: JSON.stringify({ userId: active.id, name }) });
      const d = await res.json();
      if (res.ok && d.success) {
        setContactUserIds((s) => new Set(s).add(active.id));
        if (active.phone) setContactDigits((s) => new Set(s).add(onlyDigits(active.phone)));
        toast(d.already ? "Artıq kontaktlarınızdadır" : "Kontaktlara əlavə edildi ✓", "success");
      } else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  // İstifadəçini blokla / blokdan çıxar.
  // `target` verilməyəndə açıq söhbətin tərəfi; siyahıdakı ox menyusu öz sətrini ötürür.
  const toggleBlock = async (target?: any) => {
    const who = target?.type ? target : active;
    if (!who || who.type !== "direct") return;
    const blocked = blockedIds.has(who.id);
    if (!blocked && !confirm(`${who.name} adlı istifadəçini bloklamaq istəyirsiniz? Bir-birinizə mesaj göndərə bilməyəcəksiniz.`)) return;
    try {
      const res = await fetch(`${API}/me/block/${who.id}`, { method: blocked ? "DELETE" : "POST", headers });
      if (res.ok) {
        setBlockedIds((s) => { const n = new Set(s); if (blocked) n.delete(who.id); else n.add(who.id); return n; });
        toast(blocked ? "Blokdan çıxarıldı ✓" : "Bloklandı ✓", "success");
      } else toast(t("error"), "error");
    } catch { toast(t("error"), "error"); }
  };
  const reactToMessage = async (msg: any, emoji: string) => {
    setSelectedMsg(null);
    try {
      const res = await fetch(`${API}/messages/${msg.id}/react`, { method: "POST", headers, body: JSON.stringify({ emoji }) });
      const d = await res.json();
      if (res.ok && d.success) setMessages((prev) => prev.map((x) => x.id === msg.id ? { ...x, reactions: d.reactions } : x));
    } catch { toast(t('error'), 'error'); }
  };

  // ── Qrup əməliyyatları ──
  const openGroupModal = () => {
    setGroupName(""); setGroupSelected([]);
    fetch(`${API}/me/contacts`, { headers }).then((r) => r.json())
      .then((d) => { const list = d.contacts || (Array.isArray(d) ? d : []); setGroupContacts(list.filter((c: any) => c.user)); setGroupModalOpen(true); })
      .catch(() => toast(t('error'), 'error'));
  };
  const toggleGroupMember = (uid: number) => setGroupSelected((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]);
  const createGroup = async () => {
    if (!groupName.trim()) { toast("Qrup adı yazın", "error"); return; }
    try {
      const res = await fetch(`${API}/groups`, { method: "POST", headers, body: JSON.stringify({ name: groupName.trim(), memberIds: groupSelected }) });
      const d = await res.json();
      if (res.ok && d.success) { setGroupModalOpen(false); fetchGroups(); openChat({ type: "group", id: d.group.id, name: d.group.name, memberCount: d.group.members.length }); }
      else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  const openInfo = () => {
    if (active?.type !== "group") return;
    // Qrup məlumatı + kontaktları paralel yüklə (üzv əlavə etmək üçün kontakt siyahısı lazımdır).
    fetch(`${API}/groups/${active.id}`, { headers }).then((r) => r.json())
      .then((d) => { if (d.success) { setGroupInfo(d.group); setAddMemberMode(false); setInfoOpen(true); } })
      .catch(() => toast(t('error'), 'error'));
    fetch(`${API}/me/contacts`, { headers }).then((r) => r.json())
      .then((d) => { const list = d.contacts || (Array.isArray(d) ? d : []); setGroupContacts(list.filter((c: any) => c.user)); })
      .catch(() => {});
  };
  // Peşə qrupunda admin yoxdur — idarəetmə düymələri görünmür.
  const amIAdmin = () => groupInfo?.kind !== "PRO_CITY" && groupInfo?.members?.find((m: any) => m.userId === user?.id)?.role === "ADMIN";
  const removeMember = async (uid: number) => {
    if (!groupInfo) return;
    try {
      const res = await fetch(`${API}/groups/${groupInfo.id}/members/${uid}`, { method: "DELETE", headers });
      if (res.ok) { const d = await fetch(`${API}/groups/${groupInfo.id}`, { headers }).then((r) => r.json()); setGroupInfo(d.group); fetchGroups(); }
      else toast(t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  const addMember = async (uid: number) => {
    if (!groupInfo) return;
    try {
      const res = await fetch(`${API}/groups/${groupInfo.id}/members`, { method: "POST", headers, body: JSON.stringify({ memberIds: [uid] }) });
      const d = await res.json();
      if (res.ok && d.success) { setGroupInfo(d.group); fetchGroups(); }
      else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  const setMemberRole = async (uid: number, role: "ADMIN" | "MEMBER") => {
    if (!groupInfo) return;
    try {
      const res = await fetch(`${API}/groups/${groupInfo.id}/members/${uid}`, { method: "PATCH", headers, body: JSON.stringify({ role }) });
      const d = await res.json();
      if (res.ok && d.success) { setGroupInfo(d.group); fetchGroups(); }
      else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  const leaveGroup = async () => {
    if (!groupInfo || !user) return;
    if (!confirm("Qrupdan çıxmaq istəyirsiniz?")) return;
    try {
      const res = await fetch(`${API}/groups/${groupInfo.id}/members/${user.id}`, { method: "DELETE", headers });
      if (res.ok) { setInfoOpen(false); setActive(null); setMessages([]); fetchGroups(); }
      else toast(t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };
  const renameGroup = async () => {
    if (!groupInfo) return;
    const name = prompt("Yeni qrup adı:", groupInfo.name);
    if (!name?.trim()) return;
    try {
      const res = await fetch(`${API}/groups/${groupInfo.id}`, { method: "PATCH", headers, body: JSON.stringify({ name: name.trim() }) });
      const d = await res.json();
      if (res.ok && d.success) { setGroupInfo(d.group); setActive((a: any) => a ? { ...a, name: name.trim() } : a); fetchGroups(); }
      else toast(d.message || t('error'), 'error');
    } catch { toast(t('error'), 'error'); }
  };

  if (authLoading || !isLoggedIn) {
    return <div className="min-h-[calc(100vh-64px)] flex items-center justify-center"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  // Qarşı tərəf təklifi qəbul edənə qədər ödənişli söhbətdə yazmaq olmur (🔒).
  const chatLocked = !!active && (active.type === "offer" || (active.segment === "PAID" && !!activeConsult && activeConsult.status !== "ACTIVE"));
  const typeColor = (type: string) => type === "MECHANIC" ? "from-green-500 to-emerald-600" : type === "PARTS_SELLER" ? "from-purple-500 to-violet-600" : "from-blue-500 to-blue-600";

  const ticks = (msg: any) => {
    if (msg.pending) return <span className="opacity-80" title="Gözləyir — platformaya qoşulanda çatacaq">🕓</span>;
    if (msg.read) return <span className="text-sky-300" title="Oxundu">✓✓</span>;
    if (msg.deliveredAt) return <span className="opacity-70" title="Çatdırıldı">✓✓</span>;
    return <span className="opacity-70" title="Göndərildi">✓</span>;
  };

  const previewText = (m: any) => {
    if (!m) return "";
    if (m.deletedAt) return "🚫 silinmiş mesaj";
    switch (m.type) {
      case "IMAGE": return "📷 Şəkil";
      case "VIDEO": return "🎥 Video mesaj";
      case "AUDIO": return "🎤 Səs mesajı";
      case "FILE": return `📄 ${m.mediaName || "Fayl"}`;
      case "CONTACT": return `👤 ${m.mediaName || "Kontakt"}`;
      case "LOCATION": return "📍 Konum";
      case "CALL": return `${m.callKind === "video" ? "🎥 Görüntülü" : "📞 Səsli"} zəng`;
      default: return m.content?.slice(0, 40) || "";
    }
  };

  // Zəng müddəti — "45 saniyə" / "5 dəq" / "1 dəq 30 san".
  const callDurationText = (sec: number) => {
    if (!sec || sec < 1) return "";
    if (sec < 60) return `${sec} saniyə`;
    const m = Math.floor(sec / 60), s = sec % 60;
    return s ? `${m} dəq ${s} san` : `${m} dəq`;
  };

  const reactionChips = (msg: any) => {
    if (!msg.reactions?.length) return null;
    const counts: Record<string, number> = {}; let mine = "";
    for (const r of msg.reactions) { counts[r.emoji] = (counts[r.emoji] || 0) + 1; if (r.userId === user?.id) mine = r.emoji; }
    return (
      <div className="flex gap-1 mt-1 flex-wrap">
        {Object.entries(counts).map(([emoji, n]) => (
          <button key={emoji} onClick={() => reactToMessage(msg, emoji)} className={`text-[11px] px-1.5 py-0.5 rounded-full border ${mine === emoji ? "bg-orange-500/20 border-orange-500/40" : "bg-input-bg border-input-border"}`}>
            {emoji}{n > 1 ? ` ${n}` : ""}
          </button>
        ))}
      </div>
    );
  };

  const renderBody = (msg: any, deleted: boolean) => {
    if (deleted) return <p>🚫 Bu mesaj silindi</p>;
    const url = imgUrl(msg.mediaUrl);
    switch (msg.type) {
      case "IMAGE": return (<>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="şəkil" onClick={(e) => { e.stopPropagation(); window.open(url, "_blank"); }} className="rounded-xl max-h-64 max-w-full cursor-pointer" />
        {msg.content && <p className="mt-1">{msg.content}</p>}
      </>);
      case "VIDEO": return (<>
        <video src={url} controls playsInline onClick={(e) => e.stopPropagation()} className="rounded-xl max-h-64 max-w-full" />
        {msg.content && <p className="mt-1">{msg.content}</p>}
      </>);
      case "AUDIO": return (<>
        <audio src={url} controls onClick={(e) => e.stopPropagation()} className="max-w-[230px]" />
        {msg.content && <p className="mt-1">{msg.content}</p>}
      </>);
      case "FILE": return (
        <a href={url} target="_blank" rel="noreferrer" download={msg.mediaName} onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 hover:underline">
          <span className="text-xl">📄</span>
          <span className="min-w-0"><span className="block truncate max-w-[180px]">{msg.mediaName || "Fayl"}</span>{msg.mediaSize ? <span className="text-[10px] opacity-70">{(msg.mediaSize / 1024).toFixed(0)} KB</span> : null}{msg.content ? <span className="block mt-0.5">{msg.content}</span> : null}</span>
        </a>
      );
      case "CONTACT": return (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center text-lg">👤</span>
            <div className="min-w-0"><p className="font-semibold truncate">{msg.mediaName}</p><p className="text-[11px] opacity-80">{msg.contactPhone}</p></div></div>
          <div className="flex gap-2 mt-0.5">
            {msg.contactUserId ? <button onClick={(e) => { e.stopPropagation(); openChat({ type: "direct", id: msg.contactUserId, name: msg.mediaName, segment: "PERSONAL", key: `${msg.contactUserId}:PERSONAL` }); }} className="text-[11px] underline">💬 Chat</button>
              : <a href={`tel:${msg.contactPhone}`} onClick={(e) => e.stopPropagation()} className="text-[11px] underline">📞 Zəng et</a>}
          </div>
        </div>
      );
      case "LOCATION": {
        const lat = msg.latitude, lng = msg.longitude;
        const mapsHref = `https://www.google.com/maps?q=${lat},${lng}`;
        return (
          <a href={mapsHref} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-3 w-[230px] max-w-full">
            <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center text-2xl shrink-0">📍</span>
            <span className="min-w-0">
              <span className="block font-semibold">Paylaşılan konum</span>
              <span className="block text-[11px] opacity-80 underline">Xəritədə aç</span>
              {msg.content ? <span className="block text-[11px] opacity-80 truncate">{msg.content}</span>
                : <span className="block text-[10px] opacity-70">{Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}</span>}
            </span>
          </a>
        );
      }
      case "CALL": {
        const outgoing = msg.senderId === user?.id;
        const answered = msg.callStatus === "ANSWERED";
        const isVideo = msg.callKind === "video";
        const missedIncoming = !answered && !outgoing;
        const sub = answered ? callDurationText(msg.mediaDuration || 0) : (outgoing ? "Cavab verilmədi" : "Buraxılmış zəng");
        return (
          <div className="flex items-center gap-3 min-w-[170px]">
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-lg ${missedIncoming ? "bg-red-500/20" : "bg-white/15"}`}>
              {isVideo ? "🎥" : "📞"}
            </span>
            <div className="min-w-0">
              <p className="font-semibold flex items-center gap-1">
                <span className={`text-xs ${missedIncoming ? "text-red-500" : "opacity-70"}`}>{outgoing ? "↗" : "↙"}</span>
                {isVideo ? "Görüntülü zəng" : "Səsli zəng"}
              </p>
              <p className={`text-[11px] ${missedIncoming ? "text-red-500 font-medium" : "opacity-80"}`}>{sub}</p>
            </div>
          </div>
        );
      }
      default: return <p className="whitespace-pre-wrap break-words">{linkify(msg.content)}</p>;
    }
  };

  // Mətn + media (şəkil/video/səs/fayl) redaktə oluna bilər — media üçün başlıq (caption) dəyişir.
  const canEdit = (m: any) => m?.senderId === user?.id && !m.deletedAt && (!m.type || ["TEXT", "IMAGE", "VIDEO", "AUDIO", "FILE"].includes(m.type));

  // "Chat" başlığı legv edildi — onsuz da chat olduğu bəllidir; header
  // (Chat/Kontaktlar tabları) yuxarı qalxsın deyə üst boşluq azaldıldı.
  return (
    // Chat tam ekranı tutur — sağ/sol boşluq yoxdur, hündürlük ekrana oturur.
    // Əvvəl `max-w-5xl` idi: geniş monitorda söhbət ortada dar zolaq kimi
    // qalırdı, sağ "Təsvir" paneli üçün isə ümumiyyətlə yer yox idi.
    <div className={`chat-root ${side ? "is-side w-[21rem] shrink-0 sticky top-0 self-start px-3 py-3" : "w-full min-w-0 px-0 sm:px-3 pt-0 sm:pt-3 pb-0 sm:pb-3"}`}>
      {/* Platformada olmayan şəxsdən Rəy istə — o qoşulanda sorğu «Ödənişli»yə düşür */}
      {offerTarget && <OfferModal target={offerTarget} onClose={() => setOfferTarget(null)} />}

      <div ref={attachBox} className={`surface overflow-hidden flex chat-shell ${active || aiOpen ? "chat-active-mobile" : ""}`}>
        {/* Sol panel */}
        {/* Sol panel — masaüstündə daha geniş: söhbət sətrində məhsul adı,
            son mesaj və satıcı adı sığsın deyə 320px azlıq edirdi. */}
        <div className={side ? "flex flex-col w-full min-w-0" : `${active || aiOpen ? 'hidden sm:flex' : 'flex'} flex-col w-full sm:w-80 lg:w-96 xl:w-[21rem] border-r border-card-border shrink-0`}>
          <div className={`px-2 pb-2 pt-1 border-b border-card-border ${searchFill ? "flex-1 min-h-0 flex flex-col" : ""}`}>
            {/* ── ƏSAS BÖLMƏLƏR: Söhbətlər / Zənglər (WhatsApp üslubu) ── */}
            {(
              <div className="flex items-end gap-1">
              <div className="chat-sections flex-1 min-w-0" role="tablist" aria-label="Çat bölmələri">
                <button onClick={() => { if (sideTab === "calls") markCallsSeen(); setSideTab("chats"); }} role="tab" aria-selected={sideTab === "chats"}
                  className={`chat-section ${sideTab === "chats" ? "is-active" : ""}`}>
                  <Ico.Chat className="w-[18px] h-[18px]" />Söhbətlər
                  {segUnread("FREE") + segUnread("PAID") > 0 && sideTab !== "chats" && <span className="seg-badge">{Math.min(99, segUnread("FREE") + segUnread("PAID"))}</span>}
                </button>
                <button onClick={() => { setSideTab("calls"); markCallsSeen(); fetchCalls(); }} role="tab" aria-selected={sideTab === "calls"}
                  className={`chat-section ${sideTab === "calls" ? "is-active" : ""}`}>
                  <Ico.Phone className="w-[18px] h-[18px]" />Zənglər
                  {newMissed > 0 && sideTab !== "calls" && <span className="seg-badge">{newMissed > 99 ? "99+" : newMissed}</span>}
                </button>
                <button onClick={() => { if (sideTab === "calls") markCallsSeen(); setSideTab("status"); }} role="tab" aria-selected={sideTab === "status"}
                  className={`chat-section ${sideTab === "status" ? "is-active" : ""}`}>
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="3.2" /><path d="M12 3a9 9 0 0 1 7.8 4.5M21 12a9 9 0 0 1-4.5 7.8M12 21a9 9 0 0 1-7.8-4.5M3 12a9 9 0 0 1 4.5-7.8" /></svg>Status
                  {statusUnseen > 0 && sideTab !== "status" && <span className="seg-badge">{statusUnseen > 99 ? "99+" : statusUnseen}</span>}
                </button>
                <button onClick={() => { if (sideTab === "calls") markCallsSeen(); setSideTab("contacts"); }} role="tab" aria-selected={sideTab === "contacts"}
                  className={`chat-section ${sideTab === "contacts" ? "is-active" : ""}`}>
                  <Ico.Users className="w-[18px] h-[18px]" />Kontaktlar
                </button>
              </div>
              {/* Telefonda yuxarı başlıq yoxdur — bildirişlər buradadır. */}
              {!side && <span className="md:hidden shrink-0 pb-0.5"><NotificationBell light /></span>}
              </div>
            )}
            {sideTab === "calls" && (
              <div className="flex items-center gap-2 mt-2.5 px-1">
                {([["all", "Hamısı"], ["missed", "Buraxılmış"]] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setCallFilter(k)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${callFilter === k ? "bg-[var(--brand-soft)] text-[var(--brand-to)] border-transparent" : "border-card-border text-muted hover:text-foreground"}`}>
                    {label}{k === "missed" && missedCalls > 0 ? ` · ${missedCalls}` : ""}
                  </button>
                ))}
                <span className="flex-1" />
                {calls.length > 0 && (
                  <button onClick={() => clearCalls()} className="text-xs text-red-500 hover:underline flex items-center gap-1">
                    <Ico.Trash className="w-3.5 h-3.5" />Tarixçəni təmizlə
                  </button>
                )}
              </div>
            )}
            {sideTab === "chats" && (
              <>
                {/* Şəxs axtarışı — əvvəl söhbətlərdə, sonra sosial mediada.
                    Ana səhifə axtarışından bura köçürüldü (orada yalnız məhsul qaldı). */}
                <div className={`mt-2 ${searchFill ? "flex-1 min-h-0 flex flex-col" : ""}`}>
                  <ChatPeopleSearch onActiveChange={setPeopleSearch} onPendingSocial={(t) => { if (t.kind === "social") setOfferTarget({ kind: "social", platform: t.platform, url: t.url, name: t.name, avatar: t.avatar }); }}
                    people={(() => {
                      // Söhbətlər + kontaktlar (təkrarsız).
                      const rows: { id: number; name: string; avatar?: string | null; sub?: string }[] = chatList
                        .filter((c: any) => c.type === "direct")
                        .map((c: any) => ({ id: c.id, name: c.name, avatar: c.avatar, sub: c.partnerType || undefined }));
                      const seen = new Set(rows.map((r: any) => r.id));
                      for (const c of contactPeople) if (!seen.has(c.id)) { rows.push(c); seen.add(c.id); }
                      return rows;
                    })()}
                    onOpenChat={(p) => {
                      // «İş» sekməsindən açılan söhbət İŞ axınında qalsın —
                      // əvvəl hər halda PERSONAL açılırdı.
                      const seg: Seg = "PERSONAL";
                      openChat({ type: "direct", id: p.id, name: p.name, avatar: p.avatar, segment: seg, key: `${p.id}:${seg}` });
                    }}
                  />
                </div>

                {/* ── SEQMENT: şəxsi / iş ──
                    Eyni şəxs həm dost, həm müştəri ola bilər. Məhsul və ya
                    biznes obyekti üzərindən gələn yazışma ayrı sətirdə durur ki,
                    satış mesajı şəxsi söhbətlə qarışmasın. */}
                {!searchFill && <div className="flex items-center gap-1.5 mt-2.5 px-1" role="tablist" aria-label="Söhbət növü">
                  {([
                    { k: "FREE" as const, label: "Ödənişsiz", n: segUnread("FREE") },
                    { k: "PAID" as const, label: "Ödənişli", n: segUnread("PAID") },
                  ]).map((s) => (
                    <button key={s.k} onClick={() => setSegTab(s.k)} role="tab" aria-selected={segTab === s.k}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${segTab === s.k ? "bg-[var(--brand-soft)] text-[var(--brand-to)] border-transparent" : "border-card-border text-muted hover:text-foreground"}`}>
                      {s.label}{s.n > 0 ? ` · ${s.n > 99 ? "99+" : s.n}` : ""}
                    </button>
                  ))}
                  {/* Başlıq sətri və «+» ləğv olundu — yeni qrup və toplu silmə bu menyudadır. */}
                  <div className="relative ml-auto">
                    <button onClick={() => setNewMenuOpen((v) => !v)} title="Daha çox" aria-label="Daha çox" aria-expanded={newMenuOpen}
                      className="w-8 h-8 rounded-full text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center">
                      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
                    </button>
                {newMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setNewMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-52 bg-card border border-card-border rounded-xl shadow-xl overflow-hidden z-50">
                      <button onClick={() => { setNewMenuOpen(false); openGroupModal(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-input-bg text-left">
                        <Ico.Plus className="w-4 h-4 text-muted" />Yeni qrup
                      </button>
                      {/* Toplu silmə — əvvəl söhbətləri yalnız bir-bir silmək olurdu. */}
                      <button onClick={() => { setNewMenuOpen(false); deleteAllThreads(); }} disabled={wipeBusy}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-red-500/10 text-red-500 text-left border-t border-card-border disabled:opacity-50">
                        <Ico.Trash className="w-4 h-4" />
                        {wipeBusy ? "silinir…" : segTab === "PAID" ? "Ödənişli söhbətləri sil" : "Ödənişsiz söhbətləri sil"}
                      </button>
                    </div>
                  </>
                )}
                  </div>
                </div>}
              </>
            )}
          </div>

          {/* Kontaktdan açılan söhbət ŞƏXSİdir — biznes axını yalnız
              məhsul/obyekt üzərindən başlayır. */}
          {sideTab === "status" ? (
            <StatusPanel onUnseen={setStatusUnseen}
              onMessage={(u) => { setSideTab("chats"); openChat({ type: "direct", id: u.id, name: u.name || "", avatar: u.avatar, segment: "PERSONAL", key: `${u.id}:PERSONAL` }); }} />
          ) : sideTab === "contacts" ? (
            <div className="relative flex-1 min-h-0 flex flex-col">
              <ContactsPanel showAdd={contactAdd} onShowAdd={setContactAdd} onMessage={(u) => openChat({ type: "direct", id: u.id, name: u.name, segment: "PERSONAL", key: `${u.id}:PERSONAL` })}
                onPending={(c) => openChat(pendingChat({ kind: "phone", phone: c.phone, name: c.name }))} />
            </div>
          ) : sideTab === "calls" ? (
            <div className="flex-1 overflow-y-auto">
              {callsLoading ? (
                <div className="flex justify-center py-10"><div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
              ) : visibleCalls.length === 0 ? (
                <div className="text-center py-12 px-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-input-bg flex items-center justify-center text-muted mb-3"><Ico.Phone className="w-6 h-6" /></div>
                  <p className="text-muted text-sm">{callFilter === "missed" ? "Buraxılmış zəng yoxdur" : "Zəng tarixçəsi boşdur — söhbətdən səsli və ya görüntülü zəng edə bilərsiniz."}</p>
                </div>
              ) : (
                visibleCalls.map((c) => {
                  const peer = { id: c.partner.id, name: c.partner.name, avatar: c.partner.avatar };
                  const status = c.missed ? (c.outgoing ? "Cavab verilmədi" : "Buraxılmış") : (c.duration ? callDurationText(c.duration) : "");
                  return (
                    <div key={c.id} className="group flex items-center gap-3 px-3 py-2.5 border-b border-card-border/30 hover:bg-input-bg/50 transition-colors">
                      <button onClick={() => openChat({ type: "direct", id: peer.id, name: peer.name, avatar: peer.avatar, partnerType: c.partner.type, segment: "PERSONAL", key: `${peer.id}:PERSONAL` })}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left" title="Söhbəti aç">
                        <Avatar name={peer.name} src={peer.avatar} className="w-11 h-11" gradient={typeColor(c.partner.type)} />
                        <div className="min-w-0">
                          <p className={`font-medium text-sm truncate ${c.missed && !c.outgoing ? "text-red-500" : ""}`}>{peer.name}</p>
                          <p className="text-xs text-muted flex items-center gap-1 truncate">
                            <span className={`font-bold ${c.missed ? "text-red-500" : "text-green-500"}`}>{c.outgoing ? "↗" : "↙"}</span>
                            {c.kind === "video" ? <Ico.Video className="w-3 h-3" /> : <Ico.Phone className="w-3 h-3" />}
                            <span className="truncate">{callDay(c.createdAt)}{status ? ` · ${status}` : ""}</span>
                          </p>
                        </div>
                      </button>
                      <button onClick={() => clearCalls([c.id])} title="Tarixçədən sil"
                        className="w-8 h-8 rounded-full text-muted hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <Ico.Trash className="w-4 h-4" />
                      </button>
                      <button onClick={() => startCall(peer, c.kind === "video" ? "video" : "audio")} title={c.kind === "video" ? "Görüntülü zəng et" : "Səsli zəng et"}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${c.kind === "video" ? "bg-blue-500/10 text-blue-500 hover:bg-blue-500/20" : "bg-green-500/10 text-green-500 hover:bg-green-500/20"}`}>
                        {c.kind === "video" ? <Ico.Video className="w-4.5 h-4.5" /> : <Ico.Phone className="w-4.5 h-4.5" />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
          <div className={searchFill ? "hidden" : "flex-1 overflow-y-auto"}>
            {/* AI köməkçi — siyahının başında adi söhbət kimi */}
            <button type="button" hidden={inArchive} onClick={() => { setActive(null); setAiOpen(true); if (side) router.push("/"); }}
              className={`chat-row ${aiOpen && !active && !side ? "is-active" : ""}`}>
              <span className="w-12 h-12 shrink-0 rounded-full brand-gradient text-white flex items-center justify-center text-xl" aria-hidden>✨</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-[15px] leading-tight truncate">AI köməkçi</span>
                <span className="block text-[13px] text-muted truncate mt-0.5">Sualınızı yazın — kömək edim</span>
              </span>
            </button>
            {/* ── Peşə qrupları: qoşulma / çıxma təklifləri ── */}
            {segTab !== "PAID" && proInfo && (proInfo.leaveSuggestions?.length > 0 || proInfo.joinable?.some((j: any) => !j.optedOut)) && (
              <div className="m-2 rounded-2xl overflow-hidden border border-[var(--brand-to)]/25">
                <div className="brand-band px-3 py-2">
                  <p className="brand-band-kicker">tradixai · peşə qrupları</p>
                  <p className="text-[13px] font-bold leading-tight">Şəhərinizdəki həmkarlarınız</p>
                </div>
                <div className="p-2 space-y-1.5 bg-card">
                  {proInfo.leaveSuggestions.map((sg: any) => (
                    <div key={`l${sg.conversationId}`} className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5">
                      <p className="text-[12px]">
                        {sg.reason === "CITY" ? "📍 Şəhəriniz dəyişib" : "🎓 İxtisasınız dəyişib"} — <b>«{sg.name}»</b> qrupundan çıxmaq istəyirsiniz?
                      </p>
                      <div className="flex gap-1.5 mt-1.5">
                        <button disabled={!!proBusy} onClick={() => { if (confirm(`«${sg.name}» qrupundan çıxmaq istəyirsiniz?`)) proAction(`l${sg.conversationId}`, `/me/pro-groups/${sg.conversationId}/leave`, undefined, "Qrupdan çıxdınız"); }}
                          className="px-3 py-1 rounded-lg bg-red-500 text-white text-[11.5px] font-semibold disabled:opacity-50">Çıx</button>
                        <button disabled={!!proBusy} onClick={() => proAction(`k${sg.conversationId}`, `/me/pro-groups/${sg.conversationId}/keep`)}
                          className="px-3 py-1 rounded-lg bg-input-bg border border-input-border text-[11.5px] font-semibold disabled:opacity-50">Qal</button>
                      </div>
                    </div>
                  ))}
                  {proInfo.joinable.filter((j: any) => !j.optedOut).map((j: any) => (
                    <div key={`j${j.profession}`} className="flex items-center gap-2 rounded-xl bg-[var(--brand-soft)] p-2.5">
                      <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] text-white flex items-center justify-center shrink-0">🎓</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-bold truncate">{j.city} · {j.profession}</p>
                        <p className="text-[10.5px] text-muted">{j.memberCount ? `${j.memberCount} həmkar` : "İlk siz olun — qrup yaranacaq"}</p>
                      </div>
                      <button disabled={!!proBusy} onClick={() => proAction(`j${j.profession}`, "/me/pro-groups/join", { profession: j.profession }, "Qrupa qoşuldunuz ✓")}
                        className="px-3 py-1.5 rounded-lg text-white text-[11.5px] font-semibold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] disabled:opacity-50">
                        {proBusy === `j${j.profession}` ? "…" : "Qoşul"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {inArchive ? (
              <button type="button" onClick={() => setShowArchived(false)} className="chat-row text-sm font-semibold">
                <svg className="w-5 h-5 text-muted" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                <span className="flex-1">Arxiv</span>
                <span className="text-xs font-normal text-muted">{archivedCount} söhbət</span>
              </button>
            ) : archivedCount > 0 && (
              <button type="button" onClick={() => setShowArchived(true)} className="chat-row text-sm text-muted hover:text-foreground">
                <span className="w-12 flex justify-center shrink-0"><ArchiveIcon className="w-5 h-5" /></span>
                <span className="flex-1 font-semibold">Arxiv</span>
                <span className="text-xs tabular-nums">{archivedCount}</span>
              </button>
            )}
            {loading ? (
              <div className="flex justify-center py-10"><div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
            ) : visibleChats.length === 0 ? (
              <div className="text-center py-10 px-4">
                <p className="text-muted text-sm">
                  {chatList.length === 0 ? t("noMessages")
                    : segTab === "PAID" ? "Ödənişli söhbət yoxdur — «Rəy» (konsultasiya) ilə başlayan yazışmalar burada görünəcək."
                    : "Bu bölmədə söhbət yoxdur."}
                </p>
              </div>
            ) : (
              visibleChats.map((chat) => (
                <div key={`${chat.type}-${chat.key}`} role="button" tabIndex={0} onClick={() => openChat(chat)}
                  className={`group chat-row relative cursor-pointer ${sameChat(active, chat) && !side ? "is-active" : ""}`}>
                  {/* Şəkil: İŞ söhbətində MƏHSUL şəkli əsasdır, şəxsin avatarı
                      küncdə kiçik nişan kimi durur. Söhbətin nə haqqında olduğu
                      bir baxışda görünsün — turbo.az-dakı kimi. Şəxsi söhbətdə
                      isə əksinə: şəxsin özü əsasdır. */}
                  <div className="relative shrink-0">
                    {chat.segment === "BUSINESS" && chat.listing?.images?.[0] ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgUrl(chat.listing.images[0])} alt="" loading="lazy"
                          className="w-12 h-12 rounded-2xl object-cover bg-input-bg" />
                        <span className="absolute -bottom-1 -left-1">
                          <Avatar name={chat.name} src={chat.avatar} className="w-5 h-5 ring-2 ring-card" rounded="rounded-full" gradient={typeColor(chat.partnerType)} />
                        </span>
                      </>
                    ) : chat.type === "group" ? (
                      chat.avatar
                        ? <Avatar name={chat.name} src={chat.avatar} className="w-12 h-12" rounded="rounded-full" />
                        : <div className="w-12 h-12 rounded-full flex items-center justify-center text-white bg-gradient-to-br from-teal-500 to-cyan-600"><Ico.Users className="w-5 h-5" /></div>
                    ) : (
                      <Avatar name={chat.name} src={chat.avatar} className="w-12 h-12" rounded="rounded-full" textClassName="text-sm" gradient={typeColor(chat.partnerType)} />
                    )}
                    {chat.type === "direct" && presence[chat.id]?.online && (
                      <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-card rounded-full" title="Onlayn" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      {/* Başlıq: iş söhbətində məhsulun adı, şəxsidə şəxsin adı. */}
                      <span className={`text-[15px] leading-tight truncate flex items-center gap-1 min-w-0 ${chat.unreadCount > 0 ? "font-bold" : "font-semibold"}`}>
                        {chat.segment === "PAID" && <span title="Rəy konsultasiyası — ödənişli">{["OFFERED", "COUNTERED"].includes(chat.consultation?.status) ? "🔒" : "🗣️"}</span>}
                        {chat.type === "pending" && chat.target?.kind === "social" && <PendingSocialChip platform={chat.target.platform} />}
                        {chat.segment === "BUSINESS" ? (chat.listing?.title || chat.businessObject?.name || chat.name) : chat.name}
                        {chat.kind === "PRO_CITY" && <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-to)] text-[9.5px] font-bold" title="Şəhər + ixtisas üzrə peşə qrupu">🎓 Peşə</span>}
                      </span>
                      {/* Vaxt — sağ yuxarıda; oxunmamış varsa brend rəngində. */}
                      <span className="shrink-0 flex items-center">
                        {chat.lastAt && <span className={`text-[11px] tabular-nums ${chat.unreadCount > 0 ? "text-[var(--brand-to)] font-semibold" : "text-muted"}`}>{rowDate(chat.lastAt)}</span>}
                        {/* Ox — sətrin üzərinə gələndə vaxtı sola itələyərək açılır; telefonda həmişə görünür. */}
                        <button type="button" aria-label="Söhbət seçimləri" aria-haspopup="menu"
                          onClick={(e) => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); setRowMenu({ chat, x: b.right, y: b.bottom }); }}
                          className={`chat-row-more ${rowMenu && sameChat(rowMenu.chat, chat) ? "is-open" : ""}`}>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>
                        </button>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className={`flex-1 min-w-0 text-[13px] truncate ${chat.unreadCount > 0 ? "text-foreground" : "text-muted"}`}>
                        {chat.type === "group" && chat.lastMessage?.sender ? `${chat.lastMessage.sender.name?.split(" ")[0]}: ` : ""}
                        {previewText(chat.lastMessage) || (chat.type === "group" ? `${chat.memberCount} üzv` : "")}
                      </p>
                      {chat.unreadCount > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0 bg-[var(--brand-to)]">{chat.unreadCount > 99 ? "99+" : chat.unreadCount}</span>}
                    </div>
                    {/* İş söhbətində kimin yazdığı ayrıca sətirdə — başlıq artıq
                        məhsulun adıdır, şəxs itməsin. */}
                    {chat.segment === "PAID" && chat.consultation && (
                      <p className="text-[11px] text-muted/80 truncate">
                        {chat.consultation.role === "professional" ? "Siz peşəkarsınız" : "Siz alıcısınız"} · {CONSULT_STATUS[chat.consultation.status] || chat.consultation.status}
                      </p>
                    )}
                    {chat.segment === "BUSINESS" && chat.type === "direct" && (
                      <p className="text-[11px] text-muted/80 truncate flex items-center gap-1">
                        <Ico.Store className="w-3 h-3" />{chat.businessObject?.name || chat.name}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
          )}
        </div>

        {rowMenu && createPortal(
          <div className="fixed inset-0 z-[120]" onClick={() => setRowMenu(null)} onContextMenu={(e) => { e.preventDefault(); setRowMenu(null); }}>
            <div role="menu" onClick={(e) => e.stopPropagation()} className="chat-row-menu"
              style={{ left: Math.max(8, Math.min(rowMenu.x - 208, window.innerWidth - 216)), top: Math.min(rowMenu.y + 6, window.innerHeight - 200) }}>
              {canArchive(rowMenu.chat) && (
                <button role="menuitem" onClick={() => { const c = rowMenu.chat; setRowMenu(null); toggleArchive(c); }}>
                  <ArchiveIcon className="w-[18px] h-[18px]" />{isArchived(rowMenu.chat) ? "Arxivdən çıxar" : "Arxivə at"}
                </button>
              )}
              {rowMenu.chat.type === "group" && (
                <button role="menuitem" onClick={() => { const c = rowMenu.chat; setRowMenu(null); leaveGroupRow(c); }}>
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" /></svg>
                  Qrupdan çıx
                </button>
              )}
              {rowMenu.chat.type === "direct" && (
                <button role="menuitem" onClick={() => { const c = rowMenu.chat; setRowMenu(null); toggleBlock(c); }}>
                  <Ico.Block className="w-[18px] h-[18px]" />{blockedIds.has(rowMenu.chat.id) ? "Blokdan çıxar" : "Blokla"}
                </button>
              )}
              <button role="menuitem" className="is-danger" onClick={() => { const c = rowMenu.chat; setRowMenu(null); deleteThread(c); }}>
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" /></svg>
                Söhbəti sil
              </button>
            </div>
          </div>, document.body)}

        {/* Chat sahəsi */}
        <div className={side ? "hidden" : `${active || aiOpen ? 'flex' : 'hidden sm:flex'} flex-col flex-1 min-w-0 min-h-0`}>
          {active ? (
            <>
              {/* Seçim rejimi — başlığın yerinə «N seçildi» paneli (WhatsApp kimi). */}
              {selMode && (
                <div className="flex items-center gap-2 px-3 py-2.5 border-b border-card-border bg-[var(--brand-soft)]">
                  <button onClick={exitSelect} title="Bağla" className="w-9 h-9 rounded-full text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center"><Ico.Close className="w-5 h-5" /></button>
                  <p className="font-semibold text-sm flex-1 truncate">{selIds.size} seçildi</p>
                  <button onClick={selectAll} className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--brand-to)] hover:bg-input-bg">
                    {allSelected ? "Seçimi ləğv et" : "Hamısını seç"}
                  </button>
                  <button onClick={() => bulkDelete("me")} disabled={!selIds.size || bulkBusy}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-500/10 text-red-500 hover:bg-red-500/20 disabled:opacity-40 flex items-center gap-1">
                    <Ico.Trash className="w-3.5 h-3.5" />Məndə sil
                  </button>
                  <button onClick={() => { exitSelect(); deleteThread(active); }} title="Bütün söhbəti (köhnə mesajlar daxil) məndə sil"
                    className="hidden sm:inline-flex px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-500 hover:bg-red-500/10">Söhbəti təmizlə</button>
                  {canDeleteForAll && (
                    <button onClick={() => bulkDelete("everyone")} disabled={bulkBusy}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-500 text-white hover:bg-red-600 disabled:opacity-40 flex items-center gap-1">
                      <Ico.Trash className="w-3.5 h-3.5" />Hamı üçün
                    </button>
                  )}
                </div>
              )}
              <div className={`${selMode ? "hidden" : "flex"} items-center gap-3 p-3 border-b border-card-border`}>
                <button onClick={() => setActive(null)} className="sm:hidden p-1 text-muted hover:text-foreground">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                </button>
                {active.type === "group"
                  ? (active.avatar
                      ? <Avatar name={active.name} src={active.avatar} className="w-9 h-9" />
                      : <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-xs shrink-0 bg-gradient-to-br from-teal-500 to-cyan-600">👥</div>)
                  : <Avatar name={active.name} src={active.avatar} className="w-9 h-9" gradient={typeColor(active.partnerType)} />}
                <div className="flex-1 min-w-0">
                  {active.type === "group" ? (
                    <button onClick={openInfo} className="text-left"><p className="font-medium text-sm">{active.name}</p><p className="text-muted text-xs">{active.memberCount} üzv · məlumat üçün toxun</p></button>
                  ) : (
                    <><span className="flex items-center gap-1.5 min-w-0">
                      {active.type === "pending" || active.type === "offer"
                        ? <span className="font-medium text-sm truncate">{active.name}</span>
                        : <button type="button" onClick={() => setProfileId((v) => (v === active.id ? null : active.id))} title="Profilə bax" className="font-medium text-sm hover:text-orange-500 transition-colors truncate text-left">{active.name}</button>}
                      {/* Açıq söhbətin hansı axın olduğu başlıqda görünsün —
                          eyni şəxslə iki söhbət var, hansında yazdığın bilinməlidir. */}
                      {active.segment === "BUSINESS" && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-to)] text-[10px] font-bold truncate max-w-[140px]"
                          title={active.businessObject ? `Obyekt: ${active.businessObject.name}` : "Biznes yazışması"}>
                          🏢 {active.businessObject?.name || active.listing?.title || "İş"}
                        </span>
                      )}
                      {active.type === "pending" && active.target?.kind === "social" && <PendingSocialChip platform={active.target.platform} />}
                      {active.segment === "PAID" && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 text-[10px] font-bold" title="Rəy konsultasiyası — yalnız seans aktiv olanda yazmaq olur">🗣️ Ödənişli</span>
                      )}
                    </span>
                    <p className="text-muted text-xs h-4 flex items-center gap-2">
                      {active.type === "offer" ? (
                        <span className="truncate">
                          {active.consultation?.target?.social ? (PLATFORM_LABEL[String(active.consultation.target.social).split(":")[0]] || "Sosial profil") : "Nömrə"}
                          {" · platformaya qoşulanda təklifi görəcək"}
                        </span>
                      ) : active.type === "pending" ? (
                        <span className="truncate">
                          {active.target?.kind === "social"
                            ? <a href={active.target.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{PLATFORM_LABEL[active.target.platform] || active.target.platform}</a>
                            : active.target?.phone}
                          {" · platformaya qoşulanda mesajlar çatacaq"}
                        </span>
                      ) : partnerTyping ? <span className="text-orange-500">yazır...</span> : presence[active.id]?.online ? <span className="text-green-500">onlayn</span> : presence[active.id]?.lastSeen ? lastSeenText(presence[active.id].lastSeen) : null}
                      {/* Kontaktda deyilsə — adı/nömrəni bilmədən userId ilə əlavə et (WhatsApp üslubu) */}
                      {active.type === "direct" && !contactUserIds.has(active.id) && <button onClick={saveContact} className="text-orange-500 hover:underline shrink-0">➕ Kontakta əlavə et</button>}
                    </p></>
                  )}
                </div>
                {active.type === "direct" && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => startCall({ id: active.id, name: active.name, avatar: active.avatar }, "audio")} title="Səsli zəng" className="w-9 h-9 rounded-xl bg-green-500/10 text-green-500 flex items-center justify-center hover:bg-green-500/20 transition-colors"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" /></svg></button>
                    <button onClick={() => startCall({ id: active.id, name: active.name, avatar: active.avatar }, "video")} title="Görüntülü zəng" className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center hover:bg-blue-500/20 transition-colors"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" /></svg></button>
                    <button onClick={() => startSelect()} title="Mesajları seç / sil" className="w-9 h-9 rounded-xl bg-input-bg text-muted hover:text-foreground flex items-center justify-center transition-colors"><svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m8 12 3 3 5-6" /></svg></button>
                    <button onClick={() => toggleBlock()} title={blockedIds.has(active.id) ? "Blokdan çıxar" : "Blokla"} className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${blockedIds.has(active.id) ? "bg-red-500/20 text-red-500" : "bg-input-bg text-muted hover:text-red-500"}`}><Ico.Block className="w-4.5 h-4.5" /></button>
                    {/* Sağ "Təsvir" panelini aç/bağla — yalnız göstəriləcək məhsul varsa */}
                    {activeListing && (
                      <button onClick={() => setInfoOpenRight((v) => !v)} title="Təsvir"
                        className={`hidden lg:flex w-9 h-9 rounded-xl items-center justify-center transition-colors ${infoOpenRight ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "bg-input-bg text-muted hover:text-foreground"}`}>
                        <Ico.Info className="w-4.5 h-4.5" />
                      </button>
                    )}
                  </div>
                )}
                {active.type === "group" && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => startSelect()} title="Mesajları seç / sil" className="w-9 h-9 rounded-xl bg-input-bg text-muted hover:text-foreground flex items-center justify-center transition-colors"><svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m8 12 3 3 5-6" /></svg></button>
                    <button onClick={() => startGroupCall(active.id, active.name, "audio")} title="Qrup səsli zəng" className="w-9 h-9 rounded-xl bg-green-500/10 text-green-500 flex items-center justify-center hover:bg-green-500/20 transition-colors"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" /></svg></button>
                    <button onClick={() => startGroupCall(active.id, active.name, "video")} title="Qrup görüntülü zəng" className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center hover:bg-blue-500/20 transition-colors"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" /></svg></button>
                  </div>
                )}
              </div>

              {/* Aktiv qrup zəngi — qrupa girən istənilən üzv qoşula bilər (gec qoşulma) */}
              {active?.type === "group" && groupCallState[active.id]?.active && (
                <button
                  onClick={() => startGroupCall(active.id, active.name, groupCallState[active.id].kind === "video" ? "video" : "audio")}
                  className="shrink-0 w-full flex items-center justify-between gap-2 px-4 py-2.5 bg-green-500/10 border-y border-green-500/20 text-green-600 text-sm font-medium hover:bg-green-500/20 transition-colors animate-pulse"
                >
                  <span className="flex items-center gap-2">{groupCallState[active.id].kind === "video" ? "🎥" : "📞"} Qrup {groupCallState[active.id].kind === "video" ? "görüntülü" : "səsli"} zəngi aktiv · {groupCallState[active.id].count} nəfər</span>
                  <span className="px-3 py-1 rounded-lg bg-green-500 text-white text-xs font-semibold">Qoşul</span>
                </button>
              )}

              <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 space-y-3">
                {hasMore && (
                  <div className="text-center py-2"><button onClick={loadOlderMessages} disabled={loadingMore} className="text-xs text-orange-500 hover:text-orange-400 disabled:opacity-50">{loadingMore ? "..." : "Daha köhnə mesajları yüklə"}</button></div>
                )}
                {messages.map((msg) => {
                  const isMine = msg.senderId === user?.id;
                  const deleted = !!msg.deletedAt;
                  const picked = selIds.has(msg.id);
                  return (
                    <div key={msg.id}
                      onClick={selMode ? () => toggleSel(msg.id) : undefined}
                      className={`group flex items-center gap-1 ${isMine ? "justify-end" : "justify-start"} ${selMode ? "cursor-pointer -mx-2 px-2 py-0.5 rounded-xl transition-colors " + (picked ? "bg-[var(--brand-soft)]" : "hover:bg-input-bg/50") : ""}`}>
                      {selMode && (
                        <span className={`order-first mr-auto shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center text-[11px] text-white ${picked ? "bg-[var(--brand-to)] border-[var(--brand-to)]" : "border-muted/60"}`} aria-hidden="true">{picked ? "✓" : ""}</span>
                      )}
                      {/* Əməliyyat menyusu düyməsi — media mesajlarında da əlçatan olsun (sil/redaktə/cavab) */}
                      {isMine && !deleted && !selMode && (
                        <button onClick={(e) => { e.stopPropagation(); if (msg.pending) removePending(msg); else setSelectedMsg(msg); }} title="Seçimlər" className="order-1 shrink-0 w-7 h-7 rounded-full text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">⋮</button>
                      )}
                      <div className={`max-w-[75%] min-w-0 ${isMine ? "order-2" : ""}`}>
                        {active.type === "group" && !isMine && !deleted && msg.sender && (
                          <button
                            onClick={(e) => { e.stopPropagation(); openChat({ type: "direct", id: msg.senderId, name: msg.sender?.name, partnerType: msg.sender?.type }); }}
                            className="text-[10px] text-orange-500 ml-1 mb-0.5 hover:underline"
                            title="Şəxsi mesaj yaz"
                          >{msg.sender?.name?.split(" ")[0]} 💬</button>
                        )}
                        <div onClick={() => { if (msg.pending) { removePending(msg); return; } if (!selMode && !deleted) setSelectedMsg(selectedMsg?.id === msg.id ? null : msg); }}
                          className={`px-3.5 py-2.5 rounded-2xl text-sm break-words cursor-pointer ${deleted ? "bg-input-bg/50 border border-input-border text-muted italic" : isMine ? "bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-br-md" : "bg-input-bg border border-input-border text-foreground rounded-bl-md"}`}>
                          {msg.replyTo && !deleted && (
                            <div className={`text-[11px] mb-1 px-2 py-1 rounded-lg border-l-2 ${isMine ? "bg-white/15 border-white/50" : "bg-orange-500/10 border-orange-500/50"}`}>{previewText(msg.replyTo)}</div>
                          )}
                          {msg.listing && !deleted && (
                            <Link href={`/marketplace/${msg.listing.id}`} onClick={(e) => e.stopPropagation()} className={`block text-[10px] mb-1 ${isMine ? 'text-white/70' : 'text-orange-500'} hover:underline`}>
                              {t("messageAbout")}: {msg.listing.title}
                              {msg.businessObject && <span className={isMine ? "text-white/60" : "text-muted"}> · 📍 {msg.businessObject.name}</span>}
                            </Link>
                          )}
                          {msg.consultationId && !deleted && (
                            <Link href={`/consultations/${msg.consultationId}`} onClick={(e) => e.stopPropagation()} className={`block text-[10px] mb-1 ${isMine ? 'text-white/70' : 'text-orange-500'} hover:underline`}>🗣️ Rəy konsultasiyası — aç</Link>
                          )}
                          {renderBody(msg, deleted)}
                          <p className={`text-[10px] mt-1 flex items-center gap-1 ${isMine ? 'text-white/50 justify-end' : 'text-muted'}`}>
                            {msg.editedAt && !deleted && <span title="Redaktə edilib">redaktə</span>}
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            {isMine && !deleted && (active.type === "direct" || active.type === "pending" || active.type === "offer") && ticks(msg)}
                          </p>
                        </div>
                        {reactionChips(msg)}
                      </div>
                      {!isMine && !deleted && !selMode && (
                        <button onClick={(e) => { e.stopPropagation(); setSelectedMsg(msg); }} title="Seçimlər" className="shrink-0 w-7 h-7 rounded-full text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">⋮</button>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {activeConsult && (active.type === "offer" || active.segment === "PAID") && (
                <div className="px-3 pt-2.5 border-t border-card-border"><OfferBar session={activeConsult} onChange={onConsultChange} /></div>
              )}
              {chatLocked && activeConsult?.flow !== "OFFER" && (
                <p className="px-3 py-3 border-t border-card-border text-xs text-muted text-center">
                  🔒 Konsultasiya aktiv deyil — <Link href={`/consultations/${activeConsult?.id}`} className="text-[var(--brand-to)] font-semibold">idarə et</Link>
                </p>
              )}
              {(replyTo || editingMsg) && (
                <div className="px-3 pt-2 flex items-center gap-2 border-t border-card-border">
                  <div className="flex-1 min-w-0 text-xs px-2 py-1.5 rounded-lg bg-input-bg border-l-2 border-orange-500">
                    <span className="text-orange-500 font-semibold">{editingMsg ? "✏️ Redaktə edilir" : "↩︎ Cavab"}</span>
                    <span className="text-muted truncate block">{previewText(editingMsg || replyTo)}</span>
                  </div>
                  <button onClick={() => { setReplyTo(null); setEditingMsg(null); setNewMsg(""); }} className="text-muted hover:text-foreground text-lg px-1">✕</button>
                </div>
              )}

              <div className={`chat-composer-bar ${chatLocked ? "hidden" : ""}`}>
                {recording ? (
                  <div className="flex items-center gap-3">
                    <button onClick={cancelVoice} className="text-red-500 text-sm font-medium">✕ Ləğv</button>
                    <span className="flex-1 flex items-center gap-2 text-sm text-red-500"><span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" /> Səs yazılır · {fmtSecs(recordSeconds)}</span>
                    <button onClick={stopVoiceSend} className="w-10 h-10 rounded-full bg-gradient-to-r from-orange-500 to-orange-600 text-white flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" /></svg>
                    </button>
                  </div>
                ) : (
                  <div className="chat-composer">
                    <button onClick={() => { setAttachOpen((v) => !v); setEmojiOpen(false); }} title="Əlavə et" aria-label="Fayl əlavə et" className="chat-tool">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" /></svg>
                    </button>
                    {attachOpen && (<>
                      {/* Xaricə klik — menyu bağlansın */}
                      <div className="fixed inset-0 z-[15]" onClick={() => setAttachOpen(false)} />
                      <div className="absolute bottom-[3.4rem] left-0 bg-card border border-card-border rounded-2xl p-1.5 space-y-0.5 z-20 shadow-xl">
                        {/* Kamera AYRICA sətirdir: Android-də adi şəkil seçimi
                            birbaşa qalereyanı açır, kamera çıxmır. */}
                        <button onClick={() => { setAttachOpen(false); cameraInputRef.current?.click(); }} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">📷 Kamera</button>
                        <button onClick={() => imageInputRef.current?.click()} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">🖼️ Qalereya</button>
                        <button onClick={openVideoRec} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">🎥 Video mesaj</button>
                        <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">📄 Sənəd / Fayl</button>
                        <button onClick={sendLocation} disabled={sendingLocation} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap disabled:opacity-50">📍 {sendingLocation ? "Konum alınır…" : "Konum"}</button>
                        <button onClick={openContactPicker} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">👤 Kontakt</button>
                        {active.type === "pending" && (<>
                          <button onClick={() => { setAttachOpen(false); const tg: InviteTarget = active.target; setOfferTarget(tg.kind === "social" ? { kind: "social", platform: tg.platform, url: tg.url, name: tg.name, avatar: tg.avatar } : { kind: "phone", phone: tg.phone, name: tg.name }); }} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap border-t border-card-border">🗣️ Rəy istə</button>
                          <button onClick={sendInvite} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">📨 Dəvət göndər</button>
                          {active.target?.kind === "social" && <button onClick={askAdminNotify} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-input-bg text-sm w-full whitespace-nowrap">📣 Adminlər xəbər versin</button>}
                        </>)}
                      </div>
                    </>)}
                    {/* Emoji seçici */}
                    <button onClick={() => { setEmojiOpen((v) => !v); setAttachOpen(false); }} title="Emoji" aria-label="Emoji" className="chat-tool">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15.182 15.182a4.5 4.5 0 01-6.364 0M9 9.75h.008v.008H9V9.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm5.625 0h.008v.008H15V9.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </button>
                    {emojiOpen && (<>
                      <div className="fixed inset-0 z-[15]" onClick={() => setEmojiOpen(false)} />
                      <div className="absolute bottom-[3.4rem] left-0 bg-card border border-card-border rounded-2xl p-2 z-20 shadow-xl grid grid-cols-8 gap-0.5 w-[280px] max-w-[calc(100vw-2rem)] max-h-52 overflow-y-auto">
                        {CHAT_EMOJIS.map((e) => (
                          <button key={e} onClick={() => addEmoji(e)} className="w-8 h-8 rounded-lg hover:bg-input-bg text-xl flex items-center justify-center">{e}</button>
                        ))}
                      </div>
                    </>)}
                    <input ref={inputRef} value={newMsg} onChange={(e) => { setNewMsg(e.target.value); emitTyping(); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }} placeholder={t("messagePlaceholder")} className="chat-input" />
                    {newMsg.trim() || editingMsg ? (
                      <button onClick={handleSend} disabled={sending} aria-label="Göndər" className="chat-send">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                      </button>
                    ) : (
                      <button onClick={startVoice} title="Səs mesajı" className="chat-send is-mic" aria-label="Səs mesajı">
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 15a3.5 3.5 0 003.5-3.5v-5a3.5 3.5 0 10-7 0v5A3.5 3.5 0 0012 15z" /><path fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" d="M19 11.5a7 7 0 01-14 0M12 18.5V22M8.5 22h7" /></svg>
                      </button>
                    )}
                    <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onPickImage(e.target.files?.[0] || null); e.target.value = ""; }} />
                    {/* Android-də `accept="image/*"` birbaşa qalereyanı açır —
                        kamera üçün AYRICA `capture` input lazımdır. */}
                    <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onPickImage(e.target.files?.[0] || null); e.target.value = ""; }} />
                    <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => { onPickFile(e.target.files?.[0] || null); e.target.value = ""; }} />
                  </div>
                )}
                {uploadingMedia && <p className="text-[11px] text-muted mt-1">📤 Yüklənir…</p>}
              </div>
            </>
          ) : aiOpen ? (
            <>
              <div className="flex items-center gap-3 p-3 border-b border-card-border">
                <button onClick={() => setAiOpen(false)} title="Geri" className="sm:hidden p-1 text-muted hover:text-foreground">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" /></svg>
                </button>
                <span className="w-9 h-9 rounded-xl brand-gradient text-white flex items-center justify-center text-base shrink-0" aria-hidden>✨</span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">AI köməkçi</p>
                  <p className="text-muted text-xs">onlayn</p>
                </div>
              </div>
              <AIChat embedded />
            </>
          ) : (
            // Söhbət seçilməyib — boş ekran əvəzinə izahlı vəziyyət.
            <div className="flex-1 flex flex-col items-center justify-center text-muted px-6 text-center">
              <svg className="w-16 h-16 mb-3 opacity-25" fill="none" stroke="currentColor" strokeWidth={1.2}
                strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.9 7.5 10 4.3-1.1 7.5-5.4 7.5-10V6L12 3Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              <p className="text-sm">Mesajlar — təhlükəsiz əlaqə üsuludur.</p>
              <p className="text-xs mt-1 opacity-70">Sol tərəfdən söhbət seçin.</p>
            </div>
          )}
        </div>

        {/* ── SAĞ PANEL: "Təsvir" ──
            Söhbətin nə haqqında olduğunu göstərir: məhsul şəkli, adı, qiyməti
            və elana keçid. Yalnız İŞ söhbətlərində və geniş ekranda görünür —
            şəxsi yazışmada göstərəcək məhsul yoxdur. */}
        {!side && active?.type === "direct" && profileId === active.id && (
          <ProfilePanel userId={active.id} fallbackName={active.name} fallbackAvatar={active.avatar} onClose={() => setProfileId(null)} />
        )}
        {!side && active?.type === "direct" && profileId !== active.id && infoOpenRight && activeListing && (
          <aside className="hidden lg:flex flex-col w-72 xl:w-80 border-l border-card-border shrink-0">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-card-border">
              <p className="font-semibold text-sm flex-1">Təsvir</p>
              <button onClick={() => setInfoOpenRight(false)} title="Bağla"
                className="w-8 h-8 rounded-lg text-muted hover:text-foreground hover:bg-input-bg flex items-center justify-center">
                <Ico.Close className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {activeListing.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgUrl(activeListing.images[0])} alt="" className="w-full aspect-[4/3] object-cover rounded-xl bg-input-bg mb-3" />
              ) : (
                <div className="w-full aspect-[4/3] rounded-xl bg-input-bg flex items-center justify-center mb-3 text-muted"><Ico.Tag className="w-8 h-8" /></div>
              )}
              <p className="font-bold text-base leading-snug">{activeListing.title}</p>
              {activeListing.price != null && (
                <p className="text-xl font-extrabold mt-1">{activeListing.price.toLocaleString("az-AZ")} <span className="text-sm">AZN</span></p>
              )}
              {/* Taksit nişanı — biznes məhsulu və məbləğ uyğundursa. */}
              {listingInstallmentAllowed(activeListing, activeListing.price || 0, instCfg) && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-400/15 text-amber-600 text-[11px] font-bold">
                  <span className="w-4 h-4 rounded-full bg-amber-400/30 flex items-center justify-center text-[9px]">%</span>
                  Hissəli alış
                </p>
              )}
              {active.businessObject?.name && (
                <p className="text-[11px] text-muted mt-1.5 flex items-center gap-1.5">
                  <Ico.Store className="w-3.5 h-3.5" />{active.businessObject.name}
                  {activeListing.city ? ` · ${activeListing.city}` : ""}
                </p>
              )}
              <Link href={`/marketplace/${activeListing.id}`} target="_blank"
                className="mt-4 w-full flex items-center justify-center py-2.5 rounded-xl border border-[var(--brand-to)] text-[var(--brand-to)] text-sm font-semibold hover:bg-[var(--brand-soft)] transition-colors">
                Elana keç
              </Link>
            </div>

            <div className="p-4 border-t border-card-border">
              <button onClick={() => toggleBlock()}
                className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  blockedIds.has(active.id) ? "bg-red-500/15 text-red-500" : "text-red-500 hover:bg-red-500/10"}`}>
                <Ico.Block className="w-4 h-4" />
                {blockedIds.has(active.id) ? "Blokdan çıxar" : "Blok et"}
              </button>
            </div>
          </aside>
        )}
      </div>

      <Portal>
      {/* Mesaj əməliyyat menyusu */}
      {selectedMsg && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setSelectedMsg(null)}>
          <div className="bg-card border border-card-border rounded-t-2xl sm:rounded-2xl w-full sm:w-80 p-3 space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-around py-1">{QUICK_REACTIONS.map((emoji) => (<button key={emoji} onClick={() => reactToMessage(selectedMsg, emoji)} className="text-2xl hover:scale-125 transition-transform">{emoji}</button>))}</div>
            <div className="border-t border-card-border pt-2 space-y-1">
              <button onClick={() => startReply(selectedMsg)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-input-bg text-sm">↩︎ Cavabla</button>
              {canEdit(selectedMsg) && <button onClick={() => startEdit(selectedMsg)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-input-bg text-sm">✏️ Redaktə et</button>}
              <button onClick={() => startSelect(selectedMsg)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-input-bg text-sm">☑️ Seç (bir neçə mesaj)</button>
              <button onClick={() => hideMessage(selectedMsg)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-red-500/10 text-red-500 text-sm">🗑 Məndə sil</button>
              {selectedMsg.senderId === user?.id && !selectedMsg.deletedAt && <button onClick={() => deleteMessage(selectedMsg)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-red-500/10 text-red-500 text-sm">🗑 Hamı üçün sil</button>}
              <button onClick={() => setSelectedMsg(null)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-input-bg text-sm text-muted">✕ Bağla</button>
            </div>
          </div>
        </div>
      )}

      {/* Kontakt seçici */}
      {contactPickerOpen && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setContactPickerOpen(false)}>
          <div className="bg-card border border-card-border rounded-t-2xl sm:rounded-2xl w-full sm:w-96 max-h-[70vh] overflow-y-auto p-3" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold mb-2">Kontakt paylaş <span className="text-xs text-muted">(bir və ya bir neçəsini seç)</span></p>
            <div className="space-y-0.5">
              {pickerContacts.length === 0 ? <p className="text-muted text-sm py-6 text-center">Kontakt yoxdur</p> : pickerContacts.map((c) => {
                const sel = contactSel.has(c.id);
                return (
                  <button key={c.id} onClick={() => toggleContactSel(c.id)} className={`w-full flex items-center gap-3 p-2 rounded-lg text-left ${sel ? "bg-orange-500/15 border border-orange-500/40" : "hover:bg-input-bg border border-transparent"}`}>
                    <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${sel ? "bg-orange-500 border-orange-500 text-white" : "border-input-border"}`}>{sel ? "✓" : ""}</div>
                    <Avatar name={c.name} src={c.user?.avatar} className="w-9 h-9" />
                    <div className="min-w-0"><p className="text-sm font-medium truncate">{c.name}</p><p className="text-[11px] text-muted truncate">{c.user ? "platformada ✓" : "kontakt"}</p></div>
                  </button>
                );
              })}
            </div>
            {pickerContacts.length > 0 && (
              <button onClick={sendSelectedContacts} disabled={contactSel.size === 0} className="w-full mt-3 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 text-white text-sm font-semibold disabled:opacity-50">
                Göndər{contactSel.size > 0 ? ` (${contactSel.size})` : ""}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Yeni qrup */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setGroupModalOpen(false)}>
          <div className="bg-card border border-card-border rounded-t-2xl sm:rounded-2xl w-full sm:w-96 max-h-[80vh] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold mb-3">➕ Yeni qrup</p>
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Qrup adı" className="w-full px-3 py-2 mb-3 bg-input-bg border border-input-border rounded-xl text-sm" />
            <p className="text-xs text-muted mb-1">Üzvlər (qeydiyyatlı kontaktlar):</p>
            <div className="max-h-52 overflow-y-auto space-y-1 mb-3">
              {groupContacts.length === 0 ? <p className="text-muted text-xs py-3 text-center">Qeydiyyatlı kontakt yoxdur</p> : groupContacts.map((c) => (
                <button key={c.id} onClick={() => toggleGroupMember(c.user.id)} className={`w-full flex items-center gap-2 p-2 rounded-lg text-left ${groupSelected.includes(c.user.id) ? "bg-orange-500/15 border border-orange-500/40" : "hover:bg-input-bg"}`}>
                  <Avatar name={c.name} src={c.user?.avatar} className="w-8 h-8" textClassName="text-[10px]" />
                  <span className="text-sm flex-1 truncate">{c.name}</span>
                  {groupSelected.includes(c.user.id) && <span className="text-orange-500">✓</span>}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setGroupModalOpen(false)} className="flex-1 py-2 rounded-xl bg-input-bg border border-input-border text-sm">Ləğv</button>
              <button onClick={createGroup} className="flex-1 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 text-white text-sm font-semibold">Yarat ({groupSelected.length + 1})</button>
            </div>
          </div>
        </div>
      )}

      {/* Qrup məlumatı */}
      {infoOpen && groupInfo && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setInfoOpen(false)}>
          <div className="bg-card border border-card-border rounded-t-2xl sm:rounded-2xl w-full sm:w-96 max-h-[80vh] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              {groupInfo.avatar
                ? <Avatar name={groupInfo.name} src={groupInfo.avatar} className="w-11 h-11" />
                : <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white flex items-center justify-center text-lg shrink-0">👥</div>}
              <div className="flex-1 min-w-0"><p className="font-semibold truncate">{groupInfo.name}</p><p className="text-xs text-muted">{groupInfo.members.length} üzv</p></div>
              {amIAdmin() && <button onClick={renameGroup} className="text-xs text-orange-500">✏️ Ad</button>}
            </div>
            {groupInfo.kind === "PRO_CITY" && (
              <p className="mb-3 text-[11.5px] rounded-xl px-3 py-2 bg-[var(--brand-soft)] text-foreground/85">
                🎓 <b>Peşə qrupu</b> — {groupInfo.city} şəhərindəki {groupInfo.profession} ixtisası sahibləri. Hər kəs öz şəhəri və ixtisası ilə qoşulur; üzvlərin telefonları gizlidir. «✓ təsdiqli» — ixtisası sənədlə təsdiqlənib.
              </p>
            )}
            {amIAdmin() && (
              <button onClick={() => setAddMemberMode((v) => !v)} className="w-full py-2 mb-2 rounded-xl bg-input-bg border border-input-border text-sm">➕ Üzv əlavə et</button>
            )}
            {addMemberMode && (() => {
              const addable = groupContacts.filter((c) => !groupInfo.members.some((m: any) => m.userId === c.user.id));
              return (
                <div className="max-h-40 overflow-y-auto space-y-1 mb-3 border border-card-border rounded-xl p-1">
                  {addable.length === 0 ? (
                    <p className="text-xs text-muted text-center py-3">Əlavə ediləcək qeydiyyatlı kontakt yoxdur.</p>
                  ) : addable.map((c) => (
                    <button key={c.id} onClick={() => addMember(c.user.id)} className="w-full flex items-center gap-2 p-2 rounded-lg hover:bg-input-bg text-left">
                      <Avatar name={c.name} src={c.user?.avatar} className="w-7 h-7" textClassName="text-[10px]" rounded="rounded-lg" />
                      <span className="text-sm flex-1 truncate">{c.name}</span><span className="text-orange-500 text-xs">əlavə et</span>
                    </button>
                  ))}
                </div>
              );
            })()}
            <p className="text-xs text-muted mb-1">Üzvlər</p>
            <div className="space-y-1 mb-3">
              {groupInfo.members.map((m: any) => (
                <div key={m.userId} className="flex items-center gap-2 p-2 rounded-lg hover:bg-input-bg">
                  <Avatar name={m.user?.name} src={m.user?.avatar} className="w-8 h-8" textClassName="text-[10px]" />
                  <div className="flex-1 min-w-0"><p className="text-sm truncate">{m.user?.name || "İstifadəçi"} {m.userId === user?.id && "(siz)"}</p><p className="text-[10px] text-muted">{groupInfo.kind === "PRO_CITY" ? (m.verifiedProfession ? <span className="text-emerald-600 font-semibold">✓ {groupInfo.profession} · təsdiqli</span> : groupInfo.profession) : m.role === "ADMIN" ? "👑 Admin" : "Üzv"}</p></div>
                  {/* İstənilən üzvə şəxsi mesaj (kontaktda olmasa belə) */}
                  {m.userId !== user?.id && (
                    <button onClick={() => { setInfoOpen(false); openChat({ type: "direct", id: m.userId, name: m.user?.name, partnerType: m.user?.type }); }} className="shrink-0 text-orange-500 text-sm px-1.5" title="Şəxsi mesaj yaz">💬</button>
                  )}
                  {amIAdmin() && m.userId !== user?.id && (
                    <div className="flex items-center gap-2 shrink-0">
                      {m.role === "ADMIN"
                        ? <button onClick={() => setMemberRole(m.userId, "MEMBER")} className="text-amber-500 text-xs">Adminliyi al</button>
                        : <button onClick={() => setMemberRole(m.userId, "ADMIN")} className="text-orange-500 text-xs">Admin et</button>}
                      <button onClick={() => removeMember(m.userId)} className="text-red-500 text-xs">çıxar</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <button onClick={leaveGroup} className="w-full py-2 rounded-xl bg-red-500/10 text-red-500 text-sm font-medium">🚪 Qrupdan çıx</button>
          </div>
        </div>
      )}

      {/* Video mesaj yazıcı */}
      {videoRecOpen && (
        <div className="fixed inset-0 z-[90] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-card border border-card-border rounded-2xl w-full max-w-sm overflow-hidden">
            <div className="relative bg-black aspect-video">
              <video ref={videoPreviewRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              {videoRecording && <span className="absolute top-2 left-2 text-white text-xs bg-red-500 px-2 py-0.5 rounded-full flex items-center gap-1"><span className="w-2 h-2 bg-white rounded-full animate-pulse" />{fmtSecs(videoSeconds)}</span>}
            </div>
            <div className="p-3 flex justify-center gap-3">
              {!videoRecording ? (<>
                <button onClick={closeVideoRec} className="px-4 py-2 rounded-xl bg-input-bg border border-input-border text-sm">Bağla</button>
                <button onClick={startVideoRec} className="px-5 py-2 rounded-xl bg-red-500 text-white text-sm font-semibold">● Başlat</button>
              </>) : (
                <button onClick={stopVideoSend} className="px-6 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 text-white text-sm font-semibold">■ Dayandır və göndər</button>
              )}
            </div>
            <p className="text-center text-[11px] text-muted pb-2">Maksimum 30 saniyə</p>
          </div>
        </div>
      )}
      </Portal>
    </div>
  );
}
