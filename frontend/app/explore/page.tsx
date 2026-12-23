"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { colorOf, fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import type { Column } from "@/components/CityScene";

const CityScene = dynamic(() => import("@/components/CityScene"), { ssr: false });
type Field = { dates: string[]; values: Record<string, (number | null)[]>; categories: Record<string, (number | null)[]> };

export default function Explore() {
  const { meta, station, setStation, date, setDate } = useSora();
  const place = meta.stations.find((s) => s.id === station)!;
  const [key, setKey] = useState("pm25");
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState<number | null>(null);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data } = useApi<Field>(`/api/field?city=${place.city}&pollutant=${key}`);
  const count = data?.dates.length ?? 0;
  const chosen = date && data ? data.dates.indexOf(date) : -1;
  const at = index ?? (chosen >= 0 ? chosen : count - 1);

  // A day chosen elsewhere (calendar, alerts) takes over from the slider.
  useEffect(() => { setPlaying(false); setIndex(null); }, [date]);

  useEffect(() => {
    if (!playing || !count) return;
    const timer = setInterval(() => setIndex((i) => ((i ?? at) + 1) % count), 250);
    return () => clearInterval(timer);
  }, [playing, count, at]);
  const pause = () => { setPlaying(false); if (index != null && data) setDate(data.dates[index]); };

  if (!data) return <p className="text-muted">Building the scene…</p>;

  // Lay stations out by their real relative positions (local kilometre projection).
  const local = meta.stations.filter((s) => s.city === place.city);
  const mid = { lat: local.reduce((a, s) => a + s.lat, 0) / local.length, lon: local.reduce((a, s) => a + s.lon, 0) / local.length };
  const km = local.map((s) => ({ s, x: (s.lon - mid.lon) * 111.32 * Math.cos((mid.lat * Math.PI) / 180), z: -(s.lat - mid.lat) * 110.57 }));
  const extent = Math.max(1, ...km.map((p) => Math.hypot(p.x, p.z)));
  const scale = 5 / extent;
  const step = extent > 8 ? 5 : extent > 3 ? 2 : 1;
  const rings = Array.from({ length: Math.ceil(extent / step) }, (_, i) => ({ km: (i + 1) * step, radius: (i + 1) * step * scale }));
  const columns: Column[] = km.map(({ s, x, z }) => ({ station: s, x: x * scale, z: z * scale, value: data.values[s.id]?.[at] ?? null, category: data.categories[s.id]?.[at] ?? null }));
  const dotsPerUnit = key === "co" ? 100 : 1;
  const current = columns.find((c) => c.station.id === station)!;

  return (
    <div>
      <h1 className="text-2xl font-extrabold tracking-tight">{place.city}, {longDate(data.dates[at])}</h1>
      <p className="mt-1 text-muted">Each column is a monitoring station, placed by its position relative to the others. One dot is {key === "co" ? "0.01 mg/m³" : `1 ${spec.unit}`} of {spec.name.toLowerCase()}.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Pollutant">
        {meta.pollutants.map((p) => (
          <button key={p.key} aria-pressed={p.key === key} onClick={() => setKey(p.key)} className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${p.key === key ? "border-teal bg-teal text-white" : "border-line bg-white text-muted hover:text-ink"}`}>{p.label}</button>
        ))}
      </div>
      <div className="relative mt-4 h-[max(22rem,calc(100dvh-22rem))] overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-white to-[#e2ebee]">
        <CityScene columns={columns} dotsPerUnit={dotsPerUnit} unit={spec.unit} rings={rings} selected={station} onSelect={setStation} />
        <aside className="glass absolute left-3 right-3 top-3 rounded-2xl p-4 text-sm sm:right-auto sm:w-64">
          <p className="font-bold">{current.station.name}</p>
          <p className="num text-2xl font-extrabold">{fmt(current.value)} <span className="text-sm font-normal text-muted">{spec.unit} {spec.label}</span></p>
          <p className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: colorOf(current.category) }} />{current.category == null ? "No reading this day" : meta.categories[current.category]}</p>
          {spec.who && <p className="text-xs text-muted">WHO guideline: {spec.who} {spec.unit}</p>}
          <Link onClick={() => setDate(data.dates[at])} className="mt-2 inline-block font-semibold text-teal underline" href={`/analyst/anomalies?pollutant=${key}`}>Inspect the hourly readings</Link>
        </aside>
      </div>
      <p className="mt-2 text-xs text-muted">Drag to rotate, scroll to zoom, right-drag to move. Select a column to inspect it. The space between stations is left empty because nothing was measured there.</p>
      <div className="surface mt-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded-lg bg-ink px-4 py-1.5 text-sm font-bold text-white" onClick={() => (playing ? pause() : (setIndex(at === count - 1 ? 0 : at), setPlaying(true)))}>{playing ? "Pause" : "Play days"}</button>
          <input aria-label="Day" type="date" className="field" min={meta.first} max={meta.last} value={data.dates[at]} onChange={(e) => { const i = data.dates.indexOf(e.target.value); if (i >= 0) { setPlaying(false); setIndex(i); setDate(e.target.value); } }} />
          <span className="text-sm text-muted">{spec.label} at {current.station.name} across the whole record</span>
        </div>
        <svg viewBox={`0 0 ${count} 10`} preserveAspectRatio="none" className="mt-3 h-6 w-full" aria-hidden>
          {data.categories[station].map((c, i) => <rect key={i} x={i} width={1.05} height={10} fill={colorOf(c)} />)}
        </svg>
        <input aria-label="Move through time" type="range" className="w-full accent-teal" min={0} max={count - 1} value={at}
          onChange={(e) => { setPlaying(false); setIndex(Number(e.target.value)); }} onPointerUp={() => index != null && setDate(data.dates[index])} onKeyUp={() => index != null && setDate(data.dates[index])} />
        <div className="flex justify-between text-xs text-muted"><span>{longDate(meta.first)}</span><span>{longDate(meta.last)}</span></div>
      </div>
    </div>
  );
}
