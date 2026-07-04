"""
Run this once to build data/district_water_data.json from all_states_water_data.csv
Usage:  python backend/build_district_data.py
"""
import pandas as pd
import numpy as np
import json, os
from pathlib import Path

BASE = Path(__file__).parent.parent
CSV  = BASE / "data" / "all_states_water_data.csv"
OUT  = BASE / "data" / "district_water_data.json"

# Key mapping: JSON short key → CSV column name
PARAM_MAP = {
    "do":   "Dissolved oxygen (mg/L)",
    "ph":   "Potential of Hydrogen (pH)",
    "tds":  "Total Dissolved Solids (mg/L)",
    "cl":   "Chloride (mg/L)",
    "hard": "Total Hardness (mgCaCO3/L)",
    "fe":   "Iron(mg/L)",
    "nh3":  "Amonia N (mgN/L)",
    "so4":  "Sulphate (mg/L)",
    "alk":  "Total Alkalinity (mg/L as CaCO3)",
    "ca":   "Calcium (mg/L)",
    "mg":   "Magnesium (mg/L)",
    "na":   "Sodium (mg/L)",
}

print(f"Reading {CSV} …")
df = pd.read_csv(CSV, low_memory=False, na_values=["-", " - ", "NA", "missing", ""])
df.columns = df.columns.str.strip()

df["State"]    = df["State"].astype(str).str.strip().str.upper()
df["District"] = df["District"].astype(str).str.strip().str.upper()
df["River"]    = df["River"].astype(str).str.strip().str.title() if "River" in df.columns else "Unknown"

# Coerce all param columns
for short, col in PARAM_MAP.items():
    if col in df.columns:
        df[col] = pd.to_numeric(df[col], errors="coerce")

result = {}
for state, sdf in df.groupby("State"):
    if state in ("NAN", "", "NONE"):
        continue
    result[state] = {}
    for district, ddf in sdf.groupby("District"):
        if district in ("NAN", "", "NONE"):
            continue
        if len(ddf) < 5:
            continue  # skip tiny samples

        rivers = [r for r in ddf["River"].dropna().unique().tolist()
                  if r not in ("Nan", "None", "-")][:3]
        entry = {"n": len(ddf), "rivers": rivers}

        for short, col in PARAM_MAP.items():
            if col in ddf.columns:
                vals = ddf[col].dropna()
                entry[short] = round(float(vals.mean()), 3) if len(vals) else None
            else:
                entry[short] = None

        result[state][district] = entry

OUT.parent.mkdir(parents=True, exist_ok=True)
with open(OUT, "w") as f:
    json.dump(result, f, separators=(",", ":"))

states    = len(result)
districts = sum(len(v) for v in result.values())
size_kb   = OUT.stat().st_size // 1024
print(f"✅ Saved {OUT}")
print(f"   States: {states}  |  Districts: {districts}  |  Size: {size_kb} KB")
