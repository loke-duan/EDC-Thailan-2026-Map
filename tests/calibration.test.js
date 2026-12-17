import test from "node:test";
import assert from "node:assert/strict";
import { correct, observation, project } from "../src/calibration.js";

test("同一 GPS 投影，低精度和过大偏移不采用", () => {
  const fix = {
    lat: 8.006315,
    lng: 98.311075,
    accuracy: 5,
    point: "map1:529:453",
  };
  const raw = project(fix.lat, fix.lng);
  assert.ok(Math.hypot(raw.x - 519, raw.y - 458) < 1);
  assert.deepEqual(observation(fix), { x: 520, y: 460, dx: 10, dy: -5 });
  assert.equal(observation({ ...fix, point: "map1:800:20" }), null);
  assert.equal(observation({ ...fix, accuracy: 16 }), null);
});
test("平移、相似和仿射纠偏，重复点和离群点不引入异常缩放", () => {
  const a = { x: 100, y: 100, dx: 10, dy: 5 },
    b = { x: 300, y: 100, dx: 14, dy: 9 },
    c = { x: 100, y: 300, dx: 12, dy: 3 };
  const pos = { x: 200, y: 200 };
  assert.deepEqual(correct(pos, [], a), { x: 210, y: 205 });
  assert.deepEqual(correct(pos, [a], b), { x: 210, y: 205 });
  assert.deepEqual(correct(pos, [a, a]), { x: 210, y: 205 });
  assert.deepEqual(correct(pos, [a, b]), { x: 210, y: 209 });
  assert.deepEqual(correct(pos, [a, b, c]), { x: 213, y: 206 });
  assert.deepEqual(correct(pos, [a, b, c, { ...a, dx: -55 }]), {
    x: 213,
    y: 206,
  });
  assert.deepEqual(correct(pos, [a, { ...b, dx: 50 }]), { x: 230, y: 207 });
});
