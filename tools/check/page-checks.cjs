/* The other checks of the quality bar. node tools/check/page-checks.cjs [section,section]  -> proof pictures + checks-report.json in $OUT (default: the temp folder og-page-checks); needs the preview server on port 4480 (node tools/serve.mjs) */
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const zlib = require('zlib');
const OUT = (process.env.OUT || require('os').tmpdir() + '/og-page-checks') + '/';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:4480';
const REPO = require('path').resolve(__dirname, '..', '..') + '/';
const only = (process.argv[2] || '').split(',').filter(Boolean);
const want = n => !only.length || only.includes(n);
const report = {};

const sheet = async (shots, file, cols, tw) => {
  const meta = await sharp(shots[0].buf).metadata();
  const th = Math.round(tw * meta.height / meta.width), pad = 8, lab = 22;
  const rows = Math.ceil(shots.length / cols);
  const comps = [];
  for (let i = 0; i < shots.length; i++) {
    const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + lab + pad);
    comps.push({ input: await sharp(shots[i].buf).resize(tw, th, { fit: 'fill' }).toBuffer(), left: x, top: y + lab });
    comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${lab}"><text x="0" y="16" font-family="monospace" font-size="14" fill="#E8C873">${shots[i].label}</text></svg>`), left: x, top: y });
  }
  await sharp({ create: { width: cols * (tw + pad) + pad, height: rows * (th + lab + pad) + pad, channels: 3, background: '#05080F' } }).composite(comps).jpeg({ quality: 84 }).toFile(OUT + file);
};
const watch = (page, bag) => {
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) bag.console.push(m.text()); });
  page.on('pageerror', e => bag.console.push(String(e)));
  page.on('request', r => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('about:')) bag.outside.push(u.slice(0, 120)); });
  page.on('response', r => { if (r.status() >= 400) bag.failed.push(r.status() + ' ' + r.url()); });
};
const section = async (name, fn) => { if (!want(name)) return; try { report[name] = await fn(); } catch (e) { report[name] = { FAILED: String(e).slice(0, 400) }; } console.log(name, JSON.stringify(report[name])); };

