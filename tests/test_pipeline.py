import pandas as pd
from src.severity import estimate_severity
from src.analytics import compute_component_priorities

def test_worsening_component_outranks_stable_component():
    # Both components end at the exact same current severity (crack), but R01 worsened from 0.0 while R02 was static
    sev_healthy, exp_h = estimate_severity("normal_rail", 0.95, 0.02)
    sev_crack, exp_c = estimate_severity("crack", 0.92, 0.03)

    rows = [
        # Worsening component COMP-WORSENING
        {"component_id": "COMP-WORSENING", "segment_id": "SEG-01", "segment_name": "Mainline",
         "component_type": "Rail", "chainage_m": 100.0, "criticality_weight": 1.0,
         "inspection_date": "2026-01-15", "detected_class": "normal_rail", "confidence": 0.95,
         "bbox_area_ratio": 0.02, "severity_score": sev_healthy, "rule_explanation": exp_h},
        {"component_id": "COMP-WORSENING", "segment_id": "SEG-01", "segment_name": "Mainline",
         "component_type": "Rail", "chainage_m": 100.0, "criticality_weight": 1.0,
         "inspection_date": "2026-07-15", "detected_class": "crack", "confidence": 0.92,
         "bbox_area_ratio": 0.03, "severity_score": sev_crack, "rule_explanation": exp_c},

        # Stable component COMP-STABLE (already had the same crack in Jan and Jul)
        {"component_id": "COMP-STABLE", "segment_id": "SEG-01", "segment_name": "Mainline",
         "component_type": "Rail", "chainage_m": 200.0, "criticality_weight": 1.0,
         "inspection_date": "2026-01-15", "detected_class": "crack", "confidence": 0.92,
         "bbox_area_ratio": 0.03, "severity_score": sev_crack, "rule_explanation": exp_c},
        {"component_id": "COMP-STABLE", "segment_id": "SEG-01", "segment_name": "Mainline",
         "component_type": "Rail", "chainage_m": 200.0, "criticality_weight": 1.0,
         "inspection_date": "2026-07-15", "detected_class": "crack", "confidence": 0.92,
         "bbox_area_ratio": 0.03, "severity_score": sev_crack, "rule_explanation": exp_c},
    ]
    df = pd.DataFrame(rows)
    ranked = compute_component_priorities(df)
    assert ranked.iloc[0]["component_id"] == "COMP-WORSENING"
    assert ranked.iloc[0]["risk_score"] > ranked.iloc[1]["risk_score"]
