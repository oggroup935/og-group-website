#!/usr/bin/env node
/**
 * tour-phone-edges: does a tour close-up cut text at the edge of the picture on a phone?
 *
 *   node tools/check/tour-phone-edges.mjs [admin sales investor] [--all] [--limit 2]
 *
 * For every close-up of a tour it takes the part of the screen a phone shows (the player's own camera math, Cam.phoneView:
 * the same part on every phone) and looks along its four edges on the capture master. Letters and icons that sit ON an edge
 * are "ink", counted in CSS px of edge length. Two other things are counted apart and are fine: a straight line that runs
 * along the edge for a long way (the border of a card: "along"), and thin lines that only cross it ("crossings").
 * A close-up fails with more ink than --limit, unless it is named in WAIT or MAPS below.
 * --all prints every close-up, not only the ones with ink.
 * Needs the capture masters (the folder tools/encode-shots.mjs reads).
 *
 * How to fix a failure: give the beat a "phoneView" { x, y, w } in the manifest whose edges run through empty space
 * (keep "phoneBox" only when it names one thing inside that view), then run this again.
 */
import { createRequire } from "node:module";
import { Cam, readManifest, capturesDir, shotLoader, resolveTour } from "../tour-lib.mjs";

const require = createRequire(import.meta.url);
let sharp;
try { sharp = require("sharp"); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }

/* Close-ups whose lines are wider than any phone view of a desktop screen. Each waits for a capture of the app at phone width
   (there the lines wrap). The number is the ink it has today: the check fails if it grows. */
const WAIT = {
  admin: { "upload/2": 245, "upload/3": 16.5, "follow-ups/2": 86, "deal/2": 309, "deal/3": 100.5, "buyers-invite/2": 32.5, "integrations/2": 14 },
  sales: { "new-people/2": 100, "follow-ups/2": 125.5, "acquisition/2": 15 },
  investor: { "deal-research/2": 269, "deal-room/2": 407, "reserve/2": 27, "reserve/3": 16.5, "reserve/4": 30.5, "brief/2": 8.5 },
};
/* Close-ups that show a map: a map is a picture, and its own labels may end at the edge. */
const MAPS = {
  admin: ["market/2", "new-city-map/2"],
  sales: ["field-intel/3", "market/2"],
  investor: [],
};

const args = process.argv.slice(2), flag = (n) => args.includes("--" + n), val = (n, d) => (args.includes("--" + n) ? args[args.indexOf("--" + n) + 1] : d);
const LIMIT = +val("limit", 2), ALL = flag("all");
const tours = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--limit"));
if (!tours.length) tours.push("admin", "sales", "investor");

/* ── the measure ───────────────────────────────────────────────────────────────
   Works on a greyscale copy of the master at 2 px per CSS px. A row of a vertical edge is flagged when something is drawn within
   HB px of the edge on that row (the tones there differ by more than TONE). A run of flagged rows is one of three things by its
   length: shorter than LONG px, a thin thing that crosses the edge; LINE px or longer without a gap, a straight line running
   along the edge; between the two, a mark the edge cuts (a letter, a word, an icon): ink. The same along the horizontal edges. */
