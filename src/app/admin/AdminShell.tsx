"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "@/lib/LanguageContext";
import { API } from "@/lib/api";
import { getAdminSocket } from "@/lib/callSocket";
import { useToast } from "@/components/Toast";
import AdminHeader from "@/components/AdminHeader";

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [overview, setOverview] = useState<any | null>(null);
  const [adminName, setAdminName] = useState("Admin");
  // Cari adminin icazələri — sidebar yalnız icazəli bölmələri göstərsin.
  const [me, setMe] = useState<{ isSuperAdmin: boolean; permissions: string[] } | null>(null);

  // ── SIDEBAR: klik ilə daralır (yalnız ikonlar), sağ kənarı sürükləyib genişlənir.
  // Seçim yadda qalır. Telefonda həmişə dar; düymə tam menyunu üstdə açır.
  const [collapsed, setCollapsed] = useState(false);
  const [sideW, setSideW] = useState(248);
  const [dragging, setDragging] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("adminSideCollapsed") === "1");
      const w = parseInt(localStorage.getItem("adminSideW") || "");
      if (w >= 200 && w <= 380) setSideW(w);
    } catch { /* keç */ }
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setMobile(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  const toggleSidebar = () => {
    if (mobile) { setMobileOpen((v) => !v); return; }
    setCollapsed((v) => { try { localStorage.setItem("adminSideCollapsed", v ? "0" : "1"); } catch { /* keç */ } return !v; });
  };
  const startResize = (e: React.PointerEvent) => {
    if (mobile) return;
    e.preventDefault();
    setDragging(true);
    const startX = e.clientX, startW = collapsed ? 72 : sideW;
    let last = startW;
    const move = (ev: PointerEvent) => {
      last = Math.max(72, Math.min(380, startW + ev.clientX - startX));
      if (last < 150) { setCollapsed(true); } else { setCollapsed(false); setSideW(Math.max(200, last)); }
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      try {
        localStorage.setItem("adminSideCollapsed", last < 150 ? "1" : "0");
        if (last >= 150) localStorage.setItem("adminSideW", String(Math.max(200, Math.round(last))));
      } catch { /* keç */ }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  // Gözləyən elan sayının son bilinən dəyəri — dəyişəndə açıq səhifələrə
  // xəbər verilir ki, siyahılarını özləri təzələsin.
  const pendingListingsRef = useRef<number | null>(null);
  const { toast } = useToast();
  const [meRetry, setMeRetry] = useState(0);
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; }, [toast]);

  const loadOverview = () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    if (!token) return;
    fetch(`${API}/admin/overview`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json()).then((d) => {
        if (!d.success) return;
        setOverview(d);
        // Yeni elan gəlibsə (və ya sayı dəyişibsə) siqnal ver. Əvvəl yalnız
        // bildiriş düşürdü, siyahı isə səhifə yenilənənə qədər köhnə qalırdı.
        const n = d?.pending?.listings ?? 0;
        const prev = pendingListingsRef.current;
        pendingListingsRef.current = n;
        if (prev !== null && n !== prev) {
          window.dispatchEvent(new CustomEvent("admin:listings-changed", { detail: { pending: n } }));
        }
      }).catch(() => {});
  };

  // Gözləyən iş sayları + statistikanı yüklə (login-dən sonra) və 30 saniyədə bir yenilə.
  useEffect(() => {
    if (!ready || pathname === "/admin/login") return;
    setAdminName(localStorage.getItem("adminName") || "Admin");
    loadOverview();
    const id = setInterval(loadOverview, 30000);
    // Elan təsdiqi/silinməsi kimi əməliyyatlardan sonra sidebar badge-i
    // dərhal (səhifə yenilənmədən) güncəllənsin.
    const onChange = () => loadOverview();
    window.addEventListener("admin:pending-changed", onChange);
    return () => { clearInterval(id); window.removeEventListener("admin:pending-changed", onChange); };
  }, [ready, pathname]);

  /* ANLIQ BİLDİRİŞLƏR — panel açıq olduğu müddətdə serverdən push gəlir.
     Bir soket bütün panel üçün: badge dərhal yenilənir, açıq səhifə isə
     `window` hadisəsi ilə xəbər tutub siyahısını təzələyir (səhifə yenilənmir). */
  useEffect(() => {
    if (!ready || pathname === "/admin/login") return;
    const token = localStorage.getItem("adminToken");
    if (!token) return;
    const socket = getAdminSocket(token);
    const onIdentity = (p: unknown) => {
      loadOverview();
      window.dispatchEvent(new CustomEvent("admin:identity-new", { detail: p }));
    };
    // Ümumi kanal: yeni elan, satıcı/biznes müraciəti, şikayət, dəstək,
    // iadə, sifariş və s. Badge dərhal, açıq səhifənin siyahısı isə
    // `useAdminLive` (lib/live.ts) ilə yenilənir.
    let overviewTimer: ReturnType<typeof setTimeout> | null = null;
    const onLive = (p: { kind?: string; toast?: string }) => {
      if (overviewTimer) clearTimeout(overviewTimer);
      overviewTimer = setTimeout(loadOverview, 300);   // toplu hadisədə bir sorğu
      window.dispatchEvent(new CustomEvent("admin:live", { detail: p }));
      if (p?.toast) toastRef.current(`🔔 ${p.toast}`, "info");
    };
    /* TAM SİNXRON — hadisə buraxıla biləcək hallarda hər şeyi təzələ:
       soket qırılıb yenidən qoşulanda, tab-a / telefona qayıdanda, və soket
       qırıq qalıbsa hər 30 saniyədən bir (canlı kanal işləməsə belə panel
       köhnə məlumatda ilişib qalmasın). */
    const syncAll = () => {
      loadOverview();
      window.dispatchEvent(new CustomEvent("admin:live", { detail: { kind: "*" } }));
    };
    let wasDown = false;
    const onDisconnect = () => { wasDown = true; };
    const onConnect = () => { if (wasDown) { wasDown = false; syncAll(); } };
    let hiddenAt = 0;
    const onVisible = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (!socket.connected) socket.connect();
      if (hiddenAt && Date.now() - hiddenAt > 5000) syncAll();
      hiddenAt = 0;
    };
    const onOnline = () => { if (!socket.connected) socket.connect(); syncAll(); };
    const fallback = setInterval(() => {
      if (!socket.connected && document.visibilityState === "visible") { socket.connect(); syncAll(); }
    }, 30000);
    socket.on("admin:identity", onIdentity);
    socket.on("admin:live", onLive);
    socket.on("disconnect", onDisconnect);
    socket.on("connect", onConnect);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      if (overviewTimer) clearTimeout(overviewTimer);
      clearInterval(fallback);
      socket.off("admin:identity", onIdentity);
      socket.off("admin:live", onLive);
      socket.off("disconnect", onDisconnect);
      socket.off("connect", onConnect);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pathname]);

  // ── İCAZƏ / SESSİYA GÖZƏTÇİSİ ──
  // Səhifələrin çoxu siyahını `d.items || []` kimi oxuyur: server «icazə yoxdur» (403)
  // desə, admin xəta əvəzinə «məlumat yoxdur» görürdü. Burada admin sorğularının
  // cavabı bir yerdən izlənir: 403 → aydın bildiriş, 401 → girişə yönləndirmə.
  useEffect(() => {
    if (pathname === "/admin/login") return;
    const orig = window.fetch;
    let lastToast = 0;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await orig(...args);
      try {
        const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : (args[0] as Request).url;
        if (url.startsWith(API) && url.includes("/admin/") && !/\/admin\/(me|login)/.test(url)) {
          if (res.status === 401) { localStorage.removeItem("adminToken"); router.push("/admin/login"); }
          else if (res.status === 403 && Date.now() - lastToast > 4000) {
            lastToast = Date.now();
            res.clone().json().then((d) => toast(d?.message || "Bu bölmə üçün icazəniz yoxdur", "error")).catch(() => toast("Bu bölmə üçün icazəniz yoxdur", "error"));
          }
        }
      } catch { /* izləmə əsas sorğunu pozmasın */ }
      return res;
    };
    return () => { window.fetch = orig; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname === "/admin/login"]);

  useEffect(() => {
    if (pathname === "/admin/login") {
      setReady(true);
      return;
    }
    const token = localStorage.getItem("adminToken");
    if (!token) {
      router.push("/admin/login");
    } else {
      // Token doğrulanması + icazələr (sidebar-ı filtrləmək üçün) — tək sorğu.
      fetch(`${API}/admin/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => {
          // Yalnız token həqiqətən etibarsızdırsa çıxış et. Əvvəl şəbəkə
          // kəsilməsi və ya serverin qısa fasiləsi də admini paneldən atırdı.
          if (r.status === 401 || r.status === 403) { localStorage.removeItem("adminToken"); router.push("/admin/login"); return null; }
          if (!r.ok) throw new Error();
          return r.json();
        })
        .then((d) => { if (!d) return; setMe({ isSuperAdmin: !!d.isSuperAdmin, permissions: Array.isArray(d.permissions) ? d.permissions : [] }); setReady(true); })
        // Şəbəkə xətası — panel açıq qalır; icazələr yüklənməyibsə menyu boş qalmasın deyə
        // bir neçə saniyədən sonra yenidən yoxlanır.
        .catch(() => { setReady(true); setTimeout(() => setMeRetry((n) => (n < 5 ? n + 1 : n)), 4000); });
    }
  }, [pathname, router, meRetry]);

  if (!ready) {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  // Login page - no sidebar
  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  const links = [
    { href: "/admin", label: t("adminDashboard"), icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25a2.25 2.25 0 01-2.25-2.25v-2.25z" /></svg>
    )},
    { href: "/admin/users", label: t("adminUsers"), icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" /></svg>
    )},
    { href: "/admin/listings", label: t("adminListings"), icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" /></svg>
    )},
    { href: "/admin/orders", label: t("adminOrders"), icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15a2.25 2.25 0 012.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25zM6.75 12h.008v.008H6.75V12zm0 3h.008v.008H6.75V15zm0 3h.008v.008H6.75V18z" /></svg>
    )},
    { href: "/admin/returns", label: t("adminReturns"), icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" /></svg>
    )},
    { href: "/admin/finance", label: "Maliyyə", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" /></svg>
    )},
    { href: "/admin/businesses", label: t("adminBusinesses") || "Biznes", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" /></svg>
    )},
    { href: "/admin/objects", label: "Obyektlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 9.5V20h16V9.5M3 9.5 4.6 4.8A1.2 1.2 0 0 1 5.7 4h12.6a1.2 1.2 0 0 1 1.1.8L21 9.5a2.5 2.5 0 0 1-4.5 1.6 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 9.5ZM10 20v-5h4v5" /></svg>
    )},
    { href: "/admin/seller-applications", label: t("adminKycApplications") || "KYC", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
    )},
    { href: "/admin/identity", label: "Kimlik", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5" strokeWidth={1.5} /><circle cx="8.5" cy="11" r="2.2" strokeWidth={1.5} /><path strokeLinecap="round" strokeWidth={1.5} d="M5 16.2c.7-1.4 2-2.2 3.5-2.2s2.8.8 3.5 2.2M14.5 9.5h4.5M14.5 12.5h4.5M14.5 15.5h3" /></svg>
    )},
    { href: "/admin/credentials", label: "Sənədlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.562.562 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" /></svg>
    )},
    { href: "/admin/complaints", label: "Şikayətlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
    )},
    { href: "/admin/social-links", label: "Sosial", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z" /></svg>
    )},
    { href: "/admin/promo", label: t("adminPromo") || "Promo", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z M6 6h.008v.008H6V6z" /></svg>
    )},
    { href: "/admin/comments", label: t("adminComments") || "Şərhlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.068.157 2.148.279 3.238.364.466.037.893.281 1.153.671L12 21l2.652-3.978c.26-.39.687-.634 1.153-.67 1.09-.086 2.17-.208 3.238-.365 1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" /></svg>
    )},
    { href: "/admin/broadcast", label: t("adminBroadcast") || "Bildiriş", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535m0 0A23.74 23.74 0 0018.795 3m.38 1.125a23.91 23.91 0 011.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 001.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 010 3.46" /></svg>
    )},
    { href: "/admin/banners", label: "Bannerlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" /></svg>
    )},
    { href: "/admin/ads", label: "Reklamlar", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535" /></svg>
    )},
    { href: "/admin/settings", label: "Tənzimləmələr", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
    )},
    { href: "/admin/ai", label: "Süni intellekt", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z" /></svg>
    )},
    { href: "/admin/support", label: "Dəstək", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" /></svg>
    )},
    { href: "/admin/outreach", label: "Sosial mesajlar", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" /></svg>
    )},
    { href: "/admin/pages", label: "Səhifələr", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" /></svg>
    )},
    { href: "/admin/payouts", label: "Satıcı ödənişləri", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" /></svg>
    )},
    { href: "/admin/payouts/businesses", label: "Biznes hesablaşması", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" /></svg>
    )},
    { href: "/admin/refunds", label: "Qaytarılmalı pul", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" /></svg>
    )},
    { href: "/admin/audit", label: "Audit jurnalı", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" /></svg>
    )},
    { href: "/admin/admins", label: "Adminlər", icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" /></svg>
    )},
  ];

  // Sidebar linkinin tələb etdiyi icazə modulu (yoxdursa — hər admin görür).
  const linkPerm: Record<string, string> = {
    "/admin/users": "users", "/admin/listings": "listings", "/admin/orders": "orders",
    "/admin/returns": "returns", "/admin/finance": "finance", "/admin/businesses": "businesses",
    "/admin/seller-applications": "kyc", "/admin/identity": "kyc", "/admin/credentials": "credentials",
    "/admin/complaints": "complaints", "/admin/social-links": "social", "/admin/promo": "promo",
    "/admin/comments": "comments", "/admin/broadcast": "broadcast", "/admin/banners": "banners", "/admin/ads": "banners",
    "/admin/settings": "settings", "/admin/ai": "ai", "/admin/payouts": "finance_payouts", "/admin/payouts/businesses": "finance_payouts",
    "/admin/refunds": "finance", "/admin/objects": "businesses",
    "/admin/audit": "audit", "/admin/support": "support", "/admin/outreach": "outreach", "/admin/pages": "content", "/admin/admins": "admins",
  };
  // İdarə paneli (/admin) həmişə görünür. Digərləri icazəyə görə süzülür;
  // "Adminlər" yalnız super-admində. me hələ yüklənməyibsə hamısını göstərmə
  // (yanıp-sönməsin) — me gələnə qədər yalnız dashboard.
  const visibleLinks = links.filter((l) => {
    const perm = linkPerm[l.href];
    if (!perm) return true; // /admin dashboard
    if (!me) return false;
    return me.permissions.includes(perm);
  });

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("adminName");
    localStorage.removeItem("userToken");
    localStorage.removeItem("userData");
    router.push("/admin/login");
    window.location.reload();
  };

  // Sidebar linkinə uyğun gözləyən iş sayı (badge üçün).
  const pendingByHref: Record<string, string> = {
    "/admin/listings": "listings",       // təsdiq gözləyən yeni elanlar
    "/admin/businesses": "businesses",
    "/admin/seller-applications": "sellerApps",
    "/admin/identity": "identity",
    "/admin/credentials": "credentials",
    "/admin/social-links": "socialLinks",
    "/admin/complaints": "complaints",
    "/admin/returns": "returns",
    "/admin/outreach": "socialInvites",   // sosial profillərə yazılıb, xəbər verilməyib
  };
  const pendingFor = (href: string): number => {
    const k = pendingByHref[href];
    return k && overview?.pending ? overview.pending[k] || 0 : 0;
  };

  // Bölmələr — uzun siyahı mövzulara ayrılır (dar rejimdə ayırıcı xətt olur).
  const GROUPS: { title: string; hrefs: string[] }[] = [
    { title: "Əsas", hrefs: ["/admin", "/admin/users", "/admin/listings", "/admin/orders", "/admin/returns"] },
    { title: "Biznes və yoxlama", hrefs: ["/admin/businesses", "/admin/objects", "/admin/seller-applications", "/admin/identity", "/admin/credentials", "/admin/social-links", "/admin/complaints"] },
    { title: "Maliyyə", hrefs: ["/admin/finance", "/admin/payouts", "/admin/payouts/businesses", "/admin/refunds"] },
    { title: "Məzmun və əlaqə", hrefs: ["/admin/banners", "/admin/ads", "/admin/pages", "/admin/promo", "/admin/comments", "/admin/broadcast", "/admin/support", "/admin/outreach"] },
    { title: "Sistem", hrefs: ["/admin/settings", "/admin/ai", "/admin/audit", "/admin/admins"] },
  ];
  const byHref = new Map(visibleLinks.map((l) => [l.href, l]));
  const narrow = mobile ? !mobileOpen : collapsed;
  const width = mobile ? (mobileOpen ? 264 : 64) : collapsed ? 72 : sideW;

  return (
    // Admin sahəsi tam ekran hündürlüyündədir (sayt Navbar-ı burada gizlidir):
    // pəncərə sürüşmür, sidebar və məzmun ayrı-ayrı sürüşür.
    <div className="adm-shell modern-page flex flex-col h-screen overflow-hidden">
      <AdminHeader overview={overview} adminName={adminName} onRefresh={loadOverview} onLogout={handleLogout}
        collapsed={narrow} onToggleSidebar={toggleSidebar} />
      <div className="relative flex flex-1 min-h-0">
      {/* Telefonda açıq menyunun arxası */}
      {mobile && mobileOpen && <div className="absolute inset-0 z-20 bg-black/40" onClick={() => setMobileOpen(false)} />}
      {/* Açıq menyu üstdə durur — məzmun yerindən oynamasın deyə dar zolağın yeri saxlanır */}
      {mobile && mobileOpen && <div className="w-16 shrink-0" />}
      <aside style={{ width }}
        className={`adm-side h-full flex flex-col shrink-0 ${narrow ? "is-collapsed" : ""} ${dragging ? "is-dragging" : ""} ${mobile && mobileOpen ? "is-overlay" : ""}`}>
        <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-2">
          {GROUPS.map((g) => {
            const items = g.hrefs.map((h) => byHref.get(h)).filter(Boolean) as typeof visibleLinks;
            if (!items.length) return null;
            return (
              <div key={g.title}>
                <p className="adm-group">{g.title}</p>
                {items.map((link) => {
                  const isActive = pathname === link.href;
                  const badge = pendingFor(link.href);
                  return (
                    <Link key={link.href} href={link.href} title={narrow ? `${link.label}${badge ? ` (${badge})` : ""}` : undefined}
                      className={`adm-link ${isActive ? "is-active" : ""}`}>
                      <span className="adm-ico">{link.icon}</span>
                      {!narrow && <span className="flex-1 truncate">{link.label}</span>}
                      {badge > 0 && <span className="adm-badge">{badge > 99 ? "99+" : badge}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-2 border-t border-card-border space-y-1">
          <button onClick={toggleSidebar} title={narrow ? "Menyunu genişlət" : "Menyunu daralt"}
            className={`adm-link w-[calc(100%-16px)] text-muted ${narrow ? "!justify-center" : ""}`}>
            <span className="adm-ico">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ transform: narrow ? "rotate(180deg)" : undefined, transition: "transform .2s" }}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15L5.25 12l7.5-7.5" /></svg>
            </span>
            {!narrow && <span className="flex-1 text-left">{mobile ? "Bağla" : "Daralt"}</span>}
          </button>
          <button onClick={handleLogout} title={t("adminLogout")}
            className={`adm-link w-[calc(100%-16px)] !text-red-500 hover:!bg-red-500/10 ${narrow ? "!justify-center" : ""}`}>
            <span className="adm-ico !bg-red-500/10 !text-red-500 !bg-none !shadow-none">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" /></svg>
            </span>
            {!narrow && <span className="flex-1 text-left">{t("adminLogout")}</span>}
          </button>
        </div>
        {!mobile && <div className="adm-resize" onPointerDown={startResize} onDoubleClick={toggleSidebar} title="Sürüşdürərək eni dəyiş · iki klik — daralt/genişlət" />}
      </aside>

      {/* Main Content */}
      <div className="adm-main flex-1 min-w-0 overflow-y-auto p-3 sm:p-6">
        {children}
      </div>
      </div>
    </div>
  );
}
