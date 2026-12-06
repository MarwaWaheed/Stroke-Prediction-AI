import argparse
import json
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.stats import randint, uniform
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (accuracy_score, average_precision_score, confusion_matrix, f1_score,
 precision_recall_curve, precision_score, recall_score, roc_auc_score, roc_curve)
from sklearn.model_selection import RandomizedSearchCV, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from imblearn.over_sampling import RandomOverSampler
from imblearn.pipeline import Pipeline as ImbPipeline

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description="Train NeuroGuard and evaluate with nested stratified cross-validation.")
parser.add_argument("--csv", type=Path, default=ROOT / "healthcare-dataset-stroke-data.csv", help="Stroke dataset CSV file")
parser.add_argument("--output-dir", type=Path, default=ROOT, help="Project directory to write the model and metrics")
args = parser.parse_args()
SOURCE = args.csv.resolve()
OUT = args.output_dir.resolve()
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "static").mkdir(parents=True, exist_ok=True)
SEED = 42
OUTER = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
INNER = StratifiedKFold(n_splits=3, shuffle=True, random_state=SEED)
PARAMS = {
 'classifier__n_estimators': randint(50, 251),
 'classifier__learning_rate': uniform(0.01, 0.19),
 'classifier__max_depth': randint(1, 5),
 'classifier__min_samples_split': randint(2, 21),
 'classifier__min_samples_leaf': randint(1, 11),
 'classifier__subsample': uniform(0.6, 0.4),
}

df = pd.read_csv(SOURCE).drop(columns=['id'])
X, y = df.drop(columns='stroke'), df.stroke.astype(int)
numeric = ['age','hypertension','heart_disease','avg_glucose_level','bmi']
categorical = ['gender','ever_married','work_type','Residence_type','smoking_status']

def make_pipeline():
 prep = ColumnTransformer([
  ('num', Pipeline([('imputer',SimpleImputer(strategy='median')),('scaler',StandardScaler())]), numeric),
  ('cat', Pipeline([('imputer',SimpleImputer(strategy='most_frequent')),('encoder',OneHotEncoder(handle_unknown='ignore'))]), categorical),
 ])
 return ImbPipeline([
  ('preprocessor',prep),('sampler',RandomOverSampler(random_state=SEED)),
  ('classifier',GradientBoostingClassifier(random_state=SEED)),
 ])

# Nested CV keeps each outer fold out of its own hyperparameter search.
oof=np.full(len(y),np.nan)
fold_rows=[]
best_params=[]
for fold,(tr,va) in enumerate(OUTER.split(X,y),1):
 search=RandomizedSearchCV(make_pipeline(),PARAMS,n_iter=12,scoring='average_precision',
                          cv=INNER,random_state=SEED+fold,n_jobs=-1,refit=True)
 search.fit(X.iloc[tr],y.iloc[tr])
 p=search.predict_proba(X.iloc[va])[:,1]
 oof[va]=p
 fold_rows.append({'fold':fold,'average_precision':average_precision_score(y.iloc[va],p),
                   'roc_auc':roc_auc_score(y.iloc[va],p),'train_rows':len(tr),'validation_rows':len(va),
                   'best_inner_ap':search.best_score_})
 best_params.append(search.best_params_)
 print(f'outer fold {fold}/5 complete: AP={fold_rows[-1]["average_precision"]:.4f}, AUC={fold_rows[-1]["roc_auc"]:.4f}',flush=True)

# Refit on every available record after the nested estimate is complete.
final_search=RandomizedSearchCV(make_pipeline(),PARAMS,n_iter=24,scoring='average_precision',
                                cv=StratifiedKFold(n_splits=5,shuffle=True,random_state=SEED),
                                random_state=SEED,n_jobs=-1,refit=True)
final_search.fit(X,y)
model=final_search.best_estimator_
print('final model selected and fitted on all records',flush=True)

