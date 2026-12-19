/**
 * SignalLens Shared Browser Store (IndexedDB)
 * Shares large datasets (300K+ rows) across Page 1 (SignalLens),
 * Page 2 (Analytics Lab), and Page 3 (PRD Studio) at ₹0 cost.
 */
(function (global) {
  "use strict";

  const DB_NAME = "SignalLensDB";
  const STORE_NAME = "datasets";
  const DB_VERSION = 1;
  const ACTIVE_KEY = "active_dataset";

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

  async function saveActiveDataset(payload) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(
          {
            name: payload.name || "Dataset",
            headers: payload.headers || [],
            rows: payload.rows || [],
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
          },
          ACTIVE_KEY
        );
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

  async function loadActiveDataset() {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
        req.onsuccess = () => {
          db.close();
          resolve(req.result || null);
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
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); resolve(false); };
      });
    } catch {
      return false;
    }
  }

  global.SignalLensStore = {
    saveActiveDataset,
    loadActiveDataset,
    clearActiveDataset,
  };
})(window);
