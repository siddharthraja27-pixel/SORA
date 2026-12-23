"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Calendar, colorOf, Day, fmt, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import type { Activity } from "@/components/Scene";

const Scene = dynamic(() => import("@/components/Scene"), { ssr: false, loading: () => <p className="p-8 text-muted">Preparing the scene…</p> });
const VERDICT_COLORS = ["#2e9e6a", "#b98f00", "#e9782b", "#d3403a"];

export default function Home() {
  const { meta, station, date, setDate } = useSora();
  const place = meta.stations.find((s) => s.id === station)!;
  const [activity, setActivity] = useState<Activity>("walk");
  const { data: day, error } = useApi<Day>(`/api/day?station=${station}${date ? `&date=${date}` : ""}`);
  const { data: history } = useApi<Calendar>(`/api/calendar?station=${station}&pollutant=pm25`);
  if (error) return <p role="alert" className="p-8">{error} <button className="underline" onClick={() => setDate(null)}>Go to the latest day</button></p>;
  if (!day) return <p className="p-8 text-muted">Reading the record…</p>;

  const choices = day.recommendations.filter((r) => r.group === "activity");
  const choice = choices.find((r) => r.key === activity);
  const pm = day.readings.find((r) => r.pollutant === "pm25");
  const pm10 = day.readings.find((r) => r.pollutant === "pm10");
  const at = history ? history.days.findIndex((d) => d.date === day.date) : -1;
  const step = (n: number) => { const next = history?.days[at + n]; if (next) setDate(next.date); };

  return (
    <div className="grid gap-3 lg:h-full lg:grid-cols-[minmax(19rem,25rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <section className="surface order-2 flex min-h-0 flex-col gap-[clamp(0.5rem,1.6vh,1rem)] overflow-y-auto !rounded-3xl p-5 lg:order-1">
        <p className="text-sm font-semibold">{place.name}, {place.city}
          <span className="block font-normal text-muted">24-hour average for {longDate(day.date)}. Recorded, not live.</span></p>
        <h1 className="text-[clamp(1.6rem,4.6vh,2.75rem)] font-extrabold leading-[1.1] tracking-tight" aria-live="polite">{choice ? choice.headline : day.headline}</h1>
        <p className="text-[15px] leading-relaxed text-muted">{choice ? choice.advice : day.explanation}</p>
        {choices.length > 0 && (
          <div className="grid shrink-0 grid-cols-4 rounded-full bg-ink/5 p-1 text-[13px] font-semibold" role="group" aria-label="Activity">
            {choices.map((r) => (
              <button key={r.key} aria-pressed={r.key === activity} onClick={() => setActivity(r.key as Activity)}
                className={`rounded-full py-1.5 transition ${r.key === activity ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{r.activity.replace("Outdoor s", "S")}</button>
            ))}
          </div>
        )}
        <dl className="shrink-0 divide-y divide-line border-y border-line text-sm">
          <div className="flex items-center justify-between gap-3 py-[clamp(0.3rem,1.1vh,0.6rem)]">
            <dt className="text-muted">Air rating</dt>
            <dd className="flex items-center gap-2 font-bold"><span className="size-2.5 rounded-full" style={{ background: colorOf(day.category) }} />{day.categoryName ?? "No rating"}{day.aqi != null && <span className="font-normal text-muted">{day.aqi} of 500</span>}</dd>
          </div>
          {[pm, pm10].map((r) => r && (
            <div key={r.pollutant} className="flex items-baseline justify-between gap-3 py-[clamp(0.3rem,1.1vh,0.6rem)]">
              <dt className="text-muted">{r.label}<span className="ml-1.5 text-xs">{r.pollutant === "pm25" ? "fine particles" : "dust"}</span></dt>
              <dd className="num whitespace-nowrap font-bold">{fmt(r.value)} {r.unit} {r.who && <span className="text-xs font-normal text-muted">limit {r.who}</span>}</dd>
            </div>
          ))}
          {day.weather.temp != null && (
            <div className="flex justify-between gap-3 py-[clamp(0.3rem,1.1vh,0.6rem)]"><dt className="text-muted">Weather</dt><dd className="num font-bold">{fmt(day.weather.temp, 0)} °C{day.weather.rh != null && `, ${fmt(day.weather.rh, 0)}% humidity`}</dd></div>
          )}
        </dl>
        {day.recommendations.length > 0 && (
          <details className="shrink-0 text-sm">
            <summary className="cursor-pointer font-semibold text-teal">Children, health conditions, windows</summary>
            <ul className="mt-2 space-y-2">
              {day.recommendations.filter((r) => r.group === "other").map((r) => (
                <li key={r.id}><span className="flex items-center gap-2 font-bold"><span className="size-2 rounded-full" style={{ background: VERDICT_COLORS[r.level] }} />{r.activity}: {r.verdict.toLowerCase()}</span><span className="text-muted">{r.advice}</span></li>
              ))}
            </ul>
          </details>
        )}
        <details className="mt-auto shrink-0 text-xs leading-relaxed text-muted">
          <summary className="cursor-pointer font-semibold text-teal">About this advice</summary>
          <p className="mt-1">{day.assumptions.join(" ")} <Link href="/pollutants" className="font-semibold text-teal underline">What do these readings mean?</Link></p>
        </details>
      </section>

      <section className="relative order-1 h-[52dvh] min-h-80 min-w-0 overflow-hidden rounded-3xl border border-line lg:order-2 lg:h-auto lg:min-h-0">
        <Scene activity={activity} level={choice?.level ?? null} category={day.category} pm25={pm?.value ?? null} />
        <p className="pointer-events-none absolute right-4 top-3 max-w-64 text-right text-[11px] leading-snug text-muted">
          {pm ? `${fmt(Math.min(pm.value, 600), 0)} specks, one per µg/m³ of fine particles. ` : "No fine-particle reading this day. "}
          The figure and haze illustrate the advice. They are not a health simulation.
        </p>
        {history && at >= 0 && (
          <div className="glass absolute bottom-3 left-3 right-3 rounded-2xl px-3 py-2">
            <div className="flex items-center gap-2 text-sm">
              <button className="field px-3" aria-label="Previous day" disabled={at === 0} onClick={() => step(-1)}>‹</button>
              <input aria-label="Day" type="date" className="field min-w-0" min={meta.first} max={meta.last} value={day.date} onChange={(e) => setDate(e.target.value || null)} />
              <button className="field px-3" aria-label="Next day" disabled={at === history.days.length - 1} onClick={() => step(1)}>›</button>
              <span className="hidden text-xs text-muted 2xl:inline">Move through three years</span>
              {date && <button className="ml-auto text-xs font-semibold text-teal underline" onClick={() => setDate(null)}>Latest day</button>}
            </div>
            <svg viewBox={`0 0 ${history.days.length} 10`} preserveAspectRatio="none" className="mt-2 h-2.5 w-full" aria-hidden>
              {history.days.map((d, i) => <rect key={d.date} x={i} width={1.05} height={10} fill={colorOf(d.category)} />)}
            </svg>
            <input aria-label="Timeline" type="range" className="block w-full accent-teal" min={0} max={history.days.length - 1} value={at} onChange={(e) => setDate(history.days[Number(e.target.value)].date)} />
          </div>
        )}
      </section>
    </div>
  );
}
