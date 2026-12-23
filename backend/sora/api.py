"""HTTP API. The frontend only presents what these endpoints return."""
import os
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from . import analytics, anomaly, cases, forecast, interpret, recommend, stats
from .build import DB_PATH, ROOT
from .notify import notifications
from .standards import (CATEGORIES, NAAQS, NAAQS_ANNUAL, POLLUTANTS, SOURCES, WHO, WHO_ANNUAL, category_of)
from .stations import STATIONS
from .store import Store

app = FastAPI(title="SORA API")
store = Store(Path(os.environ.get("SORA_DB", DB_PATH)))
num = stats.clean_number
CASES_PATH = Path(os.environ.get("SORA_CASES", ROOT / "data" / "investigations.db"))
# The hosted site has no logins and no writable disk, so investigation notes are local-only.
READ_ONLY = bool(os.environ.get("VERCEL") or os.environ.get("SORA_READ_ONLY"))
CITIES = list(dict.fromkeys(v[1] for v in STATIONS.values()))
FIRST, LAST = store.daily.date.min(), store.daily.date.max()


def station_daily(station: int) -> pd.DataFrame:
    if station not in store.by_station:
        raise HTTPException(404, "Unknown station")
    return store.by_station[station]


def check_pollutant(key: str) -> str:
    if key not in POLLUTANTS:
        raise HTTPException(422, f"pollutant must be one of {list(POLLUTANTS)}")
    return key


def parse_day(text, default=None) -> pd.Timestamp:
    if not text:
        return default
    try:
        return pd.Timestamp(text).normalize()
    except ValueError:
        raise HTTPException(422, "Dates use YYYY-MM-DD")


def window(start, end):
    return parse_day(start, FIRST), parse_day(end, LAST)


def records(frame: pd.DataFrame) -> list:
    frame = frame.copy()
    for col in frame.select_dtypes("datetime"):
        frame[col] = frame[col].dt.strftime("%Y-%m-%dT%H:%M" if (frame[col].dt.hour != 0).any() else "%Y-%m-%d")
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


@app.get("/api/meta")
def meta():
    stations = []
    for sid, (name, city, agency, lat, lon) in STATIONS.items():
        d = station_daily(sid)
        rated = d.aqi.dropna()
        stations.append({"id": sid, "name": name, "city": city, "agency": agency, "lat": lat, "lon": lon,
                         "coverage": num(d.pm25.notna().mean()),
                         "lastDay": None if rated.empty else str(rated.index.max().date()),
                         "missing": [k for k in POLLUTANTS if d[k].notna().sum() == 0]})
    return {"stations": stations, "first": str(FIRST.date()), "last": str(LAST.date()), "categories": CATEGORIES,
            "pollutants": [{"key": k, "label": v["label"], "name": v["name"], "unit": v["unit"], "plain": v["plain"],
                            "who": WHO.get(k), "naaqs": NAAQS.get(k), "whoAnnual": WHO_ANNUAL.get(k),
                            "naaqsAnnual": NAAQS_ANNUAL.get(k)} for k, v in POLLUTANTS.items()],
            "sources": SOURCES}


@app.get("/api/day")
def day(station: int, date: str | None = None):
    d = station_daily(station)
    rated = d.aqi.dropna()
    date = parse_day(date, rated.index.max() if len(rated) else LAST)
    if date not in d.index:
        raise HTTPException(404, "No record for that date")
    row = d.loc[date]
    out = interpret.summary(row)
    hours = {k: int(row[f"n_{k}"]) for k in POLLUTANTS}
    recent = d.loc[date - pd.Timedelta(days=29): date]
    return {**out, "date": str(date.date()), "station": station, "hours": hours,
            "recommendations": recommend.recommend(out["category"]),
            "assumptions": recommend.ASSUMPTIONS,
            "weather": {k: num(row[k], 1) for k in ("temp", "rh", "wind", "rain")},
            "recent": [{"date": str(i.date()), "pm25": num(r.pm25), "category": num(r.category, 0)} for i, r in recent.iterrows()]}


