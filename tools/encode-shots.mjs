#!/usr/bin/env node
/**
 * encode-shots: capture masters (PNG + .json) -> web pictures for one tour.
 *
 *   node tools/encode-shots.mjs <tour> [--force] [--captures /abs/dir]
 *
 * Reads   tools/manifests/<tour>.json            (which pictures and which push-ins the tour needs)
 *         <captures>/<shot>.png + <shot>.json    (default /home/user/demo-env/capture/out/<manifest.captures || tour>/)
 * Writes  os/shots/<tour>/<shot>-<width>.avif|.webp                      base picture, several widths
 *         os/shots/<tour>/<shot>--<scene>-<beat><d|p>-<width>.avif|.webp detail crops (one per push-in, desktop and phone)
 *         tools/manifests/<tour>.shots.json                              index the page builder reads (commit it)
 *
 * Quality choices (see tools/README.md, "Picture quality"): AVIF 4:4:4, WebP near-lossless as the fallback.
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
const Cam = require(path.join(ROOT, "os/assets/js/tour.js"));

/* ── settings: change here, then run with --force ───────────────────────────── */
export const SETTINGS = {
  avif: { quality: 84, effort: 5, chromaSubsampling: "4:4:4" },   // base pictures and detail crops
  webp: { quality: 92, smartSubsample: true, effort: 5 },         // fallback for browsers without AVIF (see README: why not near-lossless)
  kernel: "lanczos3",
  densities: [1, 1.25, 1.5, 1.75, 2],        // base widths = layout width x these (1280 -> 1280 ... 2560)
  phoneDensities: [1, 1.5, 2, 3],            // for pictures narrower than 600 layout px
  detailRefPx: 2560,                         // device pixels across the camera rectangle on the largest stage (1280 CSS px) at 2x
  phoneDetailRefPx: 1280,                    // the same for a phone (about 406 CSS px at 3x)
  margin: 2,                                 // layout px added around every detail crop
  v: 3,
};
const ENV = Cam.REF_ENVS;                    // reference stages the crops are cut for (same numbers the player uses)

const args = process.argv.slice(2);
const tour = args.find((a) => !a.startsWith("--"));
const FORCE = args.includes("--force");
const capArg = args.includes("--captures") ? args[args.indexOf("--captures") + 1] : null;
if (!tour) { console.error("usage: node tools/encode-shots.mjs <tour> [--force] [--captures dir]"); process.exit(2); }

const manifest = JSON.parse(fs.readFileSync(path.join(HERE, "manifests", tour + ".json"), "utf8"));
const CAPTURES = path.resolve(capArg || path.join("/home/user/demo-env/capture/out", manifest.captures || tour));
const OUT = path.join(ROOT, "os/shots", tour);
fs.mkdirSync(OUT, { recursive: true });
const sha = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 10);
const { avif: _a, webp: _w, ...common } = SETTINGS;
const hashes = { avif: sha([common, SETTINGS.avif]), webp: sha([common, SETTINGS.webp]) };   // a format is re-encoded only when its own settings change
const indexPath = path.join(HERE, "manifests", tour + ".shots.json");
const prev = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, "utf8")) : null;
const reuse = (fmt) => !FORCE && prev && prev.hashes && prev.hashes[fmt] === hashes[fmt];

/* ── pictures ────────────────────────────────────────────────────────────────── */
const shotCache = new Map();
async function loadShot(id) {
  if (shotCache.has(id)) return shotCache.get(id);
  const over = (manifest.shots && manifest.shots[id]) || {};
  const file = over.file ? path.resolve(HERE, over.file) : path.join(CAPTURES, id + ".png");
  if (!fs.existsSync(file)) throw new Error(`picture not found for shot "${id}": ${file}`);
  const jsonFile = file.replace(/\.png$/i, ".json");
  const j = !over.file && fs.existsSync(jsonFile) ? JSON.parse(fs.readFileSync(jsonFile, "utf8")) : {};
  const meta = await sharp(file).metadata();
  const dpr = over.dpr || j.dpr || 1;
  const s = {
    id, file, dpr, pxW: meta.width, pxH: meta.height,
    w: Math.round(meta.width / dpr), h: Math.round(meta.height / dpr),
    boxes: { ...(j.boxes || {}), ...(over.boxes || {}) },
    mtime: fs.statSync(file).mtimeMs, meta: j.meta || null, missingBoxes: j.missingBoxes || [],
  };
  if (j.w && (j.w !== s.w || j.h !== s.h)) throw new Error(`${id}: .json says ${j.w}x${j.h} but the PNG is ${s.w}x${s.h} at ${dpr}x`);
  shotCache.set(id, s);
  return s;
}

