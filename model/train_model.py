"""
India Water Quality Portal — Model Training Script
===================================================
Run:   python model/train_model.py
Saves: model/water_quality_model.pkl
       model/label_encoders.pkl
       model/model_report.json
"""

import pandas as pd
import numpy as np
import joblib, json, warnings
from pathlib import Path
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor
from sklearn.linear_model  import LinearRegression
from sklearn.preprocessing import LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.metrics import r2_score, mean_absolute_error, mean_squared_error

warnings.filterwarnings("ignore")

BASE      = Path(__file__).parent.parent
DATA_CSV  = BASE / "data"  / "all_states_water_data.csv"
MODEL_OUT = BASE / "model" / "water_quality_model.pkl"
ENC_OUT   = BASE / "model" / "label_encoders.pkl"
RPT_OUT   = BASE / "model" / "model_report.json"

TARGET    = "Dissolved oxygen (mg/L)"
CAT_COLS  = ["State", "District", "River", "Basin"]

FEATURE_COLS = [
    "State", "District", "River", "Basin",
    "Latitude", "Longitude", "Month",
    "Potential of Hydrogen (pH)",
    "Total Dissolved Solids (mg/L)",
    "Chloride (mg/L)",
    "Calcium (mg/L)",
    "Magnesium (mg/L)",
    "Sodium (mg/L)",
    "Sulphate (mg/L)",
]

# ── LOAD ──────────────────────────────────────────────────────────────────
print("📂  Loading dataset…")
df = pd.read_csv(DATA_CSV, low_memory=False)
df.columns = df.columns.str.strip()
print(f"    Raw rows: {len(df):,}")

# Standardise strings
for c in CAT_COLS:
    if c in df.columns:
        df[c] = df[c].astype(str).str.strip().str.upper()

# Extract month from "Data Acquisition Time"  (format: DD-MM-YYYY HH:MM)
if "Month" not in df.columns and "Data Acquisition Time" in df.columns:
    df["Month"] = pd.to_datetime(df["Data Acquisition Time"], errors="coerce", dayfirst=True).dt.month.fillna(6).astype(int)

# Coerce numeric cols
num_cols = FEATURE_COLS[4:] + [TARGET]
for c in num_cols:
    if c in df.columns:
        df[c] = pd.to_numeric(df[c], errors="coerce")

# Drop rows missing target or all feature numerics
df.dropna(subset=[TARGET], inplace=True)
num_feat = [c for c in FEATURE_COLS[4:] if c in df.columns]
df.dropna(subset=num_feat, thresh=len(num_feat) - 3, inplace=True)
print(f"    After cleaning: {len(df):,} rows")

# ── ENCODE ────────────────────────────────────────────────────────────────
print("🔡  Encoding categoricals…")
encoders = {}
for col in CAT_COLS:
    if col in df.columns:
        le = LabelEncoder()
        df[col + "_enc"] = le.fit_transform(df[col].fillna("UNKNOWN"))
        encoders[col] = le

FEAT_MAPPED = []
for c in FEATURE_COLS:
    mapped = (c + "_enc") if c in CAT_COLS else c
    if mapped in df.columns:
        FEAT_MAPPED.append(mapped)

# ── FEATURE ENGINEERING ───────────────────────────────────────────────────
if "Potential of Hydrogen (pH)" in df.columns and "Total Dissolved Solids (mg/L)" in df.columns:
    df["pH_TDS_Interaction"] = df["Potential of Hydrogen (pH)"].fillna(7.5) * df["Total Dissolved Solids (mg/L)"].fillna(300)
    FEAT_MAPPED.append("pH_TDS_Interaction")

mineral_cols = [c for c in ["Chloride (mg/L)","Calcium (mg/L)","Magnesium (mg/L)","Sodium (mg/L)"] if c in df.columns]
if mineral_cols:
    df["Mineral_Density_Sum"] = df[mineral_cols].fillna(0).sum(axis=1)
    FEAT_MAPPED.append("Mineral_Density_Sum")

print(f"    Features: {len(FEAT_MAPPED)}: {FEAT_MAPPED}")

# ── SPLIT ─────────────────────────────────────────────────────────────────
X = df[FEAT_MAPPED].fillna(df[FEAT_MAPPED].median(numeric_only=True))
y = df[TARGET]
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
print(f"    Train: {len(X_train):,}  |  Test: {len(X_test):,}")

# ── TRAIN ─────────────────────────────────────────────────────────────────
models = {
    "Linear Regression":      LinearRegression(),
    "Random Forest":           RandomForestRegressor(n_estimators=150, max_depth=12, n_jobs=-1, random_state=42),
    "Hist Gradient Boosting":  HistGradientBoostingRegressor(max_iter=200, max_depth=8, learning_rate=0.08, random_state=42),
}

results = {}
best_name, best_model, best_r2 = None, None, -999

print("\n🤖  Training models…")
for name, m in models.items():
    print(f"    ├─ {name}…", end=" ", flush=True)
    m.fit(X_train, y_train)
    preds = m.predict(X_test)
    r2    = r2_score(y_test, preds)
    mae   = mean_absolute_error(y_test, preds)
    rmse  = float(np.sqrt(mean_squared_error(y_test, preds)))
    results[name] = {"r2": round(r2,4), "mae": round(mae,4), "rmse": round(rmse,4)}
    print(f"R²={r2:.4f}  MAE={mae:.4f}  RMSE={rmse:.4f}")
    if r2 > best_r2:
        best_r2, best_name, best_model = r2, name, m

print(f"\n🏆  Champion: {best_name}  (R²={best_r2:.4f})")

# ── SAVE ──────────────────────────────────────────────────────────────────
print("\n💾  Saving artifacts…")
joblib.dump(best_model, MODEL_OUT);  print(f"    ✅ {MODEL_OUT}")
joblib.dump(encoders,   ENC_OUT);    print(f"    ✅ {ENC_OUT}")

report = {
    "champion":     best_name,
    "feature_cols": FEAT_MAPPED,
    "target":       TARGET,
    "models":       results,
    "train_rows":   len(X_train),
    "test_rows":    len(X_test),
}
with open(RPT_OUT, "w") as f:
    json.dump(report, f, indent=2)
print(f"    ✅ {RPT_OUT}")
print("\n✅  Done!  Start backend:  cd backend && uvicorn main:app --reload")
