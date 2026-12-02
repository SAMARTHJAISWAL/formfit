// Assemble the static site in _site/: page, app modules, shared src/ modules, self-hosted pdf.js.
import { cp, mkdir, readFile, rm, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const out = new URL("_site/", root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const web = (await readdir(new URL("web/", root))).filter((f) => f !== "sw.js");
for (const f of web) await cp(new URL(`web/${f}`, root), new URL(f, out), { recursive: true });
const src = (await readdir(new URL("src/", root))).filter((f) => f.endsWith(".js"));
for (const f of src) await cp(new URL(`src/${f}`, root), new URL(f, out));

const pdfjs = new URL("node_modules/pdfjs-dist/", root);
await mkdir(new URL("vendor/", out));
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) await cp(new URL(`build/${f}`, pdfjs), new URL(`vendor/${f}`, out));
for (const d of ["wasm", "standard_fonts", "iccs"]) await cp(new URL(`${d}/`, pdfjs), new URL(`vendor/${d}/`, out), { recursive: true });
await cp(new URL("LICENSE", pdfjs), new URL("vendor/LICENSE-pdfjs.txt", out));

// Service worker: precache the page and its own modules (not pdf.js, fetched on first PDF use).
const precache = [
  "./",
  ...[...web, ...src].filter((f) => /\.(html|css|js|svg|webmanifest|png)$/.test(f) && f !== "vercel.json"),
  "fonts/anton.woff2",
  "fonts/charis-bold-italic.woff2",
  "fonts/courier-prime-bold.woff2",
];
const hash = createHash("sha256");
for (const f of precache.slice(1)) hash.update(await readFile(new URL(f, out)));
const sw = (await readFile(new URL("web/sw.js", root), "utf8"))
  .replaceAll("__VERSION__", hash.digest("hex").slice(0, 12))
  .replaceAll("__PRECACHE__", JSON.stringify(precache));
if (sw.includes("__")) throw new Error("sw.js still has a placeholder");
await writeFile(new URL("sw.js", out), sw);
console.log(`built _site/ (${precache.length} precached files)`);
