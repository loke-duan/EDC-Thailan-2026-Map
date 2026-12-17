import L from "leaflet";
import types from "./facilities.json";
import config from "./map.json";

export function installFacilities(map, dialog, icon, onChange) {
  const trigger = document.createElement("button");
  trigger.id = "facilities";
  trigger.setAttribute("aria-haspopup", "dialog");
  document.querySelector("#dates").append(trigger);
  const layer = L.layerGroup().addTo(map);
  const key = "edc-th-2026-dec-facilities";
  let enabled = new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(key) || "[]");
    enabled = new Set(types.filter((t) => ids.includes(t.id)).map((t) => t.id));
  } catch {
    /* Keep in-memory controls available in private browsing. */
  }
  const symbol = (t) =>
    `<span class="poi-icon ${t.id}" style="--poi:${t.color}">${t.symbol.startsWith("M") ? icon(t.symbol) : t.symbol}</span>`;
  function updateTrigger() {
    trigger.innerHTML =
      icon("M3 6H21M3 12H21M3 18H21M8 3V9M16 9V15M10 15V21") +
      "设施" +
      (enabled.size ? " " + enabled.size : "");
    trigger.classList.toggle("active", enabled.size > 0);
  }
  function draw() {
    layer.clearLayers();
    // Group around the first point, leaving isolated markers at their exact image coordinates.
    const groups = [];
    for (const type of types) {
      if (!enabled.has(type.id)) continue;
      for (const [x, y] of type.points) {
        const pos = L.latLng(config.height - y, x);
        const px = map.latLngToLayerPoint(pos);
        const near = groups.find((g) => g.px.distanceTo(px) < 32);
        if (near) near.items.push(type);
        else groups.push({ pos, px, items: [type] });
      }
    }
    for (const { pos, items } of groups) {
      const many = items.length > 1;
      const names = [...new Set(items.map((t) => t.name))].join("、");
      const el = document.createElement("button");
      el.className = "poi";
      el.dataset.count = items.length;
      el.setAttribute(
        "aria-label",
        many ? `${items.length} 处设施，放大查看${names}` : names,
      );
      el.innerHTML = many
        ? `<span class="poi-icon cluster">${items.length}</span>`
        : symbol(items[0]);
      if (many) {
        const colors = [...new Set(items.map((t) => t.color))];
        const stops = colors.map(
          (c, i) =>
            c +
            " " +
            (100 * i) / colors.length +
            "% " +
            (100 * (i + 1)) / colors.length +
            "%",
        );
        el.style.setProperty(
          "--ring",
          "conic-gradient(" + stops.join(",") + ")",
        );
      }
      const marker = L.marker(pos, {
        keyboard: false,
        zIndexOffset: 2000,
        icon: L.divIcon({
          className: "poi-marker",
          iconSize: [30, 30],
          html: el,
        }),
      }).addTo(layer);
      if (many && map.getZoom() < map.getMaxZoom()) {
        el.onclick = () =>
          map.setView(pos, Math.min(map.getZoom() + 1.5, map.getMaxZoom()));
      } else {
        marker.bindPopup(
          `<strong>${names}</strong><br>位置仅供参考，以现场标识为准。`,
          { offset: [0, -10] },
        );
      }
    }
  }
  map.on("zoomend", draw);
  updateTrigger();
  trigger.onclick = () => {
    const article = dialog.querySelector("article");
    article.innerHTML = `<h2 id="dialog-title">场内设施</h2><p>按转载图估读，以现场指示为准。数字表示相邻设施数量，色环对应类别。点按数字可放大。</p>
    <div class="filters">${types.map((t) => `<button data-type="${t.id}">${symbol(t)}${t.name}<small>${t.points.length}</small></button>`).join("")}</div>
    <div class="filter-actions"><button id="all">全选</button><button id="clear">清空</button><button id="done">查看地图</button></div>`;
    function refresh() {
      for (const b of article.querySelectorAll("[data-type]")) {
        b.setAttribute("aria-pressed", String(enabled.has(b.dataset.type)));
      }
    }
    function apply() {
      try {
        localStorage.setItem(key, JSON.stringify([...enabled]));
      } catch {}
      refresh();
      updateTrigger();
      map.closePopup();
      draw();
      onChange(enabled.size > 0);
    }
    for (const b of article.querySelectorAll("[data-type]"))
      b.onclick = () => {
        const id = b.dataset.type;
        if (enabled.has(id)) enabled.delete(id);
        else enabled.add(id);
        apply();
      };
    article.querySelector("#all").onclick = () => {
      enabled = new Set(types.map((t) => t.id));
      apply();
    };
    article.querySelector("#clear").onclick = () => {
      enabled.clear();
      apply();
    };
    article.querySelector("#done").onclick = () => dialog.close();
    refresh();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  return () => enabled.size > 0;
}
