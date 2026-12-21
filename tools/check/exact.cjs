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
  const shot = await page.screenshot({ clip: info.screen, type: "png" });
  const m = await sharp(shot).metadata(), W = m.width, H = m.height;
  const use = info.det || info.base, file = path.join(__dirname, "../..", new URL(use.src).pathname);
  const k = use.nw / use.w;                                  // file pixels per layout px
  const onScreen = W / info.rect.w;                          // device pixels per layout px
  const ex = { left: Math.round((info.rect.x - use.x) * k), top: Math.round((info.rect.y - use.y) * k), width: Math.round(info.rect.w * k), height: Math.round(info.rect.h * k) };
  console.log(`${info.det ? "detail crop" : "base picture"} ${path.basename(file)}: ${k.toFixed(3)} file px per layout px; screen shows ${onScreen.toFixed(3)} device px per layout px`);
  if (Math.abs(k - onScreen) > 0.001) { console.log("not a 1:1 case (the browser must resample): skip the exact comparison"); await browser.close(); return; }
  const A = await sharp(shot).removeAlpha().raw().toBuffer(), B = await sharp(file).extract(ex).removeAlpha().raw().toBuffer();
  let mx = 0, n1 = 0, n2 = 0, cnt = 0;
  for (let y = 24; y < H - 24; y++) for (let x = 24 * 3; x < (W - 24) * 3; x++) { const i = y * W * 3 + x, d = Math.abs(A[i] - B[i]); if (d > mx) mx = d; if (d > 1) n1++; if (d > 3) n2++; cnt++; }
  console.log(`screen vs decoded file, ${W}x${H}: worst channel difference ${mx} of 255; ${((n1 / cnt) * 100).toFixed(3)}% of values differ by more than 1; ${((n2 / cnt) * 100).toFixed(4)}% by more than 3`);
  console.log(mx <= 3 ? "PIXEL-EXACT: the browser shows the file's own pixels, unscaled and unshifted" : "NOT exact: look for a fractional offset or a scale");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
