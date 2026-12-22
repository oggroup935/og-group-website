#!/usr/bin/env node
/**
 * encode-shots: capture masters (PNG + .json) -> web pictures for one tour.
 *
 *   node tools/encode-shots.mjs <tour> [--force] [--jobs 4] [--captures /abs/dir] [--no-verify]
 *
 * Reads   tools/manifests/<tour>.json            (which pictures and which push-ins the tour needs)
 *         <captures>/<shot>.png + <shot>.json    (default /home/user/demo-env/capture/out/<manifest.captures || tour>/)
 * Writes  os/shots/<tour>/<shot>-<width>.<hash>.avif|jpg                       base picture, several widths
 *         os/shots/<tour>/<shot>--<scene>-<beat><d|p>-<width>.<hash>.avif|jpg  detail crops (one per push-in: d = desktop, p = phones)
 *         tools/manifests/<tour>.shots.json                                    index the page builder reads (commit it)
 *
 * <hash> is the first 8 hex digits of the SHA-1 of the file's own bytes, so /os/shots/ can be cached for ever.
 * A file is encoded again only when its inputs changed: the master's bytes (SHA-1), the crop, the operation or SETTINGS.
 * Work runs on --jobs workers (default: the number of CPU cores); each master is decoded once.
 * Quality choices and their numbers: tools/README.md, "Picture quality".
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { HERE, ROOT, MAN, Cam, readManifest, capturesDir, shotLoader, resolveTour, printProblems } from "./tour-lib.mjs";

const require = createRequire(import.meta.url);
let sharp;
try { sharp = require("sharp"); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }

/* ── settings: a change here re-encodes only the files it touches ─────────────── */
export const SETTINGS = {
  avif: { quality: 88, effort: 3, chromaSubsampling: "4:4:4" },                       // every current browser
  jpg: { quality: 92, chromaSubsampling: "4:4:4", progressive: true },                 // fallback for browsers without AVIF: full-resolution colour
  kernel: "lanczos3",
  stagePx: [1280, 1600, 1920, 2240, 2560],   // base widths in px = the stage widths (640 ... 1280 CSS px) on a 2x display
  fallbackPx: [1280, 2560],                  // the fallback exists at these base widths only, and at the full width of a detail crop
  zoomPx: [3840],                            // one more base width, AVIF only: the enlarged view of a step (zoom.js) on a 3x phone, and a stage with more than 2560 device px across
  phoneDensities: [1, 1.5, 2, 3],            // base widths of a phone picture (narrower than 600 layout px) = its width x these
  margin: 2,                                 // layout px added around every detail crop
  v: 5,
};
const ENV = Cam.REF_ENVS;

const args = process.argv.slice(2);
const flag = (n) => args.includes("--" + n);
const val = (n, d) => (args.includes("--" + n) ? args[args.indexOf("--" + n) + 1] : d);
const tour = args.find((a, i) => !a.startsWith("--") && !(i > 0 && ["--jobs", "--captures", "--out"].includes(args[i - 1])));
if (!tour) { console.error("usage: node tools/encode-shots.mjs <tour> [--force] [--jobs N] [--captures dir] [--no-verify]"); process.exit(2); }
const FORCE = flag("force"), VERIFY = !flag("no-verify"), JOBS = Math.max(1, +val("jobs", os.availableParallelism ? os.availableParallelism() : os.cpus().length));
sharp.concurrency(JOBS > 1 ? 1 : 0); sharp.cache(false);

const manifest = readManifest(tour);
const CAPTURES = capturesDir(manifest, val("captures", null));
const OUT = path.resolve(val("out", path.join(ROOT, "os/shots", manifest.tour)));       // --out: a scratch folder for tests (its index is written there too)
fs.mkdirSync(OUT, { recursive: true });
const sha = (b) => crypto.createHash("sha1").update(b).digest("hex");
const indexPath = path.join(flag("out") ? OUT : MAN, manifest.tour + ".shots.json");
const prev = !FORCE && fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, "utf8")) : null;
const prevFiles = (prev && prev.files) || {};

