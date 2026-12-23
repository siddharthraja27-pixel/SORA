"""Anomaly detection: days far above what is usual for that station at that time of year."""
import numpy as np
import pandas as pd

from .standards import WHO

WINDOW = 15
THRESHOLD = 3.0
MIN_BASELINE = 30
TARGETS = ["pm25", "pm10", "no2", "so2", "co", "o3"]
METHOD = (f"Robust z-score of log daily value against the same station's ±{WINDOW}-day seasonal window across "
          f"all years (excluding ±3 days around the day). Flagged when z ≥ {THRESHOLD:g} and above the WHO guideline.")


def seasonal_scores(series: pd.Series) -> pd.DataFrame:
    """series: daily values indexed by date. Returns z and the typical (median) value per day."""
    logs = np.log1p(series.to_numpy(float))
    doy = series.index.day_of_year.to_numpy()
    ordinal = series.index.map(pd.Timestamp.toordinal).to_numpy()
    z, typical = np.full(len(series), np.nan), np.full(len(series), np.nan)
    for i in range(len(series)):
        distance = np.abs(doy - doy[i])
        distance = np.minimum(distance, 365 - distance)
        base = logs[(distance <= WINDOW) & (np.abs(ordinal - ordinal[i]) > 3)]
        base = base[~np.isnan(base)]
        if len(base) < MIN_BASELINE:
            continue
        median = np.median(base)
        mad = 1.4826 * np.median(np.abs(base - median))
        typical[i] = np.expm1(median)
        if mad > 0:
            z[i] = (logs[i] - median) / mad
    return pd.DataFrame({"z": z, "typical": typical}, index=series.index)


def detect(daily: pd.DataFrame, cities: dict) -> pd.DataFrame:
    rows = []
    for key in TARGETS:
        scores = {}
        for station_id, group in daily.groupby("station_id"):
            series = group.set_index("date")[key]
            scores[station_id] = seasonal_scores(series).assign(value=series)
        for station_id, table in scores.items():
            peers = [p for p in cities if cities[p] == cities[station_id] and p != station_id]
            for date, row in table[(table.z >= THRESHOLD) & (table.value > WHO[key])].iterrows():
                peer_z = [scores[p].z.get(date) for p in peers]
                peer_z = [v for v in peer_z if v is not None and not np.isnan(v)]
                if not peer_z:
                    scope = "unknown"
                elif sum(v >= 2 for v in peer_z) * 2 >= len(peer_z):
                    scope = "city-wide"
                elif all(v < 1 for v in peer_z):
                    scope = "local"
                else:
                    scope = "mixed"
                rows.append((station_id, date, key, float(row.value), float(row.typical), float(row.z), scope, len(peer_z)))
    return pd.DataFrame(rows, columns=["station_id", "date", "pollutant", "value", "typical", "z", "scope", "peers"])
