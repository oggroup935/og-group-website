#!/usr/bin/env node
/**
 * Input and behaviour checks for the tour player (headless Chromium). Prints one PASS / FAIL line per check.
 *   node tools/check/input.cjs [--url http://localhost:4477/os/tour_admin.html]
 */
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const { args, open, idle } = require("./lib.cjs");
const o = args();
const out = [];
const ok = (name, pass, note) => { out.push(`${pass ? "PASS" : "FAIL"}  ${name}${note ? "  (" + note + ")" : ""}`); };
const cur = (page) => page.evaluate(() => OGTour.state().cur);
const goto = async (page, i) => { await page.evaluate((i) => OGTour.go(i), i); await idle(page); await page.waitForTimeout(250); };
const firstBeat = (page) => page.evaluate(() => OGTour.steps.findIndex((s) => s.type === "beat"));

(async () => {
  /* ── desktop ── */
  let { browser, page, errors } = await open({ ...o, vw: 1440, vh: 900, dpr: 2 });
  const b0 = await firstBeat(page);
  const wheel = async (list, gap = 16) => { for (const d of list) { await page.mouse.wheel(0, d); await page.waitForTimeout(gap); } };
  await page.mouse.move(700, 400);

  await goto(page, b0);
  await wheel(Array(14).fill(100));
  await idle(page);
  ok("wheel burst (14 ticks in 0.25 s) = one step", (await cur(page)) === b0 + 1, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  const inertia = [2, 9, 24, 46, 62, 55, 47, 40, 34, 29, 25, 21, 18, 15, 13, 11, 9, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  await wheel(inertia);
  await idle(page);
  ok("trackpad swipe with a 1 s inertia tail = one step", (await cur(page)) === b0 + 1, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  await wheel(inertia.slice(0, 34));           // first swipe, tail still running (about 0.55 s in)
  await wheel(inertia.slice(0, 40));           // second swipe starts inside the tail
  await idle(page);
  ok("second swipe 0.55 s into the first one's tail = a second step, taken only after the lock time", (await cur(page)) === b0 + 2, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  await page.mouse.wheel(0, 100); await page.waitForTimeout(320); await page.mouse.wheel(0, 100);
  await idle(page);
  ok("two wheel notches 0.3 s apart = two steps", (await cur(page)) === b0 + 2, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  await page.mouse.wheel(0, -100); await idle(page);
  ok("wheel up = one step back", (await cur(page)) === b0 - 1, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  for (let i = 0; i < 12; i++) { await page.keyboard.down("ArrowRight"); await page.waitForTimeout(33); }
  await page.keyboard.up("ArrowRight"); await idle(page);
  ok("key held 0.4 s (12 repeats) = one step", (await cur(page)) === b0 + 1, "moved " + ((await cur(page)) - b0));

  await goto(page, b0);
  const t0 = Date.now();
  for (let i = 0; i < 100; i++) { await page.keyboard.down("ArrowRight"); await page.waitForTimeout(30); }
  await page.keyboard.up("ArrowRight"); await idle(page);
  const held = (await cur(page)) - b0;
  ok("key held about 4 s walks on one finished move at a time", held >= 2 && held <= 6, `moved ${held} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  await goto(page, b0);
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(60); await page.keyboard.press("ArrowRight");
  const tA = Date.now(); await idle(page);
  ok("fast double key press = two steps, first move hurried", (await cur(page)) === b0 + 2, `settled after ${Date.now() - tA} ms`);

  await goto(page, b0);
  await page.click("#t-next"); await page.click("#t-next", { delay: 0 }); await page.click("#t-next");
  await idle(page);
  ok("three fast clicks on Next = three steps", (await cur(page)) === b0 + 3, "moved " + ((await cur(page)) - b0));

  await goto(page, b0 + 1);
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(80); await page.keyboard.press("ArrowLeft");
  await idle(page);
  ok("next then back at once returns to the start", (await cur(page)) === b0 + 1);

  for (const k of [["Home", 0], ["End", -1], ["PageUp", -2], ["Space", -1]]) {
    await page.keyboard.press(k[0]); await idle(page);
    const n = await page.evaluate(() => OGTour.steps.length), c = await cur(page);
    ok(`key ${k[0]}`, c === (k[1] < 0 ? n + k[1] : k[1]), "at step " + c + " of " + n);
  }

  // resize in the middle of a camera move
  await goto(page, b0);
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1180, height: 760 });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await idle(page); await page.waitForTimeout(500);
  const geo = await page.evaluate(() => {
    const s = OGTour.state(), w = document.querySelector(".t-slot[style*='visible'] .t-world"), sc = document.getElementById("t-screen").getBoundingClientRect();
    const m = new DOMMatrix(getComputedStyle(w).transform), f = new DOMMatrix(getComputedStyle(w.parentNode).transform);
    return { rect: s.rect, k: m.a, tx: m.e, ty: m.f, fit: f.a, sw: sc.width, sh: sc.height, left: sc.left, top: sc.top };
  });
  const expectK = 1280 / geo.rect.w, onPx = Math.abs(geo.left * 2 - Math.round(geo.left * 2)) < 1e-3 && Math.abs(geo.top * 2 - Math.round(geo.top * 2)) < 1e-3;
  const dev = geo.rect.x * geo.k * geo.fit * 2;
  ok("resize during a move: camera ends on the new layout's target", Math.abs(geo.k - expectK) < 1e-3 && Math.abs(geo.tx + geo.rect.x * geo.k) < 0.01, `screen ${geo.sw}x${geo.sh}, scale ${geo.k.toFixed(3)}`);
  ok("screen and camera sit on whole device pixels", onPx && Math.abs(dev - Math.round(dev)) < 0.02, `screen at ${geo.left},${geo.top}; camera x = ${dev.toFixed(3)} device px`);
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(600);

  // deep link, reload, back / forward
  const base = page.url().split("#")[0];
  await page.goto(base + "#leads/2"); await page.reload(); await idle(page);
  const dl = await page.evaluate(() => ({ h: OGTour.steps[OGTour.state().cur].hash, body: document.getElementById("t-body").textContent, addr: document.getElementById("t-addr-text").textContent }));
  ok("deep link #leads/2 survives a reload", dl.h === "leads/2" && dl.body.length > 10 && /leads/.test(dl.addr), dl.addr);
  await page.click(".t-rail__dot[data-scene='3']"); await idle(page);
  const afterJump = await page.evaluate(() => OGTour.steps[OGTour.state().cur].hash);
  await page.goBack(); await idle(page); await page.waitForTimeout(300); await idle(page);
  const afterBack = await page.evaluate(() => OGTour.steps[OGTour.state().cur].hash);
  await page.goForward(); await idle(page); await page.waitForTimeout(300); await idle(page);
  const afterFwd = await page.evaluate(() => OGTour.steps[OGTour.state().cur].hash);
  ok("rail jump, Back, Forward", afterJump === "field-map" && afterBack === "leads/2" && afterFwd === "field-map", `${afterJump} -> ${afterBack} -> ${afterFwd}`);
  await page.keyboard.press("ArrowRight"); await idle(page);
  const hist = await page.evaluate(() => location.hash);
  ok("stepping updates the hash", hist === "#field-map/2", hist);

  // keyboard only: focus order
  await page.goto(base); await page.reload(); await idle(page);
  const order = [];
  for (let i = 0; i < 9; i++) { await page.keyboard.press("Tab"); order.push(await page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName).toString().split(" ")[0] : "?"; })); }
  ok("keyboard: focus order", order[0] === "t-skip" && order.includes("t-auto") && order.some((x) => /t-btn/.test(x)), order.join(" > "));
  await page.focus(".t-cta"); await page.keyboard.press("Enter"); await idle(page);
  ok("keyboard: Enter on Start begins the tour", (await cur(page)) === 1);
  const live = await page.evaluate(() => { const r = document.querySelector("[aria-live]"); return r.getAttribute("aria-live") + " / " + r.textContent.trim().slice(0, 40); });
  const alts = await page.evaluate(() => Array.from(document.querySelectorAll(".t-pic")).map((i) => i.alt));
  ok("aria-live caption and picture alt text", /^polite/.test(live) && alts.length > 0 && alts.every((a) => a.length > 10), live + " | alt: " + alts[0]);

  // long tasks and frame pacing during a push-in and a scene change (real time)
  const pace = await page.evaluate(async () => {
    const long = []; const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))); try { po.observe({ entryTypes: ["longtask"] }); } catch (e) {}
    const gaps = []; let last = performance.now(), on = true;
    (function tick(t) { gaps.push(t - last); last = t; if (on) requestAnimationFrame(tick); })(performance.now());
    for (let i = 0; i < 4; i++) { OGTour.step(1); await new Promise((r) => { const w = () => (OGTour.state().busy ? setTimeout(w, 50) : r()); setTimeout(w, 100); }); }
    on = false; po.disconnect();
    gaps.sort((a, b) => b - a);
    return { long, worst: gaps.slice(0, 3).map((g) => Math.round(g)), frames: gaps.length };
  });
  ok("no long tasks (over 50 ms) during four transitions", pace.long.length === 0, `long tasks: [${pace.long.join(", ")}] ms; worst frame gaps ${pace.worst.join(", ")} ms over ${pace.frames} frames (headless, software drawing)`);
  const anims = await page.evaluate(async () => {
    OGTour.step(1); await new Promise((r) => setTimeout(r, 500));
    const props = new Set(); document.getAnimations().forEach((a) => { const k = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : []; k.forEach((f) => Object.keys(f).forEach((p) => { if (!["offset", "easing", "composite", "computedOffset"].includes(p)) props.add(p); })); });
    return [...props];
  });
  await idle(page);
  ok("only transform and opacity animate", anims.every((p) => p === "transform" || p === "opacity"), anims.join(", "));
  ok("no page errors (desktop)", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();

  /* ── reduced motion ── */
  ({ browser, page, errors } = await open({ ...o, vw: 1440, vh: 900, dpr: 2, reduce: true }));
  await goto(page, b0);
  const rm = await page.evaluate(async () => {
    OGTour.step(1); await new Promise((r) => setTimeout(r, 250));
    const moving = document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.classList.contains("t-world")).length;
    const scaled = document.getAnimations().some((a) => a.effect.getKeyframes().some((f) => f.transform && /scale\((?!1\))/.test(f.transform)));
    return { moving, scaled };
  });
  await idle(page);
  ok("reduced motion: no camera travel, cross-fades only", rm.moving === 0 && !rm.scaled && (await cur(page)) === b0 + 1, JSON.stringify(rm));
  await browser.close();

  /* ── phone, touch ── */
  ({ browser, page, errors } = await open({ ...o, vw: 390, vh: 844, dpr: 3, touch: true, mobile: true }));
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (x0, y0, x1, y1) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }] }); await page.waitForTimeout(12); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await goto(page, b0);
  const lay = await page.evaluate(() => { const s = OGTour.state().layout; return { mode: s.mode, sw: s.frame.sw, sh: s.frame.sh, over: document.documentElement.scrollWidth > innerWidth, capBottom: document.getElementById("t-cap").getBoundingClientRect().bottom, vh: innerHeight }; });
  ok("phone layout 390 x 844", lay.mode === "phone" && !lay.over && lay.capBottom <= lay.vh + 1, JSON.stringify(lay));
  await swipe(200, 560, 200, 380); await idle(page);
  ok("phone: swipe up = next", (await cur(page)) === b0 + 1, "moved " + ((await cur(page)) - b0));
  await swipe(200, 380, 200, 600); await idle(page);
  ok("phone: swipe down = back", (await cur(page)) === b0);
  await swipe(300, 400, 120, 410); await idle(page);
  ok("phone: swipe left = next", (await cur(page)) === b0 + 1);
  await page.touchscreen.tap(195, 300); await idle(page);
  ok("phone: tap = next", (await cur(page)) === b0 + 2, "at " + (await cur(page)));
  const pd = await page.evaluate(() => { const d = document.querySelector(".t-slot[style*='visible'] .t-det"); return d ? d.currentSrc.split("/").pop() : null; });
  ok("phone: push-in uses the phone detail crop", !!pd && /p-\d+\./.test(pd), String(pd));
  ok("no page errors (phone)", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();

  /* ── weight of the shell ── */
  const root = path.resolve(__dirname, "../..");
  const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(root, f))).length;
  const files = ["os/tour_admin.html", "os/assets/js/tour.js", "os/assets/css/tour.css"];
  const sizes = files.map((f) => `${path.basename(f)} ${(fs.statSync(path.join(root, f)).size / 1024).toFixed(1)} KB (${(gz(f) / 1024).toFixed(1)} KB gzip)`);
  const total = files.reduce((n, f) => n + gz(f), 0);
  ok("page shell under 40 KB gzip (before fonts and pictures)", total < 40 * 1024, sizes.join("; ") + `; total ${(total / 1024).toFixed(1)} KB gzip`);

  console.log(out.join("\n"));
  console.log(`\n${out.filter((l) => l.startsWith("PASS")).length} passed, ${out.filter((l) => l.startsWith("FAIL")).length} failed`);
})().catch((e) => { console.log(out.join("\n")); console.error(e); process.exit(1); });
