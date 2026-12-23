# SORA

Air-quality records, explained. Two views (Everyday, Analyst) over one intelligence engine.

## Run

    powershell -ExecutionPolicy Bypass -File start.ps1     # http://localhost:3000

Rebuild after changing data or pipeline code: `cd backend; ..\.venv\Scripts\python -m sora.build`, then restart.
Tests: `cd backend; ..\.venv\Scripts\python -m pytest`

## Deploying

Vercel builds two services from this repo (`vercel.json`): the Next.js app in `frontend/` and the API in
`backend/`. The API ships with `backend/data/sora.db`; after changing data or pipeline code, rebuild it and
commit it. Investigation notes are read-only on the public site.

## Layout

| Stage | File (backend/sora) |
|---|---|
| Ingestion | `ingest.py`, `stations.py` |
| Quality control, daily values | `process.py` |
| Statistics | `stats.py` |
| Anomalies | `anomaly.py` |
| Forecasting | `forecast.py` |
| Interpretation | `interpret.py` |
| Recommendations | `recommend.py` (rule table) |
| Notifications | `notify.py` |
| Thresholds | `standards.py` |
| Heatmaps, city summaries, insights, alerts | `analytics.py` |
| Investigation status (saved in `data/investigations.db`) | `cases.py` |
| Data access, HTTP | `store.py`, `api.py` |

The frontend (`frontend/`) only presents what the API returns.

## Screens

- Everyday: `/` (3D scene and the day), `/history`, `/pollutants`, `/explore`.
- Analyst: `/analyst` overview, then Monitoring, Analytics, Intelligence, Alerts and Data in the sidebar.

The 3D figure (`frontend/components/Scene.tsx`) acts out the activity recommendation. It illustrates
advice and is not a health simulation.

## Data

`data/raw/` (not in the repo) holds CPCB hourly exports: 12 stations, 5 cities, 2023-2025. File names must keep the
`Raw_Data_<year>_site_<id>_...csv` form. To add a station, add its id to `stations.py`.
To use another database, produce the same hourly frame in `ingest.py`, or replace `store.py`.

## Rules applied

- A daily value needs 16 valid hours. CO and ozone use the day's highest 8-hour mean.
- A value unchanged for 24+ hours is rejected as a sensor fault. Raw readings are kept.
- The index uses CPCB breakpoints and needs 3+ pollutants including PM2.5 or PM10. It is not an official AQI bulletin.
- Forecasts are for the 7 days after the record ends, with backtested 80% ranges.

## Limits

- Historical data only; nothing is live.
- Station coordinates are approximate locality centres from OpenStreetMap.
- Recommendation wording is general guidance and has not been reviewed by a public-health professional.
- Map tiles come from openstreetmap.org, whose boundaries may not match official Indian maps.
