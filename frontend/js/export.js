/**
 * India Water Quality Portal  ·  export.js
 * Handles dataset export: CSV, JSON, TSV, print, clipboard
 */

"use strict";

// ── CONFIG ──────────────────────────────────────────────────────────────────
// Auto-detect: same-origin /api works for both local dev and Render production
const API_BASE = "/api";

// Full parameter definition list
const EXPORT_PARAMS = [
  { key: "do",   label: "Dissolved Oxygen (mg/L)",     checked: true  },
  { key: "ph",   label: "pH",                           checked: true  },
  { key: "tds",  label: "Total Dissolved Solids (mg/L)",checked: true  },
  { key: "cl",   label: "Chloride (mg/L)",              checked: true  },
  { key: "hard", label: "Total Hardness (mg/L)",        checked: true  },
  { key: "fe",   label: "Iron (mg/L)",                  checked: true  },
  { key: "nh3",  label: "Ammonia-N (mg/L)",             checked: true  },
  { key: "so4",  label: "Sulphate (mg/L)",              checked: true  },
  { key: "alk",  label: "Total Alkalinity (mg/L)",      checked: false },
  { key: "ca",   label: "Calcium (mg/L)",               checked: false },
  { key: "mg",   label: "Magnesium (mg/L)",             checked: false },
  { key: "na",   label: "Sodium (mg/L)",                checked: false },
  { key: "n",    label: "Sample Count",                 checked: false },
  { key: "wqi",  label: "WQI Classification",           checked: true  },
];

// WQI scoring (mirrors backend logic)
function scoreParam(key, val) {
  if (val == null) return null;
  const limits = {
    do:   { good: 6.0,        warn: 4.0 },
    ph:   { good: [6.5, 8.5], warn: [6.0, 9.0] },
    tds:  { good: 500,        warn: 1000 },
    cl:   { good: 250,        warn: 500 },
    nh3:  { good: 0.5,        warn: 1.0 },
    fe:   { good: 1.0,        warn: 5.0 },
    hard: { good: 300,        warn: 500 },
    so4:  { good: 200,        warn: 400 },
  };
  const L = limits[key];
  if (!L) return "good";
  if (key === "ph") {
    if (val >= L.good[0] && val <= L.good[1]) return "good";
    if (val >= L.warn[0] && val <= L.warn[1]) return "warn";
    return "bad";
  }
  if (key === "do") return val >= L.good ? "good" : val >= L.warn ? "warn" : "bad";
  return val <= L.good ? "good" : val <= L.warn ? "warn" : "bad";
}

function calcWQI(d) {
  const keys = ["do", "ph", "tds", "cl", "nh3"];
  let bad = 0, warn = 0;
  keys.forEach(k => {
    const s = scoreParam(k, d[k]);
    if (s === "bad") bad++;
    else if (s === "warn") warn++;
  });
  if (bad >= 2) return "Poor";
  if (bad >= 1 || warn >= 2) return "Fair";
  return "Good";
}

// ── STATE ───────────────────────────────────────────────────────────────────
let FULL_DATA  = null;   // { STATE: { DISTRICT: {...} } }
let FLAT_ROWS  = [];     // flat array of rows after filter

// ── INIT ────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  buildParamCheckboxes();
  loadExportStates();

  document.getElementById("ex-state")?.addEventListener("change", refreshPreview);
  document.getElementById("ex-format")?.addEventListener("change", refreshPreview);
  document.querySelectorAll(".export-param-check").forEach(cb =>
    cb.addEventListener("change", refreshPreview)
  );
});

// ── BUILD PARAM CHECKBOXES ───────────────────────────────────────────────────
function buildParamCheckboxes() {
  const container = document.getElementById("param-checkboxes");
  if (!container) return;

  container.innerHTML = EXPORT_PARAMS.map(p => `
    <label class="export-param-item">
      <input type="checkbox" class="export-param-check" value="${p.key}" ${p.checked ? "checked" : ""} />
      <span>${p.label}</span>
    </label>
  `).join("");

  document.querySelectorAll(".export-param-check").forEach(cb =>
    cb.addEventListener("change", refreshPreview)
  );
}

function exportSelectAll(checked) {
  document.querySelectorAll(".export-param-check").forEach(cb => {
    cb.checked = checked;
  });
  refreshPreview();
}
window.exportSelectAll = exportSelectAll;

// ── LOAD STATE OPTIONS ───────────────────────────────────────────────────────
async function loadExportStates() {
  try {
    const res  = await fetch(`${API_BASE}/states`);
    const data = await res.json();
    const sel  = document.getElementById("ex-state");
    if (!sel) return;
    data.states.forEach(s => {
      const o = document.createElement("option");
      o.value = s; o.textContent = s;
      sel.appendChild(o);
    });
    await loadFullData();
    refreshPreview();
  } catch (e) {
    console.error("Export: could not load states", e);
  }
}

