"""Workspace analytics: heatmaps, city summaries, comparisons, insights and alerts."""
import pandas as pd

from . import interpret, stats
from .notify import _runs
from .standards import CATEGORIES, POLLUTANTS, category_of
from .stations import STATIONS

MONTH = interpret.MONTHS
# India Meteorological Department seasons.
SEASONS = [("Winter (Jan–Feb)", (1, 2)), ("Pre-monsoon (Mar–May)", (3, 4, 5)),
           ("Monsoon (Jun–Sep)", (6, 7, 8, 9)), ("Post-monsoon (Oct–Dec)", (10, 11, 12))]
num = stats.clean_number
HEAT_MODES = ["stations", "calendar", "diurnal", "seasonal"]


def city_stations(city):
    return [s for s, v in STATIONS.items() if city in (None, "All", v[1])]


def _cell(r, c, key, value, n, **extra):
    v = num(value)
    return {"r": r, "c": c, "value": v, "category": None if v is None else category_of(key, v), "n": int(n), **extra}


def heatmap(store, mode, key, city, station, a, b):
    """One grid per mode. A cell needs a minimum number of readings before it shows a value."""
    cells, rows, cols = [], [], []
    if mode == "stations":
        ids = city_stations(city)
        daily = (b - a).days <= 62
        buckets = pd.date_range(a, b, freq="D") if daily else pd.date_range(a.replace(day=1), b, freq="MS")
        cols = [{"key": str(t.date()), "label": f"{t.day} {MONTH[t.month - 1][:3]}" if daily
                 else f"{MONTH[t.month - 1][:3]} {t.year % 100}"} for t in buckets]
        rows = [{"key": str(s), "label": STATIONS[s][0]} for s in ids]
        need = "A value needs 16 valid hours." if daily else "A month needs 15 valid days."
        for s in ids:
            series = store.by_station[s].loc[a:b, key]
            if daily:
                for t in buckets:
                    v = series.get(t)
                    cells.append(_cell(str(s), str(t.date()), key, v, pd.notna(v), station=s, date=str(t.date())))
            else:
                for t in buckets:
                    part = series[(series.index.year == t.year) & (series.index.month == t.month)].dropna()
                    cells.append(_cell(str(s), str(t.date()), key, part.mean() if len(part) >= 15 else None, len(part),
                                       station=s))
    elif mode == "calendar":
        series = store.by_station[station].loc[a:b, key]
        cols = [{"key": str(d), "label": str(d)} for d in range(1, 32)]
        months = pd.date_range(a.replace(day=1), b, freq="MS")
        rows = [{"key": f"{t:%Y-%m}", "label": f"{MONTH[t.month - 1][:3]} {t.year}"} for t in months]
        for t, v in series.items():
            cells.append(_cell(f"{t:%Y-%m}", str(t.day), key, v, pd.notna(v), station=station, date=str(t.date())))
        need = "A day needs 16 valid hours."
    elif mode == "diurnal":
        hourly = store.hourly(station, a, b + pd.Timedelta(days=1))
        hourly = hourly[(hourly.qc & 1) == 0]
        grid = hourly.groupby([hourly.ts.dt.month, hourly.ts.dt.hour])[key].agg(["mean", "count"])
        rows = [{"key": str(m), "label": MONTH[m - 1][:3]} for m in range(1, 13)]
        cols = [{"key": str(h), "label": str(h)} for h in range(24)]
        for (m, h), r in grid.iterrows():
            cells.append(_cell(str(m), str(h), key, r["mean"] if r["count"] >= 10 else None, r["count"], station=station))
        need = "A cell needs 10 hourly readings. Hourly values are coloured on the daily scale."
    else:  # seasonal
        ids = city_stations(city)
        cols = [{"key": str(i), "label": label} for i, (label, _) in enumerate(SEASONS)]
        for s in ids:
            series = store.by_station[s].loc[a:b, key]
            for year in sorted(series.index.year.unique()):
                rows.append({"key": f"{s}-{year}", "label": f"{STATIONS[s][0]} {year}"})
                for i, (_, months) in enumerate(SEASONS):
                    part = series[(series.index.year == year) & series.index.month.isin(months)]
                    enough = part.count() >= 0.5 * max(len(part), 1) and part.count() >= 20
                    cells.append(_cell(f"{s}-{year}", str(i), key, part.mean() if enough else None, part.count(),
                                       station=s))
        need = "A season needs at least 20 valid days and half of the days in range."
    return {"mode": mode, "rows": rows, "cols": cols, "cells": cells, "rule": need}


