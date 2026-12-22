"use client";
import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Tooltip, useMap, AttributionControl } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/** `google` — saytda qeydiyyatı olmayan obyekt (narıncı nöqtə). */
export interface MapPoint { key: string; name: string; latitude: number; longitude: number; google?: boolean; }

const pin = (on: boolean, google = false) => L.divIcon({
  className: "",
  html: `<div style="width:26px;height:26px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);background:${on ? "#7c3aed" : google ? "#f59e0b" : "#64748b"};display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;line-height:1">${on ? "✓" : ""}</div>`,
  iconSize: [26, 26], iconAnchor: [13, 13],
});
const ON = typeof window !== "undefined" ? pin(true) : undefined;
const OFF = typeof window !== "undefined" ? pin(false) : undefined;
const G_OFF = typeof window !== "undefined" ? pin(false, true) : undefined;

function Fit({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const sig = points.map((p) => p.key).join(",");
  useEffect(() => {
    if (!points.length) { map.setView([40.3, 47.7], 7); return; }
    if (points.length === 1) { map.setView([points[0].latitude, points[0].longitude], 14); return; }
    map.fitBounds(L.latLngBounds(points.map((p) => [p.latitude, p.longitude] as [number, number])), { padding: [30, 30], maxZoom: 15 });
    // yalnız nöqtələrin tərkibi dəyişəndə yenidən mərkəzləşdir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, map]);
  return null;
}

/** Saytdakı obyektlərin xəritəsi: nöqtəyə toxunanda obyekt işarələnir / işarəsi götürülür. */
export default function ObjectPickMap({ points, picked, onToggle }: { points: MapPoint[]; picked: string[]; onToggle: (key: string) => void }) {
  const on = useMemo(() => new Set(picked), [picked]);
  return (
    <div className="isolate h-full w-full overflow-hidden rounded-xl">
      <MapContainer center={[40.4093, 49.8671]} zoom={11} style={{ height: "100%", width: "100%" }} attributionControl={false}>
        <AttributionControl prefix={false} />
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit points={points} />
        {points.map((p) => (
          <Marker key={p.key} position={[p.latitude, p.longitude]} icon={on.has(p.key) ? ON : p.google ? G_OFF : OFF} eventHandlers={{ click: () => onToggle(p.key) }}>
            <Tooltip direction="top" offset={[0, -12]}>{p.name}{p.google ? " · saytda yoxdur" : ""}</Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
