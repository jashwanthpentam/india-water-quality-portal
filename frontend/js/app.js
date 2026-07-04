/**
 * India Water Quality Portal  ·  app.js
 * All UI logic — tab switching, API calls, gauge animation, complaint form
 */

"use strict";

// ── CONFIG ──────────────────────────────────────────────────────────────────
// Auto-detect: same-origin /api works for both local dev and Render production
const API = "/api";

// ── DOM REFS ────────────────────────────────────────────────────────────────
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

// ── STATE ───────────────────────────────────────────────────────────────────
let STATES    = [];
let DISTRICTS = {};          // state → [district, …]
let currentData = null;

// ── UTILITIES ────────────────────────────────────────────────────────────────
const fmt = (v, dp = 2) =>
  v == null ? "N/A" : Number(v).toFixed(dp);

const scoreColor = s =>
  ({ good: "#1E8E3E", warn: "#B06000", bad: "#C62828", unknown: "#8EA0B4" })[s] ?? "#8EA0B4";

const scoreClass = s => s === "good" ? "good" : s === "warn" ? "warn" : "bad";

function toast(msg, type = "info", dur = 3600) {
  const c   = document.getElementById("toast-container");
  const el  = document.createElement("div");
  const icon = { success: "✅", error: "❌", info: "ℹ️" }[type] ?? "ℹ️";
  el.className = `toast toast--${type}`;
  el.innerHTML = `<span>${icon}</span><span>${msg}</span>`;
  c.appendChild(el);
  setTimeout(() => el.remove(), dur);
}

// ── TAB SWITCHING ────────────────────────────────────────────────────────────
function initTabs() {
  $$(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      $$(".tab-btn").forEach(b => b.classList.remove("is-active"));
      $$(".tab-panel").forEach(p => p.classList.remove("is-active"));
      btn.classList.add("is-active");
      document.getElementById(`panel-${target}`).classList.add("is-active");
    });
  });
}

// ── LOAD STATES ──────────────────────────────────────────────────────────────
async function loadStates() {
  try {
    const res  = await fetch(`${API}/states`);
    const data = await res.json();
    STATES     = data.states;

    const selectors = ["#q-state", "#c-state", "#p-state"];
    selectors.forEach(sel => {
      const el = $(sel);
      if (!el) return;
      el.innerHTML = '<option value="">Select state…</option>';
      STATES.forEach(s => {
        const o = document.createElement("option");
        o.value = s; o.textContent = s.replace(/_/g, " ");
        el.appendChild(o);
      });
    });
  } catch (e) {
    toast("Could not load states. Is the backend running?", "error");
    console.error(e);
  }
}

// ── LOAD DISTRICTS ───────────────────────────────────────────────────────────
async function loadDistricts(state, selectEl) {
  if (!state) {
    selectEl.innerHTML = '<option value="">Select district…</option>';
    selectEl.disabled = true;
    return;
  }
  if (DISTRICTS[state]) {
    populateDistrictSelect(selectEl, DISTRICTS[state]);
    return;
  }
  try {
    const res  = await fetch(`${API}/districts/${encodeURIComponent(state)}`);
    const data = await res.json();
    DISTRICTS[state] = data.districts;
    populateDistrictSelect(selectEl, data.districts);
  } catch (e) {
    toast("Could not load districts.", "error");
  }
}

function populateDistrictSelect(el, districts) {
  el.innerHTML = '<option value="">Select district…</option>';
  districts.forEach(d => {
    const o = document.createElement("option");
    o.value = d; o.textContent = d;
    el.appendChild(o);
  });
  el.disabled = false;
}

// ── QUALITY TAB ──────────────────────────────────────────────────────────────
function initQualityTab() {
  const stateEl    = document.getElementById("q-state");
  const distEl     = document.getElementById("q-district");
  const emptyEl    = document.getElementById("q-empty");
  const resultEl   = document.getElementById("q-result");

  stateEl?.addEventListener("change", async () => {
    distEl.innerHTML = '<option value="">Loading…</option>';
    distEl.disabled  = true;
    await loadDistricts(stateEl.value, distEl);
    emptyEl.style.display  = "block";
    resultEl.style.display = "none";
  });

  distEl?.addEventListener("change", () => {
    if (stateEl.value && distEl.value) {
      fetchQuality(stateEl.value, distEl.value);
    }
  });
}

