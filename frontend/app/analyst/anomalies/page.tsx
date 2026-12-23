"use client";
import { useEffect, useState } from "react";
import { fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { ChartFrame, Lines } from "@/components/charts";
import { PollutantSelect } from "@/components/controls";

type Found = { station_id: number; date: string; pollutant: string; value: number; typical: number; z: number; scope: string; peers: number };
type Detail = {
  date: string; value: number | null; validHours: number; hours: Record<string, number | string | null>[];
  peers: { station: number; value: number | null }[]; weather: { key: string; value: number | null; typical: number | null }[];
};
const WEATHER: Record<string, string> = { temp: "Temperature °C", rh: "Humidity %", wind: "Wind m/s", rain: "Rain mm" };

export default function Anomalies() {
  const { meta, station, date, setDate } = useSora();
  const [key, setKey] = useState("pm25");
  const [all, setAll] = useState(false);
  useEffect(() => { const q = new URLSearchParams(window.location.search).get("pollutant"); if (q) setKey(q); }, []);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data: list } = useApi<{ method: string; total: number; rows: Found[] }>(`/api/anomalies?pollutant=${key}${all ? "" : `&station=${station}`}`);
  const day = date ?? list?.rows.find((r) => r.station_id === station)?.date ?? meta.last;
  const { data: detail, error } = useApi<Detail>(`/api/investigate?station=${station}&date=${day}&pollutant=${key}`);
  const { setStation } = useSora();
  const name = (id: number) => meta.stations.find((s) => s.id === id)!.name;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-extrabold tracking-tight">Anomalies and investigation</h1>
      <div className="flex flex-wrap items-center gap-4">
        <PollutantSelect value={key} onChange={(v) => setKey(v)} />
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />All stations</label>
        <label className="flex items-center gap-2 text-sm font-semibold">Investigate day<input type="date" className="field" min={meta.first} max={meta.last} value={day} onChange={(e) => setDate(e.target.value || null)} /></label>
      </div>
      {list && <p className="max-w-[90ch] text-xs text-muted">{list.method}{key === "nh3" && " Ammonia is not screened: it has no WHO guideline."}</p>}
      <div className="grid gap-5 lg:grid-cols-[24rem_1fr]">
        <section className="surface max-h-[46rem] overflow-y-auto">
          <p className="border-b border-line p-3 text-sm font-bold">{list ? `${list.total} flagged days${list.total > list.rows.length ? `, newest ${list.rows.length} shown` : ""}` : "Loading…"}</p>
          {list?.rows.length === 0 && <p className="p-3 text-sm text-muted">No day met the rule. Check another pollutant, or investigate any date above.</p>}
          <ul>{list?.rows.map((r) => (
            <li key={`${r.station_id}-${r.date}`}>
              <button onClick={() => { setStation(r.station_id); setDate(r.date); }} className={`w-full border-b border-line p-3 text-left text-sm hover:bg-haze ${r.station_id === station && r.date === day ? "bg-teal/10" : ""}`}>
                <span className="flex justify-between font-semibold"><span>{longDate(r.date)}</span><span className="num">z {r.z.toFixed(1)}</span></span>
                <span className="block text-muted">{name(r.station_id)}: {fmt(r.value)} against a typical {fmt(r.typical)} {spec.unit}; {r.scope}</span>
              </button>
            </li>
          ))}</ul>
        </section>
        <section className="min-w-0 space-y-3">
          {error && <p role="alert">{error}</p>}
          {detail && (
            <>
              <h2 className="text-xl font-extrabold">{name(station)}, {longDate(detail.date)}</h2>
              <p className="text-sm">{detail.value == null ? `Only ${detail.validHours} valid hours, so there is no daily ${spec.label} value.` : `Daily ${spec.label}: ${fmt(detail.value)} ${spec.unit} from ${detail.validHours} valid hours.`}</p>
              <ChartFrame title={`Hourly ${spec.label}`} note={`${spec.unit}, as recorded`} rows={detail.hours} columns={[["ts", "Hour"], [key, spec.unit], ["qc", "QC flag"]]}>
                <Lines data={detail.hours} x="ts" unit={spec.unit} series={[{ key, name: spec.label, color: "#00939d" }]} height={240} />
              </ChartFrame>
              <div className="grid gap-5 2xl:grid-cols-2">
                <div className="surface overflow-x-auto"><table className="data">
                  <thead><tr><th>Same day, same city</th><th>{spec.label} {spec.unit}</th></tr></thead>
                  <tbody>{detail.peers.map((p) => <tr key={p.station} className={p.station === station ? "font-semibold" : ""}><td>{name(p.station)}</td><td>{fmt(p.value)}</td></tr>)}</tbody>
                </table></div>
                <div className="surface overflow-x-auto"><table className="data">
                  <thead><tr><th>Weather</th><th>That day</th><th>Typical</th></tr></thead>
                  <tbody>{detail.weather.map((w) => <tr key={w.key}><td>{WEATHER[w.key]}</td><td>{fmt(w.value, 1)}</td><td>{fmt(w.typical, 1)}</td></tr>)}</tbody>
                </table></div>
              </div>
              <p className="text-xs text-muted">Neighbouring values and weather are context recorded at the same time. They do not establish why pollution rose. QC flag 1: a value repeated for 24 h or more (rejected); flag 2: PM2.5 above PM10 (kept).</p>
              <details className="surface p-3"><summary className="cursor-pointer text-sm font-bold">All raw hourly readings</summary>
                <div className="mt-2 max-h-80 overflow-auto"><table className="data">
                  <thead><tr><th>Hour</th>{meta.pollutants.map((p) => <th key={p.key}>{p.label}</th>)}<th>Temp</th><th>RH</th><th>Wind</th><th>QC</th></tr></thead>
                  <tbody>{detail.hours.map((h) => <tr key={String(h.ts)}><td>{h.ts}</td>{[...meta.pollutants.map((p) => p.key), "temp", "rh", "wind"].map((k) => <td key={k}>{fmt(h[k] as number | null)}</td>)}<td>{h.qc || ""}</td></tr>)}</tbody>
                </table></div>
              </details>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
