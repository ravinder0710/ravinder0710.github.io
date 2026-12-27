/**
 * SignalLens Universal Auto Dim_Date Calendar Builder & 1:N Joiner
 * Equivalent to Power BI's CALENDARAUTO() + Mark as Date Table + 1:N Relationship.
 *
 * 1. Scans the active Fact table for valid date columns (YYYY-MM-DD, DD/MM/YYYY, YYYYMMDD DateKey, etc.)
 * 2. Detects exact min..max valid range (ignores <1990 / >currentYear+5 outliers)
 * 3. Generates a continuous zero-gap Kimball Dim_Date table (16 Power BI-ready columns)
 * 4. Joins Dim_Date [1] -> Main Fact [Infinity] on the exact matching column (with 100% valid-date match)
 * 5. Provides 1-click "Download Dim_Date.csv" for direct use in Power BI / SQL / Excel.
 */
(function (global) {
  "use strict";

  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MAX_CALENDAR_DAYS = 5479; // ~15 years safety cap

  let lastCalendar = null;

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseValidDate(val) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") return null;
    const s = String(val).trim();
    if (!s) return null;
    let d = null;
    // YYYYMMDD integer/string key (e.g. 20250101)
    if (/^\d{8}$/.test(s)) {
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(4, 6));
      const day = Number(s.slice(6, 8));
      if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && day >= 1 && day <= 31) {
        d = new Date(y, m - 1, day);
      }
    } else if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s)) {
      const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    } else if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(s)) {
      const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      const p1 = Number(m[1]);
      const p2 = Number(m[2]);
      const yr = Number(m[3]);
      const day = p1 > 12 ? p1 : p2 > 12 ? p2 : p1;
      const mon = p1 > 12 ? p2 : p2 > 12 ? p1 : p2;
      d = new Date(yr, mon - 1, day);
    } else if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s) || /^\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s)) {
      d = new Date(s);
    }
    if (!d || Number.isNaN(d.getTime())) return null;
    const yr = d.getFullYear();
    const maxYr = new Date().getFullYear() + 5;
    if (yr < 1990 || yr > maxYr) return null;
    return new Date(yr, d.getMonth(), d.getDate());
  }

  function toYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function toDateKey(d) {
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  function getIsoWeek(d) {
    const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    return Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
  }

  function detectDateColumns(rows) {
    if (!rows || !rows.length) return [];
    const keys = Object.keys(rows[0]).filter((k) => k && k !== "_source_file");
    const sample = rows.slice(0, 120);
    const found = [];
    for (const k of keys) {
      const low = k.toLowerCase();
      if (/(over\s*time|overtime|monthly|daily|hourly|income|salary|rate|years|age|emp\s*no|employee\s*num|dob|birth)/i.test(low)) {
        continue;
      }
      const isDateKeyName = /^(datekey|date_key|orderdatekey|saledatekey)$/i.test(k.trim());
      let valid = 0;
      let nonEmpty = 0;
      for (const r of sample) {
        const v = r[k];
        if (v === null || v === undefined || v === "") continue;
        nonEmpty++;
        const s = String(v).trim();
        if (isDateKeyName && /^\d{8}$/.test(s) && parseValidDate(s)) valid++;
        else if (!/^\d+$/.test(s) && parseValidDate(s)) valid++;
      }
      if (nonEmpty > 0 && valid / nonEmpty >= 0.5) {
        found.push(k);
      }
    }
    return found;
  }

  function buildDimDateRows(minDate, maxDate, padFullYear) {
    const start = padFullYear
      ? new Date(minDate.getFullYear(), 0, 1)
      : new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate());
    const end = padFullYear
      ? new Date(maxDate.getFullYear(), 11, 31)
      : new Date(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());

    const totalDays = Math.round((end - start) / 86400000) + 1;
    const cappedEnd = totalDays > MAX_CALENDAR_DAYS
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + MAX_CALENDAR_DAYS - 1)
      : end;

    const dimRows = [];
    const byDateKey = new Map();
    const byYmd = new Map();
    const cur = new Date(start);
    while (cur <= cappedEnd) {
      const y = cur.getFullYear();
      const mIdx = cur.getMonth();
      const mNum = mIdx + 1;
      const qNum = Math.ceil(mNum / 3);
      const dow = cur.getDay(); // 0=Sun..6=Sat
      const dowMon = dow === 0 ? 7 : dow;
      const ymd = toYmd(cur);
      const dk = toDateKey(cur);
      const ym = `${y}-${String(mNum).padStart(2, "0")}`;
      const row = {
        DateKey: dk,
        Date: ymd,
        Year: y,
        QuarterNum: qNum,
        Quarter: `Q${qNum}`,
        YearQuarter: `${y}-Q${qNum}`,
        MonthNum: mNum,
        MonthName: MONTH_NAMES[mIdx],
        MonthShort: MONTH_SHORT[mIdx],
        YearMonth: ym,
        MonthYearLabel: `${MONTH_SHORT[mIdx]} ${y}`,
        WeekOfYear: getIsoWeek(cur),
        Day: cur.getDate(),
        DayOfWeekNum: dowMon,
        DayOfWeek: DAY_NAMES[dow],
        IsWeekend: dow === 0 || dow === 6 ? "Yes" : "No",
      };
      dimRows.push(row);
      byDateKey.set(String(dk), row);
      byYmd.set(ymd, row);
      cur.setDate(cur.getDate() + 1);
    }

    return {
      rows: dimRows,
      byDateKey,
      byYmd,
      startDate: toYmd(start),
      endDate: toYmd(cappedEnd),
      capped: totalDays > MAX_CALENDAR_DAYS,
    };
  }

  /**
   * Builds continuous Dim_Date from Fact rows & performs strict 1:N Left-Join
   * on the exact selected date column. Zero duplicate fan-out.
   */
  function buildAndJoin(factRows, factName, chosenCol, padFullYear) {
    if (!factRows || !factRows.length) return null;
    const dateCols = detectDateColumns(factRows);
    const activeCol = chosenCol && dateCols.includes(chosenCol)
      ? chosenCol
      : dateCols.find((c) => /^(orderdate|saledate|transaction_?date|issue_?date|date|timestamp|datekey)$/i.test(c.trim())) || dateCols[0] || "";
    if (!activeCol) return { activeCol: "", dateCols: [], calendar: null, matchPct: 0, matched: 0, outliers: 0 };

    let minMs = Infinity;
    let maxMs = -Infinity;
    let outliers = 0;
    const isIntKeyCol = /^(datekey|date_key)$/i.test(activeCol.trim());

    for (let i = 0; i < factRows.length; i++) {
      const raw = factRows[i][activeCol];
      if (raw === null || raw === undefined || raw === "") continue;
      const d = parseValidDate(raw);
      if (!d) { outliers++; continue; }
      const t = d.getTime();
      if (t < minMs) minMs = t;
      if (t > maxMs) maxMs = t;
    }

    if (minMs === Infinity || maxMs === -Infinity) {
      return { activeCol, dateCols, calendar: null, matchPct: 0, matched: 0, outliers };
    }

    const cal = buildDimDateRows(new Date(minMs), new Date(maxMs), padFullYear !== false);
    const existingKeys = new Set(Object.keys(factRows[0]).map((k) => k.toLowerCase()));
    const enrichFields = ["YearMonth", "Quarter", "YearQuarter", "MonthShort", "DayOfWeek", "IsWeekend"].filter(
      (f) => !existingKeys.has(f.toLowerCase())
    );

    let matched = 0;
    let nonEmpty = 0;
    for (let i = 0; i < factRows.length; i++) {
      const r = factRows[i];
      const raw = r[activeCol];
      if (raw === null || raw === undefined || raw === "") continue;
      nonEmpty++;
      const d = parseValidDate(raw);
      if (!d) continue;
      const lookup = isIntKeyCol ? cal.byDateKey.get(String(toDateKey(d))) : cal.byYmd.get(toYmd(d));
      if (lookup) {
        matched++;
        for (let j = 0; j < enrichFields.length; j++) {
          const ef = enrichFields[j];
          r[ef] = lookup[ef];
        }
      }
    }

    const matchPct = nonEmpty > 0 ? Math.round((matched / nonEmpty) * 1000) / 10 : 0;
    const dimKey = isIntKeyCol ? "DateKey" : "Date";
    const relation = {
      dimName: "Dim_Date (Auto)",
      factName: factName || "Fact",
      dimKey,
      factKey: activeCol,
      cardinality: "1:N",
      matchedRows: matched,
      totalFactRows: factRows.length,
      matchPct,
      addedCols: enrichFields.length,
      isAutoCalendar: true,
    };

    lastCalendar = { ...cal, activeCol, dimKey, factName, matchPct, matched, nonEmpty, outliers, dateCols, enrichFields, relation };
    return lastCalendar;
  }

  function downloadCsv() {
    if (!lastCalendar || !lastCalendar.rows.length || typeof Papa === "undefined") return;
    const csv = Papa.unparse(lastCalendar.rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Dim_Date_${lastCalendar.startDate}_to_${lastCalendar.endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function computeTimeIntelligence(factRows, activeCol, amtCol, cal) {
    if (!factRows || !factRows.length || !activeCol || !amtCol || !cal || !cal.rows.length) return null;
    const byYmd = new Map();
    const byYm = new Map();
    const byYq = new Map();
    const byYr = new Map();
    let wkdaySum = 0, wkdayDays = 0, wkendSum = 0, wkendDays = 0;

    const toNum = (v) => {
      if (v === null || v === undefined || v === "" || typeof v === "boolean") return 0;
      if (typeof v === "number") return Number.isFinite(v) ? v : 0;
      const n = Number(String(v).replace(/[^0-9.-]/g, ""));
      return Number.isFinite(n) ? n : 0;
    };

    for (let i = 0; i < factRows.length; i++) {
      const r = factRows[i];
      const d = parseValidDate(r[activeCol]);
      if (!d) continue;
      const ymd = toYmd(d);
      const val = toNum(r[amtCol]);
      byYmd.set(ymd, (byYmd.get(ymd) || 0) + val);
      const ym = ymd.slice(0, 7);
      byYm.set(ym, (byYm.get(ym) || 0) + val);
      const q = `${d.getFullYear()}-Q${Math.ceil((d.getMonth() + 1) / 3)}`;
      byYq.set(q, (byYq.get(q) || 0) + val);
      const yr = String(d.getFullYear());
      byYr.set(yr, (byYr.get(yr) || 0) + val);
    }

    // Walk continuous calendar spine to count true zero-activity days & weekday/weekend daily run-rates
    let activeDays = 0;
    let zeroDays = 0;
    for (let i = 0; i < cal.rows.length; i++) {
      const cr = cal.rows[i];
      const v = byYmd.get(cr.Date) || 0;
      if (byYmd.has(cr.Date)) activeDays++;
      else zeroDays++;
      if (cr.IsWeekend === "Yes") { wkendSum += v; wkendDays++; }
      else { wkdaySum += v; wkdayDays++; }
    }

    const months = Array.from(byYm.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const quarters = Array.from(byYq.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const years = Array.from(byYr.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    const latestM = months[months.length - 1];
    const prevM = months.length >= 2 ? months[months.length - 2] : null;
    const momPct = prevM && prevM[1] !== 0 ? ((latestM[1] - prevM[1]) / Math.abs(prevM[1])) * 100 : null;

    const latestQ = quarters[quarters.length - 1];
    const prevQ = quarters.length >= 2 ? quarters[quarters.length - 2] : null;
    const qoqPct = prevQ && prevQ[1] !== 0 ? ((latestQ[1] - prevQ[1]) / Math.abs(prevQ[1])) * 100 : null;

    const latestY = years[years.length - 1];
    const prevY = years.length >= 2 ? years[years.length - 2] : null;
    const yoyPct = prevY && prevY[1] !== 0 ? ((latestY[1] - prevY[1]) / Math.abs(prevY[1])) * 100 : null;

    const tail3 = months.slice(-3);
    const roll3m = tail3.length ? tail3.reduce((s, x) => s + x[1], 0) / tail3.length : 0;

    const sortedM = [...months].sort((a, b) => b[1] - a[1]);
    const peakMonth = sortedM[0] || null;
    const lowMonth = sortedM[sortedM.length - 1] || null;

    return {
      amtCol,
      activeDays,
      zeroDays,
      totalDays: cal.rows.length,
      latestMonth: latestM ? { label: latestM[0], value: latestM[1] } : null,
      momPct,
      latestQuarter: latestQ ? { label: latestQ[0], value: latestQ[1] } : null,
      qoqPct,
      latestYear: latestY ? { label: latestY[0], value: latestY[1] } : null,
      yoyPct,
      roll3m,
      peakMonth: peakMonth ? { label: peakMonth[0], value: peakMonth[1] } : null,
      lowMonth: lowMonth ? { label: lowMonth[0], value: lowMonth[1] } : null,
      wkdayDailyAvg: wkdayDays ? wkdaySum / wkdayDays : 0,
      wkendDailyAvg: wkendDays ? wkendSum / wkendDays : 0,
    };
  }

  function buildPowerBiDaxScript(cal, amtCol, entCol) {
    if (!cal) return "";
    const tbl = String(cal.factName || "Fact_Table").replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_");
    const [sy, sm, sd] = cal.startDate.split("-").map(Number);
    const [ey, em, ed] = cal.endDate.split("-").map(Number);
    const metric = amtCol || "Amount";
    const metricLabel = metric.replace(/[_-]+/g, " ");
    const dateJoinNote = cal.dimKey === "DateKey"
      ? `Dim_Date[DateKey] (1) ---> (*) '${tbl}'[${cal.activeCol}]`
      : `Dim_Date[Date] (1) ---> (*) '${tbl}'[${cal.activeCol}]`;

    return `// =====================================================================
// SignalLens Auto-Generated Power BI Calendar & Time-Intelligence DAX
// Relationship (Model View): ${dateJoinNote}
// Mark 'Dim_Date' as Date Table using Dim_Date[Date]
// =====================================================================

// 1. Continuous Calendar Table (Zero Gaps: ${cal.startDate} to ${cal.endDate})
Dim_Date =
ADDCOLUMNS(
    CALENDAR(DATE(${sy}, ${sm}, ${sd}), DATE(${ey}, ${em}, ${ed})),
    "DateKey",      FORMAT([Date], "YYYYMMDD") * 1,
    "Year",         YEAR([Date]),
    "QuarterNum",   QUARTER([Date]),
    "Quarter",      "Q" & QUARTER([Date]),
    "YearQuarter",  YEAR([Date]) & "-Q" & QUARTER([Date]),
    "MonthNum",     MONTH([Date]),
    "MonthName",    FORMAT([Date], "MMMM"),
    "MonthShort",   FORMAT([Date], "MMM"),
    "YearMonth",    FORMAT([Date], "YYYY-MM"),
    "WeekOfYear",   WEEKNUM([Date], 2),
    "DayOfWeekNum", WEEKDAY([Date], 2),
    "DayOfWeek",    FORMAT([Date], "DDDD"),
    "IsWeekend",    IF(WEEKDAY([Date], 2) >= 6, "Yes", "No")
)

// 2. Core Headline & Time-Intelligence Measures
Total ${metricLabel} =
SUM('${tbl}'[${metric}])

YTD ${metricLabel} =
TOTALYTD([Total ${metricLabel}], Dim_Date[Date])

Prior Month ${metricLabel} =
CALCULATE([Total ${metricLabel}], DATEADD(Dim_Date[Date], -1, MONTH))

MoM Growth % =
DIVIDE([Total ${metricLabel}] - [Prior Month ${metricLabel}], [Prior Month ${metricLabel}], 0)

Prior Quarter ${metricLabel} =
CALCULATE([Total ${metricLabel}], DATEADD(Dim_Date[Date], -1, QUARTER))

QoQ Growth % =
DIVIDE([Total ${metricLabel}] - [Prior Quarter ${metricLabel}], [Prior Quarter ${metricLabel}], 0)

Prior Year ${metricLabel} =
CALCULATE([Total ${metricLabel}], SAMEPERIODLASTYEAR(Dim_Date[Date]))

YoY Growth % =
DIVIDE([Total ${metricLabel}] - [Prior Year ${metricLabel}], [Prior Year ${metricLabel}], 0)

Rolling 3M Avg ${metricLabel} =
AVERAGEX(
    DATESINPERIOD(Dim_Date[Date], MAX(Dim_Date[Date]), -3, MONTH),
    [Total ${metricLabel}]
)

Weekend ${metricLabel} Share % =
DIVIDE(
    CALCULATE([Total ${metricLabel}], Dim_Date[IsWeekend] = "Yes"),
    [Total ${metricLabel}],
    0
)${entCol ? `

Top ${entCol.replace(/[_-]+/g, " ")} Share % =
DIVIDE(
    [Total ${metricLabel}],
    CALCULATE([Total ${metricLabel}], ALL('${tbl}'[${entCol}])),
    0
)` : ""}`;
  }

  function fmtCompact(val, sym) {
    const abs = Math.abs(val || 0);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
    return `${sign}${sym}${Math.round(abs).toLocaleString("en-US")}`;
  }

  function renderStrip(result, callbacks) {
    const el = document.getElementById("autoDimDateStrip");
    if (!el) return;
    const cb = callbacks || {};
    if (!result || !result.rows || !result.rows.length) {
      el.style.display = "none";
      el.innerHTML = "";
      return;
    }

    const colOptions = (result.dateCols || [])
      .map((c) => `<option value="${esc(c)}"${c === result.activeCol ? " selected" : ""}>${esc(c)}</option>`)
      .join("");

    const ti = cb.ti || null;
    const sym = cb.currency || "$";
    const daxScript = buildPowerBiDaxScript(result, cb.amtCol || "", cb.entCol || "");

    const tiHtml = ti
      ? `<div style="width:100%;display:grid;grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));gap:8px;padding-top:8px;border-top:1px dashed rgba(47,93,80,0.28);font-family:var(--mono);font-size:11px;">
          <div><span style="color:var(--ink-2);">Latest Month (${esc(ti.latestMonth ? ti.latestMonth.label : "-")})</span><br><strong>${esc(ti.latestMonth ? fmtCompact(ti.latestMonth.value, sym) : "N/A")}</strong>${ti.momPct !== null ? ` <span style="color:${ti.momPct >= 0 ? "var(--pine)" : "var(--clay)"};">(${ti.momPct >= 0 ? "+" : ""}${ti.momPct.toFixed(1)}% MoM)</span>` : ""}</div>
          <div><span style="color:var(--ink-2);">Latest Qtr (${esc(ti.latestQuarter ? ti.latestQuarter.label : "-")})</span><br><strong>${esc(ti.latestQuarter ? fmtCompact(ti.latestQuarter.value, sym) : "N/A")}</strong>${ti.qoqPct !== null ? ` <span style="color:${ti.qoqPct >= 0 ? "var(--pine)" : "var(--clay)"};">(${ti.qoqPct >= 0 ? "+" : ""}${ti.qoqPct.toFixed(1)}% QoQ)</span>` : ""}</div>
          <div><span style="color:var(--ink-2);">YTD (${esc(ti.latestYear ? ti.latestYear.label : "-")})</span><br><strong>${esc(ti.latestYear ? fmtCompact(ti.latestYear.value, sym) : "N/A")}</strong>${ti.yoyPct !== null ? ` <span style="color:${ti.yoyPct >= 0 ? "var(--pine)" : "var(--clay)"};">(${ti.yoyPct >= 0 ? "+" : ""}${ti.yoyPct.toFixed(1)}% YoY)</span>` : ""}</div>
          <div><span style="color:var(--ink-2);">Rolling 3M Avg</span><br><strong>${esc(fmtCompact(ti.roll3m, sym))}</strong></div>
          <div><span style="color:var(--ink-2);">Weekday / Weekend Avg</span><br><strong>${esc(fmtCompact(ti.wkdayDailyAvg, sym))} / ${esc(fmtCompact(ti.wkendDailyAvg, sym))}</strong></div>
          <div><span style="color:var(--ink-2);">Calendar Coverage</span><br><strong>${ti.activeDays} active · ${ti.zeroDays} zero-gap days</strong></div>
        </div>`
      : "";

    el.style.display = "flex";
    el.style.flexDirection = "column";
    el.style.alignItems = "stretch";
    el.style.gap = "8px";
    el.innerHTML = `
      <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <strong class="ls-mono" style="font-size:11.5px;color:var(--pine);">AUTO Dim_Date [1] &rarr; [&infin;] ${esc(result.factName || "Fact")}</strong>
          <span class="ls-mono" style="font-size:11.5px;color:var(--ink);">
            ${esc(result.startDate)} &rarr; ${esc(result.endDate)} (${result.rows.length.toLocaleString("en-US")} continuous days${result.capped ? " · capped 15y" : ""})
          </span>
          <span class="ls-badge" style="background:rgba(47,93,80,0.12);color:var(--pine);border:1px solid rgba(47,93,80,0.3);">
            ${esc(result.dimKey)} = ${esc(result.activeCol)} · ${result.matchPct}% match
          </span>
          ${result.outliers > 0 ? `<span class="ls-mono" style="font-size:11px;color:var(--clay);">(${result.outliers} invalid/outlier dates skipped)</span>` : ""}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${result.dateCols.length > 1 ? `<label class="ls-mono" style="font-size:11px;color:var(--ink-2);" for="dimDateColSel">Join Col:</label><select id="dimDateColSel" class="ls-mini-sel">${colOptions}</select>` : ""}
          <button class="ls-btn" id="copyPowerBiDaxBtn" type="button" style="padding:5px 10px;font-size:11px;">Copy Power BI DAX</button>
          <button class="ls-btn" id="downloadDimDateBtn" type="button" style="padding:5px 10px;font-size:11px;">Download Dim_Date.csv</button>
        </div>
      </div>
      ${tiHtml}
      <details class="ls-star" style="margin:0;padding:8px 12px;background:var(--paper);">
        <summary style="font-size:11.5px;">View Ready-to-Paste Power BI Calendar &amp; Time-Intelligence DAX</summary>
        <pre class="ls-code-pre" style="margin-top:8px;max-height:260px;">${esc(daxScript)}</pre>
      </details>
    `;

    const dlBtn = document.getElementById("downloadDimDateBtn");
    if (dlBtn) dlBtn.addEventListener("click", downloadCsv);

    const copyBtn = document.getElementById("copyPowerBiDaxBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(daxScript);
          copyBtn.textContent = "Copied DAX ✓";
          setTimeout(() => { copyBtn.textContent = "Copy Power BI DAX"; }, 2200);
        } catch {
          copyBtn.textContent = "Expand & copy below";
        }
      });
    }

    const sel = document.getElementById("dimDateColSel");
    if (sel && typeof cb.onChangeCol === "function") {
      sel.addEventListener("change", (e) => cb.onChangeCol(e.target.value));
    }
  }

  global.SignalLensDimDate = {
    detectDateColumns,
    buildAndJoin,
    computeTimeIntelligence,
    buildPowerBiDaxScript,
    renderStrip,
    downloadCsv,
    getLastCalendar: () => lastCalendar,
  };
})(window);