async function fetchQuality(state, district) {
  const emptyEl  = document.getElementById("q-empty");
  const resultEl = document.getElementById("q-result");

  emptyEl.style.display  = "none";
  resultEl.style.display = "none";
  resultEl.style.opacity = "0";

  try {
    const res  = await fetch(`${API}/quality/${encodeURIComponent(state)}/${encodeURIComponent(district)}`);
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    currentData = data;
    renderQuality(data);
    resultEl.style.display = "block";
    requestAnimationFrame(() => {
      resultEl.style.transition = "opacity .35s ease";
      resultEl.style.opacity    = "1";
      animateParamBars();
      animateDOGauge(data.params.do ?? 0);
    });
  } catch (e) {
    toast("Failed to load water quality data.", "error");
    emptyEl.style.display = "block";
    console.error(e);
  }
}

function renderQuality(d) {
  const wqi = d.wqi;

  // ── Hero banner
  const banner = document.getElementById("hero-banner");
  banner.className = `hero-banner hero-banner--${wqi.toLowerCase()}`;
  document.getElementById("hero-title").textContent = d.district;
  document.getElementById("hero-wqi").textContent   = `${wqi} Quality`;
  document.getElementById("hero-samples").textContent = `${(d.samples||0).toLocaleString()} measurements`;

  const meta = document.getElementById("hero-meta");
  const rivers = (d.rivers || []).filter(r => r && r !== "-").join(", ");
  meta.innerHTML = `<span class="hero-chip">📍 ${d.state}</span>${rivers ? `<span class="hero-chip">🌊 ${rivers}</span>` : ""}`;

  // ── DO gauge context
  const doVal  = d.params.do;
  const doScore = d.param_scores?.do ?? "unknown";
  document.getElementById("do-context-title").textContent =
    doVal == null ? "Dissolved Oxygen — No Data" :
    doScore === "good" ? "Water is Oxygen-Rich" :
    doScore === "warn" ? "Moderate Oxygen Stress" :
    "⚠️ Critical Oxygen Depletion";

  document.getElementById("do-context-body").textContent =
    doVal == null ? "Dissolved oxygen data is not available for this district." :
    doScore === "good"
      ? `DO at ${fmt(doVal)} mg/L is within the ideal range (≥6 mg/L). Healthy aquatic ecosystem with good biodiversity potential.`
    : doScore === "warn"
      ? `DO at ${fmt(doVal)} mg/L is below the recommended 6 mg/L. Sensitive species may experience stress from organic loading or low flow.`
    : `DO at ${fmt(doVal)} mg/L indicates severe hypoxia. Fish kills are likely. This usually means heavy organic pollution or untreated sewage discharge.`;

  // DO mini cards
  const miniGrid = document.getElementById("do-mini-grid");
  const minis = [
    { key: "ph",  label: "pH",       hint: "Ideal 6.5–8.5" },
    { key: "tds", label: "TDS",      hint: "Good <500 mg/L" },
    { key: "nh3", label: "Ammonia-N",hint: "Good <0.5 mg/L" },
    { key: "fe",  label: "Iron",     hint: "Good <1.0 mg/L" },
  ];
  miniGrid.innerHTML = minis.map(m => {
    const v  = d.params[m.key];
    const sc = d.param_scores?.[m.key] ?? "unknown";
    return `<div class="do-mini-card">
      <div class="do-mini-card__label">${m.label}</div>
      <div class="do-mini-card__val" style="color:${scoreColor(sc)}">${fmt(v, m.key === "nh3" ? 3 : 2)}</div>
      <div class="do-mini-card__hint">${m.hint}</div>
    </div>`;
  }).join("");

  // ── Parameter bars
  const PARAMS = [
    { key: "tds",  label: "Total Dissolved Solids", unit: "mg/L", max: 1500 },
    { key: "cl",   label: "Chloride",               unit: "mg/L", max: 500  },
    { key: "hard", label: "Total Hardness",         unit: "mg/L", max: 600  },
    { key: "so4",  label: "Sulphate",               unit: "mg/L", max: 400  },
    { key: "nh3",  label: "Ammonia-N",              unit: "mg/L", max: 2    },
    { key: "fe",   label: "Iron",                   unit: "mg/L", max: 10   },
  ];
  const BADGE_TEXT = { good: "✓ Safe", warn: "⚠ Caution", bad: "✗ Exceeds Limit", unknown: "— No Data" };

  document.getElementById("param-rows").innerHTML = PARAMS.map(p => {
    const v   = d.params[p.key];
    const sc  = d.param_scores?.[p.key] ?? "unknown";
    const pct = v != null ? Math.min(100, (v / p.max) * 100) : 0;
    return `<div class="param-row">
      <div class="param-name">${p.label}</div>
      <div class="param-bar-track">
        <div class="param-bar-fill param-bar-fill--${sc === "unknown" ? "good" : sc}" style="width:0" data-pct="${pct}"></div>
      </div>
      <div class="param-right">
        <span class="param-value">${v != null ? fmt(v, 2) + " " + p.unit : "N/A"}</span>
        <span class="param-badge param-badge--${sc === "unknown" ? "warn" : sc}">${BADGE_TEXT[sc] ?? "—"}</span>
      </div>
    </div>`;
  }).join("");

  // ── Minerals
  const MINERALS = [
    { key: "ca",  label: "Calcium",    color: "#1a73e8" },
    { key: "mg",  label: "Magnesium",  color: "#00897b" },
    { key: "na",  label: "Sodium",     color: "#7b1fa2" },
    { key: "alk", label: "Alkalinity", color: "#f57c00" },
  ];
  document.getElementById("mineral-grid").innerHTML = MINERALS.map(m => {
    const v = d.params[m.key];
    return `<div class="mineral-card">
      <div class="mineral-card__name">${m.label}</div>
      <div class="mineral-card__val" style="color:${m.color}">
        ${v != null ? fmt(v, 1) : "N/A"}<span class="mineral-card__unit"> mg/L</span>
      </div>
    </div>`;
  }).join("");

  // ── Alerts
  const alertsEl = document.getElementById("alerts-list");
  const ALERT_ICONS = { critical: "🔴", warning: "🟡", safe: "✅" };
  alertsEl.innerHTML = (d.alerts || []).map(a =>
    `<div class="alert-item alert-item--${a.level === "warning" ? "warning" : a.level === "safe" ? "safe" : "critical"}">
      <div class="alert-item__icon">${ALERT_ICONS[a.level] ?? "ℹ️"}</div>
      <div>
        <div class="alert-item__title">${a.param}</div>
        <div class="alert-item__body">${a.message}</div>
      </div>
    </div>`
  ).join("");

  // ── Recommendations
  document.getElementById("recs-list").innerHTML = (d.recommendations || []).map((r, i) =>
    `<div class="rec-item">
      <div class="rec-num">${i + 1}</div>
      <div class="rec-text">${r}</div>
    </div>`
  ).join("");
}

