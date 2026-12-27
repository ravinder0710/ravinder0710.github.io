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

    el.style.display = "flex";
    el.innerHTML = `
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
        <button class="ls-btn" id="downloadDimDateBtn" type="button" style="padding:5px 10px;font-size:11px;">Download Dim_Date.csv</button>
      </div>
    `;

    const dlBtn = document.getElementById("downloadDimDateBtn");
    if (dlBtn) dlBtn.addEventListener("click", downloadCsv);

    const sel = document.getElementById("dimDateColSel");
    if (sel && typeof cb.onChangeCol === "function") {
      sel.addEventListener("change", (e) => cb.onChangeCol(e.target.value));
    }
  }

  global.SignalLensDimDate = {
    detectDateColumns,
    buildAndJoin,
    renderStrip,
    downloadCsv,
    getLastCalendar: () => lastCalendar,
  };
})(window);
