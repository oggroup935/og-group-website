#!/usr/bin/env node
/* The enlarge button of the tours: the small button in the frame's bar opens the whole screen of the step, large.
 *
 *   NODE_PATH=... node tools/check/tour-zoom.cjs [outdir] [--tours admin,sales,investor] [--sizes 430x719,1440x900] [--dpr 2] [--all]
 *   needs the preview server: node tools/serve.mjs 4480
 *   --dpr: device pixels per CSS pixel of the phone window (2 if not given). With 3, a desktop screen opens 1024 CSS px wide,
 *   which is 3072 device px: more than the 2560 px file holds, so the 3840 px file (encode-shots SETTINGS.zoomPx) must follow.
 *
 * In a phone window and a laptop window, on a handful of steps of each tour (with --all: on every step):
 * 1. the button stands in the frame's bar (in the phone frame: under the screen), whole, beside the tag, and nothing in the bar is cut
 * 2. a press opens the enlarged view: the picture the step shows (its phone capture where the step has one), its sharp file,
 *    larger than the frame showed it; the bar names the screen and says "Sample data"
 * 3. while it is open the tour stands still: arrow keys and the wheel do not change the step
 * 4. the close button closes it, the frame has its picture back, step and address are the same; Back closes it too
 * 5. a click on the picture is still "next step"
 * 6. autoplay stops when it opens; pressed during a move, it opens when the move has landed
 * A still of every opened picture is saved in the out folder.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const { BAR_FIT } = require("./bar-fit.cjs");
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const OUT = args[0] && !args[0].startsWith("--") ? args[0] : "/tmp/og-tour-zoom";
const BASE = process.env.BASE || "http://localhost:4480";
const TOURS = (opt("--tours") || "admin,sales,investor").split(",");
const SIZES = (opt("--sizes") || "430x719,1440x900").split(",").map((s) => s.split("x").map(Number));
const ALL = args.includes("--all");
const DPR = Number(opt("--dpr")) || 2;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
fs.mkdirSync(OUT, { recursive: true });
let bad = 0, good = 0;
const ok = (cond, msg) => { if (cond) good++; else { bad++; console.log("FAIL " + msg); } return cond; };
const near = (a, b, t) => Math.abs(a - b) <= t;

const settle = async (page) => { for (let i = 0; i < 200; i++) { if (!(await page.evaluate(() => window.OGTour.state().busy))) break; await page.waitForTimeout(100); } await page.waitForTimeout(450); };
const go = async (page, i) => { await page.evaluate((i) => window.OGTour.go(i, { push: false }), i); await page.waitForTimeout(120); await settle(page); };
/* the frame, its bar and its button, as they stand */
const frame = (page) => page.evaluate(() => {
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const $ = (id) => document.getElementById(id), z = $("t-zoom"), a = $("t-addr-text"), s = window.OGTour.state();
  const D = window.__td || (window.__td = JSON.parse($("tour-data").textContent)), st = window.OGTour.steps[s.cur], full = st && st.type === "beat" ? D.scenes[st.scene].address || "" : "";
  const slot = [...document.querySelectorAll(".t-slot")].find((e) => getComputedStyle(e).visibility === "visible" && +getComputedStyle(e).opacity > 0.5);
  const img = slot && slot.querySelector(".t-pic");
  return { cur: s.cur, busy: s.busy, kind: $("t-device").getAttribute("data-frame"), dev: R($("t-device")), scr: R($("t-screen")), zoom: R(z), zoomShown: !!z && !z.hidden && getComputedStyle(z).display !== "none" && getComputedStyle($("t-device")).visibility === "visible",
    tag: R($("t-tag")), addr: R(a.parentElement), bar: window.__barFit(a.parentElement, full), src: $("t-screen").classList.contains("zv-src"),
    file: img ? (img.currentSrc || img.src).split("/").pop() : "", rect: s.rect, url: location.href, auto: $("t-auto").getAttribute("aria-pressed"), vw: innerWidth, vh: innerHeight };
});
const viewer = (page, full = "") => page.evaluate((full) => {
  const dg = document.querySelector("dialog.zv"); if (!dg || !dg.open) return { open: false };
  const p = dg.querySelector(".zv-pic"), r = p.getBoundingClientRect(), hi = [...p.querySelectorAll(".zv-hi")].pop();
  return { open: true, x: r.left, y: r.top, w: r.width, h: r.height, file: hi ? hi.currentSrc.split("/").pop() : "", px: hi ? hi.naturalWidth : 0, shown: hi ? hi.classList.contains("is-in") : false,
    top: dg.querySelector(".zv-top").getBoundingClientRect().bottom, bot: dg.querySelector(".zv-bot").getBoundingClientRect().top,
    bar: window.__barFit(dg.querySelector(".zv-top .zv-addr"), full), tag: dg.querySelector(".zv-top .zv-tag").textContent.trim(), credit: dg.querySelector(".zv-credit").textContent.trim() };
}, full);

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  for (const [vw, vh] of SIZES) {
    const phone = vw < 700;
    const dpr = phone ? DPR : 1;
    const ctx = await browser.newContext(phone ? { viewport: { width: vw, height: vh }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, userAgent: UA } : { viewport: { width: vw, height: vh } });
    await ctx.addInitScript(BAR_FIT);
    const press = async (page, sel) => { if (phone) await page.locator(sel).tap(); else await page.locator(sel).click(); };
    for (const tour of TOURS) {
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push(tour + ": " + String(e))); page.on("console", (m) => { if (m.type() === "error") errs.push(tour + ": " + m.text()); });
      page.on("response", (r) => { if (r.status() >= 400) errs.push(r.status() + " " + r.url()); });
      await page.goto(`${BASE}/os/tour_${tour}.html`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => window.OGTour && window.OGTour.state().cur >= 0, null, { timeout: 20000 });
      await settle(page);
      const data = await page.evaluate(() => { const D = JSON.parse(document.getElementById("tour-data").textContent); return { steps: window.OGTour.steps.map((s) => (s.type === "beat" ? { scene: s.scene, beat: s.beat, frame: D.scenes[s.scene].frame, address: D.scenes[s.scene].address, b: D.scenes[s.scene].beats[s.beat] } : { type: s.type })), shots: D.shots }; });
      const beats = data.steps.map((s, i) => ({ ...s, i })).filter((s) => s.b);
      let pick;
      if (ALL) pick = beats;
      else {
        const want = [beats[0], beats.find((s) => s.b.pshot), beats.find((s) => s.b.hl && s.b.mode === "box" && !s.b.pshot), beats.find((s) => s.frame === "phone"), beats.find((s) => data.shots[s.b.shot].h > 1250), beats[Math.floor(beats.length / 2)], beats[beats.length - 1]];
        pick = [...new Map(want.filter(Boolean).map((s) => [s.i, s])).values()].sort((a, b) => a.i - b.i);
      }
      const at = `${vw}x${vh} ${tour}`;
      for (const s of pick) {
        const name = `${at} step ${s.i + 1}`;
        await go(page, s.i);
        let f = await frame(page);
        if (!ok(f.cur === s.i && f.zoomShown && f.zoom && f.zoom.w >= 20, `${name}: the enlarge button is shown`)) continue;
        /* 1. the bar */
        const inBar = f.kind === "phone" ? f.zoom.y >= f.scr.b - 1 && f.zoom.b <= f.dev.b + 1 : f.zoom.b <= f.scr.y + 1 && f.zoom.y >= f.dev.y - 1;
        ok(inBar && f.zoom.x >= f.dev.x && f.zoom.r <= f.dev.r + 0.5, `${name}: the button stands whole in the frame's bar (${f.zoom.x.toFixed(0)}, ${f.zoom.y.toFixed(0)}, ${f.zoom.w.toFixed(0)} x ${f.zoom.h.toFixed(0)})`);
        ok(f.tag.r <= f.zoom.x - 4 && (f.kind === "phone" || f.addr.r <= f.tag.x - 4), `${name}: address, tag and button stand beside each other (address to ${f.addr.r.toFixed(0)}, tag ${f.tag.x.toFixed(0)} to ${f.tag.r.toFixed(0)}, button from ${f.zoom.x.toFixed(0)})`);
        ok(f.bar.ok && f.bar.text.length > 3, `${name}: the address stands whole, or as the site's name alone, and is not cut (shows "${f.bar.text}"${f.bar.cut ? ", CUT" : ""}; room for "${f.bar.want}")`);
        /* 2. it opens */
        const id = f.file.replace(/-\d+\.[0-9a-f]+\.(avif|jpg)$/, ""), shot = data.shots[id];
        const before = f.scr.w / f.rect.w;                       // screen px per layout px, as the step shows the picture
        await press(page, "#t-zoom"); await page.waitForTimeout(1700);
        let v = await viewer(page, s.address);
        if (!ok(v.open, `${name}: the button opens the enlarged view`)) continue;
        /* the file holds the device pixels of the size shown, or it is the largest there is (the larger file follows the first one) */
        const top = shot.widths[shot.widths.length - 1], enough = (q) => q.shown && q.px >= Math.min(q.w * dpr / 1.05, top) - 1;
        for (let i = 0; i < 30 && !enough(v); i++) { await page.waitForTimeout(200); v = await viewer(page, s.address); }
        ok(v.file.startsWith(id + "-") && v.shown && v.px >= Math.min(2560, top) * 0.7, `${name}: it opens the picture the step shows, sharp (${v.file}, ${v.px} px; the step shows ${f.file})`);
        ok(enough(v), `${name}: the file holds the pixels of the size shown (${v.px} px for ${v.w.toFixed(0)} CSS px at ${dpr}x; the largest file is ${top} px)`);
        const whole = v.w <= f.vw - 19 && v.h <= v.bot - v.top - 19;
        ok(whole || v.w / shot.w >= Math.min(before, phone ? 0.6 : 0.9) - 0.01, `${name}: the screen is shown ${whole ? "whole" : "large"} (${(v.w / shot.w).toFixed(2)} of its size; the step showed ${before.toFixed(2)})`);
        ok(v.w >= Math.min(f.vw - 21, shot.w * 0.6) && v.x <= 10.5 + Math.max(0, (f.vw - v.w) / 2) && v.y >= v.top - 0.5 + (v.h > v.bot - v.top ? -1e4 : 0), `${name}: it uses the screen (${v.w.toFixed(0)} x ${v.h.toFixed(0)} px at ${v.x.toFixed(0)}, ${v.y.toFixed(0)})`);
        ok(v.bar.ok && v.bar.text.length > 3 && /^sample data/i.test(v.tag), `${name}: its bar names the screen, not cut (shows "${v.bar.text}"${v.bar.cut ? ", CUT" : ""}; room for "${v.bar.want}") and says "${v.tag}"`);
        f = await frame(page);
        ok(f.src, `${name}: the frame stands empty while its picture is out`);
        await page.screenshot({ path: `${OUT}/${vw}x${vh}-${tour}-${String(s.i + 1).padStart(2, "0")}.jpg`, type: "jpeg", quality: 80 });
        /* 3. the tour stands still */
        if (!phone) {
          await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
          await page.mouse.move(vw / 2, vh / 2); await page.mouse.wheel(0, 300); await page.waitForTimeout(700);
          f = await frame(page);
          ok(f.cur === s.i && !f.busy, `${name}: keys and the wheel do not move the tour while the picture is open (step ${f.cur + 1})`);
        }
        /* 4. closing */
        await press(page, ".zv .zv-x"); await page.waitForTimeout(1000);
        v = await viewer(page); f = await frame(page);
        ok(!v.open && !f.src && f.cur === s.i, `${name}: the close button closes it and the frame has its picture back`);
        const url = f.url;
        await press(page, "#t-zoom"); await page.waitForTimeout(1300);
        ok((await viewer(page)).open, `${name}: it opens a second time`);
        await page.goBack(); await page.waitForTimeout(1000);
        v = await viewer(page); f = await frame(page);
        ok(!v.open && f.url === url && f.cur === s.i && !f.busy, `${name}: Back closes it; step and address stay (${f.url.split("/").pop()})`);
      }
      /* 5. a click on the picture is still "next" */
      const first = pick[0];
      await go(page, first.i);
      let f = await frame(page);
      if (phone) await page.touchscreen.tap(f.scr.x + f.scr.w * 0.5, f.scr.y + f.scr.h * 0.5); else await page.mouse.click(f.scr.x + f.scr.w * 0.5, f.scr.y + f.scr.h * 0.5);
      await page.waitForTimeout(300); await settle(page);
      f = await frame(page);
      ok(f.cur === first.i + 1 && !(await viewer(page)).open, `${at}: a ${phone ? "tap" : "click"} on the picture goes to the next step (${f.cur + 1})`);
      /* 6. autoplay stops; pressed during a move it opens when the move has landed */
      await go(page, first.i);
      await press(page, "#t-auto"); await page.waitForTimeout(300);
      f = await frame(page);
      ok(f.auto === "true", `${at}: autoplay runs`);
      await press(page, "#t-zoom"); await page.waitForTimeout(1500);
      f = await frame(page);
      ok((await viewer(page)).open && f.auto === "false" && f.cur === first.i, `${at}: the button opens the picture and stops autoplay`);
      await press(page, ".zv .zv-x"); await page.waitForTimeout(1000);
      const next = beats.find((s) => s.i > first.i);
      await page.evaluate((i) => window.OGTour.go(i, { push: false }), next.i);
      await page.waitForTimeout(250);
      await page.evaluate(() => document.getElementById("t-zoom").click());
      ok(!(await viewer(page)).open, `${at}: pressed during a move, nothing opens over the moving picture`);
      await settle(page); await page.waitForTimeout(1500);
      f = await frame(page);
      ok((await viewer(page)).open && f.cur === next.i, `${at}: it opens when the move has landed (step ${f.cur + 1})`);
      await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
      ok(!(await viewer(page)).open, `${at}: Escape closes it`);
      await page.close();
      console.log(`${at}: ${pick.length} steps done (${good} ok, ${bad} failed so far)`);
    }
    await ctx.close();
  }
  ok(errs.length === 0, `no page errors (${errs.slice(0, 5).join(" | ")})`);
  await browser.close();
  console.log(`\n${good} checks passed, ${bad} failed. Stills: ${OUT}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
