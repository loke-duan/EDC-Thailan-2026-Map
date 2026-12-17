import { deviceCode } from "./corrections.js";
import L from "leaflet";
import config from "./map.json";
import { acceptable } from "./quality.js";

const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export function installSurvey(map, locationDot, calibrate, showMap) {
  const button = document.querySelector("#gps");
  const panel = document.querySelector("#survey");
  const cancel = document.querySelector("#cancel-survey");
  const status = document.querySelector("#fix");
  const synced = document.querySelector("#synced");
  const hint = status.textContent;
  const { width, height } = config;
  const bounds = L.latLngBounds([0, 0], [height, width]);
  const marker = L.marker([0, 0], {
    draggable: true,
    autoPan: true,
    zIndexOffset: 5000,
    title: "实际位置，可拖动或用方向键微调",
    icon: L.divIcon({
      className: "crosshair",
      iconSize: [56, 56],
      html: `<svg viewBox="0 0 56 56" fill="none" stroke-linecap="round">
      <g id="reticle"><circle cx="28" cy="28" r="17"/><path d="M28 4V22M28 34V52M4 28H22M34 28H52M28 28h0"/></g>
      <use href="#reticle" stroke="#07190e" stroke-width="6"/>
      <use href="#reticle" stroke="currentColor" stroke-width="3"/></svg>`,
    }),
  });
  let pending, toastTimer, applied;
  function move(pos) {
    if (button.disabled || panel.hidden) return;
    marker.setLatLng([
      Math.max(0, Math.min(height, pos.lat)),
      Math.max(0, Math.min(width, pos.lng)),
    ]);
    pending = null;
    status.textContent = hint;
  }
  marker.on("dragend", () => move(marker.getLatLng()));
  map.on("click", (e) => move(e.latlng));
  function open() {
    showMap();
    synced.hidden = true;
    panel.querySelector("details").open = false;
    panel.hidden = false;
    status.textContent = hint;
    button.textContent = "确认";
    button.ariaExpanded = "true";
    marker
      .setLatLng(
        map.hasLayer(locationDot)
          ? locationDot.getLatLng()
          : bounds.getCenter(),
      )
      .addTo(map);
    marker.dragging.enable();
    marker.getElement().onkeydown = (e) => {
      const delta = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      }[e.key];
      if (!delta) return;
      e.stopPropagation();
      e.preventDefault();
      move(
        map.containerPointToLatLng(
          map.latLngToContainerPoint(marker.getLatLng()).add(delta),
        ),
      );
    };
  }
  function close() {
    marker.remove();
    pending = null;
    panel.hidden = true;
    button.textContent = "GPS 校准";
    button.ariaExpanded = "false";
    panel.dispatchEvent(new Event("close"));
  }
  cancel.onclick = close;
  document.querySelector("nav").addEventListener("click", () => {
    if (!panel.hidden && !button.disabled) close();
  });
  async function confirmPoint() {
    if (!navigator.geolocation || !window.isSecureContext) {
      status.textContent = "请在支持定位的 HTTPS 页面打开地图";
      return;
    }
    button.disabled = cancel.disabled = true;
    document.querySelector("nav").inert = true;
    marker.dragging.disable();
    try {
      if (!pending) {
        status.textContent = "正在定位，请保持静止…";
        const pos = marker.getLatLng();
        const { coords, timestamp } = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000,
          }),
        );
        const { latitude: lat, longitude: lng, accuracy } = coords;
        const age =
          Date.now() - (timestamp > 1e14 ? timestamp / 1000 : timestamp);
        if (
          !Number.isFinite(age) ||
          age < -1000 ||
          age > 15000 ||
          !(accuracy > 0 && accuracy <= 30)
        ) {
          status.textContent = "定位不准，请到开阔处再确认";
          return;
        }
        if (!acceptable(lat, lng, accuracy)) {
          status.textContent = "定位在场地范围外，请到场后再确认";
          return;
        }
        pending = {
          point: `map1:${Math.round(pos.lng)}:${Math.round(height - pos.lat)}`,
          lat,
          lng,
          accuracy,
          token: randomCode(),
          contributor: deviceCode(randomCode),
          model: "map1",
        };
        applied = calibrate(pending);
      }
      if (!navigator.onLine) {
        status.textContent = applied
          ? "本机已校准，联网后再确认上传"
          : "未应用此点，请检查位置后重试";
        return;
      }
      status.textContent = "正在同步…";
      const response = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || (await response.json()).code !== "accepted")
        throw Error();
      close();
      synced.textContent = applied
        ? "本机已校准，校准点已同步到云端"
        : "已同步，定位误差较大，未纠偏";
      synced.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (synced.hidden = true), 3000);
    } catch (error) {
      status.textContent = pending
        ? "未收到同步确认，请再试一次"
        : error.code === 1
          ? "请允许精确定位后再确认"
          : "未获取位置，请稍后再确认";
    } finally {
      button.disabled = cancel.disabled = false;
      document.querySelector("nav").inert = false;
      if (!panel.hidden) marker.dragging.enable();
    }
  }
  button.onclick = () => (panel.hidden ? open() : confirmPoint());
}
