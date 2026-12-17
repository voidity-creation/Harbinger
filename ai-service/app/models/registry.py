"""
Loads the trained model files once, when the service starts.

If a file is missing or cannot be loaded (for example after a scikit-learn
version change), the service still starts and uses its fallback rules, and
/health shows which models are loaded. That way the backend never gets a crash,
just a less clever answer.
"""

from __future__ import annotations

import logging
from pathlib import Path

import joblib

from app.config import ANOMALY_FILE, FORECASTER_FILE, RADAR_FILE
from app.models.anomaly_detector import HoardingDetector
from app.models.forecaster import Forecaster
from app.models.news_classifier import NewsClassifier

log = logging.getLogger("ai-service")


def _load(path: Path) -> dict | None:
    if not path.exists():
        log.warning("Model file %s not found: using the fallback rules", path.name)
        return None
    try:
        return joblib.load(path)
    except Exception as exc:  # noqa: BLE001  (any load error -> fallback, never crash)
        log.error("Could not load %s (%s): using the fallback rules", path.name, exc)
        return None


class Registry:
    forecaster: Forecaster = Forecaster(None)
    detector: HoardingDetector = HoardingDetector(None)
    radar: NewsClassifier = NewsClassifier(None)

    @classmethod
    def load(cls) -> None:
        cls.forecaster = Forecaster(_load(FORECASTER_FILE))
        cls.detector = HoardingDetector(_load(ANOMALY_FILE))
        cls.radar = NewsClassifier(_load(RADAR_FILE))
        log.info("Forecaster: %s | Hoarding detector: %s | Shock radar: %s",
                 cls.forecaster.version, cls.detector.version, cls.radar.version)