threshold=0.60
thresholds=np.round(np.arange(0.10,0.901,0.05),2)
def cm_stats(y_true,prob,t):
 pred=(prob>=t).astype(int)
 tn,fp,fn,tp=confusion_matrix(y_true,pred,labels=[0,1]).ravel()
 prec=precision_score(y_true,pred,zero_division=0); rec=recall_score(y_true,pred,zero_division=0)
 return {'accuracy':float(accuracy_score(y_true,pred)),'precision':float(prec),'recall':float(rec),
         'f1':float(f1_score(y_true,pred,zero_division=0)),'specificity':float(tn/(tn+fp)) if tn+fp else 0.0,
         'false_positive_rate':float(fp/(tn+fp)) if tn+fp else 0.0,
         'confusion_matrix':[[int(tn),int(fp)],[int(fn),int(tp)]], 'sample_size':int(len(y_true)),
         'positive_cases':int(tp+fn)}

base=cm_stats(y.to_numpy(),oof,threshold)
base.update({'name':'Always predict no stroke','accuracy':float(accuracy_score(y,np.zeros(len(y),dtype=int))),
 'precision':0.0,'recall':0.0,'f1':0.0,'specificity':1.0,'false_positive_rate':0.0,
 'roc_auc':0.5,'average_precision':float(y.mean()),
 'confusion_matrix':[[int((y==0).sum()),0],[int((y==1).sum()),0]],
 'sample_size':int(len(y)),'positive_cases':int(y.sum())})
threshold_rows=[]
for t in thresholds:
 v=cm_stats(y.to_numpy(),oof,float(t)); v['threshold']=float(t); threshold_rows.append(v)
cur=cm_stats(y.to_numpy(),oof,threshold)
roc_fpr,roc_tpr,_=roc_curve(y,oof,drop_intermediate=True)
pr_precision,pr_recall,pr_thresholds=precision_recall_curve(y,oof)
roc_mean=float(np.mean([x['roc_auc'] for x in fold_rows])); roc_std=float(np.std([x['roc_auc'] for x in fold_rows],ddof=1))
ap_mean=float(np.mean([x['average_precision'] for x in fold_rows])); ap_std=float(np.std([x['average_precision'] for x in fold_rows],ddof=1))

def group_metrics(mask,label):
 idx=np.asarray(mask); yy=y.to_numpy()[idx]; pp=oof[idx]; st=cm_stats(yy,pp,threshold)
 return {'key':label,'label':label,'n':int(idx.sum()),'positive_cases':int(yy.sum()),'recall':st['recall'],
         'precision':st['precision'],'specificity':st['specificity'],'false_positive_rate':st['false_positive_rate'],
         'roc_auc':float(roc_auc_score(yy,pp)) if len(np.unique(yy))==2 else None,
         'average_precision':float(average_precision_score(yy,pp)) if yy.sum() else None}

age=df.age.to_numpy(); gender=df.gender.to_numpy()
fairness={'age':[group_metrics(age<40,'<40'),group_metrics((age>=40)&(age<60),'40–59'),group_metrics(age>=60,'60+')],
 'gender':[group_metrics(gender=='Female','Female'),group_metrics(gender=='Male','Male')],
 'note':'Descriptive out-of-fold subgroup metrics; small positive counts make rates unstable.'}
# Group tree split importance back to source features instead of presenting one-hot columns as separate predictors.
feat_names=model.named_steps['preprocessor'].get_feature_names_out()
imp=model.named_steps['classifier'].feature_importances_
grouped={}
for name,value in zip(feat_names,imp):
 key=name.split('__',1)[-1]
 source=(next((c for c in sorted(categorical,key=len,reverse=True) if key == c or key.startswith(c+'_')),key) if name.startswith('cat__') else key)
 grouped[source]=grouped.get(source,0.0)+float(value)
importance=[{'feature':k,'importance':v} for k,v in sorted(grouped.items(),key=lambda kv:-kv[1]) if v>0]

