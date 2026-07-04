"""
India Water Quality Portal — FastAPI Backend
============================================
Serves:
  GET  /api/states          → list of all states
  GET  /api/districts/{state} → districts for a state
  GET  /api/quality/{state}/{district} → water quality data + ML prediction
  POST /api/predict         → live DO prediction from chemical inputs
  POST /api/complaint       → validate & register a complaint
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, EmailStr, field_validator
import pandas as pd
import numpy as np
import joblib
import os
import json
import uuid
from datetime import datetime
from pathlib import Path

# ── PATHS ──────────────────────────────────────────────────────────────────
BASE_DIR   = Path(__file__).parent.parent
MODEL_DIR  = BASE_DIR / "model"
DATA_DIR   = BASE_DIR / "data"
FRONT_DIR  = BASE_DIR / "frontend"

# ── APP INIT ───────────────────────────────────────────────────────────────
app = FastAPI(
    title="India Water Quality Portal API",
    description="CWC/CGWB national monitoring data + ML-based DO prediction",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── LOAD ARTIFACTS ─────────────────────────────────────────────────────────
print("Loading model artifacts…")
try:
    model    = joblib.load(MODEL_DIR / "water_quality_model.pkl")
    encoders = joblib.load(MODEL_DIR / "label_encoders.pkl")
    print("✅ Model and encoders loaded.")
except Exception as e:
    model    = None
    encoders = None
    print(f"⚠️  Model not found ({e}). Prediction endpoint will return demo data.")

# ── LOAD DISTRICT DATA ─────────────────────────────────────────────────────
try:
    with open(DATA_DIR / "district_water_data.json") as f:
        DISTRICT_DATA = json.load(f)
    print(f"✅ District data loaded — {sum(len(v) for v in DISTRICT_DATA.values())} districts.")
except Exception as e:
    DISTRICT_DATA = {}
    print(f"⚠️  District data not found ({e}). Run scripts/build_district_data.py first.")

# ── STATE BOARD CONTACTS ───────────────────────────────────────────────────
STATE_BOARDS = {
    "ANDHRA PRADESH":       {"name":"AP Pollution Control Board","url":"https://pcb.ap.gov.in","email":"member@appcb.ap.gov.in","phone":"0866-2973345"},
    "ARUNACHAL PRADESH":    {"name":"Arunachal Pradesh PCB","url":"https://appcb.nic.in","email":"appcb2017@gmail.com","phone":"0360-2291168"},
    "ASSAM":                {"name":"Assam Pollution Control Board","url":"https://pcb.assam.gov.in","email":"pcboard@satyam.net.in","phone":"0361-2453745"},
    "BIHAR":                {"name":"Bihar State Pollution Control Board","url":"https://bspcb.bihar.gov.in","email":"biharpcb@gmail.com","phone":"0612-2504983"},
    "CHHATTISGARH":         {"name":"Chhattisgarh Environment Conservation Board","url":"https://enviscecb.org","email":"hocecb@gmail.com","phone":"0771-2512220"},
    "DELHI":                {"name":"Delhi Pollution Control Committee","url":"https://dpcc.delhigovt.nic.in","email":"dpcc-delhi@nic.in","phone":"011-23890788"},
    "GUJARAT":              {"name":"Gujarat Pollution Control Board","url":"https://gpcb.gujarat.gov.in","email":"info@gpcb.gov.in","phone":"079-27563372"},
    "HARYANA":              {"name":"Haryana State Pollution Control Board","url":"https://hspcb.gov.in","email":"hspcb@gov.in","phone":"0172-2584313"},
    "HIMACHAL PRADESH":     {"name":"HP State Pollution Control Board","url":"https://hppcb.gov.in","email":"hppcb-panchkula@nic.in","phone":"0172-2563187"},
    "JAMMU & KASHMIR":      {"name":"J&K Pollution Control Committee","url":"https://jkpcc.nic.in","email":"jkpcc@nic.in","phone":"0191-2567010"},
    "JHARKHAND":            {"name":"Jharkhand State Pollution Control Board","url":"https://jspcb.org.in","email":"jspcb@nic.in","phone":"0651-2401443"},
    "KARNATAKA":            {"name":"Karnataka State Pollution Control Board","url":"https://kspcb.karnataka.gov.in","email":"kspcb@bsnl.in","phone":"080-22258323"},
    "KERALA":               {"name":"Kerala State Pollution Control Board","url":"https://www.keralapcb.nic.in","email":"chairman@keralapcb.nic.in","phone":"0471-2324236"},
    "MADHYA PRADESH":       {"name":"MP Pollution Control Board","url":"https://mppcb.nic.in","email":"mppcb@nic.in","phone":"0755-2557692"},
    "MAHARASHTRA":          {"name":"Maharashtra Pollution Control Board","url":"https://mpcb.gov.in","email":"mpcbmum@mpcb.gov.in","phone":"022-26592024"},
    "MANIPUR":              {"name":"Manipur State Pollution Control Board","url":"https://mspcb.gov.in","email":"spboard_mnp@yahoo.co.in","phone":"0385-2450177"},
    "MEGHALAYA":            {"name":"Meghalaya State Pollution Control Board","url":"https://mspcb.gov.in","email":"mspcb@meg.nic.in","phone":"0364-2227891"},
    "MIZORAM":              {"name":"Mizoram Pollution Control Board","url":"https://mpcb.mizoram.gov.in","email":"mpcb_mizoram@nic.in","phone":"0389-2337491"},
    "ODISHA":               {"name":"Odisha State Pollution Control Board","url":"https://ospcboard.org","email":"ospcb.bhubaneswar@gmail.com","phone":"0674-2547074"},
    "PUDUCHERRY":           {"name":"Puducherry Pollution Control Committee","url":"https://www.puduvaispcb.gov.in","email":"spcb-pon@nic.in","phone":"0413-2200423"},
    "PUNJAB":               {"name":"Punjab Pollution Control Board","url":"https://ppcb.punjab.gov.in","email":"ppcb@punjabgov.in","phone":"0175-2217320"},
    "RAJASTHAN":            {"name":"Rajasthan State Pollution Control Board","url":"https://www.environment.rajasthan.gov.in","email":"rspcb@nic.in","phone":"0141-2706021"},
    "SIKKIM":               {"name":"Sikkim State Pollution Control Board","url":"https://spcb.sikkim.gov.in","email":"spcbsikkim@gmail.com","phone":"03592-281742"},
    "TAMIL NADU":           {"name":"Tamil Nadu Pollution Control Board","url":"https://www.tnpcb.gov.in","email":"tnpcb@tnpcb.gov.in","phone":"044-22353134"},
    "TELANGANA":            {"name":"Telangana State Pollution Control Board","url":"https://tspcb.cgg.gov.in","email":"webmaster@tspcb.gov.in","phone":"040-23358770"},
    "TRIPURA":              {"name":"Tripura Pollution Control Board","url":"https://tpcb.nic.in","email":"tpcbagartala@gmail.com","phone":"0381-2315877"},
    "UTTAR PRADESH":        {"name":"UP Pollution Control Board","url":"https://uppcb.com","email":"uppcb@up.nic.in","phone":"0522-2740937"},
    "UTTARAKHAND":          {"name":"UEPPCB Uttarakhand","url":"https://ueppcb.uk.gov.in","email":"ueppcb@gmail.com","phone":"0135-2660998"},
    "WEST BENGAL":          {"name":"West Bengal Pollution Control Board","url":"https://wbpcb.gov.in","email":"wbpcb@wbpcb.gov.in","phone":"033-23378011"},
}

# ── WQI SCORING ────────────────────────────────────────────────────────────
WQI_THRESHOLDS = {
    "do":   {"good": 6.0,  "warn": 4.0},
    "ph":   {"good": (6.5, 8.5), "warn": (6.0, 9.0)},
    "tds":  {"good": 500,  "warn": 1000},
    "cl":   {"good": 250,  "warn": 500},
    "nh3":  {"good": 0.5,  "warn": 1.0},
    "fe":   {"good": 1.0,  "warn": 5.0},
    "hard": {"good": 300,  "warn": 500},
    "so4":  {"good": 200,  "warn": 400},
}

def score_param(key: str, val: float) -> str:
    if val is None:
        return "unknown"
    t = WQI_THRESHOLDS.get(key)
    if not t:
        return "good"
    if key == "ph":
        if t["good"][0] <= val <= t["good"][1]:
            return "good"
        if t["warn"][0] <= val <= t["warn"][1]:
            return "warn"
        return "bad"
    if key == "do":
        return "good" if val >= t["good"] else ("warn" if val >= t["warn"] else "bad")
    return "good" if val <= t["good"] else ("warn" if val <= t["warn"] else "bad")

def overall_wqi(d: dict) -> str:
    keys = ["do", "ph", "tds", "cl", "nh3"]
    bad = sum(1 for k in keys if d.get(k) is not None and score_param(k, d[k]) == "bad")
    warn = sum(1 for k in keys if d.get(k) is not None and score_param(k, d[k]) == "warn")
    if bad >= 2:
        return "Poor"
    if bad >= 1 or warn >= 2:
        return "Fair"
    return "Good"

# ── PYDANTIC SCHEMAS ───────────────────────────────────────────────────────
class PredictRequest(BaseModel):
    state: str
    district: str
    river: str
    basin: str
    latitude: float
    longitude: float
    month: int
    ph: float
    tds: float
    chloride: float
    calcium: float
    magnesium: float
    sodium: float
    sulphate: float

class ComplaintRequest(BaseModel):
    name: str
    email: str
    phone: str
    state: str
    district: str
    issue_type: str
    description: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, v):
        import re
        pattern = r'^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$'
        if not re.match(pattern, v):
            raise ValueError("Please enter a valid email address (e.g. yourname@gmail.com)")
        # Block obviously fake domains
        fake_domains = ["test.com","example.com","fake.com","noemail.com","none.com","abc.com","xyz.com"]
        domain = v.split("@")[1].lower()
        if domain in fake_domains:
            raise ValueError(f"Please use a real email address. '{domain}' is not accepted.")
        return v.lower()

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v):
        import re
        digits = re.sub(r'\D', '', v)
        if len(digits) < 10:
            raise ValueError("Phone number must have at least 10 digits")
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v):
        if len(v.strip()) < 3:
            raise ValueError("Full name must be at least 3 characters")
        return v.strip()

    @field_validator("description")
    @classmethod
    def validate_description(cls, v):
        if len(v.strip()) < 20:
            raise ValueError("Please describe the issue in at least 20 characters")
        return v.strip()

# ── API ROUTES ─────────────────────────────────────────────────────────────

@app.get("/api/states")
def get_states():
    states = sorted(DISTRICT_DATA.keys()) if DISTRICT_DATA else sorted(STATE_BOARDS.keys())
    return {"states": states}

@app.get("/api/districts/{state}")
def get_districts(state: str):
    state_up = state.upper()
    if state_up not in DISTRICT_DATA:
        raise HTTPException(404, f"State '{state}' not found")
    districts = sorted(DISTRICT_DATA[state_up].keys())
    return {"state": state_up, "districts": districts}

@app.get("/api/quality/{state}/{district}")
def get_quality(state: str, district: str):
    state_up    = state.upper()
    district_up = district.upper()
    if state_up not in DISTRICT_DATA:
        raise HTTPException(404, f"State '{state}' not found")
    if district_up not in DISTRICT_DATA[state_up]:
        raise HTTPException(404, f"District '{district}' not found in {state}")

    d       = DISTRICT_DATA[state_up][district_up]
    wqi     = overall_wqi(d)
    board   = STATE_BOARDS.get(state_up, {})

    # Build parameter scores
    param_scores = {k: score_param(k, d.get(k)) for k in WQI_THRESHOLDS}

    # Build alerts
    alerts = []
    if d.get("do") is not None and d["do"] < 4:
        alerts.append({
            "level": "critical",
            "param": "Dissolved Oxygen",
            "message": f"Critically low DO at {d['do']:.2f} mg/L. Severe hypoxia — aquatic life at extreme risk.",
        })
    if d.get("nh3") is not None and d["nh3"] > 1:
        alerts.append({
            "level": "critical",
            "param": "Ammonia-N",
            "message": f"Ammonia-N at {d['nh3']:.3f} mg/L (limit 0.5). Strong indicator of untreated sewage discharge.",
        })
    if d.get("tds") is not None and d["tds"] > 1000:
        alerts.append({
            "level": "critical",
            "param": "Total Dissolved Solids",
            "message": f"TDS at {d['tds']:.0f} mg/L — well above 500 mg/L safe limit. Unsafe for drinking without advanced treatment.",
        })
    if d.get("fe") is not None and d["fe"] > 5:
        alerts.append({
            "level": "warning",
            "param": "Iron",
            "message": f"Iron at {d['fe']:.2f} mg/L exceeds 1.0 mg/L safe limit. Causes staining and potential health effects.",
        })
    if d.get("cl") is not None and d["cl"] > 500:
        alerts.append({
            "level": "warning",
            "param": "Chloride",
            "message": f"Chloride at {d['cl']:.0f} mg/L. High salinity — corrosive to pipes, harmful to agriculture.",
        })
    if d.get("ph") is not None and (d["ph"] < 6 or d["ph"] > 9):
        alerts.append({
            "level": "warning",
            "param": "pH",
            "message": f"pH at {d['ph']:.2f} is outside the safe 6.5–8.5 range. Can leach heavy metals from pipes.",
        })
    if not alerts and wqi == "Good":
        alerts.append({
            "level": "safe",
            "param": "All Parameters",
            "message": "All monitored parameters are within acceptable limits for this district.",
        })

    # Build recommendations
    recs = []
    if wqi == "Poor":
        recs.append("Do NOT use this water for drinking without advanced RO + UV treatment. Contact your municipal water authority immediately.")
    if d.get("do") is not None and d["do"] < 6:
        recs.append("Avoid recreational activities (swimming, fishing) in local water bodies until oxygen levels recover. Report fish deaths to the fisheries department.")
    if d.get("tds") is not None and d["tds"] > 500:
        recs.append("Install a Reverse Osmosis (RO) filter for drinking water. Simple boiling does NOT remove dissolved solids or salts.")
    if d.get("hard") is not None and d["hard"] > 300:
        recs.append("Hard water causes pipe scaling and appliance damage. Consider a water softener for household use.")
    if d.get("nh3") is not None and d["nh3"] > 0.5:
        recs.append("High ammonia indicates nearby sewage contamination. Raise a complaint with your State Pollution Control Board immediately.")
    if d.get("fe") is not None and d["fe"] > 1:
        recs.append("High iron causes reddish staining and metallic taste. Install an iron removal filter at your main supply inlet.")
    if not recs:
        recs.append("Water quality is within acceptable limits. Continue seasonal monitoring, especially during monsoon when contamination risk increases.")
    recs.append("For the most current water quality data, contact your State Pollution Control Board or check the CWC real-time portal.")

    return {
        "state":         state_up,
        "district":      district_up,
        "wqi":           wqi,
        "samples":       d.get("n", 0),
        "rivers":        d.get("rivers", []),
        "params":        {
            "do":    d.get("do"),
            "ph":    d.get("ph"),
            "tds":   d.get("tds"),
            "cl":    d.get("cl"),
            "hard":  d.get("hard"),
            "fe":    d.get("fe"),
            "nh3":   d.get("nh3"),
            "so4":   d.get("so4"),
            "alk":   d.get("alk"),
            "ca":    d.get("ca"),
            "mg":    d.get("mg"),
            "na":    d.get("na"),
        },
        "param_scores":  param_scores,
        "alerts":        alerts,
        "recommendations": recs,
        "board":         board,
    }

@app.post("/api/predict")
def predict_do(req: PredictRequest):
    if model is None or encoders is None:
        raise HTTPException(503, "ML model not loaded. Run train_model.py first.")

    def encode(col, val):
        try:
            return int(encoders[col].transform([str(val).strip().upper()])[0])
        except:
            return 0

    ph_tds      = req.ph * req.tds
    mineral_sum = req.chloride + req.calcium + req.magnesium + req.sodium

    # Exact column names the model was trained with (from model_report.json)
    feature_cols = [
        "State_enc", "District_enc", "River_enc", "Basin_enc",
        "Latitude", "Longitude", "Month",
        "Potential of Hydrogen (pH)", "Total Dissolved Solids (mg/L)",
        "Chloride (mg/L)", "Calcium (mg/L)", "Magnesium (mg/L)",
        "Sodium (mg/L)", "Sulphate (mg/L)",
        "pH_TDS_Interaction", "Mineral_Density_Sum",
    ]
    values = [
        encode("State",    req.state),
        encode("District", req.district),
        encode("River",    req.river),
        encode("Basin",    req.basin),
        req.latitude, req.longitude, req.month,
        req.ph, req.tds, req.chloride,
        req.calcium, req.magnesium, req.sodium, req.sulphate,
        ph_tds, mineral_sum,
    ]
    X = pd.DataFrame([values], columns=feature_cols)
    predicted_do = float(np.clip(model.predict(X)[0], 0.0, 15.0))

    if predicted_do >= 6.5:
        status = "Excellent"
        color  = "green"
        description = "Optimal dissolved oxygen. Fully supportive of diverse aquatic life and healthy ecosystems."
    elif predicted_do >= 4.0:
        status = "Marginal"
        color  = "amber"
        description = "Moderate oxygen levels. Hardy species can survive but the water body shows signs of organic loading."
    else:
        status = "Critical Hypoxia"
        color  = "red"
        description = "Severe oxygen depletion. High risk of fish mortality and toxic anaerobic conditions."

    return {
        "predicted_do": round(predicted_do, 3),
        "status":       status,
        "color":        color,
        "description":  description,
    }

@app.post("/api/complaint")
def submit_complaint(req: ComplaintRequest):
    state_up = req.state.upper()
    board    = STATE_BOARDS.get(state_up)
    if not board:
        raise HTTPException(400, f"No board registered for state '{req.state}'")

    ref_id = "WQC-" + uuid.uuid4().hex[:8].upper()
    ts     = datetime.utcnow().isoformat() + "Z"

    # In production: save to database, send email via SMTP
    complaint_record = {
        "reference_id": ref_id,
        "timestamp":    ts,
        "complainant":  req.name,
        "email":        req.email,
        "phone":        req.phone,
        "state":        state_up,
        "district":     req.district.upper(),
        "issue_type":   req.issue_type,
        "description":  req.description,
        "board":        board["name"],
        "status":       "Registered",
    }

    return {
        "success":      True,
        "reference_id": ref_id,
        "timestamp":    ts,
        "board":        board,
        "next_steps": [
            f"Email '{board['email']}' with subject: 'Water Quality Complaint — {ref_id}'",
            "Attach any photos, videos, or water test reports as evidence.",
            f"Call {board['phone']} during working hours (Mon–Sat 10AM–5PM) for urgent issues.",
            f"Visit {board['url']} to track complaint status online.",
            "If no response within 30 days, escalate to CPCB at crohq@cpcb.nic.in.",
        ],
    }

# ── STATIC FILES & SPA FALLBACK ────────────────────────────────────────────
@app.get("/")
def serve_frontend():
    index = FRONT_DIR / "index.html"
    if index.exists():
        return FileResponse(str(index))
    return {"message": "India Water Quality Portal API v2.0 — Frontend not found."}

@app.get("/css/{path:path}")
def serve_css(path: str):
    f = FRONT_DIR / "css" / path
    if f.exists():
        return FileResponse(str(f), media_type="text/css")
    from fastapi import HTTPException
    raise HTTPException(404)

@app.get("/js/{path:path}")
def serve_js(path: str):
    f = FRONT_DIR / "js" / path
    if f.exists():
        return FileResponse(str(f), media_type="application/javascript")
    from fastapi import HTTPException
    raise HTTPException(404)

@app.get("/assets/{path:path}")
def serve_assets(path: str):
    f = FRONT_DIR / "assets" / path
    if f.exists():
        return FileResponse(str(f))
    from fastapi import HTTPException
    raise HTTPException(404)

if FRONT_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONT_DIR)), name="static")

@app.get("/health")
def health():
    return {
        "status":          "ok",
        "model_loaded":    model is not None,
        "encoders_loaded": encoders is not None,
        "districts":       sum(len(v) for v in DISTRICT_DATA.values()),
    }

# ── EXPORT ENDPOINTS ───────────────────────────────────────────────────────

@app.get("/api/export/all")
def export_all(state: str = None):
    """
    Return the full district dataset as JSON for the export tab.
    Optional ?state=TELANGANA to filter to one state.
    """
    if not DISTRICT_DATA:
        raise HTTPException(503, "District data not loaded. Run build_district_data.py first.")

    if state:
        state_up = state.upper()
        if state_up not in DISTRICT_DATA:
            raise HTTPException(404, f"State '{state}' not found")
        raw = {state_up: DISTRICT_DATA[state_up]}
    else:
        raw = DISTRICT_DATA

    # Enrich every district with a WQI label
    result = {}
    for st, districts in raw.items():
        result[st] = {}
        for dist, d in districts.items():
            enriched = dict(d)
            enriched["wqi"] = overall_wqi(d)
            result[st][dist] = enriched

    return result


@app.get("/api/encoders")
def get_encoders():
    """Return lists of valid values for River and Basin dropdowns."""
    if encoders is None:
        raise HTTPException(503, "Encoders not loaded.")
    return {
        "states":    sorted(list(encoders["State"].classes_))    if "State"    in encoders else [],
        "districts": sorted(list(encoders["District"].classes_)) if "District" in encoders else [],
        "rivers":    sorted(list(encoders["River"].classes_))    if "River"    in encoders else [],
        "basins":    sorted(list(encoders["Basin"].classes_))    if "Basin"    in encoders else [],
        "seasons":   sorted(list(encoders["Season"].classes_))   if "Season"   in encoders else [],
    }
