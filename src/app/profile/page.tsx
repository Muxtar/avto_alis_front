"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileAccountMenu from "@/components/shell/MobileAccountMenu";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/Toast";
import { useLive } from "@/lib/live";
import { API, imgUrl } from "@/lib/api";
import { brandNames, getModels } from "@/lib/vehicleData";
import { resetProDiscounts } from "@/lib/proDiscount";
import { rotateImageFile } from "@/lib/rotateImage";
import LocationPicker from "@/components/LocationPickerWrapper";
import { SOCIAL_META } from "@/lib/social";
import SocialIcon from "@/components/SocialIcon";
import { openVeriff, checkVeriff, identityStatus, payVeriffFee, type IdentityStatus } from "@/lib/veriff";
import IdentityManualModal from "@/components/IdentityManualModal";
import IdentityChoiceModal from "@/components/IdentityChoiceModal";
import { type VerifyState } from "@/components/VerifyCard";
import ProfessionMultiPicker from "@/components/ProfessionMultiPicker";
import EmploymentSection, { type EmploymentStatus } from "@/components/EmploymentSection";
import ConnectedDevices from "@/components/ConnectedDevices";
import QRShare from "@/components/QRShare";
import IdCard, { IdMini, IdField } from "@/components/IdCard";
import CameraCapture from "@/components/CameraCapture";

