"use client";
// SOL PANEL (geniş ekran, daxil olmuş istifadəçi) — WhatsApp düzəni:
//   · dar menyu zolağı: Söhbətlər (ana səhifə), Sorğu, Bazar, AI köməkçi, Profil;
// Söhbət siyahısı bunun yanında ChatApp-dır (qabıqda daimi durur) — hər səhifədə eyni siyahı.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import Avatar from "@/components/Avatar";
import NotificationBell from "@/components/NotificationBell";
import type { Locale } from "@/lib/translations";

import { isBazarPath } from "@/lib/sections";
export const LANGS: { code: Locale; label: string }[] = [{ code: "az", label: "AZ" }, { code: "ru", label: "RU" }, { code: "en", label: "EN" }];

// Hesab menyusunun üç qrupu — Profil səhifəsindəki hesab menyusu (MobileAccountMenu) göstərir.
export const GROUPS: { title: string; items: { href: string; label: string }[] }[] = [
  { title: "Sorğularım", items: [
    { href: "/sorgu", label: "Göndərdiyim sorğular" },
    { href: "/sorgu?tab=incoming", label: "Gələn sorğular" },
    { href: "/bookings", label: "Bronlar" },
  ] },
  { title: "Bazar", items: [
    { href: "/orders?tab=buying", label: "Alışlarım" },
    { href: "/orders?tab=selling", label: "Satışlarım" },
    { href: "/account", label: "Elanlarım" },
    { href: "/cart", label: "Səbət" },
    { href: "/favorites", label: "Seçilmişlər" },
    { href: "/iadeler", label: "İadələr" },
    { href: "/offers", label: "Qiymət təklifləri" },
    { href: "/inquiries", label: "Daha ucuz sorğuları" },
    { href: "/earnings", label: "Qazancım" },
    { href: "/receipts", label: "Çeklərim (QR)" },
    { href: "/shared-links", label: "Paylaşdığım linklər" },
  ] },
  { title: "Hesab", items: [
    { href: "/profile", label: "Profilim" },
    { href: "/addresses", label: "Ünvanlarım" },
    { href: "/consultations", label: "Rəy konsultasiyaları" },
    { href: "/reviews", label: "Aldığım rəylər" },
    { href: "/business", label: "Biznes kabinetim" },
    { href: "/referral", label: "Referal mağazalar" },
    { href: "/referral-earnings", label: "Referal qazancım" },
    { href: "/support", label: "Dəstək" },
  ] },
];


const I = {
  chat: <path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.4A8 8 0 1 1 21 12Z" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  bag: <path d="M6 8h12l1 12H5L6 8Zm3 0V6a3 3 0 0 1 6 0v2" />,
  ai: <><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" /><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" /></>,
  user: <path d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 21a7 7 0 0 1 14 0" />,
};
const Svg = ({ d }: { d: React.ReactNode }) => (
  <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>{d}</svg>
);

export default function AppSidebar() {
  const pathname = usePathname() || "/";
  const { unreadMessages, user } = useAuth();
  const [aiTab, setAiTab] = useState(false);   // çat səhifəsində AI söhbəti açıqdır (?chat=ai ilə gəlinib)

  useEffect(() => {
    const on = (e: Event) => setAiTab(!!(e as CustomEvent).detail);
    window.addEventListener("chat-ai-open", on);
    return () => window.removeEventListener("chat-ai-open", on);
  }, []);

  const chatPage = pathname === "/" || pathname.startsWith("/messages");
  const bazar = isBazarPath(pathname);
  const menu = [
    { href: "/", label: "Söhbətlər", icon: I.chat, on: chatPage && !aiTab, badge: unreadMessages },
    { href: "/sorgu", label: "Sorğu", icon: I.search, on: pathname.startsWith("/sorgu"), badge: 0 },
    { href: "/elanlar", label: "Bazar", icon: I.bag, on: bazar, badge: 0 },
    { href: "/?chat=ai", label: "AI", icon: I.ai, on: (chatPage && aiTab) || pathname.startsWith("/ai"), badge: 0 },
  ];
  const item = (on: boolean) => `relative flex flex-col items-center gap-0.5 w-14 py-2 rounded-xl text-[10.5px] font-semibold transition ${on ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "text-muted hover:text-foreground hover:bg-input-bg"}`;

  return (
    <aside className="hidden md:flex shrink-0 sticky top-0 self-start h-dvh border-r border-card-border bg-card z-[60]" aria-label="Menyu və söhbətlər">
      {/* Menyu zolağı */}
      <nav className="w-[4.5rem] shrink-0 flex flex-col items-center gap-1 py-3 border-r border-card-border" aria-label="Əsas bölmələr">
        <Link href="/" title="tradixai" className="mb-2" onClick={() => { if (chatPage) window.dispatchEvent(new CustomEvent("chat-open", { detail: "list" })); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/tradixai-icon.svg" alt="tradixai" className="w-10 h-10 rounded-xl" />
        </Link>
        {menu.map((m) => (
          <Link key={m.href} href={m.href} title={m.label} aria-current={m.on ? "page" : undefined} className={item(m.on)}
            onClick={() => { if (chatPage) window.dispatchEvent(new CustomEvent("chat-open", { detail: m.href === "/?chat=ai" ? "ai" : m.href === "/" ? "list" : "" })); }}>
            <Svg d={m.icon} />
            <span className="leading-tight text-center">{m.label}</span>
            {m.badge > 0 && <span className="absolute top-1 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{m.badge > 99 ? "99+" : m.badge}</span>}
          </Link>
        ))}
        <div className="mt-auto flex flex-col items-center gap-1">
          <NotificationBell rail />
          {/* Profil və ayarlar digər bölmələr kimi sağdakı əsas hissədə açılır (/profile). */}
          <Link href="/profile" title="Profil və ayarlar" aria-current={pathname.startsWith("/profile") ? "page" : undefined} className={item(pathname.startsWith("/profile"))}>
            <Avatar name={user?.name} src={(user as { avatar?: string | null } | null)?.avatar} className="w-8 h-8" rounded="rounded-full" textClassName="text-[11px]" />
            <span>Profil</span>
          </Link>
        </div>
      </nav>

    </aside>
  );
}
