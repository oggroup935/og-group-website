#!/usr/bin/env node
/**
 * encode-site: capture pictures -> the screen pictures of the main page and the sales rep page.
 *
 *   node tools/encode-site.mjs [--force] [--only slot,slot] [--map tools/site-map.json]
 *
 * Reads   tools/site-map.json   slot -> shot (<tour>/<id>), crop or box, output widths
 *         <capturesDir>/<tour>/<id>.png + <id>.json   the 4x master (preferred)
 *         <capturesDir>/<tour>/preview/<id>.jpg       1x draft with boxes drawn (stand-in until the master exists)
 * Writes  <outDir>/<slot>-<width>.avif and .webp      (AVIF 4:4:4 first, WebP as the fallback; a slot's "skipWebp": [width] leaves
 *                                                      that width AVIF only: the largest file of an enlarged view)
 *         <outDir>/index.json                          what every slot was made from, sizes in bytes, what still waits
 *
 * Run it again after new masters land: every picture is swapped, the pages do not change.
 * A file is re-encoded only when its source, crop, width or settings changed. Files of slots that left the map are removed.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
let sharp;
try { sharp = require("sharp"); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }
sharp.concurrency(2);                 // the machine is shared
sharp.cache(false);

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const arg = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const ONLY = arg("--only") ? new Set(arg("--only").split(",")) : null;
const MAP_FILE = path.resolve(arg("--map") || path.join(HERE, "site-map.json"));
const map = JSON.parse(fs.readFileSync(MAP_FILE, "utf8"));
const CAP = path.resolve(map.capturesDir);
const OUT = path.resolve(ROOT, map.outDir);
const SET = map.settings;
fs.mkdirSync(OUT, { recursive: true });
const sha = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);
const INDEX_FILE = path.join(OUT, "index.json");
const old = fs.existsSync(INDEX_FILE) ? JSON.parse(fs.readFileSync(INDEX_FILE, "utf8")) : { slots: {} };

/** master first, then the 1x preview; null when the shot does not exist at all */
function findShot(shot) {
  const [tour, id] = shot.split("/");
  const jf = path.join(CAP, tour, id + ".json");
  const png = path.join(CAP, tour, id + ".png");
  const jpg = path.join(CAP, tour, "preview", id + ".jpg");
  const meta = fs.existsSync(jf) ? JSON.parse(fs.readFileSync(jf, "utf8")) : null;
  if (fs.existsSync(png) && meta) return { shot, file: png, kind: "master", meta };
  if (fs.existsSync(jpg) && meta) return { shot, file: jpg, kind: "preview", meta };
  return null;
}

function cropOf(slot, def, src) {
  const W = src.meta.w, H = src.meta.h;
  let c = def.crop;
  if (!c && def.box) {
    const b = (src.meta.boxes || {})[def.box];
    if (!b) throw new Error(`slot ${slot}: box "${def.box}" is not in ${src.shot}.json`);
    const p = def.pad || 0;
    c = [b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p];
  }
  if (!c) c = [0, 0, W, H];
  let [x, y, w, h] = c;
  if (x < 0 || y < 0 || x + w > W + 0.01 || y + h > H + 0.01) throw new Error(`slot ${slot}: crop ${JSON.stringify(c)} leaves the picture ${src.shot} (${W} x ${H})`);
  if (def.ratio) {
    const [rw, rh] = def.ratio.split(":").map(Number);
    if (Math.abs(w / h - rw / rh) > 0.004 * (rw / rh)) throw new Error(`slot ${slot}: the page expects ${def.ratio} but ${src.shot} gives ${w} x ${h}. Set a crop of that shape in site-map.json.`);
  }
  return [x, y, w, h];
}

const rows = [], waiting = [], index = { made: new Date().toISOString(), settings: SET, slots: {} }, wanted = new Set(["index.json"]);
const cropCache = new Map();
let encoded = 0, kept = 0;

