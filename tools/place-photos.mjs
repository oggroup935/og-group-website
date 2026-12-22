#!/usr/bin/env node
/**
 * place-photos: the chosen photos -> every size and format the pages need.
 *
 *   node tools/place-photos.mjs <folder> [--final] [--force]
 *
 * <folder> holds one picture per slot, named by the slot id of council/01-art-direction.md section 14:
 *   hero.png  spread-main.png  spread-detail.png  spread-wide.png  join-owner.png  join-investor.png  join-rep.png
 *   reps-hero.png  intro-admin.png ... end-card.png  share.png            (.png, .jpg, .jpeg or .webp)
 * Optional <folder>/_crop.json: { "<slot>": { "focus": [0.7, 0.45] } }  where to keep the picture when its shape is not the
 * slot's shape (fractions of width and height; default the middle). A picture that already has the slot's shape is not cropped.
 *
 * Writes  os/assets/img/site/photos/<slot>-<width>.avif and .webp, share-1200.jpg, and photos.json (what was placed).
 * Never enlarges: when a source is smaller than a width the pages name, the file is written at the source's own size and the
 * tool says so (the browser then shows it soft: deliver the size the art direction asks for).
 *
 * --final   the pictures are the real AI series: sets data-photos="ai" on <html> of os/index.html and os/reps.html, so every
 *           tag reads AI IMAGE. Without it the pages are set to data-photos="temp" and every tag reads TEMP PHOTO.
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
sharp.concurrency(2);
sharp.cache(false);

/* slot -> shape and the widths the pages name. Tour slots get one standard set for the tour player. */
const R = { wide: [16, 9], plate: [16, 10], tall: [4, 5] };
export const SLOTS = {
  "hero": { ratio: R.wide, widths: [1440, 1920, 2880], optional: [3840] },   // optional: written only when the source is that wide; the page names it only when it exists
  // phones show the same 16:9 hero in a band on top of the first screen (no own phone cut since 22 Dec 2026: the whole house must be in view)
  "spread-main": { ratio: R.plate, widths: [860, 1280, 1720] },
  "spread-detail": { ratio: R.tall, widths: [420, 840, 1260] },
  "spread-wide": { ratio: R.wide, widths: [640, 1280, 1920] },
  "join-owner": { ratio: R.wide, widths: [420, 840, 1260] },
  "join-investor": { ratio: R.wide, widths: [420, 840, 1260] },
  "join-rep": { ratio: R.wide, widths: [420, 840, 1260] },
  "reps-hero": { ratio: R.wide, widths: [1440, 1920, 2880], optional: [3840] },   // drawn 12% wider than the window: a sharp 1440 px laptop asks for 3226 px
  "investors-hero": { ratio: R.wide, widths: [1440, 1920, 2880], optional: [3840] },   // investor page, first screen
  "inv-band-main": { ratio: R.plate, widths: [860, 1280, 1720] },   // investor page, "the house": three houses (the join card's picture, cut 16:10)
  "inv-band-wide": { ratio: R.wide, widths: [640, 1280, 1600] },    // investor page, "the house": the neighbourhood from above (cut 16:9 from the tall picture, 1600 px wide)
  ...Object.fromEntries(["intro-admin", "intro-sales", "intro-investor", "ch-leads", "ch-calls", "ch-deals", "ch-research", "ch-walk", "ch-buyers", "end-card"]
    .map((s) => [s, { ratio: R.tall, widths: [640, 960, 1600] }])),
};
/* budget of council/01-art-direction.md section 13: 2880w at 260 KB or less, 1440w at 110 KB or less. 3840w: 460 KB, the same bytes per pixel as 2880w */
const budget = (w) => (w >= 3800 ? 460 : w >= 2400 ? 260 : w >= 1700 ? 180 : w >= 1100 ? 110 : w >= 700 ? 70 : 40) * 1024;
const AVIF_Q = [64, 58, 52, 46, 40];                                // first quality that meets the budget is kept
const AVIF = { effort: 5, chromaSubsampling: "4:2:0" };
const WEBP = { quality: 80, effort: 5, smartSubsample: true };
const V = 1;

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const FINAL = args.includes("--final"), FORCE = args.includes("--force");
if (!dir || !fs.existsSync(dir)) { console.error("usage: node tools/place-photos.mjs <folder with slot-named pictures> [--final] [--force]"); process.exit(2); }
const OUT = path.join(ROOT, "os/assets/img/site/photos");
fs.mkdirSync(OUT, { recursive: true });
const sha = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);
const INDEX = path.join(OUT, "photos.json");
const old = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, "utf8")) : { slots: {} };
const crops = fs.existsSync(path.join(dir, "_crop.json")) ? JSON.parse(fs.readFileSync(path.join(dir, "_crop.json"), "utf8")) : {};
const find = (slot) => ["png", "jpg", "jpeg", "webp"].map((e) => path.join(dir, `${slot}.${e}`)).find((f) => fs.existsSync(f));

