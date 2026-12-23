"use client";
import { useState } from "react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { fmt, MONTHS } from "@/lib/api";

export const axis = { tick: { fontSize: 11, fill: "#51666d" }, tickLine: false, stroke: "#d5dfe2" };
const tip = { contentStyle: { borderRadius: 12, border: "1px solid #d5dfe2", fontSize: 12 } };
export type Guide = { value: number; label: string };

/** Every chart can be read as a table. */
export function ChartFrame({ title, note, rows, columns, children }: { title: string; note?: string; rows: Record<string, unknown>[]; columns: [string, string][]; children: React.ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <figure className="surface p-4">
      <figcaption className="mb-3 flex items-start justify-between gap-3">
        <span><span className="block font-bold">{title}</span>{note && <span className="block text-xs text-muted">{note}</span>}</span>
        <button className="whitespace-nowrap text-xs font-semibold text-teal underline" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>
      </figcaption>
      {table ? (
        <div className="max-h-72 overflow-auto">
          <table className="data">
            <thead><tr>{columns.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{columns.map(([k]) => <td key={k}>{typeof r[k] === "number" ? fmt(r[k] as number, 2) : String(r[k] ?? "–")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </figure>
  );
}

const guides = (list: Guide[]) => list.map((g, i) => (
  <ReferenceLine key={g.label} y={g.value} stroke="#51666d" strokeDasharray={i ? "2 3" : "6 4"} ifOverflow="extendDomain"
    label={{ value: g.label, position: "insideTopRight", fontSize: 10, fill: "#51666d" }} />
));

export function Lines({ data, x, series, unit, refs = [], band, height = 300 }: {
  data: Record<string, unknown>[]; x: string; series: { key: string; name: string; color: string; dashed?: boolean }[];
  unit: string; refs?: Guide[]; band?: { key: string; name: string; color: string }; height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
        <CartesianGrid stroke="#e8eef0" vertical={false} />
        <XAxis dataKey={x} {...axis} minTickGap={40} />
        <YAxis {...axis} width={52} />
        <Tooltip {...tip} formatter={(v) => (Array.isArray(v) ? v.map((n) => fmt(Number(n))).join(" to ") : fmt(Number(v))) + " " + unit} />
        {band && <Area dataKey={band.key} name={band.name} fill={band.color} fillOpacity={0.18} stroke="none" isAnimationActive={false} />}
        {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? "5 4" : undefined} dot={data.length < 40 ? { r: 2.5 } : false} isAnimationActive={false} />)}
        {guides(refs)}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, x, y, unit, name, color = "#0b6e75", colors, refs = [], height = 220, format }: {
  data: Record<string, unknown>[]; x: string; y: string; unit: string; name: string; color?: string;
  colors?: string[]; refs?: Guide[]; height?: number; format?: (v: number) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
        <CartesianGrid stroke="#e8eef0" vertical={false} />
        <XAxis dataKey={x} {...axis} minTickGap={8} tickFormatter={format} />
        <YAxis {...axis} width={52} />
        <Tooltip {...tip} cursor={{ fill: "#10232b0a" }} labelFormatter={format as never} formatter={(v) => `${fmt(Number(v))} ${unit}`} />
        <Bar dataKey={y} name={name} fill={color} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {colors?.map((c, i) => <Cell key={i} fill={c} />)}
        </Bar>
        {guides(refs)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export const monthLabel = (m: number) => MONTHS[m - 1];