for (const [slot, def] of Object.entries(map.slots)) {
  if (ONLY && !ONLY.has(slot)) {                                   // untouched slots keep their files and their index entry
    if (old.slots[slot]) { index.slots[slot] = old.slots[slot]; for (const w of def.widths) { wanted.add(`${slot}-${w}.avif`); wanted.add(`${slot}-${w}.webp`); } }
    continue;
  }
  let src = findShot(def.shot), state;
  let useDef = def;
  if (!src && def.fallback) {
    src = findShot(def.fallback.shot);
    useDef = { ...def, ...def.fallback };
    if (src) { state = `STAND-IN ${def.fallback.shot} (waiting for shot ${def.shot})`; waiting.push(`${slot}: waiting for shot ${def.shot}; shows ${def.fallback.shot} (${src.kind})`); }
  }
  if (!src) throw new Error(`slot ${slot}: no picture for ${def.shot}${def.fallback ? " or " + def.fallback.shot : ""} under ${CAP}`);
  if (!state) {
    state = src.kind === "master" ? "master" : "PREVIEW 1x (waiting for master)";
    if (src.kind !== "master") waiting.push(`${slot}: waiting for master ${def.shot} (1x preview with boxes drawn is shown)`);
  }
  const crop = cropOf(slot, useDef, src);
  const st = fs.statSync(src.file);
  const m = await sharp(src.file).metadata();
  const dens = m.width / src.meta.w;                               // real pixels per CSS px of the picture
  const px = { left: Math.round(crop[0] * dens), top: Math.round(crop[1] * dens), width: Math.round(crop[2] * dens), height: Math.round(crop[3] * dens) };
  px.width = Math.min(px.width, m.width - px.left); px.height = Math.min(px.height, m.height - px.top);
  const srcKey = sha([src.file, st.mtimeMs, st.size, px]);
  const entry = { shot: src.shot, wanted: def.shot, state, crop, density: +dens.toFixed(3), cropPx: [px.width, px.height], files: {} };
  let buf = null;
  const cropped = async () => {
    if (buf) return buf;
    if (cropCache.has(srcKey)) return (buf = cropCache.get(srcKey));
    buf = await sharp(src.file).extract(px).png({ compressionLevel: 1 }).toBuffer();
    if (cropCache.size > 3) cropCache.delete(cropCache.keys().next().value);
    cropCache.set(srcKey, buf);
    return buf;
  };
  let upscaled = 0;
  for (const w of def.widths) {
    const h = Math.round((w * px.height) / px.width);
    if (w > px.width) upscaled++;
    entry.files[w] = { h };
    for (const fmt of ["avif", "webp"]) {
      if (fmt === "webp" && (def.skipWebp || []).includes(w)) continue;   // an enlarged view's largest file is AVIF only
      const name = `${slot}-${w}.${fmt}`, f = path.join(OUT, name);
      wanted.add(name);
      const key = sha([srcKey, w, SET[fmt], SET.kernel, SET.v]);
      const was = old.slots[slot]?.files?.[w];
      if (!FORCE && was && was[fmt + "Key"] === key && fs.existsSync(f)) { kept++; }
      else {
        let img = sharp(await cropped());
        if (w !== px.width) img = img.resize({ width: w, height: h, fit: "fill", kernel: SET.kernel });
        await (fmt === "avif" ? img.avif(SET.avif) : img.webp(SET.webp)).toFile(f);
        encoded++;
      }
      entry.files[w][fmt] = fs.statSync(f).size;
      entry.files[w][fmt + "Key"] = key;
    }
  }
  if (upscaled) entry.note = `${upscaled} of ${def.widths.length} widths are larger than the source crop (${px.width} px): enlarged, soft until the master lands`;
  index.slots[slot] = entry;
  const big = def.widths[def.widths.length - 1];
  rows.push([slot, src.shot, state, `${crop[2]}x${crop[3]}`, `${px.width}px`, `${big}w avif ${(entry.files[big].avif / 1024).toFixed(0)} KB${entry.files[big].webp ? ` / webp ${(entry.files[big].webp / 1024).toFixed(0)} KB` : ""}`]);
}

let dropped = 0;
for (const f of fs.readdirSync(OUT)) if (/\.(avif|webp)$/.test(f) && !wanted.has(f)) { fs.unlinkSync(path.join(OUT, f)); dropped++; }
index.waiting = waiting;
fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 1) + "\n");

/* The pictures are cached for 30 days (vercel.json), so the pages carry a version stamp on every screen picture.
   It changes only when a file changes: a visitor who came before sees the new pictures at once. */
const stamp = sha(fs.readdirSync(OUT).filter((f) => /\.(avif|webp)$/.test(f)).sort().map((f) => f + ":" + fs.statSync(path.join(OUT, f)).size));
const stamped = [];
for (const page of ["os/index.html", "os/reps.html", "os/investors.html"]) {
  const f = path.join(ROOT, page);
  if (!fs.existsSync(f)) continue;
  const html = fs.readFileSync(f, "utf8"), next = html.replace(/(img\/site\/screens\/[a-z0-9-]+\.(?:avif|webp))\?v=[a-z0-9]+/g, `$1?v=${stamp.slice(0, 8)}`);
  if (next !== html) { fs.writeFileSync(f, next); stamped.push(page); }
}

const pad = (s, n) => String(s).padEnd(n);
for (const r of rows) console.log(pad(r[0], 22), pad(r[1], 30), pad(r[2], 34), pad(r[3], 11), pad(r[4], 8), r[5]);
console.log(`\n${encoded} files encoded, ${kept} kept, ${dropped} removed -> ${path.relative(ROOT, OUT)}/`);
console.log(stamped.length ? `picture version ${stamp.slice(0, 8)} written into ${stamped.join(", ")}` : `picture version ${stamp.slice(0, 8)} (pages already carry it)`);
if (waiting.length) { console.log(`\nStill waiting (${waiting.length}):`); for (const w of waiting) console.log("  - " + w); }