const load = shotLoader(manifest, CAPTURES);
const R = resolveTour(manifest, load);
const count = printProblems(manifest.tour, R.problems, { quiet: true });
if (count.errors) { console.error(`${manifest.tour}: ${count.errors} error(s). Nothing was encoded. Run: node tools/build-tours.mjs --check ${manifest.tour}`); process.exit(1); }

/* ── a small worker pool ─────────────────────────────────────────────────────── */
function pool(n) {
  let active = 0; const q = [];
  const next = () => { while (active < n && q.length) { active++; const j = q.shift(); j.fn().then(j.res, j.rej).finally(() => { active--; next(); }); } };
  return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); });
}
const work = pool(JOBS), shotGate = pool(Math.max(1, Math.min(3, Math.ceil(JOBS / 2))));

/* ── masters: hashed once, decoded once (and only when something has to be encoded) ── */
const hashOf = new Map();
function fileHash(file) { if (!hashOf.has(file)) hashOf.set(file, sha(fs.readFileSync(file))); return hashOf.get(file); }
const rawOf = new Map();
function raw(s) {
  if (!rawOf.has(s.id)) rawOf.set(s.id, sharp(s.file, { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true }).then((r) => ({ data: r.data, opt: { raw: { width: r.info.width, height: r.info.height, channels: r.info.channels }, limitInputPixels: false } })));
  return rawOf.get(s.id);
}
const fromRaw = async (s) => { const r = await raw(s); return sharp(r.data, r.opt); };
const cropPx = (s) => (s.crop ? { left: s.crop.x * s.dpr, top: s.crop.y * s.dpr, width: s.crop.w * s.dpr, height: s.crop.h * s.dpr } : null);

/** where a dense (6x) picture sits inside its base picture: the capture's clip position, confirmed by comparing pixels */
async function locateDense(base, dense, start, search) {
  const k = 2, bx = base.crop ? base.crop.x : 0, by = base.crop ? base.crop.y : 0;
  const dbuf = await sharp(dense.file).removeAlpha().resize({ width: dense.w * k, height: dense.h * k, fit: "fill", kernel: "lanczos3" }).greyscale().raw().toBuffer();
  let best = null;
  for (let dy = -search; dy <= search; dy++) for (let dx = -search; dx <= search; dx++) {
    const x = Math.round(start.x) + dx, y = Math.round(start.y) + dy;
    if (x < 0 || y < 0 || x + dense.w > base.w || y + dense.h > base.h) continue;
    const bbuf = await (await fromRaw(base)).extract({ left: (bx + x) * base.dpr, top: (by + y) * base.dpr, width: dense.w * base.dpr, height: dense.h * base.dpr })
      .resize({ width: dense.w * k, height: dense.h * k, fit: "fill", kernel: "lanczos3" }).greyscale().raw().toBuffer();
    let sum = 0; for (let i = 0; i < dbuf.length; i++) sum += Math.abs(dbuf[i] - bbuf[i]);
    const e = sum / dbuf.length;
    if (!best || e < best.err) best = { x, y, err: e };
  }
  return best;
}

/* ── plan: every output file of the tour ─────────────────────────────────────── */
const index = { tour: manifest.tour, settings: SETTINGS, captures: CAPTURES, fallback: "jpg", shots: {}, details: {}, files: {} };
const jobs = new Map();          // shot id -> [{ name, fmt, key, make }]
const log = [], notes = [];
const addJob = (s, j) => { if (!jobs.has(s.id)) jobs.set(s.id, { shot: s, list: [] }); jobs.get(s.id).list.push(j); };
const keyOf = (s, op, fmt) => sha(JSON.stringify([SETTINGS.v, fileHash(s.file), s.crop, s.dpr, op, fmt, SETTINGS[fmt], SETTINGS.kernel])).slice(0, 16);

