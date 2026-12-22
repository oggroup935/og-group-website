#!/usr/bin/env node
/* Checks of the investor page (os/investors.html) that page-checks.cjs does not make.
 *
 *   NODE_PATH=... node tools/check/investor-page.cjs [outdir]        needs the preview server: node tools/serve.mjs 4480
 *
 * 1. cameras    every chapter lands on its close-up (laptop and phone), the Reserve chapter shows the phone's own picture on a phone
 * 2. arrival    an address with #invite stands at the form at once (no long scroll through the page)
 * 3. tour       each "See it in the Investor Portal tour" link opens the tour at that screen; the tour's X comes back to this page;
 *               the tour's last card leads to /os/investors.html#invite
 * 4. form       the two required fields stop an empty form; a filled form writes the email; "Copy my answers" answers
 * 5. still      with reduced motion, after one walk down the page, everything stands in its final place; with JavaScript off the
 *               words and pictures are there
 * 6. sideways   no sideways scroll at seven window sizes
 */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const OUT = process.argv[2] || "/tmp/og-investor-page";
const BASE = process.env.BASE || "http://localhost:4480";
const PAGE = "/os/investors.html";
fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) bad++; };
const settle = async (page, sel, ms = 5600) => {
  const el = page.locator(sel).first();
  const y = await el.evaluate((e) => e.getBoundingClientRect().top + scrollY - 120);
  let cur = await page.evaluate(() => scrollY);
  while (Math.abs(cur - y) > 4) { cur += Math.sign(y - cur) * Math.min(Math.abs(y - cur), 400); await page.evaluate((v) => scrollTo({ top: v, behavior: "instant" }), cur); await page.waitForTimeout(120); }
  await page.waitForTimeout(ms);
};

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const open = async (opts, url = PAGE) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    page.on("response", (r) => { if (r.status() >= 400) errs.push(r.status() + " " + r.url()); });
    await page.goto(BASE + url, { waitUntil: "load" });
    return { ctx, page };
  };

  /* 1. cameras */
  for (const [name, opts] of [["laptop", {}], ["phone", { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const { ctx, page } = await open(opts);
    await page.waitForTimeout(1500);
    for (const id of ["inv-buybox", "inv-deals", "inv-research", "inv-reserve"]) {
      await settle(page, "#f-" + id);
      const r = await page.locator("#f-" + id).evaluate((f) => {
        const cam = f.querySelector(".cam"), c = JSON.parse(cam.dataset.cam), phone = matchMedia("(max-width: 640px)").matches;
        const own = phone && c.p, to = own ? c.p.to : phone && c.phone ? c.phone : c.to, lw = own ? c.p.lw : c.lw;
        const m = new DOMMatrix(getComputedStyle(cam).transform), view = f.querySelector(".frame-view").getBoundingClientRect();
        const base = cam.querySelector("img.base"), shown = [...cam.querySelectorAll("img.detail")].filter((i) => getComputedStyle(i).display !== "none");
        return { scale: m.a, want: lw / to[2], tx: m.e, wantTx: -to[0] / to[2] * view.width, ty: m.f, wantTy: -to[1] / to[2] * view.width, own: !!own,
          base: (base.currentSrc || "").split("/").pop().split("?")[0], details: shown.map((i) => ({ src: (i.currentSrc || "").split("/").pop().split("?")[0], op: getComputedStyle(i).opacity, ok: i.complete && i.naturalWidth > 0 })) };
      });
      const near = (a, b, t) => Math.abs(a - b) <= t;
      ok(near(r.scale, r.want, 0.01) && near(r.tx, r.wantTx, 1.5) && near(r.ty, r.wantTy, 1.5), `${name} ${id}: the camera stands on its close-up (scale ${r.scale.toFixed(3)}, wanted ${r.want.toFixed(3)})`);
      if (r.own) ok(/pbase/.test(r.base) && r.details.length === 0, `${name} ${id}: the phone's own picture is shown (${r.base}), no close-up laid over it`);
      else ok(r.details.length === 1 && r.details[0].ok && r.details[0].op === "1", `${name} ${id}: one sharp close-up is shown (${r.details.map((d) => d.src).join(", ")})`);
      await page.locator("#f-" + id).screenshot({ path: path.join(OUT, `${name}-${id}.jpg`), type: "jpeg", quality: 88 });
    }
    await ctx.close();
  }

  /* 2. arrival at #invite */
  {
    const { ctx, page } = await open({}, PAGE + "#invite");
    const at = async () => page.evaluate(() => Math.round(document.querySelector("#invite").getBoundingClientRect().top));
    const t0 = await at(); await page.waitForTimeout(250); const t1 = await at(); await page.waitForTimeout(1200); const t2 = await at();
    ok(Math.abs(t0) < 140 && Math.abs(t1) < 140 && Math.abs(t2) < 140, `arrival with #invite: the form stands under the menu at once (top of the block at ${t0}, ${t1}, ${t2} px)`);
    ok(await page.evaluate(() => document.documentElement.style.scrollBehavior === ""), "arrival: the slow scroll for links inside the page is back after the landing");
    await ctx.close();
  }

  /* 3. the tour links, the way back, the tour's last card */
  {
    const { ctx, page } = await open({});
    const links = await page.locator('main a[href*="/os/tour_investor.html#"]').evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    const scenes = await (await ctx.request.get(BASE + "/os/tour_investor.html")).text();
    ok(links.length === 5, `five links lead into the Investor tour (${links.length})`);
    for (const h of links) { const id = h.split("#")[1]; ok(new RegExp(`"id":\\s*"${id}"`).test(scenes) || scenes.includes(`"${id}"`), `tour link ${h}: the tour has that screen`); }
    await settle(page, "#f-inv-deals", 1200);
    const before = await page.evaluate(() => scrollY);
    await page.locator(".feat:has(#f-inv-deals) a.go").click();
    await page.waitForURL(/tour_investor\.html#my-deals/, { timeout: 15000 });
    await page.waitForTimeout(2500);
    ok(/tour_investor\.html#my-deals/.test(page.url()), "the My Deals link opens the tour at My Deals");
    await page.locator("#t-close").click();
    await page.waitForURL(/\/os\/investors(\.html)?$/, { timeout: 15000 });
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => scrollY);
    ok(Math.abs(after - before) < 60, `the tour's X comes back to the same place on this page (scroll ${before} before, ${after} after)`);
    const join = /"href":\s*"([^"]+)"[^}]*"small"/.exec(scenes) || /"join":\s*\{[^}]*"href":\s*"([^"]+)"/.exec(scenes);
    ok(!!join && join[1] === "/os/investors.html#invite", `the tour's last card leads to ${join ? join[1] : "(not found)"}`);
    await ctx.close();
  }

  /* 4. the form */
  {
    const { ctx, page } = await open({}, PAGE + "#invite");
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.__mail = null; const f = document.querySelector("#invite-form"); f.addEventListener("submit", () => { /* the page's own handler runs too */ }); });
    await ctx.route("mailto:**", (r) => r.abort()).catch(() => {});
    await page.locator('#invite-form button[type="submit"]').click();
    ok(await page.evaluate(() => !document.querySelector("#invite-form").checkValidity() && document.querySelector("#invite-status").hidden), "an empty form is stopped by its required fields");
    await page.fill("#i-name", "Jordan Example"); await page.fill("#i-email", "jordan@example.com"); await page.fill("#i-areas", "Cleveland 44105, 44125");
    await page.fill("#i-kind", "Single family"); await page.fill("#i-price", "$40,000 to $90,000");
    await page.check('#invite-form input[name="adult"]'); await page.check('#invite-form input[name="agree"]');
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await page.locator("#invite-copy").click(); await page.waitForTimeout(400);
    const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
    ok(/Jordan Example/.test(copied) && /Where I buy: Cleveland 44105, 44125/.test(copied) && /I am 18 or older: Yes/.test(copied), "Copy my answers puts the answers on the clipboard");
    const said = await page.locator("#invite-status").innerText();
    ok(/Copied/.test(said), `the page says so (${said.slice(0, 60)})`);
    await page.locator('#invite-form button[type="submit"]').click(); await page.waitForTimeout(500);
    const said2 = await page.locator("#invite-status").innerText();
    ok(/email app should now show/.test(said2) && (said2.match(/Nothing is sent/g) || []).length === 0, "a filled form writes the email and says what happens next, without repeating the line above it");
    await page.locator("#invite").screenshot({ path: path.join(OUT, "form-after.jpg"), type: "jpeg", quality: 85 });
    await ctx.close();
  }

  /* 5. reduced motion, and JavaScript off */
  {
    const { ctx, page } = await open({ reducedMotion: "reduce" });
    await page.waitForTimeout(600);
    /* blocks still arrive when they come into view (a short fade): walk the page once, then nothing may be left waiting */
    for (let y = 0, H = await page.evaluate(() => document.documentElement.scrollHeight); y < H; y += 500) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(90); }
    await page.waitForTimeout(700);
    const r = await page.evaluate(() => {
      const cams = [...document.querySelectorAll(".cam[data-cam]")].map((cam) => { const c = JSON.parse(cam.dataset.cam); return Math.abs(new DOMMatrix(getComputedStyle(cam).transform).a - c.lw / c.to[2]) < 0.01; });
      const hidden = [...document.querySelectorAll("main .r-rise, main .steps li, main .line>span")].filter((e) => +getComputedStyle(e).opacity < 0.99).length;
      return { cams, hidden };
    });
    ok(r.cams.every(Boolean) && r.hidden === 0, `reduced motion: the four cameras stand on their close-ups and nothing waits hidden (${r.hidden} hidden)`);
    await ctx.close();
    const off = await open({ javaScriptEnabled: false });
    await off.page.waitForTimeout(400);
    const n = await off.page.locator("main .steps li, main .feat h3, main .costs-list li").evaluateAll((e) => e.filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && b.height > 0; }).length);
    ok(n >= 14, `JavaScript off: the steps, the chapters and the cost rows are there (${n} parts)`);
    await off.page.screenshot({ path: path.join(OUT, "nojs-top.jpg"), type: "jpeg", quality: 80 });
    await off.ctx.close();
  }

  /* 6. sideways scroll */
  for (const [w, h, m] of [[1920, 1080, 0], [1440, 900, 0], [1280, 720, 0], [1024, 768, 0], [768, 1024, 1], [390, 664, 1], [360, 640, 1]]) {
    const { ctx, page } = await open({ viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m });
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `${w}x${h}: no sideways scroll (${over} px)`);
    await ctx.close();
  }

  const real = errs.filter((e) => !/mailto:|net::ERR_UNKNOWN_URL_SCHEME|Failed to launch/.test(e));
  ok(real.length === 0, `no console or network errors${real.length ? ": " + real.slice(0, 4).join(" ; ") : ""}`);
  await browser.close();
  console.log(bad ? `\n${bad} check(s) failed` : "\nall investor page checks pass");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
