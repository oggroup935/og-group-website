#!/usr/bin/env node
// Fit check: every step of a tour at many window sizes. On each step the Next button must be whole and reachable, the frame must
// be inside the window and clear of the words, and the words should not need to scroll.
//   node tools/check/tour-fit.cjs [--base http://127.0.0.1:4480/os/] [--tours admin,sales,investor] [--sizes 390x664,844x390] [--out dir] [--shots]
// Sizes are the browser's window, not the screen: a phone with the browser's bars showing is about 180 px shorter than its screen.
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
const SIZES = [
  // phones, upright: full screen, then with the browser's bars
  "390x844", "390x664", "393x659", "430x739", "412x783", "360x672", "375x629", "375x548", "320x568",
  // phones on their side
  "844x390", "932x430", "667x375", "740x360",
  // tablets
  "768x1024", "820x1180", "834x1194", "1024x768", "1180x820",
  // laptops and monitors, down to a short window
  "1024x600", "1280x600", "1280x720", "1366x625", "1440x900", "1536x730", "1920x1080", "2560x1440",
];
(async () => {
  const base = (o.base || "http://127.0.0.1:4480/os/").replace(/\/?$/, "/");
  const tours = (o.tours || "admin,sales,investor").split(","), sizes = (o.sizes ? o.sizes.split(",") : SIZES);
  const out = o.out || "/tmp/walk/fit"; fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const report = []; let bad = 0;
  for (const tour of tours) for (const size of sizes) {
    const [w, h] = size.split("x").map(Number), touch = Math.min(w, h) < 500 || (w < 1100 && h > w);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(`${base}tour_${tour}.html`);
    const idle = async () => { await page.waitForFunction(() => window.OGTour && OGTour.state().cur >= 0 && !OGTour.state().busy, null, { timeout: 20000 }); };
    await idle();
    await cdp.send("Animation.enable"); await cdp.send("Animation.setPlaybackRate", { playbackRate: 12 });
    const n = await page.evaluate(() => OGTour.steps.length);
    const row = { tour, size, layout: "", tight: "", steps: 0, scroll: 0, scrollMax: 0, fails: [], frames: {} };
    for (let i = 0; i < n; i++) {
      await page.evaluate((i) => OGTour.go(i), i);
      try { await idle(); } catch (e) {
        // a step that never comes to rest is a fault of its own: say which one, load the page again and go on
        const st = await page.evaluate(() => JSON.stringify(OGTour.state())).catch(() => "?");
        row.fails.push(`step ${i} never came to rest (${st})`);
        await page.goto(`${base}tour_${tour}.html`); await idle(); await cdp.send("Animation.setPlaybackRate", { playbackRate: 12 });
        continue;
      }
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const r = await page.evaluate(() => {
        const st = OGTour.steps[OGTour.state().cur], root = document.documentElement, W = innerWidth, H = innerHeight;
        const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
        const res = { type: st.type, hash: st.hash, layout: root.getAttribute("data-layout"), tight: root.getAttribute("data-tight") || "0", fails: [] };
        if (st.type !== "beat") {
          // cards: their own buttons must be reachable (the card may scroll)
          const card = document.getElementById("t-card"), over = card.scrollHeight - card.clientHeight;
          res.cardOver = Math.max(0, over);
          const cta = card.querySelector(".t-cta");
          if (cta) { const cb = box(cta), kb = box(card); if (cb.b > Math.min(kb.b, H) + 0.5) res.fails.push(`main button below the first view by ${Math.round(cb.b - Math.min(kb.b, H))}px`); }
          return res;
        }
        const cap = document.getElementById("t-cap"), next = document.getElementById("t-next"), prev = document.getElementById("t-prev");
        const dev = document.getElementById("t-device"), under = document.getElementById("t-under"), top = document.querySelector(".t-top");
        const c = box(cap), nx = box(next), d = box(dev), tp = box(top);
        res.frame = dev.getAttribute("data-frame"); res.dev = [Math.round(d.w), Math.round(d.h)];
        res.over = Math.max(0, cap.scrollHeight - cap.clientHeight);
        const lim = Math.min(H, c.b);
        if (nx.b > lim + 0.5 || nx.t < c.t - 0.5 || nx.r > W + 0.5 || nx.l < -0.5) res.fails.push(`Next cut (bottom ${Math.round(nx.b)} of ${Math.round(lim)})`);
        const hit = document.elementFromPoint(nx.l + nx.w / 2, nx.t + nx.h / 2);
        if (!(hit && (hit === next || next.contains(hit)))) res.fails.push("Next covered by " + (hit ? hit.className || hit.tagName : "nothing"));
        const hp = document.elementFromPoint(box(prev).l + box(prev).w / 2, box(prev).t + box(prev).h / 2);
        if (!(hp && (hp === prev || prev.contains(hp)))) res.fails.push("Back covered");
        if (d.l < -0.5 || d.r > W + 0.5 || d.t < tp.b - 0.5 || d.b > H + 0.5) res.fails.push(`frame out of the window (${Math.round(d.l)},${Math.round(d.t)} to ${Math.round(d.r)},${Math.round(d.b)})`);
        if (res.layout === "phone") {
          const first = document.querySelector(".t-cap__top"), f = box(first), u = box(under);
          if (d.b > f.t - 4) res.fails.push(`frame on the words (frame bottom ${Math.round(d.b)}, words top ${Math.round(f.t)})`);
          if (getComputedStyle(under).display !== "none" && +getComputedStyle(under).opacity > 0.5 && u.h > 0 && u.b > f.t + 0.5) res.fails.push(`line under the frame on the words (${Math.round(u.b)} over ${Math.round(f.t)})`);
        } else {
          if (d.l < c.r - 0.5) res.fails.push(`frame on the words column (frame left ${Math.round(d.l)}, column right ${Math.round(c.r)})`);
        }
        if (document.documentElement.scrollWidth > W + 1) res.fails.push("page scrolls sideways");
        // the rail of ticks: all of it inside the window and clear of the top bar
        const dots = document.querySelectorAll(".t-rail__dot");
        if (dots.length) {
          const f = box(dots[0]), l = box(dots[dots.length - 1]);
          if (res.layout === "phone") { if (f.l < -0.5 || l.r > W + 0.5) res.fails.push(`ticks run out of the window (${Math.round(f.l)} to ${Math.round(l.r)} of ${W})`); }
          else if (f.t < tp.b - 0.5 || l.b > H + 0.5) res.fails.push(`ticks run out of their column (${Math.round(f.t)} to ${Math.round(l.b)}, room ${Math.round(tp.b)} to ${H})`);
        }
        // the words: every line inside the column, none under the buttons when nothing scrolls
        const ctl = box(document.getElementById("t-ctl"));
        for (const id of ["t-count", "t-chapter", "t-kicker", "t-title", "t-body"]) {
          const e = document.getElementById(id), b = box(e);
          if (b.r > c.r + 1) res.fails.push(`${id} runs out on the right by ${Math.round(b.r - c.r)}`);
          if (!res.over && b.b > ctl.t + 14.5) res.fails.push(`${id} under the buttons`);
        }
        return res;
      });
      row.layout = r.layout; row.tight = r.tight;
      if (r.type !== "beat") { if (r.cardOver > 0) row.cards = Math.max(row.cards || 0, r.cardOver); if (r.fails.length) row.fails.push(`${r.hash || "intro"}: ${r.fails.join("; ")}`); continue; }
      row.steps++;
      row.frames[r.frame] = r.dev.join("x");
      if (r.over > 0) { row.scroll++; row.scrollMax = Math.max(row.scrollMax, r.over); }
      if (r.fails.length) row.fails.push(`${r.hash}: ${r.fails.join("; ")}`);
      if (o.shots && (r.fails.length || r.over > 0) && (row.shotN = (row.shotN || 0) + 1) <= 2) await page.screenshot({ path: path.join(out, `${tour}-${size}-${r.hash.replace(/\W+/g, "_")}.png`) });
    }
    if (errs.length) row.fails.push("page errors: " + errs.join(" | "));
    report.push(row);
    const fr = Object.entries(row.frames).map(([k, v]) => `${k} ${v}`).join(", ");
    const flag = row.fails.length ? "FAIL" : row.scroll ? "scroll" : "ok";
    if (row.fails.length) bad++;
    console.log(`${flag.padEnd(6)} ${tour.padEnd(8)} ${size.padEnd(9)} ${row.layout}${row.tight !== "0" ? " tight " + row.tight : ""} · ${fr}${row.scroll ? ` · words scroll on ${row.scroll} of ${row.steps} steps (most ${row.scrollMax}px)` : ""}${row.cards ? ` · a card scrolls ${row.cards}px` : ""}`);
    row.fails.slice(0, 6).forEach((f) => console.log("         " + f));
    if (row.fails.length > 6) console.log(`         … and ${row.fails.length - 6} more`);
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, "tour-fit.json"), JSON.stringify(report, null, 1));
  console.log(bad ? `\n${bad} window sizes fail` : "\nall window sizes pass");
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
