/**
 * The app's data source: static files in public/data, produced by `python -m sora.export`.
 * Ratings, wording, advice, anomalies and forecasts are looked up, never made here. This file only
 * filters and averages the recorded values for the ranges a person picks.
 */
type Num = number | null;
type Daily = Record<string, Num[]> & { lead: unknown[] };
type Hourly = Record<string, Num[]> & { ts: string[] };
/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export type Loader = (path: string) => Promise<Any>;
let load: Loader = async (path) => {
  const response = await fetch(`/data/${path}.json`);
  if (!response.ok) throw new Error("A data file is missing. Run the data export, then reload.");
  return response.json();
};
const files = new Map<string, Promise<Any>>();
export function setLoader(next: Loader) { load = next; files.clear(); }
const file = <T = Any>(path: string): Promise<T> => {
  if (!files.has(path)) files.set(path, load(path).catch((e) => { files.delete(path); throw e; }));
  return files.get(path)!;
};

const DAY = 86400000;
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SEASONS: [string, number[]][] = [["Winter (Jan–Feb)", [1, 2]], ["Pre-monsoon (Mar–May)", [3, 4, 5]], ["Monsoon (Jun–Sep)", [6, 7, 8, 9]], ["Post-monsoon (Oct–Dec)", [10, 11, 12]]];
const STATUSES = ["new", "investigating", "explained", "dismissed"];
const CASES_KEY = "sora.cases";

const time = (d: string) => Date.parse(d + "T00:00:00Z");
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(time(d) + n * DAY);
const span = (a: string, b: string) => Array.from({ length: Math.max(0, Math.round((time(b) - time(a)) / DAY) + 1) }, (_, i) => addDays(a, i));
const months = (a: string, b: string) => {
  const out: string[] = [];
  for (let m = a.slice(0, 7); m <= b.slice(0, 7); m = iso(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).slice(0, 7)) out.push(m);
  return out;
};
const round = (v: Num | undefined, digits = 2): Num => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits);
const present = (values: Num[]) => values.filter((v): v is number => v != null);
const mean = (values: Num[]): Num => { const p = present(values); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : null; };
function quantile(sorted: number[], q: number) {
  const at = (sorted.length - 1) * q, low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}

function categoryOf(meta: Any, key: string, value: number) {
  const bp: number[] = meta.breakpoints[key], bands: number[] = meta.indexBands;
  let index = 500;
  for (let i = 0; i < 6; i++) if (value <= bp[i + 1]) { index = bands[i] + ((bands[i + 1] - bands[i]) * (value - bp[i])) / (bp[i + 1] - bp[i]); break; }
  const band = bands.slice(1).findIndex((upper) => index <= upper);
  return band < 0 ? 5 : band;
}

function describe(meta: Any, values: Num[], key: string) {
  const s = present(values).sort((a, b) => a - b);
  if (!s.length) return { n: 0, days: values.length };
  const average = mean(s)!;
  const sd = s.length > 1 ? Math.sqrt(s.reduce((a, v) => a + (v - average) ** 2, 0) / (s.length - 1)) : null;
  const limits = meta.pollutants.find((p: Any) => p.key === key);
  return {
    n: s.length, days: values.length, mean: round(average), sd: round(sd), min: round(s[0]), max: round(s[s.length - 1]),
    ...Object.fromEntries([5, 25, 50, 75, 95].map((q) => [`p${q}`, round(quantile(s, q / 100))])),
    aboveWho: limits.who == null ? null : s.filter((v) => v > limits.who).length,
    aboveNaaqs: limits.naaqs == null ? null : s.filter((v) => v > limits.naaqs).length,
  };
}

function histogram(values: Num[], bins = 30) {
  const s = present(values).sort((a, b) => a - b);
  if (s.length < 2) return [];
  const top = quantile(s, 0.99) || 1, counts = new Array(bins).fill(0);
  for (const v of s) counts[Math.min(bins - 1, Math.floor((Math.min(v, top) / top) * bins))]++;
  return counts.map((count, i) => ({ from: round((top * i) / bins), to: round((top * (i + 1)) / bins), count }));
}

/** Average ranks, ties shared, blanks left blank. */
function ranks(values: Num[]): Num[] {
  const order = values.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => p[0] != null).sort((a, b) => a[0] - b[0]);
  const out: Num[] = values.map(() => null);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && order[j][0] === order[i][0]) j++;
    for (let k = i; k < j; k++) out[order[k][1]] = (i + j + 1) / 2;
    i = j;
  }
  return out;
}

