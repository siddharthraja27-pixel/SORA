"""Statistical analysis over daily values."""
import numpy as np
import pandas as pd

from .standards import NAAQS, WHO

MIN_COVERAGE = 0.75


def clean_number(v, digits=2):
    return None if v is None or pd.isna(v) else round(float(v), digits)


def describe(series: pd.Series, key: str) -> dict:
    s = series.dropna()
    if s.empty:
        return {"n": 0, "days": len(series)}
    q = s.quantile([0.05, 0.25, 0.5, 0.75, 0.95])
    return {"n": int(len(s)), "days": len(series), "mean": clean_number(s.mean()), "sd": clean_number(s.std()),
            "min": clean_number(s.min()), "max": clean_number(s.max()),
            **{f"p{int(k * 100)}": clean_number(v) for k, v in q.items()},
            "aboveWho": int((s > WHO[key]).sum()) if key in WHO else None,
            "aboveNaaqs": int((s > NAAQS[key]).sum()) if key in NAAQS else None}


def histogram(series: pd.Series, bins=30) -> list:
    s = series.dropna()
    if len(s) < 2:
        return []
    top = float(s.quantile(0.99))
    counts, edges = np.histogram(s.clip(upper=top), bins=bins, range=(0, top or 1))
    return [{"from": clean_number(a), "to": clean_number(b), "count": int(c)} for a, b, c in zip(edges, edges[1:], counts)]


def yearly(series: pd.Series) -> dict:
    """Annual means, plus a like-for-like mean using only calendar days measured in every year."""
    years = sorted(series.index.year.unique())
    keyed = {y: series[series.index.year == y] for y in years}
    keyed = {y: pd.Series(s.to_numpy(), index=s.index.strftime("%m-%d")).dropna() for y, s in keyed.items()}
    full = {y: len(keyed[y]) / (366 if y % 4 == 0 else 365) for y in years}
    comparable = [y for y in years if full[y] >= MIN_COVERAGE]
    common = None
    for y in comparable:
        common = keyed[y].index if common is None else common.intersection(keyed[y].index)
    rows = [{"year": int(y), "mean": clean_number(keyed[y].mean()), "days": len(keyed[y]),
             "coverage": clean_number(full[y]), "comparable": y in comparable,
             "matched": clean_number(keyed[y][common].mean()) if y in comparable and len(comparable) > 1 else None}
            for y in years]
    return {"years": rows, "matchedDays": 0 if common is None or len(comparable) < 2 else len(common)}


def month_year(series: pd.Series) -> list:
    group = series.groupby([series.index.year, series.index.month])
    return [{"year": int(y), "month": int(m), "mean": clean_number(v.mean()) if v.count() >= 15 else None,
             "days": int(v.count())} for (y, m), v in group]


def correlations(frame: pd.DataFrame, keys: list) -> list:
    matrix = frame[keys].rank().corr(min_periods=60)
    counts = frame[keys].notna().astype(int)
    both = counts.T @ counts
    return [{"a": a, "b": b, "r": clean_number(matrix.loc[a, b]), "n": int(both.loc[a, b])} for a in keys for b in keys]
