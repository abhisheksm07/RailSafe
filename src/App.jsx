import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  Cpu,
  Database,
  Download,
  Layers,
  ScanLine,
  Send,
  ShieldCheck,
  Sparkles,
  TrainFront,
  UploadCloud,
  X,
} from 'lucide-react';
import { CircleMarker, MapContainer, TileLayer } from 'react-leaflet';

const API_BASE = 'http://localhost:8000';

const CORRIDORS = [
  { id: 'JP-AII', name: 'Jaipur–Ajmer Km 114.6', lat: 26.642, lng: 75.012, risk: 'P1' },
  { id: 'JU-BME', name: 'Jodhpur–Barmer Km 42.1', lat: 26.015, lng: 72.185, risk: 'P2' },
  { id: 'BKN-LGH', name: 'Bikaner–Lalgarh Km 18.4', lat: 28.042, lng: 73.311, risk: 'P3' },
  { id: 'KOTA-SWM', name: 'Kota–Sawai Madhopur Km 89.2', lat: 25.612, lng: 76.142, risk: 'P1' },
  { id: 'SBC-MYS', name: 'Bengaluru–Mysuru Km 61.8', lat: 12.662, lng: 77.204, risk: 'P4' },
];

const RISK_HEX = {
  P1: '#e11d48',
  P2: '#ea580c',
  P3: '#4f46e5',
  P4: '#059669',
};

const STAGE1_GROUPS = [
  { group: 'Broken Rail', items: ['broken_rail_high', 'broken_rail_medium', 'broken_rail_low'] },
  { group: 'Corrosion / Rust', items: ['corrosion_high', 'corrosion_medium', 'corrosion_low'] },
  { group: 'Head Checks', items: ['head_checks_high', 'head_checks_medium', 'head_checks_low'] },
  {
    group: 'Joint Bar / Fishplate',
    items: ['railway_join_bar_defects_high', 'railway_join_bar_defects_medium', 'railway_join_bar_defects_low'],
  },
  { group: 'Squats', items: ['squats_high', 'squats_medium', 'squats_low'] },
];

const STAGE2_CLASSES = [
  { id: 'class_1', name: 'Surface Crack / Spalling', sev: '3.5 / 5.0' },
  { id: 'class_2', name: 'Corrosion / Rusting', sev: '3.2 / 5.0' },
  { id: 'class_3', name: 'Head Checks', sev: '3.0 / 5.0' },
  { id: 'class_6', name: 'Defective Fastener / Clip', sev: '4.0 / 5.0' },
  { id: 'class_7', name: 'Rail Edge Flaking', sev: '3.5 / 5.0' },
  { id: 'class_8', name: 'Joint / Fishplate Defect', sev: '3.2 / 5.0' },
  { id: 'class_9', name: 'Squat / Ballast Anomaly', sev: '2.8 / 5.0' },
];

const getSeverityTier = (order) => {
  const cls = String(order.defectClass || '').toLowerCase();
  if (cls.endsWith('_high') || Number(order.currentSeverity) >= 4.0) return 'HIGH';
  if (cls.endsWith('_medium') || Number(order.currentSeverity) >= 2.5) return 'MEDIUM';
  return 'LOW';
};

