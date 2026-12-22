"use client";
import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Tooltip, Circle, useMap, AttributionControl } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { PIN_COLORS } from "./mapColors";

/** `google` — saytda qeydiyyatı olmayan obyekt. */
export interface MapPoint { key: string; name: string; latitude: number; longitude: number; google?: boolean; }

// Rənglər: yaşıl ulduz — saytda qeydiyyatlı obyekt · narıncı — saytda olmayan (Google) · bənövşəyi ✓ — işarələnib.
const pin = (kind: "site" | "google" | "picked") => {
  const size = kind === "google" ? 24 : 32;
  const mark = kind === "picked" ? "✓" : kind === "site" ? "★" : "";
  return L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45);background:${PIN_COLORS[kind]};display:flex;align-items:center;justify-content:center;color:#fff;font-size:${size / 2}px;font-weight:700;line-height:1">${mark}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
};
const browser = typeof window !== "undefined";
const ICON = { site: browser ? pin("site") : undefined, google: browser ? pin("google") : undefined, picked: browser ? pin("picked") : undefined };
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

/** Obyektlərin xəritəsi: nöqtəyə toxunanda obyekt işarələnir / işarəsi götürülür. */
export default function ObjectPickMap({ points, picked, onToggle, me, radiusKm }: {
  points: MapPoint[]; picked: string[]; onToggle: (key: string) => void;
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
        {me && radiusKm ? <Circle center={[me.latitude, me.longitude]} radius={radiusKm * 1000} pathOptions={{ color: PIN_COLORS.me, weight: 1, fillOpacity: 0.05 }} /> : null}
        {me && <Marker position={[me.latitude, me.longitude]} icon={ME} interactive={false} />}
        {points.map((p) => (
          <Marker key={p.key} position={[p.latitude, p.longitude]} zIndexOffset={on.has(p.key) ? 1000 : p.google ? 0 : 500}
            icon={on.has(p.key) ? ICON.picked : p.google ? ICON.google : ICON.site} eventHandlers={{ click: () => onToggle(p.key) }}>
            <Tooltip direction="top" offset={[0, -14]}>{p.name}{p.google ? " · saytda yoxdur" : " · saytda qeydiyyatlı"}</Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
