"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Calendar, colorOf, fmt, longDate, MONTHS, Typical, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { Bars, ChartFrame } from "@/components/charts";

const VIEWS = ["Three years", "Seasons", "Year on year", "This time of year"] as const;
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

export default function History() {
  const { meta, station, setDate } = useSora();
  const router = useRouter();
  const [key, setKey] = useState("pm25");
  const [view, setView] = useState<(typeof VIEWS)[number]>("Three years");
  const [hover, setHover] = useState("Point at a square to read that day. Select it to open it.");
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => { const t = new Date(); setToday(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`); }, []);
  const place = meta.stations.find((s) => s.id === station)!;
  const spec = meta.pollutants.find((p) => p.key === key)!;
  const { data, error } = useApi<Calendar>(`/api/calendar?station=${station}&pollutant=${key}`);
  const { data: typical } = useApi<Typical>(today ? `/api/typical?station=${station}&date=${today}` : null);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Reading three years of records…</p>;
  const seasons = data.season.profile.map((p) => ({ ...p, month: MONTHS[p.month - 1] }));
  const dayMonth = today && new Date(today + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const headline = view === "Seasons" ? data.season.sentence : view === "Year on year" ? data.yearSentence
    : view === "Three years" ? `${spec.name} at ${place.name}, day by day`
    : typical?.best?.sentence ?? `Around ${dayMonth}`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap rounded-full bg-ink/5 p-1 text-sm font-semibold" role="group" aria-label="View">
          {VIEWS.map((v) => <button key={v} aria-pressed={v === view} onClick={() => setView(v)} className={`rounded-full px-3 py-1.5 transition ${v === view ? "bg-white shadow-sm" : "text-muted hover:text-ink"}`}>{v}</button>)}
        </div>
        {view !== "This time of year" && (
          <select aria-label="Pollutant" className="field ml-auto" value={key} onChange={(e) => setKey(e.target.value)}>
            {meta.pollutants.map((p) => <option key={p.key} value={p.key} disabled={place.missing.includes(p.key)}>{p.name} ({p.label}){place.missing.includes(p.key) ? ": not measured here" : ""}</option>)}
          </select>
        )}
      </div>
      <h1 className="mt-4 max-w-[52ch] text-2xl font-extrabold leading-snug tracking-tight">{headline}</h1>

      <div className="mt-4">
        {view === "Three years" && (
          <div className="surface overflow-x-auto p-4">
            {data.years.map(({ year }) => (
              <div key={year} className="mb-3 min-w-[44rem]">
                <p className="mb-1 text-sm font-bold">{year}</p>
                <div className="grid grid-flow-col grid-rows-7 gap-[2px]" style={{ gridTemplateColumns: "repeat(54, minmax(0, 1fr))" }}>
                  {Array.from({ length: new Date(`${year}-01-01T00:00:00`).getDay() }, (_, i) => <span key={i} />)}
                  {data.days.filter((d) => d.date.startsWith(String(year))).map((d) => {
                    const text = `${longDate(d.date)}: ${d.value == null ? "no reading" : `${fmt(d.value)} ${spec.unit}, ${meta.categories[d.category!]}`}`;
                    return <button key={d.date} aria-label={text} className="h-2.5 rounded-[2px] hover:ring-2 hover:ring-ink" style={{ background: colorOf(d.category) }}
                      onMouseEnter={() => setHover(text)} onFocus={() => setHover(text)} onClick={() => { setDate(d.date); router.push("/"); }} />;
                  })}
                </div>
              </div>
            ))}
            <p aria-live="polite" className="text-sm">{hover}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 text-xs text-muted">
              {[...meta.categories, "No reading"].map((c, i) => <span key={c} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: colorOf(i < 6 ? i : null) }} />{c}</span>)}
            </p>
          </div>
        )}
        {view === "Seasons" && (
          <ChartFrame title={`Average ${spec.label} by month`} note={`${spec.unit}, all years together`} rows={seasons} columns={[["month", "Month"], ["mean", `Mean ${spec.unit}`], ["years", "Years with data"]]}>
            <Bars data={seasons} x="month" y="mean" name={spec.label} unit={spec.unit} height={340} />
          </ChartFrame>
        )}
        {view === "Year on year" && (
          <ChartFrame title={`Like-for-like ${spec.label} average`} note={`${spec.unit}. Only days measured in every compared year (${data.matchedDays} days).`}
            rows={data.years.map((y) => ({ year: y.year, matched: y.matched, mean: y.mean, coverage: `${Math.round(y.coverage * 100)}%` }))}
            columns={[["year", "Year"], ["matched", "Like-for-like"], ["mean", "All valid days"], ["coverage", "Complete"]]}>
            <Bars data={data.years} x="year" y="matched" name="Like-for-like mean" unit={spec.unit} height={320} />
            {spec.whoAnnual && <p className="text-xs text-muted">WHO annual guideline: {spec.whoAnnual} {spec.unit}.</p>}
            {data.years.filter((y) => !y.comparable).map((y) => <p key={y.year} className="text-xs text-muted">{y.year} is left out: only {Math.round(y.coverage * 100)}% of days have a reading.</p>)}
          </ChartFrame>
        )}
        {view === "This time of year" && typical && (!typical.available ? <p className="text-muted">Too few past readings around this date to say.</p> : (
          <ChartFrame title="Fine particles by hour of day" note={`Median of past readings within 15 days of ${dayMonth}, µg/m³. A typical day here had ${fmt(typical.median, 0)}. This is history, not a forecast.`}
            rows={typical.hours.map((h) => ({ hour: clock(h.hour), pm25: h.pm25 }))} columns={[["hour", "Hour"], ["pm25", "PM2.5 µg/m³"]]}>
            <Bars data={typical.hours} x="hour" y="pm25" name="PM2.5" unit="µg/m³" format={clock} height={320}
              colors={typical.hours.map((h) => (typical.best && (h.hour - typical.best.cleanest + 24) % 24 < 3 ? "#0b6e75" : "#9bb4bb"))} />
          </ChartFrame>
        ))}
      </div>
    </div>
  );
}