const TONE = 22, HB = 7, LONG = 8, LINE = 300;
async function loadGray(s) {
  const k = s.dpr, ox = s.crop ? s.crop.x : 0, oy = s.crop ? s.crop.y : 0;
  const { data, info } = await sharp(s.file).extract({ left: Math.round(ox * k), top: Math.round(oy * k), width: Math.round(s.w * k), height: Math.round(s.h * k) })
    .resize({ width: s.w * 2, height: Math.round(s.h * 2), fit: "fill" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { d: data, W: info.width, H: info.height, ch: info.channels };
}
function runs(flagged) {
  let ink = 0, along = 0, cross = 0, i = 0;
  const n = flagged.length;
  while (i < n) {
    if (!flagged[i]) { i++; continue; }
    let j = i; while (j < n && flagged[j]) j++;
    if (j - i >= LINE) along += j - i; else if (j - i >= LONG) ink += j - i; else cross++;
    i = j;
  }
  return [ink / 2, cross, along / 2];
}
function vertical(G, X, Y0, Y1) {
  if (X <= 0 || X >= G.W) return [0, 0, 0];                      // the picture's own border cuts nothing
  const a = Math.max(0, X - HB), b = Math.min(G.W - 1, X + HB - 1), f = new Uint8Array(Y1 - Y0);
  for (let Y = Y0; Y < Y1; Y++) { let lo = 255, hi = 0; const o = Y * G.W * G.ch; for (let x = a; x <= b; x++) { const p = G.d[o + x * G.ch]; if (p < lo) lo = p; if (p > hi) hi = p; } f[Y - Y0] = hi - lo > TONE ? 1 : 0; }
  return runs(f);
}
function horizontal(G, Y, X0, X1) {
  if (Y <= 0 || Y >= G.H) return [0, 0, 0];
  const a = Math.max(0, Y - HB), b = Math.min(G.H - 1, Y + HB - 1), f = new Uint8Array(X1 - X0);
  for (let X = X0; X < X1; X++) { let lo = 255, hi = 0; for (let y = a; y <= b; y++) { const p = G.d[(y * G.W + X) * G.ch]; if (p < lo) lo = p; if (p > hi) hi = p; } f[X - X0] = hi - lo > TONE ? 1 : 0; }
  return runs(f);
}
function edges(G, r) {
  const X0 = Math.round(r.x * 2), X1 = Math.round((r.x + r.w) * 2), Y0 = Math.max(0, Math.round(r.y * 2)), Y1 = Math.min(G.H, Math.round((r.y + r.h) * 2));
  const cx0 = Math.max(0, X0), cx1 = Math.min(G.W, X1);
  const sides = { left: vertical(G, X0, Y0, Y1), right: vertical(G, X1, Y0, Y1), top: horizontal(G, Y0, cx0, cx1), bottom: horizontal(G, Y1, cx0, cx1) };
  let ink = 0, cross = 0, along = 0;
  for (const k in sides) { ink += sides[k][0]; cross += sides[k][1]; along += sides[k][2]; }
  return { ink, cross, along, sides };
}

let failed = 0, seen = 0, waiting = 0;
for (const tour of tours) {
  const m = readManifest(tour), res = resolveTour(m, shotLoader(m, capturesDir(m)));
  const wait = WAIT[tour] || {}, maps = MAPS[tour] || [], gray = new Map(), used = new Set();
  for (const d of res.details) {
    if (d.frame === "phone") continue;                          // a phone frame shows its picture whole
    const s = res.shots.get(d.shot), key = d.scene + "/" + d.beat;
    if (!gray.has(d.shot)) gray.set(d.shot, await loadGray(s));
    const v = d.ptarget.box, c = edges(gray.get(d.shot), v);
    const where = Object.entries(c.sides).filter(([, x]) => x[0] > 0).map(([k, x]) => `${k} ${x[0]}`).join(", ");
    const line = `${tour} ${key}  [${d.shot}]  view ${Math.round(v.x)},${Math.round(v.y)} ${Math.round(v.w)}x${Math.round(v.h)}  ink ${c.ink}${where ? " (" + where + ")" : ""}  along ${c.along}  crossings ${c.cross}`;
    seen++;
    if (maps.includes(key)) { used.add(key); if (ALL) console.log("map   " + line); }
    else if (key in wait) {
      used.add(key); waiting++;
      if (c.ink > wait[key] + LIMIT) { failed++; console.log("FAIL  " + line + `  (was ${wait[key]}: it waits for a phone capture, and must not get worse)`); }
      else if (c.ink <= LIMIT) { failed++; console.log("FAIL  " + line + "  (clean now: take it off the WAIT list)"); }
      else if (ALL) console.log("wait  " + line);
    } else if (c.ink > LIMIT) { failed++; console.log("FAIL  " + line); }
    else if (ALL) console.log("ok    " + line);
  }
  for (const key of [...Object.keys(wait), ...maps]) if (!used.has(key)) { failed++; console.log(`FAIL  ${tour} ${key}: on a list in this file, but the tour has no such close-up`); }
}
console.log(`${seen} close-ups, ${waiting} waiting for a phone capture, ${failed} failed`);
process.exit(failed ? 1 : 0);
