import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import data from "../src/schedule.json" with { type: "json" };
import config from "../src/map.json" with { type: "json" };
import { active, clock, conflict, normalize, current } from "../src/time.js";
const rows = normalize(data.sets);
test("官方三日六舞台数据完整，同舞台无重叠", () => {
  assert.equal(new Set(rows.map((r) => r.id)).size, 127);
  assert.equal(rows.length, 127);
  for (const r of data.sets) {
    assert.match(
      r.start,
      new RegExp("^2026-12-" + r.festivalDay + "T.*[+]07:00$"),
    );
    assert.match(r.end, /[+]07:00$/);
    assert.ok(r.artist.trim() && r.id);
  }
  for (const d of [18, 19, 20])
    for (const [name] of config.stages) {
      const group = rows.filter(
        (r) => r.stage === name.toLowerCase() && r.festivalDay === d,
      );
      assert.ok(group.length);
      for (const a of group) assert.ok(a.start < a.end && !conflict(a, group));
    }
});
test("Martin Garrix 跨日边界和泰国时间", () => {
  const a = rows.find((r) => r.artist === "Martin Garrix");
  assert.equal(a.festivalDay, 19);
  assert.equal(clock(a.start), "23:12");
  assert.equal(clock(a.end), "00:32");
  const end = Date.parse("2026-12-20T00:32:00+07:00");
  assert.ok(active(a, end - 60000) && !active(a, end) && active(a, a.start));
  assert.equal(
    current(
      [
        { start: a.start, end },
        { start: end + 100, end: end + 200 },
      ],
      end - 1,
    ).day.start,
    a.start,
  );
});
test("冲突双向，紧邻无冲突", () => {
  const [a, b, c] = [0, 1, 2].map((id) => ({ id, start: id, end: id + 2 }));
  assert.ok(conflict(a, [b]) && conflict(b, [a]) && !conflict(a, [a, c]));
});
test("六舞台锚点与卫星底图的舞台中心一致", () => {
  const svg = readFileSync(
    new URL("../public/venue.svg", import.meta.url),
    "utf8",
  );
  const [left, top, width, height] = svg
    .match(/viewBox="([^"]+)"/)[1]
    .split(" ")
    .map(Number);
  assert.deepEqual([width, height], [config.width, config.height]);
  const centers = [
    ...svg.matchAll(
      /href="#arena" color="([^"]+)" transform="translate\((\d+) (\d+)\)/g,
    ),
  ];
  assert.equal(centers.length, 6);
  assert.equal(config.anchors.length, 6);
  config.stages.forEach(([, color], i) => {
    const [, fill, cx, cy] = centers[i];
    assert.equal(fill, color);
    const [x, y] = config.anchors[i];
    assert.deepEqual(
      [Math.round(x * config.width), Math.round(y * config.height)],
      [cx - left, cy - top],
    );
  });
});
import types from "../src/facilities.json" with { type: "json" };
test("十类设施点位均唯一且在底图范围内", () => {
  const counts = {
    wc: 5,
    water: 3,
    aid: 6,
    bar: 10,
    food: 7,
    vipwc: 5,
    locker: 3,
    info: 1,
    lost: 1,
    topup: 14,
  };
  assert.deepEqual(
    Object.fromEntries(types.map((t) => [t.id, t.points.length])),
    counts,
  );
  const coords = new Set();
  for (const { points } of types)
    for (const [x, y] of points) {
      assert.ok(x >= 0 && x <= config.width && y >= 0 && y <= config.height);
      coords.add([x, y].join(","));
    }
  assert.equal(coords.size, 55);
});
