"""HTTP-level checks with FastAPI's test client (starts the app in memory)."""

import pytest
from fastapi.testclient import TestClient

from app import security
from app.main import app
from tests.helpers import holder_series, supply_history


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:          # "with" runs start-up, which loads the model files
        yield c


def as_json(rows):
    return [{**r, "date": r["date"].isoformat()} for r in rows]


def camel(rows):
    keys = {"stock_t": "stockT", "daily_demand_t": "dailyDemandT", "pipeline_t": "pipelineT", "outflow_t": "outflowT"}
    return [{keys.get(k, k): v for k, v in r.items()} for r in as_json(rows)]


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["ok"] is True
    assert set(r.json()["models"]) == {"forecaster", "hoardingDetector", "shockRadar"}


def test_forecast_contract(client):
    body = {"commodityId": "onion", "history": camel(supply_history(90)), "horizonDays": 30}
    r = client.post("/forecast", json=body)
    assert r.status_code == 200, r.text
    j = r.json()
    assert {"daysOfSupply", "gapDate", "mape", "modelVersion", "currentDaysOfSupply"} <= set(j)
    assert len(j["daysOfSupply"]) == 30 and {"date", "value", "lower", "upper"} == set(j["daysOfSupply"][0])


def test_forecast_shock_pct(client):
    hist = camel(supply_history(90, pipeline_t=50_000))
    normal = client.post("/forecast", json={"commodityId": "sugar", "history": hist}).json()
    shock = client.post("/forecast", json={"commodityId": "sugar", "history": hist, "scenario": "shock",
                                            "pipelineLostPct": 100}).json()
    assert shock["scenario"] == "shock"
    assert shock["currentDaysOfSupply"] == pytest.approx(normal["currentDaysOfSupply"] - 5, abs=0.01)


def test_forecast_rejects_bad_input(client):
    h = camel(supply_history(5))
    assert client.post("/forecast", json={"commodityId": "onion", "history": h + h[:1]}).status_code == 422
    assert client.post("/forecast", json={"commodityId": "onion", "history": h, "horizonDays": 999}).status_code == 422
    assert client.post("/forecast", json={"commodityId": "onion", "history": []}).status_code == 422


def test_anomaly_contract_sorted(client):
    body = {"commodityId": "onion", "priceChangePct": 18,
            "holders": [{"holderId": 1, "series": camel(holder_series("normal"))},
                        {"holderId": 2, "series": camel(holder_series("hoarder"))}]}
    r = client.post("/anomaly/score", json=body)
    assert r.status_code == 200, r.text
    j = r.json()
    assert [x["holderId"] for x in j] == [2, 1]
    assert j[0]["level"] == "red" and j[0]["reasons"] and j[0]["reasonsBn"]
    assert {"score", "level", "reasons", "reasonsBn", "signals"} <= set(j[0])


def test_api_key_when_configured(client, monkeypatch):
    monkeypatch.setattr(security, "API_KEY", "secret123")
    body = {"commodityId": "onion", "holders": []}
    assert client.post("/anomaly/score", json=body).status_code == 401
    assert client.post("/anomaly/score", json=body, headers={"X-AI-Key": "secret123"}).status_code == 200
    assert client.get("/health").status_code == 200          # health stays open for Render


def test_shock_also_counts_orders_that_stop(client):
    hist = camel(supply_history())
    body = {"commodityId": "sugar", "history": hist, "scenario": "shock", "pipelineLostT": 20000}
    usual = client.post("/forecast", json=body).json()["daysOfSupply"]
    worse = client.post("/forecast", json={**body, "newOrdersLostTPerDay": 5000}).json()["daysOfSupply"]
    # demand is 10,000 t/day, so 5,000 t/day of missing orders costs half a day of supply per day
    assert worse[0]["value"] == pytest.approx(usual[0]["value"] - 0.5, abs=0.02)
    assert worse[19]["value"] == pytest.approx(usual[19]["value"] - 10, abs=0.02)
    normal = client.post("/forecast", json={"commodityId": "sugar", "history": hist, "newOrdersLostTPerDay": 5000}).json()
    plain = client.post("/forecast", json={"commodityId": "sugar", "history": hist}).json()
    assert normal["daysOfSupply"] == plain["daysOfSupply"]      # ignored unless scenario is "shock"