export default function App() {
  const [tab, setTab] = useState('overview'); // overview | scanner | map | queue
  const [health, setHealth] = useState(null);
  const [orders, setOrders] = useState([]);
  const [activeOrder, setActiveOrder] = useState(null);
  const [crew, setCrew] = useState('Track Gang Alpha');
  const [notes, setNotes] = useState('');
  const [savingDispatch, setSavingDispatch] = useState(false);

  // Left Sliding Model Info Drawer state
  const [modelDrawerOpen, setModelDrawerOpen] = useState(false);
  const [modelTab, setModelTab] = useState('accuracy'); // accuracy | stage1 | stage2 | dataset

  // Scanner state (Upgrade #1)
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [segment, setSegment] = useState('JP-AII Km 114.6');
  const [conf, setConf] = useState(0.35);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('annotated'); // annotated | raw | split
  const [splitPos, setSplitPos] = useState(55);
  const [focusedDet, setFocusedDet] = useState(null);

  // Queue filter state (Upgrade #2)
  const [filter, setFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL'); // ALL | HIGH | MEDIUM | LOW
  const [sortBy, setSortBy] = useState('risk'); // risk | confidence | newest

  // Corridor Map Drawer state (Upgrade #3)
  const [selectedCorridor, setSelectedCorridor] = useState(null);

  const refresh = async () => {
    try {
      const [h, o] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(`${API_BASE}/api/work-orders`),
      ]);
      if (h.ok) setHealth(await h.json());
      if (o.ok) {
        const data = await o.json();
        setOrders(data.orders || []);
      }
    } catch {
      setHealth(null);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const onSelectFile = (f) => {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setScanResult(null);
    setFocusedDet(null);
    setError('');
  };

  const runScan = async () => {
    if (!file) {
      setError('Upload a railway track photo to run the scan.');
      return;
    }
    setScanning(true);
    setError('');
    setFocusedDet(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('segment', segment);
      fd.append('inspection_date', new Date().toISOString().slice(0, 10));
      fd.append('conf', String(conf));
      const res = await fetch(`${API_BASE}/api/inspect`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setScanResult(json);
      refresh();
    } catch (e) {
      setError(`Could not reach FastAPI backend: ${e.message}`);
    } finally {
      setScanning(false);
    }
  };

  const submitDispatch = async () => {
    if (!activeOrder) return;
    setSavingDispatch(true);
    try {
      const fd = new FormData();
      fd.append('crew', crew);
      fd.append('notes', notes);
      const res = await fetch(`${API_BASE}/api/dispatch/${activeOrder.id}`, { method: 'POST', body: fd });
      if (res.ok) {
        await refresh();
        setActiveOrder(null);
        setNotes('');
      }
    } finally {
      setSavingDispatch(false);
    }
  };

  const exportCsv = () => {
    const head = ['ID', 'Segment', 'Defect', 'Priority', 'Risk', 'Severity', 'Confidence', 'Status', 'Crew'];
    const body = orders.map((o) =>
      [o.id, o.segment, o.defectClass, o.priority, o.riskScore, o.currentSeverity, o.confidence, o.status, o.assignedCrew].join(',')
    );
    const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'railsafe_work_queue.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const printReport = (order) => {
    const win = window.open('', '_blank', 'width=1000,height=800');
    if (!win) return;
    const pts = order.history?.length
      ? order.history
      : [
          { date: 'Prev', s: order.prevSeverity },
          { date: 'Now', s: order.currentSeverity },
        ];
    const coords = pts.map((p, i) => {
      const x = pts.length === 1 ? 260 : 60 + (i * 400) / (pts.length - 1);
      const y = 130 - (Math.min(5, Math.max(0, Number(p.s))) / 5) * 95;
      return { x, y, ...p };
    });
    const line = coords.map((c) => `${c.x},${c.y}`).join(' ');
    const area = `${coords[0].x},130 ${line} ${coords[coords.length - 1].x},130`;
    const histRows = pts
      .map((h) => `<tr><td>${h.date}</td><td><b>${Number(h.s).toFixed(1)} / 5.0</b></td></tr>`)
      .join('');

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>RailSafe Report — ${order.id}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; padding: 40px; line-height: 1.5; max-width: 900px; margin: 0 auto; }
            .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0d9488; padding-bottom: 14px; margin-bottom: 24px; }
            .badge { background: #ffe4e6; color: #e11d48; padding: 5px 14px; border-radius: 999px; font-weight: 700; font-size: 13px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 24px; }
            .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; }
            .label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
            .chart-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
            .foot { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
          </style>
        </head>
        <body>
          <div class="head">
            <div>
              <h1 style="margin:0;font-size:24px;">RailSafe Inspection Report</h1>
              <div style="color:#475569;font-size:13px;">Work Order ${order.id} · Generated ${new Date().toLocaleString()}</div>
            </div>
            <div><span class="badge">${order.priority}</span></div>
          </div>
          <div class="grid">
            <div class="box"><div class="label">Corridor Segment</div><div><b>${order.segment}</b></div></div>
            <div class="box"><div class="label">Detected Defect</div><div><b>${order.defectClass}</b></div></div>
            <div class="box"><div class="label">Risk Score</div><div><b>${order.riskScore} / 100</b></div></div>
            <div class="box"><div class="label">AI Confidence</div><div><b>${(order.confidence * 100).toFixed(1)}%</b></div></div>
            <div class="box"><div class="label">Current Status</div><div><b>${order.status}</b></div></div>
            <div class="box"><div class="label">Assigned Crew</div><div><b>${order.assignedCrew || 'Unassigned'}</b></div></div>
          </div>
          <h3 style="margin:0 0 8px;">Temporal Severity Progression</h3>
          <div class="chart-box">
            <svg viewBox="0 0 520 165" style="width:100%;height:165px;">
              ${[0, 1, 2, 3, 4, 5].map((v) => {
                const y = 130 - (v / 5) * 95;
                return `<line x1="48" y1="${y}" x2="485" y2="${y}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${v === 0 ? '' : '4,4'}" />
                        <text x="38" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${v}.0</text>`;
              }).join('')}
              <polygon points="${area}" fill="#0d9488" opacity="0.12" />
              <polyline fill="none" stroke="#0d9488" stroke-width="3.5" stroke-linecap="round" points="${line}" />
              ${coords.map((c, i) => `
                <circle cx="${c.x}" cy="${c.y}" r="6" fill="${i === coords.length - 1 ? '#e11d48' : '#0d9488'}" stroke="#fff" stroke-width="2" />
                <text x="${c.x}" y="${c.y - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="${i === coords.length - 1 ? '#e11d48' : '#0f172a'}">${Number(c.s).toFixed(1)}</text>
                <text x="${c.x}" y="152" text-anchor="middle" font-size="12" fill="#475569">${c.date}</text>
              `).join('')}
            </svg>
          </div>
          <table>
            <thead><tr><th>Inspection Point</th><th>Severity Score</th></tr></thead>
            <tbody>${histRows}</tbody>
          </table>
          ${order.notes ? `<div class="box" style="margin-top:18px;"><div class="label">Field Instructions</div><div>${order.notes}</div></div>` : ''}
          <div class="foot">RailSafe Studio · Automated Infrastructure Health Monitoring</div>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const metrics = useMemo(() => {
    const p1 = orders.filter((o) => o.priority === 'P1').length;
    const p2 = orders.filter((o) => o.priority === 'P2').length;
    const p3 = orders.filter((o) => o.priority === 'P3').length;
    const p4 = orders.filter((o) => o.priority === 'P4').length;
    const dispatched = orders.filter((o) => o.status === 'Crew Dispatched').length;
    const avgRisk = orders.length
      ? (orders.reduce((s, o) => s + o.riskScore, 0) / orders.length).toFixed(1)
      : '0.0';

    const high = orders.filter((o) => getSeverityTier(o) === 'HIGH').length;
    const medium = orders.filter((o) => getSeverityTier(o) === 'MEDIUM').length;
    const low = orders.filter((o) => getSeverityTier(o) === 'LOW').length;

    return { p1, p2, p3, p4, dispatched, avgRisk, total: orders.length, high, medium, low };
  }, [orders]);

  const familyBreakdown = useMemo(() => {
    const counts = {};
    orders.forEach((o) => {
      const base = o.defectClass.replace(/_(low|medium|high)$/, '');
      counts[base] = (counts[base] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [orders]);

  const visibleOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = orders.filter((o) => {
      const matchPriority = filter === 'ALL' || o.priority === filter;
      const matchSearch =
        !q ||
        o.id.toLowerCase().includes(q) ||
        o.segment.toLowerCase().includes(q) ||
        o.defectClass.toLowerCase().includes(q);
      const matchSeverity = severityFilter === 'ALL' || getSeverityTier(o) === severityFilter;
      return matchPriority && matchSearch && matchSeverity;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'confidence') return b.confidence - a.confidence;
      if (sortBy === 'newest') return String(b.lastSeen).localeCompare(String(a.lastSeen)) || b.id.localeCompare(a.id);
      return b.riskScore - a.riskScore;
    });
  }, [orders, filter, searchQuery, severityFilter, sortBy]);

  const selectedCorridorStats = useMemo(() => {
    if (!selectedCorridor) return null;
    const key = selectedCorridor.id.toLowerCase();
    const nameKey = selectedCorridor.name.split(' ')[0].toLowerCase();
    const matched = orders.filter(
      (o) => o.segment.toLowerCase().includes(key) || o.segment.toLowerCase().includes(nameKey)
    );
    const avgRisk = matched.length
      ? (matched.reduce((s, o) => s + o.riskScore, 0) / matched.length).toFixed(1)
      : '0.0';
    const highest = matched.find((o) => o.priority === 'P1')
      ? 'P1'
      : matched.find((o) => o.priority === 'P2')
      ? 'P2'
      : matched.find((o) => o.priority === 'P3')
      ? 'P3'
      : selectedCorridor.risk;
    return { matched, count: matched.length, avgRisk, highest };
  }, [selectedCorridor, orders]);

  // Donut chart stroke geometry (Upgrade #4)
  const donutRadius = 46;
  const donutCirc = 2 * Math.PI * donutRadius;
  const donutTotal = Math.max(metrics.high + metrics.medium + metrics.low, 1);
  const highLen = (metrics.high / donutTotal) * donutCirc;
  const medLen = (metrics.medium / donutTotal) * donutCirc;
  const lowLen = (metrics.low / donutTotal) * donutCirc;

  return (
    <div className="app-container">
      {/* FIXED LEFT-EDGE HANDLE FOR MODEL INFO DRAWER */}
      <button
        onClick={() => setModelDrawerOpen(true)}
        aria-label="Open Model & Accuracy Guide"
        style={{
          position: 'fixed',
          left: 0,
          top: '50%',
          transform: 'translateY(-50%) rotate(180deg)',
          writingMode: 'vertical-rl',
          zIndex: 1200,
          background: '#0d9488',
          color: '#ffffff',
          border: 'none',
          borderRadius: '12px 0 0 12px',
          padding: '16px 8px',
          fontSize: '0.78rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          cursor: 'pointer',
          boxShadow: '0 8px 24px rgba(13, 148, 136, 0.35)',
          display: modelDrawerOpen ? 'none' : 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Cpu size={14} style={{ transform: 'rotate(90deg)' }} />
        Model Info
      </button>

      {/* BACKDROP FOR LEFT SLIDING DRAWER */}
      {modelDrawerOpen && (
        <div
          onClick={() => setModelDrawerOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.35)',
            backdropFilter: 'blur(2px)',
            zIndex: 1250,
          }}
        />
      )}

      {/* LEFT SLIDING MODEL INFO DRAWER */}
      <aside
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          height: '100vh',
          width: 420,
          maxWidth: '92vw',
          background: '#ffffff',
          borderRight: '1px solid var(--border-soft, #e2e8f0)',
          boxShadow: '18px 0 44px rgba(15, 23, 42, 0.18)',
          zIndex: 1300,
          display: 'flex',
          flexDirection: 'column',
          transform: modelDrawerOpen ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '18px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.05rem', margin: 0, color: '#0f172a' }}>RailSafe AI Pipeline</h2>
            <p style={{ fontSize: '0.76rem', margin: '2px 0 0', color: '#64748b' }}>
              Two-Stage Model, Classes, Accuracy &amp; Dataset Guide
            </p>
          </div>
          <button
            className="btn"
            style={{ padding: 7 }}
            onClick={() => setModelDrawerOpen(false)}
            aria-label="Close Model Info Drawer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Drawer Sub-Tabs */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            background: '#ffffff',
          }}
        >
          {[
            { id: 'accuracy', label: 'Accuracy', icon: BookOpen },
            { id: 'stage1', label: 'Stage 1 (15)', icon: Layers },
            { id: 'stage2', label: 'Stage 2 (7)', icon: Cpu },
            { id: 'dataset', label: 'Dataset', icon: Database },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setModelTab(id)}
              style={{
                flex: '1 1 46%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid',
                borderColor: modelTab === id ? '#0d9488' : '#e2e8f0',
                background: modelTab === id ? '#0d9488' : '#f8fafc',
                color: modelTab === id ? '#ffffff' : '#475569',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        {/* Drawer Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            fontSize: '0.84rem',
            color: '#334155',
            lineHeight: 1.55,
          }}
        >
          {modelTab === 'accuracy' && (
            <>
              <div
                style={{
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                  borderRadius: 14,
                  padding: '14px 16px',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#0f766e',
                    marginBottom: 6,
                  }}
                >
                  Beginner Analogy: Two Specialists
                </div>
                <p style={{ margin: '0 0 8px', fontSize: '0.8rem', color: '#134e4a' }}>
                  Instead of asking one Model to do everything at once, RailSafe splits the job between{' '}
                  <b>two specialists working together</b>:
                </p>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.8rem', color: '#134e4a' }}>
                  <li style={{ marginBottom: 4 }}>
                    <b>Stage 1 (The Spotter):</b> Scans the whole photo and draws a box around{' '}
                    <i>where</i> a possible rail defect might be.
                  </li>
                  <li>
                    <b>Stage 2 (The Expert):</b> Zooms in tightly on that boxed area and decides{' '}
                    <i>what type</i> of defect it actually is.
                  </li>
                </ul>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
                    Stage 1 · mAP50
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', margin: '2px 0' }}>
                    ~45%
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Box-finding score on noisy real-world rail photos.
                  </div>
                </div>
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
                    Stage 2 · Test Top-1
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0d9488', margin: '2px 0' }}>
                    86.6%
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Exact match on unseen crops (<b>99.8% Top-5</b>).
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.8rem' }}>
                <div>
                  <strong style={{ color: '#0f172a' }}>Why is ~45% mAP50 still useful in Stage 1?</strong>
                  <p style={{ margin: '3px 0 0', color: '#475569' }}>
                    Drawing exact pixel boxes around rusty, overlapping cracks is tough. Stage 1 only needs to{' '}
                    <i>spot the region</i> so Stage 2 can zoom in. On our side-view missing-bolt joint photo,
                    using the 15-class model boosted detection confidence at the default 35% threshold to{' '}
                    <b>75.0%</b>.
                  </p>
                </div>

                <div>
                  <strong style={{ color: '#0f172a' }}>What does 86.6% Top-1 / 99.8% Top-5 mean?</strong>
                  <p style={{ margin: '3px 0 0', color: '#475569' }}>
                    Out of 100 zoomed-in defect crops the model has <i>never seen before</i>, its #1 guess is
                    right about <b>87 times</b>, and the true defect is inside its top 5 guesses <b>99.8%</b>{' '}
                    of the time. Validation (86.7%) and test (86.6%) differ by only <b>0.06%</b>, showing it
                    generalizes well rather than memorizing.
                  </p>
                </div>

                <div>
                  <strong style={{ color: '#0f172a' }}>How is the final score calculated?</strong>
                  <p style={{ margin: '3px 0 0', color: '#475569' }}>
                    Each work-order score multiplies{' '}
                    <code className="mono" style={{ background: '#f1f5f9', padding: '1px 5px', borderRadius: 4 }}>
                      Stage 1 × Stage 2
                    </code>{' '}
                    confidence so the UI displays realistic, calibrated percentages instead of artificial 100%
                    alerts.
                  </p>
                </div>
              </div>
            </>
          )}

          {modelTab === 'stage1' && (
            <>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.94rem', color: '#0f172a' }}>
                  Stage 1: Box Proposer (15 Classes)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                  Model: <code className="mono">best_15class_imbalanced.pt</code> · ~45% mAP50
                </p>
                <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: '#475569' }}>
                  Groups <b>5 core railway defect families</b> into <b>3 severity tiers each</b> (High / Medium
                  / Low), totaling 15 classes. It acts purely as a box proposer—Stage 2 handles the final
                  defect label.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {STAGE1_GROUPS.map((grp) => (
                  <div
                    key={grp.group}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                    }}
                  >
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                      {grp.group}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {grp.items.map((item) => (
                        <span
                          key={item}
                          className="mono"
                          style={{
                            fontSize: '0.69rem',
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                          }}
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {modelTab === 'stage2' && (
            <>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.94rem', color: '#0f172a' }}>
                  Stage 2: Crop Classifier (7 Classes)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                  Model: <code className="mono">rail_7class_cls.pt</code> (YOLO26m-cls) · 86.6% Test Top-1
                </p>
                <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: '#475569' }}>
                  Every box proposed by Stage 1 is padded by 8% for edge context, cropped, and classified into
                  one of these 7 readable defect types:
                </p>
              </div>

              <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead style={{ background: '#f1f5f9', color: '#475569' }}>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '9px 10px' }}>ID</th>
                      <th style={{ textAlign: 'left', padding: '9px 10px' }}>Defect Label</th>
                      <th style={{ textAlign: 'right', padding: '9px 10px' }}>Severity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {STAGE2_CLASSES.map((c) => (
                      <tr key={c.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                        <td className="mono" style={{ padding: '9px 10px', color: '#64748b' }}>
                          {c.id}
                        </td>
                        <td style={{ padding: '9px 10px', fontWeight: 600, color: '#0f172a' }}>{c.name}</td>
                        <td className="mono" style={{ padding: '9px 10px', textAlign: 'right', color: '#475569' }}>
                          {c.sev}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {modelTab === 'dataset' && (
            <>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.94rem', color: '#0f172a' }}>
                  Multi-class Defects in Railway Tracks
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                  Mendeley Data V2 · DOI: <code className="mono">10.17632/88sh5y3tmj.2</code> · CC BY 4.0
                </p>
                <p style={{ margin: '6px 0 0', fontSize: '0.76rem' }}>
                  <a
                    href="https://data.mendeley.com/datasets/88sh5y3tmj/2"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#0d9488', fontWeight: 700, textDecoration: 'none' }}
                  >
                    data.mendeley.com/datasets/88sh5y3tmj/2 ↗
                  </a>
                </p>
              </div>

              {/* Key Dataset Numbers */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    borderRadius: 12,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>
                    Total Images
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>7,585</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>YOLOv8 annotated (458 MB)</div>
                </div>
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    borderRadius: 12,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>
                    Original Categories
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0d9488' }}>10</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>North Western Railways, India</div>
                </div>
              </div>

              {/* 10 Defect Categories */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                  10 Original Defect Categories
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {[
                    'Broken rail (138)',
                    'Corrosion',
                    'Cracks (4,855)',
                    'Flakings (4,737)',
                    'Joints (396)',
                    'Missing fasteners (510)',
                    'Shelling',
                    'Spalling (4,945)',
                    'Squats (3,654)',
                    'Wheel-burn (4,041)',
                  ].map((cat) => (
                    <span
                      key={cat}
                      className="mono"
                      style={{
                        fontSize: '0.67rem',
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        color: '#334155',
                      }}
                    >
                      {cat}
                    </span>
                  ))}
                </div>
                <p style={{ margin: '8px 0 0', fontSize: '0.72rem', color: '#64748b' }}>
                  Spatial overlap between multiple defects appears in <b>18.3%</b> of images, each labeled
                  with its own YOLOv8 bounding box.
                </p>
              </div>

              {/* Split Summary */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  fontSize: '0.76rem',
                  color: '#475569',
                }}
              >
                <b style={{ color: '#0f172a' }}>Train / Val / Test Splits:</b> Video-level disjoint
                partitioning with <b>&lt; 3%</b> class variance across splits to prevent data leakage.
                Published <b>16 Sep 2026</b> by <b>Ravikant Mordia</b> &amp; <b>Arvind Kumar Verma</b>{' '}
                (related study in <i>High-speed Railway</i>, 2026).
              </div>

              {/* Cleaning for Stage 1 & Stage 2 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                    1. Cleaning for Stage 1 (Box Proposer)
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: '0.77rem', color: '#475569' }}>
                    <li style={{ marginBottom: 3 }}>
                      Verified image–label pairs and removed corrupt or out-of-bounds YOLO boxes.
                    </li>
                    <li style={{ marginBottom: 3 }}>
                      Kept full-frame top-down &amp; side-profile images with real rust, dust, and glare.
                    </li>
                    <li>
                      Trained <code className="mono">best_15class_imbalanced.pt</code> across{' '}
                      <b>5 families × 3 severity tiers (15 classes)</b> (~45% mAP50).
                    </li>
                  </ul>
                </div>

                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                    2. Cleaning for Stage 2 (Crop Classifier)
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: '0.77rem', color: '#475569' }}>
                    <li style={{ marginBottom: 3 }}>
                      Cropped labeled bounding boxes with <b>8% padding</b> for surrounding edge context.
                    </li>
                    <li style={{ marginBottom: 3 }}>
                      Removed blurry/tiny crops and mapped labels into <b>7 clean defect classes</b>.
                    </li>
                    <li>
                      Trained <b>YOLO26m-cls</b> (<code className="mono">rail_7class_cls.pt</code>) →{' '}
                      <b>86.6% Top-1 / 99.8% Top-5</b> test accuracy (<b>0.06%</b> val–test gap).
                    </li>
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Top Floating Pill Navigation */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <TrainFront size={22} />
          </div>
          <div>
            <h1>RailSafe Studio</h1>
            <span>Intelligent Track Health &amp; Maintenance</span>
          </div>
        </div>

        <nav className="pill-nav">
          <button className={`pill-tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
            <Sparkles size={15} /> Overview
          </button>
          <button className={`pill-tab ${tab === 'scanner' ? 'active' : ''}`} onClick={() => setTab('scanner')}>
            <ScanLine size={15} /> Live Scanner
          </button>
          <button className={`pill-tab ${tab === 'map' ? 'active' : ''}`} onClick={() => setTab('map')}>
            <Compass size={15} /> Corridor Map
          </button>
          <button className={`pill-tab ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
            <ClipboardList size={15} /> Work Queue
          </button>
        </nav>

        <div className={`status-chip ${health ? '' : 'offline'}`}>
          <span className="status-dot" />
          {health ? `AI Ready · ${Object.keys(health.classes || {}).length} Classes` : 'Backend Offline'}
        </div>
      </header>

      {/* OVERVIEW (Upgrade #4: Donut + Priority Breakdown) */}
      {tab === 'overview' && (
        <>
          <section className="hero">
            <div>
              <h2>Proactive Railway Safety, Simplified.</h2>
              <p>
                Scan track imagery with severity-tiered vision AI, inspect corridor health on a live map, and dispatch field crews straight from one clean workspace.
              </p>
            </div>
            <button className="btn btn-white" onClick={() => setTab('scanner')}>
              <ScanLine size={16} /> Start Live Inspection <ArrowUpRight size={15} />
            </button>
          </section>

          <section className="bento-4">
            <div className="card stat-card">
              <div className="stat-icon" style={{ background: 'var(--coral-soft)', color: 'var(--coral)' }}>
                <AlertCircle size={19} />
              </div>
              <div className="stat-value" style={{ color: 'var(--coral)' }}>{metrics.p1}</div>
              <div className="stat-label">P1 Critical Alerts</div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon" style={{ background: 'var(--tangerine-soft)', color: 'var(--tangerine)' }}>
                <Activity size={19} />
              </div>
              <div className="stat-value" style={{ color: 'var(--tangerine)' }}>{metrics.p2}</div>
              <div className="stat-label">P2 Elevated Issues</div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon" style={{ background: 'var(--indigo-soft)', color: 'var(--indigo)' }}>
                <ShieldCheck size={19} />
              </div>
              <div className="stat-value mono">{metrics.avgRisk}</div>
              <div className="stat-label">Average Risk Score</div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon" style={{ background: 'var(--emerald-soft)', color: 'var(--emerald)' }}>
                <CheckCircle2 size={19} />
              </div>
              <div className="stat-value" style={{ color: 'var(--emerald)' }}>{metrics.dispatched}</div>
              <div className="stat-label">Crews Dispatched</div>
            </div>
          </section>

          <section className="bento-2">
            <div className="card">
              <div className="card-head">
                <div>
                  <h2>Severity Tier Distribution</h2>
                  <p>Live High / Medium / Low breakdown</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
                <svg width="132" height="132" viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r={donutRadius} fill="none" stroke="#e2e8f0" strokeWidth="14" />
                  {metrics.total > 0 && (
                    <>
                      <circle
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke="#e11d48"
                        strokeWidth="14"
                        strokeDasharray={`${highLen} ${donutCirc}`}
                        strokeDashoffset={0}
                        transform="rotate(-90 60 60)"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke="#ea580c"
                        strokeWidth="14"
                        strokeDasharray={`${medLen} ${donutCirc}`}
                        strokeDashoffset={-highLen}
                        transform="rotate(-90 60 60)"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke="#0d9488"
                        strokeWidth="14"
                        strokeDasharray={`${lowLen} ${donutCirc}`}
                        strokeDashoffset={-(highLen + medLen)}
                        transform="rotate(-90 60 60)"
                      />
                    </>
                  )}
                  <text x="60" y="57" textAnchor="middle" fontSize="22" fontWeight="800" fill="#0f172a">
                    {metrics.total}
                  </text>
                  <text x="60" y="73" textAnchor="middle" fontSize="10" fontWeight="600" fill="#64748b">
                    TOTAL
                  </text>
                </svg>

                <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {[
                    { label: 'High Severity', count: metrics.high, color: '#e11d48', tier: 'HIGH' },
                    { label: 'Medium Severity', count: metrics.medium, color: '#ea580c', tier: 'MEDIUM' },
                    { label: 'Low Severity', count: metrics.low, color: '#0d9488', tier: 'LOW' },
                  ].map((item) => (
                    <div
                      key={item.tier}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                      onClick={() => {
                        setSeverityFilter(item.tier);
                        setTab('queue');
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 600 }}>
                        <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color }} />
                        {item.label}
                      </span>
                      <span className="mono" style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <div>
                  <h2>Priority Breakdown</h2>
                  <p>Click a bar to filter Work Queue</p>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { id: 'P1', label: 'P1 Critical', count: metrics.p1, color: '#e11d48' },
                  { id: 'P2', label: 'P2 Elevated', count: metrics.p2, color: '#ea580c' },
                  { id: 'P3', label: 'P3 Planned', count: metrics.p3, color: '#4f46e5' },
                  { id: 'P4', label: 'P4 Routine', count: metrics.p4, color: '#059669' },
                ].map((p) => {
                  const pct = metrics.total ? Math.round((p.count / metrics.total) * 100) : 0;
                  return (
                    <div
                      key={p.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setFilter(p.id);
                        setTab('queue');
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, fontSize: '0.82rem', fontWeight: 600 }}>
                        <span>{p.label}</span>
                        <span className="mono" style={{ color: p.color }}>{p.count} ({pct}%)</span>
                      </div>
                      <div className="meter-bg">
                        <div className="meter-fill" style={{ width: `${pct}%`, background: p.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="bento-2">
            <div className="card">
              <div className="card-head">
                <div>
                  <h2>Defect Family Breakdown</h2>
                  <p>Live distribution across logged inspections</p>
                </div>
              </div>
              {familyBreakdown.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {familyBreakdown.map(([label, count]) => {
                    const pct = Math.round((count / Math.max(orders.length, 1)) * 100);
                    return (
                      <div key={label}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.84rem', fontWeight: 600 }}>
                          <span className="mono">{label}</span>
                          <span style={{ color: 'var(--teal-dark)' }}>{count} ({pct}%)</span>
                        </div>
                        <div className="meter-bg">
                          <div className="meter-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={{ color: 'var(--ink-600)', fontSize: '0.88rem' }}>
                  No inspections recorded yet. Launch <strong>Live Scanner</strong> to analyze your first track image.
                </p>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <div>
                  <h2>Recent Detections</h2>
                  <p>Click any item to dispatch a crew</p>
                </div>
                <button className="btn" onClick={() => setTab('queue')}>View All</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {orders.slice(0, 4).map((o) => (
                  <div
                    key={o.id}
                    className="result-item"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setActiveOrder(o)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong className="mono" style={{ fontSize: '0.85rem' }}>{o.id} · {o.defectClass}</strong>
                      <span className={`badge badge-${o.priority.toLowerCase()}`}>{o.priority}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-600)' }}>
                      <span>{o.segment}</span>
                      <span>Risk <b>{o.riskScore}</b></span>
                    </div>
                  </div>
                ))}
                {!orders.length && (
                  <p style={{ color: 'var(--ink-400)', fontSize: '0.85rem' }}>
                    Your queue is clear right now.
                  </p>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      {/* LIVE SCANNER (Upgrade #1: Split View + Zoom) */}
      {tab === 'scanner' && (
        <section className="bento-2">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2>AI Track Scanner</h2>
                <p>Drop a rail-head image for instant severity detection</p>
              </div>
              {preview && (
                <button className="btn" onClick={() => inputRef.current?.click()}>Replace Photo</button>
              )}
            </div>

            {!preview ? (
              <div className="drop-area" onClick={() => inputRef.current?.click()}>
                <UploadCloud size={38} color="#0d9488" style={{ marginBottom: 12 }} />
                <h3 style={{ fontSize: '1.05rem', marginBottom: 6 }}>Upload Inspection Image</h3>
                <p style={{ fontSize: '0.84rem', color: 'var(--ink-600)' }}>JPG or PNG close-up track frames</p>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div className="pill-nav" style={{ padding: 4 }}>
                    {['annotated', 'raw', 'split'].map((m) => (
                      <button
                        key={m}
                        className={`pill-tab ${viewMode === m ? 'active' : ''}`}
                        style={{ padding: '6px 14px', fontSize: '0.78rem', textTransform: 'capitalize' }}
                        onClick={() => setViewMode(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {focusedDet !== null && (
                    <button
                      className="btn"
                      style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                      onClick={() => setFocusedDet(null)}
                    >
                      Reset Zoom
                    </button>
                  )}
                </div>

                <div className="image-stage">
                  {(() => {
                    const activeDet =
                      focusedDet !== null && scanResult?.detections?.[focusedDet]
                        ? scanResult.detections[focusedDet]
                        : null;
                    const transformStyle = activeDet
                      ? {
                          transformOrigin: `${(((activeDet.bbox[0] + activeDet.bbox[2]) / 2) / scanResult.imageWidth) * 100}% ${(((activeDet.bbox[1] + activeDet.bbox[3]) / 2) / scanResult.imageHeight) * 100}%`,
                          transform: 'scale(1.85)',
                          transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                        }
                      : {
                          transform: 'scale(1)',
                          transition: 'transform 0.3s ease',
                        };

                    const renderBoxes = () =>
                      scanResult?.imageWidth &&
                      scanResult.detections.map((d, i) => {
                        const [x1, y1, x2, y2] = d.bbox;
                        const color = d.severity >= 4 ? '#e11d48' : d.severity >= 3 ? '#ea580c' : '#0d9488';
                        const isDimmed = focusedDet !== null && focusedDet !== i;
                        return (
                          <div
                            key={i}
                            style={{
                              position: 'absolute',
                              left: `${(x1 / scanResult.imageWidth) * 100}%`,
                              top: `${(y1 / scanResult.imageHeight) * 100}%`,
                              width: `${((x2 - x1) / scanResult.imageWidth) * 100}%`,
                              height: `${((y2 - y1) / scanResult.imageHeight) * 100}%`,
                              border: `${focusedDet === i ? 4 : 3}px solid ${color}`,
                              background: `${color}${focusedDet === i ? '33' : '1f'}`,
                              borderRadius: 6,
                              opacity: isDimmed ? 0.28 : 1,
                              pointerEvents: 'none',
                              transition: 'opacity 0.2s ease',
                            }}
                          >
                            <span
                              className="mono"
                              style={{
                                position: 'absolute',
                                top: -24,
                                left: -2,
                                background: color,
                                color: '#fff',
                                fontSize: '0.68rem',
                                padding: '2px 8px',
                                borderRadius: 6,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {d.defectClass} {(d.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                        );
                      });

                    return (
                      <div style={{ position: 'relative', ...transformStyle }}>
                        <img src={preview} alt="Uploaded rail" />
                        {viewMode === 'annotated' && renderBoxes()}
                        {viewMode === 'split' && (
                          <>
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                clipPath: `inset(0 ${100 - splitPos}% 0 0)`,
                                pointerEvents: 'none',
                              }}
                            >
                              {renderBoxes()}
                            </div>
                            <div
                              style={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: `${splitPos}%`,
                                width: 2,
                                background: '#ffffff',
                                boxShadow: '0 0 8px rgba(15,23,42,0.5)',
                                pointerEvents: 'none',
                              }}
                            />
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {viewMode === 'split' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-600)' }}>Annotated</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={splitPos}
                      onChange={(e) => setSplitPos(Number(e.target.value))}
                      style={{ flex: 1, accentColor: '#0d9488' }}
                    />
                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-600)' }}>Raw</span>
                  </div>
                )}
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => onSelectFile(e.target.files?.[0])}
            />
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2>Scan Controls</h2>
                <p>Tune sensitivity and target corridor</p>
              </div>
              {scanResult?.createdOrderId && (
                <span className="badge badge-p4">Saved {scanResult.createdOrderId}</span>
              )}
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-600)', display: 'block', marginBottom: 6 }}>
                Corridor Segment
              </label>
              <input className="field" value={segment} onChange={(e) => setSegment(e.target.value)} />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-600)', marginBottom: 6 }}>
                <span>Confidence Threshold</span>
                <span className="mono" style={{ color: 'var(--teal-dark)' }}>{Math.round(conf * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.00"
                max="0.95"
                step="0.01"
                value={conf}
                onChange={(e) => setConf(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#0d9488' }}
              />
            </div>

            <button className="btn btn-primary" style={{ justifyContent: 'center', padding: '12px 18px' }} onClick={runScan} disabled={scanning}>
              <ScanLine size={16} /> {scanning ? 'Analyzing Frame...' : 'Run Defect Scan'}
            </button>

            {error && <p style={{ color: 'var(--coral)', fontSize: '0.82rem', fontWeight: 600 }}>{error}</p>}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {scanResult?.detections?.map((d, i) => (
                <div
                  key={i}
                  className="result-item"
                  style={{
                    cursor: 'pointer',
                    borderColor: focusedDet === i ? '#0d9488' : undefined,
                    background: focusedDet === i ? '#f0fdfa' : undefined,
                  }}
                  onClick={() => setFocusedDet(focusedDet === i ? null : i)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span className="mono">{d.defectClass}</span>
                    <span style={{ color: d.severity >= 4 ? 'var(--coral)' : 'var(--teal-dark)' }}>
                      {(d.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="meter-bg">
                    <div
                      className="meter-fill"
                      style={{
                        width: `${d.confidence * 100}%`,
                        background: d.severity >= 4 ? '#e11d48' : d.severity >= 3 ? '#ea580c' : '#0d9488',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--ink-600)' }}>
                    Severity {d.severity.toFixed(1)} / 5.0 · Box {d.coords}
                  </span>
                </div>
              ))}
              {scanResult && !scanResult.detections?.length && (
                <p style={{ fontSize: '0.85rem', color: 'var(--ink-600)' }}>
                  No defects detected above {Math.round(conf * 100)}%. Try lowering the slider.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* CORRIDOR MAP (Upgrade #3: Interactive Floating Drawer) */}
      {tab === 'map' && (
        <section className="card" style={{ position: 'relative' }}>
          <div className="card-head">
            <div>
              <h2>Monitored Rail Corridors</h2>
              <p>Click any station beacon to inspect live corridor health</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-p1">P1 Critical</span>
              <span className="badge badge-p2">P2 Elevated</span>
              <span className="badge badge-p3">P3 Planned</span>
              <span className="badge badge-p4">P4 Healthy</span>
            </div>
          </div>

          <div style={{ height: 540, width: '100%', position: 'relative' }}>
            <MapContainer center={[23.2, 75.5]} zoom={5} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              />
              {CORRIDORS.map((c) => {
                const isSelected = selectedCorridor?.id === c.id;
                return (
                  <CircleMarker
                    key={c.id}
                    center={[c.lat, c.lng]}
                    radius={isSelected ? 18 : c.risk === 'P1' ? 14 : 10}
                    pathOptions={{
                      color: RISK_HEX[c.risk],
                      fillColor: RISK_HEX[c.risk],
                      fillOpacity: isSelected ? 0.55 : 0.32,
                      weight: isSelected ? 4 : 3,
                    }}
                    eventHandlers={{
                      click: () => setSelectedCorridor(c),
                    }}
                  />
                );
              })}
            </MapContainer>

            {selectedCorridor && selectedCorridorStats && (
              <div
                style={{
                  position: 'absolute',
                  top: 16,
                  right: 16,
                  width: 310,
                  maxWidth: 'calc(100% - 32px)',
                  background: 'rgba(255, 255, 255, 0.96)',
                  backdropFilter: 'blur(12px)',
                  border: '1px solid var(--border-soft)',
                  borderRadius: 20,
                  padding: 20,
                  boxShadow: '0 18px 40px rgba(15, 23, 42, 0.16)',
                  zIndex: 1000,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--teal-dark)' }}>
                      {selectedCorridor.id}
                    </span>
                    <h3 style={{ fontSize: '1rem', marginTop: 2 }}>{selectedCorridor.name}</h3>
                  </div>
                  <button className="btn" style={{ padding: 6 }} onClick={() => setSelectedCorridor(null)}>
                    <X size={14} />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="result-item" style={{ padding: '10px 12px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-600)', fontWeight: 600 }}>Logged Defects</span>
                    <strong style={{ fontSize: '1.3rem' }}>{selectedCorridorStats.count}</strong>
                  </div>
                  <div className="result-item" style={{ padding: '10px 12px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-600)', fontWeight: 600 }}>Avg Risk</span>
                    <strong className="mono" style={{ fontSize: '1.3rem' }}>{selectedCorridorStats.avgRisk}</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--ink-600)' }}>Corridor Risk Tier</span>
                  <span className={`badge badge-${selectedCorridorStats.highest.toLowerCase()}`}>
                    {selectedCorridorStats.highest}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    className="btn btn-primary"
                    style={{ justifyContent: 'center' }}
                    onClick={() => {
                      setSegment(selectedCorridor.name);
                      setTab('scanner');
                    }}
                  >
                    <ScanLine size={15} /> Inspect Segment
                  </button>
                  <button
                    className="btn"
                    style={{ justifyContent: 'center' }}
                    onClick={() => {
                      setSearchQuery(selectedCorridor.id);
                      setFilter('ALL');
                      setSeverityFilter('ALL');
                      setTab('queue');
                    }}
                  >
                    <ClipboardList size={15} /> View Queue Orders
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* WORK QUEUE (Upgrade #2: Search, Sort & Severity Filter Pills) */}
      {tab === 'queue' && (
        <section className="card">
          <div className="card-head" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2>Maintenance Work Queue</h2>
              <p>{visibleOrders.length} active records persisted in SQLite3</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['ALL', 'P1', 'P2', 'P3', 'P4'].map((p) => (
                <button
                  key={p}
                  className={`btn ${filter === p ? 'btn-primary' : ''}`}
                  onClick={() => setFilter(p)}
                >
                  {p}
                </button>
              ))}
              <button className="btn" onClick={exportCsv}>
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18, alignItems: 'center' }}>
            <input
              className="field"
              style={{ flex: '1 1 240px', maxWidth: 360 }}
              placeholder="Search by ID, corridor, or defect..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((s) => (
                <button
                  key={s}
                  className={`btn ${severityFilter === s ? 'btn-primary' : ''}`}
                  style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                  onClick={() => setSeverityFilter(s)}
                >
                  {s === 'ALL' ? 'All Tiers' : s}
                </button>
              ))}
            </div>
            <select
              className="field"
              style={{ width: 'auto', minWidth: 165 }}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="risk">Sort: Highest Risk</option>
              <option value="confidence">Sort: Confidence</option>
              <option value="newest">Sort: Newest First</option>
            </select>
          </div>

          <div className="queue-grid">
            {visibleOrders.map((o) => (
              <div key={o.id} className="queue-card" onClick={() => setActiveOrder(o)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono" style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--ink-600)' }}>{o.id}</span>
                  <span className={`badge badge-${o.priority.toLowerCase()}`}>{o.priority}</span>
                </div>
                <div>
                  <h3 className="mono" style={{ fontSize: '0.96rem', marginBottom: 4 }}>{o.defectClass}</h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--ink-600)' }}>{o.segment}</p>
                </div>
                <div className="meter-bg">
                  <div className="meter-fill" style={{ width: `${Math.min(100, o.riskScore)}%` }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-600)' }}>
                  <span>Risk <b>{o.riskScore}</b> · Sev <b>{o.currentSeverity.toFixed(1)}</b></span>
                  <span style={{ color: o.status === 'Crew Dispatched' ? 'var(--emerald)' : 'var(--indigo)', fontWeight: 700 }}>
                    {o.assignedCrew || o.status}
                  </span>
                </div>
              </div>
            ))}
            {!visibleOrders.length && (
              <p style={{ color: 'var(--ink-600)', fontSize: '0.88rem', gridColumn: '1 / -1' }}>
                No work orders match your current search or filter.
              </p>
            )}
          </div>
        </section>
      )}

      {/* DISPATCH MODAL */}
      {activeOrder && (
        <div className="modal-backdrop" onClick={() => setActiveOrder(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem' }}>Dispatch {activeOrder.id}</h2>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-600)' }}>{activeOrder.segment}</span>
              </div>
              <button className="btn" style={{ padding: 8 }} onClick={() => setActiveOrder(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="result-item">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="mono">{activeOrder.defectClass}</strong>
                <span className={`badge badge-${activeOrder.priority.toLowerCase()}`}>{activeOrder.priority}</span>
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-600)' }}>
                Risk Score {activeOrder.riskScore} · Confidence {(activeOrder.confidence * 100).toFixed(0)}%
              </span>
            </div>

            {/* Temporal Severity Chart */}
            <div className="result-item">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-600)' }}>
                  Temporal Severity Trend
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color:
                      activeOrder.currentSeverity > activeOrder.prevSeverity
                        ? 'var(--coral)'
                        : 'var(--emerald)',
                  }}
                >
                  {activeOrder.prevSeverity.toFixed(1)} → {activeOrder.currentSeverity.toFixed(1)} (
                  {activeOrder.currentSeverity >= activeOrder.prevSeverity ? '+' : ''}
                  {(activeOrder.currentSeverity - activeOrder.prevSeverity).toFixed(1)})
                </span>
              </div>
              <svg viewBox="0 0 520 165" style={{ width: '100%', height: 165 }}>
                <defs>
                  <linearGradient id="sevGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0d9488" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0d9488" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {[0, 1, 2, 3, 4, 5].map((v) => {
                  const y = 130 - (v / 5) * 95;
                  return (
                    <g key={v}>
                      <line
                        x1="48"
                        y1={y}
                        x2="485"
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth="1"
                        strokeDasharray={v === 0 ? undefined : '4,4'}
                      />
                      <text x="38" y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                        {v}.0
                      </text>
                    </g>
                  );
                })}
                {(() => {
                  const pts = activeOrder.history?.length
                    ? activeOrder.history
                    : [
                        { date: 'Prev', s: activeOrder.prevSeverity },
                        { date: 'Now', s: activeOrder.currentSeverity },
                      ];
                  const coords = pts.map((p, i) => {
                    const x = pts.length === 1 ? 260 : 68 + (i * 392) / (pts.length - 1);
                    const y = 130 - (Math.min(5, Math.max(0, Number(p.s))) / 5) * 95;
                    return { x, y, ...p };
                  });
                  const line = coords.map((c) => `${c.x},${c.y}`).join(' ');
                  const area = `${coords[0].x},130 ${line} ${coords[coords.length - 1].x},130`;
                  return (
                    <>
                      <polygon points={area} fill="url(#sevGrad)" />
                      <polyline
                        fill="none"
                        stroke="#0d9488"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        points={line}
                      />
                      {coords.map((c, i) => (
                        <g key={i}>
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r="6.5"
                            fill={i === coords.length - 1 ? '#e11d48' : '#0d9488'}
                            stroke="#ffffff"
                            strokeWidth="2.5"
                          />
                          <text
                            x={c.x}
                            y={c.y - 12}
                            textAnchor="middle"
                            fontSize="12"
                            fontWeight="700"
                            fill={i === coords.length - 1 ? '#e11d48' : '#0f172a'}
                          >
                            {Number(c.s).toFixed(1)}
                          </text>
                          <text x={c.x} y="152" textAnchor="middle" fontSize="12" fontWeight="600" fill="#475569">
                            {c.date}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-600)', display: 'block', marginBottom: 6 }}>
                Assign Field Team
              </label>
              <select className="field" value={crew} onChange={(e) => setCrew(e.target.value)}>
                <option>Track Gang Alpha</option>
                <option>NDT Ultrasonic Team B</option>
                <option>Emergency Weld Unit 1</option>
                <option>Signal &amp; Joint Crew C</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-600)', display: 'block', marginBottom: 6 }}>
                Field Instructions
              </label>
              <textarea
                className="field"
                rows={3}
                placeholder="Add speed restriction or safety notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <button className="btn btn-primary" style={{ justifyContent: 'center', padding: 12 }} onClick={submitDispatch} disabled={savingDispatch}>
              <Send size={15} /> {savingDispatch ? 'Dispatching...' : 'Confirm Crew Dispatch'}
            </button>

            <button
              className="btn"
              style={{ justifyContent: 'center', padding: 11 }}
              onClick={() => printReport(activeOrder)}
            >
              <Download size={15} /> Print / Save PDF Report
            </button>
          </div>
        </div>
      )}
    </div>
  );
}