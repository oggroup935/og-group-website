/* OG OS site · main page and sales rep page · motion and small behaviours. No library.
   Motion is time based only: transform + opacity, one easing family, prepared before it starts.
   Test switches in the address: ?entry=full|short|none · ?hold=1 (entry animations are created paused) · ?manual=1 (blocks do not
   arrive by themselves) · ?photos=ai|temp (which tag text the photos show) */
(() => {
  const d = document, root = d.documentElement;
  const $ = (s, c = d) => c.querySelector(s), $$ = (s, c = d) => [...c.querySelectorAll(s)];
  const qs = new URLSearchParams(location.search);
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PHONE = matchMedia('(max-width: 640px)');
  const EASE = { out: 'cubic-bezier(.16,1,.3,1)', io: 'cubic-bezier(.65,0,.35,1)', ios: 'cubic-bezier(.76,0,.24,1)', in: 'cubic-bezier(.5,0,.75,0)' };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shown = el => el.getClientRects().length > 0;
  if (qs.get('photos')) root.dataset.photos = qs.get('photos');

  /* ---------------- preparation rule: nothing moves before its fonts and pictures are decoded (2.5 s cap) ---------------- */
  const decode = img => (img.decode ? img.decode().catch(() => {}) : Promise.resolve());
  /* resolves true when every picture is ready, false when the cap came first */
  const ready = (imgs, cap = 2500) => Promise.race([Promise.all(imgs.filter(Boolean).filter(shown).map(decode)).then(() => true), wait(cap).then(() => false)]);
  const fontsLoaded = () => {
    if (!d.fonts || !d.fonts.load) return Promise.resolve();
    const want = ['400 60px Fraunces', '600 20px Fraunces', '400 16px Archivo', '600 16px Archivo', '600 12px "JetBrains Mono"', '600 12px Sora'];
    return Promise.race([Promise.all(want.map(f => d.fonts.load(f).catch(() => {}))), wait(2500)]);
  };

  /* ---------------- tour numbers and deep links, from the one data block in the page (#tour-data) ---------------- */
  function tourData() {
    const el = $('#tour-data'); if (!el) return;
    let data; try { data = JSON.parse(el.textContent); } catch (e) { return; }
    $$('[data-tour-meta]').forEach(m => {
      const t = data[m.dataset.tourMeta];
      if (t && t.screens > 0 && t.minutes > 0) m.textContent = `${t.screens} screens · about ${t.minutes} ${t.minutes === 1 ? 'minute' : 'minutes'}`;
    });
    $$('a[data-scene]').forEach(a => {
      const [tour, key] = a.dataset.scene.split(':'), id = data[tour] && data[tour].scenes && data[tour].scenes[key];
      if (id) a.hash = id;
    });
  }

  /* ---------------- chapter cameras: boxes in CSS px of the picture (data-cam) -> transforms ----------------
     lw = how many picture px span the frame at scale 1. A box [x, y, w] is shown at scale lw / w.
     The frame is 16:10, so y moves by 160% of the frame height per frame width (a phone frame with its own shape: p.ar = [w, h]). */
  function setCams() {
    $$('.cam[data-cam]').forEach(cam => {
      let c; try { c = JSON.parse(cam.dataset.cam); } catch (e) { return; }
      /* c.p: phones have a base picture of their own (a phone-wide capture, chosen by the <picture>'s media source) with its
         own framings. It is already the size of the frame, so no close-up picture is laid over it. */
      const own = PHONE.matches && c.p ? c.p : null;
      const phone = !own && PHONE.matches && c.phone, lw = own ? own.lw : c.lw, from = own ? own.from : c.from, to = own ? own.to : phone ? c.phone : c.to;
      const K = own && own.ar ? own.ar[0] / own.ar[1] * 100 : 160;
      const tf = b => `translate(${(-b[0] / b[2] * 100).toFixed(4)}%,${(-b[1] / b[2] * K).toFixed(4)}%) scale(${(lw / b[2]).toFixed(5)})`;
      cam.classList.add('is-still');                       // a new layout never starts a slow drift
      if (from) cam.style.setProperty('--cam-from', tf(from));
      if (to) cam.style.setProperty('--cam', tf(to));
      $$('.detail', cam).forEach(img => {
        const b = img.dataset.box.split(',').map(Number), mine = !own && ((img.dataset.for === 'phone') === !!phone || !c.phone);
        img.classList.toggle('is-off', !mine);
        img.style.setProperty('--dx', (b[0] / lw * 100) + '%');
        img.style.setProperty('--dy', (b[1] / lw * 160) + '%');
        img.style.setProperty('--dw', (b[2] / lw * 100) + '%');
      });
      requestAnimationFrame(() => requestAnimationFrame(() => cam.classList.remove('is-still')));
    });
  }

  /* ---------------- the entry (main page only) ---------------- */
  function runEntry() {
    const entry = $('.entry');
    if (!entry) { root.classList.add('entry-go', 'entry-done'); return; }
    let seen = false; try { seen = !!sessionStorage.getItem('ogos-entry'); } catch (e) {}
    const deep = location.hash && location.hash !== '#top';      // arriving at a section: no entry in the way
    const mode = RM || deep ? 'none' : (qs.get('entry') || (seen ? 'short' : 'full'));
    if (mode === 'none') { root.classList.add('entry-go', 'entry-done'); entry.remove(); window.__entry = { anims: [], ready: true, mode }; return; }
    const heroImg = $('.hero-photo img'), navMark = $('.nav .brand-mark'), navMarkImg = $('.nav .brand-mark img');
    const full = mode === 'full';
    if (!full) entry.remove();
    let live = true, anims = [];
    const SCROLL_KEYS = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'End', 'Home'];
    /* any input plays the rest at 4x. It never cuts to the end, and the page cannot scroll under closed doors. */
    const speedUp = e => {
      if (!live) return;
      if (e.type === 'keydown' && ![...SCROLL_KEYS, 'Enter', 'Escape', 'Tab'].includes(e.key)) return;
      if ((e.type === 'wheel' || e.type === 'touchmove' || (e.type === 'keydown' && SCROLL_KEYS.includes(e.key))) && e.cancelable) e.preventDefault();
      anims.forEach(a => { if (a.playState === 'running') a.updatePlaybackRate(4); });
    };
    const EV = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
    if (full) EV.forEach(t => addEventListener(t, speedUp, { passive: false }));

    Promise.all([fontsLoaded(), ready([heroImg, $('.entry-mark img'), navMarkImg, $('.window .frame-view img')])]).then(() => {
      const A = (el, kf, opt) => { if (!el) return null; const a = el.animate(kf, Object.assign({ fill: 'both', easing: EASE.out }, opt)); anims.push(a); return a; };
      const rise = px => [{ opacity: 0, transform: `translateY(${px}px)` }, { opacity: 1, transform: 'translateY(0px)' }];
      const fade = [{ opacity: 0 }, { opacity: 1 }];
      /* one clock for both entries. Full: headline readable by about 2.8 s, all settled at 4.15 s. Short (same session): done at 1.7 s. */
      const K = full
        ? { T0: 1150, T: 2100, rule: [-50, 800], label: [50, 600], line: [100, 110, 900], lead: [450, 800], btn: [550, 90, 800], nav: [350, 60, 600], win: [600, 1300], note: [1650, 400], tag: [1650, 320] }
        : { T0: 0, T: 120, rule: [-20, 700], label: [30, 500], line: [80, 90, 800], lead: [330, 700], btn: [400, 80, 700], nav: [30, 50, 500], win: [380, 1000], note: [1180, 400], tag: [1180, 320] };
      const T0 = K.T0, T = K.T;

      if (full) {
        const mark = $('.entry-mark'), markIn = $('.entry-mark-in'), sheen = $('.entry-mark .sheen i'), title = $('.entry-title');
        const from = mark.getBoundingClientRect(), to = navMark.getBoundingClientRect();
        const s = to.width / from.width, dx = to.left - from.left, dy = to.top - from.top;
        // beat 1: the mark alone on the night, light crosses the gold once
        A(markIn, [{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'scale(1)' }], { delay: 80, duration: 700 });
        A(sheen, [{ transform: 'translateX(-120%) skewX(-18deg)' }, { transform: 'translateX(340%) skewX(-18deg)' }], { delay: 350, duration: 900, easing: EASE.io });
        // beat 2: a seam of light shows that the night is a pair of doors
        $$('.door-edge').forEach(e => A(e, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { delay: 400, duration: 700 }));
        $$('.door-glow').forEach(e => A(e, [{ opacity: 0 }, { opacity: .5, offset: .3 }, { opacity: 1, offset: .6 }, { opacity: 0 }], { delay: 400, duration: 2150, easing: 'linear' }));
        A(title, [{ opacity: 0, transform: 'translateY(10px)', easing: EASE.out }, { opacity: 1, transform: 'translateY(0px)', offset: .46 }, { opacity: 1, transform: 'translateY(0px)', offset: .7, easing: EASE.in }, { opacity: 0, transform: 'translateY(0px)' }], { delay: 550, duration: 850, easing: 'linear' });
        // beat 3: the doors open, the mark walks to its seat in the header
        A($('.door--l'), [{ transform: 'translateX(0%)' }, { transform: 'translateX(-100.5%)' }], { delay: T0, duration: 1400, easing: EASE.ios });
        A($('.door--r'), [{ transform: 'translateX(0%)' }, { transform: 'translateX(100.5%)' }], { delay: T0, duration: 1400, easing: EASE.ios });
        A(mark, [{ transform: 'translate(0px,0px) scale(1)' }, { transform: `translate(${dx}px,${dy}px) scale(${s})` }], { delay: T0 + 80, duration: 1100, easing: EASE.io });
        // seat: the header's own mark appears underneath, then the travelling one fades off it (same pixels: no dip, no jump)
        A(navMarkImg, fade, { delay: T0 + 1180, duration: 1, easing: 'linear' });
        A(mark, [{ opacity: 1 }, { opacity: 0 }], { delay: T0 + 1210, duration: 200, easing: 'linear' });
        A(heroImg, [{ transform: 'scale(1.10)' }, { transform: 'scale(1)' }], { delay: T0, duration: 2200 });
      } else {
        A($('.hero-photo'), fade, { delay: 0, duration: 500, easing: 'linear' });
        A(heroImg, [{ transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { delay: 0, duration: 1600 });
        A(navMarkImg, fade, { delay: 100, duration: 500 });
      }
      // beat 4: the hero arrives in the fixed order: line, label, headline lines, text, buttons, header, the lit window
      A($('.hero .rule'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { delay: T + K.rule[0], duration: K.rule[1] });
      A($('.hero .label'), rise(12), { delay: T + K.label[0], duration: K.label[1] });
      $$('.hero .line>span').forEach((el, i) => A(el, [{ transform: 'translateY(108%)' }, { transform: 'translateY(0%)' }], { delay: T + K.line[0] + i * K.line[1], duration: K.line[2] }));
      A($('.hero .lead'), rise(24), { delay: T + K.lead[0], duration: K.lead[1] });
      $$('.hero .cta .btn').forEach((el, i) => A(el, rise(24), { delay: T + K.btn[0] + i * K.btn[1], duration: K.btn[2] }));
      $$('.nav .e-nav').forEach((el, i) => A(el, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'translateY(0px)' }], { delay: T + K.nav[0] + i * K.nav[1], duration: K.nav[2] }));
      A($('.window .frame'), [{ opacity: 0, transform: `translateY(${PHONE.matches ? 40 : 64}px)` }, { opacity: 1, transform: 'translateY(0px)' }], { delay: T + K.win[0], duration: K.win[1] });
      A($('.window .settle'), [{ transform: 'scale(1.02)' }, { transform: 'scale(1)' }], { delay: T + K.win[0], duration: K.win[1] });
      A($('.window .note'), fade, { delay: T + K.note[0], duration: K.note[1] });
      A($('.hero .tag'), fade, { delay: T + K.tag[0], duration: K.tag[1], easing: 'linear' });

      root.classList.add('entry-go');
      if (qs.get('hold') === '1') anims.forEach(a => a.pause());
      window.__entry = { anims, ready: true, mode };
      Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
        live = false;
        root.classList.add('entry-done');
        if (entry.isConnected) entry.remove();
        anims.forEach(a => a.cancel());           // base styles are the final state: nothing jumps, no layer is kept
        try { sessionStorage.setItem('ogos-entry', '1'); } catch (e) {}
        EV.forEach(t => removeEventListener(t, speedUp));
      });
    });
  }

  /* ---------------- blocks arrive once, when their top has come 16% into the view ---------------- */
  function watchReveals() {
    const blocks = $$('.rv');
    const prep = new WeakMap();
    /* pictures behind a wipe are clipped away until they arrive, so the browser's own lazy loading never sees them: start them here */
    const prepare = b => { if (!prep.has(b)) { const imgs = $$('img', b).filter(shown); imgs.forEach(i => { i.loading = 'eager'; }); prep.set(b, Promise.all(imgs.map(decode))); } return prep.get(b); };
    const arrive = b => {
      Promise.race([prepare(b).then(() => true), wait(2500).then(() => false)]).then(ok => {
        if (!ok) b.classList.add('plain');
        b.classList.add('in');
        b.dispatchEvent(new CustomEvent('arrive'));
        setTimeout(() => b.classList.add('done'), 4200);
      });
    };
    if (!('IntersectionObserver' in window)) { blocks.forEach(arrive); return; }
    const near = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { near.unobserve(en.target); prepare(en.target); } }), { rootMargin: '0px 0px 1200px 0px' });
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); arrive(en.target); } }), { rootMargin: '0px 0px -16% 0px', threshold: 0 });
    blocks.forEach(b => { near.observe(b); io.observe(b); });
  }

  /* ---------------- the Field Map chapter: four pictures of one map view. They play once on arrival, then the toggles take over ---------------- */
  function fieldMap() {
    $$('[data-layers]').forEach(block => {
      /* data-stack: each picture keeps the layers before it and adds its own, so every layer up to the one shown is lit */
      const layers = $$('.layer', block), tgs = $$('.tg', block), MS = +block.dataset.layers || 2200, STACK = block.hasAttribute('data-stack');
      if (layers.length < 2) return;
      let cur = 0, z = 1, timer = 0, auto = false;
      block.style.setProperty('--layer-ms', MS + 'ms');
      const stop = () => { auto = false; clearTimeout(timer); tgs.forEach(t => t.classList.remove('is-auto')); };
      const show = i => {
        if (i === cur) return;
        const next = layers[i], prev = layers[cur];
        next.style.zIndex = ++z; next.classList.add('on'); next.removeAttribute('aria-hidden');
        prev.setAttribute('aria-hidden', 'true');
        setTimeout(() => { if (layers[cur] !== prev) prev.classList.remove('on'); }, 360);   // the old picture leaves only when the new one covers it
        cur = i;
        tgs.forEach((t, k) => t.setAttribute('aria-pressed', (STACK ? k <= i : k === i) ? 'true' : 'false'));
      };
      const play = () => {
        auto = true; let i = 0;
        const step = () => {
          if (!auto) return;
          tgs.forEach((t, k) => t.classList.toggle('is-auto', k === i));
          timer = setTimeout(() => { if (!auto) return; if (i < layers.length - 1) { show(++i); step(); } else stop(); }, MS);
        };
        step();
      };
      tgs.forEach((t, k) => t.addEventListener('click', () => { stop(); show(k); }));
      block.addEventListener('arrive', () => { if (!RM && !block.classList.contains('plain')) timer = setTimeout(play, 1100); }, { once: true });
    });
  }

  /* header gets its solid back once the hero has moved */
  function watchNav() {
    const nav = $('.nav'); if (!nav) return; let tick = false;
    const set = () => { nav.classList.toggle('is-solid', scrollY > 24); tick = false; };
    addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(set); } }, { passive: true });
    set();
  }

  /* ---------------- page to page: the screen the visitor clicked grows into the tour's frame (view-transition-name og-stage) ----------------
     Only the name is set here. The move itself is the browser's cross-document view transition; without it this is a plain link. */
  function tourLinks() {
    d.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href*="/os/tour_"]'); if (!a) return;
      $$('[style*="view-transition-name"]').forEach(el => { el.style.viewTransitionName = ''; });
      const old = d.getElementById('vt-stage'); if (old) old.remove();           // a name left by the return script: two elements may never share it
      const host = a.closest('.tour, .feat, .work'), src = host && $('.tour-shot, .frame', host);
      let id = '';
      if (src && src.id) { const r = src.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) { src.style.viewTransitionName = 'og-stage'; id = src.id; } }
      try { id ? sessionStorage.setItem('ogos-stage', id) : sessionStorage.removeItem('ogos-stage'); } catch (err) {}
    });
  }

  /* ---------------- the sales rep form: no server. It writes an email in the visitor's own email app. ---------------- */
  function repForm() {
    const form = $('#rep-form'); if (!form) return;
    const TO = form.dataset.to, status = $('#rep-status'), copy = $('#rep-copy');
    const v = n => (form.elements[n] && form.elements[n].value || '').trim();
    const compose = () => {
      const lic = v('license') === 'yes' ? `Yes${v('license_state') ? ' (' + v('license_state') + ')' : ''}` : v('license') === 'no' ? 'No' : '';
      const rows = [['Full name', v('name')], ['Email', v('email')], ['Phone', v('phone')], ['City, state and country', v('place')], ['Time zone', v('zone')],
        ['Hours free per week', v('hours')], ['Experience with phone sales', v('experience')], ['Real estate license', lic], ['How I heard about OG Group', v('heard')], ['Message', v('message')]];
      const lines = ['Interest in working with OG Group as an independent sales rep', ''];
      rows.forEach(([k, val]) => { if (val) lines.push(`${k}: ${val}`); });
      lines.push('', 'I am 18 or older: Yes', 'I agree that OG Group Holdings LLC may use these details to review my application and contact me about it by email or phone: Yes',
        `You may also text me about my application: ${form.elements.texts.checked ? 'Yes' : 'No'}`);
      return { subject: `Sales rep interest: ${v('name')}`, body: lines.join('\n') };
    };
    const say = msg => { status.textContent = msg; status.hidden = false; };
    form.addEventListener('submit', e => {
      e.preventDefault();
      const m = compose();
      /* a mailto: address is handed to the visitor's own email app. Nothing here is sent to a server. */
      location.href = `mailto:${TO}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
      say(`Your email app should now show an email with your answers. If no email app opened, use "Copy my answers" and send them to ${TO}.`);
    });
    if (copy) copy.addEventListener('click', () => {
      if (!form.reportValidity()) return;
      const m = compose(), text = `To: ${TO}\nSubject: ${m.subject}\n\n${m.body}`;
      const done = () => say(`Copied. Paste your answers into an email to ${TO}.`);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => say(`Copying did not work on this device. Please write to ${TO}.`));
      else say(`Copying is not available on this device. Please write to ${TO}.`);
    });
  }

  /* ---------------- the invitation form of the investor page: the same idea, its own questions ---------------- */
  function inviteForm() {
    const form = $('#invite-form'); if (!form) return;
    const TO = form.dataset.to, status = $('#invite-status'), copy = $('#invite-copy');
    const v = n => (form.elements[n] && form.elements[n].value || '').trim();
    const compose = () => {
      const rows = [['Full name', v('name')], ['Email', v('email')], ['Phone', v('phone')], ['Company', v('company')], ['Where I buy', v('areas')],
        ['Kind of houses', v('kind')], ['Price range', v('price')], ['How I heard about OG Group', v('heard')], ['Message', v('message')]];
      const lines = ['Request for an invitation to the OG investor network', ''];
      rows.forEach(([k, val]) => { if (val) lines.push(`${k}: ${val}`); });
      lines.push('', 'I am 18 or older: Yes', 'I agree that OG Group Holdings LLC may use these details to review my request and contact me about it by email or phone: Yes',
        `You may also text me about my request: ${form.elements.texts.checked ? 'Yes' : 'No'}`);
      return { subject: `Invitation request: ${v('name')}`, body: lines.join('\n') };
    };
    const say = msg => { status.textContent = msg; status.hidden = false; };
    form.addEventListener('submit', e => {
      e.preventDefault();
      const m = compose();
      /* a mailto: address is handed to the visitor's own email app. Nothing here is sent to a server. */
      location.href = `mailto:${TO}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
      say(`Your email app should now show an email with your answers. If no email app opened, use "Copy my answers" and send them to ${TO}.`);
    });
    if (copy) copy.addEventListener('click', () => {
      if (!form.reportValidity()) return;
      const m = compose(), text = `To: ${TO}\nSubject: ${m.subject}\n\n${m.body}`;
      const done = () => say(`Copied. Paste your answers into an email to ${TO}.`);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => say(`Copying did not work on this device. Please write to ${TO}.`));
      else say(`Copying is not available on this device. Please write to ${TO}.`);
    });
  }

  /* ---------------- a screen picture, enlarged ----------------
     A frame with data-zoom opens its capture, whole and large, in a dialog. The picture grows out of the frame and goes back into it.
     There it is dragged, pinched, wheeled, stepped with two buttons, and closed (button, Escape, a tap beside it, Back).
     The large files (slots z-*) are loaded only here.
     The picture's box always has the size it is shown at; a transform moves it only while a finger or an animation is at work,
     so at rest every pixel is drawn sharp.
     data-zoom: src (first file), w x h (the capture, CSS px), ws (file widths), in / inp (the part of it that the frame's own picture
     shows: [x, y, width]; inp on phones), p (phones show a capture of their own in that frame: it replaces all of these there),
     rd (width to open at on a narrow screen, as a share of w), layers (one family per layer of the frame), addr, tag, credit. */
  function zoomViewer() {
    const hosts = $$('[data-zoom]');
    if (!hosts.length || !window.HTMLDialogElement || !d.body.animate) return;
    root.classList.add('can-zoom');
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
      dlg = d.createElement('dialog'); dlg.className = 'zv'; dlg.tabIndex = -1; dlg.setAttribute('aria-label', 'Screen picture, enlarged');
      dlg.innerHTML = `<div class="zv-back"></div><div class="zv-stage"><div class="zv-pic"></div></div>
<div class="zv-top"><span class="frame-addr"><span></span></span><span class="tag"></span><button class="zv-btn zv-x" type="button" aria-label="Close">${svg('M2.5 2.5l9 9M11.5 2.5l-9 9')}</button></div>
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
        const whole = w <= fitW + 1; stops();
        w = whole ? fitW : Math.min(maxW, Math.max(fitW, w)); h = w * H0 / W0; [x, y] = clamp(x, y, w, h); commit();
      });
    }

    /* the part of the dialog the picture may use: between the two bars */
    const safe = () => { const t = top.offsetHeight, b = bot.offsetHeight; return { l: 0, t, w: dlg.clientWidth, h: Math.max(120, dlg.clientHeight - t - b) }; };
    function stops() {
      const s = safe(), z = S.z, wsTop = S.avif ? z.ws[z.ws.length - 1] : z.ws[0];
      maxW = Math.min(1.5 * W0, wsTop / dpr());
      const fitH = (s.h - 2 * M) * W0 / H0;
      fitW = Math.min(s.w - 2 * M, fitH, maxW);
      /* the size it opens at. A desktop screen opens at its real size where the window is wide enough for that (a tall one is then
         moved up and down); on a narrow screen it opens at a size where the app's text reads, and is dragged. A phone capture opens
         at the width of the screen. When the whole picture fits at nearly that size, it opens whole. */
      const wide = s.w - 2 * M, tgt = z.rd ? Math.min(z.rd * W0, wide) : wide >= .75 * W0 ? Math.min(W0, wide) : .8 * W0;
      readW = fitW >= .9 * tgt ? fitW : Math.max(fitW, Math.min(maxW, tgt));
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

    /* the file for the size shown. It is decoded first and then laid over what is there, so nothing blinks. */
    function need() {
      if (!S || S.fail > 2) return;
      const ws = S.z.ws, wd = S.avif && ws[1] && w * dpr() > ws[0] * 1.25 ? ws[1] : ws[0];
      if (wd <= hiW || S.loading === wd) return;
      S.loading = wd;
      const im = new Image(), mine = S; im.className = 'zv-hi'; im.alt = ''; im.decoding = 'async';
      const put = () => {
        if (S !== mine || im.isConnected) return;
        const old = $$('.zv-hi', pic); pic.appendChild(im); hiW = wd; S.loading = 0;
        requestAnimationFrame(() => requestAnimationFrame(() => { im.classList.add('is-in'); setTimeout(() => old.forEach(o => o.remove()), 400); }));
        need();
      };
      const fail = () => { if (S === mine) { S.loading = 0; S.fail++; } };
      im.src = S.url(S.slot, wd, S.avif ? 'avif' : 'webp');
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

    /* ---- where the frame's own picture stands on the screen, and with it where the large one would stand to cover it ---- */
    function seat(host, z) {
      const view = $('.frame-view', host), layers = $$('.layer', host);
      const li = Math.max(0, layers.findIndex(l => l.classList.contains('on') && !l.hasAttribute('aria-hidden')));
      const img = layers.length ? $('img', layers[li]) : $('img.base', host) || $('img', view);
      const R = view.getBoundingClientRect(), I = img.getBoundingClientRect();
      const inn = (PHONE.matches && z.inp) || z.in || [0, 0, z.w];
      const k0 = I.width / inn[2];
      return { view, img, li, R, inn, k0, scope: layers.length ? layers[li] : view, X: I.left - inn[0] * k0, Y: I.top - inn[1] * k0,
        seen: I.width > 0 && R.bottom > 8 && R.top < innerHeight - 8,
        round: host.getBoundingClientRect().bottom - R.bottom < 1.5 ? parseFloat(getComputedStyle(host).borderBottomLeftRadius) || 0 : 0 };
    }
    /* the transform and the cut that lay the large picture exactly over the frame's own, inside the frame's window */
    function over(st) {
      const s0 = W0 * st.k0 / w, c = v => Math.max(0, v / s0).toFixed(2) + 'px', r = (st.round / s0).toFixed(2) + 'px';
      return { transform: tf(st.X, st.Y, s0),
        clipPath: `inset(${c(st.R.top - st.Y)} ${c(st.X + w * s0 - st.R.right)} ${c(st.Y + h * s0 - st.R.bottom)} ${c(st.R.left - st.X)} round 0px 0px ${r} ${r})` };
    }
    const fade = (el, a, b, ms, delay = 0) => el.animate([{ opacity: a }, { opacity: b }], { duration: ms, delay, easing: 'linear', fill: 'both' });

    function open(host, e) {
      if (S) return;
      let z; try { z = JSON.parse(host.dataset.zoom); } catch (err) { return; }
      const phone = PHONE.matches;
      if (phone && z.p) z = Object.assign({}, z, z.p);           // the frame shows a phone capture there: that capture is what opens
      const m = /^(.*\/)([a-z0-9-]+)-(\d+)\.(?:avif|webp)(\?.*)?$/.exec(z.src); if (!m) return;
      build();
      const st = seat(host, z), mine = S = { host, z, phone, li: st.li, busy: true, closing: false, backing: false, loading: 0, fail: 0, intro: null,
        slot: z.layers ? z.layers[st.li] : m[2], url: (sl, wd, f) => `${m[1]}${sl}-${wd}.${f}${m[4] || ''}`, avif: /\.avif(\?|$)/.test(st.img.currentSrc || '') };
      W0 = z.w; H0 = z.h; hiW = 0; k = 1; pts.clear(); g = null; lastTap = null; wheelT = 0;
      $('.frame-addr span', dlg).textContent = z.addr || ''; $('.tag', dlg).textContent = z.tag || 'Sample data'; $('.zv-credit', dlg).textContent = z.credit || '';
      say.classList.remove('is-used');
      /* until the large file is there: every picture the frame is showing now (the whole screen, and the sharp close-up over it
         when the camera has landed), each laid on the same place of the large one. The first frame is the frame itself. */
      pic.textContent = '';
      const shown = el => { let op = 1; for (let n = el; n && n !== st.view; n = n.parentElement) op *= +getComputedStyle(n).opacity; return op > .9; };
      $$('img', st.scope).forEach(im => {
        const r = im.getBoundingClientRect(), src = im.currentSrc || im.src;
        if (!r.width || !src || !shown(im)) return;
        const c = new Image(); c.className = 'zv-lo'; c.alt = im === st.img ? im.alt || '' : ''; c.src = src;
        c.style.cssText = `left:${((r.left - st.X) / (W0 * st.k0) * 100).toFixed(4)}%;top:${((r.top - st.Y) / (H0 * st.k0) * 100).toFixed(4)}%;width:${(r.width / (W0 * st.k0) * 100).toFixed(4)}%`;
        pic.appendChild(c);
      });
      dlg.showModal();
      dlg.focus({ preventScroll: true });                          // the dialog itself, so no button wears a focus ring before a key is used
      stops();
      /* where it opens: at the size that reads, around the spot that was tapped */
      w = readW; h = w * H0 / W0;
      const inView = e && e.clientX > 0 && e.target && st.view.contains(e.target);
      const px = inView ? e.clientX : st.R.left + st.R.width / 2, py = inView ? e.clientY : st.R.top + st.R.height / 2;
      const u = Math.min(1, Math.max(0, (px - st.X) / (W0 * st.k0))), v = Math.min(1, Math.max(0, (py - st.Y) / (H0 * st.k0)));
      const [cx, cy] = mid(); [x, y] = clamp(cx - u * w, cy - v * h, w, h);
      commit();
      try { history.pushState({ ogz: 1 }, ''); } catch (err) {}
      dlg.classList.add('is-open');
      /* it grows out of the frame: it starts exactly over the frame's own picture, cut to the frame's window */
      const flip = st.seen && !RM, lift = flip ? fade(pic, 0, 1, 90) : null;
      S.intro = RM ? [fade(back, 0, 1, 160), fade(pic, 0, 1, 160)]
        : flip ? [fade(back, 0, 1, 560), lift, pic.animate([over(st), { transform: tf(x, y, 1), clipPath: FREE }], { duration: 560, easing: EASE.io, fill: 'both' })]
        : [fade(back, 0, 1, 320), pic.animate([{ opacity: 0, transform: tf(x + w * .015, y + h * .015, .97) }, { opacity: 1, transform: tf(x, y, 1) }], { duration: 420, easing: EASE.out, fill: 'both' })];
      /* once the large picture covers the frame's own, the frame is left empty: one picture travels, not a copy beside its source */
      if (lift) lift.finished.then(() => { if (S === mine && !S.closing) host.classList.add('zv-src'); }, () => {});
      const arr = S.intro;
      Promise.all(arr.map(a => a.finished)).then(() => {
        if (S !== mine || S.closing || S.intro !== arr) return;
        arr.forEach(a => { if (a.effect.target === pic) a.cancel(); });          // the picture stands in its own styles from here
        S.intro = null; S.busy = false;
      }, () => {});
    }

    function reset() {
      if (S) S.host.classList.remove('zv-src');
      S = null; g = null; anim = null; pts.clear(); rolling = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      [pic, back, stage].forEach(el => el.getAnimations().forEach(a => a.cancel()));
      pic.textContent = ''; dlg.classList.remove('is-open'); stage.classList.remove('is-drag');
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
      const host = S.host, home = () => host.classList.remove('zv-src');
      if (S.intro) { const arr = S.intro; S.intro = null; home(); arr.forEach(a => a.reverse()); Promise.all(arr.map(a => a.finished)).then(end, end); return; }   // closed while opening: it runs back
      halt(); commit();
      const st = seat(host, S.z), flip = st.seen && !RM && st.li === S.li && PHONE.matches === S.phone;
      /* the frame gets its own picture back under the large one, just before that one lets go */
      if (flip) stage.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 390 }).finished.then(home, home); else home();
      const arr = RM ? [fade(back, 1, 0, 160), fade(pic, 1, 0, 160)]
        : flip ? [fade(back, 1, 0, 480), fade(pic, 1, 0, 90, 390), pic.animate([{ transform: tf(x, y, 1), clipPath: FREE }, over(st)], { duration: 480, easing: EASE.io, fill: 'both' })]
        : [fade(back, 1, 0, 300), pic.animate([{ opacity: 1, transform: tf(x, y, 1) }, { opacity: 0, transform: tf(x + w * .015, y + h * .015, .97) }], { duration: 300, easing: EASE.io, fill: 'both' })];
      Promise.all(arr.map(a => a.finished)).then(end, end);
    }

    hosts.forEach(host => {
      const view = $('.frame-view', host), btn = $('.zoom-btn', host);
      if (view) view.addEventListener('click', e => open(host, e));
      if (btn) btn.addEventListener('click', e => { e.preventDefault(); open(host, e); });
    });
  }

  tourData(); setCams(); zoomViewer();
  PHONE.addEventListener && PHONE.addEventListener('change', setCams);
  runEntry(); fieldMap(); if (qs.get('manual') !== '1') watchReveals(); watchNav(); tourLinks(); repForm(); inviteForm();
})();
