#!/usr/bin/env node
/**
 * build-tours: tools/manifests/<tour>.json + <tour>.shots.json  ->  os/tour_<tour>.html
 *
 *   node tools/build-tours.mjs                  every manifest in tools/manifests
 *   node tools/build-tours.mjs admin            one tour
 *   node tools/build-tours.mjs --check admin    validate a manifest against the capture .json files. Encodes nothing, writes nothing.
 *                                               (a path to a manifest file works too; exit code 1 when there is an error)
 *
 * Run tools/encode-shots.mjs <tour> first (it writes the pictures and <tour>.shots.json).
 * The page is static: the tour is inlined as JSON, the player is /os/assets/js/tour.js.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, MAN, WORLDS, readManifest, capturesDir, shotLoader, resolveTour, printProblems, listTours } from "./tour-lib.mjs";
import { SAMPLE_BODY, AI_BODY, FIGURES_BODY } from "./copy.mjs";

const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* wording: tools/copy.mjs (council/05-trust-legal-copy.md, sections 1, 2 and 5). The tours show market figures at full size,
   so each tour carries the market-figures footnote too (review 16, finding 9). Three full notices under the buttons pushed the
   opening card off a small laptop window, so the card shows one short line and a "Sources and notes" button; the button opens
   the three notices in full (the dialog below). Without JavaScript all three are printed (noscript). */
const NOTICE = "Sample data. " + SAMPLE_BODY;
const AI_NOTICE = AI_BODY;
const FIGURES_NOTICE = "Market figures: " + FIGURES_BODY;
const NOTE_LINE = "Sample data. The people, leads, deals and money figures on these screens are made up. The photographs are AI-generated illustrations.";
const NOTES = [["Sample data.", SAMPLE_BODY], ["Photographs.", AI_BODY], ["Market figures.", FIGURES_BODY]];
const HOME = "/os/";
/* the same six files as the main page (art direction, section 2) */
const FONTS = [
  ["Fraunces", 400, "1a13692de773"], ["Fraunces", 600, "11682a0554e0"], ["Archivo", 400, "455de4a0e754"], ["Archivo", 600, "f42b865e3d9e"],
  ["Sora", 600, "c0779881fc05"], ["JetBrains Mono", 600, "081a377d6aeb"],
];
const PRELOAD = ["1a13692de773", "455de4a0e754"];

function check(arg, capArg) {
  const m = readManifest(arg), cap = capturesDir(m, capArg), R = resolveTour(m, shotLoader(m, cap));
  const beats = R.scenes.reduce((n, s) => n + s.beats.length, 0);
  console.log(`${m.tour}: ${R.chapters.length} chapters, ${R.scenes.length} screens, ${beats} beats, ${R.shots.size} pictures from ${cap}, about ${R.minutes} minutes`);
  const c = printProblems(m.tour, R.problems);
  console.log(c.errors + c.warnings + c.notes ? `  ${c.errors} error(s), ${c.warnings} warning(s), ${c.notes} note(s)` : "  no problems found");
  return c.errors;
}