@app.get("/api/typical")
def typical(station: int, date: str):
    """What this time of year has usually been like at this station."""
    d, target = station_daily(station), parse_day(date)
    distance = np.abs(d.index.day_of_year - target.day_of_year)
    near = d[np.minimum(distance, 365 - distance) <= 10]
    if near.pm25.count() < 15:
        return {"available": False}
    median = float(near.pm25.median())
    cats = near.category.dropna()
    hourly = []
    for year in sorted(d.index.year.unique()):
        centre = pd.Timestamp(year=year, month=target.month, day=min(target.day, 28))
        span = store.hourly(station, centre - pd.Timedelta(days=15), centre + pd.Timedelta(days=16))
        hourly.append(span[["ts", "pm25", "qc"]])
    hours = pd.concat(hourly)
    hours = hours[(hours.qc & 1) == 0]
    profile = hours.groupby(hours.ts.dt.hour).pm25.agg(["median", "count"])
    profile = profile[profile["count"] >= 20]
    hour_rows = [{"hour": int(h), "pm25": num(r["median"])} for h, r in profile.iterrows()]
    return {"available": True, "best": interpret.best_hours(hour_rows), "median": num(median), "category": category_of("pm25", median),
            "days": int(near.pm25.count()), "years": sorted({int(y) for y in near.pm25.dropna().index.year}),
            "shareByCategory": [num((cats == i).mean()) if len(cats) else 0 for i in range(6)],
            "hours": hour_rows}


@app.get("/api/calendar")
def calendar(station: int, pollutant: str = "pm25"):
    key = check_pollutant(pollutant)
    s = station_daily(station)[key]
    days = [{"date": str(i.date()), "value": num(v), "category": None if pd.isna(v) else category_of(key, v)} for i, v in s.items()]
    monthly, yearly = stats.month_year(s), stats.yearly(s)
    label = POLLUTANTS[key]["label"]
    return {"days": days, "monthly": monthly, **yearly, "yearSentence": interpret.compare_years(yearly, label),
            "season": interpret.seasons(monthly, label)}


@app.get("/api/series")
def series(stations: list[int] = Query(...), pollutant: str = "pm25", start: str | None = None,
           end: str | None = None, res: str = "daily"):
    key, (a, b) = check_pollutant(pollutant), window(start, end)
    columns = {}
    for sid in stations[:4]:
        d = station_daily(sid)
        if res == "hourly":
            if (b - a).days > 31:
                raise HTTPException(422, "Hourly view covers at most 31 days")
            columns[str(sid)] = store.hourly(sid, a, b + pd.Timedelta(days=1)).set_index("ts")[key]
        elif res == "monthly":
            month = d.loc[a:b, key].resample("MS")
            columns[str(sid)] = month.mean().where(month.count() >= 15)
        else:
            columns[str(sid)] = d.loc[a:b, key]
    frame = pd.DataFrame(columns)
    fmt = "%Y-%m-%d %H:00" if res == "hourly" else "%Y-%m-%d"
    return [{"date": i.strftime(fmt), **{k: num(v) for k, v in r.items()}} for i, r in frame.iterrows()]


@app.get("/api/field")
def field(city: str, pollutant: str = "pm25"):
    key = check_pollutant(pollutant)
    ids = [s for s, v in STATIONS.items() if v[1] == city]
    if not ids:
        raise HTTPException(404, "Unknown city")
    dates = pd.date_range(FIRST, LAST)
    values = {str(s): [num(v) for v in station_daily(s)[key].reindex(dates)] for s in ids}
    categories = {s: [None if v is None else category_of(key, v) for v in vs] for s, vs in values.items()}
    return {"dates": [str(d.date()) for d in dates], "values": values, "categories": categories}


@app.get("/api/overview")
def overview(date: str | None = None):
    """Every station for one day. Stations without a record that day return nulls."""
    when = parse_day(date, LAST)
    out = []
    for sid in STATIONS:
        d = station_daily(sid)
        if when not in d.index:
            raise HTTPException(404, "No record for that date")
        row = d.loc[when]
        out.append({"station": sid, "aqi": num(row.aqi, 0), "category": num(row.category, 0),
                    "lead": row.lead if isinstance(row.lead, str) else None,
                    **{k: num(row[k]) for k in POLLUTANTS},
                    "anomalies": int(((store.anomalies.station_id == sid) & (store.anomalies.date == when)).sum())})
    return {"date": str(when.date()), "rows": out}


