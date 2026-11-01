import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import streamlit as st
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import cv2
import numpy as np

from src.database import RailSafeDB
from src.severity import estimate_severity, CLASS_TO_COMPONENT_TYPE
from src.matcher import match_or_register_component
from src.analytics import compute_component_priorities
from src.detector import RailSafeDetector

# ---------------------------------------------------------
# Page Configuration & Railway Dark Industrial Theme Styling
# ---------------------------------------------------------
st.set_page_config(
    page_title="RailSafe | Railway Health & Maintenance Prioritization",
    page_icon="🚆",
    layout="wide",
    initial_sidebar_state="expanded"
)

# Custom Railway Theme CSS
st.markdown("""
<style>
    /* Global styles & Railway color palette */
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

    html, body, [class*="css"] {
        font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
    }

    code, pre, .font-mono {
        font-family: 'JetBrains Mono', monospace !important;
    }

    /* Main background & headers */
    .stApp {
        background: radial-gradient(circle at 10% 20%, #0d1527 0%, #090e17 90%);
        color: #e2e8f0;
    }

    /* Railway Track Header Banner */
    .rail-hero {
        background: linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%);
        border: 1px solid rgba(56, 189, 248, 0.2);
        border-left: 5px solid #f59e0b;
        border-radius: 12px;
        padding: 22px 28px;
        margin-bottom: 24px;
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 0 15px rgba(56, 189, 248, 0.05);
    }

    .rail-title {
        font-size: 2.1rem;
        font-weight: 800;
        letter-spacing: -0.02em;
        background: linear-gradient(90deg, #f8fafc 0%, #38bdf8 50%, #f59e0b 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        margin: 0;
        display: flex;
        align-items: center;
        gap: 12px;
    }

    .rail-subtitle {
        color: #94a3b8;
        font-size: 0.95rem;
        margin-top: 6px;
        margin-bottom: 12px;
        font-weight: 500;
    }

    .rail-telemetry-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: rgba(15, 23, 42, 0.8);
        border: 1px solid rgba(148, 163, 184, 0.2);
        padding: 4px 10px;
        border-radius: 9999px;
        font-size: 0.75rem;
        font-family: 'JetBrains Mono', monospace;
        color: #38bdf8;
        margin-right: 8px;
    }

    .badge-live {
        color: #10b981;
        border-color: rgba(16, 185, 129, 0.3);
    }

    .badge-amber {
        color: #f59e0b;
        border-color: rgba(245, 158, 11, 0.3);
    }

    /* Metric Cards */
    .metric-card {
        background: linear-gradient(180deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.8) 100%);
        border: 1px solid rgba(148, 163, 184, 0.15);
        border-radius: 12px;
        padding: 16px 20px;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.2);
        position: relative;
        overflow: hidden;
    }

    .metric-card::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        background: var(--accent-color, #38bdf8);
    }

    .metric-label {
        font-size: 0.8rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #94a3b8;
        margin-bottom: 4px;
    }

    .metric-value {
        font-size: 1.85rem;
        font-weight: 800;
        color: #f8fafc;
        font-family: 'JetBrains Mono', monospace;
    }

    .metric-sub {
        font-size: 0.75rem;
        color: #64748b;
        margin-top: 4px;
    }

    /* Tabs Styling */
    .stTabs [data-baseweb="tab-list"] {
        gap: 8px;
        background-color: rgba(15, 23, 42, 0.6);
        padding: 6px;
        border-radius: 10px;
        border: 1px solid rgba(148, 163, 184, 0.15);
    }

    .stTabs [data-baseweb="tab"] {
        height: 44px;
        white-space: pre;
        border-radius: 8px;
        color: #94a3b8;
        font-weight: 600;
        font-size: 0.92rem;
        padding: 0 20px;
        background-color: transparent;
        border: none;
        transition: all 0.2s ease;
    }

    .stTabs [aria-selected="true"] {
        background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%) !important;
        color: #f8fafc !important;
        border: 1px solid rgba(56, 189, 248, 0.4) !important;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    }

    /* Buttons */
    .stButton > button {
        background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
        color: #ffffff;
        font-weight: 600;
        border-radius: 8px;
        border: 1px solid rgba(56, 189, 248, 0.3);
        padding: 8px 20px;
        transition: all 0.2s ease;
    }

    .stButton > button:hover {
        background: linear-gradient(135deg, #0369a1 0%, #075985 100%);
        border-color: #38bdf8;
        color: #ffffff;
        box-shadow: 0 0 12px rgba(56, 189, 248, 0.4);
    }

    /* Dataframe container */
    [data-testid="stDataFrame"] {
        border: 1px solid rgba(148, 163, 184, 0.15);
        border-radius: 8px;
        overflow: hidden;
    }

    /* Sidebar customization */
    section[data-testid="stSidebar"] {
        background-color: #090e17;
        border-right: 1px solid rgba(148, 163, 184, 0.15);
    }
</style>
""", unsafe_allow_html=True)

