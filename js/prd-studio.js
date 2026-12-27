/**
 * Page 3: Business Analyst & PRD Studio Controller
 * Parses .pdf, .docx, .doc, .md, .txt -> BA KPIs, Acceptance Criteria,
 * 1:N Star Schema blueprint, Python Faker script, and 10K-50K synthetic CSV.
 */
(function () {
  "use strict";

  const VALID_MODES = ["cloudops", "finance", "consumer"];
  const els = {
    navMainLink: document.getElementById("navMainLink"),
    navLabLink: document.getElementById("navLabLink"),
    prdFileInput: document.getElementById("prdFileInput"),
    prdSampleBtn: document.getElementById("prdSampleBtn"),
    prdInputText: document.getElementById("prdInputText"),
    prdRowCount: document.getElementById("prdRowCount"),
    prdTableCount: document.getElementById("prdTableCount"),
    analyzePrdBtn: document.getElementById("analyzePrdBtn"),
    prdOutputWrap: document.getElementById("prdOutputWrap"),
    prdPlanGrid: document.getElementById("prdPlanGrid"),
    baDeliverablesGrid: document.getElementById("baDeliverablesGrid"),
    prdChartsGrid: document.getElementById("prdChartsGrid"),
    prdChartCountTag: document.getElementById("prdChartCountTag"),
    prdSchemaBox: document.getElementById("prdSchemaBox"),
    prdPyBox: document.getElementById("prdPyBox"),
    copyPrdPyBtn: document.getElementById("copyPrdPyBtn"),
    downloadPrdCsvBtn: document.getElementById("downloadPrdCsvBtn"),
    openInSignalLensBtn: document.getElementById("openInSignalLensBtn"),
    openInLabBtn: document.getElementById("openInLabBtn"),
    prdToast: document.getElementById("prdToast"),
    prdSyncTag: document.getElementById("prdSyncTag"),
    joinModelSummaryTag: document.getElementById("joinModelSummaryTag"),
    joinRelationsList: document.getElementById("joinRelationsList"),
    joinManualBuilder: document.getElementById("joinManualBuilder"),
    joinDimTableSel: document.getElementById("joinDimTableSel"),
    joinDimKeySel: document.getElementById("joinDimKeySel"),
    joinFactKeySel: document.getElementById("joinFactKeySel"),
    applyManualJoinBtn: document.getElementById("applyManualJoinBtn"),
  };

  let lastPrdBlueprint = null;
  let prdChartInstances = [];

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function prettyLabel(name) {
    return String(name || "")
      .replace(/[_-]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
  }

  function showToast(msg) {
    if (!els.prdToast) return;
    els.prdToast.textContent = msg;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      els.prdToast.textContent = "";
    }, 3500);
  }

  function analyzePrdText(rawText, rowTarget, tableTarget) {
    const t = String(rawText || "").toLowerCase();
    const numRows = Math.max(1000, Math.min(50000, Number(rowTarget) || 10000));
    const numTables = Math.max(1, Math.min(100, Number(tableTarget) || 5));

    let domain = "Custom / Enterprise";
    let currency = "$";
    if (/(\binr\b|rupee|₹|\bindia\b|\bindian\b|\bgst\b|\bupi\b)/i.test(t)) currency = "₹";
    else if (/(\brm\b|\bmyr\b|malaysia)/i.test(t)) currency = "RM";
    else if (/(\beur\b|€|\beuro\b)/i.test(t)) currency = "€";
    else if (/(\bgbp\b|£|pound|\buk\b)/i.test(t)) currency = "£";

    // Weighted keyword scoring so primary domain terms beat incidental mentions (e.g. "churn" in an E-commerce BRD)
    const domainRules = [
      { name: "Retail & E-Commerce", primary: /\b(e-?commerce|retail|storefront|marketplace|shopping|merchandise|sku|gm[vs]|pos)\b/gi, secondary: /\b(shop|store|cart|checkout|merchant|orders?|buyers?|catalog)\b/gi },
      { name: "Finance, Banking & Risk", primary: /\b(banking|fintech|loan|lending|credit|invoice|fraud|aml|insurance|claims?|treasury|ledger)\b/gi, secondary: /\b(finance|financial|payments?|interest|default|risk|audit|emi)\b/gi },
      { name: "Healthcare & Clinical", primary: /\b(patient|hospital|clinic|clinical|medical|healthcare|diagnosis|pharmacy|hipe|rcm|ehr|emr)\b/gi, secondary: /\b(health|doctor|treatment|ward|billing|claims?)\b/gi },
      { name: "CloudOps & DevOps", primary: /\b(cloudops|finops|devops|kubernetes|k8s|aws|azure|gcp|rto|rpo|mttr|uptime|backup|sla)\b/gi, secondary: /\b(cloud|server|incident|infra|infrastructure|latency|ec2|s3|rds)\b/gi },
      { name: "HR & Workforce", primary: /\b(workforce|payroll|headcount|hiring|recruiting|talent|hrms|human resources|employee attrition)\b/gi, secondary: /\b(employee|hr|attrition|salary|turnover|tenure|attendance)\b/gi },
      { name: "Supply Chain & Logistics", primary: /\b(supply chain|logistics|warehouse|shipment|freight|fleet|last[- ]mile|fulfillment)\b/gi, secondary: /\b(delivery|inventory|carrier|route|dispatch|stockout)\b/gi },
      { name: "Hospitality & F&B", primary: /\b(restaurant|cuisine|menu|dining|hospitality|hotel|cafe|coffee shop|f&b)\b/gi, secondary: /\b(food|beverage|kitchen|table|takeaway|catering)\b/gi },
      { name: "SaaS & Product Analytics", primary: /\b(saas|mrr|arr|b2b software|trial[- ]to[- ]paid|dau|mau|product analytics|telemetry)\b/gi, secondary: /\b(subscription|cohort|onboarding|feature|retention|churn|active users?)\b/gi },
      { name: "Marketing & CRM", primary: /\b(marketing|campaign|roas|ctr|cpc|cpm|seo|paid search|ad spend|meta ads|google ads)\b/gi, secondary: /\b(ads|leads?|crm|impression|click|acquisition)\b/gi },
      { name: "Telecom & Network", primary: /\b(telecom|5g|broadband|cellular|arpu|tower|isp|roaming)\b/gi, secondary: /\b(network|subscriber|call|bandwidth|sim|plan)\b/gi },
      { name: "Education & EdTech", primary: /\b(edtech|university|curriculum|lms|enrollment|syllabus|classroom|student)\b/gi, secondary: /\b(school|course|learning|exam|grade|faculty)\b/gi },
    ];
    let bestScore = 0;
    domainRules.forEach((rule) => {
      const pHits = (t.match(rule.primary) || []).length;
      const sHits = (t.match(rule.secondary) || []).length;
      const score = pHits * 3 + sHits * 1;
      if (score > bestScore) {
        bestScore = score;
        domain = rule.name;
      }
    });

    const hasGeo = /(region|country|city|state|location|branch|territory|map|geo)/i.test(t);
    const hasFunnel = /(funnel|conversion|stage|signup|checkout|lead|click|bounce)/i.test(t);
    const hasAb = /(a\/b|ab test|variant|control|experiment|channel|campaign)/i.test(t);
    const hasChurn = /(churn|retention|cancel|renewal|subscription|clv|ltv)/i.test(t);

    const metricName =
      domain === "Finance, Banking & Risk"
        ? "Amount"
        : domain === "Healthcare & Clinical"
        ? "Treatment_Cost"
        : domain === "CloudOps & DevOps"
        ? "Cost_USD"
        : domain === "HR & Workforce"
        ? "Monthly_Salary"
        : domain === "SaaS & Product Analytics"
        ? "MRR_Amount"
        : domain === "Supply Chain & Logistics"
        ? "Shipment_Cost"
        : domain === "Retail & E-Commerce" || domain === "Hospitality & F&B"
        ? "Revenue"
        : "Metric_Value";

    const entityName =
      domain === "Finance, Banking & Risk"
        ? "Vendor_Or_Account"
        : domain === "Healthcare & Clinical"
        ? "Department"
        : domain === "CloudOps & DevOps"
        ? "Service"
        : domain === "HR & Workforce"
        ? "Department"
        : domain === "Supply Chain & Logistics"
        ? "Carrier_Or_Route"
        : domain === "Marketing & CRM"
        ? "Campaign"
        : domain === "Retail & E-Commerce" || domain === "Hospitality & F&B"
        ? "Category_Or_Branch"
        : "Business_Entity";

    const columns = [
      { name: "Record_ID", type: "STRING (PK)" },
      { name: "Transaction_Date", type: "DATE (YYYY-MM-DD)" },
      { name: entityName, type: "CATEGORY (DIM)" },
      { name: "Region_City", type: hasGeo ? "GEO (CITY/COUNTRY)" : "SEGMENT (DIM)" },
      { name: "Channel_Variant", type: hasAb ? "EXPERIMENT GROUP (A/B)" : "CHANNEL (DIM)" },
      { name: "Status_Flag", type: "STATUS (Completed/Pending/Risk)" },
      { name: "Quantity_Units", type: "INTEGER" },
      { name: metricName, type: `NUMERIC (${currency})` },
    ];

    const rawCharts = [
      `Monthly / Quarterly ${prettyLabel(metricName)} Trend (Time Intelligence Curve)`,
      `Top ${prettyLabel(entityName)} Performance & Variance (Horizontal Bar)`,
      `${prettyLabel(entityName)} Share Breakdown (Donut Chart)`,
      `${prettyLabel(metricName)} Outlier & Anomaly Scatter`,
    ];
    if (hasGeo) rawCharts.push("Interactive Geo Bubble Map (Region / City / Country)");
    if (hasFunnel) rawCharts.push("Stage / Conversion Funnel");
    if (hasAb) rawCharts.push("Welch's A/B Hypothesis Test (Control vs Variant p-Value)");
    if (hasChurn) rawCharts.push("Retention & Cohort Decay Curve");
    rawCharts.push("Tukey IQR & Z-Score Statistics (Mean, Median, SD, Skewness, Outliers)");
    const charts = rawCharts.map((c, idx) => `${idx + 1}. ${c}`);

    const coreTables = [
      `fact_transactions (${numRows.toLocaleString("en-US")} rows — PK: Record_ID, FK: DateKey, EntityKey, GeoKey)`,
      `dim_date (730 rows — DateKey, Month, Quarter, Year, IsWeekend)`,
      `dim_entity (50 rows — EntityKey, ${entityName}, Tier, Owner)`,
      `dim_geography (120 rows — GeoKey, City, State, Country, Region)`,
      `dim_channel_experiment (10 rows — ChannelKey, Channel_Variant, Campaign)`,
    ];
    const tablesPlan = [];
    for (let i = 0; i < numTables; i++) {
      if (i < coreTables.length) {
        tablesPlan.push(`${i + 1}. ${coreTables[i]}`);
      } else {
        const partIdx = i - coreTables.length + 1;
        tablesPlan.push(`${i + 1}. fact_partition_${String(partIdx).padStart(2, "0")}.csv (monthly/regional shard for scalable ingestion)`);
      }
    }

    const baKpis = [
      `Total ${prettyLabel(metricName)} (${currency}) = SUM(${metricName})`,
      `Average Order / Ticket Value = DIVIDE(SUM(${metricName}), COUNT(Record_ID))`,
      `Flagged Risk / Exception Rate (%) = Flagged Rows / Total Rows × 100`,
      hasAb ? "Experiment Lift (%) = (Mean Variant_B − Mean Control_A) / Mean Control_A × 100" : `Top ${prettyLabel(entityName)} Concentration Share (%)`,
      hasChurn ? "Retention / Completion Rate (%) = Completed / Total × 100" : "MoM Growth (%) = (Current Month − Prior Month) / Prior Month × 100",
    ];

    const acceptanceCriteria = [
      "Primary Key Integrity: Record_ID must be 100% unique & non-null across all partitions.",
      "Referential 1:N Join: Every Fact FK (EntityKey, GeoKey, DateKey) must match >= 98% of Dimension rows.",
      "Client Privacy Gate: Zero PII / real customer data in dev/staging — synthetic Faker dataset only.",
      "Statistical Gate: Outliers flagged via 1.5×IQR Tukey fence & |Z| > 2.5; A/B lift validated at p < 0.05.",
    ];

    return {
      domain,
      currency,
      numRows,
      numTables,
      metricName,
      entityName,
      columns,
      charts,
      tablesPlan,
      baKpis,
      acceptanceCriteria,
      hasGeo,
      hasFunnel,
      hasAb,
      hasChurn,
    };
  }

  function generateDummyRows(bp) {
    const entitiesByDomain = {
      "Finance, Banking & Risk": ["Treasury Ops", "Commercial Lending", "Payment Gateway", "Risk & Audit", "Advisory"],
      "Healthcare & Clinical": ["Cardiology", "Orthopedics", "Outpatient", "Diagnostics", "Emergency"],
      "CloudOps & DevOps": ["Compute-EC2", "Storage-S3", "Managed-RDS", "Serverless-API", "Backup-Vault"],
      "HR & Workforce": ["Engineering", "Sales", "Data & BI", "Operations", "Customer Success"],
      "Supply Chain & Logistics": ["North Hub", "West Freight", "Air Express", "Cold Chain", "Last Mile"],
      "Hospitality & F&B": ["Dine-In", "Takeaway", "Delivery", "Catering", "Beverages"],
      "SaaS & Product Analytics": ["Enterprise Plan", "Pro Tier", "Starter Plan", "Add-On API", "Self-Serve"],
      "Marketing & CRM": ["Paid Search", "Organic SEO", "Social Ads", "Email Lifecycle", "Partner Referral"],
      "Telecom & Network": ["5G Fiber", "Enterprise Leased", "Prepaid Mobile", "Postpaid Family", "Roaming"],
      "Education & EdTech": ["Data Science", "Cloud Engineering", "Product Design", "Leadership", "Bootcamp"],
      "Retail & E-Commerce": ["Electronics", "Apparel", "Home & Kitchen", "Beauty", "Sports"],
      "Custom / Enterprise": ["Unit Alpha", "Unit Beta", "Unit Gamma", "Unit Delta", "Unit Epsilon"],
    };
    const entities = entitiesByDomain[bp.domain] || entitiesByDomain["Custom / Enterprise"];
    const geos =
      bp.currency === "₹"
        ? ["Mumbai", "Delhi", "Bengaluru", "Jaipur", "Hyderabad", "Pune"]
        : bp.currency === "RM"
        ? ["Kuala Lumpur", "Klang", "Subang", "Puchong", "Cheras"]
        : ["New York", "California", "Texas", "London", "India", "Singapore"];
    const channels = bp.hasAb ? ["Control_A", "Variant_B", "Organic", "Paid_Search"] : ["Direct", "Partner", "Organic", "Referral"];
    const statuses = ["Completed", "Completed", "Completed", "Completed", "Pending", "Flagged"];

    const rows = new Array(bp.numRows);
    const startMs = new Date("2025-01-01T00:00:00Z").getTime();
    const spanMs = 365 * 24 * 3600 * 1000;

    for (let i = 0; i < bp.numRows; i++) {
      const d = new Date(startMs + Math.floor((i / bp.numRows) * spanMs));
      const dateStr = d.toISOString().slice(0, 10);
      const ent = entities[i % entities.length];
      const geo = geos[(i * 3) % geos.length];
      const ch = channels[(i * 7) % channels.length];
      const st = statuses[(i * 11) % statuses.length];
      const qty = 1 + (i % 5);
      const isVariant = ch === "Variant_B";
      const isSpike = i % 47 === 0;
      const base = 120 + ((i * 37) % 850) + (isVariant ? 95 : 0);
      const amount = Math.round((isSpike ? base * 2.6 : base) * qty);

      rows[i] = {
        Record_ID: `REC_${String(i + 1).padStart(6, "0")}`,
        Transaction_Date: dateStr,
        [bp.entityName]: ent,
        Region_City: geo,
        Channel_Variant: ch,
        Status_Flag: st,
        Quantity_Units: qty,
        [bp.metricName]: amount,
      };
    }
    return rows;
  }

  function buildPythonFakerScript(bp) {
    const geoList =
      bp.currency === "₹"
        ? `["Mumbai", "Delhi", "Bengaluru", "Jaipur", "Hyderabad", "Pune"]`
        : bp.currency === "RM"
        ? `["Kuala Lumpur", "Klang", "Subang", "Puchong", "Cheras", "Penang"]`
        : `["New York", "California", "Texas", "London", "India", "Singapore"]`;
    return `# Auto-Generated Synthetic Data Generator (${bp.domain})
# Generates ${bp.numTables} relational CSV file(s) with ${bp.numRows.toLocaleString("en-US")}+ client-safe dummy rows
# Run locally: pip install faker pandas numpy

import os, math
import numpy as np
import pandas as pd
from faker import Faker

fake = Faker()
np.random.seed(42)
OUT_DIR = "synthetic_${bp.domain.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_data"
os.makedirs(OUT_DIR, exist_ok=True)

N_ROWS = ${bp.numRows}
N_FILES = ${bp.numTables}

# 1. Dimension Tables (1 Side)
dim_entity = pd.DataFrame({
    "EntityKey": range(1, 6),
    "${bp.entityName}": ["Segment_A", "Segment_B", "Segment_C", "Segment_D", "Segment_E"]
})
dim_geo = pd.DataFrame({
    "GeoKey": range(1, 7),
    "Region_City": ${geoList}
})

if N_FILES >= 2:
    dim_entity.to_csv(f"{OUT_DIR}/dim_entity.csv", index=False)
if N_FILES >= 3:
    dim_geo.to_csv(f"{OUT_DIR}/dim_geo.csv", index=False)

# 2. Partitioned Fact Tables (Many Side: ${bp.numRows} rows)
fact_files = max(1, N_FILES - 2 if N_FILES >= 3 else N_FILES)
chunk = math.ceil(N_ROWS / fact_files)
dates = pd.date_range("2025-01-01", periods=365, freq="D").strftime("%Y-%m-%d").to_numpy()

for p in range(fact_files):
    rows_n = min(chunk, N_ROWS - p * chunk)
    if rows_n <= 0:
        break
    df = pd.DataFrame({
        "Record_ID": [f"REC_{p}_{i:06d}" for i in range(rows_n)],
        "Transaction_Date": np.random.choice(dates, size=rows_n),
        "EntityKey": np.random.randint(1, 6, size=rows_n),
        "GeoKey": np.random.randint(1, 7, size=rows_n),
        "Channel_Variant": np.random.choice(["Control_A", "Variant_B", "Organic"], size=rows_n),
        "Status_Flag": np.random.choice(["Completed", "Completed", "Pending", "Flagged"], size=rows_n),
        "Quantity_Units": np.random.randint(1, 6, size=rows_n),
        "${bp.metricName}": np.round(np.random.lognormal(mean=6.0, sigma=0.6, size=rows_n), 2),
    })
    df.to_csv(f"{OUT_DIR}/fact_transactions_part_{p+1:02d}.csv", index=False)

print(f"Generated {N_ROWS} dummy rows across {N_FILES} file(s) in ./{OUT_DIR}/")`;
  }

  function runPrdAnalysis() {
    if (!els.prdInputText) return;
    const text = els.prdInputText.value.trim();
    if (!text) {
      showToast("Paste a requirement doc or click 'Load Sample BRD' first.");
      return;
    }
    const bp = analyzePrdText(text, els.prdRowCount.value, els.prdTableCount.value);
    lastPrdBlueprint = bp;

    els.prdOutputWrap.style.display = "flex";
    els.prdPlanGrid.innerHTML = [
      { label: "Detected Domain", val: bp.domain, sub: `Currency: ${bp.currency}` },
      { label: "Recommended Files", val: `${bp.numTables} CSV(s)`, sub: bp.numTables > 1 ? "Star Schema (1:N Fact + Dims)" : "Single Flat Fact Table" },
      { label: "Dummy Sample Size", val: `${(bp.numRows / 1000).toFixed(0)}K rows`, sub: "100% client-safe synthetic" },
      { label: "Schema Columns", val: `${bp.columns.length} cols`, sub: "PK, Date, Geo, Experiment, Metric" },
      { label: "Recommended Charts", val: `${bp.charts.length} visuals`, sub: "Auto-mapped to SignalLens" },
      { label: "AI API Cost", val: "₹0", sub: "100% deterministic in-browser" },
    ]
      .map(
        (k) => `
        <article class="ls-kpi">
          <div class="ls-kpi-label">${esc(k.label)}</div>
          <div class="ls-kpi-val">${esc(k.val)}</div>
          <div class="ls-kpi-sub">${esc(k.sub)}</div>
        </article>`
      )
      .join("");

    if (els.baDeliverablesGrid) {
      els.baDeliverablesGrid.innerHTML = `
        <div class="ls-ba-box">
          <h3>Executive Scope &amp; Target KPIs</h3>
          <ul>${bp.baKpis.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </div>
        <div class="ls-ba-box">
          <h3>BA Acceptance Criteria &amp; Governance</h3>
          <ul>${bp.acceptanceCriteria.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </div>`;
    }

    els.prdSchemaBox.textContent = [
      `=== RECOMMENDED TABLES (${bp.numTables} FILE 1:N PLAN) ===`,
      ...bp.tablesPlan,
      "",
      `=== FACT TABLE COLUMNS (${bp.columns.length}) ===`,
      ...bp.columns.map((c) => `- ${c.name} : ${c.type}`),
      "",
      `=== RECOMMENDED CHARTS & ANALYTICS ===`,
      ...bp.charts,
    ].join("\n");

    els.prdPyBox.textContent = buildPythonFakerScript(bp);
    if (els.downloadPrdCsvBtn) {
      els.downloadPrdCsvBtn.textContent = `Download ${(bp.numRows / 1000).toFixed(0)}K Dummy CSV`;
    }
    renderPrdPreviewCharts(bp);
    showToast(`PRD analyzed: ${bp.domain} · ${bp.numTables} files · ${bp.numRows.toLocaleString("en-US")} dummy rows & live charts ready.`);
  }

  function renderPrdPreviewCharts(bp) {
    if (!els.prdChartsGrid || typeof Chart === "undefined") return;
    prdChartInstances.forEach((ch) => { try { ch.destroy(); } catch {} });
    prdChartInstances = [];

    const rows = generateDummyRows(bp);
    const sym = bp.currency || "$";

    // 1. Monthly Trend
    const monthMap = new Map();
    // 2. Entity Totals
    const entMap = new Map();
    // 3. Geo Totals
    const geoMap = new Map();
    // 4. Status / Funnel Counts
    const statusMap = new Map();
    // 5. Channel / Variant Means
    const chMap = new Map();

    rows.forEach((r) => {
      const m = String(r.Transaction_Date || "").slice(0, 7);
      const val = Number(r[bp.metricName]) || 0;
      const ent = r[bp.entityName];
      const geo = r.Region_City;
      const st = r.Status_Flag;
      const ch = r.Channel_Variant;
      if (m) monthMap.set(m, (monthMap.get(m) || 0) + val);
      if (ent) entMap.set(ent, (entMap.get(ent) || 0) + val);
      if (geo) geoMap.set(geo, (geoMap.get(geo) || 0) + val);
      if (st) statusMap.set(st, (statusMap.get(st) || 0) + 1);
      if (ch) {
        const prev = chMap.get(ch) || { sum: 0, n: 0 };
        prev.sum += val;
        prev.n += 1;
        chMap.set(ch, prev);
      }
    });

    const months = Array.from(monthMap.keys()).sort();
    const ents = Array.from(entMap.entries()).sort((a, b) => b[1] - a[1]);
    const geos = Array.from(geoMap.entries()).sort((a, b) => b[1] - a[1]);
    const statuses = Array.from(statusMap.entries());
    const channels = Array.from(chMap.entries()).map(([k, v]) => [k, Math.round(v.sum / v.n)]);
    const scatterPts = rows.slice(0, 350).map((r, i) => ({
      x: i + 1,
      y: Number(r[bp.metricName]) || 0,
      flagged: r.Status_Flag === "Flagged",
    }));

    const chartSpecs = [
      {
        id: "prdChartTrend",
        title: `1. Monthly ${prettyLabel(bp.metricName)} Trend (${sym})`,
        config: {
          type: "line",
          data: {
            labels: months,
            datasets: [{ label: prettyLabel(bp.metricName), data: months.map((m) => Math.round(monthMap.get(m))), borderColor: "#9a3412", backgroundColor: "rgba(154,52,18,0.12)", fill: true, tension: 0.35 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        },
      },
      {
        id: "prdChartEntBar",
        title: `2. Top ${prettyLabel(bp.entityName)} Performance (${sym})`,
        config: {
          type: "bar",
          data: {
            labels: ents.map((e) => e[0]),
            datasets: [{ data: ents.map((e) => Math.round(e[1])), backgroundColor: "#b45309", borderRadius: 5 }],
          },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        },
      },
      {
        id: "prdChartDonut",
        title: `3. ${prettyLabel(bp.entityName)} Share Breakdown`,
        config: {
          type: "doughnut",
          data: {
            labels: ents.map((e) => e[0]),
            datasets: [{ data: ents.map((e) => Math.round(e[1])), backgroundColor: ["#9a3412", "#2f5d50", "#b45309", "#4f6d7a", "#6d597a"] }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } },
        },
      },
      {
        id: "prdChartScatter",
        title: `4. ${prettyLabel(bp.metricName)} Outlier & Anomaly Scatter`,
        config: {
          type: "scatter",
          data: {
            datasets: [
              { label: "Normal", data: scatterPts.filter((p) => !p.flagged), backgroundColor: "rgba(47,93,80,0.65)", pointRadius: 3.5 },
              { label: "Flagged", data: scatterPts.filter((p) => p.flagged), backgroundColor: "#9a3412", pointRadius: 5 },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false },
        },
      },
      {
        id: "prdChartGeo",
        title: `5. Regional / City Breakdown (${sym})`,
        config: {
          type: "bar",
          data: {
            labels: geos.map((g) => g[0]),
            datasets: [{ data: geos.map((g) => Math.round(g[1])), backgroundColor: "#2f5d50", borderRadius: 5 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        },
      },
      {
        id: "prdChartFunnel",
        title: bp.hasAb ? `6. A/B Channel Avg ${prettyLabel(bp.metricName)} (${sym})` : "6. Operational Status Funnel (Count)",
        config: {
          type: "bar",
          data: bp.hasAb
            ? { labels: channels.map((c) => c[0]), datasets: [{ data: channels.map((c) => c[1]), backgroundColor: ["#5c564a", "#9a3412", "#2f5d50", "#b45309"], borderRadius: 5 }] }
            : { labels: statuses.map((s) => s[0]), datasets: [{ data: statuses.map((s) => s[1]), backgroundColor: ["#2f5d50", "#b45309", "#9a3412"], borderRadius: 5 }] },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        },
      },
    ];

    if (els.prdChartCountTag) {
      els.prdChartCountTag.textContent = `${chartSpecs.length} live interactive charts (${rows.length.toLocaleString("en-US")} synthetic rows)`;
    }

    els.prdChartsGrid.innerHTML = chartSpecs
      .map(
        (s) => `
      <div class="ls-chart-card">
        <h3>${esc(s.title)}</h3>
        <div class="ls-chart-wrap"><canvas id="${s.id}"></canvas></div>
      </div>`
      )
      .join("");

    chartSpecs.forEach((s) => {
      const canvas = document.getElementById(s.id);
      if (canvas) {
        prdChartInstances.push(new Chart(canvas, s.config));
      }
    });
  }

  if (els.prdSampleBtn && els.prdInputText) {
    els.prdSampleBtn.addEventListener("click", () => {
      els.prdInputText.value =
        "Client BRD: Build an E-commerce & Retail Performance Dashboard tracking monthly revenue in INR across Indian cities (Mumbai, Delhi, Bengaluru, Jaipur). Include conversion funnel stages, customer churn indicators, A/B testing between Control_A and Variant_B checkout flows, and anomaly detection without uploading real client data.";
      runPrdAnalysis();
    });
  }

  if (els.prdFileInput && els.prdInputText) {
    const extractDocText = async (f) => {
      const lower = f.name.toLowerCase();
      if (lower.endsWith(".pdf")) {
        if (typeof pdfjsLib === "undefined") throw new Error("PDF.js library failed to load.");
        if (pdfjsLib.GlobalWorkerOptions) {
          pdfjsLib.GlobalWorkerOptions.workerSrc =
            "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }
        const buf = await f.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
        const pages = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          pages.push(content.items.map((it) => it.str).join(" "));
        }
        return pages.join("\n\n").trim();
      }
      if (lower.endsWith(".docx")) {
        if (typeof mammoth === "undefined") throw new Error("Mammoth DOCX library failed to load.");
        const buf = await f.arrayBuffer();
        const res = await mammoth.extractRawText({ arrayBuffer: buf });
        return (res.value || "").trim();
      }
      if (lower.endsWith(".doc")) {
        const buf = await f.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let out = "";
        let run = "";
        for (let i = 0; i < bytes.length; i++) {
          const c = bytes[i];
          if ((c >= 32 && c <= 126) || c === 9 || c === 10 || c === 13) {
            run += String.fromCharCode(c);
          } else {
            if (run.length >= 6) out += run + " ";
            run = "";
          }
        }
        if (run.length >= 6) out += run;
        return out.replace(/\s{2,}/g, " ").trim();
      }
      return (await f.text()).trim();
    };

    els.prdFileInput.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      els.prdInputText.value = `Extracting text from ${files.length} document(s)...`;
      try {
        const parts = await Promise.all(
          files.map(async (f) => {
            const txt = await extractDocText(f);
            return files.length > 1 ? `=== ${f.name} ===\n${txt}` : txt;
          })
        );
        els.prdInputText.value = parts.filter(Boolean).join("\n\n").trim();
        if (els.prdInputText.value) {
          runPrdAnalysis();
          showToast(`Parsed ${files.length} doc(s) (${els.prdInputText.value.length.toLocaleString("en-US")} chars)`);
        }
      } catch (err) {
        els.prdInputText.value = "";
        showToast(`Could not read document(s): ${err && err.message ? err.message : "Unsupported format"}`);
      }
    });
  }

  if (els.analyzePrdBtn) els.analyzePrdBtn.addEventListener("click", runPrdAnalysis);
  if (els.prdRowCount) els.prdRowCount.addEventListener("change", () => { if (els.prdInputText.value.trim()) runPrdAnalysis(); });
  if (els.prdTableCount) els.prdTableCount.addEventListener("change", () => { if (els.prdInputText.value.trim()) runPrdAnalysis(); });

  if (els.copyPrdPyBtn && els.prdPyBox) {
    els.copyPrdPyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(els.prdPyBox.textContent);
        showToast("Python Faker script copied to clipboard!");
      } catch {
        showToast("Clipboard blocked — copy script manually.");
      }
    });
  }

  if (els.downloadPrdCsvBtn) {
    els.downloadPrdCsvBtn.addEventListener("click", () => {
      if (!lastPrdBlueprint) return;
      const rows = generateDummyRows(lastPrdBlueprint);
      const csv = Papa.unparse(rows);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `signallens-dummy-${lastPrdBlueprint.numRows}-rows.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${rows.length.toLocaleString("en-US")}-row client-safe dummy CSV!`);
    });
  }

  async function saveAndOpen(targetUrl) {
    if (!lastPrdBlueprint) return;
    const rows = generateDummyRows(lastPrdBlueprint);
    const headers = Object.keys(rows[0]);
    if (window.SignalLensStore) {
      await window.SignalLensStore.saveActiveDataset({
        name: `prd_dummy_${lastPrdBlueprint.numRows}.csv`,
        headers,
        rows,
        currency: lastPrdBlueprint.currency,
        dateCol: "Transaction_Date",
        entityCol: lastPrdBlueprint.entityName,
        amountCol: lastPrdBlueprint.metricName,
        statusCol: "Status_Flag",
        isCustom: true,
      });
    }
    window.location.href = targetUrl;
  }

  if (els.openInSignalLensBtn) {
    els.openInSignalLensBtn.addEventListener("click", () => saveAndOpen("signallens.html?source=store"));
  }
  if (els.openInLabBtn) {
    els.openInLabBtn.addEventListener("click", () => saveAndOpen("analytics-lab.html?source=store"));
  }

  function syncNavLinks(mode, isCustom) {
    if (els.navMainLink) {
      els.navMainLink.href = isCustom ? "signallens.html?source=store" : `signallens.html?mode=${encodeURIComponent(mode)}`;
    }
    if (els.navLabLink) {
      els.navLabLink.href = isCustom ? "analytics-lab.html?source=store" : `analytics-lab.html?mode=${encodeURIComponent(mode)}`;
    }
  }

  // Render synced Star Schema 1:N Model at bottom of Page 3
  async function initStarSchemaModel() {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get("mode");
    let activeMode = VALID_MODES.includes(urlMode) ? urlMode : "cloudops";
    if (!VALID_MODES.includes(urlMode)) {
      try {
        const stored = localStorage.getItem("signallens_active_mode");
        if (VALID_MODES.includes(stored)) activeMode = stored;
      } catch {}
    }
    syncNavLinks(activeMode, false);

    if (!window.SignalLensStore || !els.joinRelationsList) return;
    const loader = window.SignalLensStore.loadActiveMeta || window.SignalLensStore.loadActiveDataset;
    const saved = await loader();
    if (saved && saved.isCustom && !VALID_MODES.includes(urlMode)) {
      syncNavLinks(activeMode, true);
    }
    if (els.prdSyncTag && saved && saved.isCustom) {
      const totalN = saved.totalOriginalRows || (saved.rows ? saved.rows.length : 0);
      const relN = (saved.relations || []).length;
      if (totalN > 0) {
        els.prdSyncTag.textContent = `Synced Dataset: ${saved.name} (${totalN.toLocaleString("en-US")} rows${relN ? ` · ${relN} 1:N joins` : ""})`;
      }
    }
    if (!saved || !saved.tablesMeta || saved.tablesMeta.length <= 1) {
      els.joinRelationsList.innerHTML = `<span class="ls-mono" style="font-size:12px;color:var(--ink-2);">No multi-table Star Schema loaded yet. Upload 2+ CSV files or a multi-sheet Excel workbook in SignalLens (Page 1) to inspect &amp; edit 1:N relationships here.</span>`;
      return;
    }

    const tablesMeta = saved.tablesMeta;
    const factName = saved.factName || saved.name;
    const factMeta = tablesMeta.find((t) => t.name === factName) || tablesMeta[0];
    let manualJoins = [];
    try {
      manualJoins = JSON.parse(localStorage.getItem("signallens_manual_joins") || "[]");
    } catch {}

    const baseRelations = saved.relations || [];
    const mergedRelations = [...baseRelations];
    manualJoins.forEach((mj) => {
      if (mj.factName === factMeta.name && !mergedRelations.some((r) => r.dimName === mj.dimName)) {
        mergedRelations.push({
          dimName: mj.dimName,
          factName: mj.factName,
          dimKey: mj.dimKey,
          factKey: mj.factKey,
          cardinality: "1:N (Manual — Pending Sync)",
          matchPct: "Saved",
          addedCols: "All Dim",
          isManual: true,
        });
      }
    });

    if (els.joinModelSummaryTag) {
      els.joinModelSummaryTag.textContent = `${mergedRelations.length} One-to-Many (1:N) join(s) active on ${factMeta.name}`;
    }

    els.joinRelationsList.innerHTML = mergedRelations.length
      ? mergedRelations
          .map(
            (r, idx) => `
        <div style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--hair-strong);border-radius:8px;background:var(--paper);font-family:var(--mono);font-size:11.5px;">
          <strong>${esc(r.dimName)}</strong>
          <span class="ls-badge ls-badge-LOW">1</span>
          <span>&rarr;[${esc(r.dimKey)} = ${esc(r.factKey)}]&rarr;</span>
          <span class="ls-badge ls-badge-MEDIUM">&infin;</span>
          <strong>${esc(r.factName)}</strong>
          <span style="color:var(--ink-2);">(${r.cardinality}${r.matchPct !== "Saved" ? ` &middot; ${r.matchPct}% matched &middot; +${r.addedCols} cols` : ""})</span>
          ${r.isManual ? `<button type="button" class="ls-btn" data-remove-join="${idx}" style="padding:1px 6px;font-size:10px;margin-left:2px;">&times;</button>` : ""}
        </div>`
          )
          .join("")
      : `<span class="ls-mono" style="font-size:12px;color:var(--ink-2);">No automatic 1:N relationships detected yet. Link a Dimension table (1) to ${esc(factMeta.name)} (&infin;) below.</span>`;

    els.joinRelationsList.querySelectorAll("[data-remove-join]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rel = mergedRelations[Number(btn.getAttribute("data-remove-join"))];
        if (!rel) return;
        const next = manualJoins.filter((mj) => !(mj.factName === rel.factName && mj.dimName === rel.dimName));
        try { localStorage.setItem("signallens_manual_joins", JSON.stringify(next)); } catch {}
        initStarSchemaModel();
        showToast(`Removed manual join for ${rel.dimName}. Re-open SignalLens to apply.`);
      });
    });

    const dimCandidates = tablesMeta.filter((t) => t.name !== factMeta.name);
    if (els.joinManualBuilder && dimCandidates.length) {
      els.joinManualBuilder.style.display = "grid";
      els.joinDimTableSel.innerHTML = dimCandidates
        .map((d) => `<option value="${esc(d.name)}">${esc(d.name)} (${Number(d.rowCount || 0).toLocaleString("en-US")} rows)</option>`)
        .join("");
      const syncDimKeys = () => {
        const chosen = dimCandidates.find((d) => d.name === els.joinDimTableSel.value) || dimCandidates[0];
        const fields = chosen ? chosen.fields || [] : [];
        const bestKey = fields.find((f) => /(id|key|code)$/i.test(f.trim())) || fields[0] || "";
        els.joinDimKeySel.innerHTML = fields.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("");
        if (bestKey) els.joinDimKeySel.value = bestKey;
      };
      syncDimKeys();
      els.joinDimTableSel.onchange = syncDimKeys;

      const fFields = factMeta.fields || [];
      const bestFKey = fFields.find((f) => /(id|key|code)$/i.test(f.trim())) || fFields[0] || "";
      els.joinFactKeySel.innerHTML = fFields.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("");
      if (bestFKey) els.joinFactKeySel.value = bestFKey;

      if (els.applyManualJoinBtn) {
        els.applyManualJoinBtn.onclick = () => {
          const dimName = els.joinDimTableSel.value;
          const dimKey = els.joinDimKeySel.value;
          const factKey = els.joinFactKeySel.value;
          if (!dimName || !dimKey || !factKey) return;
          const next = manualJoins.filter((mj) => !(mj.factName === factMeta.name && mj.dimName === dimName));
          next.push({ factName: factMeta.name, dimName, dimKey, factKey });
          try { localStorage.setItem("signallens_manual_joins", JSON.stringify(next)); } catch {}
          initStarSchemaModel();
          showToast(`Saved 1:N join: ${dimName} (${dimKey}) → ${factMeta.name} (${factKey}). Open SignalLens to apply.`);
        };
      }
    }
  }

  initStarSchemaModel();
})();