const index = { made: new Date().toISOString(), series: FINAL ? "ai" : "temp", slots: {} };
const warn = [];
let encoded = 0, kept = 0;

for (const [slot, def] of Object.entries(SLOTS)) {
  const file = find(slot);
  if (!file) { if (old.slots[slot]) index.slots[slot] = old.slots[slot]; continue; }
  const st = fs.statSync(file), m = await sharp(file).metadata();
  const [rw, rh] = def.ratio, want = rw / rh;
  let cw = m.width, ch = m.height, left = 0, top = 0;
  if (Math.abs(m.width / m.height - want) > 0.004 * want) {         // crop to the slot's shape around the focus point
    const [fx, fy] = crops[slot]?.focus || [0.5, 0.5];
    if (m.width / m.height > want) { cw = Math.round(m.height * want); left = Math.round(Math.min(Math.max(fx * m.width - cw / 2, 0), m.width - cw)); }
    else { ch = Math.round(m.width / want); top = Math.round(Math.min(Math.max(fy * m.height - ch / 2, 0), m.height - ch)); }
    warn.push(`${slot}: source is ${m.width} x ${m.height}, cropped to ${rw}:${rh} (${cw} x ${ch})`);
  }
  const srcKey = sha([path.basename(file), st.mtimeMs, st.size, left, top, cw, ch]);
  const entry = { source: path.basename(file), sourcePx: [m.width, m.height], usedPx: [cw, ch], files: {} };
  let base = null;
  const cropped = async () => base || (base = await sharp(file).extract({ left, top, width: cw, height: ch }).png({ compressionLevel: 1 }).toBuffer());
  for (const w of def.optional || []) if (w > cw) {                 // too small a source: no file, and none left over from an earlier picture
    for (const e of ["avif", "webp"]) fs.rmSync(path.join(OUT, `${slot}-${w}.${e}`), { force: true });
    warn.push(`${slot}-${w}: not written, the source is only ${cw} px wide`);
  }
  for (const w of [...def.widths, ...(def.optional || []).filter((o) => o <= cw)]) {
    const rw_ = Math.min(w, cw), h = Math.round((rw_ * ch) / cw);
    if (rw_ < w) warn.push(`${slot}-${w}: source is only ${cw} px wide. Written at ${rw_} px, NOT enlarged.`);
    const key = sha([srcKey, w, AVIF, AVIF_Q, WEBP, V]);
    const was = old.slots[slot]?.files?.[w];
    const fa = path.join(OUT, `${slot}-${w}.avif`), fw = path.join(OUT, `${slot}-${w}.webp`);
    if (!FORCE && was && was.key === key && fs.existsSync(fa) && fs.existsSync(fw)) { entry.files[w] = was; kept += 2; continue; }
    const resized = await sharp(await cropped()).resize({ width: rw_, height: h, fit: "fill", kernel: "lanczos3" }).png({ compressionLevel: 1 }).toBuffer();
    let q, a;
    for (q of AVIF_Q) { a = await sharp(resized).avif({ ...AVIF, quality: q }).toBuffer(); if (a.length <= budget(w)) break; }
    if (a.length > budget(w)) warn.push(`${slot}-${w}.avif is ${(a.length / 1024).toFixed(0)} KB at quality ${q}: over the budget of ${budget(w) / 1024} KB`);
    fs.writeFileSync(fa, a);
    await sharp(resized).webp(WEBP).toFile(fw);
    encoded += 2;
    entry.files[w] = { px: [rw_, h], avif: a.length, avifQ: q, webp: fs.statSync(fw).size, key };
  }
  index.slots[slot] = entry;
}

