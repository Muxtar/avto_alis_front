"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

/**
 * Bottom navigation bar shown only on mobile (< md):
 * Bazar · Mesajlar · Sorğu (mərkəzi böyük, ana səhifə) · AI · Profil.
 *  - «Elan əlavə et» burada yoxdur: Bazara aiddir, Bazar zolağındadır (Navbar).
 *  - AI düyməsi qlobal InquiryChatbot-u açır.
 * Hidden on desktop (md+) so the existing top navbar remains primary.
 */
// Bazar (alış-veriş) səhifələri — Navbar-dakı siyahı ilə eynidir.
const BAZAR = ["/elanlar", "/marketplace", "/cart", "/favorites", "/locations", "/seller", "/object", "/p", "/orders", "/offers", "/iadeler", "/account", "/shared", "/g"];

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { isLoggedIn, unreadMessages } = useAuth();
  const { t } = useLanguage();

  // Hide on auth screens to avoid clutter while typing.
  if (pathname === "/giris" || pathname === "/verify" || pathname?.startsWith("/admin/login")) return null;

  const isActive = (href: string) => pathname === href || (href !== "/" && pathname?.startsWith(href));

  const ChatIcon = (
    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
      <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
      <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
      <path d="M17.599 6.5a3 3 0 0 0 .399-1.375" />
      <path d="M6.003 5.125A3 3 0 0 0 6.401 6.5" />
      <path d="M3.477 10.896a4 4 0 0 1 .585-.396" />
      <path d="M19.938 10.5a4 4 0 0 1 .585.396" />
      <path d="M6 18a4 4 0 0 1-1.967-.516" />
      <path d="M19.967 17.484A4 4 0 0 1 18 18" />
    </svg>
  );
  const MsgIcon = (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
    </svg>
  );
  const ProfileIcon = (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  );

  const BagIcon = (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 8h12l1 12H5L6 8Zm3 0V6a3 3 0 0 1 6 0v2" />
    </svg>
  );
  const SearchIcon = (
    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  );
  const bazar = BAZAR.some((p) => pathname === p || pathname?.startsWith(`${p}/`));

  return (
    <>
      <nav className="bottom-nav md:hidden" aria-label="bottom-nav">
        <Link href="/elanlar" className={bazar ? "active" : ""}>
          <span className="relative">{BagIcon}</span>
          <span>Bazar</span>
        </Link>

        <Link href={isLoggedIn ? "/messages" : "/giris"} className={isActive("/messages") ? "active" : ""}>
          <span className="relative">
            {MsgIcon}
            {isLoggedIn && unreadMessages > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 bg-red-500 rounded-full flex items-center justify-center text-white text-[9px] font-bold">
                {unreadMessages > 99 ? "99+" : unreadMessages}
              </span>
            )}
          </span>
          <span>Mesajlar</span>
        </Link>

        {/* Sorğu — ana səhifə, mərkəzdə iri */}
        <Link href="/sorgu" className="flex flex-col items-center justify-center" aria-label="Sorğu" aria-current={isActive("/sorgu") ? "page" : undefined}>
          <span className="-mt-5 w-12 h-12 brand-gradient rounded-full flex items-center justify-center text-white shadow-lg shadow-orange-500/30">{SearchIcon}</span>
          <span className={`text-[10px] mt-0.5 ${isActive("/sorgu") ? "font-bold" : "text-muted"}`}>Sorğu</span>
        </Link>

        <button type="button" onClick={() => window.dispatchEvent(new Event("toggle-inquiry-chat"))} aria-label={t("aiChatNav") || "AI Söhbət"}>
          <span className="relative">{ChatIcon}</span>
          <span>AI</span>
        </button>

        <Link href={isLoggedIn ? "/profile" : "/giris"} className={isActive("/profile") ? "active" : ""}>
          <span className="relative">{ProfileIcon}</span>
          <span>{t("profile") || "Profil"}</span>
        </Link>
      </nav>
    </>
  );
}
