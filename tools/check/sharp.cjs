#!/usr/bin/env node
/**
 * Two proofs on one push-in beat, at 2x device scale:
 *  1. SHARPNESS: the settled screen, pixel for pixel, against the same rectangle cut from the PNG master.
 *  2. NO SHIFT:  the screen with the sharp crop shown and with it hidden (scaled base only): the offset between the two.
 *   node tools/check/sharp.cjs --hash lobby/3 --master /home/user/demo-env/capture/out/_engine-test/01-lobby.png --mdpr 4
 *   options: --vw 1640 --vh 1060 --dpr 2 --out /tmp/sharp   (writes <out>-eye.png: master | page | base only, at 200%)
 */
const { sharp, args, open } = require("./lib.cjs");
(async () => {
  const o = args(), out = o.out || "/tmp/sharp", mdpr = +(o.mdpr || 4);
  const { browser, page, errors } = await open({ vw: 1640, vh: 1060, dpr: 2, ...o });
  const info = await page.evaluate(() => {
    const s = OGTour.state(), r = document.getElementById("t-screen").getBoundingClientRect();
    const det = document.querySelector(".t-slot[style*='visible'] .t-det"), pic = document.querySelector(".t-slot[style*='visible'] .t-pic");
    return { rect: s.rect, screen: { x: r.x, y: r.y, width: r.width, height: r.height }, dpr: devicePixelRatio, det: det && det.currentSrc, pic: pic && pic.currentSrc, frame: s.layout.frame };
  });
  console.log("camera rect (layout px):", JSON.stringify(info.rect), "\nscreen (css px):", JSON.stringify(info.screen), "\nbase:", info.pic, "\ndetail:", info.det);
  const hide = (v) => page.evaluate((v) => { document.getElementById("t-hl").style.visibility = "hidden"; document.getElementById("t-credit").style.visibility = "hidden"; document.querySelectorAll(".t-det").forEach((d) => (d.style.visibility = v ? "hidden" : "visible")); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, v);
  await hide(false);
  const withDet = await page.screenshot({ clip: info.screen, type: "png" });
  await hide(true);
  const baseOnly = await page.screenshot({ clip: info.screen, type: "png" });
  await hide(false);
  const m = await sharp(withDet).metadata(), W = m.width, H = m.height;
  // the same rectangle from the master, brought to the screenshot's size
  const r = info.rect, ex = { left: Math.round(r.x * mdpr), top: Math.round(r.y * mdpr), width: Math.round(r.w * mdpr), height: Math.round(r.h * mdpr) };
  let master = sharp(o.master).extract(ex);
  const oneToOne = ex.width === W && ex.height === H;
  if (!oneToOne) master = master.resize({ width: W, height: H, fit: "fill", kernel: "lanczos3" });
  const mBuf = await master.png().toBuffer();
  const raw = async (b) => sharp(b).removeAlpha().raw().toBuffer();
  const [A, B, M] = [await raw(withDet), await raw(baseOnly), await raw(mBuf)];
  // compare the inside only: the screen's rounded bottom corners are not part of the picture
  const stat = (x, y) => { let s = 0, s2 = 0, mx = 0, n = 0; for (let r = 40; r < H - 40; r++) for (let c = 40 * 3; c < (W - 40) * 3; c++) { const i = r * W * 3 + c, d = Math.abs(x[i] - y[i]); s += d; s2 += d * d; n++; if (d > mx) mx = d; } return { meanAbs: +(s / n).toFixed(3), psnr: +(10 * Math.log10((255 * 255) / (s2 / n))).toFixed(1), max: mx }; };
  // edge energy: mean absolute horizontal gradient (how crisp the text edges are)
  const edge = (x) => { let s = 0, n = 0; for (let y = 0; y < H; y += 2) for (let c = 0; c < W - 1; c++) { const i = (y * W + c) * 3; s += Math.abs(x[i] - x[i + 3]); n++; } return +(s / n).toFixed(3); };
  console.log(`\n1. SHARPNESS  screen ${W}x${H} device px; master rectangle ${ex.width}x${ex.height} px (${oneToOne ? "1:1, no resampling" : "resampled to the screen size"})`);
  console.log("   page (with sharp crop) vs master:", JSON.stringify(stat(A, M)));
  console.log("   page (scaled base only) vs master:", JSON.stringify(stat(B, M)));
  console.log(`   edge energy  master ${edge(M)}   page ${edge(A)}   base only ${edge(B)}   (page / master = ${(edge(A) / edge(M)).toFixed(3)})`);
  // 2. offset between "with crop" and "base only": blur both alike, then find the best whole-pixel shift and a sub-pixel estimate
  const g = async (b) => sharp(b).greyscale().blur(2).raw().toBuffer();
  const [GA, GB] = [await g(withDet), await g(baseOnly)];
  const ssd = (dx, dy) => { let s = 0, n = 0; for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) { const d = GA[y * W + x] - GB[(y + dy) * W + (x + dx)]; s += d * d; n++; } return s / n; };
  let best = { v: Infinity };
  const grid = {};
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const v = ssd(dx, dy); grid[dx + "," + dy] = v; if (v < best.v) best = { v, dx, dy }; }
  const sub = (a, b, c) => (a - c) / (2 * (a - 2 * b + c) || 1);
  const sx = Math.abs(best.dx) < 3 ? best.dx + sub(grid[best.dx - 1 + "," + best.dy], best.v, grid[best.dx + 1 + "," + best.dy]) : best.dx;
  const sy = Math.abs(best.dy) < 3 ? best.dy + sub(grid[best.dx + "," + (best.dy - 1)], best.v, grid[best.dx + "," + (best.dy + 1)]) : best.dy;
  console.log(`\n2. NO SHIFT   best whole-pixel offset between "sharp crop shown" and "base only": dx=${best.dx} dy=${best.dy} device px; sub-pixel estimate dx=${sx.toFixed(3)} dy=${sy.toFixed(3)}`);
  console.log(`   (mismatch at 0,0: ${grid["0,0"].toFixed(2)}; at 1,0: ${grid["1,0"].toFixed(2)}; at 0,1: ${grid["0,1"].toFixed(2)})`);
  // eye sheet at 200%: an area with text
  const ax = Math.round(W * +(o.ax || 0.30)), ay = Math.round(H * +(o.ay || 0.42)), aw = 420, ah = 150;
  const cut = async (b, name) => {
    const z = await sharp(b).extract({ left: ax, top: ay, width: aw, height: ah }).resize({ width: aw * 2, kernel: "nearest" }).png().toBuffer();
    const lab = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="22"><rect width="300" height="22" fill="#000"/><text x="6" y="16" font-family="monospace" font-size="14" fill="#fff">${name}</text></svg>`);
    return [z, lab];
  };
  const parts = [await cut(mBuf, "PNG master (same rectangle)"), await cut(withDet, "the page at 2x (200%)"), await cut(baseOnly, "scaled base only (crop hidden)")];
  await sharp({ create: { width: aw * 2, height: parts.length * (ah * 2 + 6), channels: 3, background: "#444" } })
    .composite(parts.flatMap(([z, lab], i) => [{ input: z, left: 0, top: i * (ah * 2 + 6) }, { input: lab, left: 0, top: i * (ah * 2 + 6) }])).png().toFile(out + "-eye.png");
  console.log("\neye sheet: " + out + "-eye.png" + (errors.length ? "\nERRORS:\n " + errors.join("\n ") : "\nno page errors"));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
