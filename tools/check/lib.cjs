// Shared helpers for the checks. Playwright is the global install; sharp comes from tools/node_modules or the demo env.
const path = require("path");
let sharp;
try { sharp = require(path.join(__dirname, "..", "node_modules", "sharp")); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }
const { chromium } = require("playwright");
function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
  return o;
}
async function open(o) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: +(o.vw || 1440), height: +(o.vh || 900) }, deviceScaleFactor: +(o.dpr || 2),
    hasTouch: !!o.touch, isMobile: !!o.mobile, reducedMotion: o.reduce ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => errors.push("failed: " + r.url()));
  const url = (o.url || "http://localhost:4477/os/tour_admin.html") + (o.hash ? "#" + o.hash : "");
  await page.goto(url);
  await idle(page);
  return { browser, context, page, errors };
}
async function idle(page, timeout = 30000) {
  await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
module.exports = { sharp, chromium, args, open, idle };