def alerts(store, city, a, b):
    """Anomalous days and very-poor episodes, newest first."""
    out = []
    ids = city_stations(city)
    found = store.anomalies[store.anomalies.station_id.isin(ids) & store.anomalies.date.between(a, b)]
    for r in found.itertuples():
        spec = POLLUTANTS[r.pollutant]
        out.append({"id": f"anomaly:{r.station_id}:{r.date.date()}:{r.pollutant}", "type": "anomaly",
                    "station": int(r.station_id), "date": str(r.date.date()), "end": str(r.date.date()),
                    "pollutant": r.pollutant, "title": f"Unusual {spec['label']}",
                    "detail": f"{num(r.value)} {spec['unit']} against a typical {num(r.typical)}; z {r.z:.1f}; {r.scope}"})
    for s in ids:
        daily = store.by_station[s]
        for first, last, length in _runs((daily.category >= 4).fillna(False)):
            if first <= b and last >= a:
                worst = int(daily.category[first:last].max())
                out.append({"id": f"episode:{s}:{first.date()}", "type": "episode", "station": s,
                            "date": str(first.date()), "end": str(last.date()), "pollutant": "pm25",
                            "title": f"Very poor or worse air, {length} day{'s' if length > 1 else ''}",
                            "detail": f"Worst: {CATEGORIES[worst].lower()}, index {int(daily.aqi[first:last].max())}"})
    return sorted(out, key=lambda x: x["end"], reverse=True)


def changes(store, city, keys=("pm25", "pm10", "no2", "so2", "co", "o3")):
    """Like-for-like changes of 10% or more between the first and last comparable year."""
    out = []
    for s in city_stations(city):
        for key in keys:
            result = stats.yearly(store.by_station[s][key])
            rows = [r for r in result["years"] if r["matched"]]
            if len(rows) < 2 or result["matchedDays"] < 180:
                continue
            first, last = rows[0], rows[-1]
            pct = (last["matched"] - first["matched"]) / first["matched"] * 100
            if abs(pct) >= 10:
                out.append({"station": s, "pollutant": key, "from": first["year"], "to": last["year"],
                            "before": first["matched"], "after": last["matched"], "percent": round(pct),
                            "days": result["matchedDays"]})
    return sorted(out, key=lambda x: -abs(x["percent"]))


def summary(store, city, last):
    ids = city_stations(city)
    start = last - pd.Timedelta(days=29)
    prior = (start - pd.DateOffset(years=1), last - pd.DateOffset(years=1))
    pollutants = []
    for key in POLLUTANTS:
        recent_parts = {s: store.by_station[s].loc[start:last, key] for s in ids}
        prior_parts = {s: store.by_station[s].loc[prior[0]:prior[1], key] for s in ids}
        current = [p.mean() for p in recent_parts.values() if p.count() >= 20]
        now = num(sum(current) / len(current)) if current else None
        # The change uses only stations measured in both periods, so a station dropping out can't move it.
        both = [s for s in ids if recent_parts[s].count() >= 20 and prior_parts[s].count() >= 20]
        matched_now = sum(recent_parts[s].mean() for s in both) / len(both) if both else None
        then = num(sum(prior_parts[s].mean() for s in both) / len(both)) if both else None
        pollutants.append({"pollutant": key, "mean": now, "stations": len(current), "matched": len(both),
                           "matchedMean": num(matched_now), "lastYear": then, "category": None if now is None else category_of(key, now),
                           "percent": None if not then else round((matched_now - then) / then * 100)})
    stations = []
    for s in ids:
        d = store.by_station[s]
        rated = d.aqi.dropna()
        latest = rated.index.max() if len(rated) else None
        stations.append({"station": s, "latest": None if latest is None else str(latest.date()),
                         "aqi": None if latest is None else int(rated.loc[latest]),
                         "category": None if latest is None else int(d.category.loc[latest]),
                         "lead": None if latest is None else d.lead.loc[latest],
                         "pm25": None if latest is None else num(d.pm25.loc[latest]),
                         "recent": num(d.loc[start:last].pm25.notna().sum() / 30),
                         "overall": num(d.pm25.notna().mean())})
    return {"from": str(start.date()), "to": str(last.date()), "stations": stations, "pollutants": pollutants,
            "alerts": alerts(store, city, start, last), "changes": changes(store, city)[:6]}


def compare(store, key, a, b):
    stations, cities = [], []
    for s, v in STATIONS.items():
        stations.append({"station": s, **stats.describe(store.by_station[s].loc[a:b, key], key)})
    months = pd.date_range(a.replace(day=1), b, freq="MS")
    cells = []
    for city in dict.fromkeys(v[1] for v in STATIONS.values()):
        # City value per day = mean of the stations that reported that day.
        frame = pd.concat([store.by_station[s].loc[a:b, key] for s in city_stations(city)], axis=1)
        daily = frame.mean(axis=1)
        cities.append({"city": city, "stations": frame.shape[1], **stats.describe(daily, key)})
        for t in months:
            part = daily[(daily.index.year == t.year) & (daily.index.month == t.month)].dropna()
            cells.append(_cell(city, str(t.date()), key, part.mean() if len(part) >= 15 else None, len(part)))
    return {"stations": stations, "cities": cities, "cells": cells,
            "rows": [{"key": c["city"], "label": c["city"]} for c in cities],
            "cols": [{"key": str(t.date()), "label": f"{MONTH[t.month - 1][:3]} {t.year % 100}"} for t in months]}
