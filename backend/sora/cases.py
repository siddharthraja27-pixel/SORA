"""Investigation status entered by analysts. Kept apart from sora.db so rebuilds never erase it."""
import sqlite3
from datetime import datetime, timezone

STATUSES = ["new", "investigating", "explained", "dismissed"]


def _open(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, status TEXT, note TEXT, updated TEXT)")
    return db


def read(path) -> dict:
    db = _open(path)
    try:
        return {i: {"status": s, "note": n, "updated": u} for i, s, n, u in db.execute("SELECT * FROM cases")}
    finally:
        db.close()


def write(path, case_id: str, status: str, note: str) -> dict:
    record = {"status": status, "note": note, "updated": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    db = _open(path)
    try:
        with db:
            db.execute("INSERT OR REPLACE INTO cases VALUES (?,?,?,?)", (case_id, status, note, record["updated"]))
    finally:
        db.close()
    return record
