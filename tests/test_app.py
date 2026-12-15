import json

import pytest

import app as neuroguard

EXAMPLE = {
    "gender": "Female", "age": 74, "hypertension": 1, "heart_disease": 1,
    "ever_married": "Yes", "work_type": "Private", "Residence_type": "Urban",
    "avg_glucose_level": 228.7, "bmi": 33.6, "smoking_status": "formerly smoked",
}


@pytest.fixture
def client():
    neuroguard.app.config["TESTING"] = True
    return neuroguard.app.test_client()


@pytest.mark.parametrize("score,threshold,level", [
    (0.10, 0.60, "low"), (0.30, 0.60, "moderate"), (0.55, 0.60, "moderate"),
    (0.60, 0.60, "high"), (0.45, 0.40, "high"), (0.19, 0.40, "low"),
])
def test_level_follows_threshold(score, threshold, level):
    assert neuroguard.score_level(score, threshold) == level


@pytest.mark.parametrize("threshold", [0.1, 0.3, 0.5, 0.6, 0.9])
def test_high_level_matches_positive_decision(client, threshold):
    res = client.post("/api/predict", json={**EXAMPLE, "threshold": threshold}).get_json()
    assert (res["level"] == "high") == (res["prediction"] == 1)


def test_predict_returns_score_in_range(client):
    res = client.post("/api/predict", json=EXAMPLE)
    assert res.status_code == 200
    body = res.get_json()
    assert 0 <= body["probability"] <= 100
    assert body["threshold"] == 0.6


@pytest.mark.parametrize("body", ["[1, 2]", "42", "not json", "null"])
def test_non_object_body_is_rejected(client, body):
    res = client.post("/api/predict", data=body, content_type="application/json")
    assert res.status_code == 400


def test_missing_field_is_rejected(client):
    payload = {k: v for k, v in EXAMPLE.items() if k != "bmi"}
    assert client.post("/api/predict", json=payload).status_code == 400


def test_model_matches_training_summary():
    model = json.load(open(neuroguard.MODEL_PATH, encoding="utf-8"))
    summary = json.load(open(neuroguard.os.path.join(neuroguard.BASE_DIR, "training_summary.json"), encoding="utf-8"))
    assert len(model["trees"]) == summary["parameters"]["classifier__n_estimators"]
    assert model["learning_rate"] == pytest.approx(summary["parameters"]["classifier__learning_rate"])


def test_report_page_renders(client):
    res = client.get("/report")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "NeuroGuard, from idea to result" in html
    assert html.count('class="qa"') >= 40
    assert 'href="/report"' in client.get("/").get_data(as_text=True)
