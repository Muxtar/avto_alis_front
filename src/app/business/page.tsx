"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useLive } from "@/lib/live";
import { useLanguage } from "@/lib/LanguageContext";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import LocationPicker from "@/components/LocationPickerWrapper";
import SellerContract from "@/components/SellerContract";
import QRShare from "@/components/QRShare";
import IdCard, { IdMini } from "@/components/IdCard";
import PageHero, { heroBtn, heroBtnPrimary } from "@/components/PageHero";
import ProfessionPicker from "@/components/ProfessionPicker";
import CameraCapture from "@/components/CameraCapture";
import { STORE_CATEGORIES as ACTIVITY_AREAS } from "@/lib/storeCategories";

// Obyektin mağaza kateqoriyaları (ən azı biri) — sorğular bu kateqoriyalar üzrə göndərilir.
const NEED_AREA = "Ən azı bir mağaza kateqoriyası seçin";

interface Bank { id: number; iban: string; title: string | null; isActive: boolean; isPrimary: boolean }
interface BizObject { id: number; name: string; phone: string | null; address: string; city: string | null; activityAreas: string[]; buyAreas?: string[]; isActive: boolean; latitude: number | null; longitude: number | null; _count?: { listings: number } }
interface Member { id: number; status?: string; canSell?: boolean; canBuy?: boolean; user: { id: number; name: string; publicId: string | null }; object: { id: number; name: string } | null }
interface Business {
  id: number; kind: string; proofType: string; name: string; voen: string; ownerName: string; founderName: string; phone: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED"; isActive: boolean; rejectionReason: string | null;
  website?: string | null; instagram?: string | null; facebook?: string | null; tiktok?: string | null; youtube?: string | null; linkedin?: string | null;
  banks: Bank[]; objects: BizObject[]; members: Member[];
}

const blankFiles = { taxDocImage: null, companyDocImage: null, powerOfAttorneyImage: null, bankDocImage: null, idCardImage: null, selfieImage: null } as Record<string, File | null>;

// Şəxs növü VÖEN-in son rəqəmindən avtomatik təyin olunur (əl ilə seçilmir):
//   son rəqəm 1 → Hüquqi şəxs (LEGAL), 2 → Fiziki şəxs (PHYSICAL).
// Server də eyni məntiqlə yoxlayır (mənbə odur); bu yalnız UI göstərişi üçündür.
function kindFromVoen(voen?: string | null): "LEGAL" | "PHYSICAL" | null {
  const digits = String(voen || "").replace(/\D/g, "");
  if (!digits) return null;
  const last = digits[digits.length - 1];
  return last === "1" ? "LEGAL" : last === "2" ? "PHYSICAL" : null;
}