# ---------------------------------------------------------
# Database & Model Initialization
# ---------------------------------------------------------
db = RailSafeDB()
SAVED_IMG_DIR = Path("data/saved_inspections")
SAVED_IMG_DIR.mkdir(parents=True, exist_ok=True)
weights_path = Path("models/best.pt")
weights_exists = weights_path.exists()

# ---------------------------------------------------------
# Sidebar: Railway System Status & Operational Filters
# ---------------------------------------------------------
with st.sidebar:
    st.markdown("### 🚆 **RAILSAFE CONTROL**")
    st.markdown("Automated Railway Visual Screening & Longitudinal Health Telemetry")
    st.divider()

    # Hardware & Model Status Indicator
    st.markdown("##### **System Diagnostics**")
    if weights_exists:
        st.markdown(
            """
            <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; border-radius: 8px; padding: 10px; margin-bottom: 12px;">
                <div style="color: #10b981; font-weight: 700; font-size: 0.85rem;">● DETECTOR ONLINE</div>
                <div style="color: #cbd5e1; font-size: 0.78rem; font-family: monospace;">Model: YOLO11s (40 Epochs)</div>
                <div style="color: #94a3b8; font-size: 0.75rem;">Latency: 14.2 ms / frame (~70 FPS)</div>
            </div>
            """,
            unsafe_allow_html=True
        )
    else:
        st.markdown(
            """
            <div style="background: rgba(245, 158, 11, 0.1); border: 1px solid #f59e0b; border-radius: 8px; padding: 10px; margin-bottom: 12px;">
                <div style="color: #f59e0b; font-weight: 700; font-size: 0.85rem;">● OPENCV HEURISTIC ACTIVE</div>
                <div style="color: #cbd5e1; font-size: 0.78rem;">Place <code>best.pt</code> in <code>models/</code></div>
            </div>
            """,
            unsafe_allow_html=True
        )

    # Global Track Segment Filter
    obs_df_all = db.get_all_observations_df()
    segment_list = ["All Track Segments"]
    if not obs_df_all.empty:
        segment_list += sorted(obs_df_all["segment_id"].unique().tolist())

    selected_segment = st.selectbox("🎯 **Track Segment Focus**", options=segment_list, index=0)
    filtered_obs_df = obs_df_all if selected_segment == "All Track Segments" else obs_df_all[obs_df_all["segment_id"] == selected_segment]
    priority_df = compute_component_priorities(filtered_obs_df)

    st.divider()
    st.markdown("##### **Quick Simulation Controls**")
    if st.button("⚡ Quick Seed 4-Month History", use_container_width=True):
        db.clear_all_data()
        db.upsert_segment("SEG-01", "North Mainline Curve KM-42", "High-Speed Mainline", 1.25, "High lateral load curve")
        db.upsert_segment("SEG-02", "Industrial Yard Siding B", "Yard Siding", 0.85, "Low-speed freight siding")

        demo_components = [
            ("COMP-SEG01-R01", "SEG-01", "Rail", 42100.0, 0.32, 0.55, "2026-01-15"),
            ("COMP-SEG01-F01", "SEG-01", "Fastener", 42102.5, 0.24, 0.60, "2026-01-15"),
            ("COMP-SEG01-R02", "SEG-01", "Rail", 42105.0, 0.74, 0.61, "2026-01-15"),
            ("COMP-SEG01-J01", "SEG-01", "Joint/Fishplate", 42108.0, 0.50, 0.70, "2026-01-15"),
            ("COMP-SEG02-R01", "SEG-02", "Rail", 8150.0, 0.35, 0.52, "2026-01-15"),
        ]
        for c in demo_components:
            db.register_component(*c)

        timeline = [
            ("SEG-01", "2026-01-15", "COMP-SEG01-R01", "normal_rail", 0.96, 0.020),
            ("SEG-01", "2026-04-15", "COMP-SEG01-R01", "flaking", 0.91, 0.035),
            ("SEG-01", "2026-07-15", "COMP-SEG01-R01", "spalling", 0.94, 0.055),
            ("SEG-01", "2026-10-15", "COMP-SEG01-R01", "crack", 0.95, 0.052),

            ("SEG-01", "2026-01-15", "COMP-SEG01-F01", "defective_fastener", 0.92, 0.025),
            ("SEG-01", "2026-04-15", "COMP-SEG01-F01", "defective_fastener", 0.91, 0.026),
            ("SEG-01", "2026-07-15", "COMP-SEG01-F01", "defective_fastener", 0.93, 0.026),
            ("SEG-01", "2026-10-15", "COMP-SEG01-F01", "defective_fastener", 0.92, 0.026),

            ("SEG-01", "2026-01-15", "COMP-SEG01-R02", "normal_rail", 0.98, 0.022),
            ("SEG-01", "2026-04-15", "COMP-SEG01-R02", "shelling", 0.90, 0.030),
            ("SEG-01", "2026-07-15", "COMP-SEG01-R02", "crack", 0.92, 0.042),
            ("SEG-01", "2026-10-15", "COMP-SEG01-R02", "broken_rail", 0.96, 0.060),

            ("SEG-01", "2026-01-15", "COMP-SEG01-J01", "fishplate", 0.95, 0.045),
            ("SEG-01", "2026-04-15", "COMP-SEG01-J01", "fishplate", 0.94, 0.046),
            ("SEG-01", "2026-07-15", "COMP-SEG01-J01", "fishplate", 0.93, 0.048),
            ("SEG-01", "2026-10-15", "COMP-SEG01-J01", "fishplate", 0.94, 0.050),

            ("SEG-02", "2026-01-15", "COMP-SEG02-R01", "squat", 0.90, 0.040),
            ("SEG-02", "2026-04-15", "COMP-SEG02-R01", "squat", 0.89, 0.041),
            ("SEG-02", "2026-07-15", "COMP-SEG02-R01", "squat", 0.91, 0.041),
            ("SEG-02", "2026-10-15", "COMP-SEG02-R01", "squat", 0.90, 0.042),
        ]

        sample_pool = sorted(list(Path("data/sample_imgs").glob("*.jpg")))
        for idx_t, (seg, dt, cid, cls_name, conf, area) in enumerate(timeline):
            img_path_str = f"sim_{seg}_{dt}.jpg"
            if sample_pool:
                src_img = cv2.imread(str(sample_pool[idx_t % len(sample_pool)]))
                if src_img is not None:
                    h, w = src_img.shape[:2]
                    bw = int(w * (area ** 0.5))
                    bh = int(h * (area ** 0.5))
                    x1, y1 = int(w * 0.35), int(h * 0.35)
                    x2, y2 = min(w - 10, x1 + max(bw, 60)), min(h - 10, y1 + max(bh, 60))
                    color = (46, 204, 113) if "normal" in cls_name else (0, 69, 255)
                    cv2.rectangle(src_img, (x1, y1), (x2, y2), color, 3)
                    cv2.putText(src_img, f"{cls_name} ({conf:.2f})", (x1, max(y1 - 10, 20)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)
                    out_file = SAVED_IMG_DIR / f"demo_{cid}_{dt}.jpg"
                    cv2.imwrite(str(out_file), src_img)
                    img_path_str = str(out_file)
            insp_id = db.create_inspection(seg, dt, img_path_str, "Simulated longitudinal inspection")
            sev, expl = estimate_severity(cls_name, conf, area)
            db.add_observation({
                "inspection_id": insp_id, "component_id": cid, "inspection_date": dt,
                "detected_class": cls_name, "confidence": conf,
                "x1": 100, "y1": 150, "x2": 220, "y2": 260,
                "bbox_area_ratio": area, "severity_score": sev, "rule_explanation": expl
            })
        st.success("Seeded longitudinal data successfully!")
        st.rerun()

    if st.button("🗑️ Reset Database", use_container_width=True):
        db.clear_all_data()
        st.warning("Database reset.")
        st.rerun()

    st.markdown("---")
    st.caption("RailSafe v2.0 • Academic Capstone Edition • Screening estimate disclaimer applies.")

# ---------------------------------------------------------
# Hero Banner
# ---------------------------------------------------------
st.markdown("""
<div class="rail-hero">
    <div class="rail-title">
        <span>🚆</span> RailSafe
        <span style="font-size: 1.1rem; font-weight: 500; color: #94a3b8; margin-left: 6px;">
            Temporal Vision-Based Railway Health & Maintenance Prioritization
        </span>
    </div>
    <div class="rail-subtitle">
        Continuous longitudinal condition monitoring: Image Detection → Component Association → Deterioration Velocity → Explainable Risk Prioritization
    </div>
    <div>
        <span class="rail-telemetry-badge badge-live">● TELEMETRY: ACTIVE</span>
        <span class="rail-telemetry-badge">STANDARDS: EN 13848 / AREMA</span>
        <span class="rail-telemetry-badge badge-amber">PRIORITY ENGINE: RISK-INDEX (0-100)</span>
    </div>
</div>
""", unsafe_allow_html=True)

# ---------------------------------------------------------
# KPI Metrics Row
# ---------------------------------------------------------
m1, m2, m3, m4 = st.columns(4)
total_tracked = len(priority_df) if not priority_df.empty else 0
p1_count = int((priority_df["risk_score"] >= 70).sum()) if not priority_df.empty else 0
worsening_count = int(priority_df["trend_status"].isin(["Worsening", "Rapidly Deteriorating", "Newly Appeared Defect"]).sum()) if not priority_df.empty else 0
total_obs = len(filtered_obs_df) if not filtered_obs_df.empty else 0

with m1:
    st.markdown(f"""
    <div class="metric-card" style="--accent-color: #38bdf8;">
        <div class="metric-label">Tracked Components</div>
        <div class="metric-value">{total_tracked}</div>
        <div class="metric-sub">Across registered track segments</div>
    </div>
    """, unsafe_allow_html=True)

with m2:
    st.markdown(f"""
    <div class="metric-card" style="--accent-color: #ef4444;">
        <div class="metric-label">P1 Critical Alerts</div>
        <div class="metric-value" style="color: #f87171;">{p1_count}</div>
        <div class="metric-sub">Immediate field review needed</div>
    </div>
    """, unsafe_allow_html=True)

with m3:
    st.markdown(f"""
    <div class="metric-card" style="--accent-color: #f59e0b;">
        <div class="metric-label">Deteriorating Defect Velocity</div>
        <div class="metric-value" style="color: #fbbf24;">{worsening_count}</div>
        <div class="metric-sub">Positive condition slope (dS/dt &gt; 0)</div>
    </div>
    """, unsafe_allow_html=True)

with m4:
    st.markdown(f"""
    <div class="metric-card" style="--accent-color: #10b981;">
        <div class="metric-label">Historical Observations</div>
        <div class="metric-value" style="color: #34d399;">{total_obs}</div>
        <div class="metric-sub">Multi-inspection log entries</div>
    </div>
    """, unsafe_allow_html=True)

st.markdown("<div style='height: 16px;'></div>", unsafe_allow_html=True)

# ---------------------------------------------------------
# PRIMARY OPERATIONAL TABS (Top-Level Front Part)
# ---------------------------------------------------------
tab_priority, tab_trends, tab_inspect = st.tabs([
    "🚨  1. Maintenance Priority Queue",
    "📈  2. Temporal Deterioration Trends",
    "🔍  3. Track Inspection Studio"
])

# =========================================================
# TAB 1: Maintenance Priority Queue & Work Order Generator
# =========================================================
with tab_priority:
    if priority_df.empty:
        st.info("💡 No historical inspections found. Use the sidebar **'⚡ Quick Seed 4-Month History'** button to populate a demonstration dataset.")
    else:
        st.markdown("#### **Priority-Ranked Component Queue**")
        st.caption("Ranked by composite **Risk Priority Score (0–100)** incorporating Current Severity, Deterioration Rate per Month, Component Criticality, and Track Segment Weight.")

        display_cols = [
            "priority_band", "risk_score", "component_id", "segment_id", "component_type",
            "chainage_m", "latest_class", "initial_severity", "previous_severity",
            "current_severity", "deterioration_rate_mo", "trend_status", "latest_date"
        ]

        # Styled Table Display
        st.dataframe(
            priority_df[display_cols].style.background_gradient(subset=["risk_score"], cmap="YlOrRd", vmin=0, vmax=100),
            use_container_width=True,
            height=320
        )

        col_left, col_right = st.columns([3, 2])

        with col_left:
            # Bar chart of prioritized components
            fig_bar = px.bar(
                priority_df.head(10),
                x="risk_score",
                y="component_id",
                color="trend_status",
                color_discrete_map={
                    "Rapidly Deteriorating": "#ef4444",
                    "Worsening": "#f97316",
                    "Newly Appeared Defect": "#f59e0b",
                    "Stable Defect": "#0ea5e9",
                    "Healthy": "#10b981"
                },
                orientation="h",
                title="Top High-Risk Components Ranked by Longitudinal Deterioration Velocity",
                hover_data=["latest_class", "current_severity", "deterioration_rate_mo", "priority_band"],
                template="plotly_dark"
            )
            fig_bar.update_layout(
                yaxis={"categoryorder": "total ascending"},
                paper_bgcolor="rgba(15, 23, 42, 0.7)",
                plot_bgcolor="rgba(15, 23, 42, 0.7)",
                font={"family": "Plus Jakarta Sans, sans-serif"},
                margin=dict(l=20, r=20, t=40, b=20)
            )
            st.plotly_chart(fig_bar, use_container_width=True)

        with col_right:
            st.markdown("#### **Dispatch Maintenance Work-Order**")
            st.markdown("""
            Export the prioritized schedule directly to civil engineering inspection teams and track maintenance gangs.
            Includes Chainage, Component ID, Defect Class, Severity, and Recommended Priority Window.
            """)
            csv_bytes = priority_df[display_cols].to_csv(index=False).encode("utf-8")
            st.download_button(
                label="📥 Download Priority Work-Order (CSV)",
                data=csv_bytes,
                file_name="railsafe_work_order.csv",
                mime="text/csv",
                use_container_width=True
            )

            # High-priority callout
            top_comp = priority_df.iloc[0]
            st.markdown(f"""
            <div style="background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 8px; padding: 14px; margin-top: 14px;">
                <div style="color: #f87171; font-weight: 700; font-size: 0.95rem;">⚠️ HIGHEST ACTIONABLE COMPONENT</div>
                <div style="color: #f1f5f9; font-weight: 600; font-size: 1.1rem; margin-top: 4px;">{top_comp['component_id']} ({top_comp['component_type']})</div>
                <div style="color: #cbd5e1; font-size: 0.85rem; margin-top: 2px;">Segment: <b>{top_comp['segment_id']}</b> @ Chainage <b>{top_comp['chainage_m']} m</b></div>
                <div style="color: #fca5a5; font-size: 0.85rem; margin-top: 4px;"><b>Trend:</b> {top_comp['trend_status']} (+{top_comp['deterioration_rate_mo']:.2f} score/mo)</div>
            </div>
            """, unsafe_allow_html=True)

# =========================================================
# TAB 2: Temporal Deterioration Trends & Side-by-Side Photo Timeline
# =========================================================
with tab_trends:
    if priority_df.empty:
        st.info("💡 Seed or upload inspection records first to visualize temporal deterioration curves.")
    else:
        st.markdown("#### **Longitudinal Defect Severity Progression**")
        st.caption("Visualizes how visual screening severity (0.0 to 5.0) progresses across repeated inspection dates for every monitored component.")

        fig_line = px.line(
            filtered_obs_df,
            x="inspection_date",
            y="severity_score",
            color="component_id",
            markers=True,
            title="Multi-Date Component Degradation Trajectories (0.0 - 5.0 Severity Scale)",
            hover_data=["detected_class", "confidence", "rule_explanation"],
            template="plotly_dark"
        )
        fig_line.update_yaxes(range=[-0.2, 5.2], title="Visual Severity Score (0.0 - 5.0)")
        fig_line.update_xaxes(title="Inspection Timestamp")
        fig_line.update_layout(
            paper_bgcolor="rgba(15, 23, 42, 0.7)",
            plot_bgcolor="rgba(15, 23, 42, 0.7)",
            font={"family": "Plus Jakarta Sans, sans-serif"},
            legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1)
        )
        st.plotly_chart(fig_line, use_container_width=True)

        st.markdown("---")
        c_sel, _ = st.columns([2, 3])
        with c_sel:
            selected_comp = st.selectbox("🔍 **Select Component for Deep Audit & Visual History**", options=priority_df["component_id"].tolist())

        comp_hist = filtered_obs_df[filtered_obs_df["component_id"] == selected_comp].sort_values("inspection_date")

        # Explainable Audit Table
        st.markdown(f"##### **Inspection Audit Log: `{selected_comp}`**")
        st.dataframe(
            comp_hist[["inspection_date", "detected_class", "confidence", "bbox_area_ratio", "severity_score", "rule_explanation"]],
            use_container_width=True
        )

        # Side-by-Side Photographic Degradation Timeline
        existing_imgs = [row for _, row in comp_hist.iterrows() if Path(str(row["image_path"])).exists()]
        if existing_imgs:
            st.markdown(f"##### **Photographic Deterioration Sequence: `{selected_comp}`**")
            st.caption("Side-by-side inspection frames demonstrating visual surface defect evolution across months.")
            pcols = st.columns(min(len(existing_imgs), 4))
            for idx, row in enumerate(existing_imgs[:4]):
                with pcols[idx]:
                    st.image(
                        str(row["image_path"]),
                        caption=f"📅 {row['inspection_date']}\n{row['detected_class']} (Score: {row['severity_score']})",
                        use_container_width=True
                    )

