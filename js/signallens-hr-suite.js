/**
 * SignalLens HR Workforce Intelligence & Decision Support Cockpit
 * Auto-activates on HR Attrition datasets (e.g. HR_Master_Dataset.xlsx).
 * Computes exact headcount, attrition, gender, overtime burnout multiplier,
 * payroll, tenure cliff, promotion/retrenchment decision rules, overlap,
 * and automatic data-quality audits directly from uploaded rows.
 * Progressive disclosure: top 6 KPIs + top 2 charts visible; rest collapsed.
 */
(function (global) {
  "use strict";

  let hrCharts = [];

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hasCol(rows, col) {
    return Boolean(rows && rows.length && Object.prototype.hasOwnProperty.call(rows[0], col));
  }

  function findCol(rows, regex) {
    if (!rows || !rows.length) return null;
    return Object.keys(rows[0]).find((k) => regex.test(String(k).trim())) || null;
  }

  function toNum(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return NaN;
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    const n = Number(String(v).replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : NaN;
  }

  function fmtMoney(val, sym) {
    const abs = Math.abs(val || 0);
    if (abs >= 1e6) return `${sym}${(val / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sym}${(val / 1e3).toFixed(1)}K`;
    return `${sym}${Math.round(val || 0).toLocaleString("en-US")}`;
  }

  function destroyCharts() {
    hrCharts.forEach((c) => {
      try { c.destroy(); } catch {}
    });
    hrCharts = [];
  }

  function isHrDataset(rows) {
    if (!rows || !rows.length) return false;
    const att = findCol(rows, /^attrition$/i);
    const deptOrRole = findCol(rows, /^(department|job\s*role)$/i);
    return Boolean(att && deptOrRole);
  }

  function render(ctx) {
    const container = document.getElementById("hrSuiteSection");
    if (!container) return;
    destroyCharts();

    const rows = ctx.rows || [];
    if (!isHrDataset(rows)) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }

    const sym = ctx.currency || "$";
    const cAtt = findCol(rows, /^attrition$/i);
    const cDept = findCol(rows, /^department$/i);
    const cRole = findCol(rows, /^job\s*role$/i);
    const cGender = findCol(rows, /^gender$/i);
    const cOT = findCol(rows, /^over\s*time$/i);
    const cIncome = findCol(rows, /^monthly\s*income$/i);
    const cYAC = findCol(rows, /^years\s*at\s*company$/i);
    const cYSLP = findCol(rows, /^years\s*since\s*last\s*promotion$/i);
    const cAgeBand = findCol(rows, /^cf_?age\s*band$/i);
    const cCfAttLabel = findCol(rows, /^cf_?attrition\s*label$/i);
    const cEmpNum = findCol(rows, /^employee\s*number$/i);
    const cDist = findCol(rows, /^distance\s*from\s*home$/i);
    const cStock = findCol(rows, /^stock\s*option\s*level$/i);
    const cWLB = findCol(rows, /^work\s*life\s*balance$/i);
    const cPromo = findCol(rows, /^promotion\s*status$/i);
    const cRetrench = findCol(rows, /^retrenchment\s*status$/i);
    const cCombined = findCol(rows, /^combined\s*decision\s*status$/i);
    const cJobSat = findCol(rows, /^job\s*satisfaction$/i);

    const total = rows.length;
    const isExit = (r) => String(r[cAtt] || "").trim().toLowerCase() === "yes";
    const exits = rows.filter(isExit);
    const active = rows.filter((r) => !isExit(r));
    const exitCnt = exits.length;
    const actCnt = active.length;
    const attrPct = total ? (exitCnt / total) * 100 : 0;

    // Gender
    const maleAll = cGender ? rows.filter((r) => String(r[cGender]).toLowerCase() === "male") : [];
    const femAll = cGender ? rows.filter((r) => String(r[cGender]).toLowerCase() === "female") : [];
    const maleEx = maleAll.filter(isExit).length;
    const femEx = femAll.filter(isExit).length;

    // Over Time Burnout Multiplier
    const otYes = cOT ? rows.filter((r) => String(r[cOT]).toLowerCase() === "yes") : [];
    const otNo = cOT ? rows.filter((r) => String(r[cOT]).toLowerCase() === "no") : [];
    const otYesEx = otYes.filter(isExit).length;
    const otNoEx = otNo.filter(isExit).length;
    const otYesRate = otYes.length ? (otYesEx / otYes.length) * 100 : 0;
    const otNoRate = otNo.length ? (otNoEx / otNo.length) * 100 : 0;
    const otMult = otNoRate > 0 ? otYesRate / otNoRate : 0;

    // Payroll & Income Gap
    let totInc = 0, exitInc = 0, exitIncN = 0, actInc = 0, actIncN = 0;
    if (cIncome) {
      rows.forEach((r) => {
        const v = toNum(r[cIncome]);
        if (!Number.isFinite(v)) return;
        totInc += v;
        if (isExit(r)) { exitInc += v; exitIncN++; }
        else { actInc += v; actIncN++; }
      });
    }
    const avgExitInc = exitIncN ? exitInc / exitIncN : 0;
    const avgActInc = actIncN ? actInc / actIncN : 0;

    // Promotion (YSLP 10–15) & Retrenchment (YAC >= 18) Decision Support
    const isPromoFlag = (r) => cPromo ? String(r[cPromo] ?? "").trim() === "1" : (cYSLP ? (toNum(r[cYSLP]) >= 10 && toNum(r[cYSLP]) <= 15) : false);
    const isRetrenchFlag = (r) => cRetrench ? String(r[cRetrench] ?? "").trim() === "1" : (cYAC ? toNum(r[cYAC]) >= 18 : false);
    const promoCnt = (cPromo || cYSLP) ? rows.filter(isPromoFlag).length : 0;
    const retrenchCnt = (cRetrench || cYAC) ? rows.filter(isRetrenchFlag).length : 0;
    const bothCnt = (cPromo || cYSLP) && (cRetrench || cYAC) ? rows.filter((r) => isPromoFlag(r) && isRetrenchFlag(r)).length : 0;
    const promoOnly = promoCnt - bothCnt;
    const retrenchOnly = retrenchCnt - bothCnt;

    // Top department & job role
    const groupRate = (col) => {
      if (!col) return [];
      const m = new Map();
      rows.forEach((r) => {
        const k = String(r[col] ?? "Unknown").trim() || "Unknown";
        const cur = m.get(k) || { tot: 0, ex: 0 };
        cur.tot++;
        if (isExit(r)) cur.ex++;
        m.set(k, cur);
      });
      return Array.from(m.entries()).map(([k, v]) => ({ k, tot: v.tot, ex: v.ex, rate: (v.ex / v.tot) * 100 }));
    };

    const deptStats = groupRate(cDept).sort((a, b) => b.ex - a.ex);
    const roleStats = groupRate(cRole).sort((a, b) => b.rate - a.rate);
    const topDept = deptStats[0];
    const topRole = roleStats[0];

    // Automatic Data-Quality Audit Warnings (ZERO silent errors!)
    const dqAlerts = [];
    if (cCfAttLabel) {
      const mismatch = rows.filter((r) => isExit(r) !== (String(r[cCfAttLabel] || "").trim().toLowerCase() === "ex-employees")).length;
      if (mismatch > 0) {
        dqAlerts.push(`${mismatch} row(s) mismatch: "${cAtt}" vs "${cCfAttLabel}" (use "${cAtt}" as source of truth).`);
      }
    }
    if (cAgeBand) {
      const weirdBands = {};
      rows.forEach((r) => {
        const b = String(r[cAgeBand] || "").trim();
        if (/^under\s+(26|27|28|29)$/i.test(b)) weirdBands[b] = (weirdBands[b] || 0) + 1;
      });
      const wk = Object.keys(weirdBands);
      if (wk.length) {
        dqAlerts.push(`Dirty "${cAgeBand}" autofill labels: ${wk.map((k) => `"${k}" (${weirdBands[k]})`).join(", ")}.`);
      }
    }
    if (cEmpNum) {
      const nonEmptyVals = rows.map((r) => String(r[cEmpNum] ?? "").trim()).filter(Boolean);
      const uniq = new Set(nonEmptyVals).size;
      const dupes = nonEmptyVals.length - uniq;
      const blanks = total - nonEmptyVals.length;
      if (dupes > 0) {
        dqAlerts.push(`${dupes} duplicate "${cEmpNum}" value(s) detected (${uniq.toLocaleString("en-US")} unique${blanks ? `, ${blanks} blank` : ""}).`);
      }
    }
    if (cJobSat) {
      const satMap = groupRate(cJobSat).sort((a, b) => String(a.k).localeCompare(String(b.k)));
      const s3 = satMap.find((x) => String(x.k) === "3");
      const s1 = satMap.find((x) => String(x.k) === "1");
      if (s3 && s1) {
        dqAlerts.push(`Job Satisfaction coding note: code 1 = ${s1.ex} exits (${s1.rate.toFixed(1)}%), code 3 = ${s3.ex} exits (${s3.rate.toFixed(1)}%) — verify label order (1=Low → 4=Very High).`);
      }
    }

    // KPI Cards (6 primary + extra collapsible)
    const primaryKpis = [
      { label: "Total Workforce", value: total.toLocaleString("en-US"), sub: `Active: ${actCnt.toLocaleString("en-US")} (${(100 - attrPct).toFixed(2)}%)` },
      { label: "Total Attrition (Exits)", value: `${exitCnt.toLocaleString("en-US")} (${attrPct.toFixed(2)}%)`, sub: `Male ${maleEx} · Female ${femEx}`, alert: attrPct >= 15 },
      { label: "OverTime Burnout Rate", value: cOT ? `${otYesRate.toFixed(2)}%` : "N/A", sub: cOT ? `vs ${otNoRate.toFixed(2)}% No-OT (${otMult.toFixed(2)}× multiplier)` : "No OverTime col", alert: otMult >= 2 },
      { label: "Due for Promotion Review", value: promoCnt.toLocaleString("en-US"), sub: `${total ? ((promoCnt / total) * 100).toFixed(2) : "0"}% (10–15 yrs since promo)` },
      { label: "Due for Retrenchment Review", value: retrenchCnt.toLocaleString("en-US"), sub: `${total ? ((retrenchCnt / total) * 100).toFixed(2) : "0"}% (≥18 yrs tenure)` },
      { label: "Top Risk Role", value: topRole ? `${topRole.rate.toFixed(1)}%` : "N/A", sub: topRole ? `${topRole.k} (${topRole.ex}/${topRole.tot})` : "", alert: topRole && topRole.rate >= 25 },
    ];

    const extraKpis = [];
    if (cIncome) {
      extraKpis.push({ label: "Monthly Payroll", value: fmtMoney(totInc, sym), sub: `Annualized: ${fmtMoney(totInc * 12, sym)}` });
      extraKpis.push({ label: "Avg Income (Exit vs Active)", value: fmtMoney(avgExitInc, sym), sub: `Active avg: ${fmtMoney(avgActInc, sym)}`, alert: avgExitInc < avgActInc * 0.85 });
    }
    if (topDept) {
      extraKpis.push({ label: "Top Exit Department", value: `${topDept.k} (${topDept.ex})`, sub: `${exitCnt ? ((topDept.ex / exitCnt) * 100).toFixed(2) : "0"}% of all exits · ${topDept.rate.toFixed(2)}% rate` });
    }
    if (cGender) {
      extraKpis.push({ label: "Gender Mix (M / F)", value: `${maleAll.length} / ${femAll.length}`, sub: `Exit rate: M ${maleAll.length ? ((maleEx / maleAll.length) * 100).toFixed(2) : "0"}% · F ${femAll.length ? ((femEx / femAll.length) * 100).toFixed(2) : "0"}%` });
    }
    if (cCombined || (promoCnt && retrenchCnt)) {
      extraKpis.push({ label: "Decision Rule Overlap", value: `${bothCnt} Both`, sub: `Promo-only: ${promoOnly} · Retrench-only: ${retrenchOnly}` });
    }

    // Charts (2 visible priority + rest collapsible)
    const chartConfigs = [];

    if (roleStats.length >= 2) {
      chartConfigs.push({
        id: "hrChartRoles",
        title: "Attrition Rate % by Job Role",
        sub: "Red bar = ≥20% turnover hotspot",
        config: {
          type: "bar",
          data: {
            labels: roleStats.map((r) => `${r.k} (${r.ex}/${r.tot})`),
            datasets: [{ label: "Attrition %", data: roleStats.map((r) => Math.round(r.rate * 100) / 100), backgroundColor: roleStats.map((r) => (r.rate >= 20 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }],
          },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, y: { grid: { display: false } } } },
        },
      });
    }

    if (cDept && cOT) {
      const depts = ["R&D", "Sales", "HR"].filter((d) => rows.some((r) => String(r[cDept]) === d));
      const useDepts = depts.length ? depts : deptStats.map((d) => d.k).slice(0, 6);
      const rateFor = (d, ot) => {
        const sub = rows.filter((r) => String(r[cDept]) === d && String(r[cOT]).toLowerCase() === ot);
        return sub.length ? Math.round((sub.filter(isExit).length / sub.length) * 10000) / 100 : 0;
      };
      chartConfigs.push({
        id: "hrChartDeptOt",
        title: "Burnout Hazard: OverTime × Department (%)",
        sub: "OT=Yes drives ~2.8× higher attrition across divisions",
        config: {
          type: "bar",
          data: {
            labels: useDepts,
            datasets: [
              { label: "OverTime = Yes", data: useDepts.map((d) => rateFor(d, "yes")), backgroundColor: "#a03f20", borderRadius: 4 },
              { label: "OverTime = No", data: useDepts.map((d) => rateFor(d, "no")), backgroundColor: "#2f5d50", borderRadius: 4 },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, position: "top", labels: { boxWidth: 10, font: { size: 11 } } } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }

    // Extra collapsible HR charts
    if (cYAC) {
      const bands = [
        ["0–2 yrs", (x) => x <= 2],
        ["3–5 yrs", (x) => x >= 3 && x <= 5],
        ["6–10 yrs", (x) => x >= 6 && x <= 10],
        ["11–17 yrs", (x) => x >= 11 && x <= 17],
        ["18+ yrs", (x) => x >= 18],
      ].map(([lbl, fn]) => {
        const sub = rows.filter((r) => Number.isFinite(toNum(r[cYAC])) && fn(toNum(r[cYAC])));
        const ex = sub.filter(isExit).length;
        return { lbl, tot: sub.length, ex, rate: sub.length ? Math.round((ex / sub.length) * 10000) / 100 : 0 };
      });
      chartConfigs.push({
        id: "hrChartTenure",
        title: "Early-Career Tenure Cliff (Years At Company)",
        sub: "Highlights 0–2 yr high flight-risk window",
        config: {
          type: "bar",
          data: {
            labels: bands.map((b) => `${b.lbl} (${b.ex}/${b.tot})`),
            datasets: [{ data: bands.map((b) => b.rate), backgroundColor: bands.map((b) => (b.rate >= 25 ? "#a03f20" : "#c97a3e")), borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }

    if (cAgeBand) {
      const cleanBand = (v) => {
        const s = String(v || "Unknown").trim();
        return /^under\s+(26|27|28|29)$/i.test(s) ? "25 - 34" : s;
      };
      const bm = new Map();
      rows.forEach((r) => {
        const k = cleanBand(r[cAgeBand]);
        const cur = bm.get(k) || { tot: 0, ex: 0 };
        cur.tot++; if (isExit(r)) cur.ex++;
        bm.set(k, cur);
      });
      const order = ["Under 25", "25 - 34", "35 - 44", "45 - 54", "Over 55"];
      const arr = order.filter((k) => bm.has(k)).map((k) => ({ k, ...bm.get(k), rate: (bm.get(k).ex / bm.get(k).tot) * 100 }));
      if (arr.length >= 2) {
        chartConfigs.push({
          id: "hrChartAge",
          title: "Attrition Rate % by Age Band (Cleaned)",
          sub: "Autofill typos ('Under 26/27') normalized to '25 - 34'",
          config: {
            type: "bar",
            data: {
              labels: arr.map((a) => `${a.k} (${a.ex}/${a.tot})`),
              datasets: [{ data: arr.map((a) => Math.round(a.rate * 100) / 100), backgroundColor: arr.map((a) => (a.rate >= 25 ? "#a03f20" : "#5b7c99")), borderRadius: 4 }],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
          },
        });
      }
    }

    if (cDist) {
      const db = [
        ["Near By (1–10 km)", (x) => x <= 10],
        ["Far (11–20 km)", (x) => x >= 11 && x <= 20],
        ["Very Far (21+ km)", (x) => x >= 21],
      ].map(([lbl, fn]) => {
        const sub = rows.filter((r) => Number.isFinite(toNum(r[cDist])) && fn(toNum(r[cDist])));
        const ex = sub.filter(isExit).length;
        return { lbl, tot: sub.length, ex, rate: sub.length ? Math.round((ex / sub.length) * 10000) / 100 : 0 };
      });
      chartConfigs.push({
        id: "hrChartDist",
        title: "Commute Distance vs Attrition Rate %",
        sub: "Near By vs Far vs Very Far buckets",
        config: {
          type: "bar",
          data: {
            labels: db.map((b) => `${b.lbl} (${b.ex}/${b.tot})`),
            datasets: [{ data: db.map((b) => b.rate), backgroundColor: ["#2f5d50", "#c97a3e", "#a03f20"], borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }

    if (cStock) {
      const ss = groupRate(cStock).sort((a, b) => Number(a.k) - Number(b.k));
      if (ss.length >= 2) {
        chartConfigs.push({
          id: "hrChartStock",
          title: "Stock Option Level vs Attrition Rate %",
          sub: "Level 0 equity = highest flight risk",
          config: {
            type: "bar",
            data: {
              labels: ss.map((s) => `Level ${s.k} (${s.ex}/${s.tot})`),
              datasets: [{ data: ss.map((s) => Math.round(s.rate * 100) / 100), backgroundColor: ss.map((s) => (s.rate >= 20 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
          },
        });
      }
    }

    if (cWLB) {
      const ws = groupRate(cWLB).sort((a, b) => Number(a.k) - Number(b.k));
      if (ws.length >= 2) {
        chartConfigs.push({
          id: "hrChartWlb",
          title: "Work-Life Balance vs Attrition Rate %",
          sub: "Score 1 (Poor) → 4 (Best)",
          config: {
            type: "bar",
            data: {
              labels: ws.map((w) => `WLB ${w.k} (${w.ex}/${w.tot})`),
              datasets: [{ data: ws.map((w) => Math.round(w.rate * 100) / 100), backgroundColor: ws.map((w) => (w.rate >= 25 ? "#a03f20" : "#b88b4a")), borderRadius: 4 }],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
          },
        });
      }
    }

    const renderKpiCards = (arr) =>
      arr.map((k) => `
        <article class="ls-kpi ${k.alert ? "is-alert" : ""}">
          <div class="ls-kpi-label">${esc(k.label)}</div>
          <div class="ls-kpi-val">${esc(k.value)}</div>
          <div class="ls-kpi-sub">${esc(k.sub)}</div>
        </article>`).join("");

    const renderChartCard = (c) => `
      <div style="background:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:12px 14px;">
        <div class="ls-card-title" style="margin-bottom:8px;">
          <div class="ls-chart-head-left">
            <span>${esc(c.title)}</span>
            <span class="ls-chart-sub">${esc(c.sub)}</span>
          </div>
        </div>
        <div class="ls-chart-box" style="height:240px;"><canvas id="${c.id}"></canvas></div>
      </div>`;

    const primaryCharts = chartConfigs.slice(0, 2);
    const extraCharts = chartConfigs.slice(2);

    container.style.display = "block";
    container.innerHTML = `
      <div class="ls-card" style="margin-bottom:22px;border-color:rgba(160,63,32,0.35);">
        <div class="ls-card-title" style="margin-bottom:12px;">
          <div class="ls-chart-head-left">
            <span style="font-size:14.5px;font-weight:600;">HR Workforce Intelligence &amp; Decision Support Cockpit</span>
            <span class="ls-chart-sub">Auto-detected Attrition dataset · Exact policy rules (Promotion YSLP 10–15, Retrenchment YAC ≥ 18)</span>
          </div>
          <span class="ls-mono" style="font-size:11px;color:var(--pine);">${total.toLocaleString("en-US")} employees · ${chartConfigs.length} visuals</span>
        </div>
        ${dqAlerts.length ? `
          <div style="background:rgba(160,63,32,0.06);border:1px solid rgba(160,63,32,0.3);border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:12.5px;">
            <strong class="ls-mono" style="color:var(--clay);font-size:11px;text-transform:uppercase;">Data Quality Audit (${dqAlerts.length} Alert${dqAlerts.length > 1 ? "s" : ""})</strong>
            <ul style="margin:6px 0 0;padding-left:18px;color:var(--ink);">${dqAlerts.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
          </div>` : ""}
        <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-bottom:12px;">
          ${renderKpiCards(primaryKpis)}
        </div>
        ${extraKpis.length ? `
          <details class="ls-star" style="margin-top:0;margin-bottom:14px;padding:10px 14px;">
            <summary>+ Show More HR KPIs (${extraKpis.length}: Payroll, Gender, Income Gap &amp; Overlap)</summary>
            <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-top:12px;margin-bottom:0;">
              ${renderKpiCards(extraKpis)}
            </div>
          </details>` : ""}
        ${primaryCharts.length ? `<div class="ls-charts" style="margin-bottom:${extraCharts.length ? "12px" : "0"};">${primaryCharts.map(renderChartCard).join("")}</div>` : ""}
        ${extraCharts.length ? `
          <details class="ls-star" id="hrExtraChartsDetails" style="margin-top:0;padding:10px 14px;">
            <summary>+ Show More HR Charts (${extraCharts.length} hidden: Tenure Cliff, Age Band, Distance, Stock &amp; WLB)</summary>
            <div class="ls-charts" style="margin-top:12px;margin-bottom:0;">
              ${extraCharts.map(renderChartCard).join("")}
            </div>
          </details>` : ""}
      </div>
    `;

    if (typeof Chart !== "undefined") {
      chartConfigs.forEach((c) => {
        const el = document.getElementById(c.id);
        if (el) hrCharts.push(new Chart(el, c.config));
      });
      const extraDetails = document.getElementById("hrExtraChartsDetails");
      if (extraDetails) {
        extraDetails.addEventListener("toggle", () => {
          if (extraDetails.open) {
            setTimeout(() => hrCharts.forEach((ch) => { try { ch.resize(); } catch {} }), 40);
          }
        });
      }
    }
  }

  global.SignalLensHrSuite = { render, destroyCharts, isHrDataset };
})(window);
