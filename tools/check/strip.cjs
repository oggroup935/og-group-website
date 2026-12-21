#!/usr/bin/env node
/**
 * Frame strip of one transition, in slow motion, as a contact sheet you can look at.
 *   node tools/check/strip.cjs --hash lobby --do next --frames 16 --out /tmp/strip.jpg
 *   options: --vw 1440 --vh 900 --dpr 2 --slow 0.05 --do next|prev|"go:7"|"key:ArrowRight" --cols 4 --tile 720
 *            --touch --mobile --reduce --full (whole window instead of stage + caption)
 *            --again 300 [--againDir prev]   a second step request 300 ms (animation time) after the first: shows the interrupt rule
 * Prints, per frame, the animation clock and how much the picture changed since the frame before (a spike = a jump).
 */
const { sharp, args, open } = require("./lib.cjs");
(async () => {
  const o = args(), N = +(o.frames || 16), slow = +(o.slow || 0.05), cols = +(o.cols || 4), tileW = +(o.tile || 720);
  const { browser, page, errors } = await open(o);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: slow });
  const clip = o.full ? null : await page.evaluate(() => {
    const a = document.getElementById("t-main").getBoundingClientRect();
    return { x: 0, y: Math.max(0, a.top - 8), width: innerWidth, height: Math.min(innerHeight - a.top + 8, a.height + 8) };
  });
  const act = String(o.do || "next");
  const t0 = await page.evaluate(() => document.timeline.currentTime);
  if (act === "next") await page.evaluate(() => OGTour.step(1));
  else if (act === "prev") await page.evaluate(() => OGTour.step(-1));
  else if (act.startsWith("go:")) await page.evaluate((i) => OGTour.go(i, { push: true }), +act.slice(3));
  else if (act.startsWith("key:")) await page.keyboard.press(act.slice(4));
  if (o.again) await page.evaluate(([ms, d]) => setTimeout(() => OGTour.step(d), ms), [+o.again / slow, o.againDir === "prev" ? -1 : 1]);   // a second input, <again> ms of animation time later
  const total = +(o.ms || 2400), shots = [];
  for (let i = 0; i <= N; i++) {
    const want = (total * i) / N;
    await page.waitForFunction(([t, w]) => document.timeline.currentTime - t >= w, [t0, want], { timeout: 120000 });
    const t = await page.evaluate((t) => document.timeline.currentTime - t, t0);
    const buf = await page.screenshot({ clip: clip || undefined, type: "png" });
    const st = await page.evaluate(() => OGTour.state().busy);
    shots.push({ t, buf, busy: st });
  }
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  // contact sheet + change curve
  const meta = await sharp(shots[0].buf).metadata(), tileH = Math.round((tileW * meta.height) / meta.width);
  const tiles = [], small = [];
  for (const s of shots) {
    tiles.push(await sharp(s.buf).resize({ width: tileW }).jpeg({ quality: 88 }).toBuffer());
    small.push(await sharp(s.buf).resize({ width: 480 }).greyscale().raw().toBuffer());
  }
  const rows = Math.ceil(tiles.length / cols);
  const label = (i) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="26"><rect width="${tileW}" height="26" fill="#000" fill-opacity=".72"/><text x="8" y="18" font-family="monospace" font-size="15" fill="#fff">#${i}  t=${Math.round(shots[i].t)}ms${shots[i].busy ? "" : "  (idle)"}</text></svg>`);
  await sharp({ create: { width: cols * tileW + (cols - 1) * 6, height: rows * tileH + (rows - 1) * 6, channels: 3, background: "#30343c" } })
    .composite(tiles.flatMap((b, i) => [{ input: b, left: (i % cols) * (tileW + 6), top: Math.floor(i / cols) * (tileH + 6) }, { input: label(i), left: (i % cols) * (tileW + 6), top: Math.floor(i / cols) * (tileH + 6) }]))
    .jpeg({ quality: 86 }).toFile(o.out || "/tmp/strip.jpg");
  const curve = small.map((b, i) => { if (!i) return 0; let s = 0; const a = small[i - 1]; for (let k = 0; k < b.length; k++) s += Math.abs(b[k] - a[k]); return +(s / b.length).toFixed(2); });
  console.log("frame change (mean abs difference of 255, frame to frame):\n " + curve.map((c, i) => `#${i}:${c}`).join("  "));
  console.log("sheet: " + (o.out || "/tmp/strip.jpg") + (errors.length ? "\nERRORS:\n " + errors.join("\n ") : "\nno page errors"));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
