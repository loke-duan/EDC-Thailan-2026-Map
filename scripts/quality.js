import { pointIds, acceptable, isMapPoint } from "../src/quality.js";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
function median(values) {
  const a = values.slice().sort((x, y) => x - y);
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2;
}
const center = (rows) => ({
  lat: median(rows.map((r) => r.lat)),
  lng: median(rows.map((r) => r.lng)),
});
const meters = (a, b) =>
  Math.hypot((a.lat - b.lat) * 110600, (a.lng - b.lng) * 110240);
export function summarize(rows) {
  const report = [];
  for (const point of pointIds) {
    const groups = new Map();
    for (const r of rows) {
      if (
        r.point !== point ||
        !r.contributor ||
        !acceptable(r.lat, r.lng, r.accuracy) ||
        r.accuracy > 15
      )
        continue;
      if (!groups.has(r.contributor)) groups.set(r.contributor, []);
      groups.get(r.contributor).push(r);
    }
    const reps = [...groups.values()].map(center);
    const entry = { point, contributors: reps.length, status: "insufficient" };
    report.push(entry);
    if (!reps.length) continue;
    if (reps.length < 5) {
      Object.assign(entry, { status: "manual", ...center(reps) });
      continue;
    }
    const initial = center(reps);
    const distances = reps.map((r) => meters(initial, r)),
      mid = median(distances);
    const mad = median(distances.map((d) => Math.abs(d - mid)));
    const radius = Math.max(10, Math.min(30, mid + 3 * 1.4826 * mad));
    const kept = reps.filter((r, i) => distances[i] <= radius);
    entry.outliers = reps.length - kept.length;
    if (kept.length < 5 || kept.length / reps.length < 0.7) {
      entry.status = "dispersed";
      continue;
    }
    const estimate = center(kept);
    const spread = median(kept.map((r) => meters(estimate, r)));
    entry.medianDistanceM = +spread.toFixed(1);
    if (spread > 15) {
      entry.status = "dispersed";
      continue;
    }
    Object.assign(entry, {
      status: "review",
      lat: +estimate.lat.toFixed(6),
      lng: +estimate.lng.toFixed(6),
    });
  }
  // Free picks are independent observations, not votes for a fixed landmark.
  for (const { point, lat, lng, accuracy } of rows) {
    if (isMapPoint(point) && acceptable(lat, lng, accuracy))
      report.push({ point, lat, lng, accuracy, status: "manual" });
  }
  return report;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = JSON.parse(readFileSync(0, "utf8"));
  if (!Array.isArray(result[0]?.results))
    throw Error("需要 Wrangler D1 查询结果");
  const rows = result[0].results;
  console.table(summarize(rows));
  console.log("本批记录数", rows.length, "整理截止序号", rows.at(-1)?.seq ?? 0);
}
