import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const files = readdirSync("dist", { recursive: true })
  .filter(
    (p) => p !== "sw.js" && p !== "_headers" && statSync("dist/" + p).isFile(),
  )
  .map((p) => ["/" + p, hash(readFileSync("dist/" + p))]);
const sw = readFileSync("scripts/worker.js", "utf8");
writeFileSync(
  "dist/sw.js",
  `const files=${JSON.stringify(files)},version="edc-phuket-${hash(JSON.stringify(files) + sw)}";\n` +
    sw,
);
