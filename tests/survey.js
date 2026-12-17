import { chromium, webkit } from "playwright";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync(".local", { recursive: true });
const engine = process.env.ENGINE || "chrome";
const browser =
  engine === "webkit"
    ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : await chromium.launch({ channel: "chrome" });
try {
  const url = process.env.TEST_URL || "http://127.0.0.1:4173/";
  const ctx = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    timezoneId: "Asia/Shanghai",
  });
  const errors = [];
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  await ctx.addInitScript(() => {
    window.uploads = [];
    const original = window.fetch;
    window.fetch = async (url, opts) => {
      if (url === "/api/calibration")
        return Response.json({ offset: window.shared ?? null });
      if (url !== "/api/survey") return original(url, opts);
      window.uploads.push(JSON.parse(opts.body));
      return Response.json(
        { code: "accepted" },
        { status: window.uploads.length === 1 ? 503 : 200 },
      );
    };
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(ok) {
          window.locate = (latitude) =>
            ok({ coords: { latitude, longitude: 98.311075 } });
          return 1;
        },
        clearWatch() {},
        getCurrentPosition(ok, fail) {
          if (!window.accuracy) return fail({ code: 1 });
          ok({
            coords: {
              latitude: 8.006315,
              longitude: 98.311075,
              accuracy: window.accuracy,
            },
            timestamp: Date.now(),
          });
        },
      },
    });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  await p.goto(url);
  if (new URL(url).port !== "5173") await p.getByText("离线可用").waitFor();
  await p.evaluate(() => locate(8.006315));
  await p.locator(".gps-dot").waitFor();
  const blue = await p.locator(".gps-dot").boundingBox();
  const art = await p.locator(".leaflet-image-layer").boundingBox();
  // Independent landmark at 8.006315, 98.311075: central plaza.
  assert.ok(
    Math.abs(blue.x + blue.width / 2 - art.x - (art.width * 519) / 920) < 2,
  );
  assert.ok(
    Math.abs(blue.y + blue.height / 2 - art.y - (art.height * 458) / 700) < 2,
  );
  await p.evaluate(() => locate(0));
  assert.equal(await p.locator(".gps-dot").count(), 0);
  await p.click("#gps");
  assert.equal(await p.innerText("#gps"), "确认");
  assert.equal(
    await p.locator("#survey details").evaluate((d) => d.open),
    false,
  );
  await p.click("#survey summary");
  await p.getByText(/提交后无法撤回/).waitFor();
  await p.click("#cancel-survey");
  assert.equal(await p.locator(".crosshair").count(), 0);
  await p.evaluate(() => locate(8.006315));
  await p.click("#gps");
  await p.locator(".crosshair").waitFor();
  await p.screenshot({ path: ".local/" + engine + "-survey.png" });
  const box = await p.locator(".crosshair").boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 17, y - 10, { steps: 10 });
  await p.mouse.up();
  const result = await p.locator(".crosshair").boundingBox();
  const currentArt = await p.locator(".leaflet-image-layer").boundingBox();
  assert.ok(result.x - box.x > 12 && result.y - box.y < -6);
  await p.click("#gps");
  await p.getByText(/允许精确定位/).waitFor();
  await p.evaluate(() => (window.accuracy = 31));
  await p.click("#gps");
  await p.getByText(/定位不准/).waitFor();
  assert.equal(await p.evaluate(() => uploads.length), 0);
  await p.evaluate(() => (window.accuracy = 7));
  await p.click("#gps");
  await p.getByText(/未收到同步确认/).waitFor();
  await p.click("#gps");
  await p.locator("#synced").waitFor();
  const uploads = await p.evaluate(() => window.uploads);
  assert.equal(uploads.length, 2);
  assert.deepEqual(uploads[0], uploads[1]);
  const [, px, py] = uploads[0].point.split(":");
  assert.ok(
    Math.abs(px - ((result.x + 28 - currentArt.x) * 920) / currentArt.width) <
      4,
  );
  assert.ok(
    Math.abs(py - ((result.y + 28 - currentArt.y) * 700) / currentArt.height) <
      4,
  );
  assert.equal(await p.innerText("#gps"), "GPS 校准");
  assert.equal(uploads[0].model, "map1");
  async function checkDot(targetX, targetY) {
    await p.locator(".gps-dot").waitFor();
    const dot = await p.locator(".gps-dot").boundingBox();
    const image = await p.locator(".leaflet-image-layer").boundingBox();
    assert.ok(
      Math.abs(dot.x + 9 - image.x - (targetX * image.width) / 920) < 2,
    );
    assert.ok(
      Math.abs(dot.y + 9 - image.y - (targetY * image.height) / 700) < 2,
    );
  }
  await checkDot(+px, +py);
  assert.equal(
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem("edc-th-2026-dec-map1-samples")).length,
    ),
    1,
  );
  await p.evaluate(() => {
    window.shared = { dx: -30, dy: 10 };
    window.dispatchEvent(new Event("online"));
  });
  await p.waitForFunction(() =>
    localStorage.getItem("edc-th-2026-dec-map1-shared")?.includes("-30"),
  );
  await checkDot(+px, +py);
  if (new URL(url).port !== "5173") {
    await ctx.setOffline(true);
    await p.reload();
    await p.evaluate(() => locate(8.006315));
    await checkDot(+px, +py);
    await p.evaluate(() =>
      localStorage.removeItem("edc-th-2026-dec-map1-samples"),
    );
    await p.reload();
    await p.evaluate(() => locate(8.006315));
    await checkDot(489, 468);
    await p.click("#gps");
    await p.evaluate(() => (window.accuracy = 7));
    await p.click("#gps");
    await p.getByText(/本机已校准，联网后/).waitFor();
    assert.equal(await p.evaluate(() => uploads.length), 0);
    assert.equal(
      await p.evaluate(() =>
        JSON.parse(localStorage.getItem("edc-th-2026-dec-map1-code")),
      ),
      uploads[0].contributor,
    );
  }
  assert.deepEqual(errors, []);
  console.log(engine, "校准拖动、隐私折叠、取消、定位校验、同步重试通过");
} finally {
  await browser.close();
}
