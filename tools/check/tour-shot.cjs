// one or more steps at full size: node tools/check/tour-shot.cjs --url U --steps "a,b/2" --out dir [--vw 1440 --vh 900] [--mobile] [--dpr 1]
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
(async () => {
  const vw = +(o.vw || (o.mobile ? 390 : 1440)), vh = +(o.vh || (o.mobile ? 844 : 900));
  fs.mkdirSync(o.out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: +(o.dpr || 1), hasTouch: !!o.mobile, isMobile: !!o.mobile });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  page.on("pageerror", (e) => console.log("pageerror: " + e.message));
  await page.goto(o.url);
  const idle = async () => { await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 45000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  await idle();
  for (const hsh of String(o.steps).split(",")) {
    const i = await page.evaluate((h) => OGTour.steps.findIndex((s) => (s.hash || "intro") === h), hsh);
    if (i < 0) { console.log("no such step", hsh); continue; }
    await page.evaluate((i) => OGTour.go(i), i); await idle(); await page.waitForTimeout(1100);
    const r = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
    const f = path.join(o.out, hsh.replace(/\//g, "_") + ".jpg");
    fs.writeFileSync(f, Buffer.from(r.data, "base64"));
    const lab = await page.evaluate(() => { const e = document.getElementById("t-kicker"); return e ? e.className + " | " + e.textContent + " | " + Math.round(e.getBoundingClientRect().height) + "px" : ""; });
    console.log(f, "label:", lab);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
