"""Configuration settings for the H9loop CI/CD Agent (H9loop TriForge)."""

from __future__ import annotations

import os
from pathlib import Path

# Gemini model configuration:
# Defaults to Gemini 3.6 Flash if available on the user's free tier, or falls back
# via GEMINI_MODEL environment override to any configurable free Flash model
# (e.g., gemini-2.5-flash).
MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

# Mandatory operational limits (do not hard-code elsewhere)
MAX_ATTEMPTS: int = 2
MAX_FILES: int = 5
MAX_ZIP_MB: int = 20

# Additional safety & validation limits referenced from config
MAX_ZIP_FILES: int = 300
MAX_MODEL_FILE_KB: int = 200
MAX_UNCOMPRESSED_MB: int = 100
MAX_FEATURE_CHARS: int = 500
TEST_TIMEOUT_SECONDS: int = 60

# Target local Git repository directory for `ci`, `ship`, and `release`
BASE_DIR: Path = Path(__file__).resolve().parent
REPO_DIR: Path = Path(os.getenv("REPO_DIR", str(BASE_DIR))).resolve()

WORK_ROOT: Path = BASE_DIR / "work"
OUTPUT_ROOT: Path = BASE_DIR / "output"
LAST_RUN_PATH: Path = OUTPUT_ROOT / "last_run.json"
REPORT_PATH: Path = OUTPUT_ROOT / "report.md"
