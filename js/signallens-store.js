/**
 * SignalLens Shared Browser Store (IndexedDB)
 * 3-Tier Fast Storage:
 *   1. active_meta   (< 5 KB)   -> Loads in ~5ms (used by Page 3 PRD Studio)
 *   2. active_sample (15K rows) -> Loads in ~150ms (used by Page 2 Analytics Lab)
 *   3. active_full   (all rows) -> Saved asynchronously for Page 1 full restore
 */
(function (global) {
  "use strict";

  const DB_NAME = "SignalLensDB";
  const STORE_NAME = "datasets";
  const DB_VERSION = 1;
  const META_KEY = "active_meta";
  const SAMPLE_KEY = "active_sample";
  const FULL_KEY = "active_full";

  let fastSavePromise = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexedDB open error"));
    });
  }

  function packRows(headers, rows) {
    const out = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const arr = new Array(headers.length);
      for (let j = 0; j < headers.length; j++) {
        arr[j] = r[headers[j]];
      }
      out[i] = arr;
    }
    return out;
  }

  function unpackRows(headers, packedRows) {
    const out = new Array(packedRows.length);
    for (let i = 0; i < packedRows.length; i++) {
      const arr = packedRows[i];
      const obj = {};
      for (let j = 0; j < headers.length; j++) {
        obj[headers[j]] = arr[j];
      }
      out[i] = obj;
    }
    return out;
  }

  function uniformSample(rows, maxN) {
    if (!rows || rows.length <= maxN) return rows || [];
    const step = rows.length / maxN;
    const out = new Array(maxN);
    for (let i = 0; i < maxN; i++) {
      out[i] = rows[Math.floor(i * step)];
    }
    return out;
  }

  async function putKey(key, val) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); resolve(false); };
        tx.onabort = () => { db.close(); resolve(false); };
      });
    } catch {
      return false;
    }
  }

  async function getKey(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => { db.close(); resolve(req.result || null); };
        req.onerror = () => { db.close(); resolve(null); };
      });
    } catch {
      return null;
    }
  }

  function saveActiveDataset(payload) {
    const rawRows = payload.rows || [];
    const headers =
      payload.headers && payload.headers.length
        ? payload.headers
        : rawRows[0]
        ? Object.keys(rawRows[0]).filter((k) => k !== "_source_file")
        : [];

    const meta = {
      name: payload.name || "Dataset",
      headers,
      totalOriginalRows: rawRows.length,
      currency: payload.currency || "$",
      dateCol: payload.dateCol || "",
      entityCol: payload.entityCol || "",
      amountCol: payload.amountCol || "",
      statusCol: payload.statusCol || "",
      factName: payload.factName || "",
      relations: payload.relations || [],
      tablesMeta: payload.tablesMeta || [],
      isCustom: Boolean(payload.isCustom),
      savedAt: Date.now(),
    };

    const sampleRows = uniformSample(rawRows, 15000);
    const sampleRec = {
      ...meta,
      packedRows: packRows(headers, sampleRows),
    };

    // Fast path (< 150ms): save meta + 15K sample immediately so Page 2 & Page 3 are instant
    const fastP = (async () => {
      await putKey(META_KEY, meta);
      await putKey(SAMPLE_KEY, sampleRec);
      return true;
    })();
    fastSavePromise = fastP.finally(() => {
      if (fastSavePromise === fastP) fastSavePromise = null;
    });

    // Background path: save full rows (up to 400K) for Page 1 full restore
    fastP.then(() => {
      if (rawRows.length <= 15000) {
        putKey(FULL_KEY, sampleRec);
      } else {
        putKey(FULL_KEY, {
          ...meta,
          packedRows: packRows(headers, rawRows),
        });
      }
    });

    return fastSavePromise;
  }

  async function flushPendingSave() {
    if (fastSavePromise) {
      try { await fastSavePromise; } catch {}
    }
  }

  async function loadActiveMeta() {
    await flushPendingSave();
    return getKey(META_KEY);
  }

  async function loadActiveSample() {
    await flushPendingSave();
    const data = await getKey(SAMPLE_KEY);
    if (!data) return null;
    if (data.packedRows && data.headers) {
      data.rows = unpackRows(data.headers, data.packedRows);
      delete data.packedRows;
    }
    return data;
  }

  async function loadActiveDataset() {
    await flushPendingSave();
    let data = await getKey(FULL_KEY);
    if (!data) data = await getKey(SAMPLE_KEY);
    if (!data) return null;
    if (data.packedRows && data.headers) {
      data.rows = unpackRows(data.headers, data.packedRows);
      delete data.packedRows;
    }
    return data;
  }

  async function clearActiveDataset() {
    await flushPendingSave();
    await putKey(META_KEY, null);
    await putKey(SAMPLE_KEY, null);
    await putKey(FULL_KEY, null);
    return true;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (e) => {
      const link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!link || !fastSavePromise) return;
      const href = link.getAttribute("href") || "";
      if (!href || href.startsWith("#") || link.target === "_blank") return;
      e.preventDefault();
      flushPendingSave().then(() => {
        window.location.href = link.href;
      });
    });
  }

  global.SignalLensStore = {
    saveActiveDataset,
    loadActiveMeta,
    loadActiveSample,
    loadActiveDataset,
    clearActiveDataset,
    flushPendingSave,
  };
})(window);