let made = 0, kept = 0, bytes = 0;
async function emit(name, mtime, make) {
  const out = {};
  for (const fmt of ["avif", "webp"]) {
    const f = path.join(OUT, `${name}.${fmt}`);
    if (reuse(fmt) && fs.existsSync(f) && fs.statSync(f).mtimeMs > mtime) { kept++; }
    else {
      const img = make();
      await (fmt === "avif" ? img.avif(SETTINGS.avif) : img.webp(SETTINGS.webp)).toFile(f);
      made++;
    }
    out[fmt] = fs.statSync(f).size; bytes += out[fmt];
  }
  return out;
}

function baseWidths(s) {
  const dens = s.w < 600 ? SETTINGS.phoneDensities : SETTINGS.densities;
  const ws = [...new Set(dens.map((d) => Math.round(s.w * d)).filter((w) => w <= s.pxW))];
  return ws.length ? ws : [s.pxW];
}

function boxOf(s, name, where) {
  if (name == null) return null;
  if (typeof name === "object") return name;
  const b = s.boxes[name];
  if (!b) throw new Error(`${where}: box "${name}" is not in shot "${s.id}" (has: ${Object.keys(s.boxes).join(", ") || "none"})`);
  return b;
}

/** where a dense (6x) picture sits inside its base picture: start from a hint, confirm by comparing pixels */
async function locateDense(base, dense, hint) {
  const k = 2; // compare at 2 px per layout px
  const dbuf = await sharp(dense.file).resize({ width: dense.w * k, height: dense.h * k, fit: "fill", kernel: "lanczos3" }).greyscale().raw().toBuffer();
  let best = null;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = hint.x + dx, y = hint.y + dy;
    if (x < 0 || y < 0 || x + dense.w > base.w || y + dense.h > base.h) continue;
    const bbuf = await sharp(base.file).extract({ left: x * base.dpr, top: y * base.dpr, width: dense.w * base.dpr, height: dense.h * base.dpr })
      .resize({ width: dense.w * k, height: dense.h * k, fit: "fill", kernel: "lanczos3" }).greyscale().raw().toBuffer();
    let sum = 0; for (let i = 0; i < dbuf.length; i += 3) sum += Math.abs(dbuf[i] - bbuf[i]);
    const err = sum / (dbuf.length / 3);
    if (!best || err < best.err) best = { x, y, err };
  }
  if (!best || best.err > 6) throw new Error(`dense shot "${dense.id}" does not match "${base.id}" near ${hint.x},${hint.y} (best mean difference ${best ? best.err.toFixed(1) : "n/a"} of 255)`);
  return best;
}

const index = { tour, hashes, settings: SETTINGS, captures: CAPTURES, shots: {}, details: {} };
const log = [];

async function addShot(id) {
  const s = await loadShot(id);
  if (index.shots[id]) return s;
  const widths = baseWidths(s), sizes = {};
  for (const w of widths) {
    sizes[w] = await emit(`${id}-${w}`, s.mtime, () => (w === s.pxW ? sharp(s.file) : sharp(s.file).resize({ width: w, kernel: SETTINGS.kernel })));
  }
  index.shots[id] = { w: s.w, h: s.h, dpr: s.dpr, widths, sizes, boxes: s.boxes };
  log.push(`base   ${id}  ${s.w}x${s.h}@${s.dpr}  widths ${widths.join(",")}`);
  return s;
}