// ── DO GAUGE ANIMATION ───────────────────────────────────────────────────────
function animateDOGauge(doVal) {
  const arc    = document.getElementById("gauge-arc");
  const dot    = document.getElementById("gauge-dot");
  const valTxt = document.getElementById("gauge-val");
  const status = document.getElementById("do-status-label");

  if (!arc) return;
  const TOTAL  = 204;
  const pct    = Math.min(1, doVal / 15);
  const offset = TOTAL - TOTAL * pct;

  arc.style.strokeDasharray  = TOTAL;
  arc.style.strokeDashoffset = TOTAL;

  requestAnimationFrame(() => {
    arc.style.transition       = "stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)";
    arc.style.strokeDashoffset = offset;
  });

  // Animate dot along arc
  setTimeout(() => {
    const angle = Math.PI + Math.PI * pct;
    const cx    = 80 + 65 * Math.cos(angle);
    const cy    = 90 + 65 * Math.sin(angle);
    dot.setAttribute("cx", cx.toFixed(2));
    dot.setAttribute("cy", cy.toFixed(2));
  }, 50);

  valTxt.textContent = doVal != null ? doVal.toFixed(2) : "N/A";

  const doScore = doVal == null ? "unknown"
    : doVal >= 6 ? "good" : doVal >= 4 ? "warn" : "bad";
  const labels = { good: "🟢 Excellent",  warn: "🟡 Moderate",  bad: "🔴 Critical", unknown: "— No Data" };
  const colors = { good: "#1E8E3E", warn: "#B06000", bad: "#C62828", unknown: "#8EA0B4" };

  status.textContent  = labels[doScore];
  status.style.color  = colors[doScore];
}

