"use client";
import { useEffect, useState, useCallback } from "react";
import { useToast } from "@/components/Toast";
import { API, imgUrl } from "@/lib/api";
import SocialInvites from "./SocialInvites";
import ExternalOffers from "./ExternalOffers";
import TenderOutreach from "./TenderOutreach";
import { useAdminLive } from "@/lib/live";

interface Item {
  id: number;
  targetName: string; targetPlatform: string; targetHandle: string; targetUrl: string;
  targetAvatar: string | null; matchedUserId: number | null;
  message: string;
  status: "PENDING" | "SENT" | "REJECTED";
  adminNote: string | null; sentByName: string | null; sentAt: string | null; createdAt: string;
  requester: { id: number; name: string; phone: string } | null;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Göndəriləcək", cls: "bg-amber-500/10 text-amber-600" },
  SENT: { label: "Göndərildi", cls: "bg-green-500/10 text-green-600" },
  REJECTED: { label: "Rədd edildi", cls: "bg-red-500/10 text-red-500" },
};
// Yalnız 4 platforma (websearch da yalnız bunları qaytarır).
const PLAT: Record<string, string> = {
  instagram: "📷 Instagram", facebook: "📘 Facebook", linkedin: "💼 LinkedIn",
  x: "𝕏 X (Twitter)", twitter: "𝕏 X (Twitter)",
};

// Adminin öz sosial hesabından olduğu kimi göndərəcəyi mətn.
// Kimin adından yazıldığı mütləq görünür — istifadəçi tələbi.
function outgoing(it: Item): string {
  const from = it.requester?.name || "tradixai istifadəçisi";
  return `Salam${it.targetName ? ", " + it.targetName : ""}!

tradixai.io saytindan ${from} sizə mesaj göndərir:

"${it.message}"

Cavab vermək üçün: tradixai.io`;
}

