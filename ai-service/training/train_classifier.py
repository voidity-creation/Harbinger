"""
Train the shock radar's headline classifier.

    python -m training.train_classifier          (from the ai-service/ folder, about 10 seconds, no database needed)

Reads   training/headlines_labeled.csv      example headlines written by the team (English + Bangla)
        training/headlines_real_test.csv    real newspaper headlines, used ONLY for testing
        training/headlines_hard_test.csv    deliberately tricky wording, used ONLY for testing
Writes  artifacts/news_classifier.joblib + news_classifier_metrics.json

Before training, commodity and country names are masked (see news_classifier.mask), and
headlines that become identical are always kept in the same fold. Otherwise
"India bans onion exports" / "Brazil bans sugar exports" would leak between train and test.
"""

from __future__ import annotations

import csv
import json
from collections import Counter

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import FeatureUnion, Pipeline

from app.config import ARTIFACTS_DIR, BASE_DIR, RADAR_FILE
from app.models.news_classifier import LABELS, NewsClassifier, mask

VERSION = "radar-tfidf-lr-1"
SEED = 2026
AUTO_CONFIDENCE = 0.5      # same as RADAR_MIN_CONFIDENCE in the backend


def read(name: str) -> list[dict]:
    with open(BASE_DIR / "training" / name, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def make_pipeline() -> Pipeline:
    return Pipeline([
        ("tfidf", FeatureUnion([
            # token_pattern: split on spaces only. scikit-learn's default breaks Bangla words at every vowel sign.
            ("words", TfidfVectorizer(token_pattern=r"\S+", ngram_range=(1, 2), sublinear_tf=True)),
            ("pieces", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True)),
        ])),
        ("lr", LogisticRegression(C=10.0, class_weight="balanced", max_iter=2000, random_state=SEED)),
    ])


def scores(truth: list[str], pred: list[str]) -> dict:
    hit = sum(t == p for t, p in zip(truth, pred))
    return {"n": len(truth), "accuracy": round(hit / len(truth), 3),
            "macro_f1": round(float(f1_score(truth, pred, labels=sorted(set(truth)), average="macro", zero_division=0)), 3),
            "false_alarms": sum(t == "none" and p != "none" for t, p in zip(truth, pred)),
            "missed_events": sum(t != "none" and p == "none" for t, p in zip(truth, pred))}


def main() -> None:
    rows = read("headlines_labeled.csv")
    real = read("headlines_real_test.csv")
    overlap = {r["headline"].lower() for r in rows} & {r["headline"].lower() for r in real}
    assert not overlap, f"test headlines found in the training file: {overlap}"
    bad = {r["label"] for r in rows + real} - set(LABELS)
    assert not bad, f"unknown labels: {bad}"

    X = [mask(r["headline"]) for r in rows]
    y = [r["label"] for r in rows]
    print(f"{len(rows)} training headlines: {dict(Counter(y))}, languages {dict(Counter(r['lang'] for r in rows))}")

    # cross-validation on the team's own headlines
    cv = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    out = {"model_only": [None] * len(y), "rules_only": [None] * len(y), "combined": [None] * len(y)}
    rules = NewsClassifier(None)
    for tr, te in cv.split(X, y, groups=X):
        clf = NewsClassifier({"pipeline": make_pipeline().fit([X[i] for i in tr], [y[i] for i in tr]), "version": "cv"})
        for i in te:
            p = clf.model_probs(X[i])
            out["model_only"][i] = max(p, key=p.get)
            out["rules_only"][i] = rules.classify(rows[i]["headline"])["event_type"]
            out["combined"][i] = clf.classify(rows[i]["headline"])["event_type"]
    metrics = {"cross_validation": {k: scores(y, v) for k, v in out.items()}}
    print("\n5-fold cross-validation (team's headlines):")
    for k, v in metrics["cross_validation"].items():
        print(f"  {k:11s} {v}")
    print(classification_report(y, out["combined"], labels=LABELS, zero_division=0))
    print("confusion (rows = truth):", LABELS)
    print(confusion_matrix(y, out["combined"], labels=LABELS))

    # final model on all training headlines, then the real headlines
    final = NewsClassifier({"pipeline": make_pipeline().fit(X, y), "version": VERSION})
    truth = [r["label"] for r in real]
    res = [final.classify(r["headline"]) for r in real]
    probs = [final.model_probs(mask(r["headline"])) for r in real]
    metrics["real_headlines"] = {
        "model_only": scores(truth, [max(p, key=p.get) for p in probs]),
        "rules_only": scores(truth, [rules.classify(r["headline"])["event_type"] for r in real]),
        "combined": scores(truth, [r["event_type"] for r in res]),
        "commodity_correct": sum((a["commodity_id"] or "") == b["commodity_id"] for a, b in zip(res, real)),
        "country_correct": sum((a["country"] or "") == b["country"] for a, b in zip(res, real)),
    }
    print("\nReal newspaper headlines (never trained on):")
    for k, v in metrics["real_headlines"].items():
        print(f"  {k:18s} {v}")
    for a, b in zip(res, real):
        if a["event_type"] != b["label"] or (a["country"] or "") != b["country"] or (a["commodity_id"] or "") != b["commodity_id"]:
            print(f"  WRONG: {b['headline']!r}\n     got {a['event_type']}/{a['commodity_id']}/{a['country']} ({a['confidence']})"
                  f"  want {b['label']}/{b['commodity_id']}/{b['country']}")
    conf = [r["confidence"] for r, t in zip(res, truth) if t != "none" and r["event_type"] == t]
    print(f"  confidence of correct events: min {min(conf):.2f}, median {np.median(conf):.2f}")

    hard = read("headlines_hard_test.csv")
    res = [final.classify(r["headline"]) for r in hard]
    sure = [(a, b) for a, b in zip(res, hard) if a["confidence"] >= AUTO_CONFIDENCE]
    metrics["hard_headlines"] = {
        "combined": scores([r["label"] for r in hard], [r["event_type"] for r in res]),
        "confident_only": scores([b["label"] for _, b in sure], [a["event_type"] for a, _ in sure]),
    }
    print("\nDeliberately tricky headlines (never trained on or tuned for):")
    for k, v in metrics["hard_headlines"].items():
        print(f"  {k:18s} {v}")
    print(f"  (confident = {AUTO_CONFIDENCE} or more. Below that the backend asks a person to check.)")

    ARTIFACTS_DIR.mkdir(exist_ok=True)
    joblib.dump({"pipeline": final._pipe, "version": VERSION}, RADAR_FILE, compress=3)
    (ARTIFACTS_DIR / "news_classifier_metrics.json").write_text(
        json.dumps({"version": VERSION, "training_headlines": len(rows), **metrics}, indent=2), encoding="utf-8")
    print(f"\nSaved {RADAR_FILE.name} ({RADAR_FILE.stat().st_size // 1024} KB) and news_classifier_metrics.json")


if __name__ == "__main__":
    main()
