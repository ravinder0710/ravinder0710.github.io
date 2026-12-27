/**
 * SignalLens Star-Schema DAX Cockpit (Pure Client-Side, Zero Hardcoding)
 * Dynamically computes commercial, target, margin, menu, booking, loyalty,
 * wallet, voucher, omnichannel, AI auto-reply, review, and action-plan DAX
 * measures across single-table or multi-table Star-Schema uploads (e.g., Emperor Cuisine).
 * Honors active BranchName / BranchKey slicer propagation across every Fact table.
 */
(function (global) {
  "use strict";

  let daxCharts = [];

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
    const cleaned = String(v).replace(/[^0-9.-]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  function hasCol(rows, name) {
    return Boolean(rows && rows.length && Object.prototype.hasOwnProperty.call(rows[0], name));
  }

  function findTable(tables, regex) {
    if (!tables || !tables.length) return null;
    return tables.find((t) => regex.test(String(t.name || ""))) || null;
  }

  function fmtCompact(val, sym) {
    const abs = Math.abs(val || 0);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
    return `${sign}${sym}${Math.round(abs).toLocaleString("en-US")}`;
  }

  function fmtExact(val, sym) {
    return `${sym}${Math.round(val || 0).toLocaleString("en-US")}`;
  }

  function fmtPct(num, den) {
    if (!den || !Number.isFinite(den)) return null;
    return (num / den) * 100;
  }

  function destroyCharts() {
    daxCharts.forEach((c) => {
      try { c.destroy(); } catch {}
    });
    daxCharts = [];
  }

  function filterByBranch(rows, allowedBranchKeys) {
    if (!rows || !rows.length || !allowedBranchKeys) return rows || [];
    if (!hasCol(rows, "BranchKey")) return rows;
    return rows.filter((r) => allowedBranchKeys.has(String(r.BranchKey ?? "").trim()));
  }

  function buildBranchLookup(tables, factRows) {
    const dimBranch = findTable(tables, /dim[_-]?branch/i);
    const keyToName = new Map();
    const nameToKey = new Map();
    if (dimBranch && dimBranch.rows) {
      dimBranch.rows.forEach((b) => {
        const k = String(b.BranchKey ?? "").trim();
        const nm = String(b.ShortName || b.BranchName || `Branch ${k}`).trim();
        const full = String(b.BranchName || nm).trim();
        if (k) {
          keyToName.set(k, nm);
          nameToKey.set(full.toLowerCase(), k);
          nameToKey.set(nm.toLowerCase(), k);
        }
      });
    } else if (factRows && factRows.length && hasCol(factRows, "BranchKey") && hasCol(factRows, "BranchName")) {
      factRows.forEach((r) => {
        const k = String(r.BranchKey ?? "").trim();
        const full = String(r.BranchName || "").trim();
        const short = full.replace(/^Emperor Cuisine Restaurant\s+/i, "") || full;
        if (k && full && !keyToName.has(k)) {
          keyToName.set(k, short);
          nameToKey.set(full.toLowerCase(), k);
          nameToKey.set(short.toLowerCase(), k);
        }
      });
    }
    return { keyToName, nameToKey, dimBranch };
  }

  function getActiveBranchKeys(slicerValues, branchInfo) {
    if (!slicerValues) return null;
    const keys = Object.keys(slicerValues);
    for (const col of keys) {
      const val = String(slicerValues[col] || "").trim();
      if (!val || val === "ALL") continue;
      if (/^branchkey$/i.test(col)) {
        return new Set([val]);
      }
      if (/^(branchname|branch|shortname)$/i.test(col)) {
        const mapped = branchInfo.nameToKey.get(val.toLowerCase());
        if (mapped) return new Set([mapped]);
      }
    }
    return null;
  }

  function detectDaxApplicability(tables, factRows) {
    if (!factRows || !factRows.length) return false;
    const hasOrderMargin =
      hasCol(factRows, "NetLineSales") ||
      (hasCol(factRows, "GrossProfit") && hasCol(factRows, "LineCost")) ||
      (hasCol(factRows, "LineType") && hasCol(factRows, "IsAddOn"));
    const hasSalesBills =
      hasCol(factRows, "NetSales") ||
      hasCol(factRows, "BillAmount") ||
      hasCol(factRows, "UpsellAmount") ||
      hasCol(factRows, "IsMemberSale");
    const hasCompanion = Boolean(
      findTable(tables, /fact[_-]?(sales|orderitems|target|booking|review|aireplylog|wallet|voucher|platformenquiry|actionplan)/i)
    );
    return hasOrderMargin || hasSalesBills || hasCompanion;
  }

  function computeMetrics(ctx) {
    const tables = ctx.tables || [];
    const factRows = ctx.factRows || [];
    const slicerValues = ctx.slicerValues || {};
    const sym = ctx.currency || "RM";

    const branchInfo = buildBranchLookup(tables, factRows);
    const activeBranchKeys = getActiveBranchKeys(slicerValues, branchInfo);
    const activeBranchLabel = activeBranchKeys
      ? Array.from(activeBranchKeys).map((k) => branchInfo.keyToName.get(k) || `Branch ${k}`).join(", ")
      : "All Branches";

    const tSales = findTable(tables, /fact[_-]?sales/i);
    const tOrder = findTable(tables, /fact[_-]?orderitems/i);
    const tTarget = findTable(tables, /fact[_-]?target/i);
    const tBooking = findTable(tables, /fact[_-]?booking/i);
    const tReview = findTable(tables, /fact[_-]?review/i);
    const tAi = findTable(tables, /fact[_-]?aireplylog/i);
    const tWallet = findTable(tables, /fact[_-]?wallet/i);
    const tVoucher = findTable(tables, /fact[_-]?voucher/i);
    const tEnquiry = findTable(tables, /fact[_-]?platformenquiry/i);
    const tAction = findTable(tables, /fact[_-]?actionplan/i);
    const tCust = findTable(tables, /dim[_-]?customer/i);
    const tMenu = findTable(tables, /dim[_-]?menuitem/i);
    const tTable = findTable(tables, /dim[_-]?table/i);
    const tFollowers = findTable(tables, /fact[_-]?platformfollowers/i);

    const salesRows = tSales ? filterByBranch(tSales.rows, activeBranchKeys) : (hasCol(factRows, "NetSales") || hasCol(factRows, "BillAmount") ? factRows : null);
    const orderRows = tOrder && tOrder.rows === ctx.allFactRows ? factRows : (tOrder ? filterByBranch(tOrder.rows, activeBranchKeys) : (hasCol(factRows, "NetLineSales") || hasCol(factRows, "GrossProfit") ? factRows : null));
    const targetRows = tTarget ? filterByBranch(tTarget.rows, activeBranchKeys) : null;
    const bookingRows = tBooking ? filterByBranch(tBooking.rows, activeBranchKeys) : null;
    const reviewRows = tReview ? filterByBranch(tReview.rows, activeBranchKeys) : null;
    const aiRows = tAi ? filterByBranch(tAi.rows, activeBranchKeys) : null;
    const walletRows = tWallet ? filterByBranch(tWallet.rows, activeBranchKeys) : null;
    const voucherRows = tVoucher ? filterByBranch(tVoucher.rows, activeBranchKeys) : null;
    const enquiryRows = tEnquiry ? filterByBranch(tEnquiry.rows, activeBranchKeys) : null;
    const actionRows = tAction
      ? (activeBranchKeys ? tAction.rows.filter((r) => String(r.BranchKey) === "0" || activeBranchKeys.has(String(r.BranchKey ?? "").trim())) : tAction.rows)
      : null;

    // 1. Commercial / Sales / Order Margin Measures
    const commercialCards = [];
    let totalNetSales = 0;
    let totalBillAmt = 0;
    let totalGross = 0;
    let totalDisc = 0;
    let billSet = new Set();

    if (salesRows && salesRows.length && hasCol(salesRows, "NetSales")) {
      let memberSales = 0;
      let upsellSum = 0;
      const usedTables = new Set();
      const hasBillAmt = hasCol(salesRows, "BillAmount");
      const hasGross = hasCol(salesRows, "GrossSales");
      const hasDisc = hasCol(salesRows, "DiscountAmount");
      const hasUpsell = hasCol(salesRows, "UpsellAmount");
      const hasTableKey = hasCol(salesRows, "TableKey");
      for (const r of salesRows) {
        const ns = toNum(r.NetSales);
        totalNetSales += ns;
        totalBillAmt += hasBillAmt ? toNum(r.BillAmount) : ns;
        totalGross += hasGross ? toNum(r.GrossSales) : ns;
        totalDisc += hasDisc ? toNum(r.DiscountAmount) : 0;
        upsellSum += hasUpsell ? toNum(r.UpsellAmount) : 0;
        if (String(r.IsMemberSale || "").toLowerCase() === "yes") memberSales += ns;
        if (r.BillID) billSet.add(r.BillID);
        if (hasTableKey && String(r.TableKey) !== "0" && r.TableKey !== "") usedTables.add(String(r.TableKey));
      }
      const billCnt = billSet.size || salesRows.length;
      const abv = totalNetSales / billCnt;
      const abvBill = totalBillAmt / billCnt;
      const memPct = fmtPct(memberSales, totalNetSales);
      const discPct = fmtPct(totalDisc, totalGross);

      commercialCards.push({
        label: "Total Sales (NetSales)",
        value: fmtCompact(totalNetSales, sym),
        sub: `Collected BillAmount: ${fmtCompact(totalBillAmt, sym)}`,
      });
      commercialCards.push({
        label: "Bill Count & Avg Bill",
        value: billCnt.toLocaleString("en-US"),
        sub: `ABV: ${sym}${abv.toFixed(2)} net · ${sym}${abvBill.toFixed(2)} gross`,
      });
      if (memPct !== null) {
        commercialCards.push({
          label: "Member Sales %",
          value: `${memPct.toFixed(1)}%`,
          sub: `${fmtCompact(memberSales, sym)} loyalty revenue`,
        });
      }
      if (upsellSum > 0) {
        commercialCards.push({
          label: "Staff Upsell Amount",
          value: fmtCompact(upsellSum, sym),
          sub: `SUM(Fact_Sales[UpsellAmount])`,
        });
      }
      if (discPct !== null && totalDisc > 0) {
        commercialCards.push({
          label: "Discount Leakage",
          value: fmtCompact(totalDisc, sym),
          sub: `${discPct.toFixed(1)}% of gross sales`,
          alert: discPct >= 10,
        });
      }
      if (usedTables.size > 0) {
        const turnover = billCnt / usedTables.size;
        const totalPhys = tTable ? tTable.rows.filter((x) => String(x.TableKey) !== "0" && (!activeBranchKeys || activeBranchKeys.has(String(x.BranchKey)))).length : 0;
        const utilPct = totalPhys > 0 ? `${((usedTables.size / totalPhys) * 100).toFixed(1)}% util` : `${usedTables.size} tables`;
        commercialCards.push({
          label: "Table Turnover",
          value: `${turnover.toFixed(1)}x`,
          sub: `Bills ÷ tables · ${utilPct}`,
        });
      }
    }

    if (orderRows && orderRows.length && (hasCol(orderRows, "NetLineSales") || hasCol(orderRows, "GrossProfit"))) {
      let oNet = 0;
      let oGross = 0;
      let oDisc = 0;
      let oCost = 0;
      let oGp = 0;
      let drinkSales = 0;
      let addOnSales = 0;
      let highFoodCostLines = 0;
      let deepDiscLines = 0;
      const oBills = new Set();
      const hasNLS = hasCol(orderRows, "NetLineSales");
      const hasGLS = hasCol(orderRows, "GrossLineSales");
      const hasLD = hasCol(orderRows, "LineDiscount");
      const hasLC = hasCol(orderRows, "LineCost");
      const hasGP = hasCol(orderRows, "GrossProfit");
      for (const r of orderRows) {
        const ns = hasNLS ? toNum(r.NetLineSales) : toNum(r.GrossLineSales);
        const gs = hasGLS ? toNum(r.GrossLineSales) : ns;
        const ld = hasLD ? toNum(r.LineDiscount) : 0;
        const lc = hasLC ? toNum(r.LineCost) : 0;
        const gp = hasGP ? toNum(r.GrossProfit) : (ns - lc);
        oNet += ns; oGross += gs; oDisc += ld; oCost += lc; oGp += gp;
        if (r.BillID) oBills.add(r.BillID);
        if (String(r.LineType || "").toLowerCase() === "drink") drinkSales += ns;
        if (String(r.IsAddOn || "").toLowerCase() === "yes") addOnSales += ns;
        if (ns > 0 && lc / ns > 0.45) highFoodCostLines += 1;
        if (gs > 0 && ld / gs >= 0.2) deepDiscLines += 1;
      }
      if (!totalNetSales) {
        totalNetSales = oNet;
        const bCnt = oBills.size || orderRows.length;
        commercialCards.push({
          label: "Total Net Line Sales",
          value: fmtCompact(oNet, sym),
          sub: `${bCnt.toLocaleString("en-US")} bills · ABV ${sym}${(oNet / bCnt).toFixed(2)}`,
        });
      }
      const foodCostPct = fmtPct(oCost, oNet);
      const gpPct = fmtPct(oGp, oNet);
      if (oGp !== 0) {
        commercialCards.push({
          label: "Gross Profit & Margin",
          value: fmtCompact(oGp, sym),
          sub: `${gpPct !== null ? gpPct.toFixed(1) : "0"}% gross margin`,
        });
      }
      if (foodCostPct !== null && oCost > 0) {
        commercialCards.push({
          label: "Food Cost % (COGS)",
          value: `${foodCostPct.toFixed(1)}%`,
          sub: `${fmtCompact(oCost, sym)} · ${highFoodCostLines.toLocaleString("en-US")} lines >45%`,
          alert: foodCostPct >= 40 || highFoodCostLines > orderRows.length * 0.15,
        });
      }
      if (drinkSales > 0 || addOnSales > 0) {
        commercialCards.push({
          label: "Drink & Add-On Sales",
          value: fmtCompact(drinkSales + addOnSales, sym),
          sub: `Drinks ${fmtCompact(drinkSales, sym)} · Add-Ons ${fmtCompact(addOnSales, sym)}`,
        });
      }
      if (deepDiscLines > 0 && !commercialCards.some((c) => c.label === "Discount Leakage")) {
        const discPct = fmtPct(oDisc, oGross);
        commercialCards.push({
          label: "Discount Leak Lines",
          value: fmtCompact(oDisc, sym),
          sub: `${discPct ? discPct.toFixed(1) : "0"}% of gross · ${deepDiscLines.toLocaleString("en-US")} lines ≥20%`,
          alert: deepDiscLines > 0,
        });
      }
    }

    // Target Achievement %
    let targetTotal = 0;
    if (targetRows && targetRows.length && hasCol(targetRows, "WeightedMonthlyTarget")) {
      targetTotal = targetRows.reduce((s, r) => s + toNum(r.WeightedMonthlyTarget), 0);
      if (targetTotal > 0 && totalNetSales > 0) {
        const achPct = (totalNetSales / targetTotal) * 100;
        const billAchPct = totalBillAmt > 0 ? (totalBillAmt / targetTotal) * 100 : null;
        const gap = targetTotal - totalNetSales;
        const badge = achPct >= 100 ? "🟢 On Track" : achPct >= 90 ? "🟡 Watch" : "🔴 At Risk";
        commercialCards.unshift({
          label: "Target Achievement %",
          value: `${achPct.toFixed(1)}%`,
          sub: `${badge} · Net vs ${fmtCompact(targetTotal, sym)}${billAchPct ? ` (BillAmt ${billAchPct.toFixed(1)}%)` : ""}`,
          alert: achPct < 90,
        });
        commercialCards.push({
          label: "Sales Gap vs Target",
          value: gap > 0 ? `-${fmtCompact(gap, sym)}` : `+${fmtCompact(Math.abs(gap), sym)}`,
          sub: "Target − NetSales",
          alert: gap > 0,
        });
      }
    }

    // 2. Bookings, Loyalty, Wallet, Vouchers
    const opsCards = [];
    if (bookingRows && bookingRows.length) {
      const tot = bookingRows.length;
      const conf = bookingRows.filter((r) => r.Status === "Confirmed").length;
      const canc = bookingRows.filter((r) => r.Status === "Cancelled").length;
      const noshow = bookingRows.filter((r) => r.Status === "No-Show").length;
      opsCards.push({
        label: "Booking Conversion %",
        value: `${((conf / tot) * 100).toFixed(1)}%`,
        sub: `${conf.toLocaleString("en-US")} / ${tot.toLocaleString("en-US")} confirmed`,
      });
      opsCards.push({
        label: "Cancel / No-Show Rate",
        value: `${((canc / tot) * 100).toFixed(1)}% / ${((noshow / tot) * 100).toFixed(1)}%`,
        sub: `${(canc + noshow).toLocaleString("en-US")} lost reservations`,
        alert: ((canc + noshow) / tot) >= 0.25,
      });
    }

    if (tCust && tCust.rows && tCust.rows.length) {
      const members = tCust.rows.filter((c) => String(c.CustomerKey) !== "0");
      const active = members.filter((c) => String(c.Status) === "Active").length;
      const inactive = members.filter((c) => String(c.Status) === "Inactive").length;
      const churnPct = members.length ? (inactive / members.length) * 100 : 0;
      opsCards.push({
        label: "Active Members & Churn",
        value: `${churnPct.toFixed(1)}% churn`,
        sub: `${active.toLocaleString("en-US")} active · ${inactive.toLocaleString("en-US")} inactive`,
        alert: churnPct >= 25,
      });
    }

    if (walletRows && walletRows.length) {
      let topUp = 0;
      let netBal = 0;
      for (const r of walletRows) {
        const amt = toNum(r.Amount);
        netBal += amt;
        if (String(r.TxnType || "").toLowerCase().includes("top")) topUp += amt;
      }
      opsCards.push({
        label: "Wallet Liquidity / Liability",
        value: fmtCompact(netBal, sym),
        sub: `Top-Ups: ${fmtCompact(topUp, sym)}`,
      });
    }

    if (voucherRows && voucherRows.length) {
      const tot = voucherRows.length;
      const red = voucherRows.filter((r) => r.Status === "Redeemed").length;
      opsCards.push({
        label: "Voucher Redemption %",
        value: `${((red / tot) * 100).toFixed(1)}%`,
        sub: `${red.toLocaleString("en-US")} / ${tot.toLocaleString("en-US")} redeemed`,
      });
    }

    if (enquiryRows && enquiryRows.length) {
      const tot = enquiryRows.length;
      const conv = enquiryRows.filter((r) => String(r.ConvertedToBooking || "").toLowerCase() === "yes").length;
      opsCards.push({
        label: "Enquiry → Booking %",
        value: `${((conv / tot) * 100).toFixed(1)}%`,
        sub: `${conv.toLocaleString("en-US")} / ${tot.toLocaleString("en-US")} enquiries`,
      });
    }

    if (aiRows && aiRows.length) {
      const tot = aiRows.length;
      const succ = aiRows.filter((r) => String(r.AISuccess || "").toLowerCase() === "yes").length;
      const take = aiRows.filter((r) => String(r.HumanTakeover || "").toLowerCase() === "yes").length;
      const bk = aiRows.filter((r) => String(r.BookingConversion || "").toLowerCase() === "yes").length;
      const avgSec = aiRows.reduce((s, r) => s + toNum(r.ResponseTimeSec), 0) / tot;
      const succRate = succ / tot;
      const bkRate = bk / tot;
      const takeRate = take / tot;
      const eff = (0.5 * succRate + 0.3 * bkRate + 0.2 * (1 - takeRate)) * 100;
      opsCards.push({
        label: "AI Efficiency Score",
        value: `${eff.toFixed(1)} / 100`,
        sub: `Success ${(succRate * 100).toFixed(1)}% · Takeover ${(takeRate * 100).toFixed(1)}% · ${avgSec.toFixed(1)}s`,
      });
    }

    if (reviewRows && reviewRows.length) {
      const tot = reviewRows.length;
      const avgR = reviewRows.reduce((s, r) => s + toNum(r.Rating), 0) / tot;
      const comp = reviewRows.filter((r) => String(r.HasComplaint || "").toLowerCase() === "yes").length;
      const dishComp = reviewRows.filter((r) => String(r.HasComplaint || "").toLowerCase() === "yes" && String(r.MenuItemKey) !== "0").length;
      opsCards.push({
        label: "Avg Rating & Complaints",
        value: `${avgR.toFixed(2)} / 5`,
        sub: `${comp} complaints (${dishComp} dish-level) · ${tot.toLocaleString("en-US")} reviews`,
        alert: avgR < 4.0,
      });
    }

    if (tFollowers && tFollowers.rows && tFollowers.rows.length) {
      const latestYm = tFollowers.rows.reduce((mx, r) => (String(r.YearMonth || "") > mx ? String(r.YearMonth) : mx), "");
      const latestRows = latestYm ? tFollowers.rows.filter((r) => String(r.YearMonth) === latestYm) : tFollowers.rows;
      const totalFol = latestRows.reduce((s, r) => s + toNum(r.Followers) + toNum(r.Members) + toNum(r.Subscribers), 0);
      opsCards.push({
        label: "Digital Audience Footprint",
        value: fmtCompact(totalFol, ""),
        sub: `Latest snapshot (${latestYm || "all"}) across platforms`,
      });
    }

    if (actionRows && actionRows.length) {
      const totalImpact = actionRows.reduce((s, r) => s + toNum(r.ExpectedImpactRM), 0);
      const openCnt = actionRows.filter((r) => String(r.Status || "").toLowerCase() === "open").length;
      opsCards.push({
        label: "Action Plan Pipeline",
        value: fmtCompact(totalImpact, sym),
        sub: `${actionRows.length} initiatives (${openCnt} open)`,
      });
    }

    return {
      sym,
      activeBranchLabel,
      branchInfo,
      salesRows,
      orderRows,
      targetRows,
      bookingRows,
      reviewRows,
      aiRows,
      tMenu,
      tCust,
      commercialCards,
      opsCards,
    };
  }

  function renderCardsHtml(cards) {
    return cards
      .map(
        (c) => `
      <article class="ls-kpi ${c.alert ? "is-alert" : ""}">
        <div class="ls-kpi-label">${esc(c.label)}</div>
        <div class="ls-kpi-val">${esc(c.value)}</div>
        <div class="ls-kpi-sub">${esc(c.sub)}</div>
      </article>`
      )
      .join("");
  }

  function render(ctx) {
    const container = document.getElementById("daxSuiteSection");
    if (!container) return;
    destroyCharts();

    if (!detectDaxApplicability(ctx.tables, ctx.factRows)) {
      container.style.display = "none";
      container.innerHTML = "";
      return;
    }

    const m = computeMetrics(ctx);
    const allCards = [...m.commercialCards, ...m.opsCards];
    if (!allCards.length) {
      container.style.display = "none";
      return;
    }

    const chartConfigs = [];

    // Chart 1: Branch Target vs Actual Achievement (when Fact_Target exists)
    if (m.targetRows && m.targetRows.length && (m.salesRows || m.orderRows)) {
      const srcRows = m.salesRows || m.orderRows;
      const amtKey = hasCol(srcRows, "NetSales") ? "NetSales" : "NetLineSales";
      const actMap = new Map();
      const tgtMap = new Map();
      srcRows.forEach((r) => {
        const bk = String(r.BranchKey ?? "").trim();
        if (bk) actMap.set(bk, (actMap.get(bk) || 0) + toNum(r[amtKey]));
      });
      m.targetRows.forEach((r) => {
        const bk = String(r.BranchKey ?? "").trim();
        if (bk) tgtMap.set(bk, (tgtMap.get(bk) || 0) + toNum(r.WeightedMonthlyTarget));
      });
      const bKeys = Array.from(new Set([...actMap.keys(), ...tgtMap.keys()]));
      const bRows = bKeys
        .map((bk) => {
          const act = actMap.get(bk) || 0;
          const tgt = tgtMap.get(bk) || 0;
          return { name: m.branchInfo.keyToName.get(bk) || `Branch ${bk}`, act, tgt, pct: tgt > 0 ? (act / tgt) * 100 : 0 };
        })
        .sort((a, b) => b.pct - a.pct);

      if (bRows.length) {
        chartConfigs.push({
          id: "daxChartTarget",
          title: `Branch Actual vs Target (${m.sym})`,
          sub: "Green ≥100% · Amber 90–99% · Red <90% Achievement",
          config: {
            type: "bar",
            data: {
              labels: bRows.map((b) => `${b.name} (${b.pct.toFixed(1)}%)`),
              datasets: [
                { label: "Actual Net Sales", data: bRows.map((b) => Math.round(b.act)), backgroundColor: bRows.map((b) => (b.pct >= 100 ? "#2f5d50" : b.pct >= 90 ? "#c97a3e" : "#a03f20")), borderRadius: 4 },
                { label: "Weighted Target", data: bRows.map((b) => Math.round(b.tgt)), backgroundColor: "rgba(38,35,28,0.22)", borderRadius: 4 },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: true, position: "top", labels: { boxWidth: 10, font: { size: 11 } } } },
              scales: {
                y: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } },
                x: { grid: { display: false } },
              },
            },
          },
        });
      }
    }

    // Chart 2: Peak-Hour / Daypart Sales Curve (OrderHour 11–22)
    if (m.salesRows && m.salesRows.length && hasCol(m.salesRows, "OrderHour")) {
      const hrMap = new Map();
      m.salesRows.forEach((r) => {
        const hr = Math.round(toNum(r.OrderHour));
        if (hr >= 0 && hr <= 23) hrMap.set(hr, (hrMap.get(hr) || 0) + toNum(r.NetSales));
      });
      const hrs = Array.from(hrMap.keys()).sort((a, b) => a - b);
      if (hrs.length >= 2) {
        chartConfigs.push({
          id: "daxChartHour",
          title: `Sales by Order Hour — Daypart Curve (${m.sym})`,
          sub: "Highlights peak lunch (12–13) & dinner rush (19–20)",
          config: {
            type: "bar",
            data: {
              labels: hrs.map((h) => `${String(h).padStart(2, "0")}:00`),
              datasets: [{ label: "Net Sales", data: hrs.map((h) => Math.round(hrMap.get(h))), backgroundColor: hrs.map((h) => (h >= 12 && h <= 13) || (h >= 19 && h <= 20) ? "#a03f20" : "#5b7c99"), borderRadius: 4 }],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                y: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } },
                x: { grid: { display: false } },
              },
            },
          },
        });
      }
    }

    // Chart 3: Menu Engineering — Top Dishes by Gross Profit & Food Cost %
    if (m.orderRows && m.orderRows.length && (hasCol(m.orderRows, "ItemNameEN") || hasCol(m.orderRows, "MenuItemKey"))) {
      const menuMap = new Map();
      if (m.tMenu && m.tMenu.rows) {
        m.tMenu.rows.forEach((mi) => {
          menuMap.set(String(mi.MenuItemKey), String(mi.ItemNameEN || mi.ItemNameCN || `Dish ${mi.MenuItemKey}`));
        });
      }
      const dishMap = new Map();
      m.orderRows.forEach((r) => {
        const name = r.ItemNameEN || menuMap.get(String(r.MenuItemKey)) || `Item #${r.MenuItemKey}`;
        const cur = dishMap.get(name) || { sales: 0, cost: 0, gp: 0 };
        cur.sales += toNum(r.NetLineSales || r.GrossLineSales);
        cur.cost += toNum(r.LineCost);
        cur.gp += toNum(r.GrossProfit);
        dishMap.set(name, cur);
      });
      const topDishes = Array.from(dishMap.entries())
        .map(([name, d]) => ({ name, sales: d.sales, gp: d.gp, fcPct: d.sales > 0 ? (d.cost / d.sales) * 100 : 0 }))
        .sort((a, b) => b.gp - a.gp)
        .slice(0, 8);
      if (topDishes.length >= 2) {
        chartConfigs.push({
          id: "daxChartMenu",
          title: `Top Dishes by Gross Profit & Food Cost % (${m.sym})`,
          sub: "Red bar = Food Cost ≥40% margin pressure",
          config: {
            type: "bar",
            data: {
              labels: topDishes.map((d) => `${d.name.slice(0, 22)} (${d.fcPct.toFixed(0)}% FC)`),
              datasets: [{ label: "Gross Profit", data: topDishes.map((d) => Math.round(d.gp)), backgroundColor: topDishes.map((d) => (d.fcPct >= 40 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }],
            },
            options: {
              indexAxis: "y",
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } },
                y: { grid: { display: false } },
              },
            },
          },
        });
      }
    }

    // Chart 4: Booking Status & Room Demand (Fact_Booking)
    if (m.bookingRows && m.bookingRows.length) {
      const stMap = new Map();
      m.bookingRows.forEach((r) => {
        const s = String(r.Status || "Unknown").trim();
        stMap.set(s, (stMap.get(s) || 0) + 1);
      });
      const stArr = Array.from(stMap.entries()).sort((a, b) => b[1] - a[1]);
      chartConfigs.push({
        id: "daxChartBooking",
        title: "Reservation Status Breakdown (Bookings)",
        sub: "Confirmed vs Cancelled vs No-Show leakage",
        config: {
          type: "doughnut",
          data: {
            labels: stArr.map((x) => x[0]),
            datasets: [{ data: stArr.map((x) => x[1]), backgroundColor: stArr.map((x) => x[0] === "Confirmed" ? "#2f5d50" : x[0] === "Cancelled" ? "#c97a3e" : "#a03f20") }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } },
        },
      });
    }

    // Chart 5: Customer Recency Buckets (Dim_Customer)
    if (m.tCust && m.tCust.rows && hasCol(m.tCust.rows, "DaysSinceLastVisit")) {
      const buckets = { "0–30 Days": 0, "31–60 Days": 0, "61–90 Days": 0, "91–180 Days": 0, "180+ Days": 0 };
      m.tCust.rows.forEach((c) => {
        if (String(c.CustomerKey) === "0") return;
        const d = toNum(c.DaysSinceLastVisit);
        if (d <= 30) buckets["0–30 Days"]++;
        else if (d <= 60) buckets["31–60 Days"]++;
        else if (d <= 90) buckets["61–90 Days"]++;
        else if (d <= 180) buckets["91–180 Days"]++;
        else buckets["180+ Days"]++;
      });
      chartConfigs.push({
        id: "daxChartRecency",
        title: "Member Recency & Reactivation Buckets",
        sub: "91+ days inactive = churn / reactivation opportunity",
        config: {
          type: "bar",
          data: {
            labels: Object.keys(buckets),
            datasets: [{ data: Object.values(buckets), backgroundColor: ["#2f5d50", "#3d6b5e", "#b88b4a", "#c97a3e", "#a03f20"], borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } },
        },
      });
    }

    // Chart 6: Branch Complaints & Rating (Fact_Review)
    if (m.reviewRows && m.reviewRows.length && hasCol(m.reviewRows, "BranchKey")) {
      const bMap = new Map();
      m.reviewRows.forEach((r) => {
        const bk = String(r.BranchKey ?? "").trim();
        const cur = bMap.get(bk) || { sum: 0, n: 0, comp: 0 };
        cur.sum += toNum(r.Rating);
        cur.n += 1;
        if (String(r.HasComplaint || "").toLowerCase() === "yes") cur.comp += 1;
        bMap.set(bk, cur);
      });
      const bArr = Array.from(bMap.entries())
        .map(([bk, v]) => ({ name: m.branchInfo.keyToName.get(bk) || `Branch ${bk}`, compRate: (v.comp / v.n) * 100, comp: v.comp, avg: v.sum / v.n }))
        .sort((a, b) => b.comp - a.comp);
      chartConfigs.push({
        id: "daxChartReviews",
        title: "Review Complaints & Rating by Branch",
        sub: "Highlights highest complaint hotspots",
        config: {
          type: "bar",
          data: {
            labels: bArr.map((b) => `${b.name} (${b.avg.toFixed(2)}★)`),
            datasets: [{ label: "Complaints", data: bArr.map((b) => b.comp), backgroundColor: bArr.map((_, i) => (i === 0 ? "#a03f20" : "#c97a3e")), borderRadius: 4 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } },
        },
      });
    }

    container.style.display = "block";
    container.innerHTML = `
      <div class="ls-card" style="margin-bottom:22px;">
        <div class="ls-card-title" style="margin-bottom:14px;">
          <div class="ls-chart-head-left">
            <span style="font-size:14px;font-weight:600;">Star-Schema DAX Cockpit (${esc(m.activeBranchLabel)})</span>
            <span class="ls-chart-sub">Live Power BI DAX measures computed directly from your uploaded Fact &amp; Dimension tables</span>
          </div>
          <span class="ls-mono" style="font-size:11px;color:var(--pine);">${allCards.length} DAX KPIs &middot; ${chartConfigs.length} visuals</span>
        </div>
        <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-bottom:${chartConfigs.length ? "18px" : "0"};">
          ${renderCardsHtml(allCards)}
        </div>
        ${chartConfigs.length ? `<div class="ls-charts" style="margin-bottom:0;">${chartConfigs.map((c) => `
          <div style="background:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:12px 14px;">
            <div class="ls-card-title" style="margin-bottom:8px;">
              <div class="ls-chart-head-left">
                <span>${esc(c.title)}</span>
                <span class="ls-chart-sub">${esc(c.sub)}</span>
              </div>
            </div>
            <div class="ls-chart-box" style="height:230px;"><canvas id="${c.id}"></canvas></div>
          </div>`).join("")}</div>` : ""}
      </div>
    `;

    if (typeof Chart !== "undefined") {
      chartConfigs.forEach((c) => {
        const el = document.getElementById(c.id);
        if (el) daxCharts.push(new Chart(el, c.config));
      });
    }
  }

  global.SignalLensDaxSuite = { render, destroyCharts };
})(window);
