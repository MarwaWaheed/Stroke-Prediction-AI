"""
NeuroGuard — Stroke Risk Prediction GUI
Run:  python app.py   (opens http://127.0.0.1:5000 in your browser)
"""
import os
import base64
import json
import math
import threading
import webbrowser


from flask import Flask, Response, jsonify, render_template, request, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "stroke_prediction_model.json")

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)
with open(MODEL_PATH, encoding="utf-8") as model_file:
    model = json.load(model_file)
with open(os.path.join(BASE_DIR, "static", "team_photos.json"), encoding="utf-8") as photos_file:
    PHOTO_DATA = json.load(photos_file)

FEATURES = [
    "gender", "age", "hypertension", "heart_disease", "ever_married",
    "work_type", "Residence_type", "avg_glucose_level", "bmi", "smoking_status",
]

CHOICES = {
    "gender": ["Male", "Female", "Other"],
    "ever_married": ["Yes", "No"],
    "work_type": ["Private", "Self-employed", "Govt_job", "children", "Never_worked"],
    "Residence_type": ["Urban", "Rural"],
    "smoking_status": ["never smoked", "formerly smoked", "smokes", "Unknown"],
}

# Illustrative reference values for one-factor comparisons. These are not
# clinical targets, healthy-profile recommendations, or causal explanations.
REFERENCE = {
    "hypertension": 0,
    "heart_disease": 0,
    "avg_glucose_level": 90.0,
    "bmi": 23.0,
    "smoking_status": "never smoked",
    "age": 35.0,
}

LABELS = {
    "age": "Age",
    "hypertension": "Hypertension",
    "heart_disease": "Heart disease",
    "avg_glucose_level": "Glucose level",
    "bmi": "BMI",
    "smoking_status": "Smoking",
}


def parse(payload):
    row = {}
    for f in FEATURES:
        if f not in payload or payload[f] in ("", None):
            raise ValueError(f"Missing value: {f}")
        v = payload[f]
        if f in CHOICES:
            if v not in CHOICES[f]:
                raise ValueError(f"Invalid value for {f}: {v}")
            row[f] = v
        elif f in ("hypertension", "heart_disease"):
            try:
                binary = int(v)
            except (ValueError, TypeError):
                raise ValueError(f"{f} must be 0 or 1")
            if binary not in (0, 1):
                raise ValueError(f"{f} must be 0 or 1")
            row[f] = binary
        else:
            try:
                number = float(v)
            except (ValueError, TypeError):
                raise ValueError(f"{f} must be numeric")
            if not math.isfinite(number):
                raise ValueError(f"{f} must be a finite number")
            row[f] = number
    if not 0 <= row["age"] <= 120:
        raise ValueError("Age must be between 0 and 120")
    if not 40 <= row["avg_glucose_level"] <= 400:
        raise ValueError("Glucose must be between 40 and 400 mg/dL")
    if not 10 <= row["bmi"] <= 80:
        raise ValueError("BMI must be between 10 and 80")
    return row


def proba(rows):
    numeric = model["numeric"]
    categories = model["categories"]
    probabilities = []
    for row in rows:
        values = []
        for name in numeric["names"]:
            value = row[name]
            value = (value - numeric["means"][name]) / numeric["scales"][name]
            values.append(value)
        for name in model["categorical_names"]:
            value = row[name]
            options = categories[name]
            values.extend(1.0 if value == option else 0.0 for option in options)

        raw_score = model["initial_score"]
        for tree in model["trees"]:
            node = 0
            while tree[node]["left"] != -1:
                branch = tree[node]
                node = branch["left"] if values[branch["feature"]] <= branch["threshold"] else branch["right"]
            raw_score += model["learning_rate"] * tree[node]["value"]
        if raw_score >= 0:
            probability = 1.0 / (1.0 + math.exp(-raw_score))
        else:
            exp_score = math.exp(raw_score)
            probability = exp_score / (1.0 + exp_score)
        probabilities.append(probability)
    return probabilities


# Team portraits are served from the optimized copies in static/team. The browser
# crops them: (left, top, size) is the square crop box in original pixels, (W, H)
# the original dimensions.
PHOTOS = {
    "hossam": ("hossam.jpg", (0, 0, 560), (560, 560)),
    "maher": ("maher.jpg", (0, 0, 420), (420, 420)),
    "aya": ("aya.jpg", (0, 0, 700), (700, 700)),
    "hoda": ("hoda.jpg", (0, 0, 720), (720, 720)),
    "marwa": ("marwa.jpg", (0, 0, 600), (600, 600)),
    "reham": ("reham.jpg", (0, 0, 580), (580, 580)),
    "youmna": ("youmna.jpg", (0, 0, 720), (720, 720)),
}


@app.context_processor
def photo_helpers():
    def photo_style(key):
        _, (left, top, size), (w, _h) = PHOTOS[key]
        return f"--w:{w / size:.4f};--l:{left / size:.4f};--t:{top / size:.4f}"
    return {"photo_style": photo_style}


@app.route("/photos/<key>")
def photo(key):
    if key not in PHOTOS:
        return "Not found", 404
    response = Response(base64.b64decode(PHOTO_DATA[key]), mimetype="image/jpeg")
    response.headers["Cache-Control"] = "public, max-age=86400"
    return response


# Evaluation metrics written by train_model.py.
@app.route("/metrics.json")
def metrics_file():
    folder = os.path.join(BASE_DIR, "static")
    if os.path.isfile(os.path.join(folder, "metrics.json")):
        resp = send_from_directory(folder, "metrics.json", max_age=0)
        resp.headers["Cache-Control"] = "no-cache"
        return resp
    return jsonify({}), 404


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/report")
def report():
    return render_template("report.html")


@app.route("/api/predict", methods=["POST"])
def predict():
    try:
        payload = request.get_json(force=True, silent=True)
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object")
        row = parse(payload)
        threshold = float(payload.get("threshold", 0.60))
        if not 0.05 <= threshold <= 0.95:
            raise ValueError("Threshold must be between 0.05 and 0.95")
    except (ValueError, TypeError) as e:
        return jsonify(error=str(e)), 400

    # Base prediction + one "what if this factor were healthy" variant per factor
    variants, keys = [row], []
    for k, ref in REFERENCE.items():
        if row[k] != ref:
            alt = dict(row)
            alt[k] = ref
            variants.append(alt)
            keys.append(k)
    probs = proba(variants)
    p = float(probs[0])

    factors = [
        {"key": k, "label": LABELS[k], "impact": round((p - float(probs[i + 1])) * 100, 1)}
        for i, k in enumerate(keys)
    ]
    factors = sorted(
        [f for f in factors if abs(f["impact"]) >= 0.5],
        key=lambda f: -abs(f["impact"]),
    )

    level = score_level(p, threshold)

    return jsonify(
        probability=round(p * 100, 1),
        prediction=int(p >= threshold),
        threshold=round(threshold, 2),
        level=level,
        factors=factors,
    )


def score_level(score, threshold):
    """Display band tied to the decision threshold, so "high" always means flagged.

    The score comes from a model trained on oversampled data, so it is not a
    calibrated probability; the band only describes where it sits relative to
    the chosen threshold.
    """
    if score >= threshold:
        return "high"
    if score >= threshold / 2:
        return "moderate"
    return "low"


def free_port(preferred=5000):
    import socket
    for port in (preferred, 0):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue


if __name__ == "__main__":
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    if not os.environ.get("NEUROGUARD_NO_BROWSER"):
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    print(f"\n  NeuroGuard is running at {url}\n  Press CTRL+C to stop.\n")
    app.run(host="127.0.0.1", port=port, debug=False)
