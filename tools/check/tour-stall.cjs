#!/usr/bin/env node
// Stall check: every step change of a tour while each animation frame arrives late (a busy phone, or a tab the visitor left
// and came back to). A step must still come to rest. Found on 22 Dec 2026: a late frame at the start of a move inside a
// screen let the spot's fade end first, and the step then waited for ever (the tour froze).
//   node tools/check/tour-stall.cjs [--base http://127.0.0.1:4480/os/] [--tours admin,sales,investor] [--late 400] [--back]
const { chromium } = require("playwright");
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
(async () => {
  const base = (o.base || "http://127.0.0.1:4480/os/").replace(/\/?$/, "/"), late = +(o.late || 400), dir = o.back ? -1 : 1;
  const browser = await chromium.launch();
  let bad = 0;
  for (const tour of (o.tours || "admin,sales,investor").split(",")) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    const open = async () => {
      await page.goto(`${base}tour_${tour}.html`);
      await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 30000 });
      await cdp.send("Animation.enable"); await cdp.send("Animation.setPlaybackRate", { playbackRate: 3 });
      await page.evaluate((late) => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf(() => setTimeout(() => raf(cb), late)); }, late);
    };
    const idle = (t) => page.waitForFunction(() => !OGTour.state().busy, null, { timeout: t });
    await open();
    const n = await page.evaluate(() => OGTour.steps.length), stuck = [];
    if (dir < 0) { await page.evaluate((i) => OGTour.go(i), n - 1); await idle(30000); }
    for (let k = 0; k < n - 1; k++) {
      const i = dir > 0 ? k : n - 1 - k;
      await page.waitForTimeout(260);                       // the spot has begun to light: the state the fault needed
      await page.evaluate((d) => OGTour.step(d), dir);
      try { await idle(15000); } catch (e) {
        const names = await page.evaluate(([i, d]) => [OGTour.steps[i].hash || "intro", OGTour.steps[i + d].hash || "intro"], [i, dir]);
        stuck.push(`${i} ${names[0]} -> ${names[1]}`);
        await open(); await page.evaluate((j) => OGTour.go(j), i + dir); await idle(30000);
      }
    }
    if (stuck.length || errs.length) bad++;
    console.log(`${stuck.length ? "FAIL" : "ok  "} ${tour}: ${n - 1} step changes ${dir > 0 ? "forward" : "backward"} with frames ${late} ms late, ${stuck.length} never came to rest${errs.length ? ", page errors: " + errs.join(" | ") : ""}`);
    stuck.forEach((s) => console.log("       " + s));
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
