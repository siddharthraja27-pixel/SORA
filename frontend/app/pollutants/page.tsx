"use client";
import Link from "next/link";
import { useState } from "react";
import { colorOf, Day, fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";

export default function Pollutants() {
  const { meta, station, date, setDate } = useSora();
  const [open, setOpen] = useState("pm25");
  const { data: day, error } = useApi<Day>(`/api/day?station=${station}${date ? `&date=${date}` : ""}`);
  if (error) return <p role="alert">{error}</p>;
  if (!day) return <p className="text-muted">Reading the record…</p>;
  const place = meta.stations.find((s) => s.id === station)!;
  const r = day.readings.find((x) => x.pollutant === open) ?? day.readings[0];
  // Bar length only: the scale runs to whichever is larger, the reading or the standards.
  const top = r ? Math.max(r.value, r.who ?? 0, r.naaqs ?? 0) * 1.1 : 1;
  const marks = r ? [["This day", r.value, colorOf(day.category)], ["WHO guideline", r.who, "#0b6e75"], ["India standard", r.naaqs, "#8aa3ab"]] as const : [];

  return (
    <div>
      <h1 className="text-3xl font-extrabold tracking-tight">What was in the air</h1>
      <p className="mt-1 text-muted">{place.name}, {place.city}, {longDate(day.date)}. {day.explanation}</p>
      {!r ? <p className="surface mt-6 p-6 text-muted">No pollutant had enough readings on this day.</p> : (
        <div className="surface mt-5 grid overflow-hidden md:grid-cols-[19rem_1fr]">
          <ul className="border-b border-line md:border-b-0 md:border-r">
            {day.readings.map((x) => (
              <li key={x.pollutant}>
                <button aria-pressed={x.pollutant === r.pollutant} onClick={() => setOpen(x.pollutant)} className={`flex w-full items-baseline justify-between gap-3 px-4 py-3 text-left transition ${x.pollutant === r.pollutant ? "bg-teal/10" : "hover:bg-haze"}`}>
                  <span className="font-bold">{x.name}<span className="ml-1.5 text-xs font-normal text-muted">{x.label}</span></span>
                  <span className="num whitespace-nowrap text-sm">{fmt(x.value)} <span className="text-xs text-muted">{x.unit}</span></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="p-6">
            <h2 className="text-2xl font-extrabold tracking-tight">{r.sentence}</h2>
            <p className="mt-3 max-w-[62ch] leading-relaxed">{r.plain}</p>
            <dl className="mt-6 space-y-3">
              {marks.map(([label, value, color]) => value != null && (
                <div key={label} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
                  <dt className="text-muted">{label}</dt>
                  <dd className="h-3 rounded-full bg-haze"><span className="block h-full rounded-full" style={{ width: `${Math.max(1, (value / top) * 100)}%`, background: color }} /></dd>
                  <dd className="num text-right font-bold">{fmt(value)} {r.unit}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-xs text-muted">From {day.hours[r.pollutant]} hourly readings. {r.pollutant === "co" || r.pollutant === "o3" ? "The value is the day's highest 8-hour average." : "The value is the 24-hour average."}{" "}
              <Link onClick={() => setDate(day.date)} className="font-semibold text-teal underline" href={`/analyst/anomalies?pollutant=${r.pollutant}`}>See the hourly readings</Link></p>
          </div>
        </div>
      )}
    </div>
  );
}
