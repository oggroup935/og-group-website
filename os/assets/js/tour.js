/*! OG OS tour player. Plain JavaScript, no dependencies. Docs: tools/README.md */
(function () {
  'use strict';

  /* ══ 1. Camera math (pure). tools/encode-shots.mjs loads this file and uses the same code. ══ */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* Reference stages: the detail crops are cut for these; smaller stages always look inside them. */
  var REF_ENVS = {
    desktop:     { sw: 1280, sh: 800,   maxScale: 99,  pad: 28 },
    phoneSquare: { sw: 406,  sh: 406,   maxScale: 4 / 3, pad: 14 },
    phoneTall:   { sw: 406,  sh: 507.5, maxScale: 4 / 3, pad: 14 },
    phoneFrame:  { sw: 390,  sh: 844,   maxScale: 99,  pad: 14 }
  };

  /**
   * The camera rectangle (picture layout px) for one beat.
   * shot {w,h,dpr}; t {mode:'full'|'box'|'glide', box:{x,y,w,h}, pad, y}; env {sw,sh,maxScale,pad} (screen size in CSS px).
   * box: the box plus padding, grown to the screen's shape, never closer than the picture's real pixels allow
   * on a 2x display (scale <= dpr / 2), kept inside the picture.
   */
  function camRect(shot, t, env) {
    var A = env.sw / env.sh, fullW = shot.w, fullH = fullW / A, r, b = t && t.box;
    if (!t || !b || t.mode === 'full') {
      r = { x: 0, y: (t && t.y) || 0, w: fullW, h: fullH };
    } else if (t.mode === 'glide') {
      var m = t.pad == null ? 32 : t.pad;
      r = { x: 0, w: fullW, h: fullH, y: b.h + 2 * m <= fullH ? b.y + b.h / 2 - fullH / 2 : b.y - m };
    } else {
      var pad = t.pad == null ? env.pad : t.pad, w = b.w + 2 * pad, h = b.h + 2 * pad;
      if (w / h < A) w = h * A;
      var minW = env.sw / Math.min(shot.dpr / 2, env.maxScale || 99);
      if (w < minW) w = minW;
      if (w > fullW) w = fullW;
      h = w / A;
      r = { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w: w, h: h };
    }
    r.x = shot.w >= r.w ? clamp(r.x, 0, shot.w - r.w) : (shot.w - r.w) / 2;
    r.y = shot.h >= r.h ? clamp(r.y, 0, shot.h - r.h) : (shot.h - r.h) / 2;
    return r;
  }

  var Cam = { rect: camRect, REF_ENVS: REF_ENVS, clamp: clamp };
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
    addr: $('t-addr-text'), hl: $('t-hl'), credit: $('t-credit'), cap: $('t-cap'), kicker: $('t-kicker'),
    title: $('t-title'), body: $('t-body'), rail: $('t-rail'), count: $('t-count'), auto: $('t-auto'),
    prev: $('t-prev'), next: $('t-next'), status: $('t-status'), bar: $('t-bar')
  };
  var reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reduced() { return reduceMq.matches || /[?&]motion=reduce/.test(location.search); }

  /* ── tokens: every duration and easing lives in tour.css ── */
  var T = {};
  function bezier(str) {
    var m = /cubic-bezier\(([^)]+)\)/.exec(str), p = m ? m[1].split(',').map(Number) : [0.42, 0, 0.58, 1];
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
    function ms(n, d) { var v = cs.getPropertyValue(n).trim(); if (!v) return d; var f = parseFloat(v); return /ms$/.test(v) ? f : f * 1000; }
    function num(n, d) { var f = parseFloat(cs.getPropertyValue(n)); return isNaN(f) ? d : f; }
    function str(n, d) { return cs.getPropertyValue(n).trim() || d; }
    T.move = ms('--t-dur-move', 1500); T.dissolve = ms('--t-dur-dissolve', 1100); T.detail = ms('--t-dur-detail', 480);
    T.capOut = ms('--t-dur-cap-out', 280); T.capIn = ms('--t-dur-cap-in', 760); T.cardOut = ms('--t-dur-card-out', 520);
    T.cardIn = ms('--t-dur-card-in', 900); T.hl = ms('--t-dur-hl', 520); T.dwell = ms('--t-dur-dwell', 4200);
    T.ease = str('--t-ease', 'cubic-bezier(.62,.04,.18,1)'); T.easeOut = str('--t-ease-out', 'cubic-bezier(.16,1,.3,1)');
    T.easeIn = str('--t-ease-in', 'cubic-bezier(.5,0,.84,.3)'); T.easeFade = str('--t-ease-fade', 'cubic-bezier(.4,0,.3,1)');
    T.easeFn = bezier(T.ease);
    T.settle = num('--t-settle-scale', 1.02); T.hurry = num('--t-hurry', 1.9); T.rise = num('--t-cap-rise', 10);
    T.px = { bT: num('--t-browser-top', 40), bE: num('--t-browser-edge', 1), pT: num('--t-phone-top', 30), pB: num('--t-phone-bottom', 30), pE: num('--t-phone-edge', 9) };
    T.gutterSide = num('--t-gutter-side', 36); T.sideW = num('--t-side-w', 320); T.sideGap = num('--t-side-gap', 44); T.capH = num('--t-cap-h', 132);
    T.padD = num('--t-cam-pad', 28); T.padP = num('--t-cam-pad-phone', 14); T.maxP = num('--t-cam-max-phone', 1.3333);
  }

  /* ── steps: intro, chapter cards, beats, end ── */
  var steps = [{ type: 'intro', hash: '' }];
  D.scenes.forEach(function (sc, si) {
    var ch = D.chapters[sc.ch];
    if ((si === 0 || D.scenes[si - 1].ch !== sc.ch) && ch.card !== false) steps.push({ type: 'chapter', ch: sc.ch, hash: 'ch/' + ch.id });
    sc.beats.forEach(function (b, bi) { steps.push({ type: 'beat', scene: si, beat: bi, ch: sc.ch, hash: sc.id + (bi ? '/' + (bi + 1) : '') }); });
  });
  steps.push({ type: 'end', hash: 'end' });
  function indexOfHash(h) {
    h = decodeURIComponent(String(h || '').replace(/^#\/?/, ''));
    for (var i = 0; i < steps.length; i++) if (steps[i].hash === h) return i;
    for (i = 0; i < steps.length; i++) if (steps[i].type === 'beat' && D.scenes[steps[i].scene].id === h.split('/')[0]) return i;
    return 0;
  }
  function sceneStep(si) { for (var i = 0; i < steps.length; i++) if (steps[i].type === 'beat' && steps[i].scene === si) return i; return 0; }

  /* ── layout: the screen size is chosen here so pictures land on whole device pixels ── */
  var L = { mode: 'desktop', dpr: 1, frames: {}, stamp: 0 };
  var QUANT = [1280, 1120, 960, 800, 640, 480];
  function quant(aw, ah) {
    for (var i = 0; i < QUANT.length; i++) if (QUANT[i] <= aw && QUANT[i] / 1.6 <= ah) return QUANT[i];
    return Math.max(200, Math.floor(Math.min(aw, ah * 1.6)));
  }
  function measure() {
    L.dpr = window.devicePixelRatio || 1;
    var mode = window.innerWidth < 760 ? 'phone' : 'desktop';
    if (mode !== L.mode || !L.stamp) { L.mode = mode; root.setAttribute('data-layout', mode); }
    readTokens();
    var mcs = getComputedStyle(els.main), p = T.px, sw, sh, cap = 'below', W, H;
    var padR = parseFloat(mcs.paddingRight), MW = els.main.clientWidth - 2 * padR;
    var MH = els.main.clientHeight - parseFloat(mcs.paddingTop) - parseFloat(mcs.paddingBottom);
    if (mode === 'desktop') {
      /* caption beside the screen or under it: whichever gives the larger screen */
      var MWs = els.main.clientWidth - padR - T.gutterSide;
      var a = quant(MWs - T.sideW - T.sideGap - 2 * p.bE, MH - p.bT - p.bE - 12), b = quant(MW - 2 * p.bE, MH - T.capH - p.bT - p.bE);
      if (a >= b) { cap = 'side'; sw = a; } else sw = b;
      sh = Math.round(sw / 1.6);
      W = cap === 'side' ? sw + 2 * p.bE : MW; H = cap === 'side' ? MH : MH - T.capH;
    } else {
      W = MW; H = MH - T.capH;
      sw = Math.max(200, Math.floor(W - 2 * p.bE));
      var ah = H - p.bT - p.bE;
      sh = ah >= sw * 1.25 ? Math.round(sw * 1.25) : Math.max(160, Math.min(sw, Math.floor(ah)));
    }
    root.setAttribute('data-cap', cap);
    els.main.style.setProperty('--t-stage-w', W + 'px');
    L.cap = cap;
    L.frames.browser = { sw: sw, sh: sh, dw: sw + 2 * p.bE, dh: sh + p.bT + p.bE, ox: p.bE, oy: p.bT };
    var ph = Math.max(200, Math.min(H - p.pT - p.pB - 28, 844)), pw = Math.floor(ph * 390 / 844);
    ph = pw * 844 / 390;
    L.frames.phone = { sw: pw, sh: ph, dw: pw + 2 * p.pE, dh: ph + p.pT + p.pB, ox: p.pE, oy: p.pT };
    L.W = W; L.H = H; L.stamp++;
  }
  function applyFrame(kind) {
    var f = L.frames[kind], d = els.device;
    d.setAttribute('data-frame', kind);
    d.style.width = f.dw + 'px'; d.style.height = f.dh + 'px';
    d.style.left = Math.round((L.W - f.dw) / 2) + 'px'; d.style.top = Math.round((L.H - f.dh) / 2) + 'px';
    els.screen.style.left = f.ox + 'px'; els.screen.style.top = f.oy + 'px';
    els.screen.style.width = f.sw + 'px'; els.screen.style.height = f.sh + 'px';
    els.cap.style.maxWidth = L.mode === 'phone' || L.cap === 'side' ? '' : Math.max(L.frames.browser.dw, 560) + 'px';
    L.frame = f; L.kind = kind;
  }
  function envOf(kind) {
    var f = L.frames[kind], ph = L.mode === 'phone';
    return { sw: f.sw, sh: f.sh, maxScale: ph ? T.maxP : 99, pad: ph || kind === 'phone' ? T.padP : T.padD };
  }

  /* ── camera for a step, snapped so the picture sits on whole device pixels ── */
  function beatOf(st) { return D.scenes[st.scene].beats[st.beat]; }
  function rectFor(st) {
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], shot = D.shots[b.shot], env = envOf(sc.frame);
    var box = L.mode === 'phone' && b.pbox ? b.pbox : b.box;
    var pad = L.mode === 'phone' && b.ppad != null ? b.ppad : b.pad;
    var r = camRect({ w: shot.w, h: shot.h, dpr: b.dpr || shot.dpr }, { mode: b.mode, box: box, pad: pad, y: b.y }, env);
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
  /* A camera move: zoom about one fixed point, the scale changing at an even rate, the easing baked into the samples. */
  function camFrames(shot, a, b) {
    var n = 48, out = [], same = Math.abs(a.w - b.w) < 0.01;
    for (var i = 0; i <= n; i++) {
      var e = T.easeFn(i / n), w = same ? a.w : a.w * Math.pow(b.w / a.w, e), u = same ? e : (w - a.w) / (b.w - a.w);
      out.push({ offset: i / n, easing: 'linear', transform: camCss(shot, { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, w: w }) });
    }
    return out;
  }
  function moveTime(a, b) {
    var zoom = Math.abs(Math.log(b.w / a.w)), w = Math.min(a.w, b.w);
    var pan = Math.sqrt(Math.pow(a.x + a.w / 2 - b.x - b.w / 2, 2) + Math.pow(a.y + a.h / 2 - b.y - b.h / 2, 2)) / w;
    return T.move * clamp(0.72 + 0.32 * zoom + 0.22 * pan, 0.8, 1.45);
  }

  /* ── pictures: decoded before anything shows them ── */
  var EXT = 'avif', cache = {};
  function pickW(widths, need) { for (var i = 0; i < widths.length; i++) if (widths[i] >= need * 0.985) return widths[i]; return widths[widths.length - 1]; }
  function fresh(u) {
    var img = new Image();
    img.decoding = 'async'; img.draggable = false; img.alt = ''; img.src = u;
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
  function need(st) {
    if (!st || st.type !== 'beat') return null;
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], shot = D.shots[b.shot], f = L.frames[sc.frame], r = rectFor(st);
    var det = b.det ? ((L.mode === 'phone' && b.det.p) || b.det.d || b.det.p) : null;
    var q = '.' + EXT + (D.v ? '?v=' + D.v : '');
    var out = { base: D.base + b.shot + '-' + pickW(shot.widths, f.sw * L.dpr) + q, det: null, detInfo: det, rect: r };
    if (det) out.det = D.base + det.name + '-' + pickW(det.widths, det.w * (f.sw / r.w) * L.dpr) + q;
    return out;
  }
  function prepare(st) {
    var n = need(st);
    if (!n) return Promise.resolve(null);
    return Promise.all([take(n.base), n.det ? take(n.det).catch(function () { return null; }) : null]).then(function (a) {
      return { base: a[0], det: a[1], detInfo: n.detInfo, baseUrl: n.base, detUrl: n.det, rect: n.rect };
    });
  }
  function warm(i) { var n = need(steps[i]); if (n) { preload(n.base).catch(noop); if (n.det) preload(n.det).catch(noop); } }
  function noop() {}
  function now() { var t = document.timeline && document.timeline.currentTime; return t == null ? performance.now() : +t; }
  function frames2() { return new Promise(function (res) { requestAnimationFrame(function () { requestAnimationFrame(res); }); }); }

  /* ── a group of animations that end together and can be hurried ── */
  function Timeline() { this.a = []; this.rate = 1; }
  Timeline.prototype.add = function (el, frames, o) {
    var an = el.animate(frames, { duration: Math.max(1, o.duration), delay: o.delay || 0, easing: o.easing || 'linear', fill: 'both' });
    an.playbackRate = this.rate;
    this.a.push(an);
    return an;
  };
  Timeline.prototype.speed = function (r) { this.rate = r; this.a.forEach(function (an) { if (an.playState === 'running' || an.playState === 'pending') an.updatePlaybackRate(r); }); };
  Timeline.prototype.end = function () {
    var a = this.a;
    return Promise.all(a.map(function (an) { return an.finished.catch(noop); })).then(function () { a.forEach(function (an) { an.cancel(); }); });
  };
  function fadeFrames(a, b) { return [{ opacity: a }, { opacity: b }]; }
  /* with reduced motion nothing travels or scales: these return the resting value */
  function scl(v) { return 'scale(' + (reduced() ? 1 : v) + ')'; }
  function ty(px) { return 'translate3d(0,' + (reduced() ? 0 : px) + 'px,0)'; }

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
    var sc = D.scenes[st.scene], b = sc.beats[st.beat], shot = D.shots[b.shot];
    this.world.textContent = '';
    this.shotId = b.shot; this.shot = shot; this.step = st;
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
    A.det.setAttribute('aria-hidden', 'true'); A.det.style.opacity = String(opacity); A.det.dataset.u = A.detUrl;
    this.world.appendChild(A.det); this.det = A.det;
  };
  var front, back;

  /* ── caption, address, rail, highlight ── */
  function capOf(st) {
    if (!st || st.type !== 'beat') return null;
    var sc = D.scenes[st.scene], b = sc.beats[st.beat];
    return { kicker: b.kicker || sc.kicker || D.chapters[sc.ch].title, title: b.title || sc.title, body: b.text || '' };
  }
  var capNow = { kicker: '', title: '', body: '' };
  function capParts(next) {
    var parts = [];
    if (!next || next.kicker !== capNow.kicker) parts.push(['kicker', els.kicker]);
    if (!next || next.title !== capNow.title) parts.push(['title', els.title]);
    if (!next || next.body !== capNow.body) parts.push(['body', els.body]);
    return parts;
  }
  /* out, swap the words, in: nothing overlaps because the swap waits for the out to finish */
  function captionTo(tl, next, inDelay) {
    var parts = capParts(next), outs = [];
    parts.forEach(function (p) {
      if (!capNow[p[0]]) return;
      p[1].style.opacity = '0';
      outs.push(tl.add(p[1], [{ opacity: 1, transform: ty(0) }, { opacity: 0, transform: ty(-T.rise * 0.5) }], { duration: T.capOut, easing: T.easeIn }));
    });
    var wait = Promise.all(outs.map(function (a) { return a.finished.catch(noop); }));
    var startedAt = now();
    return wait.then(function () {
      parts.forEach(function (p) { p[1].textContent = next ? next[p[0]] : ''; });
      capNow = next ? { kicker: next.kicker, title: next.title, body: next.body } : { kicker: '', title: '', body: '' };
      els.cap.setAttribute('data-empty', next ? '0' : '1');
      if (!next) return;
      var lag = Math.max(0, (inDelay || 0) - (now() - startedAt) * tl.rate);
      parts.forEach(function (p, i) {
        p[1].style.opacity = '1';
        tl.add(p[1], [{ opacity: 0, transform: ty(T.rise) }, { opacity: 1, transform: ty(0) }], { duration: T.capIn, delay: lag + i * 70, easing: T.easeOut });
      });
    });
  }
  function setChrome(st) {
    var si = st.type === 'beat' ? st.scene : -1, total = D.scenes.length;
    els.count.textContent = si >= 0 ? pad2(si + 1) + ' / ' + pad2(total) : (st.type === 'end' ? pad2(total) + ' / ' + pad2(total) : '');
    var btns = els.rail.querySelectorAll('[data-scene]');
    for (var i = 0; i < btns.length; i++) {
      var on = +btns[i].getAttribute('data-scene') === si;
      if (on) btns[i].setAttribute('aria-current', 'step'); else btns[i].removeAttribute('aria-current');
      btns[i].classList.toggle('is-done', si > +btns[i].getAttribute('data-scene') || st.type === 'end');
    }
    var chs = els.rail.querySelectorAll('[data-ch]'), chNow = st.type === 'beat' || st.type === 'chapter' ? st.ch : -1;
    for (i = 0; i < chs.length; i++) chs[i].classList.toggle('is-on', +chs[i].getAttribute('data-ch') === chNow);
    var at = steps.indexOf(st);
    els.prev.disabled = at <= 0; els.next.disabled = at >= steps.length - 1;
    if (els.bar) els.bar.style.transform = 'scaleX(' + (at / (steps.length - 1)).toFixed(4) + ')';
    root.setAttribute('data-step', st.type);
    var c = capOf(st);
    els.status.textContent = c ? 'Scene ' + (si + 1) + ' of ' + total + ', step ' + (st.beat + 1) + ' of ' + D.scenes[si].beats.length : '';
    document.title = (c ? c.title + ' · ' : '') + D.name + ' · OG OS';
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function setAddress(tl, sc) {
    var txt = sc.address || '';
    els.credit.textContent = sc.credit || ''; els.credit.hidden = !sc.credit;
    if (els.addr.textContent === txt) return Promise.resolve();
    if (!tl) { els.addr.textContent = txt; return Promise.resolve(); }
    var out = tl.add(els.addr, fadeFrames(1, 0), { duration: 220, easing: 'ease-in' });
    return out.finished.then(function () { els.addr.textContent = txt; tl.add(els.addr, fadeFrames(0, 1), { duration: 420, easing: 'ease-out' }); }, noop);
  }
  function placeHl(st) {
    var b = st && st.type === 'beat' ? beatOf(st) : null;
    if (!b || !b.hl || b.mode !== 'box' || front.step !== st) return false;
    var box = L.mode === 'phone' && b.pbox ? b.pbox : b.box, r = front.rect, s = L.frame.sw / r.w, o = 7;
    var x = (box.x - r.x) * s - o, y = (box.y - r.y) * s - o, w = box.w * s + 2 * o, h = box.h * s + 2 * o;
    if (w > L.frame.sw - 8 || h > L.frame.sh - 8) return false;   // the box fills the screen: a frame would only be noise
    if (x < 10 || y < 10 || x + w > L.frame.sw - 10 || y + h > L.frame.sh - 10) return false;   // never a frame cut by the screen edge
    els.hl.style.left = Math.round(x) + 'px'; els.hl.style.top = Math.round(y) + 'px';
    els.hl.style.width = Math.round(w) + 'px'; els.hl.style.height = Math.round(h) + 'px';
    return true;
  }
  function hlOut(tl) {
    if (els.hl.style.opacity !== '1') return;
    els.hl.style.opacity = '0';
    tl.add(els.hl, fadeFrames(1, 0), { duration: 240, easing: 'ease-in' });
  }
  function hlIn(tl, st, delay) {
    if (!placeHl(st)) return;
    els.hl.style.opacity = '1';
    tl.add(els.hl, [{ opacity: 0, transform: scl(1.035) }, { opacity: 1, transform: scl(1) }], { duration: T.hl, delay: delay, easing: T.easeOut });
  }

  /* ── cards: intro, chapter, end ── */
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function link(cls, text, href) { var a = h('a', cls, text); a.href = href; return a; }
  function fillCard(st) {
    var c = els.card, inner = h('div', 't-card__in');
    c.textContent = ''; c.setAttribute('data-kind', st.type);
    if (st.type === 'intro') {
      var I = D.intro || {};
      inner.appendChild(h('p', 't-card__kicker', I.kicker || 'OG OS'));
      inner.appendChild(h('h1', 't-card__title', I.title || D.name));
      if (I.text) inner.appendChild(h('p', 't-card__text', I.text));
      var row = h('div', 't-card__row'), go = h('button', 't-cta', I.start || 'Start the tour'), au = h('button', 't-cta t-cta--quiet', I.auto || 'Play it for me');
      go.type = au.type = 'button';
      go.addEventListener('click', function (e) { e.stopPropagation(); stopAuto(); stepBy(1); });
      au.addEventListener('click', function (e) { e.stopPropagation(); startAuto(); stepBy(1, { keepAuto: true }); });
      row.appendChild(go); row.appendChild(au); inner.appendChild(row);
      inner.appendChild(h('p', 't-card__hint', I.hint || 'Scroll, swipe, or use the arrow keys.'));
      if (I.notice) inner.appendChild(h('p', 't-card__notice', I.notice));
    } else if (st.type === 'chapter') {
      var ch = D.chapters[st.ch];
      inner.appendChild(h('p', 't-card__kicker', 'Chapter ' + (st.ch + 1) + ' of ' + D.chapters.length));
      inner.appendChild(h('h1', 't-card__title', ch.title));
      if (ch.text) inner.appendChild(h('p', 't-card__text', ch.text));
    } else {
      var E = D.end || {}, J = D.join || [], grid = h('div', 't-join');
      inner.appendChild(h('p', 't-card__kicker', E.kicker || 'End of the tour'));
      inner.appendChild(h('h1', 't-card__title', E.title || 'How do you want to join?'));
      J.forEach(function (j) {
        var card = h('div', 't-join__card');
        card.appendChild(h('h2', 't-join__title', j.title));
        card.appendChild(h('p', 't-join__text', j.text));
        var a = link('t-cta', j.button, j.href);
        if (/^https?:/.test(j.href)) a.rel = 'noopener';
        card.appendChild(a);
        card.appendChild(h('p', 't-join__small', j.small));
        grid.appendChild(card);
      });
      inner.appendChild(grid);
      var more = h('p', 't-card__more');
      (D.others || []).forEach(function (o) { more.appendChild(link('t-more', o.name, o.href)); });
      more.appendChild(link('t-more', 'Back to OG OS', D.home || '/os/index.html'));
      var again = h('button', 't-more', 'Watch again'); again.type = 'button';
      again.addEventListener('click', function (e) { e.stopPropagation(); request(0, { push: true }); });
      more.appendChild(again);
      inner.appendChild(more);
      if (E.notice) inner.appendChild(h('p', 't-card__notice', E.notice));
    }
    c.appendChild(inner);
  }
  function cardParts() { return els.card.firstElementChild ? Array.prototype.slice.call(els.card.firstElementChild.children) : []; }

  /* ── transitions ── */
  var cur = -1, target = -1, busy = false, pending = null, tlNow = null, dirty = false;

  /* the device (or the card) leaves */
  function leave(tl, st) {
    if (!st) return;
    hlOut(tl);
    if (st.type === 'beat') {
      els.device.style.opacity = '0';
      tl.add(els.device, fadeFrames(1, 0), { duration: T.cardOut, easing: T.easeFade });
      tl.add(els.device, [{ transform: scl(1) }, { transform: scl(0.985) }], { duration: T.cardOut, easing: T.easeIn });
    } else {
      els.card.style.opacity = '0';
      tl.add(els.card, [{ opacity: 1, transform: ty(0) }, { opacity: 0, transform: ty(-10) }], { duration: T.cardOut, easing: T.easeIn });
    }
  }
  /* the device (or the card) arrives */
  function arrive(tl, st, A) {
    if (st.type === 'beat') {
      var sc = D.scenes[st.scene];
      applyFrame(sc.frame);
      back.clear(); front.build(st, A);
      front.el.style.visibility = 'visible'; front.el.style.opacity = '1';
      setAddress(null, sc);
      els.card.style.visibility = 'hidden'; els.device.style.visibility = 'visible';
      els.device.style.opacity = '1';
      /* the light screen arrives on an even fade; the settle is a separate, longer ease so nothing pops */
      tl.add(els.device, fadeFrames(0, 1), { duration: T.cardIn * 0.85, easing: T.easeFade });
      tl.add(els.device, [{ transform: scl(1.014) }, { transform: scl(1) }], { duration: T.cardIn * 1.15, easing: T.easeOut });
      hlIn(tl, st, T.cardIn * 0.7);
      return captionTo(tl, capOf(st), T.cardIn * 0.25);
    }
    front.clear(); back.clear();
    els.device.style.visibility = 'hidden'; els.device.style.opacity = '0';
    fillCard(st);
    els.card.style.visibility = 'visible'; els.card.style.opacity = '1'; els.card.scrollTop = 0;
    cardParts().forEach(function (el, i) {
      tl.add(el, [{ opacity: 0, transform: ty(14) }, { opacity: 1, transform: ty(0) }], { duration: T.cardIn, delay: i * 90, easing: T.easeOut });
    });
    return captionTo(tl, null, 0);
  }
  function through(from, to, A) {
    var tl = tlNow = new Timeline();
    leave(tl, from);
    var capOut = from && from.type === 'beat' && to.type !== 'beat' ? captionTo(tl, null, 0) : null;
    return tl.end().then(function () { return capOut; }).then(function () {
      var tl2 = tlNow = new Timeline(); tl2.rate = tl.rate;
      var cap = arrive(tl2, to, A);
      return Promise.resolve(cap).then(function () { return tl2.end(); });
    });
  }
  /* scene to scene: the new picture dissolves in over the old one and settles */
  function dissolve(from, to, A) {
    var tl = tlNow = new Timeline(), sc = D.scenes[to.scene];
    hlOut(tl);
    back.build(to, A);
    back.el.style.zIndex = '3'; back.el.style.visibility = 'visible'; back.el.style.opacity = '0.001';
    var cap = captionTo(tl, capOf(to), T.dissolve * 0.3);
    return frames2().then(function () {
      back.el.style.opacity = '1';
      var s = reduced() ? 1 : T.settle;
      /* opacity crosses over evenly; the scale starts while the picture is still faint, so what is seen is a slow settle */
      tl.add(back.el, fadeFrames(0, 1), { duration: T.dissolve, easing: T.easeFade });
      if (s !== 1) tl.add(back.el, [{ transform: 'scale(' + s + ')' }, { transform: 'scale(1)' }], { duration: T.dissolve * 1.3, easing: T.easeOut });
      var addr = setAddress(tl, sc);
      var old = front; front = back; back = old;
      hlIn(tl, to, T.dissolve);
      return Promise.all([cap, addr]);
    }).then(function () { return tl.end(); }).then(function () {
      front.el.style.zIndex = '2'; back.el.style.zIndex = '1'; back.clear();
    });
  }
  /* inside a scene: the camera travels; a second picture of the same screen cross-fades in place */
  function travel(from, to, A) {
    var tl = tlNow = new Timeline(), s = front, b = beatOf(to), shot = D.shots[b.shot];
    var ra = s.rect, rb = A.rect, dur = moveTime(ra, rb), moves = Math.abs(ra.x - rb.x) + Math.abs(ra.y - rb.y) + Math.abs(ra.w - rb.w) > 0.01;
    hlOut(tl);
    var oldDet = s.det, oldBase = s.base, swap = b.shot !== s.shotId;
    if (!moves) dur = swap ? T.dissolve : T.detail;
    if (swap) {
      place(A.base, 0, 0, shot.w, shot.h, 't-pic'); A.base.alt = b.alt || D.scenes[to.scene].alt || ''; A.base.dataset.u = A.baseUrl;
      A.base.style.opacity = '0.001'; s.world.appendChild(A.base);
      s.world.style.height = shot.h + 'px';
    }
    var keepDet = oldDet && A.det && oldDet.dataset.u === A.detUrl && !swap;
    if (A.det && !keepDet) { s.addDet(A, 0.001); } else if (keepDet) { A.det = null; s.det = oldDet; } else s.det = null;
    s.step = to; s.shotId = b.shot; s.shot = shot; s.rect = rb;
    var cap = captionTo(tl, capOf(to), Math.max(0, dur - T.capIn) * 0.55);
    return frames2().then(function () {
      if (moves) { s.world.style.transform = camCss(shot, rb); tl.add(s.world, camFrames(shot, ra, rb), { duration: dur }); }
      if (swap) {
        A.base.style.opacity = '1';
        tl.add(A.base, fadeFrames(0, 1), { duration: T.dissolve, delay: Math.max(0, (dur - T.dissolve) / 2), easing: T.ease });
        s.base = A.base;
      }
      if (oldDet && !keepDet) { oldDet.style.opacity = '0'; tl.add(oldDet, fadeFrames(1, 0), { duration: Math.min(T.detail, dur * 0.4), easing: 'ease-in' }); }
      if (A.det) { A.det.style.opacity = '1'; var dd = Math.min(T.detail * 1.3, dur * 0.5); tl.add(A.det, fadeFrames(0, 1), { duration: dd, delay: Math.max(0, dur - dd), easing: 'ease-in-out' }); }
      hlIn(tl, to, dur * 0.92);
      return cap;
    }).then(function () { return tl.end(); }).then(function () {
      if (oldDet && !keepDet && oldDet.parentNode) oldDet.parentNode.removeChild(oldDet);
      if (swap && oldBase && oldBase.parentNode) oldBase.parentNode.removeChild(oldBase);
    });
  }

  function run(idx, o) {
    var from = cur >= 0 ? steps[cur] : null, to = steps[idx];
    busy = true; target = idx; els.app.setAttribute('aria-busy', 'true');
    setChrome(to);
    if (!o.fromHistory) {
      var url = to.hash ? '#' + to.hash : location.pathname + location.search;
      try { if (o.push) history.pushState(null, '', url); else history.replaceState(null, '', url); } catch (e) {}
    }
    var slow = setTimeout(function () { root.setAttribute('data-loading', '1'); }, 350);
    prepare(to).then(function (A) {
      clearTimeout(slow); root.removeAttribute('data-loading');
      var sameFrame = from && from.type === 'beat' && to.type === 'beat' && D.scenes[from.scene].frame === D.scenes[to.scene].frame;
      if (sameFrame && from.scene === to.scene && !reduced() && front.step === from) return travel(from, to, A);
      if (sameFrame) return dissolve(from, to, A);
      return through(from, to, A);
    }).catch(function (e) {
      clearTimeout(slow); root.removeAttribute('data-loading');
      if (window.console) console.error('[tour]', e);
    }).then(function () {
      cur = idx; busy = false; tlNow = null; els.app.setAttribute('aria-busy', 'false');
      if (pending && pending.idx !== cur) { var p = pending; pending = null; return run(p.idx, p.o); }
      pending = null;
      idle();
    });
  }
  function request(idx, o) {
    idx = clamp(idx, 0, steps.length - 1); o = o || {};
    if (!o.keepAuto) stopAuto();
    if (busy) {
      if (idx === target) { pending = null; return; }
      pending = { idx: idx, o: o };
      if (tlNow) tlNow.speed(T.hurry);      // the rule: finish the current move a little faster, then go straight to the newest target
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
    [cur - 2, cur - 1, cur, cur + 1, cur + 2, i].forEach(function (j) { var n = need(steps[j]); if (n) { keep[n.base] = 1; if (n.det) keep[n.det] = 1; } });
    for (var u in cache) if (cache.hasOwnProperty(u) && !keep[u]) delete cache[u];
    if (auto.on) queueAuto();
  }

  /* ── resize: the layout follows at once; a running move finishes in layout units and is then corrected ── */
  var upTimer = 0;
  function relayout() {
    measure();
    var st = steps[busy ? target : cur];
    if (!st) return;
    if (st.type === 'beat') {
      var sc = D.scenes[st.scene];
      applyFrame(sc.frame);
      [front, back].forEach(function (s) { if (s.shot) s.fitTo(sc.frame); });
      if (busy) { dirty = true; return; }
      if (front.step === st) {
        front.rect = rectFor(st);
        front.world.style.transform = camCss(front.shot, front.rect);
        if (els.hl.style.opacity === '1' && !placeHl(st)) els.hl.style.opacity = '0';
      }
      clearTimeout(upTimer); upTimer = setTimeout(upgrade, 260);
    } else applyFrame(L.kind || 'browser');
  }
  /* the window changed size during a move: glide the short distance to the new layout's camera instead of snapping */
  function resettle() {
    var st = steps[cur], s = front, old = s.rect;
    relayout();
    if (!st || st.type !== 'beat' || !old || !s.rect || s.step !== st) return;
    if (Math.abs(old.x - s.rect.x) + Math.abs(old.y - s.rect.y) + Math.abs(old.w - s.rect.w) < 0.05) return;
    var an = s.world.animate(camFrames(s.shot, old, s.rect), { duration: 420, fill: 'both' });
    an.finished.then(function () { an.cancel(); }, noop);
  }
  /* after a resize: bring in a larger (or the phone's) picture if the new stage needs one */
  function upgrade() {
    if (busy) return;
    var st = steps[cur], n = need(st);
    if (!n || front.step !== st) return;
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
  /* wheel and trackpad: one gesture is one step. A gesture ends after a quiet gap; a new push inside an inertia tail
     is recognised because the deltas grow again after they had been falling. */
  var wh = { t: 0, locked: false, lockT: 0, peak: 0, low: 0 };
  function onWheel(e) {
    if (e.ctrlKey) return;                                    // pinch zoom / browser zoom: leave it alone
    var dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 600 : 1);
    if (Math.abs(e.deltaX) > Math.abs(dy)) { e.preventDefault(); return; }
    var now = e.timeStamp, a = Math.abs(dy), gap = now - wh.t;
    wh.t = now;
    if (canScroll(e.target, dy)) { wh.locked = true; wh.lockT = now; wh.peak = wh.low = a; return; }   // the end card scrolls by itself
    e.preventDefault();
    if (gap > 170) wh.locked = false;                         // quiet gap: the last gesture is over
    if (!wh.locked) {
      if (a < 2) return;
      wh.locked = true; wh.lockT = now; wh.peak = wh.low = a;
      stepBy(dy > 0 ? 1 : -1);
      return;
    }
    /* inside a gesture. A new push shows as deltas that climb again after they had clearly fallen from their peak. */
    if (now - wh.lockT > 300 && wh.low <= wh.peak * 0.45 && a >= wh.low * 2.2 + 5) {
      wh.lockT = now; wh.peak = wh.low = a;
      stepBy(dy > 0 ? 1 : -1);
      return;
    }
    if (a > wh.peak) wh.peak = wh.low = a; else if (a < wh.low) wh.low = a;
  }
  function onKey(e) {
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
    for (var el = e.target; el && el !== els.main; el = el.parentNode) if (el.tagName === 'A' || el.tagName === 'BUTTON') return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel) return;
    if (steps[busy ? target : cur].type === 'end') return;
    stepBy(1);
  }

  /* ── rail ── */
  function buildRail() {
    var frag = document.createDocumentFragment();
    D.chapters.forEach(function (ch, ci) {
      var g = h('div', 't-rail__ch'); g.setAttribute('data-ch', ci); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Chapter ' + (ci + 1) + ': ' + ch.title);
      var list = h('ol', 't-rail__list');
      D.scenes.forEach(function (sc, si) {
        if (sc.ch !== ci) return;
        var li = h('li'), b = h('button', 't-rail__dot');
        b.type = 'button'; b.setAttribute('data-scene', si); b.setAttribute('aria-label', 'Scene ' + (si + 1) + ': ' + sc.title);
        var tip = h('span', 't-rail__tip');
        tip.appendChild(h('span', 't-rail__tipch', ch.title)); tip.appendChild(h('span', 't-rail__tipname', sc.title));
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
  function boot() {
    readTokens();
    front = new Slot($('t-slot-a')); back = new Slot($('t-slot-b'));
    buildRail(); measure(); applyFrame('browser');
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    els.main.addEventListener('click', onClick);
    els.app.addEventListener('touchstart', onTouchStart, { passive: true });
    els.app.addEventListener('touchmove', onTouchMove, { passive: false });
    els.app.addEventListener('touchend', onTouchEnd); els.app.addEventListener('touchcancel', onTouchEnd);
    els.prev.addEventListener('click', function (e) { e.stopPropagation(); stepBy(-1); });
    els.next.addEventListener('click', function (e) { e.stopPropagation(); stepBy(1); });
    els.auto.addEventListener('click', function (e) { e.stopPropagation(); if (auto.on) stopAuto(); else { startAuto(); if (cur === 0) stepBy(1, { keepAuto: true }); } });
    window.addEventListener('popstate', function () { request(indexOfHash(location.hash), { fromHistory: true }); });
    window.addEventListener('hashchange', function () { var i = indexOfHash(location.hash); if (i !== (busy ? target : cur)) request(i, { fromHistory: true }); });
    var rz = 0;
    window.addEventListener('resize', function () { if (!rz) rz = requestAnimationFrame(function () { rz = 0; relayout(); }); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && auto.on && !busy) queueAuto(); });
    var ready = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 1200); })]) : Promise.resolve();
    Promise.all([supportsAvif(), ready]).then(function (v) {
      if (!v[0] || /[?&]fmt=webp/.test(location.search)) EXT = 'webp';
      root.setAttribute('data-ready', '1');
      run(indexOfHash(location.hash), { fromHistory: true });
    });
    window.OGTour = { go: request, step: stepBy, steps: steps, state: function () { return { cur: cur, target: target, busy: busy, pending: pending && pending.idx, layout: L, ext: EXT, rect: front && front.rect }; }, Cam: Cam };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
