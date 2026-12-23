"""Data processing: quality control on hourly values, then daily aggregation."""
import numpy as np
import pandas as pd

from .standards import BREAKPOINTS, EIGHT_HOUR, POLLUTANTS, category_of_index, sub_index

STUCK_HOURS = 24          # identical consecutive readings treated as a sensor fault
MIN_HOURS = 16            # valid hours needed for a daily value
FLAG_STUCK, FLAG_PM_ORDER = 1, 2


def quality_control(hourly: pd.DataFrame):
    """Return (clean hourly frame, raw frame with flags). Raw values are never altered."""
    raw = hourly.copy()
    raw["qc"] = 0
    clean = hourly.copy()
    for key in POLLUTANTS:
        values = hourly[key]
        starts = (values != values.shift()) | (hourly.station_id != hourly.station_id.shift())
        run = values.groupby(starts.cumsum()).transform("size")
        stuck = (run >= STUCK_HOURS) & values.notna()
        clean.loc[stuck, key] = np.nan
        raw.loc[stuck, "qc"] |= FLAG_STUCK
    raw.loc[hourly.pm25 > hourly.pm10 * 1.05, "qc"] |= FLAG_PM_ORDER
    return clean, raw


def _daily_station(group: pd.DataFrame) -> pd.DataFrame:
    g = group.set_index("ts").drop(columns="station_id")
    days = g.index.normalize()
    out = pd.DataFrame(index=pd.DatetimeIndex(days.unique(), name="date"))
    for key in POLLUTANTS:
        counts = g[key].groupby(days).count()
        if key in EIGHT_HOUR:
            daily = g[key].rolling("8h", min_periods=6).mean().groupby(days).max()
        else:
            daily = g[key].groupby(days).mean()
        out[key] = daily.where(counts >= MIN_HOURS)
        out[f"n_{key}"] = counts
    for key in ("temp", "rh", "wind"):
        out[key] = g[key].groupby(days).mean().where(g[key].groupby(days).count() >= MIN_HOURS)
    out["rain"] = g["rain"].groupby(days).sum(min_count=MIN_HOURS)
    return out


def add_index(daily: pd.DataFrame) -> pd.DataFrame:
    """AQI = highest sub-index; needs 3+ pollutants including PM2.5 or PM10 (CPCB rule)."""
    index, lead = [], []
    for row in daily[list(BREAKPOINTS)].to_dict("records"):
        subs = {k: sub_index(k, v) for k, v in row.items() if pd.notna(v)}
        if len(subs) >= 3 and ("pm25" in subs or "pm10" in subs):
            top = max(subs, key=subs.get)
            index.append(round(subs[top])), lead.append(top)
        else:
            index.append(np.nan), lead.append(None)
    daily["aqi"], daily["lead"] = index, lead
    daily["category"] = [category_of_index(a) if pd.notna(a) else np.nan for a in index]
    return daily


def daily_table(clean: pd.DataFrame) -> pd.DataFrame:
    parts = []
    for station_id, group in clean.groupby("station_id"):
        d = _daily_station(group).reset_index()
        d.insert(0, "station_id", station_id)
        parts.append(d)
    return add_index(pd.concat(parts, ignore_index=True))