@app.get("/api/stats")
def statistics(station: int, pollutant: str = "pm25", start: str | None = None, end: str | None = None):
    key, (a, b) = check_pollutant(pollutant), window(start, end)
    d = station_daily(station).loc[a:b]
    city = STATIONS[station][1]
    comparison = [{"station": s, **stats.describe(station_daily(s).loc[a:b, key], key)}
                  for s, v in STATIONS.items() if v[1] == city]
    hourly = store.hourly(station, a, b + pd.Timedelta(days=1))
    hourly = hourly[(hourly.qc & 1) == 0]
    grid = hourly.groupby([hourly.ts.dt.month, hourly.ts.dt.hour])[key].agg(["mean", "count"])
    return {"summary": stats.describe(d[key], key), "histogram": stats.histogram(d[key]), "comparison": comparison,
            "monthHour": [{"month": int(m), "hour": int(h), "mean": num(r["mean"]) if r["count"] >= 10 else None}
                          for (m, h), r in grid.iterrows()],
            "correlations": stats.correlations(d, ["pm25", "pm10", "no2", "so2", "co", "o3", "temp", "rh", "wind"])}


@app.get("/api/anomalies")
def anomalies(station: int | None = None, pollutant: str | None = None, start: str | None = None, end: str | None = None):
    a, b = window(start, end)
    found = store.anomalies[store.anomalies.date.between(a, b)]
    if station is not None:
        found = found[found.station_id == station]
    if pollutant:
        found = found[found.pollutant == check_pollutant(pollutant)]
    return {"method": anomaly.METHOD, "total": len(found),
            "rows": records(found.sort_values("date", ascending=False, kind="stable").head(500).round(2))}


@app.get("/api/investigate")
def investigate(station: int, date: str, pollutant: str = "pm25"):
    """Everything behind one station-day: raw hours, flags, neighbours, weather."""
    key, d, when = check_pollutant(pollutant), station_daily(station), parse_day(date)
    if when not in d.index:
        raise HTTPException(404, "No record for that date")
    hours = store.hourly(station, when, when + pd.Timedelta(days=1))
    hours["ts"] = hours.ts.dt.strftime("%H:00")
    city = STATIONS[station][1]
    peers = [{"station": s, "value": num(station_daily(s)[key].get(when))}
             for s, v in STATIONS.items() if v[1] == city]
    # Same reference year as the exported "typical weather", so both give the same figures.
    reference = when if (when.month, when.day) == (2, 29) else when.replace(year=2025)
    distance = np.abs(d.index.day_of_year - reference.day_of_year)
    near = d[np.minimum(distance, 365 - distance) <= anomaly.WINDOW]
    weather = [{"key": k, "value": num(d.loc[when, k], 1), "typical": num(near[k].median(), 1)}
               for k in ("temp", "rh", "wind", "rain")]
    return {"date": str(when.date()), "value": num(d.loc[when, key]), "validHours": int(d.loc[when, f"n_{key}"]),
            "hours": hours.astype(object).where(hours.notna(), None).to_dict("records"),
            "peers": peers, "weather": weather}


@app.get("/api/forecast")
def forecasts(station: int):
    d = station_daily(station)
    reason = store.unavailable[store.unavailable.station_id == station]
    if len(reason):
        return {"available": False, "reason": reason.reason.iloc[0], "method": forecast.METHOD}
    rows = store.forecasts[store.forecasts.station_id == station]
    observed = d.pm25.iloc[-45:]
    return {"available": True, "method": forecast.METHOD, "issuedFrom": str(LAST.date()),
            "observed": [{"date": str(i.date()), "value": num(v)} for i, v in observed.items()],
            "forecast": [{"date": str(r.date.date()), "value": num(r.value), "low": num(r.low), "high": num(r.high)}
                         for r in rows.itertuples()],
            "skill": records(store.skill[store.skill.station_id == station].drop(columns="station_id").round(3))}


