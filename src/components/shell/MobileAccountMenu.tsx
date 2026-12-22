"use client";
// Telefonda yuxarı başlıq yoxdur — onun profil menyusu (bölmə keçidləri, görünüş, dil, çıxış)
// Profil səhifəsinin başında durur. Planşet və kompüterdə başlıq / sol zolaq bunu verir.
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { useTheme } from "@/lib/ThemeContext";
import { GROUPS, LANGS } from "./AppSidebar";

export default function MobileAccountMenu() {
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const isAdmin = (user as { role?: string } | null)?.role === "ADMIN";

  return (
    <section className="md:hidden mb-5 rounded-2xl border border-card-border bg-card overflow-hidden" aria-label="Hesab menyusu">
      {GROUPS.map((g) => (
        <div key={g.title} className="border-b border-card-border">
          <button type="button" onClick={() => setOpen(open === g.title ? null : g.title)} aria-expanded={open === g.title}
            className="w-full flex items-center justify-between px-4 h-12 text-sm font-bold">
            {g.title}
            <svg className={`w-4 h-4 text-muted transition-transform ${open === g.title ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {open === g.title && (
            <div className="pb-2">
              {g.items.filter((x) => x.href !== "/profile").map((x) => (
                <Link key={x.href} href={x.href} className="flex items-center px-4 h-11 text-sm text-muted hover:text-foreground hover:bg-input-bg">{x.label}</Link>
              ))}
            </div>
          )}
        </div>
      ))}
      {isAdmin && <Link href="/admin" className="flex items-center px-4 h-12 text-sm font-bold text-[var(--brand-to)] border-b border-card-border">Admin panel</Link>}
      <div className="flex items-center justify-between gap-2 px-4 h-13 py-2.5 border-b border-card-border text-sm">
        <span className="font-bold">Görünüş</span>
        <button type="button" onClick={toggleTheme} suppressHydrationWarning className="h-9 px-4 rounded-full border border-card-border text-xs font-bold hover:bg-input-bg">
          {theme === "dark" ? "Tünd → Açıq" : "Açıq → Tünd"}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-card-border text-sm">
        <span className="font-bold">Dil</span>
        <span className="flex gap-1.5" translate="no">
          {LANGS.map((l) => (
            <button key={l.code} type="button" onClick={() => setLocale(l.code)} aria-pressed={locale === l.code}
              className={`h-9 px-4 rounded-full text-xs font-bold ${locale === l.code ? "bg-foreground text-background" : "border border-card-border hover:bg-input-bg"}`}>{l.label}</button>
          ))}
        </span>
      </div>
      <button type="button" onClick={() => logout()} className="w-full flex items-center px-4 h-12 text-sm font-bold text-red-500 hover:bg-red-500/10">Çıxış</button>
    </section>
  );
}
