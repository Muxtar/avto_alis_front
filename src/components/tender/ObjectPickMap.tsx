"use client";
import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Tooltip, Circle, useMap, AttributionControl } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { PIN_COLORS } from "./mapColors";

/** `google` — saytda qeydiyyatı olmayan obyekt. */
export interface MapPoint { key: string; name: string; latitude: number; longitude: number; google?: boolean; }

// Saytdakı obyekt — yaşıl çərçivədə sayt nişanı (iri); saytda olmayan — narıncı çərçivədə «G» (Google).
// İşarələnəndə nişan qalır, çərçivə bənövşəyi olur və küncdə ✓ çıxır.
const pin = (kind: "site" | "google", picked: boolean) => {
  const size = kind === "site" ? 36 : 28;
  const ring = picked ? PIN_COLORS.picked : PIN_COLORS[kind];
  const inner = kind === "site"
    ? `<img src="/tradixai-icon.svg" alt="" style="width:${size - 12}px;height:${size - 12}px;border-radius:50%"/>`
    : `<span style="font:700 ${size / 2}px/1 Arial,sans-serif;color:${PIN_COLORS.google}">G</span>`;
  const tick = picked ? `<span style="position:absolute;right:-6px;top:-6px;width:16px;height:16px;border-radius:50%;background:${PIN_COLORS.picked};border:2px solid #fff;color:#fff;font:700 10px/12px Arial,sans-serif;text-align:center">✓</span>` : "";
  return L.divIcon({
    className: "",
    html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:50%;border:3px solid ${ring};box-shadow:0 2px 8px rgba(0,0,0,.45);background:#fff;display:flex;align-items:center;justify-content:center">${inner}${tick}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
};
const browser = typeof window !== "undefined";
const ICON = browser ? { site: pin("site", false), google: pin("google", false), sitePicked: pin("site", true), googlePicked: pin("google", true) } : null;
const ME = browser ? L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25);background:${PIN_COLORS.me}"></div>`,
  iconSize: [18, 18], iconAnchor: [9, 9],
}) : undefined;

function Fit({ points, me }: { points: MapPoint[]; me?: { latitude: number; longitude: number } | null }) {
  const map = useMap();
  const sig = points.map((p) => p.key).join(",") + (me ? `|${me.latitude.toFixed(3)},${me.longitude.toFixed(3)}` : "");
  useEffect(() => {
    const all: [number, number][] = points.map((p) => [p.latitude, p.longitude]);
    if (me) all.push([me.latitude, me.longitude]);
    if (!all.length) { map.setView([40.3, 47.7], 7); return; }
    if (all.length === 1) { map.setView(all[0], 14); return; }
    map.fitBounds(L.latLngBounds(all), { padding: [40, 40], maxZoom: 15 });
    // yalnız nöqtələrin tərkibi dəyişəndə yenidən mərkəzləşdir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, map]);
  return null;
}

/** Qab ölçüsü dəyişəndə (telefonda Xəritə/Siyahı keçidi, forma açılanda) xəritə özünü yenidən ölçür. */
function Resize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/** Yerlərin xəritəsi: nöqtəyə toxunanda həmin yerin kartı açılır (seçim kartdakı düymə ilədir). */
export default function ObjectPickMap({ points, picked, onOpen, active, me, radiusKm }: {
  points: MapPoint[]; picked: string[]; onOpen: (key: string) => void; active?: string | null;
  /** «Mənə yaxın» rejimində istifadəçinin yeri və axtarış radiusu. */
  me?: { latitude: number; longitude: number } | null; radiusKm?: number;
}) {
  const on = useMemo(() => new Set(picked), [picked]);
  return (
    <div className="isolate h-full w-full overflow-hidden rounded-2xl">
      <MapContainer center={[40.4093, 49.8671]} zoom={11} style={{ height: "100%", width: "100%" }} attributionControl={false}>
        <AttributionControl prefix={false} />
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit points={points} me={me} />
        <Resize />
        {me && radiusKm ? <Circle center={[me.latitude, me.longitude]} radius={radiusKm * 1000} pathOptions={{ color: PIN_COLORS.me, weight: 1, fillOpacity: 0.05 }} /> : null}
        {me && <Marker position={[me.latitude, me.longitude]} icon={ME} interactive={false} />}
        {points.map((p) => (
          <Marker key={p.key} position={[p.latitude, p.longitude]} zIndexOffset={p.key === active ? 2000 : on.has(p.key) ? 1000 : p.google ? 0 : 500}
            icon={p.google ? (on.has(p.key) ? ICON?.googlePicked : ICON?.google) : (on.has(p.key) ? ICON?.sitePicked : ICON?.site)} eventHandlers={{ click: () => onOpen(p.key) }}>
            <Tooltip direction="top" offset={[0, -14]}>{p.name}</Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