@app.get("/api/quality")
def quality():
    d = store.daily
    month = d.date.dt.strftime("%Y-%m")
    out = []
    for sid in STATIONS:
        mine = d.station_id == sid
        flags = store._read("SELECT SUM((qc & 1) > 0) stuck, SUM((qc & 2) > 0) pm_order, COUNT(*) hours "
                            "FROM observations WHERE station_id=?", params=(sid,)).iloc[0]
        coverage = d[mine].groupby(month[mine]).pm25.apply(lambda s: s.notna().mean())
        out.append({"station": sid, "hours": int(flags.hours), "stuckHours": int(flags.stuck),
                    "pmOrderHours": int(flags.pm_order),
                    "months": [{"month": m, "coverage": num(v)} for m, v in coverage.items()],
                    "pollutants": {k: num(d[mine][k].notna().mean()) for k in POLLUTANTS}})
    return out


@app.get("/api/notifications")
def notices(station: int, days: int = 90, until: str | None = None):
    station_daily(station)
    end = parse_day(until, LAST)
    out = notifications(store, station, end - pd.Timedelta(days=days), end)
    usual = typical(station, str(end.date()))
    if usual["available"]:
        out.append({"type": "season", "date": str(end.date()), "severity": usual["category"],
                    "title": "Usual for this time of year",
                    "detail": f"Past years around {end.day} {interpret.MONTHS[end.month - 1]} had a typical PM2.5 of "
                              f"{usual['median']:.0f} µg/m³."})
    return out


def check_city(city: str) -> str:
    if city != "All" and city not in CITIES:
        raise HTTPException(404, "Unknown city")
    return city


@app.get("/api/heatmap")
def heatmap(mode: str = "stations", pollutant: str = "pm25", city: str = "All", station: int = 301,
            start: str | None = None, end: str | None = None):
    key, (a, b) = check_pollutant(pollutant), window(start, end)
    if mode not in analytics.HEAT_MODES:
        raise HTTPException(422, f"mode must be one of {analytics.HEAT_MODES}")
    station_daily(station)
    a, b = max(a, FIRST), min(b, LAST)
    if a > b:
        raise HTTPException(422, "The start date is after the end date")
    return analytics.heatmap(store, mode, key, check_city(city), station, a, b)


@app.get("/api/summary")
def summary(city: str = "All"):
    return analytics.summary(store, check_city(city), LAST)


@app.get("/api/compare")
def compare(pollutant: str = "pm25", start: str | None = None, end: str | None = None):
    return analytics.compare(store, check_pollutant(pollutant), *window(start, end))


@app.get("/api/insights")
def insights(city: str = "All"):
    ids = analytics.city_stations(check_city(city))
    seasonal = []
    for s in ids:
        series = store.by_station[s].pm25
        seasonal.append({"station": s, "sentence": interpret.seasons(stats.month_year(series), "PM2.5")["sentence"],
                         "aboveWho": int((series > WHO["pm25"]).sum()), "days": int(series.count())})
    return {"changes": analytics.changes(store, city), "seasonal": seasonal}


@app.get("/api/alerts")
def alerts(city: str = "All", start: str | None = None, end: str | None = None):
    a, b = window(start, end)
    saved = {} if READ_ONLY else cases.read(CASES_PATH)
    rows = analytics.alerts(store, check_city(city), a, b)
    for row in rows:
        row.update(saved.get(row["id"], {"status": "new", "note": "", "updated": None}))
    return {"recentFrom": str((LAST - pd.Timedelta(days=29)).date()), "statuses": cases.STATUSES, "rows": rows,
            "readOnly": READ_ONLY}


class Case(BaseModel):
    id: str = Field(pattern=r"^(anomaly|episode):\d+:\d{4}-\d{2}-\d{2}(:[a-z0-9]+)?$")
    status: str
    note: str = Field("", max_length=1000)


@app.put("/api/alerts/case")
def save_case(case: Case):
    if READ_ONLY:
        raise HTTPException(403, "Investigation notes can't be changed on the public site")
    if case.status not in cases.STATUSES:
        raise HTTPException(422, f"status must be one of {cases.STATUSES}")
    return cases.write(CASES_PATH, case.id, case.status, case.note)


@app.get("/api/export", response_class=PlainTextResponse)
def export(station: int, start: str | None = None, end: str | None = None):
    a, b = window(start, end)
    frame = station_daily(station).loc[a:b].reset_index()
    return PlainTextResponse(frame.to_csv(index=False), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="sora_{station}_daily.csv"'})
