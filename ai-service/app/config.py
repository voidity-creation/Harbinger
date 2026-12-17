"""
AI service settings.

Everything that is a tunable number for the API lives here, so it is easy to
find and explain. Model-internal numbers live next to each model.
"""

from __future__ import annotations

import os
from pathlib import Path

SERVICE_NAME = "BazaarPulse AI service"
SERVICE_VERSION = "1.1.0"

# ai-service/ folder and the folder with the trained model files
BASE_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = Path(os.environ.get("MODEL_DIR", BASE_DIR / "artifacts"))
FORECASTER_FILE = ARTIFACTS_DIR / "forecaster.joblib"
ANOMALY_FILE = ARTIFACTS_DIR / "anomaly.joblib"
RADAR_FILE = ARTIFACTS_DIR / "news_classifier.joblib"

# Forecast defaults (the backend can override them per request)
DEFAULT_HORIZON_DAYS = 60
MAX_HORIZON_DAYS = 180              # matches forecasts.horizon_days CHECK in the database
DEFAULT_GAP_THRESHOLD_DAYS = 30.0   # "supply gap" = days of supply below this

# Hoarding alert levels (the backend creates a red alert when score > RED)
RED_SCORE = 0.80
AMBER_SCORE = 0.60

# Optional shared secret. If AI_SERVICE_KEY is set (e.g. on Render), every request
# except /health must send the header  X-AI-Key: <same value>.  Empty = no check.
API_KEY = os.environ.get("AI_SERVICE_KEY", "").strip()
