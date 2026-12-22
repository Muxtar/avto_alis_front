"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
/** Saytda olmayan (Google) yerlərdən bir sorğuda ən çox neçəsinə xəbər verilə bilər. */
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

/** Xəritədəki ilə eyni nişan: saytdakı yer — sayt loqosu, Google-dan gələn yer — «G». */
function Mark({ google }: { google?: boolean }) {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white align-middle text-[10px] font-bold leading-none"
      style={{ borderColor: google ? PIN_COLORS.google : PIN_COLORS.site, color: PIN_COLORS.google }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {google ? "G" : <img src="/tradixai-icon.svg" alt="" className="h-3 w-3 rounded-full" />}
    </span>
  );
}

/**
 * Yer seçimi. Kompüterdə solda nəticələr (və ya `children` — sorğu forması), sağda həmişə görünən xəritə;
 * telefonda «Xəritə / Siyahı» keçidi. Xəritədə nöqtəyə toxunanda yerin kartı açılır, seçim kartdan və ya siyahıdan edilir.
 * Seçilənlərə sorğu gedir: saytdakılara birbaşa, saytda olmayanlara (Google) admin yoxlamasından sonra SMS ilə.
 */
export default function TenderObjectPicker({ kind, catKey, term, city, allCountry, near, token, value, onChange, places: pickedPlaces, onPlaces, invite, onCompose, children }: {
  kind: "BUY" | "SELL"; catKey: string;
  /** Axtarış sözü (məs. «aptek») — yuxarıdakı axtarış sətrindən gəlir. */
  term: string; city: string;
  /** «Bütün şəhərlər» seçilib. */
  allCountry: boolean;
  /** «Mənə yaxın» rejimi — yalnız bu radiusdakı yerlər. */
  near: NearMe | null; token: string | null;
  value: string[]; onChange: (keys: string[]) => void;
  places: PickedPlace[]; onPlaces: (p: PickedPlace[]) => void;
  /** Saytda olmayan yerləri seçmək olar (satışda yox). */
  invite: boolean;
  /** «Sorğu yaz» basılanda: seçilmiş sayt yerlərinin sahələri ötürülür (sorğunun kateqoriyasını tapmaq üçün). */
  onCompose: (areas: string[]) => void;
  /** Verilibsə, siyahının yerində göstərilir (sorğu forması və ya «göndərildi» ekranı). */
  children?: ReactNode;
}) {
  const [view, setView] = useState<"map" | "list">("map");
  const [active, setActive] = useState<string | null>(null);
  const [objects, setObjects] = useState<SiteObject[]>([]);
  const [places, setPlaces] = useState<GooglePlace[]>([]);
  const [loading, setLoading] = useState(false);
  const cats: string[] = useMemo(() => { try { return JSON.parse(catKey); } catch { return []; } }, [catKey]);
  const ready = cats.length > 0 || term.length >= 2;
  const nearKey = near ? `${near.latitude.toFixed(3)},${near.longitude.toFixed(3)}` : "";

  // Saytdakı yerlər («mənə yaxın» rejimində bütün ölkədən gətirilir, radius brauzerdə tətbiq olunur).
  useEffect(() => {
    const ctl = new AbortController();
    const id = setTimeout(() => {
      setActive(null);
      if (!ready) { setObjects([]); return; }
      setLoading(true);
      const u = `${API}/tenders/objects?kind=${kind}&categories=${encodeURIComponent(catKey)}&city=${encodeURIComponent(allCountry || nearKey ? "" : city)}&q=${encodeURIComponent(term)}`;
      fetch(u, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((x) => x.json()).then((r) => { setObjects(Array.isArray(r?.objects) ? r.objects : []); setLoading(false); })
        .catch((e) => { if (e?.name !== "AbortError") setLoading(false); });
    }, 350);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [ready, kind, catKey, city, allCountry, nearKey, term, token]);

  // Saytda olmayan yerlər (Google). Hər sorğu pulludur — yalnız yazı dayandıqdan sonra bir dəfə soruşulur.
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

  const dist = (lat: number | null, lng: number | null) => (near && lat != null && lng != null ? km(near, { latitude: lat, longitude: lng }) : null);
  // Görünən nəticələr: «mənə yaxın» rejimində yalnız radiusdakılar (koordinatı olmayan yer düşmür).
  const site = useMemo(() => {
    if (!near) return objects;
    return objects
      .filter((o) => o.latitude != null && o.longitude != null && km(near, { latitude: o.latitude, longitude: o.longitude }) <= near.radiusKm)
      .sort((a, b) => km(near, { latitude: a.latitude!, longitude: a.longitude! }) - km(near, { latitude: b.latitude!, longitude: b.longitude! }));
  }, [objects, near]);
  const extra = useMemo(() => {
    const names = new Set(site.map((o) => fold(o.name)));   // saytda artıq olan yer təkrar görünməsin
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
  const compose = () => onCompose([...new Set(objects.filter((o) => on.has(o.key)).flatMap((o) => o.areas || []))]);

  const points: MapPoint[] = useMemo(() => [
    ...site.filter((o) => o.latitude != null && o.longitude != null).map((o) => ({ key: o.key, name: o.name, latitude: o.latitude!, longitude: o.longitude! })),
    ...extra.filter((p) => p.latitude != null && p.longitude != null).map((p) => ({ key: `g:${p.placeId}`, name: p.name, latitude: p.latitude!, longitude: p.longitude!, google: true })),
  ], [site, extra]);
  const mapPicked = useMemo(() => [...value, ...pickedPlaces.map((p) => `g:${p.placeId}`)], [value, pickedPlaces]);

  const total = site.length + extra.length;
  const pickedCount = value.length + pickedPlaces.length;
  const allOn = total > 0 && site.every((o) => on.has(o.key)) && (!invite || extra.every((p) => invited.has(p.placeId)));
  const where = near ? `${near.radiusKm} km radiusda` : allCountry ? "bütün ölkədə" : `${city} şəhərində`;
  const form = children != null;

  // Xəritədə toxunulan yerin kartı
  const aSite = active && !active.startsWith("g:") ? site.find((o) => o.key === active) : undefined;
  const aPlace = active?.startsWith("g:") ? extra.find((p) => p.placeId === active.slice(2)) : undefined;
  const card = aSite ? {
    google: false, name: aSite.name, sub: aSite.personal ? `${aSite.city} · şəxsi yer` : [aSite.city, aSite.address].filter(Boolean).join(", "),
    km: dist(aSite.latitude, aSite.longitude), note: "Saytda var — sorğu birbaşa gedir", sel: on.has(aSite.key), can: on.has(aSite.key) || value.length < MAX_PICKED,
    flip: () => toggle(aSite.key), url: null as string | null,
  } : aPlace ? {
    google: true, name: aPlace.name, sub: [aPlace.type, aPlace.address].filter(Boolean).join(" · "),
    km: dist(aPlace.latitude, aPlace.longitude), note: invite ? "Saytda yoxdur — yoxlamadan sonra SMS ilə xəbər verilir" : "Saytda yoxdur",
    sel: invited.has(aPlace.placeId), can: invite && (invited.has(aPlace.placeId) || pickedPlaces.length < MAX_PLACES),
    flip: () => togglePlace(aPlace), url: aPlace.mapsUrl,
  } : null;

  const TAB = (v: "map" | "list", label: string) => (
    <button type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
      className={`h-10 text-sm font-bold transition ${view === v ? "bg-card text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{label}</button>
  );
  const ROW = "flex items-start gap-3 px-3 py-3 border-b border-card-border last:border-b-0 transition";

  return (
    <div className={!form && ready && total > 0 ? "pb-20 lg:pb-0" : ""}>
      {/* Telefonda: Xəritə / Siyahı (kompüterdə ikisi də görünür) */}
      {!form && (
        <div className="tx-seg mb-2 grid grid-cols-2 gap-1 p-1 bg-input-bg border border-card-border lg:hidden" role="tablist" aria-label="Görünüş">
          {TAB("map", "Xəritə")}{TAB("list", `Siyahı${ready && total ? ` · ${total}` : ""}`)}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4 items-start">
        {/* SOL: nəticələr və ya forma */}
        <div className={form ? "" : view === "list" ? "" : "hidden lg:block"}>
          {form ? children : !ready ? (
            <ol className="rounded-2xl border border-card-border bg-card p-4 space-y-3 text-sm">
              {["Nə axtardığınızı yazın — məsələn «aptek»", "Xəritədə və ya siyahıda uyğun yerləri seçin", "Sorğunuzu yazın — cavablar sizə gəlsin"].map((t, i) => (
                <li key={t} className="flex items-center gap-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--brand-from)]/10 text-sm font-bold text-[var(--brand-to)]">{i + 1}</span>{t}
                </li>
              ))}
            </ol>
          ) : (
            <div className="rounded-2xl border border-card-border bg-card overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2.5 border-b border-card-border">
                <p className="min-w-0 flex-1 text-sm font-bold">{loading && !total ? "Axtarılır…" : `${total} yer tapıldı`} <span className="font-normal text-muted">· {where}</span></p>
                {total > 0 && <button type="button" onClick={allOn ? clear : pickAll} className="shrink-0 text-sm font-bold text-[var(--brand-to)] hover:underline">{allOn ? "Seçimi sil" : "Hamısını seç"}</button>}
              </div>
              <div className="max-h-[60vh] lg:max-h-[calc(100vh-22rem)] overflow-y-auto">
                {site.map((o) => {
                  const d = dist(o.latitude, o.longitude);
                  return (
                    <label key={o.key} onMouseEnter={() => setActive(o.key)} className={`${ROW} cursor-pointer ${on.has(o.key) ? "bg-[var(--brand-from)]/10" : "hover:bg-input-bg"}`}>
                      <input type="checkbox" checked={on.has(o.key)} onChange={() => toggle(o.key)} disabled={!on.has(o.key) && value.length >= MAX_PICKED} className="mt-1 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-bold"><Mark /><span className="truncate">{o.name}</span></span>
                        <span className="block text-sm text-muted truncate">{o.personal ? `${o.city} · şəxsi yer` : [o.city, o.address].filter(Boolean).join(", ")}{d != null ? ` · ${d.toFixed(1)} km` : ""}</span>
                      </span>
                    </label>
                  );
                })}
                {extra.map((p) => {
                  const sel = invited.has(p.placeId), d = dist(p.latitude, p.longitude);
                  return (
                    <label key={p.placeId} onMouseEnter={() => setActive(`g:${p.placeId}`)} className={`${ROW} ${invite ? "cursor-pointer" : ""} ${sel ? "bg-[var(--brand-from)]/10" : "hover:bg-input-bg"}`}>
                      <input type="checkbox" checked={sel} onChange={() => togglePlace(p)} disabled={!invite || (!sel && pickedPlaces.length >= MAX_PLACES)} aria-label={p.name} className="mt-1 w-4 h-4 shrink-0 accent-[var(--brand-from)]" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold"><Mark google /><span className="truncate">{p.name}</span></span>
                        <span className="block text-sm text-muted truncate">{[p.type, p.address].filter(Boolean).join(" · ")}{d != null ? ` · ${d.toFixed(1)} km` : ""}</span>
                      </span>
                    </label>
                  );
                })}
                {!total && !loading && (
                  <div className="px-4 py-8 text-center">
                    <p className="text-sm text-muted">Uyğun yer tapılmadı. Başqa söz və ya başqa şəhər yoxlayın.</p>
                    <button type="button" onClick={compose} className="mt-3 text-sm font-bold text-[var(--brand-to)] hover:underline">Yenə də sorğu yaz →</button>
                  </div>
                )}
              </div>
              {total > 0 && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 border-t border-card-border text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><Mark /> saytda var</span>
                  <span className="inline-flex items-center gap-1" title={`Saytda olmayan yerlərə sorğu birbaşa getmir: yoxlamadan sonra SMS ilə xəbər verilir (ən çox ${MAX_PLACES}). Nömrələri göstərilmir.`}><Mark google /> saytda yoxdur · SMS ilə ⓘ</span>
                  {extra.length > 0 && <span className="ml-auto">Powered by Google</span>}
                </p>
              )}
            </div>
          )}
        </div>

        {/* SAĞ: xəritə — kompüterdə həmişə görünür və səhifə sürüşəndə yerində qalır */}
        <div className={`lg:sticky lg:top-32 ${form ? "hidden lg:block" : view === "map" ? "" : "hidden lg:block"}`}>
          <div className="relative h-[calc(100vh-17rem)] min-h-[20rem] lg:h-[calc(100vh-13rem)]">
            <ObjectPickMap points={ready ? points : []} picked={mapPicked} onOpen={setActive} active={active} me={near} radiusKm={near?.radiusKm} />
            {!ready && (
              <p className="pointer-events-none absolute inset-x-3 top-3 z-[500] mx-auto w-fit max-w-full rounded-xl bg-card/95 px-3 py-2 text-center text-sm font-semibold shadow-lg">Axtarın — yerlər xəritədə görünəcək</p>
            )}
            {card && !form && (
              <div className="absolute inset-x-3 bottom-3 z-[500] mx-auto max-w-md rounded-2xl border border-card-border bg-card p-3 shadow-xl">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5"><Mark google={card.google} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold truncate">{card.name}</p>
                    {card.sub && <p className="text-sm text-muted truncate">{card.sub}{card.km != null ? ` · ${card.km.toFixed(1)} km` : ""}</p>}
                    <p className="mt-0.5 text-xs text-muted">{card.note}</p>
                  </div>
                  <button type="button" onClick={() => setActive(null)} aria-label="Bağla" className="shrink-0 h-7 w-7 rounded-full text-muted hover:bg-input-bg">✕</button>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <button type="button" onClick={card.flip} disabled={!card.can}
                    className={`h-10 flex-1 rounded-xl text-sm font-bold transition disabled:opacity-50 ${card.sel ? "border border-card-border hover:border-[var(--brand-from)]" : "text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110"}`}>
                    {card.sel ? "Seçimdən çıxar" : !card.can && card.google && invite ? `Ən çox ${MAX_PLACES} belə yer` : "Seç"}
                  </button>
                  {card.url && <a href={card.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-sm font-bold text-[var(--brand-to)] hover:underline">Google-da bax ↗</a>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Seçim zolağı — ekranın aşağısında */}
      {!form && ready && total > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[900] flex justify-center px-3">
          <div className="pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-2xl border border-card-border bg-card px-4 py-2.5 shadow-2xl">
            <p className="min-w-0 flex-1 text-sm font-bold">{pickedCount ? `${pickedCount} yer seçildi` : "Yer seçin"}</p>
            {!pickedCount && <button type="button" onClick={pickAll} className="shrink-0 h-10 px-3 text-sm font-bold text-[var(--brand-to)] hover:underline">Hamısını seç</button>}
            <button type="button" onClick={compose} disabled={!pickedCount}
              className="shrink-0 h-10 px-5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)] hover:brightness-110 disabled:opacity-40 transition">Sorğu yaz →</button>
          </div>
        </div>
      )}
    </div>
  );
}
