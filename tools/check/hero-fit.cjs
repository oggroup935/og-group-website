#!/usr/bin/env node
/* First screen of the main page at many window sizes: does the house in the hero photo stand clear of the words?
 *
 *   node tools/check/hero-fit.cjs [--url http://127.0.0.1:4480/os/] [--out dir] [--sizes 1280x720,820x1180] [--jobs 3]
 *
 * For every window size it loads the page, waits for the entry to end, and measures on the real page:
 *   gap    smallest distance in px between a piece of text (headline lines, lead lines, buttons, label, AI tag)
 *          and the house's outline. Side by side this is the horizontal distance to the house's left edge on the
 *          same rows; stacked (photo on top) it is the vertical distance from the house's lowest point to the text.
 *          A phone held the wide way (mode "land") is side by side with the tag under the house: the tag is counted
 *          on its own there and must not cover the house.
 *   cutR   share of the house's width that falls outside the window on the right
 *   top    px between the header's lower edge and the roof peak (negative: the peak is behind the header)
 *   cta    px between the lower edge of the first button (the film) and the lower edge of the window (negative: below the first screen)
 *   peek   px of the app window that show at the lower edge of the first screen
 * It writes one still per size and a contact sheet, and prints the sizes that need a look.
 *
 * The house's outline is given in shares of the photo's width and height (traced by eye on a brightened copy).
 * A NEW HERO PHOTO NEEDS A NEW OUTLINE: change HOUSE below, and PHONE_CROP if the phone picture is cut differently. */
const path = require("path"), fs = require("fs"), os = require("os");
const { chromium } = require("playwright");

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg("--url", "http://127.0.0.1:4480/os/");
const OUT = arg("--out", path.join(os.tmpdir(), "og-hero-fit"));
const JOBS = +arg("--jobs", 3);
const SIZES = (arg("--sizes", "") || [
  // laptops and monitors, as the browser really shows them (screen minus the browser's own bars) and full screen
  "1280x600,1280x720,1280x800,1366x625,1366x768,1440x790,1440x900,1536x730,1536x864,1600x900,1680x920,1680x1050",
  "1920x950,1920x1080,1920x1200,2048x1152,2560x1300,2560x1440,3440x1440,3840x2160",
  // tablets on their side, small or squarish windows
  "1024x650,1024x768,1112x834,1180x750,1180x820,1366x1024,1000x800,1100x860,1024x500,1536x650",
  // the same, where the film row takes two or three rows (site.css, "main hero"): tablets as their browsers show them, small windows
  "1024x704,1080x810,1133x744,1194x834,1024x850,1000x760,940x600,900x680,800x600",
  // tablets upright, half-screen windows, upright monitors
  "820x1180,768x1024,834x1194,810x1080,744x1133,1024x1366,800x1280,912x1368,960x950,1280x1300,720x790,900x900,1000x900,1000x1000,800x800,900x850,850x700,700x700,650x900,700x500,1080x1920,1440x2560",
  // phones on their side, as their browsers show them (with the address bar, and inside the notch's safe area) and full screen
  "667x331,667x375,736x370,750x340,800x300,844x340,844x390,915x340,932x380,932x430,956x440",
  // phones
  "320x568,360x640,360x780,375x667,390x844,393x852,412x915,430x932,600x960,640x900",
].join(",")).split(",").map((s) => s.trim()).filter(Boolean);

// the house in the 16:9 hero photo, in shares of the photo: its left edge from the roof peak down to the step
const HOUSE = {
  left: [[0.668, 0.258], [0.550, 0.516], [0.502, 0.552], [0.502, 0.572], [0.523, 0.580], [0.523, 0.712], [0.477, 0.716], [0.477, 0.812], [0.553, 0.836], [0.553, 0.850]],
  right: 0.907, top: 0.258, bottom: 0.850, peakX: 0.668,
};
// if phones get their own cut of the photo again (a file named hero-phone), this is the part of the 16:9 photo it shows
const PHONE_CROP = { x0: 1860 / 3840, x1: 3588 / 3840 };

