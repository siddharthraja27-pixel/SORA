"use client";
import { useState } from "react";
import { fmt, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { Bars, ChartFrame } from "@/components/charts";
import { DateRange, PollutantSelect } from "@/components/controls";

type Summary = Record<string, number | null>;
type Stats = {
  summary: Summary; histogram: { from: number; to: number; count: number }[]; comparison: Summary[];
  monthHour: { month: number; hour: number; mean: number | null }[]; correlations: { a: string; b: string; r: number | null; n: number }[];
};
const COLUMNS: [string, string][] = [["n", "Valid days"], ["mean", "Mean"], ["sd", "SD"], ["min", "Min"], ["p5", "P5"], ["p25", "P25"], ["p50", "Median"], ["p75", "P75"], ["p95", "P95"], ["max", "Max"], ["aboveWho", "Days > WHO"], ["aboveNaaqs", "Days > India std"]];
const VARS = ["pm25", "pm10", "no2", "so2", "co", "o3", "temp", "rh", "wind"];
const NAMES: Record<string, string> = { pm25: "PM2.5", pm10: "PM10", no2: "NO₂", so2: "SO₂", co: "CO", o3: "O₃", temp: "Temp", rh: "Humidity", wind: "Wind" };

export default function Statistics() {
  const { meta, station } = useSora();
  const [key, setKey] = useState("pm25");
  const [range, setRange] = useState([meta.first, meta.last]);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data, error } = useApi<Stats>(`/api/stats?station=${station}&pollutant=${key}&start=${range[0]}&end=${range[1]}`);
    return (
    <div className="space-y-3">
      <h1 className="text-2xl font-extrabold tracking-tight">Distribution and correlation</h1>
      <div className="flex flex-wrap gap-3"><PollutantSelect value={key} onChange={setKey} /><DateRange start={range[0]} end={range[1]} onChange={(a, b) => setRange([a, b])} /></div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <section className="surface overflow-x-auto">
            <table className="data">
              <thead><tr>{COLUMNS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
              <tbody><tr>{COLUMNS.map(([k]) => <td key={k}>{fmt(data.summary[k], 1)}</td>)}</tr></tbody>
            </table>
          </section>
          {!data.summary.n ? <p className="surface p-6 text-muted">No valid {spec.label} days for this station in this range.</p> : (
            <div>
              <ChartFrame title="Distribution of daily values" note={`${spec.unit}. The last bar includes the highest 1%.`} rows={data.histogram} columns={[["from", "From"], ["to", "To"], ["count", "Days"]]}>
                <Bars data={data.histogram.map((b) => ({ ...b, bin: fmt(b.from, 1) }))} x="bin" y="count" name="Days" unit="days" height={260} />
              </ChartFrame>
            </div>
          )}
          <section className="surface overflow-x-auto p-4">
            <h2 className="font-bold">Rank correlation between daily values</h2>
            <p className="mb-3 text-xs text-muted">Spearman r, at least 60 shared days. Teal moves together, orange moves opposite. Correlation does not show that one causes the other; season and weather drive many of these together.</p>
            <table className="data">
              <thead><tr><th />{VARS.map((v) => <th key={v}>{NAMES[v]}</th>)}</tr></thead>
              <tbody>{VARS.map((a) => (
                <tr key={a}><th>{NAMES[a]}</th>{VARS.map((b) => {
                  const c = data.correlations.find((x) => x.a === a && x.b === b);
                  const r = c?.r ?? null;
                  return <td key={b} title={`${c?.n ?? 0} days`} style={r == null ? undefined : { background: r >= 0 ? `rgb(11 110 117 / ${r * 0.4})` : `rgb(217 105 31 / ${-r * 0.5})` }}>{r == null ? "–" : r.toFixed(2)}</td>;
                })}</tr>
              ))}</tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
