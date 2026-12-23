"use client";
import L from "leaflet";
import { useEffect, useRef } from "react";

export type Point = { id: number; lat: number; lon: number; color: string; text: string };

export default function StationMap({ points, selected, onSelect }: { points: Point[]; selected: number; onSelect: (id: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    map.current = L.map(box.current!, { scrollWheelZoom: false }).setView([21, 80], 4);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 17 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); };
  }, []);
  useEffect(() => {
    layer.current?.clearLayers();
    points.forEach((p) => {
      L.circleMarker([p.lat, p.lon], { radius: p.id === selected ? 11 : 8, color: p.id === selected ? "#10232b" : "#fff", weight: 2, fillColor: p.color, fillOpacity: 1 })
        .bindTooltip(p.text).on("click", () => onSelect(p.id)).addTo(layer.current!);
    });
  }, [points, selected, onSelect]);
  const chosen = points.find((p) => p.id === selected);
  return (
    <div>
      <div ref={box} className="h-96 w-full" />
      <div className="mt-2 flex gap-4 text-xs font-semibold text-teal">
        <button className="underline" onClick={() => chosen && map.current?.flyTo([chosen.lat, chosen.lon], 11)}>Zoom to the selected city</button>
        <button className="underline" onClick={() => map.current?.flyTo([21, 80], 4)}>Show all cities</button>
      </div>
    </div>
  );
}
