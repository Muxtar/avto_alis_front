"use client";
import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import MobileBottomNav from "@/components/MobileBottomNav";
import InquiryChatbot from "@/components/InquiryChatbot";
import Footer from "@/components/Footer";
import BackButton from "@/components/BackButton";
import TermsGate from "@/components/TermsGate";
import AppSidebar from "@/components/shell/AppSidebar";
import { useAuth } from "@/lib/AuthContext";

// Sayt "chrome"-u (header/Navbar, üst zolaq, footer, mobil-nav, chatbot).
// Admin panelində GÖSTƏRİLMİR — admin sahəsinin öz header/sidebar-ı var,
// yalnız admin səhifəsi görünsün.
export default function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");
  const { isLoggedIn } = useAuth();
  // Sol panel (menyu + söhbətlər): daxil olmuş istifadəçi, giriş/qeydiyyat addımlarından başqa hər yerdə.
  const shell = isLoggedIn && !["/giris", "/verify", "/complete-profile"].some((p) => pathname?.startsWith(p));
  const chatPage = pathname === "/" || !!pathname?.startsWith("/messages");

  if (isAdmin) {
    return <>{children}</>;
  }

  return (
    <>
      {/* Geniş ekranda sol panel tam hündürlükdədir; başlıq (yalnız Bazar zolağı) sağ sütundadır. */}
      <div className="flex-1 flex min-w-0">
        {shell && <AppSidebar list={!chatPage} />}
        <div className="flex-1 min-w-0 flex flex-col">
          <Navbar />
          <BackButton />
          <main className="flex-1 pb-safe-nav md:pb-0">{children}</main>
          <Footer />
        </div>
      </div>
      <InquiryChatbot />
      <MobileBottomNav />
      <TermsGate />
    </>
  );
}
