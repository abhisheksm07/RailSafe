import math
from typing import List, Dict, Any, Tuple
from src.severity import CLASS_TO_COMPONENT_TYPE

def match_or_register_component(
    segment_id: str,
    detected_class: str,
    x_center_norm: float,
    y_center_norm: float,
    existing_components: List[Dict[str, Any]],
    chainage_m: float = 0.0,
    max_distance_threshold: float = 0.12
) -> Tuple[str, str, bool]:
    comp_type = CLASS_TO_COMPONENT_TYPE.get(detected_class, "Rail")
    best_match_id = None
    best_dist = float("inf")

    for comp in existing_components:
        if comp["component_type"] != comp_type:
            continue
        dist = math.hypot(x_center_norm - comp["ref_x_norm"], y_center_norm - comp["ref_y_norm"])
        if dist < best_dist and dist <= max_distance_threshold:
            best_dist = dist
            best_match_id = comp["component_id"]

    if best_match_id is not None:
        return best_match_id, comp_type, False

    type_prefix = comp_type[0].upper()
    next_index = sum(1 for c in existing_components if c["component_type"] == comp_type) + 1
    new_comp_id = f"COMP-{segment_id}-{type_prefix}{next_index:02d}"
    return new_comp_id, comp_type, True
