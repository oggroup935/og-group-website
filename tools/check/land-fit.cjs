#!/usr/bin/env node
/* A phone held the wide way: the first screen of the three pages (site.css, "a phone held the wide way").
 *
 *   node tools/check/land-fit.cjs [--base http://127.0.0.1:4480/os/] [--out dir] [--sizes 667x331,844x390] [--pages index,reps,investors] [--jobs 3]
 *
 * For every page and window size it loads the page as a phone does, waits for the entry to end, and checks on the real page:
 *   - the hero is the first screen: not taller than the window (windows 300px tall and more);
 *   - the label, every headline line, the lead, every button and link, and the photo's tag stand whole in the first view,
 *     under the header, and none of them sits on another;
 *   - the words keep clear of the photo's subject (the house, the lamp): 20px or more to its left edge on the same rows;
 *   - the subject stands whole in the view: its top under the header, its foot above the lower edge, its right side
 *     inside the window, and the tag does not cover it;
 *   - every button is 44px high or more (a finger's size) with its words on one line, and a link never stands alone on
 *     a row of its own (the film button takes the first row, the tours button and the link the second);
 *   - main page: the frame of the app window under the hero, with the hairline round it, stays out of the first view;
 *   - the page does not scroll sideways, and no script error shows.
 * It writes one still per page and size, prints one line per page and size, and ends with the count of checks that passed
 * and failed (exit code 1 on a failure).
 *
 * The subjects' outlines are given in shares of each photo (traced by eye on a brightened copy): the left edge from top to
 * foot, and the box around the subject. A NEW PHOTO NEEDS A NEW OUTLINE. The main page's outline is the one of hero-fit.cjs,
 * which measures the main page at every other window size. */
const path = require("path"), fs = require("fs"), os = require("os");
const { chromium } = require("playwright");

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://127.0.0.1:4480/os/");
const OUT = arg("--out", path.join(os.tmpdir(), "og-land-fit"));
const JOBS = +arg("--jobs", 3);
const PAGES = arg("--pages", "index,reps,investors").split(",");
// phones on their side as their browsers show them (with the address bar, inside the notch's safe area) and full screen
const SIZES = arg("--sizes", "641x360,667x331,667x375,700x400,724x330,736x370,736x414,750x340,800x300,800x360,812x375,844x340,844x390,854x304,896x414,915x332,915x412,932x380,932x430,956x440,1000x460,1000x520").split(",");
const LAND = "(min-width:641px) and (max-width:1000px) and (max-height:520px) and (min-aspect-ratio:7/4)";   // as in site.css

const SUBJECT = {
  // the house of the main page (as in hero-fit.cjs)
  index: { name: "house", left: [[0.668, 0.258], [0.550, 0.516], [0.502, 0.552], [0.502, 0.572], [0.523, 0.580], [0.523, 0.712], [0.477, 0.716], [0.477, 0.812], [0.553, 0.836], [0.553, 0.850]], right: 0.907, top: 0.258, bottom: 0.850, whole: true },
  // the desk lamp of the rep page: shade, stem, foot, then the desk's left corner
  reps: { name: "lamp", left: [[0.405, 0.405], [0.395, 0.520], [0.430, 0.525], [0.430, 0.655], [0.410, 0.660], [0.410, 0.685], [0.310, 0.700], [0.310, 0.750]], right: 0.485, top: 0.405, bottom: 0.685, whole: false },
  // the house of the investor page: gable, left wall, the bush at its foot
  investors: { name: "house", left: [[0.590, 0.345], [0.518, 0.510], [0.518, 0.520], [0.532, 0.525], [0.532, 0.700], [0.530, 0.720]], right: 0.905, top: 0.345, bottom: 0.720, whole: true },
};

