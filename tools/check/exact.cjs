#!/usr/bin/env node
/**
 * Is the settled screen a pixel-exact copy of the encoded picture (no resampling by the browser)?
 *   node tools/check/exact.cjs --hash market/3 --vw 1800 --vh 960          (push-in: against the detail crop)
 *   node tools/check/exact.cjs --hash lobby --vw 1800 --vh 960             (overview: against the base picture)
 * Compares the screenshot at 2x with the AVIF file the page loaded, decoded by sharp, cut to the camera rectangle.
 */
const path = require("path");
const { sharp, args, open } = require("./lib.cjs");
(async () => {
  const o = args();
  const { browser, page } = await open({ vw: 1800, vh: 960, dpr: 2, ...o });
  const info = await page.evaluate(() => {
    const s = OGTour.state(), r = document.getElementById("t-screen").getBoundingClientRect();
    document.getElementById("t-hl").style.visibility = "hidden"; document.getElementById("t-credit").style.visibility = "hidden";
    const pic = (sel) => { const e = document.querySelector(".t-slot[style*='visible'] " + sel); return e ? { src: e.currentSrc, x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: parseFloat(e.style.width), nw: e.naturalWidth } : null; };
    return { rect: s.rect, screen: { x: r.x, y: r.y, width: r.width, height: r.height }, det: pic(".t-det"), base: pic(".t-pic") };
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (o.settle) await page.evaluate(() => {                       // experiment: end the crop's lingering fade and every will-change, so the browser paints at the final scale
    document.querySelectorAll('.t-det, .t-pic, .t-slot, #t-screen, #t-screen *').forEach((d) => { d.getAnimations().forEach((an) => an.cancel()); d.style.willChange = 'auto'; });
    document.querySelectorAll('.t-slot[style*="visible"] .t-det').forEach((d) => { d.style.opacity = '1'; });
  });
  await page.waitForTimeout(+(o.wait || 1200));               // the sharp crop fades in after the move has ended: wait for it
  const shot = await page.screenshot({ clip: info.screen, type: "png" });
  const m = await sharp(shot).metadata(), W = m.width, H = m.height;
  const use = info.det || info.base, file = path.join(__dirname, "../..", new URL(use.src).pathname);
  const k = use.nw / use.w;                                  // file pixels per layout px
  const onScreen = W / info.rect.w;                          // device pixels per layout px
  const ex = { left: Math.round((info.rect.x - use.x) * k), top: Math.round((info.rect.y - use.y) * k), width: Math.round(info.rect.w * k), height: Math.round(info.rect.h * k) };
  console.log(`${info.det ? "detail crop" : "base picture"} ${path.basename(file)}: ${k.toFixed(3)} file px per layout px; screen shows ${onScreen.toFixed(3)} device px per layout px`);
  if (Math.abs(k - onScreen) > 0.001) { console.log("not a 1:1 case (the browser must resample): skip the exact comparison"); await browser.close(); return; }
  const A = await sharp(shot).removeAlpha().raw().toBuffer(), B = await sharp(file).extract(ex).removeAlpha().raw().toBuffer();
  /* the player may move the camera by a few whole pixels against the rectangle it reports (pixel snapping):
     look for the whole-pixel offset where the two agree best, then compare everything at that offset */
  const cx0 = Math.floor(W / 2) - 400, cy0 = Math.floor(H / 2) - 250, R = 8;
  let best = { e: Infinity, dx: 0, dy: 0 };
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    let e = 0;
    for (let y = cy0; y < cy0 + 500; y += 2) for (let x = cx0; x < cx0 + 800; x += 2) { const i = (y * W + x) * 3, j = ((y + dy) * W + x + dx) * 3; e += Math.abs(A[i + 1] - B[j + 1]); }
    if (e < best.e) best = { e, dx, dy };
  }
  let mx = 0, n1 = 0, n2 = 0, cnt = 0;
  for (let y = 24; y < H - 24; y++) for (let x = 24; x < W - 24; x++) for (let c = 0; c < 3; c++) { const d = Math.abs(A[(y * W + x) * 3 + c] - B[((y + best.dy) * W + x + best.dx) * 3 + c]); if (d > mx) mx = d; if (d > 1) n1++; if (d > 3) n2++; cnt++; }
  { let x0 = W, y0 = H, x1 = -1, y1 = -1, big = 0; for (let y = 24; y < H - 24; y++) for (let x = 24; x < W - 24; x++) { const d = Math.abs(A[(y * W + x) * 3 + 1] - B[((y + best.dy) * W + x + best.dx) * 3 + 1]); if (d > 24) { big++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (big) console.log(`differences over 24 of 255: ${big} pixels, all inside x ${x0}..${x1}, y ${y0}..${y1} of the ${W}x${H} screen`); }
  console.log(`best whole-pixel offset between the screen and the file's rectangle: dx=${best.dx} dy=${best.dy} device px`);
  console.log(`screen vs decoded file, ${W}x${H}: worst channel difference ${mx} of 255; ${((n1 / cnt) * 100).toFixed(3)}% of values differ by more than 1; ${((n2 / cnt) * 100).toFixed(4)}% by more than 3`);
  console.log(mx <= 3 ? "PIXEL-EXACT: the browser shows the file's own pixels, unscaled" + (best.dx || best.dy ? " (camera " + best.dx + "," + best.dy + " px off the reported rectangle)" : " and unshifted") : "NOT exact: look for a fractional offset or a scale");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
