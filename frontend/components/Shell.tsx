"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSora } from "@/lib/state";
import { longDate } from "@/lib/api";
import Notifications from "./Notifications";

const EVERYDAY = [["/", "The day"], ["/history", "History"], ["/pollutants", "Pollutants"], ["/explore", "City in 3D"]];
const ANALYST: [string, [string, string][]][] = [
  ["Overview", [["/analyst", "Environmental overview"]]],
  ["Monitoring", [["/analyst/stations", "Stations and readings"], ["/analyst/compare", "Compare cities and stations"], ["/analyst/explore", "City in 3D"]]],
  ["Analytics", [["/analyst/heatmap", "Heatmap"], ["/analyst/trends", "Trends"], ["/analyst/seasonal", "Seasonal"], ["/analyst/statistics", "Distribution and correlation"]]],
  ["Intelligence", [["/analyst/anomalies", "Anomalies"], ["/analyst/forecast", "Forecast"], ["/analyst/insights", "Insights"]]],
  ["Alerts", [["/analyst/alerts", "Alerts and investigations"]]],
  ["Data", [["/analyst/quality", "Data quality"]]],
];

export function StationSelect() {
  const { meta, station, setStation } = useSora();
  const cities = [...new Set(meta.stations.map((s) => s.city))];
  return (
    <select aria-label="Monitoring station" className="field min-w-0 flex-1 text-ellipsis md:max-w-56 md:flex-none" value={station} onChange={(e) => setStation(Number(e.target.value))}>
      {cities.map((city) => (
        <optgroup key={city} label={city}>
          {meta.stations.filter((s) => s.city === city).map((s) => <option key={s.id} value={s.id}>{s.name}, {s.city}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

function CitySelect() {
  const { meta, city, setCity } = useSora();
  return (
    <select aria-label="City" className="field" value={city} onChange={(e) => setCity(e.target.value)}>
      <option value="All">All cities</option>
      {[...new Set(meta.stations.map((s) => s.city))].map((c) => <option key={c}>{c}</option>)}
    </select>
  );
}

/** The one way between modes: same place and same look on every screen. */
function ModeButton({ analyst }: { analyst: boolean }) {
  return (
    <Link href={analyst ? "/" : "/analyst"} className="shrink-0 whitespace-nowrap rounded-full bg-teal px-4 py-2 text-sm font-bold text-white transition hover:bg-ink">
      <span aria-hidden className="mr-1.5">⇄</span>{analyst ? "Everyday mode" : "Analyst mode"}
    </Link>
  );
}

const pill = (on: boolean) => `whitespace-nowrap rounded-full px-3 py-1.5 transition ${on ? "bg-ink text-white" : "text-muted hover:bg-white hover:text-ink"}`;

function Header({ analyst, path, menu, onMenu }: { analyst: boolean; path: string; menu?: boolean; onMenu?: () => void }) {
  return (
    <header className="sticky top-0 z-30 shrink-0 p-3">
      <div className="glass mx-auto flex max-w-[92rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl px-4 py-2">
        <Link href={analyst ? "/analyst" : "/"} className="order-1 text-lg font-extrabold tracking-tight">SORA</Link>
        <span className="order-1 rounded-full bg-ink/5 px-2.5 py-1 text-xs font-bold text-muted">{analyst ? "Analyst" : "Everyday"}</span>
        {analyst ? (
          <button className="field order-1 font-semibold lg:hidden" aria-expanded={menu} onClick={onMenu}>Menu</button>
        ) : (
          <nav aria-label="Main" className="order-4 flex w-full gap-1 overflow-x-auto text-sm font-semibold [scrollbar-width:none] xl:order-2 xl:w-auto">
            {EVERYDAY.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={pill(path === href)}>{label}</Link>)}
          </nav>
        )}
        <div className="order-3 flex w-full min-w-0 items-center gap-2 md:order-2 md:ml-auto md:w-auto xl:order-3">
          {analyst && <CitySelect />}<StationSelect /><Notifications />
        </div>
        <div className="order-2 ml-auto md:order-3 md:ml-0 xl:order-4"><ModeButton analyst={analyst} /></div>
      </div>
    </header>
  );
}

function Workspace({ path, children }: { path: string; children: React.ReactNode }) {
  const { meta } = useSora();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [path]);
  return (
    <>
      <Header analyst path={path} menu={menu} onMenu={() => setMenu(!menu)} />
      <div className="mx-auto flex max-w-[92rem] flex-col gap-3 px-3 pb-6 lg:flex-row lg:items-start">
        <aside className={`${menu ? "block" : "hidden"} glass rounded-3xl p-3 lg:sticky lg:top-[5.25rem] lg:block lg:max-h-[calc(100dvh-6rem)] lg:w-52 lg:shrink-0 lg:overflow-y-auto`}>
          <nav aria-label="Workspace">
            {ANALYST.map(([title, links]) => (
              <div key={title} className="mb-2 last:mb-0">
                <p className="px-3 text-[11px] font-bold text-muted">{title}</p>
                {links.map(([href, label]) => (
                  <Link key={href} href={href} aria-current={href === path ? "page" : undefined}
                    className={`block rounded-full px-3 py-1 text-[13px] font-semibold transition ${href === path ? "bg-ink text-white" : "hover:bg-white"}`}>{label}</Link>
                ))}
              </div>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1">
          {children}
          <p className="mt-6 border-t border-line pt-3 text-xs text-muted">Records from {longDate(meta.first)} to {longDate(meta.last)}. Not live. Station positions are approximate. The index is SORA&apos;s own, using CPCB breakpoints.</p>
        </main>
      </div>
    </>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { meta } = useSora();
  if (path.startsWith("/analyst")) return <Workspace path={path}>{children}</Workspace>;
  if (path === "/") return (
    // On a desktop the home page is exactly one window tall: header, then the two panels share the rest.
    <div className="flex flex-col lg:h-dvh lg:min-h-[30rem]">
      <Header analyst={false} path={path} />
      <main className="mx-auto w-full max-w-[92rem] px-3 pb-3 lg:min-h-0 lg:flex-1">{children}</main>
    </div>
  );
  return (
    <>
      <Header analyst={false} path={path} />
      <main className="mx-auto max-w-6xl px-4 pb-8">{children}</main>
      <footer className="mx-auto max-w-6xl border-t border-line px-4 py-4 text-xs leading-relaxed text-muted">
        Station records, {longDate(meta.first)} to {longDate(meta.last)}; nothing is live. Positions are approximate (OpenStreetMap). Thresholds: {meta.sources.join("; ")}. The index is SORA&apos;s own calculation, not an official bulletin.
      </footer>
    </>
  );
}