function measure(HOUSE, PHONE_CROP) {
  const hero = document.querySelector(".hero"), img = hero.querySelector(".hero-photo img");
  const vw = innerWidth, vh = innerHeight;
  const phonePic = /hero-phone/.test(img.currentSrc);
  const fx = (x) => phonePic ? (x - PHONE_CROP.x0) / (PHONE_CROP.x1 - PHONE_CROP.x0) : x;
  const box = img.getBoundingClientRect(), cs = getComputedStyle(img);
  const [px, py] = cs.objectPosition.split(" ").map((v) => parseFloat(v) / 100);
  const nw = img.naturalWidth, nh = img.naturalHeight, sc = Math.max(box.width / nw, box.height / nh);
  const dw = nw * sc, dh = nh * sc, ox = box.left + (box.width - dw) * px, oy = box.top + (box.height - dh) * py;
  const X = (x) => ox + fx(x) * dw, Y = (y) => oy + y * dh;
  const left = HOUSE.left.map(([x, y]) => [X(x), Y(y)]);
  const house = { left: Math.min(...left.map((p) => p[0])), right: X(HOUSE.right), top: Y(HOUSE.top), bottom: Y(HOUSE.bottom), peakX: X(HOUSE.peakX) };
  const leftAt = (y) => { // the house's left edge on screen row y, or null outside the house's rows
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
  boxRect(hero.querySelector(".tag--in"), "AI tag");
  const stacked = getComputedStyle(hero.querySelector(".hero-photo")).position === "relative";
  // a phone held the wide way (site.css, "a phone held the wide way"): side by side, the photo as tall as the first screen, its tag under the house
  const land = !stacked && matchMedia("(min-width:641px) and (max-width:1000px) and (max-height:520px) and (min-aspect-ratio:7/4)").matches;
  const M = 8; let gap = Infinity, who = "", tagGap = null;
  for (const r of rects) {
    let g = Infinity;
    if ((stacked || land) && r.name === "AI tag") {
      // stacked, or a phone on its side: the tag stands on the photo, so it must not cover any part of the house
      const inRows = r.y1 > house.top && r.y0 < house.bottom, inCols = r.x1 > house.left && r.x0 < house.right;
      g = inRows && inCols ? -1 : Math.max(house.top - r.y1, r.y0 - house.bottom, house.left - r.x1, r.x0 - house.right);
      tagGap = Math.round(g);
      if (land) continue;                                // counted on its own: under the house it is nearer than the words may be
    } else if (stacked) g = r.y0 - house.bottom;
    else for (let y = r.y0 - M; y <= r.y1 + M; y += 2) { const hx = leftAt(y); if (hx !== null) g = Math.min(g, hx - r.x1); }
    if (g < gap) { gap = g; who = r.name; }
  }
  // pieces of the hero that sit on each other (the tag on a button, the lead on the headline ...)
  const group = (n) => n.replace(/ \d+$/, ""); const on = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j]; if (group(a.name) === group(b.name)) continue;
    if (a.x1 > b.x0 + 1 && b.x1 > a.x0 + 1 && a.y1 > b.y0 + 1 && b.y1 > a.y0 + 1) on.push(a.name + " on " + b.name);
  }
  const nav = document.querySelector(".nav"), navB = nav ? nav.getBoundingClientRect().bottom : 0;
  const first = [hero.querySelector(".rule"), hero.querySelector(".label")].map((el) => el.getBoundingClientRect()).find((q) => q.width > 0);   // the gold line, or the label where the line is left out
  const cta = hero.querySelector(".cta .btn").getBoundingClientRect();           // the first button: the film
  const frame = document.querySelector(".window .frame"), ft = frame ? frame.getBoundingClientRect().top : NaN;
  const h1 = hero.querySelector("h1").getBoundingClientRect();
  return {
    mode: stacked ? (vw <= 640 ? "phone" : "stacked") : land ? "land" : "side", pic: phonePic ? "phone" : "wide",
    gap: Math.round(gap), who, tagGap, cutR: Math.max(0, Math.round(100 * (house.right - vw) / (house.right - house.left))),
    top: Math.round(house.top - navB), cta: Math.round(vh - cta.bottom), peek: Math.round(vh - ft),
    hero: Math.round(hero.getBoundingClientRect().height - vh), houseW: Math.round(100 * (Math.min(house.right, vw) - house.left) / vw),
    h1: Math.round(parseFloat(getComputedStyle(hero.querySelector("h1")).fontSize)), h1top: Math.round(h1.top),
    lines: rects.filter((r) => /^headline/.test(r.name)).length, band: Math.round(box.height),
    over: Math.round(document.documentElement.scrollWidth - vw), on: [...new Set(on)], underNav: stacked ? 99 : Math.round(first.top - navB),
    tagOut: (() => { const t = hero.querySelector(".tag--in").getBoundingClientRect(); return Math.round(Math.max(0, t.right - vw, -t.left)); })(),
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const rows = []; let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++; if (i >= SIZES.length) return;
      const [w, h] = SIZES[i].split("x").map(Number);
      const phone = w <= 640 || (w <= 1000 && h <= 440);   // upright, or on its side
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      await page.goto(URL, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.classList.contains("entry-done"), null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(4200);
      const m = await page.evaluate(`(${measure})(${JSON.stringify(HOUSE)}, ${JSON.stringify(PHONE_CROP)})`);
      await page.screenshot({ path: path.join(OUT, `${SIZES[i]}.jpg`), type: "jpeg", quality: 82 });
      rows[i] = { size: SIZES[i], ...m, errs: errs.length };
      await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: JOBS }, worker));
  await browser.close();
  const look = [];
  console.log("size        mode     gap  nearest      cutR  top   cta  peek  hero+  house%  h1px lines band  side-scroll");
  for (const r of rows) {
    const flags = [];
    if (r.gap < (r.mode === "side" || r.mode === "land" ? 28 : 6)) flags.push("text near the house");
    if (r.mode === "land" && r.tagGap < 0) flags.push("the tag covers the house");
    if (r.mode === "land" && r.hero > 0 && +r.size.split("x")[1] >= 300) flags.push("the hero is taller than the first screen");
    if (r.cutR > 6) flags.push("house cut on the right");
    if (r.top < 4) flags.push("roof behind the header");
    if (r.cta < 0) flags.push("the film button is below the first screen");
    if (r.over > 0) flags.push("page scrolls sideways");
    if (r.lines !== 3) flags.push("headline on " + r.lines + " lines");
    if (r.on.length) flags.push(r.on.join("; "));
    if (r.underNav < 0) flags.push("words behind the header");
    if (r.tagOut > 0) flags.push("tag runs out of the window");
    if (r.errs) flags.push("page error");
    console.log(`${r.size.padEnd(11)} ${r.mode.padEnd(8)} ${String(r.gap).padStart(4)}  ${r.who.padEnd(11)} ${String(r.cutR).padStart(4)}% ${String(r.top).padStart(4)} ${String(r.cta).padStart(5)} ${String(r.peek).padStart(5)} ${String(r.hero).padStart(5)} ${String(r.houseW).padStart(6)}% ${String(r.h1).padStart(5)} ${String(r.lines).padStart(4)} ${String(r.band).padStart(5)}  ${r.over}${flags.length ? "   << " + flags.join(", ") : ""}`);
    if (flags.length) look.push(r.size);
  }
  fs.writeFileSync(path.join(OUT, "hero-fit.json"), JSON.stringify(rows, null, 1));
  console.log(`\n${rows.length} sizes, ${look.length} to look at${look.length ? ": " + look.join(", ") : ""}\nstills in ${OUT}`);
})();
