# NeuroGuard — Stroke Risk Prediction with Machine Learning

🌐 **Live website: [stroke-prediction-ai.vercel.app](https://stroke-prediction-ai.vercel.app/)**

An educational Flask app demonstrating an imbalanced classification workflow for stroke prediction.

## What it includes

- Interactive example inputs and a tunable model-score threshold.
- Out-of-fold metrics from nested stratified 5-fold cross-validation; settings are selected inside each outer training fold using 3-fold average-precision search.
- ROC and Precision–Recall curves, with Average Precision compared to the positive-class prevalence baseline.
- Threshold trade-offs, a majority-class baseline, descriptive subgroup checks, grouped feature importance, and a model card.
- One-factor what-if comparisons, explicitly described as non-causal model comparisons.

## Evaluation and limits

The [Stroke Prediction Dataset on Kaggle](https://www.kaggle.com/fedesoriano/stroke-prediction-dataset) contains 5,110 records and 249 positive stroke labels (4.9%). The reported CV metrics are internal estimates from this single dataset; there is no independent external or clinical validation. The output is an educational model score, not a calibrated clinical probability or diagnosis. Do not enter real patient data.

At the default 60% score threshold, the out-of-fold evaluation catches 164 of 249 positive records and flags 899 negative records. Accuracy is lower than the always-negative baseline, which is why accuracy is not the lead metric for this rare-class task.

## Reproduce model training

The dataset is not bundled. Provide the course dataset CSV, then run:

```bash
pip install -r training-requirements.txt
python train_model.py --csv healthcare-dataset-stroke-data.csv --output-dir .
```

This writes the portable JSON model and evaluation metrics consumed by the app. Production dependencies stay in `requirements.txt` to keep the serverless bundle small.

## Run locally

```bash
pip install -r requirements.txt
python app.py
```

For coursework and demonstration only.