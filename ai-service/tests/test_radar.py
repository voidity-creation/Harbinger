"""Shock radar: classifier + POST /radar/classify."""

import csv

import joblib
import pytest
from fastapi.testclient import TestClient

from app.config import BASE_DIR, RADAR_FILE
from app.main import app
from app.models.news_classifier import NewsClassifier, mask


@pytest.fixture(scope="module")
def radar():
    return NewsClassifier(joblib.load(RADAR_FILE))


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.mark.parametrize("headline,event,commodity,country", [
    ("India bans onion exports with immediate effect", "export_ban", "onion", "India"),
    ("Brazil halts raw sugar exports", "export_ban", "sugar", "Brazil"),
    ("ভারত পেঁয়াজ রপ্তানি নিষিদ্ধ করেছে", "export_ban", "onion", "India"),
    ("ইন্দোনেশিয়া পাম তেল রপ্তানি বন্ধ করেছে", "export_ban", "oil", "Indonesia"),
    ("Supplier country restricts raw sugar exports with immediate effect", "export_restriction", "sugar", None),
    ("India raises minimum export price on onion", "export_restriction", "onion", "India"),
    ("Regulatory duty on raw sugar imports raised", "duty_hike", "sugar", None),
    ("পেঁয়াজ রপ্তানিতে ৪০ শতাংশ শুল্ক আরোপ করেছে ভারত", "duty_hike", "onion", "India"),
])
def test_shock_headlines(radar, headline, event, commodity, country):
    r = radar.classify(headline)
    assert (r["event_type"], r["commodity_id"], r["country"]) == (event, commodity, country)
    assert r["confidence"] >= 0.5


@pytest.mark.parametrize("headline", [
    "India lifts ban on onion exports",
    "India has no plans to ban sugar exports",
    "Report of sugar export ban is false, says ministry",
    "পেঁয়াজ রপ্তানির নিষেধাজ্ঞা তুলে নিয়েছে ভারত",
    "পেঁয়াজ রপ্তানি বন্ধের খবর গুজব",
    "Winter vegetables arrive in Dhaka kitchen markets",
    "Government bans plastic bags",
    "চট্টগ্রাম বন্দরে কনটেইনার জট কমেছে",
])
def test_no_false_alarm(radar, headline):
    assert radar.classify(headline)["event_type"] == "none"


def test_refusing_to_lift_a_ban_is_still_a_ban(radar):
    assert radar.classify("India refuses to lift onion export ban")["event_type"] == "export_ban"


def test_country_is_the_one_acting_not_the_victim(radar):
    assert radar.classify("Onion prices spike in Bangladesh after India bans exports")["country"] == "India"
    assert radar.classify("Onion export ban hurts Bangladesh importers")["country"] is None


def test_crude_oil_is_not_edible_oil(radar):
    assert radar.classify("Crude oil prices climb after OPEC meeting")["commodity_id"] is None


def test_bangla_lookalike_words_are_not_products(radar):
    # আদালত = court (not আদা, ginger); চালু = started (not চাল, rice); শুল্ক আদায় = duty collection
    for h in ("আদালত চালু হয়েছে আজ", "শুল্ক আদায় বেড়েছে"):
        assert radar.classify(h)["commodity_id"] is None


def test_both_unicode_spellings_of_bangla_work(radar):
    a, b = "ভারত পেঁয়াজ রপ্তানি নিষিদ্ধ করেছে", "ভারত পেঁ\u09df\u09beজ রপ্তানি নিষিদ্ধ করেছে"
    assert radar.classify(a)["commodity_id"] == radar.classify(b)["commodity_id"] == "onion"


def test_several_commodities(radar):
    assert radar.classify("India bans onion and sugar exports")["commodity_ids"] == ["onion", "sugar"]


def test_new_commodity_from_the_database_needs_no_retraining(radar):
    h = "India bans turmeric exports with immediate effect"
    assert radar.classify(h)["commodity_id"] is None
    r = radar.classify(h, {"turmeric": ["Turmeric", "হলুদ"]})
    assert (r["commodity_id"], r["event_type"]) == ("turmeric", "export_ban")


def test_mask_hides_names(radar):
    assert mask("India bans onion exports") == mask("Brazil bans sugar exports") == "COUNTRY bans COMMODITY exports"


def test_real_newspaper_headlines(radar):
    with open(BASE_DIR / "training" / "headlines_real_test.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    good = sum(radar.classify(r["headline"])["event_type"] == r["label"] for r in rows)
    assert good / len(rows) >= 0.9


def test_works_without_the_model_file():
    r = NewsClassifier(None).classify("India bans onion exports")
    assert r["used_fallback"] and r["event_type"] == "export_ban"


def test_endpoint(client):
    r = client.post("/radar/classify", json={"headline": "Brazil halts raw sugar exports",
                                             "commodities": [{"id": "sugar", "names": ["Sugar", "চিনি"]}]})
    assert r.status_code == 200
    body = r.json()
    assert (body["eventType"], body["commodityId"], body["country"]) == ("export_ban", "sugar", "Brazil")
    assert body["usedFallback"] is False
    assert client.get("/health").json()["models"]["shockRadar"]["loaded"] is True


@pytest.mark.parametrize("bad", [{}, {"headline": ""}, {"headline": "abc"}, {"headline": "x" * 401}])
def test_endpoint_rejects_bad_input(client, bad):
    assert client.post("/radar/classify", json=bad).status_code == 422


@pytest.mark.parametrize("odd", ["!!!!! ????? .....", "(((((((((( [a-z]+ \\\\", "🧅🧅🧅🧅🧅🧅", "a " * 200, "রররররররররররর"])
def test_odd_text_does_not_crash(client, odd):
    r = client.post("/radar/classify", json={"headline": odd})
    assert r.status_code == 200 and r.json()["eventType"] == "none"
