"""Notifications derived from stored analytical outputs. These describe past events, never live ones."""
import pandas as pd

from .standards import CATEGORIES, POLLUTANTS


def _runs(mask: pd.Series):
    """Yield (start, end, length) of consecutive True days."""
    groups = (mask != mask.shift()).cumsum()
    for _, run in mask[mask].groupby(groups[mask]):
        yield run.index[0], run.index[-1], len(run)


def notifications(store, station_id: int, start: pd.Timestamp, end: pd.Timestamp) -> list:
    daily = store.by_station[station_id]
    out = []
    for first, last, length in _runs((daily.category >= 4).fillna(False)):
        if start <= last and first <= end:
            worst = int(daily.category[first:last].max())
            out.append({"type": "health", "date": str(first.date()), "end": str(last.date()), "severity": worst,
                        "title": f"Very poor or worse air for {length} day{'s' if length > 1 else ''}",
                        "detail": f"{first:%d %b %Y} to {last:%d %b %Y}. Worst: {CATEGORIES[worst].lower()}, index {int(daily.aqi[first:last].max())}."})
    found = store.anomalies
    found = found[(found.station_id == station_id) & found.date.between(start, end)]
    for row in found.itertuples():
        spec = POLLUTANTS[row.pollutant]
        digits = 2 if row.pollutant == "co" else 0
        out.append({"type": "anomaly", "date": str(row.date.date()), "end": str(row.date.date()), "severity": None,
                    "title": f"Unusual {spec['label']} for the season",
                    "detail": f"{row.value:.{digits}f} {spec['unit']} against a typical {row.typical:.{digits}f} "
                              f"(robust z {row.z:.1f}, {row.scope})."})
    for first, last, length in _runs(daily.pm25.isna()):
        if length >= 7 and start <= last and first <= end:
            out.append({"type": "data", "date": str(first.date()), "end": str(last.date()), "severity": None,
                        "title": f"No usable PM2.5 for {length} days",
                        "detail": f"{first:%d %b %Y} to {last:%d %b %Y}."})
    return sorted(out, key=lambda n: n["date"], reverse=True)
