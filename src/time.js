export const minute = 60000;
export const clock = (t) =>
  new Date(t + 7 * 60 * minute).toISOString().slice(11, 16);
export const stamp = (t) =>
  new Date(t + 7 * 60 * minute).getUTCDate() + " 日 " + clock(t);
export const active = (s, t) => s.start <= t && t < s.end;
export const conflict = (s, list) =>
  list.some((b) => b.id !== s.id && s.start < b.end && b.start < s.end);
export const normalize = (rows) =>
  rows
    .map((s) => ({ ...s, start: Date.parse(s.start), end: Date.parse(s.end) }))
    .sort((a, b) => a.start - b.start);
export function current(days, t) {
  const day = days.find((d) => t < d.end) ?? days.at(-1);
  return {
    day,
    t: Math.min(day.end, Math.max(day.start, t)),
    preview: t < day.start || t >= day.end,
  };
}
