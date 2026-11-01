import pandas as pd
from typing import Dict

COMPONENT_CRITICALITY: Dict[str, float] = {
    "Rail": 1.25,
    "Fastener": 1.10,
    "Joint/Fishplate": 1.15,
    "Sleeper": 1.00,
}

def compute_component_priorities(obs_df: pd.DataFrame) -> pd.DataFrame:
    if obs_df.empty:
        return pd.DataFrame()

    obs_df = obs_df.copy()
    obs_df["inspection_dt"] = pd.to_datetime(obs_df["inspection_date"])
    obs_df = obs_df.sort_values(["component_id", "inspection_dt"])

    records = []
    for comp_id, group in obs_df.groupby("component_id", sort=False):
        first = group.iloc[0]
        latest = group.iloc[-1]
        n_obs = len(group)
        n_defective = int((group["severity_score"] > 0.0).sum())

        s_first = float(first["severity_score"])
        s_curr = float(latest["severity_score"])
        s_prev = float(group.iloc[-2]["severity_score"]) if n_obs >= 2 else s_curr

        delta_prev = round(s_curr - s_prev, 2)
        delta_total = round(s_curr - s_first, 2)

        months_elapsed = max((latest["inspection_dt"] - first["inspection_dt"]).days / 30.44, 0.0)
        if n_obs >= 2 and months_elapsed > 0:
            det_rate_per_month = round(max(0.0, delta_total / max(months_elapsed, 0.5)), 3)
        else:
            det_rate_per_month = 0.0

        if s_curr == 0.0 and s_prev == 0.0:
            trend_status = "Healthy"
        elif s_curr == 0.0 and s_prev > 0.0:
            trend_status = "Resolved / Maintained"
        elif n_obs == 1 and s_curr > 0.0:
            trend_status = "New Defect (Single Obs)"
        elif s_prev == 0.0 and s_curr > 0.0:
            trend_status = "Newly Appeared Defect"
        elif det_rate_per_month >= 0.40 or delta_prev >= 1.2:
            trend_status = "Rapidly Deteriorating"
        elif delta_prev > 0.15 or delta_total > 0.25:
            trend_status = "Worsening"
        elif delta_prev < -0.15:
            trend_status = "Improving"
        else:
            trend_status = "Stable Defect"

        comp_type = str(latest["component_type"])
        comp_crit = COMPONENT_CRITICALITY.get(comp_type, 1.0)
        seg_crit = float(latest.get("criticality_weight", 1.0))

        if s_curr == 0.0:
            risk_score = 0.0
        else:
            base_points = 10.0 * s_curr
            velocity_points = 18.0 * min(det_rate_per_month, 2.0)
            jump_points = 6.0 * max(0.0, delta_prev)
            persistence_points = 2.5 * min(n_defective, 5)
            raw_risk = (base_points + velocity_points + jump_points + persistence_points) * comp_crit * seg_crit
            risk_score = round(min(max(raw_risk, 1.0), 100.0), 1)

        if risk_score >= 70.0:
            priority_band = "P1 - Critical (Immediate Field Inspection)"
        elif risk_score >= 45.0:
            priority_band = "P2 - High (Schedule Maintenance Next Window)"
        elif risk_score >= 20.0:
            priority_band = "P3 - Medium (Increase Monitoring Frequency)"
        elif risk_score > 0.0:
            priority_band = "P4 - Low (Routine Observation)"
        else:
            priority_band = "P5 - Healthy (No Action Required)"

        records.append({
            "component_id": comp_id,
            "segment_id": latest["segment_id"],
            "segment_name": latest["segment_name"],
            "component_type": comp_type,
            "chainage_m": latest["chainage_m"],
            "latest_class": latest["detected_class"],
            "inspections_count": n_obs,
            "first_date": first["inspection_date"],
            "latest_date": latest["inspection_date"],
            "initial_severity": s_first,
            "previous_severity": s_prev,
            "current_severity": s_curr,
            "delta_since_prev": delta_prev,
            "deterioration_rate_mo": det_rate_per_month,
            "trend_status": trend_status,
            "risk_score": risk_score,
            "priority_band": priority_band,
            "latest_explanation": latest["rule_explanation"],
        })

    result_df = pd.DataFrame(records)
    return result_df.sort_values(by=["risk_score", "current_severity"], ascending=[False, False]).reset_index(drop=True)
