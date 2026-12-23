"use client";
import { useSora } from "@/lib/state";

export function PollutantSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { meta } = useSora();
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">Pollutant
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>{meta.pollutants.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select>
    </label>
  );
}

export function DateRange({ start, end, onChange }: { start: string; end: string; onChange: (s: string, e: string) => void }) {
  const { meta } = useSora();
  const years = [...new Set([meta.first, meta.last].map((d) => Number(d.slice(0, 4))))];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <label>From <input type="date" className="field" min={meta.first} max={end} value={start} onChange={(e) => e.target.value && onChange(e.target.value, end)} /></label>
      <label>to <input type="date" className="field" min={start} max={meta.last} value={end} onChange={(e) => e.target.value && onChange(start, e.target.value)} /></label>
      {Array.from({ length: years[years.length - 1] - years[0] + 1 }, (_, i) => years[0] + i).map((y) => (
        <button key={y} className="field" onClick={() => onChange(`${y}-01-01`, `${y}-12-31`)}>{y}</button>
      ))}
      <button className="field" onClick={() => onChange(meta.first, meta.last)}>All</button>
    </div>
  );
}

export function PageHead({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-2">
      <div className="mr-auto"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{note && <p className="max-w-[90ch] text-sm text-muted">{note}</p>}</div>
      {children}
    </div>
  );
}

export function Tabs({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap rounded-full bg-ink/5 p-1 text-sm font-semibold" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} aria-pressed={key === value} onClick={() => onChange(key)} className={`rounded-full px-3 py-1 transition ${key === value ? "bg-white shadow-sm" : "text-muted hover:text-ink"}`}>{text}</button>)}
    </div>
  );
}
