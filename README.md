# Stroke Prediction AI

A machine learning project that compares classification algorithms for stroke risk prediction and presents model predictions through a Flask web application.

> **Educational project only.** Predictions are not medical diagnoses and must not be used as a substitute for professional medical advice.

## Project Overview

The project uses demographic and health-related features to explore stroke prediction. It compares eight classification algorithms, addresses class imbalance, tunes model parameters, and evaluates model performance.

## Models Compared

Logistic Regression, K-Nearest Neighbors, Decision Tree, Random Forest, Support Vector Machine, Naive Bayes, Gradient Boosting, and AdaBoost.

## Methodology

- Data preprocessing, imputation, categorical encoding, and feature scaling
- Random oversampling to address class imbalance
- Hyperparameter tuning with RandomizedSearchCV
- Threshold optimization
- Evaluation with precision, recall, F1-score, ROC-AUC, confusion matrix, and classification reports

The README’s reported test-set results for the tuned Gradient Boosting model are: 80.82% accuracy, 17.41% precision, 78.00% recall, 28.47% F1-score, and 84.89% ROC-AUC. These metrics describe this project’s test set and are not clinical performance guarantees.

## Web Application

The repository contains a Flask application that accepts patient feature values and displays a prediction. It also includes model and interface assets.

## Tools

Python, Pandas, NumPy, scikit-learn, imbalanced-learn, Matplotlib, Seaborn, Plotly, Flask, Joblib

## Run Locally

1. Clone the repository:
   ```bash
   git clone https://github.com/MarwaWaheed/Stroke-Prediction-AI.git
   cd Stroke-Prediction-AI
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Start the application:
   ```bash
   python app.py
   ```

## Project Files

- `app.py` — Flask application
- `stroke_prediction_model.json` — Model data used by the application
- `requirements.txt` — Python dependencies
