"""Turn the database into the static files the web app reads:  python -m sora.export

Everything that involves judgement (ratings, wording, advice, anomalies, forecasts) is produced here, so the
browser only looks results up and does plain filtering and averaging.
"""
import json
import shutil

import numpy as np
import pandas as pd

from . import analytics, anomaly, api, recommend
from .build import ROOT
from .standards import BREAKPOINTS, CATEGORIES, INDEX_BANDS, POLLUTANTS
from .stations import STATIONS

OUT = ROOT / "frontend" / "public" / "data"


def write(path: str, value):
    target = OUT / f"{path}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")


def column(series: pd.Series, digits=4) -> list:
    return [None if pd.isna(v) else v if isinstance(v, str) else round(float(v), digits) for v in series]


def export():
    shutil.rmtree(OUT, ignore_errors=True)
    store = api.store
    dates = pd.date_range(api.FIRST, api.LAST)
    cities = ["All", *api.CITIES]

    write("meta", {**api.meta(), "breakpoints": BREAKPOINTS, "indexBands": INDEX_BANDS,
                   "anomalyMethod": anomaly.METHOD, "assumptions": recommend.ASSUMPTIONS,
                   "heatModes": analytics.HEAT_MODES})
    write("quality", api.quality())
    write("anomalies", api.records(store.anomalies.sort_values("date", ascending=False, kind="stable").round(2)))
    write("alerts", analytics.alerts(store, "All", api.FIRST, api.LAST))
    for city in cities:
        write(f"summary/{city}", api.summary(city))
        write(f"insights/{city}", api.insights(city))

    for station in STATIONS:
        daily = station_daily = store.by_station[station].reindex(dates)
        keys = [*POLLUTANTS, *(f"n_{k}" for k in POLLUTANTS), "temp", "rh", "wind", "rain", "aqi", "category", "lead"]
        write(f"daily/{station}", {k: column(daily[k]) for k in keys})
        write(f"forecast/{station}", api.forecasts(station))
        write(f"notices/{station}", api.notifications(store, station, api.FIRST, api.LAST))
        for key in POLLUTANTS:
            write(f"calendar/{station}-{key}", api.calendar(station, key))

        # One entry per calendar day: what that time of year is usually like, and its usual weather.
        usual = {}
        doy = station_daily.index.day_of_year
        for target in pd.date_range("2024-01-01", "2024-12-31"):
            reference = target if (target.month, target.day) == (2, 29) else target.replace(year=2025)
            distance = np.abs(doy - reference.day_of_year)
            near = station_daily[np.minimum(distance, 365 - distance) <= anomaly.WINDOW]
            usual[f"{target:%m-%d}"] = {
                **api.typical(station, str(reference.date())),
                "weather": {k: api.num(near[k].median(), 1) for k in ("temp", "rh", "wind", "rain")},
            }
        write(f"typical/{station}", usual)

        for month in pd.date_range(api.FIRST, api.LAST, freq="MS"):
            end = month + pd.offsets.MonthBegin(1)
            days = {}
            for date in pd.date_range(month, end - pd.Timedelta(days=1)):
                entry = api.day(station, str(date.date()))
                del entry["recent"], entry["assumptions"]
                days[str(date.date())] = entry
            write(f"day/{station}/{month:%Y-%m}", days)
            hours = store.hourly(station, month, end)
            hours["ts"] = hours.ts.dt.strftime("%Y-%m-%d %H")
            names = ["ts", *POLLUTANTS, "temp", "rh", "wind", "qc"]
            write(f"hourly/{station}/{month:%Y-%m}",
                  {k: list(hours[k]) if k == "ts" else column(hours[k]) for k in names})
        print(f"exported {STATIONS[station][0]}")

    size = sum(f.stat().st_size for f in OUT.rglob("*.json"))
    print(f"{len(list(OUT.rglob('*.json')))} files, {size / 1e6:.0f} MB -> {OUT}")


if __name__ == "__main__":
    export()