function correlations(columns: Record<string, Num[]>, keys: string[]) {
  const ranked = Object.fromEntries(keys.map((k) => [k, ranks(columns[k])]));
  return keys.flatMap((a) => keys.map((b) => {
    const pairs: [number, number][] = [];
    ranked[a].forEach((x, i) => { const y = ranked[b][i]; if (x != null && y != null) pairs.push([x, y]); });
    let r: Num = null;
    if (pairs.length >= 60) {
      const mx = mean(pairs.map((p) => p[0]))!, my = mean(pairs.map((p) => p[1]))!;
      let xy = 0, xx = 0, yy = 0;
      for (const [x, y] of pairs) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
      r = xx && yy ? xy / Math.sqrt(xx * yy) : null;
    }
    return { a, b, r: round(r), n: pairs.length };
  }));
}

function cell(meta: Any, r: string, c: string, key: string, value: Num | undefined, n: number, extra: object = {}) {
  const v = round(value ?? null);
  return { r, c, value: v, category: v == null ? null : categoryOf(meta, key, v), n, ...extra };
}

export function saveCase(id: string, status: string, note: string) {
  const all = JSON.parse(localStorage.getItem(CASES_KEY) ?? "{}");
  all[id] = { status, note: note.slice(0, 1000), updated: new Date().toISOString() };
  localStorage.setItem(CASES_KEY, JSON.stringify(all));
}

