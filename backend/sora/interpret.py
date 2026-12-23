"""Interpretation: turns numbers from the engine into plain language."""
import pandas as pd

from .standards import CATEGORIES, NAAQS, POLLUTANTS, WHO

HEADLINES = ["Air was good", "Air was acceptable", "Air was moderately polluted", "Air was poor",
             "Air was very poor", "Air was severely polluted"]


def times(ratio: float) -> str:
    return f"{ratio:.0f} times" if ratio >= 2 else f"{ratio:.1f} times"


def reading(key: str, value: float) -> dict:
    spec, who, naaqs = POLLUTANTS[key], WHO.get(key), NAAQS.get(key)
    if who is None:
        sentence = "There is no WHO short-term guideline for this pollutant."
    elif value <= who:
        sentence = "Within the World Health Organization daily guideline."
    elif value < who * 1.15:
        sentence = "Just above the World Health Organization daily guideline" + (
            ", and above India's national standard." if naaqs and value > naaqs else ".")
    elif naaqs and value <= naaqs:
        sentence = f"{times(value / who)} the WHO guideline, but within India's national standard."
    else:
        sentence = f"{times(value / who)} the WHO guideline" + (" and above India's national standard." if naaqs else ".")
    return {"pollutant": key, "label": spec["label"], "name": spec["name"], "unit": spec["unit"], "plain": spec["plain"],
            "value": round(float(value), 2), "who": who, "naaqs": naaqs, "sentence": sentence}


def summary(row: pd.Series) -> dict:
    readings = [reading(k, row[k]) for k in POLLUTANTS if pd.notna(row[k])]
    if pd.isna(row["aqi"]):
        return {"headline": "Not enough measurements to rate this day", "category": None, "categoryName": None,
                "aqi": None, "lead": None, "readings": readings,
                "explanation": "Fewer than three pollutants, or no particle reading, had 16 or more valid hours."}
    category, lead = int(row["category"]), row["lead"]
    main = next(r for r in readings if r["pollutant"] == lead)
    explanation = f"{main['name']} ({main['label']}) set the rating. {main['sentence']}"
    return {"headline": HEADLINES[category], "category": category, "categoryName": CATEGORIES[category],
            "aqi": int(row["aqi"]), "lead": lead, "readings": readings, "explanation": explanation}


MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]


def compare_years(yearly: dict, label: str) -> str:
    rows = [r for r in yearly["years"] if r["matched"] is not None]
    if len(rows) < 2 or yearly["matchedDays"] < 180:
        return "There are not enough days measured in common to compare years fairly."
    first, last = rows[0], rows[-1]
    change = (last["matched"] - first["matched"]) / first["matched"] * 100
    days = f"Comparing the same {yearly['matchedDays']} calendar days"
    if abs(change) < 5:
        return f"{days}, {label} in {last['year']} was about the same as in {first['year']}."
    return (f"{days}, average {label} in {last['year']} was {abs(change):.0f}% "
            f"{'higher' if change > 0 else 'lower'} than in {first['year']}. "
            "Three years are too few to call this a long-term trend.")


def seasons(monthly: list, label: str) -> dict:
    by_month = {}
    for row in monthly:
        if row["mean"] is not None:
            by_month.setdefault(row["month"], []).append(row["mean"])
    means = {m: sum(v) / len(v) for m, v in by_month.items()}
    profile = [{"month": m, "mean": round(means[m], 2) if m in means else None, "years": len(by_month.get(m, []))}
               for m in range(1, 13)]
    if len(means) < 10:
        return {"profile": profile, "sentence": "Too many months are missing to describe the seasons here."}
    order = sorted(means, key=means.get)
    return {"profile": profile,
            "sentence": f"{label} has usually been highest in {MONTHS[order[-1] - 1]} and {MONTHS[order[-2] - 1]}, "
                        f"and lowest in {MONTHS[order[0] - 1]} and {MONTHS[order[1] - 1]}."}


def best_hours(profile: list) -> dict | None:
    """Cleanest and dirtiest 3-hour windows in a typical 24-hour profile."""
    if len(profile) < 24:
        return None
    values = [p["pm25"] for p in sorted(profile, key=lambda p: p["hour"])]
    windows = {h: sum(values[(h + i) % 24] for i in range(3)) / 3 for h in range(24)}
    low, high = min(windows, key=windows.get), max(windows, key=windows.get)

    def clock(h):
        return f"{h % 12 or 12} {'am' if h % 24 < 12 else 'pm'}"

    return {"cleanest": low, "dirtiest": high,
            "sentence": f"Around this date, {clock(low)} to {clock(low + 3)} has usually been the cleanest window and "
                        f"{clock(high)} to {clock(high + 3)} the most polluted."}
