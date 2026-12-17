import config from "./map.json" with { type: "json" };
import { acceptable, isMapPoint } from "./quality.js";

export function project(lat, lng) {
  const { left, top, metersPerPixel } = config.mercator;
  const radius = 6378137;
  return {
    x: ((radius * lng * Math.PI) / 180 - left) / metersPerPixel,
    y:
      (top - radius * Math.asinh(Math.tan((lat * Math.PI) / 180))) /
      metersPerPixel,
  };
}

export function observation({ point, lat, lng, accuracy }) {
  if (!isMapPoint(point) || !acceptable(lat, lng, accuracy) || accuracy > 15)
    return null;
  const { x, y } = project(lat, lng);
  const [, px, py] = point.split(":");
  const dx = Math.round(px - x),
    dy = Math.round(py - y);
  if (Math.hypot(dx, dy) > 65) return null;
  // Retain only a coarse grid cell and its correction, never the GPS fix.
  return { x: Math.round(x / 20) * 20, y: Math.round(y / 20) * 20, dx, dy };
}

function median(rows, field) {
  const a = rows.map((r) => r[field]).sort((a, b) => a - b);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
}
function center(rows) {
  return { dx: median(rows, "dx"), dy: median(rows, "dy") };
}
function consistent(rows, radius) {
  const { dx, dy } = center(rows);
  return rows.filter((r) => Math.hypot(r.dx - dx, r.dy - dy) <= radius);
}

export function communityOffset(rows) {
  const devices = new Map();
  for (const row of rows) {
    const sample = observation(row);
    if (!sample) continue;
    if (!devices.has(row.contributor)) devices.set(row.contributor, []);
    devices.get(row.contributor).push(sample);
  }
  const votes = [...devices.values()].map(center);
  if (votes.length < 5) return null;
  const kept = consistent(votes, 15);
  if (kept.length < 5 || kept.length < votes.length * 0.7) return null;
  const { dx, dy } = center(kept);
  return { dx: Math.round(dx), dy: Math.round(dy) };
}

// Fit corrections relative to the original projection, never to an already corrected dot.
export function correct(pos, samples, shared) {
  const rows = samples.length >= 3 ? consistent(samples, 25) : samples;
  if (!rows.length)
    return { x: pos.x + (shared?.dx ?? 0), y: pos.y + (shared?.dy ?? 0) };
  const offset = center(rows);
  const fallback = { x: pos.x + offset.dx, y: pos.y + offset.dy };
  if (rows.length === 1) return fallback;
  const mean = (key) => rows.reduce((sum, r) => sum + r[key], 0) / rows.length;
  const cx = mean("x"),
    cy = mean("y"),
    dx = mean("dx"),
    dy = mean("dy");
  let xx = 0,
    yy = 0,
    xy = 0,
    xu = 0,
    yu = 0,
    xv = 0,
    yv = 0;
  for (const r of rows) {
    const x = r.x - cx,
      y = r.y - cy,
      u = r.dx - dx,
      v = r.dy - dy;
    xx += x * x;
    yy += y * y;
    xy += x * y;
    xu += x * u;
    yu += y * u;
    xv += x * v;
    yv += y * v;
  }
  const spread = xx + yy,
    det = xx * yy - xy * xy;
  if (spread / rows.length < 1600) return fallback;
  // Similarity for a baseline; allow independent axes only with broad 2D coverage.
  let a = (xu + yv) / spread,
    b = (yu - xv) / spread,
    c = -b,
    d = a;
  if (det > 500 * rows.length * spread) {
    a = (xu * yy - yu * xy) / det;
    b = (yu * xx - xu * xy) / det;
    c = (xv * yy - yv * xy) / det;
    d = (yv * xx - xv * xy) / det;
  }
  if (Math.hypot(a, b, c, d) > 0.15) return fallback;
  const x = pos.x - cx,
    y = pos.y - cy;
  const u = dx + a * x + b * y,
    v = dy + c * x + d * y;
  if (Math.hypot(u, v) > 65 || Math.hypot(u - offset.dx, v - offset.dy) > 30)
    return fallback;
  return { x: pos.x + u, y: pos.y + v };
}
