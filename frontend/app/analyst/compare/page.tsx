"use client";
import { useState } from "react";
import { fmt, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import HeatGrid, { Axis, Cell } from "@/components/HeatGrid";
import { DateRange, PageHead, PollutantSelect } from "@/components/controls";

type Row = Record<string, number | string | null>;
type Compare = { stations: Row[]; cities: Row[]; rows: Axis[]; cols: Axis[]; cells: Cell[] };
const COLUMNS: [string, string][] = [["n", "Valid days"], ["mean", "Mean"], ["p50", "Median"], ["p95", "P95"], ["max", "Max"], ["aboveWho", "Days > WHO"], ["aboveNaaqs", "Days > India std"]];

export default function ComparePage() {
  const { meta, city, station, setStation } = useSora();
  const [key, setKey] = useState("pm25");
  const [range, setRange] = useState([meta.first, meta.last]);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data, error } = useApi<Compare>(`/api/compare?pollutant=${key}&start=${range[0]}&end=${range[1]}`);
  const info = (id: number) => meta.stations.find((s) => s.id === id)!;
  return (
    <div>
      <PageHead title="Compare cities and stations" note="A city's daily value is the mean of the stations that reported that day, so cities with patchy stations are less comparable.">
        <PollutantSelect value={key} onChange={setKey} />
        <DateRange start={range[0]} end={range[1]} onChange={(a, b) => setRange([a, b])} />
      </PageHead>
      {error && <p role="alert">{error}</p>}
      {data && (
        <div className="space-y-3">
          <section className="surface p-4">
            <h2 className="mb-2 font-bold">Monthly {spec.label} by city</h2>
            <HeatGrid rows={data.rows} cols={data.cols} cells={data.cells} unit={spec.unit} categories={meta.categories} />
          </section>
          <section className="surface overflow-x-auto">
            <table className="data">
              <thead><tr><th>City ({spec.unit})</th><th>Stations</th>{COLUMNS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
              <tbody>{data.cities.map((r) => <tr key={String(r.city)} className={r.city === city ? "bg-teal/10 font-semibold" : ""}><td>{r.city}</td><td>{r.stations}</td>{COLUMNS.map(([k]) => <td key={k}>{fmt(r[k] as number, 1)}</td>)}</tr>)}</tbody>
            </table>
          </section>
          <section className="surface overflow-x-auto">
            <table className="data">
              <thead><tr><th>Station ({spec.unit})</th><th>City</th>{COLUMNS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
              <tbody>{data.stations.filter((r) => city === "All" || info(r.station as number).city === city).map((r) => (
                <tr key={r.station as number} className={r.station === station ? "bg-teal/10 font-semibold" : "cursor-pointer hover:bg-haze"} onClick={() => setStation(r.station as number)}>
                  <td><button>{info(r.station as number).name}</button></td><td>{info(r.station as number).city}</td>{COLUMNS.map(([k]) => <td key={k}>{fmt(r[k] as number, 1)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