(async () => {
  const browser = await chromium.launch();

  /* 1. a chapter arrives: reveal + camera, stepped (CSS transitions paused, currentTime by hand) */
  for (const [w, h, dpr] of [[1440, 900, 1], [390, 844, 2]]) {
    for (const id of ['f-lobby', 'f-followups']) {
      await section(`camera-${id}-${w}`, async () => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
        const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
        await page.goto(`${BASE}/os/?entry=none&manual=1`);
        await page.waitForFunction(() => document.fonts.status === 'loaded');
        const info = await page.evaluate(async (id) => {
          const f = document.getElementById(id), b = f.closest('.rv');
          b.scrollIntoView({ block: 'center', behavior: 'instant' });
          const imgs = [...b.querySelectorAll('img')].filter(i => getComputedStyle(i).display !== 'none');
          imgs.forEach(i => { i.loading = 'eager'; });
          await Promise.all(imgs.map(i => i.decode().catch(() => {})));
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          b.classList.add('in');
          b.getBoundingClientRect();
          await new Promise(r => requestAnimationFrame(r));
          const an = document.getAnimations(); an.forEach(a => a.pause());
          window.__an = an;
          return { n: an.length, end: Math.max(...an.map(a => a.effect.getComputedTiming().endTime)) };
        }, id);
        const fine = await page.evaluate(({ id, end }) => {
          const f = document.getElementById(id), cam = f.querySelector('.cam'), det = [...f.querySelectorAll('.detail')].filter(i => getComputedStyle(i).display !== 'none')[0], note = f.querySelector('.cam-note');
          const rows = [];
          for (let t = 0; t <= end + 40; t += 20) {
            window.__an.forEach(a => { a.currentTime = t; });
            const m = new DOMMatrix(getComputedStyle(cam).transform), r = f.getBoundingClientRect();
            rows.push([t, +m.a.toFixed(4), +m.e.toFixed(2), +m.f.toFixed(2), det ? +(+getComputedStyle(det).opacity).toFixed(3) : null, +(+getComputedStyle(note).opacity).toFixed(3), +r.top.toFixed(2), +(+getComputedStyle(f.parentElement).opacity).toFixed(3)]);
          }
          return rows;
        }, { id, end: info.end });
        let maxScale = 0, maxMove = 0, maxTop = 0;
        for (let i = 1; i < fine.length; i++) { maxScale = Math.max(maxScale, Math.abs(fine[i][1] - fine[i - 1][1])); maxMove = Math.max(maxMove, Math.abs(fine[i][2] - fine[i - 1][2]), Math.abs(fine[i][3] - fine[i - 1][3])); maxTop = Math.max(maxTop, Math.abs(fine[i][6] - fine[i - 1][6])); }
        const camStart = fine.find((r, i) => i && r[1] !== fine[0][1]), camEnd = fine.find(r => r[1] === fine[fine.length - 1][1]);
        const detStart = fine.find(r => r[4] > 0), detEnd = fine.find(r => r[4] === 1), noteStart = fine.find(r => r[5] > 0);
        const shots = []; const step = Math.max(200, Math.ceil(info.end / 11 / 20) * 20);
        const clip = await page.evaluate((id) => { const r = document.getElementById(id).closest('.rv').getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 20), width: innerWidth, height: Math.min(innerHeight - Math.max(0, r.top - 20), r.height + 40) }; }, id);
        for (let t = 0; t <= info.end + step; t += step) { await page.evaluate(t => { window.__an.forEach(a => { a.currentTime = t; }); }, t); shots.push({ label: `${id} ${w}  t=${t} ms`, buf: await page.screenshot({ type: 'jpeg', quality: 86, clip }) }); }
        await sheet(shots, `camera-${id}-${w}.jpg`, w < 500 ? 7 : 4, w < 500 ? 250 : 470);
        await ctx.close();
        return { transitions: info.n, end_ms: info.end, cam_scale: [fine[0][1], fine[fine.length - 1][1]], cam_moves_ms: [camStart && camStart[0], camEnd && camEnd[0]], sharp_crop_fades_ms: [detStart && detStart[0], detEnd && detEnd[0]], note_starts_ms: noteStart && noteStart[0], max_scale_step_20ms: +maxScale.toFixed(4), max_cam_move_px_20ms: +maxMove.toFixed(2), max_frame_rise_px_20ms: +maxTop.toFixed(2), console: bag.console, outside: bag.outside, failed: bag.failed };
      });
    }
  }

  /* 2. the Field Map plays its four layers once (real time), then a click takes over */
  await section('fieldmap-1440', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
    await page.goto(`${BASE}/os/?entry=none`);
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    await page.evaluate(() => {
      const b = document.querySelector('[data-layers]'); window.__log = []; const t0 = performance.now();
      const snap = () => { const on = [...b.querySelectorAll('.layer')].map(l => l.classList.contains('on') ? 1 : 0).join(''), pr = [...b.querySelectorAll('.tg')].map(t => t.getAttribute('aria-pressed') === 'true' ? 1 : 0).join(''), au = [...b.querySelectorAll('.tg')].map(t => t.classList.contains('is-auto') ? 1 : 0).join(''); const k = on + '|' + pr + '|' + au; if (!window.__log.length || window.__log[window.__log.length - 1][1] !== k) window.__log.push([Math.round(performance.now() - t0), k]); };
      b.addEventListener('arrive', () => window.__log.push([Math.round(performance.now() - t0), 'ARRIVE']));
      setInterval(snap, 40); snap();
      b.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    const shots = []; const frame = page.locator('#f-fieldmap');
    for (let i = 0; i < 9; i++) { await page.waitForTimeout(i === 0 ? 700 : 1150); shots.push({ label: `field map  ~${700 + i * 1150} ms after scroll`, buf: await frame.screenshot({ type: 'jpeg', quality: 86 }) }); }
    const log1 = await page.evaluate(() => window.__log.slice());
    await page.locator('[data-layers] .tg').nth(1).click();
    await page.waitForTimeout(700);
    shots.push({ label: 'after click on "Leads"', buf: await frame.screenshot({ type: 'jpeg', quality: 86 }) });
    const log2 = await page.evaluate(() => window.__log.slice(-2));
    await sheet(shots, 'fieldmap-1440.jpg', 5, 380);
    await ctx.close();
    return { 'states (ms: layers on | toggle pressed | toggle filling)': log1, after_click: log2, console: bag.console, outside: bag.outside, failed: bag.failed };
  });

  /* 3. reduced motion */
  await section('reduced-motion', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
    await page.goto(`${BASE}/os/`);
    await page.waitForFunction(() => window.__entry && window.__entry.ready);
    const top = await page.evaluate(() => ({ mode: window.__entry.mode, entry_node: !!document.querySelector('.entry'), headline_top_offsets: [...document.querySelectorAll('.hero .line>span')].map(e => getComputedStyle(e).transform), window_opacity: getComputedStyle(document.querySelector('.window .frame')).opacity, running: document.getAnimations().length }));
    const s0 = await page.screenshot({ type: 'jpeg', quality: 86 });
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    let maxDur = 0, moving = 0;
    for (let y = 0; y < H; y += 450) {
      await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(90);
      const r = await page.evaluate(() => { const an = document.getAnimations(); let d = 0, mv = 0; an.forEach(a => { const t = a.effect.getComputedTiming(); d = Math.max(d, t.endTime); if (a.transitionProperty && a.transitionProperty !== 'opacity' && !/color|border|background|box-shadow|visibility/.test(a.transitionProperty)) mv++; }); return [d, mv, an.map(a => a.transitionProperty || a.animationName).filter((v, i, s) => s.indexOf(v) === i)]; });
      maxDur = Math.max(maxDur, r[0]); moving += r[1]; if (r[1]) (top.moving_props = top.moving_props || []).push(...r[2]);
    }
    await page.waitForTimeout(500);
    const end = await page.evaluate(() => ({ blocks: document.querySelectorAll('.rv').length, arrived: document.querySelectorAll('.rv.in').length, cams_at_end: [...document.querySelectorAll('.cam')].every(c => { const want = getComputedStyle(c).getPropertyValue('--cam'); return getComputedStyle(c).transform !== 'none' || !want; }), field_auto: document.querySelectorAll('.tg.is-auto').length }));
    await page.evaluate(() => document.getElementById('f-lobby').scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(400);
    const s1 = await page.screenshot({ type: 'jpeg', quality: 86 });
    await sheet([{ label: 'reduced motion: first view, no entry', buf: s0 }, { label: 'reduced motion: a chapter, final framing', buf: s1 }], 'reduced-motion-1440.jpg', 2, 700);
    await ctx.close();
    return Object.assign(top, end, { longest_transition_ms: maxDur, transitions_that_move: moving, console: bag.console, outside: bag.outside, failed: bag.failed });
  });

  /* 4. keyboard focus: every stop shows a ring */
  for (const [path, name] of [['/os/?entry=none', 'main'], ['/os/reps.html', 'reps']]) {
    await section(`focus-${name}`, async () => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
      await page.goto(BASE + path); await page.waitForFunction(() => document.fonts.status === 'loaded');
      const stops = [], shots = []; let bad = [];
      for (let i = 0; i < 90; i++) {
        await page.keyboard.press('Tab'); await page.waitForTimeout(40);
        const s = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), cls: (e.className || '').toString().slice(0, 30), text: (e.innerText || e.getAttribute('aria-label') || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 34), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2, inView: r.bottom > 0 && r.top < innerHeight && r.width > 0, opacity: cs.opacity, key: e.tagName + '|' + (e.id || '') + '|' + (e.getAttribute('href') || e.name || '') + '|' + (e.innerText || '').slice(0, 20) + '|' + Math.round(r.top + scrollY) }; });
        if (!s) break; if (stops.length && s.key === stops[0].key) break;
        stops.push(s); if (!s.ring || !s.inView) bad.push(s);
        if ([0, 2, 5, 9, 14, 20, 27, 33].includes(i)) { const r = await page.evaluate(() => { const b = document.activeElement.getBoundingClientRect(); return { x: Math.max(0, b.left - 90), y: Math.max(0, b.top - 60), width: Math.min(innerWidth - Math.max(0, b.left - 90), Math.min(520, b.width + 180)), height: Math.min(innerHeight - Math.max(0, b.top - 60), Math.min(300, b.height + 120)) }; }); if (r.width > 20 && r.height > 20) shots.push({ label: `${name} tab ${i + 1}: ${s.text.slice(0, 22)}`, buf: await sharp(await page.screenshot({ type: 'png', clip: r })).resize(520, 300, { fit: 'contain', background: '#05080F' }).jpeg({ quality: 88 }).toBuffer() }); }
      }
      if (shots.length) await sheet(shots, `focus-${name}-1440.jpg`, 4, 380);
      await ctx.close();
      return { stops: stops.length, order: stops.map(s => s.text || s.tag).join(' > ').slice(0, 900), without_ring_or_off_view: bad.map(b => `${b.tag}.${b.cls} "${b.text}" ${b.outline} inView=${b.inView}`), sample_outline: stops[0] && stops[0].outline, console: bag.console, outside: bag.outside, failed: bag.failed };
    });
  }

  /* 5. view transitions */
  await section('view-transitions', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { addEventListener('pagereveal', e => { window.__vt = e.viewTransition ? 'yes' : 'no'; }); addEventListener('pageswap', e => { try { sessionStorage.setItem('__swap', (e.viewTransition ? 'yes' : 'no') + '|' + [...document.querySelectorAll('[style*="view-transition-name"]')].map(x => x.id + ':' + x.style.viewTransitionName).join(',')); } catch (err) {} }); });
    const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
    await page.route('**/os/tour_*.html*', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><title>stub tour</title><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}body{background:#0C1320;color:#fff}.s{view-transition-name:og-stage;width:800px;height:500px;background:#333}</style></head><body><div class="s">stub of the tour stage (test only, not a file)</div></body></html>' }));
    await page.goto(`${BASE}/os/?entry=none`); await page.waitForFunction(() => document.fonts.status === 'loaded');
    const a = await page.evaluate(() => {
      let rule = 'not found';
      for (const ss of document.styleSheets) { const walk = rs => { for (const r of rs) { if (r.constructor.name === 'CSSViewTransitionRule') rule = `parsed (navigation: ${r.navigation}), inside: ${r.parentRule ? r.parentRule.conditionText || r.parentRule.constructor.name : 'top level'}`; else if (r.cssRules) walk(r.cssRules); } }; try { walk(ss.cssRules); } catch (e) {} }
      return { api: typeof document.startViewTransition, rule, mark_name: getComputedStyle(document.querySelector('.nav .brand-mark')).viewTransitionName, expect_link: !!document.querySelector('link[rel="expect"]') };
    });
    await page.evaluate(() => document.querySelector('a[href="/os/reps.html"]').scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(1600);
    await page.locator('a[href="/os/reps.html"]').first().click();
    await page.waitForURL('**/os/reps.html'); await page.waitForTimeout(900);
    const b = await page.evaluate(() => ({ url: location.pathname, arrived_with_transition: window.__vt, left_with: sessionStorage.getItem('__swap'), mark_name: getComputedStyle(document.querySelector('.nav .brand-mark')).viewTransitionName }));
    await page.goto(`${BASE}/os/?entry=none`); await page.waitForFunction(() => document.fonts.status === 'loaded');
    await page.evaluate(() => document.getElementById('t-admin').scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(1500);
    await page.locator('#tours .tour').first().click();
    await page.waitForURL('**/os/tour_admin.html*'); await page.waitForTimeout(900);
    const c = await page.evaluate(() => ({ url: location.pathname + location.hash, arrived_with_transition: window.__vt, left_with: sessionStorage.getItem('__swap'), stage_id_stored: sessionStorage.getItem('ogos-stage') }));
    await page.goBack(); await page.waitForTimeout(1200);
    const dd = await page.evaluate(() => ({ url: location.pathname, back_with_transition: window.__vt, named_now: [...document.querySelectorAll('[style*="view-transition-name"]')].map(x => x.id + ':' + x.style.viewTransitionName), stage_id_stored: sessionStorage.getItem('ogos-stage'), entry: window.__entry && window.__entry.mode, scrollY: Math.round(scrollY) }));
    await ctx.close();
    return { index: a, to_reps: b, to_tour: c, back: dd, console: bag.console, outside: bag.outside, failed: bag.failed.filter(f => !/tour_/.test(f)) };
  });

  /* 6. the rep form */
  await section('rep-form', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage(); const bag = { console: [], outside: [], failed: [] }; watch(page, bag);
    const reqs = []; page.on('request', r => reqs.push(r.method() + ' ' + r.url().replace(BASE, '')));
    await page.goto(`${BASE}/os/reps.html`); await page.waitForFunction(() => document.fonts.status === 'loaded'); await page.waitForTimeout(600);
    const before = reqs.length;
    await page.evaluate(() => { window.__enc = []; const o = window.encodeURIComponent; window.encodeURIComponent = s => { window.__enc.push(String(s)); return o(s); }; document.getElementById('rep-form').scrollIntoView({ block: 'start', behavior: 'instant' }); });
    await page.waitForTimeout(700);
    const attrs = await page.evaluate(() => { const f = document.getElementById('rep-form'); return { action: f.getAttribute('action'), method: f.method, enctype: f.enctype, fields: [...f.elements].filter(e => e.name).map(e => `${e.name}${e.required ? '*' : ''}`).filter((v, i, s) => s.indexOf(v) === i).join(' '), note_by_button: (document.querySelector('.send') || f).innerText.replace(/\s+/g, ' ').slice(0, 200) }; });
    await page.locator('#rep-form [type=submit]').click(); await page.waitForTimeout(250);
    const empty = await page.evaluate(() => ({ composed: window.__enc.length, valid: document.getElementById('rep-form').checkValidity(), focus_on: document.activeElement && document.activeElement.name, status_hidden: document.getElementById('rep-status').hidden }));
    const fill = async (n, v) => { const el = page.locator(`#rep-form [name="${n}"]`).first(); if (await el.count()) { const tag = await el.evaluate(e => e.tagName + ':' + (e.type || '')); if (/SELECT/.test(tag)) await el.selectOption({ index: 1 }); else if (/radio/.test(tag)) await page.locator(`#rep-form [name="${n}"][value="yes"]`).check({ force: true }); else if (/checkbox/.test(tag)) await el.check({ force: true }); else await el.fill(v); } };
    await fill('name', 'Test Person'); await fill('email', 'test.person@example.com'); await fill('phone', '(216) 555-0142'); await fill('place', 'Columbus, Ohio, USA'); await fill('zone', 'ET'); await fill('hours', '20'); await fill('experience', 'Two years of phone sales & support'); await fill('license', ''); await fill('license_state', 'Ohio'); await fill('heard', 'A friend'); await fill('message', 'Line one\nLine two');
    for (const n of ['adult', 'age', 'agree', 'consent', 'texts']) await fill(n, '');
    await page.evaluate(() => { [...document.querySelectorAll('#rep-form input[type=checkbox][required]')].forEach(c => { if (!c.checked) c.click(); }); });
    const shot1 = await page.locator('#rep-form').screenshot({ type: 'jpeg', quality: 86 });
    await page.locator('#rep-form [type=submit]').click(); await page.waitForTimeout(500);
    const sent = await page.evaluate(() => ({ valid: document.getElementById('rep-form').checkValidity(), invalid: [...document.getElementById('rep-form').elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name), subject: window.__enc[0], body: window.__enc[1], status: document.getElementById('rep-status').textContent, url_now: location.href.replace(location.origin, '') }));
    const shot2 = await page.locator('#rep-form').screenshot({ type: 'jpeg', quality: 86 });
    fs.writeFileSync(OUT + 'rep-form-filled-1440.jpg', shot1); fs.writeFileSync(OUT + 'rep-form-after-send-1440.jpg', shot2);
    await ctx.close();
    return { form: attrs, empty_submit: empty, filled_submit: sent, requests_after_page_load: reqs.slice(before), console: bag.console, outside: bag.outside, failed: bag.failed };
  });

  /* 7. words */
  await section('words', async () => {
    const BAN = ['cockpit', 'command deck', 'war room', 'engine', 'intelligence', 'operating system', 'ecosystem', 'network effect', 'seamless', 'powerful', 'robust', 'revolutionary', 'game-changing', 'next-gen', 'cutting-edge', 'world-class', 'unlock', 'supercharge', 'leverage', 'turnkey', 'end-to-end', 'frictionless', 'ai-powered', 'byok', 'at rest', 'gated', 'attribution', 'pipeline', 'proven', 'battle-tested', 'earn up to', 'six figures', 'roi', 'returns', 'yield', 'cash flow', 'passive income', 'guaranteed', 'always', 'never', '100%', 'audited', '#1', 'the only', 'most advanced', 'trusted by', 'listings', 'listing', 'marketplace', 'agent', 'mls', 'realtor', 'fund', 'pool', 'shares', 'syndicate', 'accredited', 'hiring', 'job', 'position', 'salary', 'staff', 'employee', 'full-time', 'benefits', 'career', 'compliant', 'attorney-approved', 'multi-line', 'blast', 'ringless', 'real-time', 'accurate', 'official', 'powered by', 'motivated', 'distressed', 'desperate', 'lowball', 'bad area', 'rough area', 'safe', 'limited spots', 'free forever', 'no cost', '70% rule', 'log in', 'login', 'best', 'first', 'exit', 'gate', 'invest with us'];
    const out = {};
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    for (const [path, name] of [['/os/?entry=none', 'main'], ['/os/reps.html', 'reps']]) {
      await page.goto(BASE + path);
      const text = await page.evaluate(() => { const t = document.body.innerText + '\n' + [...document.querySelectorAll('[alt],[aria-label],[title],[placeholder]')].map(e => (e.getAttribute('alt') || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.getAttribute('placeholder') || '')).join('\n') + '\n' + document.title + '\n' + [...document.querySelectorAll('meta[content]')].map(m => m.content).join('\n'); return t; });
      const html = fs.readFileSync(REPO + (name === 'main' ? 'os/index.html' : 'os/reps.html'), 'utf8');
      const hits = []; const low = text.toLowerCase();
      for (const w of BAN) { const re = new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&') + '([^a-z0-9]|$)', 'g'); let m; while ((m = re.exec(low))) hits.push(`${w}: "…${text.slice(Math.max(0, m.index - 34), m.index + w.length + 30).replace(/\s+/g, ' ')}…"`); }
      const sentences = text.split(/(?<=[.?])\s+|\n+/).map(s => s.trim()).filter(s => s.split(/\s+/).length > 18);
      out[name] = { em_dashes_in_file: (html.match(/—|&mdash;|&#8212;/g) || []).length, en_dashes_in_file: (html.match(/–|&ndash;/g) || []).length, exclamation_marks_in_text: (text.match(/!/g) || []).length, words_to_look_at: hits, sentences_over_18_words: sentences.map(s => s.slice(0, 200)), robots: await page.evaluate(() => (document.querySelector('meta[name=robots]') || {}).content) };
    }
    await ctx.close(); return out;
  });

  /* 8. weights: what the first view needs, and every picture at device scale 2 against its file */
  for (const [w, h, dpr] of [[1440, 900, 1], [1440, 900, 2], [390, 844, 3]]) {
    await section(`weight-${w}@${dpr}`, async () => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      const page = await ctx.newPage(); const got = [];
      page.on('response', async r => { try { const b = await r.body(); got.push([r.url().replace(BASE, '').replace(/\?.*$/, ''), b.length, (r.headers()['content-type'] || '').split(';')[0]]); } catch (e) {} });
      await page.goto(`${BASE}/os/?entry=full&hold=1`);
      await page.waitForFunction(() => window.__entry && window.__entry.ready); await page.waitForTimeout(1200);
      const kb = n => +(n / 1024).toFixed(1); const sum = f => got.filter(f).reduce((s, g) => s + g[1], 0);
      const textGz = got.filter(g => /html|css|javascript/.test(g[2])).reduce((s, g) => { const p = g[0] === '/os/' ? 'os/index.html' : g[0].replace(/^\//, ''); try { return s + zlib.gzipSync(fs.readFileSync(REPO + p)).length; } catch (e) { return s + g[1]; } }, 0);
      await ctx.close();
      return { requests: got.length, total_kb_raw: kb(sum(() => true)), images_kb: kb(sum(g => /image/.test(g[2]))), fonts_kb: kb(sum(g => /font/.test(g[2]) || /woff2/.test(g[0]))), html_css_js_kb_raw: kb(sum(g => /html|css|javascript/.test(g[2]))), html_css_js_kb_gzip: kb(textGz), total_kb_with_gzip_text: kb(sum(g => !/html|css|javascript/.test(g[2])) + textGz), files: got.map(g => `${g[0].split('/').pop() || '/os/'} ${kb(g[1])}`) };
    });
  }
  for (const [path, name, w, h, dpr] of [['/os/?entry=none', 'main', 1440, 900, 2], ['/os/reps.html', 'reps', 1440, 900, 2], ['/os/?entry=none', 'main', 390, 844, 3], ['/os/?entry=none', 'main', 1280, 800, 2]]) {
    await section(`sharp-${name}-${w}@${dpr}`, async () => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      await page.goto(BASE + path); await page.waitForFunction(() => document.fonts.status === 'loaded');
      const H = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < H; y += 500) { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(140); }
      await page.waitForTimeout(3200);
      const rows = await page.evaluate(async () => {
        const out = [];
        for (const i of document.querySelectorAll('img')) {
          if (getComputedStyle(i).display === 'none' || !i.currentSrc) continue;
          const lay = i.closest('.layer'); if (lay && !lay.classList.contains('on')) continue;
          try { await i.decode(); } catch (e) {}
          const r = i.getBoundingClientRect(); if (r.width < 2) continue;
          let bw = 0, bh = 0; try { const bm = await createImageBitmap(await (await fetch(i.currentSrc)).blob()); bw = bm.width; bh = bm.height; } catch (e) { continue; }
          const cover = getComputedStyle(i).objectFit === 'cover', drawn = (cover ? Math.max(r.width, r.height * bw / bh) : r.width) * devicePixelRatio;
          out.push({ file: i.currentSrc.split('/').pop().replace(/\?.*$/, ''), natural: bw, shown_device_px: +drawn.toFixed(1), ratio: +(drawn / bw).toFixed(3), kind: /photos\//.test(i.currentSrc) ? 'photo' : /brand\//.test(i.currentSrc) ? 'brand' : 'screen' });
        }
        return out;
      });
      const crops = [];
      if (name === 'main' && w === 1440) for (const [sel, label] of [['.window .frame-view', 'lit window'], ['#t-admin', 'tour card shot'], ['#f-lobby .frame-view', 'lobby: main feature'], ['#f-followups .frame-view', 'follow-ups: main feature'], ['#f-newcity .frame-view', 'market map (1x preview)']]) {
        await page.evaluate(sel => document.querySelector(sel).scrollIntoView({ block: 'center', behavior: 'instant' }), sel); await page.waitForTimeout(3600);
        const r = await page.evaluate(sel => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(b.left + b.width * .28), y: Math.round(b.top + b.height * .30), width: 350, height: 230 }; }, sel);
        crops.push({ label: label + ' (1:1 device px)', buf: await page.screenshot({ type: 'png', clip: r }) });
      }
      if (crops.length) { const meta = await sharp(crops[0].buf).metadata(); await sheet(crops, `sharp-1to1-${w}@${dpr}.png.jpg`, 3, meta.width); const comps = []; let y = 0; for (const c of crops) { comps.push({ input: c.buf, left: 0, top: y }); y += meta.height + 6; } await sharp({ create: { width: meta.width, height: y, channels: 3, background: '#05080F' } }).composite(comps).png().toFile(OUT + `sharp-1to1-${w}@${dpr}.png`); }
      await ctx.close();
      const upscaled = rows.filter(r => r.ratio > 1.001), exact = rows.filter(r => Math.abs(r.ratio - 1) <= 0.002), down = rows.filter(r => r.ratio < 0.998);
      return { pictures: rows.length, exact_1_to_1: exact.map(r => r.file).join(' '), shown_smaller_than_file: down.map(r => `${r.file} x${r.ratio}`), SHOWN_LARGER_THAN_FILE: upscaled.map(r => `${r.kind} ${r.file} x${r.ratio}`) };
    });
  }

  let old = {}; try { old = JSON.parse(fs.readFileSync(OUT + 'checks-report.json', 'utf8')); } catch (e) {}
  fs.writeFileSync(OUT + 'checks-report.json', JSON.stringify(Object.assign(old, report), null, 1));
  await browser.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
