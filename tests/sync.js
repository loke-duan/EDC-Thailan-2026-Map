import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
const web = process.env.ENGINE === "webkit";
const b = web
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch({ channel: "chrome" });
const url = process.env.TEST_URL || "http://127.0.0.1:8787/";
try {
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const requests = [],
    errors = [];
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  await ctx.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(cb, err, opts) {
          if (!opts.timeout) return 2;
          window.fix = (accuracy = 7) =>
            cb({
              coords: { latitude: 8.00632, longitude: 98.31107, accuracy },
              timestamp: Date.now(),
            });
          return 1;
        },
        clearWatch(id) {
          if (id === 2) return;
          window.fix = null;
        },
      },
    }),
  );
  let fail = true;
  // WebKit can bypass Playwright route interception when a service worker controls the page.
  await ctx.exposeFunction("mockUpload", (body) => {
    requests.push(body);
    if (fail) {
      fail = false;
      return 503;
    }
    return 200;
  });
  await ctx.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      if (url !== "/api/survey") return fetch(url, options);
      const status = await window.mockUpload(JSON.parse(options.body));
      return new Response(
        JSON.stringify({ code: status === 200 ? "accepted" : "retry" }),
        { status },
      );
    };
  });
  let p = await ctx.newPage();
  p.setDefaultTimeout(13000);
  // Seed the original v1 database before loading application JavaScript.
  await p.goto(new URL("/icon.svg", url).href);
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("edc-phuket-dec-2026-survey", 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore("points", { keyPath: "id" }).add({
            id: "old",
            point: { id: "center", name: "旧记录" },
            accuracyM: 6,
            latitude: 8.0063,
            longitude: 98.311,
            capturedAt: new Date().toISOString(),
            note: "保留在本机",
          });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
      }),
  );
  await p.goto(url);
  await p.getByText("离线可用").waitFor();
  await p.click("#gps");
  await p.locator("#contribute:enabled").waitFor();
  assert.equal(await p.innerText("#contribute"), "开启校准");
  assert.equal(await p.innerText("#sync-status"), "");
  await p.click("#contribute");
  await p.click('#join [value="local"]');
  await p.locator("#records").getByText(/旧记录/).waitFor();
  const save = async (accuracy = 7) => {
    await p.click("#start");
    await p.evaluate((a) => window.fix(a), accuracy);
    await p.fill("#note", "私人备注");
    await p.click("#save");
  };
  await ctx.setOffline(true);
  await save();
  await p.locator("#join[open]").waitFor();
  assert.equal(requests.length, 0);
  await p.click('#join [value="join"]');
  await p.waitForFunction(() =>
    document.querySelector("#sync-status").innerText.includes("待上传 1"),
  );
  await save(50);
  await p.getByText(/场外或精度超过/).waitFor();
  await p.close();
  p = await ctx.newPage();
  p.setDefaultTimeout(16000);
  await p.goto(url);
  await p.click("#gps");
  await p.waitForFunction(() =>
    document.querySelector("#sync-status").innerText.includes("待上传 1"),
  );
  await p.screenshot({
    path: ".local/sync-" + (web ? "webkit" : "chrome") + ".png",
  });
  await ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForFunction(() =>
    document.querySelector("#sync-status").innerText.includes("已同步 1"),
  );
  assert.ok(requests.length >= 2);
  assert.ok(requests.every((r) => r.point === "gate"));
  assert.deepEqual(requests[0], requests[1]);
  assert.deepEqual(Object.keys(requests[0]).sort(), [
    "accuracy",
    "contributor",
    "lat",
    "lng",
    "point",
    "token",
  ]);
  await ctx.setOffline(true);
  await save();
  await p.waitForFunction(() =>
    document.querySelector("#sync-status").innerText.includes("待上传 1"),
  );
  await p.click("#start");
  p.once("dialog", (d) => d.accept());
  await p.click("#contribute");
  await p.waitForFunction(
    () =>
      !window.fix &&
      document.querySelector("#contribute").getAttribute("aria-pressed") ===
        "false",
  );
  const before = requests.length;
  await ctx.setOffline(false);
  await p.reload();
  await p.click("#gps");
  await p.locator('#contribute[aria-pressed="false"]').waitFor();
  await p.click("#contribute");
  await p.click('#join [value="join"]');
  await p.waitForTimeout(300);
  assert.equal(requests.length, before);
  await save();
  await p.waitForFunction(() =>
    document.querySelector("#sync-status").innerText.includes("已同步 2"),
  );
  assert.equal(requests.at(-1).contributor, requests[0].contributor);
  assert.notEqual(requests.at(-1).token, requests[0].token);
  assert.deepEqual(errors, []);
  console.log(
    web ? "WebKit" : "Chrome",
    "开启校准、确认、断网重开、失败重试、取消队列、备注排除、低精度过滤通过",
  );
} finally {
  await b.close();
}
