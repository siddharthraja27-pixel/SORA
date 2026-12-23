"use client";
import { fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { ChartFrame, Lines } from "@/components/charts";

type Skill = { horizon: number; n: number; mae_model: number; mae_persistence: number; mae_climatology: number; coverage: number | null };
type Result = {
  available: boolean; reason?: string; method: string; issuedFrom: string; skill: Skill[];
  observed: { date: string; value: number | null }[]; forecast: { date: string; value: number; low: number; high: number }[];
};

export default function Forecast() {
  const { meta, station } = useSora();
  const place = meta.stations.find((s) => s.id === station)!;
  const { data, error } = useApi<Result>(`/api/forecast?station=${station}`);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Loading forecast…</p>;
  if (!data.available) return (
    <div><h1 className="text-2xl font-extrabold tracking-tight">No forecast for {place.name}</h1>
      <p className="mt-2 max-w-[60ch] text-muted">{data.reason} SORA does not forecast across a gap. Choose another station above.</p></div>
  );
  const rows = [
    ...data.observed.map((o) => ({ date: o.date, observed: o.value })),
    ...data.forecast.map((f) => ({ date: f.date, forecast: f.value, range: [f.low, f.high] })),
  ];
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">PM2.5 forecast, {place.name}</h1>
        <p className="mt-1 max-w-[80ch] text-sm"><strong>This is not a forecast for today.</strong> It covers the seven days after the record ends on {longDate(data.issuedFrom)}, using only data up to that date.</p>
      </div>
      <ChartFrame title="Observed, then predicted" note="µg/m³. The shaded band is the 80% prediction range."
        rows={[...data.observed.map((o) => ({ date: o.date, observed: o.value })), ...data.forecast]} columns={[["date", "Date"], ["observed", "Observed"], ["value", "Forecast"], ["low", "Low"], ["high", "High"]]}>
        <Lines data={rows} x="date" unit="µg/m³" height={360} band={{ key: "range", name: "80% range", color: "#d9691f" }}
          series={[{ key: "observed", name: "Observed", color: "#00939d" }, { key: "forecast", name: "Forecast", color: "#d9691f", dashed: true }]} />
        <p className="text-xs text-muted">Solid teal: observed. Dashed orange: forecast.</p>
      </ChartFrame>
      <section className="surface overflow-x-auto p-1">
        <table className="data">
          <thead><tr><th>Days ahead</th><th>Model error</th><th>“Same as today” error</th><th>“Usual for the date” error</th><th>Better than both?</th><th>80% range held (2025)</th><th>Test days</th></tr></thead>
          <tbody>{data.skill.map((s) => (
            <tr key={s.horizon}><td>{s.horizon}</td><td>{fmt(s.mae_model, 1)}</td><td>{fmt(s.mae_persistence, 1)}</td><td>{fmt(s.mae_climatology, 1)}</td>
              <td>{s.mae_model < 0.97 * Math.min(s.mae_persistence, s.mae_climatology) ? "Yes" : "No meaningful gain"}</td>
              <td>{s.coverage == null ? "–" : `${Math.round(s.coverage * 100)}%`}</td><td>{s.n}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <p className="max-w-[90ch] text-xs text-muted">Error is mean absolute error in µg/m³; lower is better. {data.method}</p>
    </div>
  );
}
