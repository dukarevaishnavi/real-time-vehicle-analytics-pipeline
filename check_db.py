import os
from dotenv import load_dotenv
import psycopg2

load_dotenv()

conn = psycopg2.connect(
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    dbname=os.getenv("DB_NAME", "vehicle_analytics"),
    user=os.getenv("DB_USER", "postgres"),
    password=os.getenv("DB_PASSWORD", "vaish8485"),
)

cur = conn.cursor()
cur.execute("SELECT COUNT(*) FROM vehicle_events;")
total = cur.fetchone()[0]
print("Total rows in vehicle_events:", total)

cur.execute("SELECT id, vehicle_id, vehicle_type, color, direction, timestamp FROM vehicle_events ORDER BY id DESC LIMIT 5;")
for row in cur.fetchall():
    print(row)

cur.close()
conn.close()