function planBase(s) {
  if (index.shots[s.id]) return;
  const px = s.w * s.dpr;
  // A picture narrower than 600 layout px is a phone capture and gets the phone ladder, unless a browser frame shows it:
  // then it is a close-up that fills the stage (384 px at 8x, for example) and gets the stage widths like any screen.
  const phone = s.w < 600 && !inBrowser.has(s.id);
  // A beat's own picture for phones ("phoneShot") fills a stage that can be wider than the picture, and its view can be a part
  // of it: it also gets the master's own 4 px per layout px.
  let widths = phone ? [...SETTINGS.phoneDensities, ...(forPhones.has(s.id) ? [4] : [])].map((d) => Math.round(s.w * d)) : [...SETTINGS.stagePx, ...SETTINGS.zoomPx];
  widths = [...new Set(widths.filter((w) => w <= px))]; if (!widths.length) widths = [px];
  const stage = phone ? widths : widths.filter((w) => !SETTINGS.zoomPx.includes(w) || widths.length === 1);
  const fb = phone ? widths : stage.filter((w) => SETTINGS.fallbackPx.includes(w) || w === stage[stage.length - 1]);
  index.shots[s.id] = { w: s.w, h: s.h, dpr: s.dpr, crop: s.crop || undefined, widths, f: {}, boxes: Object.fromEntries(Object.entries(s.boxes).filter(([, b]) => !b.gone).map(([k, b]) => [k, { x: b.x, y: b.y, w: b.w, h: b.h }])) };
  for (const w of widths) for (const fmt of ["avif", "jpg"]) {
    if (fmt === "jpg" && !fb.includes(w)) continue;
    const op = { base: w };
    addJob(s, { name: `${s.id}-${w}`, fmt, key: keyOf(s, op, fmt), slot: (index.shots[s.id].f[w] ||= {}), make: async () => {
      let img = await fromRaw(s); const c = cropPx(s);
      if (c) img = img.extract(c);
      return w === px ? img : img.resize({ width: w, kernel: SETTINGS.kernel });
    } });
  }
  log.push(`base   ${s.id}  ${s.w}x${s.h}@${s.dpr}${s.crop ? " (cropped)" : ""}  widths ${widths.join(",")}`);
}

