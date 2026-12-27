/**
 * SignalLens Universal Domain Packs & Data Quality Engine
 * Single config-driven module supporting:
 *   1. Banking / Loans & Credit Risk (financial_loan.csv, etc.)
 *   2. Fraud & Risk Intelligence (transaction fraud datasets, NGN/USD/INR)
 *   3. Customer Churn & Subscriptions (cancellation_date / cltv / churn_score)
 *   4. Public Transit & Fleet Operations (ridership / capacity / routes)
 *   5. Personal Finance & Budgeting (Income vs Expense, Needs/Wants, Recurring)
 *   6. Universal Data-Quality Scanner (runs on ANY uploaded dataset)
 *
 * (HR Attrition runs via signallens-hr-suite.js; Star-Schema Restaurant/Order-Margin runs via signallens-dax-suite.js.)
 * Progressive disclosure: top 6 KPIs + top 2 charts visible; rest collapsed.
 */
(function (global) {
  "use strict";

  let packCharts = [];

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function findCol(rows, regex) {
    if (!rows || !rows.length) return null;
    return Object.keys(rows[0]).find((k) => k && k !== "_source_file" && regex.test(String(k).trim())) || null;
  }

  function toNum(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return NaN;
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    const s = String(v).trim().replace(/[₹$,€£₦RM%\s,]/gi, "");
    if (!s || s === "-" || s === ".") return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function fmtCompact(val, sym) {
    const abs = Math.abs(val || 0);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
    return `${sign}${sym}${Math.round(abs).toLocaleString("en-US")}`;
  }

  function destroyCharts() {
    packCharts.forEach((c) => {
      try { c.destroy(); } catch {}
    });
    packCharts = [];
  }

  function groupStats(rows, col, metricCol, predFn) {
    const m = new Map();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const k = String(r[col] ?? "Unknown").trim() || "Unknown";
      const cur = m.get(k) || { tot: 0, hit: 0, sum: 0 };
      cur.tot++;
      if (predFn && predFn(r)) cur.hit++;
      if (metricCol) {
        const v = toNum(r[metricCol]);
        if (Number.isFinite(v)) cur.sum += v;
      }
      m.set(k, cur);
    }
    return Array.from(m.entries()).map(([k, v]) => ({ k, ...v, rate: v.tot ? (v.hit / v.tot) * 100 : 0 }));
  }

  /* ================= 1. BANKING / LOANS & CREDIT RISK ================= */
  function buildLoansPack(rows, sym) {
    const cStatus = findCol(rows, /^loan_?status$/i);
    const cAmt = findCol(rows, /^loan_?amount$/i);
    if (!cStatus || !cAmt) return null;
    const cPay = findCol(rows, /^total_?payment$/i);
    const cInt = findCol(rows, /^int_?rate$/i);
    const cDti = findCol(rows, /^dti$/i);
    const cPurpose = findCol(rows, /^purpose$/i);
    const cGrade = findCol(rows, /^grade$/i);
    const cState = findCol(rows, /^address_?state$/i);

    let funded = 0, received = 0, goodCnt = 0, goodFunded = 0, badCnt = 0, badFunded = 0, intSum = 0, intN = 0, dtiSum = 0, dtiN = 0;
    const isGood = (r) => /^(fully paid|current)$/i.test(String(r[cStatus] || "").trim());
    const isBad = (r) => /^(charged off|default|late)/i.test(String(r[cStatus] || "").trim());

    for (const r of rows) {
      const amt = toNum(r[cAmt]) || 0;
      funded += amt;
      if (cPay) received += toNum(r[cPay]) || 0;
      if (isGood(r)) { goodCnt++; goodFunded += amt; }
      else if (isBad(r)) { badCnt++; badFunded += amt; }
      if (cInt) {
        const ir = toNum(r[cInt]);
        if (Number.isFinite(ir)) { intSum += ir > 1 ? ir : ir * 100; intN++; }
      }
      if (cDti) {
        const dt = toNum(r[cDti]);
        if (Number.isFinite(dt)) { dtiSum += dt > 1 ? dt : dt * 100; dtiN++; }
      }
    }
    const tot = rows.length;
    const goodPct = (goodCnt / tot) * 100;
    const badPct = (badCnt / tot) * 100;
    const avgInt = intN ? intSum / intN : 0;
    const avgDti = dtiN ? dtiSum / dtiN : 0;

    const kpis = [
      { label: "Total Loan Applications", value: tot.toLocaleString("en-US"), sub: `Avg loan: ${fmtCompact(funded / tot, sym)}` },
      { label: "Total Funded Amount", value: fmtCompact(funded, sym), sub: cPay ? `Received: ${fmtCompact(received, sym)}` : "Issued principal" },
      { label: "Good Loan % (Paid/Current)", value: `${goodPct.toFixed(1)}%`, sub: `${goodCnt.toLocaleString("en-US")} loans · ${fmtCompact(goodFunded, sym)}` },
      { label: "Bad Loan % (Charged Off)", value: `${badPct.toFixed(1)}%`, sub: `${badCnt.toLocaleString("en-US")} loans · ${fmtCompact(badFunded, sym)}`, alert: badPct >= 10 },
      { label: "Avg Interest Rate", value: cInt ? `${avgInt.toFixed(2)}%` : "N/A", sub: `Recovery ratio: ${funded ? ((received / funded) * 100).toFixed(1) : "0"}%` },
      { label: "Avg DTI (Debt-to-Income)", value: cDti ? `${avgDti.toFixed(2)}%` : "N/A", sub: "Portfolio leverage ratio" },
    ];

    const charts = [];
    if (cPurpose) {
      const ps = groupStats(rows, cPurpose, cAmt, isBad).sort((a, b) => b.sum - a.sum).slice(0, 8);
      charts.push({
        id: "dpLoanPurpose",
        title: `Funded Amount & Bad Loan Risk by Purpose (${sym})`,
        sub: "Red bar = ≥18% default/charged-off rate",
        config: {
          type: "bar",
          data: {
            labels: ps.map((x) => `${x.k} (${x.rate.toFixed(1)}% bad)`),
            datasets: [{ data: ps.map((x) => Math.round(x.sum)), backgroundColor: ps.map((x) => (x.rate >= 18 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }],
          },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, sym) } }, y: { grid: { display: false } } } },
        },
      });
    }
    if (cGrade) {
      const gs = groupStats(rows, cGrade, cAmt, isBad).sort((a, b) => String(a.k).localeCompare(String(b.k)));
      charts.push({
        id: "dpLoanGrade",
        title: "Default / Bad Loan Rate % by Credit Grade",
        sub: "Grade A (lowest risk) → G (highest risk)",
        config: {
          type: "bar",
          data: {
            labels: gs.map((x) => `Grade ${x.k}`),
            datasets: [{ data: gs.map((x) => Math.round(x.rate * 10) / 10), backgroundColor: gs.map((x) => (x.rate >= 20 ? "#a03f20" : x.rate >= 12 ? "#c97a3e" : "#2f5d50")), borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }
    if (cState) {
      const ss = groupStats(rows, cState, cAmt, isBad).sort((a, b) => b.sum - a.sum).slice(0, 10);
      charts.push({
        id: "dpLoanState",
        title: `Top 10 States by Funded Amount (${sym})`,
        sub: "Geographic loan concentration",
        config: {
          type: "bar",
          data: {
            labels: ss.map((x) => x.k),
            datasets: [{ data: ss.map((x) => Math.round(x.sum)), backgroundColor: "#5b7c99", borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, sym) } }, x: { grid: { display: false } } } },
        },
      });
    }
    return { title: "Banking & Credit Risk Loan Cockpit", subtitle: "Funded volume, Good vs Bad Loan %, Interest Rate, DTI & Grade risk", kpis, extraKpis: [], charts };
  }

  /* ================= 2. FRAUD & RISK INTELLIGENCE ================= */
  function buildFraudPack(rows, sym) {
    const cFraud = findCol(rows, /^is_?fraud$/i);
    if (!cFraud) return null;
    const cAmt = findCol(rows, /(transaction_?amount|amount)/i);
    const cType = findCol(rows, /^fraud_?type$/i);
    const cChan = findCol(rows, /^channel$/i);
    const cMerch = findCol(rows, /^merchant_?category$/i);
    const cRisk = findCol(rows, /^risk_?score$/i);
    const cForeign = findCol(rows, /^is_?foreign/i);
    const cNewBen = findCol(rows, /^is_?new_?beneficiary$/i);

    const isF = (r) => /^(1|true|yes|y|fraud)$/i.test(String(r[cFraud] ?? "").trim());
    let fCnt = 0, totAmt = 0, riskAmt = 0, fRiskSum = 0, nRiskSum = 0, nCnt = 0;
    let forTot = 0, forHit = 0, nbTot = 0, nbHit = 0;

    for (const r of rows) {
      const f = isF(r);
      const amt = cAmt ? (toNum(r[cAmt]) || 0) : 0;
      totAmt += amt;
      const rs = cRisk ? toNum(r[cRisk]) : NaN;
      if (f) { fCnt++; riskAmt += amt; if (Number.isFinite(rs)) fRiskSum += rs; }
      else { nCnt++; if (Number.isFinite(rs)) nRiskSum += rs; }
      if (cForeign && /^(1|true|yes|y)$/i.test(String(r[cForeign] ?? "").trim())) { forTot++; if (f) forHit++; }
      if (cNewBen && /^(1|true|yes|y)$/i.test(String(r[cNewBen] ?? "").trim())) { nbTot++; if (f) nbHit++; }
    }
    const tot = rows.length;
    const fRate = (fCnt / tot) * 100;
    const avgFRisk = fCnt ? fRiskSum / fCnt : 0;
    const avgNRisk = nCnt ? nRiskSum / nCnt : 0;

    const kpis = [
      { label: "Total Transactions", value: tot.toLocaleString("en-US"), sub: `Volume: ${fmtCompact(totAmt, sym)}` },
      { label: "Fraud Transactions", value: `${fCnt.toLocaleString("en-US")} (${fRate.toFixed(2)}%)`, sub: "Confirmed fraud cases", alert: fRate >= 2 },
      { label: "Fraud Amount at Risk", value: fmtCompact(riskAmt, sym), sub: `${totAmt ? ((riskAmt / totAmt) * 100).toFixed(2) : "0"}% of total value`, alert: riskAmt > 0 },
      { label: "Avg Risk Score (Fraud vs Normal)", value: cRisk ? `${avgFRisk.toFixed(1)}` : "N/A", sub: cRisk ? `vs ${avgNRisk.toFixed(1)} normal` : "No risk_score col" },
      { label: "Foreign Txn Fraud Rate", value: forTot ? `${((forHit / forTot) * 100).toFixed(2)}%` : "N/A", sub: forTot ? `${forHit}/${forTot.toLocaleString("en-US")} foreign` : "No foreign flag", alert: forTot && (forHit / forTot) * 100 >= 5 },
      { label: "New-Beneficiary Fraud Rate", value: nbTot ? `${((nbHit / nbTot) * 100).toFixed(2)}%` : "N/A", sub: nbTot ? `${nbHit}/${nbTot.toLocaleString("en-US")} new payee` : "No beneficiary flag", alert: nbTot && (nbHit / nbTot) * 100 >= 5 },
    ];

    const charts = [];
    if (cChan) {
      const cs = groupStats(rows, cChan, cAmt, isF).sort((a, b) => b.rate - a.rate).slice(0, 8);
      charts.push({
        id: "dpFraudChan",
        title: "Fraud Rate % by Channel",
        sub: "Highlights highest-risk payment channels",
        config: {
          type: "bar",
          data: { labels: cs.map((x) => `${x.k} (${x.hit}/${x.tot})`), datasets: [{ data: cs.map((x) => Math.round(x.rate * 100) / 100), backgroundColor: cs.map((x) => (x.rate >= 5 ? "#a03f20" : "#c97a3e")), borderRadius: 4 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }
    if (cType) {
      const ts = groupStats(rows.filter(isF), cType, cAmt, isF).filter((x) => x.k !== "none" && x.k !== "Unknown").sort((a, b) => b.sum - a.sum).slice(0, 8);
      if (ts.length) {
        charts.push({
          id: "dpFraudType",
          title: `Exposure by Fraud Type (${sym})`,
          sub: "Total amount lost per fraud vector",
          config: {
            type: "bar",
            data: { labels: ts.map((x) => `${x.k} (${x.tot})`), datasets: [{ data: ts.map((x) => Math.round(x.sum)), backgroundColor: "#a03f20", borderRadius: 4 }] },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, sym) } }, y: { grid: { display: false } } } },
          },
        });
      }
    }
    if (cMerch) {
      const ms = groupStats(rows, cMerch, cAmt, isF).sort((a, b) => b.rate - a.rate).slice(0, 8);
      charts.push({
        id: "dpFraudMerch",
        title: "Fraud Rate % by Merchant Category",
        sub: "Category-level risk concentration",
        config: {
          type: "bar",
          data: { labels: ms.map((x) => x.k), datasets: [{ data: ms.map((x) => Math.round(x.rate * 100) / 100), backgroundColor: "#5b7c99", borderRadius: 4 }] },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, y: { grid: { display: false } } } },
        },
      });
    }
    return { title: "Fraud & Risk Intelligence Cockpit", subtitle: "Fraud rate, monetary exposure, risk scores & channel hotspots", kpis, extraKpis: [], charts };
  }

  /* ================= 3. CUSTOMER CHURN & SUBSCRIPTIONS ================= */
  function buildChurnPack(rows, sym) {
    const cCancel = findCol(rows, /^cancellation_?date$/i);
    const cChurnScore = findCol(rows, /^churn_?score$/i);
    const cCltv = findCol(rows, /^cltv$/i);
    if (!cCancel && !cChurnScore) return null;
    const cCharge = findCol(rows, /(monthly_?charges|mrr|subscription_?fee)/i);
    const cContract = findCol(rows, /^contract_?type$/i);
    const cPlan = findCol(rows, /^plan_?type$/i);
    const cReason = findCol(rows, /^cancellation_?reason$/i);

    const isChurned = (r) => cCancel ? String(r[cCancel] ?? "").trim() !== "" : toNum(r[cChurnScore]) >= 70;
    let chCnt = 0, mrrTot = 0, mrrLost = 0, cltvSum = 0, cltvN = 0, csSum = 0, csN = 0;
    for (const r of rows) {
      const ch = isChurned(r);
      const mc = cCharge ? (toNum(r[cCharge]) || 0) : 0;
      mrrTot += mc;
      if (ch) { chCnt++; mrrLost += mc; }
      if (cCltv) { const v = toNum(r[cCltv]); if (Number.isFinite(v)) { cltvSum += v; cltvN++; } }
      if (cChurnScore) { const v = toNum(r[cChurnScore]); if (Number.isFinite(v)) { csSum += v; csN++; } }
    }
    const tot = rows.length;
    const chRate = (chCnt / tot) * 100;
    const kpis = [
      { label: "Total Subscriptions", value: tot.toLocaleString("en-US"), sub: `Retained: ${(tot - chCnt).toLocaleString("en-US")} (${(100 - chRate).toFixed(1)}%)` },
      { label: "Churned Customers", value: `${chCnt.toLocaleString("en-US")} (${chRate.toFixed(1)}%)`, sub: cCancel ? "By cancellation_date" : "churn_score ≥ 70", alert: chRate >= 20 },
      { label: "Total Monthly Charges", value: cCharge ? fmtCompact(mrrTot, sym) : "N/A", sub: cCharge ? `At-risk MRR: ${fmtCompact(mrrLost, sym)}` : "No charge col" },
      { label: "Avg CLTV", value: cCltv ? fmtCompact(cltvSum / (cltvN || 1), sym) : "N/A", sub: "Customer lifetime value" },
      { label: "Avg Churn Score", value: cChurnScore ? (csSum / (csN || 1)).toFixed(1) : "N/A", sub: "Predictive risk index" },
      { label: "MRR Churn %", value: mrrTot > 0 ? `${((mrrLost / mrrTot) * 100).toFixed(1)}%` : "N/A", sub: "Share of recurring revenue lost", alert: mrrTot > 0 && (mrrLost / mrrTot) * 100 >= 20 },
    ];

    const charts = [];
    if (cContract) {
      const cs = groupStats(rows, cContract, cCharge, isChurned).sort((a, b) => b.rate - a.rate);
      charts.push({
        id: "dpChurnContract",
        title: "Churn Rate % by Contract Type",
        sub: "Identifies vulnerable billing terms",
        config: {
          type: "bar",
          data: { labels: cs.map((x) => `${x.k} (${x.hit}/${x.tot})`), datasets: [{ data: cs.map((x) => Math.round(x.rate * 10) / 10), backgroundColor: cs.map((x) => (x.rate >= 25 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }
    if (cReason) {
      const rs = groupStats(rows.filter((r) => String(r[cReason] ?? "").trim() !== ""), cReason, cCharge, isChurned).sort((a, b) => b.tot - a.tot).slice(0, 8);
      if (rs.length) {
        charts.push({
          id: "dpChurnReason",
          title: "Top Cancellation Reasons",
          sub: "Root causes driving subscription exits",
          config: {
            type: "bar",
            data: { labels: rs.map((x) => x.k), datasets: [{ data: rs.map((x) => x.tot), backgroundColor: "#c97a3e", borderRadius: 4 }] },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true }, y: { grid: { display: false } } } },
          },
        });
      }
    }
    if (cPlan) {
      const ps = groupStats(rows, cPlan, cCharge, isChurned).sort((a, b) => b.rate - a.rate);
      charts.push({
        id: "dpChurnPlan",
        title: "Churn Rate % by Plan Tier",
        sub: "Tier-level retention performance",
        config: {
          type: "bar",
          data: { labels: ps.map((x) => x.k), datasets: [{ data: ps.map((x) => Math.round(x.rate * 10) / 10), backgroundColor: "#5b7c99", borderRadius: 4 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } }, x: { grid: { display: false } } } },
        },
      });
    }
    return { title: "Customer Churn & Retention Cockpit", subtitle: "Churn rate, CLTV, MRR at risk & cancellation root causes", kpis, extraKpis: [], charts };
  }

  /* ================= 4. PUBLIC TRANSIT & FLEET OPERATIONS ================= */
  function buildTransitPack(rows, sym) {
    const cRiders = findCol(rows, /(numberofriders|riders|passengers)/i);
    if (!cRiders) return null;
    const cCap = findCol(rows, /^capacity$/i);
    const cFee = findCol(rows, /(tripfee|fare|ticket_?price)/i);
    const cRoute = findCol(rows, /^route_?name$/i) || findCol(rows, /route_?name/i) || findCol(rows, /^route$/i) || findCol(rows, /route/i);
    const cTime = findCol(rows, /^time$/i);

    let totRiders = 0, totCap = 0, totFare = 0;
    for (const r of rows) {
      const rd = toNum(r[cRiders]) || 0;
      totRiders += rd;
      if (cCap) totCap += toNum(r[cCap]) || 0;
      if (cFee) totFare += rd * (toNum(r[cFee]) || 0);
    }
    const tot = rows.length;
    const loadPct = totCap > 0 ? (totRiders / totCap) * 100 : null;
    const routeStats = cRoute ? groupStats(rows, cRoute, cRiders, null).sort((a, b) => b.sum - a.sum) : [];
    const topRoute = routeStats[0];

    const kpis = [
      { label: "Total Ridership", value: totRiders.toLocaleString("en-US"), sub: `Across ${tot.toLocaleString("en-US")} trips` },
      { label: "Avg Riders per Trip", value: (totRiders / tot).toFixed(1), sub: "Fleet passenger load" },
      { label: "Fleet Load Factor %", value: loadPct !== null ? `${loadPct.toFixed(1)}%` : "N/A", sub: totCap ? `Capacity: ${totCap.toLocaleString("en-US")} seats` : "Join Dim_buses for capacity", alert: loadPct !== null && loadPct > 95 },
      { label: "Estimated Fare Revenue", value: cFee ? fmtCompact(totFare, sym) : "N/A", sub: cFee ? "Riders × TripFee" : "Join Dim_routes for TripFee" },
      { label: "Top Route", value: topRoute ? topRoute.k : "N/A", sub: topRoute ? `${Math.round(topRoute.sum).toLocaleString("en-US")} riders` : "" },
      { label: "Total Trips Logged", value: tot.toLocaleString("en-US"), sub: `${routeStats.length || 0} active routes` },
    ];

    const charts = [];
    if (routeStats.length >= 2) {
      charts.push({
        id: "dpTransitRoutes",
        title: "Total Ridership by Route",
        sub: "Route demand ranking",
        config: {
          type: "bar",
          data: { labels: routeStats.slice(0, 10).map((x) => x.k), datasets: [{ data: routeStats.slice(0, 10).map((x) => Math.round(x.sum)), backgroundColor: "#2f5d50", borderRadius: 4 }] },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true }, y: { grid: { display: false } } } },
        },
      });
    }
    if (cTime) {
      const hm = new Map();
      rows.forEach((r) => {
        const hr = String(r[cTime] || "").slice(0, 5);
        if (hr) hm.set(hr, (hm.get(hr) || 0) + (toNum(r[cRiders]) || 0));
      });
      const hrs = Array.from(hm.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      if (hrs.length >= 2) {
        charts.push({
          id: "dpTransitTime",
          title: "Ridership by Departure Time",
          sub: "Peak commuter windows",
          config: {
            type: "bar",
            data: { labels: hrs.map((x) => x[0]), datasets: [{ data: hrs.map((x) => x[1]), backgroundColor: "#b88b4a", borderRadius: 4 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } },
          },
        });
      }
    }
    return { title: "Public Transit & Fleet Operations Cockpit", subtitle: "Ridership, Load Factor %, Fare Revenue & Route Demand", kpis, extraKpis: [], charts };
  }

  /* ================= 5. PERSONAL FINANCE & BUDGETING ================= */
  function buildPersonalFinancePack(rows, sym) {
    const cType = findCol(rows, /^type$/i);
    const cAmt = findCol(rows, /^amount$/i);
    const cCat = findCol(rows, /^category$/i);
    if (!cType || !cAmt || !cCat) return null;
    const hasIncExp = rows.some((r) => /^income$/i.test(String(r[cType] || "").trim())) &&
                      rows.some((r) => /^expense$/i.test(String(r[cType] || "").trim()));
    if (!hasIncExp) return null;

    const cSpendType = findCol(rows, /^spending\s*type$/i);
    const cRec = findCol(rows, /^recurring$/i);
    let inc = 0, exp = 0, recExp = 0, wants = 0, needs = 0;
    const expRows = [];
    for (const r of rows) {
      const a = Math.abs(toNum(r[cAmt]) || 0);
      const t = String(r[cType] || "").trim().toLowerCase();
      if (t === "income") inc += a;
      else if (t === "expense") {
        exp += a;
        expRows.push(r);
        if (cRec && /^(yes|true|1)$/i.test(String(r[cRec] || "").trim())) recExp += a;
        if (cSpendType) {
          const st = String(r[cSpendType] || "").toLowerCase();
          if (st.includes("want")) wants += a;
          else if (st.includes("need")) needs += a;
        }
      }
    }
    const net = inc - exp;
    const savRate = inc > 0 ? (net / inc) * 100 : 0;
    const catStats = groupStats(expRows, cCat, cAmt, null).sort((a, b) => b.sum - a.sum);
    const topCat = catStats[0];

    const kpis = [
      { label: "Total Income", value: fmtCompact(inc, sym), sub: `${rows.length - expRows.length} income entries` },
      { label: "Total Expenses", value: fmtCompact(exp, sym), sub: `${expRows.length} expense entries`, alert: exp > inc },
      { label: "Net Savings & Rate", value: fmtCompact(net, sym), sub: `${savRate.toFixed(1)}% savings rate`, alert: savRate < 10 },
      { label: "Top Expense Category", value: topCat ? topCat.k : "N/A", sub: topCat ? `${fmtCompact(topCat.sum, sym)} (${exp ? ((topCat.sum / exp) * 100).toFixed(1) : "0"}%)` : "" },
      { label: "Recurring Expenses", value: cRec ? fmtCompact(recExp, sym) : "N/A", sub: cRec && exp ? `${((recExp / exp) * 100).toFixed(1)}% fixed load` : "Fixed bills" },
      { label: "Needs vs Wants", value: (needs || wants) ? `${exp ? ((needs / exp) * 100).toFixed(0) : 0}% / ${exp ? ((wants / exp) * 100).toFixed(0) : 0}%` : "N/A", sub: (needs || wants) ? `Needs ${fmtCompact(needs, sym)} · Wants ${fmtCompact(wants, sym)}` : "50/30/20 split" },
    ];

    const charts = [];
    if (catStats.length >= 2) {
      charts.push({
        id: "dpPfCats",
        title: `Top Expense Categories (${sym})`,
        sub: "Ranked spend leaks",
        config: {
          type: "bar",
          data: { labels: catStats.slice(0, 8).map((x) => x.k), datasets: [{ data: catStats.slice(0, 8).map((x) => Math.round(x.sum)), backgroundColor: "#a03f20", borderRadius: 4 }] },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, sym) } }, y: { grid: { display: false } } } },
        },
      });
    }
    if (needs || wants) {
      charts.push({
        id: "dpPfNeedsWants",
        title: `Spending Split: Needs vs Wants (${sym})`,
        sub: "Compare against 50/30/20 rule",
        config: {
          type: "doughnut",
          data: { labels: [`Needs (${fmtCompact(needs, sym)})`, `Wants (${fmtCompact(wants, sym)})`], datasets: [{ data: [Math.round(needs), Math.round(wants)], backgroundColor: ["#2f5d50", "#c97a3e"] }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } },
        },
      });
    }
    return { title: "Personal Finance & Budgeting Cockpit", subtitle: "Income vs Expense, Savings Rate %, Recurring Load & Needs/Wants", kpis, extraKpis: [], charts };
  }

  /* ================= 6. UNIVERSAL DATA-QUALITY SCANNER ================= */
  function scanUniversalQuality(rows) {
    const alerts = [];
    if (!rows || !rows.length) return alerts;
    const keys = Object.keys(rows[0]).filter((k) => k && k !== "_source_file");
    const sample = rows;

    // 1. Blank / unnamed header columns
    const unnamed = keys.filter((k) => /^(null|undefined|__empty|col_\d+)$/i.test(k.trim()) || !k.trim());
    if (unnamed.length) alerts.push(`${unnamed.length} unnamed/placeholder column(s): ${unnamed.slice(0, 3).join(", ")}.`);

    // 2. High-null columns (> 10% empty)
    const highNulls = [];
    for (const k of keys) {
      let empties = 0;
      for (let i = 0; i < sample.length; i++) {
        const v = sample[i][k];
        if (v === null || v === undefined || String(v).trim() === "") empties++;
      }
      const pct = (empties / sample.length) * 100;
      if (pct >= 10 && pct < 100) highNulls.push(`${k} (${pct.toFixed(0)}%)`);
    }
    if (highNulls.length) alerts.push(`High missing values: ${highNulls.slice(0, 4).join(", ")}${highNulls.length > 4 ? ` +${highNulls.length - 4} more` : ""}.`);

    // 3. Duplicate primary/ID column check
    const idCol = keys.find((k) => /(^id$|_id$|transaction_id|order_id|billid|record_id|employee\s*number|member_id)$/i.test(k.trim()));
    if (idCol) {
      const nonEmpty = rows.map((r) => String(r[idCol] ?? "").trim()).filter(Boolean);
      const uniq = new Set(nonEmpty).size;
      const dupes = nonEmpty.length - uniq;
      if (dupes > 0) alerts.push(`${dupes.toLocaleString("en-US")} duplicate "${idCol}" value(s) detected (${uniq.toLocaleString("en-US")} unique).`);
    }
    return alerts;
  }

  function render(ctx) {
    const container = document.getElementById("domainPackSection");
    if (!container) return;
    destroyCharts();

    const rows = ctx.rows || [];
    if (!ctx.isCustom || !rows.length) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }

    const sym = ctx.currency || "$";
    // Skip if HR Cockpit or Star-Schema DAX Cockpit already owns this dataset
    if (global.SignalLensHrSuite && global.SignalLensHrSuite.isHrDataset && global.SignalLensHrSuite.isHrDataset(rows)) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }
    const pack =
      buildLoansPack(rows, sym) ||
      buildFraudPack(rows, sym) ||
      buildChurnPack(rows, sym) ||
      buildTransitPack(rows, sym) ||
      buildPersonalFinancePack(rows, sym);

    const dqAlerts = scanUniversalQuality(rows);
    if (!pack && !dqAlerts.length) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }

    const renderKpis = (arr) =>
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
        <div class="ls-chart-box" style="height:235px;"><canvas id="${c.id}"></canvas></div>
      </div>`;

    const primaryCharts = pack ? pack.charts.slice(0, 2) : [];
    const extraCharts = pack ? pack.charts.slice(2) : [];

    container.style.display = "block";
    container.innerHTML = `
      <div class="ls-card" style="margin-bottom:22px;border-color:rgba(47,93,80,0.35);">
        <div class="ls-card-title" style="margin-bottom:12px;">
          <div class="ls-chart-head-left">
            <span style="font-size:14.5px;font-weight:600;">${esc(pack ? pack.title : "Universal Data-Quality Audit")}</span>
            <span class="ls-chart-sub">${esc(pack ? pack.subtitle : "Auto-scanned across all columns of your uploaded dataset")}</span>
          </div>
          <span class="ls-mono" style="font-size:11px;color:var(--pine);">${rows.length.toLocaleString("en-US")} rows${pack ? ` · ${pack.charts.length} visuals` : ""}</span>
        </div>
        ${dqAlerts.length ? `
          <div style="background:rgba(160,63,32,0.06);border:1px solid rgba(160,63,32,0.28);border-radius:8px;padding:10px 14px;margin-bottom:${pack ? "14px" : "0"};font-size:12.5px;">
            <strong class="ls-mono" style="color:var(--clay);font-size:11px;text-transform:uppercase;">Universal Data-Quality Alerts (${dqAlerts.length})</strong>
            <ul style="margin:6px 0 0;padding-left:18px;color:var(--ink);">${dqAlerts.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
          </div>` : ""}
        ${pack ? `
          <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-bottom:${primaryCharts.length ? "14px" : "0"};">
            ${renderKpis(pack.kpis)}
          </div>
          ${primaryCharts.length ? `<div class="ls-charts" style="margin-bottom:${extraCharts.length ? "12px" : "0"};">${primaryCharts.map(renderChartCard).join("")}</div>` : ""}
          ${extraCharts.length ? `
            <details class="ls-star" id="dpExtraChartsDetails" style="margin-top:0;padding:10px 14px;">
              <summary>+ Show More Domain Charts (${extraCharts.length})</summary>
              <div class="ls-charts" style="margin-top:12px;margin-bottom:0;">
                ${extraCharts.map(renderChartCard).join("")}
              </div>
            </details>` : ""}
        ` : ""}
      </div>
    `;

    if (pack && typeof Chart !== "undefined") {
      pack.charts.forEach((c) => {
        const el = document.getElementById(c.id);
        if (el) packCharts.push(new Chart(el, c.config));
      });
      const extraDetails = document.getElementById("dpExtraChartsDetails");
      if (extraDetails) {
        extraDetails.addEventListener("toggle", () => {
          if (extraDetails.open) {
            setTimeout(() => packCharts.forEach((ch) => { try { ch.resize(); } catch {} }), 40);
          }
        });
      }
    }
  }

  global.SignalLensDomainPacks = { render, destroyCharts };
})(window);
