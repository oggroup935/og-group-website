// Autoplay and WebP-fallback check:  node tools/check/auto.cjs   (server on 4477, see serve.sh)
const { open, idle } = require("./lib.cjs");
(async () => {
  const out = [];
  // 1. autoplay: starts only on the button, walks on by itself, stops on any input
  {
    const { browser, page, errors } = await open({ vw: 1440, vh: 820, dpr: 1, hash: "lobby" });
    const c0 = await page.evaluate(() => OGTour.state().cur);
    await page.waitForTimeout(2500);
    const c1 = await page.evaluate(() => OGTour.state().cur);
    out.push(["no autoplay until asked", c1 === c0, `cur ${c0} -> ${c1}`]);
    const t0 = Date.now();
    await page.click("#t-auto");
    const pressed = await page.getAttribute("#t-auto", "aria-pressed");
    await page.waitForFunction((c) => OGTour.state().cur > c && !OGTour.state().busy, c1, { timeout: 30000 });
    const t1 = Date.now(), c2 = await page.evaluate(() => OGTour.state().cur);
    await page.waitForFunction((c) => OGTour.state().cur > c && !OGTour.state().busy, c2, { timeout: 30000 });
    const t2 = Date.now(), c3 = await page.evaluate(() => OGTour.state().cur);
    out.push(["autoplay walks on by itself", pressed === "true" && c2 === c1 + 1 && c3 === c2 + 1, `step 1 settled after ${t1 - t0} ms, step 2 after ${t2 - t1} ms more`]);
    await page.keyboard.press("ArrowLeft");
    await idle(page);
    const c4 = await page.evaluate(() => OGTour.state().cur);
    const pressed2 = await page.getAttribute("#t-auto", "aria-pressed");
    await page.waitForTimeout(9000);
    const c5 = await page.evaluate(() => OGTour.state().cur);
    out.push(["any input stops autoplay", pressed2 === "false" && c4 === c3 - 1 && c5 === c4, `after key: cur ${c4}, 9 s later: cur ${c5}, pressed=${pressed2}`]);
    out.push(["autoplay: no page errors", errors.length === 0, errors.join(" | ")]);
    await browser.close();
  }
  // 2. WebP fallback path
  {
    const reqs = [];
    const { browser, page, errors } = await open({ vw: 1440, vh: 820, dpr: 2, url: "http://localhost:4477/os/tour_admin.html?fmt=webp", hash: "market" });
    page.on("request", (r) => { if (/\/os\/shots\//.test(r.url())) reqs.push(r.url().split("/").pop()); });
    await page.evaluate(() => OGTour.step(1)); await idle(page);
    await page.evaluate(() => OGTour.step(1)); await idle(page);
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => ({ ext: OGTour.state().ext, imgs: [...document.querySelectorAll("#t-stage img")].map((i) => i.currentSrc.split("/").pop() + " " + i.naturalWidth + " " + getComputedStyle(i).opacity) }));
    const allWebp = st.imgs.length > 0 && st.imgs.every((s) => /\.webp/.test(s)) && reqs.every((s) => /\.webp/.test(s));
    out.push(["?fmt=webp loads only WebP and still shows the detail crop", st.ext === "webp" && allWebp && st.imgs.some((s) => /--market-3d-/.test(s)), st.imgs.join(" ; ")]);
    out.push(["webp: no page errors", errors.length === 0, errors.join(" | ")]);
    await browser.close();
  }
  let bad = 0;
  for (const [n, ok, d] of out) { console.log((ok ? "PASS " : "FAIL ") + n + (d ? "  [" + d + "]" : "")); if (!ok) bad++; }
  console.log(bad ? bad + " failed" : "all passed");
})().catch((e) => { console.error("ERR", e); process.exit(1); });
