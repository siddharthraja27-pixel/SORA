"use client";
import Link from "next/link";
import { useState } from "react";
import { fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import HeatGrid, { Axis, Cell } from "@/components/HeatGrid";
import { DateRange, PageHead, PollutantSelect, Tabs } from "@/components/controls";

type Heat = { mode: string; rows: Axis[]; cols: Axis[]; cells: Cell[]; rule: string };
const VIEWS: [string, string][] = [["stations", "Stations over time"], ["calendar", "Daily calendar"], ["diurnal", "Hour of day"], ["seasonal", "Seasons"]];

export default function HeatmapPage() {
  const { meta, station, city, setStation, setDate } = useSora();
  const year = meta.last.slice(0, 4);
  const [mode, setMode] = useState("stations");
  const [key, setKey] = useState("pm25");
  const [scale, setScale] = useState<"intensity" | "category">("category");
  const [range, setRange] = useState([`${year}-01-01`, meta.last]);
  const [picked, setPicked] = useState<Cell | null>(null);
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data, error } = useApi<Heat>(`/api/heatmap?mode=${mode}&pollutant=${key}&city=${city}&station=${station}&start=${range[0]}&end=${range[1]}`);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPicked(null); };
  const name = (id: number) => meta.stations.find((s) => s.id === id)!.name;
  const row = data?.rows.find((r) => r.key === picked?.r)?.label;
  const col = data?.cols.find((c) => c.key === picked?.c)?.label;
  const monthly = mode === "stations" && picked && !picked.date;
  const zoom = () => {
    const start = picked!.c, end = new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 0)).toISOString().slice(0, 10);
    setRange([start, end]); setPicked(null);
  };
  const scope = mode === "calendar" || mode === "diurnal" ? name(station) : city === "All" ? "all cities" : city;

  return (
    <div>
      <PageHead title="Pollution heatmap" note={`${spec.name} (${spec.label}), ${scope}. ${data?.rule ?? ""}`}>
        <Tabs label="Heatmap view" value={mode} options={VIEWS} onChange={reset(setMode)} />
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <PollutantSelect value={key} onChange={reset(setKey)} />
        <DateRange start={range[0]} end={range[1]} onChange={(a, b) => { setRange([a, b]); setPicked(null); }} />
        <Tabs label="Colour scale" value={scale} options={[["category", "Health categories"], ["intensity", "Intensity"]]} onChange={(v) => setScale(v as typeof scale)} />
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <section className="surface min-w-0 p-4">
          {data ? <HeatGrid rows={data.rows} cols={data.cols} cells={data.cells} unit={spec.unit} scale={scale} selected={picked} onSelect={setPicked} categories={meta.categories} /> : <p className="text-muted">Building the grid…</p>}
        </section>
        <aside className="surface h-fit p-4 text-sm" aria-live="polite">
          {!picked ? <p className="text-muted">Select a cell to see what is behind it. With all cities chosen, use the city selector above to narrow the rows.</p> : (
            <>
              <p className="font-bold">{row}, {col}</p>
              <p className="num mt-1 text-3xl font-extrabold">{fmt(picked.value, 2)} <span className="text-sm font-normal text-muted">{spec.unit}</span></p>
              <p>{picked.category == null ? "Not enough readings" : meta.categories[picked.category]}</p>
              <p className="text-xs text-muted">{picked.date ? (picked.n ? "Daily value" : "No daily value") : `${picked.n} ${mode === "diurnal" ? "hourly readings" : "valid days"}`}{picked.station && `, ${name(picked.station)}`}</p>
              {picked.date && <Link className="mt-3 block font-semibold text-teal underline" href={`/analyst/anomalies?pollutant=${key}`}
                onClick={() => { setStation(picked.station!); setDate(picked.date!); }}>Investigate {longDate(picked.date)}</Link>}
              {monthly && <button className="mt-3 font-semibold text-teal underline" onClick={zoom}>Show this month day by day</button>}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