// ── LOAD FULL DATASET ────────────────────────────────────────────────────────
async function loadFullData() {
  if (FULL_DATA) return;
  try {
    const res  = await fetch(`${API_BASE}/export/all`);
    if (res.ok) {
      FULL_DATA = await res.json();
    } else {
      // Fallback: build from individual state calls
      FULL_DATA = await buildDataFallback();
    }
  } catch {
    FULL_DATA = await buildDataFallback();
  }
}

// Fallback: fetch each state's districts individually
async function buildDataFallback() {
  const statesRes = await fetch(`${API_BASE}/states`);
  const { states } = await statesRes.json();
  const result = {};

  await Promise.all(states.map(async state => {
    try {
      const dRes = await fetch(`${API_BASE}/districts/${encodeURIComponent(state)}`);
      const { districts } = await dRes.json();
      result[state] = {};
      await Promise.all(districts.map(async district => {
        try {
          const qRes = await fetch(`${API_BASE}/quality/${encodeURIComponent(state)}/${encodeURIComponent(district)}`);
          const q    = await qRes.json();
          result[state][district] = { ...q.params, n: q.samples, rivers: q.rivers, wqi: q.wqi };
        } catch { /* skip bad district */ }
      }));
    } catch { /* skip bad state */ }
  }));

  return result;
}

// ── FLATTEN DATA ─────────────────────────────────────────────────────────────
function flattenData(filterState) {
  if (!FULL_DATA) return [];
  const rows = [];

  for (const [state, districts] of Object.entries(FULL_DATA)) {
    if (filterState && state !== filterState) continue;
    for (const [district, d] of Object.entries(districts)) {
      rows.push({
        state,
        district,
        rivers: Array.isArray(d.rivers) ? d.rivers.join(" | ") : (d.rivers || ""),
        do:     d.do,
        ph:     d.ph,
        tds:    d.tds,
        cl:     d.cl,
        hard:   d.hard,
        fe:     d.fe,
        nh3:    d.nh3,
        so4:    d.so4,
        alk:    d.alk,
        ca:     d.ca,
        mg:     d.mg,
        na:     d.na,
        n:      d.n,
        wqi:    d.wqi || calcWQI(d),
      });
    }
  }

  return rows.sort((a, b) => a.state.localeCompare(b.state) || a.district.localeCompare(b.district));
}

// ── SELECTED PARAMS ───────────────────────────────────────────────────────────
function getSelectedParams() {
  return [...document.querySelectorAll(".export-param-check:checked")].map(cb => cb.value);
}

// ── REFRESH PREVIEW TABLE ─────────────────────────────────────────────────────
function refreshPreview() {
  const filterState  = document.getElementById("ex-state")?.value || "";
  const selectedKeys = getSelectedParams();
  FLAT_ROWS          = flattenData(filterState);

  const count = document.getElementById("export-count");
  if (count) count.textContent = `${FLAT_ROWS.length.toLocaleString()} districts`;

  const stat = document.getElementById("stat-districts");
  if (stat) stat.textContent = FLAT_ROWS.length;

  buildPreviewTable(FLAT_ROWS.slice(0, 10), selectedKeys);
}

