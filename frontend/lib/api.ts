"use client";
import { useEffect, useState } from "react";

export type Pollutant = { key: string; label: string; name: string; unit: string; plain: string; who: number | null; naaqs: number | null; whoAnnual: number | null; naaqsAnnual: number | null };
export type Station = { id: number; name: string; city: string; agency: string; lat: number; lon: number; coverage: number; lastDay: string | null; missing: string[] };
export type Meta = { stations: Station[]; first: string; last: string; categories: string[]; pollutants: Pollutant[]; sources: string[] };
export type Reading = { pollutant: string; label: string; name: string; unit: string; plain: string; value: number; who: number | null; naaqs: number | null; sentence: string };
export type Day = {
  date: string; station: number; headline: string; category: number | null; categoryName: string | null; aqi: number | null;
  lead: string | null; explanation: string; readings: Reading[]; hours: Record<string, number>;
  recommendations: { id: string; key: string; group: "activity" | "other"; headline: string | null; activity: string; level: number; verdict: string; advice: string }[];
  weather: { temp: number | null; rh: number | null; wind: number | null; rain: number | null };
  assumptions: string[]; recent: { date: string; pm25: number | null; category: number | null }[];
};
export type Typical = { available: boolean; median: number; category: number; days: number; years: number[]; shareByCategory: number[]; hours: { hour: number; pm25: number }[]; best: { cleanest: number; dirtiest: number; sentence: string } | null };
export type Calendar = {
  days: { date: string; value: number | null; category: number | null }[];
  monthly: { year: number; month: number; mean: number | null; days: number }[];
  years: { year: number; mean: number | null; days: number; coverage: number; comparable: boolean; matched: number | null }[];
  matchedDays: number; yearSentence: string; season: { sentence: string; profile: { month: number; mean: number | null; years: number }[] };
};

const cache = new Map<string, unknown>();

export function useApi<T>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data?: T; error?: string }>({ url: null });
  useEffect(() => {
    if (!url) return;
    if (cache.has(url)) { setState({ url, data: cache.get(url) as T }); return; }
    const abort = new AbortController();
    fetch(url, { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status >= 500 ? "The SORA data service isn't responding. Start the API, then reload." : (await r.json()).detail);
        return r.json();
      })
      .then((data) => { cache.set(url, data); setState({ url, data }); })
      .catch((e) => { if (e.name !== "AbortError") setState({ url, error: e.message }); });
    return () => abort.abort();
  }, [url]);
  const current = state.url === url;
  // Previous data stays on screen while the next request loads, so controls don't make the page jump.
  return { data: state.data, error: current ? state.error : undefined, loading: !!url && !current };
}

// Presentation constants: colour and date formatting only.
export const CATEGORY_COLORS = ["#2e9e6a", "#8db53c", "#e2b007", "#e9782b", "#d3403a", "#8c2340"];
export const SERIES_COLORS = ["#00939d", "#d9691f", "#7a4fbf"];
export const NO_DATA = "#dde5e7";
export const colorOf = (c: number | null | undefined) => (c == null ? NO_DATA : CATEGORY_COLORS[c]);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const longDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const fmt = (v: number | null | undefined, digits?: number) => (v == null ? "–" : v.toLocaleString("en-IN", { maximumFractionDigits: digits ?? (v < 10 ? 2 : 0) }));
