"use client";
// SOL PANEL (geniş ekran, daxil olmuş istifadəçi) — WhatsApp düzəni:
//   · dar menyu zolağı: Söhbətlər (ana səhifə), Sorğu, Bazar, AI köməkçi, Profil;
//   · söhbət siyahısı — Sorğu və Bazar pəncərələri sağda açılanda da solda qalır.
// Çat səhifəsinin öz siyahısı var, ona görə orada yalnız menyu zolağı göstərilir (list = false).
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { API } from "@/lib/api";
import Avatar from "@/components/Avatar";

type Row = { key: string; href: string; name: string; avatar?: string | null; last: string; at: string; unread: number; group?: boolean };

const BAZAR = ["/elanlar", "/marketplace", "/cart", "/favorites", "/locations", "/seller", "/object", "/p", "/orders", "/offers", "/iadeler", "/account", "/shared", "/g"];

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

const when = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso), n = new Date();
  return d.toDateString() === n.toDateString()
    ? d.toLocaleTimeString("az", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("az", { day: "2-digit", month: "2-digit" });
};
const preview = (m?: { content?: string | null; type?: string | null } | null) =>
  (m?.content || "").trim() || (m?.type && m.type !== "TEXT" ? "📎 Fayl" : "");

export default function AppSidebar({ list }: { list: boolean }) {
  const pathname = usePathname() || "/";
  const { token, unreadMessages } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [top, setTop] = useState(64);
  const [aiTab, setAiTab] = useState(false);   // çat səhifəsində AI söhbəti açıqdır (?chat=ai ilə gəlinib)

  // Başlığın hündürlüyü dəyişir (Bazar zolağı) — panel həmişə onun altından başlasın.
  useEffect(() => {
    const h = document.querySelector("header.nav-modern");
    if (!h) return;
    const ro = new ResizeObserver(() => setTop(Math.round(h.getBoundingClientRect().height)));
    ro.observe(h);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const on = (e: Event) => setAiTab(!!(e as CustomEvent).detail);
    window.addEventListener("chat-ai-open", on);
    return () => window.removeEventListener("chat-ai-open", on);
  }, []);

  useEffect(() => {
    if (!token || !list) return;
    let off = false;
    const h = { Authorization: `Bearer ${token}` };
    const get = (p: string) => fetch(`${API}${p}`, { headers: h }).then((r) => r.json()).catch(() => null);
    const load = async () => {
      const [c, g] = await Promise.all([get("/messages/conversations"), get("/groups")]);
      if (off) return;
      /* eslint-disable @typescript-eslint/no-explicit-any */
      const direct: Row[] = (c?.conversations || []).filter((x: any) => x?.partner?.id).map((x: any) => ({
        key: x.key || `${x.partner.id}:${x.segment || "PERSONAL"}`,
        href: `/?chat=${x.partner.id}${x.segment === "BUSINESS" ? "&seg=BUSINESS" : ""}&name=${encodeURIComponent(x.partner.name || "")}`,
        name: x.partner.name || "İstifadəçi", avatar: x.partner.avatar,
        last: preview(x.lastMessage), at: x.lastMessage?.createdAt || "", unread: x.unreadCount || 0,
      }));
      const groups: Row[] = (g?.groups || []).map((x: any) => ({
        key: `g${x.id}`, href: "/", name: x.name || "Qrup", avatar: x.avatar,
        last: preview(x.lastMessage), at: x.lastMessage?.createdAt || "", unread: x.unreadCount || 0, group: true,
      }));
      /* eslint-enable @typescript-eslint/no-explicit-any */
      setRows([...direct, ...groups].sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime()));
    };
    const first = setTimeout(load, 0);
    const id = setInterval(load, 20000);
    return () => { off = true; clearTimeout(first); clearInterval(id); };
  }, [token, list]);

  const chatPage = pathname === "/" || pathname.startsWith("/messages");
  const bazar = BAZAR.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const menu = [
    { href: "/", label: "Söhbətlər", icon: I.chat, on: chatPage && !aiTab, badge: unreadMessages },
    { href: "/sorgu", label: "Sorğu", icon: I.search, on: pathname.startsWith("/sorgu"), badge: 0 },
    { href: "/elanlar", label: "Bazar", icon: I.bag, on: bazar, badge: 0 },
    { href: "/?chat=ai", label: "AI", icon: I.ai, on: (chatPage && aiTab) || pathname.startsWith("/ai"), badge: 0 },
  ];
  const item = (on: boolean) => `relative flex flex-col items-center gap-0.5 w-14 py-2 rounded-xl text-[10.5px] font-semibold transition ${on ? "bg-[var(--brand-soft)] text-[var(--brand-to)]" : "text-muted hover:text-foreground hover:bg-input-bg"}`;

  return (
    <aside className="hidden xl:flex shrink-0 sticky self-start border-r border-card-border bg-card z-30" style={{ top, height: `calc(100dvh - ${top}px)` }} aria-label="Menyu və söhbətlər">
      {/* Menyu zolağı */}
      <nav className="w-[4.5rem] shrink-0 flex flex-col items-center gap-1 py-3 border-r border-card-border" aria-label="Əsas bölmələr">
        {menu.map((m) => (
          <Link key={m.href} href={m.href} title={m.label} aria-current={m.on ? "page" : undefined} className={item(m.on)}
            onClick={() => { if (chatPage) window.dispatchEvent(new CustomEvent("chat-open", { detail: m.href === "/?chat=ai" ? "ai" : m.href === "/" ? "list" : "" })); }}>
            <Svg d={m.icon} />
            <span className="leading-tight text-center">{m.label}</span>
            {m.badge > 0 && <span className="absolute top-1 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{m.badge > 99 ? "99+" : m.badge}</span>}
          </Link>
        ))}
        <Link href="/profile" title="Profil" className={`${item(pathname.startsWith("/profile"))} mt-auto`}>
          <Svg d={I.user} />
          <span>Profil</span>
        </Link>
      </nav>

      {/* Söhbət siyahısı — Sorğu / Bazar pəncərəsi sağda açıq olanda */}
      {list && (
        <div className="w-[18.5rem] flex flex-col min-h-0">
          <div className="flex items-center justify-between px-4 h-12 border-b border-card-border shrink-0">
            <p className="font-bold">Söhbətlər</p>
            <Link href="/" className="text-xs font-bold text-[var(--brand-to)] hover:underline">Hamısı →</Link>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <Link href="/?chat=ai" className="flex items-center gap-3 px-3 py-2.5 border-b border-card-border/40 hover:bg-input-bg/60 transition-colors">
              <span className="w-11 h-11 shrink-0 rounded-xl brand-gradient text-white flex items-center justify-center"><Svg d={I.ai} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-sm truncate">AI köməkçi</span>
                <span className="block text-xs text-muted truncate">Sualınızı yazın — kömək edim</span>
              </span>
            </Link>
            {rows.map((r) => (
              <Link key={r.key} href={r.href} className="flex items-center gap-3 px-3 py-2.5 border-b border-card-border/40 hover:bg-input-bg/60 transition-colors">
                <Avatar name={r.name} src={r.avatar} className="w-11 h-11 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold text-sm truncate flex-1">{r.name}</span>
                    <span className="text-[11px] text-muted shrink-0">{when(r.at)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted truncate flex-1">{r.last || (r.group ? "Qrup" : "\u00a0")}</span>
                    {r.unread > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--brand-to)] text-white text-[10.5px] font-bold flex items-center justify-center shrink-0">{r.unread > 99 ? "99+" : r.unread}</span>}
                  </span>
                </span>
              </Link>
            ))}
            {rows.length === 0 && <p className="px-4 py-6 text-sm text-muted">Hələ söhbət yoxdur. Sorğu göndərəndə və ya satıcıya yazanda söhbətlər burada görünəcək.</p>}
          </div>
        </div>
      )}
    </aside>
  );
}
