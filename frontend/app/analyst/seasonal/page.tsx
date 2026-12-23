"use client";
import { useState } from "react";
import { Calendar, MONTHS, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import HeatGrid, { Axis, Cell } from "@/components/HeatGrid";
import { Bars, ChartFrame } from "@/components/charts";
import { PageHead, PollutantSelect } from "@/components/controls";

type Heat = { rows: Axis[]; cols: Axis[]; cells: Cell[]; rule: string };

export default function Seasonal() {
  const { meta, station, city } = useSora();
  const [key, setKey] = useState("pm25");
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data: own } = useApi<Calendar>(`/api/calendar?station=${station}&pollutant=${key}`);
  const { data: heat } = useApi<Heat>(`/api/heatmap?mode=seasonal&pollutant=${key}&city=${city}`);
  const profile = own?.season.profile.map((p) => ({ ...p, month: MONTHS[p.month - 1] }));
  const name = meta.stations.find((s) => s.id === station)!.name;
  return (
    <div>
      <PageHead title="Seasonal analysis" note={own?.season.sentence && `${name}: ${own.season.sentence}`}><PollutantSelect value={key} onChange={setKey} /></PageHead>
      <div className="grid gap-3 2xl:grid-cols-2">
        {profile && (
          <ChartFrame title={`Month of year, ${name}`} note={`Mean of monthly means, ${spec.unit}`} rows={profile} columns={[["month", "Month"], ["mean", "Mean"], ["years", "Years with data"]]}>
            <Bars data={profile} x="month" y="mean" name={spec.label} unit={spec.unit} height={300} />
          </ChartFrame>
        )}
        {heat && (
          <section className="surface min-w-0 p-4">
            <h2 className="font-bold">Season by year, {city === "All" ? "all stations" : city}</h2>
            <p className="mb-3 text-xs text-muted">{heat.rule}</p>
            <HeatGrid rows={heat.rows} cols={heat.cols.map((c) => ({ ...c, label: c.label.split(" (")[0] }))} cells={heat.cells} unit={spec.unit} categories={meta.categories} />
          </section>
        )}
      </div>
    </div>
  );
}
