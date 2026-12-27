# RailSafe Studio — Two-Stage Railway Defect Detection

RailSafe Studio is a full-stack railway infrastructure inspection dashboard built with **FastAPI**, **SQLite**, **React (Vite)**, and a **two-stage YOLO computer vision pipeline** for locating, classifying, and prioritizing track defects.

---

## Architecture: Two-Stage AI Pipeline

Instead of forcing a single model to localize and classify defects at the same time, RailSafe decouples the task into two specialists:

1. **Stage 1 — Box Proposer (`best_15class_imbalanced.pt`)**
   * Scans full track images (top-down and side-profile views) to propose candidate bounding boxes (`xyxy` + `det_conf`).
   * Uses a 15-class imbalanced detector (~45% mAP50) split across 5 core defect families × 3 severity tiers (`high` / `medium` / `low`).
2. **Stage 2 — Crop Classifier (`rail_7class_cls.pt`, `yolo26m-cls`)**
   * Pads each proposed box by 8% for edge context, crops it, and classifies it into one of 7 readable defect types.
   * **Test accuracy:** **86.6% Top-1** | **99.8% Top-5** (0.06% validation–test gap).
3. **Calibrated Scoring & Work Orders**
   * Combined confidence is computed as `det_conf × cls_conf` to prevent artificial 100% alerts.
   * Detections are scored into **P1–P4 priorities** and persisted in SQLite (`railsafe.db`) for crew dispatch and PDF/CSV reporting.

### Model Classes

* **Stage 1 (15 Classes — Box Proposer)**
  * `broken_rail_high / medium / low`
  * `corrosion_high / medium / low`
  * `head_checks_high / medium / low`
  * `railway_join_bar_defects_high / medium / low`
  * `squats_high / medium / low`
* **Stage 2 (7 Classes — Final Defect Labels)**
  * `class_1` → Surface Crack / Spalling (Severity `3.5 / 5.0`)
  * `class_2` → Corrosion / Rusting (Severity `3.2 / 5.0`)
  * `class_3` → Head Checks (Severity `3.0 / 5.0`)
  * `class_6` → Defective Fastener / Clip (Severity `4.0 / 5.0`)
  * `class_7` → Rail Edge Flaking (Severity `3.5 / 5.0`)
  * `class_8` → Joint / Fishplate Defect (Severity `3.2 / 5.0`)
  * `class_9` → Squat / Ballast Anomaly (Severity `2.8 / 5.0`)

---

## Features

* **Overview Dashboard:** Severity tier donut chart, priority breakdown bars, defect family distribution, and recent alerts.
* **Live Track Scanner:** Drag-and-drop image upload, `Annotated / Raw / Split` view modes, click-to-zoom bounding boxes, and adjustable confidence threshold (0%–95%, default `35%`).
* **Model Info Drawer:** Left-edge sliding guide explaining the two-stage architecture, 15-class and 7-class schemas, and beginner-friendly accuracy metrics.
* **Corridor Map:** Interactive Leaflet map of monitored Indian rail corridors with floating health drawers.
* **Work Queue & Dispatch:** Search, filter by priority/severity tier, sort by risk/confidence/date, dispatch crews, export CSV, and print/save PDF inspection reports.

---

## Project Structure

```text
railsafe/
├── api/
│   └── main.py              # FastAPI backend (Stage 1 + Stage 2 inference + SQLite)
├── models/
│   ├── best_15class_imbalanced.pt
│   └── rail_7class_cls.pt
├── src/
│   └── App.jsx              # React frontend (Vite)
├── railsafe.db              # Auto-created SQLite database
├── package.json
└── README.md
```

---

## How to Run Locally

### Prerequisites
* **Python 3.10+** (tested with Python 3.12)
* **Node.js 18+** and **npm**
* Both YOLO model weight files placed inside the `models/` directory:
  * `models/best_15class_imbalanced.pt`
  * `models/rail_7class_cls.pt`

---

### Step 1: Clone the Repository & Switch Branch

```powershell
git clone <your-repo-url>
cd railsafe
git checkout railsafe-advanced
```

### Step 2: Set Up & Start the FastAPI Backend (Terminal 1)

```powershell
# 1. Create a Python virtual environment (recommended)
python -m venv .venv

# 2. Activate the virtual environment (Windows PowerShell)
.venv\Scripts\Activate.ps1
# (On macOS/Linux use: source .venv/bin/activate)

# 3. Install Python dependencies
pip install fastapi uvicorn pillow ultralytics python-multipart

# 4. Run the FastAPI server
uvicorn api.main:app --reload --port 8000
```

**Verify backend:** Open `http://127.0.0.1:8000/api/health` in your browser. You should see JSON confirming `"status": "ok"` and `"detailModel": "best_15class_imbalanced.pt + rail_7class_cls.pt"`.

### Step 3: Set Up & Start the React Frontend (Terminal 2)

Open a **second terminal** in the project root (or your frontend folder if `package.json` is inside a subfolder):

```powershell
# 1. Install Node packages
npm install

# 2. Start the Vite dev server
npm run dev
```

**Verify frontend:** Open the local URL shown in the terminal (usually `http://localhost:5173`). The top-right status chip should turn green and read **`AI Ready · 7 Classes`**.

### Step 4: Run Your First Inspection
1. Click **Live Scanner** in the top navigation bar.
2. Upload any JPG or PNG track image.
3. Keep the **Confidence Threshold** slider at **`35%`** (or lower it for tougher angles) and click **Run Defect Scan**.
4. Click any detected bounding-box card on the right to zoom into that defect on the image.

---

## Troubleshooting

* **`Backend Offline` chip in the UI:** Make sure Terminal 1 is still running `uvicorn api.main:app --reload --port 8000` with no errors, and confirm `API_BASE` in `src/App.jsx` points to `http://localhost:8000`.
* **Model file not found error:** Confirm both `.pt` files are placed in `models/` with the exact filenames `best_15class_imbalanced.pt` and `rail_7class_cls.pt`.
* **PowerShell script execution policy error when activating `.venv`:** Run `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser` once in PowerShell, then retry `.venv\Scripts\Activate.ps1`.
* **Port `8000` already in use:** Stop the old process or run `uvicorn api.main:app --reload --port 8001` and update `API_BASE` in `src/App.jsx`.

---

## API Endpoints

* `GET /api/health` — Returns active models and mapped Stage-2 class labels.
* `GET /api/work-orders` — Lists all saved work orders from SQLite.
* `POST /api/inspect` — Runs Stage 1 + Stage 2 inference on an uploaded image and logs the top defect as a new work order.
* `POST /api/dispatch/{order_id}` — Assigns a maintenance crew and field notes to a work order.