import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from sora import forecast, process, recommend, standards
from sora.api import app

client = TestClient(app)


def hourly(values):
    n = len(values)
    frame = pd.DataFrame({"station_id": 1, "ts": pd.date_range("2024-01-01", periods=n, freq="h")})
    for k in standards.POLLUTANTS:
        frame[k] = values
    for k in ("temp", "rh", "wind", "wind_dir", "rain"):
        frame[k] = 1.0
    return frame


def test_breakpoints():
    assert standards.category_of("pm25", 30) == 0
    assert standards.category_of("pm25", 61) == 2
    assert standards.category_of("pm25", 999) == 5


def test_stuck_sensor_removed_from_clean_but_kept_raw():
    clean, raw = process.quality_control(hourly([5.0] * 30))
    assert clean.pm25.isna().all() and raw.pm25.notna().all() and (raw.qc & 1).all()


def test_day_needs_16_hours():
    values = list(np.arange(15, dtype=float)) + [np.nan] * 9
    assert process.daily_table(hourly(values)).pm25.isna().all()


def test_no_recommendation_without_rating():
    assert recommend.recommend(None) == []


def test_interval_is_ordered():
    s = pd.Series(np.random.default_rng(0).lognormal(3, .4, 1096), pd.date_range("2023-01-01", periods=1096))
    rows, _, reason = forecast.forecast_station(s)
    assert reason is None and all(r["low"] <= r["value"] <= r["high"] for r in rows)


def test_every_endpoint():
    meta = client.get("/api/meta").json()
    assert len(meta["stations"]) == 12
    for station in (s["id"] for s in meta["stations"]):
        for url in (f"/api/day?station={station}", f"/api/typical?station={station}&date=2025-12-23",
                    f"/api/calendar?station={station}&pollutant=so2", f"/api/forecast?station={station}",
                    f"/api/stats?station={station}", f"/api/notifications?station={station}"):
            assert client.get(url).status_code == 200, url
    for url in ("/api/series?stations=301&stations=108&res=monthly", "/api/field?city=Delhi", "/api/overview", "/api/quality",
                "/api/series?stations=301&res=hourly&start=2025-01-01&end=2025-01-05", "/api/anomalies?station=301",
                "/api/investigate?station=301&date=2025-01-05", "/api/export?station=301"):
        assert client.get(url).status_code == 200, url
    assert client.get("/api/day?station=1").status_code == 404
    assert client.get("/api/stats?station=301&pollutant=x").status_code == 422


def test_heatmaps_and_workspace():
    for mode in ("stations", "calendar", "diurnal", "seasonal"):
        body = client.get(f"/api/heatmap?mode={mode}&city=Delhi&start=2024-01-01&end=2024-12-31").json()
        assert body["cells"] and body["rows"] and body["cols"], mode
    short = client.get("/api/heatmap?mode=stations&start=2025-01-01&end=2025-01-10").json()
    assert len(short["cols"]) == 10 and len(short["cells"]) == 120
    for url in ("/api/summary", "/api/summary?city=Chennai", "/api/compare", "/api/insights", "/api/alerts?city=Delhi"):
        assert client.get(url).status_code == 200, url
    assert client.get("/api/heatmap?mode=x").status_code == 422
    assert client.get("/api/summary?city=Paris").status_code == 404


def test_case_status_is_saved(tmp_path, monkeypatch):
    import sora.api
    monkeypatch.setattr(sora.api, "CASES_PATH", tmp_path / "cases.db")
    case = client.get("/api/alerts?city=Delhi").json()["rows"][0]
    assert client.put("/api/alerts/case", json={"id": case["id"], "status": "investigating", "note": "x"}).status_code == 200
    assert client.get("/api/alerts?city=Delhi").json()["rows"][0]["status"] == "investigating"
    assert client.put("/api/alerts/case", json={"id": case["id"], "status": "nope"}).status_code == 422
    assert client.put("/api/alerts/case", json={"id": "bad", "status": "new"}).status_code == 422


def test_activities_have_headlines():
    rows = recommend.recommend(0)
    assert [r["key"] for r in rows if r["group"] == "activity"] == ["walk", "run", "cycle", "sport"]
