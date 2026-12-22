/*! OG OS tour player. Plain JavaScript, no dependencies. Docs: tools/README.md */
(function () {
  'use strict';

  /* ══ 1. Camera math (pure). tools/tour-lib.mjs and tools/encode-shots.mjs load this file and use the same code. ══ */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var NARROW = 480;                    // a screen narrower than this many CSS px uses the phone camera
  var PAD = 28, PAD_PHONE = 14, MAX_PHONE = 4 / 3, MIN_PHONE = 0.9;
  /* Reference stages: the detail crops are cut for these; every other stage looks inside them. */
  var REF_ENVS = {
    desktop:    { sw: 1280, sh: 800, maxScale: 99, pad: PAD },
    phoneS:     { sw: 296, sh: 185, maxScale: MAX_PHONE, minScale: MIN_PHONE, pad: PAD_PHONE },
    phoneL:     { sw: 479, sh: 299.375, maxScale: MAX_PHONE, minScale: MIN_PHONE, pad: PAD_PHONE },
    phoneFrame: { sw: 390, sh: 844, maxScale: 99, pad: PAD_PHONE }
  };
  /* The phone stage every narrow screen copies. A close-up is framed once, for this stage; a narrower or wider phone shows
     that same part of the picture, smaller or larger, never less of it. So a framing that was checked holds on every phone. */
  var REF_PHONE = { sw: 406, sh: 253.75, maxScale: MAX_PHONE, minScale: MIN_PHONE, pad: PAD_PHONE };

  /**
   * The camera rectangle (picture layout px) for one beat.
   * shot {w,h,dpr}; t {mode:'full'|'box'|'glide', box:{x,y,w,h}, pad, y, keep:[boxes]}; env {sw,sh,maxScale,minScale,pad} (screen in CSS px).
   * box: the box plus padding (and every "keep" box), grown to the screen's shape, never closer than the picture's real
   * pixels allow on a 2x display (scale <= dpr / 2), kept inside the picture. On a narrow screen (env.minScale) the view
   * is never wider than sw / minScale: a feature larger than that is shown from its top-left corner.
   * view: exactly this part of the picture (its width; the height follows the screen's shape, about the box's middle).
   */
  function camRect(shot, t, env) {
    var A = env.sw / env.sh, fullW = shot.w, fullH = fullW / A, r, b = t && t.box;
    if (!t || !b || t.mode === 'full') {
      r = { x: 0, y: (t && t.y) || 0, w: fullW, h: fullH };
    } else if (t.mode === 'view') {
      var vw = Math.min(b.w, fullW), vh = vw / A;
      r = { x: b.x + (b.w - vw) / 2, y: b.h == null ? b.y : b.y + (b.h - vh) / 2, w: vw, h: vh };
    } else if (t.mode === 'glide') {
      var m = t.pad == null ? 32 : t.pad;
      r = { x: 0, w: fullW, h: fullH, y: b.h + 2 * m <= fullH ? b.y + b.h / 2 - fullH / 2 : b.y - m };
    } else {
      var pad = t.pad == null ? env.pad : t.pad, keep = t.keep || [], i;
      var x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad;
      for (i = 0; i < keep.length; i++) {
        x0 = Math.min(x0, keep[i].x - 4); y0 = Math.min(y0, keep[i].y - 4);
        x1 = Math.max(x1, keep[i].x + keep[i].w + 4); y1 = Math.max(y1, keep[i].y + keep[i].h + 4);
      }
      var bw = x1 - x0, bh = y1 - y0, w = bw, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (w / bh < A) w = bh * A;
      var minW = env.sw / Math.min(shot.dpr / 2, env.maxScale || 99);
      var maxW = env.minScale && !keep.length ? Math.max(minW, env.sw / env.minScale) : fullW;
      if (w < minW) w = minW;
      if (w > maxW) w = maxW;
      if (w > fullW) w = fullW;
      var h = w / A;
      r = { x: bw > w ? x0 : cx - w / 2, y: bh > h ? y0 : cy - h / 2, w: w, h: h };
    }
    r.x = shot.w >= r.w ? clamp(r.x, 0, shot.w - r.w) : (shot.w - r.w) / 2;
    r.y = shot.h >= r.h ? clamp(r.y, 0, shot.h - r.h) : (shot.h - r.h) / 2;
    return r;
  }

  /* The part of the picture a close-up shows on a phone: the view the beat names ("view"), else the phone box framed on the
     reference phone stage. t {view, box, pad, keep}. */
  function phoneView(shot, t) {
    return t.view || camRect(shot, { mode: 'box', box: t.box, pad: t.pad, keep: t.keep }, REF_PHONE);
  }

  var Cam = { rect: camRect, phoneView: phoneView, REF_ENVS: REF_ENVS, REF_PHONE: REF_PHONE, NARROW: NARROW, clamp: clamp };
  if (typeof module === 'object' && module.exports) module.exports = Cam;
  if (typeof document === 'undefined') return;

  /* ══ 2. Player ══ */

  var dataEl = document.getElementById('tour-data');
  if (!dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    app: $('tour'), main: $('t-main'), stage: $('t-stage'), device: $('t-device'), screen: $('t-screen'), card: $('t-card'),
    addr: $('t-addr-text'), tag: $('t-tag'), zoom: $('t-zoom'), hl: $('t-hl'), under: $('t-under'), credit: $('t-credit'), cap: $('t-cap'),
    rail: $('t-rail'), auto: $('t-auto'), prev: $('t-prev'), next: $('t-next'), status: $('t-status'), bar: $('t-bar'),
    ctl: $('t-ctl'), hint: $('t-hint'), close: $('t-close'), notes: $('t-notes'), notesClose: $('t-notes-close'), notesX: $('t-notes-x'), notesBody: $('t-notes-body')
  };
  var capEl = { count: $('t-count'), chapter: $('t-chapter'), rule: $('t-rule'), label: $('t-kicker'), title: $('t-title'), body: $('t-body'), bars: $('t-beats') };
  var reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reduced() { return reduceMq.matches || /[?&]motion=reduce/.test(location.search); }

  /* page to page: was this page revealed by a view transition? (the script is render-blocking, so this listener is in time) */
  var revealedByVT = false;
  window.addEventListener('pagereveal', function (e) { revealedByVT = !!(e && e.viewTransition); });

  /* ── tokens: every duration and easing lives in tour.css ── */
  var T = {};
  function bezier(str) {
    var m = /cubic-bezier\(([^)]+)\)/.exec(str), p = m ? m[1].split(',').map(Number) : null;
    if (!p) return function (x) { return clamp(x, 0, 1); };
    function B(t, a, b) { var u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t; }
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 30; i++) { var v = B(t, p[0], p[2]); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return B(t, p[1], p[3]);
    };
  }
  function readTokens() {
    var cs = getComputedStyle(root);
    function raw(n) { return cs.getPropertyValue(n).trim(); }
    function toMs(v, d) { var f = parseFloat(v); return isNaN(f) ? d : /ms$/.test(v) ? f : f * 1000; }
    function ms(n, d) { return toMs(raw(n), d); }
    function num(n, d) { var f = parseFloat(raw(n)); return isNaN(f) ? d : f; }
    function pair(n, d, e) {             // "1200ms cubic-bezier(...)"
      var v = raw(n), m = /^([\d.]+m?s)\s*(.*)$/.exec(v);
      return m ? { d: toMs(m[1], d), e: m[2] || e } : { d: d, e: e };
    }
    T.cam = pair('--tour-camera', 1200, 'cubic-bezier(.65,0,.35,1)'); T.camDeep = pair('--tour-camera-deep', 1600, 'cubic-bezier(.76,0,.24,1)');
    T.cam.fn = bezier(T.cam.e); T.camDeep.fn = bezier(T.camDeep.e);
    T.detail = pair('--tour-detail-fade', 320, 'linear'); T.spot = pair('--tour-spot-fade', 600, 'cubic-bezier(.16,1,.3,1)');
    T.sceneOut = pair('--tour-scene-out', 700, 'cubic-bezier(.65,0,.35,1)'); T.sceneIn = pair('--tour-scene-in', 900, 'cubic-bezier(.16,1,.3,1)');
    T.capOut = pair('--tour-caption-out', 320, 'cubic-bezier(.5,0,.75,0)'); T.capIn = pair('--tour-caption-in', 600, 'cubic-bezier(.16,1,.3,1)');
    T.cardIn = pair('--tour-card-in', 900, 'cubic-bezier(.16,1,.3,1)'); T.cardOut = pair('--tour-card-out', 450, 'cubic-bezier(.5,0,.75,0)');
    T.wipe = pair('--tour-photo-wipe', 1200, 'cubic-bezier(.65,0,.35,1)'); T.photo = pair('--tour-photo-settle', 2400, 'cubic-bezier(.16,1,.3,1)');
    T.photoScale = num('--tour-photo-scale', 1.06);
    T.sceneGap = ms('--tour-scene-gap', 300); T.sceneScale = num('--tour-scene-scale', 1.03); T.fadeEase = raw('--tour-fade-ease') || 'cubic-bezier(.33,0,.67,1)';
    T.capGap = ms('--tour-caption-gap', 400); T.capLift = num('--tour-caption-lift', 12); T.capRise = num('--tour-caption-rise', 24);
    T.stagger = ms('--stagger', 90); T.lock = ms('--tour-lock', 1200); T.hurry = num('--tour-hurry', 1.9); T.dwell = ms('--tour-dwell', 4200);
    T.dur2 = ms('--dur-2', 320); T.dur4 = ms('--dur-4', 900); T.easeOut = raw('--ease-out') || 'cubic-bezier(.16,1,.3,1)';
    T.bp = num('--tour-bp', 820); T.spotAir = num('--spot-air', 6);
    T.rail = { gap: num('--rail-gap', 11), group: num('--rail-group-gap', 22), tick: num('--rail-tick-h', 2) };
    T.px = { bT: num('--frame-bar-h', 36), pT: num('--phone-top', 30), pB: num('--phone-bottom', 30), pE: num('--phone-edge', 9) };
  }
  function opt(p, delay) { return { duration: p.d, easing: p.e, delay: delay || 0 }; }

  /* ── steps: intro, chapter cards, beats, end ── */
  var steps = [{ type: 'intro', hash: '' }];
  D.scenes.forEach(function (sc, si) {
    var ch = D.chapters[sc.ch];
    if ((si === 0 || D.scenes[si - 1].ch !== sc.ch) && ch.card !== false) steps.push({ type: 'chapter', ch: sc.ch, hash: 'ch/' + ch.id });
    sc.beats.forEach(function (b, bi) { steps.push({ type: 'beat', scene: si, beat: bi, ch: sc.ch, hash: sc.id + (bi ? '/' + (bi + 1) : '') }); });
  });
  steps.push({ type: 'end', hash: 'end' });
  function indexOfHash(h) {
    try { h = decodeURIComponent(String(h || '').replace(/^#\/?/, '')); } catch (e) { h = ''; }
    for (var i = 0; i < steps.length; i++) if (steps[i].hash === h) return i;
    for (i = 0; i < steps.length; i++) if (steps[i].type === 'beat' && D.scenes[steps[i].scene].id === h.split('/')[0]) return i;
    return 0;
  }
  function sceneStep(si) { for (var i = 0; i < steps.length; i++) if (steps[i].type === 'beat' && steps[i].scene === si) return i; return 0; }

  /* ── layout: the screen size is chosen here so pictures land on whole device pixels ── */
  var L = { mode: 'desktop', dpr: 1, frames: {}, stamp: 0, tight: 0 };
  var EASE = 0.94, SHRINK = 0.78;      // one column: the picture gives up this much width before the tighter sizes are tried, and this much before the words scroll
  var QUANT = [1280, 1120, 960, 800, 640, 480];
  function quant(aw, ah) {
    for (var i = 0; i < QUANT.length; i++) if (QUANT[i] <= aw && QUANT[i] / 1.6 <= ah) return QUANT[i];
    return Math.max(200, Math.floor(Math.min(aw, ah * 1.6)));
  }
  /* one column (the picture above the words) or two (the words beside it). A narrow window is one column and so is an upright
     tablet; a window too short to stack them (a phone on its side) is two. */
  function layoutMode() {
    var w = window.innerWidth, h = window.innerHeight;
    if (h < 500 && w > h * 1.3) return 'desktop';
    if (w < T.bp) return 'phone';
    return w < 1100 && h > w * 1.15 ? 'phone' : 'desktop';
  }
  /* the tighter sets of sizes for short windows live in tour.css under [data-tight]; the tokens are read again after a change */
  function setTight(t) {
    if (L.tight === t) return;
    L.tight = t;
    if (t) root.setAttribute('data-tight', String(t)); else root.removeAttribute('data-tight');
    readTokens();
  }
  /* the tallest block of words in this tour at the column's width (the buttons included), measured on a hidden copy */
  var needKey = '', needVal = 0, fontsIn = false;
  function capNeed() {
    var w = els.cap.getBoundingClientRect().width, key = L.mode + '|' + L.tight + '|' + w + '|' + fontsIn;
    if (key === needKey) return needVal;
    var c = els.cap.cloneNode(true), m = {}, max = 0, i, cp;
    c.removeAttribute('id'); c.removeAttribute('tabindex'); c.setAttribute('aria-hidden', 'true'); c.setAttribute('data-empty', '0');
    [].forEach.call(c.querySelectorAll('[id]'), function (e) { m[e.id] = e; e.removeAttribute('id'); });
    c.style.cssText = 'position:absolute;left:0;top:0;width:' + w + 'px;height:auto;flex:none;overflow:visible;visibility:hidden;pointer-events:none';
    els.main.appendChild(c);
    var map = { count: m['t-count'], chapter: m['t-chapter'], label: m['t-kicker'], title: m['t-title'], body: m['t-body'], bars: m['t-beats'] };
    for (i = 0; i < steps.length; i++) {
      if (!(cp = capOf(steps[i]))) continue;
      CAP_KEYS.forEach(function (k) { setCapText(k, cp, map); });
      max = Math.max(max, c.offsetHeight);
    }
    els.main.removeChild(c);
    needKey = key; needVal = max;
    return max;
  }
  function geometry(mode, last) {
    var cs = getComputedStyle(els.stage), p = T.px, sw, sh, H, fits, room = 0;
    var pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight), pt = parseFloat(cs.paddingTop), pb = parseFloat(cs.paddingBottom);
    var W = els.stage.clientWidth - pl - pr, need = capNeed();
    if (mode === 'desktop') {
      H = els.stage.clientHeight - pt - pb;
      sw = quant(W, H - p.bT); sh = Math.round(sw / 1.6);
      fits = need <= els.cap.clientHeight + 1;
    } else {
      /* what is left for the picture once the tallest words of this tour have their place */
      room = els.main.clientHeight - parseFloat(getComputedStyle(els.main).paddingBottom) - need - pt - pb;
      var full = Math.max(200, Math.floor(W)), least = Math.ceil(full * (last ? SHRINK : EASE));
      sw = Math.min(full, Math.floor((room + 1 - p.bT) * 1.6));            // the widest picture that leaves the words their place
      fits = sw >= least;
      if (!fits) sw = last ? least : full;
      sh = Math.round(sw / 1.6); H = sh + p.bT;
    }
    return { fits: fits, W: W, H: H, sw: sw, sh: sh, room: room, pad: { l: pl, t: pt, r: pr, b: pb } };
  }
  function measure() {
    L.dpr = window.devicePixelRatio || 1;
    if (!L.stamp) readTokens();
    var mode = layoutMode();
    if (mode !== L.mode || !L.stamp) { L.mode = mode; root.setAttribute('data-layout', mode); if (mode === 'phone') els.stage.style.height = '200px'; else els.stage.style.height = ''; }
    readTokens();
    /* the roomy sizes first; when the words would not fit beside or under the picture, the tighter sets, one after the other */
    var last = mode === 'desktop' ? 2 : 1, g, t;
    for (t = 0; t <= last; t++) { setTight(t); g = geometry(mode, t === last); if (g.fits) break; }
    var p = T.px, W = g.W, H = g.H, sw = g.sw, sh = g.sh;
    L.frames.browser = { sw: sw, sh: sh, dw: sw, dh: sh + p.bT, ox: 0, oy: p.bT };
    /* the phone-shaped frame: beside the words it has the room's height; above them at most half the window, never so tall
       that the words lose their place, and never shorter than the wide frame */
    var roomH = mode === 'desktop' ? H : Math.max(sh + p.bT, Math.min(Math.round(window.innerHeight * 0.5), g.room));
    var ph = Math.max(mode === 'desktop' ? 200 : 140, Math.min(roomH - p.pT - p.pB, 844)), pw = Math.floor(ph * 390 / 844);
    if (mode === 'phone') pw = Math.min(Math.floor(W - 2 * p.pE), Math.max(pw, 250));
    else if (pw < 180) pw = Math.min(Math.floor(W - 2 * p.pE), 250);   // too narrow to read: it keeps its height and shows the top of the screen at a readable width
    else ph = pw * 844 / 390;
    L.frames.phone = { sw: pw, sh: ph, dw: pw + 2 * p.pE, dh: ph + p.pT + p.pB, ox: p.pE, oy: p.pT };
    L.W = W; L.H = H; L.pad = g.pad; L.stamp++;
    fitRail();
  }
  /* the rail of ticks closes its gaps when a long tour would not fit: a short window (the ticks stand in a column) or a
     narrow one (they lie in a row under the words) */
  function fitRail() {
    var r = els.rail, st = r.style, n = D.scenes.length, g = Math.max(0, r.children.length - 1);
    ['--rail-gap', '--rail-group-gap', '--rail-row-gap', '--rail-dot-w', '--rail-dot-tick', '--rail-dot-in'].forEach(function (k) { st.removeProperty(k); });
    if (!n) return;
    if (L.mode === 'desktop') {
      var k = (r.clientHeight - 24 - n * T.rail.tick) / (n * T.rail.gap + g * T.rail.group);
      if (k < 1) { st.setProperty('--rail-gap', Math.max(2, Math.floor(T.rail.gap * k)) + 'px'); st.setProperty('--rail-group-gap', Math.max(4, Math.floor(T.rail.group * k)) + 'px'); }
      return;
    }
    var cs = getComputedStyle(r), room = r.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), gg = 8, w = Math.floor((room - g * gg) / n);
    if (w >= 16) return;
    if (w < 8) { gg = 5; w = Math.floor((room - g * gg) / n); st.setProperty('--rail-row-gap', gg + 'px'); }
    w = Math.max(5, w);
    var tick = Math.max(3, w - 4);
    st.setProperty('--rail-dot-w', w + 'px'); st.setProperty('--rail-dot-tick', tick + 'px'); st.setProperty('--rail-dot-in', ((w - tick) / 2) + 'px');
  }
  function applyFrame(kind) {
    var f = L.frames[kind], d = els.device, H = L.mode === 'desktop' ? L.H : f.dh;
    if (L.mode === 'phone') els.stage.style.height = (L.pad.t + f.dh + L.pad.b) + 'px';
    d.setAttribute('data-frame', kind);
    /* a phone-shaped frame that shows only the top of the phone's screen: the picture fades out at its lower edge (tour.css) */
    if (kind === 'phone' && f.sh / f.sw < 2) d.setAttribute('data-crop', '1'); else d.removeAttribute('data-crop');
    d.style.width = f.dw + 'px'; d.style.height = f.dh + 'px';
    var x = L.pad.l + Math.round((L.W - f.dw) / 2), y = L.pad.t + Math.round((H - f.dh) / 2);
    d.style.left = x + 'px'; d.style.top = y + 'px';
    els.screen.style.left = f.ox + 'px'; els.screen.style.top = f.oy + 'px';
    els.screen.style.width = f.sw + 'px'; els.screen.style.height = f.sh + 'px';
    /* the stage cell itself can start on a fraction of a pixel (the caption column is a fluid width): measure where the
       screen really landed and move the frame by the remainder, so the picture's pixels fall on whole device pixels */
    var r = els.screen.getBoundingClientRect(), k = L.dpr || 1;
    var ex = Math.round(r.left * k) / k - r.left, ey = Math.round(r.top * k) / k - r.top;
    if (Math.abs(ex) > 0.001 || Math.abs(ey) > 0.001) { x += ex; y += ey; d.style.left = x + 'px'; d.style.top = y + 'px'; }
    els.under.style.left = x + 'px'; els.under.style.width = f.dw + 'px'; els.under.style.top = (y + f.dh + 10) + 'px';
    L.frame = f; L.kind = kind;
  }
  function isNarrow(kind) { return kind !== 'phone' && L.frames[kind].sw < NARROW; }
  function envOf(kind) {
    var f = L.frames[kind], nar = isNarrow(kind);
    return { sw: f.sw, sh: f.sh, maxScale: nar ? MAX_PHONE : 99, minScale: nar ? MIN_PHONE : 0, pad: nar || kind === 'phone' ? PAD_PHONE : PAD };
  }

  /* ── camera for a step, snapped so the picture sits on whole device pixels ── */
  function beatOf(st) { return D.scenes[st.scene].beats[st.beat]; }
  /* The picture a step shows. On a narrow stage a beat may have a picture of its own ("pshot"): the same screen of the app in a
     narrow window, where long lines wrap instead of running out of the view. Its view and its lit box are read on that picture. */
  function shotIdOf(sc, b) { return b.pshot && isNarrow(sc.frame) ? b.pshot : b.shot; }
  /* the box the light falls on. On a phone: the phone box; a beat that names its phone view and no phone box has no lit window there */
  function boxFor(sc, b) { return !isNarrow(sc.frame) ? b.box : b.pbox || (b.pview ? null : b.box); }
  /* the light's margin around the lit window, in screen px: [top, right, bottom, left]. A phone beat can set its own ("phoneAir"). */
  function airOf(sc, b) { var o = T.spotAir; return b.pair && isNarrow(sc.frame) ? b.pair : [o, o, o, o]; }
  function rectFor(st) {
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], id = shotIdOf(sc, b), shot = D.shots[id], env = envOf(sc.frame), nar = isNarrow(sc.frame);
    var info = { w: shot.w, h: shot.h, dpr: id !== b.shot ? shot.dpr : b.dpr || shot.dpr }, t;
    if (id !== b.shot) t = { mode: 'view', box: b.pview };
    else if (nar && b.mode === 'box') t = { mode: 'view', box: phoneView(info, { view: b.pview, box: b.pbox || b.box, pad: b.ppad != null ? b.ppad : b.pad, keep: b.keep }) };
    else t = { mode: b.mode, box: b.box, pad: b.pad, y: b.y, keep: b.keep };
    var r = camRect(info, t, env);
    var u = env.sw / r.w * L.dpr;
    r.x = Math.round(r.x * u) / u; r.y = Math.round(r.y * u) / u;
    if (shot.w >= r.w && r.x + r.w > shot.w) r.x = Math.floor((shot.w - r.w) * u) / u;
    if (shot.h >= r.h && r.y + r.h > shot.h) r.y = Math.floor((shot.h - r.h) * u) / u;
    return r;
  }
  function camCss(shot, r) {
    var k = shot.w / r.w;
    return 'translate3d(' + (-r.x * k).toFixed(4) + 'px,' + (-r.y * k).toFixed(4) + 'px,0) scale(' + k.toFixed(6) + ')';
  }
  /* which of the two camera tokens: a push of 2x or more, and any move back out, takes the deep one */
  function camToken(a, b) { return b.w > a.w * 1.001 || a.w / b.w >= 2 ? T.camDeep : T.cam; }
  /* A camera move: zoom about one fixed point, the scale changing at an even rate, the easing baked into the samples. */
  function camFrames(shot, a, b, fn) {
    var n = 48, out = [], same = Math.abs(a.w - b.w) < 0.01;
    for (var i = 0; i <= n; i++) {
      var e = fn(i / n), w = same ? a.w : a.w * Math.pow(b.w / a.w, e), u = same ? e : (w - a.w) / (b.w - a.w);
      out.push({ offset: i / n, easing: 'linear', transform: camCss(shot, { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, w: w }) });
    }
    return out;
  }

  /* ── pictures: decoded before anything shows them ── */
  var FI = 0, EXTS = ['avif', D.fb || 'jpg'], cache = {};
  function pickW(widths, need) { for (var i = 0; i < widths.length; i++) if (widths[i] >= need * 0.985) return widths[i]; return widths[widths.length - 1]; }
  function fileUrl(name, o, need) {
    var ws = o.widths.filter(function (w) { return o.f[w] && o.f[w][FI]; }), w = pickW(ws.length ? ws : o.widths, need), f = o.f[w] || [];
    return D.base + name + '-' + w + '.' + (f[FI] || f[0]) + '.' + (f[FI] ? EXTS[FI] : EXTS[0]);
  }
  function fresh(u, alt) {
    var img = new Image();
    img.decoding = 'async'; img.draggable = false; img.alt = alt || ''; img.src = u;
    function viaLoad() {
      return new Promise(function (res, rej) {
        if (img.complete && img.naturalWidth) return res();
        img.addEventListener('load', function () { res(); }, { once: true });
        img.addEventListener('error', function () { rej(new Error('picture failed: ' + u)); }, { once: true });
      });
    }
    var p = img.decode ? img.decode().catch(viaLoad) : viaLoad();
    return p.then(function () { return img; });
  }
  function preload(u) { return cache[u] || (cache[u] = fresh(u).catch(function (e) { delete cache[u]; throw e; })); }
  function take(u) { return preload(u).then(function (img) { return img.parentNode ? fresh(u) : img; }); }
  function covers(d, r) { return d.x <= r.x + 0.01 && d.y <= r.y + 0.01 && d.x + d.w >= r.x + r.w - 0.01 && d.y + d.h >= r.y + r.h - 0.01; }
  function photoOf(st) {
    if (!st || st.type === 'beat') return null;
    var P = st.type === 'intro' ? (D.intro || {}).photo : st.type === 'end' ? (D.end || {}).photo : D.chapters[st.ch].photo;
    return P && P.src ? P : null;
  }
  function photoUrl(P) { return FI && P.fallback ? P.fallback : P.src; }
  function need(st) {
    if (!st || st.type !== 'beat') return null;
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], id = shotIdOf(sc, b), own = id !== b.shot, shot = D.shots[id], f = L.frames[sc.frame], r = rectFor(st);
    var det = b.det && !own ? ((isNarrow(sc.frame) && b.det.p) || b.det.d || null) : null;
    if (det && !covers(det, r)) det = b.det.d && covers(b.det.d, r) ? b.det.d : null;      // a crop is used only when it fills the whole view
    /* a phone's own picture has no sharp crop: its file is chosen for the part in view (the whole picture is small) */
    var out = { base: fileUrl(id, shot, f.sw * L.dpr * (own ? shot.w / r.w : 1)), det: null, detInfo: det, rect: r };
    if (det) out.det = fileUrl(det.name, det, det.w * (f.sw / r.w) * L.dpr);
    return out;
  }
  function prepare(st) {
    var P = photoOf(st);
    if (P) {                                          // a card photo: decoded before the card moves, or it joins later with a plain fade
      var u = photoUrl(P), late = new Promise(function (res) { setTimeout(function () { res(null); }, 2500); });
      return Promise.race([take(u).catch(function () { return null; }), late]).then(function (img) { return { photo: img, photoUrl: u }; });
    }
    var n = need(st);
    if (!n) return Promise.resolve(null);
    return Promise.all([take(n.base), n.det ? take(n.det).catch(function () { return null; }) : null]).then(function (a) {
      return { base: a[0], det: a[1], detInfo: n.detInfo, baseUrl: n.base, detUrl: n.det, rect: n.rect };
    });
  }
  function warm(i) {
    var st = steps[i], n = need(st), P = photoOf(st);
    if (n) { preload(n.base).catch(noop); if (n.det) preload(n.det).catch(noop); }
    if (P) preload(photoUrl(P)).catch(noop);
  }
  function noop() {}
  function fin(an) { return an.finished.catch(noop); }
  function now() { var t = document.timeline && document.timeline.currentTime; return t == null ? performance.now() : +t; }
  function frames2() { return new Promise(function (res) { requestAnimationFrame(function () { requestAnimationFrame(res); }); }); }

  /* ── a group of animations that end together and can be hurried ── */
  function Timeline() { this.a = []; this.rate = 1; }
  Timeline.prototype.add = function (el, frames, o) {
    var an = el.animate(frames, { duration: Math.max(1, o.duration), delay: o.delay || 0, easing: o.easing || 'linear', fill: 'both' });
    an.playbackRate = this.rate;
    /* its end is taken now. Asked for later, a member that was cancelled in between (the spot's ride, when a slow frame lets
       the spot's fade end first) hands out a fresh promise that never settles, and the step would wait on it for ever. */
    an._fin = fin(an);
    this.a.push(an);
    return an;
  };
  Timeline.prototype.speed = function (r) { this.rate = r; this.a.forEach(function (an) { if (an.playState === 'running' || an.playState === 'pending') an.updatePlaybackRate(r); }); };
  Timeline.prototype.end = function () {
    var a = this.a;
    return Promise.all(a.map(function (an) { return an._fin; })).then(function () { a.forEach(function (an) { an.cancel(); }); });
  };
  function fadeFrames(a, b) { return [{ opacity: a }, { opacity: b }]; }
  /* with reduced motion nothing travels or scales: these return the resting value */
  function scl(v) { return 'scale(' + (reduced() ? 1 : v) + ')'; }
  function ty(px) { return 'translate3d(0,' + (reduced() ? 0 : px) + 'px,0)'; }
  /* a fade that is not part of the step (it never holds up the next input): the spot, a photo settling */
  function free(el, frames, o) { var an = el.animate(frames, { duration: Math.max(1, o.duration), delay: o.delay || 0, easing: o.easing || 'linear', fill: 'both' }); el._free = an; return an; }

  /* ── slots: two layers inside the screen; a scene change dissolves from one to the other ── */
  function Slot(el) { this.el = el; this.fit = el.firstElementChild; this.world = this.fit.firstElementChild; this.clear(); }
  Slot.prototype.clear = function () {
    this.world.textContent = ''; this.base = this.det = null; this.shotId = null; this.shot = null; this.rect = null; this.step = null;
    this.el.style.opacity = '0'; this.el.style.visibility = 'hidden';
  };
  function place(img, x, y, w, h, cls) {
    img.className = cls; img.style.left = x + 'px'; img.style.top = y + 'px'; img.style.width = w + 'px'; img.style.height = h + 'px';
  }
  Slot.prototype.fitTo = function (kind) {
    var f = L.frames[kind], s = this.shot;
    this.fit.style.width = s.w + 'px'; this.fit.style.height = (s.w * f.sh / f.sw) + 'px';
    this.fit.style.transform = 'scale(' + (f.sw / s.w) + ')';
  };
  Slot.prototype.build = function (st, A) {
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], id = shotIdOf(sc, b), shot = D.shots[id];
    this.world.textContent = '';
    this.shotId = id; this.shot = shot; this.step = st;
    this.fitTo(sc.frame);
    this.world.style.width = shot.w + 'px'; this.world.style.height = shot.h + 'px';
    place(A.base, 0, 0, shot.w, shot.h, 't-pic');
    A.base.alt = b.alt || sc.alt || ''; A.base.dataset.u = A.baseUrl;
    this.world.appendChild(A.base); this.base = A.base; this.det = null;
    if (A.det) this.addDet(A, 1);
    this.rect = A.rect; this.world.style.transform = camCss(shot, A.rect);
  };
  Slot.prototype.addDet = function (A, opacity) {
    var d = A.detInfo;
    place(A.det, d.x, d.y, d.w, d.h, 't-det');
    A.det.alt = ''; A.det.setAttribute('aria-hidden', 'true'); A.det.style.opacity = String(opacity); A.det.dataset.u = A.detUrl;
    this.world.appendChild(A.det); this.det = A.det;
  };
  var front, back;

  /* ── caption ── */
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function capOf(st) {
    if (!st || st.type !== 'beat') return null;
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], ch = D.chapters[sc.ch], name = b.name || sc.name || ch.title;
    return {
      count: pad2(st.scene + 1) + ' / ' + pad2(D.scenes.length), chapter: 'Chapter ' + (sc.ch + 1) + ' · ' + ch.title, chname: ch.title,
      label: name + ' · ' + (b.label || (st.beat === 0 ? 'What it is for' : 'Its main feature')),
      lname: name, lrole: b.label || (st.beat === 0 ? 'What it is for' : 'Its main feature'),
      title: b.title || sc.title, body: b.text || '', bars: sc.id + ':' + sc.beats.length, beat: st.beat, n: sc.beats.length
    };
  }
  var CAP_KEYS = ['count', 'chapter', 'label', 'title', 'body', 'bars'], capNow = null;
  function setCapText(k, c, map) {
    var el = (map || capEl)[k], i;
    if (k === 'count') { var p = c.count.split(' / '); el.textContent = ''; el.appendChild(h('b', '', p[0])); el.appendChild(h('span', '', '/ ' + p[1])); }
    else if (k === 'bars') { el.textContent = ''; for (i = 0; i < c.n; i++) el.appendChild(h('i')); }
    else if (k === 'label') {
      el.textContent = ''; el.appendChild(h('span', 't-beat__name', c.lname)); el.appendChild(h('span', 't-beat__dot', ' · ')); el.appendChild(h('span', 't-beat__role', c.lrole));
      fitLabel(el);
    }
    else if (k === 'chapter') { el.textContent = c.chapter; if (!map) fitChapter(el, c); }
    else el.textContent = c[k];
  }
  /* Where the count and the chapter share one line (a phone, a tight desktop window), a chapter line that has no room shows
     the chapter's name alone: "Look before you pay" for "Chapter 2 · Look before you pay". Where even the name has no room
     (a phone held the wide way, a long name), the line is left out and the count stands alone. It is never cut with dots.
     The measure is the one of the bar's address: the width the words get against the width they need, in fractions of a
     pixel. (Where the chapter has a line of its own, the two widths are equal and the whole line stays.) */
  function fitChapter(el, c) {
    el = el || capEl.chapter; c = c || capNow;
    if (!c) return;
    var fits = function (words) {
      var room, need;
      el.textContent = words; room = parseFloat(getComputedStyle(el).width);
      el.style.flex = 'none'; need = parseFloat(getComputedStyle(el).width); el.style.flex = '';
      return need <= room + 0.01;
    };
    el.hidden = false;
    if (!fits(c.chapter) && !fits(c.chname)) el.hidden = true;
  }
  /* the screen's name and the step's role share one line; when they do not fit, the role takes a line of its own (never one orphan word) */
  function fitLabel(el) {
    el = el || capEl.label;
    el.classList.remove('is-two');
    if (el.scrollWidth > el.clientWidth + 1) el.classList.add('is-two');
  }
  function setBars(c) {
    var kids = capEl.bars.children;
    for (var i = 0; i < kids.length; i++) kids[i].className = i === c.beat ? 'is-on' : i < c.beat ? 'is-seen' : '';
    capEl.bars.setAttribute('aria-label', 'Step ' + (c.beat + 1) + ' of ' + c.n + ' on this screen');
  }
  /* old lines lift and fade; the words are swapped while nothing shows; new lines rise one after the other */
  function captionTo(tl, next, gap) {
    var startedAt = now(), was = capNow;
    if (!next) {
      if (!was) return Promise.resolve();
      capNow = null; els.cap.style.opacity = '0';
      return fin(tl.add(els.cap, [{ opacity: 1, transform: ty(0) }, { opacity: 0, transform: ty(-T.capLift) }], opt(T.capOut))).then(function () {
        els.cap.setAttribute('data-empty', '1'); els.cap.style.opacity = '';
      });
    }
    var keys = CAP_KEYS.filter(function (k) { return !was || was[k] !== next[k]; }), outs = [];
    if (was) keys.forEach(function (k) {
      capEl[k].style.opacity = '0';
      outs.push(tl.add(capEl[k], [{ opacity: 1, transform: ty(0) }, { opacity: 0, transform: ty(-T.capLift) }], opt(T.capOut)));
    });
    capNow = next;
    return Promise.all(outs.map(fin)).then(function () {
      keys.forEach(function (k) { setCapText(k, next); });
      els.cap.scrollTop = 0;
      setBars(next);
      var lag = Math.max(0, (gap == null ? T.capGap : gap) - (now() - startedAt) * tl.rate), i = 0;
      if (!was) {
        els.cap.setAttribute('data-empty', '0');
        if (!reduced()) tl.add(capEl.rule, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: T.dur4, easing: T.easeOut, delay: lag });
        tl.add(els.ctl, fadeFrames(0, 1), { duration: T.capIn.d, delay: lag + 5 * T.stagger });
        tl.add(els.hint, fadeFrames(0, 1), { duration: T.capIn.d, delay: lag + 5 * T.stagger });
        i = 1;
      }
      keys.forEach(function (k) {
        capEl[k].style.opacity = '1';
        tl.add(capEl[k], [{ opacity: 0, transform: ty(T.capRise) }, { opacity: 1, transform: ty(0) }], opt(T.capIn, lag + Math.min(i++, 5) * T.stagger));
      });
    });
  }

  /* ── chrome around the step: rail, progress, buttons, title, status ── */
  function setChrome(st) {
    var si = st.type === 'beat' ? st.scene : -1, total = D.scenes.length, at = steps.indexOf(st), i;
    var mark = si >= 0 ? si : st.type === 'chapter' ? sceneOfChapter(st.ch) : st.type === 'end' ? total - 1 : -1;
    var btns = els.rail.querySelectorAll('[data-scene]');
    for (i = 0; i < btns.length; i++) {
      var n = +btns[i].getAttribute('data-scene');
      if (n === mark) btns[i].setAttribute('aria-current', 'step'); else btns[i].removeAttribute('aria-current');
      btns[i].classList.toggle('is-done', n < mark || (st.type === 'end' && n !== mark));
    }
    els.prev.disabled = at <= 0; els.next.disabled = at >= steps.length - 1;
    els.bar.style.transform = 'scaleX(' + (at / (steps.length - 1)).toFixed(4) + ')';
    root.setAttribute('data-step', st.type);
    var c = capOf(st);
    els.status.textContent = c ? 'Screen ' + (si + 1) + ' of ' + total + ', step ' + (st.beat + 1) + ' of ' + c.n : '';
    document.title = (c ? c.title + ' · ' : '') + D.name + ' · OG OS';
  }
  function sceneOfChapter(ci) { for (var i = 0; i < D.scenes.length; i++) if (D.scenes[i].ch === ci) return i; return -1; }
  /* the words in the frame bar and under the frame: they cross-fade, the frame itself never moves */
  /* Chromium can leave these words with a stale inherited `visibility: hidden` when their opacity is animated after the
     frame was hidden and shown again (the address then stays blank for the rest of a chapter). A write to the element's
     own style makes the browser work its style out afresh, so every fade starts with one and every step ends with one. */
  var nudges = 0;
  function nudge(el) { el.style.setProperty('--n', String(++nudges)); }
  function putText(el, txt) { el.textContent = txt; if (el === els.addr) el.parentNode.hidden = !txt; }      // a bar without an address has no empty pill
  function swapText(tl, el, txt) {
    if (el.textContent === txt) return Promise.resolve();
    if (!tl) { putText(el, txt); return Promise.resolve(); }
    nudge(el);
    return fin(tl.add(el, fadeFrames(1, 0), { duration: T.dur2 / 2 })).then(function () { putText(el, txt); nudge(el); tl.add(el, fadeFrames(0, 1), { duration: T.dur2 / 2 }); });
  }
  /* A narrow stage has room in its bar for the address and one short tag. So the note about AI pictures stands under the
     frame there, and an address that would not fit whole shows the site's name alone (on a bar too narrow even for that,
     the bar goes without it): nothing in the bar is ever cut. */
  function wordsOf(sc) {
    var nar = isNarrow(sc.frame), ai = sc.ai ? 'AI images' : '';
    return { nar: nar, tag: ai && !nar ? 'Sample data · ' + ai : 'Sample data', under: [sc.credit, ai && nar ? 'Photos are ' + ai : ''].filter(Boolean).join(' · ') };
  }
  function addrOf(sc, tag) {
    var a = sc.address || '', i = a.indexOf('/'), el = els.addr, chip = el.parentNode, was = el.textContent, off = chip.hidden, tagWas = els.tag.textContent, out;
    /* the width the words get against the width they need, both as the layout has them, in fractions of a pixel. (The
       rounded scrollWidth and clientWidth called an address that was a pixel too long a fit, and the browser then cut it
       with dots.) Where nothing can be measured, the words stay whole. */
    function fits(t) {
      var room, need;
      el.textContent = t; room = parseFloat(getComputedStyle(el).width);
      el.style.flex = 'none'; need = parseFloat(getComputedStyle(el).width); el.style.flex = '';      // not shrunk: the width its words need
      return !(room >= 0 && need >= 0) || need <= room + 0.01;
    }
    chip.hidden = false; els.tag.textContent = tag;          // measured beside the tag it will stand next to
    out = !a ? '' : fits(a) ? a : i > 0 && fits(a.slice(0, i)) ? a.slice(0, i) : '';
    el.textContent = was; chip.hidden = off; els.tag.textContent = tagWas;      // all put back before anything is painted
    return out;
  }
  function setFrameWords(tl, sc) {
    var w = wordsOf(sc);
    els.under.setAttribute('data-credit', !w.under ? '0' : w.nar ? '2' : '1');
    if (!tl) els.tag.textContent = w.tag;
    return Promise.all([swapText(tl, els.addr, addrOf(sc, w.tag)), swapText(tl, els.tag, w.tag), swapText(tl, els.credit, w.under)]);
  }

  /* ── the lit window: when the camera has landed, everything outside the main feature dims one step ── */
  function placeSpot(st) {
    var b = st && st.type === 'beat' ? beatOf(st) : null;
    if (!b || !b.hl || b.mode !== 'box' || front.step !== st) return false;
    var sc = D.scenes[st.scene], box = boxFor(sc, b), r = front.rect, s = L.frame.sw / r.w, a = airOf(sc, b), W = L.frame.sw, H = L.frame.sh;
    if (!box) return false;
    var x = (box.x - r.x) * s - a[3], y = (box.y - r.y) * s - a[0], w = box.w * s + a[1] + a[3], hh = box.h * s + a[0] + a[2];
    var vw = Math.min(W, x + w) - Math.max(0, x), vh = Math.min(H, y + hh) - Math.max(0, y);
    if (vw <= 0 || vh <= 0 || vw * vh > W * H * 0.86) return false;       // the feature fills the screen: nothing to dim
    els.hl.style.left = Math.round(x) + 'px'; els.hl.style.top = Math.round(y) + 'px';
    els.hl.style.width = Math.round(w) + 'px'; els.hl.style.height = Math.round(hh) + 'px';
    return true;
  }
  /* The window leaves first, and only then is it moved and lit again. A fade-in waiting on the same element would win over
     the fade-out with its "before" value and put the light out in one frame (measured: gone 33 ms into the step), and
     moving the box at once would make the old window jump. So the next one is set up when the old one is gone. */
  var spotGone = Promise.resolve(), spotJob = 0, spotLit = false, spotRiding = null;
  function spotOut(tl) {
    var o = +getComputedStyle(els.hl).opacity;
    spotJob++;
    if (els.hl._free) { els.hl._free.cancel(); els.hl._free = null; }
    if (spotRiding) { spotRiding.cancel(); spotRiding = null; }
    els.hl.style.opacity = '0';
    spotLit = o > 0.01;
    spotGone = spotLit ? fin(tl.add(els.hl, fadeFrames(o, 0), { duration: T.spot.d * 0.75, easing: T.fadeEase })) : Promise.resolve();
  }
  /* While the old window fades, the camera is already leaving. The window rides with the picture (the same samples as the
     camera move), so its edges stay on the feature they were lighting instead of sliding off it. */
  function spotRide(tl, from, ra, rb, fn, dur) {
    var b = from && from.type === 'beat' ? beatOf(from) : null;
    if (!spotLit || !b || !b.hl || b.mode !== 'box') return;
    var sc = D.scenes[from.scene], box = boxFor(sc, b), sw = L.frame.sw, a = airOf(sc, b), n = 48, out = [], same = Math.abs(ra.w - rb.w) < 0.01;
    if (!box) return;
    var s0 = sw / ra.w, x0 = (box.x - ra.x) * s0 - a[3], y0 = (box.y - ra.y) * s0 - a[0], w0 = box.w * s0 + a[1] + a[3], h0 = box.h * s0 + a[0] + a[2];
    for (var i = 0; i <= n; i++) {
      var e = fn(i / n), w = same ? ra.w : ra.w * Math.pow(rb.w / ra.w, e), u = same ? e : (w - ra.w) / (rb.w - ra.w), s = sw / w;
      var x = (box.x - (ra.x + (rb.x - ra.x) * u)) * s - a[3], y = (box.y - (ra.y + (rb.y - ra.y) * u)) * s - a[0];
      out.push({ offset: i / n, easing: 'linear', transform: 'translate3d(' + (x - x0).toFixed(3) + 'px,' + (y - y0).toFixed(3) + 'px,0) scale(' + ((box.w * s + a[1] + a[3]) / w0).toFixed(5) + ',' + ((box.h * s + a[0] + a[2]) / h0).toFixed(5) + ')' });
    }
    spotRiding = tl.add(els.hl, out, { duration: dur });
  }
  function spotIn(st, delay) {
    var job = ++spotJob, t0 = now();
    spotGone.then(function () {
      if (job !== spotJob) return;
      if (spotRiding) { spotRiding.cancel(); spotRiding = null; }
      if (!placeSpot(st)) return;
      /* the dim covers the whole screen: on the even fade curve, so it never arrives as a pop (measured: the token's own curve put 83% of it into the first 150 ms) */
      free(els.hl, fadeFrames(0, 1), { duration: T.spot.d, delay: Math.max(0, (delay || 0) - (now() - t0)), easing: T.fadeEase });
    });
  }

  /* ── cards: intro, chapter, end ── */
  var NS = 'http://www.w3.org/2000/svg';
  function arrow() {
    var s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 14 14'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.5');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 't-arrow'); p.setAttribute('d', 'M1 7h11M8 3l4 4-4 4'); s.appendChild(p);
    return s;
  }
  function button(cls, text, withArrow, href) {
    var b = h(href ? 'a' : 'button', 't-btn ' + cls, text);
    if (href) { b.href = href; if (/^https?:/.test(href)) b.rel = 'noopener'; } else b.type = 'button';
    if (withArrow) b.appendChild(arrow());
    return b;
  }
  function link(cls, text, href) { var a = h('a', cls, text); a.href = href; return a; }
  /* "Sources and notes": the three notices in full (sample data, photographs, market figures), in a dialog over the tour.
     While it is open the tour does not listen to keys or the wheel (onKey, onWheel). It closes with its button, Escape,
     or a click beside it, and fades out before it goes. */
  function notesOpen() { return !!(els.notes && els.notes.open); }
  function openNotes(e) {
    if (e) e.stopPropagation();
    if (!els.notes || !els.notes.showModal || els.notes.open) return;
    stopAuto(); els.notes.removeAttribute('data-closing'); els.notes.showModal();
    if (els.notesBody) els.notesBody.scrollTop = 0;
  }
  function closeNotes() {
    var d = els.notes;
    if (!d || !d.open || d.hasAttribute('data-closing')) return;
    if (reduced()) { d.close(); return; }
    d.setAttribute('data-closing', '1');
    setTimeout(function () { d.removeAttribute('data-closing'); if (d.open) d.close(); }, 220);
  }
  function notesButton() {
    if (!els.notes || !els.notes.showModal) return null;
    var b = h('button', 't-link t-notes-open', 'Sources and notes'); b.type = 'button';
    b.addEventListener('click', openNotes);
    return b;
  }
  /* The whole screen of a step, enlarged (zoom.js, the viewer the pages use). The small button in the frame's bar opens it; a
     click on the picture itself stays "next step". What the frame shows is what opens: the picture grows out of the frame,
     from the very view the camera holds, and goes back into it. While it is open the tour does not listen to keys or the
     wheel, and autoplay is stopped. Pressed during a move, it opens when the move has landed. */
  var zoomWant = false;
  function zoomOpen() { return !!(window.OGZoom && window.OGZoom.isOpen()); }
  function zoomSource(st) {
    var sc = D.scenes[st.scene], s = front, shot = s.shot, id = s.shotId, words = wordsOf(sc);
    var ws = shot.widths.filter(function (w) { return shot.f[w] && shot.f[w][FI]; });
    if (!ws.length) ws = shot.widths.slice();
    /* the file that opens: the largest up to 2560 px. A larger one, where the tour has it, comes only when the size shown needs it. */
    var lo = ws[0], top = ws[ws.length - 1];
    ws.forEach(function (w) { if (w <= 2560) lo = w; });
    return {
      z: { w: shot.w, h: shot.h, ws: top > lo ? [lo, top] : [lo], rd: shot.w < 600 ? 1 : 0, addr: sc.address || '', tag: words.tag, credit: words.under },
      url: function (w) { return fileUrl(id, shot, w); },
      seat: function () {
        var R = els.screen.getBoundingClientRect(), r = s.rect, k0 = R.width / r.w, cs = getComputedStyle(els.screen);
        return { R: R, X: R.left - r.x * k0, Y: R.top - r.y * k0, k0: k0, seen: R.width > 0 && R.bottom > 0 && R.top < window.innerHeight,
          round: parseFloat(cs.borderBottomLeftRadius) || 0, roundTop: parseFloat(cs.borderTopLeftRadius) || 0, key: cur + ':' + s.shotId };   // after a resize that gave the step its other picture, it does not fly home
      },
      pics: function (t) {
        return [s.base, s.det].filter(function (im) { return im && im.parentNode; }).map(function (im) {
          return { src: im.currentSrc || im.src, alt: im === s.base ? im.alt : '', left: t.X + (parseFloat(im.style.left) || 0) * t.k0, top: t.Y + (parseFloat(im.style.top) || 0) * t.k0, width: (parseFloat(im.style.width) || shot.w) * t.k0 };
        });
      },
      inside: function () { return false; },                 // it opens around the middle of the view the camera holds
      hide: function (on) { els.screen.classList.toggle('zv-src', !!on); }
    };
  }
  function openZoom(e) {
    if (e) e.stopPropagation();
    var Z = window.OGZoom, st;
    if (!Z || Z.isOpen() || notesOpen()) return;
    stopAuto();
    if (busy) { zoomWant = true; return; }
    zoomWant = false; st = steps[cur];
    if (!st || st.type !== 'beat' || front.step !== st || !front.shot || !front.rect) return;
    Z.open(zoomSource(st), e);
  }

  /* one column: the card's photo takes the room that is left over, so the card's main button is in the first view */
  var PHOTO_MIN = 124, PHOTO_MIN_TIGHT = 112;
  /* the words of a card are taller than the room the card has (their own height: a child that is on its way in does not count) */
  function cardOver() {
    var inn = els.card.querySelector('.t-card__in'), cs = getComputedStyle(els.card);
    return !!inn && inn.offsetHeight > els.card.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 1;
  }
  function fitCardPhoto() {
    var fig = els.card.querySelector('.t-ph'), cta = els.card.querySelector('.t-cta');
    /* two columns, a window too short for the card at full size: first the tighter card sizes (1); if the words still do not
       fit they scroll, and the photo stands still beside them, whole (2). Both live in tour.css. */
    els.card.removeAttribute('data-tall');
    if (L.mode !== 'phone' && cardOver()) {
      els.card.setAttribute('data-tall', '1');
      if (cardOver()) els.card.setAttribute('data-tall', '2');
    }
    if (!fig) return;
    fig.style.height = '';
    if (L.mode !== 'phone' || !cta) return;
    els.card.scrollTop = 0;
    /* the fold falls in the gap under the main button: the button is whole and the next one starts below the fold */
    var gap = parseFloat(getComputedStyle(cta.parentNode).rowGap) || 12;
    var over = cta.getBoundingClientRect().bottom + Math.max(8, gap - 1) - els.card.getBoundingClientRect().bottom;
    if (over > 0) fig.style.height = Math.max(L.tight ? PHOTO_MIN_TIGHT : PHOTO_MIN, Math.round(fig.getBoundingClientRect().height - over)) + 'px';
  }
  /* everything a card needs once it is filled or the window changed. A card that still scrolls gets a soft lower edge (tour.css) */
  function fitCard() {
    fitCardPhoto();
    if (els.card.scrollHeight > els.card.clientHeight + 1) els.card.setAttribute('data-scroll', '1'); else els.card.removeAttribute('data-scroll');
  }
  function fillCard(st, A) {
    var c = els.card, inner = h('div', 't-card__in'), P = photoOf(st), row, n = D.scenes.length;
    c.textContent = ''; c.setAttribute('data-kind', st.type); c.setAttribute('data-photo', P ? '1' : '0');
    inner.appendChild(h('span', 't-rule'));
    if (st.type === 'intro') {
      var I = D.intro || {};
      inner.appendChild(h('p', 't-label', I.kicker || (D.name + ' · ' + n + (n === 1 ? ' screen' : ' screens') + ' · about ' + D.minutes + (D.minutes === 1 ? ' minute' : ' minutes'))));
      inner.appendChild(h('h1', 't-card__title', I.title || D.name));
      if (I.text) inner.appendChild(h('p', 't-card__lead', I.text));
      row = h('div', 't-card__row');
      var go = button('t-btn--gold t-cta', I.start || 'Start', true), au = button('t-btn--ghost', I.auto || 'Play it for me');
      go.addEventListener('click', function (e) { e.stopPropagation(); stopAuto(); stepBy(1); });
      au.addEventListener('click', function (e) { e.stopPropagation(); startAuto(); stepBy(1, { keepAuto: true }); });
      row.appendChild(go); row.appendChild(au); inner.appendChild(row);
      /* one short line of small print; the three notices in full open from the button (the dialog #t-notes) */
      if (I.note) inner.appendChild(h('p', 't-small t-card__notice', I.note));
      var nb = notesButton(); if (nb) { var nr = h('p', 't-small t-notes-row'); nr.appendChild(nb); inner.appendChild(nr); }
    } else if (st.type === 'chapter') {
      var ch = D.chapters[st.ch], lab = h('p', 't-label', 'Chapter ' + (st.ch + 1) + ' '), names = [];
      lab.appendChild(h('b', '', '/ ' + D.chapters.length));
      D.scenes.forEach(function (sc) { if (sc.ch === st.ch) names.push(sc.name || sc.title); });
      inner.appendChild(lab);
      inner.appendChild(h('h1', 't-card__title', ch.title));
      if (ch.text) inner.appendChild(h('p', 't-card__lead', ch.text));
      var meta = h('p', 't-card__meta');
      meta.appendChild(h('span', '', names.length + (names.length === 1 ? ' screen' : ' screens'))); meta.appendChild(h('span', '', names.join(' · ')));
      inner.appendChild(meta);
      row = h('div', 't-card__row');
      var st2 = button('t-btn--gold t-cta', 'Start this chapter', true);
      st2.addEventListener('click', function (e) { e.stopPropagation(); stepBy(1); });
      row.appendChild(st2); inner.appendChild(row);
    } else {
      var E = D.end || {}, J = E.join || {};
      inner.appendChild(h('p', 't-label', E.kicker || ('End of the ' + D.name)));
      inner.appendChild(h('h1', 't-card__title', E.title || ''));
      if (E.text) inner.appendChild(h('p', 't-card__lead', E.text));
      row = h('div', 't-card__row');
      if (J.href) row.appendChild(button('t-btn--gold t-cta', J.button, true, J.href));
      row.appendChild(button('t-btn--ghost', 'Other ways to join', false, D.joinHref || (D.home + '#join')));
      inner.appendChild(row);
      if (J.small) inner.appendChild(h('p', 't-small', J.small));
      if ((D.others || []).length) {
        var others = h('div', 't-others');
        D.others.forEach(function (o, i) { var a = link('', '', o.href); a.appendChild(h('p', 't-label', i ? 'Or' : 'Next tour')); a.appendChild(h('span', '', o.name)); others.appendChild(a); });
        inner.appendChild(others);
      }
      var more = h('p', 't-card__row'), again = h('button', 't-link', 'Watch again'); again.type = 'button';
      again.addEventListener('click', function (e) { e.stopPropagation(); request(0, { push: true }); });
      more.appendChild(again); more.appendChild(link('t-link', 'Back to OG OS', D.home));
      var nb2 = notesButton(); if (nb2) { nb2.className = 't-link'; more.appendChild(nb2); }
      more.style.gap = '24px'; inner.appendChild(more);
    }
    c.appendChild(inner);
    if (P) {
      var fig = h('figure', 't-ph'), w = h('div', 't-ph__w'), cc = h('div', 't-ph__c'), img = (A && A.photo) || null, lateImg = !img;
      if (!img) { img = new Image(); img.decoding = 'async'; img.src = photoUrl(P); }
      img.alt = P.alt || ''; img.draggable = false; img.removeAttribute('class');
      if (P.position) img.style.objectPosition = P.position;
      cc.appendChild(img); w.appendChild(cc); fig.appendChild(w); fig.appendChild(h('span', 't-ticks'));
      if (P.ai !== false) fig.appendChild(h('span', 't-phtag', st.type === 'end' ? 'AI-generated image. Not a real property.' : 'AI image'));
      fig._late = lateImg;
      c.appendChild(fig);
    }
  }
  function cardParts() { return els.card.firstElementChild ? Array.prototype.slice.call(els.card.firstElementChild.children) : []; }

  /* ── transitions ── */
  var cur = -1, target = -1, busy = false, pending = null, tlNow = null, dirty = false, shownFrame = false;

  /* the frame (or the card) leaves */
  function leave(tl, st) {
    if (!st) return;
    spotOut(tl);
    if (st.type === 'beat') {
      els.device.style.opacity = '0'; els.under.style.opacity = '0';
      /* a whole bright screen going dark: the scene-out time (700 ms), not the short card exit */
      tl.add(els.device, fadeFrames(1, 0), { duration: T.sceneOut.d, easing: T.fadeEase });
      tl.add(els.under, fadeFrames(1, 0), { duration: T.sceneOut.d, easing: T.fadeEase });
    } else {
      els.card.style.opacity = '0';
      tl.add(els.card, [{ opacity: 1, transform: ty(0) }, { opacity: 0, transform: ty(-T.capLift) }], opt(T.cardOut));
    }
  }
  /* one column only: a phone-shaped frame and a wide one are not the same height, so the words under them have to move.
     They glide, and only while the shorter of the two frames is the one on screen: nothing is covered and nothing hops. */
  function stageShift(from, to) {
    if (L.mode !== 'phone' || !from || from.type !== 'beat' || to.type !== 'beat') return null;
    var a = L.frames[D.scenes[from.scene].frame], b = L.frames[D.scenes[to.scene].frame], k = L.pad.t + L.pad.b;
    return a && b && Math.abs(a.dh - b.dh) >= 1 ? { from: a.dh + k, to: b.dh + k } : null;
  }
  function glideStage(tl, shift) {
    els.stage.style.height = shift.to + 'px';
    tl.add(els.stage, [{ height: shift.from + 'px' }, { height: shift.to + 'px' }], opt(T.sceneOut));
  }
  /* the frame (or the card) arrives */
  function arrive(tl, st, A, shift) {
    if (st.type === 'beat') {
      var sc = D.scenes[st.scene], first = shownFrame;
      shownFrame = false;
      applyFrame(sc.frame);
      if (shift) glideStage(tl, shift);
      back.clear(); front.build(st, A);
      front.el.style.visibility = 'visible'; front.el.style.opacity = '1';
      setFrameWords(null, sc);
      els.card.style.visibility = 'hidden'; els.card.textContent = '';
      els.device.style.visibility = els.under.style.visibility = 'visible';
      els.device.style.opacity = els.under.style.opacity = '1';
      if (first) {
        /* the frame is already on screen (page to page transition): only the picture joins, with a plain fade */
        tl.add(front.el, fadeFrames(0, 1), { duration: T.dur2 });
      } else {
        /* the light screen arrives on an even fade; the picture inside settles on its own, longer ease, so nothing pops */
        tl.add(els.device, fadeFrames(0, 1), { duration: T.cardIn.d, easing: T.fadeEase });
        tl.add(front.el, [{ transform: scl(1.02) }, { transform: scl(1) }], opt(T.cardIn));
      }
      tl.add(els.under, fadeFrames(0, 1), { duration: T.cardIn.d, easing: T.fadeEase });
      spotIn(st, T.cardIn.d);
      return captionTo(tl, capOf(st), T.cardIn.d * 0.25);
    }
    front.clear(); back.clear();
    els.device.style.visibility = els.under.style.visibility = 'hidden'; els.device.style.opacity = els.under.style.opacity = '0';
    fillCard(st, A);
    els.card.style.visibility = 'visible'; els.card.style.opacity = '1'; els.card.scrollTop = 0;
    fitCard();
    cardParts().forEach(function (el, i) {
      var d = Math.min(i, 5) * T.stagger;
      if (i === 0) { if (!reduced()) tl.add(el, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: T.dur4, easing: T.easeOut }); return; }
      tl.add(el, [{ opacity: 0, transform: ty(T.capRise) }, { opacity: 1, transform: ty(0) }], opt(T.cardIn, d));
    });
    var fig = els.card.querySelector('.t-ph');
    if (fig) {
      var w = fig.firstElementChild, c = w.firstElementChild, img = c.firstElementChild, extras = fig.querySelectorAll('.t-ticks, .t-phtag'), k;
      if (fig._late || reduced()) free(fig, fadeFrames(0, 1), { duration: T.dur2 });
      else {
        /* the dark plate the picture rises into arrives on a fade of its own (it used to stand there at once, one frame after the old screen had gone) */
        free(fig, fadeFrames(0, 1), { duration: T.capIn.d, easing: T.fadeEase });
        /* the wipe: the clipping box comes up while the picture inside moves back, so the picture stands still and is uncovered */
        free(w, [{ transform: 'translate3d(0,100.5%,0)' }, { transform: 'translate3d(0,0,0)' }], opt(T.wipe, T.stagger));
        free(c, [{ transform: 'translate3d(0,-100.5%,0)' }, { transform: 'translate3d(0,0,0)' }], opt(T.wipe, T.stagger));
        free(img, [{ transform: 'scale(' + T.photoScale + ')' }, { transform: 'scale(1)' }], opt(T.photo, T.stagger));
        for (k = 0; k < extras.length; k++) free(extras[k], fadeFrames(0, 1), { duration: T.dur2, delay: T.stagger + T.wipe.d });
      }
    }
    return captionTo(tl, null);
  }
  function through(from, to, A) {
    var tl = tlNow = new Timeline(), shift = stageShift(from, to), still = shift && reduced();
    leave(tl, from);
    /* a taller frame is coming: the words make room while the short one leaves. A shorter one: they follow it in (arrive).
       With reduced motion nothing glides: the words leave with the old frame and come back with the new one. */
    if (shift && !still && shift.to > shift.from) glideStage(tl, shift);
    var capOut = from && from.type === 'beat' && (to.type !== 'beat' || still) ? captionTo(tl, null) : null;
    return tl.end().then(function () { return capOut; }).then(function () {
      var tl2 = tlNow = new Timeline(); tl2.rate = tl.rate;
      var cap = arrive(tl2, to, A, shift && !still && shift.to < shift.from ? shift : null);
      return Promise.resolve(cap).then(function () { return tl2.end(); });
    });
  }
  /* scene to scene: the old picture drifts closer, the new one dissolves in over it and settles. The frame never moves. */
  function dissolve(from, to, A) {
    var tl = tlNow = new Timeline(), sc = D.scenes[to.scene];
    spotOut(tl);
    back.build(to, A);
    back.el.style.zIndex = '3'; back.el.style.visibility = 'visible'; back.el.style.opacity = '0.001';
    var cap = captionTo(tl, capOf(to));
    return frames2().then(function () {
      var s = reduced() ? 1 : T.sceneScale, old = front;
      back.el.style.opacity = '1';
      tl.add(back.el, fadeFrames(0, 1), { duration: T.sceneIn.d, delay: T.sceneGap, easing: T.fadeEase });
      if (s !== 1) {
        tl.add(back.el, [{ transform: 'scale(' + s + ')' }, { transform: 'scale(1)' }], opt(T.sceneIn, T.sceneGap));
        tl.add(old.el, [{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')' }], opt(T.sceneOut));
      }
      var words = setFrameWords(tl, sc);
      front = back; back = old;
      spotIn(to, T.sceneGap + T.sceneIn.d);
      return Promise.all([cap, words]);
    }).then(function () { return tl.end(); }).then(function () {
      front.el.style.zIndex = '2'; back.el.style.zIndex = '1'; back.clear();
    });
  }
  /* inside a scene: the camera travels; a second picture of the same screen cross-fades in place */
  function travel(from, to, A) {
    var tl = tlNow = new Timeline(), s = front, b = beatOf(to), id = shotIdOf(D.scenes[to.scene], b), shot = D.shots[id];
    var ra = s.rect, rb = A.rect, tok = camToken(ra, rb), dur = tok.d, moves = Math.abs(ra.x - rb.x) + Math.abs(ra.y - rb.y) + Math.abs(ra.w - rb.w) > 0.01;
    spotOut(tl);
    var oldDet = s.det, oldBase = s.base, swap = id !== s.shotId;
    if (!moves) dur = swap ? T.sceneIn.d : T.detail.d;
    if (swap) {
      place(A.base, 0, 0, shot.w, shot.h, 't-pic'); A.base.alt = b.alt || D.scenes[to.scene].alt || ''; A.base.dataset.u = A.baseUrl;
      A.base.style.opacity = '0.001'; s.world.appendChild(A.base);
      s.world.style.height = shot.h + 'px';
    }
    var keepDet = oldDet && A.det && oldDet.dataset.u === A.detUrl && !swap;
    if (A.det && !keepDet) { s.addDet(A, 0.001); } else if (keepDet) { A.det = null; s.det = oldDet; } else s.det = null;
    s.step = to; s.shotId = id; s.shot = shot; s.rect = rb;
    var cap = captionTo(tl, capOf(to));
    return frames2().then(function () {
      if (moves) { s.world.style.transform = camCss(shot, rb); tl.add(s.world, camFrames(shot, ra, rb, tok.fn), { duration: dur }); spotRide(tl, from, ra, rb, tok.fn, dur); }
      if (swap) {
        A.base.style.opacity = '1';
        tl.add(A.base, fadeFrames(0, 1), { duration: Math.min(T.sceneIn.d, dur), delay: Math.max(0, (dur - T.sceneIn.d) / 2), easing: T.fadeEase });
        s.base = A.base;
      }
      /* the sharp crop: the old one leaves in the first part of the move, the new one arrives during the last part */
      if (oldDet && !keepDet) { oldDet.style.opacity = '0'; tl.add(oldDet, fadeFrames(1, 0), opt(T.detail)); }
      if (A.det) { A.det.style.opacity = '1'; tl.add(A.det, fadeFrames(0, 1), opt(T.detail, Math.max(0, dur - T.detail.d))); }
      spotIn(to, dur);
      return cap;
    }).then(function () { return tl.end(); }).then(function () {
      if (oldDet && !keepDet && oldDet.parentNode) oldDet.parentNode.removeChild(oldDet);
      if (swap && oldBase && oldBase.parentNode) oldBase.parentNode.removeChild(oldBase);
    });
  }

  /* A camera move needs the old picture and the new one in one layout: the same picture, or another capture of the same width.
     A step whose picture is laid out differently (a phone's own picture after the wide screen, or back) dissolves in instead.
     On a phone's own tall page two more cases dissolve. A step far down the same page: a move of several screens in one second
     would rush past everything in between (measured: 3.7 screens in 1.3 s); a move of about one screen stays a move, like a
     finger's scroll. And another capture seen from another place: two different pages cross-fading while the camera moves is
     a blur of two texts; only where the view stays put (the same card in its next state) does the picture change in place. */
  function sameLayout(to, A) {
    var b = beatOf(to), id = shotIdOf(D.scenes[to.scene], b), r = front.rect, q = A && A.rect, lim = id === front.shotId ? 1.3 : 0.15;
    if (id !== front.shotId && !(front.shot && D.shots[id].w === front.shot.w)) return false;
    return !(id !== b.shot && r && q && (Math.abs(q.y - r.y) > lim * r.h || Math.abs(q.x - r.x) > lim * r.w));
  }

  var pushed = 0;
  function run(idx, o) {
    var from = cur >= 0 ? steps[cur] : null, to = steps[idx];
    busy = true; target = idx; els.app.setAttribute('aria-busy', 'true');
    setChrome(to);
    if (!o.fromHistory) {
      var url = to.hash ? '#' + to.hash : location.pathname + location.search;
      try { if (o.push) { history.pushState(null, '', url); pushed++; } else history.replaceState(null, '', url); } catch (e) {}
    }
    var slow = setTimeout(function () { root.setAttribute('data-loading', '1'); }, 350);
    prepare(to).then(function (A) {
      clearTimeout(slow); root.removeAttribute('data-loading');
      var sameFrame = from && from.type === 'beat' && to.type === 'beat' && D.scenes[from.scene].frame === D.scenes[to.scene].frame;
      if (sameFrame && from.scene === to.scene && !reduced() && front.step === from && sameLayout(to, A)) return travel(from, to, A);
      if (sameFrame) return dissolve(from, to, A);
      return through(from, to, A);
    }).catch(function (e) {
      clearTimeout(slow); root.removeAttribute('data-loading');
      if (window.console) console.error('[tour]', e);
    }).then(function () {
      cur = idx; busy = false; tlNow = null; els.app.setAttribute('aria-busy', 'false');
      nudge(els.addr); nudge(els.tag); nudge(els.credit);
      if (pending && pending.idx !== cur) { var p = pending; pending = null; return run(p.idx, p.o); }
      pending = null;
      idle();
    });
  }
  function request(idx, o) {
    idx = clamp(idx, 0, steps.length - 1); o = o || {};
    if (!o.keepAuto) stopAuto();
    if (!o.fromHistory) zoomWant = false;                    // a new step was asked for: the enlarge that waited for the last one is dropped
    if (busy) {
      if (idx === target) { pending = null; return; }
      pending = { idx: idx, o: o };
      if (tlNow) tlNow.speed(T.hurry);      // the rule: never cut a move. Finish it a little faster, then go straight to the newest target
      return;
    }
    if (idx !== cur) run(idx, o);
  }
  function stepBy(d, o) { request((busy ? (pending ? pending.idx : target) : cur) + d, o); }
  function idle() {
    if (dirty) { dirty = false; resettle(); }
    warm(cur + 1); warm(cur - 1);
    var st = steps[cur], si = st.type === 'beat' ? st.scene : -1;
    for (var i = cur + 1; i < steps.length; i++) if (steps[i].type === 'beat' && steps[i].scene !== si) { warm(i); break; }
    var keep = {};                                           // forget decoded pictures that are no longer near
    [cur - 2, cur - 1, cur, cur + 1, cur + 2, i].forEach(function (j) {
      var n = need(steps[j]), P = photoOf(steps[j]);
      if (n) { keep[n.base] = 1; if (n.det) keep[n.det] = 1; }
      if (P) keep[photoUrl(P)] = 1;
    });
    for (var u in cache) if (cache.hasOwnProperty(u) && !keep[u]) delete cache[u];
    if (zoomWant) openZoom();                                // the enlarge button was pressed while this step was on its way
    if (auto.on) queueAuto();
  }

  /* ── resize: the layout follows at once; a running move finishes in layout units and is then corrected ── */
  var upTimer = 0;
  function relayout() {
    measure();
    if (capNow) { fitLabel(); fitChapter(); }
    var st = steps[busy ? target : cur];
    if (!st) return;
    if (st.type === 'beat') {
      var sc = D.scenes[st.scene];
      applyFrame(sc.frame);
      [front, back].forEach(function (s) { if (s.shot) s.fitTo(sc.frame); });
      if (busy) { dirty = true; return; }
      if (els.device.style.visibility === 'visible') setFrameWords(null, sc);     // the bar's room changed with the stage
      if (front.step === st) {
        if (front.shotId !== shotIdOf(sc, beatOf(st))) reshot(st);           // the stage crossed the phone limit: this step has another picture there
        else {
          front.rect = rectFor(st);
          front.world.style.transform = camCss(front.shot, front.rect);
          if (+getComputedStyle(els.hl).opacity > 0 && !placeSpot(st)) { if (els.hl._free) els.hl._free.cancel(); els.hl.style.opacity = '0'; }
        }
      }
      clearTimeout(upTimer); upTimer = setTimeout(upgrade, 260);
    } else { applyFrame(L.kind || 'browser'); fitCard(); }
  }
  /* after a resize the step on screen needs its other picture (the phone's own, or the wide one): put in place when it is decoded */
  function reshot(st) {
    var stamp = L.stamp;
    prepare(st).then(function (A) {
      if (!A || !A.base || busy || L.stamp !== stamp || front.step !== st) return;
      front.build(st, A);
      if (+getComputedStyle(els.hl).opacity > 0 && !placeSpot(st)) { if (els.hl._free) els.hl._free.cancel(); els.hl.style.opacity = '0'; }
    }, noop);
  }
  /* the window changed size during a move: glide the short distance to the new layout's camera instead of snapping */
  function resettle() {
    var st = steps[cur], s = front, old = s.rect;
    relayout();
    if (!st || st.type !== 'beat' || !old || !s.rect || s.step !== st) return;
    if (Math.abs(old.x - s.rect.x) + Math.abs(old.y - s.rect.y) + Math.abs(old.w - s.rect.w) < 0.05) return;
    var an = s.world.animate(camFrames(s.shot, old, s.rect, T.cam.fn), { duration: 420, fill: 'both' });
    an.finished.then(function () { an.cancel(); }, noop);
  }
  /* after a resize: bring in a larger (or the phone's) picture if the new stage needs one */
  function upgrade() {
    if (busy) return;
    var st = steps[cur], n = need(st);
    if (!n || front.step !== st) return;
    if (front.shotId !== shotIdOf(D.scenes[st.scene], beatOf(st))) return;      // its other picture is on the way (reshot)
    var stamp = L.stamp;
    if (front.base && front.base.dataset.u !== n.base) take(n.base).then(function (img) {
      if (busy || L.stamp !== stamp || front.step !== st) return;
      var old = front.base; place(img, 0, 0, front.shot.w, front.shot.h, 't-pic'); img.alt = old.alt; img.dataset.u = n.base;
      front.world.insertBefore(img, old.nextSibling); front.base = img;
      frames2().then(function () { if (old.parentNode) old.parentNode.removeChild(old); });
    }, noop);
    var du = front.det ? front.det.dataset.u : null;
    if (n.det !== du) (n.det ? take(n.det) : Promise.resolve(null)).then(function (img) {
      if (busy || L.stamp !== stamp || front.step !== st) return;
      var old = front.det; front.det = null;
      if (img) front.addDet({ det: img, detInfo: n.detInfo, detUrl: n.det }, 1);
      frames2().then(function () { if (old && old.parentNode) old.parentNode.removeChild(old); });
    }, noop);
  }

  /* ── autoplay: started by the visitor, stopped by any input ── */
  var auto = { on: false, timer: 0, an: null };
  function queueAuto() {
    clearTimeout(auto.timer); if (auto.an) auto.an.cancel();
    if (!auto.on || cur >= steps.length - 1) { if (cur >= steps.length - 1) stopAuto(); return; }
    var c = capOf(steps[cur]), wait = T.dwell + (c ? c.body.length * 42 : 0);
    var fill = els.auto.querySelector('.t-auto__fill');
    if (fill) auto.an = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: wait, easing: 'linear', fill: 'both' });
    auto.timer = setTimeout(function () { if (auto.on && !document.hidden) stepBy(1, { keepAuto: true }); }, wait);
  }
  function startAuto() { auto.on = true; els.auto.setAttribute('aria-pressed', 'true'); els.auto.querySelector('.t-auto__tx').textContent = 'Pause'; if (!busy) queueAuto(); }
  function stopAuto() {
    if (!auto.on) return;
    auto.on = false; clearTimeout(auto.timer); if (auto.an) auto.an.cancel();
    els.auto.setAttribute('aria-pressed', 'false'); els.auto.querySelector('.t-auto__tx').textContent = 'Play';
  }

  /* ── input ── */
  function canScroll(el, dy) {
    for (; el && el !== els.app && el.nodeType === 1; el = el.parentNode) {
      if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
        if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
      }
    }
    return false;
  }
  /* wheel and trackpad: one gesture is one step. A gesture ends after a quiet gap. Inside one unbroken stream of wheel
     events (a trackpad's inertia tail) a second step needs both: the lock time has passed (--tour-lock) and the deltas
     climb again after they had clearly fallen, which is what a new push looks like. Everything else is dropped. */
  var wh = { t: 0, locked: false, lockT: 0, peak: 0, low: 0 };
  function onWheel(e) {
    if (notesOpen() || zoomOpen()) return;                    // the notes dialog scrolls by itself, the enlarged screen moves with the wheel; the tour stays where it is
    if (e.ctrlKey) return;                                    // pinch zoom / browser zoom: leave it alone
    var dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 600 : 1);
    if (Math.abs(e.deltaX) > Math.abs(dy)) { e.preventDefault(); return; }
    var t = e.timeStamp, a = Math.abs(dy), gap = t - wh.t;
    wh.t = t;
    if (canScroll(e.target, dy)) { wh.locked = true; wh.lockT = t; wh.peak = wh.low = a; return; }   // a card taller than the window scrolls by itself
    e.preventDefault();
    if (gap > 170) wh.locked = false;                         // quiet gap: the last gesture is over
    if (!wh.locked) {
      if (a < 2) return;
      wh.locked = true; wh.lockT = t; wh.peak = wh.low = a;
      stepBy(dy > 0 ? 1 : -1);
      return;
    }
    if (t - wh.lockT > T.lock && wh.low <= wh.peak * 0.45 && a >= wh.low * 2.2 + 5) {
      wh.lockT = t; wh.peak = wh.low = a;
      stepBy(dy > 0 ? 1 : -1);
      return;
    }
    if (a > wh.peak) wh.peak = wh.low = a; else if (a < wh.low) wh.low = a;
  }
  function onKey(e) {
    if (notesOpen() || zoomOpen()) return;                    // the notes dialog, or the enlarged screen, has the keys (Escape closes it)
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target, tag = t && t.tagName, k = e.key, d = 0;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var onControl = tag === 'BUTTON' || tag === 'A';
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown') d = 1;
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') d = -1;
    else if (k === ' ' || k === 'Spacebar') { if (onControl) return; d = e.shiftKey ? -1 : 1; }
    else if (k === 'Home') { e.preventDefault(); return request(0, { push: true }); }
    else if (k === 'End') { e.preventDefault(); return request(steps.length - 1, { push: true }); }
    else if (k === 'Escape') { return stopAuto(); }
    if (!d) return;
    if ((d > 0 ? k !== 'ArrowRight' : k !== 'ArrowLeft') && canScroll(t, d)) return;
    e.preventDefault();
    if (e.repeat && busy) return;                             // a held key walks on only as fast as the moves finish
    stepBy(d);
  }
  var touch = null, swiped = 0;
  function onTouchStart(e) { if (e.touches.length !== 1) { touch = null; return; } var t = e.touches[0]; touch = { x: t.clientX, y: t.clientY, t: e.timeStamp, done: false, el: e.target }; }
  function onTouchMove(e) {
    if (!touch || touch.done) { if (touch && touch.done && e.cancelable) e.preventDefault(); return; }
    var t = e.touches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y, ax = Math.abs(dx), ay = Math.abs(dy);
    if (ay >= ax && canScroll(touch.el, -dy)) { touch = null; return; }
    if (e.cancelable) e.preventDefault();
    if (Math.max(ax, ay) < 44) return;
    touch.done = true; swiped = e.timeStamp;
    stepBy((ay >= ax ? dy : dx) < 0 ? 1 : -1);
  }
  function onTouchEnd() { touch = null; }
  function onClick(e) {
    if (e.defaultPrevented || e.button) return;
    if (e.timeStamp - swiped < 400) return;
    var inStage = false;
    for (var el = e.target; el && el !== els.main; el = el.parentNode) {
      if (el.tagName === 'A' || el.tagName === 'BUTTON') return;
      if (el === els.stage) inStage = true;
    }
    if (!inStage) return;                                     // a click on the picture is "next"; text can be selected and cards have buttons
    stepBy(1);
  }

  /* ── rail ── */
  function buildRail() {
    var frag = document.createDocumentFragment();
    D.chapters.forEach(function (ch, ci) {
      var g = h('div', 't-rail__ch'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Chapter ' + (ci + 1) + ': ' + ch.title);
      var list = h('ol', 't-rail__list');
      D.scenes.forEach(function (sc, si) {
        if (sc.ch !== ci) return;
        var li = h('li'), b = h('button', 't-rail__dot');
        b.type = 'button'; b.setAttribute('data-scene', si); b.setAttribute('aria-label', (si + 1) + '. ' + (sc.name || sc.title));
        var tip = h('span', 't-rail__tip', pad2(si + 1) + ' · ' + (sc.name || sc.title)); tip.setAttribute('aria-hidden', 'true');
        b.appendChild(tip);
        b.addEventListener('click', function (e) { e.stopPropagation(); request(sceneStep(si), { push: true }); });
        li.appendChild(b); list.appendChild(li);
      });
      g.appendChild(list); frag.appendChild(g);
    });
    els.rail.appendChild(frag);
  }

  /* ── start ── */
  function supportsAvif() {
    return new Promise(function (res) {
      var i = new Image();
      i.onload = function () { res(i.width === 1); }; i.onerror = function () { res(false); };
      i.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAABoAAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACJtZGF0EgAKCBgADsgQEAwgMgwf8AAAWAAAAACvJ+o=';
    });
  }
  /* leaving: back to the place on the page the visitor came from (main, investor or rep page; history), otherwise the link's own address */
  function onClose(e) {
    var ref = document.referrer, same = false;
    try { var u = new URL(ref); same = u.origin === location.origin && (/^\/os\/?(index\.html)?$/.test(u.pathname) || u.pathname === '/' || /^\/(os\/)?(investors|reps)(\.html)?$/.test(u.pathname)); } catch (err) {}
    if (same && !pushed && history.length > 1) { e.preventDefault(); history.back(); }
  }
  function boot() {
    readTokens();
    front = new Slot($('t-slot-a')); back = new Slot($('t-slot-b'));
    buildRail(); measure(); applyFrame('browser');
    var first = indexOfHash(location.hash);
    if (steps[first].type === 'beat' && D.scenes[steps[first].scene].frame !== 'phone' && !reduced()) {
      /* a deep link to a screen: the frame stands from the first painted frame, so a page to page transition can grow into it */
      applyFrame('browser'); els.device.style.visibility = 'visible'; els.device.style.opacity = '1'; shownFrame = true;
      root.setAttribute('data-step', 'beat');
    }
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    els.main.addEventListener('click', onClick);
    els.app.addEventListener('touchstart', onTouchStart, { passive: true });
    els.app.addEventListener('touchmove', onTouchMove, { passive: false });
    els.app.addEventListener('touchend', onTouchEnd); els.app.addEventListener('touchcancel', onTouchEnd);
    els.prev.addEventListener('click', function (e) { e.stopPropagation(); stepBy(-1); });
    els.next.addEventListener('click', function (e) { e.stopPropagation(); stepBy(1); });
    els.auto.addEventListener('click', function (e) { e.stopPropagation(); if (auto.on) stopAuto(); else { startAuto(); if (cur === 0) stepBy(1, { keepAuto: true }); } });
    if (els.close) els.close.addEventListener('click', onClose);
    if (els.zoom) {
      /* the viewer needs <dialog> and element.animate (zoom.js asks for the same): without them the button is not shown */
      if (window.HTMLDialogElement && root.animate) els.zoom.addEventListener('click', openZoom); else els.zoom.hidden = true;
    }
    if (els.notes) {
      els.notes.addEventListener('cancel', function (e) { e.preventDefault(); closeNotes(); });                  // Escape
      els.notes.addEventListener('click', function (e) { if (e.target === els.notes) closeNotes(); });            // a click beside the sheet
      if (els.notesClose) els.notesClose.addEventListener('click', closeNotes);
      if (els.notesX) els.notesX.addEventListener('click', closeNotes);
    }
    window.addEventListener('popstate', function () { request(indexOfHash(location.hash), { fromHistory: true }); });
    window.addEventListener('hashchange', function () { var i = indexOfHash(location.hash); if (i !== (busy ? target : cur)) request(i, { fromHistory: true }); });
    var rz = 0;
    window.addEventListener('resize', function () { if (!rz) rz = requestAnimationFrame(function () { rz = 0; relayout(); }); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && auto.on && !busy) queueAuto(); });
    var ready = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 1200); })]) : Promise.resolve();
    Promise.all([supportsAvif(), ready]).then(function (v) {
      if (!v[0] || /[?&]fmt=(fallback|webp|jpg)/.test(location.search)) FI = 1;
      /* the real letters are in: the words are measured again before the first step is drawn */
      fontsIn = true; measure(); applyFrame(L.kind || 'browser');
      root.setAttribute('data-ready', '1');
      run(first, { fromHistory: true });
    });
    window.OGTour = {
      go: request, step: stepBy, steps: steps, Cam: Cam,
      state: function () { return { cur: cur, target: target, busy: busy, pending: pending && pending.idx, layout: L, ext: EXTS[FI], rect: front && front.rect, vt: revealedByVT }; }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
