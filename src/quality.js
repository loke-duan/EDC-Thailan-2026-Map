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
