"""Run the pipeline: python -m sora.build  (from backend/)."""
import sqlite3
from pathlib import Path

import pandas as pd

from . import anomaly, forecast, ingest, process
from .stations import STATIONS

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw"
DB_PATH = ROOT / "backend" / "data" / "sora.db"  # inside backend/ so it deploys with the service


def build(raw_dir: Path = RAW_DIR, db_path: Path = DB_PATH):
    hourly = ingest.read_all(raw_dir)
    unknown = set(hourly.station_id) - set(STATIONS)
    if unknown:
        raise ValueError(f"Add these site ids to stations.py: {sorted(unknown)}")
    clean, raw = process.quality_control(hourly)
    daily = process.daily_table(clean)
    anomalies = anomaly.detect(daily, {k: v[1] for k, v in STATIONS.items()})

    forecasts, skills, unavailable = [], [], []
    for station_id, group in daily.groupby("station_id"):
        rows, skill, reason = forecast.forecast_station(group.set_index("date").pm25)
        forecasts += [{"station_id": station_id, **r} for r in rows]
        skills += [{"station_id": station_id, **r} for r in skill]
        if reason:
            unavailable.append({"station_id": station_id, "reason": reason})

    db_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = db_path.with_suffix(".building")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    raw.to_sql("observations", db, index=False)
    db.execute("CREATE INDEX obs_key ON observations(station_id, ts)")
    daily.to_sql("daily", db, index=False)
    anomalies.to_sql("anomalies", db, index=False)
    pd.DataFrame(forecasts, columns=["station_id", "horizon", "date", "value", "low", "high"]).to_sql("forecasts", db, index=False)
    pd.DataFrame(skills).to_sql("forecast_skill", db, index=False)
    pd.DataFrame(unavailable, columns=["station_id", "reason"]).to_sql("forecast_unavailable", db, index=False)
    db.commit()
    db.close()
    tmp.replace(db_path)
    print(f"{len(raw):,} hourly rows, {len(daily):,} station-days, {len(anomalies)} anomalies, "
          f"{len(forecasts)} forecast points -> {db_path}")


if __name__ == "__main__":
    build()