function measure(S, LAND) {
  const hero = document.querySelector(".hero"), img = hero.querySelector(".hero-photo img");
  const vw = innerWidth, vh = innerHeight;
  const box = img.getBoundingClientRect(), cs = getComputedStyle(img);
  const [px, py] = cs.objectPosition.split(" ").map((v) => parseFloat(v) / 100);
  const nw = img.naturalWidth, nh = img.naturalHeight, sc = Math.max(box.width / nw, box.height / nh);
  const dw = nw * sc, dh = nh * sc, ox = box.left + (box.width - dw) * px, oy = box.top + (box.height - dh) * py;
  const X = (x) => ox + x * dw, Y = (y) => oy + y * dh;
  const left = S.left.map(([x, y]) => [X(x), Y(y)]);
  const sub = { left: Math.min(...left.map((p) => p[0])), right: X(S.right), top: Y(S.top), bottom: Y(S.bottom) };
  const leftAt = (y) => {
    if (y < left[0][1] || y > left[left.length - 1][1]) return null;
    for (let i = 1; i < left.length; i++) { const [x0, y0] = left[i - 1], [x1, y1] = left[i]; if (y <= y1) return y1 === y0 ? Math.min(x0, x1) : x0 + (x1 - x0) * (y - y0) / (y1 - y0); }
    return null;
  };
  const rects = [];
  const textRects = (el, name) => { if (!el) return; const r = document.createRange(); r.selectNodeContents(el); [...r.getClientRects()].forEach((q) => q.width > 2 && rects.push({ name, x0: q.left, x1: q.right, y0: q.top, y1: q.bottom })); };
  hero.querySelectorAll("h1 .line>span").forEach((el, i) => textRects(el, "headline " + (i + 1)));
  textRects(hero.querySelector(".lead"), "lead");
  textRects(hero.querySelector(".label"), "label");
  const boxRect = (el, name) => { if (!el) return; const q = el.getBoundingClientRect(); if (q.width > 2 && q.height > 2) rects.push({ name, x0: q.left, x1: q.right, y0: q.top, y1: q.bottom }); };
  hero.querySelectorAll(".cta .btn, .cta .link").forEach((el, i) => boxRect(el, "button " + (i + 1)));
  boxRect(hero.querySelector(".tag--in"), "tag");
  const navB = document.querySelector(".nav").getBoundingClientRect().bottom;
  const M = 8; let gap = Infinity, who = "";
  for (const r of rects) {
    if (r.name === "tag") continue;
    for (let y = r.y0 - M; y <= r.y1 + M; y += 2) { const hx = leftAt(y); if (hx !== null && hx - r.x1 < gap) { gap = hx - r.x1; who = r.name; } }
  }
  const tag = rects.find((r) => r.name === "tag");
  const tagOn = !!tag && tag.y1 > sub.top && tag.y0 < sub.bottom && tag.x1 > sub.left && tag.x0 < sub.right;
  const group = (n) => n.replace(/ \d+$/, ""), on = [], out = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j]; if (group(a.name) === group(b.name)) continue;
    if (a.x1 > b.x0 + 1 && b.x1 > a.x0 + 1 && a.y1 > b.y0 + 1 && b.y1 > a.y0 + 1) on.push(a.name + " on " + b.name);
  }
  for (const r of rects) if (r.x0 < -0.5 || r.x1 > vw + 0.5 || r.y0 < navB - 0.5 || r.y1 > vh + 0.5) out.push(r.name);
  // the buttons: a finger's size, their words on one line, and a link never alone on a row of its own
  const btns = [...hero.querySelectorAll(".cta .btn")], wrapBtn = [];
  for (const b of btns) {
    const mids = [], tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (!n.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach((q) => q.width > 1 && mids.push((q.top + q.bottom) / 2)); }
    if (mids.length && Math.max(...mids) - Math.min(...mids) > 6) wrapBtn.push(b.textContent.trim().replace(/\s+/g, " ").slice(0, 24));
  }
  const rowOf = (el) => { const q = el.getBoundingClientRect(); return (q.top + q.bottom) / 2; };
  const lone = [...hero.querySelectorAll(".cta .link")].some((l) => !btns.some((b) => Math.abs(rowOf(b) - rowOf(l)) < 12));
  // the app window under the first screen (main page): its frame has a hairline round it, which must not show in the first view
  const frame = document.querySelector(".window .frame");
  return {
    btnH: Math.round(Math.min(...btns.map((b) => b.getBoundingClientRect().height))), wrapBtn, lone,
    ring: frame ? Math.round(frame.getBoundingClientRect().top - 1 - vh) : null,
    land: matchMedia(LAND).matches, side: getComputedStyle(hero.querySelector(".hero-photo")).position === "absolute",
    hero: Math.round(hero.getBoundingClientRect().height - vh), parts: rects.length, out: [...new Set(out)], on: [...new Set(on)],
    gap: Math.round(gap), who, tagOn, top: Math.round(sub.top - navB), foot: Math.round(vh - sub.bottom), cutR: Math.round(sub.right - vw),
    h1: +parseFloat(getComputedStyle(hero.querySelector("h1")).fontSize).toFixed(1), over: Math.round(document.documentElement.scrollWidth - vw),
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const jobs = []; for (const p of PAGES) for (const s of SIZES) jobs.push([p, s]);
  const rows = []; let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++; if (i >= jobs.length) return;
      const [p, s] = jobs[i], [w, h] = s.split("x").map(Number);
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      await page.goto(BASE + (p === "index" ? "" : p + ".html"), { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.classList.contains("entry-done") || !document.querySelector(".entry"), null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(4200);
      const m = await page.evaluate(`(${measure})(${JSON.stringify(SUBJECT[p])}, ${JSON.stringify(LAND)})`);
      await page.screenshot({ path: path.join(OUT, `${p}-${s}.jpg`), type: "jpeg", quality: 82 });
      rows[i] = { page: p, size: s, h, ...m, errs };
      await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: JOBS }, worker));
  await browser.close();
  let good = 0, bad = 0;
  console.log("page       size       h1px   gap  nearest      top  foot  right  notes");
  for (const r of rows) {
    const S = SUBJECT[r.page], notes = [];
    const ok = (cond, note) => { if (cond) good++; else { bad++; notes.push(note); } };
    if (!r.land) { console.log(`${r.page.padEnd(10)} ${r.size.padEnd(10)} not a phone-on-its-side window: skipped`); continue; }
    ok(r.side, "the photo is not beside the words");
    ok(r.hero <= 0 || r.h < 300, "the hero is " + r.hero + "px taller than the first screen");
    ok(r.parts >= 4, "parts of the first screen are missing");
    ok(!r.out.length, "not whole in the first view: " + r.out.join(", "));
    ok(!r.on.length, r.on.join("; "));
    ok(r.gap >= 20, "words " + r.gap + "px from the " + S.name + " (" + r.who + ")");
    ok(!r.tagOn, "the tag covers the " + S.name);
    ok(r.top >= 4, "the " + S.name + "'s top is behind the header");
    if (S.whole) { ok(r.foot >= 0, "the " + S.name + "'s foot is below the first screen"); ok(r.cutR <= 0, "the " + S.name + " is cut on the right"); }
    ok(r.btnH >= 44, "a button is " + r.btnH + "px high, under a finger's size");
    ok(!r.wrapBtn.length, "button words on two lines: " + r.wrapBtn.join(", "));
    ok(!r.lone, "a link stands alone on a row of its own");
    if (r.ring !== null) ok(r.ring >= 0, "the app window's frame shows in the first view");
    ok(r.over <= 0, "the page scrolls sideways");
    ok(!r.errs.length, "script error: " + r.errs[0]);
    console.log(`${r.page.padEnd(10)} ${r.size.padEnd(10)} ${String(r.h1).padStart(4)} ${String(r.gap).padStart(5)}  ${r.who.padEnd(11)} ${String(r.top).padStart(4)} ${String(r.foot).padStart(5)} ${String(-r.cutR).padStart(6)}  ${notes.length ? "FAIL: " + notes.join(" | ") : "ok"}`);
  }
  fs.writeFileSync(path.join(OUT, "land-fit.json"), JSON.stringify(rows, null, 1));
  console.log(`\n${good} checks passed, ${bad} failed (${rows.length} first screens)\nstills in ${OUT}`);
  process.exit(bad ? 1 : 0);
})();