/* the share picture (og:image). The long AI tag must be part of this picture: it is NOT drawn here yet. */
const share = find("share");
if (share) {
  await sharp(share).resize({ width: 1200, height: 630, fit: "cover", kernel: "lanczos3", withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(OUT, "share-1200.jpg"));
  index.slots.share = { source: path.basename(share), files: { 1200: { jpg: fs.statSync(path.join(OUT, "share-1200.jpg")).size } } };
  warn.push("share: written without the tag. The long tag (AI-generated image. Not a real property.) must be drawn into this picture before it is used as og:image.");
}

fs.writeFileSync(INDEX, JSON.stringify(index, null, 1) + "\n");

const stamp = sha(fs.readdirSync(OUT).filter((f) => /\.(avif|webp|jpg)$/.test(f)).sort().map((f) => f + ":" + fs.statSync(path.join(OUT, f)).size)).slice(0, 8);

/* a hero's 3840 file is optional: the page names it exactly when both formats exist */
const HERO_BIG = Object.fromEntries(["hero", "reps-hero", "investors-hero"].map((s) => [s, ["avif", "webp"].every((e) => fs.existsSync(path.join(OUT, `${s}-3840.${e}`)))]));
const heroSet = (html) => html.replace(/(\/os\/assets\/img\/site\/photos\/(hero|reps-hero|investors-hero)-)2880\.(avif|webp)(\?v=[a-z0-9]+) 2880w(?:, \/os\/assets\/img\/site\/photos\/\2-3840\.\3\?v=[a-z0-9]+ 3840w)?/g,
  (_, p, s, e, v) => `${p}2880.${e}${v} 2880w` + (HERO_BIG[s] ? `, ${p}3840.${e}${v} 3840w` : ""));

/* tell the pages which series is in place */
for (const page of ["os/index.html", "os/reps.html", "os/investors.html"]) {
  const f = path.join(ROOT, page);
  if (!fs.existsSync(f)) continue;
  /* the photos are cached for 30 days, so every photo address in the pages carries a version stamp that changes with the files */
  const html = fs.readFileSync(f, "utf8"), next = heroSet(html).replace(/data-photos="(temp|ai)"/, `data-photos="${FINAL ? "ai" : "temp"}"`)
    .replace(/(img\/site\/photos\/[a-z0-9-]+\.(?:avif|webp|jpg))\?v=[a-z0-9]+/g, `$1?v=${stamp}`);
  if (next !== html) { fs.writeFileSync(f, next); console.log(`${page}: data-photos="${FINAL ? "ai" : "temp"}", photo version ${stamp}`); }
}

for (const [slot, e] of Object.entries(index.slots)) {
  const ws = Object.keys(e.files).map(Number).sort((a, b) => a - b), big = e.files[ws[ws.length - 1]];
  console.log(slot.padEnd(16), String(e.source).padEnd(22), (e.sourcePx || []).join("x").padEnd(11), ws.join(", ").padEnd(18), big.avif ? `${ws[ws.length - 1]}w avif ${(big.avif / 1024).toFixed(0)} KB (q${big.avifQ}) / webp ${(big.webp / 1024).toFixed(0)} KB` : `jpg ${(big.jpg / 1024).toFixed(0)} KB`);
}
const missing = Object.keys(SLOTS).filter((s) => !index.slots[s]);
console.log(`\n${encoded} files encoded, ${kept} kept -> ${path.relative(ROOT, OUT)}/   series: ${index.series}`);
if (missing.length) console.log(`No picture in the folder for: ${missing.join(", ")}`);
if (warn.length) { console.log("\nNotes:"); for (const w of warn) console.log("  - " + w); }