async function addDetail(key, s, target, envs, refPx, dense) {
  // union of the camera rectangles of all reference stages, plus a margin, on whole layout pixels
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, camW = 1e9;
  const dpr = dense ? dense.shot.dpr : s.dpr;
  for (const env of envs) {
    const r = Cam.rect({ w: s.w, h: s.h, dpr }, target, env);
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
    camW = Math.min(camW, r.w);
  }
  const m = SETTINGS.margin;
  const x = Math.max(0, Math.floor(x0) - m), y = Math.max(0, Math.floor(y0) - m);
  const w = Math.min(s.w, Math.ceil(x1) + m) - x, h = Math.min(s.h, Math.ceil(y1) + m) - y;
  if (w >= s.w - 1 && h >= Math.min(s.h, s.w / (envs[0].sw / envs[0].sh)) - 1) return null; // no closer than the base picture: nothing to add
  // Pixel density of the crop: exactly what the largest stage shows at 2x, so the browser maps it 1:1 there and only ever
  // sizes it DOWN on smaller stages. At the zoom limit this is the master's own density (no resampling at all).
  const density = Math.min(dpr, refPx / camW);
  const full = Math.round(w * density), widths = [...new Set([full, Math.round(full / 2)])].filter((v) => v >= 320 || v === full);
  const sizes = {};
  let composite = null;
  if (dense) {
    const d = dense.shot, at = dense.at;                 // paste the 6x picture over the upscaled 4x crop
    const cx0 = Math.max(x, at.x), cy0 = Math.max(y, at.y), cx1 = Math.min(x + w, at.x + d.w), cy1 = Math.min(y + h, at.y + d.h);
    if (cx1 > cx0 && cy1 > cy0) {
      const piece = await sharp(d.file).extract({ left: (cx0 - at.x) * d.dpr, top: (cy0 - at.y) * d.dpr, width: (cx1 - cx0) * d.dpr, height: (cy1 - cy0) * d.dpr }).png().toBuffer();
      composite = { input: piece, left: (cx0 - x) * d.dpr, top: (cy0 - y) * d.dpr };
    }
  }
  for (const pw of widths) {
    sizes[pw] = await emit(`${key}-${pw}`, Math.max(s.mtime, dense ? dense.shot.mtime : 0), () => {
      let img = sharp(s.file).extract({ left: x * s.dpr, top: y * s.dpr, width: w * s.dpr, height: h * s.dpr });
      if (composite) {
        // work at the dense density, then size down if needed (sharp runs resize before composite, so do it in two steps)
        const up = img.resize({ width: w * dpr, height: h * dpr, fit: "fill", kernel: SETTINGS.kernel }).composite([composite]).png({ compressionLevel: 1 });
        return lazy(up, pw, w * dpr);
      }
      return pw === w * s.dpr ? img : img.resize({ width: pw, kernel: SETTINGS.kernel });
    });
  }
  index.details[key] = { x, y, w, h, dpr, density: +density.toFixed(4), widths, sizes, dense: dense ? dense.shot.id : undefined };
  log.push(`detail ${key}  ${w}x${h} at ${x},${y}  widths ${widths.join(",")}${dense ? "  + dense " + dense.shot.id + " at " + dense.at.x + "," + dense.at.y : ""}`);
  return key;
}
/** a sharp pipeline that first renders `up` (resize + composite), then sizes the result to pw */
function lazy(up, pw, fullW) {
  const p = up.toBuffer().then((buf) => (pw === fullW ? buf : sharp(buf).resize({ width: pw, kernel: SETTINGS.kernel }).png({ compressionLevel: 1 }).toBuffer()));
  return {
    avif: (o) => ({ toFile: async (f) => sharp(await p).avif(o).toFile(f) }),
    webp: (o) => ({ toFile: async (f) => sharp(await p).webp(o).toFile(f) }),
  };
}

const t0 = Date.now();
const seenScene = new Set();
for (const ch of manifest.chapters || []) {
  for (const sc of ch.scenes || []) {
    if (!sc.id || seenScene.has(sc.id)) throw new Error(`scene id missing or used twice: ${sc.id}`);
    seenScene.add(sc.id);
    let cur = sc.shot;
    for (let i = 0; i < (sc.beats || []).length; i++) {
      const b = sc.beats[i], where = `${sc.id} beat ${i + 1}`;
      cur = b.shot || cur;
      if (!cur) throw new Error(`${where}: no "shot"`);
      const s = await addShot(cur);
      if (b.glide != null) { if (typeof b.glide === "string") boxOf(s, b.glide, where); continue; }
      if (b.box == null) continue;
      const box = boxOf(s, b.box, where), pbox = boxOf(s, b.phoneBox, where) || box;
      let dense = null;
      if (b.detail) {
        const d = await loadShot(b.detail);
        const hintBox = boxOf(s, b.detailAt || b.box, where);
        const at = await locateDense(s, d, { x: Math.round(hintBox.x), y: Math.round(hintBox.y) });
        dense = { shot: d, at };
      }
      const phone = (sc.frame || "browser") === "phone";
      const dEnvs = phone ? [ENV.phoneFrame] : [ENV.desktop];
      const kd = await addDetail(`${cur}--${sc.id}-${i + 1}d`, s, { mode: "box", box, pad: b.pad }, dEnvs, phone ? 780 : SETTINGS.detailRefPx, dense);
      const kp = phone ? null : await addDetail(`${cur}--${sc.id}-${i + 1}p`, s, { mode: "box", box: pbox, pad: b.phonePad != null ? b.phonePad : b.pad }, [ENV.phoneSquare, ENV.phoneTall], SETTINGS.phoneDetailRefPx, dense);
      void kd; void kp;
    }
  }
}
// drop files of an older run that are no longer needed
const wanted = new Set();
for (const [id, s] of Object.entries(index.shots)) for (const w of s.widths) { wanted.add(`${id}-${w}.avif`); wanted.add(`${id}-${w}.webp`); }
for (const [k, d] of Object.entries(index.details)) for (const w of d.widths) { wanted.add(`${k}-${w}.avif`); wanted.add(`${k}-${w}.webp`); }
let dropped = 0;
for (const f of fs.readdirSync(OUT)) if (/\.(avif|webp)$/.test(f) && !wanted.has(f)) { fs.unlinkSync(path.join(OUT, f)); dropped++; }

index.encodedAt = new Date().toISOString();
fs.writeFileSync(indexPath, JSON.stringify(index, null, 1));
console.log(log.join("\n"));
console.log(`\n${made} files encoded, ${kept} kept, ${dropped} old files removed, ${(bytes / 1e6).toFixed(1)} MB in ${OUT}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
