/**
 * LeakScope UI Controller
 * Handles ?mode= routing, PapaParse CSV upload & auto-column mapping,
 * Chart.js rendering, table filtering, CSV export, and STAR story rendering.
 */
(function () {
  "use strict";

  const VALID_MODES = ["cloudops", "finance", "consumer"];

  const state = {
    mode: "cloudops",
    rawCustomRows: null,
    uploadedTables: null,
    activeFactIdx: 0,
    manualJoins: (() => {
      try {
        return JSON.parse(localStorage.getItem("signallens_manual_joins") || "[]");
      } catch {
        return [];
      }
    })(),
    lastJoinRelations: [],
    customHeaders: [],
    customFileName: "",
    severityFilter: "ALL",
    trendGranularity: "auto",
    tableMode: "findings",
    tableView: "all",
    visibleLimit: 20,
    randomSeedRows: null,
    searchQuery: "",
    slicerValues: {},
    lastResult: null,
    trendChart: null,
    breakdownChart: null,
    donutChart: null,
    scatterChart: null,
    geoChart: null,
    leafletMap: null,
    funnelGeoChart: null,
    churnChart: null,
    conversionFunnelChart: null,
    varianceChart: null,
    dayChart: null,
    paretoChart: null,
    showMoreKpis: false,
    showMoreCharts: false,
  };

  const els = {
    tabs: document.querySelectorAll(".ls-tab"),
    navLabLink: document.getElementById("navLabLink"),
    navPrdLink: document.getElementById("navPrdLink"),
    samplePresetSel: document.getElementById("samplePresetSel"),
    csvInput: document.getElementById("csvFileInput"),
    sourceTag: document.getElementById("dataSourceTag"),
    streamProgressBar: document.getElementById("streamProgressBar"),
    streamProgressTitle: document.getElementById("streamProgressTitle"),
    streamProgressStats: document.getElementById("streamProgressStats"),
    streamProgressFill: document.getElementById("streamProgressFill"),
    streamCancelBtn: document.getElementById("streamCancelBtn"),
    streamSummaryBanner: document.getElementById("streamSummaryBanner"),
    factPickerWrap: document.getElementById("factPickerWrap"),
    factTableSelect: document.getElementById("factTableSelect"),
    resetBtn: document.getElementById("resetSampleBtn"),
    mapper: document.getElementById("columnMapper"),
    mapDate: document.getElementById("mapDate"),
    mapEntity: document.getElementById("mapEntity"),
    mapAmount: document.getElementById("mapAmount"),
    mapStatus: document.getElementById("mapStatus"),
    mapCurrency: document.getElementById("mapCurrency"),
    runCustomBtn: document.getElementById("runCustomAuditBtn"),
    dynamicFilterBar: document.getElementById("dynamicFilterBar"),
    dynamicFilters: document.getElementById("dynamicFilters"),
    clearSlicersBtn: document.getElementById("clearSlicersBtn"),
    kpiGrid: document.getElementById("kpiGrid"),
    moreKpiBar: document.getElementById("moreKpiBar"),
    toggleMoreKpisBtn: document.getElementById("toggleMoreKpisBtn"),
    extraKpiGrid: document.getElementById("extraKpiGrid"),
    trendCanvas: document.getElementById("trendChart"),
    breakdownCanvas: document.getElementById("breakdownChart"),
    donutCanvas: document.getElementById("donutChart"),
    scatterCanvas: document.getElementById("scatterChart"),
    geoCanvas: document.getElementById("geoChart"),
    geoChartBox: document.getElementById("geoChartBox"),
    geoMapContainer: document.getElementById("geoMapContainer"),
    funnelGeoCanvas: document.getElementById("funnelGeoChart"),
    dayCanvas: document.getElementById("dayChart"),
    paretoCanvas: document.getElementById("paretoChart"),
    geoCard: document.getElementById("geoCard"),
    funnelGeoCard: document.getElementById("funnelGeoCard"),
    smartAnalyticsRow: document.getElementById("smartAnalyticsRow"),
    churnCard: document.getElementById("churnCard"),
    churnCanvas: document.getElementById("churnChart"),
    churnTitle: document.getElementById("churnChartTitle"),
    churnSub: document.getElementById("churnChartSub"),
    conversionFunnelCard: document.getElementById("conversionFunnelCard"),
    conversionFunnelCanvas: document.getElementById("conversionFunnelChart"),
    conversionFunnelTitle: document.getElementById("conversionFunnelTitle"),
    conversionFunnelSub: document.getElementById("conversionFunnelSub"),
    varianceCard: document.getElementById("varianceCard"),
    varianceCanvas: document.getElementById("varianceChart"),
    varianceTitle: document.getElementById("varianceChartTitle"),
    varianceSub: document.getElementById("varianceChartSub"),
    toggleMoreChartsBtn: document.getElementById("toggleMoreChartsBtn"),
    extraChartsGrid: document.getElementById("extraChartsGrid"),
    toggleCleanStudioBtn: document.getElementById("toggleCleanStudioBtn"),
    cleanStudioBar: document.getElementById("cleanStudioBar"),
    cleanHealthBadge: document.getElementById("cleanHealthBadge"),
    cleanDiagnosticsGrid: document.getElementById("cleanDiagnosticsGrid"),
    clnDedupe: document.getElementById("clnDedupe"),
    clnTrim: document.getElementById("clnTrim"),
    clnNumeric: document.getElementById("clnNumeric"),
    clnDates: document.getElementById("clnDates"),
    clnCase: document.getElementById("clnCase"),
    clnNullMode: document.getElementById("clnNullMode"),
    applyCleanBtn: document.getElementById("applyCleanBtn"),
    downloadCleanedCsvBtn: document.getElementById("downloadCleanedCsvBtn"),
    toggleColProfileBtn: document.getElementById("toggleColProfileBtn"),
    colProfileBar: document.getElementById("colProfileBar"),
    colProfileBody: document.getElementById("colProfileBody"),
    toggleStatsBtn: document.getElementById("toggleStatsBtn"),
    statsBar: document.getElementById("statsBar"),
    statsColSel: document.getElementById("statsColSel"),
    statsGrid: document.getElementById("statsGrid"),
    statsInterpretation: document.getElementById("statsInterpretation"),
    toggleAbBtn: document.getElementById("toggleAbBtn"),
    abBar: document.getElementById("abBar"),
    abDimSel: document.getElementById("abDimSel"),
    abGroupASel: document.getElementById("abGroupASel"),
    abGroupBSel: document.getElementById("abGroupBSel"),
    abMetricSel: document.getElementById("abMetricSel"),
    abResultGrid: document.getElementById("abResultGrid"),
    abVerdictBox: document.getElementById("abVerdictBox"),
    togglePrdBtn: document.getElementById("togglePrdBtn"),
    toggleJoinModelBtn: document.getElementById("toggleJoinModelBtn"),
    joinModelBar: document.getElementById("joinModelBar"),
    joinModelSummaryTag: document.getElementById("joinModelSummaryTag"),
    joinRelationsList: document.getElementById("joinRelationsList"),
    joinDimTableSel: document.getElementById("joinDimTableSel"),
    joinDimKeySel: document.getElementById("joinDimKeySel"),
    joinFactKeySel: document.getElementById("joinFactKeySel"),
    applyManualJoinBtn: document.getElementById("applyManualJoinBtn"),
    prdBar: document.getElementById("prdBar"),
    prdFileInput: document.getElementById("prdFileInput"),
    prdSampleBtn: document.getElementById("prdSampleBtn"),
    prdInputText: document.getElementById("prdInputText"),
    prdRowCount: document.getElementById("prdRowCount"),
    prdTableCount: document.getElementById("prdTableCount"),
    analyzePrdBtn: document.getElementById("analyzePrdBtn"),
    prdOutputWrap: document.getElementById("prdOutputWrap"),
    prdPlanGrid: document.getElementById("prdPlanGrid"),
    prdSchemaBox: document.getElementById("prdSchemaBox"),
    prdPyBox: document.getElementById("prdPyBox"),
    copyPrdPyBtn: document.getElementById("copyPrdPyBtn"),
    downloadPrdCsvBtn: document.getElementById("downloadPrdCsvBtn"),
    loadPrdLiveBtn: document.getElementById("loadPrdLiveBtn"),
    exportPdfBtn: document.getElementById("exportPdfBtn"),
    trendTitle: document.getElementById("trendChartTitle"),
    trendSub: document.getElementById("trendChartSub"),
    geoFunnelDetails: document.getElementById("geoFunnelDetails"),
    breakdownTitle: document.getElementById("breakdownChartTitle"),
    donutTitle: document.getElementById("donutChartTitle"),
    scatterTitle: document.getElementById("scatterChartTitle"),
    geoTitle: document.getElementById("geoChartTitle"),
    funnelGeoTitle: document.getElementById("funnelGeoTitle"),
    dayTitle: document.getElementById("dayChartTitle"),
    paretoTitle: document.getElementById("paretoChartTitle"),
    trendAggSel: document.getElementById("trendAggSel"),
    bdTopSel: document.getElementById("bdTopSel"),
    bdSortSel: document.getElementById("bdSortSel"),
    donutColSel: document.getElementById("donutColSel"),
    donutTopSel: document.getElementById("donutTopSel"),
    scatterModeSel: document.getElementById("scatterModeSel"),
    scatterLimitSel: document.getElementById("scatterLimitSel"),
    geoMetricSel: document.getElementById("geoMetricSel"),
    geoTopSel: document.getElementById("geoTopSel"),
    funnelViewSel: document.getElementById("funnelViewSel"),
    dayMetricSel: document.getElementById("dayMetricSel"),
    paretoTopSel: document.getElementById("paretoTopSel"),
    paretoSortSel: document.getElementById("paretoSortSel"),
    filterBtns: document.querySelectorAll(".ls-filter-btn[data-sev]"),
    granBtns: document.querySelectorAll(".ls-filter-btn[data-gran]"),
    tmodeBtns: document.querySelectorAll(".ls-filter-btn[data-tmode]"),
    viewBtns: document.querySelectorAll(".ls-filter-btn[data-view]"),
    searchInput: document.getElementById("tableSearch"),
    tableHead: document.getElementById("tableHead"),
    tableBody: document.getElementById("flaggedTableBody"),
    tableCountTag: document.getElementById("tableCountTag"),
    showMoreBtn: document.getElementById("showMoreBtn"),
    exportBtn: document.getElementById("exportCsvBtn"),
    copyBtn: document.getElementById("copySummaryBtn"),
    toast: document.getElementById("actionToast"),
    starGrid: document.getElementById("starStoryGrid"),
  };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function prettyLabel(col) {
    return String(col || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function toNumeric(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    const s = String(v).trim();
    if (!s || isDateLike(s)) return null;
    const cleaned = s.replace(/[^0-9.-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    setTimeout(() => {
      if (els.toast.textContent === msg) els.toast.textContent = "";
    }, 3200);
  }

  function syncNavLinks(isCustom) {
    if (els.navLabLink) {
      els.navLabLink.href = isCustom
        ? "analytics-lab.html?source=store"
        : `analytics-lab.html?mode=${encodeURIComponent(state.mode)}`;
    }
    if (els.navPrdLink) {
      els.navPrdLink.href = isCustom
        ? "prd-studio.html?source=store"
        : `prd-studio.html?mode=${encodeURIComponent(state.mode)}`;
    }
  }

  function clearCustomState() {
    state.rawCustomRows = null;
    state.uploadedTables = null;
    state.manualJoins = [];
    try { localStorage.removeItem("signallens_manual_joins"); } catch {}
    state.lastJoinRelations = [];
    state.restoredRelations = [];
    state.restoredTablesMeta = [];
    state.customHeaders = [];
    state.customFileName = "";
    state.skipNextStoreSave = false;
    state.visibleLimit = 20;
    state.randomSeedRows = null;
    if (els.csvInput) els.csvInput.value = "";
    if (els.factPickerWrap) els.factPickerWrap.style.display = "none";
    if (els.toggleJoinModelBtn) els.toggleJoinModelBtn.style.display = "none";
    if (els.joinModelBar) els.joinModelBar.style.display = "none";
    if (els.mapper) els.mapper.classList.remove("is-open");
    if (els.resetBtn) els.resetBtn.style.display = "none";
    const tm = document.getElementById("toggleMapperBtn");
    if (tm) tm.style.display = "none";
    if (els.sourceTag) els.sourceTag.textContent = "Source: Built-in Sample Dataset";
    state.streamSummary = null;
    if (els.streamSummaryBanner) { els.streamSummaryBanner.style.display = "none"; els.streamSummaryBanner.innerHTML = ""; }
    if (els.streamProgressBar) els.streamProgressBar.style.display = "none";
    const ddEl = document.getElementById("autoDimDateStrip");
    if (ddEl) { ddEl.style.display = "none"; ddEl.innerHTML = ""; }
    if (window.SignalLensStore && window.SignalLensStore.clearActiveDataset) {
      window.SignalLensStore.clearActiveDataset();
    }
  }

  function getInitialMode() {
    const param = new URLSearchParams(window.location.search).get("mode");
    if (VALID_MODES.includes(param)) return param;
    try {
      const savedMode = localStorage.getItem("signallens_active_mode");
      if (VALID_MODES.includes(savedMode)) return savedMode;
    } catch {}
    return "cloudops";
  }

  function setMode(mode) {
    state.mode = VALID_MODES.includes(mode) ? mode : "cloudops";
    state.visibleLimit = 20;
    state.randomSeedRows = null;
    try { localStorage.setItem("signallens_active_mode", state.mode); } catch {}
    els.tabs.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.mode === state.mode);
    });
    if (els.samplePresetSel) {
      els.samplePresetSel.value = state.mode;
    }
    syncNavLinks(Boolean(state.rawCustomRows));
    const url = new URL(window.location.href);
    url.searchParams.delete("source");
    url.searchParams.set("mode", state.mode);
    window.history.replaceState({}, "", url.toString());
    runAndRender();
  }

  function parseSmartDate(val) {
    if (val === null || val === undefined || val === "") return null;
    const s = String(val).trim();
    if (!s) return null;
    // Handle YYYYMMDD integer/string keys (e.g. DateKey = 20250615)
    const ymd8 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (ymd8) {
      const yr = Number(ymd8[1]);
      const mon = Number(ymd8[2]);
      const day = Number(ymd8[3]);
      if (yr >= 1900 && yr <= 2100 && mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
        return new Date(yr, mon - 1, day);
      }
    }
    // Handle DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(.*))?$/);
    if (dmy) {
      const p1 = Number(dmy[1]);
      const p2 = Number(dmy[2]);
      const yr = Number(dmy[3]);
      const day = p1 > 12 ? p1 : p2 > 12 ? p2 : p1;
      const mon = p1 > 12 ? p2 : p2 > 12 ? p1 : p2;
      const dt = new Date(yr, mon - 1, day);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    const iso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(s) ? s.replace(" ", "T") : s;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function isDateLike(val) {
    if (val === null || val === undefined || typeof val === "number" || typeof val === "boolean") {
      return false;
    }
    const s = String(val).trim();
    if (s.length < 6 || /^\d+$/.test(s)) return false;
    // Require real date structure (YYYY-MM-DD, DD/MM/YYYY, YYYY/MM/DD, or Month name) so "STAFF-1" never passes
    const looksLikeDate =
      /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) ||
      /^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(s) ||
      /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}/i.test(s) ||
      /^\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i.test(s);
    return looksLikeDate && parseSmartDate(s) !== null;
  }

  function isIdColumnName(name) {
    const raw = String(name || "").trim();
    const low = raw.toLowerCase();
    return (
      /(^id$|_id$|^id_|\bid\b|\bkey$|_key$|session|user_id|order_id|customer_id|uuid|phone|mobile|zip|pin|invoice_no|bill_no|order_no|emp\s*no|employee\s*(no|num|number|id)|staff\s*(no|num|number|id)|account\s*(no|num|number)|\bnumber$|\bnum$|\bno$)/i.test(low) ||
      /[a-z0-9](Id|ID|Key|KEY|Uuid|UUID|No|Num)$/.test(raw) ||
      /^(bill|order|invoice|txn|trans|receipt|ticket|cust|customer|user|emp|employee|item|product|sku)(id|no|num|key|number)$/i.test(low)
    );
  }

  function profileColumns(headers, rows) {
    const sample = rows.slice(0, 60);
    const dateCols = [];
    const amountCols = [];
    const entityCols = [];
    const statusCols = [];
    const slicerCols = [];

    headers.forEach((h) => {
      if (!h || h === "_source_file") return;
      const low = String(h).toLowerCase();
      const vals = sample.map((r) => r[h]).filter((v) => v !== null && v !== undefined && v !== "");
      if (!vals.length) return;

      const dateRatio = vals.filter(isDateLike).length / vals.length;
      const numRatio = vals.filter((v) => toNumeric(v) !== null).length / vals.length;
      const uniqueCount = new Set(rows.slice(0, 500).map((r) => String(r[h] ?? ""))).size;
      const idName = isIdColumnName(h);
      const isFakeDateName = /(over\s*time|overtime|monthly|daily|hourly|working\s*years|years\s*at|years\s*in|years\s*since|years\s*with|income|salary|rate|times\s*last)/i.test(low);

      if (!idName && (dateRatio >= 0.5 || (!isFakeDateName && dateRatio >= 0.3 && /(date|timestamp|created_at)/i.test(low)))) {
        dateCols.push(h);
        return;
      }

      if (!idName && numRatio >= 0.7) {
        if (uniqueCount <= 3 && /(flag|bool|status|active|bounce|cf_current|current\s*employee)/.test(low)) {
          statusCols.push(h);
          slicerCols.push(h);
        } else {
          amountCols.push(h);
        }
        return;
      }

      if (!idName) {
        entityCols.push(h);
        if (uniqueCount <= 15 || /(status|usage|flag|event|stage|tier|bounce|type)/.test(low)) {
          statusCols.push(h);
        }
        if (uniqueCount >= 2 && uniqueCount <= 30) {
          slicerCols.push(h);
        }
      }
    });

    return {
      dateCols,
      amountCols: amountCols.length ? amountCols : headers,
      entityCols: entityCols.length ? entityCols : headers,
      statusCols: statusCols.length ? statusCols : headers,
      slicerCols: slicerCols.slice(0, 5),
    };
  }

  function guessColumn(headers, keywords) {
    const lower = headers.map((h) => ({ orig: h, low: String(h).toLowerCase() }));
    for (const kw of keywords) {
      const hit = lower.find((h) => h.low.includes(kw));
      if (hit) return hit.orig;
    }
    return headers[0] || "";
  }

  function populateSelect(selectEl, headers, selected, allowNone) {
    selectEl.innerHTML = allowNone ? '<option value="">(None)</option>' : "";
    headers.forEach((h) => {
      const opt = document.createElement("option");
      opt.value = h;
      opt.textContent = h;
      if (h === selected) opt.selected = true;
      selectEl.appendChild(opt);
    });
  }

  function renderDynamicFilters(rawRows) {
    if (!rawRows || !rawRows.length) {
      els.dynamicFilterBar.style.display = "none";
      return;
    }
    const headers = Object.keys(rawRows[0]).filter((h) => h !== "_source_file");
    const profile = profileColumns(headers, rawRows);
    const cols = profile.slicerCols;

    if (!cols.length) {
      els.dynamicFilterBar.style.display = "none";
      return;
    }

    els.dynamicFilterBar.style.display = "flex";
    els.dynamicFilters.innerHTML = cols
      .map((col) => {
        const freq = new Map();
        rawRows.forEach((r) => {
          const v = String(r[col] ?? "").trim();
          if (v) freq.set(v, (freq.get(v) || 0) + 1);
        });
        const sortedAll = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
        const vals = sortedAll.slice(0, 10).map(([v]) => v);
        const capHint = sortedAll.length > 10 ? " (Top 10)" : "";
        const cur = state.slicerValues[col] || "";
        const opts = ['<option value="">All</option>']
          .concat(
            vals.map(
              (v) =>
                `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(v)}</option>`
            )
          )
          .join("");
        return `
          <div class="ls-field">
            <label>${esc(prettyLabel(col))}${capHint}</label>
            <select data-slicer-col="${esc(col)}">${opts}</select>
          </div>`;
      })
      .join("");

    els.dynamicFilters.querySelectorAll("select[data-slicer-col]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const col = sel.getAttribute("data-slicer-col");
        if (sel.value) state.slicerValues[col] = sel.value;
        else delete state.slicerValues[col];
        runAndRender(true);
      });
    });
  }

  function applyDynamicFilters(rawRows) {
    const activeEntries = Object.entries(state.slicerValues).filter(([, v]) => v !== "");
    if (!activeEntries.length) return rawRows;
    return rawRows.filter((row) =>
      activeEntries.every(([col, val]) => String(row[col] ?? "").trim() === val)
    );
  }

  function normalizeCustomRows(rawRows, mode) {
    const dateCol = els.mapDate.value;
    const entityCol = els.mapEntity.value;
    const amountCol = els.mapAmount.value;
    const statusCol = els.mapStatus.value;

    return rawRows.map((r) => {
      const dVal = dateCol ? r[dateCol] : "";
      const eVal = entityCol ? r[entityCol] : "Unknown";
      const aVal = amountCol ? r[amountCol] : 0;
      const sVal = statusCol ? r[statusCol] : "";

      if (mode === "finance") {
        return {
          date: dVal,
          vendor: eVal,
          item: r.item || eVal,
          category: r.category || "Uploaded",
          quantity: r.quantity ?? 1,
          unit_price: r.unit_price ?? null,
          total_amount: aVal,
          usage_status: r.usage_status ?? sVal,
        };
      }
      if (mode === "consumer") {
        return {
          timestamp: dVal,
          app: r.app || "Custom CSV",
          item: eVal,
          category: r.category || "Uploaded",
          quantity: r.quantity ?? 1,
          unit_price: r.unit_price ?? aVal,
          total_spend: aVal,
        };
      }
      return {
        date: dVal,
        service: eVal,
        region: r.region || "custom",
        customer_tier: r.customer_tier || "Standard",
        backup_status: r.backup_status ?? sVal,
        rto_mins: r.rto_mins ?? null,
        cost_usd: aVal,
        usage_pct: r.usage_pct ?? null,
        error_code: r.error_code || "",
        source_ip: r.source_ip || "",
      };
    });
  }

  function getRawDataset() {
    if (state.rawCustomRows) return state.rawCustomRows;
    return (window.LEAKSCOPE_SAMPLES && window.LEAKSCOPE_SAMPLES[state.mode]) || [];
  }

  function getActiveRows() {
    const raw = applyDynamicFilters(getRawDataset());
    if (state.rawCustomRows) {
      return normalizeCustomRows(raw, state.mode);
    }
    return raw;
  }

  function renderKPIs(result) {
    const rawFiltered = applyDynamicFilters(getRawDataset());
    const rowCount = rawFiltered.length || 1;
    const sym = result.currency || "$";
    const amtCol = state.rawCustomRows
      ? els.mapAmount.value
      : result.mode === "finance"
      ? "total_amount"
      : result.mode === "consumer"
      ? "total_spend"
      : "cost_usd";
    const entCol = state.rawCustomRows
      ? els.mapEntity.value
      : result.mode === "finance"
      ? "vendor"
      : result.mode === "consumer"
      ? "item"
      : "service";

    let totalNumeric = 0;
    let maxVal = 0;
    const entTotals = new Map();
    rawFiltered.forEach((r) => {
      const v = toNumeric(r[amtCol]) || 0;
      totalNumeric += v;
      if (v > maxVal) maxVal = v;
      const ent = String(r[entCol] || "Unknown").trim();
      entTotals.set(ent, (entTotals.get(ent) || 0) + v);
    });

    const avgVal = totalNumeric / rowCount;
    const topSeg = Array.from(entTotals.entries()).sort((a, b) => b[1] - a[1])[0];
    const topSegShare =
      topSeg && totalNumeric > 0 ? ((topSeg[1] / totalNumeric) * 100).toFixed(1) + "%" : "0%";

    // Period-over-Period Growth (2nd half of time series vs 1st half)
    const ts = result.timeSeries || [];
    let growthStr = "N/A";
    let growthSub = "Single period";
    if (ts.length >= 2) {
      const mid = Math.floor(ts.length / 2);
      const firstHalf = ts.slice(0, mid).reduce((s, p) => s + p.value, 0);
      const secondHalf = ts.slice(mid).reduce((s, p) => s + p.value, 0);
      if (firstHalf > 0) {
        const g = ((secondHalf - firstHalf) / firstHalf) * 100;
        growthStr = `${g >= 0 ? "+" : ""}${g.toFixed(1)}%`;
        growthSub = g >= 0 ? "Upward trend vs prior half" : "Downward trend vs prior half";
      }
    }

    // Weekend / Peak Day Share for Mode 3
    const dateColKey = state.rawCustomRows
      ? els.mapDate.value
      : result.mode === "consumer"
      ? "timestamp"
      : "date";
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dayBuckets = [0, 0, 0, 0, 0, 0, 0];
    rawFiltered.forEach((r) => {
      const d = parseSmartDate(r[dateColKey]);
      if (d) {
        dayBuckets[d.getDay()] += toNumeric(r[amtCol]) || 0;
      }
    });
    let peakDayIdx = 0;
    dayBuckets.forEach((val, idx) => {
      if (val > dayBuckets[peakDayIdx]) peakDayIdx = idx;
    });
    const peakDayShare =
      totalNumeric > 0 ? ((dayBuckets[peakDayIdx] / totalNumeric) * 100).toFixed(1) + "%" : "0%";
    const highValueCount = rawFiltered.filter((r) => (toNumeric(r[amtCol]) || 0) > avgVal * 1.5).length;
    const highValuePct = ((highValueCount / rowCount) * 100).toFixed(1) + "%";

    const kpi1 = result.kpis[0] || {};
    const kpi2 = result.kpis[1] || {};
    const kpi3 = result.kpis[2] || {};
    const kpi4 = result.kpis[3] || {};

    const totalRiskVal = Number(String(kpi2.value || "0").replace(/[^0-9.-]/g, "")) || 0;
    const riskSharePct = totalNumeric > 0 ? ((totalRiskVal / totalNumeric) * 100).toFixed(1) + "%" : "0%";
    const uniqueFlaggedCount = Math.min(rowCount, (result.flagged || []).length);
    const anomRate = ((uniqueFlaggedCount / rowCount) * 100).toFixed(1) + "%";
    const highCount = (result.flagged || []).filter((f) => f.severity === "HIGH").length;
    const medCount = (result.flagged || []).filter((f) => f.severity === "MEDIUM").length;

    let sixKpis = [];
    if (result.mode === "finance") {
      const compliancePct = Math.max(0, 100 - Math.min(100, (uniqueFlaggedCount / rowCount) * 100)).toFixed(1) + "%";
      sixKpis = [
        {
          label: "Total Audited Spend",
          value: `${sym}${Math.round(totalNumeric).toLocaleString("en-US")}`,
          sub: `${rawFiltered.length.toLocaleString("en-US")} invoices · ${entTotals.size} entities`,
        },
        {
          label: "Vendor / Entity Concentration",
          value: topSeg ? topSeg[0] : "N/A",
          sub: topSeg ? `${topSegShare} of total spend` : "No segment data",
        },
        {
          label: "Duplicate / Anomaly Exposure",
          value: kpi2.value || `${sym}0`,
          sub: `${riskSharePct} of audited spend`,
          highlight: totalRiskVal > 0,
        },
        {
          label: "Primary Variance Driver",
          value: kpi3.value || "None",
          sub: kpi3.sub || "No variance driver",
        },
        {
          label: "Audit Compliance Rate",
          value: compliancePct,
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
        },
        {
          label: "Average Invoice Value",
          value: `${sym}${Math.round(avgVal).toLocaleString("en-US")}`,
          sub: `Peak invoice: ${sym}${Math.round(maxVal).toLocaleString("en-US")}`,
        },
      ];
    } else if (result.mode === "consumer") {
      sixKpis = [
        {
          label: "Total Transaction Value",
          value: `${sym}${Math.round(totalNumeric).toLocaleString("en-US")}`,
          sub: `${rawFiltered.length.toLocaleString("en-US")} orders · ${entTotals.size} items`,
        },
        {
          label: "Average Order Value (AOV)",
          value: `${sym}${Math.round(avgVal).toLocaleString("en-US")}`,
          sub: `Peak order: ${sym}${Math.round(maxVal).toLocaleString("en-US")}`,
        },
        {
          label: "Top Spend Item / Segment",
          value: topSeg ? topSeg[0] : "N/A",
          sub: topSeg ? `${topSegShare} share` : "No segment data",
        },
        {
          label: "Peak Spend Day",
          value: dayBuckets[peakDayIdx] > 0 ? `${dayNames[peakDayIdx]} (${peakDayShare})` : "N/A",
          sub: "Highest day-of-week spend",
        },
        {
          label: "High-Value Orders (>1.5× AOV)",
          value: highValuePct,
          sub: `${highValueCount.toLocaleString("en-US")} orders above ${sym}${Math.round(avgVal * 1.5).toLocaleString("en-US")}`,
        },
        {
          label: "Impulse / Inflation Impact",
          value: kpi2.value || `${sym}0`,
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
          highlight: totalRiskVal > 0,
        },
      ];
    } else {
      sixKpis = [
        {
          label: "Total Revenue / Volume",
          value: `${sym}${Math.round(totalNumeric).toLocaleString("en-US")}`,
          sub: `${rawFiltered.length.toLocaleString("en-US")} records · ${entTotals.size} segments`,
        },
        {
          label: "Average Record Value",
          value: `${sym}${Math.round(avgVal).toLocaleString("en-US")}`,
          sub: `Peak single record: ${sym}${Math.round(maxVal).toLocaleString("en-US")}`,
        },
        {
          label: "Top Performing Segment",
          value: topSeg ? topSeg[0] : "N/A",
          sub: topSeg ? `${topSegShare} share` : "No segment data",
        },
        {
          label: "Period-over-Period Trend",
          value: growthStr,
          sub: growthSub,
        },
        {
          label: "Baseline Variance (>25%)",
          value: kpi2.value || `${sym}0`,
          sub: `${riskSharePct} variance vs avg`,
          highlight: totalRiskVal > 0,
        },
        {
          label: "Exception / Outlier Rate",
          value: anomRate,
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
        },
      ];
    }

    function formatKpiCompactHeadline(valStr) {
      const s = String(valStr ?? "").trim();
      const m = s.match(/^([$₹]|RM|€|£)?\s*([\d,]+(?:\.\d+)?)$/);
      if (!m) return { main: esc(s), exact: "" };
      const symPart = m[1] || "";
      const n = Number(m[2].replace(/,/g, ""));
      if (!Number.isFinite(n) || n < 1000) return { main: esc(s), exact: "" };
      let compact = "";
      if (n >= 1e9) compact = `${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
      else if (n >= 1e6) compact = `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
      else compact = `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
      return { main: esc(`${symPart}${compact}`), exact: s };
    }

    els.kpiGrid.innerHTML = sixKpis
      .map((k) => {
        const fmt = formatKpiCompactHeadline(k.value);
        return `
        <article class="ls-kpi ${k.highlight ? "is-alert" : ""}" title="${esc(fmt.exact || k.value)}">
          <div class="ls-kpi-label">${esc(k.label)}</div>
          <div class="ls-kpi-val">${fmt.main}</div>
          <div class="ls-kpi-sub">${esc(k.sub)}</div>
        </article>`;
      })
      .join("");

    // Extra KPIs from remaining numeric columns (for + More KPIs)
    const keys = rawFiltered[0] ? Object.keys(rawFiltered[0]).filter((k) => k !== "_source_file") : [];
    const extraCols = keys.filter((k) => {
      if (k === amtCol || isIdColumnName(k)) return false;
      if (/(cf_current|current\s*employee|employee\s*count|standard\s*hours)/i.test(k)) return false;
      const sampleVals = rawFiltered.slice(0, 30).map((r) => r[k]).filter((v) => v !== null && v !== undefined && v !== "");
      if (!sampleVals.length || !sampleVals.every((v) => toNumeric(v) !== null)) return false;
      return true;
    });

    if (extraCols.length) {
      els.moreKpiBar.style.display = "block";
      els.extraKpiGrid.innerHTML = extraCols
        .slice(0, 6)
        .map((col) => {
          const isAvgOnly = /(price|rate|pct|percent|avg|ratio|dti|term|length|grade|age|tenure|score|weight)/i.test(col);
          const sum = rawFiltered.reduce((acc, r) => acc + (toNumeric(r[col]) || 0), 0);
          const avg = sum / rowCount;
          const isMoneyCol = /(income|installment|payment|salary|profit|revenue|cost|price|amount|spend|sales)/i.test(col);
          const label = isAvgOnly ? `Avg ${prettyLabel(col)}` : `Total ${prettyLabel(col)}`;
          const rawVal = isAvgOnly
            ? `${isMoneyCol ? sym : ""}${Math.round(avg * 100) / 100}`
            : `${isMoneyCol ? sym : ""}${Math.round(sum).toLocaleString("en-US")}`;
          const fmtExtra = formatKpiCompactHeadline(rawVal);
          const subDisplay = isAvgOnly
            ? `Across ${rowCount.toLocaleString("en-US")} records`
            : `Avg: ${isMoneyCol ? sym : ""}${avg.toFixed(1)} per row`;
          return `
            <article class="ls-kpi" title="${esc(fmtExtra.exact || rawVal)}">
              <div class="ls-kpi-label">${esc(label)}</div>
              <div class="ls-kpi-val">${fmtExtra.main}</div>
              <div class="ls-kpi-sub">${esc(subDisplay)}</div>
            </article>`;
        })
        .join("");
    } else {
      els.moreKpiBar.style.display = "none";
      els.extraKpiGrid.style.display = "none";
    }
  }

  const GEO_COORDS = {
    // Countries (pinned to Capital coordinates; tooltip displays Country Name)
    india: [28.6139, 77.209], nepal: [27.7172, 85.324], malaysia: [3.139, 101.6869],
    usa: [38.9072, -77.0369], "united states": [38.9072, -77.0369], uk: [51.5074, -0.1278],
    "united kingdom": [51.5074, -0.1278], canada: [45.4215, -75.6972], australia: [-35.2809, 149.13],
    singapore: [1.3521, 103.8198], uae: [24.4539, 54.3773], germany: [52.52, 13.405],
    france: [48.8566, 2.3522], japan: [35.6762, 139.6503], bangladesh: [23.8103, 90.4125],
    "sri lanka": [6.9271, 79.8612], china: [39.9042, 116.4074], brazil: [-15.7975, -47.8919],
    "north america": [38.9072, -77.0369], europe: [50.8503, 4.3517],
    asia: [28.6139, 77.209], "south america": [-15.7975, -47.8919],
    // Indian Cities & States
    delhi: [28.7041, 77.1025], "new delhi": [28.6139, 77.209], mumbai: [19.076, 72.8777],
    bengaluru: [12.9716, 77.5946], bangalore: [12.9716, 77.5946], hyderabad: [17.385, 78.4867],
    pune: [18.5204, 73.8567], chennai: [13.0827, 80.2707], jaipur: [26.9124, 75.7873],
    alwar: [27.553, 76.6346], gurugram: [28.4595, 77.0266], gurgaon: [28.4595, 77.0266],
    noida: [28.5355, 77.391], kolkata: [22.5726, 88.3639], ahmedabad: [23.0225, 72.5714],
    chandigarh: [30.7333, 76.7794], indore: [22.7196, 75.8577], lucknow: [26.8467, 80.9462],
    surat: [21.1702, 72.8311], kochi: [9.9312, 76.2673], bhopal: [23.2599, 77.4126],
    rajasthan: [26.9124, 75.7873], maharashtra: [19.076, 72.8777], karnataka: [12.9716, 77.5946],
    gujarat: [23.2156, 72.6369], "tamil nadu": [13.0827, 80.2707], "uttar pradesh": [26.8467, 80.9462],
    "madhya pradesh": [23.2599, 77.4126], "west bengal": [22.5726, 88.3639], telangana: [17.385, 78.4867],
    haryana: [29.0588, 76.0856], punjab: [31.1471, 75.3412], kerala: [8.5241, 76.9366],
    bihar: [25.5941, 85.1376], odisha: [20.2961, 85.8245], assam: [26.1445, 91.7362],
    // US States (2-letter codes + full names)
    al: [32.3777, -86.3], alabama: [32.3777, -86.3], ak: [58.3019, -134.4197], alaska: [58.3019, -134.4197],
    az: [33.4484, -112.074], arizona: [33.4484, -112.074], ar: [34.7465, -92.2896], arkansas: [34.7465, -92.2896],
    ca: [36.7783, -119.4179], california: [36.7783, -119.4179], co: [39.7392, -104.9903], colorado: [39.7392, -104.9903],
    ct: [41.6032, -73.0877], connecticut: [41.6032, -73.0877], de: [39.1582, -75.5244], delaware: [39.1582, -75.5244],
    dc: [38.9072, -77.0369], fl: [27.9944, -81.7603], florida: [27.9944, -81.7603],
    ga: [33.749, -84.388], georgia: [33.749, -84.388], hi: [21.3069, -157.8583], hawaii: [21.3069, -157.8583],
    id: [43.615, -116.2023], idaho: [43.615, -116.2023], il: [40.6331, -89.3985], illinois: [40.6331, -89.3985],
    in: [39.7684, -86.1581], indiana: [39.7684, -86.1581], ia: [41.5868, -93.625], iowa: [41.5868, -93.625],
    ks: [39.0473, -95.6752], kansas: [39.0473, -95.6752], ky: [38.2009, -84.8733], kentucky: [38.2009, -84.8733],
    la: [30.4515, -91.1871], louisiana: [30.4515, -91.1871], me: [44.3106, -69.7795], maine: [44.3106, -69.7795],
    md: [38.9784, -76.4922], maryland: [38.9784, -76.4922], ma: [42.3601, -71.0589], massachusetts: [42.3601, -71.0589],
    mi: [42.7325, -84.5555], michigan: [42.7325, -84.5555], mn: [44.9537, -93.09], minnesota: [44.9537, -93.09],
    ms: [32.2988, -90.1848], mississippi: [32.2988, -90.1848], mo: [38.5767, -92.1735], missouri: [38.5767, -92.1735],
    mt: [46.5884, -112.0245], montana: [46.5884, -112.0245], ne: [40.8136, -96.7026], nebraska: [40.8136, -96.7026],
    nv: [39.1638, -119.7674], nevada: [39.1638, -119.7674], nh: [43.2081, -71.5376], "new hampshire": [43.2081, -71.5376],
    nj: [40.2171, -74.7429], "new jersey": [40.2171, -74.7429], nm: [35.687, -105.9378], "new mexico": [35.687, -105.9378],
    ny: [40.7128, -74.006], "new york": [40.7128, -74.006], nc: [35.7796, -78.6382], "north carolina": [35.7796, -78.6382],
    nd: [46.8083, -100.7837], "north dakota": [46.8083, -100.7837], oh: [39.9612, -82.9988], ohio: [39.9612, -82.9988],
    ok: [35.4676, -97.5164], oklahoma: [35.4676, -97.5164], or: [44.9429, -123.0351], oregon: [44.9429, -123.0351],
    pa: [40.2732, -76.8867], pennsylvania: [40.2732, -76.8867], ri: [41.824, -71.4128], "rhode island": [41.824, -71.4128],
    sc: [34.0007, -81.0348], "south carolina": [34.0007, -81.0348], sd: [44.3668, -100.3538], "south dakota": [44.3668, -100.3538],
    tn: [36.1627, -86.7816], tennessee: [36.1627, -86.7816], tx: [31.9686, -99.9018], texas: [31.9686, -99.9018],
    ut: [40.7608, -111.891], utah: [40.7608, -111.891], vt: [44.2601, -72.5754], vermont: [44.2601, -72.5754],
    va: [37.5407, -77.436], virginia: [37.5407, -77.436], wa: [47.6062, -122.3321], washington: [47.6062, -122.3321],
    wv: [38.3498, -81.6326], "west virginia": [38.3498, -81.6326], wi: [43.0731, -89.4012], wisconsin: [43.0731, -89.4012],
    wy: [41.14, -104.8202], wyoming: [41.14, -104.8202],
    // Ireland / Europe / Global Healthcare & Major Cities
    ireland: [53.3498, -6.2603], dublin: [53.3498, -6.2603], cork: [51.8985, -8.4756],
    galway: [53.2707, -9.0568], limerick: [52.6638, -8.6267], waterford: [52.2593, -7.1101],
    london: [51.5074, -0.1278], "san francisco": [37.7749, -122.4194], chicago: [41.8781, -87.6298],
    dubai: [25.2048, 55.2708], tokyo: [35.6762, 139.6503], sydney: [-33.8688, 151.2093],
    toronto: [43.6532, -79.3832], berlin: [52.52, 13.405], paris: [48.8566, 2.3522],
    kl: [3.139, 101.6869], "kuala lumpur": [3.139, 101.6869], klang: [3.0449, 101.4456],
    subang: [3.0567, 101.5851], puchong: [3.0327, 101.6188], cheras: [3.1068, 101.7259],
    "us-east-1": [38.9, -77.4], "us-west-2": [45.8, -119.7], "eu-west-1": [53.35, -6.26],
    "ap-south-1": [19.076, 72.8777], "ap-southeast-1": [1.3521, 103.8198],
  };

  function findGeoCoord(name) {
    const low = String(name || "").toLowerCase().trim();
    if (GEO_COORDS[low]) return GEO_COORDS[low];
    for (const [k, coords] of Object.entries(GEO_COORDS)) {
      if (k.length >= 4 && low.includes(k)) return coords;
    }
    return null;
  }

  function renderGeoSection(geoCol, filteredRaw, amtCol, sym) {
    if (state.leafletMap) {
      state.leafletMap.remove();
      state.leafletMap = null;
    }
    if (!geoCol || !filteredRaw.length) {
      els.geoCard.style.display = "none";
      return;
    }
    els.geoCard.style.display = "block";
    const geoMetric = (els.geoMetricSel && els.geoMetricSel.value) || "sum";
    const geoTop = Number((els.geoTopSel && els.geoTopSel.value) || 50);
    const gMap = new Map();
    filteredRaw.forEach((r) => {
      const key = String(r[geoCol] || "Unknown").trim();
      const inc = geoMetric === "count" ? 1 : (toNumeric(r[amtCol]) || 1);
      gMap.set(key, (gMap.get(key) || 0) + inc);
    });
    const gSorted = Array.from(gMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, geoTop);
    const mappedPoints = gSorted
      .map(([name, val]) => ({ name, val, coord: findGeoCoord(name) }))
      .filter((p) => p.coord !== null);

    if (mappedPoints.length >= 1 && typeof L !== "undefined" && els.geoMapContainer) {
      els.geoChartBox.style.display = "none";
      els.geoMapContainer.style.display = "block";
      els.geoTitle.textContent = `${prettyLabel(geoCol)} Interactive Map (${prettyLabel(amtCol)})`;

      const map = L.map(els.geoMapContainer, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      }).addTo(map);

      const maxVal = Math.max(...mappedPoints.map((p) => p.val), 1);
      const bounds = [];
      mappedPoints.forEach((p) => {
        const radius = 8 + Math.round((p.val / maxVal) * 20);
        L.circleMarker(p.coord, {
          radius,
          color: "#a03f20",
          fillColor: "#c4532e",
          fillOpacity: 0.65,
          weight: 2,
        })
          .bindTooltip(`<b>${esc(p.name)}</b><br/>${sym}${Math.round(p.val).toLocaleString("en-US")}`, {
            direction: "top",
          })
          .addTo(map);
        bounds.push(p.coord);
      });

      if (bounds.length === 1) map.setView(bounds[0], 5);
      else map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6 });

      setTimeout(() => map.invalidateSize(), 120);
      state.leafletMap = map;
      return;
    }

    els.geoMapContainer.style.display = "none";
    els.geoChartBox.style.display = "block";
    els.geoTitle.textContent = `${prettyLabel(geoCol)} Performance (${prettyLabel(amtCol)})`;
    state.geoChart = new Chart(els.geoCanvas, {
      type: "bar",
      data: {
        labels: gSorted.slice(0, 10).map(([k]) => k),
        datasets: [{ data: gSorted.slice(0, 10).map(([, v]) => Math.round(v)), backgroundColor: "#5b7c99", borderRadius: 5 }],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
          y: { ticks: { color: "#5c564a" }, grid: { display: false } },
        },
      },
    });
  }

  function renderCharts(result) {
    const sym = result.currency || "$";
    const filteredRaw = applyDynamicFilters(getRawDataset());
    const amtCol = state.rawCustomRows
      ? els.mapAmount.value
      : result.mode === "finance"
      ? "total_amount"
      : result.mode === "consumer"
      ? "total_spend"
      : "cost_usd";
    const entCol = state.rawCustomRows
      ? els.mapEntity.value
      : result.mode === "finance"
      ? "vendor"
      : result.mode === "consumer"
      ? "item"
      : "service";

    els.trendTitle.textContent = `${prettyLabel(amtCol)} Trend Over Time (${sym})`;
    els.breakdownTitle.textContent =
      result.mode === "consumer"
        ? `Spend by Day of Week (${sym})`
        : `Top ${prettyLabel(entCol)} Exceptions & Variance (${sym})`;

    if (state.trendChart) state.trendChart.destroy();
    if (state.breakdownChart) state.breakdownChart.destroy();
    if (state.donutChart) state.donutChart.destroy();
    if (state.scatterChart) state.scatterChart.destroy();
    if (state.geoChart) state.geoChart.destroy();
    if (state.funnelGeoChart) state.funnelGeoChart.destroy();
    if (state.churnChart) state.churnChart.destroy();
    if (state.conversionFunnelChart) state.conversionFunnelChart.destroy();
    if (state.varianceChart) state.varianceChart.destroy();
    if (state.dayChart) state.dayChart.destroy();
    if (state.paretoChart) state.paretoChart.destroy();

    // Build Dynamic Time Intelligence Curve: Auto (Day / Month / Quarter / Year) or manual D/M/Q/Y
    const dateColKeyTrend = state.rawCustomRows
      ? els.mapDate.value
      : result.mode === "consumer"
      ? "timestamp"
      : "date";
    const parsedTrend = [];
    const monthSet = new Set();
    const yearSet = new Set();
    // Filter absurd/corrupted dates (<1990 or >currentYear+5) so a single typo never stretches the axis
    const maxValidYear = new Date().getFullYear() + 5;
    let skippedBadDates = 0;
    filteredRaw.forEach((r) => {
      const d = parseSmartDate(r[dateColKeyTrend]);
      if (d) {
        const y = d.getFullYear();
        if (y < 1990 || y > maxValidYear) {
          skippedBadDates++;
          return;
        }
        const mNum = d.getMonth() + 1;
        const m = String(mNum).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        const qNum = Math.ceil(mNum / 3);
        const ym = `${y}-${m}`;
        monthSet.add(ym);
        yearSet.add(String(y));
        parsedTrend.push({
          y: String(y),
          yq: `${y}-Q${qNum}`,
          qLabel: `Q${qNum} '${String(y).slice(-2)}`,
          ym,
          ymd: `${ym}-${day}`,
          val: toNumeric(r[amtCol]) || 0,
        });
      }
    });

    let gran = state.trendGranularity || "auto";
    if (gran === "auto") {
      if (monthSet.size > 48 || yearSet.size >= 5) gran = "year";
      else if (monthSet.size > 24) gran = "quarter";
      else if (monthSet.size >= 3) gran = "month";
      else gran = "day";
    }

    let labels = [];
    let values = [];
    let pointColors = [];
    let pointRadii = [];
    let gapFilledCount = 0;
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    if (gran === "day" || !parsedTrend.length) {
      const rawMap = new Map(result.timeSeries.map((p) => [p.date, p]));
      const validDates = result.timeSeries
        .map((p) => p.date)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      // Continuous Daily Calendar Spine (fills missing days with 0; capped at 730 days to avoid absurd axis)
      let series = result.timeSeries;
      if (validDates.length >= 2) {
        const start = new Date(`${validDates[0]}T00:00:00`);
        const end = new Date(`${validDates[validDates.length - 1]}T00:00:00`);
        const spanDays = Math.round((end - start) / 86400000);
        if (spanDays > 0 && spanDays <= 730) {
          series = [];
          const cur = new Date(start);
          while (cur <= end) {
            const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
            if (rawMap.has(key)) {
              series.push(rawMap.get(key));
            } else {
              series.push({ date: key, value: 0, hasAnomaly: false });
              gapFilledCount++;
            }
            cur.setDate(cur.getDate() + 1);
          }
        }
      }
      labels = series.map((p) => p.date);
      values = series.map((p) => p.value);
      pointColors = series.map((p) => (p.hasAnomaly ? "#a03f20" : p.value === 0 ? "#8a8275" : "#2f5d50"));
      pointRadii = series.map((p) => (p.hasAnomaly ? 6 : 3));
      els.trendTitle.textContent = `Daily ${prettyLabel(amtCol)} Trend (${sym})`;
    } else {
      const bucketMap = new Map();
      const bucketCount = new Map();
      const labelMap = new Map();
      parsedTrend.forEach((p) => {
        const key = gran === "year" ? p.y : gran === "quarter" ? p.yq : p.ym;
        bucketMap.set(key, (bucketMap.get(key) || 0) + p.val);
        bucketCount.set(key, (bucketCount.get(key) || 0) + 1);
        if (!labelMap.has(key)) {
          if (gran === "year") labelMap.set(key, p.y);
          else if (gran === "quarter") labelMap.set(key, p.qLabel);
          else {
            const [yy, mm] = p.ym.split("-");
            labelMap.set(key, `${monthNames[Number(mm) - 1] || mm} '${yy.slice(-2)}`);
          }
        }
      });
      // Continuous Month / Quarter / Year Spine (zero-fill missing periods so charts never mislead)
      const rawKeys = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
      if (rawKeys.length >= 2) {
        if (gran === "month") {
          const [sy, sm] = rawKeys[0].split("-").map(Number);
          const [ey, em] = rawKeys[rawKeys.length - 1].split("-").map(Number);
          const totalMonths = (ey - sy) * 12 + (em - sm);
          if (totalMonths > 0 && totalMonths <= 120) {
            let cy = sy; let cm = sm;
            while (cy < ey || (cy === ey && cm <= em)) {
              const k = `${cy}-${String(cm).padStart(2, "0")}`;
              if (!bucketMap.has(k)) {
                bucketMap.set(k, 0);
                bucketCount.set(k, 1);
                labelMap.set(k, `${monthNames[cm - 1]} '${String(cy).slice(-2)}`);
                gapFilledCount++;
              }
              cm++; if (cm > 12) { cm = 1; cy++; }
            }
          }
        } else if (gran === "quarter") {
          const parseQ = (s) => { const [y, q] = s.split("-Q"); return [Number(y), Number(q)]; };
          const [sy, sq] = parseQ(rawKeys[0]);
          const [ey, eq] = parseQ(rawKeys[rawKeys.length - 1]);
          const totalQ = (ey - sy) * 4 + (eq - sq);
          if (totalQ > 0 && totalQ <= 40) {
            let cy = sy; let cq = sq;
            while (cy < ey || (cy === ey && cq <= eq)) {
              const k = `${cy}-Q${cq}`;
              if (!bucketMap.has(k)) {
                bucketMap.set(k, 0);
                bucketCount.set(k, 1);
                labelMap.set(k, `Q${cq} '${String(cy).slice(-2)}`);
                gapFilledCount++;
              }
              cq++; if (cq > 4) { cq = 1; cy++; }
            }
          }
        } else if (gran === "year") {
          const sy = Number(rawKeys[0]);
          const ey = Number(rawKeys[rawKeys.length - 1]);
          if (ey > sy && ey - sy <= 30) {
            for (let y = sy; y <= ey; y++) {
              const k = String(y);
              if (!bucketMap.has(k)) {
                bucketMap.set(k, 0);
                bucketCount.set(k, 1);
                labelMap.set(k, k);
                gapFilledCount++;
              }
            }
          }
        }
      }
      const trendAgg = (els.trendAggSel && els.trendAggSel.value) || "sum";
      const sorted = Array.from(bucketMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      labels = sorted.map(([k]) => labelMap.get(k));
      values = sorted.map(([k, v]) => {
        const val = trendAgg === "avg" ? v / (bucketCount.get(k) || 1) : v;
        return Math.round(val * 100) / 100;
      });
      const avgBucket = values.reduce((s, v) => s + v, 0) / (values.length || 1);
      pointColors = values.map((v) => (v > avgBucket * 1.25 ? "#a03f20" : v === 0 ? "#8a8275" : "#2f5d50"));
      pointRadii = values.map((v) => (v > avgBucket * 1.25 ? 6 : 4));
      const granTitle = gran === "year" ? "Yearly" : gran === "quarter" ? "Quarterly" : "Monthly";
      const aggLabel = trendAgg === "avg" ? "Avg " : "";
      els.trendTitle.textContent = `${granTitle} ${aggLabel}${prettyLabel(amtCol)} Trend (${sym})`;
    }
    if (els.trendSub) {
      const notes = ["● Red Dot = Spike / Flagged Period"];
      if (gapFilledCount > 0) notes.push(`Continuous Spine (+${gapFilledCount} zero-gap)`);
      if (skippedBadDates > 0) notes.push(`${skippedBadDates} outlier date(s) hidden`);
      els.trendSub.textContent = notes.join(" · ");
    }

    state.trendChart = new Chart(els.trendCanvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: prettyLabel(amtCol),
            data: values,
            borderColor: "#26231c",
            backgroundColor: "rgba(47, 93, 80, 0.10)",
            borderWidth: 2.5,
            tension: 0.38,
            fill: true,
            pointBackgroundColor: pointColors,
            pointBorderColor: "#fbf9f4",
            pointBorderWidth: 1.5,
            pointRadius: pointRadii,
            pointHoverRadius: 7,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { maxTicksLimit: 12, color: "#5c564a" }, grid: { display: false } },
          y: {
            beginAtZero: true,
            ticks: {
              color: "#5c564a",
              callback: (v) => `${sym}${Number(v).toLocaleString("en-US")}`,
            },
            grid: { color: "rgba(38,35,28,0.08)" },
          },
        },
      },
    });

    const isHorizontal = result.mode !== "consumer";
    const bdTop = Number((els.bdTopSel && els.bdTopSel.value) || 8);
    const bdSort = (els.bdSortSel && els.bdSortSel.value) || "desc";
    let bdItems = [...(result.breakdown || [])];
    let usingFallbackVolume = false;
    if (!bdItems.length && filteredRaw.length) {
      // Never render an empty 0..1.0 bar chart when a dataset has 0 rule exceptions
      usingFallbackVolume = true;
      const volMap = new Map();
      filteredRaw.forEach((r) => {
        const key = String(r[entCol] || "Unknown").trim() || "Unknown";
        volMap.set(key, (volMap.get(key) || 0) + (toNumeric(r[amtCol]) || 0));
      });
      bdItems = Array.from(volMap.entries()).map(([label, value]) => ({
        label,
        value: Math.round(value * 100) / 100,
      }));
      els.breakdownTitle.textContent = `Top ${prettyLabel(entCol)} by ${prettyLabel(amtCol)} (${sym} · 0 Exceptions)`;
    }
    if (result.mode !== "consumer" || usingFallbackVolume) {
      bdItems.sort((a, b) => (bdSort === "asc" ? a.value - b.value : b.value - a.value));
      bdItems = bdItems.slice(0, bdTop);
    } else if (bdSort === "asc") {
      bdItems.sort((a, b) => a.value - b.value);
    }
    const bdLabels = bdItems.map((b) => b.label);
    const bdValues = bdItems.map((b) => b.value);

    state.breakdownChart = new Chart(els.breakdownCanvas, {
      type: "bar",
      data: {
        labels: bdLabels,
        datasets: [
          {
            label: usingFallbackVolume ? `Total ${prettyLabel(amtCol)} (${sym})` : result.breakdownTitle,
            data: bdValues,
            backgroundColor: isHorizontal && !usingFallbackVolume ? "#c4532e" : "#2f5d50",
            borderRadius: 5,
          },
        ],
      },
      options: {
        indexAxis: isHorizontal ? "y" : "x",
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              color: "#5c564a",
              ...(isHorizontal ? { callback: (v) => `${sym}${Number(v).toLocaleString("en-US")}` } : {}),
            },
            grid: { color: "rgba(38,35,28,0.08)" },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: "#5c564a",
              ...(!isHorizontal ? { callback: (v) => `${sym}${Number(v).toLocaleString("en-US")}` } : {}),
            },
            grid: { display: false },
          },
        },
      },
    });

    // 3. Donut Share Chart (Category / Entity Share — with dynamic Group By & Top N, excluding ID/high-cardinality cols)
    const palette = ["#a03f20", "#2f5d50", "#c97a3e", "#5b7c99", "#7b6d8d", "#4a4439", "#b88b4a", "#3d6b5e", "#9e5a47", "#6f6356"];
    const rawKeysAll = filteredRaw[0] ? Object.keys(filteredRaw[0]).filter((k) => k !== "_source_file") : [];
    const cardSample = filteredRaw.slice(0, 200);
    const dimCandidates = rawKeysAll.filter((k) => {
      if (isIdColumnName(k)) return false;
      const sampleVals = cardSample.map((r) => r[k]).filter((v) => v !== null && v !== undefined && v !== "");
      if (!sampleVals.length) return false;
      if (isDateLike(sampleVals[0]) || toNumeric(sampleVals[0]) !== null) return false;
      const uniq = new Set(sampleVals.map((v) => String(v).trim())).size;
      if (sampleVals.length >= 20 && uniq / sampleVals.length > 0.75) return false;
      return true;
    });
    const preferredDonut =
      dimCandidates.find((k) => /^(category|product_category|department|tier|grade|purpose|sub_grade|branch|branchname|channel|region|segment)$/i.test(k)) ||
      (dimCandidates.includes(entCol) ? entCol : dimCandidates[0] || entCol);
    const defaultCatCol = preferredDonut;
    if (els.donutColSel && dimCandidates.length) {
      const prevDonut = els.donutColSel.value;
      const validPrev = dimCandidates.includes(prevDonut) ? prevDonut : defaultCatCol;
      els.donutColSel.innerHTML = dimCandidates
        .slice(0, 10)
        .map((c) => `<option value="${esc(c)}"${c === validPrev ? " selected" : ""}>${esc(prettyLabel(c))}</option>`)
        .join("");
    }
    const catCol = (els.donutColSel && els.donutColSel.value) || defaultCatCol;
    const donutTop = Number((els.donutTopSel && els.donutTopSel.value) || 7);

    const catMap = new Map();
    filteredRaw.forEach((r) => {
      const k = String(r[catCol] || "Other").trim();
      catMap.set(k, (catMap.get(k) || 0) + (toNumeric(r[amtCol]) || 1));
    });
    const catSorted = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, donutTop);

    els.donutTitle.textContent = `${prettyLabel(catCol)} Share (% of ${prettyLabel(amtCol)})`;
    state.donutChart = new Chart(els.donutCanvas, {
      type: "doughnut",
      data: {
        labels: catSorted.map(([k]) => k),
        datasets: [
          {
            data: catSorted.map(([, v]) => Math.round(v)),
            backgroundColor: palette,
            borderColor: "#fbf9f4",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "60%",
        plugins: {
          legend: {
            position: "right",
            labels: { color: "#26231c", boxWidth: 12, font: { size: 11 } },
          },
        },
      },
    });

    // 4. Outlier & Anomaly Scatter Chart
    const scatterMode = (els.scatterModeSel && els.scatterModeSel.value) || "all";
    const scatterLimit = Number((els.scatterLimitSel && els.scatterLimitSel.value) || 400);
    const normalPts = [];
    const alertPts = [];
    const flaggedRows = result.flagged || [];
    const flaggedSet = new Set();
    const flaggedByEntAmt = new Set();
    const toScatterIso = (val) => {
      const s = String(val || "").trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      return "";
    };
    flaggedRows.forEach((f) => {
      const mMatch = String(f.metricDisplay || "").match(/[-+]?\d[\d,]*(?:\.\d+)?/);
      const mAmt = mMatch ? Number(mMatch[0].replace(/,/g, "")) : NaN;
      const rawEnt = String(f.entity || "").trim().toLowerCase();
      const entParts = rawEnt.split("·").map((s) => s.trim()).filter(Boolean);
      if (rawEnt && !entParts.includes(rawEnt)) entParts.push(rawEnt);
      const fIso = toScatterIso(f.date);
      entParts.forEach((ep) => {
        if (fIso) flaggedSet.add(`${fIso}|${ep}`);
        if (Number.isFinite(mAmt)) flaggedByEntAmt.add(`${ep}|${Math.round(mAmt)}`);
      });
    });
    const dateKeyForScatter = state.rawCustomRows ? els.mapDate.value : result.mode === "consumer" ? "timestamp" : "date";
    filteredRaw.slice(0, scatterLimit).forEach((r, idx) => {
      const y = toNumeric(r[amtCol]) || 0;
      const dStr = dateKeyForScatter ? toScatterIso(r[dateKeyForScatter]) : "";
      const ent = String(
        r[
          state.rawCustomRows
            ? els.mapEntity.value
            : result.mode === "finance"
            ? "vendor"
            : result.mode === "consumer"
            ? "item"
            : "service"
        ] || "Unknown"
      ).trim().toLowerCase();
      const isFlagged = (dStr && flaggedSet.has(`${dStr}|${ent}`)) || flaggedByEntAmt.has(`${ent}|${Math.round(y)}`);
      if (isFlagged) {
        if (scatterMode !== "normal") alertPts.push({ x: idx + 1, y });
      } else {
        if (scatterMode !== "flagged") normalPts.push({ x: idx + 1, y });
      }
    });

    els.scatterTitle.textContent = `${prettyLabel(amtCol || "Amount")} Distribution & Outliers (${sym})`;
    state.scatterChart = new Chart(els.scatterCanvas, {
      type: "scatter",
      data: {
        datasets: [
          {
            label: "Normal",
            data: normalPts,
            backgroundColor: "rgba(47, 93, 80, 0.55)",
            pointRadius: 4,
          },
          {
            label: "Flagged",
            data: alertPts,
            backgroundColor: "#a03f20",
            pointRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: "#26231c", boxWidth: 10, font: { size: 11 } } },
        },
        scales: {
          x: { title: { display: true, text: "Row Sequence", color: "#5c564a" }, ticks: { color: "#5c564a" }, grid: { display: false } },
          y: {
            beginAtZero: true,
            ticks: {
              color: "#5c564a",
              callback: (v) => `${result.currency || "$"}${Number(v).toLocaleString("en-US")}`,
            },
            grid: { color: "rgba(38,35,28,0.08)" },
          },
        },
      },
    });

    // 5. Geo / Interactive Map or Segment Breakdown Chart (never hides #geoCard!)
    const rawSample = filteredRaw[0] || {};
    const rawKeys = Object.keys(rawSample).filter((k) => k !== "_source_file" && !isIdColumnName(k));
    const fallbackDim = rawKeys.find(
      (k) => !isDateLike(rawSample[k]) && toNumeric(rawSample[k]) === null
    );
    const geoCol =
      rawKeys.find((k) => /(region|country|city|state|location|branch|county|area|zone|territory|site|hospital)/i.test(k)) ||
      rawKeys.find((k) => /(channel|device|app|category|tier|department|speciality|specialty|type|group)/i.test(k)) ||
      fallbackDim;

    renderGeoSection(geoCol, filteredRaw, amtCol, sym);

    // 6. Stage Funnel / Severity Breakdown Chart
    const funnelCol = rawKeys.find((k) => /(event|stage|funnel|step)/i.test(k));
    const funnelView = (els.funnelViewSel && els.funnelViewSel.value) || "count";
    const totalDenom = filteredRaw.length || 1;
    els.funnelGeoCard.style.display = "block";
    if (funnelCol && filteredRaw.length) {
      const fMap = new Map();
      filteredRaw.forEach((r) => {
        const key = String(r[funnelCol] || "Unknown").trim();
        fMap.set(key, (fMap.get(key) || 0) + 1);
      });
      const fSorted = Array.from(fMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const fData = fSorted.map(([, v]) =>
        funnelView === "pct" ? Math.round((v / totalDenom) * 1000) / 10 : v
      );
      els.funnelGeoTitle.textContent = `${prettyLabel(funnelCol)} Conversion Funnel (${funnelView === "pct" ? "%" : "Count"})`;
      state.funnelGeoChart = new Chart(els.funnelGeoCanvas, {
        type: "bar",
        data: {
          labels: fSorted.map(([k]) => k),
          datasets: [{ data: fData, backgroundColor: "#2f5d50", borderRadius: 5 }],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
            y: { ticks: { color: "#5c564a" }, grid: { display: false } },
          },
        },
      });
    } else {
      const highCnt = Math.min(totalDenom, (result.flagged || []).filter((f) => f.severity === "HIGH").length);
      const uniqueFlagged = Math.min(totalDenom, (result.flagged || []).length);
      const rawVals = [filteredRaw.length, uniqueFlagged, highCnt];
      const fData = rawVals.map((v) =>
        funnelView === "pct" ? Math.round((v / totalDenom) * 1000) / 10 : v
      );
      els.funnelGeoTitle.textContent = `Audit Pipeline Summary (${funnelView === "pct" ? "% of Total" : "Count"})`;
      state.funnelGeoChart = new Chart(els.funnelGeoCanvas, {
        type: "bar",
        data: {
          labels: ["Total Records", "Flagged Signals", "HIGH Priority Signals"],
          datasets: [
            {
              data: fData,
              backgroundColor: ["#26231c", "#c97a3e", "#a03f20"],
              borderRadius: 5,
            },
          ],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
            y: { ticks: { color: "#5c564a" }, grid: { display: false } },
          },
        },
      });
    }

    // 7 & 8. Bonus Charts (Day-of-Week Activity + Top Entities by Value)
    const dateColKey = state.rawCustomRows
      ? els.mapDate.value
      : result.mode === "consumer"
      ? "timestamp"
      : "date";
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dayMetric = (els.dayMetricSel && els.dayMetricSel.value) || "count";
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    filteredRaw.forEach((r) => {
      const d = parseSmartDate(r[dateColKey]);
      if (d) {
        dayCounts[d.getDay()] += dayMetric === "sum" ? (toNumeric(r[amtCol]) || 0) : 1;
      }
    });
    if (dayCounts.every((v) => v === 0) && filteredRaw.length) {
      const fallbackDateKey = Object.keys(filteredRaw[0]).find(
        (k) => k !== dateColKey && k !== "_source_file" && isDateLike(filteredRaw[0][k])
      );
      if (fallbackDateKey) {
        filteredRaw.forEach((r) => {
          const d = parseSmartDate(r[fallbackDateKey]);
          if (d) {
            dayCounts[d.getDay()] += dayMetric === "sum" ? (toNumeric(r[amtCol]) || 0) : 1;
          }
        });
      }
    }
    els.dayTitle.textContent =
      dayMetric === "sum"
        ? `Weekly ${prettyLabel(amtCol)} by Day (${sym})`
        : "Weekly Activity Pattern (Records by Day)";
    state.dayChart = new Chart(els.dayCanvas, {
      type: "bar",
      data: {
        labels: dayNames,
        datasets: [{ data: dayCounts.map((v) => Math.round(v)), backgroundColor: "#7b6d8d", borderRadius: 5 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#5c564a" }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: "#5c564a", precision: 0 }, grid: { color: "rgba(38,35,28,0.08)" } },
        },
      },
    });

    const entColKey = state.rawCustomRows
      ? els.mapEntity.value
      : result.mode === "finance"
      ? "vendor"
      : result.mode === "consumer"
      ? "item"
      : "service";
    const paretoTop = Number((els.paretoTopSel && els.paretoTopSel.value) || 8);
    const paretoSort = (els.paretoSortSel && els.paretoSortSel.value) || "desc";
    const pMap = new Map();
    filteredRaw.forEach((r) => {
      const k = String(r[entColKey] || "Unknown").trim();
      pMap.set(k, (pMap.get(k) || 0) + (toNumeric(r[amtCol]) || 1));
    });
    const totalAllEnt = Array.from(pMap.values()).reduce((a, b) => a + b, 0) || 1;
    const pSorted = Array.from(pMap.entries())
      .sort((a, b) => (paretoSort === "asc" ? a[1] - b[1] : b[1] - a[1]))
      .slice(0, paretoTop);
    let cumSum = 0;
    const pCumPct = pSorted.map(([, v]) => {
      cumSum += v;
      return Math.round((cumSum / totalAllEnt) * 1000) / 10;
    });
    els.paretoTitle.textContent = `Pareto 80/20: ${prettyLabel(entColKey)} by ${prettyLabel(amtCol)} (${sym})`;
    state.paretoChart = new Chart(els.paretoCanvas, {
      type: "bar",
      data: {
        labels: pSorted.map(([k]) => k),
        datasets: [
          {
            type: "bar",
            label: prettyLabel(amtCol),
            data: pSorted.map(([, v]) => Math.round(v)),
            backgroundColor: "#b88b4a",
            borderRadius: 5,
            yAxisID: "y",
          },
          {
            type: "line",
            label: "Cumulative %",
            data: pCumPct,
            borderColor: "#a03f20",
            backgroundColor: "#a03f20",
            borderWidth: 2,
            pointRadius: 3.5,
            tension: 0.25,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, position: "top", labels: { boxWidth: 10, font: { size: 11 } } } },
        scales: {
          x: { ticks: { color: "#5c564a" }, grid: { display: false } },
          y: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
          y1: {
            position: "right",
            min: 0,
            max: 100,
            ticks: { color: "#a03f20", callback: (v) => `${v}%` },
            grid: { display: false },
          },
        },
      },
    });

    renderSmartDomainCards(rawKeys, filteredRaw, entColKey, amtCol, sym);
  }

  function renderSmartDomainCards(rawKeys, filteredRaw, entColKey, amtCol, sym) {
    if (!els.smartAnalyticsRow) return;
    let visibleCount = 0;

    // A. Smart Churn & Retention Risk Card (Auto-Show if churn/attrition column exists)
    const churnCol = rawKeys.find((k) => /^(churn|churned|exited|attrited|attrition|cancelled|canceled|is_churn|retained)$/i.test(k)) ||
      rawKeys.find((k) => /(churn|attrit|exited)/i.test(k));
    if (churnCol && filteredRaw.length && els.churnCard) {
      const groupCol =
        rawKeys.find((k) => /(contract|tenure|plan|tier|segment|subscription|department)/i.test(k)) || entColKey;
      const isRetainedCol = /retained/i.test(churnCol);
      const isChurnedVal = (val) => {
        if (typeof val === "number") return isRetainedCol ? val === 0 : val === 1;
        const s = String(val ?? "").trim().toLowerCase();
        const pos = /^(1|yes|true|y|churned|exited|cancelled|canceled|left|attrited)$/i.test(s);
        return isRetainedCol ? !pos : pos;
      };
      const cMap = new Map();
      let totalChurned = 0;
      let riskValue = 0;
      filteredRaw.forEach((r) => {
        const gKey = String(r[groupCol] || "Other").trim();
        const cur = cMap.get(gKey) || { total: 0, churned: 0 };
        cur.total += 1;
        if (isChurnedVal(r[churnCol])) {
          cur.churned += 1;
          totalChurned += 1;
          riskValue += toNumeric(r[amtCol]) || 0;
        }
        cMap.set(gKey, cur);
      });
      const cSorted = Array.from(cMap.entries())
        .map(([k, v]) => [k, v.total ? Math.round((v.churned / v.total) * 1000) / 10 : 0, v.churned])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      const overallRate = Math.round((totalChurned / filteredRaw.length) * 1000) / 10;
      els.churnCard.style.display = "block";
      visibleCount += 1;
      els.churnTitle.textContent = `Churn Risk by ${prettyLabel(groupCol)} (${overallRate}% Overall)`;
      els.churnSub.textContent = `${totalChurned.toLocaleString("en-US")} churned · ${sym}${Math.round(riskValue).toLocaleString("en-US")} value at risk`;
      state.churnChart = new Chart(els.churnCanvas, {
        type: "bar",
        data: {
          labels: cSorted.map(([k]) => k),
          datasets: [{
            label: "Churn Rate %",
            data: cSorted.map(([, pct]) => pct),
            backgroundColor: cSorted.map(([, pct]) => (pct >= 25 ? "#a03f20" : "#c97a3e")),
            borderRadius: 5,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#5c564a" }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: "#5c564a", callback: (v) => `${v}%` }, grid: { color: "rgba(38,35,28,0.08)" } },
          },
        },
      });
    } else if (els.churnCard) {
      els.churnCard.style.display = "none";
    }

    // B. Smart Step-by-Step Conversion Funnel Card (Auto-Show if stage/funnel column exists)
    const stageCol = rawKeys.find((k) => /(stage|funnel|lead_status|pipeline|step|conversion_stage)/i.test(k));
    if (stageCol && filteredRaw.length && els.conversionFunnelCard) {
      const sMap = new Map();
      filteredRaw.forEach((r) => {
        const st = String(r[stageCol] || "Unknown").trim();
        sMap.set(st, (sMap.get(st) || 0) + 1);
      });
      const sSorted = Array.from(sMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);
      const topCnt = sSorted[0]?.[1] || 1;
      const lastCnt = sSorted[sSorted.length - 1]?.[1] || 0;
      const overallConv = Math.round((lastCnt / topCnt) * 1000) / 10;
      const labelsWithDrop = sSorted.map(([k, v], i) => {
        if (i === 0) return `${k} (100%)`;
        const prev = sSorted[i - 1][1] || 1;
        const drop = Math.round(((prev - v) / prev) * 100);
        return `${k} (-${drop}% drop)`;
      });
      els.conversionFunnelCard.style.display = "block";
      visibleCount += 1;
      els.conversionFunnelTitle.textContent = `${prettyLabel(stageCol)} Conversion Funnel (${overallConv}% End-to-End)`;
      els.conversionFunnelSub.textContent = `${sSorted.length} stages · ${topCnt.toLocaleString("en-US")} top → ${lastCnt.toLocaleString("en-US")} final`;
      state.conversionFunnelChart = new Chart(els.conversionFunnelCanvas, {
        type: "bar",
        data: {
          labels: labelsWithDrop,
          datasets: [{
            label: "Records",
            data: sSorted.map(([, v]) => v),
            backgroundColor: sSorted.map((_, i) => (i === sSorted.length - 1 ? "#2f5d50" : "#5c6f68")),
            borderRadius: 5,
          }],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
            y: { ticks: { color: "#5c564a" }, grid: { display: false } },
          },
        },
      });
    } else if (els.conversionFunnelCard) {
      els.conversionFunnelCard.style.display = "none";
    }

    // C. Smart Target vs Actual Variance Bridge Card (Auto-Show if budget/target amount column exists — exclude ratio/margin/pct!)
    const targetCol = rawKeys.find(
      (k) => k !== amtCol && /(budget|target|planned|forecast|quota|expected)/i.test(k) &&
        !/(margin|pct|percent|ratio|rate|weight|flag|score|index|is_)/i.test(k) &&
        filteredRaw.some((r) => toNumeric(r[k]) !== null)
    );
    if (targetCol && amtCol && filteredRaw.length && els.varianceCard) {
      const vMap = new Map();
      let totalAct = 0;
      let totalTgt = 0;
      filteredRaw.forEach((r) => {
        const k = String(r[entColKey] || "Other").trim();
        const act = toNumeric(r[amtCol]) || 0;
        const tgt = toNumeric(r[targetCol]) || 0;
        totalAct += act;
        totalTgt += tgt;
        vMap.set(k, (vMap.get(k) || 0) + (act - tgt));
      });
      const vSorted = Array.from(vMap.entries())
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 8);
      const netVar = Math.round(totalAct - totalTgt);
      els.varianceCard.style.display = "block";
      visibleCount += 1;
      els.varianceTitle.textContent = `${prettyLabel(amtCol)} vs ${prettyLabel(targetCol)} Variance (${sym})`;
      els.varianceSub.textContent = `Net Variance: ${netVar >= 0 ? "+" : ""}${sym}${netVar.toLocaleString("en-US")}`;
      state.varianceChart = new Chart(els.varianceCanvas, {
        type: "bar",
        data: {
          labels: vSorted.map(([k]) => k),
          datasets: [{
            label: "Variance",
            data: vSorted.map(([, v]) => Math.round(v)),
            backgroundColor: vSorted.map(([, v]) => (v >= 0 ? "#2f5d50" : "#a03f20")),
            borderRadius: 5,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#5c564a" }, grid: { display: false } },
            y: { ticks: { color: "#5c564a" }, grid: { color: "rgba(38,35,28,0.08)" } },
          },
        },
      });
    } else if (els.varianceCard) {
      els.varianceCard.style.display = "none";
    }

    els.smartAnalyticsRow.style.display = visibleCount > 0 ? "grid" : "none";
    if (visibleCount > 0) {
      requestAnimationFrame(() => {
        if (state.churnChart) state.churnChart.resize();
        if (state.conversionFunnelChart) state.conversionFunnelChart.resize();
        if (state.varianceChart) state.varianceChart.resize();
      });
    }
  }

  function extractMetricValue(row) {
    const cleaned = String(row.metricDisplay || "").replace(/,/g, "");
    const m = cleaned.match(/-?\d+(\.\d+)?/);
    if (m) return Number(m[0]);
    return Number(row.savings) || 0;
  }

  function renderTable() {
    const q = state.searchQuery.trim().toLowerCase();

    if (state.tableMode === "raw") {
      const rawRows = applyDynamicFilters(getRawDataset());
      if (!rawRows.length) {
        els.tableHead.innerHTML = "<tr><th>No Data</th></tr>";
        els.tableBody.innerHTML = `<tr><td class="ls-mono" style="color:var(--ink-2);padding:18px 8px;">No records found.</td></tr>`;
        els.tableCountTag.textContent = "0 rows";
        els.showMoreBtn.style.display = "none";
        return;
      }

      const cols = Object.keys(rawRows[0]).filter((k) => k !== "_source_file").slice(0, 9);
      const amtCol = state.rawCustomRows
        ? els.mapAmount.value
        : state.mode === "finance"
        ? "total_amount"
        : state.mode === "consumer"
        ? "total_spend"
        : "cost_usd";

      const filteredRaw = rawRows.filter((row) => {
        if (!q) return true;
        return cols.some((c) => String(row[c] ?? "").toLowerCase().includes(q));
      });

      let displayRaw = filteredRaw;
      if (state.tableView === "top10") {
        displayRaw = [...filteredRaw]
          .sort((a, b) => (toNumeric(b[amtCol]) || 0) - (toNumeric(a[amtCol]) || 0))
          .slice(0, 10);
        els.showMoreBtn.style.display = "none";
        els.tableCountTag.textContent = `Top ${displayRaw.length} by ${prettyLabel(amtCol)} (out of ${filteredRaw.length})`;
      } else if (state.tableView === "bottom10") {
        displayRaw = [...filteredRaw]
          .sort((a, b) => (toNumeric(a[amtCol]) || 0) - (toNumeric(b[amtCol]) || 0))
          .slice(0, 10);
        els.showMoreBtn.style.display = "none";
        els.tableCountTag.textContent = `Bottom ${displayRaw.length} by ${prettyLabel(amtCol)} (out of ${filteredRaw.length})`;
      } else if (state.tableView === "random20") {
        if (!state.randomSeedRows) {
          const pool = [...filteredRaw];
          for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
          }
          state.randomSeedRows = pool.slice(0, 20);
        }
        displayRaw = state.randomSeedRows;
        els.showMoreBtn.style.display = "none";
        els.tableCountTag.textContent = `Random ${displayRaw.length} raw records (out of ${filteredRaw.length})`;
      } else {
        displayRaw = filteredRaw.slice(0, state.visibleLimit);
        els.showMoreBtn.style.display = state.visibleLimit < filteredRaw.length ? "inline-block" : "none";
        els.tableCountTag.textContent = `Showing ${displayRaw.length} of ${filteredRaw.length} raw records (CSV sequence)`;
      }

      els.tableHead.innerHTML = `<tr>${cols.map((c) => `<th>${esc(prettyLabel(c))}</th>`).join("")}</tr>`;
      els.tableBody.innerHTML = displayRaw
        .map(
          (row) =>
            `<tr>${cols
              .map((c) => `<td class="ls-mono">${esc(row[c] ?? "")}</td>`)
              .join("")}</tr>`
        )
        .join("");
      return;
    }

    els.tableHead.innerHTML = `
      <tr>
        <th>Date</th>
        <th>Entity / Service</th>
        <th>Metric / Amount</th>
        <th>Severity</th>
        <th>Insight / Variance Finding</th>
        <th>Impact &amp; Recommended Action</th>
      </tr>`;

    const flagged = (state.lastResult && state.lastResult.flagged) || [];

    const filtered = flagged.filter((row) => {
      if (state.severityFilter !== "ALL" && row.severity !== state.severityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.entity.toLowerCase().includes(q) ||
        row.reason.toLowerCase().includes(q) ||
        row.action.toLowerCase().includes(q) ||
        row.date.toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      els.tableBody.innerHTML = `<tr><td colspan="6" class="ls-mono" style="color:var(--ink-2);padding:18px 8px;">No matching leaks or anomalies found.</td></tr>`;
      els.tableCountTag.textContent = "0 rows";
      els.showMoreBtn.style.display = "none";
      return;
    }

    let displayRows = filtered;
    if (state.tableView === "top10") {
      displayRows = [...filtered]
        .sort((a, b) => extractMetricValue(b) - extractMetricValue(a))
        .slice(0, 10);
      els.showMoreBtn.style.display = "none";
      els.tableCountTag.textContent = `Top ${displayRows.length} highest-value rows (out of ${filtered.length})`;
    } else if (state.tableView === "bottom10") {
      displayRows = [...filtered]
        .sort((a, b) => extractMetricValue(a) - extractMetricValue(b))
        .slice(0, 10);
      els.showMoreBtn.style.display = "none";
      els.tableCountTag.textContent = `Bottom ${displayRows.length} lowest-value rows (out of ${filtered.length})`;
    } else if (state.tableView === "random20") {
      if (!state.randomSeedRows) {
        const pool = [...filtered];
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        state.randomSeedRows = pool.slice(0, 20);
      }
      displayRows = state.randomSeedRows;
      els.showMoreBtn.style.display = "none";
      els.tableCountTag.textContent = `Random ${displayRows.length} sample rows (out of ${filtered.length})`;
    } else {
      displayRows = filtered.slice(0, state.visibleLimit);
      const hasMore = state.visibleLimit < filtered.length;
      els.showMoreBtn.style.display = hasMore ? "inline-block" : "none";
      els.tableCountTag.textContent = `Showing ${displayRows.length} of ${filtered.length} rows (CSV sequence)`;
    }

    const sym = state.lastResult.currency || "$";
    els.tableBody.innerHTML = displayRows
      .map((row) => {
        const badgeClass =
          row.severity === "HIGH" ? "ls-badge-high" : "ls-badge-medium";
        const savText =
          row.savings > 0
            ? `${sym}${Math.round(row.savings).toLocaleString("en-US")} · `
            : "";
        return `
          <tr>
            <td class="ls-mono">${esc(row.date)}</td>
            <td><strong>${esc(row.entity)}</strong></td>
            <td class="ls-mono">${esc(row.metricDisplay)}</td>
            <td><span class="ls-badge ${badgeClass}">${esc(row.severity)}</span></td>
            <td>${esc(row.reason)}</td>
            <td><span class="ls-mono" style="color:var(--pine);">${esc(savText)}</span>${esc(row.action)}</td>
          </tr>`;
      })
      .join("");
  }

  function renderExecutiveBrief(result, rawFiltered) {
    const rows = rawFiltered || [];
    const rowCount = rows.length || 1;
    const sym = result.currency || "$";
    const amtCol = state.rawCustomRows
      ? els.mapAmount.value
      : result.mode === "finance"
      ? "total_amount"
      : result.mode === "consumer"
      ? "total_spend"
      : "cost_usd";
    const entCol = state.rawCustomRows
      ? els.mapEntity.value
      : result.mode === "finance"
      ? "vendor"
      : result.mode === "consumer"
      ? "item"
      : "service";
    const dateCol = state.rawCustomRows
      ? els.mapDate.value
      : result.mode === "consumer"
      ? "timestamp"
      : "date";

    let totalVal = 0;
    const entMap = new Map();
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const dayTotals = [0, 0, 0, 0, 0, 0, 0];

    rows.forEach((r) => {
      const v = toNumeric(r[amtCol]) || 0;
      totalVal += v;
      const ent = String(r[entCol] || "Unknown").trim();
      entMap.set(ent, (entMap.get(ent) || 0) + v);
      const d = parseSmartDate(r[dateCol]);
      if (d) dayTotals[d.getDay()] += v;
    });

    const sortedEnts = Array.from(entMap.entries()).sort((a, b) => b[1] - a[1]);
    const topEnt = sortedEnts[0];
    const topShare = topEnt && totalVal > 0 ? ((topEnt[1] / totalVal) * 100).toFixed(1) : "0";
    const bottomEnt = sortedEnts.length > 1 ? sortedEnts[sortedEnts.length - 1] : null;

    let peakDay = 0;
    let hasDateActivity = dayTotals.some((v) => v > 0);
    dayTotals.forEach((v, i) => {
      if (v > dayTotals[peakDay]) peakDay = i;
    });
    const peakDayPct = totalVal > 0 ? ((dayTotals[peakDay] / totalVal) * 100).toFixed(1) : "0";

    const ts = result.timeSeries || [];
    let trendDesc = "stable across the observed period";
    if (ts.length >= 2) {
      const mid = Math.floor(ts.length / 2);
      const h1 = ts.slice(0, mid).reduce((s, p) => s + p.value, 0);
      const h2 = ts.slice(mid).reduce((s, p) => s + p.value, 0);
      if (h1 > 0) {
        const pct = ((h2 - h1) / h1) * 100;
        trendDesc =
          pct >= 5
            ? `trending upward (+${pct.toFixed(1)}% in the second half)`
            : pct <= -5
            ? `declining (${pct.toFixed(1)}% vs prior half)`
            : `steady (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% variance)`;
      }
    }

    const flagged = result.flagged || [];
    const highCnt = flagged.filter((f) => f.severity === "HIGH").length;
    const medCnt = flagged.filter((f) => f.severity === "MEDIUM").length;
    const totalRiskVal = Number(String(result.kpis[1]?.value || "0").replace(/[^0-9.-]/g, "")) || 0;
    const riskPct = totalVal > 0 ? ((totalRiskVal / totalVal) * 100).toFixed(1) : "0";
    const topDriver = result.breakdown && result.breakdown[0] ? result.breakdown[0].label : topEnt ? topEnt[0] : "N/A";

    const fmtCompact = (n) => {
      if (n >= 1e9) return `${sym}${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
      if (n >= 1e6) return `${sym}${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
      if (n >= 1e3) return `${sym}${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
      return `${sym}${Math.round(n).toLocaleString("en-US")}`;
    };

    const sourceName = state.customFileName || `SignalLens (${result.mode})`;
    const peakClause = hasDateActivity ? `, while ${dayNames[peakDay]} is the peak activity day (${peakDayPct}%). Overall ${prettyLabel(amtCol)} is ${trendDesc}.` : `. (No timestamp column detected — day-of-week trend skipped.)`;
    const keyFindings = `Audited ${rows.length.toLocaleString("en-US")} records totaling ${fmtCompact(totalVal)} across ${sortedEnts.length} ${prettyLabel(entCol)} segments. "${topEnt ? topEnt[0] : "N/A"}" leads at ${topShare}% share (${fmtCompact(topEnt ? topEnt[1] : 0)})${peakClause}`;

    const riskSignals = flagged.length
      ? `Flagged ${flagged.length.toLocaleString("en-US")} exceptions (${highCnt} HIGH, ${medCnt} MEDIUM) representing ${fmtCompact(totalRiskVal)} (${riskPct}% of total volume). Primary variance driver: "${topDriver}".`
      : `Zero threshold anomalies or duplicate risks detected across ${rows.length.toLocaleString("en-US")} records — metrics remain within normal baseline variance.`;

    const concentrationNote =
      Number(topShare) >= 45
        ? `High concentration risk: "${topEnt ? topEnt[0] : ""}" accounts for ${topShare}% of total volume, creating single-segment dependency.`
        : sortedEnts.length > 1
        ? `Balanced distribution across ${sortedEnts.length} segments, with "${bottomEnt ? bottomEnt[0] : ""}" trailing at ${fmtCompact(bottomEnt ? bottomEnt[1] : 0)}.`
        : `Single-segment dataset audited; slice by secondary dimensions (region, tier, status) to isolate sub-group drivers.`;
    const conclusion = `${concentrationNote} ${Number(riskPct) >= 20 ? `With ${riskPct}% variance above baseline, tightening threshold controls on "${topDriver}" offers immediate optimization.` : `Operational variance is contained at ${riskPct}%, indicating healthy baseline predictability.`}`;

    const actions = `1) Audit top HIGH-severity "${topDriver}" records in the table above. 2) Benchmark "${topEnt ? topEnt[0] : "top segment"}" against ${bottomEnt ? `"${bottomEnt[0]}"` : "peers"} to replicate efficiency or cap overspend. 3) Export the filtered CSV report for stakeholder review${hasDateActivity ? ` and set alerts for ${dayNames[peakDay]} peak spikes` : " and review flagged cohorts"}.`;

    const cards = [
      ["Key Findings (What Happened)", keyFindings],
      ["Risk & Variance Signals", riskSignals],
      ["Strategic Conclusion (So What?)", conclusion],
      ["Recommended Next Actions", actions],
    ];

    els.starGrid.innerHTML = cards
      .map(
        ([title, text]) => `
        <div class="ls-star-item">
          <h4>${esc(title)}</h4>
          <p>${esc(text)}</p>
        </div>`
      )
      .join("");

    result.summaryText = [
      `SignalLens Executive Report — ${sourceName}`,
      `1. Key Findings: ${keyFindings}`,
      `2. Risk & Variance: ${riskSignals}`,
      `3. Conclusion: ${conclusion}`,
      `4. Next Actions: ${actions}`,
    ].join("\n\n");
  }

  function detectCurrency(rawRows, amountCol, mode) {
    const manual = els.mapCurrency && els.mapCurrency.value;
    if (manual && manual !== "AUTO") return manual;
    if (!rawRows || !rawRows.length) return mode === "consumer" ? "₹" : "$";

    const sample = rawRows.slice(0, 40);
    const keys = Object.keys(sample[0] || {});
    const currCol = keys.find((k) => /^(currency|curr|ccy)$/i.test(k));
    if (currCol) {
      const cVal = String(sample.find((r) => r[currCol])?.[currCol] || "").toUpperCase();
      if (cVal.includes("INR") || cVal.includes("RS") || cVal.includes("₹")) return "₹";
      if (cVal.includes("MYR") || cVal.includes("RM")) return "RM";
      if (cVal.includes("EUR") || cVal.includes("€")) return "€";
      if (cVal.includes("GBP") || cVal.includes("£")) return "£";
      if (cVal.includes("USD") || cVal.includes("$")) return "$";
    }

    const colLow = String(amountCol || "").toLowerCase();
    if (/(\binr\b|\brs\.?\b|rupee|₹|_inr\b|_rs\b)/i.test(colLow)) return "₹";
    if (/(\bngn\b|_ngn\b|naira|₦)/i.test(colLow)) return "₦";
    if (/(\bmyr\b|_rm$|^rm_)/i.test(colLow)) return "RM";
    if (/(\beur\b|€)/i.test(colLow)) return "€";
    if (/(\bgbp\b|£)/i.test(colLow)) return "£";
    if (/(\busd\b|\$)/i.test(colLow)) return "$";

    if (amountCol) {
      for (const r of sample) {
        const s = String(r[amountCol] ?? "");
        if (s.includes("₹") || /\b(inr|rs\.?)\b/i.test(s)) return "₹";
        if (s.includes("€")) return "€";
        if (s.includes("£")) return "£";
        if (/\bRM\b/i.test(s)) return "RM";
        if (s.includes("$")) return "$";
      }
    }

    const geoCols = keys.filter((k) => /(region|country|city|state|location|branch|area|outlet|restaurant)/i.test(k));
    if (geoCols.length) {
      const geoBlob = sample
        .map((r) => geoCols.map((gc) => String(r[gc] || "")).join(" "))
        .join(" ");
      if (/(malaysia|kuala lumpur|\bkl\b|klang|subang|puchong|cheras|emperor cuisine)/i.test(geoBlob)) return "RM";
      if (/(india|delhi|mumbai|bengaluru|bangalore|jaipur|hyderabad|pune|chennai|alwar|gurgaon|gurugram|noida)/i.test(geoBlob)) return "₹";
      if (/(nigeria|lagos|abuja)/i.test(geoBlob)) return "₦";
      const hasUS = sample.some((r) =>
        geoCols.some((gc) => /^(usa|united states|us|ca|ny|tx|fl|wa|il|nj|pa|ga|va|ma|nc|oh|az|co|mi)$/i.test(String(r[gc] || "").trim()))
      );
      if (hasUS) return "$";
    }

    if (state.streamSummary && state.streamSummary.currency && state.streamSummary.currency !== "$") {
      return state.streamSummary.currency;
    }

    if (state.rawCustomRows) return "$";
    return mode === "consumer" ? "₹" : "$";
  }

  function applyCurrencyToResult(result, sym) {
    if (!result || result.currency === sym) return;
    const oldSym = result.currency || "$";
    const escapedOld = oldSym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const symNumRe = new RegExp(`${escapedOld}(?=\\d)`, "g");
    result.currency = sym;
    if (result.metricLabel) {
      result.metricLabel = result.metricLabel.replace(`(${oldSym})`, `(${sym})`);
    }
    (result.kpis || []).forEach((k) => {
      if (typeof k.value === "string") k.value = k.value.replace(symNumRe, sym);
      if (typeof k.sub === "string") k.sub = k.sub.replace(symNumRe, sym);
    });
    (result.breakdown || []).forEach((b) => {
      if (typeof b.label === "string") b.label = b.label.replace(symNumRe, sym);
    });
    (result.flagged || []).forEach((f) => {
      if (typeof f.metricDisplay === "string") f.metricDisplay = f.metricDisplay.replace(symNumRe, sym);
      if (typeof f.reason === "string") f.reason = f.reason.replace(symNumRe, sym);
      if (typeof f.action === "string") f.action = f.action.replace(symNumRe, sym);
    });
  }

  function runAndRender(skipFilterRebuild) {
    if (!skipFilterRebuild) {
      state.slicerValues = {};
      renderDynamicFilters(getRawDataset());
    }
    const rawFiltered = applyDynamicFilters(getRawDataset());
    const rows = state.rawCustomRows
      ? normalizeCustomRows(rawFiltered, state.mode)
      : rawFiltered;
    const result = window.LeakScopeEngine.runAudit(state.mode, rows);
    if (els.cleanStudioBar && els.cleanStudioBar.style.display === "flex") renderCleanDiagnostics(getRawDataset());
    if (els.colProfileBar && els.colProfileBar.style.display === "flex") renderColumnProfile(getRawDataset());
    if (els.statsBar && els.statsBar.style.display === "flex") renderStatsPanel(rawFiltered);
    if (els.abBar && els.abBar.style.display === "flex") renderAbPanel(rawFiltered, true);
    const activeCurrency = detectCurrency(
      rawFiltered,
      state.rawCustomRows ? els.mapAmount.value : "",
      state.mode
    );
    applyCurrencyToResult(result, activeCurrency);
    state.lastResult = result;
    renderKPIs(result);
    renderCharts(result);
    if (state.rawCustomRows && window.SignalLensDimDate && window.SignalLensDimDate.getLastCalendar) {
      const cal = window.SignalLensDimDate.getLastCalendar();
      if (cal && cal.rows && cal.rows.length) {
        const activeAmt = els.mapAmount ? els.mapAmount.value : "";
        const activeEnt = els.mapEntity ? els.mapEntity.value : "";
        const ti = window.SignalLensDimDate.computeTimeIntelligence(rawFiltered, cal.activeCol, activeAmt, cal);
        window.SignalLensDimDate.renderStrip(cal, {
          ti,
          currency: activeCurrency,
          amtCol: activeAmt,
          entCol: activeEnt,
          onChangeCol: (newCol) => activateFactTable(state.activeFactIdx, newCol),
        });
      }
    }
    if (window.SignalLensDomainPacks && window.SignalLensDomainPacks.render) {
      window.SignalLensDomainPacks.render({
        rows: rawFiltered,
        currency: activeCurrency,
        isCustom: Boolean(state.rawCustomRows),
      });
    }
    if (window.SignalLensHrSuite && window.SignalLensHrSuite.render) {
      window.SignalLensHrSuite.render({
        rows: rawFiltered,
        currency: activeCurrency,
      });
    }
    if (window.SignalLensDaxSuite && window.SignalLensDaxSuite.render) {
      window.SignalLensDaxSuite.render({
        tables: state.uploadedTables || [],
        factRows: rawFiltered,
        allFactRows: getRawDataset(),
        slicerValues: state.slicerValues,
        currency: activeCurrency,
        factName: state.customFileName,
        streamSummary: state.streamSummary || null,
      });
    }
    renderTable();
    renderExecutiveBrief(result, rawFiltered);
    if (!skipFilterRebuild && state.rawCustomRows && window.SignalLensStore) {
      syncNavLinks(true);
      const curUrl = new URL(window.location.href);
      if (curUrl.searchParams.has("mode")) {
        curUrl.searchParams.delete("mode");
        window.history.replaceState({}, "", curUrl.toString());
      }
      if (state.skipNextStoreSave) {
        state.skipNextStoreSave = false;
      } else {
        const fullRows = getRawDataset();
        const rels = (state.lastJoinRelations && state.lastJoinRelations.length)
          ? state.lastJoinRelations
          : (state.restoredRelations || []);
        const meta = (state.uploadedTables && state.uploadedTables.length > 1)
          ? state.uploadedTables.map((t) => ({
              name: t.name,
              fields: t.fields || [],
              rowCount: t.rows ? t.rows.length : 0,
            }))
          : (state.restoredTablesMeta && state.restoredTablesMeta.length > 1
            ? state.restoredTablesMeta
            : (state.uploadedTables || []).map((t) => ({
                name: t.name,
                fields: t.fields || [],
                rowCount: t.rows ? t.rows.length : 0,
              })));
        window.SignalLensStore.saveActiveDataset({
          name: state.customFileName || `Dataset`,
          headers: state.customHeaders.length ? state.customHeaders : fullRows[0] ? Object.keys(fullRows[0]) : [],
          rows: fullRows,
          currency: activeCurrency,
          factName: state.customFileName || "",
          relations: rels,
          tablesMeta: meta,
          isCustom: true,
        });
      }
    }
  }

  if (els.toggleMoreKpisBtn) {
    els.toggleMoreKpisBtn.addEventListener("click", () => {
      state.showMoreKpis = !state.showMoreKpis;
      els.extraKpiGrid.style.display = state.showMoreKpis ? "grid" : "none";
      els.toggleMoreKpisBtn.textContent = state.showMoreKpis ? "− Hide Extra KPIs" : "+ More KPIs";
    });
  }

  if (els.geoFunnelDetails) {
    els.geoFunnelDetails.addEventListener("toggle", () => {
      const sumEl = els.geoFunnelDetails.querySelector("summary");
      if (sumEl) {
        sumEl.textContent = els.geoFunnelDetails.open
          ? "− Hide Geo Map & Pipeline Charts (2)"
          : "+ Show Geo Map & Pipeline Charts (2)";
      }
      if (els.geoFunnelDetails.open) {
        setTimeout(() => {
          if (state.leafletMap) state.leafletMap.invalidateSize();
          if (state.geoChart) state.geoChart.resize();
          if (state.funnelGeoChart) state.funnelGeoChart.resize();
        }, 60);
      }
    });
  }

  if (els.toggleMoreChartsBtn) {
    els.toggleMoreChartsBtn.addEventListener("click", () => {
      state.showMoreCharts = !state.showMoreCharts;
      els.extraChartsGrid.style.display = state.showMoreCharts ? "grid" : "none";
      els.toggleMoreChartsBtn.textContent = state.showMoreCharts ? "− Hide Extra Charts" : "+ More Charts (2)";
      if (state.showMoreCharts) {
        setTimeout(() => {
          if (state.dayChart) state.dayChart.resize();
          if (state.paretoChart) state.paretoChart.resize();
        }, 40);
      }
    });
  }

  /* Event Bindings */
  els.tabs.forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });

  if (els.samplePresetSel) {
    els.samplePresetSel.addEventListener("change", (e) => {
      if (state.rawCustomRows) {
        clearCustomState();
      }
      setMode(e.target.value);
    });
  }

  function pickBestFactIndex(tables) {
    let bestIdx = 0;
    let bestScore = -1;
    tables.forEach((t, i) => {
      const nameLow = t.name.toLowerCase();
      const hasFactName = /fact|sales|orders|txn|transaction|invoice|log|events/.test(nameLow) ? 2.5 : 1;
      const isDimName = /^dim[_-]/.test(nameLow) ? 0.2 : 1;
      const hasAmtCol = t.fields.some((f) => /(revenue|sales|amount|cost|spend|total|price|profit)/i.test(f) && !/(weight|ratio|pct|rate)/i.test(f)) ? 2 : 1;
      const score = t.rows.length * hasFactName * isDimName * hasAmtCol;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    });
    return bestIdx;
  }

  function normKey(name) {
    return String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function autoJoinStarSchema(factTable, allTables) {
    if (!allTables || allTables.length <= 1) {
      return { rows: factTable.rows, headers: factTable.fields, joinedDims: [], relations: [] };
    }

    // Multi-pass SQL Left-Join (One-to-Many 1:N: Dimension (1) -> Fact (Infinity))
    let workingRows = factTable.rows.map((fr) => ({ ...fr }));
    const headerSet = new Set(factTable.fields);
    const joinedDims = [];
    const relations = [];
    const usedDims = new Set([factTable]);

    const applyJoin = (dim, bestDimKey, factKey, isManual) => {
      const lookup = new Map();
      let nonEmptyCount = 0;
      dim.rows.forEach((dr) => {
        const kv = dr[bestDimKey];
        if (kv !== null && kv !== undefined && kv !== "") {
          nonEmptyCount++;
          const norm = String(kv).trim().toLowerCase();
          if (!lookup.has(norm)) lookup.set(norm, dr);
        }
      });
      if (!lookup.size) return false;
      const isUniqueDim = lookup.size === nonEmptyCount;
      // Enforce >= 95% key uniqueness on auto-joined 1-side Dimension tables to stop M:N fan-out corruption
      if (!isManual && nonEmptyCount > 0 && lookup.size / nonEmptyCount < 0.95) return false;

      const curLow = new Set(Array.from(headerSet).map((h) => h.toLowerCase()));
      const dimFields = dim.fields.filter(
        (f) => normKey(f) !== normKey(bestDimKey) && f !== "_source_file" && !curLow.has(f.toLowerCase())
      );
      if (!dimFields.length) return false;

      let matchedRows = 0;
      workingRows.forEach((wr) => {
        const kv = wr[factKey];
        if (kv === null || kv === undefined || kv === "") return;
        const match = lookup.get(String(kv).trim().toLowerCase());
        if (match) {
          matchedRows++;
          for (const df of dimFields) {
            wr[df] = match[df];
          }
        }
      });

      dimFields.forEach((df) => headerSet.add(df));
      const matchPct = workingRows.length ? Math.round((matchedRows / workingRows.length) * 1000) / 10 : 0;
      joinedDims.push(`${dim.name} (${factKey}${matchPct < 95 ? ` · ${matchPct}% match!` : ""})`);
      relations.push({
        dimName: dim.name,
        factName: factTable.name,
        dimKey: bestDimKey,
        factKey,
        cardinality: isUniqueDim ? "1:N" : "1:N (Deduped)",
        matchedRows,
        totalFactRows: workingRows.length,
        matchPct,
        addedCols: dimFields.length,
        isManual: Boolean(isManual),
        warning: matchPct < 95 ? `Only ${matchPct}% matched` : "",
      });
      usedDims.add(dim);
      return true;
    };

    // 1. Apply user-configured manual 1:N joins first
    (state.manualJoins || []).forEach((mj) => {
      if (mj.factName !== factTable.name) return;
      const dim = allTables.find((t) => t.name === mj.dimName);
      if (!dim || usedDims.has(dim)) return;
      if (headerSet.has(mj.factKey) && dim.fields.includes(mj.dimKey)) {
        applyJoin(dim, mj.dimKey, mj.factKey, true);
      }
    });

    // 2. Auto-detect remaining Star + 2-hop Snowflake 1:N joins (strictly skip Fact tables!)
    for (let pass = 0; pass < 2; pass++) {
      let joinedInPass = 0;
      allTables.forEach((dim) => {
        if (usedDims.has(dim) || !dim.rows.length || dim.rows.length > 50000) return;
        // Never auto-join a Fact table onto another Fact table as if it were a Dimension
        if (/^fact[_-]/i.test(String(dim.name || "").trim())) return;

        const curNorm = new Map();
        headerSet.forEach((f) => {
          curNorm.set(normKey(f), f);
        });

        const keyCandidates = dim.fields.filter((df) => {
          const nk = normKey(df);
          if (!curNorm.has(nk)) return false;
          return /(id|key|code|branch|product|customer|date|channel|region|store|item|vendor|city|state|provider|department|insurance)$/i.test(df.trim()) || dim.rows.length <= 5000;
        });
        if (!keyCandidates.length) return;

        const bestDimKey =
          keyCandidates.find((k) => /(id|key|code)$/i.test(k.trim())) || keyCandidates[0];
        const factKey = curNorm.get(normKey(bestDimKey));

        if (applyJoin(dim, bestDimKey, factKey, false)) {
          joinedInPass++;
        }
      });
      if (!joinedInPass) break;
    }

    return {
      rows: workingRows,
      headers: Array.from(headerSet),
      joinedDims,
      relations,
    };
  }

  function renderJoinModelUI(tables, factTable, relations) {
    if (!els.toggleJoinModelBtn) return;
    if (!tables || tables.length <= 1) {
      els.toggleJoinModelBtn.style.display = "none";
      return;
    }
    els.toggleJoinModelBtn.style.display = "inline-flex";
    els.toggleJoinModelBtn.textContent = `Star Schema (1:N · ${relations.length}) ↗`;
  }

  function activateFactTable(idx, overrideDateCol) {
    const tables = state.uploadedTables;
    if (!tables || !tables[idx]) return;
    state.activeFactIdx = idx;
    const factTable = tables[idx];
    const joined = autoJoinStarSchema(factTable, tables);
    state.lastJoinRelations = joined.relations || [];
    // Preserve exact relations discovered during 500 MB streaming pre-join
    if (state.streamSummary && idx === 0 && Array.isArray(state.streamSummary.relations)) {
      state.streamSummary.relations.forEach((sr) => {
        if (!state.lastJoinRelations.some((r) => r.dimName === sr.dimName)) {
          state.lastJoinRelations.push(sr);
        }
      });
    }

    // Auto-build continuous Dim_Date calendar & 1:N join onto exact matching Fact date column
    let autoCal = null;
    if (window.SignalLensDimDate && window.SignalLensDimDate.buildAndJoin && joined.rows && joined.rows.length) {
      autoCal = window.SignalLensDimDate.buildAndJoin(joined.rows, factTable.name, overrideDateCol || "", true);
      if (autoCal && autoCal.rows && autoCal.rows.length) {
        (autoCal.enrichFields || []).forEach((f) => {
          if (!joined.headers.includes(f)) joined.headers.push(f);
        });
        if (!state.lastJoinRelations.some((r) => /dim[_-]?date/i.test(String(r.dimName || "")))) {
          state.lastJoinRelations.push(autoCal.relation);
        }
        window.SignalLensDimDate.renderStrip(autoCal, {
          onChangeCol: (newCol) => activateFactTable(idx, newCol),
        });
      } else {
        window.SignalLensDimDate.renderStrip(null);
      }
    }

    renderJoinModelUI(tables, factTable, state.lastJoinRelations);

    state.rawCustomRows = joined.rows;
    state.customHeaders = joined.headers;
    state.customFileName = factTable.name;

    const profile = profileColumns(joined.headers, joined.rows);
    if (autoCal && autoCal.activeCol && !profile.dateCols.includes(autoCal.activeCol)) {
      profile.dateCols.unshift(autoCal.activeCol);
    }
    const nonWeightAmt = profile.amountCols.filter((c) => !/(weight|ratio|pct|rate|score|index|years|months|days|age|count|distance|rating|level|number|satisfaction|hike|option|times|cf_current|standard\s*hours)/i.test(c));
    const amtPool = nonWeightAmt.length ? nonWeightAmt : profile.amountCols;
    const nonBinaryEnt = profile.entityCols.filter((c) => !/^(attrition|over\s*time|over18|cf_attrition\s*label|is_?\w+)$/i.test(c.trim()));
    const entPool = nonBinaryEnt.length ? nonBinaryEnt : profile.entityCols;

    populateSelect(
      els.mapDate,
      profile.dateCols,
      (overrideDateCol && profile.dateCols.includes(overrideDateCol))
        ? overrideDateCol
        : (autoCal && autoCal.activeCol) || (profile.dateCols.length ? guessColumn(profile.dateCols, ["orderdate", "saledate", "date", "time", "timestamp", "created"]) : ""),
      true
    );
    populateSelect(
      els.mapEntity,
      profile.entityCols,
      guessColumn(entPool, ["branch", "department", "job role", "jobrole", "product", "category", "service", "vendor", "item", "merchant", "channel", "app"]),
      false
    );
    populateSelect(
      els.mapAmount,
      profile.amountCols,
      guessColumn(amtPool, ["netlinesales", "netsales", "net_sales", "billamount", "loan_amount", "transaction_amount", "monthly_charges", "monthly income", "monthly_income", "monthlyincome", "salary", "compensation", "numberofriders", "total_sales", "grosslinesales", "gross_sales", "total_amount", "revenue", "sales", "amount", "cost", "spend", "price", "income", "profit", "total", "value"]),
      false
    );
    populateSelect(
      els.mapStatus,
      profile.statusCols,
      guessColumn(profile.statusCols, ["status", "usage", "bounce", "flag", "event", "rto", "qty"]),
      true
    );

    els.mapper.classList.remove("is-open");
    const toggleMapperBtn = document.getElementById("toggleMapperBtn");
    if (toggleMapperBtn) {
      toggleMapperBtn.style.display = "inline-block";
      toggleMapperBtn.textContent = "Column Mapping ▾";
      if (!toggleMapperBtn.dataset.bound) {
        toggleMapperBtn.dataset.bound = "1";
        toggleMapperBtn.addEventListener("click", () => {
          const open = els.mapper.classList.toggle("is-open");
          toggleMapperBtn.textContent = open ? "Column Mapping ▴" : "Column Mapping ▾";
        });
      }
    }
    els.resetBtn.style.display = "inline-block";
    if (els.samplePresetSel) els.samplePresetSel.value = "custom";
    const joinInfo = joined.joinedDims.length
      ? ` · Auto-Joined ${joined.joinedDims.length} Dim(s)`
      : "";
    els.sourceTag.textContent = `Fact: ${factTable.name} (${joined.rows.length.toLocaleString("en-US")} rows)${joinInfo}`;
    runAndRender();
    showToast(`Loaded ${factTable.name} (${joined.rows.length.toLocaleString("en-US")} rows)${joinInfo}`);
  }

  els.csvInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const formatExcelDate = (d) => {
      if (!(d instanceof Date) || Number.isNaN(d.getTime())) return d;
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const parseFile = async (file) => {
      if (els.sourceTag) els.sourceTag.textContent = `Parsing ${file.name}...`;
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        if (typeof XLSX === "undefined") {
          showToast("Excel parser (SheetJS) failed to load. Check internet or upload CSV.");
          return [{ name: file.name, rows: [], fields: [], ok: false }];
        }
        try {
          const buf = await file.arrayBuffer();
          const wb = XLSX.read(buf, { type: "array", cellDates: true });
          const sheetTables = [];
          wb.SheetNames.forEach((sheetName) => {
            const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
            if (!raw.length) return;
            const tableName = wb.SheetNames.length > 1 ? `${file.name} [${sheetName}]` : file.name;
            const fields = Object.keys(raw[0]).filter((f) => f && f !== "_source_file");
            const rows = raw.map((r) => {
              const clean = { _source_file: tableName };
              fields.forEach((f) => {
                const v = r[f];
                clean[f] = v instanceof Date ? formatExcelDate(v) : v;
              });
              return clean;
            });
            sheetTables.push({ name: tableName, rows, fields, ok: rows.length > 0 });
          });
          return sheetTables.length ? sheetTables : [{ name: file.name, rows: [], fields: [], ok: false }];
        } catch {
          return [{ name: file.name, rows: [], fields: [], ok: false }];
        }
      }

      return new Promise((resolve) => {
        try {
          Papa.parse(file, {
            header: true,
            dynamicTyping: true,
            skipEmptyLines: true,
            worker: true,
            complete: (res) => {
              const rawData = res.data || [];
              const rows = rawData.map((r) => ({ ...r, _source_file: file.name }));
              const fields = (res.meta.fields || (rows[0] ? Object.keys(rows[0]) : [])).filter((f) => f && f !== "_source_file");
              resolve([{ name: file.name, rows, fields, ok: rows.length > 0 }]);
            },
            error: () => {
              // Fallback without worker if CDN worker blocked by CSP/offline
              Papa.parse(file, {
                header: true,
                dynamicTyping: true,
                skipEmptyLines: true,
                complete: (res) => {
                  const rawData = res.data || [];
                  const rows = rawData.map((r) => ({ ...r, _source_file: file.name }));
                  const fields = (res.meta.fields || (rows[0] ? Object.keys(rows[0]) : [])).filter((f) => f && f !== "_source_file");
                  resolve([{ name: file.name, rows, fields, ok: rows.length > 0 }]);
                },
                error: () => resolve([{ name: file.name, rows: [], fields: [], ok: false }]),
              });
            },
          });
        } catch {
          resolve([{ name: file.name, rows: [], fields: [], ok: false }]);
        }
      });
    };

    const results = (await Promise.all(files.filter((f) => !(window.SignalLensStreamEngine && window.SignalLensStreamEngine.shouldStreamFiles([f]))).map(parseFile))).flat().filter((r) => r.ok);
    const megaFiles = files.filter((f) => window.SignalLensStreamEngine && window.SignalLensStreamEngine.shouldStreamFiles([f]));

    if (megaFiles.length > 0 && window.SignalLensStreamEngine) {
      // Big-Data Streaming Mode (25 MB – 500 MB – 1 GB+ CSVs in constant O(1) RAM!)
      const megaFile = megaFiles[0];
      const cancelRef = { cancelled: false };
      if (els.streamProgressBar) els.streamProgressBar.style.display = "flex";
      if (els.streamProgressTitle) els.streamProgressTitle.textContent = `Streaming ${megaFile.name} (${(megaFile.size / (1024 * 1024)).toFixed(1)} MB) in RAM-safe chunks...`;
      if (els.streamCancelBtn) {
        els.streamCancelBtn.onclick = () => {
          cancelRef.cancelled = true;
          if (els.streamProgressBar) els.streamProgressBar.style.display = "none";
          showToast("Streaming cancelled.");
        };
      }
      let summary = null;
      try {
        summary = await window.SignalLensStreamEngine.streamCsvFile(megaFile, results, {
          cancelRef,
          onProgress: (p) => {
            if (els.streamProgressFill) els.streamProgressFill.style.width = `${p.pct}%`;
            if (els.streamProgressStats) {
              els.streamProgressStats.textContent = `${p.mbRead} / ${p.mbTot} MB (${p.pct}%) · ${p.totalRows.toLocaleString("en-US")} rows · ${p.rowsPerSec.toLocaleString("en-US")} rows/s`;
            }
          },
        });
      } catch (err) {
        if (els.streamProgressBar) els.streamProgressBar.style.display = "none";
        showToast(`Streaming error: ${err && err.message ? err.message : "Failed"}`);
        return;
      }
      if (els.streamProgressBar) els.streamProgressBar.style.display = "none";
      if (!summary) return;

      state.streamSummary = summary;
      const sym = summary.currency || "$";
      const fmtC = (n) => {
        const a = Math.abs(n || 0);
        return a >= 1e9 ? `${sym}${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `${sym}${(n / 1e6).toFixed(2)}M` : a >= 1e3 ? `${sym}${(n / 1e3).toFixed(1)}K` : `${sym}${Math.round(n || 0).toLocaleString("en-US")}`;
      };
      if (els.streamSummaryBanner) {
        els.streamSummaryBanner.style.display = "flex";
        els.streamSummaryBanner.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong class="ls-mono" style="font-size:12px;color:var(--pine);">⚡ MEGA-FILE EXACT STREAM SCAN COMPLETE &mdash; ${esc(summary.fileName)} (${summary.fileSizeMB} MB in ${summary.elapsedSec}s)</strong>
            <span class="ls-mono" style="font-size:11px;color:var(--ink-2);">${summary.reservoir.length >= summary.totalRows ? `100% Full Dataset (${summary.reservoir.length.toLocaleString("en-US")} rows) loaded` : `${summary.reservoir.length.toLocaleString("en-US")} unbiased reservoir rows driving charts &amp; Page 2`}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:14px;font-family:var(--mono);font-size:12px;">
            <span><strong>Exact Rows:</strong> ${summary.totalRows.toLocaleString("en-US")}</span>
            <span><strong>Exact Total (${esc(summary.amtCol || "Value")}):</strong> ${fmtC(summary.sum)}</span>
            <span><strong>Exact Mean / SD:</strong> ${fmtC(summary.mean)} / ${fmtC(summary.sd)}</span>
            <span><strong>Min &ndash; Max:</strong> ${fmtC(summary.minVal)} &ndash; ${fmtC(summary.maxVal)}</span>
            ${summary.dax.hasCost ? `<span><strong>Exact Gross Profit:</strong> ${fmtC(summary.dax.oGp)} (${summary.dax.oNet ? ((summary.dax.oCost / summary.dax.oNet) * 100).toFixed(1) : "0"}% Food Cost)</span>` : ""}
            ${summary.dax.billCount ? `<span><strong>Distinct Bills:</strong> ${summary.dax.billCount.toLocaleString("en-US")}${summary.dax.billCountExact ? "" : "+"}</span>` : ""}
            ${summary.joinedDims.length ? `<span><strong>Stream-Joined Dims:</strong> ${summary.joinedDims.length}</span>` : ""}
          </div>`;
      }

      const isFull = summary.reservoir.length >= summary.totalRows;
      const streamedFact = {
        name: isFull ? `${summary.fileName} [Full Dataset]` : `${summary.fileName} [Exact 500K Sample of ${summary.totalRows.toLocaleString("en-US")}]`,
        rows: summary.reservoir,
        fields: summary.headers,
      };
      const allTables = [streamedFact, ...results];
      state.uploadedTables = allTables;
      if (allTables.length > 1) {
        els.factPickerWrap.style.display = "inline-flex";
        els.factTableSelect.innerHTML = allTables
          .map((t, idx) => `<option value="${idx}">${esc(t.name)} (${t.rows.length.toLocaleString("en-US")} rows)</option>`)
          .join("");
        els.factTableSelect.value = "0";
      } else {
        els.factPickerWrap.style.display = "none";
      }
      activateFactTable(0);
      showToast(`Streamed ${summary.fileSizeMB} MB (${summary.totalRows.toLocaleString("en-US")} rows) in ${summary.elapsedSec}s — zero browser freeze!`);
      return;
    }

    state.streamSummary = null;
    if (els.streamSummaryBanner) els.streamSummaryBanner.style.display = "none";
    if (!results.length) {
      showToast("Uploaded CSV / Excel file(s) appear empty or invalid.");
      return;
    }

    // Group files with identical schemas (e.g. monthly chunks), keep distinct tables separate for Star-Schema Auto-Join
    const schemaGroups = new Map();
    results.forEach((r) => {
      const sig = [...r.fields].sort().join("|");
      if (!schemaGroups.has(sig)) {
        schemaGroups.set(sig, { name: r.name, rows: [...r.rows], fields: r.fields, fileCount: 1 });
      } else {
        const g = schemaGroups.get(sig);
        g.rows.push(...r.rows);
        g.fileCount += 1;
        g.name = `${g.fileCount} merged files (${r.name}...)`;
      }
    });

    const tables = Array.from(schemaGroups.values());
    state.uploadedTables = tables;

    if (tables.length > 1) {
      els.factPickerWrap.style.display = "inline-flex";
      els.factTableSelect.innerHTML = tables
        .map((t, idx) => `<option value="${idx}">${esc(t.name)} (${t.rows.length.toLocaleString("en-US")} rows)</option>`)
        .join("");
      const bestIdx = pickBestFactIndex(tables);
      els.factTableSelect.value = String(bestIdx);
      activateFactTable(bestIdx);
      if (els.joinModelBar) els.joinModelBar.style.display = "flex";
    } else {
      els.factPickerWrap.style.display = "none";
      if (els.joinModelBar) els.joinModelBar.style.display = "none";
      if (els.toggleJoinModelBtn) els.toggleJoinModelBtn.style.display = "none";
      activateFactTable(0);
    }
  });

  if (els.factTableSelect) {
    els.factTableSelect.addEventListener("change", (e) => {
      activateFactTable(Number(e.target.value) || 0);
    });
  }

  if (els.clearSlicersBtn) {
    els.clearSlicersBtn.addEventListener("click", () => {
      state.slicerValues = {};
      state.visibleLimit = 20;
      state.randomSeedRows = null;
      renderDynamicFilters(getRawDataset());
      runAndRender(true);
      showToast("All slicers cleared.");
    });
  }

  if (els.mapCurrency) {
    els.mapCurrency.addEventListener("change", () => runAndRender(true));
  }

  els.runCustomBtn.addEventListener("click", () => {
    runAndRender();
    showToast("Custom CSV audit updated.");
  });

  if (els.toggleJoinModelBtn && els.joinModelBar) {
    els.toggleJoinModelBtn.addEventListener("click", () => {
      const open = els.joinModelBar.style.display !== "none";
      els.joinModelBar.style.display = open ? "none" : "flex";
    });
  }

  if (els.joinDimTableSel) {
    els.joinDimTableSel.addEventListener("change", () => {
      const tables = state.uploadedTables || [];
      const chosenDim = tables.find((t) => t.name === els.joinDimTableSel.value);
      if (els.joinDimKeySel && chosenDim) {
        const bestKey =
          chosenDim.fields.find((f) => /(id|key|code)$/i.test(f.trim())) || chosenDim.fields[0] || "";
        els.joinDimKeySel.innerHTML = chosenDim.fields
          .map((f) => `<option value="${esc(f)}">${esc(f)}</option>`)
          .join("");
        if (bestKey) els.joinDimKeySel.value = bestKey;
      }
    });
  }

  if (els.applyManualJoinBtn) {
    els.applyManualJoinBtn.addEventListener("click", () => {
      const tables = state.uploadedTables;
      if (!tables || !tables[state.activeFactIdx]) return;
      const factTable = tables[state.activeFactIdx];
      const dimName = els.joinDimTableSel ? els.joinDimTableSel.value : "";
      const dimKey = els.joinDimKeySel ? els.joinDimKeySel.value : "";
      const factKey = els.joinFactKeySel ? els.joinFactKeySel.value : "";
      if (!dimName || !dimKey || !factKey) {
        showToast("Select Dimension Table, Dim Key, and Fact Key first.");
        return;
      }
      state.manualJoins = (state.manualJoins || []).filter(
        (mj) => !(mj.factName === factTable.name && mj.dimName === dimName)
      );
      state.manualJoins.push({ factName: factTable.name, dimName, dimKey, factKey });
      activateFactTable(state.activeFactIdx);
    });
  }

  els.resetBtn.addEventListener("click", () => {
    clearCustomState();
    setMode(state.mode);
    showToast("Reset to built-in sample dataset.");
  });

  [
    els.trendAggSel,
    els.bdTopSel,
    els.bdSortSel,
    els.donutColSel,
    els.donutTopSel,
    els.scatterModeSel,
    els.scatterLimitSel,
    els.geoMetricSel,
    els.geoTopSel,
    els.funnelViewSel,
    els.dayMetricSel,
    els.paretoTopSel,
    els.paretoSortSel,
  ].forEach((sel) => {
    if (sel) {
      sel.addEventListener("change", () => {
        if (state.lastResult) renderCharts(state.lastResult);
      });
    }
  });

  els.granBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.trendGranularity = btn.dataset.gran;
      els.granBtns.forEach((b) =>
        b.classList.toggle("is-active", b.dataset.gran === state.trendGranularity)
      );
      if (state.lastResult) renderCharts(state.lastResult);
    });
  });

  els.tmodeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tableMode = btn.dataset.tmode;
      state.visibleLimit = 20;
      state.randomSeedRows = null;
      els.tmodeBtns.forEach((b) =>
        b.classList.toggle("is-active", b.dataset.tmode === state.tableMode)
      );
      renderTable();
    });
  });

  els.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.severityFilter = btn.dataset.sev;
      state.visibleLimit = 20;
      state.randomSeedRows = null;
      els.filterBtns.forEach((b) =>
        b.classList.toggle("is-active", b.dataset.sev === state.severityFilter)
      );
      renderTable();
    });
  });

  els.viewBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tableView = btn.dataset.view;
      state.visibleLimit = 20;
      state.randomSeedRows = null;
      els.viewBtns.forEach((b) =>
        b.classList.toggle("is-active", b.dataset.view === state.tableView)
      );
      renderTable();
    });
  });

  if (els.showMoreBtn) {
    els.showMoreBtn.addEventListener("click", () => {
      state.visibleLimit += 20;
      renderTable();
    });
  }

  els.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value || "";
    state.visibleLimit = 20;
    state.randomSeedRows = null;
    renderTable();
  });

  els.exportBtn.addEventListener("click", () => {
    const flagged = (state.lastResult && state.lastResult.flagged) || [];
    if (!flagged.length) {
      showToast("No flagged rows to export.");
      return;
    }
    const exportRows = flagged.map((f) => ({
      Date: f.date,
      Entity: f.entity,
      Metric: f.metricDisplay,
      Severity: f.severity,
      Leak_Reason: f.reason,
      Est_Savings: f.savings,
      Recommended_Action: f.action,
    }));
    const csv = Papa.unparse(exportRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `signallens-audit-${state.mode}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${flagged.length} flagged rows.`);
  });

  els.copyBtn.addEventListener("click", async () => {
    const text = state.lastResult && state.lastResult.summaryText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast("Executive summary copied to clipboard.");
    } catch {
      showToast("Clipboard blocked — select & copy manually.");
    }
  });

  // Power Query / Data Quality & Auto-Clean Studio
  function isNullishCell(v) {
    if (v === null || v === undefined) return true;
    const s = String(v).trim();
    return s === "" || /^(na|n\/a|null|nan|none|-|--)$/i.test(s);
  }

  function scanDataQuality(rows) {
    if (!rows || !rows.length) {
      return { totalRows: 0, totalCols: 0, dupCount: 0, nullCount: 0, dirtyNumCount: 0, dirtyTextCount: 0, badDateCount: 0, healthPct: 100 };
    }
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file");
    const dateKey = (state.rawCustomRows && els.mapDate && els.mapDate.value) || keys.find((k) => /(date|time|timestamp)/i.test(k));
    const amtKey = (state.rawCustomRows && els.mapAmount && els.mapAmount.value) || keys.find((k) => /(amount|cost|spend|sales|revenue|price|total)/i.test(k));

    const seen = new Set();
    let dupCount = 0;
    let nullCount = 0;
    let dirtyNumCount = 0;
    let dirtyTextCount = 0;
    let badDateCount = 0;

    const scanSlice = rows.length > 15000 ? rows.slice(0, 15000) : rows;
    scanSlice.forEach((r) => {
      const sig = keys.map((k) => String(r[k] ?? "").trim()).join("|");
      if (seen.has(sig)) dupCount += 1;
      else seen.add(sig);

      keys.forEach((k) => {
        const val = r[k];
        if (isNullishCell(val)) {
          nullCount += 1;
          return;
        }
        if (typeof val === "string") {
          if (val !== val.trim() || /\s{2,}/.test(val)) dirtyTextCount += 1;
          if (k === amtKey && /[$₹€£,]|\bRM\b/i.test(val)) dirtyNumCount += 1;
        }
      });

      if (dateKey && !isNullishCell(r[dateKey])) {
        if (!parseSmartDate(r[dateKey])) badDateCount += 1;
      }
    });

    const totalCells = Math.max(1, scanSlice.length * keys.length);
    const issueWeight = dupCount * keys.length + nullCount + dirtyNumCount + dirtyTextCount + badDateCount;
    const healthPct = Math.max(0, Math.min(100, Math.round((1 - issueWeight / totalCells) * 1000) / 10));
    return { totalRows: rows.length, totalCols: keys.length, dupCount, nullCount, dirtyNumCount, dirtyTextCount, badDateCount, healthPct };
  }

  function renderCleanDiagnostics(rows) {
    if (!els.cleanHealthBadge || !els.cleanDiagnosticsGrid) return;
    const q = scanDataQuality(rows);
    const tone = q.healthPct >= 95 ? "var(--pine)" : q.healthPct >= 80 ? "#b88b4a" : "#a03f20";
    els.cleanHealthBadge.textContent = `Health: ${q.healthPct}% (${q.totalRows.toLocaleString("en-US")} rows × ${q.totalCols} cols)`;
    els.cleanHealthBadge.style.color = tone;

    const pills = [
      { label: "Exact Duplicates", val: q.dupCount, warn: q.dupCount > 0 },
      { label: "Null / Blank Cells", val: q.nullCount, warn: q.nullCount > 0 },
      { label: "Dirty Currency/Nums", val: q.dirtyNumCount, warn: q.dirtyNumCount > 0 },
      { label: "Extra Spaces", val: q.dirtyTextCount, warn: q.dirtyTextCount > 0 },
      { label: "Bad Dates", val: q.badDateCount, warn: q.badDateCount > 0 },
    ];
    els.cleanDiagnosticsGrid.innerHTML = pills
      .map(
        (p) =>
          `<span class="ls-mono" style="font-size:11px;padding:4px 10px;border-radius:6px;border:1px solid ${
            p.warn ? "rgba(160,63,32,0.45)" : "var(--hair)"
          };background:${p.warn ? "rgba(160,63,32,0.08)" : "var(--paper)"};color:${
            p.warn ? "#a03f20" : "var(--ink-2)"
          };">${p.label}: <strong>${p.val.toLocaleString("en-US")}</strong></span>`
      )
      .join("");
  }

  function toTitleCase(str) {
    return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
  }

  function cleanDatasetRows(rows) {
    if (!rows || !rows.length) return [];
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file");
    const dateKey = (state.rawCustomRows && els.mapDate && els.mapDate.value) || keys.find((k) => /(date|time|timestamp)/i.test(k));
    const amtKey = (state.rawCustomRows && els.mapAmount && els.mapAmount.value) || keys.find((k) => /(amount|cost|spend|sales|revenue|price|total)/i.test(k));

    const doDedupe = els.clnDedupe ? els.clnDedupe.checked : true;
    const doTrim = els.clnTrim ? els.clnTrim.checked : true;
    const doNumeric = els.clnNumeric ? els.clnNumeric.checked : true;
    const doDates = els.clnDates ? els.clnDates.checked : true;
    const doCase = els.clnCase ? els.clnCase.checked : false;
    const nullMode = (els.clnNullMode && els.clnNullMode.value) || "keep";

    // Detect numeric-ish columns (>60% parseable numbers in sample)
    const numericCols = new Set();
    if (amtKey) numericCols.add(amtKey);
    keys.forEach((k) => {
      if (k === dateKey) return;
      const nonNull = rows.slice(0, 60).map((r) => r[k]).filter((v) => !isNullishCell(v));
      if (nonNull.length >= 3) {
        const numHits = nonNull.filter((v) => toNumeric(v) !== null).length;
        if (numHits / nonNull.length >= 0.7) numericCols.add(k);
      }
    });

    const seen = new Set();
    const cleaned = [];

    for (const srcRow of rows) {
      const r = { ...srcRow };
      keys.forEach((k) => {
        let v = r[k];
        if (isNullishCell(v)) {
          r[k] = nullMode === "zero" && numericCols.has(k) ? 0 : "";
          return;
        }
        if (typeof v === "string" && doTrim) {
          v = v.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ").replace(/\s+/g, " ").trim();
        }
        if (doNumeric && numericCols.has(k) && typeof v === "string") {
          const parsed = toNumeric(v);
          if (parsed !== null) v = parsed;
        }
        if (doDates && k === dateKey) {
          const d = parseSmartDate(v);
          if (d) {
            v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          }
        }
        if (doCase && typeof v === "string" && !numericCols.has(k) && k !== dateKey && !/@|http/i.test(v)) {
          v = toTitleCase(v);
        }
        r[k] = v;
      });

      if (nullMode === "drop") {
        if ((dateKey && isNullishCell(r[dateKey])) || (amtKey && isNullishCell(r[amtKey]))) continue;
      }

      if (doDedupe) {
        const sig = keys.map((k) => String(r[k] ?? "")).join("|");
        if (seen.has(sig)) continue;
        seen.add(sig);
      }
      cleaned.push(r);
    }
    return cleaned;
  }

  if (els.toggleCleanStudioBtn && els.cleanStudioBar) {
    els.toggleCleanStudioBtn.addEventListener("click", () => {
      const isOpen = els.cleanStudioBar.style.display === "flex";
      els.cleanStudioBar.style.display = isOpen ? "none" : "flex";
      if (!isOpen) renderCleanDiagnostics(getRawDataset());
    });
  }

  if (els.applyCleanBtn) {
    els.applyCleanBtn.addEventListener("click", () => {
      const current = getRawDataset();
      const before = current.length;
      const cleaned = cleanDatasetRows(current);
      if (!cleaned.length) {
        showToast("Cleaning removed all rows — relax Null/Drop filter.");
        return;
      }
      if (!state.rawCustomRows) {
        state.rawCustomRows = cleaned;
        els.mapper.classList.add("is-open");
        els.resetBtn.style.display = "inline-block";
        populateMapper(Object.keys(cleaned[0]).filter((k) => k !== "_source_file"));
      } else {
        state.rawCustomRows = cleaned;
      }
      els.sourceTag.textContent = `Source: Cleaned (${cleaned.length.toLocaleString("en-US")} rows)`;
      runAndRender(false);
      showToast(`Cleaned ${before.toLocaleString("en-US")} → ${cleaned.length.toLocaleString("en-US")} rows & re-audited!`);
    });
  }

  if (els.downloadCleanedCsvBtn) {
    els.downloadCleanedCsvBtn.addEventListener("click", () => {
      const cleaned = cleanDatasetRows(getRawDataset()).map((r) => {
        const copy = { ...r };
        delete copy._source_file;
        return copy;
      });
      if (!cleaned.length) {
        showToast("No rows available to download.");
        return;
      }
      const csv = Papa.unparse(cleaned);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `signallens-cleaned-powerbi-${state.mode}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Downloaded cleaned CSV (${cleaned.length.toLocaleString("en-US")} rows) — Power BI & Excel ready!`);
    });
  }

  // Power Query Column Profiling
  function renderColumnProfile(rows) {
    if (!els.colProfileBody || !rows || !rows.length) return;
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file");
    const sampleRows = rows.length > 15000 ? rows.slice(0, 15000) : rows;
    const total = sampleRows.length;
    const dateKey = (state.rawCustomRows && els.mapDate && els.mapDate.value) || keys.find((k) => /(date|time|timestamp)/i.test(k));

    els.colProfileBody.innerHTML = keys
      .map((k) => {
        let nulls = 0;
        const uniq = new Set();
        const nums = [];
        const samples = [];
        sampleRows.forEach((r) => {
          const v = r[k];
          if (isNullishCell(v)) {
            nulls += 1;
          } else {
            const s = String(v).trim();
            uniq.add(s);
            if (samples.length < 3 && !samples.includes(s)) samples.push(s);
            const n = toNumeric(v);
            if (n !== null) nums.push(n);
          }
        });
        const validPct = Math.round(((total - nulls) / total) * 1000) / 10;
        const isNum = nums.length > 0 && nums.length >= (total - nulls) * 0.7 && k !== dateKey;
        const isDate = k === dateKey || (/(date|time)/i.test(k) && samples.some((s) => !Number.isNaN(new Date(s.replace(" ", "T")).getTime())));
        const dtype = isDate ? "Date" : isNum ? "Number" : "Text";
        let statsText = samples.join(" · ");
        if (isNum && nums.length) {
          let min = nums[0], max = nums[0], sum = 0;
          nums.forEach((n) => {
            if (n < min) min = n;
            if (n > max) max = n;
            sum += n;
          });
          const mean = sum / nums.length;
          statsText = `Min: ${min.toLocaleString("en-US", { maximumFractionDigits: 2 })} · Max: ${max.toLocaleString("en-US", { maximumFractionDigits: 2 })} · Avg: ${mean.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
        }
        return `<tr>
          <td><strong>${esc(k)}</strong></td>
          <td class="ls-mono">${dtype}</td>
          <td class="ls-mono">${validPct}%</td>
          <td class="ls-mono">${nulls.toLocaleString("en-US")}</td>
          <td class="ls-mono">${uniq.size.toLocaleString("en-US")}</td>
          <td class="ls-mono" style="font-size:11.5px;color:var(--ink-2);">${esc(statsText)}</td>
        </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // STATISTICAL DISTRIBUTION & OUTLIER WORKBENCH
  // =========================================================================
  function getNumericCols(rows) {
    if (!rows || !rows.length) return [];
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file" && !isIdColumnName(k));
    const sample = rows.slice(0, 80);
    return keys.filter((k) => {
      const vals = sample.map((r) => r[k]).filter((v) => v !== null && v !== undefined && v !== "");
      return vals.length && vals.every((v) => toNumeric(v) !== null);
    });
  }

  function renderStatsPanel(rows) {
    if (!els.statsGrid || !rows || !rows.length) return;
    const numCols = getNumericCols(rows);
    if (!numCols.length) {
      els.statsGrid.innerHTML = `<div class="ls-kpi"><div class="ls-kpi-label">No Numeric Columns</div><div class="ls-kpi-val">N/A</div></div>`;
      return;
    }

    const defaultAmt =
      (state.rawCustomRows && els.mapAmount && els.mapAmount.value) ||
      numCols.find((c) => /(amount|cost|spend|sales|revenue|price|total)/i.test(c)) ||
      numCols[0];
    const prev = els.statsColSel.value;
    const activeCol = numCols.includes(prev) ? prev : defaultAmt;
    els.statsColSel.innerHTML = numCols
      .map((c) => `<option value="${esc(c)}"${c === activeCol ? " selected" : ""}>${esc(prettyLabel(c))}</option>`)
      .join("");

    const vals = [];
    rows.forEach((r) => {
      const n = toNumeric(r[activeCol]);
      if (n !== null) vals.push(n);
    });
    if (!vals.length) return;
    vals.sort((a, b) => a - b);

    const n = vals.length;
    const sum = vals.reduce((s, v) => s + v, 0);
    const mean = sum / n;
    const quantile = (p) => {
      const pos = (n - 1) * p;
      const base = Math.floor(pos);
      const rest = pos - base;
      return vals[base + 1] !== undefined ? vals[base] + rest * (vals[base + 1] - vals[base]) : vals[base];
    };
    const q1 = quantile(0.25);
    const medianVal = quantile(0.5);
    const q3 = quantile(0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const outliers = vals.filter((v) => v < lowerFence || v > upperFence).length;
    const outlierPct = ((outliers / n) * 100).toFixed(1);

    let m2 = 0;
    let m3 = 0;
    let m4 = 0;
    vals.forEach((v) => {
      const d = v - mean;
      m2 += d * d;
      m3 += d * d * d;
      m4 += d * d * d * d;
    });
    const variance = n > 1 ? m2 / (n - 1) : 0;
    const sd = Math.sqrt(variance);
    const cvPct = mean !== 0 ? ((sd / Math.abs(mean)) * 100).toFixed(1) : "0";
    const skewness = sd > 0 ? (m3 / n) / Math.pow(sd, 3) : 0;
    const kurtosis = sd > 0 ? (m4 / n) / Math.pow(sd, 4) - 3 : 0;

    const fmtN = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2));
    const cards = [
      { label: "Mean vs Median", val: `${fmtN(mean)} / ${fmtN(medianVal)}`, sub: `n = ${n.toLocaleString("en-US")} valid` },
      { label: "Std Deviation (SD)", val: fmtN(sd), sub: `CV: ${cvPct}% variability` },
      { label: "IQR (Q1 → Q3)", val: `${fmtN(q1)} – ${fmtN(q3)}`, sub: `Spread (IQR): ${fmtN(iqr)}` },
      { label: "Min → Max Range", val: `${fmtN(vals[0])} – ${fmtN(vals[n - 1])}`, sub: `Range: ${fmtN(vals[n - 1] - vals[0])}` },
      { label: "Skewness / Kurtosis", val: `${skewness.toFixed(2)} / ${kurtosis.toFixed(2)}`, sub: skewness > 0.5 ? "Right-skewed tail" : skewness < -0.5 ? "Left-skewed tail" : "Near symmetric" },
      { label: "Tukey IQR Outliers", val: `${outlierPct}%`, sub: `${outliers.toLocaleString("en-US")} outside [${fmtN(lowerFence)}, ${fmtN(upperFence)}]`, highlight: Number(outlierPct) >= 5 },
    ];

    els.statsGrid.innerHTML = cards
      .map(
        (c) => `
        <article class="ls-kpi ${c.highlight ? "is-alert" : ""}">
          <div class="ls-kpi-label">${esc(c.label)}</div>
          <div class="ls-kpi-val" style="font-size:clamp(1.1rem,1.45vw,1.45rem);">${esc(c.val)}</div>
          <div class="ls-kpi-sub">${esc(c.sub)}</div>
        </article>`
      )
      .join("");

    const skewText =
      skewness > 0.5
        ? "Right-skewed distribution (high-value tail pulls Mean above Median — Median is a safer typical benchmark)."
        : skewness < -0.5
        ? "Left-skewed distribution (low-value tail pulls Mean below Median)."
        : "Balanced near-symmetric distribution (Mean and Median align closely).";
    els.statsInterpretation.textContent = `Analyst Summary (${prettyLabel(activeCol)}): ${skewText} ${outliers} statistical outliers (${outlierPct}%) fall outside the 1.5×IQR Tukey fences.`;
  }

  // =========================================================================
  // A/B HYPOTHESIS TESTING WORKBENCH (WELCH'S TWO-SAMPLE T-TEST)
  // =========================================================================
  function normalCdf(z) {
    // Abramowitz & Stegun 7.1.26 approximation for standard normal CDF
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
    const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }

  function renderAbPanel(rows, rebuildSelectors) {
    if (!els.abResultGrid || !rows || !rows.length) return;
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file" && !isIdColumnName(k));
    const numCols = getNumericCols(rows);
    const dimCols = keys.filter((k) => {
      if (numCols.includes(k) || isDateLike(rows[0][k])) return false;
      const uniq = new Set(rows.slice(0, 1000).map((r) => String(r[k] ?? "").trim()).filter(Boolean));
      return uniq.size >= 2 && uniq.size <= 30;
    });

    if (!dimCols.length || !numCols.length) {
      els.abResultGrid.innerHTML = `<div class="ls-kpi"><div class="ls-kpi-label">Insufficient Dimensions</div><div class="ls-kpi-val">N/A</div></div>`;
      return;
    }

    if (rebuildSelectors) {
      const prevDim = els.abDimSel.value;
      const activeDim = dimCols.includes(prevDim) ? prevDim : dimCols[0];
      els.abDimSel.innerHTML = dimCols
        .map((c) => `<option value="${esc(c)}"${c === activeDim ? " selected" : ""}>${esc(prettyLabel(c))}</option>`)
        .join("");

      const defaultAmt =
        (state.rawCustomRows && els.mapAmount && els.mapAmount.value) ||
        numCols.find((c) => /(amount|cost|spend|sales|revenue|price|total)/i.test(c)) ||
        numCols[0];
      const prevMet = els.abMetricSel.value;
      const activeMet = numCols.includes(prevMet) ? prevMet : defaultAmt;
      els.abMetricSel.innerHTML = numCols
        .map((c) => `<option value="${esc(c)}"${c === activeMet ? " selected" : ""}>${esc(prettyLabel(c))}</option>`)
        .join("");
    }

    const dimCol = els.abDimSel.value || dimCols[0];
    const metricCol = els.abMetricSel.value || numCols[0];

    const freq = new Map();
    rows.forEach((r) => {
      const v = String(r[dimCol] ?? "").trim();
      if (v) freq.set(v, (freq.get(v) || 0) + 1);
    });
    const groups = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).map(([g]) => g);

    if (rebuildSelectors || !groups.includes(els.abGroupASel.value) || !groups.includes(els.abGroupBSel.value)) {
      const gA = groups[0] || "";
      const gB = groups[1] || groups[0] || "";
      els.abGroupASel.innerHTML = groups.map((g) => `<option value="${esc(g)}"${g === gA ? " selected" : ""}>${esc(g)}</option>`).join("");
      els.abGroupBSel.innerHTML = groups.map((g) => `<option value="${esc(g)}"${g === gB ? " selected" : ""}>${esc(g)}</option>`).join("");
    }

    const groupA = els.abGroupASel.value;
    const groupB = els.abGroupBSel.value;
    const arrA = [];
    const arrB = [];
    rows.forEach((r) => {
      const g = String(r[dimCol] ?? "").trim();
      const val = toNumeric(r[metricCol]);
      if (val === null) return;
      if (g === groupA) arrA.push(val);
      if (g === groupB) arrB.push(val);
    });

    const statsOf = (arr) => {
      const n = arr.length;
      if (!n) return { n: 0, mean: 0, var: 0 };
      const mean = arr.reduce((s, v) => s + v, 0) / n;
      const v = n > 1 ? arr.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0;
      return { n, mean, var: v };
    };
    const sA = statsOf(arrA);
    const sB = statsOf(arrB);

    if (sA.n < 2 || sB.n < 2 || groupA === groupB) {
      els.abResultGrid.innerHTML = `<div class="ls-kpi"><div class="ls-kpi-label">Select Two Distinct Groups</div><div class="ls-kpi-val">n ≥ 2</div><div class="ls-kpi-sub">Group A: ${sA.n} · Group B: ${sB.n}</div></div>`;
      els.abVerdictBox.textContent = "Pick two different groups with at least 2 numeric observations each to run Welch's t-test.";
      return;
    }

    const diff = sB.mean - sA.mean;
    const liftPct = sA.mean !== 0 ? (diff / Math.abs(sA.mean)) * 100 : 0;
    const se = Math.sqrt(sA.var / sA.n + sB.var / sB.n);
    const tStat = se > 0 ? diff / se : 0;
    const pVal = se > 0 ? Math.min(1, Math.max(0.00001, 2 * (1 - normalCdf(Math.abs(tStat))))) : 1;
    const ciLow = diff - 1.96 * se;
    const ciHigh = diff + 1.96 * se;
    const pooledSd = Math.sqrt(((sA.n - 1) * sA.var + (sB.n - 1) * sB.var) / (sA.n + sB.n - 2));
    const cohensD = pooledSd > 0 ? Math.abs(diff) / pooledSd : 0;
    const isSig = pVal < 0.05;

    const fmtM = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2));
    const abCards = [
      { label: `Control (A): ${groupA}`, val: fmtM(sA.mean), sub: `n = ${sA.n.toLocaleString("en-US")}` },
      { label: `Variant (B): ${groupB}`, val: fmtM(sB.mean), sub: `n = ${sB.n.toLocaleString("en-US")}` },
      { label: "Relative Lift (B vs A)", val: `${liftPct >= 0 ? "+" : ""}${liftPct.toFixed(1)}%`, sub: `Diff: ${diff >= 0 ? "+" : ""}${fmtM(diff)}` },
      { label: "Welch t-Stat / Cohen's d", val: `${tStat.toFixed(2)} / ${cohensD.toFixed(2)}`, sub: cohensD >= 0.5 ? "Medium-Large effect" : "Small effect size" },
      { label: "p-Value (α = 0.05)", val: pVal < 0.001 ? "< 0.001" : pVal.toFixed(4), sub: isSig ? "Significant difference" : "Not significant", highlight: isSig },
      { label: "95% Confidence Interval", val: `[${fmtM(ciLow)}, ${fmtM(ciHigh)}]`, sub: "Mean difference range" },
    ];

    els.abResultGrid.innerHTML = abCards
      .map(
        (c) => `
        <article class="ls-kpi ${c.highlight ? "is-alert" : ""}">
          <div class="ls-kpi-label">${esc(c.label)}</div>
          <div class="ls-kpi-val" style="font-size:clamp(1.05rem,1.35vw,1.35rem);">${esc(c.val)}</div>
          <div class="ls-kpi-sub">${esc(c.sub)}</div>
        </article>`
      )
      .join("");

    els.abVerdictBox.style.background = isSig ? "rgba(47, 93, 80, 0.08)" : "var(--paper)";
    els.abVerdictBox.style.color = isSig ? "var(--pine)" : "var(--ink)";
    els.abVerdictBox.textContent = isSig
      ? `Statistically Significant (p = ${pVal < 0.001 ? "< 0.001" : pVal.toFixed(4)} < 0.05): "${groupB}" outperforms/differs from "${groupA}" on ${prettyLabel(metricCol)} by ${liftPct >= 0 ? "+" : ""}${liftPct.toFixed(1)}% (95% CI: [${fmtM(ciLow)}, ${fmtM(ciHigh)}]).`
      : `Not Statistically Significant (p = ${pVal.toFixed(4)} >= 0.05): Observed ${liftPct >= 0 ? "+" : ""}${liftPct.toFixed(1)}% difference between "${groupB}" and "${groupA}" is within normal sampling noise.`;
  }

  if (els.toggleColProfileBtn && els.colProfileBar) {
    els.toggleColProfileBtn.addEventListener("click", () => {
      const isOpen = els.colProfileBar.style.display === "flex";
      els.colProfileBar.style.display = isOpen ? "none" : "flex";
      if (!isOpen) renderColumnProfile(getRawDataset());
    });
  }

  if (els.toggleStatsBtn && els.statsBar) {
    els.toggleStatsBtn.addEventListener("click", () => {
      const isOpen = els.statsBar.style.display === "flex";
      els.statsBar.style.display = isOpen ? "none" : "flex";
      if (!isOpen) renderStatsPanel(applyDynamicFilters(getRawDataset()));
    });
  }

  if (els.statsColSel) {
    els.statsColSel.addEventListener("change", () => {
      renderStatsPanel(applyDynamicFilters(getRawDataset()));
    });
  }

  if (els.toggleAbBtn && els.abBar) {
    els.toggleAbBtn.addEventListener("click", () => {
      const isOpen = els.abBar.style.display === "flex";
      els.abBar.style.display = isOpen ? "none" : "flex";
      if (!isOpen) renderAbPanel(applyDynamicFilters(getRawDataset()), true);
    });
  }

  if (els.abDimSel) {
    els.abDimSel.addEventListener("change", () => renderAbPanel(applyDynamicFilters(getRawDataset()), true));
  }
  [els.abGroupASel, els.abGroupBSel, els.abMetricSel].forEach((sel) => {
    if (sel) sel.addEventListener("change", () => renderAbPanel(applyDynamicFilters(getRawDataset()), false));
  });

  // =========================================================================
  // PROJECT REQUIREMENT DOC (PRD) -> SCHEMA, CHARTS & 10K DUMMY STUDIO
  // =========================================================================
  let lastPrdBlueprint = null;

  function analyzePrdText(rawText, rowTarget, tableTarget) {
    const t = String(rawText || "").toLowerCase();
    const numRows = Math.max(1000, Math.min(50000, Number(rowTarget) || 10000));
    const numTables = Math.max(1, Math.min(100, Number(tableTarget) || 5));

    let domain = "Retail & E-Commerce";
    let currency = "$";
    if (/(inr|rupee|₹|india|gst|upi)/i.test(t)) currency = "₹";
    else if (/(rm\b|myr|malaysia)/i.test(t)) currency = "RM";

    if (/(loan|bank|credit|invoice|finance|payment|fraud|aml)/i.test(t)) domain = "Finance & Risk";
    else if (/(patient|hospital|clinic|medical|health|diagnosis|treatment)/i.test(t)) domain = "Healthcare & RCM";
    else if (/(cloud|aws|server|backup|sla|mttr|incident|devops|uptime)/i.test(t)) domain = "CloudOps & Reliability";
    else if (/(employee|hr|attrition|salary|workforce|hiring)/i.test(t)) domain = "HR & Workforce";

    const hasGeo = /(region|country|city|state|location|branch|territory|map|geo)/i.test(t);
    const hasFunnel = /(funnel|conversion|stage|signup|checkout|lead|click|bounce)/i.test(t);
    const hasAb = /(a\/b|ab test|variant|control|experiment|channel|campaign)/i.test(t);
    const hasChurn = /(churn|retention|cancel|renewal|subscription|clv|ltv)/i.test(t);

    const metricName =
      domain === "Finance & Risk"
        ? "Amount"
        : domain === "Healthcare & RCM"
        ? "Treatment_Cost"
        : domain === "CloudOps & Reliability"
        ? "Cost_USD"
        : domain === "HR & Workforce"
        ? "Monthly_Salary"
        : "Revenue";

    const entityName =
      domain === "Finance & Risk"
        ? "Vendor_Or_Product"
        : domain === "Healthcare & RCM"
        ? "Department"
        : domain === "CloudOps & Reliability"
        ? "Service"
        : domain === "HR & Workforce"
        ? "Department"
        : "Product_Category";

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

    const charts = [
      `1. Monthly / Quarterly ${prettyLabel(metricName)} Trend (Time Intelligence Curve)`,
      `2. Top ${prettyLabel(entityName)} Performance & Variance (Horizontal Bar)`,
      `3. ${prettyLabel(entityName)} Share Breakdown (Donut Chart)`,
      `4. ${prettyLabel(metricName)} Outlier & Anomaly Scatter`,
    ];
    if (hasGeo) charts.push("5. Interactive Geo Bubble Map (Region / City / Country)");
    if (hasFunnel) charts.push("6. Stage / Conversion Funnel");
    if (hasAb) charts.push("7. Welch's A/B Hypothesis Test (Control vs Variant p-Value)");
    if (hasChurn) charts.push("8. Retention & Cohort Decay Curve");
    charts.push("9. Tukey IQR Statistics (Mean, Median, SD, Skewness, Outliers)");

    // Build 1 to 100 tables Star Schema plan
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

    return { domain, currency, numRows, numTables, metricName, entityName, columns, charts, tablesPlan, hasGeo, hasFunnel, hasAb };
  }

  function generateDummyRows(bp) {
    const entitiesByDomain = {
      "Finance & Risk": ["Cloud Vendor A", "Logistics Partner", "Enterprise SaaS", "Payment Gateway", "Advisory Ops"],
      "Healthcare & RCM": ["Cardiology", "Orthopedics", "Outpatient", "Diagnostics", "Emergency"],
      "CloudOps & Reliability": ["Compute-EC2", "Storage-S3", "Managed-RDS", "Serverless-API", "Backup-Vault"],
      "HR & Workforce": ["Engineering", "Sales", "Data & BI", "Operations", "Customer Success"],
      "Retail & E-Commerce": ["Electronics", "Apparel", "Home & Kitchen", "Beauty", "Sports"],
    };
    const entities = entitiesByDomain[bp.domain] || entitiesByDomain["Retail & E-Commerce"];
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

# 1. Dimension Tables
dim_entity = pd.DataFrame({
    "EntityKey": range(1, 6),
    "${bp.entityName}": ["Segment_A", "Segment_B", "Segment_C", "Segment_D", "Segment_E"]
})
dim_geo = pd.DataFrame({
    "GeoKey": range(1, 7),
    "Region_City": ["Mumbai", "Delhi", "Bengaluru", "London", "New York", "Singapore"]
})

if N_FILES >= 2:
    dim_entity.to_csv(f"{OUT_DIR}/dim_entity.csv", index=False)
if N_FILES >= 3:
    dim_geo.to_csv(f"{OUT_DIR}/dim_geo.csv", index=False)

# 2. Partitioned Fact Tables (Total ${bp.numRows} rows across remaining files)
fact_files = max(1, N_FILES - 2 if N_FILES >= 3 else N_FILES)
chunk = math.ceil(N_ROWS / fact_files)
dates = pd.date_range("2025-01-01", periods=365, freq="D")

for p in range(fact_files):
    rows_n = min(chunk, N_ROWS - p * chunk)
    if rows_n <= 0:
        break
    df = pd.DataFrame({
        "Record_ID": [f"REC_{p}_{i:06d}" for i in range(rows_n)],
        "Transaction_Date": np.random.choice(dates, size=rows_n).astype(str),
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
      { label: "Recommended Files", val: `${bp.numTables} CSV(s)`, sub: bp.numTables > 1 ? "Star Schema (Fact + Dims)" : "Single Flat Fact Table" },
      { label: "Dummy Sample Size", val: `${(bp.numRows / 1000).toFixed(0)}K rows`, sub: "100% client-safe synthetic" },
      { label: "Schema Columns", val: `${bp.columns.length} cols`, sub: "PK, Date, Geo, Experiment, Metric" },
      { label: "Recommended Charts", val: `${bp.charts.length} visuals`, sub: "Auto-mapped to SignalLens" },
      { label: "AI API Cost", val: "₹0", sub: "100% deterministic in-browser" },
    ]
      .map(
        (k) => `
        <article class="ls-kpi">
          <div class="ls-kpi-label">${esc(k.label)}</div>
          <div class="ls-kpi-val" style="font-size:clamp(1.1rem,1.45vw,1.45rem);">${esc(k.val)}</div>
          <div class="ls-kpi-sub">${esc(k.sub)}</div>
        </article>`
      )
      .join("");

    els.prdSchemaBox.textContent = [
      `=== RECOMMENDED TABLES (${bp.numTables} FILE PLAN) ===`,
      ...bp.tablesPlan,
      "",
      `=== FACT TABLE COLUMNS (${bp.columns.length}) ===`,
      ...bp.columns.map((c) => `- ${c.name} : ${c.type}`),
      "",
      `=== RECOMMENDED CHARTS & ANALYTICS ===`,
      ...bp.charts,
    ].join("\n");

    els.prdPyBox.textContent = buildPythonFakerScript(bp);
    showToast(`PRD analyzed: ${bp.domain} · ${bp.numTables} files · ${bp.numRows.toLocaleString("en-US")} dummy rows ready.`);
  }

  if (els.togglePrdBtn && els.prdBar) {
    els.togglePrdBtn.addEventListener("click", () => {
      const isOpen = els.prdBar.style.display === "flex";
      els.prdBar.style.display = isOpen ? "none" : "flex";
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
    els.prdFileInput.addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const lower = f.name.toLowerCase();
      els.prdInputText.value = `Extracting text from ${f.name}...`;
      try {
        if (lower.endsWith(".pdf")) {
          if (typeof pdfjsLib === "undefined") {
            throw new Error("PDF.js library failed to load.");
          }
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
          els.prdInputText.value = pages.join("\n\n").trim();
        } else if (lower.endsWith(".docx")) {
          if (typeof mammoth === "undefined") {
            throw new Error("Mammoth DOCX library failed to load.");
          }
          const buf = await f.arrayBuffer();
          const res = await mammoth.extractRawText({ arrayBuffer: buf });
          els.prdInputText.value = (res.value || "").trim();
        } else if (lower.endsWith(".doc")) {
          // Legacy binary .doc fallback: extract readable ASCII text runs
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
          els.prdInputText.value = out.replace(/\s{2,}/g, " ").trim() || "";
          if (!els.prdInputText.value) {
            showToast("Legacy binary .doc could not be parsed cleanly — save as .docx or .pdf for best results.");
          }
        } else {
          els.prdInputText.value = await f.text();
        }
        if (els.prdInputText.value) {
          runPrdAnalysis();
          showToast(`Parsed ${f.name} (${els.prdInputText.value.length.toLocaleString("en-US")} chars)`);
        }
      } catch (err) {
        els.prdInputText.value = "";
        showToast(`Could not read ${f.name}: ${err && err.message ? err.message : "Unsupported format"}`);
      }
    });
  }

  if (els.analyzePrdBtn) {
    els.analyzePrdBtn.addEventListener("click", runPrdAnalysis);
  }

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

  if (els.loadPrdLiveBtn) {
    els.loadPrdLiveBtn.addEventListener("click", () => {
      if (!lastPrdBlueprint) return;
      const rows = generateDummyRows(lastPrdBlueprint);
      const headers = Object.keys(rows[0]);
      state.uploadedTables = [{ name: `prd_dummy_${lastPrdBlueprint.numRows}.csv`, rows, fields: headers }];
      els.factPickerWrap.style.display = "none";
      activateFactTable(0);
      showToast(`Loaded ${rows.length.toLocaleString("en-US")} dummy rows into SignalLens!`);
    });
  }

  if (els.exportPdfBtn) {
    els.exportPdfBtn.addEventListener("click", () => {
      showToast("Preparing full Executive PDF (including Extra KPIs & Charts)...");
      const restoreKpis = !state.showMoreKpis && els.extraKpiGrid && els.extraKpiGrid.children.length > 0;
      const restoreCharts = !state.showMoreCharts && els.extraChartsGrid;
      if (restoreKpis) els.extraKpiGrid.style.display = "grid";
      if (restoreCharts) {
        els.extraChartsGrid.style.display = "grid";
        setTimeout(() => {
          if (state.dayChart) state.dayChart.resize();
          if (state.paretoChart) state.paretoChart.resize();
        }, 40);
      }
      const cleanup = () => {
        if (restoreKpis && !state.showMoreKpis) els.extraKpiGrid.style.display = "none";
        if (restoreCharts && !state.showMoreCharts) els.extraChartsGrid.style.display = "none";
        window.removeEventListener("afterprint", cleanup);
      };
      window.addEventListener("afterprint", cleanup);
      setTimeout(() => {
        window.print();
        setTimeout(cleanup, 400);
      }, 220);
    });
  }

  // Boot: honor explicit ?mode= deep-links, otherwise restore active custom dataset across Page 1 <-> Page 2 <-> Page 3
  (async function boot() {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get("mode");
    const forceStore = params.get("source") === "store";

    if (!forceStore && VALID_MODES.includes(urlMode)) {
      setMode(urlMode);
      return;
    }

    if (window.SignalLensStore) {
      const saved = await window.SignalLensStore.loadActiveDataset();
      if (saved && saved.isCustom && saved.rows && saved.rows.length) {
        state.uploadedTables = [{ name: saved.name || "Restored_Dataset.csv", rows: saved.rows, fields: saved.headers || Object.keys(saved.rows[0]) }];
        state.restoredRelations = saved.relations || [];
        state.restoredTablesMeta = saved.tablesMeta || [];
        state.skipNextStoreSave = true;
        if (els.factPickerWrap) els.factPickerWrap.style.display = "none";
        syncNavLinks(true);
        activateFactTable(0);
        if (els.toggleJoinModelBtn && state.restoredTablesMeta.length > 1) {
          els.toggleJoinModelBtn.style.display = "inline-flex";
          els.toggleJoinModelBtn.textContent = `Star Schema (1:N · ${state.restoredRelations.length}) ↗`;
        }
        return;
      }
    }
    setMode(getInitialMode());
  })();
})();
