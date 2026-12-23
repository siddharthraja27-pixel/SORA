"""Data access. Swap this class to point SORA at another database."""
import sqlite3
from pathlib import Path

import pandas as pd


class Store:
    def __init__(self, path: Path):
        if not Path(path).exists():
            raise FileNotFoundError(f"{path} not found. Run: python -m sora.build")
        self.path = path
        self.daily = self._read("SELECT * FROM daily", ["date"])
        self.anomalies = self._read("SELECT * FROM anomalies", ["date"])
        self.forecasts = self._read("SELECT * FROM forecasts", ["date"])
        self.skill = self._read("SELECT * FROM forecast_skill")
        self.unavailable = self._read("SELECT * FROM forecast_unavailable")
        self.by_station = {int(k): g.set_index("date") for k, g in self.daily.groupby("station_id")}

    def _read(self, sql, dates=None, params=()):
        db = sqlite3.connect(self.path)
        try:
            return pd.read_sql(sql, db, parse_dates=dates, params=params)
        finally:
            db.close()

    def hourly(self, station_id: int, start: pd.Timestamp, end: pd.Timestamp) -> pd.DataFrame:
        fmt = "%Y-%m-%d %H:%M:%S"
        return self._read("SELECT * FROM observations WHERE station_id=? AND ts>=? AND ts<? ORDER BY ts", ["ts"],
                          (station_id, start.strftime(fmt), end.strftime(fmt)))
