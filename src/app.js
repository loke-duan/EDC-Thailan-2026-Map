import L from "leaflet";
import { installSurvey } from "./survey.js";
import { installFacilities } from "./facilities.js";
import "leaflet/dist/leaflet.css";
import "./style.css";
import data from "./schedule.json";
import config from "./map.json";
import { version } from "../package.json";
import {
  minute,
  stamp,
  clock,
  active,
  conflict,
  normalize,
  current,
} from "./time.js";
const $ = (s) => document.querySelector(s);
const icon = (path) =>
  `<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${path}"/></svg>`;
const heart = icon("M12 21 3 12C-3 5 7-1 12 6C17-1 27 5 21 12Z");
const mobile = matchMedia("(max-width:800px)");
function moveNav() {
  (mobile.matches ? document.body : $("header")).append($("nav"));
}
mobile.onchange = moveNav;
moveNav();
const navIcons = [
  icon("M2 5 9 2 15 5 22 2V19L15 22 9 19 2 22ZM9 2V19M15 5V22"),
  icon("M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7M9 10V21M15 10V21"),
  heart,
];
const symbols = [
  "M2 12Q12 -2 22 12Q12 26 2 12ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
  "M14 2 4 14H11L10 22 20 9H13Z",
  "M12 21Q0 18 2 8Q12 9 12 21Q24 18 22 8Q12 9 12 21M7 9L12 2 17 9",
  "M2 10V14M7 5V19M12 2V22M17 7V17M22 10V14",
  "M3 21 16 8M6 18Q0 5 21 3Q20 24 6 18",
  "M2 7H22V21H2ZM7 7V3H17V7M10 14A3 3 0 1 1 4 14A3 3 0 1 1 10 14M20 14A3 3 0 1 1 14 14A3 3 0 1 1 20 14",
];
const sets = normalize(data.sets);
const stages = config.stages.map(([name, color], i) => ({
  name,
  color,
  glyph: icon(symbols[i]),
  id: name.toLowerCase(),
}));
const days = [18, 19, 20].map((n) => {
  const rows = sets.filter((s) => s.festivalDay === n);
  return {
    n,
    rows,
    start: rows[0].start,
    end: Math.max(...rows.map((s) => s.end)),
  };
});
const safe = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const key = "edc-th-2026-dec";
let saved = new Set(),
  storageError = false;
try {
  saved = new Set(JSON.parse(localStorage.getItem(key) || "[]"));
} catch {
  storageError = true;
}
let { day, t, preview } = current(days, Date.now());
let followClock = true;
let view = 0,
  tripDay,
  selected,
  registration;
const slider = $("input[type=range]"),
  dialog = $("dialog"),
  table = $("#table");
$("nav").innerHTML = ["地图", "时间表", "我的行程"]
  .map((n, i) => `<button>${navIcons[i]}${n}</button>`)
  .join("");
$("#dates").innerHTML = days
  .map(
    (d, i) =>
      `<button data-day="${d.n}">12.${d.n} <span>周${"五六日"[i]}</span></button>`,
  )
  .join("");
const map = L.map("map", {
  crs: L.CRS.Simple,
  zoomSnap: 0,
  zoomDelta: 0.5,
  zoomControl: false,
  attributionControl: false,
  zoomAnimation: false,
  markerZoomAnimation: false,
});
const locationDot = L.marker([0, 0], {
  icon: L.divIcon({ className: "gps-dot", iconSize: [18, 18] }),
  title: "我的大致位置",
  interactive: false,
  keyboard: false,
  zIndexOffset: 2000,
});
let watchId;
function updateLocation() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = undefined;
  locationDot.remove();
  if (document.hidden || !navigator.geolocation || !window.isSecureContext)
    return;
  watchId = navigator.geolocation.watchPosition(
    ({ coords: { latitude, longitude } }) => {
      const { left, top, metersPerPixel } = config.mercator;
      const projected = L.CRS.EPSG3857.project(L.latLng(latitude, longitude));
      const x = (projected.x - left) / metersPerPixel;
      const y = (top - projected.y) / metersPerPixel;
      if (x >= 0 && x <= config.width && y >= 0 && y <= config.height)
        locationDot.setLatLng([config.height - y, x]).addTo(map);
      else locationDot.remove();
    },
    () => locationDot.remove(),
    { enableHighAccuracy: true },
  );
}
document.addEventListener("visibilitychange", updateLocation);
updateLocation();
const hasFacilities = installFacilities(map, dialog, icon, (active) => {
  hideCards = active;
  paintMap();
});
$("#dates").insertAdjacentHTML(
  "beforeend",
  '<button id="all-days" hidden>全部</button>',
);
let hideCards = hasFacilities();
let art,
  layout = config,
  base,
  markers = [];
