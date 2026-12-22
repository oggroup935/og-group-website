#!/usr/bin/env node
// The "Sources and notes" dialog of a tour: opens from the opening card and the closing card, the tour does not move under it,
// it closes with Escape, its button and a click beside it.   node tools/check/tour-notes.cjs <tour> [outdir]   (preview server on 4480)
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const tour = process.argv[2] || "admin", out = process.argv[3] || require("path").join(require("os").tmpdir(), "og-tour-notes");
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const sizes = [[1440, 900, false], [1366, 625, false], [1280, 600, false], [390, 664, true], [375, 548, true], [844, 390, true]];
  let bad = 0;
  for (const [vw, vh, mobile] of sizes) {
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const page = await context.newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(`http://localhost:4480/os/tour_${tour}.html`);
    const idle = async () => { await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 45000 }); await page.waitForTimeout(900); };
    await idle();
    const tag = `${tour}-${vw}x${vh}`;
    const card = await page.evaluate(() => { const c = document.getElementById("t-card"); return { tall: c.getAttribute("data-tall"), scroll: c.getAttribute("data-scroll"), sh: c.scrollHeight, ch: c.clientHeight }; });
    await page.screenshot({ path: path.join(out, tag + "-1-intro.png") });
    const btn = page.locator(".t-notes-open").first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(500);
    const open1 = await page.evaluate(() => document.getElementById("t-notes").open);
    await page.screenshot({ path: path.join(out, tag + "-2-notes.png") });
    const box = await page.evaluate(() => { const d = document.getElementById("t-notes"), r = d.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), sh: d.scrollHeight, ch: d.clientHeight, top: Math.round(r.top), left: Math.round(r.left) }; });
    const cur0 = await page.evaluate(() => OGTour.state().cur);
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("Space"); await page.mouse.wheel(0, 400);
    await page.waitForTimeout(700);
    const cur1 = await page.evaluate(() => OGTour.state().cur);
    await page.keyboard.press("Escape"); await page.waitForTimeout(450);
    const open2 = await page.evaluate(() => document.getElementById("t-notes").open);
    const focusBack = await page.evaluate(() => document.activeElement && document.activeElement.className);
    // again: close with the button
    await btn.click(); await page.waitForTimeout(450);
    await page.locator("#t-notes-close").click(); await page.waitForTimeout(450);
    const open3 = await page.evaluate(() => document.getElementById("t-notes").open);
    // again: close with a click beside the sheet
    await btn.click(); await page.waitForTimeout(450);
    await page.mouse.click(4, vh - 4); await page.waitForTimeout(450);
    const open4 = await page.evaluate(() => document.getElementById("t-notes").open);
    const cur2 = await page.evaluate(() => OGTour.state().cur);
    // the tour still works afterwards
    await page.keyboard.press("ArrowRight"); await idle();
    const cur3 = await page.evaluate(() => OGTour.state().cur);
    const ok = open1 && cur1 === cur0 && !open2 && !open3 && !open4 && cur2 === cur0 && cur3 === cur0 + 1 && !errs.length;
    if (!ok) bad++;
    console.log(`${ok ? "ok " : "BAD"} ${tag} card tall=${card.tall} scroll=${card.scroll} ${card.sh}/${card.ch} | dialog ${box.w}x${box.h} at ${box.left},${box.top} scroll ${box.sh}/${box.ch} | open ${open1} stays ${cur0}->${cur1} esc ${!open2} focus "${focusBack}" btn ${!open3} beside ${!open4} next ${cur2}->${cur3} errors ${errs.length}`);
    await context.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
