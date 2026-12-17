import {
  readSurvey,
  insertRecord,
  deleteRecord,
  setSharing,
  installSync,
} from "./sync.js";
import map from "./map.json";
import { version } from "../package.json";
import { stamp } from "./time.js";

const panel = document.querySelector("#survey");
const $ = (selector) => panel.querySelector(selector);
const target = $("#target"),
  note = $("#note"),
  start = $("#start"),
  save = $("#save"),
  status = $("#fix");
const stages = map.stages.map(([name], i) => ({
  id: name.toLowerCase(),
  name,
  x: Math.round(map.anchors[i][0] * map.width),
  y: Math.round(map.anchors[i][1] * map.height),
  hint: "选安全可达的舞台正前方，备注与护栏的距离。",
}));
const landmarks = [
  ["gate", "主入口", 1110, 835, "入口通道靠接驳区一端，注明实际闸口。"],
  ["center", "中央道路交汇处", 803, 706, "Rainbow Road 与入口通道交汇处。"],
  ["rainbow", "Rainbow Road 西端", 354, 510, "图中 Rainbow Road 左上端。"],
  ["daisy", "Daisy Lane 西端", 406, 705, "靠 kineticFIELD 一侧的路口。"],
  ["bend", "Daisy Lane 转弯处", 711, 852, "Daisy Lane 转向中央路口的折点。"],
  [
    "power",
    "Power Path 东北端",
    1130,
    462,
    "靠 circuitGROUNDS 一侧的道路端点。",
  ],
  ["north", "中央支路北端", 829, 370, "中央路口通往 neonGARDEN 的支路尽头。"],
].map(([id, name, x, y, hint]) => ({ id, name, x, y, hint }));
const points = [...stages, ...landmarks];
for (const [name, items] of [
  ["地标", landmarks],
  ["舞台", stages],
]) {
  const group = document.createElement("optgroup");
  group.label = name;
  for (const point of items) group.append(new Option(point.name, point.id));
  target.append(group);
}
const chosen = () => points.find((p) => p.id === target.value);
let session,
  best,
  samples = 0,
  records = [],
  memoryOnly = false;
const pending = new Set();

const toggle = $("#contribute");
let enabled = null;
const sync = installSync((snapshot) => {
  if (!memoryOnly && panel.open) refresh(snapshot);
});
function refresh({ rows, enabled: active }) {
  enabled = active;
  records = rows;
  toggle.disabled = false;
  toggle.setAttribute("aria-pressed", String(enabled !== false));
  toggle.textContent = enabled !== false ? "多人共采 · 开" : "多人共采 · 关";
  const count = (state) => rows.filter((r) => r.cloud?.state === state).length;
  const waiting = count("queued");
  const labels = [];

  if (waiting) labels.push("待上传 " + waiting);
  if (enabled) labels.push("已同步 " + count("sent"));
  $("#sync-status").textContent =
    labels.join(" · ") || (enabled === null ? "首次保存时确认" : "仅本机");
  showRecords();
}
function askToJoin() {
  const join = document.querySelector("#join");
  join.returnValue = "local";
  return new Promise((resolve) => {
    join.onclose = () => resolve(join.returnValue === "join");
    join.showModal();
  });
}
toggle.onclick = async () => {
  const next = enabled === false;
  if (next && !(await askToJoin())) return;
  if (
    !next &&
    enabled &&
    !confirm(
      "关闭共采将停止本轮定位并取消未发送的上传，已提交数据不撤回。确定关闭？",
    )
  )
    return;
  if (!next && session) finish();
  toggle.disabled = true;
  try {
    refresh(await setSharing(next));
    sync();
  } catch {
    toggle.disabled = false;
    status.textContent = "设置未保存，请重试。";
  }
};
function stop() {
  if (session) {
    clearTimeout(session.timer);
    if (session.watch != null) navigator.geolocation.clearWatch(session.watch);
    session = null;
  }
  target.disabled = false;
  start.textContent = best ? "重新采集" : "开始采集";
  save.disabled = !best;
}
function reset() {
  best = null;
  samples = 0;
  stop();
  note.value = "";
  const point = chosen();
  const dot = $(".survey-preview i");
  dot.style.left = (point.x / map.width) * 100 + "%";
  dot.style.top = (point.y / map.height) * 100 + "%";
  $("#hint").textContent = "圆点为参考位置。" + point.hint;
  status.textContent =
    "原地静止，最多采集 30 秒。优先保存精度在 10 米以内的读数。";
}
function describe() {
  const { latitude, longitude, accuracyM } = best;
  status.textContent =
    `${session ? "采集中" : "待保存"} · ${samples} 次读数 · 最佳 ±${accuracyM.toFixed(1)} 米\n${latitude.toFixed(6)}, ${longitude.toFixed(6)}` +
    (accuracyM > 15 ? "\n误差较大，建议移到开阔处重试。" : "");
}
function finish() {
  stop();
  if (best) describe();
  else status.textContent = "未取得有效位置。请在开阔处检查定位设置后重试。";
}
start.onclick = () => {
  if (session) {
    finish();
    return;
  }
  if (!window.isSecureContext || !navigator.geolocation) {
    status.textContent = "无法定位，请通过 HTTPS 在支持定位的浏览器中打开。";
    return;
  }
  const run = { since: Date.now() };
  session = run;
  best = null;
  samples = 0;
  target.disabled = save.disabled = true;
  start.textContent = "停止采集";
  status.textContent = "正在等待位置，请允许精确定位并保持静止…";
  run.timer = setTimeout(finish, 30000);
  try {
    run.watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        if (session !== run || !panel.open) return;
        // Playwright WebKit can supply epoch microseconds. Still check freshness after conversion.
        if (timestamp > 1e14) timestamp /= 1000;
        const { latitude, longitude, accuracy: accuracyM } = coords;
        if (
          ![latitude, longitude, accuracyM, timestamp].every(Number.isFinite) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180 ||
          accuracyM <= 0 ||
          timestamp < run.since - 1000 ||
          timestamp > Date.now() + 1000
        )
          return;
        samples++;
        if (!best || accuracyM < best.accuracyM)
          best = {
            latitude,
            longitude,
            accuracyM,
            capturedAt: new Date(timestamp).toISOString(),
          };
        save.disabled = false;
        describe();
      },
      (error) => {
        if (session !== run) return;
        if (error.code === 1) {
          stop();
          status.textContent =
            "定位权限被拒绝，请在系统和浏览器设置中允许精确定位后重试。";
        } else if (!best)
          status.textContent = "暂时无法定位，仍在等待。请保持静止或稍后重试。";
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
  } catch {
    stop();
    status.textContent = "定位服务不可用，请检查浏览器设置。";
  }
};
target.onchange = reset;
panel.querySelector(".close").onclick = () => panel.close();
panel.onclick = (e) => {
  if (e.target === panel) panel.close();
};
panel.onclose = () => {
  reset();
  $("#records").replaceChildren();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && session) finish();
});
window.addEventListener("pagehide", () => {
  if (session) finish();
});

