import { useEffect, useState, useCallback } from "react";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

export default function App() {
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [direction, setDirection] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [color, setColor] = useState("");
  const [limit, setLimit] = useState(25);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const fetchData = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ limit: String(limit) });
      if (direction) params.append("direction", direction);
      if (vehicleType) params.append("vehicle_type", vehicleType);
      if (color) params.append("color", color);

      const [sumRes, evRes] = await Promise.all([
        fetch(`${API_BASE}/api/summary`),
        fetch(`${API_BASE}/api/events?${params.toString()}`),
      ]);
      if (!sumRes.ok || !evRes.ok) throw new Error("API fetch failed");

      setSummary(await sumRes.json());
      setEvents((await evRes.json()).events || []);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [direction, vehicleType, color, limit]);

  useEffect(() => {
    fetchData();
    if (!autoRefresh) return;
    const id = setInterval(fetchData, 3000);
    return () => clearInterval(id);
  }, [fetchData, autoRefresh]);

  const totals = summary?.totals || { total_events: 0, total_in: 0, total_out: 0 };
  const byType = summary?.by_vehicle_type || [];
  const byColor = summary?.by_color || [];
  const maxType = Math.max(1, ...byType.map((x) => x.count || 0));
  const maxColor = Math.max(1, ...byColor.map((x) => x.count || 0));

  return (
    <div style={s.page}>
      <header style={s.header}>
        <div>
          <h1 style={s.title}>Vehicle Analytics Dashboard</h1>
          <p style={s.sub}>YOLOv8 + PostgreSQL + FastAPI Telemetry</p>
        </div>
        <div style={s.row}>
          <span style={s.badge}>{lastUpdated ? `Updated: ${lastUpdated}` : "Connecting..."}</span>
          <button
            style={{ ...s.btn, background: autoRefresh ? "#16a34a" : "#334155" }}
            onClick={() => setAutoRefresh((v) => !v)}
          >
            Auto-Refresh: {autoRefresh ? "ON" : "OFF"}
          </button>
          <button style={s.btnSec} onClick={fetchData}>Refresh</button>
        </div>
      </header>

      {error && <div style={s.err}>{error}</div>}

      <section style={s.kpiGrid}>
        <div style={s.card}><div style={s.label}>Total Events</div><div style={s.val}>{totals.total_events}</div></div>
        <div style={s.card}><div style={s.label}>Total IN</div><div style={{ ...s.val, color: "#22c55e" }}>{totals.total_in}</div></div>
        <div style={s.card}><div style={s.label}>Total OUT</div><div style={{ ...s.val, color: "#38bdf8" }}>{totals.total_out}</div></div>
      </section>

      <section style={s.twoCol}>
        <div style={s.card}>
          <h2 style={s.h2}>By Vehicle Type</h2>
          {byType.map((x) => (
            <div key={x.vehicle_type} style={s.barWrap}>
              <div style={s.barHead}><span>{x.vehicle_type}</span><strong>{x.count}</strong></div>
              <div style={s.track}><div style={{ ...s.fill, width: `${(x.count / maxType) * 100}%`, background: "#6366f1" }} /></div>
            </div>
          ))}
        </div>
        <div style={s.card}>
          <h2 style={s.h2}>By Detected Color</h2>
          {byColor.map((x) => (
            <div key={x.color} style={s.barWrap}>
              <div style={s.barHead}><span>{x.color}</span><strong>{x.count}</strong></div>
              <div style={s.track}><div style={{ ...s.fill, width: `${(x.count / maxColor) * 100}%`, background: "#f59e0b" }} /></div>
            </div>
          ))}
        </div>
      </section>

      <section style={s.card}>
        <div style={s.topBar}>
          <h2 style={s.h2}>Recent Vehicle Events</h2>
          <div style={s.row}>
            <select style={s.sel} value={direction} onChange={(e) => setDirection(e.target.value)}>
              <option value="">All Directions</option><option value="IN">IN</option><option value="OUT">OUT</option>
            </select>
            <select style={s.sel} value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
              <option value="">All Types</option><option value="car">car</option><option value="motorcycle">motorcycle</option><option value="bus">bus</option><option value="truck">truck</option>
            </select>
            <select style={s.sel} value={color} onChange={(e) => setColor(e.target.value)}>
              <option value="">All Colors</option><option value="blue">blue</option><option value="gray">gray</option><option value="white">white</option><option value="black">black</option><option value="red">red</option><option value="other">other</option>
            </select>
            <select style={s.sel} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option>
            </select>
          </div>
        </div>

        {loading ? <p style={s.muted}>Loading...</p> : events.length === 0 ? <p style={s.muted}>No events found.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={s.tbl}>
              <thead>
                <tr>{Object.keys(events[0]).map((c) => <th key={c} style={s.th}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {events.map((r, i) => (
                  <tr key={r.id ?? i} style={s.tr}>
                    {Object.values(r).map((v, j) => <td key={j} style={s.td}>{v ?? "-"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

const s = {
  page: { minHeight: "100vh", background: "#0f172a", color: "#f8fafc", fontFamily: "system-ui, sans-serif", padding: "24px" },
  header: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "20px" },
  title: { margin: 0, fontSize: "1.65rem" },
  sub: { margin: "4px 0 0", color: "#94a3b8", fontSize: "0.9rem" },
  row: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
  badge: { background: "#1e293b", padding: "7px 11px", borderRadius: "8px", fontSize: "0.85rem", color: "#cbd5e1" },
  btn: { border: "none", color: "#fff", padding: "8px 13px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 },
  btnSec: { border: "1px solid #334155", background: "#1e293b", color: "#f8fafc", padding: "8px 13px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 },
  err: { background: "#7f1d1d", border: "1px solid #ef4444", color: "#fecaca", padding: "10px 14px", borderRadius: "8px", marginBottom: "16px" },
  kpiGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "14px", marginBottom: "16px" },
  twoCol: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "14px", marginBottom: "16px" },
  card: { background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px" },
  label: { color: "#94a3b8", fontSize: "0.88rem" },
  val: { fontSize: "1.9rem", fontWeight: 700, marginTop: "4px" },
  h2: { margin: "0 0 12px", fontSize: "1.1rem" },
  muted: { color: "#94a3b8", margin: 0 },
  barWrap: { marginBottom: "10px" },
  barHead: { display: "flex", justifyContent: "space-between", fontSize: "0.88rem", marginBottom: "4px" },
  track: { height: "8px", background: "#0f172a", borderRadius: "999px", overflow: "hidden" },
  fill: { height: "100%", borderRadius: "999px" },
  topBar: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px", marginBottom: "12px" },
  sel: { background: "#0f172a", color: "#f8fafc", border: "1px solid #475569", borderRadius: "8px", padding: "6px 10px" },
  tbl: { width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" },
  th: { textAlign: "left", padding: "9px 10px", borderBottom: "1px solid #334155", color: "#94a3b8", fontSize: "0.75rem", textTransform: "uppercase" },
  tr: { borderBottom: "1px solid #263349" },
  td: { padding: "9px 10px", whiteSpace: "nowrap" },
};