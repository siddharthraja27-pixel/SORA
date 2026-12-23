"use client";
import Link from "next/link";
import { colorOf, fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { PageHead } from "@/components/controls";

type Summary = {
  from: string; to: string;
  stations: { station: number; latest: string | null; aqi: number | null; category: number | null; lead: string | null; pm25: number | null; recent: number; overall: number }[];
  pollutants: { pollutant: string; stations: number; matched: number; matchedMean: number | null; mean: number | null; lastYear: number | null; category: number | null; percent: number | null }[];
  alerts: { id: string; type: string; station: number; date: string; end: string; title: string; detail: string }[];
  changes: { station: number; pollutant: string; from: number; to: number; before: number; after: number; percent: number }[];
};

export default function Overview() {
  const { meta, city, setStation } = useSora();
  const { data, error } = useApi<Summary>(`/api/summary?city=${city}`);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Summarising the record…</p>;
  const station = (id: number) => meta.stations.find((s) => s.id === id)!;
  const label = (k: string | null) => meta.pollutants.find((p) => p.key === k)?.label ?? "–";
  const anomalies = data.alerts.filter((a) => a.type === "anomaly").length;
  const recent = data.stations.reduce((a, s) => a + s.recent, 0) / data.stations.length;
  const facts: [string, string, string][] = [
    ["Monitoring stations", String(data.stations.length), city === "All" ? "across 5 cities" : city],
    ["Latest observation", longDate(meta.last), "end of the record"],
    ["PM2.5 completeness", `${Math.round(recent * 100)}%`, "last 30 days of record"],
    ["Anomaly flags", String(anomalies), "per station, day and pollutant"],
    ["Very poor air episodes", String(data.alerts.length - anomalies), "last 30 days of record"],
  ];
  return (
    <div>
      <PageHead title="Environmental overview" note={`Recent means cover ${longDate(data.from)} to ${longDate(data.to)}, the last 30 days on record.`} />
      <dl className="surface grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-5">
        {facts.map(([k, v, note]) => <div key={k} className="bg-white px-4 py-3"><dt className="text-xs text-muted">{k}</dt><dd className="num text-xl font-extrabold">{v}</dd><dd className="text-xs text-muted">{note}</dd></div>)}
      </dl>
      <div className="mt-3 grid gap-3 2xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-3">
          <section className="surface overflow-x-auto">
            <table className="data">
              <thead><tr><th>Station</th><th>Latest day</th><th>Index</th><th>Set by</th><th>PM2.5 µg/m³</th><th>Complete, 30 d</th><th>Complete, all</th></tr></thead>
              <tbody>{data.stations.map((s) => (
                <tr key={s.station}>
                  <td><Link className="font-semibold underline decoration-line" href="/analyst/trends" onClick={() => setStation(s.station)}>{station(s.station).name}</Link>{city === "All" && <span className="text-muted">, {station(s.station).city}</span>}</td>
                  <td>{s.latest ? longDate(s.latest) : "–"}</td>
                  <td><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: colorOf(s.category) }} />{fmt(s.aqi, 0)} {s.category != null && meta.categories[s.category]}</td>
                  <td>{label(s.lead)}</td><td>{fmt(s.pm25)}</td><td>{Math.round(s.recent * 100)}%</td><td>{Math.round(s.overall * 100)}%</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
          <section className="surface overflow-x-auto">
            <table className="data">
              <thead><tr><th>Pollutant, mean of stations</th><th>Last 30 days</th><th>Stations in both years</th><th>Their mean now</th><th>Same days a year earlier</th><th>Change</th></tr></thead>
              <tbody>{data.pollutants.map((p) => (
                <tr key={p.pollutant}>
                  <td><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: colorOf(p.category) }} />{label(p.pollutant)} <span className="text-muted">{meta.pollutants.find((x) => x.key === p.pollutant)?.unit}</span></td>
                  <td>{fmt(p.mean)}</td><td>{p.matched} of {p.stations}</td><td>{fmt(p.matchedMean)}</td><td>{fmt(p.lastYear)}</td>
                  <td>{p.percent == null ? "–" : `${p.percent > 0 ? "▲" : p.percent < 0 ? "▼" : ""} ${Math.abs(p.percent)}%`}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
        </div>
        <div className="space-y-3">
          <section className="surface p-4">
            <div className="flex justify-between"><h2 className="font-bold">Alerts in the last 30 days of record</h2><Link href="/analyst/alerts" className="text-xs font-semibold text-teal underline">All alerts</Link></div>
            {data.alerts.length === 0 ? <p className="mt-2 text-sm text-muted">None.</p> : (
              <ul className="mt-1 max-h-72 divide-y divide-line overflow-y-auto text-sm">{data.alerts.map((a) => (
                <li key={a.id} className="py-2"><strong>{station(a.station).name}</strong>: {a.title}<span className="block text-xs text-muted">{longDate(a.date)}{a.end !== a.date && ` to ${longDate(a.end)}`}. {a.detail}</span></li>
              ))}</ul>
            )}
          </section>
          <section className="surface p-4">
            <div className="flex justify-between"><h2 className="font-bold">Largest like-for-like changes</h2><Link href="/analyst/insights" className="text-xs font-semibold text-teal underline">All insights</Link></div>
            {data.changes.length === 0 ? <p className="mt-2 text-sm text-muted">No change of 10% or more between comparable years.</p> : (
              <ul className="mt-1 divide-y divide-line text-sm">{data.changes.map((c) => (
                <li key={`${c.station}${c.pollutant}`} className="flex justify-between gap-3 py-2">
                  <span><strong>{station(c.station).name}</strong> {label(c.pollutant)}<span className="block text-xs text-muted">{c.from} {fmt(c.before)} to {c.to} {fmt(c.after)}</span></span>
                  <span className="num whitespace-nowrap font-bold">{c.percent > 0 ? "▲" : "▼"} {Math.abs(c.percent)}%</span>
                </li>
              ))}</ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