function RequestsTab() {
  const { toast } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState<Record<number, string>>({});

  const token = () => (typeof window !== "undefined" ? localStorage.getItem("adminToken") : null);
  const H = () => ({ Authorization: `Bearer ${token()}`, "Content-Type": "application/json" });

  const load = useCallback(async (silent?: unknown) => {
    if (silent !== true) setLoading(true);
    try {
      const r = await fetch(`${API}/admin/social-outreach?status=${filter}`, { headers: H() }).then((x) => x.json());
      if (r.success) setItems(r.items || []);
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta", "error"); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  // ANLIQ: başqa admin / istifadəçi dəyişəndə siyahı səssizcə (spinnersiz) yenilənir.
  useAdminLive(["outreach", "social"], () => { load(true); });

  const act = async (id: number, action: "sent" | "reject") => {
    setBusy(id);
    try {
      const r = await fetch(`${API}/admin/social-outreach/${id}/${action}`, {
        method: "POST", headers: H(), body: JSON.stringify({ adminNote: note[id] || "" }),
      }).then((x) => x.json());
      if (r.success) { toast(action === "sent" ? "Göndərildi olaraq işarələndi" : "Rədd edildi", "success"); load(); }
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta", "error"); } finally { setBusy(null); }
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => toast("Kopyalandı", "success")).catch(() => {});
  };

  return (
    <div>
      <p className="text-muted text-sm mb-3">
        İstifadəçi çatda «📣 Adminlər xəbər versin» basıb öz mesajını xüsusi olaraq çatdırmağı istəyib.
        Profili açıb hazır mesajı <b>əl ilə</b> göndərin, sonra «Göndərildi» ilə işarələyin.
      </p>

      <div className="flex gap-1 bg-input-bg border border-input-border rounded-xl p-1 mb-4 w-fit">
        {["PENDING", "SENT", "REJECTED", "all"].map((s) => (
          <button key={s} onClick={() => setFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${filter === s ? "bg-orange-500 text-white" : "text-muted"}`}>
            {s === "all" ? "Hamısı" : STATUS[s].label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : items.length === 0 ? (
        <p className="text-muted text-sm py-10 text-center">Müraciət yoxdur.</p>
      ) : (
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.id} className="surface p-4">
              {/* Hədəf profil */}
              <div className="flex items-start gap-3 mb-3">
                {/* Şəkil altında həmişə ikon dayanır — sosial CDN açılmasa qırıq şəkil görünmür. */}
                <span className="relative shrink-0 w-12 h-12 block">
                  <span className="absolute inset-0 rounded-full bg-input-bg flex items-center justify-center text-xl">👤</span>
                  {it.targetAvatar && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.targetAvatar.startsWith("http") ? `${API}/avatar-proxy?url=${encodeURIComponent(it.targetAvatar)}` : imgUrl(it.targetAvatar)} alt="" className="absolute inset-0 w-12 h-12 rounded-full object-cover"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold">{it.targetName}</span>
                    <span className="text-[11px] text-muted">{PLAT[it.targetPlatform] || it.targetPlatform}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS[it.status]?.cls}`}>{STATUS[it.status]?.label}</span>
                  </div>
                  <p className="text-[11px] text-muted">@{it.targetHandle}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <a href={it.targetUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[var(--brand-to)] hover:underline">Profili aç ↗</a>
                    <button onClick={() => copy(it.targetUrl)} className="text-xs text-muted hover:text-foreground">🔗 Linki kopyala</button>
                  </div>
                </div>
              </div>

              {/* Kim göndərir + mesaj */}
              <div className="bg-input-bg/60 rounded-xl p-3 mb-3">
                <p className="text-[11px] text-muted mb-1">
                  Göndərən: <b className="text-foreground">{it.requester?.name || "—"}</b>
                  {it.requester?.phone ? ` · ${it.requester.phone}` : ""} · {new Date(it.createdAt).toLocaleString("az-AZ")}
                </p>
                <p className="text-sm whitespace-pre-wrap">{it.message}</p>
              </div>

              {/* Hazır mesaj — admin bunu olduğu kimi kopyalayıb öz hesabından göndərir */}
              <div className="border border-dashed border-card-border rounded-xl p-3 mb-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted mb-1.5">
                  Göndəriləcək mesaj — {PLAT[it.targetPlatform] || it.targetPlatform} · @{it.targetHandle}
                </p>
                <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed">{outgoing(it)}</pre>
                <button onClick={() => copy(outgoing(it))}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-[var(--brand-to)] text-white text-xs font-semibold">
                  📋 Hazır mesajı kopyala
                </button>
              </div>

              {it.status === "PENDING" ? (
                <>
                  <input value={note[it.id] || ""} onChange={(e) => setNote((p) => ({ ...p, [it.id]: e.target.value }))}
                    placeholder="Qeyd (istəyə bağlı) — məs. 'DM bağlıdır' və ya 'göndərildi, cavab gözlənir'"
                    className="w-full px-3 py-2 bg-input-bg border border-input-border rounded-xl text-sm mb-2" />
                  <div className="flex gap-2">
                    <button onClick={() => act(it.id, "sent")} disabled={busy === it.id}
                      className="flex-1 px-4 py-2 bg-green-500 text-white rounded-xl text-sm font-semibold disabled:opacity-50">✓ Göndərildi</button>
                    <button onClick={() => act(it.id, "reject")} disabled={busy === it.id}
                      className="px-4 py-2 bg-red-500/10 text-red-500 rounded-xl text-sm font-semibold disabled:opacity-50">✕ Rədd et</button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted">
                  {it.sentByName ? `${it.sentByName} · ` : ""}{it.sentAt ? new Date(it.sentAt).toLocaleString("az-AZ") : ""}
                  {it.adminNote ? ` · ${it.adminNote}` : ""}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// SOSİAL MEDİA MESAJLARI — iki bölmə:
//  • Profillərə yazılanlar: çatda internetdə tapılan profilə yazılmış bütün mesajlar (profil üzrə).
//  • Xüsusi müraciətlər: istifadəçinin «Adminlər xəbər versin» ilə göndərdiyi mətn.
export default function AdminOutreachPage() {
  const [tab, setTab] = useState<"INVITES" | "REQUESTS" | "OFFERS" | "TENDERS">("INVITES");
  const [tendersPending, setTendersPending] = useState(0);
  // Gözləyən elan təkliflərinin sayı — taba klik etmədən görünsün (admin rahat tapsın).
  const [offersPending, setOffersPending] = useState(0);
  const loadOffersPending = useCallback(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
    fetch(`${API}/admin/external-offers?status=PENDING`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d?.success) setOffersPending(Number(d.pending) || 0); })
      .catch(() => {});
    fetch(`${API}/admin/tender-outreach?status=PENDING`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d?.success) setTendersPending(Number(d.pending) || 0); })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadOffersPending();
    // Təklif bağlananda / göndəriləndə (ExternalOffers bu hadisəni yayır) sayğac yenilənsin.
    window.addEventListener("admin:counts-changed", loadOffersPending);
    return () => window.removeEventListener("admin:counts-changed", loadOffersPending);
  }, [loadOffersPending]);
  useAdminLive("*", loadOffersPending);
  return (
    <div className="max-w-5xl space-y-4">
      <div className="brand-band rounded-2xl px-5 py-4">
        <p className="brand-band-kicker">tradixai · admin · sosial media</p>
        <p className="text-lg font-bold leading-tight mt-0.5">Sosial profillərə yazılan mesajlar</p>
        <p className="text-[12.5px] opacity-90 mt-1 max-w-2xl">
          İstifadəçilər çatda internetdə tapdıqları şəxslərə (Instagram, Facebook…) yazır. Mesaj o şəxs saytda qeydiyyatdan keçib
          həmin hesabı təsdiqləyənə qədər gözləyir. Sizin işiniz — saytın <b>rəsmi sosial hesabından</b> ona xəbər vermək:
          profili açın → hazır mətni göndərin → «Xəbər verildi» basın.
        </p>
      </div>
      <div className="seg-tabs max-w-3xl" role="tablist">
        <button onClick={() => setTab("INVITES")} role="tab" aria-selected={tab === "INVITES"} className={`seg-tab ${tab === "INVITES" ? "is-active" : ""}`}>Profillərə yazılanlar</button>
        <button onClick={() => setTab("REQUESTS")} role="tab" aria-selected={tab === "REQUESTS"} className={`seg-tab ${tab === "REQUESTS" ? "is-active" : ""}`}>Xüsusi müraciətlər</button>
        <button onClick={() => setTab("OFFERS")} role="tab" aria-selected={tab === "OFFERS"} className={`seg-tab ${tab === "OFFERS" ? "is-active" : ""}`}>
          Elan təklifləri
          {offersPending > 0 && <span className="seg-badge" aria-label={`${offersPending} gözləyən təklif`}>{offersPending > 99 ? "99+" : offersPending}</span>}
        </button>
        <button onClick={() => setTab("TENDERS")} role="tab" aria-selected={tab === "TENDERS"} className={`seg-tab ${tab === "TENDERS" ? "is-active" : ""}`}>
          Sorğu xəbərləri
          {tendersPending > 0 && <span className="seg-badge" aria-label={`${tendersPending} gözləyən xəbər`}>{tendersPending > 99 ? "99+" : tendersPending}</span>}
        </button>
      </div>
      {tab === "INVITES" ? <SocialInvites /> : tab === "REQUESTS" ? <RequestsTab /> : tab === "OFFERS" ? <ExternalOffers /> : <TenderOutreach />}
    </div>
  );
}
