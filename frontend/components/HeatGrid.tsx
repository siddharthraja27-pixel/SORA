"use client";
import { useState } from "react";
import { colorOf, fmt, NO_DATA } from "@/lib/api";

export type Cell = { r: string; c: string; value: number | null; category: number | null; n: number; station?: number; date?: string };
export type Axis = { key: string; label: string };
const RAMP = ["#dcecec", "#b4d8d9", "#85bfc2", "#53a3a8", "#24868d", "#0f676f", "#0a474f"];

export default function HeatGrid({ rows, cols, cells, unit, scale = "intensity", selected, onSelect, categories }: {
  rows: Axis[]; cols: Axis[]; cells: Cell[]; unit: string; scale?: "intensity" | "category";
  selected?: Cell | null; onSelect?: (c: Cell) => void; categories: string[];
}) {
  const [tip, setTip] = useState<{ x: number; y: number; title: string; body: string } | null>(null);
  const index = new Map(cells.map((c) => [`${c.r}|${c.c}`, c]));
  const values = cells.map((c) => c.value).filter((v): v is number => v != null).sort((a, b) => a - b);
  // The top of the intensity scale is the 98th percentile, so a single spike does not flatten the rest.
  const max = values[Math.floor((values.length - 1) * 0.98)] ?? 1;
  const color = (c?: Cell) => c?.value == null ? NO_DATA : scale === "category" ? colorOf(c.category) : RAMP[Math.min(6, Math.floor((c.value / max) * 7))];
  const step = Math.ceil(cols.length / 16);
  const compact = rows.length > 16;
  return (
    <div>
      <div className="max-h-[68dvh] overflow-auto" onMouseLeave={() => setTip(null)}>
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `max-content repeat(${cols.length}, minmax(${cols.length > 62 ? 8 : cols.length <= 12 ? 30 : 12}px, 1fr))` }}>
          {rows.map((r) => [
            <span key={`l${r.key}`} className="sticky left-0 bg-white pr-3 text-xs leading-none text-muted" style={{ alignSelf: "center" }}>{r.label}</span>,
            ...cols.map((c) => {
              const cell = index.get(`${r.key}|${c.key}`);
              const body = !cell || cell.value == null ? "Not enough readings" : `${fmt(cell.value, 2)} ${unit}${cell.category != null ? `, ${categories[cell.category]}` : ""}`;
              const show = (x: number, y: number) => setTip({ x, y, title: `${r.label}, ${c.label}`, body });
              const on = selected && selected.r === r.key && selected.c === c.key;
              return <button key={`${r.key}|${c.key}`} aria-label={`${r.label}, ${c.label}: ${body}`} disabled={!cell}
                className={`${compact ? "h-4" : "h-7"} rounded-[3px] transition-shadow hover:ring-2 hover:ring-ink ${on ? "ring-2 ring-ink" : ""}`}
                style={{ background: cell ? color(cell) : "transparent" }}
                onMouseMove={(e) => show(e.clientX, e.clientY)} onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); show(b.right, b.bottom); }}
                onBlur={() => setTip(null)} onClick={() => cell && onSelect?.(cell)} />;
            }),
          ])}
          <span />
          {cols.map((c, i) => <span key={c.key} className="overflow-visible whitespace-nowrap text-[10px] text-muted">{i % step === 0 ? c.label : ""}</span>)}
        </div>
      </div>
      {tip && (
        <div role="tooltip" className="pointer-events-none fixed z-50 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg" style={{ left: Math.min(tip.x + 12, window.innerWidth - 220), top: tip.y + 12 }}>
          <strong className="block">{tip.title}</strong>{tip.body}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {scale === "category"
          ? categories.map((label, i) => <span key={label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: colorOf(i) }} />{label}</span>)
          : <span className="flex items-center gap-1">0 {RAMP.map((c) => <span key={c} className="h-2.5 w-5 rounded-sm" style={{ background: c }} />)} {fmt(max, 1)} {unit} or more</span>}
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: NO_DATA }} />Not enough data</span>
      </div>
    </div>
  );
}
