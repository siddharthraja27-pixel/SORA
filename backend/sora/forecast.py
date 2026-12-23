"""Forecasting daily PM2.5 1-7 days past the end of the record, with backtested uncertainty."""
import numpy as np
import pandas as pd

HORIZONS = range(1, 8)
RIDGE = 3.0
METHOD = ("Ridge regression on log daily PM2.5 (recent days, 7 and 30 day means, time of year, usual level for the "
          "target date). Errors come from rolling-origin backtests: each month is predicted using only earlier data.")


def climatology(series: pd.Series, targets: pd.DatetimeIndex) -> np.ndarray:
    logs = np.log1p(series.dropna())
    doy = logs.index.day_of_year.to_numpy()
    table = np.full(367, np.nan)
    for day in range(1, 367):
        distance = np.abs(doy - day)
        near = logs.to_numpy()[np.minimum(distance, 365 - distance) <= 15]
        table[day] = np.median(near) if len(near) >= 10 else (np.median(logs) if len(logs) else np.nan)
    return table[targets.day_of_year.to_numpy()]


def features(series: pd.Series, horizon: int, usual_from: pd.Series) -> pd.DataFrame:
    logs = np.log1p(series)
    targets = series.index + pd.Timedelta(days=horizon)
    angle = 2 * np.pi * targets.day_of_year.to_numpy() / 365.25
    frame = pd.DataFrame({
        "lag0": logs, "lag1": logs.shift(1), "lag2": logs.shift(2),
        "mean7": logs.rolling(7, min_periods=4).mean(), "mean30": logs.rolling(30, min_periods=15).mean(),
    }, index=series.index)
    frame["sin"], frame["cos"] = np.sin(angle), np.cos(angle)
    frame["usual"] = climatology(usual_from, targets)
    return frame


def _fit(x: np.ndarray, y: np.ndarray):
    mean, std = x.mean(0), x.std(0) + 1e-9
    z = np.c_[np.ones(len(x)), (x - mean) / std]
    penalty = RIDGE * np.eye(z.shape[1])
    penalty[0, 0] = 0
    weights = np.linalg.solve(z.T @ z + penalty, z.T @ y)
    return lambda new: np.c_[np.ones(len(new)), (new - mean) / std] @ weights


def backtest(series: pd.Series, horizon: int) -> pd.DataFrame:
    rows = []
    for month in pd.date_range("2024-01-01", series.index.max(), freq="MS"):
        history = series[series.index < month]
        frame = features(series, horizon, history)
        target = np.log1p(series.shift(-horizon))
        train = frame.index + pd.Timedelta(days=horizon) < month
        target_dates = frame.index + pd.Timedelta(days=horizon)
        test = (target_dates >= month) & (target_dates < month + pd.offsets.MonthBegin(1))
        usable = frame.notna().all(axis=1) & target.notna()
        if (train & usable).sum() < 120 or not (test & usable).any():
            continue
        model = _fit(frame[train & usable].to_numpy(), target[train & usable].to_numpy())
        chosen = test & usable
        rows.append(pd.DataFrame({
            "date": target_dates[chosen], "actual": target[chosen].to_numpy(),
            "model": model(frame[chosen].to_numpy()),
            "persistence": frame.lag0[chosen].to_numpy(), "climatology": frame.usual[chosen].to_numpy(),
        }))
    return pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()


def interval(residuals: pd.DataFrame, month: int) -> tuple:
    """10th and 90th percentile of log errors from the same part of the year."""
    gap = np.abs(residuals.date.dt.month - month)
    near = residuals[np.minimum(gap, 12 - gap) <= 2]
    pool = near if len(near) >= 40 else residuals
    error = pool.actual - pool.model
    return float(error.quantile(0.1)), float(error.quantile(0.9))


def forecast_station(series: pd.Series):
    """Return (forecast rows, skill rows, reason-if-unavailable)."""
    series = series.asfreq("D")
    if series.iloc[-30:].notna().sum() < 20 or series.iloc[-3:].isna().any():
        return [], [], "Too few valid days at the end of the record."
    rows, skill = [], []
    for horizon in HORIZONS:
        tests = backtest(series, horizon)
        if len(tests) < 200:
            return [], [], "Not enough history to backtest."
        real = np.expm1(tests.actual)
        mae = {m: float(np.mean(np.abs(np.expm1(tests[m]) - real))) for m in ("model", "persistence", "climatology")}
        # Coverage is measured on 2025 using intervals learned from 2024 only.
        early, late = tests[tests.date.dt.year == 2024], tests[tests.date.dt.year == 2025]
        covered = []
        if len(early) >= 100:
            for month, group in late.groupby(late.date.dt.month):
                low, high = interval(early, month)
                error = group.actual - group.model
                covered += list((error >= low) & (error <= high))
        skill.append({"horizon": horizon, "n": len(tests), **{f"mae_{k}": v for k, v in mae.items()},
                      "coverage": float(np.mean(covered)) if covered else None})
        frame = features(series, horizon, series)
        target = np.log1p(series.shift(-horizon))
        usable = frame.notna().all(axis=1) & target.notna()
        model = _fit(frame[usable].to_numpy(), target[usable].to_numpy())
        last = frame.iloc[[-1]].fillna({"lag1": frame.lag0.iloc[-1], "lag2": frame.lag0.iloc[-1]})
        point = float(model(last.to_numpy())[0])
        date = series.index[-1] + pd.Timedelta(days=horizon)
        low, high = interval(tests, date.month)
        rows.append({"horizon": horizon, "date": date, "value": float(np.expm1(point)),
                     "low": float(max(0, np.expm1(point + low))), "high": float(np.expm1(point + high))})
    return rows, skill, None