function build(tour, capArg) {
  const m = readManifest(tour), R = resolveTour(m, shotLoader(m, capturesDir(m, capArg)));
  const c = printProblems(tour, R.problems, { quiet: true });
  if (c.errors) throw new Error(`${c.errors} error(s) in the manifest (see above)`);
  const idxFile = path.join(MAN, tour + ".shots.json");
  if (!fs.existsSync(idxFile)) throw new Error(`run "node tools/encode-shots.mjs ${tour}" first (no ${tour}.shots.json)`);
  const idx = JSON.parse(fs.readFileSync(idxFile, "utf8"));
  const files = (o) => Object.fromEntries(Object.entries(o.f).map(([w, f]) => [w, [f.avif ? f.avif[0] : 0, f.jpg ? f.jpg[0] : 0]]));
  const shots = {};
  const det = (key) => { const d = idx.details[key]; return d ? { name: key, x: d.x, y: d.y, w: d.w, h: d.h, widths: [...d.widths].sort((a, b) => a - b), f: files(d) } : undefined; };
  for (const sc of R.scenes) sc.beats.forEach((b, bi) => {
    const s = idx.shots[b.shot];
    if (!s) throw new Error(`${sc.id} beat ${bi + 1}: shot "${b.shot}" is not encoded; run encode-shots again`);
    if (s.w !== R.shots.get(b.shot).w) throw new Error(`shot "${b.shot}" changed since it was encoded; run encode-shots again`);
    shots[b.shot] = { w: s.w, h: s.h, dpr: s.dpr, widths: [...s.widths].sort((a, b) => a - b), f: files(s) };
    if (b.pshot) {                                               // the picture a phone shows on this beat
      const ps = idx.shots[b.pshot];
      if (!ps) throw new Error(`${sc.id} beat ${bi + 1}: phone shot "${b.pshot}" is not encoded; run encode-shots again`);
      if (ps.w !== R.shots.get(b.pshot).w) throw new Error(`shot "${b.pshot}" changed since it was encoded; run encode-shots again`);
      shots[b.pshot] = { w: ps.w, h: ps.h, dpr: ps.dpr, widths: [...ps.widths].sort((a, b) => a - b), f: files(ps) };
    }
    if (b.mode === "box") {
      const d = det(`${b.shot}--${sc.id}-${bi + 1}d`), p = b.pshot ? undefined : det(`${b.shot}--${sc.id}-${bi + 1}p`);
      if (d || p) b.det = { d, p };
      const dd = idx.details[`${b.shot}--${sc.id}-${bi + 1}d`];
      if (dd && dd.dpr && dd.dpr !== s.dpr) b.dpr = dd.dpr;      // a denser capture allows a deeper push-in
    }
  });
  const W = WORLDS[m.world] || null, name = m.name || tour, E = m.end || {};
  const data = {
    tour, name, base: `/os/shots/${tour}/`, fb: idx.fallback || "jpg", home: HOME, joinHref: HOME + "#join", minutes: R.minutes,
    intro: { ...(m.intro || {}), note: NOTE_LINE, photo: photoOf(m.intro) },
    end: { kicker: E.kicker, title: E.title || (W ? W.title : "That is the tour."), text: E.text || (W ? W.text : ""), join: W ? { button: W.button, href: W.href, small: W.small } : undefined, photo: photoOf(E) },
    others: m.others || [], chapters: R.chapters, shots, scenes: R.scenes,
  };
  const css = fs.readFileSync(path.join(ROOT, "os/assets/css/tour.css"), "utf8"), js = fs.readFileSync(path.join(ROOT, "os/assets/js/tour.js"), "utf8");
  const zoomJs = fs.readFileSync(path.join(ROOT, "os/assets/js/zoom.js"), "utf8");      // the enlarged screen: the viewer the pages use, opened by the button in the frame's bar
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");
  const title = m.pageTitle || `${name} · OG OS`;
  const fontCss = FONTS.map(([f, w, id]) => `@font-face{font-family:"${f}";font-style:normal;font-weight:${w};font-display:swap;src:url(/os/assets/fonts/${id}.woff2) format("woff2")}`).join("");
  for (const [, , id] of FONTS) if (!fs.existsSync(path.join(ROOT, "os/assets/fonts", id + ".woff2"))) console.log(`  warning: font file os/assets/fonts/${id}.woff2 is missing`);
  const outline = R.scenes.map((sc) => `<li><strong>${esc(sc.name ? sc.name + ": " : "")}${esc(sc.title)}.</strong> ${sc.beats.map((b) => esc(b.text)).join(" ")}</li>`).join("");
  const arrow = `<svg class="t-arrow" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 7h11M8 3l4 4-4 4"/></svg>`;
  const desc = m.description || (m.intro && m.intro.text) || name;
  /* the card a chat app shows for a pasted link: the main page's share picture (the AI tag is drawn into it), full address on the live host */
  const sharePic = path.join(ROOT, "os/assets/img/site/photos/share-1200.jpg");
  const share = fs.existsSync(sharePic) ? `
<meta property="og:type" content="website">
<meta property="og:site_name" content="OG OS">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="https://os.oggroupholdingsllc.com/os/tour_${esc(tour)}">
<meta property="og:image" content="https://os.oggroupholdingsllc.com/os/assets/img/site/photos/share-1200.jpg?v=${hash(fs.readFileSync(sharePic))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A small white house at dusk with its porch light on. AI-generated image, not a real property.">
<meta name="twitter:card" content="summary_large_image">` : "";
  const html = `<!doctype html>
<html lang="en" data-tour="${esc(tour)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex">${share}
<meta name="theme-color" content="#0C1320">
<link rel="icon" href="/favicon.ico">
${PRELOAD.map((id) => `<link rel="preload" href="/os/assets/fonts/${id}.woff2" as="font" type="font/woff2" crossorigin>`).join("\n")}
<style>${fontCss}</style>
<link rel="stylesheet" href="/os/assets/css/tour.css?v=${hash(css)}">
<script>(function(){var h=location.hash.replace(/^#\\/?/,"");if(h&&h!=="end"&&h.indexOf("ch/")!==0)document.documentElement.setAttribute("data-enter","scene")})()</script>
<script src="/os/assets/js/tour.js?v=${hash(js)}" defer blocking="render"></script>
<script src="/os/assets/js/zoom.js?v=${hash(zoomJs)}" defer></script>
</head>
<body class="t-body">
<a class="t-skip" href="#t-cap">Skip to the tour text</a>
<div class="t-app" id="tour" aria-busy="false">
  <header class="t-top">
    <a class="t-brand" href="${HOME}" aria-label="OG OS, back to the main page"><span class="t-brand__mark"><img src="/os/assets/img/brand/og-mark.png" alt="" width="560" height="385"></span><span class="t-brand__name">OG OS</span></a>
    <span class="t-name">${esc(name)}</span>
    <nav class="t-nav" aria-label="Tour">
      <button class="t-link t-auto" id="t-auto" type="button" aria-pressed="false" aria-label="Play the tour by itself"><span class="t-auto__ic" aria-hidden="true"></span><span class="t-auto__tx">Play</span><span class="t-auto__fill" aria-hidden="true"></span></button>
      <a class="t-link" href="${HOME}#tours">All tours</a>
      <a class="t-link" href="${HOME}#join">Join</a>
      <a class="t-close" id="t-close" href="${HOME}#tours" aria-label="Leave the tour"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"/></svg></a>
    </nav>
    <span class="t-progress" aria-hidden="true"><span id="t-bar"></span></span>
  </header>
  <main class="t-main" id="t-main">
    <aside class="t-cap" id="t-cap" data-empty="1" tabindex="-1" aria-label="About this screen">
      <div class="t-cap__top"><p class="t-count" id="t-count" aria-hidden="true"></p><p class="t-chapter" id="t-chapter"></p></div>
      <span class="t-rule" id="t-rule" aria-hidden="true"></span>
      <div class="t-cap__text" aria-live="polite" aria-atomic="true">
        <p class="t-beat" id="t-kicker"></p>
        <h1 class="t-title" id="t-title"></h1>
        <p class="t-text" id="t-body"></p>
      </div>
      <div class="t-beats" id="t-beats" role="img"></div>
      <div class="t-ctl" id="t-ctl">
        <button class="t-btn t-btn--ghost t-btn--prev" id="t-prev" type="button" aria-label="Back">${arrow}</button>
        <button class="t-btn t-btn--gold t-btn--next" id="t-next" type="button">Next ${arrow}</button>
      </div>
      <p class="t-hint" id="t-hint">Scroll, swipe, or use the arrow keys.</p>
    </aside>
    <div class="t-stage" id="t-stage">
      <div class="t-device" id="t-device" data-frame="browser">
        <div class="t-chrome"><span class="t-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="t-addr"><svg viewBox="0 0 9 10" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1" y="4.5" width="7" height="5" rx="1"/><path d="M2.5 4.5V3a2 2 0 0 1 4 0v1.5"/></svg><span id="t-addr-text"></span></span><span class="t-tagbox"><span class="t-tag" id="t-tag">Sample data</span><button class="t-zoom" id="t-zoom" type="button" title="Enlarge this screen" aria-label="Enlarge this screen" aria-haspopup="dialog"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M7.4 1H11v3.6M4.6 11H1V7.4M11 1 7.2 4.8M1 11l3.8-3.8"/></svg></button></span></div>
        <div class="t-screen" id="t-screen">
          <div class="t-slot" id="t-slot-a"><div class="t-fit"><div class="t-world"></div></div></div>
          <div class="t-slot" id="t-slot-b"><div class="t-fit"><div class="t-world"></div></div></div>
          <div class="t-spot" id="t-hl" aria-hidden="true"></div>
        </div>
      </div>
      <p class="t-under" id="t-under"><span>A real screen of the app, filled with sample data.</span><span id="t-credit"></span></p>
    </div>
    <section class="t-card" id="t-card" aria-label="${esc(name)}"></section>
  </main>
  <nav class="t-rail" id="t-rail" aria-label="Screens of this tour"></nav>
  <p class="t-sr" id="t-status" role="status"></p>
</div>
<dialog class="t-notes" id="t-notes" aria-labelledby="t-notes-h">
  <div class="t-notes__head">
    <p class="t-label">Sources and notes</p>
    <button class="t-close" id="t-notes-x" type="button" aria-label="Close the notes"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"/></svg></button>
  </div>
  <div class="t-notes__body" id="t-notes-body" tabindex="-1">
    <h2 class="t-notes__title" id="t-notes-h">About these screens</h2>
${NOTES.map(([lead, body]) => `    <p><b>${esc(lead)}</b> ${esc(body)}</p>`).join("\n")}
    <button class="t-btn t-btn--ghost" id="t-notes-close" type="button">Close</button>
  </div>
</dialog>
<noscript>
  <div class="t-noscript">
    <h1>${esc(name)}</h1>
    <p>${esc((m.intro && m.intro.text) || "")}</p>
    <ol>${outline}</ol>
    <p>${W ? `<a href="${esc(W.href)}">${esc(W.button)}</a> · ` : ""}<a href="${HOME}#join">Other ways to join</a> · <a href="${HOME}">Back to OG OS</a></p>
    <p>${esc(NOTICE)}</p>
    <p>${esc(AI_NOTICE)}</p>
    <p>${esc(FIGURES_NOTICE)}</p>
  </div>
</noscript>
<script type="application/json" id="tour-data">${json}</script>
</body>
</html>
`;
  const file = path.join(ROOT, "os", `tour_${tour}.html`);
  fs.writeFileSync(file, html);
  const nBeats = R.scenes.reduce((n, s) => n + s.beats.length, 0);
  console.log(`${tour}: ${R.chapters.length} chapters, ${R.scenes.length} screens, ${nBeats} beats, about ${R.minutes} minutes -> ${path.relative(ROOT, file)} (${(html.length / 1024).toFixed(1)} KB)${c.warnings ? `, ${c.warnings} warning(s)` : ""}`);
  /* numbers and deep links for the main page: tools/manifests/_tours.json */
  const sumFile = path.join(MAN, "_tours.json"), sum = fs.existsSync(sumFile) ? JSON.parse(fs.readFileSync(sumFile, "utf8")) : {};
  sum[tour] = {
    name, href: `/os/tour_${tour}.html`, screens: R.scenes.length, minutes: R.minutes, line: `${R.scenes.length} screens · about ${R.minutes} minutes`,
    scenes: R.scenes.map((sc) => ({ id: sc.id, href: `/os/tour_${tour}.html#${sc.id}`, name: sc.name || sc.title, chapter: R.chapters[sc.ch].title, shot: sc.beats[0].shot })),
  };
  fs.writeFileSync(sumFile, JSON.stringify(sum, null, 1) + "\n");
}
function photoOf(o) {
  const p = o && o.photo;
  return p && p.src ? { src: p.src, fallback: p.fallback, alt: p.alt, position: p.position, ai: p.ai === false ? false : undefined } : undefined;
}

const argv = process.argv.slice(2), CHECK = argv.includes("--check");
const capArg = argv.includes("--captures") ? argv[argv.indexOf("--captures") + 1] : null;
const only = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--captures");
const tours = only.length ? only : listTours();
let failed = 0;
for (const t of tours) {
  try { if (CHECK) { if (check(t, capArg)) failed++; } else build(t, capArg); } catch (e) { failed++; console.error(`${t}: ${e.message}`); }
}
process.exit(failed ? 1 : 0);