async function planDetail(key, s, target, envs, perCss, dense) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, dens = 0;
  const dpr = dense ? dense.shot.dpr : s.dpr;
  for (const env of envs) {
    const r = Cam.rect({ w: s.w, h: s.h, dpr }, target, env);
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
    dens = Math.max(dens, perCss * env.sw / r.w);
  }
  const m = SETTINGS.margin, x = Math.max(0, Math.floor(x0) - m), y = Math.max(0, Math.floor(y0) - m);
  const w = Math.min(s.w, Math.ceil(x1) + m) - x, h = Math.min(s.h, Math.ceil(y1) + m) - y, A = envs[0].sw / envs[0].sh;
  if (envs[0] === ENV.desktop && w >= s.w - 1 && h >= Math.min(s.h, s.w / A) - 1 && !dense) return;      // no closer than the base picture: nothing to add
  // Density: exactly what the reference stage shows (2x desktop, 3x phone), at most the master's own. So the browser maps the
  // crop 1:1 on the reference stage and only ever sizes it DOWN elsewhere. At the zoom limit it is the master's own pixels.
  const density = Math.min(dpr, dens), full = Math.round(w * density);
  const widths = [...new Set([full, Math.round(full / 2)])].filter((v) => v >= 320 || v === full);
  const bx = s.crop ? s.crop.x : 0, by = s.crop ? s.crop.y : 0;
  let up = null;                 // base region at the dense density with the dense picture pasted in: rendered once, used by every width
  const render = async () => {
    const region = (await fromRaw(s)).extract({ left: (bx + x) * s.dpr, top: (by + y) * s.dpr, width: w * s.dpr, height: h * s.dpr });
    if (!dense) return region;
    if (!up) up = (async () => {
      const d = dense.shot, at = dense.at, cx0 = Math.max(x, at.x), cy0 = Math.max(y, at.y), cx1 = Math.min(x + w, at.x + d.w), cy1 = Math.min(y + h, at.y + d.h);
      let img = region.resize({ width: w * dpr, height: h * dpr, fit: "fill", kernel: SETTINGS.kernel });
      if (cx1 > cx0 && cy1 > cy0) {
        const piece = await sharp(d.file).removeAlpha().extract({ left: (cx0 - at.x) * d.dpr, top: (cy0 - at.y) * d.dpr, width: (cx1 - cx0) * d.dpr, height: (cy1 - cy0) * d.dpr }).png({ compressionLevel: 1 }).toBuffer();
        img = sharp(await img.png({ compressionLevel: 1 }).toBuffer()).composite([{ input: piece, left: (cx0 - x) * d.dpr, top: (cy0 - y) * d.dpr }]);
      }
      const r = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data: r.data, opt: { raw: { width: r.info.width, height: r.info.height, channels: r.info.channels } } };
    })();
    const u = await up; return sharp(u.data, u.opt);
  };
  index.details[key] = { x, y, w, h, dpr, density: +density.toFixed(4), widths, f: {}, dense: dense ? dense.shot.id : undefined };
  for (const pw of widths) for (const fmt of ["avif", "jpg"]) {
    if (fmt === "jpg" && pw !== widths[0]) continue;
    const op = { detail: [x, y, w, h], pw, dense: dense ? [fileHash(dense.shot.file), dense.at.x, dense.at.y, dense.shot.dpr] : null };
    addJob(s, { name: `${key}-${pw}`, fmt, key: keyOf(s, op, fmt), slot: (index.details[key].f[pw] ||= {}), make: async () => {
      const img = await render(), fullPx = w * dpr;
      return pw === (dense ? fullPx : w * s.dpr) ? img : img.resize({ width: pw, kernel: SETTINGS.kernel });
    } });
  }
  log.push(`detail ${key}  ${w}x${h} at ${x},${y}  ${density.toFixed(2)} px per layout px  widths ${widths.join(",")}${dense ? "  + dense " + dense.shot.id + " at " + dense.at.x + "," + dense.at.y : ""}`);
}

const t0 = Date.now();
const inBrowser = new Set();
const forPhones = new Set();
for (const sc of R.scenes) if (sc.frame !== "phone") for (const b of sc.beats) inBrowser.add(b.shot);
for (const sc of R.scenes) for (const b of sc.beats) if (b.pshot) forPhones.add(b.pshot);
for (const sc of R.scenes) for (const b of sc.beats) { planBase(R.shots.get(b.shot)); if (b.pshot) planBase(R.shots.get(b.pshot)); }
for (const d of R.details) {
  const s = R.shots.get(d.shot);
  let dense = null;
  if (d.dense) {
    const ds = R.shots.get(d.dense);
    let at = d.denseAt, found;
    if (at) { found = await locateDense(s, ds, at, 0); if (!found || found.err > 6) { notes.push(`${d.where}: detail "${ds.id}" does not match the base at its clip position ${at.x},${at.y} (difference ${found ? found.err.toFixed(1) : "n/a"} of 255): searching nearby`); found = await locateDense(s, ds, at, 3); } }
    else found = await locateDense(s, ds, d.hint, 3);
    if (!found || found.err > 6) { console.error(`${d.where}: detail shot "${ds.id}" does not match "${s.id}" (best mean difference ${found ? found.err.toFixed(1) : "n/a"} of 255). Was the page in the same state?`); process.exit(1); }
    dense = { shot: ds, at: { x: found.x, y: found.y } };
  }
  const phone = d.frame === "phone";
  await planDetail(`${d.shot}--${d.scene}-${d.beat}d`, s, d.target, phone ? [ENV.phoneFrame] : [ENV.desktop], phone ? 3 : 2, dense);
  if (!phone && !d.pshot) await planDetail(`${d.shot}--${d.scene}-${d.beat}p`, s, d.ptarget, [ENV.phoneS, ENV.phoneL], 3, dense);   // with a "phoneShot" the phone shows that picture, whole and sharp
}

