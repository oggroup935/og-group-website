#!/usr/bin/env node
/* The three pages on a phone, and the enlarged view of every screen frame.
 *
 *   NODE_PATH=... node tools/check/phone-pages.cjs [outdir] [--sizes 430x719,390x664] [--pages index,reps,investors] [--no-desktop]
 *   needs the preview server: node tools/serve.mjs 4480
 *
 * At five phone windows (the visible part of real phones, browser bars taken off):
 * 1. sideways   no page scrolls sideways
 * 2. whole      the lit window, the sales rep screen and the three tour cards show a WHOLE screen: the picture is the whole-screen
 *               file and stands exactly in its frame (nothing of it is cut off)
 * 3. hint       the line that says the pictures open is shown under the first frame
 * 4. enlarge    every frame with data-zoom opens on a tap: the picture that was tapped opens (a phone capture where the frame
 *               shows one), larger than the frame showed the screen, its sharp file arrives, a finger drags it, two fingers
 *               zoom it, the two buttons step it, the X closes it and the page has not moved; Back closes it too and the
 *               address stays; while it is open the page behind does not scroll
 * Then once on a laptop window: a click opens, the wheel moves a tall picture, Ctrl + wheel zooms, a click zooms, Escape closes.
 * A still of every opened picture is saved in the out folder.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const { BAR_FIT } = require("./bar-fit.cjs");
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const OUT = args[0] && !args[0].startsWith("--") ? args[0] : "/tmp/og-phone-pages";
const BASE = process.env.BASE || "http://localhost:4480";
const SIZES = (opt("--sizes") || "360x640,375x548,390x664,412x780,430x719").split(",").map((s) => s.split("x").map(Number));
const PAGES = { index: "/os/", reps: "/os/reps.html", investors: "/os/investors.html" };
const WANT = (opt("--pages") || "index,reps,investors").split(",");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
fs.mkdirSync(OUT, { recursive: true });
let bad = 0, good = 0;
const ok = (cond, msg) => { if (cond) good++; else { bad++; console.log("FAIL " + msg); } return cond; };
const near = (a, b, t) => Math.abs(a - b) <= t;

/* what the open viewer shows */
const viewer = (page, full = "") => page.evaluate((full) => {
  const dg = document.querySelector("dialog.zv"); if (!dg || !dg.open) return { open: false, y0: scrollY };
  const p = dg.querySelector(".zv-pic"), r = p.getBoundingClientRect(), hi = [...p.querySelectorAll(".zv-hi")].pop();
  return { open: true, x: r.left, y: r.top, w: r.width, h: r.height, layout: parseFloat(p.style.width), y0: scrollY, vw: innerWidth, vh: innerHeight,
    file: hi ? hi.currentSrc.split("/").pop().split("?")[0] : "", px: hi ? hi.naturalWidth : 0, shown: hi ? hi.classList.contains("is-in") : false,
    top: dg.querySelector(".zv-top").getBoundingClientRect().bottom, bot: dg.querySelector(".zv-bot").getBoundingClientRect().top,
    bar: window.__barFit(dg.querySelector(".zv-top .zv-addr"), full), tag: dg.querySelector(".zv-top .zv-tag").textContent.trim() };
}, full);
const center = async (page, id) => { await page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); scrollTo({ top: Math.max(0, scrollY + r.top - (innerHeight - r.height) / 2), behavior: "instant" }); }, id); };
const frames = (page) => page.evaluate(() => [...document.querySelectorAll("[data-zoom]")].map((f) => ({ id: f.id, z: JSON.parse(f.dataset.zoom) })));

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const watch = (page) => { page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); page.on("response", (r) => { if (r.status() >= 400) errs.push(r.status() + " " + r.url()); }); };

  for (const [vw, vh] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
    await ctx.addInitScript(BAR_FIT);
    const cdp = async (page) => { const c = await ctx.newCDPSession(page); return (type, pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1, radiusX: 8, radiusY: 8, force: 1 })) }); };
    for (const key of WANT) {
      const page = await ctx.newPage(); watch(page);
      await page.goto(BASE + PAGES[key], { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1200);
      const at = `${vw}x${vh} ${key}`;

      /* 1. sideways */
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      ok(sw[0] <= sw[1], `${at}: the page is ${sw[0]} px wide in a ${sw[1]} px window`);

      /* 2. whole screens */
      const whole = await page.evaluate(async () => {
        const out = [];
        for (const el of document.querySelectorAll(".window .frame-view, .work-shot .frame-view, .tour-shot")) {
          el.scrollIntoView({ block: "center", behavior: "instant" });
          const img = el.querySelector("img");
          for (let i = 0; i < 60 && !(img.complete && img.naturalWidth); i++) await new Promise((r) => setTimeout(r, 100));
          await new Promise((r) => setTimeout(r, 2600));                                  // the frame's picture settles into place (1.02 to 1)
          const b = (el.classList.contains("tour-shot") ? img.parentElement.closest(".tour-shot") : el).getBoundingClientRect(), r = img.getBoundingClientRect();
          out.push({ what: el.closest("[id]") ? el.closest("[id]").id : el.className, file: (img.currentSrc || "").split("/").pop().split("?")[0], box: [b.left, b.top, b.width, b.height], img: [r.left, r.top, r.width, r.height],
            ratio: img.naturalWidth / img.naturalHeight, fit: getComputedStyle(img).objectFit, vw: innerWidth });
        }
        return out;
      });
      for (const w of whole) {
        const card = /^card-/.test(w.file);
        ok(card ? /-full-/.test(w.file) : /^(window|reps-workspace)-\d+/.test(w.file), `${at} ${w.what}: shows a whole-screen file (${w.file})`);
        ok(near(w.img[2] / w.img[3], w.ratio, 0.012), `${at} ${w.what}: the picture keeps its own shape (${(w.img[2] / w.img[3]).toFixed(3)} for ${w.ratio.toFixed(3)})`);
        ok(w.img[0] >= w.box[0] - 0.6 && w.img[0] + w.img[2] <= w.box[0] + w.box[2] + 0.6 && w.img[0] >= -0.5 && w.img[0] + w.img[2] <= w.vw + 0.5, `${at} ${w.what}: the picture stands inside its frame, left to right (${w.img[0].toFixed(1)} + ${w.img[2].toFixed(1)} in ${w.box[0].toFixed(1)} + ${w.box[2].toFixed(1)})`);
      }
      if (key === "index") ok(whole.length === 4, `${at}: the lit window and three tour cards were found (${whole.length})`);
      if (key === "reps") ok(whole.length === 1, `${at}: the sales rep screen was found (${whole.length})`);

      /* 3. hint */
      const hint = await page.evaluate(() => { const h = document.querySelector(".zoom-hint"); if (!h) return null; const r = h.getBoundingClientRect(); return { shown: getComputedStyle(h).display !== "none" && r.height > 0, text: h.textContent.trim() }; });
      ok(hint && hint.shown && /enlarge/i.test(hint.text), `${at}: the line "${hint ? hint.text : ""}" is shown`);

      /* 3b. the frames' own bars: the address whole, or the site's name alone, never cut with dots; the tag always whole */
      const bars = await page.evaluate(() => [...document.querySelectorAll("[data-zoom] > .frame-bar")].map((bar) => {
        const host = bar.parentElement, chip = bar.querySelector(".frame-addr"), tag = bar.querySelector(".tag"), t = tag.getBoundingClientRect(), r = bar.getBoundingClientRect();
        return { id: host.id, tag: tag.textContent.trim(), tagIn: t.width > 20 && t.left >= r.left - 0.5 && t.right <= r.right + 0.5, ...window.__barFit(chip, JSON.parse(host.dataset.zoom).addr) };
      }));
      ok(bars.length === (await frames(page)).length, `${at}: every frame that opens has a bar (${bars.length})`);
      for (const b of bars) ok(b.ok && b.tagIn && /sample data/i.test(b.tag), `${at} ${b.id}: the frame's bar shows its address as far as it has room, not cut (shows "${b.text}"${b.cut ? ", CUT" : ""}; room for "${b.want}") and says "${b.tag}"`);
      if (vw >= 360) ok(bars.filter((b) => !b.text).length <= bars.filter((b) => /AI images/i.test(b.tag)).length, `${at}: only a bar with the long tag goes without an address (${bars.filter((b) => !b.text).map((b) => b.id).join(", ") || "none does"})`);

      /* 4. the enlarged view */
      const touch = await cdp(page);
      for (const f of await frames(page)) {
        const name = `${at} ${f.id}`;
        await center(page, f.id);
        await page.waitForTimeout(4300);                                                  // the chapter's camera lands
        const view = await page.evaluate((id) => { const el = document.querySelector("#" + id + " .frame-view"), r = el.getBoundingClientRect(), img = (el.querySelector(".layer.on:not([aria-hidden]) img") || el.querySelector("img.base") || el.querySelector("img")); const i = img.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height, y0: scrollY, file: (img.currentSrc || "").split("/").pop().split("?")[0], iw: i.width, nat: img.naturalWidth }; }, f.id);
        const own = !!f.z.p, z = own ? { ...f.z, ...f.z.p } : f.z;
        await page.touchscreen.tap(view.x + view.w * 0.5, view.y + view.h * 0.5);
        await page.waitForTimeout(1500);
        let v = await viewer(page, f.z.addr);
        if (!ok(v.open, `${name}: a tap opens the enlarged view`)) continue;
        const fam = z.src.split("/").pop().replace(/-\d+\.webp.*$/, "");
        ok(z.layers ? z.layers.some((l) => v.file.startsWith(l + "-")) : v.file.startsWith(fam + "-"), `${name}: it opens ${own ? "the phone capture the frame shows" : "the whole screen"} (${v.file}, family ${fam})`);
        ok(v.px >= z.ws[0] && v.shown, `${name}: the sharp file has arrived (${v.px} px wide)`);
        ok(near(v.layout, v.w, 0.6), `${name}: the picture is drawn at the size it is shown (${v.layout} / ${v.w.toFixed(1)})`);
        /* the screen is shown larger than the frame showed it (a close-up frame may already be larger: then at least text size) */
        const before = view.iw / (own ? 390 : (f.z.inp ? f.z.inp[2] : (f.z.in ? f.z.in[2] : f.z.w))), now = v.w / z.w;
        ok(now >= Math.min(before, own ? 0.99 : 0.78) - 0.005 && v.w >= vw - 21, `${name}: the screen is shown at ${now.toFixed(2)} of its size (the frame showed ${before.toFixed(2)})`);
        ok(v.y <= v.top + 10.5 + Math.max(0, (v.bot - v.top - v.h) / 2) && v.y + v.h >= v.bot - 10.5 - Math.max(0, (v.bot - v.top - v.h) / 2), `${name}: the picture fills the space between the two bars or stands in its middle (${v.y.toFixed(0)} to ${(v.y + v.h).toFixed(0)} between ${v.top.toFixed(0)} and ${v.bot.toFixed(0)})`);
        /* the whole address, its host alone where the bar has no room for all of it, or no address where even the host has none: never cut with dots */
        ok(v.bar.ok && /sample data/i.test(v.tag), `${name}: the bar names the screen as far as it has room, not cut (shows "${v.bar.text}"${v.bar.cut ? ", CUT" : ""}; room for "${v.bar.want}") and says "${v.tag}"`);
        await page.screenshot({ path: `${OUT}/${vw}x${vh}-${f.id}.jpg`, type: "jpeg", quality: 80 });
        /* one finger */
        const cx = vw / 2, cy = (v.top + v.bot) / 2;
        const can = { x: v.w > vw + 2, y: v.h > v.bot - v.top + 2 };
        await touch("touchStart", [[cx, cy]]);
        for (let i = 1; i <= 10; i++) { await touch("touchMove", [[cx - (can.x ? i * 9 : 0), cy - i * 9]]); await page.waitForTimeout(16); }
        await page.waitForTimeout(140); await touch("touchEnd", []); await page.waitForTimeout(700);
        let d = await viewer(page);
        if (can.x || can.y) ok((can.x && d.x < v.x - 20) || (can.y && d.y < v.y - 20) || (near(d.x, vw - v.w, 1) || near(d.y + d.h, v.bot, 1)), `${name}: a finger drags the picture (${(d.x - v.x).toFixed(0)}, ${(d.y - v.y).toFixed(0)})`);
        else ok(near(d.x, v.x, 1) && near(d.y, v.y, 1), `${name}: a whole picture comes back to its place when dragged`);
        ok(d.y0 === view.y0, `${name}: the page behind did not move while dragging (${d.y0} / ${view.y0})`);
        /* two fingers: in, then far out */
        await touch("touchStart", [[cx - 30, cy], [cx + 30, cy]]);
        for (let i = 1; i <= 12; i++) { await touch("touchMove", [[cx - 30 - i * 7, cy], [cx + 30 + i * 7, cy]]); await page.waitForTimeout(16); }
        await touch("touchEnd", []); await page.waitForTimeout(900);
        const zin = await viewer(page);
        ok(zin.w > d.w * 1.15 || near(zin.w, Math.min(1.5 * z.w, z.ws[z.ws.length - 1] / 2), 2), `${name}: two fingers make it larger (${d.w.toFixed(0)} to ${zin.w.toFixed(0)})`);
        ok(near(zin.layout, zin.w, 0.6), `${name}: after the pinch it is drawn sharp again at the new size`);
        await touch("touchStart", [[cx - 150, cy], [cx + 150, cy]]);
        for (let i = 1; i <= 12; i++) { await touch("touchMove", [[cx - 150 + i * 11, cy], [cx + 150 - i * 11, cy]]); await page.waitForTimeout(16); }
        await touch("touchEnd", []); await page.waitForTimeout(900);
        const zout = await viewer(page);
        ok(zout.w < zin.w && zout.w <= vw - 19 && zout.x >= 9.5 && zout.h <= zout.bot - zout.top - 19, `${name}: pinched far in, it stops at the whole picture (${zout.w.toFixed(0)} x ${zout.h.toFixed(0)} px)`);
        /* the buttons */
        await page.locator('.zv [data-step="1"]').tap(); await page.waitForTimeout(650);
        const plus = await viewer(page);
        ok(plus.w > zout.w * 1.2, `${name}: plus makes it larger (${zout.w.toFixed(0)} to ${plus.w.toFixed(0)})`);
        await page.locator('.zv [data-step="-1"]').tap(); await page.waitForTimeout(650);
        const minus = await viewer(page);
        ok(near(minus.w, zout.w, 1.5) && await page.locator('.zv [data-step="-1"]').isDisabled(), `${name}: minus brings the whole picture back and then rests`);
        /* close by X */
        await page.locator(".zv .zv-x").tap(); await page.waitForTimeout(900);
        v = await viewer(page);
        ok(!v.open && v.y0 === view.y0, `${name}: the X closes it and the page stands where it was (${v.y0} / ${view.y0})`);
        ok(await page.evaluate((id) => !document.getElementById(id).classList.contains("zv-src") && getComputedStyle(document.querySelector("#" + id + " .frame-view img")).visibility === "visible", f.id), `${name}: the frame has its picture back`);
        /* Back */
        const url = page.url();
        await page.touchscreen.tap(view.x + view.w * 0.3, view.y + view.h * 0.4); await page.waitForTimeout(1100);
        ok((await viewer(page)).open, `${name}: it opens a second time`);
        await page.goBack(); await page.waitForTimeout(900);
        v = await viewer(page);
        ok(!v.open && page.url() === url && v.y0 === view.y0, `${name}: Back closes it, the address and the place stay`);
      }
      await page.close();
    }
    await ctx.close();
    console.log(`${vw}x${vh}: done (${good} ok, ${bad} failed so far)`);
  }

  /* laptop */
  if (!args.includes("--no-desktop")) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(BAR_FIT);
    for (const key of WANT) {
      const page = await ctx.newPage(); watch(page);
      await page.goto(BASE + PAGES[key], { waitUntil: "load" });
      await page.waitForTimeout(1200);
      ok(await page.evaluate(() => { const h = document.querySelector(".zoom-hint"); return !h || getComputedStyle(h).display === "none"; }), `laptop ${key}: the phone hint line is not shown`);
      const bars = await page.evaluate(() => [...document.querySelectorAll("[data-zoom] > .frame-bar")].map((bar) => { const z = JSON.parse(bar.parentElement.dataset.zoom); return { id: bar.parentElement.id, addr: z.addr, ...window.__barFit(bar.querySelector(".frame-addr"), z.addr) }; }));
      for (const b of bars) ok(b.ok && b.text === b.addr, `laptop ${key} ${b.id}: the frame's bar shows the whole address (shows "${b.text}"${b.cut ? ", CUT" : ""})`);
      for (const f of await frames(page)) {
        const name = `laptop ${key} ${f.id}`;
        await center(page, f.id); await page.waitForTimeout(4300);
        const view = await page.evaluate((id) => { const r = document.querySelector("#" + id + " .frame-view").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, y0: scrollY }; }, f.id);
        await page.mouse.click(view.x + view.w * 0.5, view.y + view.h * 0.5); await page.waitForTimeout(1500);
        let v = await viewer(page, f.z.addr);
        if (!ok(v.open, `${name}: a click opens the enlarged view`)) continue;
        ok(v.bar.ok && v.bar.text === f.z.addr && /sample data/i.test(v.tag), `${name}: the bar shows the whole address (shows "${v.bar.text}"${v.bar.cut ? ", CUT" : ""}) and says "${v.tag}"`);
        ok(v.file.startsWith((f.z.layers ? "z-field" : f.z.src.split("/").pop().replace(/-\d+\.webp.*$/, "")) ) && v.px >= f.z.ws[0], `${name}: the whole desktop screen opens, sharp (${v.file}, ${v.px} px)`);
        ok(v.w >= Math.min(f.z.w, 1420) * 0.9 - 1 || v.h >= v.bot - v.top - 21, `${name}: it opens at about its real size (${v.w.toFixed(0)} of ${f.z.w} px)`);
        await page.screenshot({ path: `${OUT}/laptop-${f.id}.jpg`, type: "jpeg", quality: 80 });
        const tall = v.h > v.bot - v.top + 2;
        await page.mouse.move(720, 450); await page.mouse.wheel(0, 240); await page.waitForTimeout(700);
        let d = await viewer(page);
        ok(tall ? d.y < v.y - 20 || near(d.y + d.h, v.bot, 1) : near(d.y, v.y, 1), `${name}: the wheel ${tall ? "moves the tall picture" : "leaves a whole picture in place"} (${(d.y - v.y).toFixed(0)} px)`);
        ok(d.y0 === view.y0, `${name}: the page behind does not scroll with the wheel`);
        await page.keyboard.down("Control"); await page.mouse.wheel(0, -200); await page.keyboard.up("Control"); await page.waitForTimeout(700);
        const zin = await viewer(page);
        ok(zin.w > d.w * 1.1 || near(zin.w, 1.5 * f.z.w, 2), `${name}: Ctrl and the wheel zoom in (${d.w.toFixed(0)} to ${zin.w.toFixed(0)})`);
        await page.mouse.click(720, 450); await page.waitForTimeout(800);
        const tog = await viewer(page);
        ok(tog.w < zin.w - 20, `${name}: a click on the enlarged picture shows it whole (${zin.w.toFixed(0)} to ${tog.w.toFixed(0)})`);
        await page.keyboard.press("Escape"); await page.waitForTimeout(900);
        v = await viewer(page);
        ok(!v.open && v.y0 === view.y0, `${name}: Escape closes it and the page stands where it was`);
        await page.locator("#" + f.id + " .zoom-btn").click(); await page.waitForTimeout(1200);
        ok((await viewer(page)).open, `${name}: the button in the frame's bar opens it too`);
        await page.mouse.click(8, 450); await page.waitForTimeout(900);
        v = await viewer(page);
        ok(!v.open || v.x <= 8, `${name}: a click beside the picture closes it`);
        if (v.open) { await page.keyboard.press("Escape"); await page.waitForTimeout(800); }
      }
      await page.close();
    }
    await ctx.close();
    console.log(`laptop: done (${good} ok, ${bad} failed so far)`);
  }

  ok(errs.length === 0, `no page errors (${errs.slice(0, 5).join(" | ")})`);
  await browser.close();
  console.log(`\n${good} checks passed, ${bad} failed. Stills: ${OUT}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
