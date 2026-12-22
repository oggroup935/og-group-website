/* Steps the entry frame by frame (paused animations, currentTime set by hand) at three sizes, both modes.
   node tools/check/page-entry.cjs   -> entry-<mode>-<w>.jpg strips + entry-report.json in $OUT (default: the temp folder og-page-checks); needs the preview server on port 4480 (node tools/serve.mjs) */
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const OUT = (process.env.OUT || require('os').tmpdir() + '/og-page-checks') + '/';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:4480';
const VPS = [[1440, 900, 1], [1280, 800, 1], [390, 844, 2]];
const TIMES = { full: [0, 300, 700, 1000, 1150, 1400, 1700, 2000, 2200, 2500, 2800, 3000, 3300, 3700, 4150, 4300], short: [0, 120, 300, 500, 800, 1100, 1400, 1700, 1900] };

const sheet = async (shots, file, cols, tw) => {
  const meta = await sharp(shots[0].buf).metadata();
  const th = Math.round(tw * meta.height / meta.width), pad = 8, lab = 22;
  const rows = Math.ceil(shots.length / cols);
  const W = cols * (tw + pad) + pad, H = rows * (th + lab + pad) + pad;
  const comps = [];
  for (let i = 0; i < shots.length; i++) {
    const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + lab + pad);
    comps.push({ input: await sharp(shots[i].buf).resize(tw, th).toBuffer(), left: x, top: y + lab });
    comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${lab}"><text x="0" y="16" font-family="monospace" font-size="14" fill="#E8C873">${shots[i].label}</text></svg>`), left: x, top: y });
  }
  await sharp({ create: { width: W, height: H, channels: 3, background: '#05080F' } }).composite(comps).jpeg({ quality: 82 }).toFile(OUT + file);
};

