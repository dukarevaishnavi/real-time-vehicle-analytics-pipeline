import { useEffect, useState, useCallback, useMemo } from "react";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

const COLOR_MAP = {
  blue: "#3b82f6",
  white: "#f8fafc",
  gray: "#94a3b8",
  black: "#475569",
  red: "#ef4444",
  green: "#22c55e",
  yellow: "#eab308",
  other: "#a855f7",
};

function getRowDateString(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts).slice(0, 10);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function App() {
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [sources, setSources] = useState([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [direction, setDirection] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [color, setColor] = useState("");
  const [limit, setLimit] = useState(25);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [showVideo, setShowVideo] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const hasActiveFilters = Boolean(
    selectedDate || sourceLabel || direction || vehicleType || color
  );

  const resetFilters = () => {
    setSelectedDate("");
    setSourceLabel("");
    setDirection("");
    setVehicleType("");
    setColor("");
  };

  const fetchData = useCallback(async () => {
    try {
      const fetchLimit = selectedDate ? Math.max(limit, 200) : limit;
      const eventParams = new URLSearchParams({ limit: String(fetchLimit) });
      const sumParams = new URLSearchParams();

      if (selectedDate) {
        eventParams.append("date", selectedDate);
        sumParams.append("date", selectedDate);
      }
      if (sourceLabel) {
        eventParams.append("source_label", sourceLabel);
        sumParams.append("source_label", sourceLabel);
      }
      if (direction) {
        eventParams.append("direction", direction);
        sumParams.append("direction", direction);
      }
      if (vehicleType) {
        eventParams.append("vehicle_type", vehicleType);
        sumParams.append("vehicle_type", vehicleType);
      }
      if (color) {
        eventParams.append("color", color);
        sumParams.append("color", color);
      }

      const [sumRes, evRes, srcRes] = await Promise.all([
        fetch(`${API_BASE}/api/summary?${sumParams.toString()}`),
        fetch(`${API_BASE}/api/events?${eventParams.toString()}`),
        fetch(`${API_BASE}/api/sources`),
      ]);

      if (!sumRes.ok) throw new Error(`Summary HTTP ${sumRes.status}`);
      if (!evRes.ok) throw new Error(`Events HTTP ${evRes.status}`);

      const sumData = await sumRes.json();
      const evData = await evRes.json();

      setSummary(sumData);
      const rawEvents = Array.isArray(evData.events) ? evData.events : [];
      const filteredEvents = selectedDate
        ? rawEvents.filter((row) => getRowDateString(row.timestamp) === selectedDate)
        : rawEvents;

      setEvents(filteredEvents.slice(0, limit));

      if (srcRes.ok) {
        const srcData = await srcRes.json();
        setSources(Array.isArray(srcData.sources) ? srcData.sources : []);
      }

      setError("");
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(`Backend fetch error (${API_BASE}): ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, sourceLabel, direction, vehicleType, color, limit]);

  useEffect(() => {
    fetchData();
    if (!autoRefresh) return;
    const id = setInterval(fetchData, 2500);
    return () => clearInterval(id);
  }, [fetchData, autoRefresh]);

  const effectiveTotals = useMemo(() => {
    if (!selectedDate) {
      return {
        total_events: Number(summary?.total_events ?? summary?.totals?.total_events ?? 0),
        total_in: Number(summary?.total_in ?? summary?.totals?.total_in ?? 0),
        total_out: Number(summary?.total_out ?? summary?.totals?.total_out ?? 0),
      };
    }
    const inCount = events.filter(
      (r) => String(r.direction || "").toUpperCase() === "IN"
    ).length;
    const outCount = events.filter(
      (r) => String(r.direction || "").toUpperCase() === "OUT"
    ).length;
    return {
      total_events: events.length,
      total_in: inCount,
      total_out: outCount,
    };
  }, [selectedDate, summary, events]);

  const byType = useMemo(() => {
    const raw = summary?.by_type || summary?.by_vehicle_type || [];
    return raw.map((x) => ({
      vehicle_type: x.vehicle_type ?? x.name ?? "unknown",
      count: Number(x.count ?? 0),
    }));
  }, [summary]);

  const byColor = useMemo(() => {
    const raw = summary?.by_color || [];
    return raw.map((x) => ({
      color: x.color ?? x.name ?? "unknown",
      count: Number(x.count ?? 0),
    }));
  }, [summary]);

  const maxType = Math.max(1, ...byType.map((x) => x.count || 0));
  const maxColor = Math.max(1, ...byColor.map((x) => x.count || 0));

  const dirTotal = Math.max(
    1,
    (effectiveTotals.total_in || 0) + (effectiveTotals.total_out || 0)
  );
  const inPct = Math.round(((effectiveTotals.total_in || 0) / dirTotal) * 100);
  const outPct = 100 - inPct;

  const formatTimestamp = (ts) => {
    if (!ts) return "-";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts);
    return d.toLocaleString([], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  return (
    <div className="full-app">
      <style>{`
        *, *::before, *::after { box-sizing: border-box; }
        html, body {
          display: block !important;
          width: 100% !important;
          max-width: 100% !important;
          min-height: 100vh !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #0a0f1a !important;
          color: #f1f5f9 !important;
          font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
          font-size: 16px;
          overflow-x: hidden;
        }
        #root {
          display: block !important;
          width: 100% !important;
          max-width: 100% !important;
          min-height: 100vh !important;
          margin: 0 !important;
          padding: 0 !important;
          text-align: left !important;
        }
        .full-app {
          width: 100%;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          background: #0a0f1a;
        }

        .top-header {
          width: 100%;
          background: linear-gradient(180deg, #111827 0%, #0d1320 100%);
          border-bottom: 1px solid #1e293b;
          padding: 16px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .brand-box {
          display: flex;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }
        .logo-mark {
          width: 52px;
          height: 52px;
          border-radius: 14px;
          background: linear-gradient(135deg, #2563eb 0%, #06b6d4 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 8px 20px rgba(37, 99, 235, 0.35);
        }
        .header-title {
          margin: 0;
          font-size: 1.75rem;
          font-weight: 800;
          letter-spacing: -0.02em;
          line-height: 1.15;
          color: #f8fafc;
        }
        .stack-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 8px;
        }
        .stack-pill {
          background: #172236;
          border: 1px solid #2b3d5c;
          color: #cbd5e1;
          font-size: 0.78rem;
          font-weight: 700;
          padding: 3px 10px;
          border-radius: 999px;
          letter-spacing: 0.02em;
        }
        .controls-strip {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .sync-chip {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: #0b1220;
          border: 1px solid #23324a;
          color: #cbd5e1;
          font-size: 0.92rem;
          font-weight: 600;
          padding: 10px 14px;
          border-radius: 10px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .live-indicator {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #22c55e;
          box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.25);
        }
        .ui-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border: 1px solid transparent;
          border-radius: 10px;
          padding: 11px 19px;
          font-size: 1rem;
          font-weight: 700;
          color: #fff;
          cursor: pointer;
          white-space: nowrap;
          transition: background 0.15s ease, transform 0.1s ease;
        }
        .ui-btn:active { transform: scale(0.98); }
        .btn-stream-on { background: #2563eb; border-color: #60a5fa; }
        .btn-auto-on { background: #15803d; border-color: #4ade80; }
        .btn-toggle-off { background: #131c2e; border-color: #263349; color: #94a3b8; }
        .btn-refresh { background: #1d2b44; border-color: #3a4f75; color: #f8fafc; }
        .btn-refresh:hover { background: #263858; }

        .workspace {
          width: 100%;
          flex: 1;
          padding: 16px 20px 24px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .err-banner {
          width: 100%;
          background: #450a0a;
          border: 1px solid #ef4444;
          color: #fecaca;
          padding: 12px 16px;
          border-radius: 8px;
          font-size: 0.92rem;
        }

        .hero-grid {
          width: 100%;
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        .card {
          width: 100%;
          background: #101726;
          border: 1px solid #1e293b;
          border-radius: 10px;
          padding: 16px 18px;
        }
        .card-top {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 12px;
        }
        .card-heading {
          margin: 0;
          font-size: 1.12rem;
          font-weight: 700;
          color: #f8fafc;
        }
        .tag-badge {
          background: #0a0f1a;
          border: 1px solid #243247;
          color: #93c5fd;
          font-size: 0.84rem;
          font-weight: 600;
          padding: 4px 10px;
          border-radius: 6px;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .left-stream-card .card-heading {
          font-size: 1.35rem;
          font-weight: 800;
          letter-spacing: -0.015em;
        }
        .left-stream-card .tag-badge {
          font-size: 0.92rem;
          font-weight: 700;
          padding: 5px 12px;
        }

        .video-wrapper {
          width: 100%;
          aspect-ratio: 16 / 9;
          background: #050811;
          border: 1px solid #1e293b;
          border-radius: 8px;
          overflow: hidden;
        }
        .video-wrapper img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .side-stack {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 14px;
        }
        .big-boxes-col {
          width: 100%;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .big-kpi-box {
          width: 100%;
          flex: 1;
          min-height: 118px;
          background: #0b111e;
          border: 1.5px solid #2b3e5c;
          border-left-width: 5px;
          border-radius: 12px;
          padding: 18px 22px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
        }
        .b-total { border-left-color: #60a5fa; }
        .b-in { border-left-color: #22c55e; }
        .b-out { border-left-color: #38bdf8; }

        .big-kpi-label {
          font-size: 1.35rem;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #ffffff;
          line-height: 1.2;
        }
        .big-kpi-sub {
          font-size: 1.05rem;
          font-weight: 600;
          color: #cbd5e1;
          margin-top: 6px;
          line-height: 1.25;
        }
        .big-kpi-val {
          font-size: 2.65rem;
          font-weight: 900;
          font-variant-numeric: tabular-nums;
          line-height: 1;
        }

        .direction-line-row {
          width: 100%;
          background: #0b111e;
          border: 1.5px solid #2b3e5c;
          border-radius: 12px;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          gap: 16px;
        }
        .direction-label-text {
          font-size: 1.15rem;
          font-weight: 800;
          text-transform: lowercase;
          color: #f8fafc;
          letter-spacing: 0.01em;
          white-space: nowrap;
        }
        .direction-line-track {
          position: relative;
          flex: 1;
          height: 12px;
          border-radius: 999px;
          background: #172236;
          border: 1px solid #293b57;
          overflow: hidden;
          display: flex;
        }
        .dir-bar-in {
          height: 100%;
          background: #22c55e;
          transition: width 0.35s ease;
        }
        .dir-bar-out {
          height: 100%;
          background: #38bdf8;
          transition: width 0.35s ease;
        }
        .direction-stats-inline {
          font-size: 1rem;
          font-weight: 800;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }

        .charts-grid {
          width: 100%;
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        .bar-row { margin-bottom: 12px; }
        .bar-row:last-child { margin-bottom: 0; }
        .bar-top {
          display: flex;
          justify-content: space-between;
          font-size: 0.96rem;
          margin-bottom: 6px;
          font-variant-numeric: tabular-nums;
        }
        .label-with-dot {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          text-transform: capitalize;
        }
        .dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.2);
        }
        .track {
          width: 100%;
          height: 9px;
          background: #0a0f1a;
          border-radius: 999px;
          overflow: hidden;
        }
        .fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.3s ease;
        }

        .filters-grid {
          width: 100%;
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
          margin-bottom: 14px;
        }
        .select-ctrl {
          width: 100%;
          background: #0a0f1a;
          color: #f1f5f9;
          border: 1px solid #243247;
          border-radius: 8px;
          padding: 9px 12px;
          font-size: 0.92rem;
          outline: none;
        }
        .date-ctrl {
          color-scheme: dark;
        }
        .reset-btn {
          padding: 9px 14px;
          font-size: 0.88rem;
          border-radius: 8px;
        }

        .table-scroll {
          width: 100%;
          overflow-x: auto;
          border: 1px solid #1e293b;
          border-radius: 8px;
        }
        .data-tbl {
          width: 100%;
          min-width: 720px;
          border-collapse: collapse;
          font-size: 0.94rem;
          font-variant-numeric: tabular-nums;
        }
        .data-tbl th {
          background: #0b111e;
          color: #94a3b8;
          font-size: 0.8rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          text-align: left;
          padding: 11px 14px;
          border-bottom: 1px solid #1e293b;
        }
        .data-tbl td {
          padding: 10px 14px;
          border-bottom: 1px solid #162033;
          white-space: nowrap;
        }
        .data-tbl tbody tr:hover {
          background: #152036;
        }
        .dir-pill {
          padding: 3px 10px;
          border-radius: 999px;
          font-size: 0.8rem;
          font-weight: 700;
        }
        .in-pill { background: rgba(34, 197, 94, 0.16); color: #4ade80; }
        .out-pill { background: rgba(56, 189, 248, 0.16); color: #38bdf8; }

        @media (min-width: 640px) {
          .filters-grid { grid-template-columns: repeat(2, 1fr); }
        }

        @media (min-width: 1024px) {
          .top-header {
            flex-direction: row;
            justify-content: space-between;
            align-items: center;
            padding: 20px 26px;
          }
          .header-title { font-size: 2.2rem; }
          .left-stream-card .card-heading { font-size: 1.45rem; }
          .workspace { padding: 16px 22px 24px; }
          .hero-grid {
            grid-template-columns: ${showVideo ? "1.55fr 1fr" : "1fr"};
            align-items: stretch;
          }
          .charts-grid { grid-template-columns: repeat(2, 1fr); }
          .filters-grid {
            grid-template-columns: 1.35fr 1.8fr 1fr 1fr 1fr 0.75fr auto;
          }
        }
      `}</style>

      <header className="top-header">
        <div className="brand-box">
          <div className="logo-mark" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="header-title">Vehicle Analytics & Live Vision</h1>
            <div className="stack-pills">
              <span className="stack-pill">YOLOv8</span>
              <span className="stack-pill">OpenCV</span>
              <span className="stack-pill">FastAPI</span>
              <span className="stack-pill">PostgreSQL</span>
            </div>
          </div>
        </div>

        <div className="controls-strip">
          <span className="sync-chip">
            <span className="live-indicator" />
            {lastUpdated ? `Live • ${lastUpdated}` : "Connecting..."}
          </span>
          <button
            className={`ui-btn ${showVideo ? "btn-stream-on" : "btn-toggle-off"}`}
            onClick={() => setShowVideo((v) => !v)}
          >
            Stream: {showVideo ? "ON" : "OFF"}
          </button>
          <button
            className={`ui-btn ${autoRefresh ? "btn-auto-on" : "btn-toggle-off"}`}
            onClick={() => setAutoRefresh((v) => !v)}
          >
            Auto-Refresh: {autoRefresh ? "ON" : "OFF"}
          </button>
          <button className="ui-btn btn-refresh" onClick={fetchData}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
            Refresh
          </button>
        </div>
      </header>

      <main className="workspace">
        {error && <div className="err-banner">{error}</div>}

        <section className="hero-grid">
          {showVideo && (
            <div className="card left-stream-card">
              <div className="card-top">
                <h2 className="card-heading">Live OpenCV Vision Stream</h2>
                <span className="tag-badge">
                  {selectedDate ? `Date: ${selectedDate}` : sourceLabel || "All Runs"}
                </span>
              </div>
              <div className="video-wrapper">
                <img
                  key={showVideo ? "stream-on" : "stream-off"}
                  src={`${API_BASE}/api/video_feed`}
                  alt="Live Vehicle Detection Stream"
                />
              </div>
            </div>
          )}

          <div className="card side-stack">
            <div className="big-boxes-col">
              <div className="big-kpi-box b-total">
                <div>
                  <div className="big-kpi-label">Total Events</div>
                  <div className="big-kpi-sub">
                    {selectedDate ? `On ${selectedDate}` : "Crossed counting line"}
                  </div>
                </div>
                <div className="big-kpi-val" style={{ color: "#f8fafc" }}>
                  {effectiveTotals.total_events.toLocaleString()}
                </div>
              </div>

              <div className="big-kpi-box b-in">
                <div>
                  <div className="big-kpi-label">Total IN</div>
                  <div className="big-kpi-sub">Inbound lane traffic</div>
                </div>
                <div className="big-kpi-val" style={{ color: "#4ade80" }}>
                  {effectiveTotals.total_in.toLocaleString()}
                </div>
              </div>

              <div className="big-kpi-box b-out">
                <div>
                  <div className="big-kpi-label">Total OUT</div>
                  <div className="big-kpi-sub">Outbound lane traffic</div>
                </div>
                <div className="big-kpi-val" style={{ color: "#38bdf8" }}>
                  {effectiveTotals.total_out.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="direction-line-row">
              <span className="direction-label-text">direction</span>
              <div className="direction-line-track" title={`IN ${inPct}% / OUT ${outPct}%`}>
                <div className="dir-bar-in" style={{ width: `${inPct}%` }} />
                <div className="dir-bar-out" style={{ width: `${outPct}%` }} />
              </div>
              <span className="direction-stats-inline">
                <span style={{ color: "#4ade80" }}>{effectiveTotals.total_in}</span>
                {" / "}
                <span style={{ color: "#38bdf8" }}>{effectiveTotals.total_out}</span>
              </span>
            </div>
          </div>
        </section>

        <section className="charts-grid">
          <div className="card">
            <div className="card-top">
              <h2 className="card-heading">Traffic by Vehicle Class</h2>
              <span className="tag-badge">{byType.length} Classes</span>
            </div>
            {byType.length === 0 ? (
              <p style={{ color: "#94a3b8", margin: 0, fontSize: "0.92rem" }}>No class data.</p>
            ) : (
              byType.map((x) => {
                const pct = Math.round(((x.count || 0) / maxType) * 100);
                return (
                  <div key={x.vehicle_type} className="bar-row">
                    <div className="bar-top">
                      <span className="label-with-dot">{x.vehicle_type}</span>
                      <strong>{x.count}</strong>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${pct}%`, background: "#3b82f6" }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="card">
            <div className="card-top">
              <h2 className="card-heading">Traffic by Detected Color</h2>
              <span className="tag-badge">{byColor.length} Colors</span>
            </div>
            {byColor.length === 0 ? (
              <p style={{ color: "#94a3b8", margin: 0, fontSize: "0.92rem" }}>No color data.</p>
            ) : (
              byColor.map((x) => {
                const pct = Math.round(((x.count || 0) / maxColor) * 100);
                const dotColor = COLOR_MAP[String(x.color).toLowerCase()] || "#f59e0b";
                return (
                  <div key={x.color} className="bar-row">
                    <div className="bar-top">
                      <span className="label-with-dot">
                        <span className="dot" style={{ background: dotColor }} />
                        {x.color}
                      </span>
                      <strong>{x.count}</strong>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${pct}%`, background: "#f59e0b" }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-top">
            <h2 className="card-heading">
              {selectedDate ? `Vehicle Events (${selectedDate})` : "Recent Vehicle Events"}
            </h2>
            <span className="tag-badge">{events.length} rows</span>
          </div>

          <div className="filters-grid">
            <input
              type="date"
              className="select-ctrl date-ctrl"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Filter by Date"
            />

            <select
              className="select-ctrl"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
            >
              <option value="">All Videos / Sessions</option>
              {sources.map((src) => (
                <option key={src.source_label} value={src.source_label}>
                  {src.source_label} ({src.event_count})
                </option>
              ))}
            </select>

            <select
              className="select-ctrl"
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
            >
              <option value="">All Directions</option>
              <option value="IN">IN</option>
              <option value="OUT">OUT</option>
            </select>

            <select
              className="select-ctrl"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
            >
              <option value="">All Types</option>
              <option value="car">car</option>
              <option value="motorcycle">motorcycle</option>
              <option value="bus">bus</option>
              <option value="truck">truck</option>
            </select>

            <select
              className="select-ctrl"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            >
              <option value="">All Colors</option>
              <option value="blue">blue</option>
              <option value="white">white</option>
              <option value="gray">gray</option>
              <option value="black">black</option>
              <option value="red">red</option>
              <option value="green">green</option>
              <option value="other">other</option>
            </select>

            <select
              className="select-ctrl"
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                className="ui-btn btn-refresh reset-btn"
                onClick={resetFilters}
              >
                Reset
              </button>
            )}
          </div>

          {loading ? (
            <p style={{ color: "#94a3b8", margin: 0 }}>Loading...</p>
          ) : events.length === 0 ? (
            <p style={{ color: "#94a3b8", margin: 0 }}>
              {selectedDate
                ? `${selectedDate} ke liye koi record nahi mila.`
                : "No events found."}
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-tbl">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Vehicle ID</th>
                    <th>Vehicle Type</th>
                    <th>Color</th>
                    <th>Direction</th>
                    <th>Timestamp</th>
                    <th>Session</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((r, i) => {
                    const dir = String(r.direction || "").toUpperCase();
                    const dotColor = COLOR_MAP[String(r.color || "other").toLowerCase()] || "#94a3b8";
                    return (
                      <tr key={r.id ?? i}>
                        <td>{r.id ?? "-"}</td>
                        <td>{r.vehicle_id ?? "-"}</td>
                        <td style={{ textTransform: "capitalize" }}>{r.vehicle_type ?? "-"}</td>
                        <td>
                          <span className="label-with-dot">
                            <span className="dot" style={{ background: dotColor }} />
                            {r.color ?? "-"}
                          </span>
                        </td>
                        <td>
                          <span className={`dir-pill ${dir === "IN" ? "in-pill" : "out-pill"}`}>
                            {dir || "-"}
                          </span>
                        </td>
                        <td>{formatTimestamp(r.timestamp)}</td>
                        <td style={{ color: "#94a3b8" }}>{r.source_label || "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}