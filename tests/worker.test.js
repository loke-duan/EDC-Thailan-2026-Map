import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../server/worker.js";
import { summarize } from "../scripts/quality.js";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync("server/schema.sql", "utf8"));
const env = {
  SURVEY_LIMIT: { limit: () => ({ success: true }) },
  DB: {
    prepare: (sql) => ({
      all: () => ({ results: db.prepare(sql).all() }),
      bind: (...args) => ({ run: () => db.prepare(sql).run(...args) }),
    }),
  },
};
const fix = {
  token: "b".repeat(64),
  point: "gate",
  lat: 8.006,
  lng: 98.312,
  accuracy: 6,
  contributor: "a".repeat(64),
};
const origin = "https://example.org";
const send = (method, params = {}, source = origin) => {
  const body =
    method === "GET" ? undefined : JSON.stringify({ ...fix, ...params });
  return worker.fetch(
    new Request(origin + "/api/survey", {
      method,
      body,
      headers: {
        "Content-Length": String(body?.length || 0),
        "Content-Type": "application/json",
        Origin: source,
      },
    }),
    env,
  );
};
test("校验来源、坐标范围、精度、点位和请求频率，禁止读取", async () => {
  assert.equal((await send("GET")).status, 405);
  assert.equal((await send("POST", {}, "https://other.org")).status, 403);
  for (const invalid of [
    { lat: 30 },
    { accuracy: -1 },
    { accuracy: 31 },
    { lng: null },
    { point: "unknown" },
  ])
    assert.equal((await send("POST", invalid)).status, 422);
  env.SURVEY_LIMIT.limit = () => ({ success: false });
  assert.equal((await send("POST")).status, 429);
  env.SURVEY_LIMIT.limit = () => ({ success: true });
});
test("重试不重复，客户端无法撤回，整理时清理不影响新数据", async () => {
  const total = () => db.prepare("SELECT count(*) AS n FROM samples").get().n;
  assert.equal(total(), 0);
  for (let i = 0; i < 2; i++) assert.equal((await send("POST")).status, 200);
  assert.equal(total(), 1);
  const through = db.prepare("SELECT max(seq) AS n FROM samples").get().n;
  assert.equal((await send("DELETE")).status, 405);
  assert.equal(total(), 1);
  await send("POST", { token: "c".repeat(64) });
  db.prepare("DELETE FROM samples WHERE seq<=?").run(through);
  assert.equal(total(), 1);
});
test("同一设备连采不会增加票数，少量样本、低精度和离群值不能主导结果", () => {
  const good = Array.from({ length: 5 }, (_, i) => ({
    ...fix,
    contributor: "person" + i,
    lat: 8.006 + i * 0.00001,
  }));
  const spam = Array(200).fill({ ...fix, lat: 8.009 });
  const get = (rows) => summarize(rows).find((p) => p.point === "gate");
  assert.equal(get(spam).status, "manual");
  const result = get([
    ...good,
    ...spam,
    { ...fix, accuracy: 20, contributor: "bad" },
  ]);
  assert.equal(result.contributors, 6);
  assert.equal(result.outliers, 1);
  assert.equal(result.status, "review");
  assert.ok(Math.abs(result.lat - 8.00602) < 1e-6);
});

test("自由选点按底图边界校验，原样入库并单独列出", async () => {
  for (const point of [
    "map1:921:1",
    "map1:0:701",
    "map1:-1:0",
    "map1:1.2:3",
    "map1:1:2:x",
    [],
  ])
    assert.equal((await send("POST", { point })).status, 422);
  const point = "map1:920:700";
  assert.equal(
    (await send("POST", { point, token: "d".repeat(64) })).status,
    200,
  );
  const row = db.prepare("SELECT * FROM samples WHERE point=?").get(point);
  assert.equal(summarize([row]).at(-1).point, point);
  assert.equal(summarize([row]).at(-1).status, "manual");
});

test("公共接口按新版贡献码去重，仅返回多人一致的偏移", async () => {
  const read = async () =>
    (await worker.fetch(new Request(origin + "/api/calibration"), env)).json();
  let seq = 100;
  async function submit(
    id,
    point = "map1:529:453",
    accuracy = 5,
    model = "map1",
  ) {
    const response = await send("POST", {
      point,
      model,
      lat: 8.006315,
      lng: 98.311075,
      accuracy,
      token: (seq++).toString(16).padStart(64, "0"),
      contributor: id.toString(16).padStart(64, "0"),
    });
    assert.equal(response.status, 200);
  }
  for (let i = 0; i < 8; i++) await submit(1);
  for (let i = 2; i <= 4; i++) await submit(i);
  await submit(6, "map1:529:453", 20);
  await submit(7, "map1:529:453", 5, "legacy");
  await submit(8, "map1:480:453");
  assert.deepEqual(await read(), { offset: null });
  await submit(5);
  assert.deepEqual(await read(), { offset: { dx: 10, dy: -5 } });
  await submit(9, "map1:480:453");
  await submit(10, "map1:480:453");
  assert.deepEqual(await read(), { offset: null });
});
