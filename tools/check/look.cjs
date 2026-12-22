#!/usr/bin/env node
/**
 * Still pictures of chosen steps, to look at.
 *   node tools/check/look.cjs --steps "intro,lobby,lobby/2,ch/research,end" --out /tmp/look [--vw 1440 --vh 900 --dpr 2] [--mobile --touch] [--reduce]
 * Writes <out>/<n>-<step>.png (full window) and prints the layout the player chose.
 */
const fs = require("fs");
const { args, open, idle } = require("./lib.cjs");
(async () => {
  const o = args(), dir = o.out || "/tmp/look";
  fs.mkdirSync(dir, { recursive: true });
  const { browser, page, errors } = await open(o);
  const list = String(o.steps || "intro,lobby,lobby/2").split(",");
  let n = 0;
  for (const h of list) {
    const i = await page.evaluate((h) => { const k = OGTour.steps.findIndex((s) => s.hash === (h === "intro" ? "" : h)); return k; }, h);
    if (i < 0) { console.log("no such step: " + h); continue; }
    await page.evaluate((i) => OGTour.go(i), i);
    await idle(page);
    await page.waitForTimeout(+(o.wait || 900));
    const f = `${dir}/${String(++n).padStart(2, "0")}-${h.replace(/\W+/g, "_")}.png`;
    await page.screenshot({ path: f });
    const st = await page.evaluate(() => { const s = OGTour.state(); return { frame: s.layout.frame && { sw: s.layout.frame.sw, sh: s.layout.frame.sh }, mode: s.layout.mode, rect: s.rect, pics: Array.from(document.querySelectorAll(".t-slot[style*='visible'] img")).map((x) => x.currentSrc.split("/").pop()) }; });
    console.log(f, JSON.stringify(st));
  }
  console.log(errors.length ? "ERRORS:\n " + errors.join("\n ") : "no page errors");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
