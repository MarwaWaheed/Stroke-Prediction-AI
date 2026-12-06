# Stroke Prediction AI — NeuroGuard

An educational Flask web app for exploring stroke prediction with a lightweight, pure-Python Gradient Boosting model.

## What it includes
- Interactive patient examples and an adjustable classification threshold.
- Held-out metrics, ROC curve, threshold trade-off, majority-class baseline, descriptive age/gender checks, global feature importance, and a model card explaining evaluation limits.
- One-factor what-if comparisons. These are model comparisons, not causal or clinical explanations.

## Deploy on Render
This repository includes a Render Blueprint configuration. Connect this GitHub repository in Render and create a Blueprint; it is configured for the Free web-service plan and uses Gunicorn. Render will provide a public `onrender.com` URL after deployment.

## Deploy on Vercel
The repository keeps the lightweight JSON model and Flask-only dependencies for Vercel's Python function size limit. Do not replace it with the larger pickle/scikit-learn bundle.

## Run locally
```bash
pip install -r requirements.txt
python app.py
```

For coursework and demonstration only. Never enter real patient data. Predictions are not medical diagnoses or medical advice. Group checks are descriptive and may be unstable because positive cases are few.
