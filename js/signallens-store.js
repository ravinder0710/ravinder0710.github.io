/**
 * SignalLens Shared Browser Store (IndexedDB)
 * Shares large datasets (300K+ rows) across Page 1 (SignalLens),
 * Page 2 (Analytics Lab), and Page 3 (PRD Studio) at ₹0 cost.
 * Uses compact packedRows (array-of-arrays) to avoid 37M+ duplicate key strings.
 */
(function (global) {
  "use strict";

  const DB_NAME = "SignalLensDB";
  const STORE_NAME = "datasets";
  const DB_VERSION = 1;
  const ACTIVE_KEY = "active_dataset";

  let pendingSavePromise = null;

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

  async function writeRecord(record) {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record, ACTIVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    });
  }

  function saveActiveDataset(payload) {
    const p = (async () => {
      try {
        const rawRows = payload.rows || [];
        const headers =
          payload.headers && payload.headers.length
            ? payload.headers
            : rawRows[0]
            ? Object.keys(rawRows[0]).filter((k) => k !== "_source_file")
            : [];

        const buildRecord = (rowsSubset) => ({
          name: payload.name || "Dataset",
          headers,
          packedRows: packRows(headers, rowsSubset),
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
        });

        let ok = await writeRecord(buildRecord(rawRows));
        if (!ok && rawRows.length > 100000) {
          // Quota fallback: keep up to 100K rows so cross-page navigation still works
          ok = await writeRecord(buildRecord(rawRows.slice(0, 100000)));
        }
        return ok;
      } catch {
        return false;
      }
    })();

    pendingSavePromise = p.finally(() => {
      if (pendingSavePromise === p) pendingSavePromise = null;
    });
    return pendingSavePromise;
  }

  async function flushPendingSave() {
    if (pendingSavePromise) {
      try {
        await pendingSavePromise;
      } catch {}
    }
  }

  async function loadActiveDataset() {
    await flushPendingSave();
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
        req.onsuccess = () => {
          db.close();
          const data = req.result;
          if (!data) return resolve(null);
          if (data.packedRows && data.headers) {
            data.rows = unpackRows(data.headers, data.packedRows);
            delete data.packedRows;
          }
          resolve(data);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      });
    } catch {
      return null;
    }
  }

  async function clearActiveDataset() {
    await flushPendingSave();
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      });
    } catch {
      return false;
    }
  }

  // Attach automatic flush on cross-page navigation links (.ls-back or .ls-hero a)
  if (typeof document !== "undefined") {
    document.addEventListener("click", (e) => {
      const link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!link || !pendingSavePromise) return;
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
    loadActiveDataset,
    clearActiveDataset,
    flushPendingSave,
  };
})(window);
