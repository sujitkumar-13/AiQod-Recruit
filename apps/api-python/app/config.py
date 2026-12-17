from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

_ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(_ENV_FILE)


@dataclass(frozen=True)
class AppSettings:
    port: int
    env: str
    store_driver: str
    data_file_path: Path
    mongodb_uri: str
    mongodb_db_name: str
    angular_dist_dir: Path


def load_settings() -> AppSettings:
    base_dir = Path(__file__).resolve().parents[1]
    return AppSettings(
        port=int(os.getenv("PORT", "8000")),
        env=os.getenv("NODE_ENV", os.getenv("APP_ENV", "development")),
        store_driver="mongo" if os.getenv("STORE_DRIVER") == "mongo" else "json",
        data_file_path=Path(
            os.getenv("ATS_DATA_FILE", str(base_dir / ".data" / "ats-store.json"))
        ),
        mongodb_uri=os.getenv("MONGODB_URI", "").strip(),
        mongodb_db_name=os.getenv("MONGODB_DB_NAME", "yourats").strip() or "yourats",
        angular_dist_dir=Path(
            os.getenv(
                "ANGULAR_DIST_DIR",
                str(base_dir.parent / "web-angular" / "dist" / "web-angular" / "browser"),
            )
        ),
    )
