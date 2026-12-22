/* OG OS site · a screen picture, enlarged. One viewer for the pages (site.js) and for the tours (tour.js). No library.

   OGZoom.open(source, event) opens a capture, whole and large, in a dialog. The picture grows out of its frame and goes back into
   it. There it is dragged, pinched, wheeled, stepped with two buttons, and closed (button, Escape, a tap beside it, Back).
   The large files are loaded only here. The picture's box always has the size it is shown at; a transform moves it only while a
   finger or an animation is at work, so at rest every pixel is drawn sharp.

   A source says what opens and where it stands in the page:
     z       { w, h: the capture, CSS px · ws: the file widths this browser can get (the first is loaded at once, a second, larger
               one only when the size shown needs it) · rd: the width to open at on a narrow screen, as a share of w · addr, tag,
               credit: the words of the two bars }
     url     (width) -> the address of that file
     seat    () -> where the frame's own picture stands now: { R: the frame's window (a rect) · X, Y, k0: the place and the scale at
               which the whole capture would lie exactly over that picture · seen: the window is on screen · round: the radius of
               its two lower corners · key: what the frame shows (closing flies home only while that is what it showed at opening) }
     pics    (seat) -> the pictures the frame shows now, [{ src, alt, left, top, width }] in screen px. They stand in until the
               large file is there, so the first frame of the opening is the frame itself.
     inside  (event target) -> true when it is in the frame's window: the view then opens around the spot that was tapped
     hide    (on) -> the frame stands empty while its picture is out, enlarged, and gets it back afterwards

   The styles of the dialog are in this file too (CSS below), so a page needs nothing but this script. */