function exportFile() {
  const payload = {
    schema: 1,
    festival: "edc-thailand-2026-12",
    appVersion: version,
    crs: "WGS84",
    exportedAt: new Date().toISOString(),
    records: records.map(({ cloud, ...local }) => local),
  };
  return new File(
    [JSON.stringify(payload, null, 2)],
    "edc-gps-" + Date.now() + ".json",
    { type: "application/json" },
  );
}
$("#download").onclick = () => {
  const file = exportFile(),
    link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  panel.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
$("#share").onclick = async () => {
  try {
    await navigator.share({ files: [exportFile()] });
  } catch (e) {
    if (e.name !== "AbortError")
      status.textContent = "无法分享，请改用「导出 JSON」。";
  }
};
function showRecords() {
  if (memoryOnly) toggle.disabled = true;
  $("#count").textContent =
    (memoryOnly ? "请立即导出" : "本机记录") + " · " + records.length;
  $("#download").disabled = !records.length;
  $("#share").hidden =
    !records.length || !navigator.canShare?.({ files: [exportFile()] });
  const list = $("#records");
  list.replaceChildren();
  for (const r of records
    .slice()
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))) {
    const row = document.createElement("div"),
      text = document.createElement("div"),
      remove = document.createElement("button");
    text.textContent =
      (pending.has(r.id) ? "未写入 · " : "") +
      ({
        sent: "已同步 · ",
        queued: "待上传 · ",
        excluded: "仅本机（场外或精度超过 30 米） · ",
      }[r.cloud?.state] || "") +
      r.point.name +
      " · ±" +
      r.accuracyM.toFixed(1) +
      " 米\n" +
      stamp(Date.parse(r.capturedAt)) +
      " 泰国时间" +
      (r.note ? "\n" + r.note : "");
    remove.textContent = "删除";
    remove.onclick = async () => {
      if (
        !confirm("仅删除本机记录，取消待上传项。已提交数据不撤回。确定删除？")
      )
        return;
      try {
        if (!pending.has(r.id)) {
          const snapshot = await deleteRecord(r.id);
          if (!memoryOnly) refresh(snapshot);
          sync();
        }
        pending.delete(r.id);
        records = records.filter((t) => t.id !== r.id);
        showRecords();
      } catch {
        status.textContent = "删除失败，记录仍保留。";
      }
    };
    row.append(text, remove);
    list.append(row);
  }
}
save.onclick = async () => {
  if (!best) return;
  stop();
  const { id, name, x, y } = chosen();
  const record = {
    id: crypto.randomUUID(),
    point: { id, name, x, y, width: map.width, height: map.height },
    ...best,
    samples,
    note: note.value.trim(),
  };
  best = null;
  save.disabled = start.disabled = target.disabled = true;
  try {
    if (memoryOnly) throw Error();
    if (enabled === null) refresh(await setSharing(await askToJoin()));
    refresh(await insertRecord(record, enabled));
    sync();
    status.textContent = name + " 已保存到本机。可重复采集或选择下一处。";
  } catch {
    memoryOnly = true;
    pending.add(record.id);
    records.push(record);
    status.textContent =
      "无法写入本机，仅临时保留！请立即导出，刷新或退出后将丢失。";
  }
  start.disabled = target.disabled = false;
  note.value = "";
  start.textContent = "再次采集";
  showRecords();
};
export async function openSurvey(id) {
  if (id) target.value = id;
  reset();
  panel.showModal();
  panel.scrollTop = 0;
  if (!memoryOnly) {
    try {
      refresh(await readSurvey());
      sync();
    } catch {
      memoryOnly = true;
    }
  }
  if (memoryOnly)
    status.textContent = "本机存储不可用，记录仅临时保留，请及时导出。";
  showRecords();
}
