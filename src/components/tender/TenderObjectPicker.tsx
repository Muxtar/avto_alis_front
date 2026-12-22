"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { API } from "@/lib/api";
import type { MapPoint } from "./ObjectPickMap";
import { PIN_COLORS } from "./mapColors";

// Leaflet `window` tələb edir — xəritə yalnız brauzerdə yüklənir.
const ObjectPickMap = dynamic(() => import("./ObjectPickMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full rounded-2xl bg-input-bg animate-pulse" />,
});

export const MAX_PICKED = 50;
/** Saytda olmayan (Google) obyektlərdən bir sorğuda ən çox neçəsinə xəbər verilə bilər. */
export const MAX_PLACES = 10;
/** Şəhər seçimində «Bütün şəhərlər» dəyəri. */
export const ALL_CITIES = "__ALL__";
export interface PickedPlace { placeId: string; name: string; }
export interface NearMe { latitude: number; longitude: number; radiusKm: number; }

interface SiteObject {
  key: string; name: string; city: string; address: string | null;
  latitude: number | null; longitude: number | null; areas: string[]; personal: boolean;
}
interface GooglePlace { placeId: string; name: string; address: string | null; type: string | null; mapsUrl: string | null; latitude: number | null; longitude: number | null; }

const fold = (s: string) => s.toLowerCase().replace(/[əıöüşçğ]/g, (c) => ({ ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g" })[c] || c).replace(/[^a-z0-9]+/g, " ").trim();
const km = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad, dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const dot = (color: string) => <i className="inline-block w-2.5 h-2.5 rounded-full align-middle" style={{ background: color }} />;

/**
 * Obyekt seçimi — xəritə əsasdır: seçilmiş yerdə (şəhər və ya «mənə yaxın») seçilmiş mağaza tiplərinə və ya
 * axtarışa (məs. «aptek») uyğun obyektlər böyük xəritədə görünür; «Siyahı» düyməsi eyni nəticəni siyahı kimi açır.
 * Yaşıl ★ — saytda qeydiyyatlı obyekt, narıncı — saytda olmayan (Google), bənövşəyi ✓ — işarələnib.
 * İşarələnənlərə sorğu gedir: saytdakılara birbaşa, saytda olmayanlara admin yoxlamasından sonra SMS ilə.
 */
/** Xəritədəki ilə eyni nişan: sayt obyekti — sayt loqosu, Google obyekti — «G». */
function Mark({ google }: { google?: boolean }) {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white align-middle text-[10px] font-bold leading-none"
      style={{ borderColor: google ? PIN_COLORS.google : PIN_COLORS.site, color: PIN_COLORS.google }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {google ? "G" : <img src="/tradixai-icon.svg" alt="" className="h-3 w-3 rounded-full" />}
    </span>
  );
}

export default function TenderObjectPicker({ kind, catKey, city, allCountry, near, token, value, onChange, places: pickedPlaces, onPlaces, invite }: {
  kind: "BUY" | "SELL"; catKey: string; city: string;
  /** «Bütün şəhərlər» seçilib. */
  allCountry: boolean;
  /** «Mənə yaxın» rejimi — yalnız bu radiusdakı obyektlər. */
  near: NearMe | null; token: string | null;
  value: string[]; onChange: (keys: string[]) => void;
  places: PickedPlace[]; onPlaces: (p: PickedPlace[]) => void;
  /** Saytda olmayan obyektləri işarələmək olar (satışda yox). */
  invite: boolean;
}) {
  const [q, setQ] = useState("");
  const [view, setView] = useState<"map" | "list">("map");
  const [objects, setObjects] = useState<SiteObject[]>([]);
  const [places, setPlaces] = useState<GooglePlace[]>([]);
  const [loading, setLoading] = useState(false);
  const cats: string[] = useMemo(() => { try { return JSON.parse(catKey); } catch { return []; } }, [catKey]);
  const term = q.trim();
  const ready = cats.length > 0 || term.length >= 2;
  const nearKey = near ? `${near.latitude.toFixed(3)},${near.longitude.toFixed(3)}` : "";

  // Saytdakı obyektlər («mənə yaxın» rejimində bütün ölkədən gətirilir, radius brauzerdə tətbiq olunur).
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (!ready) { setObjects([]); return; }
      setLoading(true);
      const u = `${API}/tenders/objects?kind=${kind}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(allCountry || nearKey ? "" : city)}&q=${encodeURIComponent(term)}`;
      fetch(u, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => { setObjects(Array.isArray(r?.objects) ? r.objects : []); setLoading(false); })
        .catch((e) => { if (e?.name !== "AbortError") setLoading(false); });
    }, 350);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [ready, kind, catKey, city, allCountry, nearKey, term, token]);

  // Saytda olmayan obyektlər (Google). Hər sorğu pulludur — yalnız yazı dayandıqdan sonra bir dəfə soruşulur.
  const placeUrl = !ready || !token ? ""
    : near ? `${API}/places/search?q=${encodeURIComponent(term || cats[0])}&lat=${near.latitude.toFixed(4)}&lng=${near.longitude.toFixed(4)}`
    : `${API}/places/search?q=${encodeURIComponent(`${term || cats[0]} ${allCountry ? "Azərbaycan" : city}`)}`;
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (!placeUrl) { setPlaces([]); return; }
      fetch(placeUrl, { signal: ctl.signal, headers: { Authorization: `Bearer ${token}` } })
        .then((x) => x.json()).then((r) => setPlaces(Array.isArray(r?.places) ? r.places : [])).catch(() => {});
    }, 1200);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [placeUrl, token]);

  // Görünən nəticələr: «mənə yaxın» rejimində yalnız radiusdakılar (koordinatı olmayan obyekt düşmür).
  const site = useMemo(() => {
    if (!near) return objects;
    return objects
      .filter((o) => o.latitude != null && o.longitude != null && km(near, { latitude: o.latitude, longitude: o.longitude }) <= near.radiusKm)
      .sort((a, b) => km(near, { latitude: a.latitude!, longitude: a.longitude! }) - km(near, { latitude: b.latitude!, longitude: b.longitude! }));
  }, [objects, near]);
  const extra = useMemo(() => {
    const names = new Set(site.map((o) => fold(o.name)));   // saytda artıq olan obyekt təkrar görünməsin
    return places.filter((p) => !names.has(fold(p.name)) && (!near || p.latitude == null || p.longitude == null || km(near, { latitude: p.latitude, longitude: p.longitude }) <= near.radiusKm));
  }, [site, places, near]);

  const on = useMemo(() => new Set(value), [value]);
  const invited = useMemo(() => new Set(pickedPlaces.map((p) => p.placeId)), [pickedPlaces]);
  const toggle = (key: string) => {
    if (on.has(key)) { onChange(value.filter((k) => k !== key)); return; }
    if (value.length >= MAX_PICKED) return;
    onChange([...value, key]);
  };
  const togglePlace = (p: GooglePlace) => {
    if (invited.has(p.placeId)) { onPlaces(pickedPlaces.filter((x) => x.placeId !== p.placeId)); return; }
    if (!invite || pickedPlaces.length >= MAX_PLACES) return;
    onPlaces([...pickedPlaces, { placeId: p.placeId, name: p.name }]);
  };
  const pickAll = () => {
    onChange([...new Set([...value, ...site.map((o) => o.key)])].slice(0, MAX_PICKED));
    if (invite) {
      const add = extra.filter((p) => !invited.has(p.placeId)).map((p) => ({ placeId: p.placeId, name: p.name }));
      onPlaces([...pickedPlaces, ...add].slice(0, MAX_PLACES));
    }
  };
  const clear = () => { onChange([]); onPlaces([]); };

  const points: MapPoint[] = useMemo(() => [
    ...site.filter((o) => o.latitude != null && o.longitude != null).map((o) => ({ key: o.key, name: o.name, latitude: o.latitude!, longitude: o.longitude! })),
    ...extra.filter((p) => p.latitude != null && p.longitude != null).map((p) => ({ key: `g:${p.placeId}`, name: p.name, latitude: p.latitude!, longitude: p.longitude!, google: true })),
  ], [site, extra]);
  const mapPicked = useMemo(() => [...value, ...pickedPlaces.map((p) => `g:${p.placeId}`)], [value, pickedPlaces]);
  const mapToggle = (key: string) => {
    if (!key.startsWith("g:")) { toggle(key); return; }
    const place = extra.find((p) => p.placeId === key.slice(2));
    if (place) togglePlace(place);
  };

  const total = site.length + extra.length;
  const pickedCount = value.length + pickedPlaces.length;
  const allOn = total > 0 && site.every((o) => on.has(o.key)) && (!invite || extra.every((p) => invited.has(p.placeId)));
  const offMap = site.filter((o) => o.latitude == null || o.longitude == null).length;
  const where = near ? `${near.radiusKm} km radiusda` : allCountry ? "Bütün ölkədə" : `${city} şəhərində`;
  const names = [...site.filter((o) => on.has(o.key)).map((o) => ({ id: o.key, name: o.name, drop: () => toggle(o.key) })), ...pickedPlaces.map((p) => ({ id: `g:${p.placeId}`, name: p.name, drop: () => onPlaces(pickedPlaces.filter((x) => x.placeId !== p.placeId)) }))];
  const TAB = (v: "map" | "list", label: string) => (
    <button type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
      className={`h-9 px-4 text-sm font-bold transition ${view === v ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{label}</button>
  );

  return (
    <div className="rounded-2xl border border-card-border bg-card p-3">
      {/* Xəritənin üstündəki sətir: axtarış · Xəritə / Siyahı · hamısını işarələ */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 min-w-[12rem] items-center gap-2 h-10 px-3 rounded-xl border border-card-border bg-input-bg focus-within:border-[var(--brand-from)]">
          <svg className="w-4 h-4 shrink-0 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off" aria-label="Obyekt axtar"
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            placeholder="Obyekt axtar: ad və ya növ, məs. aptek" className="tx-bare flex-1 min-w-0 h-full bg-transparent border-0 text-sm outline-none" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="Axtarışı təmizlə" className="text-muted hover:text-foreground">✕</button>}
        </div>
        <div className="tx-seg inline-grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border" role="tablist" aria-label="Görünüş">
          {TAB("map", "Xəritə")}{TAB("list", "Siyahı")}
        </div>
        {total > 0 && (
          <button type="button" onClick={allOn ? clear : pickAll}
            className="h-10 px-4 rounded-xl border border-card-border text-sm font-bold hover:border-[var(--brand-from)] transition">
            {allOn ? "Seçimi təmizlə" : "Hamısını işarələ"}
          </button>
        )}
      </div>

      {view === "map" ? (
        <div className="relative mt-2 h-[26rem] sm:h-[34rem] lg:h-[calc(100vh-24rem)] lg:min-h-[22rem]">
          <ObjectPickMap points={ready ? points : []} picked={mapPicked} onToggle={mapToggle} me={near} radiusKm={near?.radiusKm} />
          {!ready && (
            <p className="pointer-events-none absolute inset-x-3 top-3 z-[500] mx-auto w-fit max-w-full rounded-xl bg-card/95 px-3 py-2 text-center text-xs font-semibold shadow-lg">
              Mağaza tipi seçin və ya yuxarıda axtarın (məs. «aptek») — obyektlər xəritədə görünəcək
            </p>
          )}
        </div>
      ) : !ready ? (
        <p className="mt-2 rounded-xl bg-input-bg px-3 py-6 text-center text-sm text-muted">Mağaza tipi seçin və ya yuxarıda axtarın (məs. «aptek») — nəticələr burada görünəcək.</p>
      ) : (
        <div className="mt-2 max-h-[26rem] lg:max-h-[calc(100vh-24rem)] overflow-y-auto rounded-2xl border border-card-border">
          {site.map((o) => (
            <label key={o.key} className={`flex items-start gap-2.5 px-3 py-2.5 border-b border-card-border last:border-b-0 cursor-pointer transition ${on.has(o.key) ? "bg-[var(--brand-from)]/10" : "hover:bg-input-bg"}`}>
              <input type="checkbox" checked={on.has(o.key)} onChange={() => toggle(o.key)} disabled={!on.has(o.key) && value.length >= MAX_PICKED} className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold truncate"><Mark /> {o.name}</span>
                <span className="block text-xs text-muted truncate">{(o.areas || []).slice(0, 2).join(" · ")}{(o.areas || []).length > 2 ? ` · +${o.areas.length - 2}` : ""}</span>
                <span className="block text-xs text-muted truncate">📍 {o.personal ? `${o.city} · şəxsi obyekt` : [o.city, o.address].filter(Boolean).join(", ")}{near && o.latitude != null && o.longitude != null ? ` · ${km(near, { latitude: o.latitude, longitude: o.longitude }).toFixed(1)} km` : ""}</span>
              </span>
              <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600">saytda · birbaşa gedir</span>
            </label>
          ))}
          {extra.map((p) => {
            const sel = invited.has(p.placeId);
            return (
              <label key={p.placeId} className={`flex items-start gap-2.5 px-3 py-2.5 border-b border-card-border last:border-b-0 ${invite ? "cursor-pointer" : ""} ${sel ? "bg-[var(--brand-from)]/10" : "hover:bg-input-bg"}`}>
                <input type="checkbox" checked={sel} onChange={() => togglePlace(p)} disabled={!invite || (!sel && pickedPlaces.length >= MAX_PLACES)} aria-label={`${p.name} — xəbər ver`} className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold truncate"><Mark google /> {p.name}</span>
                  <span className="block text-xs text-muted truncate">{[p.type, p.address].filter(Boolean).join(" · ")}</span>
                </span>
                {p.mapsUrl && <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="shrink-0 text-xs font-bold text-[var(--brand-to)] hover:underline">Google ↗</a>}
              </label>
            );
          })}
          {!total && <p className="px-3 py-6 text-center text-sm text-muted">{loading ? "Axtarılır…" : "Uyğun obyekt tapılmadı. Başqa yer seçin və ya başqa söz axtarın."}</p>}
          {extra.length > 0 && <p className="px-3 py-1.5 text-[10px] text-muted">Powered by Google</p>}
        </div>
      )}

      {/* Nəticə sayı və izah — xəritənin altında */}
      {ready && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <p className="font-bold">{loading && !total ? "Axtarılır…" : `${where} ${total} obyekt tapıldı`}</p>
            <span className="text-xs text-muted"><Mark /> saytda qeydiyyatlı (birbaşa gedir): <b className="text-foreground">{site.length}</b></span>
            <span className="text-xs text-muted"><Mark google /> Google, saytda yoxdur: <b className="text-foreground">{extra.length}</b></span>
            <span className="text-xs text-muted">{dot(PIN_COLORS.picked)} işarələnib: <b className="text-foreground">{pickedCount}</b></span>
          </div>
          {view === "map" && offMap > 0 && <p className="mt-1 text-xs text-muted">{offMap} obyektin xəritədə yeri göstərilmir (şəxsi obyekt) — onları «Siyahı»da görə bilərsiniz.</p>}
          {names.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {names.map((n) => (
                <button key={n.id} type="button" onClick={n.drop} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--brand-from)]/10 px-2.5 py-1 text-xs font-semibold hover:bg-[var(--brand-from)]/20">
                  <span className="truncate max-w-[14rem]">{n.name}</span><span aria-hidden>✕</span>
                </button>
              ))}
            </div>
          )}
          {invite && extra.length > 0 && (
            <p className="mt-2 text-[11px] text-muted">Saytda olmayan obyektlərə (narıncı) sorğu birbaşa getmir: yoxlamadan sonra SMS ilə xəbər verilir (ən çox {MAX_PLACES}), cavab verməyə bilərlər. Nömrələri sizə göstərilmir.</p>
          )}
        </>
      )}
    </div>
  );
}
