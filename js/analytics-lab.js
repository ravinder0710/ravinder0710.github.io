/**
 * Page 2: Advanced Analytics & Data Science Lab
 * Order: 1. Statistics & Data Science -> 2. A/B Testing & Group Comparison -> 3. Column Profile
 */
(function () {
  "use strict";

  const VALID_MODES = ["cloudops", "finance", "consumer"];
  const MODE_LABELS = {
    cloudops: "Sample: Operations & Cost",
    finance: "Sample: Vendor & Invoice",
    consumer: "Sample: Retail & Personal",
  };

  const els = {
    navMainLink: document.getElementById("navMainLink"),
    navPrdLink: document.getElementById("navPrdLink"),
    labSampleSel: document.getElementById("labSampleSel"),
    labSourceTag: document.getElementById("labSourceTag"),
    labFileInput: document.getElementById("labFileInput"),
    statsColSel: document.getElementById("statsColSel"),
    statsGrid: document.getElementById("statsGrid"),
    dsPercentilesGrid: document.getElementById("dsPercentilesGrid"),
    histShapeTag: document.getElementById("histShapeTag"),
    histChartCanvas: document.getElementById("histChartCanvas"),
    corrTableBody: document.getElementById("corrTableBody"),
    statsInterpretation: document.getElementById("statsInterpretation"),
    abDimSel: document.getElementById("abDimSel"),
    abGroupASel: document.getElementById("abGroupASel"),
    abGroupBSel: document.getElementById("abGroupBSel"),
    abMetricSel: document.getElementById("abMetricSel"),
    abResultGrid: document.getElementById("abResultGrid"),
    abComparisonBox: document.getElementById("abComparisonBox"),
    abRankTableBody: document.getElementById("abRankTableBody"),
    colProfileBody: document.getElementById("colProfileBody"),
  };

  let activeRows = [];
  let activeCurrency = "$";
  let histChart = null;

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

  function isIdColumnName(col) {
    const s = String(col || "").trim();
    return (
      /(^id$|_id$|\bid\b|_key$|\bkey$|uuid|zipcode|postal|phone|mobile|ssn|emp\s*no|employee\s*(no|num|number|id)|staff\s*(no|num|number|id)|\bnumber$|\bnum$|\bno$)/i.test(s) ||
      /[a-z0-9](Id|ID|Key|KEY|No|Num)$/.test(s)
    );
  }

  function toNum(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    if (v === null || v === undefined || v === "") return NaN;
    const cleaned = String(v).replace(/[₹$,RM€£,\s]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }

  function isDateLike(v) {
    if (!v) return false;
    const s = String(v).trim();
    return /^\d{4}[-/]\d{2}[-/]\d{2}/.test(s) || /^\d{2}[-/]\d{2}[-/]\d{4}/.test(s);
  }

  function getNumericCols(rows) {
    if (!rows || !rows.length) return [];
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file" && !isIdColumnName(k));
    const sample = rows.slice(0, 200);
    return keys.filter((k) => {
      let numCount = 0;
      let nonNull = 0;
      for (const r of sample) {
        const v = r[k];
        if (v !== null && v !== undefined && v !== "") {
          nonNull++;
          if (Number.isFinite(toNum(v))) numCount++;
        }
      }
      return nonNull > 0 && numCount / nonNull >= 0.7;
    });
  }

  function fmtN(v) {
    if (!Number.isFinite(v)) return "0";
    return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2);
  }

  // 1. STATISTICS & DATA SCIENCE SUITE
  function renderStatsSection(rows, numCols) {
    if (!rows.length || !numCols.length) return;
    const prev = els.statsColSel.value;
    const activeCol = numCols.includes(prev) ? prev : numCols.find((c) => /(amount|cost|sales|revenue|price|total)/i.test(c)) || numCols[0];

    els.statsColSel.innerHTML = numCols
      .map((c) => `<option value="${esc(c)}"${c === activeCol ? " selected" : ""}>${esc(prettyLabel(c))}</option>`)
      .join("");

    const vals = [];
    for (const r of rows) {
      const v = toNum(r[activeCol]);
      if (Number.isFinite(v)) vals.push(v);
    }
    vals.sort((a, b) => a - b);
    const n = vals.length;
    if (!n) return;

    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    const q = (p) => {
      const pos = (n - 1) * p;
      const base = Math.floor(pos);
      const rest = pos - base;
      return vals[base + 1] !== undefined ? vals[base] + rest * (vals[base + 1] - vals[base]) : vals[base];
    };
    const q1 = q(0.25);
    const median = q(0.5);
    const q3 = q(0.75);
    const p5 = q(0.05);
    const p90 = q(0.9);
    const p95 = q(0.95);
    const p99 = q(0.99);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const tukeyOutliers = vals.filter((v) => v < lowerFence || v > upperFence).length;

    let m2 = 0;
    let m3 = 0;
    let m4 = 0;
    for (const v of vals) {
      const d = v - mean;
      m2 += d * d;
      m3 += d * d * d;
      m4 += d * d * d * d;
    }
    const sd = Math.sqrt(n > 1 ? m2 / (n - 1) : 0);
    const cvPct = mean !== 0 ? ((sd / Math.abs(mean)) * 100).toFixed(1) : "0";
    const skewness = sd > 0 ? (m3 / n) / Math.pow(sd, 3) : 0;
    const kurtosis = sd > 0 ? (m4 / n) / Math.pow(sd, 4) - 3 : 0;
    const z25Count = sd > 0 ? vals.filter((v) => Math.abs((v - mean) / sd) > 2.5).length : 0;
    const z30Count = sd > 0 ? vals.filter((v) => Math.abs((v - mean) / sd) > 3.0).length : 0;
    const outlierPct = ((tukeyOutliers / n) * 100).toFixed(1);

    els.statsGrid.innerHTML = [
      { label: "Mean vs Median", val: `${fmtN(mean)} / ${fmtN(median)}`, sub: `n = ${n.toLocaleString("en-US")} valid` },
      { label: "Std Deviation (SD)", val: fmtN(sd), sub: `CV: ${cvPct}% dispersion` },
      { label: "IQR (Q1 → Q3)", val: `${fmtN(q1)} – ${fmtN(q3)}`, sub: `Spread: ${fmtN(iqr)}` },
      { label: "Skewness / Kurtosis", val: `${skewness.toFixed(2)} / ${kurtosis.toFixed(2)}`, sub: skewness > 0.5 ? "Right-skewed tail" : skewness < -0.5 ? "Left-skewed tail" : "Near symmetric" },
      { label: "Tukey IQR Outliers", val: `${outlierPct}%`, sub: `${tukeyOutliers.toLocaleString("en-US")} outside 1.5×IQR`, highlight: Number(outlierPct) >= 5 },
      { label: "Z-Score Anomalies", val: `${z25Count.toLocaleString("en-US")}`, sub: `|Z| > 2.5 (${z30Count.toLocaleString("en-US")} extreme |Z|>3)`, highlight: z30Count > 0 },
    ]
      .map(
        (c) => `
      <article class="ls-kpi ${c.highlight ? "is-alert" : ""}">
        <div class="ls-kpi-label">${esc(c.label)}</div>
        <div class="ls-kpi-val">${esc(c.val)}</div>
        <div class="ls-kpi-sub">${esc(c.sub)}</div>
      </article>`
      )
      .join("");

    els.dsPercentilesGrid.innerHTML = [
      { label: "P5 (Bottom 5%)", val: fmtN(p5) },
      { label: "P25 (Q1)", val: fmtN(q1) },
      { label: "P50 (Median)", val: fmtN(median) },
      { label: "P75 (Q3)", val: fmtN(q3) },
      { label: "P90 (Top 10%)", val: fmtN(p90) },
      { label: "P95 / P99 Tail", val: `${fmtN(p95)} / ${fmtN(p99)}` },
    ]
      .map(
        (p) => `
      <article class="ls-kpi">
        <div class="ls-kpi-label">${esc(p.label)}</div>
        <div class="ls-kpi-val" style="font-size:1.15rem;">${esc(p.val)}</div>
      </article>`
      )
      .join("");

    // Distribution Histogram (15 bins)
    const minV = vals[0];
    const maxV = vals[n - 1];
    const bins = 15;
    const span = maxV - minV || 1;
    const counts = new Array(bins).fill(0);
    for (const v of vals) {
      const idx = Math.min(bins - 1, Math.floor(((v - minV) / span) * bins));
      counts[idx]++;
    }
    const labels = counts.map((_, i) => fmtN(minV + (i * span) / bins));
    if (els.histShapeTag) {
      els.histShapeTag.textContent = skewness > 0.5 ? "Right-Skewed" : skewness < -0.5 ? "Left-Skewed" : "Normal-Like";
    }
    if (histChart) histChart.destroy();
    if (els.histChartCanvas && typeof Chart !== "undefined") {
      histChart = new Chart(els.histChartCanvas, {
        type: "bar",
        data: {
          labels,
          datasets: [{ label: "Frequency", data: counts, backgroundColor: "rgba(154,52,18,0.75)", borderRadius: 4 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { maxRotation: 45, font: { size: 10 } } },
            y: { beginAtZero: true },
          },
        },
      });
    }

    // Pearson Correlations
    const corrRows = [];
    const sampleRows = rows.slice(0, 15000);
    const colsToCorr = numCols.slice(0, 6);
    for (let i = 0; i < colsToCorr.length; i++) {
      for (let j = i + 1; j < colsToCorr.length; j++) {
        const c1 = colsToCorr[i];
        const c2 = colsToCorr[j];
        let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, cnt = 0;
        for (const row of sampleRows) {
          const x = toNum(row[c1]);
          const y = toNum(row[c2]);
          if (Number.isFinite(x) && Number.isFinite(y)) {
            sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; cnt++;
          }
        }
        if (cnt > 5) {
          const num = cnt * sxy - sx * sy;
          const den = Math.sqrt((cnt * sxx - sx * sx) * (cnt * syy - sy * sy));
          const r = den > 0 ? num / den : 0;
          corrRows.push({ pair: `${prettyLabel(c1)} × ${prettyLabel(c2)}`, r });
        }
      }
    }
    corrRows.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
    els.corrTableBody.innerHTML = corrRows.length
      ? corrRows
          .slice(0, 8)
          .map((c) => {
            const abs = Math.abs(c.r);
            const strength = abs >= 0.7 ? "Strong" : abs >= 0.4 ? "Moderate" : "Weak";
            const dir = c.r >= 0 ? "Positive" : "Negative";
            const badge = abs >= 0.7 ? "HIGH" : abs >= 0.4 ? "MEDIUM" : "LOW";
            return `<tr><td>${esc(c.pair)}</td><td class="ls-mono">${c.r >= 0 ? "+" : ""}${c.r.toFixed(3)}</td><td><span class="ls-badge ls-badge-${badge}">${strength} ${dir}</span></td></tr>`;
          })
          .join("")
      : `<tr><td colspan="3" class="ls-mono">Need 2+ numeric columns for Pearson correlation.</td></tr>`;

    els.statsInterpretation.innerHTML = `<strong>Data Science Interpretation (${esc(prettyLabel(activeCol))}):</strong> ${
      skewness > 0.5
        ? "Right-skewed tail pulls Mean above Median — use Median (" + fmtN(median) + ") for typical benchmark."
        : skewness < -0.5
        ? "Left-skewed tail pulls Mean below Median."
        : "Balanced near-symmetric distribution."
    } <strong>${tukeyOutliers.toLocaleString("en-US")}</strong> Tukey outliers (${outlierPct}%) &amp; <strong>${z25Count.toLocaleString("en-US")}</strong> Z-score anomalies (|Z| &gt; 2.5) detected.`;
  }

  // 2. A/B TESTING & GROUP COMPARISON
  function normalCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
    const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }

  function renderAbSection(rows, numCols, rebuildDims) {
    if (!rows.length || !numCols.length) return;
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file" && !isIdColumnName(k));
    const dimCols = keys.filter((k) => {
      if (numCols.includes(k) || isDateLike(rows[0][k])) return false;
      const uniq = new Set(rows.slice(0, 1000).map((r) => String(r[k] ?? "").trim()).filter(Boolean));
      return uniq.size >= 2 && uniq.size <= 40;
    });
    if (!dimCols.length) {
      els.abResultGrid.innerHTML = `<div class="ls-kpi"><div class="ls-kpi-label">No Categorical Groups</div><div class="ls-kpi-val">N/A</div></div>`;
      return;
    }

    if (rebuildDims) {
      const prevDim = els.abDimSel.value;
      const activeDim = dimCols.includes(prevDim) ? prevDim : dimCols[0];
      els.abDimSel.innerHTML = dimCols.map((c) => `<option value="${esc(c)}"${c === activeDim ? " selected" : ""}>${esc(prettyLabel(c))}</option>`).join("");

      const prevMet = els.abMetricSel.value;
      const activeMet = numCols.includes(prevMet) ? prevMet : numCols.find((c) => /(amount|cost|sales|revenue|price|total)/i.test(c)) || numCols[0];
      els.abMetricSel.innerHTML = numCols.map((c) => `<option value="${esc(c)}"${c === activeMet ? " selected" : ""}>${esc(prettyLabel(c))}</option>`).join("");
    }

    const dimCol = els.abDimSel.value;
    const metCol = els.abMetricSel.value;
    const groupsMap = new Map();
    for (const r of rows) {
      const g = String(r[dimCol] ?? "").trim();
      const v = toNum(r[metCol]);
      if (!g || !Number.isFinite(v)) continue;
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g).push(v);
    }

    const ranked = Array.from(groupsMap.entries())
      .map(([name, arr]) => {
        const sum = arr.reduce((a, b) => a + b, 0);
        return { name, arr, n: arr.length, sum, mean: sum / arr.length };
      })
      .sort((a, b) => b.sum - a.sum);

    const groupNames = ranked.map((g) => g.name);
    if (groupNames.length < 2) return;

    if (rebuildDims || !groupNames.includes(els.abGroupASel.value) || !groupNames.includes(els.abGroupBSel.value)) {
      els.abGroupASel.innerHTML = groupNames.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
      els.abGroupBSel.innerHTML = groupNames.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
      els.abGroupASel.value = groupNames[0];
      els.abGroupBSel.value = groupNames[1];
    }

    const gA = els.abGroupASel.value;
    const gB = els.abGroupBSel.value;
    const aArr = groupsMap.get(gA) || [];
    const bArr = groupsMap.get(gB) || [];
    if (aArr.length < 2 || bArr.length < 2) {
      els.abResultGrid.innerHTML = `<article class="ls-kpi is-alert"><div class="ls-kpi-label">Insufficient Sample Size</div><div class="ls-kpi-val">n &lt; 2</div><div class="ls-kpi-sub">Need at least 2 records in both Group A (${esc(gA)}: ${aArr.length}) and Group B (${esc(gB)}: ${bArr.length})</div></article>`;
      els.abComparisonBox.innerHTML = `<strong>Comparison Insight:</strong> Pick two groups with at least 2 numeric records each to compute Welch's two-sample t-test, 95% confidence interval, and Cohen's d.`;
      els.abRankTableBody.innerHTML = "";
      return;
    }

    const meanA = aArr.reduce((s, x) => s + x, 0) / aArr.length;
    const meanB = bArr.reduce((s, x) => s + x, 0) / bArr.length;
    const varA = aArr.reduce((s, x) => s + (x - meanA) ** 2, 0) / (aArr.length - 1);
    const varB = bArr.reduce((s, x) => s + (x - meanB) ** 2, 0) / (bArr.length - 1);
    const se = Math.sqrt(varA / aArr.length + varB / bArr.length);
    const diff = meanB - meanA;
    const liftPct = meanA !== 0 ? (diff / Math.abs(meanA)) * 100 : 0;
    const tStat = se > 0 ? diff / se : 0;
    const pVal = 2 * (1 - normalCdf(Math.abs(tStat)));
    const pooledSd = Math.sqrt(((aArr.length - 1) * varA + (bArr.length - 1) * varB) / (aArr.length + bArr.length - 2));
    const cohenD = pooledSd > 0 ? diff / pooledSd : 0;
    const isSig = pVal < 0.05;

    els.abResultGrid.innerHTML = [
      { label: `Group A (${gA})`, val: fmtN(meanA), sub: `n = ${aArr.length.toLocaleString("en-US")} · Total ${fmtN(meanA * aArr.length)}` },
      { label: `Group B (${gB})`, val: fmtN(meanB), sub: `n = ${bArr.length.toLocaleString("en-US")} · Total ${fmtN(meanB * bArr.length)}` },
      { label: "Relative Lift (B vs A)", val: `${liftPct >= 0 ? "+" : ""}${liftPct.toFixed(2)}%`, sub: `Diff: ${diff >= 0 ? "+" : ""}${fmtN(diff)} per record`, highlight: isSig },
      { label: "p-Value (Welch t)", val: pVal < 0.0001 ? "< 0.0001" : pVal.toFixed(4), sub: isSig ? "Statistically Significant (p < 0.05)" : "Not Significant (p >= 0.05)", highlight: isSig },
      { label: "95% Confidence Interval", val: `[${fmtN(diff - 1.96 * se)}, ${fmtN(diff + 1.96 * se)}]`, sub: `t-stat: ${tStat.toFixed(2)}` },
      { label: "Cohen's d Effect Size", val: Math.abs(cohenD).toFixed(3), sub: Math.abs(cohenD) >= 0.8 ? "Large effect" : Math.abs(cohenD) >= 0.5 ? "Medium effect" : "Small effect" },
    ]
      .map(
        (c) => `
      <article class="ls-kpi ${c.highlight ? "is-alert" : ""}">
        <div class="ls-kpi-label">${esc(c.label)}</div>
        <div class="ls-kpi-val">${esc(c.val)}</div>
        <div class="ls-kpi-sub">${esc(c.sub)}</div>
      </article>`
      )
      .join("");

    const winner = meanB >= meanA ? gB : gA;
    const loser = meanB >= meanA ? gA : gB;
    const topRank = ranked[0];
    const bottomRank = ranked[ranked.length - 1];
    const isSameGroup = gA === gB;
    els.abComparisonBox.innerHTML = isSameGroup
      ? `<strong>Comparison Insight:</strong> Group A and Group B are both set to <strong>${esc(gA)}</strong>. Select two distinct groups to measure relative lift and statistical significance.`
      : `<strong>Comparison Insight:</strong> <strong>${esc(winner)}</strong> outperforms <strong>${esc(loser)}</strong> by <strong>${Math.abs(liftPct).toFixed(2)}%</strong> (${diff >= 0 ? "+" : ""}${fmtN(Math.abs(diff))} per row on average). Across all ${ranked.length} groups in <em>${esc(prettyLabel(dimCol))}</em>, <strong>${esc(topRank.name)}</strong> leads total volume (${fmtN(topRank.sum)}) while <strong>${esc(bottomRank.name)}</strong> is lowest (${fmtN(bottomRank.sum)}). Verdict: <strong>${isSig ? "Statistically Significant Difference (95%+ confidence)" : "No Statistically Significant Difference — treat as random variance"}</strong>.`;

    const grandSum = ranked.reduce((s, x) => s + x.sum, 0) || 1;
    els.abRankTableBody.innerHTML = ranked
      .slice(0, 15)
      .map((g, i) => {
        const share = ((g.sum / grandSum) * 100).toFixed(1);
        const vsA = meanA !== 0 ? ((g.mean - meanA) / Math.abs(meanA)) * 100 : 0;
        const badge = vsA > 5 ? "LOW" : vsA < -5 ? "HIGH" : "MEDIUM";
        return `<tr>
          <td><strong>#${i + 1} ${esc(g.name)}</strong></td>
          <td class="ls-mono">${g.n.toLocaleString("en-US")}</td>
          <td class="ls-mono">${fmtN(g.mean)}</td>
          <td class="ls-mono">${fmtN(g.sum)}</td>
          <td class="ls-mono">${share}%</td>
          <td><span class="ls-badge ls-badge-${badge}">${vsA >= 0 ? "+" : ""}${vsA.toFixed(1)}% vs A</span></td>
        </tr>`;
      })
      .join("");
  }

  // 3. COLUMN PROFILE (BOTTOM)
  function renderColumnProfile(rows) {
    if (!rows.length || !els.colProfileBody) return;
    const keys = Object.keys(rows[0]).filter((k) => k !== "_source_file");
    const total = rows.length;
    els.colProfileBody.innerHTML = keys
      .map((k) => {
        let nulls = 0;
        let numCount = 0;
        let dateCount = 0;
        let sum = 0;
        let minV = Infinity;
        let maxV = -Infinity;
        const uniq = new Set();
        for (const r of rows) {
          const raw = r[k];
          if (raw === null || raw === undefined || raw === "") {
            nulls++;
            continue;
          }
          if (uniq.size < 10000) uniq.add(String(raw));
          const n = toNum(raw);
          if (Number.isFinite(n) && !isDateLike(raw)) {
            numCount++;
            sum += n;
            if (n < minV) minV = n;
            if (n > maxV) maxV = n;
          } else if (isDateLike(raw)) {
            dateCount++;
          }
        }
        const valid = total - nulls;
        const validPct = ((valid / total) * 100).toFixed(1);
        const type =
          isIdColumnName(k)
            ? "Key / ID"
            : dateCount > valid * 0.5
            ? "Date / Time"
            : numCount > valid * 0.7
            ? "Numeric"
            : "Text / Category";
        const statsText =
          type === "Numeric" && numCount > 0
            ? `Min ${fmtN(minV)} · Max ${fmtN(maxV)} · Avg ${fmtN(sum / numCount)}`
            : Array.from(uniq).slice(0, 3).join(", ");
        return `<tr>
          <td><strong>${esc(k)}</strong></td>
          <td class="ls-mono">${type}</td>
          <td class="ls-mono">${validPct}%</td>
          <td class="ls-mono">${nulls.toLocaleString("en-US")}</td>
          <td class="ls-mono">${uniq.size >= 10000 ? "10,000+" : uniq.size.toLocaleString("en-US")}</td>
          <td class="ls-mono" style="font-size:11.5px;">${esc(statsText)}</td>
        </tr>`;
      })
      .join("");
  }

  function syncNavLinks(mode, isCustom) {
    if (els.navMainLink) {
      els.navMainLink.href = isCustom ? "signallens.html?source=store" : `signallens.html?mode=${encodeURIComponent(mode)}`;
    }
    if (els.navPrdLink) {
      els.navPrdLink.href = isCustom ? "prd-studio.html?source=store" : `prd-studio.html?mode=${encodeURIComponent(mode)}`;
    }
  }

  function loadSampleMode(mode, persistMode) {
    const valid = VALID_MODES.includes(mode) ? mode : "cloudops";
    if (!window.LEAKSCOPE_SAMPLES || !window.LEAKSCOPE_SAMPLES[valid]) return;
    const raw = window.LEAKSCOPE_SAMPLES[valid];
    const sampleRows = Array.isArray(raw) ? raw : raw.rows || [];
    activeCurrency = valid === "consumer" ? "₹" : "$";
    if (els.labSampleSel) els.labSampleSel.value = valid;
    if (persistMode) {
      try { localStorage.setItem("signallens_active_mode", valid); } catch {}
    }
    const url = new URL(window.location.href);
    url.searchParams.set("mode", valid);
    window.history.replaceState({}, "", url.toString());
    syncNavLinks(valid, false);
    renderAll(sampleRows, MODE_LABELS[valid] || "Sample Dataset");
  }

  function renderAll(rows, label) {
    if (!Array.isArray(rows) || !rows.length) return;
    activeRows = rows;
    if (els.labSourceTag) {
      els.labSourceTag.textContent = `${label} · ${rows.length.toLocaleString("en-US")} rows`;
    }
    const numCols = getNumericCols(rows);
    renderStatsSection(rows, numCols);
    renderAbSection(rows, numCols, true);
    renderColumnProfile(rows);
  }

  if (els.labSampleSel) {
    els.labSampleSel.addEventListener("change", async (e) => {
      const nextMode = e.target.value;
      if (window.SignalLensStore && window.SignalLensStore.clearActiveDataset) {
        await window.SignalLensStore.clearActiveDataset();
      }
      loadSampleMode(nextMode, true);
    });
  }

  els.statsColSel.addEventListener("change", () => renderStatsSection(activeRows, getNumericCols(activeRows)));
  els.abDimSel.addEventListener("change", () => renderAbSection(activeRows, getNumericCols(activeRows), true));
  els.abMetricSel.addEventListener("change", () => renderAbSection(activeRows, getNumericCols(activeRows), false));
  els.abGroupASel.addEventListener("change", () => renderAbSection(activeRows, getNumericCols(activeRows), false));
  els.abGroupBSel.addEventListener("change", () => renderAbSection(activeRows, getNumericCols(activeRows), false));

  if (els.labFileInput) {
    const normKey = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const formatExcelDate = (d) => {
      if (!(d instanceof Date) || Number.isNaN(d.getTime())) return d;
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const parseOneFile = async (f) => {
      if (/\.(xlsx|xls)$/i.test(f.name) && typeof XLSX !== "undefined") {
        try {
          const buf = await f.arrayBuffer();
          const wb = XLSX.read(buf, { type: "array", cellDates: true });
          const out = [];
          wb.SheetNames.forEach((sheetName) => {
            const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
            if (!raw.length) return;
            const tableName = wb.SheetNames.length > 1 ? `${f.name} [${sheetName}]` : f.name;
            const fields = Object.keys(raw[0]).filter((k) => k && k !== "_source_file");
            const rows = raw.map((r) => {
              const clean = { _source_file: tableName };
              fields.forEach((k) => { clean[k] = r[k] instanceof Date ? formatExcelDate(r[k]) : r[k]; });
              return clean;
            });
            out.push({ name: tableName, rows, fields });
          });
          return out;
        } catch {
          return [];
        }
      }
      return new Promise((resolve) => {
        Papa.parse(f, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: true,
          worker: true,
          complete: (res) => {
            const raw = res.data || [];
            if (!raw.length) return resolve([]);
            const fields = (res.meta.fields || Object.keys(raw[0])).filter((k) => k && k !== "_source_file");
            resolve([{ name: f.name, rows: raw.map((r) => ({ ...r, _source_file: f.name })), fields }]);
          },
          error: () => {
            Papa.parse(f, {
              header: true,
              dynamicTyping: true,
              skipEmptyLines: true,
              complete: (res) => {
                const raw = res.data || [];
                if (!raw.length) return resolve([]);
                const fields = (res.meta.fields || Object.keys(raw[0])).filter((k) => k && k !== "_source_file");
                resolve([{ name: f.name, rows: raw.map((r) => ({ ...r, _source_file: f.name })), fields }]);
              },
              error: () => resolve([]),
            });
          },
        });
      });
    };

    els.labFileInput.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      if (els.labSourceTag) els.labSourceTag.textContent = `Parsing ${files.length} file(s)...`;

      const parsed = (await Promise.all(files.map(parseOneFile))).flat().filter((t) => t.rows.length > 0);
      if (!parsed.length) return;

      const schemaGroups = new Map();
      parsed.forEach((t) => {
        const sig = [...t.fields].sort().join("|");
        if (!schemaGroups.has(sig)) {
          schemaGroups.set(sig, { name: t.name, rows: [...t.rows], fields: t.fields, count: 1 });
        } else {
          const g = schemaGroups.get(sig);
          g.rows.push(...t.rows);
          g.count += 1;
          g.name = `${g.count} merged files (${t.name}...)`;
        }
      });

      const tables = Array.from(schemaGroups.values());
      tables.sort((a, b) => b.rows.length - a.rows.length);
      const fact = tables[0];
      let workingRows = fact.rows.map((r) => ({ ...r }));
      const headerSet = new Set(fact.fields);
      const used = new Set([fact]);
      let joinedCount = 0;
      const relations = [];

      for (let pass = 0; pass < 2; pass++) {
        let joinedPass = 0;
        tables.forEach((dim) => {
          if (used.has(dim) || dim.rows.length > 50000) return;
          const curNorm = new Map();
          headerSet.forEach((h) => curNorm.set(normKey(h), h));
          const keyCand = dim.fields.filter((df) => curNorm.has(normKey(df)) && (/(id|key|code|branch|product|customer|date|channel|region|city)$/i.test(df.trim()) || dim.rows.length <= 5000));
          if (!keyCand.length) return;
          const dimKey = keyCand.find((k) => /(id|key|code)$/i.test(k.trim())) || keyCand[0];
          const factKey = curNorm.get(normKey(dimKey));
          const lookup = new Map();
          let nonEmpty = 0;
          dim.rows.forEach((dr) => {
            const kv = dr[dimKey];
            if (kv !== null && kv !== undefined && kv !== "") {
              nonEmpty++;
              const nk = String(kv).trim().toLowerCase();
              if (!lookup.has(nk)) lookup.set(nk, dr);
            }
          });
          const curLow = new Set(Array.from(headerSet).map((h) => h.toLowerCase()));
          const dimFields = dim.fields.filter((f) => normKey(f) !== normKey(dimKey) && f !== "_source_file" && !curLow.has(f.toLowerCase()));
          if (!lookup.size || !dimFields.length) return;
          let matched = 0;
          workingRows.forEach((wr) => {
            const kv = wr[factKey];
            if (kv === null || kv === undefined || kv === "") return;
            const m = lookup.get(String(kv).trim().toLowerCase());
            if (m) {
              matched++;
              dimFields.forEach((df) => { wr[df] = m[df]; });
            }
          });
          dimFields.forEach((df) => headerSet.add(df));
          relations.push({
            dimName: dim.name,
            factName: fact.name,
            dimKey,
            factKey,
            cardinality: lookup.size === nonEmpty ? "1:N" : "1:N (Deduped)",
            matchedRows: matched,
            totalFactRows: workingRows.length,
            matchPct: workingRows.length ? Math.round((matched / workingRows.length) * 1000) / 10 : 0,
            addedCols: dimFields.length,
            isManual: false,
          });
          used.add(dim);
          joinedCount++;
          joinedPass++;
        });
        if (!joinedPass) break;
      }

      const label = joinedCount ? `${fact.name} (+${joinedCount} joined)` : fact.name;
      syncNavLinks("cloudops", true);
      const url = new URL(window.location.href);
      url.searchParams.delete("mode");
      window.history.replaceState({}, "", url.toString());
      renderAll(workingRows, `Uploaded: ${label}`);
      if (window.SignalLensStore) {
        window.SignalLensStore.saveActiveDataset({
          name: fact.name,
          headers: Array.from(headerSet),
          rows: workingRows,
          currency: activeCurrency,
          factName: fact.name,
          relations,
          tablesMeta: tables.map((t) => ({ name: t.name, fields: t.fields, rowCount: t.rows.length })),
          isCustom: true,
        });
      }
    });
  }

  (async function init() {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get("mode");
    const forceStore = params.get("source") === "store";

    if (!forceStore && VALID_MODES.includes(urlMode)) {
      loadSampleMode(urlMode, true);
      return;
    }

    try {
      if (window.SignalLensStore) {
        const loader = window.SignalLensStore.loadActiveSample || window.SignalLensStore.loadActiveDataset;
        const saved = await loader();
        if (saved && saved.isCustom && saved.rows && saved.rows.length) {
          activeCurrency = saved.currency || "$";
          syncNavLinks("cloudops", true);
          const totalN = saved.totalOriginalRows || saved.rows.length;
          const note = totalN > saved.rows.length
            ? `Synced: ${saved.name} (${saved.rows.length.toLocaleString("en-US")} sample of ${totalN.toLocaleString("en-US")} rows)`
            : `Synced: ${saved.name}`;
          renderAll(saved.rows, note);
          return;
        }
      }
    } catch {}

    let savedMode = "cloudops";
    try {
      const m = localStorage.getItem("signallens_active_mode");
      if (VALID_MODES.includes(m)) savedMode = m;
    } catch {}
    loadSampleMode(savedMode, false);
  })();
})();
