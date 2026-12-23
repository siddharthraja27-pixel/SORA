"""Data ingestion: CPCB hourly CSV exports -> one tidy frame."""
import re
from pathlib import Path

import pandas as pd

from .standards import POLLUTANTS

WEATHER = {"AT": "temp", "RH": "rh", "WS": "wind", "WD": "wind_dir", "RF": "rain"}


def read_csv(path: Path) -> pd.DataFrame:
    match = re.search(r"Raw_Data_\d{4}_site_(\d+)_", path.name)
    if not match:
        raise ValueError(f"Unrecognised file name: {path.name}")
    frame = pd.read_csv(path, encoding="utf-8-sig")
    frame.columns = [c.split(" (")[0] for c in frame.columns]
    rename = {spec["csv"]: key for key, spec in POLLUTANTS.items()} | WEATHER
    out = pd.DataFrame({"ts": pd.to_datetime(frame["Timestamp"])})
    for source, target in rename.items():
        out[target] = pd.to_numeric(frame[source], errors="coerce") if source in frame else float("nan")
    out.insert(0, "station_id", int(match[1]))
    return out


def read_all(raw_dir: Path) -> pd.DataFrame:
    files = sorted(raw_dir.rglob("*.csv"))
    if not files:
        raise FileNotFoundError(f"No CSV files under {raw_dir}")
    frame = pd.concat([read_csv(f) for f in files], ignore_index=True)
    return frame.sort_values(["station_id", "ts"]).drop_duplicates(["station_id", "ts"]).reset_index(drop=True)
