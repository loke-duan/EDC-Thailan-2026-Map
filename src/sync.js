import { acceptable } from "./quality.js";

const randomKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
const waiting = (r) => r.cloud?.state === "queued";
let request;
// Read and mutate consent and pending records in the same transaction, including across tabs.
function transaction(change) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("edc-phuket-dec-2026-survey", 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("points"))
        db.createObjectStore("points", { keyPath: "id" });
      db.createObjectStore("settings");
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction(
          ["points", "settings"],
          change ? "readwrite" : "readonly",
        );
        const store = tx.objectStore("points"),
          settings = tx.objectStore("settings");
        const consent = settings.get("sharing"),
          all = store.getAll();
        let result;
        all.onsuccess = () => {
          const state = consent.result || { enabled: null, groups: {} };
          const rows = all.result;
          if (change) {
            change(store, rows, state);
            settings.put(state, "sharing");
          }
          result = { rows, enabled: state.enabled };
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
export const readSurvey = () => transaction();
export function insertRecord(record, consented) {
  return transaction((store, rows, state) => {
    if (state.enabled === true && consented) {
      const { latitude: lat, longitude: lng, accuracyM } = record;
      if (acceptable(lat, lng, accuracyM)) {
        const group = (state.groups[record.point.id] ??= randomKey());
        record = {
          ...record,
          cloud: { state: "queued", token: randomKey(), group },
        };
      } else record = { ...record, cloud: { state: "excluded" } };
    }
    store.add(record);
    rows.push(record);
  });
}
export function setSharing(enabled) {
  if (!enabled) request?.abort();
  return transaction((store, rows, state) => {
    state.enabled = enabled;
    if (!enabled)
      for (const row of rows.filter(waiting)) {
        delete row.cloud;
        store.put(row);
      }
  });
}
export function deleteRecord(id) {
  return transaction((store, rows) => {
    const i = rows.findIndex((r) => r.id === id);
    if (i >= 0) {
      rows.splice(i, 1);
      store.delete(id);
    }
  });
}
async function transfer(job) {
  const { cloud } = job;
  const payload = {
    token: cloud.token,
    point: job.point.id,
    lat: job.latitude,
    lng: job.longitude,
    accuracy: job.accuracyM,
    contributor: cloud.group,
  };
  const controller = new AbortController();
  request = controller;
  const timer = setTimeout(() => controller.abort(), 12000);
  let code;
  try {
    const res = await fetch("/api/survey", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    code = (await res.json()).code;
    if (
      !(res.status === 200 && code === "accepted") &&
      !(res.status === 422 && code === "excluded")
    )
      throw Error("retry");
  } finally {
    clearTimeout(timer);
    request = null;
  }
  await transaction((store, rows) => {
    const row = rows.find((r) => r.id === job.id);
    if (row?.cloud?.token !== cloud.token) return;
    row.cloud = { state: code === "excluded" ? "excluded" : "sent" };
    store.put(row);
  });
}
export function installSync(update) {
  let busy = false,
    timer,
    delay = 5000,
    again = false;
  async function sync() {
    clearTimeout(timer);
    if (busy) {
      again = true;
      return;
    }
    if (navigator.onLine === false) return;
    busy = true;
    try {
      // Recheck consent between requests. Deleting a pending row also removes its upload.
      while (navigator.onLine !== false) {
        const snapshot = await readSurvey();
        if (!snapshot.enabled) break;
        const job = snapshot.rows.find(waiting);
        if (!job) break;
        await transfer(job);
      }
      delay = 5000;
    } catch {
      timer = setTimeout(sync, delay);
      delay = Math.min(delay * 2, 120000);
    } finally {
      busy = false;
      try {
        update(await readSurvey());
      } catch {}
      if (again) {
        again = false;
        sync();
      }
    }
  }
  window.addEventListener("online", sync);
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
  return sync;
}
