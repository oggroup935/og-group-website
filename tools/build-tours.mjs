#!/usr/bin/env node
/**
 * build-tours: tools/manifests/<tour>.json + <tour>.shots.json  ->  os/tour_<tour>.html
 *
 *   node tools/build-tours.mjs            every manifest in tools/manifests
 *   node tools/build-tours.mjs demo       one tour
 *
 * Run tools/encode-shots.mjs <tour> first (it writes the pictures and <tour>.shots.json).
 * The page is static: the manifest is inlined as JSON, the player is /os/assets/js/tour.js.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const MAN = path.join(HERE, "manifests");
const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

/* the three ways to join: wording from council/05-trust-legal-copy.md section 4 (do not edit here without the copy owner) */
const JOIN = [
  { title: "Run your wholesale business", text: "Get a private workspace for your leads, calls, deals and buyers. Apply in one minute. We review every request by hand.", button: "Open your workspace", small: "Free during early access. Your data stays yours.", href: "https://www.ogdeals.company/join" },
  { title: "Buy houses as an investor", text: "For people and companies that buy houses with their own money. The OG investor network is by invitation.", button: "See how it works", small: "Deals are assignments of purchase contracts. Numbers are estimates. This is not investment advice or an offer of securities.", href: "https://www.ogdeals.company/invest" },
  { title: "Become an OG sales rep", text: "Call property owners for OG Group as an independent contractor. Pay is commission only, paid when a deal closes.", button: "Apply as a sales rep", small: "Not a job offer. No income is promised. OG Group is a new business.", href: "/os/reps.html" },
];
const NOTICE = "Sample data. The people, phone numbers, addresses and deal numbers on these screens are made up. Market figures come from public sources.";
const FONTS = [
  ["Fraunces", 400, "1a13692de773"], ["Fraunces", 600, "11682a0554e0"],
  ["Archivo", 400, "455de4a0e754"], ["Archivo", 500, "aae031ec377d"], ["Archivo", 600, "f42b865e3d9e"],
  ["JetBrains Mono", 400, "3ae621518210"], ["JetBrains Mono", 600, "081a377d6aeb"],
];
const PRELOAD = ["11682a0554e0", "455de4a0e754", "3ae621518210"];