// ── PARAM BAR ANIMATION ──────────────────────────────────────────────────────
function animateParamBars() {
  $$(".param-bar-fill").forEach(bar => {
    const pct = bar.dataset.pct;
    requestAnimationFrame(() => {
      bar.style.transition = "width .9s cubic-bezier(.4,0,.2,1)";
      bar.style.width      = `${pct}%`;
    });
  });
}

// ── ML PREDICT TAB ───────────────────────────────────────────────────────────
function initPredictTab() {
  const stateEl = document.getElementById("p-state");
  const distEl  = document.getElementById("p-district");
  const riverEl = document.getElementById("p-river");
  const basinEl = document.getElementById("p-basin");

  stateEl?.addEventListener("change", async () => {
    distEl.innerHTML = '<option value="">Loading…</option>';
    distEl.disabled = true;
    await loadDistricts(stateEl.value, distEl);

    // Populate rivers and basins from encoder data if available
    populateRiversBasins(stateEl.value);
  });

  document.getElementById("predict-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    await runPrediction();
  });
}

async function populateRiversBasins(state) {
  // Try fetching from backend encoders endpoint
  try {
    const res  = await fetch(`${API}/encoders`);
    const data = await res.json();
    if (data.rivers) {
      const riverEl = document.getElementById("p-river");
      riverEl.innerHTML = '<option value="">Select river…</option>';
      data.rivers.forEach(r => {
        const o = document.createElement("option"); o.value = o.textContent = r;
        riverEl.appendChild(o);
      });
    }
  } catch { /* encoders endpoint optional */ }
}

