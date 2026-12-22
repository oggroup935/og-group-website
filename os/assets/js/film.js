/* OG OS site · the film. The first button of the main page opens the narrated film, large, in a dialog over the page. No library.
   Without this script, or in a browser without <dialog>, the button is a plain link to the film's file.

   The button says what plays: data-film = { hd: the file at 60 frames a second · sd: the file at 30 frames, for phones and small
   windows · cc: the narration as captions (WebVTT) }. Nothing of the film is fetched before the visitor reaches for the button
   (pointer on it, a touch, keyboard focus: then only the film's first few kB, so that it starts at once when pressed).

   A phone shows the film full screen: an iPhone opens its own player by itself, elsewhere the script asks for full screen and for
   the wide way round. Closing: the button, Escape, Back, a click beside the film, leaving full screen on a phone, the film's end.
   Opened again, the film goes on where it was left. The dialog's styles are in this file (CSS below). */
(() => {
  const d = document, btn = d.querySelector('[data-film]');
  if (!btn || !window.HTMLDialogElement || !d.documentElement.animate) return;
  let cfg; try { cfg = JSON.parse(btn.dataset.film); } catch (e) { return; }
  if (!cfg || !cfg.hd) return;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SMALL = matchMedia('(max-width: 700px), (max-height: 500px)');
  const EASE = 'cubic-bezier(.16,1,.3,1)';
  const MONO = 'var(--font-mono,"JetBrains Mono",ui-monospace,Menlo,monospace)';
  const NIGHT = '#0B1220';                               // the film's own background: the dialog is one surface with it
  const CSS = `
.fv,.fv *{box-sizing:border-box}
.fv{position:fixed;inset:0;width:auto;height:auto;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:var(--mist-50,#F2EEE4);overflow:hidden;overscroll-behavior:contain;outline:0}
.fv::backdrop{background:transparent}
.fv-back{position:absolute;inset:0;background:${NIGHT};opacity:0}
.fv-box{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;touch-action:none;
  padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.fv-film{position:relative;width:min(100%,calc((100vh - 128px) * 16 / 9));width:min(100%,calc((100dvh - 128px) * 16 / 9));aspect-ratio:16/9}   /* room above for the close button, below for the note: neither lies on the film */
@media (max-height:500px){.fv-film{width:min(100%,calc((100vh - 16px) * 16 / 9));width:min(100%,calc((100dvh - 16px) * 16 / 9))} .fv-note{display:none}}   /* a phone the wide way that refused full screen: the film takes the height */
.fv video{display:block;width:100%;height:100%;background:${NIGHT};outline:0}
.fv-load{position:absolute;left:0;right:0;top:0;height:2px;overflow:hidden;opacity:0;transition:opacity 200ms linear;pointer-events:none}
.fv.is-wait .fv-load{opacity:1;transition-delay:350ms}
.fv.is-wait .fv-load::before{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;background:var(--gold-300,#D6B876);animation:fv-load 1150ms cubic-bezier(.45,0,.55,1) infinite}
@keyframes fv-load{from{transform:translateX(-100%)}to{transform:translateX(295%)}}
.fv-x{position:absolute;top:calc(10px + env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;
  border-radius:50%;border:1px solid var(--line-night-strong,rgba(242,238,228,.18));background:var(--night-800,#111A2B);color:var(--mist-50,#F2EEE4);cursor:pointer;opacity:0;
  -webkit-tap-highlight-color:transparent;transition:opacity 180ms linear,border-color 180ms linear,color 180ms linear}
.fv-x svg{width:14px;height:14px}
.fv.is-open .fv-x{opacity:1;transition:opacity 240ms linear 420ms,border-color 180ms linear,color 180ms linear}
@media (hover:hover){.fv-x:hover{border-color:var(--gold-300,#D6B876);color:var(--gold-200,#E6D8B2)}}
.fv-x:focus-visible{outline:2px solid var(--gold-300,#D6B876);outline-offset:2px}
.fv-note{position:absolute;left:16px;right:16px;bottom:calc(11px + env(safe-area-inset-bottom));margin:0;text-align:center;font:600 10px/1.4 ${MONO};letter-spacing:.14em;text-transform:uppercase;
  color:var(--mist-400,#9AA2B3);opacity:0;transition:opacity 180ms linear;pointer-events:none}
.fv.is-open .fv-note{opacity:1;transition:opacity 240ms linear 420ms}
.fv-note a{color:var(--gold-300,#D6B876);pointer-events:auto}
@media (prefers-reduced-motion:reduce){.fv.is-wait .fv-load::before{animation:none;width:100%;opacity:.5}}
`;
  let dlg, back, box, vid, note, S = null;               // S: this showing of the film, or null
  const fade = (el, a, b, ms, delay = 0) => el.animate([{ opacity: a }, { opacity: b }], { duration: ms, delay, easing: 'linear', fill: 'both' });
  const wait = on => dlg.classList.toggle('is-wait', on);

  function build() {
    if (dlg) return;
    const st = d.createElement('style'); st.textContent = CSS; d.head.appendChild(st);
    dlg = d.createElement('dialog'); dlg.className = 'fv'; dlg.setAttribute('aria-label', 'OG OS, the film');
    dlg.innerHTML = `<div class="fv-back"></div><div class="fv-box"><div class="fv-film"><video controls preload="none" controlslist="nodownload" tabindex="0"></video><span class="fv-load"></span></div></div>
<button class="fv-x" type="button" aria-label="Close the film"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 2.5l9 9M11.5 2.5l-9 9"/></svg></button>
<p class="fv-note">Every screen in the film shows sample data · Photos of houses are AI images</p>`;
    d.body.appendChild(dlg);
    back = dlg.querySelector('.fv-back'); box = dlg.querySelector('.fv-box'); vid = dlg.querySelector('video'); note = dlg.querySelector('.fv-note');
    if (cfg.cc) { const tr = d.createElement('track'); tr.kind = 'captions'; tr.srclang = 'en'; tr.label = 'English'; tr.src = cfg.cc; vid.appendChild(tr); }
    dlg.querySelector('.fv-x').addEventListener('click', () => close());
    box.addEventListener('click', e => { if (e.target === box) close(); });               // a click beside the film
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });                  // Escape
    dlg.addEventListener('close', () => { if (S) { end(S); if (history.state && history.state.ogf) history.back(); } });   // closed by the browser itself
    dlg.addEventListener('wheel', e => e.preventDefault(), { passive: false });             // the page behind does not scroll
    vid.addEventListener('waiting', () => { if (S) wait(true); });
    ['playing', 'canplay', 'pause'].forEach(t => vid.addEventListener(t, () => wait(false)));
    vid.addEventListener('ended', () => { const mine = S; setTimeout(() => { if (S && S === mine) close(); }, 900); });
    vid.addEventListener('webkitendfullscreen', () => close());                              // an iPhone's own player was closed
    vid.addEventListener('error', () => {
      if (!S) return;
      wait(false); note.textContent = 'The film could not be loaded. ';
      const a = d.createElement('a'); a.href = cfg.sd || cfg.hd; a.textContent = 'Open the file'; note.appendChild(a);
    });
    d.addEventListener('fullscreenchange', () => { if (S && S.full && !S.closing && !d.fullscreenElement) close(); });
    addEventListener('popstate', () => { if (S && !S.closing) close(true); });
  }
  /* which file: chosen once, at the first reach for the button */
  function source() { if (!vid.dataset.src) { const u = (SMALL.matches && cfg.sd) || cfg.hd; vid.dataset.src = u; vid.src = u; } }
  function warm() { build(); if (!vid.dataset.src) { vid.preload = 'metadata'; source(); } }

  /* a phone: the film takes the whole screen, the wide way round where the browser lets a page ask for that */
  function full() {
    const go = vid.requestFullscreen || vid.webkitRequestFullscreen;
    if (!go) return;                                     // an iPhone opens its own player when the film starts
    try {
      const mine = S, p = go.call(vid);
      mine.full = true;
      if (p && p.then) p.then(() => { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); }, () => { mine.full = false; });
    } catch (err) {}
  }

  function open(e) {
    if (e) e.preventDefault();
    if (S) return;
    build(); source();
    S = { closing: false, backing: false, full: false };
    if (vid.ended || (vid.duration && vid.duration - vid.currentTime < 1.5)) vid.currentTime = 0;
    dlg.showModal();
    try { history.pushState({ ogf: 1 }, ''); } catch (err) {}
    dlg.classList.add('is-open'); wait(vid.readyState < 3);
    if (RM) { fade(back, 0, 1, 160); fade(box, 0, 1, 160); }
    else { fade(back, 0, 1, 420); box.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 560, delay: 120, easing: EASE, fill: 'both' }); }
    const p = vid.play(); if (p && p.catch) p.catch(() => wait(false));                      // refused: the film's own controls are there to press
    if (SMALL.matches) full();
    vid.focus({ preventScroll: true });
  }

  function end(mine) {
    if (S !== mine) return;
    S = null; wait(false);
    [back, box].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    dlg.classList.remove('is-open');
    if (dlg.open) dlg.close();
    btn.focus({ preventScroll: true });
  }
  function close(fromBack) {
    if (!S || S.closing) return;
    if (!fromBack) {
      if (S.backing) return;
      if (history.state && history.state.ogf) {                                              // the Back step that opening added is taken back first
        const mine = S; S.backing = true;
        setTimeout(() => { if (S === mine && !S.closing) close(true); }, 350);
        history.back(); return;
      }
    }
    const mine = S; S.closing = true;
    /* the sound goes down with the picture; a phone that does not let a page set the volume just stops */
    const v0 = vid.volume, t0 = performance.now(), ms = RM ? 120 : 240;
    const quiet = t => { const k = Math.min(1, (t - t0) / ms); try { vid.volume = v0 * (1 - k); } catch (err) {} if (k < 1) requestAnimationFrame(quiet); else { vid.pause(); try { vid.volume = v0; } catch (err) {} } };
    if (vid.paused) vid.pause(); else requestAnimationFrame(quiet);
    if (d.fullscreenElement && d.exitFullscreen) d.exitFullscreen().catch(() => {});
    if (vid.webkitDisplayingFullscreen && vid.webkitExitFullscreen) { try { vid.webkitExitFullscreen(); } catch (err) {} }
    dlg.classList.remove('is-open');
    const arr = RM ? [fade(back, 1, 0, 140), fade(box, 1, 0, 140)] : [fade(box, 1, 0, 240), fade(back, 1, 0, 380)];
    const done = () => { vid.pause(); end(mine); };
    Promise.all(arr.map(a => a.finished)).then(done, done);
  }

  btn.addEventListener('click', open);
  ['pointerenter', 'touchstart', 'focus'].forEach(t => btn.addEventListener(t, warm, { passive: true, once: true }));
  window.OGFilm = { open: () => open(), close: () => close(), isOpen: () => !!S };
})();
