"use client";
import Link from "next/link";
import { useState } from "react";
import { longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";
import { PageHead, Tabs } from "@/components/controls";

type Alert = { id: string; type: "anomaly" | "episode"; station: number; date: string; end: string; pollutant: string; title: string; detail: string; status: string; note: string; updated: string | null };
type Result = { recentFrom: string; statuses: string[]; rows: Alert[]; readOnly: boolean };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Alerts() {
  const { meta, city, setStation, setDate } = useSora();
  const [when, setWhen] = useState("active");
  const [status, setStatus] = useState("any");
  const [edits, setEdits] = useState<Record<string, Partial<Alert>>>({});
  const [failed, setFailed] = useState("");
  const { data, error } = useApi<Result>(`/api/alerts?city=${city}`);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="text-muted">Collecting alerts…</p>;
  const rows = data.rows.map((r) => ({ ...r, ...edits[r.id] }))
    .filter((r) => (when === "active" ? r.end >= data.recentFrom : r.end < data.recentFrom) && (status === "any" || r.status === status));
  const save = async (alert: Alert, change: Partial<Alert>) => {
    const next = { ...alert, ...change };
    const response = await fetch("/api/alerts/case", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: next.id, status: next.status, note: next.note }) }).catch(() => null);
    if (!response?.ok) { setFailed("That change wasn't saved. Check the data service and try again."); return; }
    setFailed("");
    setEdits((e) => ({ ...e, [next.id]: { status: next.status, note: next.note, updated: new Date().toISOString() } }));
  };
  return (
    <div>
      <PageHead title="Alerts and investigations" note={`There is no live feed, so "recent" means events that reach into the last 30 days of the record (from ${longDate(data.recentFrom)}).`}>
        <Tabs label="Period" value={when} options={[["active", "Recent"], ["history", "Historical"]]} onChange={setWhen} />
        <select aria-label="Investigation status" className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="any">Any status</option>{data.statuses.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
        </select>
      </PageHead>
      {failed && <p role="alert" className="mb-2 text-sm font-semibold">{failed}</p>}
      <div className="surface overflow-x-auto">
        <table className="data">
          <thead><tr><th>Date</th><th>Station</th><th>Alert</th><th>Evidence</th><th>Status</th><th>Note</th></tr></thead>
          <tbody>{rows.slice(0, 200).map((r) => (
            <tr key={r.id}>
              <td>{longDate(r.date)}{r.end !== r.date && <span className="block text-muted">to {longDate(r.end)}</span>}</td>
              <td>{meta.stations.find((s) => s.id === r.station)!.name}</td><td className="font-semibold">{r.title}<span className="block"><Link className="font-semibold text-teal underline" href={`/analyst/anomalies?pollutant=${r.pollutant}`} onClick={() => { setStation(r.station); setDate(r.date); }}>Investigate</Link></span></td><td><span className="block min-w-48 whitespace-normal">{r.detail}</span></td>
              <td><select aria-label="Status" disabled={data.readOnly} className="field disabled:opacity-60" value={r.status} onChange={(e) => save(r, { status: e.target.value })}>{data.statuses.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></td>
              <td><input aria-label="Note" disabled={data.readOnly} className="field w-32 disabled:opacity-60" maxLength={1000} defaultValue={r.note} placeholder="Add a note" onBlur={(e) => e.target.value !== r.note && save(r, { note: e.target.value })} /></td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-muted">No alerts match. Try the other period or any status.</p>}
      </div>
      <p className="mt-2 text-xs text-muted">{rows.length > 200 ? `Newest 200 of ${rows.length} shown. Narrow by city or status. ` : `${rows.length} alerts. `}{data.readOnly ? "Status and notes are read-only on the public site." : "Status and notes are saved on this computer and survive data rebuilds."}</p>
    </div>
  );
}