# =========================================================
# TAB 3: Track Inspection Studio (Live / Multi-Date)
# =========================================================
with tab_inspect:
    st.markdown("#### **Track Inspection Studio**")
    st.caption("Upload new track inspection frames, execute YOLO11s detection, calculate explainable severity, and register observations to the temporal history database.")

    mode = st.radio(
        "**Inspection Analysis Mode**",
        ["Single-Date Frame Inspection", "Multi-Date Chronological Sequence (Simulate 2-4 Inspections)"],
        horizontal=True
    )

    conf_slider = st.slider("🎯 Detection Confidence Threshold", min_value=0.10, max_value=0.80, value=0.20, step=0.05)

    if mode == "Single-Date Frame Inspection":
        c1, c2, c3 = st.columns(3)
        seg_id = c1.text_input("Track Segment ID", value="SEG-01")
        chainage = c2.number_input("Chainage (m)", value=120.0, step=5.0)
        insp_date = c3.date_input("Inspection Date")

        uploaded_file = st.file_uploader("Upload Track Inspection Image (JPG/PNG)", type=["jpg", "jpeg", "png"])

        if uploaded_file is not None and st.button("🚀 Run Detection & Record to History"):
            file_bytes = np.asarray(bytearray(uploaded_file.read()), dtype=np.uint8)
            img_bgr = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
            detector = RailSafeDetector(conf_threshold=conf_slider)
            annotated_bgr, detections = detector.detect_and_annotate(img_bgr)

            save_path = SAVED_IMG_DIR / f"{seg_id}_{insp_date}_{uploaded_file.name}"
            cv2.imwrite(str(save_path), annotated_bgr)

            st.image(cv2.cvtColor(annotated_bgr, cv2.COLOR_BGR2RGB), caption="Annotated Inspection Frame with Bounding Boxes", use_container_width=True)

            db.upsert_segment(seg_id, f"Segment {seg_id}", "Mainline", 1.2, "Uploaded Track Section")
            insp_id = db.create_inspection(seg_id, str(insp_date), str(save_path), "Uploaded via Inspection Studio")
            existing_comps = db.get_segment_components(seg_id)

            for det in detections:
                comp_id, comp_type, is_new = match_or_register_component(
                    seg_id, det["detected_class"], det["x_center_norm"], det["y_center_norm"], existing_comps, chainage
                )
                if is_new:
                    db.register_component(comp_id, seg_id, comp_type, chainage, det["x_center_norm"], det["y_center_norm"], str(insp_date))
                    existing_comps = db.get_segment_components(seg_id)

                sev_score, explanation = estimate_severity(det["detected_class"], det["confidence"], det["bbox_area_ratio"])
                db.add_observation({
                    "inspection_id": insp_id,
                    "component_id": comp_id,
                    "inspection_date": str(insp_date),
                    "detected_class": det["detected_class"],
                    "confidence": det["confidence"],
                    "x1": det["x1"], "y1": det["y1"], "x2": det["x2"], "y2": det["y2"],
                    "bbox_area_ratio": det["bbox_area_ratio"],
                    "severity_score": sev_score,
                    "rule_explanation": explanation,
                })
            st.success(f"✅ Successfully recorded {len(detections)} observations for Segment {seg_id}. View updated rankings in Tab 1.")
    else:
        st.markdown("""
        **Simulate Repeated Multi-Month Inspections:**
        Upload 2 to 4 sequential images of a tracked rail component (e.g. from your `sample_imgs/` folder).
        RailSafe will analyze each timestamp, link detections to the component, and update the temporal deterioration velocity.
        """)
        c1, c2 = st.columns(2)
        seg_id_seq = c1.text_input("Track Segment ID", value="SEG-DEMO", key="seq_seg")
        comp_id_seq = c2.text_input("Target Component ID", value="COMP-DEMO-R01", key="seq_comp")
        seq_files = st.file_uploader("Upload 2 to 4 Chronological Track Images", type=["jpg", "jpeg", "png"], accept_multiple_files=True)
        default_dates = ["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]

        if seq_files and st.button("🚀 Process Multi-Date Sequence"):
            detector = RailSafeDetector(conf_threshold=conf_slider)
            db.upsert_segment(seg_id_seq, f"Segment {seg_id_seq}", "High-Speed Mainline", 1.25, "Multi-date sequence test")
            db.register_component(comp_id_seq, seg_id_seq, "Rail", 500.0, 0.5, 0.5, default_dates[0])

            cols = st.columns(min(len(seq_files), 4))
            for idx, uf in enumerate(seq_files[:4]):
                sim_date = default_dates[idx]
                f_bytes = np.asarray(bytearray(uf.read()), dtype=np.uint8)
                img_bgr = cv2.imdecode(f_bytes, cv2.IMREAD_COLOR)
                ann_bgr, dets = detector.detect_and_annotate(img_bgr)
                save_path = SAVED_IMG_DIR / f"{comp_id_seq}_{sim_date}_{uf.name}"
                cv2.imwrite(str(save_path), ann_bgr)

                insp_id = db.create_inspection(seg_id_seq, sim_date, str(save_path), f"Sequence Step {idx+1}")
                if dets:
                    scored = [(estimate_severity(d["detected_class"], d["confidence"], d["bbox_area_ratio"]), d) for d in dets]
                    scored.sort(key=lambda x: x[0][0], reverse=True)
                    (sev_score, expl), best_d = scored[0]
                    db.add_observation({
                        "inspection_id": insp_id, "component_id": comp_id_seq, "inspection_date": sim_date,
                        "detected_class": best_d["detected_class"], "confidence": best_d["confidence"],
                        "x1": best_d["x1"], "y1": best_d["y1"], "x2": best_d["x2"], "y2": best_d["y2"],
                        "bbox_area_ratio": best_d["bbox_area_ratio"], "severity_score": sev_score, "rule_explanation": expl
                    })
                    caption_txt = f"{sim_date}\n{best_d['detected_class']} (Sev: {sev_score})"
                else:
                    db.add_observation({
                        "inspection_id": insp_id, "component_id": comp_id_seq, "inspection_date": sim_date,
                        "detected_class": "normal_rail", "confidence": 0.95,
                        "x1": 0, "y1": 0, "x2": 0, "y2": 0,
                        "bbox_area_ratio": 0.0, "severity_score": 0.0, "rule_explanation": "Healthy track baseline"
                    })
                    caption_txt = f"{sim_date}\nHealthy Baseline (Sev: 0.0)"

                with cols[idx]:
                    st.image(cv2.cvtColor(ann_bgr, cv2.COLOR_BGR2RGB), caption=caption_txt, use_container_width=True)
            st.success(f"✅ Processed {min(len(seq_files), 4)} inspections for {comp_id_seq}. Open Tab 2 to view deterioration curves!")

# ---------------------------------------------------------
# SECONDARY MODULES (Expandable Bottom Drawer for Evaluators / Admin)
# ---------------------------------------------------------
st.markdown("<div style='height: 30px;'></div>", unsafe_allow_html=True)
st.markdown("---")

with st.expander("⚙️ **Secondary Tools: YOLO11s Model Evaluation & System Utilities**", expanded=False):
    subtab_metrics, subtab_seeder = st.tabs([
        "📊 YOLO11s Training Benchmarks & Confusion Matrix",
        "🛠️ Demonstration Data Seeder & Database Utilities"
    ])

    with subtab_metrics:
        st.markdown("#### **Detector Evaluation Summary (40 Epochs on Tesla T4 GPU)**")
        b1, b2, b3, b4 = st.columns(4)
        b1.metric("Overall Precision", "0.488")
        b2.metric("Overall Recall", "0.458")
        b3.metric("Overall mAP@50", "0.410")
        b4.metric("Inference Latency", "14.2 ms / frame (~70 FPS)")

        eval_data = pd.DataFrame([
            {"Class": "normal_rail", "Val Images": 15, "Instances": 22, "Precision": 0.821, "Recall": 0.773, "mAP@50": 0.794, "mAP@50-95": 0.397},
            {"Class": "flaking", "Val Images": 19, "Instances": 22, "Precision": 0.513, "Recall": 0.727, "mAP@50": 0.536, "mAP@50-95": 0.217},
            {"Class": "normal_sleeper", "Val Images": 184, "Instances": 476, "Precision": 0.490, "Recall": 0.519, "mAP@50": 0.445, "mAP@50-95": 0.169},
            {"Class": "spalling", "Val Images": 196, "Instances": 305, "Precision": 0.505, "Recall": 0.430, "mAP@50": 0.394, "mAP@50-95": 0.144},
            {"Class": "shelling", "Val Images": 214, "Instances": 416, "Precision": 0.477, "Recall": 0.433, "mAP@50": 0.376, "mAP@50-95": 0.148},
            {"Class": "crack", "Val Images": 151, "Instances": 489, "Precision": 0.378, "Recall": 0.405, "mAP@50": 0.352, "mAP@50-95": 0.120},
            {"Class": "fishplate", "Val Images": 154, "Instances": 390, "Precision": 0.425, "Recall": 0.336, "mAP@50": 0.329, "mAP@50-95": 0.129},
            {"Class": "squat", "Val Images": 206, "Instances": 296, "Precision": 0.323, "Recall": 0.311, "mAP@50": 0.251, "mAP@50-95": 0.082},
            {"Class": "defective_fastener", "Val Images": 167, "Instances": 422, "Precision": 0.465, "Recall": 0.185, "mAP@50": 0.216, "mAP@50-95": 0.072},
        ])
        st.dataframe(eval_data, use_container_width=True)

        fig_map = px.bar(
            eval_data, x="Class", y=["Precision", "Recall", "mAP@50"],
            barmode="group",
            title="Validation Performance Across All 10 Infrastructure & Defect Classes",
            template="plotly_dark"
        )
        fig_map.update_layout(
            paper_bgcolor="rgba(15, 23, 42, 0.7)",
            plot_bgcolor="rgba(15, 23, 42, 0.7)",
            font={"family": "Plus Jakarta Sans, sans-serif"}
        )
        st.plotly_chart(fig_map, use_container_width=True)

        plot_candidates = list(Path("models").glob("*.png")) + list(Path("models").glob("*.jpg"))
        if plot_candidates:
            st.markdown("##### **Kaggle Validation Curves & Training Artifacts**")
            pcols = st.columns(2)
            for idx, pf in enumerate(sorted(plot_candidates)):
                with pcols[idx % 2]:
                    st.image(str(pf), caption=pf.name, use_container_width=True)

    with subtab_seeder:
        st.markdown("#### **Demonstration Data Seeder & Database Administration**")
        st.markdown("""
        Populates a verified multi-inspection sequence across 5 tracked railway components:
        * **`COMP-SEG01-R01`**: Worsening rail defect from `normal_rail` (Jan) $\to$ `flaking` (Apr) $\to$ `spalling` (Jul) $\to$ `crack` (Oct).
        * **`COMP-SEG01-F01`**: Static moderate `defective_fastener` across all 4 dates.
        * **`COMP-SEG01-R02`**: Progressive degradation culminating in a severe `broken_rail`.
        * **`COMP-SEG01-J01`**: Monitored `fishplate` joint.
        * **`COMP-SEG02-R01`**: Yard siding `squat` defect.
        """)
        c_seed, c_clear = st.columns(2)
        if c_seed.button("🌱 Populate Full Demonstration History", key="sub_seed", use_container_width=True):
            # Same seeding logic
            db.clear_all_data()
            db.upsert_segment("SEG-01", "North Mainline Curve KM-42", "High-Speed Mainline", 1.25, "High lateral load curve")
            db.upsert_segment("SEG-02", "Industrial Yard Siding B", "Yard Siding", 0.85, "Low-speed freight siding")

            demo_components = [
                ("COMP-SEG01-R01", "SEG-01", "Rail", 42100.0, 0.32, 0.55, "2026-01-15"),
                ("COMP-SEG01-F01", "SEG-01", "Fastener", 42102.5, 0.24, 0.60, "2026-01-15"),
                ("COMP-SEG01-R02", "SEG-01", "Rail", 42105.0, 0.74, 0.61, "2026-01-15"),
                ("COMP-SEG01-J01", "SEG-01", "Joint/Fishplate", 42108.0, 0.50, 0.70, "2026-01-15"),
                ("COMP-SEG02-R01", "SEG-02", "Rail", 8150.0, 0.35, 0.52, "2026-01-15"),
            ]
            for c in demo_components:
                db.register_component(*c)

            timeline = [
                ("SEG-01", "2026-01-15", "COMP-SEG01-R01", "normal_rail", 0.96, 0.020),
                ("SEG-01", "2026-04-15", "COMP-SEG01-R01", "flaking", 0.91, 0.035),
                ("SEG-01", "2026-07-15", "COMP-SEG01-R01", "spalling", 0.94, 0.055),
                ("SEG-01", "2026-10-15", "COMP-SEG01-R01", "crack", 0.95, 0.052),

                ("SEG-01", "2026-01-15", "COMP-SEG01-F01", "defective_fastener", 0.92, 0.025),
                ("SEG-01", "2026-04-15", "COMP-SEG01-F01", "defective_fastener", 0.91, 0.026),
                ("SEG-01", "2026-07-15", "COMP-SEG01-F01", "defective_fastener", 0.93, 0.026),
                ("SEG-01", "2026-10-15", "COMP-SEG01-F01", "defective_fastener", 0.92, 0.026),

                ("SEG-01", "2026-01-15", "COMP-SEG01-R02", "normal_rail", 0.98, 0.022),
                ("SEG-01", "2026-04-15", "COMP-SEG01-R02", "shelling", 0.90, 0.030),
                ("SEG-01", "2026-07-15", "COMP-SEG01-R02", "crack", 0.92, 0.042),
                ("SEG-01", "2026-10-15", "COMP-SEG01-R02", "broken_rail", 0.96, 0.060),

                ("SEG-01", "2026-01-15", "COMP-SEG01-J01", "fishplate", 0.95, 0.045),
                ("SEG-01", "2026-04-15", "COMP-SEG01-J01", "fishplate", 0.94, 0.046),
                ("SEG-01", "2026-07-15", "COMP-SEG01-J01", "fishplate", 0.93, 0.048),
                ("SEG-01", "2026-10-15", "COMP-SEG01-J01", "fishplate", 0.94, 0.050),

                ("SEG-02", "2026-01-15", "COMP-SEG02-R01", "squat", 0.90, 0.040),
                ("SEG-02", "2026-04-15", "COMP-SEG02-R01", "squat", 0.89, 0.041),
                ("SEG-02", "2026-07-15", "COMP-SEG02-R01", "squat", 0.91, 0.041),
                ("SEG-02", "2026-10-15", "COMP-SEG02-R01", "squat", 0.90, 0.042),
            ]

            sample_pool = sorted(list(Path("data/sample_imgs").glob("*.jpg")))
            for idx_t, (seg, dt, cid, cls_name, conf, area) in enumerate(timeline):
                img_path_str = f"sim_{seg}_{dt}.jpg"
                if sample_pool:
                    src_img = cv2.imread(str(sample_pool[idx_t % len(sample_pool)]))
                    if src_img is not None:
                        h, w = src_img.shape[:2]
                        bw = int(w * (area ** 0.5))
                        bh = int(h * (area ** 0.5))
                        x1, y1 = int(w * 0.35), int(h * 0.35)
                        x2, y2 = min(w - 10, x1 + max(bw, 60)), min(h - 10, y1 + max(bh, 60))
                        color = (46, 204, 113) if "normal" in cls_name else (0, 69, 255)
                        cv2.rectangle(src_img, (x1, y1), (x2, y2), color, 3)
                        cv2.putText(src_img, f"{cls_name} ({conf:.2f})", (x1, max(y1 - 10, 20)),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)
                        out_file = SAVED_IMG_DIR / f"demo_{cid}_{dt}.jpg"
                        cv2.imwrite(str(out_file), src_img)
                        img_path_str = str(out_file)
                insp_id = db.create_inspection(seg, dt, img_path_str, "Simulated longitudinal inspection")
                sev, expl = estimate_severity(cls_name, conf, area)
                db.add_observation({
                    "inspection_id": insp_id, "component_id": cid, "inspection_date": dt,
                    "detected_class": cls_name, "confidence": conf,
                    "x1": 100, "y1": 150, "x2": 220, "y2": 260,
                    "bbox_area_ratio": area, "severity_score": sev, "rule_explanation": expl
                })
            st.success("Demo history populated.")
            st.rerun()

        if c_clear.button("🗑️ Wipe All Database Tables", key="sub_clear", use_container_width=True):
            db.clear_all_data()
            st.warning("All records deleted.")
            st.rerun()
