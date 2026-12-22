"use client";
// SORĞU XƏBƏRLƏRİ (admin) — alıcı sorğu göndərərkən SAYTDA OLMAYAN mağazanı (Google siyahısından)
// işarələyib. Adminin işi: baxmaq və «SMS göndər» basmaq. Nömrə Google-dan həmin anda soruşulur,
// heç kimə göstərilmir və saxlanılmır. Hədlər: bir mağazaya 7 gündə 1, ümumilikdə 2 SMS.
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { API } from "@/lib/api";
import { useAdminLive } from "@/lib/live";

interface Item {
  id: number; name: string; status: "PENDING" | "SENT" | "REJECTED"; sentVia: string | null; note: string | null;
  sentByName: string | null; sentAt: string | null; createdAt: string; mapsUrl: string; text: string;
  tender: { id: number; title: string; city: string; endsAt: string; open: boolean; categories: string[]; owner: { id: number; name: string } | null };
}

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Xəbər veriləcək", cls: "bg-amber-500/10 text-amber-600" },
  SENT: { label: "Xəbər verildi", cls: "bg-green-500/10 text-green-600" },
  REJECTED: { label: "Bağlandı", cls: "bg-red-500/10 text-red-500" },
};
const VIA: Record<string, string> = { sms: "SMS", site: "nömrə saytdadır — bildiriş getdi", manual: "əl ilə xəbər verildi" };
interface Info { name: string | null; address: string | null; phone: string | null; website: string | null; mapsUrl: string | null; mobile: boolean; optedOut: boolean; }
const when = (s: string | null) => (s ? new Date(s).toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function TenderOutreach() {
  const { toast } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [cfg, setCfg] = useState<{ sms: boolean; places: boolean } | null>(null);
  // Mağazanın Google-dakı məlumatı — «Məlumatı göstər» basılanda soruşulur, bazaya yazılmır.
  const [info, setInfo] = useState<Record<number, Info>>({});
  const [infoBusy, setInfoBusy] = useState<number | null>(null);

  const H = () => ({ Authorization: `Bearer ${typeof window !== "undefined" ? localStorage.getItem("adminToken") : ""}`, "Content-Type": "application/json" });
  const load = useCallback(async (silent?: unknown) => {
    if (silent !== true) setLoading(true);
    try {
      const r = await fetch(`${API}/admin/tender-outreach?status=${filter}`, { headers: H() }).then((x) => x.json());
      if (r.success) { setItems(r.items || []); setCfg({ sms: !!r.smsConfigured, places: !!r.placesConfigured }); }
      else toast(r.message || "Xəta", "error");
    } catch { toast("Xəta", "error"); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  useEffect(() => { const id = setTimeout(() => { load(); }, 0); return () => clearTimeout(id); }, [load]);
  useAdminLive(["outreach"], () => { load(true); });

  const showInfo = async (id: number) => {
    setInfoBusy(id);
    try {
      const r = await fetch(`${API}/admin/tender-outreach/${id}/info`, { headers: H() }).then((x) => x.json());
      if (r.success && r.info) setInfo((m) => ({ ...m, [id]: r.info }));
      else toast(r.message || "Məlumat alınmadı", "error");
    } catch { toast("Xəta", "error"); } finally { setInfoBusy(null); }
  };

  const act = async (id: number, action: "send" | "reject" | "manual") => {
    setBusy(id);
    try {
      const r = await fetch(`${API}/admin/tender-outreach/${id}/${action}`, { method: "POST", headers: H(), body: "{}" }).then((x) => x.json());
      toast(r.message || (r.success ? "Hazırdır" : "Xəta"), r.success ? "success" : "error");
      if (r.success || r.closed) { load(true); window.dispatchEvent(new Event("admin:counts-changed")); }
    } catch { toast("Xəta", "error"); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-card-border bg-card px-4 py-3 text-[13px] leading-relaxed">
        Alıcı sorğu göndərərkən <b>saytda qeydiyyatı olmayan</b> mağazanı seçib. «Məlumatı göstər» mağazanın Google-dakı nömrəsini, ünvanını və saytını gətirir (yalnız sizə görünür, alıcıya yox).
        «SMS göndər» həmin nömrəyə bir SMS göndərir. Bir mağazaya <b>7 gündə ən çox 1, ümumilikdə 2</b> SMS gedir; şəhər nömrəsi və imtina etmiş nömrələrə yazılmır.
        {cfg && (!cfg.sms || !cfg.places) && (
          <span className="block mt-1 font-semibold text-amber-600">
            {!cfg.places ? "Google açarı qoşulmayıb (GOOGLE_PLACES_API_KEY). " : ""}{!cfg.sms ? "SMS xidməti qoşulmayıb." : ""} Göndərmək hələ mümkün deyil.
          </span>
        )}
      </div>
      <div className="seg-tabs max-w-md" role="tablist">
        {(["PENDING", "SENT", "REJECTED"] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} role="tab" aria-selected={filter === s} className={`seg-tab ${filter === s ? "is-active" : ""}`}>{STATUS[s].label}</button>
        ))}
      </div>
      {loading ? <p className="text-sm text-muted py-6 text-center">Yüklənir…</p>
        : !items.length ? <p className="text-sm text-muted py-6 text-center">Bu bölmədə heç nə yoxdur</p>
        : items.map((it) => (
          <div key={it.id} className="rounded-xl border border-card-border bg-card p-4">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{it.name}</p>
                <p className="text-xs text-muted">
                  <a href={it.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--brand-to)] hover:underline">Google Maps-də aç ↗</a>
                  {" · "}{when(it.createdAt)}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS[it.status].cls}`}>{STATUS[it.status].label}</span>
            </div>
            <p className="mt-2 text-sm">
              Sorğu: <a href={`/sorgu/${it.tender.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">«{it.tender.title}»</a>
              <span className="text-muted"> · {it.tender.city} · {it.tender.categories.slice(0, 2).join(", ")}{it.tender.owner ? ` · alıcı: ${it.tender.owner.name}` : ""}</span>
              {!it.tender.open && <span className="ml-1 font-semibold text-red-500">· sorğu bağlanıb</span>}
            </p>
            {info[it.id] ? (
              <div className="mt-2 rounded-lg border border-card-border px-3 py-2 text-sm">
                <p>
                  <span className="text-muted">Nömrə: </span>
                  {info[it.id].phone ? <a href={`tel:${info[it.id].phone!.replace(/[^\d+]/g, "")}`} className="font-bold hover:underline">{info[it.id].phone}</a> : <b>Google-da nömrə yoxdur</b>}
                  {info[it.id].phone && !info[it.id].mobile && <span className="ml-2 text-xs font-semibold text-amber-600">mobil deyil — SMS getmir, zəng etmək olar</span>}
                  {info[it.id].optedOut && <span className="ml-2 text-xs font-semibold text-red-500">imtina siyahısındadır</span>}
                </p>
                {info[it.id].address && <p><span className="text-muted">Ünvan: </span>{info[it.id].address}</p>}
                {info[it.id].website && <p className="truncate"><span className="text-muted">Sayt: </span><a href={info[it.id].website!} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--brand-to)] hover:underline">{info[it.id].website}</a></p>}
              </div>
            ) : (
              <button onClick={() => showInfo(it.id)} disabled={infoBusy === it.id} className="mt-2 text-sm font-bold text-[var(--brand-to)] hover:underline disabled:opacity-60">
                {infoBusy === it.id ? "Soruşulur…" : "Məlumatı göstər (nömrə, ünvan)"}
              </button>
            )}
            <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-input-bg px-3 py-2 text-xs font-sans">{it.text}</pre>
            {it.status === "PENDING" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => act(it.id, "send")} disabled={busy === it.id}
                  className="h-9 px-4 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-60">
                  {busy === it.id ? "Göndərilir…" : "SMS göndər"}
                </button>
                <button onClick={() => act(it.id, "reject")} disabled={busy === it.id}
                  className="h-9 px-4 rounded-lg border border-card-border text-sm font-semibold hover:bg-input-bg disabled:opacity-60">Göndərmə</button>
                <button onClick={() => act(it.id, "manual")} disabled={busy === it.id}
                  className="h-9 px-4 rounded-lg border border-card-border text-sm font-semibold hover:bg-input-bg disabled:opacity-60">Özüm xəbər verdim</button>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">
                {it.status === "SENT" ? `${VIA[it.sentVia || ""] || "Göndərildi"}` : it.note || "Bağlandı"}
                {it.sentByName ? ` · ${it.sentByName}` : ""}{it.sentAt ? ` · ${when(it.sentAt)}` : ""}
              </p>
            )}
          </div>
        ))}
    </div>
  );
}
