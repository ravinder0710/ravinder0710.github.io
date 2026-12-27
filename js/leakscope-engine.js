/**
 * LeakScope Analytics Engine (100% Pure Deterministic JS, Zero DOM Dependencies)
 * Supports 3 modes: 'cloudops', 'finance', 'consumer'
 * Works identically on built-in samples and user-uploaded normalized CSVs.
 */
(function (global) {
  "use strict";

  function parseNum(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    const cleaned = String(v).replace(/[^0-9.-]/g, "");
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function parseDate(str) {
    if (!str) return null;
    const s = String(str).trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const d = new Date(`${s}T00:00:00`);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const isoReady = s.includes(" ") && !s.includes("T") ? s.replace(" ", "T") : s;
    const d = new Date(isoReady);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function toDateKey(str) {
    const d = parseDate(str);
    if (!d) return String(str || "Unknown").slice(0, 10);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function fmtMoney(num, symbol) {
    const val = Math.round((num || 0) * 100) / 100;
    return `${symbol}${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }

  function buildTimeSeries(rows, dateField, valueField, anomalyDatesSet) {
    const byDate = new Map();
    rows.forEach((r) => {
      const dk = toDateKey(r[dateField]);
      const val = parseNum(r[valueField]) || 0;
      byDate.set(dk, (byDate.get(dk) || 0) + val);
    });
    return Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, value]) => ({
        date,
        value: Math.round(value * 100) / 100,
        hasAnomaly: anomalyDatesSet.has(date),
      }));
  }

  function topDriversFromFlagged(flagged, limit = 6) {
    const byDriver = new Map();
    flagged.forEach((f) => {
      const key = f.driver || f.entity || "Other";
      const weight = f.savings > 0 ? f.savings : 1;
      byDriver.set(key, (byDriver.get(key) || 0) + weight);
    });
    return Array.from(byDriver.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }));
  }

  /* =========================================================================
   * MODE 1: CLOUDOPS, BACKUP SLA & FINOPS
   * ========================================================================= */
  function analyzeCloudOps(rows) {
    const flagged = [];
    const anomalyDates = new Set();

    let totalCost = 0;
    let successCount = 0;
    let hasBackupStatus = false;

    const serviceStats = new Map();
    const ipFailCounts = new Map();

    rows.forEach((r) => {
      const cost = parseNum(r.cost_usd) || 0;
      totalCost += cost;

      const status = String(r.backup_status || "").trim().toUpperCase();
      if (status) {
        hasBackupStatus = true;
        if (status === "SUCCESS") successCount += 1;
      }

      const svc = String(r.service || "Unknown").trim();
      if (!serviceStats.has(svc)) serviceStats.set(svc, { sum: 0, count: 0 });
      const st = serviceStats.get(svc);
      st.sum += cost;
      st.count += 1;

      const ip = String(r.source_ip || "").trim();
      if (ip && (status === "FAILED" || String(r.error_code || "").trim())) {
        ipFailCounts.set(ip, (ipFailCounts.get(ip) || 0) + 1);
      }
    });

    const ipFreqs = Array.from(ipFailCounts.values());
    const medianIpFreq = median(ipFreqs);

    rows.forEach((r) => {
      const dk = toDateKey(r.date);
      const svc = String(r.service || "Unknown").trim();
      const cost = parseNum(r.cost_usd) || 0;
      const rto = parseNum(r.rto_mins);
      const usage = parseNum(r.usage_pct);
      const status = String(r.backup_status || "").trim().toUpperCase();
      const ip = String(r.source_ip || "").trim();

      // 1. RTO / SLA Breach (HIGH)
      if (status === "FAILED" || (rto !== null && rto > 60)) {
        const reason =
          status === "FAILED"
            ? `Backup FAILED (${r.error_code || "SLA Breach"}, RTO ${rto ?? "?"}m)`
            : `RTO SLA Breach (${rto} mins > 60m threshold)`;
        flagged.push({
          date: dk,
          entity: svc,
          driver: `SLA Breach · ${svc}`,
          metricDisplay: rto !== null ? `${rto}m · ${fmtMoney(cost, "$")}` : fmtMoney(cost, "$"),
          severity: "HIGH",
          reason,
          savings: cost,
          action: "Inspect backup agent & failover target",
        });
        anomalyDates.add(dk);
      }

      // 2. Idle / Zombie Resource Waste (HIGH)
      if (usage !== null && usage < 5 && cost > 0) {
        flagged.push({
          date: dk,
          entity: svc,
          driver: `Zombie Waste · ${svc}`,
          metricDisplay: `${usage}% use · ${fmtMoney(cost, "$")}`,
          severity: "HIGH",
          reason: `Idle/Zombie resource (${usage}% utilization, ${fmtMoney(cost, "$")} waste)`,
          savings: cost,
          action: `Downsize or terminate idle ${svc} instance`,
        });
        anomalyDates.add(dk);
      }

      // 3. FinOps Cost Spike (> 1.25x service avg)
      const st = serviceStats.get(svc);
      const avgCost = st && st.count > 0 ? st.sum / st.count : 0;
      if (avgCost > 0 && cost > avgCost * 1.25) {
        const delta = cost - avgCost;
        const pct = Math.round(((cost - avgCost) / avgCost) * 100);
        flagged.push({
          date: dk,
          entity: svc,
          driver: `Variance · ${svc}`,
          metricDisplay: `${fmtMoney(cost, "$")} (+${pct}%)`,
          severity: pct >= 60 ? "HIGH" : "MEDIUM",
          reason: `Above-baseline spike (+${pct}% vs ${svc} avg ${fmtMoney(avgCost, "$")})`,
          savings: Math.round(delta * 100) / 100,
          action: `Review ${svc} volume & pricing drivers`,
        });
        anomalyDates.add(dk);
      }

      // 4. Access / IP Anomaly (>= 3x median failed hits)
      if (ip && medianIpFreq > 0 && (ipFailCounts.get(ip) || 0) >= medianIpFreq * 3) {
        const hits = ipFailCounts.get(ip);
        flagged.push({
          date: dk,
          entity: `${svc} (${ip})`,
          driver: `IP Anomaly · ${ip}`,
          metricDisplay: `${hits} failed hits`,
          severity: "HIGH",
          reason: `Access/IP Anomaly: ${ip} has ${hits} failed hits (>= 3x median ${medianIpFreq})`,
          savings: 0,
          action: `Block or rate-limit ${ip} & rotate tokens`,
        });
        anomalyDates.add(dk);
      }
    });

    const totalWaste = flagged.reduce((acc, f) => acc + (f.savings || 0), 0);
    const highCount = flagged.filter((f) => f.severity === "HIGH").length;
    const medCount = flagged.filter((f) => f.severity === "MEDIUM").length;
    const successRate =
      hasBackupStatus && rows.length > 0
        ? ((successCount / rows.length) * 100).toFixed(1) + "%"
        : "N/A";

    const breakdown = topDriversFromFlagged(flagged);
    const topDriver = breakdown[0] ? breakdown[0].label : "None";

    return {
      mode: "cloudops",
      currency: "$",
      metricLabel: "Daily Cloud Spend ($)",
      kpis: [
        {
          label: "Total Audited Spend / Jobs",
          value: fmtMoney(totalCost, "$"),
          sub: `${rows.length} jobs · Backup SLA ${successRate}`,
        },
        {
          label: "Total Leaks / Waste Detected",
          value: fmtMoney(totalWaste, "$"),
          sub: "Zombie waste + SLA + cost spikes",
          highlight: true,
        },
        {
          label: "Top Leak / Error Driver",
          value: topDriver,
          sub: breakdown[0] ? `${fmtMoney(breakdown[0].value, "$")} impact` : "No anomalies",
        },
        {
          label: "Flagged Anomalies",
          value: String(flagged.length),
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
        },
      ],
      timeSeries: buildTimeSeries(rows, "date", "cost_usd", anomalyDates),
      breakdownTitle: "Top CloudOps Leak Drivers ($ Impact)",
      breakdown,
      flagged,
      summaryText: [
        `SignalLens Audit [CloudOps & FinOps]`,
        `- Audited: ${rows.length} jobs (${fmtMoney(totalCost, "$")} total spend, Backup Success: ${successRate})`,
        `- Total Waste / Risk Detected: ${fmtMoney(totalWaste, "$")}`,
        `- Flagged Anomalies: ${flagged.length} (${highCount} HIGH, ${medCount} MEDIUM)`,
        `- Top Driver: ${topDriver}`,
      ].join("\n"),
      starStory: {
        situation:
          "Enterprise cloud & backup pipelines suffered silent cost creep, idle EC2/RDS instances, and intermittent SLA breaches without unified visibility.",
        task:
          "Build a zero-backend, privacy-first diagnostic engine to correlate FinOps spend, RTO/SLA breaches, zombie utilization, and anomalous source IPs.",
        action:
          "Implemented deterministic rules in pure JS: <5% zombie detection, >1.25x per-service baseline spike flagging, >60m RTO alerts, and >=3x median IP anomaly scoring.",
        result: `Surfaced ${fmtMoney(totalWaste, "$")} in recoverable waste/risk across ${flagged.length} flagged events (${highCount} HIGH severity) with instant CSV audit export.`,
      },
    };
  }

  /* =========================================================================
   * MODE 2: FINANCE — VENDOR & INVOICE LEAK AUDIT
   * ========================================================================= */
  function analyzeFinance(rows) {
    const flagged = [];
    const anomalyDates = new Set();
    let totalSpend = 0;

    // Sort chronologically for duplicate & price-creep checks
    const sorted = [...rows].sort((a, b) =>
      toDateKey(a.date).localeCompare(toDateKey(b.date))
    );

    const seenVendorAmt = new Map();
    const itemPriceHistory = new Map();

    sorted.forEach((r) => {
      const dk = toDateKey(r.date);
      const dObj = parseDate(r.date);
      const vendor = String(r.vendor || "Unknown").trim();
      const item = String(r.item || "General").trim();
      const qty = parseNum(r.quantity) || 1;
      const unitPrice = parseNum(r.unit_price);
      const totalAmt =
        parseNum(r.total_amount) ?? (unitPrice !== null ? unitPrice * qty : 0);
      const usageStatus = String(r.usage_status || "").trim().toUpperCase();

      totalSpend += totalAmt;

      // 1. Duplicate Invoice (same vendor + same total_amount within <= 2 days)
      const dupKey = `${vendor.toLowerCase()}::${totalAmt}`;
      if (dObj && totalAmt > 0) {
        const prev = seenVendorAmt.get(dupKey);
        if (prev) {
          const diffHours = Math.abs(dObj.getTime() - prev.dateObj.getTime()) / 36e5;
          if (diffHours <= 48) {
            flagged.push({
              date: dk,
              entity: `${vendor} · ${item}`,
              driver: `Duplicate Invoice · ${vendor}`,
              metricDisplay: fmtMoney(totalAmt, "$"),
              severity: "HIGH",
              reason: `Duplicate Invoice within ${Math.round(diffHours)}h (matches ${prev.dateKey})`,
              savings: totalAmt,
              action: `Hold payment & request credit note from ${vendor}`,
            });
            anomalyDates.add(dk);
          }
        }
        seenVendorAmt.set(dupKey, { dateObj: dObj, dateKey: dk });
      }

      // 2. Unused Recurring Subscription (HIGH)
      if (usageStatus === "UNUSED" || usageStatus === "ZERO_USAGE") {
        flagged.push({
          date: dk,
          entity: `${vendor} · ${item}`,
          driver: `Unused SaaS · ${item}`,
          metricDisplay: fmtMoney(totalAmt, "$"),
          severity: "HIGH",
          reason: `Unused Recurring Subscription (${usageStatus})`,
          savings: totalAmt,
          action: `Cancel or reclaim ${item} license`,
        });
        anomalyDates.add(dk);
      }

      // Track unit_price for Silent Price Creep
      if (unitPrice !== null && unitPrice > 0) {
        const pk = `${vendor.toLowerCase()}::${item.toLowerCase()}`;
        if (!itemPriceHistory.has(pk)) {
          itemPriceHistory.set(pk, {
            vendor,
            item,
            earliestPrice: unitPrice,
            earliestDate: dk,
            latestPrice: unitPrice,
            latestDate: dk,
            latestQty: qty,
          });
        } else {
          const h = itemPriceHistory.get(pk);
          h.latestPrice = unitPrice;
          h.latestDate = dk;
          h.latestQty = qty;
        }
      }
    });

    // 3. Silent Price Creep (> 10% hike from earliest to latest)
    itemPriceHistory.forEach((h) => {
      if (h.earliestPrice > 0 && h.latestPrice > h.earliestPrice) {
        const hikePct = ((h.latestPrice - h.earliestPrice) / h.earliestPrice) * 100;
        if (hikePct > 10) {
          const leak = Math.round((h.latestPrice - h.earliestPrice) * h.latestQty * 100) / 100;
          flagged.push({
            date: h.latestDate,
            entity: `${h.vendor} · ${h.item}`,
            driver: `Price Creep · ${h.item}`,
            metricDisplay: `+${hikePct.toFixed(1)}% (${fmtMoney(h.earliestPrice, "$")}→${fmtMoney(h.latestPrice, "$")})`,
            severity: hikePct >= 25 ? "HIGH" : "MEDIUM",
            reason: `Silent Price Creep (+${hikePct.toFixed(1)}% since ${h.earliestDate})`,
            savings: leak,
            action: `Renegotiate ${h.item} rate card with ${h.vendor}`,
          });
          anomalyDates.add(h.latestDate);
        }
      }
    });

    const totalLeaks = flagged.reduce((acc, f) => acc + (f.savings || 0), 0);
    const highCount = flagged.filter((f) => f.severity === "HIGH").length;
    const medCount = flagged.filter((f) => f.severity === "MEDIUM").length;
    const breakdown = topDriversFromFlagged(flagged);
    const topDriver = breakdown[0] ? breakdown[0].label : "None";

    return {
      mode: "finance",
      currency: "$",
      metricLabel: "Invoice Spend ($)",
      kpis: [
        {
          label: "Total Audited Spend",
          value: fmtMoney(totalSpend, "$"),
          sub: `${rows.length} vendor invoices`,
        },
        {
          label: "Total Leaks / Waste Detected",
          value: fmtMoney(totalLeaks, "$"),
          sub: "Duplicates + unused SaaS + price creep",
          highlight: true,
        },
        {
          label: "Top Leak Driver",
          value: topDriver,
          sub: breakdown[0] ? `${fmtMoney(breakdown[0].value, "$")} recoverable` : "Clean ledger",
        },
        {
          label: "Flagged Anomalies",
          value: String(flagged.length),
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
        },
      ],
      timeSeries: buildTimeSeries(rows, "date", "total_amount", anomalyDates),
      breakdownTitle: "Top Vendor Leak Drivers ($ Recoverable)",
      breakdown,
      flagged,
      summaryText: [
        `SignalLens Audit [Finance & Vendor Invoices]`,
        `- Audited: ${rows.length} invoices (${fmtMoney(totalSpend, "$")} total spend)`,
        `- Total Recoverable Leaks: ${fmtMoney(totalLeaks, "$")}`,
        `- Flagged Anomalies: ${flagged.length} (${highCount} HIGH, ${medCount} MEDIUM)`,
        `- Top Leak Driver: ${topDriver}`,
      ].join("\n"),
      starStory: {
        situation:
          "Finance teams reviewing 6-month vendor ledgers missed 48-hour duplicate invoices, gradual >10% unit-price creep, and zero-usage SaaS seats.",
        task:
          "Design a client-side invoice audit engine that flags billing leaks without uploading sensitive financial CSVs to external servers.",
        action:
          "Built 48-hour vendor+amount duplicate matching, earliest-vs-latest unit-price creep tracking (>10%), and ZERO_USAGE subscription detection.",
        result: `Detected ${fmtMoney(totalLeaks, "$")} in recoverable leaks across ${flagged.length} flagged items with one-click dispute CSV export.`,
      },
    };
  }

  /* =========================================================================
   * MODE 3: CONSUMER — PERSONAL & QUICK-COMMERCE SPEND
   * ========================================================================= */
  function analyzeConsumer(rows) {
    const flagged = [];
    const anomalyDates = new Set();
    let totalSpend = 0;

    const sorted = [...rows].sort((a, b) =>
      String(a.timestamp || "").localeCompare(String(b.timestamp || ""))
    );

    const dayOrder = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const daySpend = new Map(dayOrder.map((d) => [d, 0]));
    let weekdaySum = 0;
    let weekdayCount = 0;
    const itemHistory = new Map();
    const smallRecurring = new Map();

    // First pass: compute weekday baseline & item histories
    sorted.forEach((r) => {
      const spend = parseNum(r.total_spend) || 0;
      totalSpend += spend;
      const dObj = parseDate(r.timestamp);
      if (dObj) {
        const dow = dayOrder[dObj.getDay()];
        daySpend.set(dow, (daySpend.get(dow) || 0) + spend);
        if (dObj.getDay() >= 1 && dObj.getDay() <= 5) {
          weekdaySum += spend;
          weekdayCount += 1;
        }
      }
    });

    const weekdayAvgOrder = weekdayCount > 0 ? weekdaySum / weekdayCount : 0;

    // Second pass: detect anomalies
    sorted.forEach((r) => {
      const dk = toDateKey(r.timestamp);
      const dObj = parseDate(r.timestamp);
      const app = String(r.app || "Quick-Commerce").trim();
      const item = String(r.item || "Order").trim();
      const unitPrice = parseNum(r.unit_price) ?? parseNum(r.total_spend) ?? 0;
      const spend = parseNum(r.total_spend) || 0;

      // Track repeat item inflation & small recurring leaks
      const ik = item.toLowerCase();
      if (unitPrice > 0) {
        if (!itemHistory.has(ik)) {
          itemHistory.set(ik, {
            item,
            app,
            earliestPrice: unitPrice,
            earliestDate: dk,
            latestPrice: unitPrice,
            latestDate: dk,
          });
        } else {
          const ih = itemHistory.get(ik);
          ih.latestPrice = unitPrice;
          ih.latestDate = dk;
        }
      }

      if (unitPrice > 0 && unitPrice <= 300) {
        if (!smallRecurring.has(ik)) {
          smallRecurring.set(ik, { item, count: 0, total: 0 });
        }
        const sr = smallRecurring.get(ik);
        sr.count += 1;
        sr.total += spend;
      }

      // 1. Impulse Spend Peak: Late-night (22:00 - 02:00) or Weekend Spike (> 1.5x weekday avg)
      if (dObj) {
        const hr = dObj.getHours();
        const isLateNight = hr >= 22 || hr < 2;
        const isWeekend = dObj.getDay() === 0 || dObj.getDay() === 6;

        if (isLateNight) {
          flagged.push({
            date: dk,
            entity: `${app} · ${item}`,
            driver: `Late-Night Impulse (${String(hr).padStart(2, "0")}:00)`,
            metricDisplay: fmtMoney(spend, "₹"),
            severity: "HIGH",
            reason: `Late-night impulse order at ${String(hr).padStart(2, "0")}:${String(dObj.getMinutes()).padStart(2, "0")}`,
            savings: spend,
            action: "Set post-10 PM app curfew or batch next-day",
          });
          anomalyDates.add(dk);
        } else if (isWeekend && weekdayAvgOrder > 0 && spend > weekdayAvgOrder * 1.5) {
          const mult = (spend / weekdayAvgOrder).toFixed(1);
          flagged.push({
            date: dk,
            entity: `${app} · ${item}`,
            driver: `Weekend Spike`,
            metricDisplay: `${fmtMoney(spend, "₹")} (${mult}x avg)`,
            severity: "MEDIUM",
            reason: `Weekend spend spike (${mult}x weekday order avg ${fmtMoney(weekdayAvgOrder, "₹")})`,
            savings: Math.round((spend - weekdayAvgOrder) * 100) / 100,
            action: "Cap weekend dining/delivery budget",
          });
          anomalyDates.add(dk);
        }
      }
    });

    // 2. Item Price Inflation (> 5%)
    itemHistory.forEach((ih) => {
      if (ih.earliestPrice > 0 && ih.latestPrice > ih.earliestPrice) {
        const infPct = ((ih.latestPrice - ih.earliestPrice) / ih.earliestPrice) * 100;
        if (infPct >= 5) {
          flagged.push({
            date: ih.latestDate,
            entity: `${ih.app} · ${ih.item}`,
            driver: `Inflation · ${ih.item}`,
            metricDisplay: `+${infPct.toFixed(1)}% (₹${ih.earliestPrice}→₹${ih.latestPrice})`,
            severity: "MEDIUM",
            reason: `Item price inflation +${infPct.toFixed(1)}% since ${ih.earliestDate}`,
            savings: ih.latestPrice - ih.earliestPrice,
            action: `Switch brand or buy ${ih.item} in bulk`,
          });
          anomalyDates.add(ih.latestDate);
        }
      }
    });

    // 3. Top Recurring Small Leaks (unit_price <= 300 && order_count >= 5)
    const recurringLeaks = Array.from(smallRecurring.values())
      .filter((s) => s.count >= 5)
      .sort((a, b) => b.total - a.total);

    recurringLeaks.forEach((rl) => {
      flagged.push({
        date: sorted[sorted.length - 1] ? toDateKey(sorted[sorted.length - 1].timestamp) : "Summary",
        entity: `${rl.item} (${rl.count}x)`,
        driver: `Recurring Leak · ${rl.item}`,
        metricDisplay: `${fmtMoney(rl.total, "₹")} (${rl.count} orders)`,
        severity: "MEDIUM",
        reason: `Small recurring leak: ${rl.count} orders <= ₹300/unit totaling ${fmtMoney(rl.total, "₹")}`,
        savings: Math.round(rl.total * 0.25),
        action: `Bundle ${rl.item} into weekly grocery run`,
      });
    });

    const totalImpulseAndLeaks = flagged.reduce((acc, f) => acc + (f.savings || 0), 0);
    const highCount = flagged.filter((f) => f.severity === "HIGH").length;
    const medCount = flagged.filter((f) => f.severity === "MEDIUM").length;

    const breakdown = dayOrder.map((d) => ({
      label: d,
      value: Math.round((daySpend.get(d) || 0) * 100) / 100,
    }));
    const topPeakDay = [...breakdown].sort((a, b) => b.value - a.value)[0];

    return {
      mode: "consumer",
      currency: "₹",
      metricLabel: "Daily Spend (₹)",
      kpis: [
        {
          label: "Total Audited Spend",
          value: fmtMoney(totalSpend, "₹"),
          sub: `${rows.length} quick-commerce orders`,
        },
        {
          label: "Total Leaks / Impulse Spend",
          value: fmtMoney(totalImpulseAndLeaks, "₹"),
          sub: "Late-night + weekend spikes + inflation",
          highlight: true,
        },
        {
          label: "Peak Spend Day",
          value: topPeakDay ? `${topPeakDay.label} (${fmtMoney(topPeakDay.value, "₹")})` : "N/A",
          sub: recurringLeaks[0]
            ? `Top habit: ${recurringLeaks[0].item} (${recurringLeaks[0].count}x)`
            : "No recurring leak >=5x",
        },
        {
          label: "Flagged Anomalies",
          value: String(flagged.length),
          sub: `${highCount} HIGH · ${medCount} MEDIUM`,
        },
      ],
      timeSeries: buildTimeSeries(rows, "timestamp", "total_spend", anomalyDates),
      breakdownTitle: "Spend by Day of Week (₹)",
      breakdown,
      flagged,
      summaryText: [
        `SignalLens Audit [Personal & Quick-Commerce]`,
        `- Audited: ${rows.length} orders (${fmtMoney(totalSpend, "₹")} total spend)`,
        `- Impulse & Leak Potential Savings: ${fmtMoney(totalImpulseAndLeaks, "₹")}`,
        `- Flagged Anomalies: ${flagged.length} (${highCount} HIGH, ${medCount} MEDIUM)`,
        `- Peak Spend Day: ${topPeakDay ? topPeakDay.label : "N/A"}`,
      ].join("\n"),
      starStory: {
        situation:
          "Frequent quick-commerce orders (Swiggy Instamart, Zepto, Blinkit, Zomato) masked silent unit-price inflation and late-night impulse habits.",
        task:
          "Create a personal spend analyzer that extracts hour-of-day, day-of-week spikes, repeat-item inflation, and micro-order leaks in-browser.",
        action:
          "Engineered timestamp parsing for 22:00–02:00 impulse detection, >1.5x weekend spike alerts, and >=5x recurring small-ticket aggregation.",
        result: `Uncovered ${fmtMoney(totalImpulseAndLeaks, "₹")} in avoidable/inflated spend across ${flagged.length} flagged signals.`,
      },
    };
  }

  function runAudit(mode, rows) {
    const safeRows = Array.isArray(rows) ? rows : [];
    if (mode === "finance") return analyzeFinance(safeRows);
    if (mode === "consumer") return analyzeConsumer(safeRows);
    return analyzeCloudOps(safeRows);
  }

  global.LeakScopeEngine = { runAudit };
})(window);
