"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { API } from "@/lib/api";
import { AZ_CITIES } from "@/lib/cities";
import type { MapPoint } from "./ObjectPickMap";

// Leaflet `window` tələb edir — xəritə yalnız brauzerdə yüklənir.
const ObjectPickMap = dynamic(() => import("./ObjectPickMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full rounded-xl bg-input-bg animate-pulse" />,
});

export const MAX_PICKED = 50;
/** Şəhər seçimində «Bütün şəhərlər» dəyəri. */
export const ALL_CITIES = "__ALL__";
/** Saytda olmayan (Google) obyektlərdən bir sorğuda ən çox neçəsinə xəbər verilə bilər. */
export const MAX_PLACES = 3;
export interface PickedPlace { placeId: string; name: string; }

interface SiteObject {
  key: string; name: string; city: string; address: string | null;
  latitude: number | null; longitude: number | null; areas: string[]; personal: boolean;
}
interface GooglePlace { placeId: string; name: string; address: string | null; type: string | null; mapsUrl: string | null; latitude: number | null; longitude: number | null; }

const fold = (s: string) => s.toLowerCase().replace(/[əıöüşçğ]/g, (c) => ({ ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g" })[c] || c).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * «Sorğu kimə getsin?» — seçilmiş mağaza tiplərinə (və ya axtarışa, məs. «aptek») uyğun obyektlər:
 * solda siyahı, sağda xəritə. İşarələnənlərə göndərilir; heç biri işarələnməsə — hamısına.
 * Saytda qeydiyyatı olmayan obyektlər Google-dan ayrıca siyahıda çıxır: alış sorğusunda ən çox 3-ü
 * işarələnə bilər — onlara sorğu birbaşa getmir, admin təsdiqindən sonra SMS ilə xəbər verilir.
 */
export default function TenderObjectPicker({ kind, catKey, city, onCity, allCountry, token, value, onChange, places: pickedPlaces, onPlaces }: {
  kind: "BUY" | "SELL"; catKey: string; city: string; onCity: (c: string) => void;
  /** «Bütün şəhərlər» seçilib — siyahı bütün Azərbaycan üzrədir. `onCity` bu halda ALL_CITIES alır. */
  allCountry: boolean; token: string | null; value: string[]; onChange: (keys: string[]) => void;
  places: PickedPlace[]; onPlaces: (p: PickedPlace[]) => void;
}) {
  const [q, setQ] = useState("");
  const [objects, setObjects] = useState<SiteObject[]>([]);
  const [places, setPlaces] = useState<GooglePlace[]>([]);
  const [loading, setLoading] = useState(false);
  const cats: string[] = useMemo(() => { try { return JSON.parse(catKey); } catch { return []; } }, [catKey]);
  const term = q.trim();
  const ready = cats.length > 0 || term.length >= 2;

  // Saytdakı obyektlər
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (!ready) { setObjects([]); return; }
      setLoading(true);
      const u = `${API}/tenders/objects?kind=${kind}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(allCountry ? "" : city)}&q=${encodeURIComponent(term)}`;
      fetch(u, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => { setObjects(Array.isArray(r?.objects) ? r.objects : []); setLoading(false); })
        .catch((e) => { if (e?.name !== "AbortError") setLoading(false); });
    }, 350);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [ready, kind, catKey, city, allCountry, term, token]);

  // Saytda olmayan obyektlər (Google). Hər sorğu pulludur — yalnız yazı dayandıqdan sonra bir dəfə soruşulur.
  const placeQuery = ready && token ? `${term || cats[0]} ${allCountry ? "Azərbaycan" : city}` : "";
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      if (!placeQuery) { setPlaces([]); return; }
      fetch(`${API}/places/search?q=${encodeURIComponent(placeQuery)}`, { signal: ctl.signal, headers: { Authorization: `Bearer ${token}` } })
        .then((x) => x.json()).then((r) => setPlaces(Array.isArray(r?.places) ? r.places : [])).catch(() => {});
    }, 1200);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [placeQuery, token]);

  const on = useMemo(() => new Set(value), [value]);
  const toggle = (key: string) => {
    if (on.has(key)) { onChange(value.filter((k) => k !== key)); return; }
    if (value.length >= MAX_PICKED) return;
    onChange([...value, key]);
  };
  const canInvite = kind === "BUY";
  const invited = useMemo(() => new Set(pickedPlaces.map((p) => p.placeId)), [pickedPlaces]);
  const togglePlace = (p: GooglePlace) => {
    if (invited.has(p.placeId)) { onPlaces(pickedPlaces.filter((x) => x.placeId !== p.placeId)); return; }
    if (pickedPlaces.length >= MAX_PLACES) return;
    onPlaces([...pickedPlaces, { placeId: p.placeId, name: p.name }]);
  };
  // Saytda artıq olan obyekt Google siyahısında təkrar görünməsin.
  const extra = useMemo(() => { const names = new Set(objects.map((o) => fold(o.name))); return places.filter((p) => !names.has(fold(p.name))); }, [objects, places]);
  // Xəritə: saytdakı obyektlər + saytda olmayanlar (narıncı). Nöqtəyə toxunmaq siyahıdakı işarə ilə eynidir.
  const points: MapPoint[] = useMemo(() => [
    ...objects.filter((o) => o.latitude != null && o.longitude != null).map((o) => ({ key: o.key, name: o.name, latitude: o.latitude!, longitude: o.longitude! })),
    ...extra.filter((p) => p.latitude != null && p.longitude != null).map((p) => ({ key: `g:${p.placeId}`, name: p.name, latitude: p.latitude!, longitude: p.longitude!, google: true })),
  ], [objects, extra]);
  const mapPicked = useMemo(() => [...value, ...pickedPlaces.map((p) => `g:${p.placeId}`)], [value, pickedPlaces]);
  const mapToggle = (key: string) => {
    if (!key.startsWith("g:")) { toggle(key); return; }
    const place = extra.find((p) => p.placeId === key.slice(2));
    if (place && canInvite) togglePlace(place);
  };
  const visiblePicked = objects.filter((o) => on.has(o.key)).length;
  const where = allCountry ? "Bütün ölkədə" : `${city} şəhərində`;

  return (
    <div className="@container mt-3 rounded-2xl border border-card-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-bold">{kind === "BUY" ? "Sorğu kimə getsin?" : "Malınız kimə göstərilsin?"}</p>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">Şəhər
          <select value={allCountry ? ALL_CITIES : city} onChange={(e) => onCity(e.target.value)} aria-label="Şəhər"
            className="h-9 rounded-xl border border-card-border bg-input-bg px-2 text-sm font-semibold text-foreground outline-none focus:border-[var(--brand-from)]">
            <option value={ALL_CITIES}>Bütün şəhərlər</option>
            {AZ_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-2 flex items-center gap-2 h-10 px-3 rounded-xl border border-card-border bg-input-bg focus-within:border-[var(--brand-from)]">
        <svg className="w-4 h-4 shrink-0 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off" aria-label="Obyekt axtar"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          placeholder="Obyekt axtar: ad və ya növ, məs. aptek" className="tx-bare flex-1 min-w-0 h-full bg-transparent border-0 text-sm outline-none" />
        {q && <button type="button" onClick={() => setQ("")} aria-label="Axtarışı təmizlə" className="text-muted hover:text-foreground">✕</button>}
      </div>

      {!ready ? (
        <p className="mt-2 text-xs text-muted">Yuxarıda mağaza tipi seçin və ya obyekt adı yazın — uyğun obyektlər siyahıda və xəritədə görünəcək.</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <p className="mr-auto font-semibold">
              {value.length ? `${value.length} obyekt işarələnib — sorğu yalnız onlara gedəcək`
                : objects.length ? `${where} ${objects.length} obyekt tapıldı — işarələməsəniz, seçdiyiniz tiplərdəki hamısına gedəcək`
                : loading ? "Axtarılır…" : `${where} saytda uyğun obyekt tapılmadı`}
            </p>
            {objects.length > 1 && visiblePicked < objects.length && value.length < MAX_PICKED && (
              <button type="button" onClick={() => onChange([...new Set([...value, ...objects.map((o) => o.key)])].slice(0, MAX_PICKED))} className="font-bold text-[var(--brand-to)] hover:underline">Hamısını işarələ</button>
            )}
            {value.length > 0 && <button type="button" onClick={() => onChange([])} className="font-bold text-muted hover:text-foreground hover:underline">Seçimi təmizlə</button>}
          </div>

          <div className="mt-2 grid grid-cols-[minmax(0,1fr)] @xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
            {/* Solda: siyahı */}
            <div className="max-h-[22rem] @xl:max-h-[32rem] overflow-y-auto rounded-xl border border-card-border">
              {objects.map((o) => (
                <label key={o.key} className={`flex items-start gap-2.5 px-3 py-2.5 border-b border-card-border last:border-b-0 cursor-pointer transition ${on.has(o.key) ? "bg-[var(--brand-from)]/10" : "hover:bg-input-bg"}`}>
                  <input type="checkbox" checked={on.has(o.key)} onChange={() => toggle(o.key)} disabled={!on.has(o.key) && value.length >= MAX_PICKED} className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold truncate">{o.name}</span>
                    <span className="block text-xs text-muted truncate">{(o.areas || []).slice(0, 2).join(" · ")}{(o.areas || []).length > 2 ? ` · +${o.areas.length - 2}` : ""}</span>
                    <span className="block text-xs text-muted truncate">📍 {o.personal ? `${o.city} · şəxsi obyekt` : [o.city, o.address].filter(Boolean).join(", ")}</span>
                  </span>
                </label>
              ))}
              {!objects.length && !loading && <p className="px-3 py-4 text-xs text-muted">{allCountry ? "Saytda uyğun obyekt yoxdur. Başqa söz axtara bilərsiniz." : "Bu şəhərdə uyğun obyekt yoxdur. Başqa şəhər və ya «Bütün şəhərlər» seçə bilərsiniz."}</p>}

              {extra.length > 0 && (
                <>
                  <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted bg-input-bg border-y border-card-border">
                    {canInvite ? `Saytda qeydiyyatı yoxdur — işarələsəniz, SMS ilə xəbər verilir (ən çox ${MAX_PLACES})` : "Saytda qeydiyyatı yoxdur — bildiriş bunlara getmir"}
                  </p>
                  {extra.map((p) => {
                    const sel = invited.has(p.placeId);
                    return (
                      <div key={p.placeId} className={`flex items-start gap-2.5 px-3 py-2.5 border-b border-card-border last:border-b-0 ${sel ? "bg-[var(--brand-from)]/10" : ""}`}>
                        {canInvite
                          ? <input type="checkbox" checked={sel} onChange={() => togglePlace(p)} disabled={!sel && pickedPlaces.length >= MAX_PLACES} aria-label={`${p.name} — xəbər ver`} className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
                          : <span className="mt-0.5 w-4 h-4 shrink-0 rounded border border-dashed border-input-border" aria-hidden />}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold truncate">{p.name}</span>
                          <span className="block text-xs text-muted truncate">{[p.type, p.address].filter(Boolean).join(" · ")}</span>
                        </span>
                        {p.mapsUrl && <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs font-bold text-[var(--brand-to)] hover:underline">Xəritədə ↗</a>}
                      </div>
                    );
                  })}
                  {canInvite && <p className="px-3 pt-1.5 text-[11px] text-muted">Mağazanın nömrəsi sizə göstərilmir. Xəbər yoxlamadan sonra göndərilir; mağaza cavab verməyə də bilər.</p>}
                  <p className="px-3 py-1.5 text-[10px] text-muted">Powered by Google</p>
                </>
              )}
            </div>

            {/* Sağda: xəritə — bənövşəyi: işarələnmiş, boz: saytdakı, narıncı: saytda olmayan */}
            <div className="h-80 @xl:h-[32rem]">
              <ObjectPickMap points={points} picked={mapPicked} onToggle={mapToggle} />
            </div>
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
            <span><i className="inline-block w-2.5 h-2.5 rounded-full align-middle bg-[#7c3aed]" /> işarələnib</span>
            <span><i className="inline-block w-2.5 h-2.5 rounded-full align-middle bg-[#64748b]" /> saytdakı obyekt</span>
            {extra.length > 0 && <span><i className="inline-block w-2.5 h-2.5 rounded-full align-middle bg-[#f59e0b]" /> saytda qeydiyyatı yoxdur</span>}
          </p>
        </>
      )}
    </div>
  );
}
