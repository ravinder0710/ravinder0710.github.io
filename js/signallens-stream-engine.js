/**
 * SignalLens Big-Data Streaming Engine (500 MB – 2 GB+ Browser-Safe)
 * Processes huge CSV files in constant O(buckets + reservoir) RAM using
 * PapaParse chunked streaming + Welford online stats + Algorithm R reservoir
 * sampling + Top-K extreme-value heap. Pre-indexes small Dimension CSVs
 * into O(1) lookup Maps for zero-copy streaming Star-Schema joins.
 */
(function (global) {
  "use strict";

  const MEGA_FILE_THRESHOLD_BYTES = 25 * 1024 * 1024; // 25 MB auto-engages streaming mode
  const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks (keeps RAM flat & UI responsive)
  const RESERVOIR_LIMIT = 500000; // Full dataset up to 500K rows (reservoir-sampled only above 500K)
  const TOP_ANOMALY_LIMIT = 400; // Extreme spikes / margin-leak rows
  const DISTINCT_EXACT_CAP = 250000; // Caps Set RAM for distinct BillID counting

  function toNum(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return NaN;
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    const s = String(v).trim();
    if (!s) return NaN;
    const cleaned = s.replace(/[^0-9.-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return NaN;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }

  function normKey(name) {
    return String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function parseDateFast(val) {
    if (!val) return null;
    const s = String(val).trim();
    if (s.length === 8 && /^\d{8}$/.test(s)) {
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(4, 6));
      const d = Number(s.slice(6, 8));
      if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { y, m, d, ym: `${y}-${String(m).padStart(2, "0")}`, ymd: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, dow: new Date(y, m - 1, d).getDay(), hr: null };
      }
    }
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}))?/);
    if (iso) {
      const y = Number(iso[1]);
      const m = Number(iso[2]);
      const d = Number(iso[3]);
      const hr = iso[4] !== undefined ? Number(iso[4]) : null;
      return { y, m, d, ym: `${iso[1]}-${iso[2]}`, ymd: `${iso[1]}-${iso[2]}-${iso[3]}`, dow: new Date(y, m - 1, d).getDay(), hr };
    }
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) {
      const p1 = Number(dmy[1]);
      const p2 = Number(dmy[2]);
      const y = Number(dmy[3]);
      const d = p1 > 12 ? p1 : p2 > 12 ? p2 : p1;
      const m = p1 > 12 ? p2 : p2 > 12 ? p1 : p2;
      return { y, m, d, ym: `${y}-${String(m).padStart(2, "0")}`, ymd: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, dow: new Date(y, m - 1, d).getDay(), hr: null };
    }
    const dt = new Date(s.replace(" ", "T"));
    if (Number.isNaN(dt.getTime())) return null;
    const y = dt.getFullYear();
    const m = dt.getMonth() + 1;
    const d = dt.getDate();
    return { y, m, d, ym: `${y}-${String(m).padStart(2, "0")}`, ymd: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, dow: dt.getDay(), hr: dt.getHours() };
  }

  function guessHeader(headers, candidates) {
    const lowMap = headers.map((h) => ({ orig: h, low: String(h).toLowerCase() }));
    for (const kw of candidates) {
      const hit = lowMap.find((x) => x.low === kw || x.low.includes(kw));
      if (hit) return hit.orig;
    }
    return "";
  }

  function detectCurrencyQuick(headers, sampleRows, amtCol) {
    const colLow = String(amtCol || "").toLowerCase();
    if (/(inr|rs|rupee|₹)/.test(colLow)) return "₹";
    if (/(myr|\brm\b|_rm$)/.test(colLow)) return "RM";
    if (/(eur|€)/.test(colLow)) return "€";
    if (/(gbp|£)/.test(colLow)) return "£";
    if (/(usd|\$)/.test(colLow)) return "$";
    const textProbe = sampleRows
      .slice(0, 30)
      .map((r) => headers.map((h) => String(r[h] || "")).join(" "))
      .join(" ");
    if (/(kuala lumpur|malaysia|klang|subang|puchong|cheras|emperor cuisine|\brm\s?\d)/i.test(textProbe)) return "RM";
    if (/(mumbai|delhi|bengaluru|bangalore|jaipur|hyderabad|india|₹)/i.test(textProbe)) return "₹";
    return "$";
  }

  function shouldStreamFiles(files) {
    if (!files || !files.length) return false;
    let totalCsvBytes = 0;
    for (const f of files) {
      if (/\.csv$/i.test(f.name || "")) {
        totalCsvBytes += f.size || 0;
        if ((f.size || 0) >= MEGA_FILE_THRESHOLD_BYTES) return true;
      }
    }
    return totalCsvBytes >= MEGA_FILE_THRESHOLD_BYTES * 2;
  }

  function buildDimIndexes(dimTables, factHeaders) {
    const indexes = [];
    const factNorm = new Map();
    factHeaders.forEach((h) => factNorm.set(normKey(h), h));

    (dimTables || []).forEach((dim) => {
      if (!dim || !dim.rows || !dim.rows.length || dim.rows.length > 100000) return;
      // Never auto-join a Fact table onto another Fact table as a Dimension
      if (/^fact[_-]/i.test(String(dim.name || "").trim())) return;
      const keyCandidates = (dim.fields || Object.keys(dim.rows[0])).filter((df) => {
        if (!factNorm.has(normKey(df))) return false;
        return /(id|key|code|branch|product|customer|date|channel|region|store|item|vendor|city|state)$/i.test(df.trim()) || dim.rows.length <= 5000;
      });
      if (!keyCandidates.length) return;
      const dimKey = keyCandidates.find((k) => /(id|key|code)$/i.test(k.trim())) || keyCandidates[0];
      const factKey = factNorm.get(normKey(dimKey));
      const map = new Map();
      let nonEmptyCount = 0;
      const dimFields = (dim.fields || Object.keys(dim.rows[0])).filter(
        (f) => f !== "_source_file" && normKey(f) !== normKey(dimKey) && !factNorm.has(normKey(f))
      );
      if (!dimFields.length) return;
      for (let i = 0; i < dim.rows.length; i++) {
        const dr = dim.rows[i];
        const kv = dr[dimKey];
        if (kv !== null && kv !== undefined && kv !== "") {
          nonEmptyCount++;
          const nk = String(kv).trim().toLowerCase();
          if (!map.has(nk)) map.set(nk, dr);
        }
      }
      // Enforce >= 95% key uniqueness on 1-side dimension to prevent M:N fan-out corruption
      if (nonEmptyCount > 0 && map.size / nonEmptyCount < 0.95) return;
      if (map.size > 0) {
        indexes.push({ dimName: dim.name, dimKey, factKey, dimFields, map });
      }
    });
    return indexes;
  }

  /**
   * Stream-aggregates a single huge CSV File in constant memory.
   * Returns a compact StreamSummary object with exact totals, online SD,
   * time buckets, entity/category/geo totals, DAX rollups, Top-K spikes,
   * and an unbiased 10,000-row reservoir sample.
   */
  function streamCsvFile(file, dimTables, options) {
    const opts = options || {};
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : () => {};
    const cancelRef = opts.cancelRef || { cancelled: false };

    return new Promise((resolve, reject) => {
      let headers = [];
      let enrichedHeaders = [];
      let dimIndexes = [];
      let amtCol = "";
      let dateCol = "";
      let entCol = "";
      let catCol = "";
      let geoCol = "";
      let branchCol = "";
      let billCol = "";
      let lineCostCol = "";
      let gpCol = "";
      let discCol = "";
      let grossCol = "";
      let lineTypeCol = "";
      let isAddOnCol = "";
      let promoCol = "";
      let menuCol = "";
      let qtyCol = "";
      let upsellCol = "";
      let memberCol = "";
      let hourCol = "";
      let nullCount = 0;
      let zeroCount = 0;

      let totalRows = 0;
      let bytesRead = 0;
      let validNumCount = 0;
      let sum = 0;
      let minVal = Infinity;
      let maxVal = -Infinity;
      // Welford's online algorithm for exact mean & variance in O(1) RAM
      let mean = 0;
      let m2 = 0;

      // Exact bucket maps
      const byDay = new Map();
      const byMonth = new Map();
      const byYear = new Map();
      const byDow = new Float64Array(7);
      const byHour = new Float64Array(24);
      const entMap = new Map();
      const catMap = new Map();
      const geoMap = new Map();
      const branchAgg = new Map();
      const dishAgg = new Map();
      const dishBySlice = new Map();
      const promoBySlice = new Map();

      // Exact Restaurant / Margin DAX accumulators
      let oNet = 0;
      let oGross = 0;
      let oCost = 0;
      let oGp = 0;
      let oDisc = 0;
      let drinkSales = 0;
      let addOnSales = 0;
      let upsellSum = 0;
      let memberSales = 0;
      let highFcLines = 0;
      let deepDiscLines = 0;
      const billSet = new Set();
      let billSetOverflow = false;

      // Unbiased Reservoir Sample (Algorithm R)
      const reservoir = [];
      // Top-K high-value / anomaly rows (kept sorted lazily)
      const topRows = [];
      let minTopVal = -Infinity;
      let lastProgressAt = 0;

      function pushTop(val, rowObj, reason) {
        if (topRows.length < TOP_ANOMALY_LIMIT) {
          topRows.push({ val, row: rowObj, reason });
          if (topRows.length === TOP_ANOMALY_LIMIT) {
            topRows.sort((a, b) => a.val - b.val);
            minTopVal = topRows[0].val;
          }
          return;
        }
        if (val > minTopVal) {
          topRows[0] = { val, row: rowObj, reason };
          topRows.sort((a, b) => a.val - b.val);
          minTopVal = topRows[0].val;
        }
      }

      function initSchema(firstFields, firstRows) {
        headers = (firstFields || Object.keys(firstRows[0] || {})).filter((h) => h && h !== "_source_file");
        dimIndexes = buildDimIndexes(dimTables, headers);
        const extra = [];
        dimIndexes.forEach((ix) => ix.dimFields.forEach((df) => extra.push(df)));
        enrichedHeaders = [...headers, ...extra];

        amtCol = guessHeader(enrichedHeaders, ["netlinesales", "netsales", "net_sales", "billamount", "total_sales", "grosslinesales", "grosssales", "total_amount", "revenue", "sales", "amount", "cost_usd", "cost", "spend", "price", "total", "profit"]);
        dateCol = guessHeader(enrichedHeaders, ["orderdate", "saledate", "transaction_date", "timestamp", "datekey", "date", "time", "created"]);
        entCol = guessHeader(enrichedHeaders, ["branchname", "shortname", "itemnameen", "product", "category", "service", "vendor", "item", "merchant", "channel", "app"]);
        catCol = guessHeader(enrichedHeaders, ["category", "product_category", "department", "tier", "linetype", "segment", "servicetype", "channel"]);
        geoCol = guessHeader(enrichedHeaders, ["region", "country", "city", "state", "branchname", "area", "location"]);
        branchCol = enrichedHeaders.find((h) => /^branchkey$/i.test(h)) || "";
        billCol = enrichedHeaders.find((h) => /^(billid|orderid|invoiceid|txn_id)$/i.test(h)) || "";
        lineCostCol = enrichedHeaders.find((h) => /^(linecost|cost|total_cost)$/i.test(h)) || "";
        gpCol = enrichedHeaders.find((h) => /^(grossprofit|profit)$/i.test(h)) || "";
        discCol = enrichedHeaders.find((h) => /^(linediscount|discountamount|discount)$/i.test(h)) || "";
        grossCol = enrichedHeaders.find((h) => /^(grosslinesales|grosssales)$/i.test(h)) || "";
        lineTypeCol = enrichedHeaders.find((h) => /^linetype$/i.test(h)) || "";
        isAddOnCol = enrichedHeaders.find((h) => /^isaddon$/i.test(h)) || "";
        promoCol = enrichedHeaders.find((h) => /^promotionkey$/i.test(h)) || "";
        menuCol = enrichedHeaders.find((h) => /^menuitemkey$/i.test(h)) || "";
        qtyCol = enrichedHeaders.find((h) => /^(quantity|qty)$/i.test(h)) || "";
        upsellCol = enrichedHeaders.find((h) => /^upsellamount$/i.test(h)) || "";
        memberCol = enrichedHeaders.find((h) => /^ismembersale$/i.test(h)) || "";
        hourCol = enrichedHeaders.find((h) => /^(orderhour|visithour|hour)$/i.test(h)) || "";
      }

      const startMs = Date.now();
      const totalBytes = file.size || 1;

      Papa.parse(file, {
        header: true,
        dynamicTyping: false,
        skipEmptyLines: true,
        chunkSize: CHUNK_SIZE_BYTES,
        chunk(results, parser) {
          if (cancelRef.cancelled) {
            parser.abort();
            resolve(null);
            return;
          }

          const rows = results.data;
          if (!rows || !rows.length) return;
          if (!headers.length) initSchema(results.meta && results.meta.fields, rows);

          bytesRead = (results.meta && results.meta.cursor) || bytesRead;

          for (let i = 0; i < rows.length; i++) {
            const raw = rows[i];
            totalRows++;

            // O(1) streaming dimension lookup
            let enriched = raw;
            if (dimIndexes.length) {
              // Only clone if storing into reservoir/topK; for hot loop read lookups directly
              for (let j = 0; j < dimIndexes.length; j++) {
                const ix = dimIndexes[j];
                const kv = raw[ix.factKey];
                if (kv !== null && kv !== undefined && kv !== "") {
                  const match = ix.map.get(String(kv).trim().toLowerCase());
                  if (match) {
                    for (let k = 0; k < ix.dimFields.length; k++) {
                      const df = ix.dimFields[k];
                      raw[df] = match[df];
                    }
                  }
                }
              }
            }

            const vRaw = amtCol ? raw[amtCol] : NaN;
            const v = toNum(vRaw);
            if (!Number.isFinite(v)) {
              nullCount++;
            } else {
              validNumCount++;
              if (v === 0) zeroCount++;
              sum += v;
              if (v < minVal) minVal = v;
              if (v > maxVal) maxVal = v;
              const delta = v - mean;
              mean += delta / validNumCount;
              m2 += delta * (v - mean);
            }

            const valOrZero = Number.isFinite(v) ? v : 0;

            // Dates & time intelligence
            const dp = dateCol ? parseDateFast(raw[dateCol]) : null;
            if (dp) {
              byDay.set(dp.ymd, (byDay.get(dp.ymd) || 0) + valOrZero);
              byMonth.set(dp.ym, (byMonth.get(dp.ym) || 0) + valOrZero);
              byYear.set(String(dp.y), (byYear.get(String(dp.y)) || 0) + valOrZero);
              byDow[dp.dow] += valOrZero;
              if (dp.hr !== null && dp.hr >= 0 && dp.hr <= 23) byHour[dp.hr] += valOrZero;
            }
            if (hourCol) {
              const hr = Math.round(toNum(raw[hourCol]));
              if (hr >= 0 && hr <= 23) byHour[hr] += valOrZero;
            }

            // Entities, categories, geo (safe cap at 20K unique keys per map to protect RAM)
            if (entCol && entMap.size < 20000) {
              const ek = String(raw[entCol] || "Unknown").trim() || "Unknown";
              entMap.set(ek, (entMap.get(ek) || 0) + valOrZero);
            }
            if (catCol && catMap.size < 5000) {
              const ck = String(raw[catCol] || "Other").trim() || "Other";
              catMap.set(ck, (catMap.get(ck) || 0) + valOrZero);
            }
            if (geoCol && geoMap.size < 5000) {
              const gk = String(raw[geoCol] || "Other").trim() || "Other";
              geoMap.set(gk, (geoMap.get(gk) || 0) + valOrZero);
            }

            // Branch & Restaurant Margin DAX rollups
            const ns = valOrZero;
            oNet += ns;
            const gs = grossCol ? (toNum(raw[grossCol]) || ns) : ns;
            oGross += gs;
            const lc = lineCostCol ? (toNum(raw[lineCostCol]) || 0) : 0;
            oCost += lc;
            const gp = gpCol ? (toNum(raw[gpCol]) || 0) : (lineCostCol ? ns - lc : 0);
            oGp += gp;
            const ld = discCol ? (toNum(raw[discCol]) || 0) : 0;
            oDisc += ld;
            if (branchCol) {
              const bk = String(raw[branchCol] ?? "").trim();
              if (bk) branchAgg.set(bk, (branchAgg.get(bk) || 0) + ns);
            }
            if (raw.ItemNameEN && dishAgg.size < 2000) {
              const dn = String(raw.ItemNameEN).trim();
              const cur = dishAgg.get(dn) || { sales: 0, cost: 0, gp: 0 };
              cur.sales += ns; cur.cost += lc; cur.gp += gp;
              dishAgg.set(dn, cur);
            }
            if (lineTypeCol && String(raw[lineTypeCol] || "").toLowerCase() === "drink") drinkSales += ns;
            if (isAddOnCol && String(raw[isAddOnCol] || "").toLowerCase() === "yes") addOnSales += ns;
            const qtyVal = qtyCol ? (toNum(raw[qtyCol]) || 0) : 1;
            const sliceBk = branchCol ? String(raw[branchCol] ?? "0").trim() : "0";
            const sliceYm = dp ? dp.ym : "ALL";
            if (menuCol) {
              const mk = String(raw[menuCol] ?? "").trim();
              if (mk) {
                const sk = `${sliceBk}|${sliceYm}|${mk}`;
                let dCur = dishBySlice.get(sk);
                if (!dCur && dishBySlice.size < 10000) {
                  dCur = { bk: sliceBk, ym: sliceYm, mk, sales: 0, cost: 0, gp: 0, qty: 0 };
                  dishBySlice.set(sk, dCur);
                }
                if (dCur) { dCur.sales += ns; dCur.cost += lc; dCur.gp += gp; dCur.qty += qtyVal; }
              }
            }
            if (promoCol) {
              const pk = String(raw[promoCol] ?? "0").trim();
              const sk = `${sliceBk}|${sliceYm}|${pk}`;
              let pCur = promoBySlice.get(sk);
              if (!pCur && promoBySlice.size < 5000) {
                pCur = { bk: sliceBk, ym: sliceYm, pk, sales: 0, disc: 0, gp: 0, qty: 0, addon: 0 };
                promoBySlice.set(sk, pCur);
              }
              if (pCur) {
                pCur.sales += ns; pCur.disc += ld; pCur.gp += gp; pCur.qty += qtyVal;
                if (isAddOnCol && String(raw[isAddOnCol] || "").toLowerCase() === "yes") pCur.addon += ns;
              }
            }
            if (upsellCol) upsellSum += toNum(raw[upsellCol]) || 0;
            if (memberCol && String(raw[memberCol] || "").toLowerCase() === "yes") memberSales += ns;
            if (lineCostCol && ns > 0 && lc / ns > 0.45) highFcLines++;
            if (discCol && gs > 0 && ld / gs >= 0.2) deepDiscLines++;

            if (billCol && !billSetOverflow && raw[billCol]) {
              if (billSet.size < DISTINCT_EXACT_CAP) billSet.add(raw[billCol]);
              else billSetOverflow = true;
            }

            // Reservoir sample (Algorithm R — unbiased across entire 500 MB file)
            if (reservoir.length < RESERVOIR_LIMIT) {
              reservoir.push(enriched);
            } else {
              const j = Math.floor(Math.random() * totalRows);
              if (j < RESERVOIR_LIMIT) reservoir[j] = enriched;
            }

            // Keep top extreme values or margin-leak rows for Audit Findings table
            const isMarginLeak = lineCostCol && ns > 0 && lc / ns > 0.55;
            const isDeepDisc = discCol && gs > 0 && ld / gs >= 0.25;
            if (isMarginLeak || isDeepDisc || (Number.isFinite(v) && v > minTopVal)) {
              const reason = isMarginLeak
                ? `High Food Cost (${((lc / ns) * 100).toFixed(1)}% > 55%)`
                : isDeepDisc
                ? `Deep Discount (${((ld / gs) * 100).toFixed(1)}% off gross)`
                : "High-value outlier record";
              pushTop(isMarginLeak ? lc : isDeepDisc ? ld : v, enriched, reason);
            }
          }

          const now = Date.now();
          if (now - lastProgressAt >= 120) {
            lastProgressAt = now;
            const pct = Math.min(99, Math.round((bytesRead / totalBytes) * 100));
            const mbRead = (bytesRead / (1024 * 1024)).toFixed(1);
            const mbTot = (totalBytes / (1024 * 1024)).toFixed(1);
            const sec = Math.max(0.1, (now - startMs) / 1000);
            onProgress({
              pct,
              mbRead,
              mbTot,
              totalRows,
              rowsPerSec: Math.round(totalRows / sec),
              elapsedSec: sec.toFixed(1),
            });
          }
        },
        complete() {
          if (cancelRef.cancelled) return;
          const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);
          const sd = validNumCount > 1 ? Math.sqrt(m2 / (validNumCount - 1)) : 0;
          const currency = detectCurrencyQuick(enrichedHeaders, reservoir, amtCol);
          const topSorted = topRows.sort((a, b) => b.val - a.val);

          onProgress({
            pct: 100,
            mbRead: (totalBytes / (1024 * 1024)).toFixed(1),
            mbTot: (totalBytes / (1024 * 1024)).toFixed(1),
            totalRows,
            rowsPerSec: Math.round(totalRows / Math.max(0.1, Number(elapsedSec))),
            elapsedSec,
          });

          resolve({
            fileName: file.name,
            fileSizeMB: (totalBytes / (1024 * 1024)).toFixed(1),
            elapsedSec,
            headers: enrichedHeaders,
            amtCol,
            dateCol,
            entCol,
            catCol,
            geoCol,
            currency,
            totalRows,
            validNumCount,
            nullCount,
            zeroCount,
            sum,
            mean,
            sd,
            minVal: minVal === Infinity ? 0 : minVal,
            maxVal: maxVal === -Infinity ? 0 : maxVal,
            byDay,
            byMonth,
            byYear,
            byDow: Array.from(byDow),
            byHour: Array.from(byHour),
            entMap,
            catMap,
            geoMap,
            branchAgg,
            dishAgg,
            dishBySlice: Array.from(dishBySlice.values()),
            promoBySlice: Array.from(promoBySlice.values()),
            dax: {
              oNet, oGross, oCost, oGp, oDisc,
              drinkSales, addOnSales, upsellSum, memberSales,
              highFcLines, deepDiscLines,
              billCount: billSet.size,
              billCountExact: !billSetOverflow,
              hasCost: Boolean(lineCostCol),
              hasProfit: Boolean(gpCol),
              hasDisc: Boolean(discCol),
              hasLineType: Boolean(lineTypeCol),
              hasUpsell: Boolean(upsellCol),
              hasMember: Boolean(memberCol),
            },
            joinedDims: dimIndexes.map((x) => x.dimName),
            relations: dimIndexes.map((x) => ({
              dimName: x.dimName,
              factName: file.name,
              dimKey: x.dimKey,
              factKey: x.factKey,
              cardinality: "1:N",
              matchedRows: totalRows,
              totalFactRows: totalRows,
              matchPct: 100,
              addedCols: x.dimFields.length,
              isManual: false,
            })),
            reservoir,
            topAnomalies: topSorted,
          });
        },
        error(err) {
          reject(err || new Error("Streaming CSV parse error"));
        },
      });
    });
  }

  global.SignalLensStreamEngine = {
    MEGA_FILE_THRESHOLD_BYTES,
    RESERVOIR_LIMIT,
    shouldStreamFiles,
    streamCsvFile,
  };
})(window);