metrics={
 'evaluation_size':int(len(y)), 'positive_cases':int(y.sum()), 'accuracy':cur['accuracy'],'precision':cur['precision'],
 'recall':cur['recall'],'f1':cur['f1'],'specificity':cur['specificity'],'false_positive_rate':cur['false_positive_rate'],
 'roc_auc':float(roc_auc_score(y,oof)),'average_precision':float(average_precision_score(y,oof)),
 'prevalence':float(y.mean()),'confusion_matrix':cur['confusion_matrix'],'default_threshold':threshold,
 'thresholds':threshold_rows,'baseline':base,'fairness':fairness,'feature_importance':importance,
 'roc_curve':{'fpr':roc_fpr.tolist(),'tpr':roc_tpr.tolist()},
 'pr_curve':{'recall':pr_recall[np.unique(np.linspace(0,len(pr_recall)-1,min(300,len(pr_recall))).astype(int))].tolist(),'precision':pr_precision[np.unique(np.linspace(0,len(pr_precision)-1,min(300,len(pr_precision))).astype(int))].tolist()},
 'evaluation':{'dataset_rows':int(len(df)),'method':'Nested stratified 5-fold cross-validation. Hyperparameters selected only inside each outer training fold using 3-fold CV and average precision.','outer_folds':5,'inner_folds':3,'random_state':SEED,'threshold':threshold,'average_precision_fold_mean':ap_mean,'average_precision_fold_std':ap_std,'roc_auc_fold_mean':roc_mean,'roc_auc_fold_std':roc_std,'positive_cases':int(y.sum()),'baseline':'Majority-class baseline, evaluated out-of-fold.'},
 
}
(OUT/'static'/'metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2),encoding='utf-8')
# Portable predictor format used by the lightweight Flask runtime.
pre=model.named_steps['preprocessor']; clf=model.named_steps['classifier']
num_transform=pre.named_transformers_['num']; cat_transform=pre.named_transformers_['cat']
scaler=num_transform.named_steps['scaler']; encoder=cat_transform.named_steps['encoder']
all_trees=[]
for estimator in clf.estimators_[:,0]:
 tr=estimator.tree_
 all_trees.append([{'left':int(tr.children_left[i]),'right':int(tr.children_right[i]),'feature':int(tr.feature[i]),'threshold':float(tr.threshold[i]),'value':float(tr.value[i,0,0])} for i in range(tr.node_count)])
portable={'numeric':{'names':numeric,'means':{n:float(scaler.mean_[i]) for i,n in enumerate(numeric)},'scales':{n:float(scaler.scale_[i]) for i,n in enumerate(numeric)}},
 'categorical_names':categorical,'categories':{n:[str(v) for v in vals] for n,vals in zip(categorical,encoder.categories_)},
 'initial_score':float(np.log(clf.init_.class_prior_[1]/clf.init_.class_prior_[0])),'learning_rate':float(clf.learning_rate),'trees':all_trees}
(OUT/'stroke_prediction_model.json').write_text(json.dumps(portable,separators=(',',':')),encoding='utf-8')
(OUT/'training_summary.json').write_text(json.dumps({'parameters':final_search.best_params_,'cv_ap':final_search.best_score_,'nested_cv_ap_mean':ap_mean,'nested_cv_ap_std':ap_std,'nested_cv_auc_mean':roc_mean,'nested_cv_auc_std':roc_std,'folds':fold_rows},indent=2),encoding='utf-8')
print(json.dumps({'metrics':{k:metrics[k] for k in ['evaluation_size','positive_cases','average_precision','roc_auc','accuracy','precision','recall','f1','confusion_matrix','default_threshold']},'nested_fold_means':{'AP':ap_mean,'AP_SD':ap_std,'AUC':roc_mean,'AUC_SD':roc_std},'best_params':final_search.best_params_,'artifacts':{str(p):p.stat().st_size for p in OUT.iterdir()}},indent=2),flush=True)

