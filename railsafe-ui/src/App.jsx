import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Layers,
  LayoutDashboard,
  MapPin,
  Radar,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { WORK_ORDERS } from './data/mockRailSafe';

const API_BASE = 'http://localhost:8000';

function TrendChart({ history, color = '#0f766e' }) {
  const width = 420;
  const height = 165;
  const pad = 26;
  const maxS = 5.0;

  const points = history.map((pt, i) => {
    const x = pad + (i / Math.max(history.length - 1, 1)) * (width - pad * 2);
    const y = height - pad - (pt.s / maxS) * (height - pad * 2);
    return { x, y, ...pt };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `${pad},${height - pad} ${polyline} ${width - pad},${height - pad}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto' }}>
      <defs>
        <linearGradient id="trendGradLight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[1, 2, 3, 4, 5].map((lvl) => {
        const y = height - pad - (lvl / maxS) * (height - pad * 2);
        return (
          <g key={lvl}>
            <line x1={pad} x2={width - pad} y1={y} y2={y} stroke="#e2e6ec" strokeDasharray="3 4" />
            <text x={6} y={y + 3} fill="#6b7280" fontSize="9" fontFamily="JetBrains Mono">
              {lvl.toFixed(0)}
            </text>
          </g>
        );
      })}

      <polygon points={area} fill="url(#trendGradLight)" />
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />

      {points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="4.5" fill="#ffffff" stroke={color} strokeWidth="2.2" />
          <text x={p.x} y={height - 6} fill="#4b5563" fontSize="9" textAnchor="middle" fontFamily="JetBrains Mono">
            {p.date}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function App() {
  const [orders, setOrders] = useState(WORK_ORDERS);
  const [selectedId, setSelectedId] = useState(WORK_ORDERS[0].id);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('riskScore');
  const [search, setSearch] = useState('');
  const [sliderPos, setSliderPos] = useState(50);
  const [activeNav, setActiveNav] = useState('overview');

  // Live YOLO26m upload state
  const [uploadFile, setUploadFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadSegment, setUploadSegment] = useState('JP-AII Km 114.6');
  const [uploadDate, setUploadDate] = useState('2026-12-26');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState('');
  const [liveResult, setLiveResult] = useState(null);

  const selected = useMemo(
    () => orders.find((o) => o.id === selectedId) || orders[0],
    [orders, selectedId]
  );

  const filteredOrders = useMemo(() => {
    return orders
      .filter((o) => {
        const matchP = priorityFilter === 'ALL' || o.priority === priorityFilter;
        const q = search.toLowerCase();
        const matchQ =
          o.id.toLowerCase().includes(q) ||
          o.componentId.toLowerCase().includes(q) ||
          o.segment.toLowerCase().includes(q) ||
          o.defectClass.toLowerCase().includes(q);
        return matchP && matchQ;
      })
      .sort((a, b) => b[sortBy] - a[sortBy]);
  }, [orders, priorityFilter, search, sortBy]);

  const p1Count = orders.filter((o) => o.priority === 'P1').length;
  const meanVelocity = (orders.reduce((acc, o) => acc + o.velocity, 0) / orders.length).toFixed(3);
  const badgeClass = (p) => `badge badge-${p.toLowerCase()}`;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setLiveResult(null);
    setInspectError('');
  };

  const runLiveDetection = async () => {
    if (!uploadFile) {
      setInspectError('Please choose a railway track image first.');
      return;
    }
    setInspecting(true);
    setInspectError('');
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('segment', uploadSegment);
      formData.append('inspection_date', uploadDate);

      const res = await fetch(`${API_BASE}/api/inspect`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data = await res.json();
      setLiveResult(data);

      // Add top detected defect to Work-Order Queue
      if (data.detections?.length) {
        const top = [...data.detections].sort((a, b) => b.severity - a.severity)[0];
        const risk = Math.min(99, Math.round((top.severity * 16 + top.confidence * 25) * 10) / 10);
        const priority = risk >= 70 ? 'P1' : risk >= 50 ? 'P2' : risk >= 30 ? 'P3' : 'P4';
        const newId = `WO-${1050 + orders.length}`;
        const newOrder = {
          id: newId,
          componentId: `CMP-LIVE-${orders.length + 1}`,
          segment: data.segment,
          defectClass: top.defectClass,
          priority,
          riskScore: risk,
          currentSeverity: top.severity,
          prevSeverity: Math.max(0, Number((top.severity - 0.5).toFixed(1))),
          velocity: 0.08,
          criticality: top.defectClass === 'broken_rail' || top.defectClass === 'crack' ? 1.0 : 0.8,
          confidence: top.confidence,
          coords: top.coords,
          inspections: 1,
          lastSeen: data.inspectionDate,
          status: 'Live Detection',
          history: [
            { date: 'Prev', s: Math.max(0, Number((top.severity - 0.5).toFixed(1))) },
            { date: data.inspectionDate.slice(5), s: top.severity },
          ],
        };
        setOrders((prev) => [newOrder, ...prev]);
        setSelectedId(newId);
      }
    } catch (err) {
      setInspectError(`Could not reach FastAPI backend at ${API_BASE}: ${err.message}`);
    } finally {
      setInspecting(false);
    }
  };

  const exportCSV = () => {
    const headers = [
      'WorkOrder', 'ComponentID', 'Segment', 'DefectClass', 'Priority', 'RiskScore',
      'Severity', 'PrevSeverity', 'Velocity_dSdt', 'Criticality', 'Confidence', 'LastSeen', 'Status',
    ];
    const rows = filteredOrders.map((o) =>
      [o.id, o.componentId, o.segment, o.defectClass, o.priority, o.riskScore,
       o.currentSeverity, o.prevSeverity, o.velocity, o.criticality, o.confidence, o.lastSeen, o.status].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'railsafe_work_orders.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const dispatchCrew = (id) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status: 'Crew Dispatched' } : o)));
  };

  const renderCompareWidget = (large = false) => (
    <>
      <div className={`compare-stage ${large ? 'large' : ''}`}>
        <div className="compare-track-bg" />
        <div className="compare-layer">
          <div className="bbox bbox-t1">
            {selected.defectClass} S={selected.currentSeverity.toFixed(1)}
          </div>
          <div className="mono" style={{ fontSize: '0.72rem', color: '#991b1b', fontWeight: 600 }}>
            Latest · {selected.lastSeen} (conf {(selected.confidence * 100).toFixed(0)}%)
          </div>
        </div>
        <div
          className="compare-layer"
          style={{
            clipPath: `inset(0 ${100 - sliderPos}% 0 0)`,
            background: 'rgba(241, 245, 249, 0.9)',
            borderRight: '2.5px solid #ea580c',
          }}
        >
          <div className="bbox bbox-t0">prev S={selected.prevSeverity.toFixed(1)}</div>
          <div className="mono" style={{ fontSize: '0.72rem', color: '#92400e', fontWeight: 600 }}>
            Previous Inspection
          </div>
        </div>
      </div>

      <div className="compare-slider-wrap">
        <span className="mono">Before</span>
        <input
          type="range"
          min="0"
          max="100"
          value={sliderPos}
          onChange={(e) => setSliderPos(Number(e.target.value))}
          className="compare-slider"
        />
        <span className="mono">Latest</span>
      </div>
    </>
  );

  const renderTable = () => (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Component</th>
            <th>Segment</th>
            <th>Defect Class</th>
            <th>Priority</th>
            <th>Risk</th>
            <th>Severity</th>
            <th>Prev</th>
            <th>dS/dt</th>
            <th>Crit.</th>
            <th>Conf.</th>
            <th>Last Seen</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {filteredOrders.map((o) => (
            <tr
              key={o.id}
              className={o.id === selected.id ? 'selected' : ''}
              onClick={() => {
                setSelectedId(o.id);
                setDrawerOpen(true);
              }}
            >
              <td className="mono" style={{ fontWeight: 600 }}>{o.id}</td>
              <td className="mono">{o.componentId}</td>
              <td>{o.segment}</td>
              <td className="mono" style={{ color: '#0f766e', fontWeight: 500 }}>{o.defectClass}</td>
              <td><span className={badgeClass(o.priority)}>{o.priority}</span></td>
              <td className="mono" style={{ fontWeight: 700 }}>{o.riskScore.toFixed(1)}</td>
              <td className="mono">{o.currentSeverity.toFixed(1)}</td>
              <td className="mono" style={{ color: 'var(--text-muted)' }}>{o.prevSeverity.toFixed(1)}</td>
              <td className="mono" style={{ color: o.velocity >= 0.09 ? '#dc2626' : '#4b5563', fontWeight: 600 }}>
                +{o.velocity.toFixed(2)}
              </td>
              <td className="mono">{o.criticality.toFixed(1)}</td>
              <td className="mono">{(o.confidence * 100).toFixed(0)}%</td>
              <td className="mono">{o.lastSeen}</td>
              <td>{o.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Radar size={20} />
          </div>
          <div>
            <div className="brand-title">RailSafe</div>
            <div className="brand-sub">YOLO26m // dS/dt</div>
          </div>
        </div>

        <nav className="nav-group">
          <div className="nav-label">Command Center</div>
          <button
            className={`nav-btn ${activeNav === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveNav('overview')}
          >
            <LayoutDashboard size={17} /> Overview
          </button>
          <button
            className={`nav-btn ${activeNav === 'inspector' ? 'active' : ''}`}
            onClick={() => setActiveNav('inspector')}
          >
            <Layers size={17} /> Temporal Inspector
          </button>
          <button
            className={`nav-btn ${activeNav === 'queue' ? 'active' : ''}`}
            onClick={() => setActiveNav('queue')}
          >
            <AlertTriangle size={17} /> Work-Order Queue
          </button>
        </nav>

        <div className="model-status">
          <div>
            <span className="status-dot" />
            <strong>YOLO26m Live API</strong>
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>7-Class Merged Schema</div>
          <div className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
            localhost:8000 · imgsz=1024
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="page-title">
            <h1>
              {activeNav === 'overview' && 'Track Health Command Center'}
              {activeNav === 'inspector' && 'Temporal Frame Inspector'}
              {activeNav === 'queue' && 'Prioritized Work-Order Queue'}
            </h1>
            <p>
              {activeNav === 'overview' && 'Longitudinal defect tracking, deterioration velocity (dS/dt), and risk-ranked dispatch'}
              {activeNav === 'inspector' && 'Upload live track images for YOLO26m detection or compare historical inspection frames'}
              {activeNav === 'queue' && 'Filter, sort, export CSV, and dispatch maintenance crews by composite risk'}
            </p>
          </div>
          <div className="topbar-actions">
            <button className="btn" onClick={exportCSV}>
              <Download size={15} /> Export CSV
            </button>
            <button className="btn btn-primary" onClick={() => setDrawerOpen(true)}>
              <Send size={15} /> Dispatch {selected.id}
            </button>
          </div>
        </header>

        {/* OVERVIEW VIEW */}
        {activeNav === 'overview' && (
          <>
            <section className="kpi-grid">
              <div className="card kpi-card">
                <div className="kpi-head">
                  <span>Active P1 Critical</span>
                  <AlertTriangle size={16} color="#dc2626" />
                </div>
                <div className="kpi-value" style={{ color: '#dc2626' }}>{p1Count}</div>
                <div className="kpi-delta">Composite Risk ≥ 70</div>
              </div>
              <div className="card kpi-card">
                <div className="kpi-head">
                  <span>Mean Velocity (dS/dt)</span>
                  <Activity size={16} color="#d97706" />
                </div>
                <div className="kpi-value">+{meanVelocity}</div>
                <div className="kpi-delta">Severity pts / week</div>
              </div>
              <div className="card kpi-card">
                <div className="kpi-head">
                  <span>Components Tracked</span>
                  <MapPin size={16} color="#0f766e" />
                </div>
                <div className="kpi-value">{orders.length}</div>
                <div className="kpi-delta">Active spatial matches</div>
              </div>
              <div className="card kpi-card">
                <div className="kpi-head">
                  <span>Top Risk Score</span>
                  <CheckCircle2 size={16} color="#059669" />
                </div>
                <div className="kpi-value">{Math.max(...orders.map((o) => o.riskScore)).toFixed(1)}</div>
                <div className="kpi-delta">{selected.segment}</div>
              </div>
            </section>

            <section className="split-grid">
              <div className="card">
                <div className="section-header">
                  <h2>Temporal Comparison · {selected.componentId}</h2>
                  <span className={badgeClass(selected.priority)}>{selected.priority}</span>
                </div>
                {renderCompareWidget(false)}
              </div>

              <div className="card">
                <div className="section-header">
                  <h2>Severity Progression (dS/dt = +{selected.velocity.toFixed(2)}/wk)</h2>
                  <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {selected.coords}
                  </span>
                </div>
                <TrendChart
                  history={selected.history}
                  color={selected.priority === 'P1' ? '#dc2626' : selected.priority === 'P2' ? '#d97706' : '#0f766e'}
                />
              </div>
            </section>

            <section className="card">
              <div className="section-header">
                <h2>Recent High-Priority Orders</h2>
                <button className="btn" onClick={() => setActiveNav('queue')}>View Full Queue</button>
              </div>
              {renderTable()}
            </section>
          </>
        )}

        {/* TEMPORAL INSPECTOR VIEW */}
        {activeNav === 'inspector' && (
          <>
            {/* Live YOLO26m Upload Card */}
            <section className="card">
              <div className="section-header" style={{ flexWrap: 'wrap' }}>
                <h2>Live YOLO26m Track Inspection</h2>
                <span className="badge badge-p4">Connected: {API_BASE}</span>
              </div>

              <div className="filter-bar" style={{ marginBottom: 14 }}>
                <input type="file" accept="image/*" onChange={handleFileChange} />
                <input
                  className="input-search"
                  placeholder="Segment (e.g. JP-AII Km 114.6)"
                  value={uploadSegment}
                  onChange={(e) => setUploadSegment(e.target.value)}
                />
                <input
                  type="date"
                  className="select-sort"
                  value={uploadDate}
                  onChange={(e) => setUploadDate(e.target.value)}
                />
                <button className="btn btn-primary" onClick={runLiveDetection} disabled={inspecting}>
                  <Upload size={15} /> {inspecting ? 'Analyzing...' : 'Run Detection'}
                </button>
              </div>

              {inspectError && (
                <div style={{ color: '#dc2626', fontSize: '0.84rem', marginBottom: 12 }}>
                  {inspectError}
                </div>
              )}

              {previewUrl && (
                <div className="split-grid">
                  <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-strong)' }}>
                    <img
                      src={previewUrl}
                      alt="Uploaded track frame"
                      style={{ width: '100%', display: 'block', height: 'auto' }}
                    />
                    {liveResult?.imageWidth && liveResult.detections.map((d, idx) => {
                      const [x1, y1, x2, y2] = d.bbox;
                      const left = (x1 / liveResult.imageWidth) * 100;
                      const top = (y1 / liveResult.imageHeight) * 100;
                      const width = ((x2 - x1) / liveResult.imageWidth) * 100;
                      const height = ((y2 - y1) / liveResult.imageHeight) * 100;
                      const boxColor = d.severity >= 4 ? '#dc2626' : '#ea580c';
                      return (
                        <div
                          key={idx}
                          style={{
                            position: 'absolute',
                            left: `${left}%`,
                            top: `${top}%`,
                            width: `${width}%`,
                            height: `${height}%`,
                            border: `2px solid ${boxColor}`,
                            background: 'rgba(220, 38, 38, 0.12)',
                            pointerEvents: 'none',
                          }}
                        >
                          <span
                            className="mono"
                            style={{
                              position: 'absolute',
                              top: -20,
                              left: 0,
                              background: boxColor,
                              color: '#fff',
                              fontSize: '0.68rem',
                              padding: '1px 5px',
                              borderRadius: 3,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {d.defectClass} {(d.confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <h3 style={{ fontSize: '0.92rem', marginBottom: 10 }}>
                      {liveResult ? `Detections (${liveResult.count})` : 'Ready to run inference'}
                    </h3>
                    {liveResult?.detections?.length ? (
                      <div className="component-list">
                        {liveResult.detections.map((d, i) => (
                          <div key={i} className="kv-box">
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <strong style={{ color: d.severity >= 4 ? '#dc2626' : '#ea580c' }}>
                                {d.defectClass}
                              </strong>
                              <span className="mono">{(d.confidence * 100).toFixed(1)}% conf</span>
                            </div>
                            <span style={{ marginTop: 4 }}>
                              Severity {d.severity.toFixed(1)} · Coords {d.coords}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : liveResult ? (
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        No defects detected above confidence threshold (0.25).
                      </p>
                    ) : (
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        Click <strong>Run Detection</strong> to analyze this frame with your local YOLO26m model.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Existing Component Timeline */}
            <section className="inspector-layout">
              <div className="card">
                <div className="section-header">
                  <h2>Tracked Components</h2>
                </div>
                <div className="component-list">
                  {orders.map((o) => (
                    <button
                      key={o.id}
                      className={`comp-item ${o.id === selected.id ? 'active' : ''}`}
                      onClick={() => setSelectedId(o.id)}
                    >
                      <div className="comp-item-top">
                        <span>{o.componentId}</span>
                        <span className={badgeClass(o.priority)}>{o.priority}</span>
                      </div>
                      <div className="comp-item-sub">{o.segment} · {o.defectClass}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="section-header">
                  <h2>{selected.componentId} · {selected.segment}</h2>
                  <span className={badgeClass(selected.priority)}>Risk {selected.riskScore.toFixed(1)}</span>
                </div>
                {renderCompareWidget(true)}

                <div className="meta-grid">
                  <div className="kv-box">
                    <span>Current Severity</span>
                    <strong>{selected.currentSeverity.toFixed(1)} / 5.0</strong>
                  </div>
                  <div className="kv-box">
                    <span>Severity Delta (ΔS)</span>
                    <strong style={{ color: selected.currentSeverity > selected.prevSeverity ? '#dc2626' : '#059669' }}>
                      +{(selected.currentSeverity - selected.prevSeverity).toFixed(1)}
                    </strong>
                  </div>
                  <div className="kv-box">
                    <span>Velocity (dS/dt)</span>
                    <strong>+{selected.velocity.toFixed(2)} / wk</strong>
                  </div>
                  <div className="kv-box">
                    <span>Coordinates</span>
                    <strong>{selected.coords}</strong>
                  </div>
                </div>

                <div style={{ marginTop: 22 }}>
                  <div className="section-header">
                    <h2>Historical Severity Curve</h2>
                  </div>
                  <TrendChart
                    history={selected.history}
                    color={selected.priority === 'P1' ? '#dc2626' : selected.priority === 'P2' ? '#d97706' : '#0f766e'}
                  />
                </div>
              </div>
            </section>
          </>
        )}

        {/* WORK-ORDER QUEUE VIEW */}
        {activeNav === 'queue' && (
          <section className="card">
            <div className="section-header" style={{ flexWrap: 'wrap' }}>
              <div className="filter-bar">
                <input
                  className="input-search"
                  placeholder="Search ID, segment, or defect..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className="select-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="riskScore">Sort: Risk Score</option>
                  <option value="velocity">Sort: Velocity (dS/dt)</option>
                  <option value="currentSeverity">Sort: Severity</option>
                </select>
              </div>
              <div className="filter-bar">
                {['ALL', 'P1', 'P2', 'P3', 'P4'].map((p) => (
                  <button
                    key={p}
                    className={`pill-btn ${priorityFilter === p ? 'active' : ''}`}
                    onClick={() => setPriorityFilter(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            {renderTable()}
          </section>
        )}
      </main>

      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <h2>Work Order {selected.id}</h2>
              <button className="btn" onClick={() => setDrawerOpen(false)} style={{ padding: 6 }}>
                <X size={16} />
              </button>
            </div>

            <div className="drawer-kv">
              <div className="kv-box">
                <span>Priority Band</span>
                <strong style={{ color: selected.priority === 'P1' ? '#dc2626' : '#0f766e' }}>
                  {selected.priority} ({selected.riskScore})
                </strong>
              </div>
              <div className="kv-box">
                <span>Deterioration Rate</span>
                <strong>+{selected.velocity.toFixed(2)} / wk</strong>
              </div>
              <div className="kv-box">
                <span>Component ID</span>
                <strong>{selected.componentId}</strong>
              </div>
              <div className="kv-box">
                <span>Current Status</span>
                <strong>{selected.status}</strong>
              </div>
            </div>

            <div className="kv-box">
              <span>Track Segment & Coords</span>
              <strong>{selected.segment} · {selected.coords}</strong>
            </div>

            <button
              className="btn btn-primary"
              style={{ justifyContent: 'center', marginTop: 8 }}
              onClick={() => dispatchCrew(selected.id)}
            >
              <Send size={15} /> Confirm Crew Dispatch
            </button>
          </div>
        </div>
      )}
    </div>
  );
}