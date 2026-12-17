import { chromium, webkit } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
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
    window.calls = 0;
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(ok, err, opts) {
          if (!opts.timeout) {
            window.locate = (latitude) =>
              ok({ coords: { latitude, longitude: 98.311075 } });
            return 1;
          }
          window.calls++;
          window.report = (accuracy, age = 0) =>
            ok({
              coords: { latitude: 8.006315, longitude: 98.311075, accuracy },
              timestamp: (Date.now() - age) * (accuracy === 7 ? 1000 : 1),
            });
          window.deny = () => err({ code: 1 });
          window.running = true;
          window.options = opts;
          return 0;
        },
        clearWatch() {
          window.running = false;
        },
      },
    });
  });
  let p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  await p.goto(url);
  if (!url.includes("5173")) await p.getByText("离线可用").waitFor();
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
  await p.locator(".pin").first().click();
  await p.click(".stage-survey");
  assert.equal(await p.inputValue("#target"), "kineticfield");
  assert.equal(await p.evaluate(() => window.calls), 0);
  if (!url.includes("5173")) await ctx.setOffline(true);
  await p.click("#start");
  await p.evaluate(() => window.deny());
  await p.getByText(/权限被拒绝/).waitFor();
  assert.ok(await p.isDisabled("#save"));
  await p.click("#start");
  assert.equal(await p.evaluate(() => window.options.enableHighAccuracy), true);
  await p.evaluate(() => {
    report(1, 100000);
    report(-1);
  });
  assert.ok(await p.isDisabled("#save"));
  await p.evaluate(() => {
    report(22);
    report(6);
    report(9);
  });
  assert.ok(await p.isDisabled("#target"));
  await p.fill("#note", "正前方 5 米");
  await p.click("#save");
  await p.click('#join [value="local"]');
  await p.getByText("本机记录 · 1").waitFor();
  assert.equal(await p.evaluate(() => window.running), false);
  await p.selectOption("#target", "center");
  await p.click("#start");
  await p.evaluate(() => report(7));
  await p.click("#start");
  await p.screenshot({ path: ".local/" + engine + "-survey.png" });
  await p.click("#save");
  await p.getByText("本机记录 · 2").waitFor();
  await p.click("#start");
  await p.click("#survey .close");
  await p.waitForFunction(() => !window.running);
  if (!url.includes("5173")) await ctx.setOffline(true);
  await p.close();
  p = await ctx.newPage();
  p.setDefaultTimeout(9000);
  await p.goto(url);
  await p.click("#gps");
  await p.getByText("本机记录 · 2").waitFor();
  assert.equal(await p.evaluate(() => window.calls), 0);
  const download = p.waitForEvent("download");
  await p.click("#download");
  const file = await download;
  const data = JSON.parse(readFileSync(await file.path(), "utf8"));
  assert.equal(data.records.length, 2);
  const stage = data.records.find((r) => r.point.id === "kineticfield");
  assert.equal(stage.samples, 3);
  assert.equal(stage.accuracyM, 6);
  assert.equal(stage.note, "正前方 5 米");
  assert.equal(stage.point.x, 118);
  assert.equal(stage.latitude, 8.006315);
  assert.equal(stage.longitude, 98.311075);
  assert.ok(Date.parse(stage.capturedAt));
  assert.ok(
    data.records.some((r) => r.point.id === "center" && r.accuracyM === 7),
  );
  p.once("dialog", (d) => d.accept());
  await p.locator("#records button").first().click();
  await p.getByText("本机记录 · 1").waitFor();
  await p.reload();
  await p.click("#gps");
  await p.getByText("本机记录 · 1").waitFor();
  await p.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw Error("unavailable");
      },
    }),
  );
  await p.reload();
  await p.click("#gps");
  await p.getByText(/本机存储不可用/).waitFor();
  await p.click("#start");
  await p.evaluate(() => report(12));
  await p.click("#save");
  await p.getByText(/无法写入本机/).waitFor();
  assert.ok(await p.isEnabled("#download"));
  assert.deepEqual(errors, []);
  console.log(
    engine,
    "通过：授权拒绝、精度筛选、停止、舞台和地标、保存重开、JSON 下载校验、删除",
  );
} finally {
  await browser.close();
}