export default function BusinessPage() {
  const router = useRouter();
  const { token, authLoading, isLoggedIn } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [publicId, setPublicId] = useState("");
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [openBizId, setOpenBizId] = useState<number | null>(null); // açıq (genişlənmiş) biznes kartı
  const [addObjFor, setAddObjFor] = useState<number | null>(null); // obyekt əlavə forması açıq olan biznes
  // Biznes redaktəsi (ad/sahib/təsisçi/telefon) — dəyişiklik admin yenidən təsdiqi tələb edir.
  const [bizEdit, setBizEdit] = useState<{ id: number; name: string; ownerName: string; founderName: string; phone: string; proofType: string } | null>(null);
  const [bizEditDoc, setBizEditDoc] = useState<File | null>(null); // yeni şirkət/vergi sənədi
  const [bizEditBank, setBizEditBank] = useState<File | null>(null); // yeni bank sənədi
  const [busy, setBusy] = useState(false);
  // Kimlik statusu — istifadəçiyə dəqiq səbəb göstərmək üçün.
  const [idVerified, setIdVerified] = useState<boolean | null>(null); // kimlik təqdim olunub?
  const [identityReusable, setIdentityReusable] = useState(false); // kimlik+üz təsdiqlənib (>50%) → biznesdə təkrar istənilmir

  // Biznes yaratma haqqı — birdəfəlik ödəniş (məbləği admin paneldən dəyişilir).
  const [fee, setFee] = useState<{ amount: number; required: boolean; paid: boolean } | null>(null);
  const [feePayUrl, setFeePayUrl] = useState<string | null>(null); // şlüz səhifəsi (iframe)
  const [feeBusy, setFeeBusy] = useState(false);

  // create form
  const [kind, setKind] = useState("PHYSICAL");
  const [proofType, setProofType] = useState("TAX_DOC");
  const [f, setF] = useState({ name: "", voen: "", ownerName: "", founderName: "", phone: "", website: "", instagram: "", facebook: "", tiktok: "", youtube: "", linkedin: "" });
  const [files, setFiles] = useState<Record<string, File | null>>(blankFiles);
  const [banks, setBanks] = useState<{ iban: string; title: string }[]>([{ iban: "", title: "" }]);
  const [bizInfoReading, setBizInfoReading] = useState(false); // AI vergi sənədindən şirkət məlumatı oxuyur
  const [bizInfoFilled, setBizInfoFilled] = useState(false);
  const [ownerCheck, setOwnerCheck] = useState<{ isOwner: boolean; message: string } | null>(null); // kimlik ↔ rəhbər uyğunluğu
  const [bankDropOver, setBankDropOver] = useState(false);
  const [docDropKey, setDocDropKey] = useState<string | null>(null);
  // Bank sənədləri (bir neçə) — hər biri AI ilə oxunur, biri "əsas" (ödəniş) seçilir.
  const [bankDocs, setBankDocs] = useState<{ file: File; accounts: { iban: string; bankName: string | null }[]; reading: boolean }[]>([]);
  const [primaryBankIdx, setPrimaryBankIdx] = useState(0);

  // per-business inline inputs
  const [bankInput, setBankInput] = useState<Record<number, { iban: string; title: string }>>({});
  const [showAddBank, setShowAddBank] = useState<Record<number, boolean>>({}); // əl ilə bank əlavə (opsional)
  const [objInput, setObjInput] = useState<Record<number, { name: string; phone: string; address: string; city: string; activityAreas: string[]; buyAreas: string[]; latitude: number | null; longitude: number | null }>>({});
  const [editingObjId, setEditingObjId] = useState<number | null>(null); // redaktə olunan obyekt
  const [openObjId, setOpenObjId] = useState<number | null>(null);       // açıq (genişlənmiş) obyekt kartı
  const [objEditInput, setObjEditInput] = useState<any>(null);
  const [termsTick, setTermsTick] = useState(0);
  // Açıq obyektin paneli: məhsullar / məlumat / güzəştlər.
  const [objTab, setObjTab] = useState<"products" | "info" | "terms">("products"); // güzəştlər saxlananda paneldəki cədvəl yenilənsin
  // Obyekti redaktəyə aç: paneli genişləndir, formanı mövcud məlumatla doldur və görünən yerə gətir.
  const startEditObj = (o: BizObject) => {
    setOpenObjId(o.id);
    setEditingObjId(o.id);
    setObjEditInput({ name: o.name, phone: o.phone || "", address: o.address, city: o.city || "", activityAreas: o.activityAreas || [], buyAreas: o.buyAreas || [], latitude: o.latitude ?? null, longitude: o.longitude ?? null, terms: null });
    // Mövcud ixtisas güzəştləri (yüklənənə qədər `terms: null` — forma «yüklənir» göstərir).
    fetch(`${API}/me/objects/${o.id}/profession-terms`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setObjEditInput((p: any) => (p ? { ...p, terms: termsToForm(d?.terms) } : p)))
      .catch(() => setObjEditInput((p: any) => (p ? { ...p, terms: [] } : p)));
    setTimeout(() => document.getElementById(`obj-panel-${o.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
  };
  const [memberInput, setMemberInput] = useState<Record<number, { publicId: string; objectId: string }>>({});

  const authH: any = { Authorization: `Bearer ${token}` };

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API}/me/businesses`, { headers: authH });
      const data = await res.json();
      setBusinesses(data.businesses || []);
      const pid = await fetch(`${API}/me/public-id`, { headers: authH }).then((r) => r.json());
      setPublicId(pid.publicId || "");
      // Kimlik + üz təsdiqi olmadan biznes yaratmaq olmaz.
      const me = await fetch(`${API}/me`, { headers: authH }).then((r) => r.json());
      // YALNIZ TƏSDİQLƏNMİŞ kimlik. Əvvəl istənilən dolu status kifayət edirdi —
      // Veriff-i sadəcə başladan (və hətta rədd edilən) istifadəçi biznes
      // yarada bilirdi. Server də eyni şərti yoxlayır.
      setIdVerified(me?.user?.idVerifyStatus === "APPROVED");
      const u = me?.user || {};
      const faceOk = (u.faceMatchScore ?? 0) > 0.5 || u.idAiFaceMatch === true || (u.idAiFaceScore ?? 0) > 0.5;
      // Kimlik profildə edilib — biznesdə vəsiqə+selfie təkrar istənilmir.
      setIdentityReusable(!!u.idVerifyStatus || (!!u.idCardImage && !!u.selfieImage && faceOk));
      // Birdəfəlik haqq ödənilibmi (tarif 0-dırsa `required: false` gəlir).
      const fr = await fetch(`${API}/me/business-fee`, { headers: authH }).then((r) => r.json());
      if (fr?.success) setFee({ amount: fr.amount, required: fr.required, paid: fr.paid });
    } catch { toast(t("error"), "error"); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { router.push("/"); return; }
    load();
  }, [authLoading, isLoggedIn, load, router]);

  // ANLIQ: admin biznesi təsdiqləyən / rədd edən / deaktiv edən, kimliyi
  // təsdiqləyən kimi status burada dəyişir — səhifəni yeniləmək lazım deyil.
  useLive(["business", "object", "identity"], () => load(true));

  // Deep-link: /business?new=1 → add forması açıq; /business?edit=<id> → həmin
  // biznesin redaktə forması açıq. (Elan səhifəsindən gələndə təkrar klik olmasın.)
  const deepLinkRef = useRef(false);
  useEffect(() => {
    if (loading || deepLinkRef.current) return;
    const sp = new URLSearchParams(window.location.search);
    // Haqq ödənişindən tam səhifə ilə qayıdış (iframe-dən çıxmış hallar).
    const feeRet = sp.get("fee");
    if (feeRet) {
      deepLinkRef.current = true;
      window.history.replaceState({}, "", "/business");
      if (feeRet === "success") pollFeePaid();
      else toast("Ödəniş baş tutmadı", "error");
      return;
    }
    if (sp.get("new") === "1") {
      deepLinkRef.current = true;
      resetForm();
      setShowForm(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.history.replaceState({}, "", "/business");
      return;
    }
    const editId = parseInt(sp.get("edit") || "");
    if (editId > 0) {
      const b = businesses.find((x) => x.id === editId);
      if (b) {
        deepLinkRef.current = true;
        setOpenBizId(editId);
        setBizEditDoc(null); setBizEditBank(null);
        setBizEdit({ id: b.id, name: b.name, ownerName: b.ownerName, founderName: b.founderName, phone: b.phone || "", proofType: b.proofType });
        window.history.replaceState({}, "", "/business");
        setTimeout(() => document.getElementById(`biz-${editId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
      }
      return;
    }
    const addObjId = parseInt(sp.get("addobj") || "");
    if (addObjId > 0 && businesses.some((x) => x.id === addObjId)) {
      deepLinkRef.current = true;
      setOpenBizId(addObjId);
      setAddObjFor(addObjId);
      window.history.replaceState({}, "", "/business");
      setTimeout(() => document.getElementById(`biz-${addObjId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, businesses]);

  // ── Biznes yaratma haqqının ödənişi ──
  // Şlüz səhifəsi modal iframe-də açılır; ödəniş bitəndə /payment/return
  // parent-ə postMessage göndərir (səbətdəki ilə eyni mexanizm).
  const payFee = async () => {
    setFeeBusy(true);
    try {
      const r = await fetch(`${API}/me/business-fee/pay`, { method: "POST", headers: { ...authH, "Content-Type": "application/json" } }).then((x) => x.json());
      if (!r.success) { toast(r.message || t("error"), "error"); return; }
      // Şlüz iframe-dən çıxsa /payment/return bizi geri /business-ə qaytarsın.
      try { sessionStorage.setItem("bizFeePay", "1"); } catch { /* bloklanıb */ }
      setFeePayUrl(r.redirectUrl);
    } catch { toast(t("error"), "error"); } finally { setFeeBusy(false); }
  };

  // Ödənişin HƏQİQƏTƏN keçdiyini brauzerdən gələn siqnala görə deyil, SERVERDƏN
  // soruşuruq: şlüz callback-i gəlib haqqı PAID edənə qədər poll edirik.
  // (Brauzerin "uğurlu" mesajı saxtalaşdırıla bilər — ona güvənmirik.)
  const pollFeePaid = useCallback(async () => {
    for (let i = 0; i < 12; i++) {
      try {
        const r = await fetch(`${API}/me/business-fee`, { headers: authH }).then((x) => x.json());
        if (r?.success && r.paid) {
          setFee({ amount: r.amount, required: r.required, paid: true });
          toast("Ödəniş qəbul edildi ✓ İndi biznes müraciətinizi göndərə bilərsiniz.", "success");
          return true;
        }
      } catch { /* şəbəkə — yenidən cəhd */ }
      await new Promise((res) => setTimeout(res, 2000));
    }
    toast("Ödəniş hələ təsdiqlənməyib. Bir neçə saniyədən sonra səhifəni yeniləyin.", "error");
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    const onMsg = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type !== "kapital-payment") return;
      setFeePayUrl(null);
      if (e.data.status === "success") await pollFeePaid();
      else toast("Ödəniş baş tutmadı", "error");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollFeePaid]);

  const jsonReq = async (url: string, method: string, body?: any) => {
    const res = await fetch(url, { method, headers: { ...authH, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok || data.success === false) throw new Error(data.message || t("error"));
    return data;
  };

  // Sənəd seçiləndə YALNIZ faylı saxla — AI oxuması YOXDUR (yoxlama admin paneldə).
  // İstifadəçi şirkət adı/VÖEN/sahib/təsisçi sahələrini əl ilə doldurur.
  const onPickCompanyDoc = (key: string, file: File | null) => {
    setFiles((p) => ({ ...p, [key]: file }));
  };

  // İstifadəçi tərəfində rəhbər bloklaması yoxdur — admin təsdiq edir.
  const ownerBlocked = false;

  // Bank sənədi əlavə et — AI ilə IBAN oxunmur; istifadəçi IBAN-ı əl ilə yazır.
  const addBankDoc = (file: File | null) => {
    if (!file) return;
    setBankDocs((p) => [...p, { file, accounts: [], reading: false }]);
  };
  const removeBankDoc = (idx: number) => {
    setBankDocs((p) => p.filter((_, i) => i !== idx));
    setPrimaryBankIdx((pi) => (idx === pi ? 0 : idx < pi ? pi - 1 : pi));
  };

  // Forma vəziyyətini tam sıfırla — hər açılışda təmiz başlanğıc (çoxlu biznes üçün).
  const resetForm = () => {
    setKind("PHYSICAL"); setProofType("TAX_DOC");
    setF({ name: "", voen: "", ownerName: "", founderName: "", phone: "", website: "", instagram: "", facebook: "", tiktok: "", youtube: "", linkedin: "" });
    setFiles({ ...blankFiles }); setBanks([{ iban: "", title: "" }]); setBankDocs([]); setPrimaryBankIdx(0); setBizInfoFilled(false); setOwnerCheck(null);
  };
  const openForm = () => { if (!showForm) { resetForm(); window.scrollTo({ top: 0, behavior: "smooth" }); } setShowForm(!showForm); };

  const createBusiness = async () => {
    // Şirkət adı/VÖEN/sahibi burada tələb olunmur — admin sənəddən doldurur.
    if (proofType === "TAX_DOC" && !files.taxDocImage) { toast("Vergi sənədi tələb olunur", "error"); return; }
    if (proofType === "POWER_OF_ATTORNEY" && (!files.companyDocImage || !files.powerOfAttorneyImage)) { toast("Şirkət sənədi və etibarnamə tələb olunur", "error"); return; }
    if (!identityReusable && (!files.idCardImage || !files.selfieImage)) { toast("Şəxsiyyət vəsiqəsi və selfie tələb olunur", "error"); return; }
    if (bankDocs.length === 0) { toast("Ən azı bir bank hesabı sənədi əlavə edin", "error"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("kind", kind); fd.append("proofType", proofType);
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      Object.entries(files).forEach(([k, file]) => { if (file) fd.append(k, file); });
      bankDocs.forEach((d) => fd.append("bankDocImage", d.file)); // çoxlu bank sənədi
      fd.append("primaryBankIndex", String(primaryBankIdx));
      fd.append("banks", JSON.stringify(banks.filter((b) => b.iban.trim())));
      const res = await fetch(`${API}/me/businesses`, { method: "POST", headers: authH, body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        // Haqq ödənilməyib (məs. başqa cihazda artıq xərclənib) — ödəniş təklif et.
        if (data.code === "FEE_REQUIRED") {
          setFee((p) => ({ amount: data.amount ?? p?.amount ?? 0, required: true, paid: false }));
          toast(data.message || "Əvvəlcə biznes yaratma haqqını ödəyin", "error");
          setShowForm(false);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
        toast(data.message || t("error"), "error"); return;
      }
      const ibanMsg = data.bankAccountsFound ? ` · AI ${data.bankAccountsFound} bank hesabı (IBAN) tapdı` : "";
      toast(
        (data.autoApproved
          ? "✓ Biznes AI tərəfindən təsdiqləndi — artıq kartla satış mümkündür!"
          : (t("bizCreated") || "Biznes göndərildi — admin təsdiqini gözləyir")) + ibanMsg,
        "success",
      );
      setShowForm(false); resetForm();
      load();   // haqq xərcləndi → vəziyyət yenidən oxunur
    } catch { toast(t("error"), "error"); } finally { setBusy(false); }
  };

  const wrap = (fn: () => Promise<any>) => async () => { try { await fn(); load(true); } catch (e: any) { toast(e.message || t("error"), "error"); } };

  // Biznesi sil. Təsdiqlənmiş biznesdə silmə "yumşaqdır": elanlar arxivlənir,
  // obyektlər bağlanır, biznes saytdan yox olur — amma bizim ona olan pul
  // borcumuz (satışlardan yığılan qazanc) admin panelində qalır və ödənilir.
  // Bitməmiş sifariş varsa server silməyə imkan vermir (alıcı malı gözləyir).
  const deleteBusiness = async (b: any) => {
    const approved = b.status === "APPROVED";
    const msg = approved
      ? `«${b.name}» silinsin?\n\n• Bütün elanları saytdan götürüləcək (arxivlənəcək)\n• Obyektləri (${b.objects?.length || 0}) bağlanacaq\n• Satışlardan qazandığınız və hələ ödənilməmiş pul İTMİR — hesablaşma qeydi bizdə qalır və bank hesabınıza köçürülür\n\nBu əməliyyat geri qaytarılmır.`
      : "Bu biznes müraciəti ləğv edilsin?";
    if (!confirm(msg)) return;
    try {
      const d = await jsonReq(`${API}/me/businesses/${b.id}`, "DELETE");
      if (d.owed > 0) toast(`Biznes silindi. Sizə ödəniləcək ${d.owed} ₼ qeydə alınıb — bank hesabınıza köçürüləcək.`, "success");
      else if (d.soft) toast(`Biznes silindi — ${d.archivedListings || 0} elan saytdan götürüldü.`, "success");
      else toast("Biznes müraciəti ləğv edildi", "success");
      setOpenBizId(null);
      load();
    } catch (e: any) {
      toast(e.message || t("error"), "error");
    }
  };

  const statusBadge = (s: string) => s === "APPROVED" ? "bg-green-500/10 text-green-500 border-green-500/20" : s === "REJECTED" ? "bg-red-500/10 text-red-500 border-red-500/20" : "bg-yellow-500/10 text-yellow-600 border-yellow-500/20";
  const statusText = (s: string) => s === "APPROVED" ? (t("bizApproved") || "Təsdiqləndi") : s === "REJECTED" ? (t("bizRejected") || "Rədd edildi") : (t("bizPending") || "Gözləyir");

  // Haqq tələb olunur, hələ ödənilməyib — forma bağlıdır. (Kimlik təsdiqi
  // ödənişdən ƏVVƏLKİ şərtdir: təsdiqlənməmiş profildən pul almırıq.)
  const feeUnpaid = !!fee && fee.required && !fee.paid && idVerified === true;

  const inputCls = "w-full px-3 py-2.5 bg-input-bg border border-input-border rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/50 placeholder-muted-foreground";
  const fileInputCls = "block w-full text-xs mt-1 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-orange-500/10 file:text-orange-500";
  const camBtnCls = "inline-flex items-center gap-1 mt-1.5 px-2.5 py-1.5 rounded-lg bg-orange-500/10 text-orange-500 text-xs font-semibold hover:bg-orange-500/20";
  const fileLabel = (key: string, label: string) => (
    <div>
      <label className="block">
        <span className="text-xs text-muted">{label}{files[key] ? " ✓" : ""}</span>
        <input type="file" accept="image/*" onChange={(e) => setFiles((p) => ({ ...p, [key]: e.target.files?.[0] || null }))} className={fileInputCls} />
      </label>
      <CameraCapture onPick={(f) => setFiles((p) => ({ ...p, [key]: f }))} className={camBtnCls}>📷 Şəkil çək</CameraCapture>
    </div>
  );
  // PDF + şəkil qəbul edən böyük drop-zona (vergi/şirkət sənədi — kliklə və ya sürüklə-burax).
  const docFileLabel = (key: string, label: string, onPick?: (file: File | null) => void) => {
    const file = files[key];
    const pick = (fl: File | null) => { onPick ? onPick(fl) : setFiles((p) => ({ ...p, [key]: fl })); };
    return (
      <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDocDropKey(key); }}
        onDragLeave={() => setDocDropKey((k) => (k === key ? null : k))}
        onDrop={(e) => { e.preventDefault(); setDocDropKey(null); pick(e.dataTransfer.files?.[0] || null); }}
        className={`block cursor-pointer border-2 border-dashed rounded-xl px-3 py-4 text-center text-sm transition-colors ${docDropKey === key ? "border-orange-500 bg-orange-500/10 text-orange-500" : file ? "border-green-500/40 bg-green-500/5 text-green-600" : "border-input-border text-muted hover:border-orange-500/50"}`}
      >
        {file ? <span className="font-medium">✓ {file.name.length > 32 ? file.name.slice(0, 32) + "…" : file.name}</span>
          : <span>📎 {label} — kliklə və ya sürüklə-burax</span>}
        <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0] || null); e.currentTarget.value = ""; }} />
      </label>
      {/* Sənədi telefonla birbaşa çəkmək */}
      <CameraCapture onPick={(f) => pick(f)} className={camBtnCls}>📷 Şəkil çək</CameraCapture>
      </div>
    );
  };

  return (
    <div className="modern-page max-w-3xl mx-auto px-3 sm:px-6 py-6">
      <PageHero
        icon="🏢" kicker="tradixai · biznes kabineti" title="Biznes Kabinetim"
        subtitle={t("bizDesc") || "Biznes təsdiqləndikdən sonra məhsullarınız kartla satıla bilər."}
        stats={loading ? undefined : [
          { label: "Biznes", value: businesses.length },
          { label: "Təsdiqli", value: businesses.filter((b) => b.status === "APPROVED" && b.isActive).length, tone: "ok" },
          { label: "Gözləyir", value: businesses.filter((b) => b.status === "PENDING").length, tone: "warn" },
          { label: "Obyekt", value: businesses.reduce((n, b) => n + (b.objects?.length || 0), 0) },
        ]}
        actions={<>
          {publicId && <span className={`${heroBtn} font-mono`}>ID: <b>{publicId}</b></span>}
          <a href="/business/sales" className={heroBtn}>📈 {t("bizSales") || "Satış pəncərəsi"}</a>
          {idVerified === false ? (
            <a href="/profile" className={heroBtnPrimary}>🪪 Profilini təsdiqlə</a>
          ) : feeUnpaid ? (
            // Haqq ödənilməyib — forma açılmır, əvvəlcə ödəniş.
            <button onClick={payFee} disabled={feeBusy} className={heroBtnPrimary}>
              {feeBusy ? "…" : `💳 ${fee!.amount.toFixed(2)} AZN ödə`}
            </button>
          ) : (
            <button onClick={openForm} className={heroBtnPrimary}>{showForm ? (t("adminCancel") || "Bağla") : `＋ ${t("bizAdd") || "Biznes əlavə et"}`}</button>
          )}
        </>}
      />

      {idVerified === false && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 mb-5 flex items-start gap-3">
          <span className="text-2xl">🪪</span>
          <div className="flex-1">
            {/* İki hal: profil təsdiqlənib, ya təsdiqlənməyib. "Yoxlanılır"
                vəziyyəti göstərilmir — Veriff nəticəni dərhal qaytarır. */}
            <p className="font-semibold text-sm">Biznes yaratmaq üçün əvvəlcə profilinizi təsdiqləyin</p>
            <p className="text-xs text-muted mt-0.5">Profiliniz təsdiqlənməmişdir — Veriff ilə kimliyinizi doğrulayın.</p>
            <a href="/profile" className="inline-block mt-2 text-sm text-orange-500 font-semibold hover:text-orange-400">
              Profilini təsdiqlə →
            </a>
          </div>
        </div>
      )}

      {/* ── Birdəfəlik haqq ── */}
      {feeUnpaid && (
        <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl p-4 mb-5 flex items-start gap-3">
          <span className="text-2xl">💳</span>
          <div className="flex-1">
            <p className="font-semibold text-sm">Biznes yaratmaq üçün birdəfəlik {fee!.amount.toFixed(2)} AZN</p>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Bu haqq sənədlərinizin yoxlanılması (kimlik doğrulaması, vergi və bank sənədlərinin analizi)
              xərclərini qarşılayır. <b className="text-foreground">Bir dəfə ödənilir</b> — sonrakı obyektlər,
              elanlar və satış üçün əlavə haqq yoxdur.
            </p>
            <p className="text-[11px] text-muted mt-1.5">
              Müraciətiniz rədd edilsə ödənişiniz qüvvədə qalır — düzəlişdən sonra yenidən ödəmirsiniz.
            </p>
            <button onClick={payFee} disabled={feeBusy} className="ui-btn ui-btn-primary ui-btn-sm mt-3">
              {feeBusy ? "Açılır…" : `💳 ${fee!.amount.toFixed(2)} AZN ödə`}
            </button>
          </div>
        </div>
      )}
      {fee && fee.required && fee.paid && businesses.length === 0 && (
        <p className="text-xs text-emerald-600 mb-4">✓ Biznes yaratma haqqı ödənilib — müraciətinizi göndərə bilərsiniz.</p>
      )}

      {/* Şlüz səhifəsi — modal iframe. Bitəndə /payment/return postMessage göndərir. */}
      {feePayUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-card w-full max-w-lg h-[85vh] rounded-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-card-border">
              <p className="font-semibold text-sm">Biznes yaratma haqqı — {fee?.amount.toFixed(2)} AZN</p>
              <button onClick={() => setFeePayUrl(null)} className="text-muted hover:text-foreground text-lg leading-none">✕</button>
            </div>
            <iframe src={feePayUrl} title="fee-payment" className="flex-1 w-full border-0 bg-white" />
            <p className="text-[11px] text-muted px-4 py-2 text-center">
              Pəncərə açılmırsa <a href={feePayUrl} target="_blank" rel="noreferrer" className="text-orange-500 font-medium hover:underline">tam səhifədə açın</a>.
            </p>
          </div>
        </div>
      )}

      {showForm && idVerified !== false && !feeUnpaid && (
        <IdCard icon="🏢" title="Yeni biznes (VÖEN) müraciəti" tone="brand" subtitle="VÖEN sənədini yükləyin — məlumatlar avtomatik oxunur, admin təsdiqindən sonra obyekt və məhsul əlavə edə bilərsiniz.">
        <div className="space-y-4">
          {/* Şəxs növü — əl ilə seçilmir; VÖEN sənəddən oxunduqda son rəqəmə görə
              avtomatik təyin olunur (1 → Hüquqi şəxs, 2 → Fiziki şəxs). */}
          <div className="flex items-center gap-2 py-2 px-3 bg-input-bg border border-input-border rounded-lg text-sm">
            <span className="text-muted">Şəxs növü:</span>
            {f.voen && kindFromVoen(f.voen) ? (
              <>
                <span className="font-semibold text-orange-500">{kindFromVoen(f.voen) === "LEGAL" ? (t("bizLegal") || "Hüquqi şəxs") : (t("bizPhysical") || "Fiziki şəxs")}</span>
                <span className="text-[11px] text-muted">(VÖEN-ə görə avtomatik)</span>
              </>
            ) : (
              <span className="text-muted-foreground">VÖEN sənəddən oxunduqda avtomatik təyin olunacaq</span>
            )}
          </div>
          {/* Sənədlər — yalnız vergi qeydiyyatı sənədi (Etibarnamə seçimi ləğv edildi) */}
          <div className="space-y-2 p-3 bg-input-bg/40 rounded-xl">
            <p className="text-[11px] text-muted">📄 Sənədləri PDF və ya şəkil kimi yükləyin, sonra məlumatları aşağıda əl ilə doldurun. Yoxlama və təsdiq admin tərəfindən aparılır.</p>
            {docFileLabel("taxDocImage", "Vergi qeydiyyatı sənədi (PDF/şəkil)", (file) => onPickCompanyDoc("taxDocImage", file))}

            {/* Bank hesabı sənədləri — bir neçə, biri əsas (ödəniş) seçilir */}
            <div className="pt-2 border-t border-input-border">
              <p className="text-xs font-semibold text-muted mb-1">Bank hesabı sənədləri (bir neçə ola bilər)</p>
              {bankDocs.map((d, i) => (
                <div key={i} className="flex items-start gap-2 mb-2 bg-card border border-input-border rounded-lg p-2">
                  <input type="radio" name="primaryBank" checked={primaryBankIdx === i} onChange={() => setPrimaryBankIdx(i)} className="mt-1 accent-orange-500" title="Ödəniş bu hesaba" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{d.file.name}</p>
                    <p className="text-[11px] text-muted">✓ Yükləndi — IBAN admin tərəfindən sənəddən daxil ediləcək.</p>
                    {primaryBankIdx === i && <span className="text-[10px] text-orange-500">⬅ Ödəniş bu hesaba gedəcək</span>}
                  </div>
                  <button type="button" onClick={() => removeBankDoc(i)} className="text-muted hover:text-red-500 text-xs">✕</button>
                </div>
              ))}
              <label
                onDragOver={(e) => { e.preventDefault(); setBankDropOver(true); }}
                onDragLeave={() => setBankDropOver(false)}
                onDrop={(e) => { e.preventDefault(); setBankDropOver(false); const fs = Array.from(e.dataTransfer.files || []); fs.forEach((file) => addBankDoc(file)); }}
                className={`block text-xs cursor-pointer border-2 border-dashed rounded-lg px-3 py-3 text-center transition-colors ${bankDropOver ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-input-border text-muted hover:border-orange-500/50"}`}
              >
                📎 Bank sənədi əlavə et — kliklə və ya sürüklə-burax (PDF/şəkil)
                <input type="file" accept=".pdf,image/*" multiple className="hidden" onChange={(e) => { Array.from(e.target.files || []).forEach((file) => addBankDoc(file)); e.currentTarget.value = ""; }} />
              </label>
              <CameraCapture onPick={(f) => addBankDoc(f)} className={camBtnCls}>📷 Şəkil çək</CameraCapture>
            </div>

            {identityReusable ? (
              <div className="flex items-center gap-2 text-sm text-green-500 bg-green-500/10 border border-green-500/20 rounded-lg px-3 py-2">
                <span>✓</span>
                <span>Kimliyiniz artıq təsdiqlənib — vəsiqə və selfie təkrar istənilmir.</span>
              </div>
            ) : (
              <>
                {fileLabel("idCardImage", t("bizIdCard") || "Şəxsiyyət vəsiqəsi")}
                {fileLabel("selfieImage", t("bizSelfie") || "Selfie (üz tanıma)")}
              </>
            )}
          </div>
          {/* İstifadəçi YALNIZ sənədləri göndərir. Şirkət adı/VÖEN/sahibi admin
              tərəfindən doldurulur; telefon, sosial şəbəkə və obyektlər isə
              biznes TƏSDİQLƏNDİKDƏN sonra əlavə edilir. */}
          <div className="space-y-2">
            <p className="text-[11px] text-muted bg-blue-500/5 border border-blue-500/20 rounded-lg px-3 py-2">
              ℹ️ Yalnız <b>sənədləri</b> göndərin. <b>Şirkət adı, VÖEN, sahibi</b> sənədlərdən <b>admin tərəfindən</b> doldurulacaq. Biznes <b>təsdiqləndikdən sonra</b> telefon, sosial şəbəkələr və obyektlər (mağaza/filial) əlavə edə biləcəksiniz.
            </p>
          </div>
          {/* Bank IBAN-ı burada girilmir — admin sənədə baxıb daxil edir. */}
          <button onClick={createBusiness} disabled={busy} className="w-full py-2.5 bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">{busy ? "..." : (t("bizSubmit") || "Sənədləri təsdiq üçün göndər")}</button>
        </div>
        </IdCard>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : businesses.length === 0 ? (
        <div className="wiz-card text-center py-10"><div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--brand-soft)] flex items-center justify-center text-2xl mb-2">🏢</div><p className="font-semibold">{t("bizNone") || "Hələ biznesiniz yoxdur"}</p><p className="text-xs text-muted mt-1">Yuxarıdakı «Biznes əlavə et» ilə VÖEN-inizi əlavə edin.</p></div>
      ) : (
        <>
          {/* Hər biznes — bağlı kimlik kartı; başlığa klik edəndə aşağıya açılır. */}
          {businesses.map((b) => (
            <IdCard key={b.id} id={`biz-${b.id}`} icon="🏢"
              title={b.name || "Yeni biznes müraciəti"}
              tone={b.status === "APPROVED" ? (b.isActive ? "brand" : "slate") : b.status === "REJECTED" ? "pink" : "amber"}
              stamp={b.status === "APPROVED" ? (b.isActive ? "ok" : "none") : b.status === "REJECTED" ? "none" : "pending"}
              stampText={{ ok: "Təsdiqli", pending: "Gözləyir", none: b.status === "REJECTED" ? "Rədd" : "Deaktiv" }}
              summary={b.status === "APPROVED"
                ? `${b.kind === "LEGAL" ? "Hüquqi" : "Fiziki"} şəxs${b.voen ? ` · VÖEN ${b.voen}` : ""} · 🏪 ${b.objects?.length || 0} obyekt`
                : b.status === "REJECTED" ? (b.rejectionReason ? `Rədd edildi: ${b.rejectionReason}` : "Müraciət rədd edildi") : "Admin təsdiqini gözləyir"}
              collapsible open={openBizId === b.id} onToggle={() => setOpenBizId(openBizId === b.id ? null : b.id)}
              className={!b.isActive ? "opacity-80" : ""}>
              <div>
              {/* Detal məlumat + idarəetmə */}
              <div className="flex items-start justify-between gap-2 mb-3 pb-3 border-b border-card-border">
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
                  {b.voen && <span>🆔 VÖEN: <b className="text-foreground">{b.voen}</b> ({b.kind === "LEGAL" ? "Hüquqi" : "Fiziki"})</span>}
                  {b.ownerName && <span>👤 {b.ownerName}</span>}
                  {b.phone && <span>📞 {b.phone}</span>}
                  {b.status === "PENDING" && (
                    <span className="text-amber-600 w-full">
                      ⏳ Admin təsdiqini gözləyir. Təsdiqdən sonra obyekt (mağaza/filial) əlavə edə və məhsul satışa qoya biləcəksiniz.
                      İndi məlumatları dəyişə və ya müraciəti ləğv edə bilərsiniz — dəyişiklik dərhal admin panelinə düşür.
                    </span>
                  )}
                  {b.status === "REJECTED" && b.rejectionReason && <span className="text-red-500 w-full mt-0.5">⚠ {b.rejectionReason}</span>}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {b.status === "APPROVED" && b.isActive && (
                    <QRShare path={`/business/${b.id}`} title={b.name} subtitle={`Biznes №${b.id}`} buttonLabel="QR" className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-input-bg border border-input-border text-xs font-medium hover:border-orange-500/50 transition-all" />
                  )}
                  <label className="flex items-center gap-1 text-xs cursor-pointer">
                    <input type="checkbox" checked={b.isActive} onChange={(e) => wrap(() => jsonReq(`${API}/me/businesses/${b.id}/active`, "PATCH", { isActive: e.target.checked }))()} />
                    {t("bizActive") || "Aktiv"}
                  </label>
                  <button onClick={() => { setBizEditDoc(null); setBizEditBank(null); setBizEdit(bizEdit?.id === b.id ? null : { id: b.id, name: b.name, ownerName: b.ownerName, founderName: b.founderName, phone: b.phone || "", proofType: b.proofType }); }} className="text-orange-500 text-xs">{bizEdit?.id === b.id ? "✕ Bağla" : "✏️ Redaktə"}</button>
                  {/* Biznesi silmək HƏMİŞƏ mümkündür. Təsdiqlənmiş biznes silinəndə
                      sətir bazada qalır (saytda görünmür): bizim həmin biznesə olan
                      pul borcumuz admin panelində qalır və köçürülür. */}
                  <button onClick={() => deleteBusiness(b)} className="text-red-500 text-xs">
                    {b.status === "APPROVED" ? "🗑 Biznesi sil" : "Ləğv et"}
                  </button>
                </div>
              </div>

              {/* Biznes redaktə formu — dəyişiklik admin YENİDƏN təsdiqini tələb edir */}
              {bizEdit?.id === b.id && (
                <div className="mb-3 p-3 bg-orange-500/5 border border-orange-500/20 rounded-xl space-y-2">
                  <p className="text-[11px] text-amber-600">⚠️ Ad, sahib və ya təsisçi dəyişsəniz biznes yenidən <b>admin təsdiqinə</b> göndəriləcək. (VÖEN dəyişmək üçün biznesi silib yenidən yaradın.)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="text-[11px] text-muted">Ad<input value={bizEdit.name} onChange={(e) => setBizEdit({ ...bizEdit, name: e.target.value })} className={`${inputCls} mt-0.5`} /></label>
                    <label className="text-[11px] text-muted">Telefon<input value={bizEdit.phone} onChange={(e) => setBizEdit({ ...bizEdit, phone: e.target.value })} className={`${inputCls} mt-0.5`} /></label>
                    <label className="text-[11px] text-muted">Sahibi/Rəhbər<input value={bizEdit.ownerName} onChange={(e) => setBizEdit({ ...bizEdit, ownerName: e.target.value })} className={`${inputCls} mt-0.5`} /></label>
                    <label className="text-[11px] text-muted">Təsisçi<input value={bizEdit.founderName} onChange={(e) => setBizEdit({ ...bizEdit, founderName: e.target.value })} className={`${inputCls} mt-0.5`} /></label>
                  </div>
                  {/* Sənədləri yenilə (opsional) — yükləsəniz yenidən admin təsdiqinə gedir */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                    <label className="text-[11px] text-muted">{bizEdit.proofType === "TAX_DOC" ? "Vergi sənədi (yenilə)" : "Şirkət sənədi (yenilə)"}
                      <input type="file" accept=".pdf,image/*" onChange={(e) => setBizEditDoc(e.target.files?.[0] || null)} className="block mt-0.5 text-xs text-muted file:mr-2 file:px-2 file:py-1 file:rounded-lg file:border-0 file:bg-orange-500/10 file:text-orange-500" />
                      {bizEditDoc && <span className="text-[10px] text-green-500">✓ {bizEditDoc.name}</span>}
                    </label>
                      <CameraCapture onPick={setBizEditDoc} className={camBtnCls}>📷 Şəkil çək</CameraCapture>
                    </div>
                    <div>
                    <label className="text-[11px] text-muted">Bank sənədi (yenilə)
                      <input type="file" accept=".pdf,image/*" onChange={(e) => setBizEditBank(e.target.files?.[0] || null)} className="block mt-0.5 text-xs text-muted file:mr-2 file:px-2 file:py-1 file:rounded-lg file:border-0 file:bg-orange-500/10 file:text-orange-500" />
                      {bizEditBank && <span className="text-[10px] text-green-500">✓ {bizEditBank.name}</span>}
                    </label>
                      <CameraCapture onPick={setBizEditBank} className={camBtnCls}>📷 Şəkil çək</CameraCapture>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={wrap(async () => {
                      const fd = new FormData();
                      fd.append("name", bizEdit.name); fd.append("ownerName", bizEdit.ownerName); fd.append("founderName", bizEdit.founderName); fd.append("phone", bizEdit.phone);
                      if (bizEditDoc) fd.append(bizEdit.proofType === "TAX_DOC" ? "taxDocImage" : "companyDocImage", bizEditDoc);
                      if (bizEditBank) fd.append("bankDocImage", bizEditBank);
                      const res = await fetch(`${API}/me/businesses/${b.id}/edit`, { method: "POST", headers: authH, body: fd });
                      const data = await res.json();
                      if (!res.ok || !data.success) throw new Error(data.message || t("error"));
                      toast(data.reApproval ? "Yadda saxlanıldı — biznes yenidən admin təsdiqinə göndərildi" : "Yadda saxlanıldı", "success");
                      setBizEdit(null); setBizEditDoc(null); setBizEditBank(null); load();
                    })} className="px-4 py-1.5 bg-orange-500 text-white rounded-lg text-sm font-semibold">Yadda saxla</button>
                    <button type="button" onClick={() => setBizEdit(null)} className="ui-btn ui-btn-ghost">Ləğv</button>
                  </div>
                </div>
              )}

              {/* Satıcı Müqaviləsi — dolmuş mətn, DocuSign imzası, PDF endirmə.
                  Yalnız biznes təsdiqləndikdən sonra imzaya göndərilir. */}
              <SellerContract businessId={b.id} />

              {b.status === "APPROVED" ? (
              <>
              {/* Əlaqə & sosial — SALT-OXUNUR (admin/təsdiqlənmiş məlumat, dəyişmir) */}
              {(b.website || b.instagram || b.facebook || b.tiktok || b.youtube || b.linkedin) && (
                <div className="border-t border-card-border pt-3 mb-3">
                  <p className="text-sm font-semibold mb-2">🔗 Sosial şəbəkələr</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {([["website", "🌐 Veb-sayt"], ["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"]] as const).map(([k, label]) => {
                      const v = (b as any)[k] as string | null | undefined;
                      if (!v) return null;
                      return <a key={k} href={v.startsWith("http") ? v : `https://${v}`} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-input-bg border border-input-border text-orange-500 hover:border-orange-500/50">{label}</a>;
                    })}
                  </div>
                </div>
              )}

              {/* Banklar — SALT-OXUNUR (admin idarə edir) */}
              <div className="border-t border-card-border pt-3 mb-3">
                <p className="text-sm font-semibold mb-2 flex items-center gap-1.5">🏦 {t("bizBank") || "Bank hesabları"} <span className="text-[10px] text-muted font-normal">({b.banks.length})</span></p>
                {b.banks.length > 0 ? b.banks.map((bk) => (
                  <div key={bk.id} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm mb-1 ${bk.isPrimary ? "bg-green-500/10 border border-green-500/30" : "bg-input-bg/50"}`}>
                    <span className="min-w-0 truncate font-mono">{bk.iban}{bk.title ? ` · ${bk.title}` : ""}</span>
                    {bk.isPrimary && <span className="text-[10px] text-green-600 font-semibold shrink-0">💳 Ödəniş</span>}
                  </div>
                )) : <p className="text-xs text-muted">—</p>}
              </div>

              {/* Obyektlər */}
              <div className="border-t border-card-border pt-3 mb-3">
                <p className="text-sm font-semibold mb-2 flex items-center gap-1.5">🏪 {t("bizObjects") || "Obyektlər"} <span className="text-[10px] text-muted font-normal">({b.objects.length})</span></p>
                {b.objects.length === 0 && editingObjId === null && (
                  <p className="text-xs text-amber-600 text-center py-2 bg-amber-500/10 border border-amber-500/20 rounded-lg mb-2">⚠️ Hələ obyekt yoxdur. VÖEN ilə (kartla ödənişli) satış üçün ən azı bir <b>obyekt (mağaza / filial)</b> əlavə etməlisiniz — elanlar həmişə bir obyektə bağlı satılır.</p>
                )}
                {/* Obyekt kartları — biznes kartları ilə eyni dil (aktiv ✓ / deaktiv ✕).
                    Karta klikləyəndə obyektin idarəetmə paneli aşağıda açılır. */}
                {b.objects.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {b.objects.map((o) => (
                      // Kart `div`-dir (button yox): içində ayrıca «Redaktə» düyməsi var.
                      <div key={o.id} role="button" tabIndex={0}
                        className={`block w-full text-left cursor-pointer rounded-2xl transition-shadow ${openObjId === o.id ? "ring-2 ring-[var(--brand-to)]/40" : "hover:shadow-md"}`}
                        onClick={() => { setOpenObjId(openObjId === o.id ? null : o.id); setEditingObjId(null); setObjTab("products"); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenObjId(openObjId === o.id ? null : o.id); setEditingObjId(null); } }}>
                        <IdMini icon="🏪" tone={o.isActive ? "teal" : "slate"}
                          title={`${o.name} · №${o.id}`}
                          stamp={o.isActive ? "ok" : "none"} stampText={{ ok: "Aktiv", none: "Deaktiv" }}
                          sub={`${[o.city, o.address].filter(Boolean).join(", ") || "—"}${typeof o._count?.listings === "number" ? ` · 📦 ${o._count.listings} məhsul` : ""}`}
                          actions={<div className="flex items-center gap-2 shrink-0">
                            <button type="button" title="Obyekti redaktə et"
                              onClick={(e) => { e.stopPropagation(); startEditObj(o); }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500/10 text-orange-500 text-xs font-semibold hover:bg-orange-500/20 transition-colors">
                              ✏️<span className="hidden sm:inline"> Redaktə</span>
                            </button>
                            <span className="text-xs font-semibold text-[var(--brand-to)]"><span className="hidden sm:inline">{openObjId === o.id ? "Bağla " : "Ətraflı "}</span>{openObjId === o.id ? "▲" : "▼"}</span>
                          </div>} />
                      </div>
                    ))}
                  </div>
                )}

                {/* Açıq obyektin paneli — ətraflı baxış / redaktə */}
                {b.objects.filter((o) => o.id === openObjId).map((o) => (
                  <div key={o.id} id={`obj-panel-${o.id}`} className="mt-3 rounded-2xl bg-card border border-card-border overflow-hidden shadow-sm animate-fade-in">
                    {editingObjId === o.id ? (
                      <div className="p-4">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-sm font-bold">✏️ Obyekti redaktə et — {o.name}</p>
                          <button type="button" onClick={() => { setEditingObjId(null); setObjEditInput(null); }} className="text-muted text-xs hover:text-foreground">✕ Bağla</button>
                        </div>
                        <p className="text-[11px] text-muted mb-1">Ad, telefon, ünvan, xəritədəki yer və fəaliyyət sahələrini dəyişə bilərsiniz.</p>
                        <ObjectAdder bizId={b.id} input={objEditInput} setInput={setObjEditInput} inputCls={inputCls} t={t}
                          saveLabel="💾 Yadda saxla" onCancel={() => { setEditingObjId(null); setObjEditInput(null); }}
                          onAdd={wrap(async () => {
                            const v = objEditInput; if (!v?.name?.trim() || !v?.address?.trim()) throw new Error(t("bizObjRequired") || "Ad və ünvan");
                            if (!v.activityAreas?.length) throw new Error(NEED_AREA);
                            const terms = termsFromForm(v.terms);
                            await jsonReq(`${API}/me/objects/${o.id}`, "PUT", v);
                            if (Array.isArray(v.terms)) await jsonReq(`${API}/me/objects/${o.id}/profession-terms`, "PUT", { terms });
                            setEditingObjId(null); setObjEditInput(null); setTermsTick((n) => n + 1);
                            toast("Obyekt yeniləndi ✓", "success");
                          })} />
                      </div>
                    ) : (
                      <>
                        {/* Başlıq zolağı */}
                        <div className={`px-4 py-3.5 flex items-center gap-3 text-white ${o.isActive ? "bg-gradient-to-r from-teal-500 to-cyan-600" : "bg-gradient-to-r from-slate-500 to-slate-600"}`}>
                          <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center text-xl shrink-0">🏪</div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] text-white/80 truncate">🏢 {b.name} <span className="opacity-70">›</span> obyekt №{o.id}</p>
                            <p className="font-bold text-base leading-tight truncate">{o.name}</p>
                          </div>
                          <span className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 ${o.isActive ? "bg-white/25" : "bg-black/25"}`}>{o.isActive ? "● Aktiv" : "○ Deaktiv"}</span>
                        </div>

                        {/* Tablar: biznes → obyekt → məhsullar */}
                        <div className="flex border-b border-card-border text-xs sm:text-sm">
                          {([["products", `📦 Məhsullar${typeof o._count?.listings === "number" ? ` (${o._count.listings})` : ""}`], ["info", "ℹ️ Məlumat"], ["terms", "🎓 Güzəştlər"]] as const).map(([k, l]) => (
                            <button key={k} type="button" onClick={() => setObjTab(k)}
                              className={`flex-1 px-1 py-2.5 font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors ${objTab === k ? "border-[var(--brand-to)] text-[var(--brand-to)]" : "border-transparent text-muted hover:text-foreground"}`}>{l}</button>
                          ))}
                        </div>

                        {objTab === "products" && <ObjectProducts objectId={o.id} objectName={o.name} />}
                        {objTab === "terms" && <div className="p-4"><ObjectTerms objectId={o.id} tick={termsTick} onEdit={() => startEditObj(o)} /></div>}

                        {objTab === "info" && (
                        <div className="p-4 space-y-4">
                          {/* Göstəricilər */}
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { label: "Məhsul", value: typeof o._count?.listings === "number" ? o._count.listings : "—" },
                              { label: "Fəaliyyət sahəsi", value: o.activityAreas?.length || 0 },
                              { label: "İşçi", value: b.members.filter((m: any) => (!m.status || m.status === "ACTIVE") && (!m.object || m.object.id === o.id)).length },
                            ].map((x) => (
                              <div key={x.label} className="rounded-xl bg-input-bg/60 border border-input-border/60 px-2 py-2.5 text-center">
                                <p className="text-lg font-bold leading-none">{x.value}</p>
                                <p className="text-[10px] text-muted mt-1">{x.label}</p>
                              </div>
                            ))}
                          </div>

                          {/* Məlumat sətirləri */}
                          <div className="rounded-xl border border-input-border/60 divide-y divide-input-border/50 text-sm">
                            <div className="flex items-start gap-3 px-3 py-2.5">
                              <span className="shrink-0">📍</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] uppercase tracking-wider text-muted">Ünvan</p>
                                <p className="break-words">{[o.city, o.address].filter(Boolean).join(", ") || "—"}</p>
                              </div>
                              {o.latitude != null && o.longitude != null && (
                                <a href={`https://www.google.com/maps?q=${o.latitude},${o.longitude}`} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-[var(--brand-to)] hover:underline">Xəritədə ↗</a>
                              )}
                            </div>
                            <div className="flex items-start gap-3 px-3 py-2.5">
                              <span className="shrink-0">📞</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] uppercase tracking-wider text-muted">Telefon</p>
                                {o.phone ? <a href={`tel:${o.phone}`} className="hover:text-[var(--brand-to)]">{o.phone}</a> : <p className="text-muted">Qeyd edilməyib</p>}
                              </div>
                            </div>
                            <div className="flex items-start gap-3 px-3 py-2.5">
                              <span className="shrink-0">🏷️</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Fəaliyyət sahələri</p>
                                {o.activityAreas?.length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {o.activityAreas.map((a) => <span key={a} className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand-to)] font-medium">{a}</span>)}
                                  </div>
                                ) : <p className="text-muted">Seçilməyib</p>}
                              </div>
                            </div>
                          </div>

                          {/* Əməliyyatlar */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <button type="button" onClick={() => startEditObj(o)} className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-orange-500 text-white text-xs font-semibold hover:bg-orange-600 transition-colors">✏️ Redaktə et</button>
                            <a href={`/object/${o.id}`} className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-xs font-semibold hover:border-orange-500/50 hover:text-orange-500 transition-colors">🌐 Saytda bax</a>
                            <a href={`/business/sales?objectId=${o.id}`} className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-xs font-semibold hover:border-orange-500/50 hover:text-orange-500 transition-colors">🛒 Sifarişlər</a>
                            <QRShare path={`/object/${o.id}`} title={o.name} subtitle={`Obyekt №${o.id}`} buttonLabel="QR kod" className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-input-bg border border-input-border text-xs font-semibold hover:border-orange-500/50 hover:text-orange-500 transition-colors" />
                          </div>

                          {/* Vəziyyət və silmə */}
                          <div className="flex items-center justify-between gap-3 pt-3 border-t border-input-border/50">
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <input type="checkbox" className="sr-only peer" checked={o.isActive}
                                onChange={(e) => wrap(() => jsonReq(`${API}/me/objects/${o.id}/active`, "PATCH", { isActive: e.target.checked }))()} />
                              <span className="relative w-10 h-6 rounded-full bg-input-border peer-checked:bg-teal-500 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
                              <span className="text-xs">
                                <b>{o.isActive ? "Aktivdir" : "Deaktivdir"}</b>
                                <span className="block text-[10px] text-muted">{o.isActive ? "Məhsulları saytda görünür" : "Məhsulları saytda gizlidir"}</span>
                              </span>
                            </label>
                            <button type="button"
                              onClick={() => { if (confirm(`«${o.name}» obyekti silinsin? Ona bağlı məhsullar saytdan götürüləcək.`)) wrap(() => jsonReq(`${API}/me/objects/${o.id}`, "DELETE"))(); }}
                              className="px-3 py-2 rounded-xl bg-red-500/10 text-red-500 text-xs font-semibold hover:bg-red-500/20 transition-colors">🗑 Sil</button>
                          </div>
                        </div>
                        )}
                      </>
                    )}
                  </div>
                ))}
                {/* Yeni obyekt — belirgin buton, klik ilə form açılır */}
                {addObjFor === b.id ? (
                  <div className="mt-2 p-3 bg-input-bg/40 border border-orange-500/20 rounded-xl">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-orange-500">＋ Yeni obyekt (mağaza / filial)</p>
                      <button type="button" onClick={() => setAddObjFor(null)} className="text-muted text-xs hover:text-foreground">✕ Bağla</button>
                    </div>
                    <ObjectAdder bizId={b.id} input={objInput[b.id]} setInput={(v: any) => setObjInput((p) => ({ ...p, [b.id]: v }))} onAdd={wrap(async () => {
                      const v = objInput[b.id]; if (!v?.name?.trim() || !v?.address?.trim()) throw new Error(t("bizObjRequired") || "Ad və ünvan");
                      if (!v.activityAreas?.length) throw new Error(NEED_AREA);
                      const terms = termsFromForm((v as any).terms);
                      const made = await jsonReq(`${API}/me/businesses/${b.id}/objects`, "POST", v);
                      if (terms.length && made?.object?.id) await jsonReq(`${API}/me/objects/${made.object.id}/profession-terms`, "PUT", { terms });
                      setObjInput((p) => ({ ...p, [b.id]: { name: "", phone: "", address: "", city: "", activityAreas: [], buyAreas: [], latitude: null, longitude: null } })); setAddObjFor(null);
                    })} inputCls={inputCls} t={t} />
                  </div>
                ) : (
                  <button type="button" onClick={() => setAddObjFor(b.id)} className="w-full mt-2 py-2.5 rounded-xl border-2 border-dashed border-orange-500/40 text-orange-500 text-sm font-semibold hover:bg-orange-500/5 transition-colors">
                    ＋ Obyekt əlavə et (mağaza / filial)
                  </button>
                )}
              </div>

              {/* İşçilər — sorğu/dəvət + səlahiyyətlər */}
              <div className="border-t border-card-border pt-3">
                <p className="text-sm font-semibold mb-2 flex items-center gap-1.5">👥 İşçilər</p>

                {/* Gələn işçi sorğuları — sahibin təsdiqini gözləyir */}
                {b.members.filter((m: any) => m.status === "PENDING_BUSINESS").map((m: any) => (
                  <div key={m.id} className="p-3 bg-amber-500/5 border border-amber-500/30 rounded-xl text-sm mb-1.5">
                    <p><b>{m.user.name}</b> <span className="text-muted text-xs">({m.user.publicId})</span> — işçiniz olduğunu bildirir.</p>
                    <div className="flex gap-2 mt-2">
                      <button onClick={wrap(() => jsonReq(`${API}/me/businesses/${b.id}/members/${m.id}`, "PUT", { action: "accept" }))} className="px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs font-semibold">Qəbul et</button>
                      <button onClick={wrap(() => jsonReq(`${API}/me/businesses/${b.id}/members/${m.id}`, "PUT", { action: "reject" }))} className="px-3 py-1.5 bg-red-500/10 text-red-500 border border-red-500/30 rounded-lg text-xs font-semibold">Rədd et</button>
                    </div>
                  </div>
                ))}

                {/* Göndərilmiş dəvətlər — istifadəçi təsdiqi gözlənilir */}
                {b.members.filter((m: any) => m.status === "PENDING_USER").map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-1.5 bg-input-bg/50 rounded-lg text-sm mb-1">
                    <span className="text-muted">⏳ {m.user.name} <span className="text-xs">({m.user.publicId})</span> — dəvət göndərilib, təsdiq gözlənilir</span>
                    <button onClick={wrap(() => jsonReq(`${API}/me/members/${m.id}`, "DELETE"))} className="text-red-500 text-xs shrink-0">✕</button>
                  </div>
                ))}

                {/* Aktiv işçilər — rol və ayrı-ayrı icazələr (iş bölgüsü), obyekt bağlantısı */}
                {b.members.filter((m: any) => !m.status || m.status === "ACTIVE").map((m: any) => {
                  const perms = memberPerms(m);
                  const savePerms = (next: string[], role: string | null) =>
                    wrap(() => jsonReq(`${API}/me/businesses/${b.id}/members/${m.id}`, "PUT", { permissions: next, role }))();
                  return (
                  <div key={m.id} className="px-3 py-2.5 bg-input-bg/50 border border-input-border/50 rounded-xl text-sm mb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">✅ <b>{m.user.name}</b> <span className="text-muted text-xs">({m.user.publicId})</span></span>
                      <button onClick={() => { if (confirm("İşçini çıxarmaq istədiyinizə əminsiniz?")) wrap(() => jsonReq(`${API}/me/members/${m.id}`, "DELETE"))(); }} className="text-red-500 text-xs shrink-0">✕ Çıxar</button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <label className="block">
                        <span className="block text-[10px] text-muted mb-0.5">Rol</span>
                        <select className="w-full px-2 py-1.5 bg-input-bg border border-input-border rounded-lg text-xs" value={roleOf(m, perms)}
                          onChange={(e) => { const r = STAFF_ROLES.find((x) => x.key === e.target.value); if (r) savePerms(r.perms, r.key); }}>
                          {roleOf(m, perms) === "CUSTOM" && <option value="CUSTOM">Xüsusi</option>}
                          {STAFF_ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-muted mb-0.5">Harada işləyir</span>
                        <select className="w-full px-2 py-1.5 bg-input-bg border border-input-border rounded-lg text-xs" value={m.object?.id || ""}
                          onChange={(e) => wrap(() => jsonReq(`${API}/me/businesses/${b.id}/members/${m.id}`, "PUT", { objectId: e.target.value || null }))()}>
                          <option value="">{t("bizWholeBusiness") || "Bütün biznes"}</option>
                          {b.objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <p className="text-[10px] text-muted mt-2 mb-1">İcazələr — hər işi ayrıca aça və ya bağlaya bilərsiniz:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {STAFF_PERMS.map((p) => {
                        const on = perms.includes(p.key);
                        return (
                          <button key={p.key} type="button" title={p.hint}
                            onClick={() => savePerms(on ? perms.filter((x) => x !== p.key) : [...perms, p.key], null)}
                            className={`px-2 py-1 rounded-full text-[11px] border transition-colors ${on ? "bg-teal-500 border-teal-500 text-white" : "bg-input-bg border-input-border text-muted hover:border-teal-500/50"}`}>
                            {on ? "✓ " : ""}{p.label}
                          </button>
                        );
                      })}
                    </div>
                    {perms.length === 0 && <p className="text-[10px] text-amber-600 mt-1.5">⚠️ Heç bir icazə verilməyib — işçi rəsmi görünür, amma mağazada heç nə edə bilmir.</p>}
                  </div>
                  );
                })}
                <BizActivity businessId={b.id} />
                <p className="text-[10px] text-muted mb-2">Eyni işçini başqa obyektə də bağlamaq üçün aşağıda ID-sini yenidən yazıb həmin obyekti seçin — dəvətsiz, dərhal əlavə olunur.</p>

                {/* Yeni işçi dəvəti — ID ilə (istifadəçi qəbul edəndə aktivləşir) */}
                <p className="text-[11px] text-muted mt-2 mb-1">İşçi dəvət et — istifadəçi qəbul edəndə rəsmi işçi olur:</p>
                <div className="flex flex-wrap gap-2 mt-1">
                  <input className={`${inputCls} flex-1`} placeholder={t("bizMemberId") || "İstifadəçi ID (məs. TX-7F3K2Q)"} value={memberInput[b.id]?.publicId || ""} onChange={(e) => setMemberInput((p) => ({ ...p, [b.id]: { ...(p[b.id] || { publicId: "", objectId: "" }), publicId: e.target.value } }))} />
                  <select className={inputCls + " w-auto"} value={memberInput[b.id]?.objectId || ""} onChange={(e) => setMemberInput((p) => ({ ...p, [b.id]: { ...(p[b.id] || { publicId: "", objectId: "" }), objectId: e.target.value } }))}>
                    <option value="">{t("bizWholeBusiness") || "Bütün biznes"}</option>
                    {b.objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <button onClick={wrap(async () => { const v = memberInput[b.id]; if (!v?.publicId?.trim()) throw new Error("ID"); await jsonReq(`${API}/me/businesses/${b.id}/members`, "POST", { publicId: v.publicId.trim(), objectId: v.objectId || undefined }); setMemberInput((p) => ({ ...p, [b.id]: { publicId: "", objectId: "" } })); })} className="px-3 bg-orange-500/10 text-orange-500 rounded-lg text-xs">+ Dəvət göndər</button>
                </div>
              </div>
              </>
              ) : (
                <div className="border-t border-card-border pt-3 text-center">
                  <p className="text-sm text-amber-600 font-medium">⏳ Bu biznes admin təsdiqini gözləyir</p>
                  <p className="text-xs text-muted mt-1">Təsdiqdən sonra telefon/sosial şəbəkə, bank və obyekt (mağaza/filial) əlavə edə biləcəksiniz.</p>
                </div>
              )}
              </div>
            </IdCard>
          ))}
        </>
      )}
    </div>
  );
}

