# 💧 India Water Quality Portal

**Live demo:** `https://india-water-quality-portal.onrender.com` *(after deployment)*

AI-powered citizen platform to check district-level water quality, get ML predictions,
raise complaints to State Pollution Control Boards, and escalate to national authorities.

---

## 🚀 Deploy in 10 Minutes (Free — No Credit Card)

### STEP 1 — Put this project on GitHub

1. Go to **github.com** → Sign in → Click **"New repository"**
2. Name it: `india-water-quality-portal`
3. Set to **Public** → Click **"Create repository"**
4. Upload all files from this folder:
   - Click **"uploading an existing file"**
   - Drag and drop **everything** in this folder
   - Click **"Commit changes"**

---

### STEP 2 — Deploy backend on Render (Free)

1. Go to **render.com** → Sign up with GitHub
2. Click **"New +"** → **"Web Service"**
3. Click **"Connect a repository"** → select `india-water-quality-portal`
4. Fill in these settings:

| Field | Value |
|-------|-------|
| **Name** | `india-water-quality-portal` |
| **Region** | Singapore (closest to India) |
| **Branch** | `main` |
| **Runtime** | `Python 3` |
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` |
| **Instance Type** | `Free` |

5. Click **"Create Web Service"**
6. Wait ~3 minutes for the build to finish
7. Your live URL will appear at the top: `https://india-water-quality-portal.onrender.com`

> ✅ **That's it!** The backend serves the frontend too — one URL for everything.

---

### STEP 3 — Test your live deployment

Open your browser and visit:

```
https://india-water-quality-portal.onrender.com          ← Portal homepage
https://india-water-quality-portal.onrender.com/health   ← Health check
https://india-water-quality-portal.onrender.com/api/docs ← API documentation
```

> **Note:** Free Render instances sleep after 15 minutes of inactivity.
> First request after sleep takes ~30 seconds to wake up. This is normal on the free plan.

---

## 📁 Project Structure

```
water-quality-portal/
├── backend/
│   ├── main.py                  ← FastAPI app (all API routes + serves frontend)
│   ├── build_district_data.py   ← Script: CSV → district_water_data.json
│   └── requirements.txt
├── frontend/
│   ├── index.html               ← 5-tab portal UI
│   ├── css/style.css            ← Full design system
│   └── js/
│       ├── app.js               ← Core UI + API calls + gauge animation
│       └── export.js            ← Export tab: CSV/JSON/TSV download
├── model/
│   ├── water_quality_model.pkl  ← Trained Hist Gradient Boosting model
│   ├── label_encoders.pkl       ← Categorical encoders
│   └── train_model.py           ← Training script (re-run if needed)
├── data/
│   └── district_water_data.json ← 391 districts, 30 states, 12 parameters
├── render.yaml                  ← Render auto-deploy config
├── Procfile                     ← Process definition
├── runtime.txt                  ← Python version
└── requirements.txt             ← Python dependencies
```

---

## 🖥️ Run Locally

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Start server
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

# 3. Open browser
# http://localhost:8000
```

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check + model status |
| GET | `/api/states` | All 30 states |
| GET | `/api/districts/{state}` | Districts for a state |
| GET | `/api/quality/{state}/{district}` | Water quality data, alerts, recommendations |
| POST | `/api/predict` | Predict Dissolved Oxygen from chemical inputs |
| POST | `/api/complaint` | Register complaint → SPCB routing |
| GET | `/api/export/all` | Full 391-district dataset (JSON) |
| GET | `/api/encoders` | Valid River/Basin values for prediction |
| GET | `/api/docs` | Interactive Swagger API docs |

---

## 🔬 Model Performance

| Model | R² | MAE | RMSE |
|-------|----|-----|------|
| Linear Regression | 0.0135 | 1.3486 | 4.3143 |
| Random Forest | 0.1273 | 1.0084 | 4.0578 |
| **Hist Gradient Boosting ⭐** | **0.1548** | **1.0979** | **3.9932** |

Trained on 96,510 records from the CWC/CGWB national monitoring dataset.

---

## 🌐 Features

- **Water Quality Tab** — 391 districts · Animated DO gauge · 8 parameter bars · Alerts · Recommendations
- **ML Prediction Tab** — Real-time Dissolved Oxygen prediction from 16 chemical features
- **Raise Complaint Tab** — Routes to all 30 State Pollution Control Boards · Email + phone validation
- **Report to Authority Tab** — CPCB · NGT · NRCD · CPGRAMS escalation guidance
- **Export Data Tab** — CSV / JSON / TSV download · 12 parameter checkboxes · Live preview

---

## 📊 Data Source

Central Water Commission (CWC) + Central Ground Water Board (CGWB)
National Water Quality Monitoring Programme (NWQMP)
Ministry of Jal Shakti, Government of India
