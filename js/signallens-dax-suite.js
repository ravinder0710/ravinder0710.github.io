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
    const tPromo = findTable(tables, /dim[_-]?promotion/i);
    const tStaff = findTable(tables, /dim[_-]?staff/i);
    const tPlatform = findTable(tables, /dim[_-]?platform/i);
    const tContent = findTable(tables, /fact[_-]?platformcontent/i);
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
    const contentRows = tContent ? tContent.rows : null;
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

    const streamSum = ctx.streamSummary || null;
    const useExactStreamOrder = Boolean(
      streamSum &&
      !activeBranchKeys &&
      streamSum.dax &&
      (streamSum.dax.hasCost || streamSum.dax.hasProfit || streamSum.dax.hasLineType) &&
      (!tOrder || /fact[_-]?orderitems/i.test(String(streamSum.fileName || "")))
    );

    if (useExactStreamOrder) {
      const d = streamSum.dax;
      if (!totalNetSales) {
        totalNetSales = d.oNet;
        const bCnt = d.billCount || streamSum.totalRows;
        commercialCards.push({
          label: "Total Net Line Sales (Exact)",
          value: fmtCompact(d.oNet, sym),
          sub: `${bCnt.toLocaleString("en-US")}${d.billCountExact ? "" : "+"} bills · ${streamSum.totalRows.toLocaleString("en-US")} streamed rows`,
        });
      }
      const foodCostPct = fmtPct(d.oCost, d.oNet);
      const gpPct = fmtPct(d.oGp, d.oNet);
      if (d.oGp !== 0) {
        commercialCards.push({
          label: "Gross Profit & Margin (Exact)",
          value: fmtCompact(d.oGp, sym),
          sub: `${gpPct !== null ? gpPct.toFixed(1) : "0"}% gross margin (${streamSum.fileSizeMB} MB scan)`,
        });
      }
      if (foodCostPct !== null && d.oCost > 0) {
        commercialCards.push({
          label: "Food Cost % (COGS · Exact)",
          value: `${foodCostPct.toFixed(1)}%`,
          sub: `${fmtCompact(d.oCost, sym)} · ${d.highFcLines.toLocaleString("en-US")} lines >45%`,
          alert: foodCostPct >= 40 || d.highFcLines > streamSum.totalRows * 0.15,
        });
      }
      if (d.drinkSales > 0 || d.addOnSales > 0) {
        commercialCards.push({
          label: "Drink & Add-On Sales (Exact)",
          value: fmtCompact(d.drinkSales + d.addOnSales, sym),
          sub: `Drinks ${fmtCompact(d.drinkSales, sym)} · Add-Ons ${fmtCompact(d.addOnSales, sym)}`,
        });
      }
      if (d.deepDiscLines > 0 && !commercialCards.some((c) => c.label === "Discount Leakage")) {
        const discPct = fmtPct(d.oDisc, d.oGross);
        commercialCards.push({
          label: "Discount Leak Lines (Exact)",
          value: fmtCompact(d.oDisc, sym),
          sub: `${discPct ? discPct.toFixed(1) : "0"}% of gross · ${d.deepDiscLines.toLocaleString("en-US")} lines ≥20%`,
          alert: true,
        });
      }
    } else if (orderRows && orderRows.length && (hasCol(orderRows, "NetLineSales") || hasCol(orderRows, "GrossProfit"))) {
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
      streamSummary: ctx.streamSummary || null,
      activeBranchKeys,
      salesRows,
      orderRows,
      targetRows,
      bookingRows,
      reviewRows,
      aiRows,
      walletRows,
      enquiryRows,
      contentRows,
      actionRows,
      tMenu,
      tCust,
      tPromo,
      tStaff,
      tPlatform,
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
    if (m.targetRows && m.targetRows.length && (m.salesRows || m.orderRows || (m.streamSummary && m.streamSummary.branchAgg && m.streamSummary.branchAgg.size))) {
      const actMap = new Map();
      const tgtMap = new Map();
      if (m.salesRows) {
        m.salesRows.forEach((r) => {
          const bk = String(r.BranchKey ?? "").trim();
          if (bk) actMap.set(bk, (actMap.get(bk) || 0) + toNum(r.NetSales));
        });
      } else if (m.streamSummary && !m.activeBranchKeys && m.streamSummary.branchAgg && m.streamSummary.branchAgg.size) {
        m.streamSummary.branchAgg.forEach((v, k) => actMap.set(k, v));
      } else if (m.orderRows) {
        const amtKey = hasCol(m.orderRows, "NetSales") ? "NetSales" : "NetLineSales";
        m.orderRows.forEach((r) => {
          const bk = String(r.BranchKey ?? "").trim();
          if (bk) actMap.set(bk, (actMap.get(bk) || 0) + toNum(r[amtKey]));
        });
      }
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
    if ((m.streamSummary && !m.activeBranchKeys && m.streamSummary.dishAgg && m.streamSummary.dishAgg.size >= 2) || (m.orderRows && m.orderRows.length && (hasCol(m.orderRows, "ItemNameEN") || hasCol(m.orderRows, "MenuItemKey")))) {
      const dishMap = new Map();
      if (m.streamSummary && !m.activeBranchKeys && m.streamSummary.dishAgg && m.streamSummary.dishAgg.size >= 2) {
        m.streamSummary.dishAgg.forEach((d, name) => dishMap.set(name, d));
      } else {
        const menuMap = new Map();
        if (m.tMenu && m.tMenu.rows) {
          m.tMenu.rows.forEach((mi) => {
            menuMap.set(String(mi.MenuItemKey), String(mi.ItemNameEN || mi.ItemNameCN || `Dish ${mi.MenuItemKey}`));
          });
        }
        m.orderRows.forEach((r) => {
          const name = r.ItemNameEN || menuMap.get(String(r.MenuItemKey)) || `Item #${r.MenuItemKey}`;
          const cur = dishMap.get(name) || { sales: 0, cost: 0, gp: 0 };
          cur.sales += toNum(r.NetLineSales || r.GrossLineSales);
          cur.cost += toNum(r.LineCost);
          cur.gp += toNum(r.GrossProfit);
          dishMap.set(name, cur);
        });
      }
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

    // Chart 7: Monthly Actual vs Weighted Target Pacing & Cumulative YTD (Page 2)
    if (m.targetRows && m.targetRows.length && (m.salesRows || m.orderRows)) {
      const srcRows = m.salesRows || m.orderRows;
      const amtKey = hasCol(srcRows, "NetSales") ? "NetSales" : "NetLineSales";
      const actM = new Map();
      const tgtM = new Map();
      const toYm = (dk) => {
        const s = String(dk || "").trim();
        if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}`;
        if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
        return "";
      };
      srcRows.forEach((r) => {
        const ym = toYm(r.DateKey || r.YearMonth || r.Date);
        if (ym) actM.set(ym, (actM.get(ym) || 0) + toNum(r[amtKey]));
      });
      m.targetRows.forEach((r) => {
        const ym = toYm(r.YearMonth || r.MonthStartDateKey);
        if (ym) tgtM.set(ym, (tgtM.get(ym) || 0) + toNum(r.WeightedMonthlyTarget));
      });
      const yms = Array.from(new Set([...actM.keys(), ...tgtM.keys()])).sort();
      if (yms.length >= 2) {
        let cumAct = 0;
        let cumTgt = 0;
        const cumActArr = [];
        const cumTgtArr = [];
        yms.forEach((ym) => {
          cumAct += actM.get(ym) || 0;
          cumTgt += tgtM.get(ym) || 0;
          cumActArr.push(Math.round(cumAct));
          cumTgtArr.push(Math.round(cumTgt));
        });
        chartConfigs.push({
          id: "daxChartYtd",
          title: `Cumulative YTD Sales vs Target Pacing (${m.sym})`,
          sub: "Monthly cumulative trajectory against board target",
          config: {
            type: "line",
            data: {
              labels: yms,
              datasets: [
                { label: "Cumulative Actual", data: cumActArr, borderColor: "#2f5d50", backgroundColor: "rgba(47,93,80,0.10)", fill: true, tension: 0.3, borderWidth: 2.5 },
                { label: "Cumulative Target", data: cumTgtArr, borderColor: "#a03f20", borderDash: [6, 4], fill: false, tension: 0.3, borderWidth: 2 },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: true, position: "top", labels: { boxWidth: 10, font: { size: 11 } } } },
              scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } }, x: { grid: { display: false } } },
            },
          },
        });
      }
    }

    // Chart 8: Promotion Performance & Gross Margin % Audit (Pages 6-7)
    if (m.orderRows && m.orderRows.length && hasCol(m.orderRows, "PromotionKey")) {
      const pNames = new Map([["0", "No Promo (Full Price)"]]);
      if (m.tPromo && m.tPromo.rows) {
        m.tPromo.rows.forEach((p) => pNames.set(String(p.PromotionKey), String(p.PromoName || p.PromoCode || `Promo ${p.PromotionKey}`)));
      }
      const pAgg = new Map();
      const hasNLS = hasCol(m.orderRows, "NetLineSales");
      const hasLC = hasCol(m.orderRows, "LineCost");
      const hasGP = hasCol(m.orderRows, "GrossProfit");
      m.orderRows.forEach((r) => {
        const pk = String(r.PromotionKey ?? "0");
        const ns = hasNLS ? toNum(r.NetLineSales) : toNum(r.GrossLineSales);
        const lc = hasLC ? toNum(r.LineCost) : 0;
        const gp = hasGP ? toNum(r.GrossProfit) : ns - lc;
        const cur = pAgg.get(pk) || { sales: 0, gp: 0 };
        cur.sales += ns; cur.gp += gp;
        pAgg.set(pk, cur);
      });
      const pArr = Array.from(pAgg.entries())
        .map(([pk, v]) => ({ name: pNames.get(pk) || `Promo #${pk}`, sales: v.sales, marginPct: v.sales > 0 ? (v.gp / v.sales) * 100 : 0 }))
        .sort((a, b) => b.sales - a.sales)
        .slice(0, 8);
      if (pArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartPromo",
          title: `Promotion Revenue & Gross Margin % (${m.sym})`,
          sub: "Red = margin-diluting promo (<55% gross margin)",
          config: {
            type: "bar",
            data: {
              labels: pArr.map((p) => `${p.name.slice(0, 22)} (${p.marginPct.toFixed(0)}% GM)`),
              datasets: [{ label: "Net Sales", data: pArr.map((p) => Math.round(p.sales)), backgroundColor: pArr.map((p) => (p.marginPct < 55 ? "#a03f20" : "#2f5d50")), borderRadius: 4 }],
            },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } }, y: { grid: { display: false } } } },
          },
        });
      }
    }

    // Chart 9: VIP Room, Banquet & ServiceType Revenue Mix (Page 12)
    if (m.salesRows && m.salesRows.length && hasCol(m.salesRows, "ServiceType")) {
      const svMap = new Map();
      m.salesRows.forEach((r) => {
        const s = String(r.ServiceType || "Other").trim();
        svMap.set(s, (svMap.get(s) || 0) + toNum(r.NetSales));
      });
      const svArr = Array.from(svMap.entries()).sort((a, b) => b[1] - a[1]);
      if (svArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartService",
          title: `Dining & VIP Room Mix (${m.sym})`,
          sub: "Dine-in vs Takeaway vs VIP Room vs Event revenue",
          config: {
            type: "doughnut",
            data: {
              labels: svArr.map((x) => `${x[0]} (${fmtCompact(x[1], m.sym)})`),
              datasets: [{ data: svArr.map((x) => Math.round(x[1])), backgroundColor: ["#2f5d50", "#a03f20", "#c97a3e", "#5b7c99", "#7b6d8d"] }],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } },
          },
        });
      }
    }

    // Chart 10: Membership Tier & Wallet Flow (Pages 13-15)
    if (m.tCust && m.tCust.rows && hasCol(m.tCust.rows, "Tier")) {
      const tierMap = new Map();
      m.tCust.rows.forEach((c) => {
        if (String(c.CustomerKey) === "0") return;
        const tr = String(c.Tier || "Standard").trim();
        tierMap.set(tr, (tierMap.get(tr) || 0) + 1);
      });
      const tierArr = Array.from(tierMap.entries()).sort((a, b) => b[1] - a[1]);
      if (tierArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartTier",
          title: "Membership Tier Distribution (Members)",
          sub: "Bronze → Silver → Gold → Platinum → Corporate",
          config: {
            type: "bar",
            data: {
              labels: tierArr.map((t) => t[0]),
              datasets: [{ data: tierArr.map((t) => t[1]), backgroundColor: ["#b88b4a", "#7b6d8d", "#c97a3e", "#2f5d50", "#a03f20"], borderRadius: 4 }],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } },
          },
        });
      }
    }

    // Chart 11: 10-Platform Omnichannel Enquiries & Conversions (Pages 16-19)
    if (m.enquiryRows && m.enquiryRows.length && hasCol(m.enquiryRows, "PlatformKey")) {
      const plNames = new Map([["0", "Direct / Walk-In"]]);
      if (m.tPlatform && m.tPlatform.rows) {
        m.tPlatform.rows.forEach((p) => plNames.set(String(p.PlatformKey), String(p.PlatformName || `Platform ${p.PlatformKey}`)));
      }
      const plAgg = new Map();
      m.enquiryRows.forEach((r) => {
        const pk = String(r.PlatformKey ?? "0");
        const cur = plAgg.get(pk) || { total: 0, conv: 0 };
        cur.total += 1;
        if (String(r.ConvertedToBooking || "").toLowerCase() === "yes") cur.conv += 1;
        plAgg.set(pk, cur);
      });
      const plArr = Array.from(plAgg.entries())
        .map(([pk, v]) => ({ name: plNames.get(pk) || `Platform ${pk}`, total: v.total, conv: v.conv }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 10);
      if (plArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartPlatform",
          title: "Omnichannel Enquiries vs Bookings (Platforms)",
          sub: "Enquiry lead volume vs confirmed booking conversions",
          config: {
            type: "bar",
            data: {
              labels: plArr.map((p) => p.name),
              datasets: [
                { label: "Total Enquiries", data: plArr.map((p) => p.total), backgroundColor: "rgba(38,35,28,0.28)", borderRadius: 4 },
                { label: "Converted to Booking", data: plArr.map((p) => p.conv), backgroundColor: "#2f5d50", borderRadius: 4 },
              ],
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, position: "top", labels: { boxWidth: 10, font: { size: 11 } } } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } },
          },
        });
      }
    }

    // Chart 12: Staff Upsell Champions & AI Auto-Reply Topics (Pages 20-21)
    if (m.salesRows && m.salesRows.length && hasCol(m.salesRows, "StaffKey") && hasCol(m.salesRows, "UpsellAmount")) {
      const sNames = new Map([["0", "Self-Service / App"]]);
      if (m.tStaff && m.tStaff.rows) {
        m.tStaff.rows.forEach((s) => sNames.set(String(s.StaffKey), String(s.StaffName || `Staff ${s.StaffKey}`)));
      }
      const sAgg = new Map();
      m.salesRows.forEach((r) => {
        const sk = String(r.StaffKey ?? "0");
        if (sk === "0") return;
        sAgg.set(sk, (sAgg.get(sk) || 0) + toNum(r.UpsellAmount));
      });
      const sArr = Array.from(sAgg.entries())
        .map(([sk, v]) => ({ name: sNames.get(sk) || `Staff #${sk}`, v }))
        .sort((a, b) => b.v - a.v)
        .slice(0, 8);
      if (sArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartStaff",
          title: `Top Staff Upsell Champions (${m.sym})`,
          sub: "Drinks + Add-On upsell attachment by staff",
          config: {
            type: "bar",
            data: {
              labels: sArr.map((s) => s.name),
              datasets: [{ label: "Upsell Amount", data: sArr.map((s) => Math.round(s.v)), backgroundColor: "#b88b4a", borderRadius: 4 }],
            },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => fmtCompact(v, m.sym) } }, y: { grid: { display: false } } } },
          },
        });
      }
    }

    // Bonus Chart 13 (when AI log present): AI Auto-Reply Success % by Topic
    if (m.aiRows && m.aiRows.length && hasCol(m.aiRows, "Topic")) {
      const tAgg = new Map();
      m.aiRows.forEach((r) => {
        const tp = String(r.Topic || "General").trim();
        const cur = tAgg.get(tp) || { tot: 0, succ: 0 };
        cur.tot += 1;
        if (String(r.AISuccess || "").toLowerCase() === "yes") cur.succ += 1;
        tAgg.set(tp, cur);
      });
      const tArr = Array.from(tAgg.entries())
        .map(([tp, v]) => ({ tp, pct: (v.succ / v.tot) * 100 }))
        .sort((a, b) => b.pct - a.pct);
      if (tArr.length >= 2) {
        chartConfigs.push({
          id: "daxChartAiTopics",
          title: "AI Auto-Reply Success % by Topic",
          sub: "Highlights topics needing human handover improvement",
          config: {
            type: "bar",
            data: {
              labels: tArr.map((x) => x.tp),
              datasets: [{ label: "Success %", data: tArr.map((x) => Math.round(x.pct * 10) / 10), backgroundColor: tArr.map((x) => (x.pct >= 75 ? "#2f5d50" : "#a03f20")), borderRadius: 4 }],
            },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, max: 100, ticks: { callback: (v) => `${v}%` } }, y: { grid: { display: false } } } },
          },
        });
      }
    }

    // Priority Action Plan Table HTML (Page 24 — Fact_ActionPlan)
    let actionPlanHtml = "";
    if (m.actionRows && m.actionRows.length) {
      const topActions = [...m.actionRows]
        .sort((a, b) => toNum(b.ExpectedImpactRM) - toNum(a.ExpectedImpactRM))
        .slice(0, 10);
      actionPlanHtml = `
        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--hair);">
          <div class="ls-card-title" style="margin-bottom:8px;">
            <div class="ls-chart-head-left">
              <span>Management Action Plan Roadmap (Top ${topActions.length} of ${m.actionRows.length} Initiatives)</span>
              <span class="ls-chart-sub">Ranked by Expected Revenue Recovery (${esc(m.sym)})</span>
            </div>
          </div>
          <div class="ls-table-wrap">
            <table class="ls-table">
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Category / Tab</th>
                  <th>Finding (What Happened)</th>
                  <th>Recommended Action</th>
                  <th>Impact (${esc(m.sym)})</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${topActions.map((a) => {
                  const pr = String(a.Priority || "Medium");
                  const bCls = pr.toLowerCase() === "high" ? "ls-badge-high" : "ls-badge-medium";
                  return `<tr>
                    <td><span class="ls-badge ${bCls}">${esc(pr)}</span></td>
                    <td class="ls-mono">${esc(a.Category || a.Tab || "")}</td>
                    <td>${esc(a.Finding_WhatHappened || "")}</td>
                    <td>${esc(a.Action_WhatToDoNext || "")}</td>
                    <td class="ls-mono" style="color:var(--pine);font-weight:600;">${esc(fmtExact(toNum(a.ExpectedImpactRM), m.sym))}</td>
                    <td class="ls-mono">${esc(a.Status || "Open")}</td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    const primaryCards = allCards.slice(0, 6);
    const extraCards = allCards.slice(6);
    const primaryCharts = chartConfigs.slice(0, 2);
    const extraCharts = chartConfigs.slice(2);

    const renderChartCard = (c) => `
      <div style="background:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:12px 14px;">
        <div class="ls-card-title" style="margin-bottom:8px;">
          <div class="ls-chart-head-left">
            <span>${esc(c.title)}</span>
            <span class="ls-chart-sub">${esc(c.sub)}</span>
          </div>
        </div>
        <div class="ls-chart-box" style="height:230px;"><canvas id="${c.id}"></canvas></div>
      </div>`;

    container.style.display = "block";
    container.innerHTML = `
      <div class="ls-card" style="margin-bottom:22px;">
        <div class="ls-card-title" style="margin-bottom:14px;">
          <div class="ls-chart-head-left">
            <span style="font-size:14px;font-weight:600;">Star-Schema DAX Cockpit (${esc(m.activeBranchLabel)})</span>
            <span class="ls-chart-sub">Strict 1:N Power BI DAX measures · extra KPIs &amp; charts collapsed by default for clarity</span>
          </div>
          <span class="ls-mono" style="font-size:11px;color:var(--pine);">${allCards.length} DAX KPIs &middot; ${chartConfigs.length} visuals</span>
        </div>
        <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-bottom:${extraCards.length || chartConfigs.length ? "12px" : "0"};">
          ${renderCardsHtml(primaryCards)}
        </div>
        ${extraCards.length ? `
          <details class="ls-star" style="margin-top:0;margin-bottom:14px;padding:10px 14px;">
            <summary>+ Show More DAX KPIs (${extraCards.length})</summary>
            <div class="ls-kpis" style="grid-template-columns:repeat(auto-fit, minmax(195px, 1fr));margin-top:12px;margin-bottom:0;">
              ${renderCardsHtml(extraCards)}
            </div>
          </details>` : ""}
        ${primaryCharts.length ? `<div class="ls-charts" style="margin-bottom:${extraCharts.length ? "12px" : "0"};">${primaryCharts.map(renderChartCard).join("")}</div>` : ""}
        ${extraCharts.length ? `
          <details class="ls-star" id="daxExtraChartsDetails" style="margin-top:0;padding:10px 14px;">
            <summary>+ Show More DAX Charts (${extraCharts.length} hidden: Menu, Promo, Bookings, Loyalty, Platforms, AI &amp; Reviews)</summary>
            <div class="ls-charts" style="margin-top:12px;margin-bottom:0;">
              ${extraCharts.map(renderChartCard).join("")}
            </div>
          </details>` : ""}
        ${actionPlanHtml ? `
          <details class="ls-star" style="margin-top:12px;padding:10px 14px;">
            <summary>+ Show Management Action Plan Roadmap</summary>
            ${actionPlanHtml}
          </details>` : ""}
      </div>
    `;

    if (typeof Chart !== "undefined") {
      chartConfigs.forEach((c) => {
        const el = document.getElementById(c.id);
        if (el) daxCharts.push(new Chart(el, c.config));
      });
      const extraDetails = document.getElementById("daxExtraChartsDetails");
      if (extraDetails) {
        extraDetails.addEventListener("toggle", () => {
          if (extraDetails.open) {
            setTimeout(() => daxCharts.forEach((ch) => { try { ch.resize(); } catch {} }), 40);
          }
        });
      }
    }
  }

  global.SignalLensDaxSuite = { render, destroyCharts };
})(window);
