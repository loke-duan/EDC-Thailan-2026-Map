export const pointIds = [
  "kineticfield",
  "circuitgrounds",
  "neongarden",
  "stereobloom",
  "bionicjungle",
  "boomboxstage",
  "gate",
  "center",
  "rainbow",
  "daisy",
  "bend",
  "power",
  "north",
];
// Coarse perimeter only. This is not a transform from GPS to the illustrated map.
export function acceptable(lat, lng, accuracy) {
  return (
    [lat, lng, accuracy].every(Number.isFinite) &&
    lat >= 8.003 &&
    lat <= 8.011 &&
    lng >= 98.303 &&
    lng <= 98.316 &&
    accuracy > 0 &&
    accuracy <= 30
  );
}

// map1 identifies the 920 × 700 venue artwork, origin at the top left.
export function isMapPoint(point) {
  if (typeof point !== "string") return false;
  const parts = /^map1:(0|[1-9]\d{0,2}):(0|[1-9]\d{0,2})$/.exec(point);
  return !!parts && Number(parts[1]) <= 920 && Number(parts[2]) <= 700;
}
