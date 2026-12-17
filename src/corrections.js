import { correct, observation, project } from "./calibration.js";

const key = "edc-th-2026-dec-map1";
const validOffset = (r) =>
  Number.isFinite(r?.dx) &&
  Number.isFinite(r.dy) &&
  Math.hypot(r.dx, r.dy) <= 65;
const read = (suffix) => {
  try {
    return JSON.parse(localStorage.getItem(key + suffix));
  } catch {
    return null;
  }
};
function save(suffix, value) {
  try {
    localStorage.setItem(key + suffix, JSON.stringify(value));
  } catch {
    /* Session only. */
  }
}
let samples = read("-samples");
if (
  !Array.isArray(samples) ||
  samples.length > 20 ||
  !samples.every(
    (r) =>
      validOffset(r) &&
      Number.isInteger(r.x) &&
      Math.abs(r.x) <= 1000 &&
      Number.isInteger(r.y) &&
      Math.abs(r.y) <= 780,
  )
)
  samples = [];
let shared = read("-shared");
if (!validOffset(shared)) shared = null;
let contributor = read("-code");
export function deviceCode(generate) {
  if (typeof contributor !== "string" || !/^[a-f0-9]{64}$/.test(contributor)) {
    contributor = generate();
    save("-code", contributor);
  }
  return contributor;
}

export function locationModel(draw) {
  let raw,
    fetching = false;
  function redraw() {
    if (raw) draw(correct(raw, samples, shared));
  }
  async function refresh() {
    if (fetching || document.hidden || !navigator.onLine) return;
    fetching = true;
    try {
      const res = await fetch("/api/calibration", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return;
      const { offset } = await res.json();
      if (offset !== null && !validOffset(offset)) return;
      shared = offset;
      save("-shared", shared);
      redraw();
    } catch {
      /* Keep the last working correction offline. */
    } finally {
      fetching = false;
    }
  }
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 5 * 60 * 1000);
  refresh();
  return {
    locate(coords) {
      raw = coords ? project(coords.latitude, coords.longitude) : null;
      if (raw) redraw();
      else draw(null);
    },
    calibrate(record) {
      const sample = observation(record);
      if (!sample) return false;
      samples = [...samples.slice(-19), sample];
      save("-samples", samples);
      raw = project(record.lat, record.lng);
      redraw();
      return true;
    },
  };
}