function buildPreviewTable(rows, selectedKeys) {
  const thead = document.getElementById("export-thead");
  const tbody = document.getElementById("export-tbody");
  if (!thead || !tbody) return;

  // Fixed columns + selected params
  const fixedCols = ["state", "district", "rivers"];
  const paramDefs = EXPORT_PARAMS.filter(p => selectedKeys.includes(p.key));

  const allCols = [
    { key: "state",    label: "State" },
    { key: "district", label: "District" },
    { key: "rivers",   label: "River(s)" },
    ...paramDefs.map(p => ({ key: p.key, label: p.label })),
  ];

  // Header
  thead.innerHTML = `<tr>${allCols.map(c =>
    `<th class="export-th">${c.label}</th>`
  ).join("")}</tr>`;

  // Body
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${allCols.length}" style="text-align:center;padding:20px;color:var(--text-3)">No data available for this filter.</td></tr>`;
    return;
  }

  const WQI_COLORS = { Good: "#1E8E3E", Fair: "#B06000", Poor: "#C62828" };

  tbody.innerHTML = rows.map(row => `
    <tr class="export-row">
      ${allCols.map(c => {
        const v = row[c.key];
        if (c.key === "wqi") {
          return `<td class="export-td"><span class="export-wqi-badge" style="background:${WQI_COLORS[v] || "#8EA0B4"}20;color:${WQI_COLORS[v] || "#8EA0B4"};border:1px solid ${WQI_COLORS[v] || "#8EA0B4"}40">${v ?? "—"}</span></td>`;
        }
        if (c.key === "state" || c.key === "district") {
          return `<td class="export-td export-td--bold">${v ?? "—"}</td>`;
        }
        const num = typeof v === "number" ? v.toFixed(3).replace(/\.?0+$/, "") : v;
        return `<td class="export-td">${num ?? "—"}</td>`;
      }).join("")}
    </tr>
  `).join("");
}

// ── GENERATE EXPORT DATA ──────────────────────────────────────────────────────
function buildExportRows(rows, selectedKeys) {
  const paramDefs = EXPORT_PARAMS.filter(p => selectedKeys.includes(p.key));
  const headers   = ["State", "District", "River(s)", ...paramDefs.map(p => p.label)];

  const dataRows = rows.map(row => [
    row.state,
    row.district,
    row.rivers,
    ...paramDefs.map(p => {
      const v = row[p.key];
      if (v == null) return "";
      if (typeof v === "number") return v.toFixed(3).replace(/\.?0+$/, "");
      return v;
    }),
  ]);

  return { headers, dataRows };
}

// ── DOWNLOAD ──────────────────────────────────────────────────────────────────
async function downloadExport() {
  const btn    = document.getElementById("export-btn");
  const format = document.getElementById("ex-format")?.value || "csv";
  const selectedKeys = getSelectedParams();

  if (!selectedKeys.length) {
    showToast("Please select at least one parameter to export.", "error");
    return;
  }
  if (!FLAT_ROWS.length) {
    showToast("No data loaded yet. Please wait a moment and try again.", "error");
    return;
  }

  btn?.classList.add("is-loading");

  try {
    const { headers, dataRows } = buildExportRows(FLAT_ROWS, selectedKeys);
    const state  = document.getElementById("ex-state")?.value || "all_states";
    const ts     = new Date().toISOString().slice(0, 10);
    const fname  = `water_quality_${state.toLowerCase().replace(/\s+/g,"_")}_${ts}`;

    if (format === "csv") {
      const csv = [headers, ...dataRows].map(r =>
        r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")
      ).join("\r\n");
      triggerDownload(csv, `${fname}.csv`, "text/csv;charset=utf-8;");

    } else if (format === "tsv") {
      const tsv = [headers, ...dataRows].map(r =>
        r.map(v => String(v ?? "").replace(/\t/g, " ")).join("\t")
      ).join("\r\n");
      triggerDownload(tsv, `${fname}.tsv`, "text/tab-separated-values;charset=utf-8;");

    } else if (format === "json") {
      const paramDefs = EXPORT_PARAMS.filter(p => selectedKeys.includes(p.key));
      const jsonData  = {
        metadata: {
          exported_at:  new Date().toISOString(),
          source:       "CWC / CGWB National Water Quality Monitoring Programme",
          portal:       "India Water Quality Portal v2.0",
          total_districts: FLAT_ROWS.length,
          filter_state: document.getElementById("ex-state")?.value || "All States",
          parameters:   paramDefs.map(p => p.label),
        },
        data: FLAT_ROWS.map(row => {
          const obj = { state: row.state, district: row.district, rivers: row.rivers };
          paramDefs.forEach(p => { obj[p.key] = row[p.key] ?? null; });
          return obj;
        }),
      };
      triggerDownload(JSON.stringify(jsonData, null, 2), `${fname}.json`, "application/json");
    }

    showToast(`Downloaded ${FLAT_ROWS.length} districts as ${format.toUpperCase()}`, "success");
  } catch (e) {
    showToast("Export failed: " + e.message, "error");
    console.error(e);
  } finally {
    btn?.classList.remove("is-loading");
  }
}
window.downloadExport = downloadExport;

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob(["\uFEFF" + content], { type: mimeType }); // BOM for Excel UTF-8
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── COPY JSON TO CLIPBOARD ────────────────────────────────────────────────────
async function copyExportJSON() {
  if (!FLAT_ROWS.length) {
    showToast("No data loaded yet.", "error");
    return;
  }
  const selectedKeys = getSelectedParams();
  const paramDefs    = EXPORT_PARAMS.filter(p => selectedKeys.includes(p.key));
  const preview      = FLAT_ROWS.slice(0, 50).map(row => {
    const obj = { state: row.state, district: row.district };
    paramDefs.forEach(p => { obj[p.key] = row[p.key] ?? null; });
    return obj;
  });

  try {
    await navigator.clipboard.writeText(JSON.stringify(preview, null, 2));
    showToast("First 50 rows copied as JSON to clipboard!", "success");
  } catch {
    showToast("Clipboard access denied. Use Download instead.", "error");
  }
}
window.copyExportJSON = copyExportJSON;

// ── PRINT ─────────────────────────────────────────────────────────────────────
function printExportTable() {
  window.print();
}
window.printExportTable = printExportTable;

// ── TOAST (local helper since export.js loads separately) ─────────────────────
function showToast(msg, type = "info") {
  const c   = document.getElementById("toast-container");
  if (!c) return;
  const el  = document.createElement("div");
  const icon = { success: "✅", error: "❌", info: "ℹ️" }[type] ?? "ℹ️";
  el.className = `toast toast--${type}`;
  el.innerHTML = `<span>${icon}</span><span>${msg}</span>`;
  c.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}
