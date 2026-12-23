"use client";
import { useEffect, useState } from "react";
import { colorOf, longDate, useApi } from "@/lib/api";
import { useSora } from "@/lib/state";

type Notice = { type: "health" | "anomaly" | "data" | "season"; date: string; severity: number | null; title: string; detail: string };
const KINDS = { health: "Very poor air", anomaly: "Unusual readings", data: "Missing data", season: "Seasonal" };

export default function Notifications() {
  const { meta, station, date, setDate } = useSora();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [seen, setSeen] = useState("");
  const until = date ?? meta.last;
  const { data } = useApi<Notice[]>(`/api/notifications?station=${station}&days=90&until=${until}`);
  const stamp = `${station}:${until}`;
  useEffect(() => {
    setSeen(localStorage.getItem("sora.seen") ?? "");
    setHidden(JSON.parse(localStorage.getItem("sora.hidden") ?? "[]"));
  }, []);
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const shown = (data ?? []).filter((n) => !hidden.includes(n.type));
  const toggleKind = (k: string) => {
    const next = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k];
    localStorage.setItem("sora.hidden", JSON.stringify(next));
    setHidden(next);
  };
  return (
    <div className="relative">
      <button className="field font-semibold" aria-expanded={open}
        onClick={() => { setOpen(!open); setSeen(stamp); localStorage.setItem("sora.seen", stamp); }}>
        Alerts{shown.length > 0 && seen !== stamp && <span className="ml-1.5 rounded-full bg-teal px-1.5 text-xs text-white">{shown.length}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-[70vh] w-[min(22rem,88vw)] overflow-y-auto rounded-2xl border border-line bg-white p-4 shadow-xl">
          <p className="text-sm font-bold">90 days up to {longDate(until)}</p>
          <p className="text-xs text-muted">Past events in the record, not current warnings.</p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            {Object.entries(KINDS).map(([k, label]) => (
              <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={!hidden.includes(k)} onChange={() => toggleKind(k)} />{label}</label>
            ))}
          </div>
          {shown.length === 0 && <p className="mt-4 text-sm text-muted">Nothing to report for this period.</p>}
          <ul className="mt-2 divide-y divide-line">
            {shown.map((n, i) => (
              <li key={i}>
                <button className="w-full py-2.5 text-left hover:bg-haze" onClick={() => { setDate(n.date); setOpen(false); }}>
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span className="size-2 rounded-full" style={{ background: n.severity == null ? "#51666d" : colorOf(n.severity) }} />{n.title}
                  </span>
                  <span className="block text-xs text-muted">{n.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
