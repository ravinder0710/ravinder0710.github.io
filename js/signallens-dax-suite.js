/**
 * SignalLens — Exact 16-Tab Emperor Cuisine Restaurant Control Center
 * Built strictly from the 283-page Emperor Cuisine Power BI Requirements PDF:
 *   - 23 tables (11 Dimensions + 12 Facts), consistent full branch names
 *   - Exact 16 Tabs with lazy per-tab Chart.js rendering (ultra-fast even on 376K OrderItems!)
 *   - Global Cross-Filter Slicers (Branch, Quarter, Month) propagating across all Fact tables
 *   - Scorecard Matrices with Traffic-Light Conditional Formatting (Green/Yellow/Red)
 *   - Heatmaps (Branch x Month Target %, DayOfWeek x OrderHour, Branch x Day, Branch x Promo, Branch x VIP Month)
 *   - Per-tab "What happened? / Why it matters? / What to do next?" Insight Boxes from Fact_ActionPlan
 *
 * Handles actual CSV encodings accurately ("Yes"/"No", "No-Show", "Top-Up", "VIP Room", "VVIP Room",
 * WALKIN key 0 exclusion, BillAmount headline RM20.69M alongside NetSales RM17.87M, true wallet balance).
 */
(function (global) {
  "use strict";

  const TABS = [
    { id: 1, label: "1. Boss Overview" },
    { id: 2, label: "2. RM20M Target" },
    { id: 3, label: "3. Branch Perf." },
    { id: 4, label: "4. Daily Sales" },
    { id: 5, label: "5. Promotions" },
    { id: 6, label: "6. Menu & Dishes" },
    { id: 7, label: "7. Bookings & Tables" },
    { id: 8, label: "8. VIP & Events" },
    { id: 9, label: "9. Membership" },
    { id: 10, label: "10. Wallet & Voucher" },
    { id: 11, label: "11. 10-Platform" },
    { id: 12, label: "12. Attribution" },
    { id: 13, label: "13. AI Auto-Reply" },
    { id: 14, label: "14. Staff Perf." },
    { id: 15, label: "15. Reviews & CSAT" },
    { id: 16, label: "16. Forecast & Plan" },
  ];

  const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const ANNUAL_TARGET_DEFAULT = 20000000;

  let activeTabId = 1;
  let globalFilters = { branchKey: "ALL", quarter: "ALL", yearMonth: "ALL" };
  let tabCharts = [];
  let lastCtx = null;

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toNum(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return 0;
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    const n = Number(String(v).replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }

  function isTrue(v) {
    if (v === true || v === 1) return true;
    return /^(yes|true|1|y)$/i.test(String(v ?? "").trim());
  }

  function fmtRM(v, sym) {
    const s = sym || "RM";
    const abs = Math.abs(v || 0);
    const sign = v < 0 ? "-" : "";
    if (abs >= 1e6) return `${sign}${s}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${s}${(abs / 1e3).toFixed(1)}K`;
    return `${sign}${s}${Math.round(abs).toLocaleString("en-US")}`;
  }

  function fmtInt(v) {
    return Math.round(v || 0).toLocaleString("en-US");
  }

  function fmtPct(num, den, digits = 1) {
    return den > 0 ? `${((num / den) * 100).toFixed(digits)}%` : "0.0%";
  }

  function pctVal(num, den) {
    return den > 0 ? (num / den) * 100 : 0;
  }

  function destroyCharts() {
    tabCharts.forEach((c) => { try { c.destroy(); } catch {} });
    tabCharts = [];
  }

  function findTable(tables, regex) {
    return (tables || []).find((t) => regex.test(String(t.name || ""))) || null;
  }

  function hasCol(rows, name) {
    return Boolean(rows && rows.length && Object.prototype.hasOwnProperty.call(rows[0], name));
  }

  function trafficBadge(ratio, greenMin, yellowMin) {
    if (ratio >= greenMin) return `<span class="ls-badge" style="background:rgba(47,93,80,0.14);color:#2f5d50;border:1px solid rgba(47,93,80,0.35);">🟢 On Track</span>`;
    if (ratio >= yellowMin) return `<span class="ls-badge" style="background:rgba(201,122,62,0.16);color:#8c4a12;border:1px solid rgba(201,122,62,0.35);">🟡 Watch</span>`;
    return `<span class="ls-badge ls-badge-high">🔴 At Risk</span>`;
  }

  function heatCellStyle(val, min, max) {
    const span = max - min || 1;
    const t = Math.max(0, Math.min(1, (val - min) / span));
    if (t >= 0.66) return "background:rgba(47,93,80,0.20);color:#1f443a;font-weight:600;";
    if (t >= 0.33) return "background:rgba(201,122,62,0.16);color:#7a4010;";
    return "background:rgba(160,63,32,0.16);color:#7d2a12;font-weight:600;";
  }

  function detectApplicable(ctx) {
    const tables = ctx.tables || [];
    const fr = ctx.factRows || [];
    return Boolean(
      findTable(tables, /fact[_-]?(sales|orderitems|booking|target|review|aireplylog|wallet|voucher|platformenquiry|actionplan)/i) ||
      hasCol(fr, "NetLineSales") ||
      hasCol(fr, "NetSales") ||
      hasCol(fr, "BillAmount")
    );
  }

  function buildIndex(ctx) {
    const tables = ctx.tables || [];
    const t = (re) => (findTable(tables, re) || {}).rows || [];

    const dimBranch = t(/dim[_-]?branch/i);
    const dimDate = t(/dim[_-]?date/i);
    const dimCustomer = t(/dim[_-]?customer/i);
    const dimMenu = t(/dim[_-]?menuitem/i);
    const dimPayment = t(/dim[_-]?paymentmethod/i);
    const dimPlatform = t(/dim[_-]?platform/i);
    const dimPromo = t(/dim[_-]?promotion/i);
    const dimStaff = t(/dim[_-]?staff/i);
    const dimTable = t(/dim[_-]?table/i);
    const dimVoucher = t(/dim[_-]?voucher/i);
    const dimCampaign = t(/dim[_-]?campaign/i);

    const fSalesRaw = t(/fact[_-]?sales/i).length ? t(/fact[_-]?sales/i) : (hasCol(ctx.allFactRows, "NetSales") ? ctx.allFactRows : []);
    const fOrderTable = findTable(tables, /fact[_-]?orderitems/i);
    const fOrderRaw = fOrderTable ? fOrderTable.rows : (hasCol(ctx.allFactRows, "NetLineSales") ? ctx.allFactRows : []);
    const orderStreamed = Boolean(
      ctx.streamSummary &&
      /fact[_-]?orderitems/i.test(String(ctx.streamSummary.fileName || "")) &&
      Array.isArray(ctx.streamSummary.dishBySlice) &&
      ctx.streamSummary.dishBySlice.length > 0
    );
    const fTargetRaw = t(/fact[_-]?target/i);
    const fBookingRaw = t(/fact[_-]?booking/i);
    const fWalletRaw = t(/fact[_-]?wallet/i);
    const fVoucherRaw = t(/fact[_-]?voucher/i);
    const fContentRaw = t(/fact[_-]?platformcontent/i);
    const fEnquiryRaw = t(/fact[_-]?platformenquiry/i);
    const fFollowersRaw = t(/fact[_-]?platformfollowers/i);
    const fReviewRaw = t(/fact[_-]?review/i);
    const fAIRaw = t(/fact[_-]?aireplylog/i);
    const fActionRaw = t(/fact[_-]?actionplan/i);

    // Build fast Dimension lookup maps
    const branchMap = new Map();
    const branchShort = new Map();
    dimBranch.forEach((b) => {
      const k = String(b.BranchKey);
      branchMap.set(k, String(b.BranchName || b.ShortName || `Branch ${k}`));
      branchShort.set(k, String(b.ShortName || b.BranchName || `B${k}`));
    });
    const dateMap = new Map();
    dimDate.forEach((d) => dateMap.set(String(d.DateKey), d));
    const dateFallback = (dk) => {
      const s = String(dk || "").trim();
      if (/^\d{8}$/.test(s)) {
        const y = s.slice(0, 4); const m = Number(s.slice(4, 6)); const dd = Number(s.slice(6, 8));
        const dt = new Date(Number(y), m - 1, dd);
        const dow = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dt.getDay()];
        return { DateKey: s, Date: `${y}-${s.slice(4, 6)}-${s.slice(6, 8)}`, YearMonth: `${y}-${s.slice(4, 6)}`, Quarter: `Q${Math.ceil(m / 3)}`, MonthShort: MONTH_SHORT[m - 1] || "", MonthYearLabel: `${MONTH_SHORT[m - 1] || ""} ${y}`, DayOfWeek: dow, IsWeekend: dt.getDay() === 0 || dt.getDay() === 6 ? "Yes" : "No" };
      }
      return null;
    };
    const getDate = (dk) => dateMap.get(String(dk)) || dateFallback(dk);
    const getBranch = (bk) => branchMap.get(String(bk)) || `Branch ${bk}`;
    const getBranchShort = (bk) => branchShort.get(String(bk)) || getBranch(bk);

    const promoMap = new Map([["0", { PromoName: "No Promotion", PromoType: "None", IsEvent: "No", TargetMargin: 0 }]]);
    dimPromo.forEach((p) => promoMap.set(String(p.PromotionKey), p));
    const menuMap = new Map();
    dimMenu.forEach((m) => menuMap.set(String(m.MenuItemKey), m));
    const payMap = new Map();
    dimPayment.forEach((p) => payMap.set(String(p.PaymentMethodKey), String(p.PaymentMethod || p.PaymentMethodKey)));
    const platMap = new Map([["0", "Direct / Walk-In"]]);
    dimPlatform.forEach((p) => platMap.set(String(p.PlatformKey), String(p.PlatformName || `P${p.PlatformKey}`)));
    const staffMap = new Map([["0", "Self-Service / App"]]);
    dimStaff.forEach((s) => staffMap.set(String(s.StaffKey), String(s.StaffName || `Staff ${s.StaffKey}`)));
    const voucherDimMap = new Map();
    dimVoucher.forEach((v) => voucherDimMap.set(String(v.VoucherCampaignKey), String(v.CampaignName || `V${v.VoucherCampaignKey}`)));
    const campMap = new Map([["0", "Organic / Direct"]]);
    dimCampaign.forEach((c) => campMap.set(String(c.CampaignKey), String(c.CampaignName || `C${c.CampaignKey}`)));
    const tableDimMap = new Map();
    dimTable.forEach((tb) => tableDimMap.set(String(tb.TableKey), tb));
    const custMap = new Map();
    dimCustomer.forEach((c) => custMap.set(String(c.CustomerKey), c));

    // Apply global slicers (Branch, Quarter, YearMonth) consistently across every Fact table
    const bkSel = globalFilters.branchKey;
    const qSel = globalFilters.quarter;
    const ymSel = globalFilters.yearMonth;
    const matchRow = (r, branchField, dateField) => {
      if (bkSel !== "ALL" && branchField && String(r[branchField] ?? "") !== bkSel && String(r[branchField] ?? "") !== "0") return false;
      if ((qSel !== "ALL" || ymSel !== "ALL") && dateField) {
        const d = getDate(r[dateField]);
        if (!d) return false;
        if (qSel !== "ALL" && String(d.Quarter) !== qSel) return false;
        if (ymSel !== "ALL" && String(d.YearMonth) !== ymSel) return false;
      }
      return true;
    };

    const fSales = fSalesRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fOrder = fOrderRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fTarget = fTargetRaw.filter((r) => {
      if (bkSel !== "ALL" && String(r.BranchKey) !== bkSel) return false;
      if (ymSel !== "ALL" && String(r.YearMonth) !== ymSel) return false;
      if (qSel !== "ALL") {
        const mn = Number(r.MonthNum || String(r.YearMonth || "").slice(5, 7));
        if (`Q${Math.ceil(mn / 3)}` !== qSel) return false;
      }
      return true;
    });
    const fBooking = fBookingRaw.filter((r) => matchRow(r, "BranchKey", "VisitDateKey"));
    const fWallet = fWalletRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fVoucher = fVoucherRaw.filter((r) => matchRow(r, "BranchKey", "IssueDateKey"));
    const fContent = fContentRaw.filter((r) => matchRow(r, "BranchKeyMentioned", "PostDateKey"));
    const fEnquiry = fEnquiryRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fFollowers = fFollowersRaw.filter((r) => {
      if (ymSel !== "ALL" && String(r.YearMonth) !== ymSel) return false;
      if (qSel !== "ALL") {
        const mn = Number(String(r.YearMonth || "").slice(5, 7));
        if (`Q${Math.ceil(mn / 3)}` !== qSel) return false;
      }
      return true;
    });
    const fReview = fReviewRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fAI = fAIRaw.filter((r) => matchRow(r, "BranchKey", "DateKey"));
    const fAction = fActionRaw.filter((r) => {
      if (bkSel !== "ALL" && String(r.BranchKey) !== "0" && String(r.BranchKey) !== bkSel) return false;
      return true;
    });

    const membersOnly = dimCustomer.filter((c) => String(c.CustomerKey) !== "0" && String(c.MemberCode || "").toUpperCase() !== "WALKIN" && (bkSel === "ALL" || String(c.HomeBranchKey) === bkSel));
    const visibleBranches = bkSel === "ALL" ? dimBranch : dimBranch.filter((b) => String(b.BranchKey) === bkSel);
    const sliceMatches = (bk, ym) => {
      if (bkSel !== "ALL" && String(bk) !== bkSel && String(bk) !== "0") return false;
      if (ymSel !== "ALL" && ym !== ymSel) return false;
      if (qSel !== "ALL" && ym && ym !== "ALL") {
        const mn = Number(String(ym).slice(5, 7));
        if (`Q${Math.ceil(mn / 3)}` !== qSel) return false;
      }
      return true;
    };

    // Available filter options
    const allYms = Array.from(new Set([...dimDate.map((d) => String(d.YearMonth || "")), ...fTargetRaw.map((r) => String(r.YearMonth || ""))].filter(Boolean))).sort();
    const allBranches = Array.from(branchMap.entries()).map(([k, name]) => ({ k, name }));

    // Core Reusable Measures (from PDF pages 85–87, handling actual CSV encodings)
    const billTotal = fSales.reduce((s, r) => s + toNum(r.BillAmount), 0);
    const grossTotal = fSales.reduce((s, r) => s + toNum(r.GrossSales), 0);
    const netTotal = fSales.reduce((s, r) => s + toNum(r.NetSales), 0);
    const discTotal = fSales.reduce((s, r) => s + toNum(r.DiscountAmount), 0);
    const upsellTotal = fSales.reduce((s, r) => s + toNum(r.UpsellAmount), 0);
    const useStreamFallback = !fSales.length && ctx.streamSummary && ctx.streamSummary.dax;
    const headlineSales = billTotal || netTotal || (useStreamFallback ? ctx.streamSummary.dax.oNet : 0);
    const targetSum = fTarget.reduce((s, r) => s + toNum(r.WeightedMonthlyTarget), 0) || (bkSel === "ALL" && qSel === "ALL" && ymSel === "ALL" ? ANNUAL_TARGET_DEFAULT : 0);
    const achRatio = targetSum > 0 ? headlineSales / targetSum : 0;

    return {
      sym: ctx.currency || "RM",
      dimBranch, visibleBranches, dimDate, dimCustomer, dimMenu, dimPayment, dimPlatform, dimPromo, dimStaff, dimTable, dimVoucher, dimCampaign,
      fSales, fOrder, fTarget, fBooking, fWallet, fVoucher, fContent, fEnquiry, fFollowers, fReview, fAI, fAction, membersOnly,
      orderStreamed, sliceMatches,
      branchMap, branchShort, getDate, getBranch, getBranchShort, promoMap, menuMap, payMap, platMap, staffMap, voucherDimMap, campMap, tableDimMap, custMap,
      allYms, allBranches,
      billTotal, grossTotal, netTotal, discTotal, upsellTotal, headlineSales, targetSum, achRatio,
      streamSummary: ctx.streamSummary || null,
      totalTablesLoaded: tables.length,
    };
  }

  function kpiHtml(cards) {
    return `<div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));margin-bottom:14px;">${cards.map((c) => `
      <article class="ls-kpi ${c.alert ? "is-alert" : ""}" style="min-height:108px;padding:12px 14px;">
        <div class="ls-kpi-label" style="min-height:1.8em;">${esc(c.label)}</div>
        <div class="ls-kpi-val" style="font-size:clamp(1.2rem,1.6vw,1.55rem);margin:4px 0 6px;">${c.rawHtml ? c.value : esc(c.value)}</div>
        <div class="ls-kpi-sub">${esc(c.sub || "")}</div>
      </article>`).join("")}</div>`;
  }

  function chartSlot(id, title, sub, h = 240) {
    return `<div style="background:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:12px 14px;">
      <div class="ls-card-title" style="margin-bottom:8px;"><div class="ls-chart-head-left"><span>${esc(title)}</span>${sub ? `<span class="ls-chart-sub">${esc(sub)}</span>` : ""}</div></div>
      <div class="ls-chart-box" style="height:${h}px;"><canvas id="${id}"></canvas></div>
    </div>`;
  }

  function matrixHtml(title, headers, rows, sub) {
    return `<div style="background:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:12px 14px;margin-top:14px;">
      <div class="ls-card-title" style="margin-bottom:8px;"><div class="ls-chart-head-left"><span>${esc(title)}</span>${sub ? `<span class="ls-chart-sub">${esc(sub)}</span>` : ""}</div></div>
      <div class="ls-table-wrap"><table class="ls-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>
    </div>`;
  }

  function insightBox(ix, tabKeywords, fallbackText) {
    const match = ix.fAction.find((a) => tabKeywords.some((kw) => String(a.Tab || "").toLowerCase().includes(kw) || String(a.Category || "").toLowerCase().includes(kw)));
    const what = match ? match.Finding_WhatHappened : fallbackText.what;
    const why = match ? match.Rationale_WhyItMatters : fallbackText.why;
    const next = match ? `${match.Action_WhatToDoNext}${match.ExpectedImpactRM ? ` (Est. ${fmtRM(toNum(match.ExpectedImpactRM), ix.sym)})` : ""}` : fallbackText.next;
    return `<div style="margin-top:14px;background:rgba(47,93,80,0.05);border:1px solid rgba(47,93,80,0.28);border-radius:10px;padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;font-size:12.5px;">
      <div><strong class="ls-mono" style="color:var(--clay);font-size:11px;text-transform:uppercase;">What Happened?</strong><p style="margin:4px 0 0;">${esc(what)}</p></div>
      <div><strong class="ls-mono" style="color:#8c4a12;font-size:11px;text-transform:uppercase;">Why It Matters?</strong><p style="margin:4px 0 0;">${esc(why)}</p></div>
      <div><strong class="ls-mono" style="color:var(--pine);font-size:11px;text-transform:uppercase;">What To Do Next?</strong><p style="margin:4px 0 0;">${esc(next)}</p></div>
    </div>`;
  }

  function addChart(chartSpecs, id, config) {
    chartSpecs.push({ id, config });
  }

  function buildTabView(tabId, ix) {
    const s = ix.sym;
    const specs = [];
    let html = "";

    /* ============ TAB 1: BOSS OVERVIEW ============ */
    if (tabId === 1) {
      const bMap = new Map();
      ix.fSales.forEach((r) => bMap.set(String(r.BranchKey), (bMap.get(String(r.BranchKey)) || 0) + toNum(r.BillAmount)));
      const bSorted = Array.from(bMap.entries()).map(([k, v]) => ({ name: ix.getBranch(k), short: ix.getBranchShort(k), v })).sort((a, b) => b.v - a.v);
      const best = bSorted[0]; const worst = bSorted[bSorted.length - 1];
      const vipBks = ix.fBooking.filter((b) => /vip/i.test(String(b.RoomType))).length;
      const evtBks = ix.fBooking.filter((b) => isTrue(b.IsEvent)).length;
      const actMem = ix.membersOnly.filter((c) => String(c.Status) === "Active").length;
      const wTop = ix.fWallet.filter((w) => /top/i.test(String(w.TxnType))).reduce((a, w) => a + toNum(w.Amount), 0);
      const avgR = ix.fReview.length ? ix.fReview.reduce((a, r) => a + toNum(r.Rating), 0) / ix.fReview.length : 0;
      const pTop = new Map(); ix.fSales.forEach((r) => { const k = String(r.PromotionKey); if (k !== "0") pTop.set(k, (pTop.get(k) || 0) + toNum(r.BillAmount)); });
      const topPromo = Array.from(pTop.entries()).sort((a, b) => b[1] - a[1])[0];
      const eTop = new Map(); ix.fEnquiry.forEach((e) => { const k = String(e.PlatformKey); eTop.set(k, (eTop.get(k) || 0) + 1); });
      const topPlat = Array.from(eTop.entries()).sort((a, b) => b[1] - a[1])[0];

      html += kpiHtml([
        { label: "Total Sales (BillAmount)", value: fmtRM(ix.headlineSales, s), sub: `NetSales ex-tax: ${fmtRM(ix.netTotal, s)}` },
        { label: "Target Achievement %", value: fmtPct(ix.headlineSales, ix.targetSum), sub: `Target ${fmtRM(ix.targetSum, s)} · Net ${fmtPct(ix.netTotal, ix.targetSum)}`, alert: ix.achRatio < 0.9 },
        { label: "Sales Gap (Target − Actual)", value: fmtRM(ix.targetSum - ix.headlineSales, s), sub: ix.headlineSales >= ix.targetSum ? "Surplus above target" : "Shortfall vs target", alert: ix.headlineSales < ix.targetSum },
        { label: "Target Status", value: trafficBadge(ix.achRatio, 0.9, 0.7), rawHtml: true, sub: "Green ≥90% · Yellow ≥70%" },
        { label: "Total / VIP / Event Bookings", value: fmtInt(ix.fBooking.length), sub: `VIP+VVIP: ${fmtInt(vipBks)} · Events: ${fmtInt(evtBks)}` },
        { label: "Members / Active / Wallet", value: fmtInt(ix.membersOnly.length), sub: `Active: ${fmtInt(actMem)} · Top-Up: ${fmtRM(wTop, s)}` },
        { label: "Best / Weakest Branch", value: best ? best.short : "N/A", sub: worst ? `Weakest: ${worst.short} (${fmtRM(worst.v, s)})` : "" },
        { label: "Top Promo / Platform / Rating", value: `${avgR.toFixed(2)}★`, sub: `${topPromo ? ((ix.promoMap.get(topPromo[0]) || {}).PromoName || `Promo ${topPromo[0]}`).slice(0, 14) : "-"} · ${topPlat ? ix.platMap.get(topPlat[0]) : "-"}` },
      ]);

      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp1Trend", "Monthly Actual Sales vs Weighted Target", "BillAmount collected vs Fact_Target")}
        ${chartSlot("emp1Branch", "Branch Ranking (Total Sales)", "Descending — Best vs Weakest branch")}
      </div>`;

      const mAct = new Map(); const mTgt = new Map();
      ix.fSales.forEach((r) => { const d = ix.getDate(r.DateKey); if (d) mAct.set(d.YearMonth, (mAct.get(d.YearMonth) || 0) + toNum(r.BillAmount)); });
      ix.fTarget.forEach((r) => mTgt.set(String(r.YearMonth), (mTgt.get(String(r.YearMonth)) || 0) + toNum(r.WeightedMonthlyTarget)));
      const yms = Array.from(new Set([...mAct.keys(), ...mTgt.keys()])).sort();
      addChart(specs, "emp1Trend", { type: "line", data: { labels: yms, datasets: [{ label: "Actual Sales", data: yms.map((k) => Math.round(mAct.get(k) || 0)), borderColor: "#2f5d50", backgroundColor: "rgba(47,93,80,0.10)", fill: true, tension: 0.3 }, { label: "Weighted Target", data: yms.map((k) => Math.round(mTgt.get(k) || 0)), borderColor: "#a03f20", borderDash: [6, 4], tension: 0.3 }] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp1Branch", { type: "bar", data: { labels: bSorted.map((x) => x.name), datasets: [{ data: bSorted.map((x) => Math.round(x.v)), backgroundColor: bSorted.map((_, i) => i === 0 ? "#2f5d50" : i === bSorted.length - 1 ? "#a03f20" : "#c97a3e"), borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });

      const topActions = [...ix.fAction].sort((a, b) => toNum(b.ExpectedImpactRM) - toNum(a.ExpectedImpactRM)).slice(0, 5);
      if (topActions.length) {
        html += matrixHtml("Priority Action Plan (Owner Daily Focus)", ["Priority", "What Happened", "Action Next", "Impact", "Status"], topActions.map((a) => `<tr><td><span class="ls-badge ${a.Priority === "High" ? "ls-badge-high" : "ls-badge-medium"}">${esc(a.Priority)}</span></td><td>${esc(a.Finding_WhatHappened)}</td><td>${esc(a.Action_WhatToDoNext)}</td><td class="ls-mono" style="color:var(--pine);">${esc(fmtRM(toNum(a.ExpectedImpactRM), s))}</td><td class="ls-mono">${esc(a.Status)}</td></tr>`));
      }
      html += insightBox(ix, ["overview", "sales"], { what: `Group collected ${fmtRM(ix.headlineSales, s)} (${fmtPct(ix.headlineSales, ix.targetSum)} vs ${fmtRM(ix.targetSum, s)} target).`, why: `NetSales ex-tax is ${fmtRM(ix.netTotal, s)} (${fmtPct(ix.netTotal, ix.targetSum)}).`, next: `Focus on weakest branch (${worst ? worst.short : "-"}) and highest-impact open action items.` });
    }

    /* ============ TAB 2: RM20 MILLION TARGET ============ */
    else if (tabId === 2) {
      const mAct = new Map(); const mTgt = new Map();
      ix.fSales.forEach((r) => { const d = ix.getDate(r.DateKey); if (d) mAct.set(d.YearMonth, (mAct.get(d.YearMonth) || 0) + toNum(r.BillAmount)); });
      ix.fTarget.forEach((r) => mTgt.set(String(r.YearMonth), (mTgt.get(String(r.YearMonth)) || 0) + toNum(r.WeightedMonthlyTarget)));
      const yms = Array.from(new Set([...mAct.keys(), ...mTgt.keys()])).sort();
      const bAct = new Map(); const bTgt = new Map();
      const bmAct = new Map(); const bmTgt = new Map();
      ix.fSales.forEach((r) => { const bk = String(r.BranchKey); const d = ix.getDate(r.DateKey); bAct.set(bk, (bAct.get(bk) || 0) + toNum(r.BillAmount)); if (d) { const k = `${bk}|${d.YearMonth}`; bmAct.set(k, (bmAct.get(k) || 0) + toNum(r.BillAmount)); } });
      ix.fTarget.forEach((r) => { const bk = String(r.BranchKey); bTgt.set(bk, (bTgt.get(bk) || 0) + toNum(r.WeightedMonthlyTarget)); const k = `${bk}|${r.YearMonth}`; bmTgt.set(k, (bmTgt.get(k) || 0) + toNum(r.WeightedMonthlyTarget)); });
      const bKeys = Array.from(new Set([...bAct.keys(), ...bTgt.keys()]));
      const bRows = bKeys.map((k) => ({ name: ix.getBranch(k), short: ix.getBranchShort(k), k, act: bAct.get(k) || 0, tgt: bTgt.get(k) || 0, gap: (bTgt.get(k) || 0) - (bAct.get(k) || 0), pct: pctVal(bAct.get(k) || 0, bTgt.get(k) || 0) })).sort((a, b) => b.pct - a.pct);

      const rem = Math.max(0, ix.targetSum - ix.headlineSales);
      const dayCount = new Set(ix.fSales.map((r) => r.DateKey)).size || 1;
      const runRateForecast = (ix.headlineSales / dayCount) * 365;
      html += kpiHtml([
        { label: "Annual / Period Target", value: fmtRM(ix.targetSum, s), sub: "WeightedMonthlyTarget sum" },
        { label: "Actual Sales (BillAmt)", value: fmtRM(ix.headlineSales, s), sub: `NetSales ex-tax: ${fmtRM(ix.netTotal, s)}` },
        { label: "Target Achievement %", value: fmtPct(ix.headlineSales, ix.targetSum), sub: `Status: ${ix.achRatio >= 1 ? "On Track" : ix.achRatio >= 0.85 ? "Watch" : "At Risk"}`, alert: ix.achRatio < 0.9 },
        { label: "Sales Gap (Target − Actual)", value: fmtRM(ix.targetSum - ix.headlineSales, s), sub: ix.headlineSales >= ix.targetSum ? "Surplus above target" : "Shortfall vs target", alert: ix.headlineSales < ix.targetSum },
        { label: "Full-Year Run-Rate", value: fmtRM(runRateForecast, s), sub: `Across ${dayCount} trading day(s)` },
        { label: "Required Daily (to close)", value: fmtRM(rem / 30, s), sub: rem > 0 ? "If 30 days left" : "Target already met!" },
      ]);

      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp2Monthly", "Monthly Actual vs Target (Line & Column)", "Dim_Date[YearMonth]")}
        ${chartSlot("emp2Branch", "Branch Target Achievement %", "Green ≥100% · Yellow ≥80% · Red <80%")}
      </div>`;
      addChart(specs, "emp2Monthly", { data: { labels: yms, datasets: [{ type: "bar", label: "Actual Sales", data: yms.map((k) => Math.round(mAct.get(k) || 0)), backgroundColor: "#2f5d50", borderRadius: 4 }, { type: "line", label: "Weighted Target", data: yms.map((k) => Math.round(mTgt.get(k) || 0)), borderColor: "#a03f20", borderWidth: 2, tension: 0.25 }] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp2Branch", { type: "bar", data: { labels: bRows.map((x) => `${x.short} (${x.pct.toFixed(1)}%)`), datasets: [{ data: bRows.map((x) => Math.round(x.pct * 10) / 10), backgroundColor: bRows.map((x) => x.pct >= 100 ? "#2f5d50" : x.pct >= 80 ? "#c97a3e" : "#a03f20"), borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } } } } });

      // Monthly Target Heatmap Matrix (Branch x Month)
      html += matrixHtml(
        "Monthly Target Achievement Heatmap (Branch × Month)",
        ["Branch", ...yms.map((ym) => ym.slice(5))],
        bRows.map((b) => `<tr><td><strong>${esc(b.short)}</strong></td>${yms.map((ym) => { const p = pctVal(bmAct.get(`${b.k}|${ym}`) || 0, bmTgt.get(`${b.k}|${ym}`) || 0); return `<td class="ls-mono" style="text-align:center;${heatCellStyle(p, 75, 115)}">${p.toFixed(0)}%</td>`; }).join("")}</tr>`),
        "Green = Above Target · Yellow = Near · Red = Below"
      );
      html += insightBox(ix, ["target", "sales"], { what: `Collected sales hit ${fmtPct(ix.headlineSales, ix.targetSum)} of weighted target (NetSales: ${fmtPct(ix.netTotal, ix.targetSum)}).`, why: `Tracking both BillAmount and ex-tax NetSales ensures accurate board pacing.`, next: `Monitor underperforming branch-month cells in the heatmap and reallocate promo spend.` });
    }

    /* ============ TAB 3: BRANCH PERFORMANCE ============ */
    else if (tabId === 3) {
      const bMap = new Map();
      ix.dimBranch.forEach((b) => bMap.set(String(b.BranchKey), { k: String(b.BranchKey), name: b.BranchName, short: b.ShortName, sales: 0, net: 0, bills: 0, custs: new Set(), bks: 0, conf: 0, rSum: 0, rCnt: 0, comp: 0, signups: 0 }));
      ix.fSales.forEach((r) => { const o = bMap.get(String(r.BranchKey)); if (!o) return; o.sales += toNum(r.BillAmount); o.net += toNum(r.NetSales); o.bills++; if (r.CustomerKey && r.CustomerKey !== "0") o.custs.add(r.CustomerKey); });
      ix.fBooking.forEach((r) => { const o = bMap.get(String(r.BranchKey)); if (!o) return; o.bks++; if (r.Status === "Confirmed") o.conf++; });
      ix.fReview.forEach((r) => { const o = bMap.get(String(r.BranchKey)); if (!o) return; o.rSum += toNum(r.Rating); o.rCnt++; if (isTrue(r.HasComplaint)) o.comp++; });
      ix.dimCustomer.forEach((c) => { if (String(c.CustomerKey) === "0") return; const o = bMap.get(String(c.HomeBranchKey)); if (o) o.signups++; });
      const rows = Array.from(bMap.values()).filter((x) => x.bills > 0 || x.bks > 0).sort((a, b) => b.sales - a.sales);
      const topR = [...rows].sort((a, b) => (b.rSum / (b.rCnt || 1)) - (a.rSum / (a.rCnt || 1)))[0];
      const worstC = [...rows].sort((a, b) => b.comp - a.comp)[0];

      html += kpiHtml([
        { label: "Total Sales (All Branches)", value: fmtRM(ix.headlineSales, s), sub: `${fmtInt(ix.fSales.length)} bills` },
        { label: "Highest Sales Branch", value: rows[0] ? rows[0].short : "-", sub: rows[0] ? fmtRM(rows[0].sales, s) : "" },
        { label: "Avg Bill Value", value: fmtRM(ix.headlineSales / (ix.fSales.length || 1), s), sub: `Net ABV: ${fmtRM(ix.netTotal / (ix.fSales.length || 1), s)}` },
        { label: "Best Rated Branch", value: topR ? `${topR.short} (${(topR.rSum / (topR.rCnt || 1)).toFixed(2)}★)` : "-", sub: "From Fact_Review" },
        { label: "Most Complaints", value: worstC ? `${worstC.short} (${worstC.comp})` : "-", sub: "Immediate QA focus", alert: worstC && worstC.comp >= 30 },
        { label: "Booking Conv %", value: fmtPct(ix.fBooking.filter((b) => b.Status === "Confirmed").length, ix.fBooking.length), sub: `${fmtInt(ix.fBooking.length)} total bookings` },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp3Sales", "Sales by Branch (Descending)", "Consistent Dim_Branch[BranchName]")}
        ${chartSlot("emp3Comp", "Ratings & Complaints by Branch", "Avg Rating vs Complaint Count")}
      </div>`;
      addChart(specs, "emp3Sales", { type: "bar", data: { labels: rows.map((x) => x.short), datasets: [{ label: "Sales", data: rows.map((x) => Math.round(x.sales)), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp3Comp", { type: "bar", data: { labels: rows.map((x) => `${x.short} (${(x.rSum / (x.rCnt || 1)).toFixed(2)}★)`), datasets: [{ label: "Complaints", data: rows.map((x) => x.comp), backgroundColor: rows.map((x) => x.comp >= 30 ? "#a03f20" : "#c97a3e"), borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } } });

      html += matrixHtml("Branch Scorecard Matrix (Ranked)", ["Rank", "Branch", "Sales", "Bills", "Members", "Avg Bill", "Book Conv %", "Rating", "Complaints", "Signups"], rows.map((x, i) => `<tr><td class="ls-mono">#${i + 1}</td><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtRM(x.sales, s)}</td><td class="ls-mono">${fmtInt(x.bills)}</td><td class="ls-mono">${fmtInt(x.custs.size)}</td><td class="ls-mono">${fmtRM(x.sales / (x.bills || 1), s)}</td><td class="ls-mono">${fmtPct(x.conf, x.bks)}</td><td class="ls-mono">${(x.rSum / (x.rCnt || 1)).toFixed(2)}★</td><td class="ls-mono" style="color:${x.comp >= 30 ? "var(--clay)" : "inherit"};font-weight:600;">${x.comp}</td><td class="ls-mono">${fmtInt(x.signups)}</td></tr>`));
      html += insightBox(ix, ["branch", "reputation"], { what: `${rows[0] ? rows[0].name : "-"} leads sales while ${worstC ? worstC.name : "-"} leads complaints (${worstC ? worstC.comp : 0}).`, why: `High complaints erode repeat visits and booking conversions.`, next: `Deploy manager coaching and QA audits at ${worstC ? worstC.short : "high-complaint branches"}.` });
    }

    /* ============ TAB 4: DAILY SALES MONITORING ============ */
    else if (tabId === 4) {
      const dpMap = new Map(); const weMap = new Map([["Weekday", 0], ["Weekend", 0]]);
      const hrMap = new Map(); const payMapAgg = new Map(); const svcMap = new Map();
      const dowHr = new Map(); const brDow = new Map();
      ix.fSales.forEach((r) => {
        const amt = toNum(r.BillAmount);
        const d = ix.getDate(r.DateKey);
        const dp = String(r.DiningPeriod || "Other");
        dpMap.set(dp, (dpMap.get(dp) || 0) + amt);
        const hr = Math.round(toNum(r.OrderHour));
        hrMap.set(hr, (hrMap.get(hr) || 0) + amt);
        const pm = ix.payMap.get(String(r.PaymentMethodKey)) || `Method ${r.PaymentMethodKey}`;
        payMapAgg.set(pm, (payMapAgg.get(pm) || 0) + amt);
        const sv = String(r.ServiceType || "Other");
        svcMap.set(sv, (svcMap.get(sv) || 0) + amt);
        if (d) {
          weMap.set(isTrue(d.IsWeekend) ? "Weekend" : "Weekday", weMap.get(isTrue(d.IsWeekend) ? "Weekend" : "Weekday") + amt);
          const k1 = `${d.DayOfWeek}|${hr}`; dowHr.set(k1, (dowHr.get(k1) || 0) + amt);
          const k2 = `${r.BranchKey}|${d.DayOfWeek}`; brDow.set(k2, (brDow.get(k2) || 0) + amt);
        }
      });
      const hrs = Array.from(hrMap.keys()).sort((a, b) => a - b);
      const peakHr = [...hrMap.entries()].sort((a, b) => b[1] - a[1])[0];
      const weakHr = [...hrMap.entries()].sort((a, b) => a[1] - b[1])[0];
      const dayCount = new Set(ix.fSales.map((r) => r.DateKey)).size || 1;
      const avgDaily = ix.headlineSales / dayCount;
      const dailyTarget = ix.targetSum / dayCount;

      html += kpiHtml([
        { label: "Avg Daily Sales", value: fmtRM(avgDaily, s), sub: `Target avg: ${fmtRM(dailyTarget, s)}/day` },
        { label: "Peak Hour", value: peakHr ? `${String(peakHr[0]).padStart(2, "0")}:00` : "-", sub: peakHr ? fmtRM(peakHr[1], s) : "" },
        { label: "Weakest Hour", value: weakHr ? `${String(weakHr[0]).padStart(2, "0")}:00` : "-", sub: weakHr ? fmtRM(weakHr[1], s) : "", alert: true },
        { label: "Dinner vs Lunch", value: fmtRM(dpMap.get("Dinner") || 0, s), sub: `Lunch: ${fmtRM(dpMap.get("Lunch") || 0, s)}` },
        { label: "Weekend Sales", value: fmtRM(weMap.get("Weekend") || 0, s), sub: `Weekday: ${fmtRM(weMap.get("Weekday") || 0, s)}` },
        { label: "Top Service Type", value: [...svcMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "-", sub: "Dine-in / Event / VIP / Takeaway" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:14px;">
        ${chartSlot("emp4Hour", "Sales by Order Hour (Peak vs Dead)", "Highlights 12–14 Lunch & 19–21 Dinner rush")}
        ${chartSlot("emp4Pay", "Sales by Payment Method (Donut)", "Dim_PaymentMethod")}
      </div><div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp4Dp", "Lunch vs Dinner vs Tea", "Fact_Sales[DiningPeriod]")}
        ${chartSlot("emp4Svc", "Sales by Service Type", "Dine-in / Event / VIP Room / Takeaway")}
      </div>`;
      addChart(specs, "emp4Hour", { type: "bar", data: { labels: hrs.map((h) => `${String(h).padStart(2, "0")}:00`), datasets: [{ data: hrs.map((h) => Math.round(hrMap.get(h))), backgroundColor: hrs.map((h) => (h >= 12 && h <= 13) || (h >= 19 && h <= 20) ? "#a03f20" : "#2f5d50"), borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      const pmArr = Array.from(payMapAgg.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp4Pay", { type: "doughnut", data: { labels: pmArr.map((x) => x[0]), datasets: [{ data: pmArr.map((x) => Math.round(x[1])), backgroundColor: ["#2f5d50", "#a03f20", "#c97a3e", "#5b7c99", "#7b6d8d", "#b88b4a", "#4a4439"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } } });
      const dpArr = Array.from(dpMap.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp4Dp", { type: "bar", data: { labels: dpArr.map((x) => x[0]), datasets: [{ data: dpArr.map((x) => Math.round(x[1])), backgroundColor: ["#a03f20", "#c97a3e", "#7b6d8d"], borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      const svArr = Array.from(svcMap.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp4Svc", { type: "bar", data: { labels: svArr.map((x) => x[0]), datasets: [{ data: svArr.map((x) => Math.round(x[1])), backgroundColor: "#5b7c99", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });

      // Daily Branch Heatmap (Branch x DayOfWeek)
      const allVals = []; ix.visibleBranches.forEach((b) => DAY_ORDER.forEach((dw) => allVals.push(brDow.get(`${b.BranchKey}|${dw}`) || 0)));
      const mn = allVals.length ? Math.min(...allVals) : 0; const mx = allVals.length ? Math.max(...allVals) : 1;
      html += matrixHtml("Daily Branch Heatmap (Branch × DayOfWeek)", ["Branch", ...DAY_ORDER.map((d) => d.slice(0, 3))], ix.visibleBranches.map((b) => `<tr><td><strong>${esc(b.ShortName)}</strong></td>${DAY_ORDER.map((dw) => { const v = brDow.get(`${b.BranchKey}|${dw}`) || 0; return `<td class="ls-mono" style="text-align:center;${heatCellStyle(v, mn, mx)}">${fmtRM(v, s)}</td>`; }).join("")}</tr>`));
      html += insightBox(ix, ["traffic", "daily"], { what: `Peak hour is ${peakHr ? peakHr[0] + ":00" : "-"} (${peakHr ? fmtRM(peakHr[1], s) : ""}) while ${weakHr ? weakHr[0] + ":00" : "-"} is slowest.`, why: `Fixed kitchen overheads run idle during weekday tea & early lunch hours.`, next: `Deploy express weekday lunch sets and tea-time bundles between 14:00–17:00.` });
    }

    /* ============ TAB 5: PROMOTION PERFORMANCE ============ */
    else if (tabId === 5) {
      const pAgg = new Map();
      const useStreamPromo = ix.orderStreamed && Array.isArray(ix.streamSummary.promoBySlice) && ix.streamSummary.promoBySlice.length > 0;
      if (useStreamPromo) {
        ix.streamSummary.promoBySlice.forEach((sl) => {
          if (!ix.sliceMatches(sl.bk, sl.ym)) return;
          const pk = String(sl.pk ?? "0");
          const cur = pAgg.get(pk) || { name: (ix.promoMap.get(pk) || {}).PromoName || `Promo #${pk}`, sales: 0, disc: 0, gp: 0, qty: 0, addon: 0 };
          cur.sales += toNum(sl.sales); cur.disc += toNum(sl.disc); cur.gp += toNum(sl.gp); cur.qty += toNum(sl.qty); cur.addon += toNum(sl.addon);
          pAgg.set(pk, cur);
        });
      } else {
        const src = ix.fOrder.length ? ix.fOrder : ix.fSales;
        const isOrder = ix.fOrder.length > 0;
        src.forEach((r) => {
          const pk = String(r.PromotionKey ?? "0");
          const cur = pAgg.get(pk) || { name: (ix.promoMap.get(pk) || {}).PromoName || `Promo #${pk}`, sales: 0, disc: 0, gp: 0, qty: 0, addon: 0 };
          cur.sales += toNum(isOrder ? r.NetLineSales : r.NetSales);
          cur.disc += toNum(isOrder ? r.LineDiscount : r.DiscountAmount);
          cur.gp += toNum(r.GrossProfit);
          cur.qty += toNum(r.Quantity || 1);
          if (isOrder && isTrue(r.IsAddOn)) cur.addon += toNum(r.NetLineSales);
          pAgg.set(pk, cur);
        });
      }
      const arr = Array.from(pAgg.values()).map((x) => ({ ...x, marginPct: pctVal(x.gp, x.sales), eff: x.disc > 0 ? x.gp / x.disc : 0 })).sort((a, b) => b.sales - a.sales);
      const promoOnly = arr.filter((x) => x.name !== "No Promotion");
      const totPromoSales = promoOnly.reduce((a, x) => a + x.sales, 0);
      const totPromoGP = promoOnly.reduce((a, x) => a + x.gp, 0);
      const totPromoDisc = promoOnly.reduce((a, x) => a + x.disc, 0);
      const worstM = [...promoOnly].sort((a, b) => a.marginPct - b.marginPct)[0];

      html += kpiHtml([
        { label: "Total Promo Net Sales", value: fmtRM(totPromoSales, s), sub: `${promoOnly.length} active promos` },
        { label: "Promo Gross Profit", value: fmtRM(totPromoGP, s), sub: `Avg Margin: ${fmtPct(totPromoGP, totPromoSales)}` },
        { label: "Total Discounts Given", value: fmtRM(totPromoDisc, s), sub: `Efficiency: ${totPromoDisc ? (totPromoGP / totPromoDisc).toFixed(2) : "0"}x GP/Disc` },
        { label: "Lowest Margin Promo", value: worstM ? `${worstM.marginPct.toFixed(1)}%` : "-", sub: worstM ? worstM.name : "", alert: worstM && worstM.marginPct < 55 },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp5Sales", "Sales by Promotion", "Net Revenue (RM)")}
        ${chartSlot("emp5Margin", "Profit Margin % by Promotion", "Red = Below 55% margin warning")}
      </div>`;
      addChart(specs, "emp5Sales", { type: "bar", data: { labels: arr.map((x) => x.name.slice(0, 22)), datasets: [{ data: arr.map((x) => Math.round(x.sales)), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp5Margin", { type: "bar", data: { labels: arr.map((x) => x.name.slice(0, 22)), datasets: [{ data: arr.map((x) => Math.round(x.marginPct * 10) / 10), backgroundColor: arr.map((x) => x.marginPct < 55 ? "#a03f20" : "#2f5d50"), borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } } } } });
      html += matrixHtml("Promotion Scorecard (Efficiency = GP ÷ Discount)", ["Promotion", "Net Sales", "Gross Profit", "Margin %", "Discount", "Add-On Sales", "GP / Disc"], arr.map((x) => `<tr><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtRM(x.sales, s)}</td><td class="ls-mono">${fmtRM(x.gp, s)}</td><td class="ls-mono" style="color:${x.marginPct < 55 ? "var(--clay)" : "inherit"};font-weight:600;">${x.marginPct.toFixed(1)}%</td><td class="ls-mono">${fmtRM(x.disc, s)}</td><td class="ls-mono">${fmtRM(x.addon, s)}</td><td class="ls-mono">${x.eff.toFixed(1)}x</td></tr>`));
      html += insightBox(ix, ["margin", "promo"], { what: `${worstM ? worstM.name : "-"} has the lowest gross margin (${worstM ? worstM.marginPct.toFixed(1) : 0}%).`, why: `High-discount promos erode food-cost margin unless paired with drink/add-on bundles.`, next: `Add mandatory beverage/signature add-on rules to low-margin promos.` });
    }

    /* ============ TAB 6: MENU & SIGNATURE DISHES ============ */
    else if (tabId === 6) {
      const dm = new Map(); let totSales = 0; let totCost = 0; let totGP = 0; let totQty = 0; let sigSales = 0; let tkSales = 0;
      const catM = new Map();
      if (ix.orderStreamed) {
        ix.streamSummary.dishBySlice.forEach((sl) => {
          if (!ix.sliceMatches(sl.bk, sl.ym)) return;
          const mk = String(sl.mk); const mi = ix.menuMap.get(mk) || {};
          const nm = mi.ItemNameEN || `Dish #${mk}`;
          const ns = toNum(sl.sales); const lc = toNum(sl.cost); const gp = toNum(sl.gp); const q = toNum(sl.qty);
          totSales += ns; totCost += lc; totGP += gp; totQty += q;
          if (isTrue(mi.IsSignature)) sigSales += ns;
          if (isTrue(mi.IsTikTokSuitable)) tkSales += ns;
          const cat = mi.Category || "Other"; catM.set(cat, (catM.get(cat) || 0) + ns);
          const cur = dm.get(mk) || { name: nm, cn: mi.ItemNameCN || "", cat, sig: isTrue(mi.IsSignature), tk: isTrue(mi.IsTikTokSuitable), qty: 0, sales: 0, cost: 0, gp: 0 };
          cur.qty += q; cur.sales += ns; cur.cost += lc; cur.gp += gp;
          dm.set(mk, cur);
        });
      } else {
        ix.fOrder.forEach((r) => {
          const mk = String(r.MenuItemKey); const mi = ix.menuMap.get(mk) || {};
          const nm = mi.ItemNameEN || `Dish #${mk}`;
          const ns = toNum(r.NetLineSales); const lc = toNum(r.LineCost); const gp = toNum(r.GrossProfit); const q = toNum(r.Quantity);
          totSales += ns; totCost += lc; totGP += gp; totQty += q;
          if (isTrue(mi.IsSignature)) sigSales += ns;
          if (isTrue(mi.IsTikTokSuitable)) tkSales += ns;
          const cat = mi.Category || "Other"; catM.set(cat, (catM.get(cat) || 0) + ns);
          const cur = dm.get(mk) || { name: nm, cn: mi.ItemNameCN || "", cat, sig: isTrue(mi.IsSignature), tk: isTrue(mi.IsTikTokSuitable), qty: 0, sales: 0, cost: 0, gp: 0 };
          cur.qty += q; cur.sales += ns; cur.cost += lc; cur.gp += gp;
          dm.set(mk, cur);
        });
      }
      const dishes = Array.from(dm.values()).map((d) => ({ ...d, fcPct: pctVal(d.cost, d.sales), gmPct: pctVal(d.gp, d.sales), asp: d.qty ? d.sales / d.qty : 0 })).sort((a, b) => b.sales - a.sales);
      html += kpiHtml([
        { label: "Total Dish Sales", value: fmtRM(totSales, s), sub: `${dishes.length} active dishes` },
        { label: "Total Qty Sold", value: fmtInt(totQty), sub: "Across all lines" },
        { label: "Gross Profit", value: fmtRM(totGP, s), sub: `Margin: ${fmtPct(totGP, totSales)}` },
        { label: "Food Cost % (COGS)", value: fmtPct(totCost, totSales), sub: `Cost: ${fmtRM(totCost, s)}`, alert: pctVal(totCost, totSales) >= 40 },
        { label: "Signature Dish Sales", value: fmtRM(sigSales, s), sub: `${fmtPct(sigSales, totSales)} of menu` },
        { label: "TikTok-Suitable Sales", value: fmtRM(tkSales, s), sub: `${fmtPct(tkSales, totSales)} of menu` },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp6Top", "Top 10 Most Profitable Dishes", "Red = Food Cost ≥40%")}
        ${chartSlot("emp6Cat", "Menu Revenue by Category", "Dim_MenuItem[Category]")}
      </div>`;
      const top10 = [...dishes].sort((a, b) => b.gp - a.gp).slice(0, 10);
      addChart(specs, "emp6Top", { type: "bar", data: { labels: top10.map((d) => `${d.name.slice(0, 22)} (${d.fcPct.toFixed(0)}%)`), datasets: [{ data: top10.map((d) => Math.round(d.gp)), backgroundColor: top10.map((d) => d.fcPct >= 40 ? "#a03f20" : "#2f5d50"), borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      const cats = Array.from(catM.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp6Cat", { type: "doughnut", data: { labels: cats.map((x) => x[0]), datasets: [{ data: cats.map((x) => Math.round(x[1])), backgroundColor: ["#2f5d50", "#a03f20", "#c97a3e", "#5b7c99", "#7b6d8d", "#b88b4a", "#3d6b5e", "#9e5a47"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } } });
      html += matrixHtml("Menu Performance Scorecard (Top 15)", ["Rank", "Dish (EN)", "Cat", "Qty", "Sales", "Profit", "FC %", "ASP", "Tags"], dishes.slice(0, 15).map((d, i) => `<tr><td class="ls-mono">#${i + 1}</td><td><strong>${esc(d.name)}</strong></td><td class="ls-mono">${esc(d.cat)}</td><td class="ls-mono">${fmtInt(d.qty)}</td><td class="ls-mono">${fmtRM(d.sales, s)}</td><td class="ls-mono">${fmtRM(d.gp, s)}</td><td class="ls-mono" style="color:${d.fcPct >= 42 ? "var(--clay)" : "inherit"};font-weight:600;">${d.fcPct.toFixed(1)}%</td><td class="ls-mono">${fmtRM(d.asp, s)}</td><td class="ls-mono">${d.sig ? "★Sig " : ""}${d.tk ? "TT" : ""}</td></tr>`));
      html += insightBox(ix, ["mix", "menu"], { what: `Top revenue dish is ${dishes[0] ? dishes[0].name : "-"} (${dishes[0] ? fmtRM(dishes[0].sales, s) : ""}); overall Food Cost is ${fmtPct(totCost, totSales)}.`, why: `Balancing high-volume staples with low-FC drinks & signature dishes lifts net profit.`, next: `Re-price or bundle dishes with Food Cost ≥42% and promote high-margin TikTok dishes.` });
    }

    /* ============ TAB 7: BOOKING & TABLE UTILISATION ============ */
    else if (tabId === 7) {
      const tot = ix.fBooking.length;
      const conf = ix.fBooking.filter((b) => b.Status === "Confirmed").length;
      const canc = ix.fBooking.filter((b) => b.Status === "Cancelled").length;
      const ns = ix.fBooking.filter((b) => b.Status === "No-Show").length;
      const avgPax = tot ? ix.fBooking.reduce((a, b) => a + toNum(b.Pax), 0) / tot : 0;
      const avgVal = tot ? ix.fBooking.reduce((a, b) => a + toNum(b.FinalBillAmount), 0) / tot : 0;
      const usedTbl = new Set(ix.fBooking.map((b) => String(b.TableKey)).filter((k) => k && k !== "0")).size;
      const totPhys = ix.dimTable.filter((t) => String(t.TableKey) !== "0" && (globalFilters.branchKey === "ALL" || String(t.BranchKey) === globalFilters.branchKey)).length || 1;
      const srcMap = new Map(); ix.fBooking.forEach((b) => { const p = ix.platMap.get(String(b.SourcePlatformKey)) || "Direct"; srcMap.set(p, (srcMap.get(p) || 0) + 1); });

      html += kpiHtml([
        { label: "Total Bookings", value: fmtInt(tot), sub: `Confirmed: ${fmtInt(conf)} (${fmtPct(conf, tot)})` },
        { label: "Cancellation %", value: fmtPct(canc, tot), sub: `${fmtInt(canc)} cancelled`, alert: pctVal(canc, tot) >= 18 },
        { label: "No-Show % (of Confirmed)", value: fmtPct(ns, conf), sub: `${fmtInt(ns)} (${fmtPct(ns, tot)} of all)`, alert: pctVal(ns, conf) >= 12 },
        { label: "Avg Pax", value: avgPax.toFixed(1), sub: "Guests per booking" },
        { label: "Avg Booking Value", value: fmtRM(avgVal, s), sub: "FinalBillAmount avg" },
        { label: "Table Utilisation %", value: fmtPct(usedTbl, totPhys), sub: `${usedTbl} / ${totPhys} tables booked` },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp7Status", "Booking Status Breakdown", "Confirmed vs Cancelled vs No-Show")}
        ${chartSlot("emp7Src", "Bookings by Source Platform", "Dim_Platform[PlatformName]")}
      </div>`;
      addChart(specs, "emp7Status", { type: "doughnut", data: { labels: ["Confirmed", "Cancelled", "No-Show"], datasets: [{ data: [conf, canc, ns], backgroundColor: ["#2f5d50", "#c97a3e", "#a03f20"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } } });
      const srcArr = Array.from(srcMap.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp7Src", { type: "bar", data: { labels: srcArr.map((x) => x[0]), datasets: [{ data: srcArr.map((x) => x[1]), backgroundColor: "#5b7c99", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });

      const bSc = ix.visibleBranches.map((b) => { const sub = ix.fBooking.filter((x) => String(x.BranchKey) === String(b.BranchKey)); const cf = sub.filter((x) => x.Status === "Confirmed").length; const cn = sub.filter((x) => x.Status === "Cancelled").length; const nsh = sub.filter((x) => x.Status === "No-Show").length; return `<tr><td><strong>${esc(b.BranchName)}</strong></td><td class="ls-mono">${fmtInt(sub.length)}</td><td class="ls-mono">${fmtInt(cf)}</td><td class="ls-mono">${fmtPct(cn, sub.length)}</td><td class="ls-mono">${fmtPct(nsh, cf)}</td><td class="ls-mono">${(sub.reduce((a, x) => a + toNum(x.Pax), 0) / (sub.length || 1)).toFixed(1)}</td></tr>`; });
      html += matrixHtml("Booking Scorecard by Branch", ["Branch", "Bookings", "Confirmed", "Cancel %", "No-Show % (Conf.)", "Avg Pax"], bSc);
      html += insightBox(ix, ["no-show", "booking"], { what: `${fmtInt(canc)} cancelled (${fmtPct(canc, tot)}) & ${fmtInt(ns)} no-shows (${fmtPct(ns, conf)} of confirmed).`, why: `Empty reserved tables during peak hours directly leak revenue.`, next: `Enable automated 24h WhatsApp deposit reminders for high-cancellation branches.` });
    }

    /* ============ TAB 8: VIP ROOM & EVENT SALES ============ */
    else if (tabId === 8) {
      const vipRows = ix.fBooking.filter((b) => String(b.RoomType) === "VIP Room");
      const vvipRows = ix.fBooking.filter((b) => String(b.RoomType) === "VVIP Room");
      const evtRows = ix.fBooking.filter((b) => isTrue(b.IsEvent));
      const vipRev = vipRows.reduce((a, b) => a + toNum(b.FinalBillAmount), 0);
      const vvipRev = vvipRows.reduce((a, b) => a + toNum(b.FinalBillAmount), 0);
      const evtRev = evtRows.reduce((a, b) => a + toNum(b.FinalBillAmount), 0);
      const totDep = ix.fBooking.reduce((a, b) => a + toNum(b.DepositAmount), 0);
      const totOut = ix.fBooking.reduce((a, b) => a + toNum(b.FinalBillAmount), 0) - totDep;

      html += kpiHtml([
        { label: "VIP Room Revenue", value: fmtRM(vipRev, s), sub: `${fmtInt(vipRows.length)} bookings` },
        { label: "VVIP Room Revenue", value: fmtRM(vvipRev, s), sub: `${fmtInt(vvipRows.length)} bookings` },
        { label: "Event Revenue", value: fmtRM(evtRev, s), sub: `${fmtInt(evtRows.length)} events · Avg ${fmtRM(evtRev / (evtRows.length || 1), s)}` },
        { label: "Total Deposits", value: fmtRM(totDep, s), sub: "Collected upfront" },
        { label: "Outstanding Balance", value: fmtRM(totOut, s), sub: "FinalBill − Deposit" },
        { label: "Event Conversion %", value: fmtPct(evtRows.length, ix.fBooking.length), sub: "Share of bookings" },
      ]);
      const rmMap = new Map(); ix.fBooking.forEach((b) => rmMap.set(String(b.RoomType), (rmMap.get(String(b.RoomType)) || 0) + toNum(b.FinalBillAmount)));
      const rmArr = Array.from(rmMap.entries()).sort((a, b) => b[1] - a[1]);
      const evMap = new Map(); evtRows.forEach((b) => { const p = (ix.promoMap.get(String(b.PromotionKey)) || {}).PromoName || "Other Event"; evMap.set(p, (evMap.get(p) || 0) + toNum(b.FinalBillAmount)); });
      const evArr = Array.from(evMap.entries()).sort((a, b) => b[1] - a[1]);

      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp8Room", "Revenue by Room Type", "VVIP vs VIP vs Main Hall vs Banquet")}
        ${chartSlot("emp8Evt", "Revenue by Event Package", "Weddings, Birthdays, Corporate")}
      </div>`;
      addChart(specs, "emp8Room", { type: "bar", data: { labels: rmArr.map((x) => x[0]), datasets: [{ data: rmArr.map((x) => Math.round(x[1])), backgroundColor: ["#2f5d50", "#a03f20", "#c97a3e", "#5b7c99"], borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp8Evt", { type: "bar", data: { labels: evArr.map((x) => x[0]), datasets: [{ data: evArr.map((x) => Math.round(x[1])), backgroundColor: "#b88b4a", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      // PDF p186 Bonus Visual: Underutilized VIP Rooms Matrix (Branch x Month)
      const vipBm = new Map();
      const vipYmsSet = new Set();
      ix.fBooking.filter((b) => /vip/i.test(String(b.RoomType))).forEach((b) => {
        const d = ix.getDate(b.VisitDateKey);
        if (!d) return;
        vipYmsSet.add(d.YearMonth);
        const k = `${b.BranchKey}|${d.YearMonth}`;
        vipBm.set(k, (vipBm.get(k) || 0) + 1);
      });
      const vipYms = Array.from(vipYmsSet).sort();
      if (vipYms.length && ix.visibleBranches.length) {
        const vVals = []; ix.visibleBranches.forEach((b) => vipYms.forEach((ym) => vVals.push(vipBm.get(`${b.BranchKey}|${ym}`) || 0)));
        const vMin = Math.min(...vVals); const vMax = Math.max(...vVals);
        html += matrixHtml(
          "VIP & VVIP Room Bookings Heatmap (Branch × Month — PDF p186)",
          ["Branch", ...vipYms.map((ym) => ym.slice(5))],
          ix.visibleBranches.map((b) => `<tr><td><strong>${esc(b.ShortName)}</strong></td>${vipYms.map((ym) => { const c = vipBm.get(`${b.BranchKey}|${ym}`) || 0; return `<td class="ls-mono" style="text-align:center;${heatCellStyle(c, vMin, vMax)}">${c}</td>`; }).join("")}</tr>`),
          "Green = High Usage · Red = Underutilized"
        );
      }
      html += insightBox(ix, ["utilisation", "vip"], { what: `VIP + VVIP generated ${fmtRM(vipRev + vvipRev, s)} and Events generated ${fmtRM(evtRev, s)}.`, why: `High-ticket rooms carry the best margin leverage when utilized on weekdays.`, next: `Launch corporate private-dining packages for weekday VIP room slots.` });
    }

    /* ============ TAB 9: MEMBERSHIP ============ */
    else if (tabId === 9) {
      const m = ix.membersOnly;
      const act = m.filter((c) => c.Status === "Active").length;
      const inact = m.filter((c) => c.Status === "Inactive").length;
      const atRisk = m.filter((c) => c.Status === "At Risk").length;
      const repeat = m.filter((c) => toNum(c.VisitCount2025) > 1).length;
      const memSales = ix.fSales.filter((r) => isTrue(r.IsMemberSale)).reduce((a, r) => a + toNum(r.BillAmount), 0);
      const nonMemSales = ix.headlineSales - memSales;
      const tierMap = new Map(); m.forEach((c) => tierMap.set(String(c.Tier), (tierMap.get(String(c.Tier)) || 0) + 1));
      const d30 = m.filter((c) => toNum(c.DaysSinceLastVisit) > 30).length;
      const d60 = m.filter((c) => toNum(c.DaysSinceLastVisit) > 60).length;
      const d90 = m.filter((c) => toNum(c.DaysSinceLastVisit) > 90).length;

      html += kpiHtml([
        { label: "Total Members (Excl WALKIN)", value: fmtInt(m.length), sub: `Repeat (2+ visits): ${fmtInt(repeat)}` },
        { label: "Active / At Risk / Inactive", value: fmtInt(act), sub: `At Risk: ${fmtInt(atRisk)} · Inactive: ${fmtInt(inact)}` },
        { label: "Member Sales (BillAmt)", value: fmtRM(memSales, s), sub: `Non-member: ${fmtRM(nonMemSales, s)}` },
        { label: "Member Contribution %", value: fmtPct(memSales, ix.headlineSales), sub: "Share of total revenue" },
        { label: "Repeat Rate (2+ Visits)", value: fmtPct(repeat, m.length), sub: `PDF Repeat/Active: ${fmtPct(repeat, act || 1)} (VisitCount2025 > 1)` },
        { label: "Churn Rate (Inactive %)", value: fmtPct(inact, m.length), sub: `90+ days silent: ${fmtInt(d90)}`, alert: pctVal(inact, m.length) >= 35 },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp9Tier", "Membership Tier Distribution", "Bronze → Corporate")}
        ${chartSlot("emp9React", "Reactivation Funnel (>30 / >60 / >90 Days)", "Dim_Customer[DaysSinceLastVisit]")}
      </div>`;
      const tiers = Array.from(tierMap.entries()).sort((a, b) => b[1] - a[1]);
      addChart(specs, "emp9Tier", { type: "doughnut", data: { labels: tiers.map((x) => `${x[0]} (${fmtInt(x[1])})`), datasets: [{ data: tiers.map((x) => x[1]), backgroundColor: ["#b88b4a", "#7b6d8d", "#c97a3e", "#2f5d50", "#a03f20"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } } });
      addChart(specs, "emp9React", { type: "bar", data: { labels: [">30 Days Inactive", ">60 Days Inactive", ">90 Days Inactive"], datasets: [{ data: [d30, d60, d90], backgroundColor: ["#c97a3e", "#b45309", "#a03f20"], borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
      html += insightBox(ix, ["retention", "member"], { what: `${fmtInt(inact)} members (${fmtPct(inact, m.length)}) are inactive; members drive ${fmtPct(memSales, ix.headlineSales)} of sales.`, why: `Reactivating dormant members is 5x cheaper than acquiring new diners.`, next: `Trigger WhatsApp Win-Back (RM40 voucher) for >90-day inactive Gold/Platinum members.` });
    }

    /* ============ TAB 10: WALLET & VOUCHER ============ */
    else if (tabId === 10) {
      const topUp = ix.fWallet.filter((w) => /top/i.test(String(w.TxnType))).reduce((a, w) => a + toNum(w.Amount), 0);
      const topUpCnt = ix.fWallet.filter((w) => /top/i.test(String(w.TxnType))).length || 1;
      const pay = Math.abs(ix.fWallet.filter((w) => /payment/i.test(String(w.TxnType))).reduce((a, w) => a + toNum(w.Amount), 0));
      const netBal = ix.fWallet.reduce((a, w) => a + toNum(w.Amount), 0);
      const vIss = ix.fVoucher.length;
      const vRed = ix.fVoucher.filter((v) => v.Status === "Redeemed").length;
      const vIssVal = ix.fVoucher.reduce((a, v) => a + toNum(v.FaceValue), 0);
      const vRedVal = ix.fVoucher.reduce((a, v) => a + toNum(v.RedeemedAmount), 0);

      html += kpiHtml([
        { label: "Wallet Top-Up", value: fmtRM(topUp, s), sub: `Avg top-up: ${fmtRM(topUp / topUpCnt, s)}` },
        { label: "Wallet Payment", value: fmtRM(pay, s), sub: `Usage rate: ${fmtPct(pay, topUp)}` },
        { label: "True Remaining Balance", value: fmtRM(netBal, s), sub: "SUM(Amount) across ledger" },
        { label: "Vouchers Issued", value: fmtInt(vIss), sub: `Face value: ${fmtRM(vIssVal, s)}` },
        { label: "Voucher Redemption %", value: fmtPct(vRed, vIss), sub: `${fmtInt(vRed)} redeemed (${fmtRM(vRedVal, s)})` },
        { label: "Unused Voucher Liability", value: fmtRM(vIssVal - vRedVal, s), sub: "Issued − Redeemed value" },
      ]);
      const vcMap = new Map(); ix.fVoucher.forEach((v) => { const k = ix.voucherDimMap.get(String(v.VoucherCampaignKey)) || `V${v.VoucherCampaignKey}`; const cur = vcMap.get(k) || { iss: 0, red: 0 }; cur.iss++; if (v.Status === "Redeemed") cur.red++; vcMap.set(k, cur); });
      const vcArr = Array.from(vcMap.entries()).sort((a, b) => b[1].red - a[1].red);
      const wbMap = new Map(); ix.fWallet.filter((w) => /top/i.test(String(w.TxnType))).forEach((w) => wbMap.set(String(w.BranchKey), (wbMap.get(String(w.BranchKey)) || 0) + toNum(w.Amount)));
      const wbArr = Array.from(wbMap.entries()).map(([k, v]) => ({ name: ix.getBranchShort(k), v })).sort((a, b) => b.v - a.v);

      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp10Vc", "Voucher Campaigns (Issued vs Redeemed)", "Dim_Voucher[CampaignName]")}
        ${chartSlot("emp10Br", "Wallet Top-Ups by Branch", "Dim_Branch[BranchName]")}
      </div>`;
      addChart(specs, "emp10Vc", { type: "bar", data: { labels: vcArr.map((x) => x[0].slice(0, 20)), datasets: [{ label: "Issued", data: vcArr.map((x) => x[1].iss), backgroundColor: "rgba(38,35,28,0.25)", borderRadius: 4 }, { label: "Redeemed", data: vcArr.map((x) => x[1].red), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false } });
      addChart(specs, "emp10Br", { type: "bar", data: { labels: wbArr.map((x) => x.name), datasets: [{ data: wbArr.map((x) => Math.round(x.v)), backgroundColor: "#b88b4a", borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtRM(v, s) } } } } });
      // PDF p209 Visual 9: Dormant Wallet Customers Table (true SUM(Amount) per customer)
      const balByCust = new Map();
      ix.fWallet.forEach((w) => { const ck = String(w.CustomerKey); balByCust.set(ck, (balByCust.get(ck) || 0) + toNum(w.Amount)); });
      const dormantRows = ix.membersOnly
        .filter((c) => isTrue(c.HasWallet) && toNum(c.DaysSinceLastVisit) > 60)
        .map((c) => ({ name: c.FullName || c.MemberCode, tier: c.Tier || "-", days: Math.round(toNum(c.DaysSinceLastVisit)), bal: balByCust.get(String(c.CustomerKey)) || 0 }))
        .filter((x) => x.bal > 0.01)
        .sort((a, b) => b.bal - a.bal);
      if (dormantRows.length) {
        const dTot = dormantRows.reduce((a, x) => a + x.bal, 0);
        html += matrixHtml(
          `Dormant Wallet Customers (>60 Days Inactive — Top 15 of ${fmtInt(dormantRows.length)})`,
          ["Member", "Tier", "Days Inactive", "True Balance (SUM Amount)"],
          dormantRows.slice(0, 15).map((x) => `<tr><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${esc(x.tier)}</td><td class="ls-mono" style="color:var(--clay);">${x.days}d</td><td class="ls-mono" style="font-weight:600;">${fmtRM(x.bal, s)}</td></tr>`),
          `Total dormant liability: ${fmtRM(dTot, s)}`
        );
      }
      html += insightBox(ix, ["wallet", "voucher"], { what: `${fmtRM(topUp, s)} topped up, ${fmtRM(pay, s)} spent (${fmtPct(pay, topUp)} usage), leaving ${fmtRM(netBal, s)} true balance.`, why: `Note: SUM(Amount) gives true remaining liability (avoids MAX(BalanceAfter) overstatement).`, next: `Send balance reminders to dormant wallet holders with >60 days inactivity.` });
    }

    /* ============ TAB 11: 10-PLATFORM OVERVIEW ============ */
    else if (tabId === 11) {
      const latestYm = ix.fFollowers.reduce((mx, r) => (String(r.YearMonth) > mx ? String(r.YearMonth) : mx), "");
      const latestRows = latestYm ? ix.fFollowers.filter((r) => String(r.YearMonth) === latestYm) : [];
      const totFol = latestRows.reduce((a, r) => a + toNum(r.Followers) + toNum(r.Members) + toNum(r.Subscribers), 0);
      const avgEng = latestRows.length ? latestRows.reduce((a, r) => a + toNum(r.EngagementRatePct), 0) / latestRows.length : 0;
      const views = ix.fContent.reduce((a, r) => a + toNum(r.Views), 0);
      const clicks = ix.fContent.reduce((a, r) => a + toNum(r.LinkClicks), 0);
      const likes = ix.fContent.reduce((a, r) => a + toNum(r.Likes), 0);
      const pMap = new Map();
      ix.fContent.forEach((r) => { const p = ix.platMap.get(String(r.PlatformKey)) || `P${r.PlatformKey}`; const c = pMap.get(p) || { views: 0, clicks: 0, eng: 0, enq: 0, fol: 0 }; c.views += toNum(r.Views); c.clicks += toNum(r.LinkClicks); c.eng += toNum(r.Likes) + toNum(r.Comments) + toNum(r.Shares); pMap.set(p, c); });
      ix.fEnquiry.forEach((r) => { const p = ix.platMap.get(String(r.PlatformKey)) || `P${r.PlatformKey}`; const c = pMap.get(p) || { views: 0, clicks: 0, eng: 0, enq: 0, fol: 0 }; c.enq++; pMap.set(p, c); });
      latestRows.forEach((r) => { const p = ix.platMap.get(String(r.PlatformKey)) || `P${r.PlatformKey}`; const c = pMap.get(p) || { views: 0, clicks: 0, eng: 0, enq: 0, fol: 0 }; c.fol = toNum(r.Followers) + toNum(r.Members) + toNum(r.Subscribers); pMap.set(p, c); });
      const pArr = Array.from(pMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.views - a.views);

      html += kpiHtml([
        { label: `Total Audience (${latestYm || "Latest"})`, value: fmtInt(totFol), sub: "Snapshot (no double-count)" },
        { label: "Total Content Views", value: `${(views / 1e6).toFixed(1)}M`, sub: `${fmtInt(ix.fContent.length)} posts` },
        { label: "Total Likes / Clicks", value: `${(likes / 1e6).toFixed(2)}M`, sub: `Clicks: ${fmtInt(clicks)}` },
        { label: "Avg Engagement Rate", value: `${avgEng.toFixed(2)}%`, sub: "Fact_PlatformFollowers" },
        { label: "Total Enquiries", value: fmtInt(ix.fEnquiry.length), sub: "All 10 channels consolidated" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp11Views", "Views by Platform", "All 10 digital platforms on 1 tab")}
        ${chartSlot("emp11Enq", "Enquiries by Platform", "Actionable leads > vanity followers")}
      </div>`;
      addChart(specs, "emp11Views", { type: "bar", data: { labels: pArr.map((x) => x.name), datasets: [{ data: pArr.map((x) => x.views), backgroundColor: "#5b7c99", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => `${(v / 1e6).toFixed(0)}M` } } } } });
      const eArr = [...pArr].sort((a, b) => b.enq - a.enq);
      addChart(specs, "emp11Enq", { type: "bar", data: { labels: eArr.map((x) => x.name), datasets: [{ data: eArr.map((x) => x.enq), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
      html += matrixHtml("10-Platform Comparison Matrix", ["Platform", "Audience", "Views", "Engagement", "Clicks", "Enquiries"], pArr.map((x) => `<tr><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtInt(x.fol)}</td><td class="ls-mono">${fmtInt(x.views)}</td><td class="ls-mono">${fmtInt(x.eng)}</td><td class="ls-mono">${fmtInt(x.clicks)}</td><td class="ls-mono" style="font-weight:600;">${fmtInt(x.enq)}</td></tr>`));
      html += insightBox(ix, ["conversion", "platform"], { what: `Latest snapshot audience is ${fmtInt(totFol)} with ${(views / 1e6).toFixed(1)}M views and ${fmtInt(ix.fEnquiry.length)} enquiries.`, why: `High views without tracked enquiries create top-of-funnel conversion leakage.`, next: `Add direct Click-to-WhatsApp CTAs on high-view TikTok/IG reels.` });
    }

    /* ============ TAB 12: OMNICHANNEL ATTRIBUTION ============ */
    else if (tabId === 12) {
      const totE = ix.fEnquiry.length;
      const convE = ix.fEnquiry.filter((e) => isTrue(e.ConvertedToBooking)).length;
      const pMap = new Map();
      ix.fEnquiry.forEach((e) => { const p = ix.platMap.get(String(e.PlatformKey)) || "Direct"; const c = pMap.get(p) || { enq: 0, conv: 0 }; c.enq++; if (isTrue(e.ConvertedToBooking)) c.conv++; pMap.set(p, c); });
      const cMap = new Map();
      ix.fEnquiry.forEach((e) => { const cn = ix.campMap.get(String(e.CampaignKey)) || "Organic"; const c = cMap.get(cn) || { enq: 0, conv: 0 }; c.enq++; if (isTrue(e.ConvertedToBooking)) c.conv++; cMap.set(cn, c); });
      const pArr = Array.from(pMap.entries()).map(([name, v]) => ({ name, ...v, pct: pctVal(v.conv, v.enq) })).sort((a, b) => b.conv - a.conv);
      const cArr = Array.from(cMap.entries()).map(([name, v]) => ({ name, ...v, pct: pctVal(v.conv, v.enq) })).sort((a, b) => b.enq - a.enq).slice(0, 10);

      html += kpiHtml([
        { label: "Total Enquiries", value: fmtInt(totE), sub: "Fact_PlatformEnquiry" },
        { label: "Converted to Booking", value: fmtInt(convE), sub: `Conv Rate: ${fmtPct(convE, totE)}` },
        { label: "Unconverted Leads", value: fmtInt(totE - convE), sub: "Follow-up opportunity", alert: true },
        { label: "Total Tracked Bookings", value: fmtInt(ix.fBooking.length), sub: "Fact_Booking" },
        { label: "Attributed Rev / Enquiry", value: fmtRM(ix.headlineSales / (totE || 1), s), sub: "Total Sales ÷ Enquiries" },
        { label: "Top Converting Platform", value: [...pArr].sort((a, b) => b.pct - a.pct)[0]?.name || "-", sub: `${[...pArr].sort((a, b) => b.pct - a.pct)[0]?.pct.toFixed(1) || 0}% conv` },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp12Plat", "Enquiry → Booking Conversion % by Platform", "Which channel actually converts?")}
        ${chartSlot("emp12Camp", "Campaign Enquiries vs Conversions", "Dim_Campaign[CampaignName]")}
      </div>`;
      addChart(specs, "emp12Plat", { type: "bar", data: { labels: pArr.map((x) => `${x.name} (${x.conv}/${x.enq})`), datasets: [{ data: pArr.map((x) => Math.round(x.pct * 10) / 10), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } } } } });
      addChart(specs, "emp12Camp", { type: "bar", data: { labels: cArr.map((x) => x.name.slice(0, 18)), datasets: [{ label: "Enquiries", data: cArr.map((x) => x.enq), backgroundColor: "rgba(38,35,28,0.25)", borderRadius: 4 }, { label: "Converted", data: cArr.map((x) => x.conv), backgroundColor: "#a03f20", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false } });
      html += matrixHtml("Omnichannel Attribution Scorecard", ["Platform", "Enquiries", "Converted", "Conv %"], pArr.map((x) => `<tr><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtInt(x.enq)}</td><td class="ls-mono">${fmtInt(x.conv)}</td><td class="ls-mono" style="font-weight:600;">${x.pct.toFixed(1)}%</td></tr>`));
      html += insightBox(ix, ["conversion", "attribution"], { what: `${fmtInt(convE)} of ${fmtInt(totE)} enquiries (${fmtPct(convE, totE)}) converted to bookings — ${fmtInt(totE - convE)} unconverted.`, why: `Only CRM/UTM/POS-tagged enquiries are counted (no guessed TikTok sales!).`, next: `Scale top-converting campaigns and improve response SLA on unconverted leads.` });
    }

    /* ============ TAB 13: AI AUTO-REPLY ============ */
    else if (tabId === 13) {
      const tot = ix.fAI.length;
      const succ = ix.fAI.filter((r) => isTrue(r.AISuccess)).length;
      const take = ix.fAI.filter((r) => isTrue(r.HumanTakeover)).length;
      const bk = ix.fAI.filter((r) => isTrue(r.BookingConversion)).length;
      const asset = ix.fAI.filter((r) => isTrue(r.AssetSent)).length;
      const fu = ix.fAI.filter((r) => isTrue(r.FollowUpSent)).length;
      const avgSec = tot ? ix.fAI.reduce((a, r) => a + toNum(r.ResponseTimeSec), 0) / tot : 0;
      const eff = tot ? (0.5 * (succ / tot) + 0.3 * (bk / tot) + 0.2 * (1 - take / tot)) * 100 : 0;
      const tMap = new Map();
      ix.fAI.forEach((r) => { const tp = String(r.Topic || "General"); const c = tMap.get(tp) || { tot: 0, succ: 0, take: 0, bk: 0 }; c.tot++; if (isTrue(r.AISuccess)) c.succ++; if (isTrue(r.HumanTakeover)) c.take++; if (isTrue(r.BookingConversion)) c.bk++; tMap.set(tp, c); });
      const tArr = Array.from(tMap.entries()).map(([tp, v]) => ({ tp, ...v, sPct: pctVal(v.succ, v.tot), tPct: pctVal(v.take, v.tot), bPct: pctVal(v.bk, v.tot) })).sort((a, b) => b.tot - a.tot);

      html += kpiHtml([
        { label: "Total AI Conversations", value: fmtInt(tot), sub: "Fact_AIReplyLog" },
        { label: "AI Success %", value: fmtPct(succ, tot), sub: `${fmtInt(succ)} resolved` },
        { label: "Human Takeover %", value: fmtPct(take, tot), sub: `${fmtInt(take)} escalated`, alert: pctVal(take, tot) >= 20 },
        { label: "Avg Response Time", value: `${avgSec.toFixed(2)}s`, sub: `Assets: ${fmtInt(asset)} · Follow-Ups: ${fmtInt(fu)}` },
        { label: "Booking Conversion %", value: fmtPct(bk, tot), sub: `${fmtInt(bk)} converted` },
        { label: "AI Efficiency Score", value: `${eff.toFixed(1)} / 100`, sub: "0.5*Success + 0.3*Book + 0.2*(1-Take)" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp13Topic", "AI Success % by FAQ Topic", "Green ≥75% · Red <75%")}
        ${chartSlot("emp13Fail", "Human Takeover Count (Failed Topics)", "Topics where AI needs retraining")}
      </div>`;
      addChart(specs, "emp13Topic", { type: "bar", data: { labels: tArr.map((x) => x.tp), datasets: [{ data: tArr.map((x) => Math.round(x.sPct * 10) / 10), backgroundColor: tArr.map((x) => x.sPct >= 75 ? "#2f5d50" : "#a03f20"), borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, max: 100, ticks: { callback: (v) => `${v}%` } } } } });
      const fArr = [...tArr].sort((a, b) => b.take - a.take);
      addChart(specs, "emp13Fail", { type: "bar", data: { labels: fArr.map((x) => x.tp), datasets: [{ data: fArr.map((x) => x.take), backgroundColor: "#c97a3e", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
      html += matrixHtml("AI Topic Performance Scorecard", ["Topic", "Chats", "Success %", "Takeover %", "Book Conv %"], tArr.map((x) => `<tr><td><strong>${esc(x.tp)}</strong></td><td class="ls-mono">${fmtInt(x.tot)}</td><td class="ls-mono">${x.sPct.toFixed(1)}%</td><td class="ls-mono">${x.tPct.toFixed(1)}%</td><td class="ls-mono">${x.bPct.toFixed(1)}%</td></tr>`));
      html += insightBox(ix, ["ai", "automation"], { what: `AI handled ${fmtInt(tot)} chats at ${fmtPct(succ, tot)} success (${avgSec.toFixed(1)}s avg), Efficiency Score ${eff.toFixed(1)}.`, why: `High-takeover topics consume front-desk bandwidth and delay booking replies.`, next: `Retrain AI playbooks & package templates for top takeover topic: "${fArr[0] ? fArr[0].tp : "-"}".` });
    }

    /* ============ TAB 14: STAFF PERFORMANCE ============ */
    else if (tabId === 14) {
      const sMap = new Map();
      const getS = (sk) => { const k = String(sk); if (k === "0") return null; if (!sMap.has(k)) sMap.set(k, { k, name: ix.staffMap.get(k) || `Staff ${k}`, sales: 0, bills: 0, upsell: 0, bks: 0, evts: 0, signups: 0, comp: 0, mentions: 0 }); return sMap.get(k); };
      ix.fSales.forEach((r) => { const o = getS(r.StaffKey); if (!o) return; o.sales += toNum(r.BillAmount); o.bills++; o.upsell += toNum(r.UpsellAmount); });
      ix.fBooking.forEach((r) => { const o = getS(r.StaffKey); if (!o) return; o.bks++; if (isTrue(r.IsEvent)) o.evts++; });
      ix.dimCustomer.forEach((c) => { const o = getS(c.AcquisitionStaffKey); if (o) o.signups++; });
      ix.fReview.forEach((r) => { const o = getS(r.StaffKey); if (!o) return; o.mentions++; if (isTrue(r.HasComplaint)) o.comp++; });
      const arr = Array.from(sMap.values()).sort((a, b) => b.sales - a.sales);
      const topUp = [...arr].sort((a, b) => b.upsell - a.upsell).slice(0, 10);

      html += kpiHtml([
        { label: "Active Staff Ranked", value: fmtInt(arr.length), sub: "Excl. Self-Service key 0" },
        { label: "Top Sales Staff", value: arr[0] ? arr[0].name : "-", sub: arr[0] ? fmtRM(arr[0].sales, s) : "" },
        { label: "Total Upsell Revenue", value: fmtRM(ix.upsellTotal, s), sub: `Champion: ${topUp[0] ? topUp[0].name : "-"}` },
        { label: "Top Upsell Amount", value: topUp[0] ? fmtRM(topUp[0].upsell, s) : "-", sub: topUp[0] ? topUp[0].name : "" },
        { label: "Staff Review Mentions", value: fmtInt(ix.fReview.filter((r) => String(r.StaffKey) !== "0").length), sub: "Fact_Review" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp14Sales", "Top 10 Staff by Sales (RM)", "BillAmount handled")}
        ${chartSlot("emp14Upsell", "Top 10 Staff Upsell Champions", "Drink + Add-On attachment")}
      </div>`;
      addChart(specs, "emp14Sales", { type: "bar", data: { labels: arr.slice(0, 10).map((x) => x.name), datasets: [{ data: arr.slice(0, 10).map((x) => Math.round(x.sales)), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp14Upsell", { type: "bar", data: { labels: topUp.map((x) => x.name), datasets: [{ data: topUp.map((x) => Math.round(x.upsell)), backgroundColor: "#b88b4a", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => fmtRM(v, s) } } } } });
      html += matrixHtml("Staff Scorecard (Top 12)", ["Rank", "Staff", "Sales", "Bookings", "Events", "Upsell", "Signups", "Productivity", "Mentions", "Complaints"], arr.slice(0, 12).map((x, i) => `<tr><td class="ls-mono">#${i + 1}</td><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtRM(x.sales, s)}</td><td class="ls-mono">${fmtInt(x.bks)}</td><td class="ls-mono">${x.evts}</td><td class="ls-mono">${fmtRM(x.upsell, s)}</td><td class="ls-mono">${x.signups}</td><td class="ls-mono">${fmtRM(x.sales / (x.bks || 1), s)}</td><td class="ls-mono">${x.mentions}</td><td class="ls-mono">${x.comp}</td></tr>`));
      html += insightBox(ix, ["training", "staff"], { what: `${arr[0] ? arr[0].name : "-"} leads total sales; ${topUp[0] ? topUp[0].name : "-"} leads upsells (${topUp[0] ? fmtRM(topUp[0].upsell, s) : ""}).`, why: `High upsell staff add millions in incremental drink & dessert margin without new traffic.`, next: `Pair top upsell champions as shift mentors for lower-performing branches.` });
    }

    /* ============ TAB 15: CUSTOMER REVIEW & SATISFACTION ============ */
    else if (tabId === 15) {
      const tot = ix.fReview.length;
      const avgR = tot ? ix.fReview.reduce((a, r) => a + toNum(r.Rating), 0) / tot : 0;
      const pos = ix.fReview.filter((r) => r.Sentiment === "Positive").length;
      const neu = ix.fReview.filter((r) => r.Sentiment === "Neutral").length;
      const neg = ix.fReview.filter((r) => r.Sentiment === "Negative").length;
      const comp = ix.fReview.filter((r) => isTrue(r.HasComplaint)).length;
      const dishM = ix.fReview.filter((r) => String(r.MenuItemKey) !== "0").length;
      const staffM = ix.fReview.filter((r) => String(r.StaffKey) !== "0").length;
      const repScore = (avgR * 0.7) + (pctVal(pos, tot) * 0.3);
      const ctMap = new Map(); ix.fReview.filter((r) => isTrue(r.HasComplaint) && r.ComplaintType).forEach((r) => ctMap.set(r.ComplaintType, (ctMap.get(r.ComplaintType) || 0) + 1));
      const ctArr = Array.from(ctMap.entries()).sort((a, b) => b[1] - a[1]);

      html += kpiHtml([
        { label: "Total Reviews", value: fmtInt(tot), sub: "Google & Facebook" },
        { label: "Average Rating", value: `${avgR.toFixed(2)} / 5`, sub: "Target: 4.50★", alert: avgR < 4.0 },
        { label: "Positive Review %", value: fmtPct(pos, tot), sub: `${fmtInt(pos)} pos · ${fmtInt(neg)} neg` },
        { label: "Complaint Count / Rate", value: `${fmtInt(comp)} (${fmtPct(comp, tot)})`, sub: "HasComplaint = Yes", alert: pctVal(comp, tot) >= 5 },
        { label: "Staff / Dish Mentions", value: `${staffM} / ${dishM}`, sub: "Named in reviews" },
        { label: "Reputation Score", value: repScore.toFixed(2), sub: "PDF: (Rating×0.7)+(Pos%×0.3)" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp15Sent", "Sentiment Breakdown", "Positive vs Neutral vs Negative")}
        ${chartSlot("emp15Comp", "Complaint Types", "Root causes affecting reputation")}
      </div>`;
      addChart(specs, "emp15Sent", { type: "doughnut", data: { labels: ["Positive", "Neutral", "Negative"], datasets: [{ data: [pos, neu, neg], backgroundColor: ["#2f5d50", "#b88b4a", "#a03f20"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } } });
      addChart(specs, "emp15Comp", { type: "bar", data: { labels: ctArr.map((x) => x[0]), datasets: [{ data: ctArr.map((x) => x[1]), backgroundColor: "#a03f20", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
      const bRep = ix.visibleBranches.map((b) => {
        const sub = ix.fReview.filter((r) => String(r.BranchKey) === String(b.BranchKey));
        const rAvg = sub.length ? sub.reduce((a, r) => a + toNum(r.Rating), 0) / sub.length : 0;
        const pCnt = sub.filter((r) => r.Sentiment === "Positive").length;
        const cCnt = sub.filter((r) => isTrue(r.HasComplaint)).length;
        return { name: b.BranchName, short: b.ShortName, cnt: sub.length, rAvg, pPct: pctVal(pCnt, sub.length), cCnt, cPct: pctVal(cCnt, sub.length), rScore: (rAvg * 0.7) + (pctVal(pCnt, sub.length) * 0.3) };
      }).sort((a, b) => b.rAvg - a.rAvg);
      const lowBr = bRep[bRep.length - 1];
      html += matrixHtml("Branch Reputation Ranking", ["Rank", "Branch", "Reviews", "Avg Rating", "Positive %", "Complaints", "Complaint %", "Rep Score"], bRep.map((x, i) => `<tr><td class="ls-mono">#${i + 1}</td><td><strong>${esc(x.name)}</strong></td><td class="ls-mono">${fmtInt(x.cnt)}</td><td class="ls-mono">${x.rAvg.toFixed(2)}★</td><td class="ls-mono">${x.pPct.toFixed(1)}%</td><td class="ls-mono" style="color:${x.cPct >= 5 ? "var(--clay)" : "inherit"};font-weight:600;">${x.cCnt}</td><td class="ls-mono">${x.cPct.toFixed(1)}%</td><td class="ls-mono">${x.rScore.toFixed(2)}</td></tr>`));
      html += insightBox(ix, ["reputation", "review"], { what: `Avg rating is ${avgR.toFixed(2)}★ (${fmtPct(pos, tot)} positive) with ${comp} complaints.`, why: `Top complaint driver is "${ctArr[0] ? ctArr[0][0] : "N/A"}".`, next: `Resolve root causes at lowest-rated branch (${lowBr ? lowBr.short : "selected branch"}) to push rating above 4.3★.` });
    }

    /* ============ TAB 16: FORECAST & GROWTH OPPORTUNITY ============ */
    else if (tabId === 16) {
      const rem = Math.max(0, ix.targetSum - ix.headlineSales);
      const dayCnt = new Set(ix.fSales.map((r) => r.DateKey)).size || 1;
      const forecast = (ix.headlineSales / dayCnt) * 365;
      const totalAp = ix.fAction.reduce((a, r) => a + toNum(r.ExpectedImpactRM), 0);
      const openAp = ix.fAction.filter((r) => r.Status === "Open").reduce((a, r) => a + toNum(r.ExpectedImpactRM), 0);
      const inactTier = new Map(); ix.membersOnly.filter((c) => c.Status === "Inactive").forEach((c) => inactTier.set(c.Tier, (inactTier.get(c.Tier) || 0) + 1));
      const itArr = Array.from(inactTier.entries()).sort((a, b) => b[1] - a[1]);
      const catAp = new Map(); ix.fAction.forEach((a) => catAp.set(a.Category, (catAp.get(a.Category) || 0) + toNum(a.ExpectedImpactRM)));
      const caArr = Array.from(catAp.entries()).sort((a, b) => b[1] - a[1]);

      html += kpiHtml([
        { label: "Forecast Year-End Sales", value: fmtRM(forecast, s), sub: `${fmtInt(dayCnt)} trading days` },
        { label: "Sales Gap (Target − Actual)", value: fmtRM(ix.targetSum - ix.headlineSales, s), sub: `NetSales gap: ${fmtRM(ix.targetSum - ix.netTotal, s)}` },
        { label: "Action Plan Total Impact", value: fmtRM(totalAp, s), sub: `${ix.fAction.length} initiatives (Open: ${fmtRM(openAp, s)})` },
        { label: "Members to Reactivate", value: fmtInt(ix.membersOnly.filter((c) => c.Status === "Inactive").length), sub: "Inactive cohort" },
        { label: "Target Status", value: trafficBadge(ix.achRatio, 1, 0.85), rawHtml: true, sub: "Green ≥100% · Yellow ≥85%" },
      ]);
      html += `<div class="ls-charts" style="margin-bottom:0;">
        ${chartSlot("emp16Ap", "Growth Pipeline by Action Category (RM)", "Fact_ActionPlan[ExpectedImpactRM]")}
        ${chartSlot("emp16Tier", "Inactive Members by Tier (Target First)", "Reactivation opportunity")}
      </div>`;
      addChart(specs, "emp16Ap", { type: "bar", data: { labels: caArr.map((x) => x[0]), datasets: [{ data: caArr.map((x) => Math.round(x[1])), backgroundColor: "#2f5d50", borderRadius: 4 }] }, options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => fmtRM(v, s) } } } } });
      addChart(specs, "emp16Tier", { type: "bar", data: { labels: itArr.map((x) => x[0]), datasets: [{ data: itArr.map((x) => x[1]), backgroundColor: "#a03f20", borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
      const allAct = [...ix.fAction].sort((a, b) => (a.Priority === "High" ? -1 : 1) - (b.Priority === "High" ? -1 : 1) || toNum(b.ExpectedImpactRM) - toNum(a.ExpectedImpactRM)).slice(0, 15);
      html += matrixHtml("Management Action Plan (Sorted by Priority & Impact)", ["Priority", "Category", "Finding", "Rationale", "Action Next", "Impact", "Status"], allAct.map((a) => `<tr><td><span class="ls-badge ${a.Priority === "High" ? "ls-badge-high" : "ls-badge-medium"}">${esc(a.Priority)}</span></td><td class="ls-mono">${esc(a.Category)}</td><td>${esc(a.Finding_WhatHappened)}</td><td>${esc(a.Rationale_WhyItMatters)}</td><td>${esc(a.Action_WhatToDoNext)}</td><td class="ls-mono" style="color:var(--pine);font-weight:600;">${esc(fmtRM(toNum(a.ExpectedImpactRM), s))}</td><td class="ls-mono">${esc(a.Status)}</td></tr>`));
      html += insightBox(ix, ["sales", "utilisation"], { what: `Full Action Plan pipeline totals ${fmtRM(totalAp, s)} across ${ix.fAction.length} weekly initiatives (${fmtRM(openAp, s)} still Open).`, why: `Executing top High-priority items bridges the NetSales gap vs RM20M board target.`, next: `Review open High-priority initiatives weekly in owner operations standup.` });
    }

    return { html, specs };
  }

  function paint() {
    if (!lastCtx) return;
    const container = document.getElementById("daxSuiteSection");
    if (!container) return;
    destroyCharts();

    if (!detectApplicable(lastCtx)) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }

    const ix = buildIndex(lastCtx);
    const { html, specs } = buildTabView(activeTabId, ix);

    container.style.display = "block";
    container.innerHTML = `
      <div class="ls-card" style="margin-bottom:22px;border-color:rgba(47,93,80,0.4);">
        <div class="ls-card-title" style="margin-bottom:10px;align-items:center;">
          <div class="ls-chart-head-left">
            <span style="font-size:15px;font-weight:700;">Emperor Cuisine &mdash; 16-Tab Executive Control Center</span>
            <span class="ls-chart-sub">Built to PDF spec &middot; ${ix.totalTablesLoaded} tables connected &middot; Global cross-filtering active</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <select id="empGlbBranch" class="ls-mini-sel" aria-label="Global Branch filter">
              <option value="ALL">All 5 Branches</option>
              ${ix.allBranches.map((b) => `<option value="${esc(b.k)}"${b.k === globalFilters.branchKey ? " selected" : ""}>${esc(b.name)}</option>`).join("")}
            </select>
            <select id="empGlbQuarter" class="ls-mini-sel" aria-label="Global Quarter filter">
              <option value="ALL">All Quarters</option>
              ${["Q1", "Q2", "Q3", "Q4"].map((q) => `<option value="${q}"${q === globalFilters.quarter ? " selected" : ""}>${q}</option>`).join("")}
            </select>
            <select id="empGlbMonth" class="ls-mini-sel" aria-label="Global Month filter">
              <option value="ALL">All Months</option>
              ${ix.allYms.map((ym) => `<option value="${esc(ym)}"${ym === globalFilters.yearMonth ? " selected" : ""}>${esc(ym)}</option>`).join("")}
            </select>
            <button id="empGlbReset" class="ls-btn" type="button" style="padding:3px 9px;font-size:11px;">Reset</button>
          </div>
        </div>
        <div class="ls-tabs" style="margin-bottom:14px;gap:5px;">
          ${TABS.map((tb) => `<button type="button" class="ls-tab${tb.id === activeTabId ? " is-active" : ""}" data-emp-tab="${tb.id}" style="padding:5px 10px;font-size:11.5px;">${esc(tb.label)}</button>`).join("")}
        </div>
        <div>${html}</div>
      </div>
    `;

    container.querySelectorAll("[data-emp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTabId = Number(btn.getAttribute("data-emp-tab")) || 1;
        paint();
      });
    });
    const bEl = document.getElementById("empGlbBranch");
    const qEl = document.getElementById("empGlbQuarter");
    const mEl = document.getElementById("empGlbMonth");
    const rEl = document.getElementById("empGlbReset");
    if (bEl) bEl.onchange = () => { globalFilters.branchKey = bEl.value; paint(); };
    if (qEl) qEl.onchange = () => { globalFilters.quarter = qEl.value; paint(); };
    if (mEl) mEl.onchange = () => { globalFilters.yearMonth = mEl.value; paint(); };
    if (rEl) rEl.onclick = () => { globalFilters = { branchKey: "ALL", quarter: "ALL", yearMonth: "ALL" }; paint(); };

    if (typeof Chart !== "undefined") {
      specs.forEach((sp) => {
        const cv = document.getElementById(sp.id);
        if (cv) tabCharts.push(new Chart(cv, sp.config));
      });
    }
  }

  function render(ctx) {
    lastCtx = ctx;
    paint();
  }

  global.SignalLensDaxSuite = { render, destroyCharts, setTab: (id) => { activeTabId = id; paint(); } };
})(window);
