from fastapi import FastAPI, File, UploadFile, Form
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO
import cv2
import numpy as np

app = FastAPI(title="RailSafe V2 API")

# Allow your Vite React dev server to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

model = YOLO("models/best.pt")

SEVERITY_BASE = {
    "broken_rail": 5.0,
    "crack": 4.0,
    "defective_fastener": 3.0,
    "surface_fatigue": 3.2,
    "fishplate": 2.0,
    "normal_rail": 0.0,
    "normal_sleeper": 0.0,
}

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "model": "yolo26m_1024_merged7",
        "classes": model.names,
    }

@app.post("/api/inspect")
async def inspect_image(
    file: UploadFile = File(...),
    segment: str = Form("JP-AII Km 114.6"),
    inspection_date: str = Form("2026-12-26"),
    conf: float = Form(0.40),
):
    data = await file.read()
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]

    results = model.predict(
        img,
        imgsz=1024,
        conf=conf,
        iou=0.45,
        verbose=False,
    )[0]

    detections = []
    for box in results.boxes:
        cls_id = int(box.cls[0])
        cls_name = model.names[cls_id]
        confidence = float(box.conf[0])
        xyxy = [round(float(v), 1) for v in box.xyxy[0]]
        x1, y1, x2, y2 = xyxy
        detections.append({
            "defectClass": cls_name,
            "confidence": round(confidence, 3),
            "bbox": xyxy,
            "coords": f"({((x1 + x2) / 2) / w:.3f}, {((y1 + y2) / 2) / h:.3f})",
            "severity": SEVERITY_BASE.get(cls_name, 1.0),
        })

    return {
        "segment": segment,
        "inspectionDate": inspection_date,
        "imageWidth": w,
        "imageHeight": h,
        "count": len(detections),
        "detections": detections,
    }