// ── OBYEKTİN MƏHSULLARI ─────────────────────────────────────────────────────
// Biznes → obyekt → məhsullar: obyektə klikləyəndə məhsulları elə burada görünür
// (əvvəl ayrı səhifəyə aparırdı). Axtarış, vəziyyət süzgəci, məhsula keçid və redaktə.
const P_STATE: Record<string, { label: string; cls: string }> = {
  LIVE: { label: "Satışda", cls: "bg-emerald-500/10 text-emerald-600" },
  OUT: { label: "Stok bitib", cls: "bg-red-500/10 text-red-500" },
  PENDING: { label: "Təsdiq gözləyir", cls: "bg-amber-500/10 text-amber-600" },
  REJECTED: { label: "Rədd edilib", cls: "bg-red-500/10 text-red-500" },
  EXPIRED: { label: "Müddəti bitib", cls: "bg-slate-500/10 text-slate-500" },
  ARCHIVED: { label: "Arxivdə", cls: "bg-slate-500/10 text-slate-500" },
};
function ObjectProducts({ objectId, objectName }: { objectId: number; objectName: string }) {
  const { token } = useAuth();
  const [items, setItems] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "live" | "issue">("all");
  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetch(`${API}/me/objects/${objectId}/listings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json()).then((d) => { if (alive) setItems(d?.listings || []); })
      .catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [token, objectId]);
  const list = (items || []).filter((l) => {
    if (only === "live" && l.state !== "LIVE") return false;
    if (only === "issue" && l.state === "LIVE") return false;
    return !q.trim() || String(l.title).toLocaleLowerCase("az").includes(q.trim().toLocaleLowerCase("az"));
  });
  const issues = (items || []).filter((l) => l.state !== "LIVE").length;
  return (
    <div className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`🔍 «${objectName}» məhsullarında axtar`}
          className="flex-1 min-w-0 px-3 py-2 bg-input-bg border border-input-border rounded-xl text-sm" />
        <a href="/account?new=1&mode=voen" className="shrink-0 px-3 py-2 rounded-xl bg-orange-500 text-white text-xs font-semibold hover:bg-orange-600">＋ Məhsul</a>
      </div>
      {items && items.length > 0 && (
        <div className="flex gap-1.5 flex-wrap mb-3">
          {([["all", `Hamısı (${items.length})`], ["live", `Satışda (${items.length - issues})`], ["issue", `Diqqət tələb edir (${issues})`]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setOnly(k)} className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${only === k ? "bg-teal-500 text-white border-teal-500" : "bg-input-bg border-input-border text-muted"}`}>{l}</button>
          ))}
        </div>
      )}
      {!items ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-8 rounded-xl border border-dashed border-input-border">
          <p className="text-sm text-muted mb-2">Bu obyektdə hələ məhsul yoxdur.</p>
          <a href="/account?new=1&mode=voen" className="text-sm font-semibold text-orange-500 hover:underline">İlk məhsulu əlavə et →</a>
        </div>
      ) : list.length === 0 ? (
        <p className="text-center py-6 text-sm text-muted">Uyğun məhsul tapılmadı.</p>
      ) : (
        <div className="divide-y divide-input-border/50 rounded-xl border border-input-border/60 overflow-hidden">
          {list.map((l) => {
            const st = P_STATE[l.state] || { label: l.state, cls: "bg-input-bg text-muted" };
            return (
              <div key={l.id} className="flex items-center gap-3 px-3 py-2.5 bg-card hover:bg-input-bg/40 transition-colors">
                <a href={`/marketplace/${l.id}`} className="shrink-0 w-12 h-12 rounded-lg bg-input-bg overflow-hidden flex items-center justify-center text-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {l.image ? <img src={imgUrl(l.image)} alt="" loading="lazy" className="w-full h-full object-cover" /> : "📦"}
                </a>
                <a href={`/marketplace/${l.id}`} className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate hover:text-[var(--brand-to)]">{l.title}</p>
                  <p className="text-[11px] text-muted flex items-center gap-1.5 flex-wrap">
                    <span className={`px-1.5 py-0.5 rounded-md font-semibold ${st.cls}`}>{st.label}</span>
                    {l.type === "PRODUCT" && <span>stok: {l.stock}</span>}
                    <span>👁 {l.viewCount ?? 0}</span>
                  </p>
                </a>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold">{Number(l.price).toFixed(2)} ₼</p>
                  <a href={`/account?edit=${l.id}`} className="text-[11px] font-semibold text-orange-500 hover:underline">✏️ Redaktə</a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── ƏMƏLİYYAT JURNALI + İŞÇİ HESABATI ───────────────────────────────────────
// Sahib üçün: son 30 gündə hər işçi neçə əməliyyat edib və son əməliyyatlar
// (kim, nə vaxt, nə etdi). Klikləyəndə açılır — səhifə açılanda yüklənmir.
const ACT_TYPE: Record<string, string> = { order: "sifariş", listing: "məhsul", review: "rəy", return: "iadə", complaint: "şikayət", other: "digər" };
function BizActivity({ businessId }: { businessId: number }) {
  const { token } = useAuth();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<any>(null);
  const [userId, setUserId] = useState<number | null>(null);
  useEffect(() => {
    if (!open || !token) return;
    let alive = true;
    fetch(`${API}/me/businesses/${businessId}/activity${userId ? `?userId=${userId}` : ""}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json()).then((d) => { if (alive) setData(d?.success ? d : { activity: [], report: [] }); })
      .catch(() => { if (alive) setData({ activity: [], report: [] }); });
    return () => { alive = false; };
  }, [open, token, businessId, userId]);
  const when = (d: string) => new Date(d).toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="rounded-xl border border-input-border/60 mb-2 overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-input-bg/50 text-sm font-semibold">
        <span>📋 Əməliyyat jurnalı və işçi hesabatı</span><span className="text-xs text-[var(--brand-to)]">{open ? "Bağla ▲" : "Aç ▼"}</span>
      </button>
      {open && (!data ? <p className="px-3 py-3 text-[11px] text-muted">Yüklənir…</p> : (
        <div className="p-3 space-y-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted mb-1.5">Son {data.days || 30} gün — kim nə qədər iş görüb</p>
            {data.report?.length ? (
              <div className="space-y-1.5">
                {data.report.map((r: any) => (
                  <button key={r.userId} type="button" onClick={() => setUserId(userId === r.userId ? null : r.userId)}
                    className={`w-full text-left rounded-lg px-2.5 py-2 border text-xs ${userId === r.userId ? "border-teal-500 bg-teal-500/5" : "border-input-border/60 bg-input-bg/40"}`}>
                    <span className="flex items-center justify-between gap-2"><b className="truncate">{r.name}</b><span className="font-bold">{r.total} əməliyyat</span></span>
                    <span className="block text-[11px] text-muted mt-0.5">{Object.entries(r.byType).map(([k, n]) => `${n as number} ${ACT_TYPE[k] || k}`).join(" · ")}</span>
                  </button>
                ))}
              </div>
            ) : <p className="text-[11px] text-muted">Bu müddətdə əməliyyat qeydə alınmayıb.</p>}
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted mb-1.5">Son əməliyyatlar{userId ? " (seçilmiş şəxs)" : ""}</p>
            {data.activity?.length ? (
              <div className="divide-y divide-input-border/40 max-h-72 overflow-y-auto">
                {data.activity.map((a: any) => (
                  <div key={a.id} className="py-1.5 text-xs flex gap-2">
                    <span className="text-muted shrink-0 w-[74px]">{when(a.createdAt)}</span>
                    <span className="min-w-0"><b>{a.userName}</b>{a.isOwner ? <span className="text-muted"> (sahib)</span> : null} — {a.summary}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-[11px] text-muted">Hələ qeyd yoxdur. Jurnal bu yenilikdən sonrakı əməliyyatları yazır.</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── İŞÇİ İCAZƏLƏRİ ──────────────────────────────────────────────────────────
// Backend ilə eyni siyahı (services/bizAccess → STAFF_PERMS / STAFF_ROLES).
const STAFF_PERMS: { key: string; label: string; hint: string }[] = [
  { key: "listings", label: "📦 Məhsullar", hint: "Məhsul əlavə etmək, redaktə, stok və qiymət" },
  { key: "orders", label: "🛒 Sifarişlər", hint: "Sifarişi təsdiqləmək, göndərmək, ləğv etmək" },
  { key: "returns", label: "↩️ İadələr", hint: "İadə sorğularını qəbul / rədd etmək" },
  { key: "reviews", label: "⭐ Rəylərə cavab", hint: "Mağazaya və məhsullara yazılan rəylərə cavab" },
  { key: "complaints", label: "⚠️ Şikayətlər", hint: "Alıcı şikayətlərinə cavab yazmaq" },
  { key: "buy", label: "🧾 Biznes adına alış", hint: "Biznes adına məhsul almaq" },
];
const STAFF_ROLES: { key: string; label: string; perms: string[] }[] = [
  { key: "MANAGER", label: "Müdir — hər şey", perms: ["listings", "orders", "returns", "reviews", "complaints", "buy"] },
  { key: "SELLER", label: "Satıcı — məhsul və sifariş", perms: ["listings", "orders"] },
  { key: "STOCK", label: "Anbardar — yalnız məhsullar", perms: ["listings"] },
  { key: "SUPPORT", label: "Müştəri dəstəyi", perms: ["orders", "returns", "reviews", "complaints"] },
  { key: "BUYER", label: "Təchizatçı — yalnız alış", perms: ["buy"] },
];
/** Üzvün qüvvədə olan icazələri (yeni siyahı boşdursa köhnə bayraqlardan). */
const memberPerms = (m: any): string[] =>
  Array.isArray(m.permissions) && m.permissions.length ? m.permissions : [...(m.canSell ? ["listings", "orders"] : []), ...(m.canBuy ? ["buy"] : [])];
/** İcazə dəstinə uyğun rol; heç birinə uyğun deyilsə «Xüsusi». */
const roleOf = (m: any, perms: string[]): string => {
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  if (m.role && STAFF_ROLES.some((r) => r.key === m.role && same(r.perms, perms))) return m.role;
  return STAFF_ROLES.find((r) => same(r.perms, perms))?.key || "CUSTOM";
};

// ── İXTİSAS GÜZƏŞTLƏRİ ──────────────────────────────────────────────────────
// Referal MƏHSULA yox, OBYEKTƏ verilir: obyekt hansı ixtisaslara alanda endirim,
// satanda (referal) komissiya verdiyini bir yerdə yazır. Məs. aptek: «Həkim —
// alışda 10% endirim, satışda 7% komissiya».
interface TermRow { profession: string; discountPercent: string; discountRequiresDoc?: boolean; commissionPercent: string; requiredDoc: string }
const DOC_LABEL: Record<string, string> = { DIPLOMA: "Təsdiqli diplom / sertifikat (tövsiyə olunur)", CV: "CV", ANY: "Diplom və ya CV", NONE: "Sənədsiz — ixtisası özü yazan hər kəs" };
const numStr = (n: any) => (n === null || n === undefined || n === "" ? "" : String(n));
const termsToForm = (list: any): TermRow[] => (Array.isArray(list) ? list : []).map((t: any) => ({
  profession: t.profession || "", discountPercent: numStr(t.discountPercent), discountRequiresDoc: !!t.discountRequiresDoc, commissionPercent: numStr(t.commissionPercent), requiredDoc: t.requiredDoc || "DIPLOMA",
}));
/** Formadan serverə: boş sətirlər atılır; ixtisassız dolu sətir xəta verir. */
const termsFromForm = (rows: TermRow[] | null | undefined) => {
  const out: any[] = [];
  for (const r of rows || []) {
    const has = r.discountPercent.trim() !== "" || r.commissionPercent.trim() !== "";
    if (!r.profession.trim()) { if (has) throw new Error("İxtisas güzəştləri: ixtisası seçin"); continue; }
    if (!has) throw new Error(`«${r.profession}»: endirim və ya komissiya faizini yazın`);
    out.push({ profession: r.profession.trim(), discountPercent: r.discountPercent.trim() || null, discountRequiresDoc: !!r.discountRequiresDoc, commissionPercent: r.commissionPercent.trim() || null, requiredDoc: r.requiredDoc });
  }
  return out;
};

function TermsEditor({ terms, onChange, inputCls }: { terms: TermRow[] | null | undefined; onChange: (t: TermRow[]) => void; inputCls: string }) {
  const rows = terms || [];
  const upd = (i: number, patch: Partial<TermRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pct = (v: string) => v.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 5);
  return (
    <div className="rounded-xl border border-input-border/70 bg-card p-3">
      <p className="text-sm font-semibold flex items-center gap-1.5">🎓 İxtisas güzəştləri <span className="px-1.5 py-0.5 rounded-md bg-input-bg text-muted text-[10px] font-medium">könüllü</span></p>
      <p className="text-[11px] text-muted mt-0.5 mb-2">
        Bu obyektin məhsullarını hansı ixtisas sahibləri endirimlə alsın və ya referal ilə satıb komissiya qazansın? Bir neçə ixtisas əlavə edə bilərsiniz. Güzəşt obyektin bütün məhsullarına aiddir. Endirim yalnız ixtisas sahibinin öz alışına verilir: onun yönləndirdiyi alıcı tam qiymət ödəyir, ixtisas sahibi isə komissiya qazanır.
      </p>
      {terms === null ? (
        <p className="text-[11px] text-muted">Yüklənir…</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="rounded-xl bg-input-bg/40 border border-input-border/60 p-2.5 space-y-2">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0"><ProfessionPicker value={r.profession} onChange={(v) => upd(i, { profession: v })} className={inputCls} /></div>
                <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="shrink-0 px-2 py-2 text-red-500 text-xs hover:bg-red-500/10 rounded-lg" title="Sətri sil">✕</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] text-muted mb-0.5">🛒 Alanda endirim, %</span>
                  <input inputMode="decimal" value={r.discountPercent} onChange={(e) => upd(i, { discountPercent: pct(e.target.value) })} placeholder="məs. 10" className={inputCls} />
                </label>
                <label className="block">
                  <span className="block text-[10px] text-muted mb-0.5">🤝 Satanda komissiya, %</span>
                  <input inputMode="decimal" value={r.commissionPercent} onChange={(e) => upd(i, { commissionPercent: pct(e.target.value) })} placeholder="məs. 7" className={inputCls} />
                </label>
              </div>
              {r.discountPercent.trim() !== "" && (
                <label className="flex items-start gap-2 text-[11px] cursor-pointer">
                  <input type="checkbox" checked={!!r.discountRequiresDoc} onChange={(e) => upd(i, { discountRequiresDoc: e.target.checked })} className="mt-0.5 w-3.5 h-3.5 accent-orange-500" />
                  <span>Endirim üçün təsdiqli sənəd tələb et<span className="block text-[10px] text-muted">{r.discountRequiresDoc ? "Yalnız ixtisası admin təsdiqli sənədlə sübut edən alıcı endirim alır." : "Seçilməyibsə profilində bu ixtisası olan hər alıcı endirimli qiyməti görür."}</span></span>
                </label>
              )}
              {r.commissionPercent.trim() !== "" && (
                <label className="block">
                  <span className="block text-[10px] text-muted mb-0.5">Komissiya üçün tələb olunan sənəd</span>
                  <select value={r.requiredDoc} onChange={(e) => upd(i, { requiredDoc: e.target.value })} className={inputCls}>
                    {Object.entries(DOC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  {r.requiredDoc === "NONE" && (
                    <span className="block mt-1 text-[10px] text-amber-600">⚠️ Sənəd yoxlanmır: profilində «{r.profession || "bu ixtisas"}» yazan hər kəs komissiya qazana bilər.</span>
                  )}
                </label>
              )}
            </div>
          ))}
          <button type="button" onClick={() => onChange([...rows, { profession: "", discountPercent: "", commissionPercent: "", requiredDoc: "DIPLOMA" }])}
            className="w-full py-2 rounded-xl border border-dashed border-orange-500/40 text-orange-500 text-xs font-semibold hover:bg-orange-500/5">＋ İxtisas əlavə et</button>
          <p className="text-[10px] text-muted">Alış endirimi profilində həmin ixtisası olan alıcıya avtomatik tətbiq olunur və o, qiyməti endirimli görür.</p>
        </div>
      )}
    </div>
  );
}

/** Ətraflı paneldə: obyektin ixtisas güzəştləri cədvəli (endirim + komissiya bir yerdə). */
function ObjectTerms({ objectId, tick, onEdit }: { objectId: number; tick: number; onEdit: () => void }) {
  const { token } = useAuth();
  const [data, setData] = useState<{ terms: any[]; referral?: { enabled: boolean; audience: string } } | null>(null);
  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetch(`${API}/me/objects/${objectId}/profession-terms`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json()).then((d) => { if (alive) setData({ terms: d?.terms || [], referral: d?.referral }); })
      .catch(() => { if (alive) setData({ terms: [] }); });
    return () => { alive = false; };
  }, [token, objectId, tick]);
  const terms = data?.terms || [];
  return (
    <div className="rounded-xl border border-input-border/60 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-input-bg/50">
        <p className="text-sm font-semibold">🎓 İxtisas güzəştləri</p>
        <button type="button" onClick={onEdit} className="text-xs font-semibold text-orange-500 hover:underline">{terms.length ? "Dəyiş" : "＋ Əlavə et"}</button>
      </div>
      {!data ? (
        <p className="px-3 py-3 text-[11px] text-muted">Yüklənir…</p>
      ) : terms.length === 0 ? (
        <p className="px-3 py-3 text-[11px] text-muted">Hələ güzəşt yazılmayıb. Məsələn: «Həkim — alışda 10% endirim, satışda 7% komissiya».</p>
      ) : (
        <div className="divide-y divide-input-border/50">
          <div className="grid grid-cols-[1fr_72px_72px] gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted">
            <span>İxtisas</span><span className="text-right">Alanda</span><span className="text-right">Satanda</span>
          </div>
          {terms.map((t: any) => (
            <div key={t.profession} className="grid grid-cols-[1fr_72px_72px] gap-2 px-3 py-2 text-sm items-center">
              <span className="min-w-0">
                <span className="block truncate font-medium">{t.profession}</span>
                {t.commissionPercent != null && <span className="block text-[10px] text-muted truncate">{DOC_LABEL[t.requiredDoc] || t.requiredDoc}</span>}
              </span>
              <span className="text-right font-semibold text-emerald-600">{t.discountPercent != null ? `−${t.discountPercent}%` : "—"}</span>
              <span className="text-right font-semibold text-[var(--brand-to)]">{t.commissionPercent != null ? `${t.commissionPercent}%` : "—"}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 border-t border-input-border/50 text-[11px]">
        <a href={`/referral/manage?objectId=${objectId}`} className="text-muted hover:text-orange-500">Referal partnyorları və linklər →</a>
        <a href={`/business/pro-discounts?objectId=${objectId}`} className="text-muted hover:text-orange-500">Endirim limitləri →</a>
        {data?.referral && data.referral.audience !== "PROFESSION" && data.referral.enabled && (
          <span className="text-amber-600">Referal rejimi: {data.referral.audience === "ALL" ? "hamı sata bilər" : "yalnız dəvətlilər"}</span>
        )}
      </div>
    </div>
  );
}

function ObjectAdder({ bizId, input, setInput, onAdd, inputCls, t, saveLabel, onCancel }: any) {
  const v = { buyAreas: [], ...(input || { name: "", phone: "", address: "", city: "", activityAreas: [], latitude: null, longitude: null }) };
  const toggle = (a: string, key: "activityAreas" | "buyAreas" = "activityAreas") => setInput({ ...v, [key]: v[key].includes(a) ? v[key].filter((x: string) => x !== a) : [...v[key], a] });
  return (
    <div className="mt-2 p-3 bg-input-bg/30 rounded-xl space-y-2">
      <input className={inputCls} placeholder={t("bizObjName") || "Obyekt adı (mağaza, dükan...)"} value={v.name} onChange={(e) => setInput({ ...v, name: e.target.value })} />
      <input className={inputCls} placeholder={t("phone") || "Obyekt telefonu"} value={v.phone} onChange={(e) => setInput({ ...v, phone: e.target.value })} />
      {/* Xəritədən konum seç — şəhər/ünvan/koordinat avtomatik dolur */}
      <div>
        <p className="text-[11px] text-muted mb-1">📍 Obyektin yerini xəritədən seçin:</p>
        <LocationPicker
          city={v.city}
          address={v.address}
          latitude={v.latitude ?? null}
          longitude={v.longitude ?? null}
          onChange={(n: any) => setInput({ ...v, ...n })}
          height="240px"
          hideFields
        />
      </div>
      <div>
        <p className="text-[11px] text-muted mb-1">Satıram — mağaza kateqoriyaları <span className="text-red-500">*</span>, ən azı birini seçin; alış sorğuları bu kateqoriyalar üzrə sizə göndərilir</p>
        <div className="flex flex-wrap gap-1.5">
          {ACTIVITY_AREAS.map((a) => (
            <button key={a} type="button" onClick={() => toggle(a)} className={`px-2 py-1 rounded-full text-[11px] border ${v.activityAreas.includes(a) ? "bg-orange-500 border-orange-500 text-white" : "bg-input-bg border-input-border"}`}>{a}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="text-[11px] text-muted mb-1">Alıram — müştərilərdən mal aldığınız kateqoriyalar (istəyə görə); bu sahədə kimsə malını satışa çıxaranda sizə xəbər gəlir</p>
        <div className="flex flex-wrap gap-1.5">
          {ACTIVITY_AREAS.map((a) => (
            <button key={a} type="button" onClick={() => toggle(a, "buyAreas")} className={`px-2 py-1 rounded-full text-[11px] border ${v.buyAreas.includes(a) ? "bg-emerald-600 border-emerald-600 text-white" : "bg-input-bg border-input-border"}`}>{a}</button>
          ))}
        </div>
      </div>
      <TermsEditor terms={v.terms} onChange={(terms: TermRow[]) => setInput({ ...v, terms })} inputCls={inputCls} />
      <div className="flex gap-3 items-center">
        <button onClick={onAdd} className="text-sm text-orange-500 font-medium">{saveLabel || `+ ${t("bizAddObject") || "Obyekt əlavə et"}`}</button>
        {onCancel && <button type="button" onClick={onCancel} className="text-sm text-muted hover:text-foreground">Ləğv</button>}
      </div>
    </div>
  );
}


