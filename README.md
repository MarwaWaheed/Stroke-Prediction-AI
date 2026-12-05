# 🧠 Stroke Prediction AI
### Comparative Analysis of Machine Learning Algorithms for Stroke Prediction

## 📌 Project Overview
Stroke Prediction AI is a Machine Learning project that aims to predict the likelihood of stroke based on patient health and demographic information.

The project focuses on comparing multiple Machine Learning classification algorithms, handling imbalanced data, and improving model performance through hyperparameter tuning and threshold optimization.

## 🎯 Project Objectives
- Analyze healthcare data to identify patterns related to stroke.
- Compare different Machine Learning classification algorithms.
- Handle missing values and imbalanced datasets.
- Optimize model performance.
- Build an interactive web application using Streamlit.

## 🤖 Machine Learning Algorithms
Eight classification algorithms were implemented and compared:

1. Logistic Regression
2. K-Nearest Neighbors (KNN)
3. Decision Tree
4. Random Forest
5. Support Vector Machine (SVM)
6. Naive Bayes
7. Gradient Boosting
8. AdaBoost

## ⚙️ Methodology
- Data preprocessing and cleaning.
- Missing value imputation.
- Categorical feature encoding.
- Feature scaling.
- Handling class imbalance using Random Oversampling.
- Hyperparameter tuning using RandomizedSearchCV.
- Classification threshold optimization.
- Model evaluation and comparison.

## 🏆 Final Model Performance

The tuned Gradient Boosting model achieved the following results on the test set:

| Evaluation Metric | Score |
|---|---:|
| Accuracy | 80.82% |
| Precision | 17.41% |
| Recall | 78.00% |
| F1-Score | 28.47% |
| ROC-AUC | 84.89% |

## 📊 Evaluation Techniques
- Confusion Matrix
- Classification Report
- ROC Curve
- Precision-Recall Curve
- Feature Importance

## 🛠️ Technologies Used
- Python
- Pandas
- NumPy
- Scikit-learn
- Imbalanced-learn
- Matplotlib
- Seaborn
- Plotly
- Streamlit
- Joblib

## 🌐 Web Application
The project includes an interactive Streamlit application that allows users to:
- Enter patient health information.
- Get a model prediction.
- Explore model performance metrics.
- View project information and team members.

## 🚀 How to Run the Project

1. Clone the repository:

```bash
git clone https://github.com/MarwaWaheed/Stroke-Prediction-AI.git
```

2. Navigate to the project folder:

```bash
cd Stroke-Prediction-AI
```

3. Install the required libraries:

```bash
pip install -r requirements.txt
```

4. Start the Flask application:

```bash
python app.py
```

For Vercel, import the repository and deploy from its root directory.

## 👩‍💻 Project Team


## ⚠️ Disclaimer
This project is developed for educational and research purposes only. Its predictions are not medical diagnoses and should not be used as a substitute for professional medical advice.

---

**Developed as a Machine Learning project.**
