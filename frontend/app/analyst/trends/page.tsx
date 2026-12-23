"use client";
import { useState } from "react";
import { SERIES_COLORS, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { ChartFrame, Lines } from "@/components/charts";
import { DateRange, PollutantSelect } from "@/components/controls";
import { dailyCsv } from "@/lib/local";

export default function Trends() {
  const { meta, station } = useSora();
  const [key, setKey] = useState("pm25");
  const [range, setRange] = useState([meta.first, meta.last]);
  const [res, setRes] = useState("daily");
  const [extra, setExtra] = useState<number[]>([]);
  // Two comparison slots; a station keeps its colour until it is removed.
  const slots = [station, ...extra.filter((id) => id !== station)].slice(0, 3);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const days = (Date.parse(range[1]) - Date.parse(range[0])) / 86400000;
  const resolution = res === "hourly" && days > 31 ? "daily" : res;
  const query = slots.map((s) => `stations=${s}`).join("&");
  const { data, error } = useApi<Record<string, unknown>[]>(`/api/series?${query}&pollutant=${key}&start=${range[0]}&end=${range[1]}&res=${resolution}`);
  const name = (id: number) => { const s = meta.stations.find((x) => x.id === id)!; return `${s.name}, ${s.city}`; };
  const annualish = resolution === "monthly";
  const refs = [
    ...(spec.who && !annualish ? [{ value: spec.who, label: "WHO 24 h" }] : []),
    ...(spec.naaqs && !annualish ? [{ value: spec.naaqs, label: "India 24 h / 8 h" }] : []),
  ];
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-extrabold tracking-tight">Trends</h1>
      <div className="flex flex-wrap items-center gap-3">
        <PollutantSelect value={key} onChange={setKey} />
        <label className="flex items-center gap-2 text-sm font-semibold">Step
          <select className="field" value={res} onChange={(e) => setRes(e.target.value)}><option value="hourly">Hourly (31 days or less)</option><option value="daily">Daily</option><option value="monthly">Monthly</option></select>
        </label>
        <DateRange start={range[0]} end={range[1]} onChange={(a, b) => setRange([a, b])} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {slots.map((id, i) => (
          <span key={id} className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1">
            <span className="size-2.5 rounded-full" style={{ background: SERIES_COLORS[i] }} />{name(id)}
            {i > 0 && <button aria-label={`Remove ${name(id)}`} onClick={() => setExtra(extra.filter((x) => x !== id))}>×</button>}
          </span>
        ))}
        {slots.length < 3 && (
          <select className="field" value="" aria-label="Add a station to compare" onChange={(e) => setExtra([...slots.slice(1), Number(e.target.value)])}>
            <option value="">Compare with…</option>
            {meta.stations.filter((s) => !slots.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{name(s.id)}</option>)}
          </select>
        )}
      </div>
      {res === "hourly" && days > 31 && <p className="text-sm text-muted">Hourly needs a range of 31 days or less, so daily values are shown.</p>}
      {error && <p role="alert">{error}</p>}
      {data && (
        <ChartFrame title={`${spec.name} (${spec.label})`} note={`${spec.unit}. Gaps are missing or rejected readings.${resolution === "hourly" ? " Hourly values are unfiltered." : ""}`}
          rows={data} columns={[["date", "Time"], ...slots.map((id) => [String(id), name(id)] as [string, string])]}>
          <Lines data={data} x="date" unit={spec.unit} refs={resolution === "hourly" ? [] : refs} height={380} series={slots.map((id, i) => ({ key: String(id), name: name(id), color: SERIES_COLORS[i] }))} />
        </ChartFrame>
      )}
      <button className="text-sm font-semibold text-teal underline" onClick={async () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([await dailyCsv(station, range[0], range[1])], { type: "text/csv" }));
        link.download = `sora_${station}_daily.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
      }}>Download daily values for {name(station)} (CSV)</button>
    </div>
  );
}