async function runPrediction() {
  const btn       = document.getElementById("predict-btn");
  const resultEl  = document.getElementById("predict-result");

  const body = {
    state:     document.getElementById("p-state").value,
    district:  document.getElementById("p-district").value,
    river:     document.getElementById("p-river").value || "GANGA",
    basin:     document.getElementById("p-basin").value || "GANGA",
    latitude:  parseFloat(document.getElementById("p-lat").value)  || 22.0,
    longitude: parseFloat(document.getElementById("p-lon").value)  || 78.0,
    month:     parseInt(document.getElementById("p-month").value)   || 6,
    ph:        parseFloat(document.getElementById("p-ph").value),
    tds:       parseFloat(document.getElementById("p-tds").value),
    chloride:  parseFloat(document.getElementById("p-cl").value),
    calcium:   parseFloat(document.getElementById("p-ca").value),
    magnesium: parseFloat(document.getElementById("p-mg").value),
    sodium:    parseFloat(document.getElementById("p-na").value),
    sulphate:  parseFloat(document.getElementById("p-so4").value),
  };

  btn.classList.add("is-loading");
  resultEl.style.display = "none";

  try {
    const res  = await fetch(`${API}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Prediction failed");
    }
    const data = await res.json();
    const colorMap = { green: "good", amber: "warn", red: "bad" };
    resultEl.className = `predict-result predict-result--${colorMap[data.color] ?? "warn"}`;
    resultEl.style.display = "block";
    resultEl.innerHTML = `
      <div class="predict-result__val" style="color:${scoreColor(colorMap[data.color] ?? 'warn')}">${data.predicted_do} mg/L</div>
      <div class="predict-result__status">${data.status}</div>
      <div class="predict-result__desc">${data.description}</div>`;
  } catch (e) {
    toast(e.message, "error");
    resultEl.style.display = "none";
  } finally {
    btn.classList.remove("is-loading");
  }
}

// ── COMPLAINT TAB ────────────────────────────────────────────────────────────
function initComplaintTab() {
  const stateEl = document.getElementById("c-state");
  const distEl  = document.getElementById("c-district");

  stateEl?.addEventListener("change", async () => {
    distEl.innerHTML = '<option value="">Loading…</option>';
    distEl.disabled  = true;
    await loadDistricts(stateEl.value, distEl);
    await loadBoardInfo(stateEl.value);
  });

  // Real-time email validation
  const emailEl = document.getElementById("c-email");
  emailEl?.addEventListener("blur", () => validateEmailField(emailEl));

  // Real-time phone validation
  const phoneEl = document.getElementById("c-phone");
  phoneEl?.addEventListener("input", () => {
    const digits = phoneEl.value.replace(/\D/g, "");
    const field  = phoneEl.closest(".field");
    const err    = field.querySelector(".field__error");
    if (phoneEl.value && digits.length < 10) {
      field.classList.add("field--error");
      if (err) err.textContent = "Phone must be at least 10 digits";
    } else {
      field.classList.remove("field--error");
    }
  });

  document.getElementById("complaint-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    if (!validateComplaintForm()) return;
    await submitComplaint();
  });
}

function validateEmailField(el) {
  const pattern = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  const fake    = ["test.com","example.com","fake.com","noemail.com","none.com","abc.com","xyz.com"];
  const field   = el.closest(".field");
  const err     = field?.querySelector(".field__error");
  const domain  = el.value.split("@")[1]?.toLowerCase();

  let msg = "";
  if (!pattern.test(el.value))        msg = "Enter a valid email (e.g. name@gmail.com)";
  else if (fake.includes(domain))     msg = `"${domain}" is not a valid email domain`;

  if (msg) {
    field?.classList.add("field--error");
    if (err) err.textContent = msg;
    return false;
  }
  field?.classList.remove("field--error");
  return true;
}

function validateComplaintForm() {
  let valid = true;

  const required = [
    { id: "c-state",   msg: "Please select a state" },
    { id: "c-name",    msg: "Please enter your full name (min 3 characters)" },
    { id: "c-email",   msg: "Please enter a valid email address" },
    { id: "c-phone",   msg: "Please enter a valid phone number" },
    { id: "c-issue",   msg: "Please select an issue type" },
    { id: "c-desc",    msg: "Please describe the issue (min 20 characters)" },
  ];

  required.forEach(({ id, msg }) => {
    const el    = document.getElementById(id);
    const field = el?.closest(".field");
    const err   = field?.querySelector(".field__error");
    if (!el?.value.trim()) {
      field?.classList.add("field--error");
      if (err) err.textContent = msg;
      valid = false;
    } else {
      field?.classList.remove("field--error");
    }
  });

  // Extra: email deep validation
  const emailEl = document.getElementById("c-email");
  if (emailEl?.value && !validateEmailField(emailEl)) valid = false;

  // Extra: name length
  const nameEl  = document.getElementById("c-name");
  if (nameEl?.value.trim().length < 3) {
    nameEl.closest(".field")?.classList.add("field--error");
    valid = false;
  }

  // Extra: description length
  const descEl = document.getElementById("c-desc");
  if (descEl?.value.trim().length < 20) {
    const field = descEl.closest(".field");
    const err   = field?.querySelector(".field__error");
    field?.classList.add("field--error");
    if (err) err.textContent = "Please describe the issue in at least 20 characters";
    valid = false;
  }

  return valid;
}

async function loadBoardInfo(state) {
  const box = document.getElementById("board-info-box");
  if (!state) { box.classList.remove("is-visible"); return; }
  try {
    const res  = await fetch(`${API}/quality/${encodeURIComponent(state)}/PLACEHOLDER`)
      .catch(() => null);
    // Just load board from the complaint response later
    // For now show from embedded data
    showBoardInfo(state);
  } catch { showBoardInfo(state); }
}

// Embedded board data for instant display without API round-trip
const BOARD_QUICK = {
  "ANDHRA PRADESH":    { name:"AP Pollution Control Board",     phone:"0866-2973345", email:"member@appcb.ap.gov.in",       url:"https://pcb.ap.gov.in" },
  "ARUNACHAL PRADESH": { name:"Arunachal Pradesh PCB",          phone:"0360-2291168", email:"appcb2017@gmail.com",          url:"https://appcb.nic.in" },
  "ASSAM":             { name:"Assam Pollution Control Board",  phone:"0361-2453745", email:"pcboard@satyam.net.in",        url:"https://pcb.assam.gov.in" },
  "BIHAR":             { name:"Bihar State PCB",                phone:"0612-2504983", email:"biharpcb@gmail.com",           url:"https://bspcb.bihar.gov.in" },
  "CHHATTISGARH":      { name:"Chhattisgarh CECB",             phone:"0771-2512220", email:"hocecb@gmail.com",             url:"https://enviscecb.org" },
  "DELHI":             { name:"Delhi Pollution Control Committee",phone:"011-23890788",email:"dpcc-delhi@nic.in",           url:"https://dpcc.delhigovt.nic.in" },
  "GUJARAT":           { name:"Gujarat PCB",                    phone:"079-27563372", email:"info@gpcb.gov.in",             url:"https://gpcb.gujarat.gov.in" },
  "HARYANA":           { name:"Haryana State PCB",              phone:"0172-2584313", email:"hspcb@gov.in",                 url:"https://hspcb.gov.in" },
  "HIMACHAL PRADESH":  { name:"HP State PCB",                   phone:"0172-2563187", email:"hppcb-panchkula@nic.in",      url:"https://hppcb.gov.in" },
  "JAMMU & KASHMIR":   { name:"J&K Pollution Control Committee",phone:"0191-2567010", email:"jkpcc@nic.in",                url:"https://jkpcc.nic.in" },
  "JHARKHAND":         { name:"Jharkhand State PCB",            phone:"0651-2401443", email:"jspcb@nic.in",                 url:"https://jspcb.org.in" },
  "KARNATAKA":         { name:"Karnataka State PCB",            phone:"080-22258323", email:"kspcb@bsnl.in",               url:"https://kspcb.karnataka.gov.in" },
  "KERALA":            { name:"Kerala State PCB",               phone:"0471-2324236", email:"chairman@keralapcb.nic.in",   url:"https://www.keralapcb.nic.in" },
  "MADHYA PRADESH":    { name:"MP Pollution Control Board",     phone:"0755-2557692", email:"mppcb@nic.in",                url:"https://mppcb.nic.in" },
  "MAHARASHTRA":       { name:"Maharashtra PCB",                phone:"022-26592024", email:"mpcbmum@mpcb.gov.in",         url:"https://mpcb.gov.in" },
  "MANIPUR":           { name:"Manipur State PCB",              phone:"0385-2450177", email:"spboard_mnp@yahoo.co.in",     url:"https://mspcb.gov.in" },
  "MEGHALAYA":         { name:"Meghalaya State PCB",            phone:"0364-2227891", email:"mspcb@meg.nic.in",            url:"https://mspcb.gov.in" },
  "MIZORAM":           { name:"Mizoram Pollution Control Board",phone:"0389-2337491", email:"mpcb_mizoram@nic.in",         url:"https://mpcb.mizoram.gov.in" },
  "ODISHA":            { name:"Odisha State PCB",               phone:"0674-2547074", email:"ospcb.bhubaneswar@gmail.com", url:"https://ospcboard.org" },
  "PUDUCHERRY":        { name:"Puducherry Pollution Control Committee",phone:"0413-2200423",email:"spcb-pon@nic.in",       url:"https://www.puduvaispcb.gov.in" },
  "PUNJAB":            { name:"Punjab Pollution Control Board", phone:"0175-2217320", email:"ppcb@punjabgov.in",           url:"https://ppcb.punjab.gov.in" },
  "RAJASTHAN":         { name:"Rajasthan State PCB",            phone:"0141-2706021", email:"rspcb@nic.in",               url:"https://www.environment.rajasthan.gov.in" },
  "SIKKIM":            { name:"Sikkim State PCB",               phone:"03592-281742", email:"spcbsikkim@gmail.com",        url:"https://spcb.sikkim.gov.in" },
  "TAMIL NADU":        { name:"Tamil Nadu PCB",                 phone:"044-22353134", email:"tnpcb@tnpcb.gov.in",          url:"https://www.tnpcb.gov.in" },
  "TELANGANA":         { name:"Telangana State PCB",            phone:"040-23358770", email:"webmaster@tspcb.gov.in",      url:"https://tspcb.cgg.gov.in" },
  "TRIPURA":           { name:"Tripura Pollution Control Board",phone:"0381-2315877", email:"tpcbagartala@gmail.com",      url:"https://tpcb.nic.in" },
  "UTTAR PRADESH":     { name:"UP Pollution Control Board",     phone:"0522-2740937", email:"uppcb@up.nic.in",             url:"https://uppcb.com" },
  "UTTARAKHAND":       { name:"UEPPCB Uttarakhand",             phone:"0135-2660998", email:"ueppcb@gmail.com",            url:"https://ueppcb.uk.gov.in" },
  "WEST BENGAL":       { name:"West Bengal PCB",                phone:"033-23378011", email:"wbpcb@wbpcb.gov.in",          url:"https://wbpcb.gov.in" },
};

function showBoardInfo(state) {
  const b = BOARD_QUICK[state.toUpperCase()];
  if (!b) return;
  const box = document.getElementById("board-info-box");
  document.getElementById("board-name").textContent     = `Your complaint goes to: ${b.name}`;
  document.getElementById("board-phone").textContent    = `📞 ${b.phone}`;
  document.getElementById("board-email").innerHTML      = `✉️ <a href="mailto:${b.email}" target="_blank">${b.email}</a>`;
  document.getElementById("board-website").innerHTML    = `🌐 <a href="${b.url}" target="_blank" rel="noopener">${b.url.replace("https://","")}</a>`;
  box.classList.add("is-visible");
}

async function submitComplaint() {
  const btn      = document.getElementById("complaint-btn");
  const successEl = document.getElementById("complaint-success");
  const errorEl   = document.getElementById("complaint-error");

  btn.classList.add("is-loading");
  successEl.classList.remove("is-visible");
  errorEl.classList.remove("is-visible");

  const body = {
    name:        document.getElementById("c-name").value.trim(),
    email:       document.getElementById("c-email").value.trim(),
    phone:       document.getElementById("c-phone").value.trim(),
    state:       document.getElementById("c-state").value,
    district:    document.getElementById("c-district").value || document.getElementById("c-state").value,
    issue_type:  document.getElementById("c-issue").value,
    description: document.getElementById("c-desc").value.trim(),
  };

  try {
    const res  = await fetch(`${API}/complaint`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail?.[0]?.msg ?? err.detail ?? "Submission failed");
    }
    const data = await res.json();

    document.getElementById("success-ref").textContent = data.reference_id;
    document.getElementById("success-board").textContent = data.board.name;
    document.getElementById("success-steps").innerHTML  =
      (data.next_steps || []).map((s, i) =>
        `<li><span class="step-num">${i + 1}</span>${s}</li>`
      ).join("");
    successEl.classList.add("is-visible");
    successEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    toast("Complaint registered successfully!", "success");
    document.getElementById("complaint-form").reset();
    document.getElementById("board-info-box").classList.remove("is-visible");
  } catch (e) {
    errorEl.textContent = e.message;
    errorEl.classList.add("is-visible");
    toast(e.message, "error");
  } finally {
    btn.classList.remove("is-loading");
  }
}

// ── BOOT ────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  initTabs();
  await loadStates();
  initQualityTab();
  initPredictTab();
  initComplaintTab();
  console.log("💧 Water Quality Portal v2.0 ready");
});