import { loginUrl } from "@/lib/authNav";
export default function ProfilePage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user, token, isLoggedIn, authLoading, login } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [listings, setListings] = useState<any[]>([]);
  const [listingTab, setListingTab] = useState<"active" | "expired">("active");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<{ name: string; professions: string[]; bio: string; idNumber: string; birthDate: string; gender: string }>({ name: "", professions: [], bio: "", idNumber: "", birthDate: "", gender: "" });
  const [avatarBusy, setAvatarBusy] = useState(false);
  // Veriff pəncərəsi açılıb? Qayıdanda nəticəni özümüz soruşuruq.
  const [veriffBusy, setVeriffBusy] = useState(false);
  const veriffOpened = useRef(false);
  // Kimlik doğrulamasının vəziyyəti — hansı üsullar açıqdır və Veriff haqqı.
  const [idStatus, setIdStatus] = useState<IdentityStatus | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  // Vehicles state — iki-addımlı flow:
  //   1) extract: kullanıcı şəkilləri yükləyir, AI sahələri qaytarır
  //   2) save:    kullanıcı sahələri redaktə edir, "Yadda saxla"-ya basır
  type VehicleFormState = {
    id: number | null;
    brand: string;
    model: string;
    year: string;
    // Backend-ə artıq yüklənmiş fayl adları (extract-dən gəlir).
    passportImageFront: string | null;
    passportImageBack: string | null;
    // AI çıxarışı + redaktə edilmiş sahələr.
    registrationNumber: string;
    registrationDate: string;
    ownerName: string;
    ownerAddress: string;
    ownershipType: string;
    validUntil: string;
    cardSerial: string;
    driverLicense: string;
    vehicleType: string;
    engineNumber: string;
    bodyNumber: string;
    chassisNumber: string;
    color: string;
    maxMass: string;
    unloadedMass: string;
    seatCount: string;
    engineCapacity: string;
    issuedBy: string;
    specialMarks: string;
    aiRaw: any;
    aiVerified: boolean;
  };
  const emptyVehicleState: VehicleFormState = {
    id: null, brand: "", model: "", year: "",
    passportImageFront: null, passportImageBack: null,
    registrationNumber: "", registrationDate: "", ownerName: "", ownerAddress: "",
    ownershipType: "", validUntil: "", cardSerial: "", driverLicense: "", vehicleType: "",
    engineNumber: "", bodyNumber: "", chassisNumber: "", color: "",
    maxMass: "", unloadedMass: "", seatCount: "", engineCapacity: "",
    issuedBy: "", specialMarks: "", aiRaw: null, aiVerified: false,
  };
  const [vehicleForm, setVehicleForm] = useState<VehicleFormState>(emptyVehicleState);
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [extractLoading, setExtractLoading] = useState<"front" | "back" | "both" | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  // Lokal preview URL-ləri (kullanıcı upload-dan əvvəl seçdikdə brauzerdə göstərmək üçün)
  const [pendingFront, setPendingFront] = useState<{ file: File; preview: string } | null>(null);
  const [pendingBack, setPendingBack] = useState<{ file: File; preview: string } | null>(null);

  // Workplaces state
  const [workplaceForm, setWorkplaceForm] = useState<{ id: number | null; name: string; address: string }>({ id: null, name: "", address: "" });
  const [showWorkplaceForm, setShowWorkplaceForm] = useState(false);
  const [saved, setSaved] = useState(false);

  // Location (default seller location used to auto-fill new listings).
  const [locationDraft, setLocationDraft] = useState<{ city: string; address: string; latitude: number | null; longitude: number | null }>({
    city: "", address: "", latitude: null, longitude: null,
  });
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationSaving, setLocationSaving] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [oauthProviders, setOauthProviders] = useState<string[]>([]); // OAuth aktiv platformalar
  const [socialPlatform, setSocialPlatform] = useState("instagram");
  const [socialUrl, setSocialUrl] = useState("");
  const [socialBusy, setSocialBusy] = useState(false);
  // Sosial hesab təsdiqi: link → yoxlanan/göndərilən vəziyyət, paylaşım linki qaralaması.
  const [socialCheckBusy, setSocialCheckBusy] = useState<number | null>(null);
  const [proofDraft, setProofDraft] = useState<Record<number, string>>({});
  // ---- Peşə sənədləri ----
  const [credTitle, setCredTitle] = useState("");
  // Sənəd HANSI ixtisası sübut edir — endirim/referal şərti yalnız həmin ixtisasa keçərlidir.
  const [credProfession, setCredProfession] = useState("");
  const [credFile, setCredFile] = useState<File | null>(null);
  const [credBusy, setCredBusy] = useState(false);

  const headers: any = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { router.replace(loginUrl()); return; }
    Promise.all([
      fetch(`${API}/me`, { headers }).then((r) => r.json()),
      fetch(`${API}/me/listings`, { headers }).then((r) => r.json()),
    ]).then(([p, l]) => {
      setProfile(p.user);
      setEditData({ name: p.user.name, professions: (p.user.profession ? [p.user.profession] : (p.user.professions || [])).slice(0, 1), bio: p.user.bio || "", idNumber: p.user.idNumber || "", birthDate: p.user.birthDate ? String(p.user.birthDate).slice(0, 10) : "", gender: p.user.gender || "" });
      setListings(l.listings || []);
      setLocationDraft({
        city: p.user.city || "",
        address: p.user.address || "",
        latitude: p.user.latitude ?? null,
        longitude: p.user.longitude ?? null,
      });
    }).catch(() => { toast(t('error'), 'error'); }).finally(() => setLoading(false));
  }, [isLoggedIn, authLoading]);

  const handleSave = async () => {
    // FIN/doğum/cins yalnız Veriff ilə doldurulur — əl ilə göndərilmir.
    // Kimlik təsdiqlənibsə (şəkil var) ad da kilidlidir.
    const idLocked = !!profile.idCardImage;
    const oldProf: string | null = profile.profession || (profile.professions || [])[0] || null;
    const newProf: string | null = editData.professions[0] || null;
    // İxtisas dəyişimi 30 günlük gözləmə yaradır — istifadəçi bilərək təsdiqləsin.
    if (oldProf && newProf && oldProf !== newProf
      && !confirm(`İxtisas «${oldProf}» → «${newProf}» dəyişdirilsin?\n\nYeni ixtisasın endirimli məhsullarından yalnız 30 gün sonra ala biləcəksiniz.`)) return;
    const body: any = { professions: editData.professions.slice(0, 1), bio: editData.bio };
    if (!idLocked) {
      body.name = editData.name;
    }
    const res = await fetch(`${API}/me`, { method: "PUT", headers, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.success) {
      login(token!, data.user);
      await refreshProfile();
      setEditing(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  };

  const refreshProfile = async () => {
    const res = await fetch(`${API}/me`, { headers }).then((r) => r.json());
    if (res.user) {
      const u = res.user;
      setProfile(u);
      // Veriff təsdiqindən sonra ad/FIN/doğum/cins serverdə yenilənir — input sahələrini də doldur.
      setEditData({ name: u.name || "", professions: (u.profession ? [u.profession] : (u.professions || [])).slice(0, 1), bio: u.bio || "", idNumber: u.idNumber || "", birthDate: u.birthDate ? String(u.birthDate).slice(0, 10) : "", gender: u.gender || "" });
    }
  };

  // ── Kimlik təsdiqi: kartın üstünə basanda BİRBAŞA Veriff pəncərəsi açılır.
  // Ara ekran, izahat mətni və «Nəticəni yoxla» düyməsi yoxdur — istifadəçi
  // Veriff-i bitirib tab-a qayıdanda nəticəni özümüz soruşuruq.
  // Kartın üstünə basanda ÜSUL SEÇİMİ açılır (Veriff / admin yoxlaması).
  const startIdVerify = async () => {
    if (veriffBusy) return;
    if (!idStatus) setIdStatus(await identityStatus(token));
    setChoiceOpen(true);
  };

  /* Veriff yolu: haqq ödənilməyibsə əvvəlcə bank səhifəsinə keçirik
     (qayıdanda ödəniş təsdiqlənən kimi doğrulama özü başlayır), ödənilibsə
     birbaşa Veriff pəncərəsi açılır. */
  const runVeriff = async () => {
    if (veriffBusy) return;
    setVeriffBusy(true);
    const st = idStatus ?? (await identityStatus(token));
    setIdStatus(st);

    if (st.fee.required && !st.fee.paid) {
      const pay = await payVeriffFee(token);
      if (pay.ok) return;                       // səhifə banka keçir (və ya artıq ödənilib)
      setVeriffBusy(false);
      toast(pay.message || "Ödəniş başladıla bilmədi", "error");
      return;
    }

    const r = await openVeriff(token, { sameTab: true });
    if (r.ok) { veriffOpened.current = true; return; }  // səhifə Veriff-ə keçir
    setVeriffBusy(false);
    toast(r.message || "Veriff hazırda əlçatan deyil", "error");
  };

  const syncVeriffResult = useCallback(async () => {
    if (!veriffOpened.current || !token) return;
    const status = await checkVeriff(token);
    if (status === "approved") {
      veriffOpened.current = false;
      toast("Kimliyiniz təsdiqləndi ✓", "success");
      await refreshProfile();
    } else if (status === "declined") {
      veriffOpened.current = false;
      toast("Doğrulama alınmadı — yenidən cəhd edin", "error");
      await refreshProfile();
    }
    // "pending" → istifadəçiyə heç nə demirik, növbəti qayıdışda yenidən soruşulur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Kimlik doğrulamasının vəziyyəti — səhifə açılanda bir dəfə soruşulur.
  useEffect(() => {
    if (!token) return;
    identityStatus(token).then(setIdStatus).catch(() => undefined);
  }, [token]);

  /* Veriff haqqının ödənişindən qayıdış: /payment/return bizi
     `/profile?veriffFee=success` ünvanına gətirir. Ödənişin HƏQİQƏTƏN keçdiyini
     serverdən soruşuruq (brauzerin «uğurlu» mesajına inanmırıq) və təsdiqlənən
     kimi Veriff pəncərəsini özümüz açırıq — istifadəçi bir də düymə axtarmasın. */
  useEffect(() => {
    if (typeof window === "undefined" || !token) return;
    const sp = new URLSearchParams(window.location.search);
    const r = sp.get("veriffFee");
    if (!r) return;
    window.history.replaceState({}, "", "/profile");
    if (r !== "success") { toast("Ödəniş baş tutmadı", "error"); return; }
    (async () => {
      setVeriffBusy(true);
      for (let i = 0; i < 30; i++) {           // ~60 saniyə: callback gecikə bilər
        const st = await identityStatus(token);
        setIdStatus(st);
        if (st.fee.paid) {
          const v = await openVeriff(token, { sameTab: true });
          if (v.ok) { veriffOpened.current = true; return; }
          setVeriffBusy(false);
          toast(v.message || "Veriff açılmadı — yenidən cəhd edin", "error");
          return;
        }
        await new Promise((res) => setTimeout(res, 2000));
      }
      setVeriffBusy(false);
      toast("Ödəniş hələ təsdiqlənməyib. Bir azdan yenidən cəhd edin.", "error");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Veriff bitəndən sonra bizə /profile?veriff=done ilə qaytarır.
  useEffect(() => {
    if (typeof window === "undefined" || !token) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("veriff") !== "done") return;
    window.history.replaceState({}, "", "/profile");
    veriffOpened.current = true;
    syncVeriffResult();
  }, [token, syncVeriffResult]);

  useEffect(() => {
    const onBack = () => { if (document.visibilityState === "visible") syncVeriffResult(); };
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [syncVeriffResult]);

  // ---- Telefon nömrələri (çoxlu, biri əsas) ----
  const [phones, setPhones] = useState<any[]>([]);
  // Doğrulama kartları — hansı kartın paneli açıqdır (bir anda biri).
  // Profil bölmələri — bağlı kartlar; başlığa klik edəndə biri açılır (accordion).
  const [openCard, setOpenCard] = useState<string | null>(null);
  const toggleCard = (k: string) => setOpenCard((cur) => (cur === k ? null : k));
  // Bildirişdən /profile#social və ya ?social=... ilə gələndə həmin kart açıq gəlsin.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const h = window.location.hash.replace("#", "");
    if (h === "social" || new URLSearchParams(window.location.search).has("social")) {
      setOpenCard("social");
      setTimeout(() => document.getElementById("social")?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    }
  }, []);
  // İş yeri statusu — EmploymentSection öz məlumatını yükləyəndə kartı doldurur.
  const [workStatus, setWorkStatus] = useState<EmploymentStatus>({ state: "none", label: "İş yeri əlavə edilməyib", hint: "Çalışdığınız şirkəti (VÖEN) qeyd edin" });
  const [newPhone, setNewPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneStep, setPhoneStep] = useState<"" | "code">("");
  const [phoneDevCode, setPhoneDevCode] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);
  // "primary" = əsas nömrəni dəyiş (təsdiqdən sonra avtomatik əsas olur), "add" = əlavə nömrə.
  const [phoneMode, setPhoneMode] = useState<"" | "primary" | "add">("");
  const openPhoneMode = (m: "primary" | "add") => { setPhoneMode(m); setNewPhone(""); setPhoneCode(""); setPhoneStep(""); setPhoneDevCode(""); };
  const cancelPhoneMode = () => { setPhoneMode(""); setNewPhone(""); setPhoneCode(""); setPhoneStep(""); setPhoneDevCode(""); };
  const loadPhones = async () => {
    try { const r = await fetch(`${API}/me/phones`, { headers }).then((x) => x.json()); setPhones(r.phones || []); } catch { /* keç */ }
  };
  const phoneSendCode = async () => {
    if (!newPhone.trim()) return;
    setPhoneBusy(true);
    try {
      const r = await fetch(`${API}/me/phones/send-code`, { method: "POST", headers, body: JSON.stringify({ phone: newPhone.trim() }) }).then((x) => x.json());
      if (r.success) { setPhoneStep("code"); setPhoneDevCode(r.code || ""); toast(r.code ? "Test kodu göstərilir" : "Kod göndərildi", "info"); }
      else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setPhoneBusy(false); }
  };
  const phoneVerify = async () => {
    setPhoneBusy(true);
    const phoneStr = newPhone.trim();
    const makePrimary = phoneMode === "primary";
    try {
      const r = await fetch(`${API}/me/phones/verify`, { method: "POST", headers, body: JSON.stringify({ phone: phoneStr, code: phoneCode.trim() }) }).then((x) => x.json());
      if (r.success) {
        const fresh = await fetch(`${API}/me/phones`, { headers }).then((x) => x.json()).catch(() => null);
        const list = fresh?.phones || [];
        setPhones(list);
        if (makePrimary) {
          const norm = (s: string) => s.replace(/[^\d+]/g, "");
          const match = list.find((p: any) => norm(p.phone) === norm(phoneStr));
          if (match && !match.isPrimary) {
            const pr = await fetch(`${API}/me/phones/${match.id}/primary`, { method: "POST", headers }).then((x) => x.json());
            if (pr.success) { toast("Əsas nömrə dəyişdi — bütün elanlar yeniləndi ✓", "success"); await loadPhones(); await refreshProfile(); }
          } else { toast("Nömrə təsdiqləndi ✓", "success"); }
        } else { toast("Nömrə təsdiqləndi ✓", "success"); }
        setNewPhone(""); setPhoneCode(""); setPhoneStep(""); setPhoneDevCode(""); setPhoneMode("");
      } else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setPhoneBusy(false); }
  };
  const phoneSetPrimary = async (id: number) => {
    if (!confirm("Bu nömrə əsas olacaq və bütün elanlarınızdakı nömrə bununla əvəz olunacaq. Davam edək?")) return;
    try {
      const r = await fetch(`${API}/me/phones/${id}/primary`, { method: "POST", headers }).then((x) => x.json());
      if (r.success) { toast("Əsas nömrə dəyişdi — elanlar yeniləndi ✓", "success"); await loadPhones(); await refreshProfile(); }
      else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); }
  };
  const phoneDelete = async (id: number) => {
    try { await fetch(`${API}/me/phones/${id}`, { method: "DELETE", headers }); await loadPhones(); } catch { toast(t("error"), "error"); }
  };
  useEffect(() => { if (token) loadPhones(); /* eslint-disable-next-line */ }, [token]);

  // ---- Görünürlük (CV / sənəd public-gizli) ----
  const toggleCvPublic = async (pub: boolean) => {
    try { await fetch(`${API}/me/cv/public`, { method: "PUT", headers, body: JSON.stringify({ public: pub }) }); await refreshProfile(); } catch { toast(t("error"), "error"); }
  };
  const toggleDocPublic = async (id: number, pub: boolean) => {
    try { await fetch(`${API}/me/credentials/${id}/public`, { method: "PUT", headers, body: JSON.stringify({ public: pub }) }); await refreshProfile(); } catch { toast(t("error"), "error"); }
  };


  // ---- Rəy konsultasiyası təklifləri (çoxlu) ----
  const [offers, setOffers] = useState<any[]>([]);
  const [offerHasVoen, setOfferHasVoen] = useState(false);
  // İxtisas sahibinin VÖEN hesabı — konsultasiya və referal qazancı bura ödənilir.
  const [voenAcct, setVoenAcct] = useState<{ voen: string; name: string | null; iban: string | null; source: string } | null>(null);
  const [voenForm, setVoenForm] = useState({ voen: "", name: "", iban: "" });
  const [voenEdit, setVoenEdit] = useState(false);
  const [voenBusy, setVoenBusy] = useState(false);
  // İxtisası elə bu bölmədən dəyişmək (əvvəl yalnız «Profili redaktə et»dən mümkün idi).
  const [profEdit, setProfEdit] = useState<string[] | null>(null);   // null = redaktə bağlıdır
  const [profBusy, setProfBusy] = useState(false);
  const saveProfessions = async () => {
    if (!profEdit) return;
    const curP: string[] = (profile.profession ? [profile.profession] : (profile.professions || [])).slice(0, 1);
    // Dəyişim 30 günlük gözləmə yaradır — istifadəçi bilərək təsdiqləsin.
    if (curP.length > 0 && profEdit.length > 0 && !curP.includes(profEdit[0])
      && !confirm(`İxtisas «${curP[0]}» → «${profEdit[0]}» dəyişdirilsin?\n\nYeni ixtisasın endirimli məhsullarından yalnız 30 gün sonra ala biləcəksiniz.`)) return;
    setProfBusy(true);
    try {
      const data = await fetch(`${API}/me`, { method: "PUT", headers, body: JSON.stringify({ professions: profEdit }) }).then((x) => x.json());
      if (data.success) {
        login(token!, data.user);
        await refreshProfile();
        setProfEdit(null);
        resetProDiscounts();   // yeni ixtisasa görə endirimli qiymətlər yenidən hesablanır
        toast(profEdit.length ? "İxtisas yeniləndi ✓" : "İxtisas silindi", "success");
      } else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setProfBusy(false); }
  };
  const saveVoen = async () => {
    const voen = voenForm.voen.replace(/\D/g, "");
    if (voen.length !== 10) { toast("VÖEN 10 rəqəmdən ibarət olmalıdır", "error"); return; }
    if (voenForm.name.trim().length < 3) { toast("VÖEN sahibinin adını yazın", "error"); return; }
    if (!/^AZ\d{2}[A-Z]{4}[A-Z0-9]{20}$/.test(voenForm.iban.replace(/\s+/g, "").toUpperCase())) { toast("IBAN düzgün deyil (AZ + 26 simvol)", "error"); return; }
    setVoenBusy(true);
    try {
      const r = await fetch(`${API}/me/pro-voen`, { method: "PUT", headers, body: JSON.stringify(voenForm) }).then((x) => x.json());
      if (r.success) { toast("VÖEN hesabı yadda saxlandı ✓", "success"); setVoenAcct(r.voenAccount || null); setOfferHasVoen(true); setVoenEdit(false); }
      else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setVoenBusy(false); }
  };
  const emptyOfferForm = { title: "", description: "", durationMinutes: "30", price: "", active: true };
  const [offerForm, setOfferForm] = useState(emptyOfferForm);
  const [editingOfferId, setEditingOfferId] = useState<number | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);
  const loadOffers = async () => {
    try {
      const r = await fetch(`${API}/me/consultation-offers`, { headers }).then((x) => x.json());
      setOfferHasVoen(!!r.hasVoen);
      setVoenAcct(r.voenAccount || null);
      if (r.voenAccount?.source === "PROFILE") setVoenForm({ voen: r.voenAccount.voen || "", name: r.voenAccount.name || "", iban: r.voenAccount.iban || "" });
      setOffers(r.offers || []);
    } catch { /* keç */ }
  };
  const resetOfferForm = () => { setOfferForm(emptyOfferForm); setEditingOfferId(null); };
  const editOffer = (o: any) => { setEditingOfferId(o.id); setOfferForm({ title: o.title || "", description: o.description || "", durationMinutes: String(o.durationMinutes), price: String(o.price), active: o.active }); };
  const saveOffer = async () => {
    setOfferBusy(true);
    const body = JSON.stringify({ title: offerForm.title, description: offerForm.description, durationMinutes: parseInt(offerForm.durationMinutes) || 30, price: parseFloat(offerForm.price) || 0, active: offerForm.active });
    const url = editingOfferId ? `${API}/me/consultation-offers/${editingOfferId}` : `${API}/me/consultation-offers`;
    try {
      const r = await fetch(url, { method: editingOfferId ? "PUT" : "POST", headers, body }).then((x) => x.json());
      if (r.success) { toast("Təklif yadda saxlandı ✓", "success"); resetOfferForm(); await loadOffers(); }
      else toast(r.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setOfferBusy(false); }
  };
  const deleteOffer = async (id: number) => {
    if (!confirm("Bu təklifi silmək istəyirsiniz?")) return;
    try { await fetch(`${API}/me/consultation-offers/${id}`, { method: "DELETE", headers }); if (editingOfferId === id) resetOfferForm(); await loadOffers(); } catch { toast(t("error"), "error"); }
  };
  useEffect(() => { if (token) loadOffers(); /* eslint-disable-next-line */ }, [token]);

  const computeAge = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso); const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
    return a >= 0 && a < 130 ? a : null;
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setAvatarBusy(true);
    try {
      const fd = new FormData();
      fd.append("avatar", file);
      const res = await fetch(`${API}/me/avatar`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
      const data = await res.json();
      if (res.ok && data.success) { login(token!, data.user); await refreshProfile(); }
      else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setAvatarBusy(false); }
  };

  // CV yüklə / sil.
  const [cvBusy, setCvBusy] = useState(false);
  const handleCvUpload = async (file: File | null) => {
    if (!file) return;
    setCvBusy(true);
    try {
      const fd = new FormData();
      fd.append("cv", file);
      const res = await fetch(`${API}/me/cv`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
      const data = await res.json();
      if (res.ok && data.success) { toast("CV yükləndi ✓", "success"); await refreshProfile(); }
      else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setCvBusy(false); }
  };
  const handleCvDelete = async () => {
    try {
      await fetch(`${API}/me/cv`, { method: "DELETE", headers });
      await refreshProfile();
    } catch { toast(t("error"), "error"); }
  };

  const refreshListings = async () => {
    const res = await fetch(`${API}/me/listings`, { headers }).then((r) => r.json());
    setListings(res.listings || []);
  };

  // ── ANLIQ YENİLƏNMƏ ──
  // Admin kimliyi / peşə sənədini / sosial linki təsdiqləyəndə, elanı
  // moderasiya edəndə — bu səhifə yenilənmədən yeni statusu göstərir.
  // Redaktə rejimindədirsə formdakı yazılar SİLİNMİR: yalnız `profile` dəyişir.
  useLive(["identity", "credential", "social", "account", "seller", "business", "consultation"], async () => {
    try {
      const res = await fetch(`${API}/me`, { headers }).then((r) => r.json());
      if (!res.user) return;
      if (editing) setProfile(res.user);
      else await refreshProfile();
    } catch { /* növbəti hadisədə yenə cəhd olunur */ }
    if (token) identityStatus(token).then(setIdStatus).catch(() => undefined);
    loadOffers().catch(() => undefined);
  });
  useLive(["listing"], () => { refreshListings().catch(() => undefined); });

  // OAuth: konfiqurasiya olunmuş platformaları çək + callback qayıdışını idarə et.
  useEffect(() => {
    fetch(`${API}/social/oauth/providers`).then((r) => r.json()).then((d) => setOauthProviders(d.configured || [])).catch(() => {});
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const s = sp.get("social");
    if (s === "connected") { toast("Sosial hesab təsdiqləndi ✓", "success"); refreshProfile(); window.history.replaceState({}, "", "/profile"); }
    else if (s === "error") { toast(sp.get("msg") || "Təsdiq alınmadı", "error"); window.history.replaceState({}, "", "/profile"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDeleteListing = async (id: number) => {
    if (!confirm(t("confirmDeleteListing"))) return;
    const res = await fetch(`${API}/me/listings/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (data.success) {
      toast(t("profileUpdated"), "success");
      refreshListings();
      refreshProfile();
    } else {
      toast(data.message || t("error"), "error");
    }
  };

  const handleReactivateListing = async (id: number) => {
    const res = await fetch(`${API}/me/listings/${id}/reactivate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (data.success) {
      toast(t("listingReactivated"), "success");
      refreshListings();
    } else {
      toast(data.message || t("error"), "error");
    }
  };

  const isListingExpired = (l: any) => l.expiresAt && new Date(l.expiresAt) <= new Date();
  const activeListings = listings.filter((l) => !isListingExpired(l));
  const expiredListings = listings.filter((l) => isListingExpired(l));
  const visibleListings = listingTab === "active" ? activeListings : expiredListings;

  // ====== VEHICLES ======
  const startAddVehicle = () => {
    setVehicleForm({ ...emptyVehicleState });
    setPendingFront(null); setPendingBack(null); setExtractError(null);
    setShowVehicleForm(true);
  };
  const startEditVehicle = (v: any) => {
    setVehicleForm({
      id: v.id,
      brand: v.brand || "",
      model: v.model || "",
      year: v.year ? String(v.year) : "",
      passportImageFront: v.passportImageFront || null,
      passportImageBack: v.passportImageBack || null,
      registrationNumber: v.registrationNumber || "",
      registrationDate: v.registrationDate || "",
      ownerName: v.ownerName || "",
      ownerAddress: v.ownerAddress || "",
      ownershipType: v.ownershipType || "",
      validUntil: v.validUntil || "",
      cardSerial: v.cardSerial || "",
      driverLicense: v.driverLicense || "",
      vehicleType: v.vehicleType || "",
      engineNumber: v.engineNumber || "",
      bodyNumber: v.bodyNumber || "",
      chassisNumber: v.chassisNumber || "",
      color: v.color || "",
      maxMass: v.maxMass || "",
      unloadedMass: v.unloadedMass || "",
      seatCount: v.seatCount ? String(v.seatCount) : "",
      engineCapacity: v.engineCapacity || "",
      issuedBy: v.issuedBy || "",
      specialMarks: v.specialMarks || "",
      aiRaw: null,
      aiVerified: false,
    });
    setPendingFront(null); setPendingBack(null); setExtractError(null);
    setShowVehicleForm(true);
  };
  const cancelVehicleForm = () => {
    setShowVehicleForm(false);
    setVehicleForm({ ...emptyVehicleState });
    setPendingFront(null); setPendingBack(null); setExtractError(null);
  };

  // Şəkil seçilən kimi AI sənədi oxuyur. TƏK üz də kifayətdir: ön üzdə dövlət
  // nişanı və il, arxa üzdə marka, model və ban nömrəsi olur — ikinci üz
  // əlavə olunanda çatışmayan sahələr tamamlanır.
  const tryRunExtract = async (frontFile: File | null, backFile: File | null) => {
    if (!frontFile && !backFile) return;
    setExtractLoading("both"); setExtractError(null);
    const fd = new FormData();
    if (frontFile) fd.append("passportImageFront", frontFile);
    if (backFile) fd.append("passportImageBack", backFile);
    try {
      const res = await fetch(`${API}/me/vehicles/extract`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!data.success) {
        setExtractError(data.message || "Şəkillər oxunmadı");
        return;
      }
      const f = data.fields || {};
      // Texniki pasport rəsmi sənəddir — onun məzmunu kullanıcının manual
      // yazdığından üstündür. Pasportdan oxunan hər sahə formada üzərinə
      // yazılır; kullanıcı istəsə sonra redaktə edə bilər. Pasportda boş
      // qalan (AI null qaytaran) sahələrdə kullanıcının yazdığı saxlanılır.
      const overridden: string[] = [];
      const overrideStr = (key: string, fromAI: string | null | undefined, prev: string): string => {
        const v = (fromAI ?? "").toString().trim();
        if (v && v !== prev) overridden.push(key);
        return v || prev;
      };
      setVehicleForm((prev) => {
        const newBrand = overrideStr("Marka", f.brand, prev.brand);
        const newModel = overrideStr("Model", f.model, prev.model);
        const newYear = overrideStr("İl", f.year ? String(f.year) : null, prev.year);
        const newPlate = overrideStr("Nömrə", f.registrationNumber, prev.registrationNumber);
        const newVin = overrideStr("Ban nömrəsi", f.bodyNumber, prev.bodyNumber);
        return {
          ...prev,
          passportImageFront: data.passportImageFront || prev.passportImageFront,
          passportImageBack: data.passportImageBack || prev.passportImageBack,
          brand: newBrand,
          model: newModel,
          year: newYear,
          registrationNumber: newPlate,
          registrationDate: f.registrationDate || prev.registrationDate || "",
          ownerName: f.ownerName || prev.ownerName || "",
          ownerAddress: f.ownerAddress || prev.ownerAddress || "",
          ownershipType: f.ownershipType || prev.ownershipType || "",
          validUntil: f.validUntil || prev.validUntil || "",
          cardSerial: f.cardSerial || prev.cardSerial || "",
          vehicleType: f.vehicleType || prev.vehicleType || "",
          engineNumber: f.engineNumber || prev.engineNumber || "",
          bodyNumber: newVin,
          chassisNumber: f.chassisNumber || prev.chassisNumber || "",
          color: f.color || prev.color || "",
          maxMass: f.maxMass || prev.maxMass || "",
          unloadedMass: f.unloadedMass || prev.unloadedMass || "",
          seatCount: f.seatCount ? String(f.seatCount) : prev.seatCount || "",
          engineCapacity: f.engineCapacity || prev.engineCapacity || "",
          issuedBy: f.issuedBy || prev.issuedBy || "",
          specialMarks: f.specialMarks || prev.specialMarks || "",
          aiRaw: data.aiRaw,
          aiVerified: !!data.ok,
        };
      });
      // Marka/model/il dəyişikliyi varsa kullanıcıya bildiriş ver — bu sahələr
      // dropdown/select kimi başqa axında doldurulduğundan, dəyişiklik vacibdir.
      if (overridden.length > 0) {
        toast(`AI sənəddən oxudu: ${overridden.join(", ")}`, "success");
      }
      if (!data.ok && data.error) {
        setExtractError(data.error);
      }
    } catch (err: any) {
      setExtractError(err?.message || "Şəkil yüklənmədi");
    } finally {
      setExtractLoading(null);
    }
  };

  const onPickPassportFile = (side: "front" | "back", file: File | null) => {
    if (!file) {
      // Şəkil silinir — əvvəl yüklənmiş fayl adı da təmizlənir (şəkil könüllüdür).
      if (side === "front") { setPendingFront(null); setVehicleForm((p) => ({ ...p, passportImageFront: null })); }
      else { setPendingBack(null); setVehicleForm((p) => ({ ...p, passportImageBack: null })); }
      return;
    }
    const preview = URL.createObjectURL(file);
    if (side === "front") {
      setPendingFront({ file, preview });
      tryRunExtract(file, pendingBack?.file || null);
    } else {
      setPendingBack({ file, preview });
      tryRunExtract(pendingFront?.file || null, file);
    }
  };

  // Şəkili 90° fırlat: yeni File yaradılır, preview dəyişir, sonra avtomatik
  // yenidən extract çağırılır. Kullanıcı yan/tərs çəkilmiş şəkili düzəldə bilir.
  const rotatePending = async (side: "front" | "back", direction: "left" | "right") => {
    const cur = side === "front" ? pendingFront : pendingBack;
    if (!cur) return;
    setExtractError(null);
    try {
      const rotated = await rotateImageFile(cur.file, direction === "right" ? 90 : -90);
      const preview = URL.createObjectURL(rotated);
      const next = { file: rotated, preview };
      if (side === "front") {
        setPendingFront(next);
        tryRunExtract(rotated, pendingBack?.file || null);
      } else {
        setPendingBack(next);
        tryRunExtract(pendingFront?.file || null, rotated);
      }
    } catch (err: any) {
      setExtractError(err?.message || "Şəkil fırlatıla bilmədi");
    }
  };

  const submitVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleForm.brand || !vehicleForm.model || !vehicleForm.year) {
      toast('Marka, model və il tələb olunur', 'error'); return;
    }
    // Texniki sənədin şəkli könüllüdür — bu beş sahə kifayətdir.
    if (!vehicleForm.registrationNumber.trim()) { toast('Maşının nömrəsini (dövlət nişanı) yazın', 'error'); return; }
    if (!vehicleForm.bodyNumber.trim()) { toast('Ban nömrəsini (VIN) yazın', 'error'); return; }
    const yr = parseInt(vehicleForm.year, 10);
    if (!Number.isFinite(yr) || yr < 1900 || yr > new Date().getFullYear() + 1) { toast('Buraxılış ilini düzgün yazın', 'error'); return; }
    const url = vehicleForm.id ? `${API}/me/vehicles/${vehicleForm.id}` : `${API}/me/vehicles`;
    const method = vehicleForm.id ? 'PUT' : 'POST';
    const body = {
      brand: vehicleForm.brand,
      model: vehicleForm.model,
      year: vehicleForm.year,
      passportImageFront: vehicleForm.passportImageFront,
      passportImageBack: vehicleForm.passportImageBack,
      registrationNumber: vehicleForm.registrationNumber.replace(/[\s-]/g, '').toUpperCase(),
      registrationDate: vehicleForm.registrationDate,
      ownerName: vehicleForm.ownerName,
      ownerAddress: vehicleForm.ownerAddress,
      ownershipType: vehicleForm.ownershipType,
      validUntil: vehicleForm.validUntil,
      cardSerial: vehicleForm.cardSerial,
      driverLicense: vehicleForm.driverLicense.trim(),
      vehicleType: vehicleForm.vehicleType,
      engineNumber: vehicleForm.engineNumber,
      bodyNumber: vehicleForm.bodyNumber.replace(/\s/g, '').toUpperCase(),
      chassisNumber: vehicleForm.chassisNumber,
      color: vehicleForm.color,
      maxMass: vehicleForm.maxMass,
      unloadedMass: vehicleForm.unloadedMass,
      seatCount: vehicleForm.seatCount,
      engineCapacity: vehicleForm.engineCapacity,
      issuedBy: vehicleForm.issuedBy,
      specialMarks: vehicleForm.specialMarks,
      aiRaw: vehicleForm.aiRaw,
      aiVerified: vehicleForm.aiVerified,
    };
    const res = await fetch(url, { method, headers, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.success) {
      toast(vehicleForm.id ? t('profileUpdated') : 'Avtomobil əlavə edildi', 'success');
      cancelVehicleForm();
      refreshProfile();
    } else {
      toast(data.message || t('error'), 'error');
    }
  };
  const deleteVehicle = async (id: number) => {
    if (!confirm('Avtomobili silmək istəyirsiniz?')) return;
    const res = await fetch(`${API}/me/vehicles/${id}`, { method: 'DELETE', headers });
    const data = await res.json();
    if (data.success) { toast(t('profileUpdated'), 'success'); refreshProfile(); }
    else toast(data.message || t('error'), 'error');
  };

  // ====== WORKPLACES ======
  const startAddWorkplace = () => { setWorkplaceForm({ id: null, name: "", address: "" }); setShowWorkplaceForm(true); };
  const startEditWorkplace = (w: any) => { setWorkplaceForm({ id: w.id, name: w.name, address: w.address }); setShowWorkplaceForm(true); };
  const cancelWorkplaceForm = () => { setShowWorkplaceForm(false); setWorkplaceForm({ id: null, name: "", address: "" }); };
  const submitWorkplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workplaceForm.name || !workplaceForm.address) { toast(t('error'), 'error'); return; }
    const url = workplaceForm.id ? `${API}/me/workplaces/${workplaceForm.id}` : `${API}/me/workplaces`;
    const method = workplaceForm.id ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers, body: JSON.stringify({ name: workplaceForm.name, address: workplaceForm.address }) });
    const data = await res.json();
    if (data.success) {
      toast(t('profileUpdated'), 'success');
      cancelWorkplaceForm();
      refreshProfile();
    } else {
      toast(data.message || t('error'), 'error');
    }
  };
  const deleteWorkplace = async (id: number) => {
    if (!confirm('İş yerini silmək istəyirsiniz?')) return;
    const res = await fetch(`${API}/me/workplaces/${id}`, { method: 'DELETE', headers });
    const data = await res.json();
    if (data.success) { toast(t('profileUpdated'), 'success'); refreshProfile(); }
    else toast(data.message || t('error'), 'error');
  };

  const saveLocation = async () => {
    setLocationSaving(true);
    try {
      const res = await fetch(`${API}/me`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          city: locationDraft.city,
          address: locationDraft.address,
          latitude: locationDraft.latitude,
          longitude: locationDraft.longitude,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast(t("locationSaved"), "success");
        setEditingLocation(false);
        refreshProfile();
      } else {
        toast(data.message || t("error"), "error");
      }
    } catch {
      toast(t("error"), "error");
    } finally {
      setLocationSaving(false);
    }
  };

  const handleSendEmailCode = async () => {
    if (!emailInput) return;
    setEmailError("");
    setEmailLoading(true);
    try {
      const res = await fetch(`${API}/me/email/send-code`, { method: "POST", headers, body: JSON.stringify({ email: emailInput }) });
      const data = await res.json();
      if (data.success) {
        setEmailCodeSent(true);
        setVerificationCode(data.code);
      } else {
        setEmailError(data.message || t("error"));
      }
    } catch { setEmailError(t("error")); }
    finally { setEmailLoading(false); }
  };

  const handleVerifyEmail = async () => {
    if (!emailCode) return;
    setEmailError("");
    setEmailLoading(true);
    try {
      const res = await fetch(`${API}/me/email/verify`, { method: "POST", headers, body: JSON.stringify({ email: emailInput, code: emailCode }) });
      const data = await res.json();
      if (data.success) {
        await refreshProfile(); // tam profili yenilə (profil məlumatlarını silməmək üçün)
        setEmailVerified(true);
        setEmailCodeSent(false);
        setEmailCode("");
        setEmailInput("");
        setVerificationCode("");
        setTimeout(() => setEmailVerified(false), 3000);
      } else {
        setEmailError(data.message || t("error"));
      }
    } catch { setEmailError(t("error")); }
    finally { setEmailLoading(false); }
  };

  // ---- Sosial media hesabları ----
  const addSocial = async () => {
    if (!socialUrl.trim()) return;
    setSocialBusy(true);
    try {
      const res = await fetch(`${API}/me/social`, { method: "POST", headers, body: JSON.stringify({ platform: socialPlatform, url: socialUrl.trim() }) });
      const data = await res.json();
      if (res.ok && data.success) {
        setSocialUrl(""); await refreshProfile();
        if (!data.link?.verified) toast("Əlavə edildi — indi aşağıdakı kodu hesabınızın biosuna yazıb «Yoxla» basın", "success");
      }
      else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setSocialBusy(false); }
  };
  // Kodu yoxla — sistem hesabın ictimai səhifəsini oxuyur.
  const checkSocial = async (id: number) => {
    setSocialCheckBusy(id);
    try {
      const body = proofDraft[id] !== undefined ? { proofUrl: proofDraft[id] } : {};
      const res = await fetch(`${API}/me/social/${id}/check`, { method: "POST", headers, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok || !data.success) { toast(data.message || t("error"), "error"); return; }
      toast(data.message || (data.verified ? "Təsdiqləndi ✓" : "Kod tapılmadı"), data.verified ? "success" : "error");
      await refreshProfile();
    } catch { toast(t("error"), "error"); } finally { setSocialCheckBusy(null); }
  };
  const requestSocialReview = async (id: number) => {
    try {
      const res = await fetch(`${API}/me/social/${id}/request-review`, { method: "POST", headers });
      const data = await res.json();
      if (res.ok && data.success) { toast(data.message || "Admin yoxlamasına göndərildi", "success"); await refreshProfile(); }
      else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); }
  };
  const copyText = (txt: string) => {
    navigator.clipboard?.writeText(txt).then(() => toast("Kopyalandı", "success")).catch(() => toast(txt, "info"));
  };
  const deleteSocial = async (id: number) => {
    try {
      await fetch(`${API}/me/social/${id}`, { method: "DELETE", headers });
      await refreshProfile();
    } catch { toast(t("error"), "error"); }
  };
  // OAuth ilə təsdiq ("hesabla daxil ol" — platforma özü təsdiqləyir).
  const connectOauth = async (platform: string) => {
    try {
      const res = await fetch(`${API}/me/social/oauth/${platform}/start`, { headers });
      const data = await res.json();
      if (res.ok && data.url) window.location.href = data.url;
      else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); }
  };

  // ---- Peşə sənədləri (AI ad-soyad uyğunluğu) ----
  const uploadCredential = async () => {
    if (!credTitle.trim()) { toast("Sənədin başlığını yazın (məs. Diplom)", "error"); return; }
    const myProfs: string[] = profile?.professions?.length ? profile.professions : (profile?.profession ? [profile.profession] : []);
    const prof = credProfession || (myProfs.length === 1 ? myProfs[0] : "");
    if (!myProfs.length) { toast("Əvvəlcə profildə ixtisasınızı qeyd edin (Profili redaktə et)", "error"); return; }
    if (!prof) { toast("Sənədin hansı ixtisasa aid olduğunu seçin", "error"); return; }
    if (!credFile) { toast("Sənəd şəkli seçin", "error"); return; }
    setCredBusy(true);
    try {
      const fd = new FormData();
      fd.append("title", credTitle.trim());
      fd.append("profession", prof);
      fd.append("document", credFile);
      const res = await fetch(`${API}/me/credentials`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }, // FormData — Content-Type avtomatik
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const m = data.document?.nameMatch;
        toast(m ? "Sənəd yükləndi — AI ad-soyadı uyğun tapdı ✓" : "Sənəd yükləndi — AI yoxlaması tamamlandı", m ? "success" : "info");
        setCredTitle(""); setCredFile(null); await refreshProfile();
      } else toast(data.message || t("error"), "error");
    } catch { toast(t("error"), "error"); } finally { setCredBusy(false); }
  };
  // Köhnə (ixtisası qeyd olunmamış) sənədi ixtisasa bağla — admin yenidən yoxlayır.
  const bindDocProfession = async (docId: number, prof: string) => {
    if (!prof) return;
    try {
      const r = await fetch(`${API}/me/credentials/${docId}/profession`, { method: "PUT", headers, body: JSON.stringify({ profession: prof }) }).then((x) => x.json());
      if (r?.success) { toast("Sənəd ixtisasa bağlandı — admin yenidən yoxlayacaq", "success"); await refreshProfile(); }
      else toast(r?.message || t("error"), "error");
    } catch { toast(t("error"), "error"); }
  };
  const deleteCredential = async (id: number) => {
    try {
      await fetch(`${API}/me/credentials/${id}`, { method: "DELETE", headers });
      await refreshProfile();
    } catch { toast(t("error"), "error"); }
  };

  const typeLabel = (type: string) =>
    type === "MECHANIC" ? t("tabMechanic") : type === "PARTS_SELLER" ? t("tabPartsSeller") : t("tabCarOwner");
  const typeColor = (type: string) =>
    type === "MECHANIC" ? "from-green-500 to-emerald-600" : type === "PARTS_SELLER" ? "from-purple-500 to-violet-600" : "from-blue-500 to-blue-600";

  if (authLoading || loading || !profile) {
    return <div className="min-h-[calc(100vh-64px)] flex items-center justify-center"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  // Brauzerlərin çoxunda az-AZ ay adları yoxdur («M04») — adları özümüz veririk.
  const AZ_MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
  const memberDate = (() => { const d = new Date(profile.createdAt); return profile.createdAt && !isNaN(d.getTime()) ? `${d.getDate()} ${AZ_MONTHS[d.getMonth()]} ${d.getFullYear()}` : ""; })();

  const inputCls = "w-full px-4 py-3 bg-input-bg border border-input-border rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/50 placeholder-muted-foreground text-foreground text-sm";

  // ── Doğrulama kartlarının vəziyyəti ──
  // Yalnız İKİ hal: təsdiqlənib, ya təsdiqlənməyib. Veriff-də "gözləmə"
  // vəziyyəti istifadəçiyə göstərilmir (nəticə saniyələr içində gəlir).
  // «Yoxlanılır» YALNIZ həqiqətən sənəd göndəriləndə göstərilir.
  // Veriff sessiyası açılıb yarımçıq qalanda status PENDING olur, amma şəkil
  // yoxdur — əvvəl kart «yoxlanılır» yazıb istifadəçini kilidləyirdi.
  const idSubmitted = !!profile.idCardImage;
  const idState: VerifyState =
    profile.idVerifyStatus === "APPROVED" ? "ok"
    : profile.idVerifyStatus === "PENDING" && idSubmitted ? "pending"
    : "none";
  const primaryPhone: string = phones.find((p: any) => p.isPrimary)?.phone || profile.phone || "";
  const phoneState: VerifyState = primaryPhone ? "ok" : "none";
  const extraPhones = phones.filter((p: any) => !p.isPrimary).length;

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
      {/* Profile Card — şəxsiyyət vəsiqəsi üslubu */}
      <section className="id-card mb-5">
        <header className={`id-card-band bg-gradient-to-r ${idState === "ok" ? "from-emerald-500 to-teal-600" : "from-[var(--brand-from)] to-[var(--brand-to)]"}`}>
          <span className="id-card-icon">🪪</span>
          <div className="min-w-0 flex-1">
            <p className="id-card-kicker">tradixai · şəxsiyyət kartı</p>
            <h2 className="id-card-title">Profil № {String(profile.id || "").padStart(6, "0")}</h2>
          </div>
          <span className={`id-stamp ${idState === "ok" ? "id-stamp-ok" : "id-stamp-none"}`}>{idState === "ok" ? "✓ Doğrulanmış" : "Doğrulanmayıb"}</span>
        </header>
        <div className="p-5 sm:p-7">
        {saved && (
          <div className="mb-4 px-4 py-2 bg-green-500/10 border border-green-500/20 rounded-xl text-green-500 text-sm text-center">
            {t("profileUpdated")}
          </div>
        )}
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          {/* Avatar — Facebook üslubu: böyük şəkil + dəyişmə düyməsi */}
          <div className="relative w-36 h-36 sm:w-40 sm:h-40 shrink-0">
            {profile.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${imgUrl(profile.avatar)}`} alt={profile.name} className="w-full h-full object-cover rounded-full shadow-xl ring-4 ring-card" />
            ) : (
              <div className={`w-full h-full bg-gradient-to-br ${typeColor(profile.type)} rounded-full flex items-center justify-center text-white font-bold text-4xl sm:text-5xl shadow-xl ring-4 ring-card`}>
                {profile.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
              </div>
            )}
            {profile.idVerifyStatus === "APPROVED" && (
              <span className="absolute top-1.5 right-1.5 w-9 h-9 bg-card rounded-full flex items-center justify-center shadow-md" title="Doğrulanmış profil">
                <svg viewBox="0 0 24 24" className="w-8 h-8 text-emerald-500" fill="currentColor">
                  <path d="M12 2l2.39 1.74 2.95-.02 1.13 2.72 2.46 1.62-.62 2.88.62 2.88-2.46 1.62-1.13 2.72-2.95-.02L12 22l-2.39-1.74-2.95.02-1.13-2.72-2.46-1.62.62-2.88-.62-2.88 2.46-1.62 1.13-2.72 2.95.02L12 2z"/>
                  <path d="M10.6 14.6l-2.2-2.2-1.2 1.2 3.4 3.4 6-6-1.2-1.2-4.8 4.8z" fill="#fff"/>
                </svg>
              </span>
            )}
            <label className="absolute bottom-1.5 right-1.5 w-11 h-11 bg-orange-500 rounded-full flex items-center justify-center cursor-pointer shadow-md border-2 border-card hover:bg-orange-600 transition-colors" title="Şəkli dəyiş">
              {avatarBusy ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" /></svg>
              )}
              <input type="file" accept="image/*" className="hidden" disabled={avatarBusy} onChange={(e) => handleAvatarUpload(e.target.files?.[0] || null)} />
            </label>
            {/* Ön kamera ilə birbaşa çək (sağdakı düymə qalereyanı açır) */}
            <CameraCapture facing="user" disabled={avatarBusy} onPick={(f) => handleAvatarUpload(f)} title="Kamera ilə çək"
              className="absolute bottom-1.5 left-1.5 w-11 h-11 bg-card text-lg rounded-full flex items-center justify-center shadow-md border-2 border-card hover:bg-input-bg transition-colors">🤳</CameraCapture>
          </div>

          {/* Info */}
          <div className="flex-1 w-full">
            {editing ? (
              <div className="space-y-3">
                {profile.idCardImage ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">{t("fullName")}</label>
                      <input value={editData.name} disabled readOnly placeholder="Ad Soyad" className={`${inputCls} opacity-60 cursor-not-allowed`} />
                      <p className="text-[11px] text-muted mt-1">🔒 Ad-soyad, FIN, doğum tarixi və cins Veriff təsdiqindən gəlir və dəyişdirilmir.</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">{t("fullName")}</label>
                      <input value={editData.name} onChange={(e) => setEditData((d) => ({ ...d, name: e.target.value }))} placeholder="Ad Soyad" className={inputCls} />
                    </div>
                    <p className="text-[11px] text-amber-500">ⓘ FIN, doğum tarixi və cins <b>əl ilə girilmir</b> — profiliniz <b>təsdiqlənməmiş</b> sayılır. Bu məlumatlar yalnız aşağıdakı <b>«Kimlik təsdiqi» (Veriff)</b> ilə doğrulandıqda avtomatik dolur.</p>
                  </>
                )}
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">İxtisas (yalnız bir ixtisas; dəyişsəniz endirimli alış 30 gün sonra açılır)</label>
                  <ProfessionMultiPicker values={editData.professions} onChange={(v) => setEditData((d) => ({ ...d, professions: v }))} max={1} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Qeyd</label>
                  <textarea value={editData.bio} onChange={(e) => setEditData((d) => ({ ...d, bio: e.target.value }))} rows={3} maxLength={1000} placeholder="Özünüz haqqında qısa məlumat yazın…" className={`${inputCls} resize-none`} />
                  <p className="text-[11px] text-muted mt-1">Bu qeyd profilinizdə görünəcək.</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">{t("phone")}</label>
                  <input value={profile.phone} disabled className={inputCls + " opacity-60 cursor-not-allowed"} />
                  <p className="text-[11px] text-muted mt-1">Nömrəni aşağıdakı «📱 Telefon nömrələri» bölməsindən kod ilə dəyişə bilərsiniz.</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={handleSave} className="px-5 py-2 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-medium">{t("adminSave")}</button>
                  <button onClick={() => setEditing(false)} className="px-5 py-2 bg-input-bg border border-input-border rounded-xl text-sm">{t("adminCancel")}</button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mb-2">
                  <h1 className="text-2xl sm:text-2xl font-bold flex items-center gap-1.5">
                    {profile.name}
                    {/* Doğrulanmış profil nişanı — adın yanında (Facebook/Instagram üslubu).
                        Veriff təsdiqindən sonra həmişəlik qalır. */}
                    {idState === "ok" && (
                      <span title="Doğrulanmış profil" className="shrink-0">
                        <svg viewBox="0 0 24 24" className="w-5 h-5 text-emerald-500" fill="currentColor" aria-label="Doğrulanmış profil">
                          <path d="M12 2l2.39 1.74 2.95-.02 1.13 2.72 2.46 1.62-.62 2.88.62 2.88-2.46 1.62-1.13 2.72-2.95-.02L12 22l-2.39-1.74-2.95.02-1.13-2.72-2.46-1.62.62-2.88-.62-2.88 2.46-1.62 1.13-2.72 2.95.02L12 2z" />
                          <path d="M10.6 14.6l-2.2-2.2-1.2 1.2 3.4 3.4 6-6-1.2-1.2-4.8 4.8z" fill="#fff" />
                        </svg>
                      </span>
                    )}
                  </h1>
                  {profile.type !== "CAR_OWNER" && (
                    <span className={`px-3 py-1 bg-gradient-to-r ${typeColor(profile.type)} rounded-lg text-xs font-medium text-white`}>
                      {typeLabel(profile.type)}
                    </span>
                  )}
                  {profile.verified && <span className="px-2 py-0.5 bg-green-500/10 text-green-500 border border-green-500/20 rounded text-xs">{t("adminVerified")}</span>}
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-x-5 gap-y-1 text-sm text-muted mb-3">
                  {profile.phone && (
                    <span className="flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" /></svg>
                      {profile.phone}
                    </span>
                  )}
                  {profile.email && (
                    <span className="flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" /></svg>
                      {profile.email}
                    </span>
                  )}
                  {memberDate && (
                    <span className="flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" /></svg>
                      {t("memberSince")}: {memberDate}
                    </span>
                  )}
                  {(profile.professions?.length ? profile.professions : (profile.profession ? [profile.profession] : [])).length > 0 && (
                    <span className="flex items-center gap-1.5 flex-wrap">
                      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z" /></svg>
                      {(profile.professions?.length ? profile.professions : [profile.profession]).map((pr: string) => (
                        <span key={pr} className="px-2 py-0.5 rounded-lg text-xs font-semibold bg-orange-500/10 text-orange-500">{pr}</span>
                      ))}
                    </span>
                  )}
                </div>
                {profile.bio && (
                  <p className="text-sm text-foreground/80 mb-3 whitespace-pre-line max-w-prose text-center sm:text-left">{profile.bio}</p>
                )}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <button onClick={() => { setEditData({ name: profile.name, professions: (profile.profession ? [profile.profession] : (profile.professions || [])).slice(0, 1), bio: profile.bio || "", idNumber: profile.idNumber || "", birthDate: profile.birthDate ? String(profile.birthDate).slice(0, 10) : "", gender: profile.gender || "" }); setEditing(true); }} className="flex items-center gap-1.5 px-4 py-2 bg-orange-500/10 text-orange-500 rounded-xl text-sm font-medium hover:bg-orange-500/20 transition-colors">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    {t("editProfile")}
                  </button>
                  {profile.id && (
                    <QRShare path={`/seller/${profile.id}`} title={profile.name} subtitle="Profil" buttonLabel="📱 QR kod" className="flex items-center gap-1.5 px-4 py-2 bg-input-bg border border-input-border rounded-xl text-sm font-medium hover:border-orange-500/50 transition-colors" />
                  )}
                </div>
              </>
            )}
          </div>

          {/* Stats */}
          <div className="flex gap-6 shrink-0">
            <div className="text-center">
              <p className="text-2xl font-bold text-orange-500">{profile._count?.listings || 0}</p>
              <p className="text-xs text-muted">{t("totalListings")}</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-blue-400">{(profile._count?.sentMessages || 0) + (profile._count?.receivedMessages || 0)}</p>
              <p className="text-xs text-muted">{t("messages")}</p>
            </div>
          </div>
        </div>
        </div>
      </section>

      {/* Telefonda yuxarı başlıq yoxdur — hesab menyusu, görünüş, dil və çıxış buradadır. */}
      <MobileAccountMenu />

      {choiceOpen && (
        <IdentityChoiceModal
          status={idStatus}
          busy={veriffBusy}
          onClose={() => setChoiceOpen(false)}
          onVeriff={() => { setChoiceOpen(false); runVeriff(); }}
          onManual={() => { setChoiceOpen(false); setManualOpen(true); }}
        />
      )}

      {manualOpen && (
        <IdentityManualModal
          token={token}
          onClose={() => setManualOpen(false)}
          onSubmitted={() => {
            toast("Kimlik müraciətiniz göndərildi — admin yoxlayacaq", "success");
            refreshProfile();
          }}
        />
      )}

      {/* Kimlik təsdiqi */}
      <IdCard icon="🪪" title="Kimlik təsdiqi" tone={idState === "ok" ? "green" : "brand"}
        collapsible open={openCard === "id"} onToggle={() => toggleCard("id")}
        stamp={idState} stampText={{ ok: "Təsdiqlənmiş", pending: "Yoxlanılır", none: "Təsdiqlənməyib" }}
        summary={idState === "ok"
          ? `${profile.name || ""}${profile.idNumber ? ` · FIN: ${String(profile.idNumber).slice(0, 2)}•••••` : ""}`
          : profile.idVerifyStatus === "PENDING" && idSubmitted ? "Admin yoxlamasındadır" : profile.idVerifyStatus === "REJECTED" ? "Rədd edildi — yenidən göndərin" : "Veriff və ya admin yoxlaması ilə təsdiqləyin"}>
        {idState === "ok" ? (
          <>
            {(profile.birthDate || profile.gender || profile.idNumber) && (
              <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 p-4 rounded-2xl bg-input-bg border border-input-border">
                <IdField label="Ad soyad" value={profile.name} />
                <IdField label="FIN" value={profile.idNumber} mono />
                <IdField label="Doğum tarixi" value={profile.birthDate ? new Date(profile.birthDate).toLocaleDateString("az-AZ") : null} />
                <IdField label="Yaş" value={computeAge(profile.birthDate)} />
                <IdField label="Cins" value={profile.gender} />
              </div>
            )}
            <p className="text-[12px] text-muted flex items-start gap-1.5">
              <span className="text-emerald-500 shrink-0">✓</span>
              Kimliyiniz Veriff ilə doğrulanıb və profiliniz həmişəlik «doğrulanmış profil»dir — bu təsdiq geri qaytarılmır.
            </p>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {profile.idVerifyStatus === "PENDING" && idSubmitted
                ? "⏳ Müraciətiniz admin yoxlamasındadır — nəticə bildiriş kimi gələcək."
                : profile.idVerifyStatus === "REJECTED"
                  ? "Əvvəlki müraciət rədd edildi — yenidən göndərə bilərsiniz."
                  : "Kimliyinizi təsdiqləyin — profilinizdə «doğrulanmış» nişanı görünəcək və alıcılar sizə daha çox etibar edəcək."}
            </p>
            {!(profile.idVerifyStatus === "PENDING" && idSubmitted) && (
              <button onClick={startIdVerify} disabled={veriffBusy}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] disabled:opacity-50">
                {veriffBusy ? "Açılır…" : "🪪 Kimliyi təsdiqlə"}
              </button>
            )}
          </div>
        )}
      </IdCard>

      {/* Telefon nömrələri paneli */}
        <IdCard icon="📱" title="Telefon nömrələri" tone="blue" stamp={phoneState === "ok" ? "ok" : "none"} stampText={{ none: "Nömrə yoxdur" }}
          collapsible open={openCard === "phone"} onToggle={() => toggleCard("phone")}
          summary={primaryPhone ? `${primaryPhone}${extraPhones ? ` · +${extraPhones} əlavə nömrə` : ""}` : "Nömrənizi kod ilə təsdiqləyin"}
          subtitle="Əsas nömrə elanlarınızda göstərilir. Hər nömrə doğrulama kodu ilə təsdiqlənir.">

        {/* Əsas nömrə */}
        {(() => {
          const primary = phones.find((p) => p.isPrimary);
          return (
            <div className="mb-3">
              <p className="text-[11px] font-semibold text-muted mb-1">Əsas nömrə</p>
              <div className="flex items-center gap-2 bg-input-bg border border-input-border rounded-xl px-3 py-2">
                <span className="text-sm font-medium">{primary?.phone || profile.phone || "—"}</span>
                <span className="text-[11px] text-orange-500 font-semibold">★ Əsas</span>
                <button onClick={() => openPhoneMode("primary")} className="ml-auto text-[12px] text-orange-500 font-semibold">Dəyiş</button>
              </div>
            </div>
          );
        })()}

        {/* Dəyişmə / əlavə formu (kod ilə) */}
        {phoneMode && (
          <div className="mb-3 p-3 bg-input-bg/50 border border-input-border rounded-xl space-y-2">
            <p className="text-[11px] font-semibold text-muted">{phoneMode === "primary" ? "Yeni əsas nömrə — kod ilə təsdiqlənəcək və bütün elanlarda dəyişəcək" : "Yeni nömrə əlavə et — kod ilə təsdiqlənəcək"}</p>
            <div className="flex gap-2">
              <input value={newPhone} onChange={(e) => { setNewPhone(e.target.value); setPhoneStep(""); }} placeholder="+994..." className={`${inputCls} flex-1`} />
              <button onClick={phoneSendCode} disabled={phoneBusy || !newPhone.trim()} className="px-4 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50">{phoneBusy ? "..." : "Kod göndər"}</button>
            </div>
            {phoneStep === "code" && (
              <>
                {phoneDevCode && <div className="px-3 py-1.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-500 text-xs text-center">Test kodu: <b>{phoneDevCode}</b></div>}
                <div className="flex gap-2">
                  <input value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)} placeholder="6 rəqəmli kod" maxLength={6} className={`${inputCls} flex-1`} />
                  <button onClick={phoneVerify} disabled={phoneBusy || !phoneCode} className="px-4 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50">{phoneBusy ? "..." : "Təsdiqlə"}</button>
                </div>
              </>
            )}
            <button onClick={cancelPhoneMode} className="text-[12px] text-muted">Ləğv et</button>
          </div>
        )}

        {/* Digər (əlavə) nömrələr */}
        {phones.filter((p) => !p.isPrimary).length > 0 && (
          <div className="mb-3">
            <p className="text-[11px] font-semibold text-muted mb-1">Digər nömrələr</p>
            <div className="space-y-2">
              {phones.filter((p) => !p.isPrimary).map((p) => (
                <div key={p.id} className="flex items-center gap-2 bg-input-bg border border-input-border rounded-xl px-3 py-2">
                  <span className="text-sm font-medium">{p.phone}</span>
                  {p.verified ? <span className="text-[11px] text-green-500">✓ təsdiqli</span> : <span className="text-[11px] text-amber-500">təsdiqlənməyib</span>}
                  <div className="ml-auto flex items-center gap-2">
                    {p.verified && <button onClick={() => phoneSetPrimary(p.id)} className="text-[11px] text-orange-500 font-semibold">Əsas et</button>}
                    <button onClick={() => phoneDelete(p.id)} className="text-muted hover:text-red-500 text-xs">✕</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* + Yeni nömrə əlavə et */}
        {phoneMode !== "add" && (
          <button onClick={() => openPhoneMode("add")} className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-500/10 text-orange-500 rounded-xl text-sm font-semibold hover:bg-orange-500/20 transition-colors">
            <span className="text-base leading-none">＋</span> Yeni nömrə əlavə et
          </button>
        )}
        </IdCard>

      {/* İş yeri paneli — komponent HƏMİŞƏ mount olunur (kartdakı statusu o verir),
          bağlı olanda yalnız gizlədilir. */}
      <IdCard icon="🏢" title="İş yerim" tone="teal" stamp={workStatus.state === "ok" ? "ok" : workStatus.state === "pending" ? "pending" : null}
        collapsible open={openCard === "work"} onToggle={() => toggleCard("work")} summary={workStatus.label}>
        <EmploymentSection embedded onStatus={setWorkStatus} />
      </IdCard>

      {/* Sosial media hesabları — hər hesab ayrıca «kimlik kartı».
          Təsdiq: kod → bio → sistem oxuyur (açarsız); OAuth açarları varsa hesabla daxil olmaq. */}
      <IdCard collapsible open={openCard === "social"} onToggle={() => toggleCard("social")} summary={`${profile.socialLinks?.length || 0} hesab · ${profile.socialLinks?.filter((x: any) => x.verified).length || 0} təsdiqli${profile.emailVerified ? " · email ✓" : ""}`} id="social" icon="🌐" title="Sosial media və email" tone="brand"
        stamp={profile.socialLinks?.some((x: any) => x.verified) ? "ok" : null} stampText={{ ok: `${profile.socialLinks?.filter((x: any) => x.verified).length || 0} təsdiqli` }}
        subtitle="Təsdiqlənmiş hesablar public profilinizdə «✓» ilə görünür. Başqaları sizi Instagram, TikTok və s. adınızla axtaranda birbaşa bu profilə çatır — hesabın sizə məxsus olduğu sistem tərəfindən sübut olunub.">
        {/* Email doğrulaması */}
        <IdMini icon="📧" tone="slate" title="Email" className="mb-3"
          stamp={profile.emailVerified && profile.email ? "ok" : "none"} stampText={{ none: "Təsdiqlənməyib" }}>
          {profile.emailVerified && profile.email ? (
            <div className="flex items-center gap-2 bg-green-500/10 border border-green-500/20 rounded-lg px-3 py-2">
              <span className="text-sm text-green-500 font-medium truncate">{profile.email}</span>
              <span className="text-[11px] text-muted ml-auto">təsdiqlənib</span>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-muted">Email ünvanınızı yazın — sizə doğrulama kodu göndəriləcək.</p>
              <div className="flex gap-2">
                <input type="email" value={emailInput} onChange={(e) => { setEmailInput(e.target.value); setEmailCodeSent(false); setEmailError(""); }} placeholder="ornek@gmail.com" className={`${inputCls} flex-1`} />
                <button onClick={handleSendEmailCode} disabled={emailLoading || !emailInput} className="px-4 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50">{emailLoading ? "..." : "Kod göndər"}</button>
              </div>
              {emailError && <p className="text-[11px] text-red-500">{emailError}</p>}
              {emailCodeSent && (
                <>
                  {verificationCode && <div className="px-3 py-1.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-500 text-xs text-center">Test kodu: <b>{verificationCode}</b></div>}
                  <div className="flex gap-2">
                    <input value={emailCode} onChange={(e) => setEmailCode(e.target.value)} placeholder="6 rəqəmli kod" maxLength={6} className={`${inputCls} flex-1`} />
                    <button onClick={handleVerifyEmail} disabled={emailLoading || !emailCode} className="px-4 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50">{emailLoading ? "..." : "Təsdiqlə"}</button>
                  </div>
                </>
              )}
              {emailVerified && <p className="text-[11px] text-green-500">✓ Email təsdiqləndi!</p>}
            </div>
          )}
        </IdMini>


        {(profile.socialLinks?.length > 0) && (
          <div className="grid grid-cols-1 gap-3 mb-4">
            {profile.socialLinks.map((s: any) => {
              const meta = SOCIAL_META[s.platform] || { label: s.platform, icon: "🔗" };
              const auto = ["telegram", "youtube", "linkedin", "twitter", "website"].includes(s.platform);
              const busy = socialCheckBusy === s.id;
              const pending = !s.verified && !!s.reviewRequestedAt;
              const methodLabel = s.verifyMethod === "OAUTH" ? "hesabla daxil olub" : s.verifyMethod === "BIO_CODE" ? "bio kodu ilə" : s.verifyMethod === "POST_CODE" ? "paylaşım kodu ilə" : s.verifyMethod === "ADMIN" ? "admin yoxlaması ilə" : "";
              return (
                <IdMini key={s.id} tone={s.verified ? "green" : pending ? "amber" : "slate"}
                  icon={<SocialIcon platform={s.platform} className="w-5 h-5" />}
                  title={meta.label}
                  stamp={s.verified ? "ok" : pending ? "pending" : "none"} stampText={{ ok: "Təsdiqli", pending: "Admin yoxlayır", none: "Təsdiqlənməyib" }}
                  sub={<a href={s.url} target="_blank" rel="noreferrer" className="hover:text-orange-500">{s.url.replace(/^https?:\/\/(www\.)?/, "")}</a>}
                  actions={<button onClick={() => { if (confirm(`${meta.label} hesabı silinsin?`)) deleteSocial(s.id); }} className="text-muted hover:text-red-500 text-xs">Sil</button>}>
                  {s.verified ? (
                    <div className="grid grid-cols-2 gap-3">
                      <IdField label="Təsdiq üsulu" value={methodLabel || "təsdiqli"} />
                      <IdField label="Tarix" value={s.verifiedAt ? new Date(s.verifiedAt).toLocaleDateString("az-AZ") : null} />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {/* 1 — kod */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-muted">1. Bu kodu hesabınızın <b>biosuna</b> (təsvir / about) yazıb yadda saxlayın:</span>
                        {s.verifyCode && <span className="id-code text-sm">{s.verifyCode}</span>}
                        {s.verifyCode && <button onClick={() => copyText(s.verifyCode)} className="text-xs font-semibold text-[var(--brand-to)] hover:underline">Kopyala</button>}
                      </div>
                      {/* 2 — platformaya görə yol */}
                      {auto ? (
                        <p className="text-xs text-muted">2. «Yoxla» basın — sistem profilinizi oxuyub kodu tapan kimi hesab təsdiqlənir. Sonra kodu biodan silə bilərsiniz.</p>
                      ) : (
                        <div className="text-xs text-muted space-y-1.5">
                          <p>2. {meta.label} bionu kənar sistemlərə göstərmir. İki yol var:</p>
                          <p>• <b>Avtomatik:</b> kodu bir <b>ictimai paylaşımın</b> mətninə yazın və həmin paylaşımın linkini aşağıya qoyun, sonra «Yoxla».</p>
                          <p>• <b>Admin yoxlaması:</b> kodu bioda saxlayın və «Adminə göndər» basın — admin profilinizi açıb kodu yoxlayacaq.</p>
                          <input value={proofDraft[s.id] ?? s.proofUrl ?? ""} onChange={(e) => setProofDraft((d) => ({ ...d, [s.id]: e.target.value }))}
                            placeholder={`Paylaşım linki (məs. https://www.${s.platform}.com/...)`} className={`${inputCls} text-xs`} />
                        </div>
                      )}
                      {s.lastCheckNote && <p className="text-[11px] text-amber-600 bg-amber-500/10 rounded-lg px-2.5 py-1.5">{s.lastCheckNote}</p>}
                      <div className="flex gap-2 flex-wrap">
                        <button onClick={() => checkSocial(s.id)} disabled={busy}
                          className="px-4 py-2 rounded-xl text-white text-xs font-semibold bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] disabled:opacity-50">
                          {busy ? "Yoxlanılır…" : "🔍 Yoxla"}
                        </button>
                        {!auto && !pending && (
                          <button onClick={() => requestSocialReview(s.id)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-input-bg border border-input-border hover:border-orange-500/50">Adminə göndər</button>
                        )}
                        {pending && <span className="text-[11px] text-amber-600 self-center">⏳ Admin yoxlayır — kodu biodan silməyin</span>}
                        {oauthProviders.includes(s.platform) && (
                          <button onClick={() => connectOauth(s.platform)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-input-bg border border-input-border hover:border-orange-500/50">{meta.label} ilə daxil ol</button>
                        )}
                      </div>
                    </div>
                  )}
                </IdMini>
              );
            })}
          </div>
        )}

        {/* Yeni hesab əlavə et */}
        <div className="p-3.5 rounded-2xl border border-dashed border-input-border">
          <p className="text-xs font-semibold text-muted mb-2">＋ Hesab əlavə et</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={socialPlatform} onChange={(e) => setSocialPlatform(e.target.value)} className="px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm text-foreground sm:w-40">
              {Object.entries(SOCIAL_META).map(([k, m]) => <option key={k} value={k}>{m.icon} {m.label}</option>)}
            </select>
            <input value={socialUrl} onChange={(e) => setSocialUrl(e.target.value)} placeholder={socialPlatform === "website" ? "https://saytiniz.az" : socialPlatform === "telegram" ? "https://t.me/istifadeci" : `https://${socialPlatform === "twitter" ? "x" : socialPlatform}.com/istifadeci`} className="flex-1 px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm text-foreground" />
            <button onClick={addSocial} disabled={socialBusy || !socialUrl.trim()} className="px-4 py-2.5 bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] text-white rounded-xl text-sm font-semibold disabled:opacity-50">{socialBusy ? "..." : "Əlavə et"}</button>
          </div>
          <p className="text-[11px] text-muted mt-1.5">Əlavə etdikdən sonra sizə təsdiq kodu veriləcək. Kod yalnız sahiblik sübutu üçündür — şifrə və ya giriş tələb olunmur.</p>
        </div>
      </IdCard>

      {/* Vehicles section - only for CAR_OWNER */}
      {profile.type === "CAR_OWNER" && (
        <IdCard collapsible open={openCard === "vehicles"} onToggle={() => toggleCard("vehicles")} summary={profile.vehicles?.length ? profile.vehicles.map((v: any) => `${v.brand} ${v.model}`).slice(0, 2).join(", ") : "Avtomobil əlavə edilməyib"} icon="🚗" title={`Avtomobillərim (${profile.vehicles?.length || 0})`} tone="blue"
          actions={!showVehicleForm && (
            <button onClick={startAddVehicle} className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold transition-colors">＋ Əlavə et</button>
          )}>

          {showVehicleForm && (
            <form onSubmit={submitVehicle} className="bg-input-bg/50 border border-input-border rounded-xl p-4 mb-4 space-y-4">
              {/* STEP 1 — şəkillər */}
              <div>
                <p className="text-sm font-semibold mb-0.5 flex items-center gap-1.5">
                  🤖 AI ilə texniki sənəd <span className="px-1.5 py-0.5 rounded-md bg-input-bg text-muted text-[10px] font-medium">könüllü</span>
                </p>
                <p className="text-[11px] text-muted mb-1">
                  Texniki pasportun şəklini çəkin və ya qalereyadan seçin — AI marka, model, il, nömrə və ban nömrəsini özü dolduracaq. Bir üz də kifayətdir; şəkilsiz də aşağıdakı sahələri əl ilə yaza bilərsiniz.
                </p>
                <p className="text-[11px] text-muted-foreground mb-2">
                  Şəkil yan və ya tərs çəkilibsə, alt-da görünən <span className="text-orange-500 font-medium">"Sola fırlat" / "Sağa fırlat"</span> düymələri ilə düz vəziyyətə gətirin — AI o zaman daha düzgün oxuyacaq.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {(["front", "back"] as const).map((side) => {
                    const pending = side === "front" ? pendingFront : pendingBack;
                    const uploadedFilename = side === "front" ? vehicleForm.passportImageFront : vehicleForm.passportImageBack;
                    const previewSrc = pending?.preview
                      || (uploadedFilename ? `${imgUrl(uploadedFilename)}` : null);
                    const sideLabel = side === "front" ? "Ön hissə" : "Arxa hissə";
                    const pendingSlot = side === "front" ? pendingFront : pendingBack;
                    return (
                      <div key={side}>
                        <p className="text-[11px] text-muted-foreground mb-1">{sideLabel}</p>
                        {previewSrc ? (
                          <div>
                            <div className="relative">
                              <img src={previewSrc} alt={sideLabel} className="w-full h-36 object-contain rounded-xl border border-input-border bg-input-bg/40" />
                              <button
                                type="button"
                                onClick={() => onPickPassportFile(side, null)}
                                className="absolute top-1.5 right-1.5 p-1 bg-red-500/80 rounded-lg text-white text-xs"
                                title="Şəkili sil"
                              >×</button>
                            </div>
                            {/* Rotation kontrolu yalnız hələ yüklənməmiş (pending) şəkillər üçün */}
                            {pendingSlot && (
                              <div className="flex gap-1.5 mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => rotatePending(side, "left")}
                                  className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-500 rounded-lg text-[11px] font-medium transition-colors"
                                  title="90° sola fırlat"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                                  </svg>
                                  Sola fırlat
                                </button>
                                <button
                                  type="button"
                                  onClick={() => rotatePending(side, "right")}
                                  className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-500 rounded-lg text-[11px] font-medium transition-colors"
                                  title="90° sağa fırlat"
                                >
                                  Sağa fırlat
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
                                  </svg>
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          /* İki ayrı giriş: tək `accept="image/*"` bir çox Android
                             telefonda yalnız qalereyanı açır — kamera üçün `capture` lazımdır. */
                          <div className="flex flex-col items-center justify-center gap-2 h-36 border-2 border-dashed border-input-border rounded-xl text-xs text-muted bg-input-bg/30 p-2">
                            <span>{sideLabel} şəkli</span>
                            <label className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-orange-500 text-white font-semibold cursor-pointer hover:bg-orange-600 transition-colors">
                              📷 Şəkil çək
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={(e) => { onPickPassportFile(side, e.target.files?.[0] || null); e.target.value = ""; }}
                              />
                            </label>
                            <label className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-orange-500/10 text-orange-500 font-semibold cursor-pointer hover:bg-orange-500/20 transition-colors">
                              🖼️ Qalereya
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => { onPickPassportFile(side, e.target.files?.[0] || null); e.target.value = ""; }}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {extractLoading === "both" && (
                  <p className="text-[11px] text-orange-500 mt-2 flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
                      <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" />
                    </svg>
                    AI sənədi oxuyur, gözləyin...
                  </p>
                )}
                {extractError && (
                  <p className="text-[11px] text-red-500 mt-2">{extractError}</p>
                )}
                {vehicleForm.aiVerified && !extractLoading && !extractError && (
                  <p className="text-[11px] text-green-500 mt-2">✓ AI sənədi oxudu — aşağıdakı sahələri yoxlayın, lazım olsa düzəldin</p>
                )}
              </div>

              {/* Avtomobil məlumatı — bu beş sahə kifayətdir. Texpasportdan oxunan
                  digər sahələr (rəng, mühərrik və s.) soruşulmur, amma oxunubsa saxlanır. */}
              <div>
                <p className="text-sm font-semibold mb-2">Avtomobil məlumatı</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-xs text-muted mb-1">Marka *</span>
                    <input list="veh-brands" value={vehicleForm.brand} onChange={(e) => setVehicleForm({ ...vehicleForm, brand: e.target.value })} placeholder="məs. Toyota" className={inputCls} required />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-muted mb-1">Model *</span>
                    <input list="veh-models" value={vehicleForm.model} onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })} placeholder="məs. Camry" className={inputCls} required />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-muted mb-1">Maşının nömrəsi (dövlət nişanı) *</span>
                    <input value={vehicleForm.registrationNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNumber: e.target.value.toUpperCase() })} placeholder="məs. 77NP518" autoCapitalize="characters" className={`${inputCls} font-mono`} required />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-muted mb-1">Buraxılış ili *</span>
                    <input type="number" inputMode="numeric" min="1900" max={new Date().getFullYear() + 1} value={vehicleForm.year} onChange={(e) => setVehicleForm({ ...vehicleForm, year: e.target.value })} placeholder="məs. 2018" className={inputCls} required />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-muted mb-1">Ban nömrəsi (VIN) *</span>
                    <input value={vehicleForm.bodyNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, bodyNumber: e.target.value.toUpperCase() })} placeholder="17 simvol" maxLength={20} autoCapitalize="characters" className={`${inputCls} font-mono`} required />
                  </label>
                </div>
                <datalist id="veh-brands">{brandNames.map((b) => <option key={b} value={b} />)}</datalist>
                <datalist id="veh-models">{getModels(vehicleForm.brand).map((m) => <option key={m} value={m} />)}</datalist>
              </div>

              <div className="flex gap-2 pt-2 border-t border-input-border/50">
                <button
                  type="submit"
                  disabled={extractLoading !== null}
                  className="px-5 py-2 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {vehicleForm.id ? t("adminSave") : "Yadda saxla"}
                </button>
                <button type="button" onClick={cancelVehicleForm} className="px-5 py-2 bg-input-bg border border-input-border rounded-xl text-sm">{t("adminCancel")}</button>
              </div>
            </form>
          )}

          {!profile.vehicles?.length && !showVehicleForm ? (
            <p className="text-muted text-sm text-center py-4">Hələ avtomobil əlavə etməmisiniz.</p>
          ) : (
            <div className="space-y-2">
              {profile.vehicles?.map((v: any) => {
                const passportRows = ([
                  ['A — Qeydiyyat nişanı', v.registrationNumber],
                  ['B.1 — Qeydiyyat tarixi', v.registrationDate],
                  ['B.2 — İstehsal ili', v.manufactureYear],
                  ['C.1 — Mülkiyyətçi', v.ownerName],
                  ['C.2 — Ünvan', v.ownerAddress],
                  ['C.3 — Mülkiyyət növü', v.ownershipType],
                  ['D.3 — Tip', v.vehicleType],
                  ['E.1 — Mühərrik №', v.engineNumber],
                  ['E.2 — Ban / VIN', v.bodyNumber],
                  ['E.3 — Şassi №', v.chassisNumber],
                  ['E.4 — Rəng', v.color],
                  ['F.1 — Maks. kütlə', v.maxMass],
                  ['F.2 — Yüksüz kütlə', v.unloadedMass],
                  ['F.3 — Oturacaq sayı', v.seatCount],
                  ['G — Mühərrik həcmi', v.engineCapacity],
                  ['H — Etibarlıdır', v.validUntil],
                  ['Verilib', v.issuedBy],
                  ['Kart seriyası', v.cardSerial],
                ] as Array<[string, string | number | null | undefined]>).filter(([, val]) => val !== null && val !== undefined && val !== '');
                return (
                  <IdMini key={v.id} icon="🚗" tone="blue" title={`${v.brand} ${v.model}`}
                    stamp={v.bodyNumber || v.cardSerial ? "ok" : null} stampText={{ ok: "Texpasport" }}
                    sub={v.color || undefined}
                    actions={<div className="flex gap-1.5 shrink-0">
                        <button onClick={() => startEditVehicle(v)} className="p-2 bg-orange-500/10 text-orange-500 rounded-lg hover:bg-orange-500/20 transition-colors" title={t("adminEdit")}>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                        </button>
                        <button onClick={() => deleteVehicle(v.id)} className="p-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 transition-colors" title={t("adminDelete")}>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>}>
                    {/* Vəsiqə sahələri — əsas məlumat həmişə görünür */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
                      <IdField label="Dövlət nişanı" value={v.registrationNumber} mono />
                      <IdField label="İl" value={v.year} />
                      <IdField label="VIN / Ban" value={v.bodyNumber} mono />
                      <IdField label="Mühərrik" value={v.engineCapacity} />
                    </div>
                    {passportRows.length > 0 && (
                      <details className="mt-2">
                        <summary className="text-xs text-orange-500 cursor-pointer hover:text-orange-400">
                          Texniki pasport sahələri ({passportRows.length})
                        </summary>
                        <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                          {passportRows.map(([label, val]) => (
                            <div key={label} className="flex justify-between gap-2 border-b border-input-border/30 py-1">
                              <dt className="text-muted shrink-0">{label}</dt>
                              <dd className="text-foreground text-right truncate">{String(val)}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </IdMini>
                );
              })}
            </div>
          )}
        </IdCard>
      )}

      {/* Workplaces section - for MECHANIC and PARTS_SELLER */}
      {(profile.type === "MECHANIC" || profile.type === "PARTS_SELLER") && (
        <IdCard collapsible open={openCard === "workplaces"} onToggle={() => toggleCard("workplaces")} summary={profile.workplaces?.length ? profile.workplaces.map((w: any) => w.name).slice(0, 2).join(", ") : "Obyekt əlavə edilməyib"} icon="🔧" title={`${t("workplaces")} (${profile.workplaces?.length || 0})`} tone="teal"
          actions={!showWorkplaceForm && (
            <button onClick={startAddWorkplace} className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold transition-colors">＋ {t("addWorkplace")}</button>
          )}>

          {showWorkplaceForm && (
            <form onSubmit={submitWorkplace} className="bg-input-bg/50 border border-input-border rounded-xl p-4 mb-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input value={workplaceForm.name} onChange={(e) => setWorkplaceForm({ ...workplaceForm, name: e.target.value })} placeholder="İş yerinin adı" className={inputCls} required />
                <input value={workplaceForm.address} onChange={(e) => setWorkplaceForm({ ...workplaceForm, address: e.target.value })} placeholder="Ünvan" className={inputCls} required />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-5 py-2 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-medium">{workplaceForm.id ? t("adminSave") : "Əlavə et"}</button>
                <button type="button" onClick={cancelWorkplaceForm} className="px-5 py-2 bg-input-bg border border-input-border rounded-xl text-sm">{t("adminCancel")}</button>
              </div>
            </form>
          )}

          {!profile.workplaces?.length && !showWorkplaceForm ? (
            <p className="text-muted text-sm text-center py-4">Hələ iş yeri əlavə etməmisiniz.</p>
          ) : (
            <div className="space-y-2">
              {profile.workplaces?.map((w: any) => (
                <IdMini key={w.id} icon="🔧" tone="teal" title={w.name} sub={`📍 ${w.address}`}
                  actions={<div className="flex gap-1.5 shrink-0">
                    <button onClick={() => startEditWorkplace(w)} className="p-2 bg-orange-500/10 text-orange-500 rounded-lg hover:bg-orange-500/20 transition-colors" title={t("adminEdit")}>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    </button>
                    <button onClick={() => deleteWorkplace(w.id)} className="p-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 transition-colors" title={t("adminDelete")}>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>} />
              ))}
            </div>
          )}
        </IdCard>
      )}

      {/* My location — default seller location, auto-fills new listings */}
      <IdCard collapsible open={openCard === "location"} onToggle={() => toggleCard("location")} summary={profile.city ? `${profile.city}${profile.address ? ` · ${profile.address}` : ""}` : "Yer qeyd olunmayıb"} icon="📍" title={t('myLocation')} tone="pink" stamp={profile.city || profile.latitude ? "ok" : "none"} stampText={{ ok: "Qeyd olunub", none: "Yoxdur" }}
        actions={!editingLocation && (
          <button onClick={() => setEditingLocation(true)} className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-semibold transition-colors">
            {profile.city || profile.latitude ? t('changeLocation') : t('addLocation')}
          </button>
        )}>

        {editingLocation ? (
          <div className="space-y-3">
            <p className="text-xs text-muted">
              {t('myLocationDesc')}
            </p>
            <LocationPicker
              city={locationDraft.city}
              address={locationDraft.address}
              latitude={locationDraft.latitude}
              longitude={locationDraft.longitude}
              onChange={setLocationDraft}
              height="320px"
            />
            <div className="flex gap-2 pt-2">
              <button
                onClick={saveLocation}
                disabled={locationSaving}
                className="px-5 py-2 bg-gradient-to-r from-orange-500 to-orange-600 rounded-xl text-white text-sm font-medium disabled:opacity-50"
              >
                {locationSaving ? "..." : t('save')}
              </button>
              <button
                onClick={() => {
                  setEditingLocation(false);
                  setLocationDraft({
                    city: profile.city || "",
                    address: profile.address || "",
                    latitude: profile.latitude ?? null,
                    longitude: profile.longitude ?? null,
                  });
                }}
                className="px-5 py-2 bg-input-bg border border-input-border rounded-xl text-sm"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        ) : profile.city || profile.address || profile.latitude ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
            <IdField label="Şəhər" value={profile.city} />
            <IdField label="Ünvan" value={profile.address} />
            <IdField label="Koordinat" value={profile.latitude && profile.longitude ? `${profile.latitude.toFixed(4)}, ${profile.longitude.toFixed(4)}` : null} mono />
          </div>
        ) : (
          <p className="text-muted text-sm text-center py-4">
            {t('locationNotSetYet')}
          </p>
        )}
      </IdCard>

      {/* Rəy konsultasiyası təklifi */}
      <IdCard collapsible open={openCard === "consult"} onToggle={() => toggleCard("consult")} summary={offers.length ? `${offers.length} təklif · ${offers.filter((o) => o.active).length} aktiv` : "Konsultasiya təklifi yoxdur"} icon="🗣️" title="Rəy konsultasiyası" tone="purple" stamp={offers.some((o) => o.active) ? "ok" : null} stampText={{ ok: "Aktiv" }}
        subtitle="İxtisasınız üzrə ödənişli konsultasiya təklif edin. İstifadəçi sizi İxtisas bölməsindən tapıb birbaşa sorğu göndərir; qəbul edən kimi vaxt başlayır. Növbə və vaxt təyini yoxdur — sayğac yalnız qarşılıqlı yazışma zamanı işləyir, yazışma kəsiləndə özü dayanır.">

        {/* İXTİSAS — konsultasiya hansı ixtisas üzrədir. Buradan dəyişmək, yenisini
            dəyişmək olur. BİR HESAB — BİR İXTİSAS; dəyişimdə endirimlər 30 gün gözləyir. */}
        {(() => {
          // Bir hesab — bir ixtisas (köhnə hesablarda bir neçəsi varsa birincisi qüvvədədir).
          const cur: string[] = (profile.profession ? [profile.profession] : (profile.professions || [])).slice(0, 1);
          return (
            <div className="mb-3 p-3 rounded-xl border border-input-border bg-input-bg/40">
              {profEdit === null ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted mb-1.5">🎓 İxtisasınız</p>
                    {cur.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {cur.map((p) => <span key={p} className="px-2.5 py-1 rounded-full bg-purple-500/10 text-purple-600 text-xs font-semibold">{p}</span>)}
                      </div>
                    ) : <p className="text-xs text-amber-600">İxtisas seçilməyib — konsultasiya təklifiniz axtarışda görünməsi üçün ixtisas əlavə edin.</p>}
                    {profile.professionDiscountFrom && new Date(profile.professionDiscountFrom).getTime() > Date.now() && (
                      <p className="text-[11px] text-amber-600 mt-1.5">⏳ İxtisas dəyişdirilib — endirimli alış <b>{new Date(profile.professionDiscountFrom).toLocaleDateString("az-AZ", { day: "numeric", month: "long", year: "numeric" })}</b> tarixindən aktiv olacaq.</p>
                    )}
                  </div>
                  <button type="button" onClick={() => setProfEdit(cur)} className="shrink-0 px-3 py-1.5 rounded-lg bg-orange-500/10 text-orange-500 text-xs font-semibold hover:bg-orange-500/20">
                    ✏️ {cur.length ? "Dəyiş" : "Əlavə et"}
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-sm font-semibold mb-0.5">🎓 İxtisası dəyiş</p>
                  <p className="text-[11px] text-muted mb-2">Bir hesaba yalnız <b>bir ixtisas</b> bağlana bilər. Dəyişmək üçün mövcud ixtisası «✕» ilə silib yenisini seçin.</p>
                  <ProfessionMultiPicker values={profEdit} onChange={setProfEdit} max={1} className={inputCls} />
                  {cur.length > 0 && profEdit.length > 0 && !cur.includes(profEdit[0]) && (
                    <p className="text-[11px] text-amber-600 mt-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                      ⚠️ İxtisası dəyişirsiniz. Yeni ixtisasın <b>endirimli məhsullarından yalnız 30 gün sonra</b> ala biləcəksiniz. Köhnə ixtisasa bağlı təsdiqli sənəd yeni ixtisası təsdiqləmir.
                    </p>
                  )}
                  <div className="flex gap-2 mt-2">
                    <button type="button" onClick={saveProfessions} disabled={profBusy} className="px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">{profBusy ? "..." : "Yadda saxla"}</button>
                    <button type="button" onClick={() => setProfEdit(null)} className="px-4 py-2 bg-input-bg border border-input-border rounded-xl text-sm">Ləğv et</button>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* VÖEN HESABI — məcburidir: konsultasiyadan və referal satışdan qazanılan pul
            bu hesaba ödənilir. Hesab yazılmadan təklif yaratmaq olmur. */}
        <div className={`mb-3 p-3 rounded-xl border ${offerHasVoen && !voenEdit ? "bg-emerald-500/5 border-emerald-500/20" : "bg-amber-500/10 border-amber-500/30"}`}>
          {offerHasVoen && voenAcct && !voenEdit ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-xs">
                <p className="font-semibold text-emerald-600 mb-0.5">✓ VÖEN hesabı — ödənişlər bu hesaba gedir</p>
                <p className="truncate"><span className="text-muted">VÖEN:</span> <b className="font-mono">{voenAcct.voen}</b>{voenAcct.name ? ` · ${voenAcct.name}` : ""}</p>
                {voenAcct.iban && <p className="truncate"><span className="text-muted">IBAN:</span> <span className="font-mono">{voenAcct.iban}</span></p>}
                {voenAcct.source === "BUSINESS" && <p className="text-muted mt-0.5">Təsdiqli biznesinizdən götürülüb. Ayrı hesab yazmaq üçün «Dəyiş» basın.</p>}
              </div>
              <button type="button" onClick={() => setVoenEdit(true)} className="shrink-0 text-xs font-semibold text-orange-500">Dəyiş</button>
            </div>
          ) : (
            <>
              <p className="text-sm font-semibold mb-0.5">🏦 VÖEN hesabınız <span className="text-red-500">*</span></p>
              <p className="text-[11px] text-muted mb-2">
                Rəy konsultasiyasından aldığınız ödənişlər və referal satış komissiyanız bu VÖEN hesabına köçürülür. Hesab yazılmadan təklif yaratmaq və referal ilə satmaq olmur.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-xs text-muted mb-1">VÖEN (10 rəqəm)</span>
                  <input inputMode="numeric" maxLength={10} value={voenForm.voen} onChange={(e) => setVoenForm((f) => ({ ...f, voen: e.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="1234567891" className={`${inputCls} font-mono`} />
                </label>
                <label className="block">
                  <span className="block text-xs text-muted mb-1">VÖEN sahibinin adı</span>
                  <input value={voenForm.name} onChange={(e) => setVoenForm((f) => ({ ...f, name: e.target.value }))} placeholder="məs. Əliyev Rəşad Kamil oğlu" className={inputCls} />
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-xs text-muted mb-1">Bank hesabı (IBAN)</span>
                  <input value={voenForm.iban} onChange={(e) => setVoenForm((f) => ({ ...f, iban: e.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 28) }))} placeholder="AZ00XXXX00000000000000000000" autoCapitalize="characters" className={`${inputCls} font-mono`} />
                </label>
              </div>
              <div className="flex gap-2 mt-2">
                <button type="button" onClick={saveVoen} disabled={voenBusy} className="px-4 py-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">{voenBusy ? "..." : "VÖEN hesabını saxla"}</button>
                {voenEdit && <button type="button" onClick={() => setVoenEdit(false)} className="px-4 py-2 bg-input-bg border border-input-border rounded-xl text-sm">Ləğv et</button>}
              </div>
            </>
          )}
        </div>

        {/* Mövcud təkliflər */}
        {offers.length > 0 && (
          <div className="space-y-2 mb-4">
            {offers.map((o) => (
              <IdMini key={o.id} icon="🗣️" tone="purple" title={o.title || "Rəy konsultasiyası"}
                stamp={o.active ? "ok" : "none"} stampText={{ ok: "Aktiv", none: "Deaktiv" }}
                sub={o.description || undefined}
                actions={<>
                  <button onClick={() => editOffer(o)} className="text-[12px] text-orange-500 font-semibold">Redaktə</button>
                  <button onClick={() => deleteOffer(o.id)} className="text-muted hover:text-red-500 text-sm">✕</button>
                </>}>
                <div className="grid grid-cols-2 gap-3">
                  <IdField label="Müddət" value={`${o.durationMinutes} dəq`} />
                  <IdField label="Qiymət" value={`${o.price} AZN`} />
                </div>
              </IdMini>
            ))}
          </div>
        )}

        {/* Əlavə et / redaktə formu */}
        <div className="p-3 bg-input-bg/40 border border-input-border rounded-xl">
          <p className="text-xs font-semibold text-muted mb-2">{editingOfferId ? "Təklifi redaktə et" : "Yeni təklif əlavə et"}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">Başlıq</label>
              <input value={offerForm.title} onChange={(e) => setOfferForm((f) => ({ ...f, title: e.target.value }))} placeholder="məs. İlk konsultasiya" className={inputCls} />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">Qeyd / təsvir <span className="text-muted font-normal">(nə daxildir, necə keçir)</span></label>
              <textarea value={offerForm.description} onChange={(e) => setOfferForm((f) => ({ ...f, description: e.target.value }))} rows={3} maxLength={1000} placeholder="məs. Backend memarlığı, kod baxışı və suallarınıza cavab. Zoom/çat ilə." className={`${inputCls} resize-none`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Müddət (dəq)</label>
              <input type="number" min={1} value={offerForm.durationMinutes} onChange={(e) => setOfferForm((f) => ({ ...f, durationMinutes: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Qiymət (AZN)</label>
              <input type="number" min={0} value={offerForm.price} onChange={(e) => setOfferForm((f) => ({ ...f, price: e.target.value }))} placeholder="30" className={inputCls} />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm py-2.5">
                <input type="checkbox" checked={offerForm.active} onChange={(e) => setOfferForm((f) => ({ ...f, active: e.target.checked }))} className="w-4 h-4 accent-orange-500" />
                Aktiv
              </label>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={saveOffer} disabled={offerBusy || (!offerHasVoen && !editingOfferId)} title={!offerHasVoen ? "Əvvəlcə VÖEN hesabınızı yazın" : undefined} className="px-5 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">{offerBusy ? "..." : editingOfferId ? "Yenilə" : "Əlavə et"}</button>
            {editingOfferId && <button onClick={resetOfferForm} className="px-4 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm">Ləğv et</button>}
            <Link href="/consultations" className="px-4 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm font-semibold self-center ml-auto">Sorğularıma bax →</Link>
          </div>
        </div>
      </IdCard>

      {/* CV (tərcümeyi-hal) */}
      <IdCard collapsible open={openCard === "cv"} onToggle={() => toggleCard("cv")} summary={profile.cvFile ? (profile.cvPublic ? "Yüklənib · profildə görünür" : "Yüklənib · gizli") : "CV yüklənməyib"} icon="📄" title="CV (Tərcümeyi-hal)" tone="slate" stamp={profile.cvFile ? "ok" : "none"} stampText={{ ok: profile.cvPublic ? "Public" : "Yüklənib", none: "Yoxdur" }}
        subtitle="CV-nizi PDF və ya şəkil kimi əlavə edin. İstədiyiniz vaxt dəyişə və ya silə bilərsiniz.">
        {profile.cvFile ? (
          <div className="flex items-center gap-3 flex-wrap">
            <a href={`${imgUrl(profile.cvFile)}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm font-medium hover:bg-orange-500/10">
              📎 CV-yə bax
            </a>
            <label className="px-4 py-2.5 bg-orange-500/10 text-orange-500 rounded-xl text-sm font-semibold cursor-pointer hover:bg-orange-500/20">
              {cvBusy ? "..." : "Dəyiş"}
              <input type="file" accept=".pdf,image/*" className="hidden" disabled={cvBusy} onChange={(e) => handleCvUpload(e.target.files?.[0] || null)} />
            </label>
            <CameraCapture disabled={cvBusy} onPick={(f) => handleCvUpload(f)} className="px-4 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm font-semibold hover:bg-orange-500/10">📷 Çək</CameraCapture>
            <button onClick={handleCvDelete} className="px-4 py-2.5 bg-red-500/10 text-red-500 rounded-xl text-sm font-semibold hover:bg-red-500/20">Sil</button>
            <button onClick={() => toggleCvPublic(!profile.cvPublic)} className={`px-4 py-2.5 rounded-xl text-sm font-semibold ${profile.cvPublic ? "bg-green-500/10 text-green-500" : "bg-input-bg text-muted border border-input-border"}`}>
              {profile.cvPublic ? "✓ Public (görünür)" : "Gizli — public et"}
            </button>
          </div>
        ) : (
          <>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50">
            {cvBusy ? "Yüklənir…" : "📤 CV yüklə (PDF/şəkil)"}
            <input type="file" accept=".pdf,image/*" className="hidden" disabled={cvBusy} onChange={(e) => handleCvUpload(e.target.files?.[0] || null)} />
          </label>
          <CameraCapture disabled={cvBusy} onPick={(f) => handleCvUpload(f)} className="inline-flex items-center gap-2 ml-2 px-4 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm font-semibold hover:bg-orange-500/10">📷 Şəkil çək</CameraCapture>
          </>
        )}
      </IdCard>

      {/* Peşə sənədləri (diplom / sertifikat / lisenziya) — AI ad-soyad uyğunluğunu yoxlayır */}
      <IdCard collapsible open={openCard === "docs"} onToggle={() => toggleCard("docs")} summary={profile.professionDocuments?.length ? `${profile.professionDocuments.length} sənəd` : "Sənəd yüklənməyib"} icon="🎓" title="Peşə sənədləri" tone="amber"
        stamp={profile.professionDocuments?.some((d: any) => d.status === "APPROVED") ? "ok" : profile.professionDocuments?.length ? "pending" : null}
        subtitle={<>Diplom, sertifikat və ya lisenziyanızı yükləyin və <b>hansı ixtisası sübut etdiyini</b> seçin. AI sənəddəki ad-soyadı ({profile.name || "—"}) yoxlayır, son qərarı admin verir. Təsdiqlənən ixtisas üçün mağazaların <b>🎓 ixtisas endirimləri</b> avtomatik tətbiq olunur və referal satışda «diplom» şərti ödənir.</>}>

        {/* Mövcud sənədlər */}
        {profile.professionDocuments?.length > 0 && (
          <div className="space-y-2.5 mb-4">
            {profile.professionDocuments.map((d: any) => {
              const score = typeof d.nameMatchScore === "number" ? Math.round(d.nameMatchScore * 100) : null;
              const matchCls = d.nameMatch ? "bg-green-500/10 text-green-500" : "bg-amber-500/10 text-amber-500";
              const matchLabel = d.nameMatch ? `✓ Ad-soyad uyğundur${score !== null ? ` (${score}%)` : ""}` : `⚠ Ad-soyad uyğun deyil${score !== null ? ` (${score}%)` : ""}`;
              const stCls = d.status === "APPROVED" ? "bg-green-500/10 text-green-500" : d.status === "REJECTED" ? "bg-red-500/10 text-red-500" : "bg-amber-500/10 text-amber-500";
              const stLabel = d.status === "APPROVED" ? "Təsdiqlənib" : d.status === "REJECTED" ? "Rədd edildi" : "Yoxlanılır";
              return (
                <div key={d.id} className="flex gap-3 items-start bg-input-bg border border-input-border rounded-xl p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${imgUrl(d.image)}`} alt={d.title} className="w-16 h-16 object-cover rounded-lg border border-input-border shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold truncate">{d.title}</p>
                      {d.documentType && <span className="text-[11px] text-muted">· {d.documentType}</span>}
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${stCls}`}>{stLabel}</span>
                    </div>
                    {d.profession
                      ? <p className="text-[11px] mt-0.5"><span className="text-muted">Sübut etdiyi ixtisas:</span> <b>{d.profession}</b>{d.validUntil ? <span className="text-muted"> · {new Date(d.validUntil).toLocaleDateString("az-AZ")} tarixinədək</span> : null}</p>
                      : (
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] text-amber-600">⚠ İxtisasa bağlanmayıb — endirim/referal üçün seçin:</span>
                          <select defaultValue="" onChange={(e) => bindDocProfession(d.id, e.target.value)} className="text-[11px] px-2 py-1 bg-input-bg border border-input-border rounded-lg">
                            <option value="" disabled>İxtisas seçin</option>
                            {(profile.professions?.length ? profile.professions : (profile.profession ? [profile.profession] : [])).map((p: string) => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </div>
                      )}
                    {d.holderName && <p className="text-[11px] text-muted mt-0.5">Sənəddə: {d.holderName}</p>}
                    <span className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${matchCls}`}>{matchLabel}</span>
                    {d.aiReason && <p className="text-[11px] text-muted mt-1 leading-snug">{d.aiReason}</p>}
                    <button onClick={() => toggleDocPublic(d.id, !d.isPublic)} className={`inline-block mt-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold ${d.isPublic ? "bg-green-500/10 text-green-500" : "bg-input-bg text-muted border border-input-border"}`}>
                      {d.isPublic ? "✓ Public (YES)" : "Gizli — public et"}
                    </button>
                  </div>
                  <button onClick={() => deleteCredential(d.id)} className="text-muted hover:text-red-500 text-xs shrink-0" title="Sil">✕</button>
                </div>
              );
            })}
          </div>
        )}

        {/* Yeni sənəd əlavə et */}
        <div className="flex flex-col sm:flex-row gap-2">
          {(() => {
            const myProfs: string[] = profile.professions?.length ? profile.professions : (profile.profession ? [profile.profession] : []);
            return myProfs.length > 1 ? (
              <select value={credProfession} onChange={(e) => setCredProfession(e.target.value)} className={`${inputCls} sm:w-44`}>
                <option value="">İxtisas seçin…</option>
                {myProfs.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : myProfs.length === 1 ? (
              <span className="px-3 py-3 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-to)] text-sm font-semibold whitespace-nowrap">🎓 {myProfs[0]}</span>
            ) : (
              <span className="px-3 py-3 rounded-xl bg-amber-500/10 text-amber-700 text-xs">Əvvəlcə profildə ixtisas qeyd edin</span>
            );
          })()}
          <input
            value={credTitle}
            onChange={(e) => setCredTitle(e.target.value)}
            placeholder="Başlıq (məs. Diplom, Həkimlik lisenziyası)"
            className={`${inputCls} sm:flex-1`}
          />
          <label className="px-4 py-3 bg-input-bg border border-input-border rounded-xl text-sm cursor-pointer text-center hover:bg-orange-500/5 transition-colors">
            <span className="text-muted">{credFile ? `📎 ${credFile.name.slice(0, 22)}` : "🖼 Qalereya"}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setCredFile(e.target.files?.[0] || null)} />
          </label>
          {/* Sənədi telefonla birbaşa çəkmək (əvvəl yalnız qalereyadan seçmək olurdu) */}
          <CameraCapture onPick={setCredFile} className="px-4 py-3 bg-orange-500/10 text-orange-500 border border-orange-500/20 rounded-xl text-sm font-semibold text-center hover:bg-orange-500/20 transition-colors whitespace-nowrap">📷 Şəkil çək</CameraCapture>
          <button
            onClick={uploadCredential}
            disabled={credBusy}
            className="px-5 py-3 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            {credBusy ? "AI yoxlayır…" : "Yüklə və yoxla"}
          </button>
        </div>
      </IdCard>

      {/* Bağlı cihazlar — kartların sonunda, elanlardan əvvəl */}
      <div>
        <IdCard icon="🔗" title="Bağlı cihazlar" tone="slate" collapsible open={openCard === "devices"} onToggle={() => toggleCard("devices")}
          summary="Profilinizə daxil olan cihazlar — tanımadığınızı çıxarın">
          <ConnectedDevices embedded />
        </IdCard>
      </div>
      {/* ── Aşağıda: elanlarım ── */}
      <div className="h-3" />

      {/* My Listings */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">{t("myListings")} ({listings.length})</h2>
        <div className="flex items-center gap-4">
          <Link href="/reviews" className="text-sm text-muted hover:text-orange-500 transition-colors">⭐ Aldığım rəylər</Link>
          <Link href="/account" className="text-sm text-orange-500 hover:text-orange-400 transition-colors">{t("addListing")} &rarr;</Link>
        </div>
      </div>

      {/* Tabs: Active / Expired */}
      <div className="flex gap-1 bg-input-bg border border-input-border rounded-xl p-1 mb-4 w-fit">
        <button
          onClick={() => setListingTab("active")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${listingTab === "active" ? "bg-orange-500 text-white shadow-sm" : "text-muted hover:text-foreground"}`}
        >
          {t("activeListings")} ({activeListings.length})
        </button>
        <button
          onClick={() => setListingTab("expired")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${listingTab === "expired" ? "bg-orange-500 text-white shadow-sm" : "text-muted hover:text-foreground"}`}
        >
          {t("expiredListings")} ({expiredListings.length})
        </button>
      </div>

      {visibleListings.length === 0 ? (
        <div className="text-center py-12 surface text-muted">
          {listingTab === "active" ? (
            <>
              <p>{t("noListingsYet")}</p>
              <Link href="/account" className="text-orange-500 text-sm mt-2 inline-block">{t("createFirstListing")}</Link>
            </>
          ) : (
            <p>{t("noExpiredListings")}</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleListings.map((l) => {
            const expired = isListingExpired(l);
            const cardInner = (
              <>
                <div className="aspect-[4/3] bg-input-bg overflow-hidden relative">
                  {l.images && l.images.length > 0 ? (
                    <img
                      src={l.images[0].startsWith("http") ? l.images[0] : `${imgUrl(l.images[0])}`}
                      alt={l.title}
                      loading="lazy"
                      className={`w-full h-full object-cover transition-transform duration-500 ease-out ${expired ? "opacity-50 grayscale" : "group-hover:scale-110"}`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <svg className="w-12 h-12 text-muted-foreground/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                      </svg>
                    </div>
                  )}
                  <div className="absolute top-2 left-2 flex flex-col gap-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shadow-sm ${l.type === "SERVICE" ? "bg-emerald-500 text-white" : "bg-orange-500 text-white"}`}>
                      {l.type === "SERVICE" ? t("service") : t("product")}
                    </span>
                    {expired && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500 text-white shadow-sm">
                        {t("expiredBadge")}
                      </span>
                    )}
                    {/* Moderasiya vəziyyəti — yalnız sahibi görür */}
                    {l.status === "PENDING" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500 text-white shadow-sm">
                        ⏳ Gözləmədə
                      </span>
                    )}
                    {l.status === "REJECTED" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-600 text-white shadow-sm">
                        Rədd edildi
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3 flex-1 flex flex-col">
                  <span className="px-1.5 py-0.5 bg-input-bg border border-input-border rounded text-[10px] w-fit mb-1.5 truncate max-w-full">{l.category}</span>
                  <h3 className="font-medium text-sm truncate">{l.title}</h3>
                  {l.status === "PENDING" && (
                    <p className="mt-1 text-[11px] text-amber-500">Admin təsdiqi gözlənilir — saytda hələ görünmür.</p>
                  )}
                  {l.status === "REJECTED" && (
                    <p className="mt-1 text-[11px] text-red-500">Rədd edildi{l.rejectReason ? `: ${l.rejectReason}` : ""}</p>
                  )}
                  <div className="flex items-center justify-between mt-1.5 mb-2">
                    <span className="text-orange-500 font-bold text-sm">{l.price} AZN</span>
                    <div className="flex items-center gap-2 text-muted text-[10px]">
                      <span className="flex items-center gap-0.5">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        {l.viewCount}
                      </span>
                      <span className="flex items-center gap-0.5">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                        {l._count?.comments || 0}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1.5 mt-auto">
                    {expired ? (
                      <button
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleReactivateListing(l.id); }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 bg-green-500/10 text-green-500 rounded-lg text-xs font-medium hover:bg-green-500/20 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                        {t("reactivate")}
                      </button>
                    ) : (
                      <Link
                        href={`/account?edit=${l.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 bg-orange-500/10 text-orange-500 rounded-lg text-xs font-medium hover:bg-orange-500/20 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                        {t("adminEdit")}
                      </Link>
                    )}
                    <button
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDeleteListing(l.id); }}
                      className="flex items-center justify-center px-2 py-1.5 bg-red-500/10 text-red-500 rounded-lg text-xs font-medium hover:bg-red-500/20 transition-colors"
                      title={t("adminDelete")}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                </div>
              </>
            );
            return expired ? (
              <div key={l.id} className="bg-card border border-card-border rounded-xl overflow-hidden flex flex-col">
                {cardInner}
              </div>
            ) : (
              <Link
                key={l.id}
                href={`/marketplace/${l.id}`}
                className="bg-card border border-card-border rounded-xl overflow-hidden flex flex-col group hover:border-orange-500/30 transition-colors"
              >
                {cardInner}
              </Link>
            );
          })}
        </div>
      )}

    </div>
  );
}
