"""Hoarding detector checks. Run from ai-service/:  python -m pytest tests"""

import joblib
import pytest

from app.config import ANOMALY_FILE, RED_SCORE
from app.models.anomaly_detector import HoardingDetector
from tests.helpers import holder_series


@pytest.fixture(scope="module")
def det():
    return HoardingDetector(joblib.load(ANOMALY_FILE)) if ANOMALY_FILE.exists() else HoardingDetector(None)


def score(det, kind, price=None):
    return det.score_holders([holder_series(kind)], price)[0]


def test_hoarder_is_red_with_reasons(det):
    r = score(det, "hoarder", price=18)
    assert r["score"] >= RED_SCORE
    text = " ".join(r["reasons"])
    assert "No stock sold" in text and "Kept buying" in text and "price up 18%" in text
    assert len(r["reasons_bn"]) == len(r["reasons"])


def test_normal_holder_is_low(det):
    assert score(det, "normal")["score"] < 0.5


def test_repairs_pause_is_not_red_and_says_check_first(det):
    r = score(det, "pause")
    assert r["score"] < RED_SCORE
    assert any("could be a pause" in x for x in r["reasons"])


def test_importer_selling_down_a_shipment_is_not_red(det):
    assert score(det, "importer")["score"] < RED_SCORE


def test_short_history_is_not_judged(det):
    r = det.score_holders([holder_series("hoarder", days=20)], None)[0]
    assert r["score"] == 0.0 and r["signals"] is None and "Not enough" in r["reasons"][0]


def test_results_keep_input_order(det):
    res = det.score_holders([holder_series("normal"), [], holder_series("hoarder")], None)
    assert len(res) == 3 and res[1]["score"] == 0.0 and res[2]["score"] > res[0]["score"]


def test_rules_still_work_without_model_file():
    r = HoardingDetector(None).score_holders([holder_series("hoarder")], 18)[0]
    assert r["score"] >= 0.8                      # 0.35 x 0.5 (unknown) + 0.65 x evidence 1.0