export async function query(url: string): Promise<Any> {
  const { pathname, searchParams: q } = new URL(url, "http://local");
  const route = pathname.replace("/api/", "");
  const meta = await file("meta");
  if (route === "meta") return meta;

  const station = Number(q.get("station") ?? 0);
  const info = meta.stations.find((s: Any) => s.id === station);
  if (q.has("station") && !info) throw new Error("Unknown station");
  const key = q.get("pollutant") ?? "pm25";
  const spec = meta.pollutants.find((p: Any) => p.key === key);
  if (!spec) throw new Error("Unknown pollutant");
  const city = q.get("city") ?? "All";
  const inCity = (c: string) => meta.stations.filter((s: Any) => c === "All" || s.city === c);
  const name = (id: number) => meta.stations.find((s: Any) => s.id === id).name;
  let a = q.get("start") || meta.first, b = q.get("end") || meta.last;
  if (a < meta.first) a = meta.first;
  if (b > meta.last) b = meta.last;

  const daily = (id: number) => file<Daily>(`daily/${id}`);
  const index = (d: string) => Math.round((time(d) - time(meta.first)) / DAY);
  const slice = (values: Num[]) => values.slice(index(a), index(b) + 1);
  const hourly = async (id: number, from: string, to: string) => Promise.all(months(from, to).map((m) => file<Hourly>(`hourly/${id}/${m}`)));
  const known = (d: string) => { if (!(d >= meta.first && d <= meta.last)) throw new Error("No record for that date"); return d; };

  switch (route) {
    case "day": {
      let date = q.get("date") ?? "";
      if (!date) {
        const { aqi } = await daily(station);
        let i = aqi.length - 1;
        while (i > 0 && aqi[i] == null) i--;
        date = addDays(meta.first, i);
      }
      known(date);
      const month = await file(`day/${station}/${date.slice(0, 7)}`);
      return { ...month[date], assumptions: meta.assumptions };
    }
    case "typical": return (await file(`typical/${station}`))[q.get("date")!.slice(5)];
    case "calendar": return file(`calendar/${station}-${key}`);
    case "forecast": return file(`forecast/${station}`);
    case "quality": return file("quality");
    case "summary": return file(`summary/${city}`);
    case "insights": return file(`insights/${city}`);
    case "anomalies": {
      const rows = (await file<Any[]>("anomalies")).filter((r) => (!q.has("station") || r.station_id === station) && (!q.has("pollutant") || r.pollutant === key) && r.date >= a && r.date <= b);
      return { method: meta.anomalyMethod, total: rows.length, rows: rows.slice(0, 500) };
    }
    case "alerts": {
      const saved = JSON.parse((typeof localStorage === "undefined" ? null : localStorage.getItem(CASES_KEY)) ?? "{}");
      const ids = new Set(inCity(city).map((s: Any) => s.id));
      const rows = (await file<Any[]>("alerts")).filter((r) => ids.has(r.station) && r.date <= b && r.end >= a)
        .map((r) => ({ ...r, ...(saved[r.id] ?? { status: "new", note: "", updated: null }) }));
      return { recentFrom: addDays(meta.last, -29), statuses: STATUSES, rows, readOnly: false };
    }
    case "notifications": {
      const end = q.get("until") || meta.last, start = addDays(end, -Number(q.get("days") ?? 90));
      const out = (await file<Any[]>(`notices/${station}`)).filter((n) => n.date <= end && n.end >= start);
      const usual = (await file(`typical/${station}`))[end.slice(5)];
      if (usual.available) out.push({ type: "season", date: end, severity: usual.category, title: "Usual for this time of year",
        detail: `Past years around ${+end.slice(8)} ${MONTH[+end.slice(5, 7) - 1]} had a typical PM2.5 of ${usual.median.toFixed(0)} µg/m³.` });
      return out;
    }
    case "overview": {
      const date = known(q.get("date") || meta.last), i = index(date);
      const found = await file<Any[]>("anomalies");
      const rows = await Promise.all(meta.stations.map(async (s: Any) => {
        const d = await daily(s.id);
        return { station: s.id, aqi: d.aqi[i], category: d.category[i], lead: d.lead[i],
          ...Object.fromEntries(meta.pollutants.map((p: Any) => [p.key, round(d[p.key][i])])),
          anomalies: found.filter((r) => r.station_id === s.id && r.date === date).length };
      }));
      return { date, rows };
    }
    case "field": {
      const values: Record<string, Num[]> = {}, categories: Record<string, Num[]> = {};
      for (const s of inCity(city)) {
        values[s.id] = (await daily(s.id))[key].map((v) => round(v));
        categories[s.id] = values[s.id].map((v) => (v == null ? null : categoryOf(meta, key, v)));
      }
      return { dates: span(meta.first, meta.last), values, categories };
    }
    case "series": {
      const ids = q.getAll("stations").map(Number).slice(0, 4), res = q.get("res") ?? "daily";
      const rows = new Map<string, Any>();
      const put = (date: string, id: number, v: Num) => { if (!rows.has(date)) rows.set(date, { date }); rows.get(date)[id] = round(v); };
      for (const id of ids) {
        if (res === "hourly") {
          if ((time(b) - time(a)) / DAY > 31) throw new Error("Hourly view covers at most 31 days");
          for (const part of await hourly(id, a, b)) part.ts.forEach((t, i) => { if (t.slice(0, 10) >= a && t.slice(0, 10) <= b) put(`${t}:00`, id, part[key][i]); });
        } else {
          const values = slice((await daily(id))[key]), dates = span(a, b);
          if (res === "monthly") {
            for (const m of months(a, b)) {
              const inMonth = values.filter((_, i) => dates[i].startsWith(m));
              put(`${m}-01`, id, present(inMonth).length >= 15 ? mean(inMonth) : null);
            }
          } else values.forEach((v, i) => put(dates[i], id, v));
        }
      }
      return [...rows.values()].sort((x, y) => x.date.localeCompare(y.date));
    }
    case "stats": {
      const d = await daily(station), variables = ["pm25", "pm10", "no2", "so2", "co", "o3", "temp", "rh", "wind"];
      const values = slice(d[key]);
      return { summary: describe(meta, values, key), histogram: histogram(values),
        correlations: correlations(Object.fromEntries(variables.map((v) => [v, slice(d[v])])), variables) };
    }
    case "investigate": {
      const date = known(q.get("date")!), i = index(date);
      const d = await daily(station);
      const [part] = await hourly(station, date, date);
      const names = [...meta.pollutants.map((p: Any) => p.key), "temp", "rh", "wind", "qc"];
      const hours = part.ts.flatMap((t, h) => (t.startsWith(date) ? [{ ts: `${t.slice(11)}:00`, ...Object.fromEntries(names.map((n) => [n, part[n][h]])) }] : []));
      const usual = (await file(`typical/${station}`))[date.slice(5)].weather;
      return { date, value: round(d[key][i]), validHours: d[`n_${key}`][i] ?? 0, hours,
        peers: await Promise.all(inCity(info.city).map(async (s: Any) => ({ station: s.id, value: round((await daily(s.id))[key][i]) }))),
        weather: ["temp", "rh", "wind", "rain"].map((k) => ({ key: k, value: round(d[k][i], 1), typical: usual[k] })) };
    }
    case "heatmap": {
      const mode = q.get("mode") ?? "stations";
      if (a > b) throw new Error("The start date is after the end date");
      const dates = span(a, b), cells: Any[] = [];
      let rows: { key: string; label: string }[] = [], cols: { key: string; label: string }[] = [], rule = "";
      const monthLabel = (m: string) => `${MONTH[+m.slice(5, 7) - 1].slice(0, 3)} ${+m.slice(2, 4)}`;
      if (mode === "stations") {
        const byDay = dates.length <= 63;
        const buckets = byDay ? dates : months(a, b).map((m) => `${m}-01`);
        cols = buckets.map((t) => ({ key: t, label: byDay ? `${+t.slice(8)} ${MONTH[+t.slice(5, 7) - 1].slice(0, 3)}` : monthLabel(t) }));
        rule = byDay ? "A value needs 16 valid hours." : "A month needs 15 valid days.";
        for (const s of inCity(city)) {
          rows.push({ key: String(s.id), label: s.name });
          const values = slice((await daily(s.id))[key]);
          if (byDay) buckets.forEach((t, i) => cells.push(cell(meta, String(s.id), t, key, values[i], values[i] == null ? 0 : 1, { station: s.id, date: t })));
          else for (const t of buckets) {
            const part = present(values.filter((_, i) => dates[i].startsWith(t.slice(0, 7))));
            cells.push(cell(meta, String(s.id), t, key, part.length >= 15 ? mean(part) : null, part.length, { station: s.id }));
          }
        }
      } else if (mode === "calendar") {
        const values = slice((await daily(station))[key]);
        cols = Array.from({ length: 31 }, (_, i) => ({ key: String(i + 1), label: String(i + 1) }));
        rows = months(a, b).map((m) => ({ key: m, label: `${MONTH[+m.slice(5, 7) - 1].slice(0, 3)} ${m.slice(0, 4)}` }));
        dates.forEach((t, i) => cells.push(cell(meta, t.slice(0, 7), String(+t.slice(8)), key, values[i], values[i] == null ? 0 : 1, { station, date: t })));
        rule = "A day needs 16 valid hours.";
      } else if (mode === "diurnal") {
        const grid = new Map<string, { sum: number; count: number }>();
        for (const part of await hourly(station, a, b)) part.ts.forEach((t, i) => {
          const day = t.slice(0, 10);
          if (day < a || day > b || ((part.qc[i] ?? 0) & 1)) return;
          const k = `${+t.slice(5, 7)}|${+t.slice(11)}`, g = grid.get(k) ?? { sum: 0, count: 0 }, v = part[key][i];
          if (v != null) { g.sum += v; g.count++; }
          grid.set(k, g);
        });
        rows = MONTH.map((m, i) => ({ key: String(i + 1), label: m.slice(0, 3) }));
        cols = Array.from({ length: 24 }, (_, h) => ({ key: String(h), label: String(h) }));
        for (const [k, g] of grid) { const [m, h] = k.split("|"); cells.push(cell(meta, m, h, key, g.count >= 10 ? g.sum / g.count : null, g.count, { station })); }
        cells.sort((x, y) => x.r - y.r || x.c - y.c);
        rule = "A cell needs 10 hourly readings. Hourly values are coloured on the daily scale.";
      } else {
        cols = SEASONS.map(([label], i) => ({ key: String(i), label }));
        for (const s of inCity(city)) {
          const values = slice((await daily(s.id))[key]);
          for (const year of [...new Set(dates.map((t) => t.slice(0, 4)))]) {
            const id = `${s.id}-${year}`;
            rows.push({ key: id, label: `${name(s.id)} ${year}` });
            SEASONS.forEach(([, inSeason], i) => {
              const part = values.filter((_, j) => dates[j].startsWith(year) && inSeason.includes(+dates[j].slice(5, 7)));
              const n = present(part).length;
              cells.push(cell(meta, id, String(i), key, n >= 0.5 * Math.max(part.length, 1) && n >= 20 ? mean(part) : null, n, { station: s.id }));
            });
          }
        }
        rule = "A season needs at least 20 valid days and half of the days in range.";
      }
      return { mode, rows, cols, cells, rule };
    }
    case "compare": {
      const dates = span(a, b), stations = [], cities = [], cells: Any[] = [];
      for (const s of meta.stations) stations.push({ station: s.id, ...describe(meta, slice((await daily(s.id))[key]), key) });
      const names: string[] = [...new Set<string>(meta.stations.map((s: Any) => s.city))];
      for (const c of names) {
        const columns = await Promise.all(inCity(c).map(async (s: Any) => slice((await daily(s.id))[key])));
        // City value per day = mean of the stations that reported that day.
        const values = dates.map((_, i) => mean(columns.map((col) => col[i])));
        cities.push({ city: c, stations: columns.length, ...describe(meta, values, key) });
        for (const m of months(a, b)) {
          const part = present(values.filter((_, i) => dates[i].startsWith(m)));
          cells.push(cell(meta, c, `${m}-01`, key, part.length >= 15 ? mean(part) : null, part.length));
        }
      }
      return { stations, cities, cells, rows: names.map((c) => ({ key: c, label: c })),
        cols: months(a, b).map((m) => ({ key: `${m}-01`, label: `${MONTH[+m.slice(5, 7) - 1].slice(0, 3)} ${+m.slice(2, 4)}` })) };
    }
    default: throw new Error("Unknown data request");
  }
}

/** Daily values for one station as CSV, built in the browser. */
export async function dailyCsv(station: number, start: string, end: string) {
  const meta = await file("meta"), d = await file<Daily>(`daily/${station}`);
  const columns = Object.keys(d);
  const lines = span(meta.first, meta.last).flatMap((date, i) =>
    date >= start && date <= end ? [[date, ...columns.map((c) => d[c][i] ?? "")].join(",")] : []);
  return [["date", ...columns].join(","), ...lines].join("\n");
}
