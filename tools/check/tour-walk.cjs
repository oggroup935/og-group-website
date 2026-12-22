#!/usr/bin/env node
// Plain step-by-step walk of a tour page, as contact sheets + a report on the words in the frame bar.
//   node tools/check/tour-walk.cjs --url http://localhost:4480/os/tour_admin.html --out /tmp/walk/admin [--vw 1440 --vh 900] [--mobile] [--tile 640 --cols 3 --rows 4] [--from 0 --to 999] [--full dir]
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const { BAR_FIT } = require("./bar-fit.cjs");
let sharp; try { sharp = require("sharp"); } catch { sharp = require("/home/user/demo-env/node_modules/sharp"); }
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
(async () => {
  const vw = +(o.vw || (o.mobile ? 390 : 1440)), vh = +(o.vh || (o.mobile ? 844 : 900));
  const tile = +(o.tile || (o.mobile ? 390 : 640)), cols = +(o.cols || (o.mobile ? 5 : 3)), rows = +(o.rows || (o.mobile ? 2 : 4));
  const out = o.out || "/tmp/walk/out"; fs.mkdirSync(out, { recursive: true });
  if (o.full) fs.mkdirSync(o.full, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: +(o.dpr || 1), hasTouch: !!o.mobile, isMobile: !!o.mobile });
  await context.addInitScript(BAR_FIT);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => errors.push("failed: " + r.url()));
  await page.goto(o.url);
  const idle = async () => { await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 45000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  await idle();
  const n = await page.evaluate(() => OGTour.steps.length), from = +(o.from || 0), to = Math.min(n - 1, +(o.to || 9999));
  const tiles = [], bad = []; let shortChap = 0, offChap = 0;
  for (let i = from; i <= to; i++) {
    if (i > 0 || from > 0) { await page.evaluate((i) => OGTour.go(i), i); await idle(); }
    await page.waitForTimeout(+(o.wait || 900));
    const st = await page.evaluate(() => {
      const s = OGTour.steps[OGTour.state().cur], q = (id) => document.getElementById(id), cs = (el) => el ? getComputedStyle(el).visibility : "none";
      const ad = q("t-addr-text");
      const D = window.__td || (window.__td = JSON.parse(q("tour-data").textContent)), full = s.type === "beat" ? D.scenes[s.scene].address || "" : "";
      const bar = ad && s.type === "beat" ? window.__barFit(ad.parentElement, full) : null;
      /* the chapter line over the caption: whole, or the chapter's name alone where the line has no room, never cut with dots */
      const chEl = q("t-chapter"), chName = s.type === "beat" ? D.chapters[D.scenes[s.scene].ch].title : "";
      const cutOf = (el) => { if (!el || !el.getClientRects().length) return false; const room = parseFloat(getComputedStyle(el).width), f = el.style.flex; el.style.flex = "none"; const need = parseFloat(getComputedStyle(el).width); el.style.flex = f; return need > room + 0.01 || el.scrollWidth > el.clientWidth; };
      /* a line that is left out (hidden) is right only where even the chapter's name alone has no room beside the count */
      const nameFits = () => { const t = chEl.textContent; chEl.hidden = false; chEl.textContent = chName; const fit = !cutOf(chEl); chEl.textContent = t; chEl.hidden = true; return fit; };
      const chap = s.type === "beat" && chEl ? { text: chEl.textContent, cut: cutOf(chEl), off: chEl.hidden, offWrong: chEl.hidden && nameFits(), short: !chEl.hidden && chEl.textContent === chName, ok: chEl.textContent === chName || chEl.textContent === "Chapter " + (D.scenes[s.scene].ch + 1) + " · " + chName } : null;
      return { hash: s.hash || "intro", type: s.type, addr: ad ? ad.textContent : "", bar, chap, vis: cs(ad), tag: cs(q("t-tag")), credit: cs(q("t-credit")), creditTxt: q("t-credit") ? q("t-credit").textContent : "" };
    });
    const r = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    const buf = Buffer.from(r.data, "base64");
    if (o.full) fs.writeFileSync(path.join(o.full, String(i).padStart(2, "0") + "-" + st.hash.replace(/\//g, "_") + ".jpg"), buf);
    let flag = "";
    if (st.type === "beat") {
      if (st.vis !== "visible") flag += " ADDR-" + st.vis;
      if (!st.addr) flag += " ADDR-EMPTY";
      if (st.bar && st.bar.cut) flag += " ADDR-CUT";                       // cut with dots: the bar shows it whole, or its host alone
      else if (st.bar && !st.bar.ok) flag += " ADDR-SHORT";                // the bar has room for more than it shows
      if (st.chap && (st.chap.cut || !st.chap.ok)) flag += " CHAPTER-" + (st.chap.cut ? "CUT" : "WORDS");
      if (st.chap && st.chap.offWrong) flag += " CHAPTER-LEFT-OUT-WITH-ROOM";
      if (st.chap && st.chap.short) shortChap++;
      if (st.chap && st.chap.off) offChap++;
      if (st.tag !== "visible") flag += " TAG-" + st.tag;
      if (st.creditTxt && st.credit !== "visible") flag += " CREDIT-" + st.credit;
    }
    if (flag) bad.push(i + " " + st.hash + flag);
    const tb = await sharp(buf).resize({ width: tile }).jpeg({ quality: 82 }).toBuffer();
    tiles.push({ label: i + " · " + st.hash + flag, buf: tb, h: Math.round(vh * tile / vw) });
  }
  const per = cols * rows, lab = 22, pad = 6;
  for (let s = 0; s * per < tiles.length; s++) {
    const part = tiles.slice(s * per, (s + 1) * per), th = part[0].h;
    const W = pad + cols * (tile + pad), H = pad + Math.ceil(part.length / cols) * (th + lab + pad);
    const comp = [];
    part.forEach((t, k) => {
      const x = pad + (k % cols) * (tile + pad), y = pad + Math.floor(k / cols) * (th + lab + pad);
      const esc = t.label.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${lab}"><rect width="100%" height="100%" fill="#111"/><text x="6" y="16" font-family="sans-serif" font-size="14" fill="#fff">${esc}</text></svg>`), left: x, top: y });
      comp.push({ input: t.buf, left: x, top: y + lab });
    });
    const f = path.join(out, "sheet-" + String(s + 1).padStart(2, "0") + ".jpg");
    await sharp({ create: { width: W, height: H, channels: 3, background: "#333" } }).composite(comp).jpeg({ quality: 80 }).toFile(f);
    console.log(f, part.length, "steps", W + "x" + H);
  }
  console.log("steps walked:", tiles.length, "of", n, "| words problems:", bad.length ? "\n  " + bad.join("\n  ") : "none");
  console.log("chapter line: the chapter's name alone on", shortChap, "steps (no room for the whole line there), left out on", offChap, "steps (no room for the name either)");
  console.log(errors.length ? "ERRORS:\n " + [...new Set(errors)].slice(0, 12).join("\n ") : "no page errors, no failed requests");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