/* ── run: skip what is unchanged, encode the rest in parallel ─────────────────── */
let made = 0, kept = 0, bytes = { avif: 0, jpg: 0 };
const q = { avif: [], jpg: [] };
function psnr(a, b) { let se = 0, mx = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) { const d = a[i] > b[i] ? a[i] - b[i] : b[i] - a[i]; se += d * d; if (d > mx) mx = d; } return { db: se ? 10 * Math.log10(65025 / (se / n)) : 99, max: mx }; }
async function encode(j) {
  const pre = await (await j.make()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const src = () => sharp(pre.data, { raw: { width: pre.info.width, height: pre.info.height, channels: pre.info.channels }, limitInputPixels: false });
  const buf = await (j.fmt === "avif" ? src().avif(SETTINGS.avif) : src().jpeg(SETTINGS.jpg)).toBuffer();
  const rec = { key: j.key, file: `${j.name}.${sha(buf).slice(0, 8)}.${j.fmt}`, bytes: buf.length };
  if (VERIFY) { const dec = await sharp(buf).removeAlpha().raw().toBuffer(); const p = psnr(pre.data, dec); rec.psnr = +p.db.toFixed(2); rec.max = p.max; }
  fs.writeFileSync(path.join(OUT, rec.file), buf);
  return rec;
}
await Promise.all([...jobs.values()].map(({ shot, list }) => shotGate(async () => {
  const todo = [];
  for (const j of list) {
    const old = prevFiles[`${j.name}.${j.fmt}`];
    if (old && old.key === j.key && fs.existsSync(path.join(OUT, old.file))) { j.rec = old; kept++; } else todo.push(j);
  }
  await Promise.all(todo.map((j) => work(async () => { j.rec = await encode(j); made++; if (made % 20 === 0) console.log(`  ... ${made} files, ${((Date.now() - t0) / 1000).toFixed(0)} s`); })));
  rawOf.delete(shot.id);                                   // free the decoded master
  for (const j of list) {
    index.files[`${j.name}.${j.fmt}`] = j.rec; j.slot[j.fmt] = [j.rec.file.split(".").slice(-2, -1)[0], j.rec.bytes];
    bytes[j.fmt] += j.rec.bytes; if (j.rec.psnr != null) q[j.fmt].push(j.rec);
  }
})));

// drop files of an older run that are no longer needed
const wanted = new Set(Object.values(index.files).map((f) => f.file));
let dropped = 0;
for (const f of fs.readdirSync(OUT)) if (/\.(avif|webp|jpg)$/.test(f) && !f.startsWith("_") && !wanted.has(f)) { fs.unlinkSync(path.join(OUT, f)); dropped++; }   // files that start with "_" are not the encoder's

index.encodedAt = new Date().toISOString();
fs.writeFileSync(indexPath, JSON.stringify(index, null, 1));
console.log(log.join("\n"));
notes.forEach((n) => console.log("note: " + n));
const secs = (Date.now() - t0) / 1000;
console.log(`\n${made} files encoded, ${kept} unchanged, ${dropped} old files removed  ·  ${jobs.size} masters  ·  ${JOBS} workers  ·  ${secs.toFixed(0)} s`);
console.log(`AVIF ${(bytes.avif / 1e6).toFixed(1)} MB, JPEG fallback ${(bytes.jpg / 1e6).toFixed(1)} MB in ${path.relative(ROOT, OUT)}/`);
for (const fmt of ["avif", "jpg"]) if (q[fmt].length) {
  const v = q[fmt].map((r) => r.psnr).sort((a, b) => a - b), worst = q[fmt].reduce((a, r) => (r.psnr < a.psnr ? r : a));
  console.log(`quality ${fmt}: PSNR against the master's pixels  min ${v[0]} dB (${worst.file})  median ${v[v.length >> 1]} dB  ·  largest single pixel error ${Math.max(...q[fmt].map((r) => r.max))} of 255  ·  ${v.length} files`);
}