function build(tour) {
  const m = JSON.parse(fs.readFileSync(path.join(MAN, tour + ".json"), "utf8"));
  const idxFile = path.join(MAN, tour + ".shots.json");
  if (!fs.existsSync(idxFile)) throw new Error(`${tour}: run "node tools/encode-shots.mjs ${tour}" first (no ${tour}.shots.json)`);
  const idx = JSON.parse(fs.readFileSync(idxFile, "utf8"));
  const warn = [], shots = {}, scenes = [], chapters = [];
  const useShot = (id, where) => {
    const s = idx.shots[id];
    if (!s) throw new Error(`${where}: shot "${id}" is not encoded; run encode-shots again`);
    shots[id] = { w: s.w, h: s.h, dpr: s.dpr, widths: [...s.widths].sort((a, b) => a - b) };
    return s;
  };
  const boxOf = (s, name, where) => {
    if (name == null) return null;
    if (typeof name === "object") return name;
    if (!s.boxes[name]) throw new Error(`${where}: box "${name}" is not in the shot (has: ${Object.keys(s.boxes).join(", ") || "none"})`);
    const b = s.boxes[name];
    return { x: b.x, y: b.y, w: b.w, h: b.h };
  };
  const det = (key) => {
    const d = idx.details[key];
    return d ? { name: key, x: d.x, y: d.y, w: d.w, h: d.h, widths: [...d.widths].sort((a, b) => a - b) } : null;
  };
  (m.chapters || []).forEach((ch, ci) => {
    chapters.push({ id: ch.id || "c" + (ci + 1), title: ch.title, text: ch.text || "", card: ch.card === false ? false : undefined });
    if (words(ch.title) > 5) warn.push(`chapter "${ch.title}": title is longer than 5 words`);
    (ch.scenes || []).forEach((sc) => {
      const frame = sc.frame || "browser", out = { id: sc.id, ch: ci, frame, address: sc.address || "", credit: sc.mapCredit || undefined, kicker: sc.kicker || undefined, title: sc.title, alt: sc.alt || "", beats: [] };
      if (!/^[a-z0-9][a-z0-9-]*$/.test(sc.id || "")) throw new Error(`scene id "${sc.id}": use lower-case letters, digits and dashes`);
      if (!sc.title) throw new Error(`${sc.id}: no title`);
      if (words(sc.title) > 5) warn.push(`${sc.id}: title is longer than 5 words`);
      if (!sc.alt) warn.push(`${sc.id}: no alt text`);
      if (!sc.address && frame === "browser") warn.push(`${sc.id}: no address for the address pill`);
      let cur = sc.shot, w0 = null;
      (sc.beats || []).forEach((b, bi) => {
        const where = `${sc.id} beat ${bi + 1}`;
        cur = b.shot || cur;
        const s = useShot(cur, where);
        if (w0 != null && s.w !== w0) throw new Error(`${where}: shot "${cur}" is ${s.w} wide but the scene started ${w0} wide (pictures of one scene must share a layout width)`);
        w0 = s.w;
        if (!b.text) throw new Error(`${where}: no sentence ("text")`);
        if (words(b.text) > 18) warn.push(`${where}: sentence has ${words(b.text)} words (limit 18)`);
        if (b.title && words(b.title) > 5) warn.push(`${where}: title is longer than 5 words`);
        const o = { shot: cur, text: b.text, title: b.title, kicker: b.kicker, alt: b.alt, mode: "full" };
        if (b.glide != null) {
          if (typeof b.glide === "number") o.y = b.glide; else { o.mode = "glide"; o.box = boxOf(s, b.glide, where); o.pad = b.pad; }
        } else if (b.box != null) {
          o.mode = "box"; o.box = boxOf(s, b.box, where); o.pad = b.pad;
          if (b.phoneBox != null) o.pbox = boxOf(s, b.phoneBox, where);
          if (b.phonePad != null) o.ppad = b.phonePad;
          o.hl = b.highlight === false ? undefined : true;
          const d = det(`${cur}--${sc.id}-${bi + 1}d`), p = det(`${cur}--${sc.id}-${bi + 1}p`);
          if (d || p) o.det = { d: d || undefined, p: p || undefined };
          const dd = idx.details[`${cur}--${sc.id}-${bi + 1}d`];
          if (dd && dd.dpr && dd.dpr !== s.dpr) o.dpr = dd.dpr;      // a denser capture allows a deeper push-in
          if (frame === "phone" && b.phoneBox) warn.push(`${where}: "phoneBox" has no effect in a phone frame`);
        }
        out.beats.push(o);
      });
      if (!out.beats.length) throw new Error(`${sc.id}: no beats`);
      scenes.push(out);
    });
  });
  const data = {
    tour, name: m.name || tour, base: `/os/shots/${tour}/`, v: hash(JSON.stringify([idx.shots, idx.details])), home: "/os/index.html",
    intro: { notice: NOTICE, ...(m.intro || {}) }, end: m.end || {}, join: JOIN, others: m.others || [], chapters, shots, scenes,
  };
  const css = fs.readFileSync(path.join(ROOT, "os/assets/css/tour.css"), "utf8"), js = fs.readFileSync(path.join(ROOT, "os/assets/js/tour.js"), "utf8");
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");
  const title = m.pageTitle || `${data.name} · OG OS`;
  const fontCss = FONTS.map(([f, w, id]) => `@font-face{font-family:'${f}';font-style:normal;font-weight:${w};font-display:swap;src:url(/os/assets/fonts/${id}.woff2) format('woff2')}`).join("");
  const outline = scenes.map((sc) => `<li><strong>${esc(sc.title)}.</strong> ${sc.beats.map((b) => esc(b.text)).join(" ")}</li>`).join("");
  const html = `<!doctype html>
<html lang="en" data-tour="${esc(tour)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(m.description || (m.intro && m.intro.text) || data.name)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0b111c">
<link rel="icon" href="/favicon.ico">
${PRELOAD.map((id) => `<link rel="preload" href="/os/assets/fonts/${id}.woff2" as="font" type="font/woff2" crossorigin>`).join("\n")}
<style>${fontCss}</style>
<link rel="stylesheet" href="/os/assets/css/tour.css?v=${hash(css)}">
</head>
<body class="t-body">
<a class="t-skip" href="#t-cap">Skip to the tour text</a>
<div class="t-app" id="tour" aria-busy="false">
  <header class="t-top">
    <a class="t-brand" href="/os/index.html" aria-label="Back to the OG OS main page"><span class="t-brand__mark" aria-hidden="true">OG</span><span class="t-brand__name">OG OS</span></a>
    <span class="t-top__tour">${esc(data.name)}</span>
    <span class="t-top__sp"></span>
    <span class="t-count" id="t-count" aria-hidden="true"></span>
    <button class="t-auto" id="t-auto" type="button" aria-pressed="false" aria-label="Play the tour automatically"><span class="t-auto__ic" aria-hidden="true"></span><span class="t-auto__tx">Play</span><span class="t-auto__fill" aria-hidden="true"></span></button>
    <span class="t-bar" aria-hidden="true"><span class="t-bar__fill" id="t-bar"></span></span>
  </header>
  <main class="t-main" id="t-main">
    <div class="t-stage" id="t-stage">
      <div class="t-device" id="t-device" data-frame="browser">
        <div class="t-chrome"><span class="t-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="t-addr"><span class="t-addr__lock" aria-hidden="true"></span><span id="t-addr-text"></span></span><span class="t-tag">SAMPLE DATA</span></div>
        <div class="t-screen" id="t-screen">
          <div class="t-slot" id="t-slot-a"><div class="t-fit"><div class="t-world"></div></div></div>
          <div class="t-slot" id="t-slot-b"><div class="t-fit"><div class="t-world"></div></div></div>
          <div class="t-hl" id="t-hl" aria-hidden="true"></div>
          <div class="t-credit" id="t-credit" hidden></div>
        </div>
      </div>
    </div>
    <section class="t-card" id="t-card" aria-label="${esc(data.name)}"></section>
    <div class="t-cap" id="t-cap" data-empty="1" tabindex="-1">
      <div class="t-cap__text" aria-live="polite" aria-atomic="true">
        <p class="t-cap__kicker" id="t-kicker"></p>
        <h1 class="t-cap__title" id="t-title"></h1>
        <p class="t-cap__body" id="t-body"></p>
      </div>
      <div class="t-ctl">
        <button class="t-btn t-btn--prev" id="t-prev" type="button" aria-label="Previous step"><span aria-hidden="true"></span></button>
        <button class="t-btn t-btn--next" id="t-next" type="button" aria-label="Next step"><span aria-hidden="true"></span></button>
      </div>
    </div>
  </main>
  <nav class="t-rail" id="t-rail" aria-label="Scenes of this tour"></nav>
  <p class="t-sr" id="t-status" role="status"></p>
</div>
<noscript>
  <div class="t-noscript">
    <h1>${esc(data.name)}</h1>
    <p>${esc(data.intro.text || "")}</p>
    <ol>${outline}</ol>
    <p>${JOIN.map((j) => `<a href="${esc(j.href)}">${esc(j.button)}</a>`).join(" · ")} · <a href="/os/index.html">Back to OG OS</a></p>
    <p>${esc(NOTICE)}</p>
  </div>
</noscript>
<script type="application/json" id="tour-data">${json}</script>
<script src="/os/assets/js/tour.js?v=${hash(js)}" defer></script>
</body>
</html>
`;
  const file = path.join(ROOT, "os", `tour_${tour}.html`);
  fs.writeFileSync(file, html);
  const nBeats = scenes.reduce((n, s) => n + s.beats.length, 0);
  console.log(`${tour}: ${chapters.length} chapters, ${scenes.length} scenes, ${nBeats} beats -> ${path.relative(ROOT, file)} (${(html.length / 1024).toFixed(1)} KB)`);
  warn.forEach((w) => console.log("  warning: " + w));
}

const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const tours = only.length ? only : fs.readdirSync(MAN).filter((f) => f.endsWith(".json") && !f.endsWith(".shots.json")).map((f) => f.replace(/\.json$/, ""));
let failed = 0;
for (const t of tours) { try { build(t); } catch (e) { failed++; console.error(`${t}: ${e.message}`); } }
process.exit(failed ? 1 : 0);
