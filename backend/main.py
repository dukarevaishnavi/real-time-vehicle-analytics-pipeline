import os
from typing import Optional
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import psycopg2
from psycopg2.extras import RealDictCursor

load_dotenv()

app = FastAPI(title="Vehicle Analytics API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "5432")),
    "dbname": os.getenv("DB_NAME", "vehicle_analytics"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "vaish8485"),
}


def get_conn():
    return psycopg2.connect(**DB_CONFIG, cursor_factory=RealDictCursor)


@app.get("/health")
def health_check():
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok;")
                cur.fetchone()
        return {"status": "ok", "database": DB_CONFIG["dbname"]}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/summary")
def get_summary():
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    COUNT(*) AS total_events,
                    COUNT(*) FILTER (WHERE UPPER(direction) = 'IN') AS total_in,
                    COUNT(*) FILTER (WHERE UPPER(direction) = 'OUT') AS total_out
                FROM vehicle_events;
            """)
            totals = cur.fetchone()

            cur.execute("""
                SELECT vehicle_type, COUNT(*) AS count
                FROM vehicle_events
                GROUP BY vehicle_type
                ORDER BY count DESC;
            """)
            by_type = cur.fetchall()

            cur.execute("""
                SELECT color, COUNT(*) AS count
                FROM vehicle_events
                GROUP BY color
                ORDER BY count DESC;
            """)
            by_color = cur.fetchall()

    return {
        "totals": totals,
        "by_vehicle_type": by_type,
        "by_color": by_color,
    }


@app.get("/api/events")
def get_events(
    limit: int = Query(50, ge=1, le=500),
    direction: Optional[str] = None,
    vehicle_type: Optional[str] = None,
    color: Optional[str] = None,
):
    conditions = []
    params = []

    if direction:
        conditions.append("UPPER(direction) = UPPER(%s)")
        params.append(direction)
    if vehicle_type:
        conditions.append("LOWER(vehicle_type) = LOWER(%s)")
        params.append(vehicle_type)
    if color:
        conditions.append("LOWER(color) = LOWER(%s)")
        params.append(color)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    query = f"""
        SELECT *
        FROM vehicle_events
        {where_sql}
        ORDER BY id DESC
        LIMIT %s;
    """
    params.append(limit)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()

    return {"count": len(rows), "events": rows}