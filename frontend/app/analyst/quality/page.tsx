"use client";
import { fmt, MONTHS, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import HeatGrid from "@/components/HeatGrid";

type Quality = { station: number; hours: number; stuckHours: number; pmOrderHours: number; months: { month: string; coverage: number }[]; pollutants: Record<string, number> };

export default function DataQuality() {
  const { meta, setStation } = useSora();
  const { data, error } = useApi<Quality[]>("/api/quality");
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Checking records…</p>;
  const months = data[0].months.map((m) => m.month);
  const name = (id: number) => meta.stations.find((s) => s.id === id)!.name;
  const short = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-extrabold tracking-tight">Data quality</h1>
      <section className="surface p-4">
        <h2 className="font-bold">Share of days with a usable PM2.5 value</h2>
        <p className="mb-3 text-xs text-muted">Pale cells have little data. Read any average from those months with care.</p>
        <HeatGrid unit="% of days" categories={meta.categories} rows={data.map((d) => ({ key: String(d.station), label: name(d.station) }))} cols={months.map((m) => ({ key: m, label: short(m) }))}
          cells={data.flatMap((d) => d.months.map((m) => ({ r: String(d.station), c: m.month, value: Math.round(m.coverage * 100), category: null, n: 0, station: d.station })))}
          onSelect={(c) => setStation(c.station!)} />
      </section>
      <section className="surface overflow-x-auto">
        <table className="data">
          <thead><tr><th>Station</th>{meta.pollutants.map((p) => <th key={p.key}>{p.label} days</th>)}<th>Hours rejected as stuck</th><th>Hours PM2.5 &gt; PM10</th></tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.station}><td>{name(d.station)}</td>{meta.pollutants.map((p) => <td key={p.key}>{d.pollutants[p.key] === 0 ? "not measured" : `${Math.round(d.pollutants[p.key] * 100)}%`}</td>)}<td>{fmt(d.stuckHours, 0)}</td><td>{fmt(d.pmOrderHours, 0)}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <p className="max-w-[90ch] text-xs text-muted">A daily value needs 16 valid hours. A reading repeated unchanged for 24 hours or more is treated as a sensor fault and left out of daily values; the raw record is kept as received.</p>
    </div>
  );
}
