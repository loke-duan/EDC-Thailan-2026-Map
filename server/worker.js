import { communityOffset } from "../src/calibration.js";
import { pointIds, acceptable, isMapPoint } from "../src/quality.js";
const reply = (status, code) =>
  Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
const hex = /^[a-f0-9]{64}$/;
async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (url.pathname === "/api/calibration" && request.method === "GET") {
      if (!(await env.SURVEY_LIMIT.limit({ key: ip })).success)
        return reply(429, "retry");
      const { results } = await env.DB.prepare(
        "SELECT point,contributor,lat,lng,accuracy FROM (SELECT * FROM samples ORDER BY seq DESC LIMIT 2000) WHERE contributor LIKE 'map1:%' AND accuracy <= 15",
      ).all();
      return Response.json(
        { offset: communityOffset(results) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (url.pathname !== "/api/survey") return reply(404, "missing");
    if (request.method !== "POST") return reply(405, "method");
    if (request.headers.get("Origin") !== url.origin)
      return reply(403, "origin");
    if (request.headers.get("Content-Type") !== "application/json")
      return reply(415, "json");
    const length = Number(request.headers.get("Content-Length"));
    if (!length || length > 1024) return reply(413, "size");
    if (!(await env.SURVEY_LIMIT.limit({ key: ip })).success)
      return reply(429, "retry");
    let data;
    try {
      data = await request.json();
    } catch {
      return reply(400, "invalid");
    }
    if (typeof data?.token !== "string" || !hex.test(data.token))
      return reply(400, "invalid");
    const key = await digest(data.token);
    const { point, contributor, lat, lng, accuracy } = data;
    if (
      typeof contributor !== "string" ||
      !hex.test(contributor) ||
      (!pointIds.includes(point) && !isMapPoint(point)) ||
      !acceptable(lat, lng, accuracy)
    )
      return reply(422, "excluded");
    const vote =
      data.model === "map1" && isMapPoint(point)
        ? "map1:" + (await digest(contributor))
        : contributor;
    await env.DB.prepare(
      "INSERT OR IGNORE INTO samples(key_hash,point,contributor,lat,lng,accuracy) VALUES(?,?,?,?,?,?)",
    )
      .bind(key, point, vote, lat, lng, accuracy)
      .run();
    return reply(200, "accepted");
  },
};
