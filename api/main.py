import io
import json
import sqlite3
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from ultralytics import YOLO

app = FastAPI(title="RailSafe Studio API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = BASE_DIR / "models"
DB_PATH = BASE_DIR / "railsafe.db"

DET_MODEL_PATH = MODELS_DIR / "best_15class_imbalanced.pt"  # Stage 1: higher-recall box proposer
CLS_MODEL_PATH = MODELS_DIR / "rail_7class_cls.pt"          # Stage 2: classifies cropped boxes (86.6% test top-1)

# Load both models once at startup
det_model = YOLO(str(DET_MODEL_PATH))
cls_model = YOLO(str(CLS_MODEL_PATH))

CROP_PAD = 0.08

# Map model class IDs -> readable defect names
# (Update these exact strings to match your original dataset's data.yaml names)
CLASS_LABELS = {
    "class_1": "Surface Crack / Spalling",
    "class_2": "Corrosion / Rusting",
    "class_3": "Head Checks",
    "class_6": "Defective Fastener / Clip",
    "class_7": "Rail Edge Flaking",
    "class_8": "Joint / Fishplate Defect",
    "class_9": "Squat / Ballast Anomaly",
}

# Base severity (0.0 - 5.0) keyed by both readable names and raw class_X IDs
SEVERITY_BASE = {
    # Mapped readable 7-class labels
    "Surface Crack / Spalling": 3.5,
    "Corrosion / Rusting": 3.2,
    "Head Checks": 3.0,
    "Defective Fastener / Clip": 4.0,
    "Rail Edge Flaking": 3.5,
    "Joint / Fishplate Defect": 3.2,
    "Squat / Ballast Anomaly": 2.8,
    # Raw fallback IDs
    "class_1": 3.5,
    "class_2": 3.2,
    "class_3": 3.0,
    "class_6": 4.0,
    "class_7": 3.5,
    "class_8": 3.2,
    "class_9": 2.8,
    # Legacy 15-class / fallback labels
    "broken_rail_high": 5.0,
    "broken_rail_medium": 4.2,
    "broken_rail_low": 3.5,
    "corrosion_high": 4.0,
    "corrosion_medium": 2.8,
    "corrosion_low": 1.8,
    "head_checks_high": 4.2,
    "head_checks_medium": 3.0,
    "head_checks_low": 1.8,
    "railway_join_bar_defects_high": 4.8,
    "railway_join_bar_defects_medium": 3.6,
    "railway_join_bar_defects_low": 2.4,
    "squats_high": 4.5,
    "squats_medium": 3.2,
    "squats_low": 2.0,
    "broken_rail": 5.0,
    "crack": 4.0,
    "defective_fastener": 3.5,
    "fishplate": 3.2,
    "surface_fatigue": 2.8,
    "flaking": 2.5,
}


def compute_risk_and_priority(severity: float, confidence: float):
    risk = round(min(99.0, severity * 15.5 + confidence * 22.0), 1)
    if risk >= 70:
        priority = "P1"
    elif risk >= 50:
        priority = "P2"
    elif risk >= 30:
        priority = "P3"
    else:
        priority = "P4"
    return risk, priority


def init_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS work_orders (
            id TEXT PRIMARY KEY,
            segment TEXT,
            defect_class TEXT,
            priority TEXT,
            risk_score REAL,
            prev_severity REAL,
            current_severity REAL,
            confidence REAL,
            status TEXT,
            assigned_crew TEXT,
            notes TEXT,
            last_seen TEXT,
            history_json TEXT
        )
        """
    )
    conn.commit()
    conn.close()


init_db()


def row_to_order(row):
    return {
        "id": row[0],
        "segment": row[1],
        "defectClass": row[2],
        "priority": row[3],
        "riskScore": row[4],
        "prevSeverity": row[5],
        "currentSeverity": row[6],
        "confidence": row[7],
        "status": row[8],
        "assignedCrew": row[9] or "",
        "notes": row[10] or "",
        "lastSeen": row[11] or "",
        "history": json.loads(row[12]) if row[12] else [],
    }


@app.get("/api/health")
def health():
    mapped_classes = {
        idx: CLASS_LABELS.get(str(name), str(name))
        for idx, name in cls_model.names.items()
    }
    return {
        "status": "ok",
        "detailModel": f"{DET_MODEL_PATH.name} + {CLS_MODEL_PATH.name}",
        "classes": mapped_classes,
    }


@app.get("/api/work-orders")
def get_work_orders():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("SELECT * FROM work_orders ORDER BY rowid DESC")
    rows = cur.fetchall()
    conn.close()
    return {"orders": [row_to_order(r) for r in rows]}


@app.post("/api/inspect")
async def inspect_image(
    file: UploadFile = File(...),
    segment: str = Form("JP-AII Km 114.6"),
    inspection_date: str = Form(None),
    conf: float = Form(0.35),
):
    raw = await file.read()
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image: {e}")

    w, h = img.size
    date_label = (inspection_date or datetime.now().strftime("%Y-%m-%d"))[5:]

    # Stage 1: Detect defect bounding boxes with 15-class model
    det_res = det_model.predict(source=img, conf=conf, verbose=False)[0]
    detections = []

    for box in det_res.boxes:
        x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
        det_conf = float(box.conf[0].item())
        stage1_cls_id = int(box.cls[0].item())
        stage1_label = str(det_model.names.get(stage1_cls_id, f"cls_{stage1_cls_id}"))
        bw, bh = x2 - x1, y2 - y1

        # Pad the crop slightly for edge context
        cx1 = max(0, int(x1 - bw * CROP_PAD))
        cy1 = max(0, int(y1 - bh * CROP_PAD))
        cx2 = min(w, int(x2 + bw * CROP_PAD))
        cy2 = min(h, int(y2 + bh * CROP_PAD))

        if (cx2 - cx1) < 12 or (cy2 - cy1) < 12:
            continue

        # Stage 2: Classify crop with YOLO26m-cls
        crop = img.crop((cx1, cy1, cx2, cy2))
        cls_res = cls_model.predict(source=crop, verbose=False)[0]
        top1_id = int(cls_res.probs.top1)
        cls_conf = float(cls_res.probs.top1conf.item())
        raw_class = str(cls_res.names.get(top1_id, f"class_{top1_id}"))
        defect_class = CLASS_LABELS.get(raw_class, raw_class)

        # Combined Stage 1 * Stage 2 confidence
        combined_conf = round(det_conf * cls_conf, 4)

        base_sev = float(SEVERITY_BASE.get(defect_class, SEVERITY_BASE.get(raw_class, 2.5)))
        cx = ((x1 + x2) / 2.0) / max(w, 1)
        cy = ((y1 + y2) / 2.0) / max(h, 1)

        print(f"  -> stage1={stage1_label} ({det_conf:.3f}) | stage2={raw_class} ({cls_conf:.3f}) => {defect_class}")

        detections.append({
            "defectClass": defect_class,
            "rawClass": raw_class,
            "stage1Class": stage1_label,
            "confidence": combined_conf,
            "detConfidence": round(det_conf, 4),
            "clsConfidence": round(cls_conf, 4),
            "severity": round(base_sev, 1),
            "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
            "coords": f"({cx:.3f}, {cy:.3f})",
        })

    detections.sort(key=lambda d: (d["severity"], d["confidence"]), reverse=True)
    print(f"[Inspect] {file.filename}: {len(detections)} detection(s) above conf={conf}")

    created_order_id = None
    if detections:
        top = detections[0]
        risk_score, priority = compute_risk_and_priority(top["severity"], top["confidence"])
        prev_sev = round(max(0.5, top["severity"] - 0.5), 1)
        history = [
            {"date": "Prev", "s": prev_sev},
            {"date": date_label, "s": top["severity"]},
        ]

        conn = sqlite3.connect(DB_PATH)
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM work_orders")
        count = cur.fetchone()[0]
        created_order_id = f"WO-{2001 + count}"

        cur.execute(
            """
            INSERT INTO work_orders (
                id, segment, defect_class, priority, risk_score,
                prev_severity, current_severity, confidence,
                status, assigned_crew, notes, last_seen, history_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                created_order_id,
                segment,
                top["defectClass"],
                priority,
                risk_score,
                prev_sev,
                top["severity"],
                top["confidence"],
                "Live Detection",
                "",
                "",
                inspection_date or datetime.now().strftime("%Y-%m-%d"),
                json.dumps(history),
            ),
        )
        conn.commit()
        conn.close()

    return {
        "imageWidth": w,
        "imageHeight": h,
        "detections": detections,
        "createdOrderId": created_order_id,
    }


@app.post("/api/dispatch/{order_id}")
def dispatch_order(
    order_id: str,
    crew: str = Form(...),
    notes: str = Form(""),
):
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        "UPDATE work_orders SET status = ?, assigned_crew = ?, notes = ? WHERE id = ?",
        ("Crew Dispatched", crew, notes, order_id),
    )
    if cur.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Work order not found")
    conn.commit()
    conn.close()
    return {"status": "ok", "id": order_id, "crew": crew}