function fit() {
  map.setMaxBounds(null);
  map.invalidateSize({ pan: false });
  const { x, y } = map.getSize();
  if (!x || !y) return;

  const { width: w, height: h, image } = layout;
  const bounds = [
    [0, 0],
    [h, w],
  ];
  art?.remove();
  art = L.imageOverlay(image, bounds).addTo(map);
  const padding = $("#survey").hidden ? (x / y < 1.35 ? 128 : 76) : 24;
  base = Math.log2(Math.min(x / w, Math.max(1, y - padding) / h));
  map
    .setMinZoom(base - 0.7)
    .setMaxZoom(base + 3.5)
    .setView([h / 2, w / 2], base, { animate: false });
  map.setMaxBounds([
    [-h * 0.5, -w * 0.5],
    [h * 1.5, w * 1.5],
  ]);
  markers.forEach((m) => m.remove());
  markers = layout.anchors.map(([u, v], i) => {
    const el = document.createElement("div");
    el.className = "point";
    el.style.setProperty("--accent", stages[i].color);
    el.onclick = () => openStage(stages[i]);
    return L.marker([(1 - v) * h, u * w], {
      keyboard: false,
      icon: L.divIcon({ html: el, className: "anchor", iconSize: [0, 0] }),
    }).addTo(map);
  });
  paintMap();
}
function paintMap() {
  const hidden = map.getZoom() < base - 0.15 || hideCards;
  $("#map").classList.toggle("points-only", hidden);
  $("#cards").setAttribute("aria-pressed", String(!hidden));
  const { x: width, y: height } = map.getSize();
  const narrow = width / height < 1.35;
  const compact = map.getZoom() < base - 0.15 || height < 340 || width < 345;
  $("#map").classList.toggle("compact", compact);
  // Callouts move independently. The round stage buttons stay at the image anchors.
  const positions = narrow
    ? [
        [0.22, 0.13],
        [compact ? 0.83 : 0.78, 0.545],
        [0.78, 0.13],
        [0.78, 0.83],
        [0.22, 0.52],
        [0.22, 0.815],
      ]
    : [
        [0.105, 0.37],
        [0.855, 0.43],
        [0.64, 0.11],
        [0.665, 0.89],
        [compact ? 0.31 : 0.4, 0.4],
        [0.37, 0.79],
      ];
  markers.forEach((m, i) => {
    const s = stages[i],
      rows = day.rows.filter((r) => r.stage === s.id),
      a = rows.find((r) => t < r.end);
    const live = a && active(a, t);
    const el = m.getElement().firstChild;
    const [u, v] = layout.anchors[i];
    const [cx, cy] = positions[i];
    const dx = (cx - 0.5) * width - (u - 0.5) * layout.width * 2 ** base;
    const dy = (cy - 0.5) * height - (v - 0.5) * layout.height * 2 ** base;
    const factor = Math.min(1, (narrow ? 225 : 170) / Math.hypot(dx, dy));
    const name = s.name + " " + (a?.artist ?? "已结束");
    if (!el.firstChild)
      el.innerHTML = `<span class="leader"></span><button class="badge" aria-label="打开 ${safe(s.name)}">${s.glyph}</button><button class="pin"><span class="label"><b>${s.name}</b><span></span><small></small></span></button>`;
    const pin = el.querySelector(".pin");
    pin.querySelector(".label span").textContent = a?.artist ?? "已结束";
    pin.querySelector("small").textContent = a
      ? live
        ? "至 " + clock(a.end)
        : clock(a.start) + " 开始"
      : "今日演出结束";
    pin.setAttribute("aria-label", name);
    pin.style.left = dx * factor + "px";
    pin.style.top = dy * factor + "px";
    const line = el.querySelector(".leader");
    line.style.width = Math.hypot(dx, dy) * factor + "px";
    line.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
  });
}
map.on("zoomend", () => {
  if (markers.length) paintMap();
});
new ResizeObserver(fit).observe($("#map"));
const controls = $("#tools").children;
controls[0].onclick = () => map.zoomIn(0.5);
controls[1].onclick = () => map.zoomOut(0.5);
controls[2].innerHTML = icon("M3 5H21V19H3ZM7 10H17M7 14H13");
controls[2].onclick = () => {
  hideCards = $("#cards").getAttribute("aria-pressed") === "true";
  if (!hideCards && map.getZoom() < base) map.setZoom(base);
  paintMap();
};
controls[3].innerHTML = icon(
  "M12 2V6M12 18V22M2 12H6M18 12H22M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12",
);
controls[3].onclick = () => {
  hideCards = hasFacilities();
  fit();
};
const favorites = () => sets.filter((r) => saved.has(r.id));
function row(a, trip = false) {
  const s = stages.find((s) => s.id === a.stage);
  const clash = saved.has(a.id) && conflict(a, favorites());
  return `<div class="row ${active(a, trip ? Date.now() : t) ? "playing" : ""}" style="--accent:${s.color}"><button data-go="${a.id}"><small>${trip ? stamp(a.start) : clock(a.start)} – ${clock(a.end)} ${trip ? s.name : ""}</small><strong>${safe(a.artist)}</strong>${clash ? "<em>时间冲突</em>" : ""}</button><button data-save="${a.id}" aria-label="收藏 ${safe(a.artist)} ${stamp(a.start)}" aria-pressed="${saved.has(a.id)}">${heart}</button></div>`;
}
function openStage(s, focus) {
  selected = s;
  const rows = day.rows.filter((a) => a.stage === s.id);
  const next = rows.find((a) => a.start > t);
  $("article").innerHTML =
    `<h2 id="dialog-title" style="color:${s.color}">${s.glyph} ${s.name}</h2><p>${preview ? "预览 " + stamp(t) : "12 月 " + day.n + " 日"} · ${next ? "下一场 " + clock(next.start) + " " + safe(next.artist) : "没有后续场次"}</p>${storageError ? "<p>存储不可用，收藏仅本次有效</p>" : ""}${rows.map((a) => row(a)).join("")}`;
  if (!dialog.open) dialog.showModal();
  if (focus)
    dialog.querySelector(".playing")?.scrollIntoView({ block: "center" });
}
$(".close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
dialog.onclose = () => (selected = null);
function itinerary() {
  const list = favorites().filter(
      (a) => !tripDay || a.festivalDay === tripDay.n,
    ),
    now = Date.now(),
    next = list.find((a) => a.start > now);
  const mins = next ? Math.ceil((next.start - now) / minute) : 0;
  const countdown =
    mins >= 60
      ? Math.floor(mins / 60) + " 小时 " + (mins % 60) + " 分钟"
      : mins + " 分钟";
  $("#trip").innerHTML =
    `<section><h2>我的行程 · ${list.length}</h2><p>${next ? `距下一场 ${safe(next.artist)} 还有 ${countdown}` : list.length ? "收藏的演出均已开场" : tripDay ? "这一天还没有收藏。" : "在舞台的演出列表中点爱心，就能加入行程。"}</p>${storageError ? "<p>存储不可用，收藏仅本次有效</p>" : ""}${list.length ? list.map((a) => row(a, true)).join("") : '<button id="browse">查看时间表</button>'}</section>`;
}
function grid() {
  const start = day.start,
    height = ((day.end - start) / minute) * 1.6;
  const pos = (time) => ((time - start) / minute) * 1.6;
  let ticks = "";
  for (let time = start; time <= day.end; time += 30 * minute)
    ticks += `<small style="top:${pos(time)}px">${clock(time)}</small>`;
  table.innerHTML = `<div class="grid" style="--height:${height}px"><div class="axis"><b>泰国</b><div>${ticks}</div></div>${stages
    .map(
      (s) =>
        `<div style="--accent:${s.color}"><b>${s.name}</b><div>${day.rows
          .filter((a) => a.stage === s.id)
          .map(
            (a) =>
              `<button data-go="${a.id}" style="top:${pos(a.start)}px;height:${pos(a.end) - pos(a.start)}px"><small>${clock(a.start)}–${clock(a.end)}</small>${saved.has(a.id) ? "♥ " : ""}${safe(a.artist)}</button>`,
          )
          .join("")}</div></div>`,
    )
    .join("")}<hr></div>`;
}
function render(rebuild = false) {
  const now = Date.now();
  $("nav")
    .querySelectorAll("button")
    .forEach((b, i) => b.setAttribute("aria-pressed", view === i));
  $("#map").inert = view !== 0;
  $("#facilities").hidden = view !== 0;
  $("#all-days").hidden = view !== 2;
  $("#all-days").setAttribute("aria-pressed", !tripDay);
  $("#dates")
    .querySelectorAll("button[data-day]")
    .forEach((b, i) =>
      b.setAttribute("aria-pressed", (view === 2 ? tripDay : day) === days[i]),
    );
  $("#time").textContent = stamp(t);
  $("#mode").textContent =
    (now < days[0].start
      ? "未开始 · "
      : now >= days.at(-1).end
        ? "已结束 · "
        : "") + (preview ? "预览" : "现在");
  slider.setAttribute("aria-valuetext", stamp(t) + " 泰国时间");
  $("#timeline").textContent =
    preview && $("#timeline").ariaExpanded !== "true"
      ? "预览 · " + stamp(t)
      : "时间轴";
  $("#timeline").setAttribute(
    "aria-label",
    "时间轴 " + $("#mode").textContent + " " + stamp(t),
  );
  slider.max = (day.end - day.start) / minute;
  slider.value = Math.floor((t - day.start) / minute);
  slider.style.setProperty("--p", (slider.value / slider.max) * 100 + "%");
  $("#scale").innerHTML = [
    day.start,
    ...[17, 19, 21, 23].map((h) =>
      Date.parse(`2026-12-${day.n}T${h}:00:00+07:00`),
    ),
    day.end,
  ]
    .map(
      (v) =>
        `<span style="left:${(100 * (v - day.start)) / (day.end - day.start)}%">${clock(v)}</span>`,
    )
    .join("");
  table.hidden = view !== 1;
  $("#trip").hidden = view !== 2;
  $("#tools").hidden = $("#timeline").hidden = view !== 0;
  $("#preview").hidden = view !== 0 || $("#timeline").ariaExpanded !== "true";
  if (!view && markers.length) paintMap();
  if (view === 1) {
    if (rebuild) grid();
    const y = ((t - day.start) / minute) * 1.6;
    $("hr").style.top = y + 44 + "px";
    if (rebuild) table.scrollTop = Math.max(0, y - 90);
  }
  const focused = document.activeElement;
  const nextId = focused
    .closest(".row")
    ?.nextElementSibling?.querySelector("[data-save]")?.dataset.save;
  if (view === 2) itinerary();
  if (dialog.open && selected) openStage(selected);
  if (!focused.isConnected && focused.matches(".row button")) {
    const attr = focused.hasAttribute("data-save") ? "data-save" : "data-go";
    const target = (dialog.open ? dialog : $("#trip")).querySelector(
      `[${attr}="${focused.getAttribute(attr)}"]`,
    );
    if (target) target.focus({ preventScroll: true });
    else
      (
        $(`#trip [data-save="${nextId}"]`) ||
        $("#trip .row:last-child [data-save], #browse")
      )?.focus();
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.closest("nav")) {
    view = [...$("nav").children].indexOf(b);
    render(true);
  }
  if (b.id === "browse" || (b.closest("#dates") && b.id !== "facilities")) {
    const d =
      b.id === "browse"
        ? tripDay
        : days.find((day) => day.n === Number(b.dataset.day));
    if (b.id === "browse") {
      view = 1;
      $("nav button:nth-child(2)").focus();
    }
    if (view === 2) {
      tripDay = d;
      $("#trip").scrollTop = 0;
    } else if (d) {
      t = Math.min(d.end, d.start + t - day.start);
      day = d;
      followClock = false;
      preview = true;
    }
    render(true);
  }
  if (b.dataset.save) {
    const id = b.dataset.save;
    saved.has(id) ? saved.delete(id) : saved.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...saved]));
    } catch {
      storageError = true;
    }
    render();
  }
  if (b.dataset.go) {
    const a = sets.find((r) => r.id === b.dataset.go);
    day = days.find((d) => d.n === a.festivalDay);
    t = a.start;
    followClock = false;
    preview = true;
    view = 0;
    hideCards = false;
    render();
    const i = stages.findIndex((s) => s.id === a.stage);
    map.setView(markers[i].getLatLng(), base + 0.55);
    markers[i]
      .getElement()
      .querySelector(".badge")
      .focus({ preventScroll: true });
    openStage(stages[i], true);
  }
});
slider.oninput = () => {
  followClock = false;
  preview = true;
  t = day.start + Number(slider.value) * minute;
  render();
};
function sync(force = false) {
  const old = day;
  if (force) followClock = true;
  if (followClock) ({ day, t, preview } = current(days, Date.now()));
  render(old !== day);
}
$("#timeline").onclick = () => {
  const expanded = $("#preview").hidden;
  $("#timeline").ariaExpanded = String(expanded);
  render();
};
$("#now").onclick = () => sync(true);
function tick() {
  sync();
  setTimeout(tick, minute - (Date.now() % minute) + 20);
}
tick();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    sync();
    registration?.update().catch(() => {});
  }
});
installSurvey(map, locationDot, () => {
  view = 0;
  $("#timeline").ariaExpanded = "false";
  render(true);
});
$("#info").onclick = () => {
  selected = null;
  $("article").innerHTML =
    `<h2 id="dialog-title">EDC Thailand 2026</h2><p>Rhythm Park · Phuket<br>泰国时间 UTC+7 · 非官方助手 v${version}</p><p>演出按计划推算，现场变动以主办方为准。舞台和设施位置依据 <a href="${config.source}" target="_blank" rel="noopener">12 月场转载图</a> 独立绘制，圆点标示舞台，引线仅连接演出卡片。未经主办方复核或实地测量，不能用于导航。道路与场地轮廓依卫星影像估绘，细线为支路，开放情况以现场为准。蓝点仅表示大致位置，不保存或上传实时定位。「GPS 校准」仅在确认时上传本次选点和定位。</p><p>排期核对于 ${data.checked.slice(0, 16).replace("T", " ")}<br>${data.sources.map((u, i) => `<a href="${u}" target="_blank" rel="noopener">${18 + i} 日官方排期</a>`).join("　")}</p><p>首次联网请等到「离线可用」。iPhone 可在 Safari 分享菜单中添加到主屏幕，随后从主屏幕联网打开一次。收藏仅保存在当前浏览器。</p><button id="refresh">检查应用与排期更新</button><p id="result" role="status"></p>`;
  dialog.showModal();
  $("#refresh").onclick = async () => {
    const output = $("#result");
    try {
      if (!registration || !navigator.onLine) throw Error();
      await registration.update();
      output.textContent = registration.installing
        ? "正在校验新版，成功后自动刷新"
        : "当前已是最新缓存版本";
    } catch {
      output.textContent = "暂时无法检查更新，请联网后重试";
    }
  };
};
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.oncontrollerchange = () => {
    if (controlled) {
      const survey = $("#survey");
      if (!survey.hidden)
        survey.addEventListener("close", () => location.reload(), {
          once: true,
        });
      else location.reload();
    }
    controlled = true;
  };
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then(async (r) => {
      registration = r;
      function watchInstall() {
        const worker = r.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state !== "redundant") return;
          if (!r.active) $("#ready").textContent = "离线未就绪";
          const result = $("#result");
          if (result)
            result.textContent = r.active
              ? "更新校验失败，已保留原版本"
              : "下载未完成，请联网重试";
        });
      }
      r.onupdatefound = watchInstall;
      watchInstall();
      await navigator.serviceWorker.ready;
      $("#ready").textContent = "离线可用";
      $("#ready").classList.add("ok");
    })
    .catch(() => ($("#ready").textContent = "离线未就绪"));
} else $("#ready").textContent = "在线模式";
