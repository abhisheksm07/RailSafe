import sqlite3
from pathlib import Path
from typing import List, Dict, Any, Optional
import pandas as pd

DB_DEFAULT_PATH = Path("data/railsafe_history.db")

class RailSafeDB:
    def __init__(self, db_path: Path = DB_DEFAULT_PATH):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._get_conn() as conn:
            conn.executescript(
                "CREATE TABLE IF NOT EXISTS track_segments ("
                "  segment_id TEXT PRIMARY KEY,"
                "  segment_name TEXT NOT NULL,"
                "  line_type TEXT NOT NULL DEFAULT 'Mainline',"
                "  criticality_weight REAL NOT NULL DEFAULT 1.0,"
                "  location_desc TEXT"
                ");"
                "CREATE TABLE IF NOT EXISTS components ("
                "  component_id TEXT PRIMARY KEY,"
                "  segment_id TEXT NOT NULL,"
                "  component_type TEXT NOT NULL,"
                "  chainage_m REAL NOT NULL DEFAULT 0.0,"
                "  ref_x_norm REAL NOT NULL,"
                "  ref_y_norm REAL NOT NULL,"
                "  created_date TEXT NOT NULL,"
                "  FOREIGN KEY (segment_id) REFERENCES track_segments(segment_id)"
                ");"
                "CREATE TABLE IF NOT EXISTS inspections ("
                "  inspection_id INTEGER PRIMARY KEY AUTOINCREMENT,"
                "  segment_id TEXT NOT NULL,"
                "  inspection_date TEXT NOT NULL,"
                "  image_path TEXT NOT NULL,"
                "  notes TEXT,"
                "  FOREIGN KEY (segment_id) REFERENCES track_segments(segment_id)"
                ");"
                "CREATE TABLE IF NOT EXISTS observations ("
                "  observation_id INTEGER PRIMARY KEY AUTOINCREMENT,"
                "  inspection_id INTEGER NOT NULL,"
                "  component_id TEXT NOT NULL,"
                "  inspection_date TEXT NOT NULL,"
                "  detected_class TEXT NOT NULL,"
                "  confidence REAL NOT NULL,"
                "  x1 INTEGER NOT NULL,"
                "  y1 INTEGER NOT NULL,"
                "  x2 INTEGER NOT NULL,"
                "  y2 INTEGER NOT NULL,"
                "  bbox_area_ratio REAL NOT NULL,"
                "  severity_score REAL NOT NULL,"
                "  rule_explanation TEXT NOT NULL,"
                "  FOREIGN KEY (inspection_id) REFERENCES inspections(inspection_id),"
                "  FOREIGN KEY (component_id) REFERENCES components(component_id)"
                ");"
                "CREATE INDEX IF NOT EXISTS idx_obs_component_date ON observations(component_id, inspection_date);"
                "CREATE INDEX IF NOT EXISTS idx_comp_segment ON components(segment_id);"
            )

    def clear_all_data(self) -> None:
        with self._get_conn() as conn:
            conn.executescript(
                "DELETE FROM observations; DELETE FROM inspections; DELETE FROM components; DELETE FROM track_segments;"
            )

    def upsert_segment(self, segment_id: str, segment_name: str, line_type: str = "Mainline",
                       criticality_weight: float = 1.0, location_desc: str = "") -> None:
        with self._get_conn() as conn:
            conn.execute(
                "INSERT INTO track_segments (segment_id, segment_name, line_type, criticality_weight, location_desc) "
                "VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(segment_id) DO UPDATE SET "
                "segment_name=excluded.segment_name, line_type=excluded.line_type, "
                "criticality_weight=excluded.criticality_weight, location_desc=excluded.location_desc",
                (segment_id, segment_name, line_type, criticality_weight, location_desc)
            )

    def register_component(self, component_id: str, segment_id: str, component_type: str,
                           chainage_m: float, ref_x_norm: float, ref_y_norm: float, created_date: str) -> None:
        with self._get_conn() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO components "
                "(component_id, segment_id, component_type, chainage_m, ref_x_norm, ref_y_norm, created_date) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (component_id, segment_id, component_type, chainage_m, ref_x_norm, ref_y_norm, created_date)
            )

    def create_inspection(self, segment_id: str, inspection_date: str, image_path: str, notes: str = "") -> int:
        with self._get_conn() as conn:
            cur = conn.execute(
                "INSERT INTO inspections (segment_id, inspection_date, image_path, notes) VALUES (?, ?, ?, ?)",
                (segment_id, inspection_date, image_path, notes)
            )
            return int(cur.lastrowid)

    def add_observation(self, obs: Dict[str, Any]) -> int:
        with self._get_conn() as conn:
            cur = conn.execute(
                "INSERT INTO observations ("
                "  inspection_id, component_id, inspection_date, detected_class, "
                "  confidence, x1, y1, x2, y2, bbox_area_ratio, severity_score, rule_explanation"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    obs["inspection_id"], obs["component_id"], obs["inspection_date"],
                    obs["detected_class"], obs["confidence"], obs["x1"], obs["y1"],
                    obs["x2"], obs["y2"], obs["bbox_area_ratio"], obs["severity_score"],
                    obs["rule_explanation"]
                )
            )
            return int(cur.lastrowid)

    def get_segment_components(self, segment_id: str) -> List[Dict[str, Any]]:
        with self._get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM components WHERE segment_id = ? ORDER BY component_id", (segment_id,)
            ).fetchall()
            return [dict(r) for r in rows]

    def get_all_observations_df(self, segment_id: Optional[str] = None) -> pd.DataFrame:
        query = (
            "SELECT o.observation_id, o.inspection_id, o.component_id, o.inspection_date, "
            "o.detected_class, o.confidence, o.x1, o.y1, o.x2, o.y2, "
            "o.bbox_area_ratio, o.severity_score, o.rule_explanation, "
            "c.segment_id, c.component_type, c.chainage_m, c.ref_x_norm, c.ref_y_norm, "
            "s.segment_name, s.line_type, s.criticality_weight, i.image_path "
            "FROM observations o "
            "JOIN components c ON o.component_id = c.component_id "
            "JOIN track_segments s ON c.segment_id = s.segment_id "
            "JOIN inspections i ON o.inspection_id = i.inspection_id"
        )
        params: tuple = ()
        if segment_id:
            query += " WHERE c.segment_id = ?"
            params = (segment_id,)
        query += " ORDER BY o.component_id, o.inspection_date ASC"
        with self._get_conn() as conn:
            return pd.read_sql_query(query, conn, params=params)