(async () => {
  const browser = await chromium.launch();
  const report = {};
  for (const [w, h, dpr] of VPS) {
    for (const mode of ['full', 'short']) {
      const key = `${mode}-${w}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto(`${BASE}/os/?entry=${mode}&hold=1`);
      await page.waitForFunction(() => window.__entry && window.__entry.ready, null, { timeout: 20000 });
      const end = await page.evaluate(() => Math.max(...window.__entry.anims.map(a => a.effect.getComputedTiming().endTime)));
      const rows = await page.evaluate((end) => {
        const q = s => [...document.querySelectorAll(s)];
        const els = { lines: q('.hero .line>span'), lineBox: q('.hero .line'), mark: q('.entry-mark'), doorL: q('.door--l'), doorR: q('.door--r'), win: q('.window .frame'), lead: q('.hero .lead'), btns: q('.hero .cta .btn'), navMark: q('.nav .brand-mark img'), heroImg: q('.hero-photo img'), label: q('.hero .label'), nav: q('.nav .e-nav') };
        const out = [];
        for (let t = 0; t <= end + 40; t += 20) {
          window.__entry.anims.forEach(a => { a.currentTime = t; });
          const row = { t };
          for (const k in els) row[k] = els[k].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, +getComputedStyle(e).opacity]; });
          out.push(row);
        }
        return out;
      }, end);
      // measures
      const last = rows[rows.length - 1];
      const maxStep = {};
      for (const k of Object.keys(last)) {
        if (k === 't') continue;
        let m = 0, at = 0, mo = 0, ato = 0;
        for (let i = 1; i < rows.length; i++) rows[i][k].forEach((v, j) => {
          const p = rows[i - 1][k][j];
          const dpx = Math.max(Math.abs(v[0] - p[0]), Math.abs(v[1] - p[1]), Math.abs(v[2] - p[2]));
          if (dpx > m) { m = dpx; at = rows[i].t; }
          const dop = Math.abs(v[4] - p[4]); if (dop > mo) { mo = dop; ato = rows[i].t; }
        });
        maxStep[k] = { px_per_20ms: +m.toFixed(2), at, opacity_per_20ms: +mo.toFixed(3), at_o: ato };
      }
      // headline readable: every line at least 90% out of its mask; settled: within half a pixel of the end
      const readable = rows.find(r => r.lines.every((v, j) => Math.abs(v[1] - last.lines[j][1]) <= 0.10 * v[3]));
      const settled = rows.find(r => r.lines.every((v, j) => Math.abs(v[1] - last.lines[j][1]) <= 0.5));
      const firstMove = k => { const r = rows.find((r, i) => i > 0 && r[k].some((v, j) => Math.abs(v[0] - rows[0][k][j][0]) > 0.01 || Math.abs(v[1] - rows[0][k][j][1]) > 0.01 || Math.abs(v[4] - rows[0][k][j][4]) > 0.001)); return r ? r.t : null; };
      let seat = null;
      if (mode === 'full') {
        const r = rows.find(r => r.t >= 1150 + 1180 + 20);
        const a = r.mark[0], b = r.navMark[0];
        seat = { t: r.t, d_left: +(a[0] - b[0]).toFixed(2), d_top: +(a[1] - b[1]).toFixed(2), d_width: +(a[2] - b[2]).toFixed(2), d_height: +(a[3] - b[3]).toFixed(2) };
      }
      // strip
      const shots = [];
      for (const t of TIMES[mode]) {
        await page.evaluate(t => { window.__entry.anims.forEach(a => { a.currentTime = t; }); }, t);
        shots.push({ label: `${key}  t=${t} ms`, buf: await page.screenshot({ type: 'jpeg', quality: 86 }) });
      }
      await sheet(shots, `entry-${key}.jpg`, w < 500 ? 8 : 4, w < 500 ? 230 : 470);
      // the end: finish, let the script clean up, compare with the stepped end state (nothing may jump when the animations are dropped)
      const before = last;
      await page.evaluate(() => { window.__entry.anims.forEach(a => { try { a.finish(); } catch (e) {} }); });
      await page.waitForFunction(() => document.documentElement.classList.contains('entry-done'), null, { timeout: 5000 });
      await page.waitForTimeout(80);
      const after = await page.evaluate(() => {
        const q = s => [...document.querySelectorAll(s)];
        const els = { lines: q('.hero .line>span'), win: q('.window .frame'), lead: q('.hero .lead'), btns: q('.hero .cta .btn'), navMark: q('.nav .brand-mark img'), heroImg: q('.hero-photo img'), label: q('.hero .label'), nav: q('.nav .e-nav') };
        const row = {}; for (const k in els) row[k] = els[k].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, +getComputedStyle(e).opacity]; });
        row.entryLeft = !!document.querySelector('.entry'); row.running = document.getAnimations().length; return row;
      });
      let endJump = 0;
      for (const k of Object.keys(after)) if (Array.isArray(after[k])) after[k].forEach((v, j) => { for (let n = 0; n < 5; n++) endJump = Math.max(endJump, Math.abs(v[n] - before[k][j][n])); });
      report[key] = { end_ms: end, headline_readable_ms: readable && readable.t, headline_settled_ms: settled && settled.t, first_move_ms: { mark: firstMove('mark'), doors: firstMove('doorL'), lines: firstMove('lines'), window: firstMove('win') }, seat, max_step: maxStep, end_jump_px: +endJump.toFixed(3), entry_node_left: after.entryLeft, animations_left: after.running, console: errs };
      await ctx.close();
    }
  }
  fs.writeFileSync(OUT + 'entry-report.json', JSON.stringify(report, null, 1));
  // real time: layout shift, time to done, and the 4x speed-up on input
  for (const [w, h, dpr] of [[1440, 900, 1], [390, 844, 2]]) {
    for (const variant of ['full', 'short', 'full+wheel']) {
      if (variant === 'full+wheel' && w < 500) continue;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      await ctx.addInitScript(() => {
        window.__cls = []; window.__done = null; window.__maxScroll = 0;
        try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__cls.push([Math.round(e.startTime), +e.value.toFixed(5), e.hadRecentInput]))).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
        const iv = setInterval(() => { const r = document.documentElement; if (!r) return; if (!window.__go && r.classList.contains('entry-go')) window.__go = Math.round(performance.now()); if (!window.__done && r.classList.contains('entry-done')) { window.__done = Math.round(performance.now()); clearInterval(iv); } }, 4);
        addEventListener('scroll', () => { if (!window.__done) window.__maxScroll = Math.max(window.__maxScroll, scrollY); });
      });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/os/?entry=${variant.split('+')[0]}`);
      if (variant === 'full+wheel') { await page.waitForFunction(() => window.__go, null, { timeout: 15000 }); await page.waitForTimeout(600); await page.mouse.move(700, 400); await page.mouse.wheel(0, 400); }
      await page.waitForFunction(() => window.__done, null, { timeout: 20000 });
      await page.waitForTimeout(300);
      report[`realtime-${variant}-${w}`] = await page.evaluate(() => ({ start_ms: window.__go, done_ms: window.__done, ran_ms: window.__done - window.__go, layout_shifts: window.__cls, cls: +window.__cls.reduce((s, e) => s + e[1], 0).toFixed(5), scrolled_during_entry_px: window.__maxScroll, scrollY_after: scrollY }));
      await ctx.close();
    }
  }
  fs.writeFileSync(OUT + 'entry-report.json', JSON.stringify(report, null, 1));
  for (const k in report) { const r = report[k]; console.log(k, JSON.stringify(r.max_step ? { end: r.end_ms, readable: r.headline_readable_ms, settled: r.headline_settled_ms, first: r.first_move_ms, seat: r.seat, endJump: r.end_jump_px, left: [r.entry_node_left, r.animations_left], console: r.console, steps: Object.fromEntries(Object.entries(r.max_step).map(([a, b]) => [a, `${b.px_per_20ms}px@${b.at} o${b.opacity_per_20ms}@${b.at_o}`])) } : r)); }
  await browser.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