(() => {
  const d = document;
  if (!window.HTMLDialogElement || !d.documentElement.animate) return;
  const $ = (s, c = d) => c.querySelector(s), $$ = (s, c = d) => [...c.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EASE = { out: 'cubic-bezier(.16,1,.3,1)', io: 'cubic-bezier(.65,0,.35,1)' };
  const MONO = 'var(--font-mono,"JetBrains Mono",ui-monospace,Menlo,monospace)';
  const CSS = `
.zv,.zv *{box-sizing:border-box}
.zv{position:fixed;inset:0;width:auto;height:auto;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:var(--mist-50,#F2EEE4);overflow:hidden;
  touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overscroll-behavior:contain;outline:0}
.zv::backdrop{background:transparent}
.zv-back{position:absolute;inset:0;background:var(--night-950,#080D17);opacity:0}
.zv-stage{position:absolute;inset:0;overflow:hidden;cursor:grab;touch-action:none}
.zv-stage.is-drag{cursor:grabbing}
.zv-pic{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;border-radius:10px;overflow:hidden;background:#E4E6EA;box-shadow:0 0 0 1px rgba(242,238,228,.08),0 40px 90px -40px rgba(0,0,0,.8)}
.zv-pic img{position:absolute;left:0;top:0;display:block;width:100%;height:auto;max-width:none;pointer-events:none;-webkit-user-drag:none}
.zv-pic .zv-hi{height:100%;opacity:0;transition:opacity 220ms linear}
.zv-pic .zv-hi.is-in{opacity:1}
.zv-top,.zv-bot{position:absolute;left:0;right:0;display:flex;align-items:center;gap:10px;background:var(--night-900,#0C1320);opacity:0;pointer-events:none;transition:opacity 140ms linear}
.zv-top{top:0;padding:calc(8px + env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) 8px max(14px,env(safe-area-inset-left));border-bottom:1px solid var(--line-night,rgba(242,238,228,.10))}
.zv-bot{bottom:0;padding:8px max(14px,env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));border-top:1px solid var(--line-night,rgba(242,238,228,.10))}
.zv.is-open .zv-top,.zv.is-open .zv-bot{opacity:1;transition:opacity 220ms linear var(--zv-in,500ms)}   /* the bars come when the night behind them is whole: no page header shows through their words */
.zv.is-open .zv-top>*,.zv.is-open .zv-bot>*{pointer-events:auto}
.zv-load{position:absolute;left:0;right:0;bottom:-2px;height:2px;overflow:hidden;opacity:0;transition:opacity 200ms linear}
.zv.is-open .zv-top>.zv-load{pointer-events:none}
.zv.is-loading .zv-load{opacity:1}
.zv.is-loading .zv-load::before{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;background:var(--gold-300,#D6B876);animation:zv-load 1150ms cubic-bezier(.45,0,.55,1) infinite}
@keyframes zv-load{from{transform:translateX(-100%)}to{transform:translateX(295%)}}
@media (prefers-reduced-motion:reduce){.zv.is-loading .zv-load::before{animation:none;width:100%;opacity:.5}}
.zv-addr{flex:0 1 auto;min-width:0;margin:0;height:22px;padding:0 12px;border-radius:6px;background:rgba(242,238,228,.06);display:flex;align-items:center;justify-content:flex-start;gap:7px;
  font:600 11px/1 ${MONO};letter-spacing:.03em;color:var(--mist-300,#B9BFCC);white-space:nowrap;overflow:hidden}
.zv-addr span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.zv-addr[hidden]{display:none}
.zv-tag{flex:none;display:inline-block;font:600 10px/1 ${MONO};letter-spacing:.14em;text-transform:uppercase;color:var(--gold-300,#D6B876);background:transparent;
  border:1px solid var(--line-gold,rgba(214,184,118,.38));border-radius:4px;padding:5px 7px 4px;white-space:nowrap}
.zv-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border-radius:50%;border:1px solid var(--line-night-strong,rgba(242,238,228,.18));
  background:var(--night-800,#111A2B);color:var(--mist-50,#F2EEE4);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:border-color 180ms linear,color 180ms linear}
.zv-btn svg{width:14px;height:14px}
.zv-btn:disabled{opacity:.38;cursor:default}
@media (hover:hover){.zv-btn:not(:disabled):hover{border-color:var(--gold-300,#D6B876);color:var(--gold-200,#E6D8B2)}}
.zv-btn:focus-visible{outline:2px solid var(--gold-300,#D6B876);outline-offset:2px}
.zv-x{margin-left:auto}
.zv-say{flex:1 1 auto;min-width:0;font:600 10px/1.5 ${MONO};letter-spacing:.14em;text-transform:uppercase;color:var(--mist-300,#B9BFCC);transition:opacity 600ms linear}
.zv-say.is-used{opacity:0}
.zv-credit{flex:0 1 auto;min-width:0;margin-left:auto;text-align:right;font:600 10px/1.3 ${MONO};letter-spacing:.12em;text-transform:uppercase;color:var(--mist-400,#9AA2B3)}
.zv-say .m-touch{display:none}
@media (hover:none){.zv-say .m-touch{display:inline} .zv-say .m-mouse{display:none}}
@media (max-width:640px){.zv-addr{padding:0 8px;font-size:10px} .zv.has-credit .zv-say{display:none}}   /* a narrow bar holds the credit or the hint, never two wrapped lines */
/* a phone held the wide way: the two bars are slim, so the picture keeps the height */
@media (max-height:480px){.zv-top{padding-top:calc(4px + env(safe-area-inset-top));padding-bottom:4px} .zv-bot{padding-top:4px;padding-bottom:calc(4px + env(safe-area-inset-bottom))} .zv-btn{width:38px;height:38px}}
`;
  const svg = p => `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${p}"/></svg>`;
  const tf = (x, y, k) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${k.toFixed(5)})`;
  const dpr = () => Math.min(window.devicePixelRatio || 1, 3), M = 10;
  const FREE = 'inset(0px 0px 0px 0px round 10px 10px 10px 10px)';
  let dlg, back, stage, pic, top, bot, say, bIn, bOut;
  let S = null;                                        // the open picture, or null
  let W0, H0, w, h, x, y, k, fitW, readW, maxW;        // its own size, its box as laid out, the passing scale on it, the three stops
  let anim = null, raf = 0, g = null, lastTap = null, hiW = 0, wheelW = 0, wheelT = 0, rolling = false, tx = 0, ty = 0;
  const pts = new Map();

  function build() {
    if (dlg) return;
    const st = d.createElement('style'); st.textContent = CSS; d.head.appendChild(st);
    dlg = d.createElement('dialog'); dlg.className = 'zv'; dlg.tabIndex = -1; dlg.setAttribute('aria-label', 'Screen picture, enlarged');
    dlg.innerHTML = `<div class="zv-back"></div><div class="zv-stage"><div class="zv-pic"></div></div>
<div class="zv-top"><span class="zv-addr"><span></span></span><span class="zv-tag"></span><button class="zv-btn zv-x" type="button" aria-label="Close">${svg('M2.5 2.5l9 9M11.5 2.5l-9 9')}</button><span class="zv-load"></span></div>
<div class="zv-bot"><button class="zv-btn" type="button" data-step="-1" aria-label="Zoom out">${svg('M2.5 7h9')}</button><button class="zv-btn" type="button" data-step="1" aria-label="Zoom in">${svg('M2.5 7h9M7 2.5v9')}</button>
<span class="zv-say"><span class="m-touch">Drag to move · pinch to zoom</span><span class="m-mouse">Scroll or drag to move · click to zoom</span></span><span class="zv-credit"></span></div>`;
    d.body.appendChild(dlg);
    back = $('.zv-back', dlg); stage = $('.zv-stage', dlg); pic = $('.zv-pic', dlg); top = $('.zv-top', dlg); bot = $('.zv-bot', dlg); say = $('.zv-say', dlg);
    [bOut, bIn] = $$('[data-step]', dlg);
    $('.zv-x', dlg).addEventListener('click', () => close());
    $$('[data-step]', dlg).forEach(b => b.addEventListener('click', () => step(+b.dataset.step)));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.addEventListener('close', () => { if (S) { reset(); if (history.state && history.state.ogz) history.back(); } });   // closed by the browser itself
    dlg.addEventListener('keydown', keys);
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel'].forEach(t => stage.addEventListener(t, up));
    /* the page behind never scrolls or zooms while the picture is open */
    dlg.addEventListener('wheel', wheel, { passive: false });
    ['touchmove', 'gesturestart'].forEach(t => dlg.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false }));
    addEventListener('popstate', () => { if (S && !S.closing) close(true); });
    addEventListener('resize', () => {
      if (!S || S.busy) return;
      halt(); commit();
      const whole = w <= fitW + 1; fitAddr(); stops();
      w = whole ? fitW : Math.min(maxW, Math.max(fitW, w)); h = w * H0 / W0; [x, y] = clamp(x, y, w, h); commit();
    });
  }
  /* the bar never cuts an address with dots: when the whole address has no room, the host alone says where the screen lives,
     and a bar too narrow even for that goes without it. The width the words get is compared with the width they need as the
     layout has them, in fractions of a pixel (the rounded scrollWidth and clientWidth let an address through that was a
     pixel too long, and the browser then cut it with dots). Where nothing can be measured, the words stay whole. */
  function fitAddr() {
    const chip = $('.zv-addr', dlg), el = $('span', chip), full = (S && S.z.addr) || '', i = full.indexOf('/');
    const fits = t => {
      el.textContent = t;
      const room = parseFloat(getComputedStyle(el).width);
      el.style.flex = 'none';                                  // not shrunk: the width its words need
      const need = parseFloat(getComputedStyle(el).width);
      el.style.flex = '';
      return !(room >= 0 && need >= 0) || need <= room + .01;
    };
    chip.hidden = false;
    if (full && (fits(full) || (i > 0 && fits(full.slice(0, i))))) return;
    chip.hidden = true;
  }

  /* the part of the dialog the picture may use: between the two bars */
  const safe = () => { const t = top.offsetHeight, b = bot.offsetHeight; return { l: 0, t, w: dlg.clientWidth, h: Math.max(120, dlg.clientHeight - t - b) }; };
  function stops() {
    const s = safe(), z = S.z, wsTop = z.ws[z.ws.length - 1];
    maxW = Math.min(1.5 * W0, wsTop / dpr());
    const fitH = (s.h - 2 * M) * W0 / H0;
    fitW = Math.min(s.w - 2 * M, fitH, maxW);
    /* the size it opens at. A desktop screen opens at its real size where the window is wide enough for that (a tall one is then
       moved up and down); on a narrow screen it opens at a size where the app's text reads, and is dragged. A phone capture opens
       at the width of the screen. When the whole picture fits at nearly that size, it opens whole. */
    const wide = s.w - 2 * M, tgt = z.rd ? Math.min(z.rd * W0, wide) : wide >= .75 * W0 ? Math.min(W0, wide) : .8 * W0;
    /* a tablet: the whole screen fits at 0.6 of its real size or more, where its text still reads. Then it opens whole. */
    const roomy = !z.rd && wide < .75 * W0 && fitW >= .6 * W0;
    readW = fitW >= .9 * tgt || roomy ? fitW : Math.max(fitW, Math.min(maxW, tgt));
  }
  const bounds = (bw, bh) => { const s = safe(), cx = s.l + (s.w - bw) / 2, cy = s.t + (s.h - bh) / 2;
    return { x0: bw <= s.w ? cx : s.l + s.w - bw, x1: bw <= s.w ? cx : s.l, y0: bh <= s.h ? cy : s.t + s.h - bh, y1: bh <= s.h ? cy : s.t }; };
  const clamp = (cx, cy, bw, bh) => { const b = bounds(bw, bh); return [Math.min(b.x1, Math.max(b.x0, cx)), Math.min(b.y1, Math.max(b.y0, cy))]; };
  const mid = () => { const s = safe(); return [s.l + s.w / 2, s.t + s.h / 2]; };
  const paint = () => { pic.style.transform = tf(x, y, k); };
  const used = () => say.classList.add('is-used');
  /* the passing scale becomes the box's own size: the picture is drawn again, sharp */
  function commit() {
    w *= k; h = w * H0 / W0; k = 1;
    pic.style.width = w.toFixed(2) + 'px'; pic.style.height = h.toFixed(2) + 'px'; paint();
    bOut.disabled = w <= fitW + .5; bIn.disabled = w >= maxW - .5;
    need();
  }
  /* stop whatever is moving the picture, at the place it has reached */
  function halt() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; rolling = false; }
    if (anim) { const m = new DOMMatrixReadOnly(getComputedStyle(pic).transform); x = m.e; y = m.f; k = m.a; anim.cancel(); anim = null; paint(); }
  }
  function glide(to, ms = 300, ease = EASE.out) {
    const k2 = to.w / w;
    if (RM || (Math.abs(to.x - x) < .5 && Math.abs(to.y - y) < .5 && Math.abs(k2 - k) < .002)) { x = to.x; y = to.y; k = k2; commit(); return; }
    const a = anim = pic.animate([{ transform: tf(x, y, k) }, { transform: tf(to.x, to.y, k2) }], { duration: ms, easing: ease, fill: 'forwards' });
    a.finished.then(() => { if (anim !== a) return; x = to.x; y = to.y; k = k2; paint(); a.cancel(); anim = null; commit(); }, () => {});
  }
  /* a new width, keeping the point of the picture that is under (px, py) where it is */
  function zoomAt(px, py, w2, ms) {
    const u = (px - x) / (w * k), v = (py - y) / (h * k), h2 = w2 * H0 / W0, [x2, y2] = clamp(px - u * w2, py - v * h2, w2, h2);
    glide({ w: w2, x: x2, y: y2 }, ms);
  }
  function step(dir) { if (!S || S.busy) return; halt(); used(); const [cx, cy] = mid(); zoomAt(cx, cy, Math.min(maxW, Math.max(fitW, w * k * (dir > 0 ? 1.5 : 1 / 1.5))), 280); }
  function toggle(px, py) {
    const big = readW > fitW * 1.04 ? readW : Math.min(maxW, Math.max(W0, fitW * 1.5));
    if (w * k > fitW * 1.04) { const [cx, cy] = mid(); zoomAt(cx, cy, fitW, 340); } else if (big > fitW * 1.04) zoomAt(px, py, big, 340);
  }

  /* the file for the size shown. It is decoded first and then laid over what is there, so nothing blinks. The first file always
     comes first: it is small and soon there. The larger one follows only when the size shown has more device pixels than the
     first file holds. A thin gold line under the top bar shows that a file is on its way when that takes more than a moment. */
  function need() {
    if (!S || S.fail > 2) return;
    const ws = S.z.ws, wd = ws[1] && hiW >= ws[0] && w * dpr() > ws[0] * 1.05 ? ws[1] : ws[0];
    if (wd <= hiW || S.loading === wd) return;
    S.loading = wd;
    const im = new Image(), mine = S; im.className = 'zv-hi'; im.alt = ''; im.decoding = 'async';
    const slow = setTimeout(() => { if (S === mine && S.loading === wd) dlg.classList.add('is-loading'); }, 450);
    const quiet = () => { clearTimeout(slow); if (S === mine) dlg.classList.remove('is-loading'); };
    const put = () => {
      if (S !== mine || im.isConnected) return;
      const old = $$('.zv-hi', pic); pic.appendChild(im); hiW = wd; S.loading = 0; quiet();
      requestAnimationFrame(() => requestAnimationFrame(() => { im.classList.add('is-in'); setTimeout(() => old.forEach(o => o.remove()), 400); }));
      need();
    };
    const fail = () => { quiet(); if (S === mine) { S.loading = 0; S.fail++; } };
    im.src = S.src.url(wd);
    if (im.decode) im.decode().then(put, () => { if (im.complete && im.naturalWidth) put(); else fail(); });
    else { im.onload = put; im.onerror = fail; }
  }

  /* ---- fingers, mouse, wheel, keys ---- */
  function pan(e, on) { g = { type: 'pan', px: e.clientX, py: e.clientY, x0: x, y0: y, moved: false, trail: [[e.timeStamp, e.clientX, e.clientY]], on }; stage.classList.add('is-drag'); }
  function pinch() {
    const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    g = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx, my, x0: x, y0: y, w0: w, lx: mx, ly: my }; used();
  }
  function down(e) {
    if (!S || S.closing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.busy) { g = { type: 'wait' }; return; }                 // still opening: the finger takes hold when the picture has arrived
    halt(); commit();
    if (pts.size === 1) pan(e, e.target === pic || pic.contains(e.target));
    else if (pts.size === 2) pinch();
  }
  function move(e) {
    if (!S || !g || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.type === 'wait') { if (S.busy) return; if (pts.size === 1) { pan(e, true); g.moved = true; } else pinch(); return; }
    if (g.type === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, lo = fitW / g.w0, hi = maxW / g.w0;
      let s = Math.hypot(a.x - b.x, a.y - b.y) / g.d0;
      s = s < lo ? lo * Math.pow(s / lo, .5) : s > hi ? hi * Math.pow(s / hi, .5) : s;      // past a stop the picture resists
      k = s; x = mx - (g.mx - g.x0) * s; y = my - (g.my - g.y0) * s; g.lx = mx; g.ly = my;
    } else if (g.type === 'pan') {
      const dx = e.clientX - g.px, dy = e.clientY - g.py, b = bounds(w, h), rub = (v, a, z) => v < a ? a - (a - v) * .35 : v > z ? z + (v - z) * .35 : v;
      if (!g.moved && Math.hypot(dx, dy) > 6) { g.moved = true; used(); }
      x = rub(g.x0 + dx, b.x0, b.x1); y = rub(g.y0 + dy, b.y0, b.y1);
      g.trail.push([e.timeStamp, e.clientX, e.clientY]); if (g.trail.length > 6) g.trail.shift();
    }
    paint();
  }
  function up(e) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!S || !g) return;
    if (g.type === 'wait') { if (!pts.size) g = null; return; }
    if (g.type === 'pinch') {
      if (pts.size >= 2) return;
      /* the pinch ends: back inside the stops and the edges, around the place the two fingers held */
      const w2 = Math.min(maxW, Math.max(fitW, w * k)), u = (g.lx - x) / (w * k), v = (g.ly - y) / (h * k), h2 = w2 * H0 / W0;
      const [x2, y2] = clamp(g.lx - u * w2, g.ly - v * h2, w2, h2);
      g = null; stage.classList.remove('is-drag'); pts.clear();
      glide({ w: w2, x: x2, y: y2 }, 320);
      return;
    }
    const p = g; g = null; stage.classList.remove('is-drag');
    if (!p.moved) {
      if (e.type === 'pointercancel') return;
      if (!p.on) { close(); return; }                                         // a tap beside the picture closes it
      if (e.pointerType === 'mouse') { toggle(e.clientX, e.clientY); return; }
      if (lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 34) { lastTap = null; used(); toggle(e.clientX, e.clientY); }
      else lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      return;
    }
    const [cx, cy] = clamp(x, y, w, h);
    if (Math.abs(cx - x) > .5 || Math.abs(cy - y) > .5) { glide({ w, x: cx, y: cy }, 360); return; }   // let go past an edge: it comes back
    const a = p.trail[0], z = p.trail[p.trail.length - 1], dt = z[0] - a[0];
    if (e.timeStamp - z[0] > 90 || dt < 12 || RM) return;
    let vx = (z[1] - a[1]) / dt, vy = (z[2] - a[2]) / dt; const sp = Math.hypot(vx, vy);
    if (sp < .12) return;
    if (sp > 3) { vx *= 3 / sp; vy *= 3 / sp; }
    /* the picture keeps moving, slows down by itself, and stops at an edge */
    const b = bounds(w, h); let t0 = performance.now();
    const run = t => {
      const ms = Math.max(0, Math.min(34, t - t0)), f = Math.exp(-ms / 320); t0 = t;
      x += vx * ms; y += vy * ms; vx *= f; vy *= f;
      if (x < b.x0) { x = b.x0; vx = 0; } else if (x > b.x1) { x = b.x1; vx = 0; }
      if (y < b.y0) { y = b.y0; vy = 0; } else if (y > b.y1) { y = b.y1; vy = 0; }
      paint();
      raf = Math.hypot(vx, vy) > .02 ? requestAnimationFrame(run) : 0;
    };
    raf = requestAnimationFrame(run);
  }
  /* the wheel moves the picture, as it would scroll the app's own page; with Ctrl or Cmd (and a pinch on a trackpad) it zooms */
  function wheel(e) {
    e.preventDefault();
    if (!S || S.busy) return;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? safe().h * .9 : 1;
    used();
    if (e.ctrlKey || e.metaKey) {
      halt();
      /* steps that follow each other add up, and the picture glides to the sum */
      wheelW = Math.min(maxW, Math.max(fitW, (e.timeStamp - wheelT < 220 ? wheelW : w * k) * Math.exp(-e.deltaY * unit * .01))); wheelT = e.timeStamp;
      zoomAt(e.clientX, e.clientY, wheelW, 160);
      return;
    }
    if (anim || (raf && !rolling)) halt();
    if (k !== 1) commit();
    if (!rolling) { tx = x; ty = y; }
    [tx, ty] = clamp(tx - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, ty - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit, w, h);
    if (rolling) return;
    rolling = true; let t0 = performance.now();
    const run = t => {                                            // the picture follows the wheel without steps
      const f = 1 - Math.exp(-Math.max(0, Math.min(50, t - t0)) / 60); t0 = t;
      x += (tx - x) * f; y += (ty - y) * f;
      if (Math.abs(tx - x) < .3 && Math.abs(ty - y) < .3) { x = tx; y = ty; raf = 0; rolling = false; } else raf = requestAnimationFrame(run);
      paint();
    };
    raf = requestAnimationFrame(run);
  }
  function keys(e) {
    if (!S || S.busy) return;
    const by = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90], PageUp: [0, 320], PageDown: [0, -320] }[e.key];
    if (by) { e.preventDefault(); halt(); const [x2, y2] = clamp(x + by[0], y + by[1], w * k, h * k); glide({ w: w * k, x: x2, y: y2 }, 200); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); step(1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); step(-1); }
    else if (e.key === '0') { e.preventDefault(); halt(); const [cx, cy] = mid(); zoomAt(cx, cy, fitW, 280); }
    else if (e.key === 'Home' || e.key === 'End' || (e.key === ' ' && !e.target.closest('button'))) e.preventDefault();
  }

  /* the transform and the cut that lay the large picture exactly over the frame's own, inside the frame's window */
  function over(st) {
    const s0 = W0 * st.k0 / w, c = v => Math.max(0, v / s0).toFixed(2) + 'px', r = (st.round / s0).toFixed(2) + 'px', rt = ((st.roundTop || 0) / s0).toFixed(2) + 'px';
    return { transform: tf(st.X, st.Y, s0),
      clipPath: `inset(${c(st.R.top - st.Y)} ${c(st.X + w * s0 - st.R.right)} ${c(st.Y + h * s0 - st.R.bottom)} ${c(st.R.left - st.X)} round ${rt} ${rt} ${r} ${r})` };
  }
  const fade = (el, a, b, ms, delay = 0) => el.animate([{ opacity: a }, { opacity: b }], { duration: ms, delay, easing: 'linear', fill: 'both' });

  function open(src, e) {
    if (S || !src || !src.z || !src.z.ws || !src.z.ws.length) return;
    build();
    const z = src.z, st = src.seat(), mine = S = { src, z, key: st.key, busy: true, closing: false, backing: false, loading: 0, fail: 0, intro: null };
    W0 = z.w; H0 = z.h; hiW = 0; k = 1; pts.clear(); g = null; lastTap = null; wheelT = 0;
    $('.zv-addr span', dlg).textContent = z.addr || ''; $('.zv-tag', dlg).textContent = z.tag || 'Sample data'; $('.zv-credit', dlg).textContent = z.credit || '';
    dlg.classList.toggle('has-credit', !!z.credit); dlg.classList.remove('is-loading');
    say.classList.remove('is-used');
    /* until the large file is there: every picture the frame is showing now (the whole screen, and the sharp close-up over it
       when the camera has landed), each laid on the same place of the large one. The first frame is the frame itself. */
    pic.textContent = '';
    src.pics(st).forEach(p => {
      const c = new Image(); c.className = 'zv-lo'; c.alt = p.alt || ''; c.src = p.src;
      c.style.cssText = `left:${((p.left - st.X) / (W0 * st.k0) * 100).toFixed(4)}%;top:${((p.top - st.Y) / (H0 * st.k0) * 100).toFixed(4)}%;width:${(p.width / (W0 * st.k0) * 100).toFixed(4)}%`;
      pic.appendChild(c);
    });
    dlg.showModal();
    dlg.focus({ preventScroll: true });                          // the dialog itself, so no button wears a focus ring before a key is used
    fitAddr(); stops();
    /* where it opens: at the size that reads, around the spot that was tapped */
    w = readW; h = w * H0 / W0;
    const inView = e && e.clientX > 0 && e.target && src.inside(e.target);
    const px = inView ? e.clientX : st.R.left + st.R.width / 2, py = inView ? e.clientY : st.R.top + st.R.height / 2;
    const u = Math.min(1, Math.max(0, (px - st.X) / (W0 * st.k0))), v = Math.min(1, Math.max(0, (py - st.Y) / (H0 * st.k0)));
    const [cx, cy] = mid(); [x, y] = clamp(cx - u * w, cy - v * h, w, h);
    commit();
    try { history.pushState({ ogz: 1 }, ''); } catch (err) {}
    /* it grows out of the frame: it starts exactly over the frame's own picture, cut to the frame's window */
    const flip = st.seen && !RM, lift = flip ? fade(pic, 0, 1, 90) : null;
    dlg.style.setProperty('--zv-in', (RM ? 120 : flip ? 520 : 280) + 'ms');
    dlg.classList.add('is-open');
    S.intro = RM ? [fade(back, 0, 1, 160), fade(pic, 0, 1, 160)]
      : flip ? [fade(back, 0, 1, 560), lift, pic.animate([over(st), { transform: tf(x, y, 1), clipPath: FREE }], { duration: 560, easing: EASE.io, fill: 'both' })]
      : [fade(back, 0, 1, 320), pic.animate([{ opacity: 0, transform: tf(x + w * .015, y + h * .015, .97) }, { opacity: 1, transform: tf(x, y, 1) }], { duration: 420, easing: EASE.out, fill: 'both' })];
    /* once the large picture covers the frame's own, the frame is left empty: one picture travels, not a copy beside its source */
    if (lift) lift.finished.then(() => { if (S === mine && !S.closing) src.hide(true); }, () => {});
    const arr = S.intro;
    Promise.all(arr.map(a => a.finished)).then(() => {
      if (S !== mine || S.closing || S.intro !== arr) return;
      arr.forEach(a => { if (a.effect.target === pic) a.cancel(); });          // the picture stands in its own styles from here
      S.intro = null; S.busy = false;
    }, () => {});
  }

  function reset() {
    if (S) S.src.hide(false);
    S = null; g = null; anim = null; pts.clear(); rolling = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    [pic, back, stage].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    pic.textContent = ''; dlg.classList.remove('is-open', 'is-loading'); stage.classList.remove('is-drag');
    if (dlg.open) dlg.close();
  }
  function close(fromBack) {
    if (!S || S.closing) return;
    if (!fromBack) {
      if (S.backing) return;
      if (history.state && history.state.ogz) {                        // the Back step that opening added is taken back first
        const mine = S; S.backing = true;
        setTimeout(() => { if (S === mine && !S.closing) close(true); }, 350);
        history.back(); return;
      }
    }
    const mine = S, end = () => { if (S === mine) reset(); };
    S.closing = S.busy = true; g = null; pts.clear(); stage.classList.remove('is-drag');
    dlg.classList.remove('is-open');
    const src = S.src, home = () => src.hide(false);
    if (S.intro) { const arr = S.intro; S.intro = null; home(); arr.forEach(a => a.reverse()); Promise.all(arr.map(a => a.finished)).then(end, end); return; }   // closed while opening: it runs back
    halt(); commit();
    const st = src.seat(), flip = st.seen && !RM && st.key === S.key;
    /* the frame gets its own picture back under the large one, just before that one lets go */
    if (flip) stage.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 390 }).finished.then(home, home); else home();
    const arr = RM ? [fade(back, 1, 0, 160), fade(pic, 1, 0, 160)]
      : flip ? [fade(back, 1, 0, 340, 140), fade(pic, 1, 0, 90, 390), pic.animate([{ transform: tf(x, y, 1), clipPath: FREE }, over(st)], { duration: 480, easing: EASE.io, fill: 'both' })]   // the night goes when the bars have gone
      : [fade(back, 1, 0, 300), pic.animate([{ opacity: 1, transform: tf(x, y, 1) }, { opacity: 0, transform: tf(x + w * .015, y + h * .015, .97) }], { duration: 300, easing: EASE.io, fill: 'both' })];
    Promise.all(arr.map(a => a.finished)).then(end, end);
  }

  window.OGZoom = { open, close: () => close(), isOpen: () => !!S };
})();
