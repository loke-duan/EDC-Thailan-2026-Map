import facilities from "../src/facilities.json" with { type: "json" };
import config from "../src/map.json" with { type: "json" };
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
const url = process.env.TEST_URL || "http://127.0.0.1:4173/";
const engine = process.env.ENGINE || "chrome";
const browser =
  engine === "webkit"
    ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: "Asia/Shanghai",
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  let page = await ctx.newPage();
  const click = async (s) => page.locator(s).first().click({ timeout: 4000 });
  const check = async (s, text) => {
    assert.ok(
      (await page.locator(s).first().innerText()).includes(text),
      s + " " + text,
    );
  };
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(new Date("2026-12-17T16:00:00+07:00"));
  await page.goto(url);
  await page.getByText("离线可用").waitFor();
  assert.ok(await page.isHidden("#preview"));
  await click("#timeline");
  assert.ok(await page.isVisible("#preview"));
  await click("#timeline");
  assert.ok(await page.isHidden("#preview"));
  const outside = await page.evaluate(
    async ({ config, facilities }) => {
      const svg = await (await fetch(config.image)).text();
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const site = new Path2D(doc.querySelector("#site").getAttribute("d"));
      const context = document.createElement("canvas").getContext("2d");
      const { x, y } = doc.documentElement.viewBox.baseVal;
      const points = config.anchors.map(([u, v]) => [
        u * config.width,
        v * config.height,
      ]);
      points.push(...facilities.flatMap((t) => t.points));
      return points.filter(
        ([a, b]) => !context.isPointInPath(site, a + x, b + y),
      );
    },
    { config, facilities },
  );
  assert.deepEqual(outside, []);
  await check("#mode", "未开始");
  await check("#time", "18 日 15:30");
  await page.screenshot({ path: ".local/" + engine + ".png" });
  await click(".pin");
  const save = page.locator("dialog [data-save]").first();
  await save.press("Enter");
  assert.ok(await save.evaluate((el) => el === document.activeElement));
  assert.equal(await save.getAttribute("aria-pressed"), "true");
  await click(".close");
  await click(".pin >> nth=1");
  await click("[data-save]");
  await click(".close");
  await click("nav button:nth-child(3)");
  assert.equal(await page.locator("#trip em").count(), 2);
  assert.ok(
    await page
      .locator(".badge")
      .first()
      .evaluate((el) => {
        el.focus();
        return document.activeElement !== el;
      }),
  );
  await click("#dates button:nth-child(2)");
  await check("#trip", "这一天还没有收藏");
  await click("#browse");
  assert.ok(await page.isVisible("#table"));
  assert.equal(
    await page.getAttribute('[data-day="19"]', "aria-pressed"),
    "true",
  );
  await page.locator("#table").evaluate((el) => {
    el.scrollTop = 240;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(
    await page.locator("#table").evaluate((el) => el.scrollTop),
    240,
  );
  await click("nav button:nth-child(3)");
  await click("#all-days");
  assert.equal(await page.locator("#trip em").count(), 2);
  await click("#trip [data-go]");
  await check("dialog", "circuitGROUNDS");
  await click(".close");
  await click("#dates button:nth-child(2)");
  await click("nav button:nth-child(2)");
  await page.getByRole("button", { name: /Martin Garrix/ }).click();
  await check("#time", "19 日 23:12");
  await check("dialog .playing", "Martin Garrix");
  await check("#timeline", "预览 · 19 日 23:12");
  await click(".close");
  await click("#tools button:last-child");
  await click("#cards");
  assert.equal(await page.locator(".pin:visible").count(), 0);
  await click(".badge");
  await check("dialog", "kineticFIELD");
  await click(".close");
  await click("#tools button:last-child");
  await click("#tools button:nth-child(2)");
  await page.locator(".points-only").waitFor();
  assert.equal(await page.locator(".badge:visible").count(), 6);
  await click("#tools button:last-child");
  const total = () =>
    page
      .locator(".poi")
      .evaluateAll((nodes) =>
        nodes.reduce((n, el) => n + Number(el.dataset.count), 0),
      );
  await click("#facilities");
  assert.equal(await page.locator("[data-type]").count(), 10);
  for (const id of ["wc", "aid", "water"])
    await click('[data-type="' + id + '"]');
  await click("#done");
  assert.equal(await total(), 14);
  assert.equal(await page.locator(".pin:visible").count(), 0);
  await page.screenshot({ path: ".local/" + engine + "-facilities.png" });
  await click(".cluster");
  await page.waitForFunction(
    () => document.querySelector(".leaflet-image-layer").width > 600,
  );
  assert.equal(await total(), 14);
  await click("#tools button:last-child");
  await click("#facilities");
  await click("#all");
  assert.equal(await total(), 55);
  await click("#clear");
  assert.equal(await total(), 0);
  await click('[data-type="water"]');
  await click("#done");
  assert.equal(await total(), 3);
  await click(".poi");
  await check(".leaflet-popup-content", "饮水点");
  await ctx.setOffline(true);
  await page.close();
  page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.clock.setFixedTime(new Date("2026-12-20T01:31:00+08:00"));
  await page.goto(url);
  await page.locator(".poi").first().waitFor();
  assert.equal(await total(), 3);
  await check("#facilities", "设施 1");
  await click("#facilities");
  await click('[data-type="water"]');
  await click("#done");
  assert.equal(await total(), 0);
  await page.locator(".pin").first().waitFor();
  await check("#time", "20 日 00:31");
  await check(".pin", "Martin Garrix");
  assert.ok(
    await page
      .locator("img.leaflet-image-layer")
      .evaluate((i) => i.complete && i.naturalWidth > 0),
  );
  await click("#timeline");
  await page.locator("input[type=range]").press("End");
  await check(".pin", "已结束");
  for (let i = 1; i <= 3; i++)
    await click("#dates button:nth-child(" + i + ")");
  const r = await page.locator("input[type=range]").boundingBox();
  await page.mouse.move(r.x + r.width - 9, r.y + 15);
  await page.mouse.down();
  await page.mouse.move(r.x + 90, r.y + 15, { steps: 10 });
  await page.mouse.up();
  assert.ok(Number(await page.locator("input[type=range]").inputValue()) < 200);
  await click("nav button:nth-child(3)");
  await check("#trip", "我的行程 · 2");
  await click("nav button:first-child");
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1024, 768],
    [375, 667],
    [390, 710],
    [1280, 800],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.screenshot({ path: ".local/" + engine + width + ".png" });
    const image = await page.locator("img.leaflet-image-layer").boundingBox();
    const points = await page
      .locator(".point .badge")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
    assert.equal(points.length, 6);
    points.forEach((pt, i) => {
      const [u, v] = config.anchors[i];
      assert.ok(Math.abs(pt.x + pt.width / 2 - image.x - image.width * u) < 2);
      assert.ok(
        Math.abs(pt.y + pt.height / 2 - image.y - image.height * v) < 2,
      );
    });
    const boxes = await page
      .locator(".pin")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
    assert.equal(boxes.length, 6);
    for (const a of boxes) {
      assert.ok(
        a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height,
        JSON.stringify(a),
      );
      for (const b of [...boxes, ...points])
        if (a !== b)
          assert.ok(
            a.right <= b.left ||
              a.left >= b.right ||
              a.bottom <= b.top ||
              a.top >= b.bottom,
          );
    }
  }
  assert.deepEqual(errors, []);
  console.log(engine, "通过：三视图、双向冲突、离线重开、跨日、滑杆与尺寸切换");
} finally {
  await browser.close();
}
