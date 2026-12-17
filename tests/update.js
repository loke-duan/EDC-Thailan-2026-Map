import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
let broken = false;
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = path === "/" ? "/index.html" : path;
  try {
    let bytes = readFileSync("dist" + file);
    if (broken && file === "/sw.js")
      bytes = bytes.toString().replace("edc-phuket-", "edc-phuket-broken-");
    if (broken && file === "/venue.svg") bytes = "corrupt";
    const mime = {
      js: "text/javascript",
      html: "text/html",
      css: "text/css",
      svg: "image/svg+xml",
      png: "image/png",
    };
    res.setHeader("Content-Type", mime[file.split(".").pop()] || "text/plain");
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(8000);
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.getByText("离线可用").waitFor();
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await p.locator(".pin").first().click();
  await p.locator("[data-save]").first().click();
  await p.locator("dialog[open] .close").click();
  broken = true;
  await p.locator("#info").click();
  await p.locator("#refresh").click();
  await p.getByText(/已保留原版本/).waitFor();
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForFunction(
    () => document.querySelector(".leaflet-image-layer")?.naturalWidth > 0,
  );
  await p.locator("nav button").last().click();
  assert.match(await p.locator("#trip h2").innerText(), /1$/);
  console.log("损坏的地图更新未激活，断网后原地图和收藏仍可用");
} finally {
  server.close();
  await browser.close();
}
