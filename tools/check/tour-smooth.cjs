#!/usr/bin/env node
// Smoothness scan: every step change of a tour, sampled every <dt> ms of animation time; prints the change curve and flags jumps.
//   node tools/check/tour-smooth.cjs --url U --out dir [--rate 0.25] [--dt 100] [--vw 1440 --vh 900] [--mobile] [--from 0 --to 999] [--keep 12] [--back]
//   --back walks the same steps the other way (from step to+1 down to step from): a move can be smooth forward and hop backward.
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
let sharp; try { sharp = require("sharp"); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
(async () => {
  const vw = +(o.vw || (o.mobile ? 390 : 1440)), vh = +(o.vh || (o.mobile ? 844 : 900)), rate = +(o.rate || 0.25), dt = +(o.dt || 100), keep = +(o.keep || 12);
  const out = o.out || "/tmp/walk/smooth"; fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: !!o.mobile, isMobile: !!o.mobile });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.goto(o.url);
  const idle = async () => { await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 60000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  await idle();
  await cdp.send("Animation.enable");
  const n = await page.evaluate(() => OGTour.steps.length), from = +(o.from || 0), to = Math.min(n - 2, +(o.to || 9999));
  const back = !!o.back, dir = back ? -1 : 1;
  if (back || from > 0) { await page.evaluate((i) => OGTour.go(i), back ? to + 1 : from); await idle(); await page.waitForTimeout(1500); }
  else await page.waitForTimeout(3500);     // let the entry settle
  const grab = async () => { const r = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 80 }); return Buffer.from(r.data, "base64"); };
  const gray = (buf) => sharp(buf).resize({ width: 360 }).greyscale().raw().toBuffer();
  const rows = [];
  for (let n0 = 0; n0 <= to - from; n0++) {
    const i = back ? to + 1 - n0 : from + n0;
    const names = await page.evaluate(([i, d]) => [OGTour.steps[i].hash || "intro", OGTour.steps[i + d].hash || "intro"], [i, dir]);
    await cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
    const t0 = await page.evaluate(() => document.timeline.currentTime);
    const first = await grab();
    await page.evaluate((d) => OGTour.step(d), dir);
    const frames = [{ t: 0, buf: first }];
    let idleAt = null, k = 1;
    for (;;) {
      const want = k * dt;
      await page.waitForFunction(([t, w]) => document.timeline.currentTime - t >= w, [t0, want], { timeout: 120000 });
      const buf = await grab();
      const st = await page.evaluate(() => ({ busy: OGTour.state().busy, anim: document.getAnimations().filter((x) => x.playState === "running").length }));
      frames.push({ t: want, buf, busy: st.busy });
      if (!st.busy && !st.anim && idleAt == null) idleAt = want;
      if ((idleAt != null && want >= idleAt + 2 * dt) || want >= 4500) break;
      k++;
    }
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    await idle(); await page.waitForTimeout(350);
    const g = []; for (const f of frames) g.push(await gray(f.buf));
    const curve = g.map((b, j) => { if (!j) return 0; let s = 0; const p = g[j - 1]; for (let q = 0; q < b.length; q++) s += Math.abs(b[q] - p[q]); return +(s / b.length).toFixed(2); });
    let total = 0; { const b = g[g.length - 1], p = g[0]; let s = 0; for (let q = 0; q < b.length; q++) s += Math.abs(b[q] - p[q]); total = +(s / b.length).toFixed(2); }
    const peak = Math.max(...curve), at = curve.indexOf(peak) * dt, sum = +curve.reduce((x, y) => x + y, 0).toFixed(1);
    // a "jump": one sample carries a large share of everything that changes, or changes far more than its neighbours
    const nb = curve.map((c, j) => (j > 0 && j < curve.length - 1 ? Math.max(curve[j - 1], curve[j + 1]) : 0));
    let jump = 0; curve.forEach((c, j) => { if (j > 0 && c > 2.5) { const r = c / Math.max(0.6, nb[j]); if (r > jump) jump = r; } });
    rows.push({ i, from: names[0], to: names[1], dur: idleAt, peak, at, sum, total, jump: +jump.toFixed(2), curve, frames });
    // keep memory low: only the frames of the roughest transitions stay
    rows.sort((x, y) => y.peak * (1 + y.jump) - x.peak * (1 + x.jump));
    rows.slice(keep).forEach((r) => { r.frames = null; });
    rows.sort((x, y) => x.i - y.i);
  }
  const lines = rows.map((r) => `${String(r.i).padStart(2)} ${(r.from + " -> " + r.to).padEnd(44)} dur ${String(r.dur).padStart(4)}  peak ${String(r.peak).padStart(5)} @${String(r.at).padStart(4)}  jump x${String(r.jump).padStart(4)}  total ${String(r.total).padStart(5)}  path ${String(r.sum).padStart(6)}  | ${r.curve.slice(1).join(" ")}`);
  fs.writeFileSync(path.join(out, "curves.txt"), lines.join("\n") + "\n");
  const worst = rows.filter((r) => r.frames).sort((x, y) => y.peak * (1 + y.jump) - x.peak * (1 + x.jump));
  let w = 0;
  for (const r of worst) {
    const fr = r.frames, cols = 6, tile = 420, th = Math.round(vh * tile / vw), rws = Math.ceil(fr.length / cols);
    const comp = [];
    for (let j = 0; j < fr.length; j++) {
      const b = await sharp(fr[j].buf).resize({ width: tile }).jpeg({ quality: 80 }).toBuffer();
      const x = (j % cols) * (tile + 4), y = Math.floor(j / cols) * (th + 4);
      comp.push({ input: b, left: x, top: y });
      comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="20"><rect width="150" height="20" fill="#000" fill-opacity=".75"/><text x="5" y="14" font-family="monospace" font-size="12" fill="#fff">t=${fr[j].t} d=${r.curve[j]}</text></svg>`), left: x, top: y });
    }
    const f = path.join(out, `rough-${String(++w).padStart(2, "0")}-${r.i}-${r.to.replace(/\//g, "_")}.jpg`);
    await sharp({ create: { width: cols * (tile + 4), height: rws * (th + 4), channels: 3, background: "#30343c" } }).composite(comp).jpeg({ quality: 82 }).toFile(f);
  }
  const top = [...rows].sort((x, y) => y.peak - x.peak).slice(0, 12).map((r) => `  ${r.i} ${r.from} -> ${r.to}: peak ${r.peak} @${r.at} ms, jump x${r.jump}, dur ${r.dur}`);
  const jumps = rows.filter((r) => r.jump >= 2.2).map((r) => `  ${r.i} ${r.from} -> ${r.to}: jump x${r.jump} (peak ${r.peak} @${r.at} ms)`);
  console.log(`transitions: ${rows.length}\nhighest peaks (change per ${dt} ms, of 255):\n${top.join("\n")}\njumps (one sample far above its neighbours):\n${jumps.join("\n") || "  none"}\n${errors.length ? "ERRORS: " + errors.join("; ") : "no page errors"}`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
