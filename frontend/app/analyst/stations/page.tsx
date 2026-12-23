"use client";
import dynamic from "next/dynamic";
import { useCallback, useMemo } from "react";
import { colorOf, fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";

const StationMap = dynamic(() => import("@/components/StationMap"), { ssr: false });
type Row = { station: number; aqi: number | null; category: number | null; lead: string | null; anomalies: number } & Record<string, number | null | string>;

export default function StationReadings() {
  const { meta, station, setStation, date, setDate, city } = useSora();
  const { data, error } = useApi<{ date: string; rows: Row[] }>(`/api/overview${date ? `?date=${date}` : ""}`);
  const points = useMemo(() => (data?.rows ?? []).map((r) => {
    const s = meta.stations.find((x) => x.id === r.station)!;
    return { id: s.id, lat: s.lat, lon: s.lon, color: colorOf(r.category), text: `${s.name}, ${s.city}: ${r.aqi == null ? "no rating" : `index ${r.aqi}`}` };
  }), [data, meta]);
  const select = useCallback((id: number) => setStation(id), [setStation]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Loading stations…</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Readings, {longDate(data.date)}</h1>
          <p className="text-sm text-muted">24-hour means; CO and O₃ are the daily 8-hour maximum. A dash means fewer than 16 valid hours.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">Day<input type="date" className="field" min={meta.first} max={meta.last} value={data.date} onChange={(e) => setDate(e.target.value || null)} /></label>
      </div>
      <div className="surface overflow-x-auto">
        <table className="data">
          <thead><tr><th>Station</th><th>City</th><th>Index</th><th>Set by</th>{meta.pollutants.map((p) => <th key={p.key}>{p.label}<span className="block text-[10px] font-normal">{p.unit}</span></th>)}<th>Anomalies</th></tr></thead>
          <tbody>
            {data.rows.filter((r) => city === "All" || meta.stations.find((x) => x.id === r.station)!.city === city).map((r) => {
              const s = meta.stations.find((x) => x.id === r.station)!;
              return (
                <tr key={r.station} className={`cursor-pointer hover:bg-haze ${r.station === station ? "bg-teal/10" : ""}`} onClick={() => setStation(r.station)}>
                  <td><button className="font-semibold">{s.name}</button></td><td>{s.city}</td>
                  <td><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: colorOf(r.category) }} />{fmt(r.aqi, 0)}{r.category != null && ` ${meta.categories[r.category]}`}</td>
                  <td>{meta.pollutants.find((p) => p.key === r.lead)?.label ?? "–"}</td>
                  {meta.pollutants.map((p) => <td key={p.key}>{fmt(r[p.key] as number | null)}</td>)}
                  <td>{r.anomalies || ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <StationMap points={points} selected={station} onSelect={select} />
    </div>
  );
}
