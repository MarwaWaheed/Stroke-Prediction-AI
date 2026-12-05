"""Export the trained sklearn pipeline to a small, dependency-free JSON model."""
import json
from pathlib import Path

import joblib


ROOT = Path(__file__).resolve().parent
pipeline = joblib.load(ROOT / "stroke_prediction_model.pkl")
preprocessor = pipeline.named_steps["preprocessor"]
classifier = pipeline.named_steps["classifier"]
numeric_transform = preprocessor.named_transformers_["num"]
categorical_transform = preprocessor.named_transformers_["cat"]
numeric_names = list(preprocessor.transformers_[0][2])
categorical_names = list(preprocessor.transformers_[1][2])
scaler = numeric_transform.named_steps["scaler"]
encoder = categorical_transform.named_steps["encoder"]

trees = []
for estimator in classifier.estimators_[:, 0]:
    source = estimator.tree_
    trees.append([
        {
            "left": int(source.children_left[i]),
            "right": int(source.children_right[i]),
            "feature": int(source.feature[i]),
            "threshold": float(source.threshold[i]),
            "value": float(source.value[i, 0, 0]),
        }
        for i in range(source.node_count)
    ])

prior = classifier.init_.class_prior_
data = {
    "numeric": {
        "names": numeric_names,
        "means": {name: float(scaler.mean_[i]) for i, name in enumerate(numeric_names)},
        "scales": {name: float(scaler.scale_[i]) for i, name in enumerate(numeric_names)},
    },
    "categorical_names": categorical_names,
    "categories": {
        name: [str(value) for value in values]
        for name, values in zip(categorical_names, encoder.categories_)
    },
    "initial_score": float(__import__("math").log(prior[1] / prior[0])),
    "learning_rate": float(classifier.learning_rate),
    "trees": trees,
}
(ROOT / "stroke_prediction_model.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
print(f"Exported portable model ({(ROOT / 'stroke_prediction_model.json').stat().st_size:,} bytes)")
