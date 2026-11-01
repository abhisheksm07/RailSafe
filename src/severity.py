from typing import Tuple, Dict

# Mapped to the 10 classes in the Multi-Class Rail Defects YOLOv8 dataset
CLASS_TO_COMPONENT_TYPE: Dict[str, str] = {
    "broken_rail": "Rail",
    "crack": "Rail",
    "defective_fastener": "Fastener",
    "fishplate": "Joint/Fishplate",
    "flaking": "Rail",
    "normal_rail": "Rail",
    "normal_sleeper": "Sleeper",
    "shelling": "Rail",
    "spalling": "Rail",
    "squat": "Rail",
}

BASE_SEVERITY_WEIGHTS: Dict[str, float] = {
    "normal_rail": 0.0,
    "normal_sleeper": 0.0,
    "fishplate": 0.5,
    "flaking": 1.4,
    "shelling": 2.0,
    "spalling": 2.4,
    "squat": 2.6,
    "defective_fastener": 3.0,
    "crack": 3.5,
    "broken_rail": 4.2,
}

REFERENCE_AREA_RATIOS: Dict[str, float] = {
    "fishplate": 0.05,
    "flaking": 0.04,
    "shelling": 0.04,
    "spalling": 0.04,
    "squat": 0.04,
    "defective_fastener": 0.03,
    "crack": 0.03,
    "broken_rail": 0.05,
}

def estimate_severity(detected_class: str, confidence: float, bbox_area_ratio: float) -> Tuple[float, str]:
    base = BASE_SEVERITY_WEIGHTS.get(detected_class, 2.0)
    if base == 0.0:
        return 0.0, f"Healthy baseline ({detected_class}); severity = 0.0."

    ref_area = REFERENCE_AREA_RATIOS.get(detected_class, 0.04)
    extent_ratio = min(bbox_area_ratio / max(ref_area, 1e-5), 2.0)
    extent_bonus = round(0.6 * extent_ratio, 2)

    conf_factor = 0.85 + 0.15 * float(confidence)
    raw_score = (base + extent_bonus) * conf_factor
    final_score = round(min(max(raw_score, 0.1), 5.0), 2)

    explanation = (
        f"Class={detected_class} (base={base:.1f}) + "
        f"ExtentBonus={extent_bonus:.2f} (area_ratio={bbox_area_ratio:.4f}) "
        f"x ConfFactor={conf_factor:.2f} (conf={confidence:.2f}) -> Score={final_score:.2f}/5.0"
    )
    return final_score, explanation
