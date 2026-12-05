"""
NeuroGuard — Stroke Risk Prediction GUI
Run:  python app.py   (opens http://127.0.0.1:5000 in your browser)
"""
import os
import sys
import threading
import warnings
import webbrowser

warnings.filterwarnings("ignore")

import joblib
import pandas as pd
from flask import Flask, jsonify, render_template, request, send_from_directory

# Inside the single-file .exe, bundled files are unpacked to sys._MEIPASS
BASE_DIR = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
MODEL_PATH = os.path.join(BASE_DIR, "stroke_prediction_model.pkl")

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)
model = joblib.load(MODEL_PATH)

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

# A "healthy reference" profile: each feature is swapped to this value
# to estimate how much it pushes the risk up or down for this patient.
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
            row[f] = int(v)
        else:
            row[f] = float(v)
    if not 0 <= row["age"] <= 120:
        raise ValueError("Age must be between 0 and 120")
    if not 40 <= row["avg_glucose_level"] <= 400:
        raise ValueError("Glucose must be between 40 and 400 mg/dL")
    if not 10 <= row["bmi"] <= 80:
        raise ValueError("BMI must be between 10 and 80")
    return row


def proba(rows):
    return model.predict_proba(pd.DataFrame(rows, columns=FEATURES))[:, 1]


# Team photos are served straight from the original files in the project folder
# (never re-encoded). The browser crops them: (left, top, size) is the square
# crop box in original pixels, (W, H) the original dimensions.
PHOTOS = {
    "hossam": ("Dr. Hossam El Din.jpeg", (148, 40, 560), (854, 853)),
    "maher": ("Eng. Maher AbdelAim.jpeg", (362, 140, 420), (1242, 1213)),
    "aya": ("Aya Hussain.jpeg", (70, 280, 700), (900, 1403)),
    "hoda": ("Hoda Abdelnaser.jpeg", (0, 0, 720), (720, 720)),
    "marwa": ("Marwa Waheed.jpeg", (60, 0, 600), (720, 718)),
    "reham": ("Reham Mansour.jpeg", (350, 0, 580), (1280, 960)),
    "youmna": ("Youmna Abdelmenam.jpeg", (0, 0, 720), (720, 720)),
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
    resp = send_from_directory(BASE_DIR, PHOTOS[key][0], max_age=0)
    resp.headers["Cache-Control"] = "no-cache"
    return resp


# Model metrics: a metrics.json next to the .exe (or next to app.py) wins over the
# bundled template, so numbers can be added without rebuilding.
@app.route("/metrics.json")
def metrics_file():
    outside = os.path.dirname(sys.executable) if getattr(sys, "frozen", False) else os.path.dirname(os.path.abspath(__file__))
    for folder in (outside, os.path.join(outside, "static"), os.path.join(BASE_DIR, "static")):
        if os.path.isfile(os.path.join(folder, "metrics.json")):
            resp = send_from_directory(folder, "metrics.json", max_age=0)
            resp.headers["Cache-Control"] = "no-cache"
            return resp
    return jsonify({}), 404


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/predict", methods=["POST"])
def predict():
    try:
        row = parse(request.get_json(force=True) or {})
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

    if p < 0.30:
        level = "low"
    elif p < 0.50:
        level = "moderate"
    else:
        level = "high"

    return jsonify(
        probability=round(p * 100, 1),
        prediction=int(model.predict(pd.DataFrame([row], columns=FEATURES))[0]),
        level=level,
        factors=factors,
    )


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
