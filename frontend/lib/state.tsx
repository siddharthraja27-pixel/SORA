"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Meta, useApi } from "./api";

type Ctx = {
  meta: Meta; station: number; setStation: (id: number) => void; date: string | null; setDate: (d: string | null) => void;
  city: string; setCity: (c: string) => void;
};
const Context = createContext<Ctx | null>(null);
export const useSora = () => useContext(Context)!;

export function SoraProvider({ children }: { children: React.ReactNode }) {
  const { data: meta, error } = useApi<Meta>("/api/meta");
  const [station, setStationState] = useState<number | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [city, setCityState] = useState("All");

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setStationState(Number(query.get("station") ?? localStorage.getItem("sora.station")) || 301);
    setDate(query.get("date"));
  }, []);

  if (error) return <p role="alert" className="p-10 text-lg">{error}</p>;
  if (!meta || !station) return <p className="p-10 text-muted">Loading station records…</p>;
  const known = meta.stations.find((s) => s.id === station) ?? meta.stations[0];

  const setStation = (id: number) => {
    localStorage.setItem("sora.station", String(id));
    setStationState(id);
    const next = meta.stations.find((s) => s.id === id)!;
    if (city !== "All" && next.city !== city) setCityState(next.city);
  };
  // Choosing a city keeps the station selector inside it.
  const setCity = (c: string) => {
    setCityState(c);
    if (c !== "All" && known.city !== c) {
      const first = meta.stations.find((s) => s.city === c)!.id;
      localStorage.setItem("sora.station", String(first));
      setStationState(first);
    }
  };
  return <Context.Provider value={{ meta, station: known.id, setStation, date, setDate, city, setCity }}>{children}</Context.Provider>;
}
