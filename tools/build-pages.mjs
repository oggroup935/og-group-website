#!/usr/bin/env node
/* Writes os/index.html, os/reps.html and os/investors.html of the website repo. Plain static HTML comes out; this script only saves typing the
   picture markup by hand. Run: node tools/build-pages.mjs   (keeps data-photos as it is). Never edit the two pages by hand:
   change this file and run it again. Build the tours first: the pages take their numbers and scene links from them. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { SAMPLE_BODY, SAMPLE_SHORT, AI_BODY, FIGURES_BODY, RESERVE_FEE, CANCEL_DAYS, ASSIGN_BODY, INVEST_SMALL } from "./copy.mjs";

const REPO =path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const P = "/os/assets/img/site/photos/", S = "/os/assets/img/site/screens/", B = "/os/assets/img/brand/";
const EMAIL = "og.group.holdings.llc@gmail.com";
const hash = (f) => crypto.createHash("sha1").update(fs.readFileSync(path.join(REPO, f))).digest("hex").slice(0, 8);
const keep = (f, re, d) => { try { const m = fs.readFileSync(path.join(REPO, f), "utf8").match(re); return m ? m[1] : d; } catch { return d; } };
const PHOTOS = keep("os/index.html", /data-photos="(temp|ai)"/, "temp");
const PV = keep("os/index.html", /screens\/window-1280\.webp\?v=([a-z0-9]+)/, "0");   // picture version stamps are owned by the tools
const QV = keep("os/index.html", /photos\/hero-1920\.webp\?v=([a-z0-9]+)/, "0");

/* Numbers and deep links of the tours. tools/build-tours.mjs writes them (tools/manifests/_tours.json): build the tours first.
   A missing file, tour or scene leaves the line empty and the link at the tour's start: nothing is ever invented here. */
const TOURS = (() => { try { return JSON.parse(fs.readFileSync(path.join(REPO, "tools/manifests/_tours.json"), "utf8")); } catch { return {}; } })();
const tourNum = (k, f) => (TOURS[k] && TOURS[k][f] > 0 ? TOURS[k][f] : null);
const tourLine = (k) => (tourNum(k, "screens") && tourNum(k, "minutes") ? `${tourNum(k, "screens")} screens · about ${tourNum(k, "minutes")} ${tourNum(k, "minutes") === 1 ? "minute" : "minutes"}` : "");
/* the scene of the Admin tour that each chapter of the main page opens */
const SCENES = { lobby: "lobby", newcity: "new-city", fieldmap: "field-map", followups: "follow-ups" };
const sceneId = (key) => (TOURS.admin && (TOURS.admin.scenes || []).some((x) => x.id === SCENES[key]) ? SCENES[key] : null);
const sceneHref = (key) => `/os/tour_admin.html${sceneId(key) ? "#" + sceneId(key) : ""}`;

const ARROW = `<svg class="arrow" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 7h11M8 3l4 4-4 4"/></svg>`;
const LOCK = `<svg viewBox="0 0 9 10" fill="none" stroke="currentColor" aria-hidden="true"><rect x="1" y="4.5" width="7" height="5" rx="1"/><path d="M2.5 4.5V3a2 2 0 0 1 4 0v1.5"/></svg>`;
const ver = (base) => (base === S ? `?v=${PV}` : base === P ? `?v=${QV}` : "");
const set = (base, slot, ws, fmt) => ws.map((w) => `${base}${slot}-${w}.${fmt}${ver(base)} ${w}w`).join(", ");
const sources = (base, slot, ws, sizes, extra = "") => ["avif", "webp"].map((f) => `<source ${extra}type="image/${f}" srcset="${set(base, slot, ws, f)}" sizes="${sizes}">`).join("");
/** one picture, AVIF first, WebP as the fallback. No decoding="async" anywhere: with JavaScript off the browser then paints the frame empty
    before the picture is decoded. With JavaScript on, site.js decodes every picture itself before its block arrives. */
const pic = ({ base, slot, ws, sizes, alt, w, h, cls = "", lazy = true, fb, attrs = "" }) =>
  `<picture>${sources(base, slot, ws, sizes)}<img${cls ? ` class="${cls}"` : ""} src="${base}${slot}-${fb || ws[Math.min(1, ws.length - 1)]}.webp${ver(base)}" alt="${alt}" width="${w}" height="${h}"${lazy ? ' loading="lazy"' : ""}${attrs ? " " + attrs : ""}></picture>`;
const aiTag = (long) => `<span class="tag tag--in"><span class="t-ai">${long ? "AI-generated image. Not a real property." : "AI image"}</span><span class="t-tmp">Temp photo</span></span>`;
const photo = ({ slot, ws, sizes, alt, w, h, i, ticks = true }) =>
  `<figure class="ph"${i != null ? ` style="--i:${i}"` : ""}><div class="ph-w"><div class="ph-c">${pic({ base: P, slot, ws, sizes, alt, w, h })}</div></div>${ticks ? '<span class="ticks"></span>' : ""}${aiTag(false)}</figure>`;
const EXPAND = `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M7.4 1H11v3.6M4.6 11H1V7.4M11 1 7.2 4.8M1 11l3.8-3.8"/></svg>`;

/* ---------- the enlarged view (site.js zoomViewer) ----------
   Every screen frame opens its whole capture, large: tap or click the picture, or the small button in the frame's bar.
   slot = the z-* family in tools/site-map.json, ws = its widths, w x h = the capture in CSS px.
   in  = which part of that capture the frame's own base picture shows: [x, y, width] in the capture's CSS px (inp: the same for the
         picture phones show, when that is another crop). The viewer uses it to grow the picture out of its frame and to put it back.
   p   = on phones the frame shows a base picture of its own (a phone capture, "pbase" of the chapter): the viewer then opens THAT
         capture, whole (its own slot, size, widths and "in"). The rule: the picture that was tapped is the picture that opens.
         rd = the width it opens at on a narrow screen, as a share of its own width (a phone capture reads at its own size).
   layers = one z-* family per picture of a layered frame (the Field map): the one that is showing is opened.
   credit = a map credit that is not inside the capture itself: the viewer prints it.
   Without JavaScript the bar's button is a plain link to the first file. */
const ZP = { ws: [1170, 1560], rd: 1.06 };
const Z = {
  lobby: { slot: "z-lobby", w: 1280, h: 1100, ws: [2560, 3840] },
  newcity: { slot: "z-newcity", w: 1280, h: 910, ws: [2560, 3840] },
  field: { slot: "z-field-research", w: 1280, h: 800, ws: [2560, 3840], layers: ["z-field-research", "z-field-leads", "z-field-comps", "z-field-investors"], in: [0, 17, 1280], inp: [178, 104.5, 653] },
  followups: { slot: "z-followups", w: 1280, h: 1300, ws: [2560, 3456], p: { slot: "z-followups-p", w: 390, h: 866, ...ZP } },
  workspace: { slot: "z-workspace", w: 1280, h: 1360, ws: [2560, 3456] },
  "inv-buybox": { slot: "z-inv-buybox", w: 1280, h: 800, ws: [2560, 3840], p: { slot: "z-inv-buybox-p", w: 390, h: 1300, ...ZP } },
  "inv-deals": { slot: "z-inv-deals", w: 1280, h: 800, ws: [2560, 3840], credit: "Map data ©2026 Google" },
  "inv-research": { slot: "z-inv-research", w: 1280, h: 1060, ws: [2560, 3840], p: { slot: "z-inv-research-p", w: 390, h: 812, ...ZP } },
  "inv-reserve": { slot: "z-inv-reserve", w: 900, h: 1000, ws: [1800, 2700], p: { slot: "z-inv-reserve-p", w: 390, h: 802, in: [0, 214, 390], ...ZP } },
};
const zFile = (z) => `${S}${z.slot}-${z.ws[0]}.webp${ver(S)}`;
const zHref = (k) => zFile(Z[k]);
const zAttr = (k, addr, tag = "Sample data") => {
  const { slot, p, ...z } = Z[k];
  const o = { src: zHref(k), ...z, addr, tag };
  if (p) { const { slot: ps, ...pz } = p; o.p = { src: zFile(p), ...pz }; }
  return ` data-zoom='${JSON.stringify(o).replace(/&/g, "&amp;").replace(/'/g, "&#39;")}'`;
};
/* the line that tells a phone visitor the pictures open (shown only where site.js can open them, and only on touch screens and narrow windows) */
const ZHINT = `<p class="zoom-hint">${EXPAND}<span>Tap a picture to enlarge it</span></p>`;
const bar = (addr, tag = "Sample data", zoom) => `<div class="frame-bar"><span class="frame-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-addr">${LOCK}<span>${addr}</span></span><span class="tag">${tag}</span>${zoom ? `<a class="zoom-btn" href="${zHref(zoom)}" aria-label="Enlarge this screen picture">${EXPAND}</a>` : ""}</div>`;

const FEAT_W = [640, 760, 1040, 1280, 1520];
const FEAT_SIZES = "(max-width:1000px) min(640px, 90vw), (max-width:1239px) 520px, (max-width:1439px) 640px, 760px";
const WIN_SIZES = "(max-width:720px) 92vw, (max-width:888px) 640px, (max-width:1066px) 800px, (max-width:1244px) 960px, (max-width:1311px) 1120px, 1180px";
const WORK_SIZES = "(max-width:720px) 92vw, (max-width:888px) 640px, (max-width:1066px) 800px, 960px";

/* ---------- shared parts ---------- */
const headScript = `<script>
/* runs before the first paint: marks JS, and names the screen a visitor left from so the tour's frame can shrink back into it */
(function(){var d=document,h=d.documentElement;h.classList.add('js');
/* arriving at a place (an address with #, or back from another page): the page stands there at once. The slow scroll is for links inside the page only */
try{var n=performance.getEntriesByType('navigation')[0];if(location.hash.length>1||(n&&n.type==='back_forward')){h.style.scrollBehavior='auto';addEventListener('load',function(){setTimeout(function(){h.style.scrollBehavior='';},600);});}}catch(e){}
try{var id=sessionStorage.getItem('ogos-stage');if(id&&/^[a-z0-9-]+$/.test(id)&&/\\/tour_/.test(d.referrer)){var s=d.createElement('style');s.id='vt-stage';s.textContent='#'+id+'{view-transition-name:og-stage}';d.head.appendChild(s);}}catch(e){}
addEventListener('pagereveal',function(e){var done=function(){var s=d.getElementById('vt-stage');if(s)s.remove();var m=d.querySelectorAll('[style*="view-transition-name"]');for(var i=0;i<m.length;i++)m[i].style.viewTransitionName='';};
if(e.viewTransition)e.viewTransition.finished.then(done,done);else done();});})();
</script>`;

/* The card a chat app or a social site shows for a pasted link. The picture's address must be a full one, on the live host.
   The AI tag is drawn into the picture itself (place-photos gets it that way), because no page text travels with it.
   The page address in the card is the one the page is really served at (/os, /os/reps, /os/investors): the short forms
   on the live host are redirects to these (vercel.json). */
const LIVE = "https://os.oggroupholdingsllc.com";
const SHARE = fs.existsSync(path.join(REPO, "os/assets/img/site/photos/share-1200.jpg")) ? `${LIVE}${P}share-1200.jpg?v=${hash("os/assets/img/site/photos/share-1200.jpg")}` : "";
const shareTags = ({ title, desc, url }) => SHARE ? `
<meta property="og:type" content="website">
<meta property="og:site_name" content="OG OS">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${LIVE}${url}">
<meta property="og:image" content="${SHARE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A small white house at dusk with its porch light on. AI-generated image, not a real property.">
<meta name="twitter:card" content="summary_large_image">` : "";

const head = ({ title, desc, expect, preloads, url }) => `<!doctype html>
<html lang="en" data-photos="${PHOTOS}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="robots" content="noindex">${shareTags({ title, desc, url })}
<meta name="theme-color" content="#0C1320">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
${headScript}
<link rel="expect" href="#${expect}" blocking="render">
<link rel="preload" as="font" type="font/woff2" href="/os/assets/fonts/1a13692de773.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/os/assets/fonts/455de4a0e754.woff2" crossorigin>
<link rel="preload" as="image" type="image/webp" href="${B}og-mark.webp">
${preloads}
<link rel="stylesheet" href="/os/assets/css/site.css?v=${hash("os/assets/css/site.css")}">
</head>`;

const nav = (home) => `<header class="nav">
  <div class="wrap">
    <a class="brand" href="${home ? "#top" : "/os/"}" aria-label="OG OS, home">
      <span class="brand-mark"><img class="e" src="${B}og-mark.webp" alt="" width="560" height="385"><span class="sheen"><i></i></span></span>
      <span class="brand-name e e-nav">OG OS</span>
    </a>
    <nav class="nav-links" aria-label="Main">
      <a class="link e e-nav" href="${home ? "" : "/os/"}#tours">Tours</a>
      <a class="link e e-nav" href="${home ? "" : "/os/"}#features">What it does</a>
      <a class="link e e-nav" href="${home ? "" : "/os/"}#join">Join</a>
      <span class="signin e e-nav"><a class="btn btn--ghost" href="https://www.ogdeals.company/login">Sign in</a><small class="opens">Opens ogdeals.company</small></span>
    </nav>
  </div>
</header>`;

const footer = (home) => `<footer class="foot">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="brand" href="${home ? "#top" : "/os/"}" aria-label="OG OS, ${home ? "back to top" : "home"}"><span class="brand-mark"><img src="${B}og-mark.webp" alt="" width="560" height="385" loading="lazy"></span><span class="brand-name">OG OS</span></a>
      <p class="label">By OG Group Holdings LLC</p>
      <p class="small">The app lives at ogdeals.company. OG Group is not a real estate broker or agent.</p>
      <p class="small">Contact: <a class="inline" href="mailto:${EMAIL}">${EMAIL}</a></p>
    </div>
    <div class="foot-notes">
      <p><b>Photographs.</b> ${AI_BODY}</p>
      <p><b>Sample data.</b> ${SAMPLE_BODY}</p>
      <p><b>Market figures.</b> ${FIGURES_BODY}</p>
      <p class="t-tmp"><b>Preview note.</b> The photographs in this preview are temporary stand-ins. They are replaced by the AI series before the site goes live.</p>
    </div>
    <div class="foot-base">
      <p class="small">© 2026 OG Group Holdings LLC. Other names and logos belong to their owners.</p>
      <p class="small foot-links"><a href="https://www.ogdeals.company/legal/terms">Terms</a><a href="https://www.ogdeals.company/legal/workspace">Business Workspace Terms</a><a href="https://www.ogdeals.company/legal/privacy">Privacy</a><span class="opens">Open ogdeals.company</span></p>
    </div>
  </div>
</footer>`;

/* ---------- a feature chapter with a camera ---------- */
/* pbase: a base picture of its own for phones (a phone-wide capture of the same screen; data-cam "p" holds its framings and, as "ar",
   the shape of the frame on phones, site.js setCams()). A close-up that would cut its lines at the frame's edge on a phone gets one.
   chipAt: where the note stands on wide windows when the lower right corner holds something to read ("mid" = beside the panel's button).
   zoom: the key of this screen in Z: the frame then opens the enlarged view. */
const chapter = ({ id, flip, label, h3, body, cam, base, pbase, detail, phone, chip, chipAt, addr, alt, scene, go, tag, zoom, extra = "" }) => `
      <div class="feat${flip ? " feat--flip" : ""} rv">
        <div class="feat-text">
          <span class="rule r-draw"></span>
          <p class="label r-rise" style="--i:1">${label}</p>
          <h3><span class="line" style="--i:2"><span>${h3[0]}</span></span><span class="line" style="--i:3"><span>${h3[1]}</span></span></h3>
          ${body}
          <a class="go r-rise" style="--i:6" href="${go ? go.href : sceneHref(scene)}"${go ? "" : ` data-scene="admin:${scene}"`}>${go ? go.text : "See it in the Admin tour"} ${ARROW}</a>
        </div>
        <div class="feat-shot r-screen" style="--i:2">
          <div class="frame" id="f-${id}"${zoom ? zAttr(zoom, addr, tag) : ""}>
            ${bar(addr, tag, zoom)}
            <div class="frame-view"${cam.p && cam.p.ar ? ` style="--p-ar:${cam.p.ar.join("/")}"` : ""}><div class="settle"><div class="cam" data-cam='${JSON.stringify(cam)}'>
              ${pbase
    ? `<picture>${sources(S, pbase.slot, pbase.ws || [720, 1080], "92vw", `media="(max-width:640px)" width="${pbase.w}" height="${pbase.h}" `)}${sources(S, base.slot, FEAT_W, FEAT_SIZES)}<img class="base" src="${S}${base.slot}-1280.webp${ver(S)}" alt="${alt}" width="${base.w}" height="${base.h}" loading="lazy"></picture>`
    : pic({ base: S, slot: base.slot, ws: FEAT_W, sizes: FEAT_SIZES, alt, w: base.w, h: base.h, cls: "base", fb: 1280 })}
              ${pic({ base: S, slot: detail.slot, ws: FEAT_W, sizes: FEAT_SIZES, alt: "", w: 1520, h: 950, cls: "detail", fb: 1280, attrs: `data-for="desk" data-box="${cam.to.join(",")}"` })}${phone ? `
              ${pic({ base: S, slot: phone.slot, ws: [720, 1080], sizes: "90vw", alt: "", w: 1080, h: 675, cls: "detail", fb: 720, attrs: `data-for="phone" data-box="${cam.phone.join(",")}"` })}` : ""}
            </div></div></div>
            <span class="cam-note chip${chipAt ? ` cam-note--${chipAt}` : ""}">${chip}</span>
          </div>${extra}
        </div>
      </div>`;

const layer = (name, alt, on) => `<div class="layer${on ? " on" : ""}"${on ? "" : ' aria-hidden="true"'}><picture>${sources(S, `field-${name}-phone`, [700, 1050], "90vw", 'media="(max-width:640px)" width="653" height="648" ')}${sources(S, `field-${name}`, FEAT_W, FEAT_SIZES)}<img src="${S}field-${name}-1280.webp?v=${PV}" alt="${alt}" width="1280" height="736" loading="lazy"></picture></div>`;

/* =====================================================================  MAIN PAGE  */
const heroW = [1440, 1920, 2880];
// phones show the same 16:9 hero in a band that is 38% of the screen high (290px at least): the photo is 1.78 x that wide
const PHONE_HERO_SIZES = "max(516px, 68vh)";
/* a hero's 3840 file is optional: named only when tools/place-photos.mjs has written it (it adds or drops the entry in the page by itself too) */
const has3840 = (slot) => ["avif", "webp"].every((f) => fs.existsSync(path.join(REPO, `os/assets/img/site/photos/${slot}-3840.${f}`)));
const mainHeroW = has3840("hero") ? [...heroW, 3840] : heroW, repsHeroW = has3840("reps-hero") ? [...heroW, 3840] : heroW;
/* The film (os/assets/film/): hd = 60 frames a second, sd = 30 frames for phones and small windows, cc = the narration as captions.
   The length shown on the button is read from the captions' note line, so it cannot drift from the file. */
const filmFile = (f) => `/os/assets/film/${f}?v=${hash(`os/assets/film/${f}`)}`;
const FILM = { hd: filmFile("og-os-film-1080p60.mp4"), sd: filmFile("og-os-film-1080p30.mp4"), cc: filmFile("og-os-film.en.vtt") };
const FILM_LEN = (/\((\d+:\d\d)\)/.exec(fs.readFileSync(path.join(REPO, "os/assets/film/og-os-film.en.vtt"), "utf8")) || [])[1];
if (!FILM_LEN) throw new Error("os/assets/film/og-os-film.en.vtt: its NOTE line must give the film's length, like (2:55)");
const FILM_SAY = `${+FILM_LEN.split(":")[0]} minutes ${+FILM_LEN.split(":")[1]} seconds, with sound`;
const PLAY = `<svg class="film-ic" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.2 1.6v10.8L12.4 7z" fill="currentColor"/></svg>`;
const index = `${head({
  title: "OG OS · One app to run your wholesale business",
  desc: "OG OS is one app for a wholesale real estate business: leads, calls, deals and buyers in one place. Take the three tours.",
  expect: "tours",
  url: "/os",
  preloads: `<link rel="preload" as="image" type="image/avif" imagesrcset="${set(P, "hero", mainHeroW, "avif")}" imagesizes="max(108vw, 177.78vh)" media="(min-width:641px)" fetchpriority="high">
<link rel="preload" as="image" type="image/avif" imagesrcset="${set(P, "hero", mainHeroW, "avif")}" imagesizes="${PHONE_HERO_SIZES}" media="(max-width:640px)" fetchpriority="high">`,
})}
<body>
<a class="skip" href="#main">Skip to content</a>

<!-- ENTRY: two doors of night, the mark as the seal. Removed from the page when it has played. -->
<div class="entry" aria-hidden="true">
  <div class="door door--l"><span class="door-glow"></span><span class="door-edge"></span></div>
  <div class="door door--r"><span class="door-glow"></span><span class="door-edge"></span></div>
  <div class="entry-mark"><div class="entry-mark-in"><img src="${B}og-mark.webp" alt="" width="560" height="385"><span class="sheen"><i></i></span></div></div>
  <div class="entry-title">OG OS<small>BY OG GROUP HOLDINGS LLC</small></div>
</div>

${nav(true)}

<main id="main">
  <!-- HERO -->
  <section class="hero" id="top">
    <div class="hero-photo e"><picture>${sources(P, "hero", mainHeroW, PHONE_HERO_SIZES, 'media="(max-width:640px)" ')}${sources(P, "hero", mainHeroW, "max(108vw, 177.78vh)")}<img src="${P}hero-1920.webp?v=${QV}" alt="AI-generated image: a small house at dusk with warm light in its windows" width="2880" height="1620" fetchpriority="high"></picture></div>
    <div class="hero-scrim"></div>
    <div class="wrap">
      <span class="rule e"></span>
      <p class="label e">OG OS <b>· by OG Group Holdings LLC</b></p>
      <h1 class="d-xl e"><span class="line"><span>One app</span></span><span class="line"><span>to run your</span></span><span class="line"><span>wholesale business.</span></span></h1>
      <p class="lead e">Leads, calls, deals and buyers in one place.</p>
      <!-- THE FILM is the first thing to press (the owner's decision of 22 Dec 2026). film.js opens it in a dialog; without the
           script the button is a link to the file. Files: os/assets/film/ (tools/README.md, "The film"). -->
      <div class="cta cta--film">
        <a class="btn btn--gold e film-btn" href="${FILM.sd}" data-film='${JSON.stringify(FILM)}' aria-haspopup="dialog"><span class="film-l">${PLAY}Watch the film</span><span class="film-dur" aria-label="${FILM_SAY}">${FILM_LEN}</span></a>
        <a class="btn btn--ghost e" href="#tours">See the three tours ${ARROW}</a>
        <a class="link e" href="#join">How to join</a>
      </div>
      <span class="tag tag--in e"><span class="t-ai"><span>AI-generated image.</span> <span>Not a real property.</span></span><span class="t-tmp">Temp photo. Final: AI image.</span></span>
    </div>
  </section>

  <!-- THE LIT WINDOW: the real app, right under the fold. Picture slot: window (tools/site-map.json). Phones show the same whole
       screen, like the tours do, and a tap opens it large (the owner's decision of 22 Dec 2026: never a cut piece of a screen). -->
  <section class="window" aria-label="The app">
    <div class="wrap">
      <div class="frame e" id="f-window"${zAttr("lobby", "ogdeals.company/admin")}>
        ${bar("ogdeals.company/admin", undefined, "lobby")}
        <div class="frame-view"><div class="settle"><picture>${sources(S, "window", [640, 800, 960, 1120, 1180, 1280, 1600, 1920, 2240, 2360], WIN_SIZES)}<img class="base" src="${S}window-1280.webp?v=${PV}" alt="The Lobby screen of OG OS: today's numbers and the goals for the week and the month" width="1280" height="808"></picture></div></div>
      </div>
      <div class="note e">${ZHINT}<p class="small">${SAMPLE_SHORT}</p></div>
    </div>
  </section>

  <!-- 01 THE TOURS. The line "N screens · about M minutes" comes from the tours themselves (tools/manifests/_tours.json, written by build-tours). -->
  <section class="sec" id="tours">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">01</span> <b>/ 04 ·</b> The tours</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>One app.</span></span><span class="line" style="--i:3"><span>Three ways in.</span></span></h2>
        <p class="lead r-rise" style="--i:5">Walk through the app, screen by screen. Each stop shows what the screen is for and its one main feature.</p>
      </div>
      <div class="tours rv">
${[
  ["admin", "A", "For the business owner", "Admin tour", "See your leads, calls, deals and money in one place.", "/os/tour_admin.html", "The Leads Center screen of the Admin side"],
  ["sales", "B", "For sales reps", "Sales Workspace tour", "The app lines up your next call and shows the numbers for it. You talk and save the result.", "/os/tour_sales.html", "The My Workspace screen of the Sales Workspace"],
  ["investor", "C", "For investors", "Investor Portal tour", "Say what you buy. See only the deals that fit.", "/os/tour_investor.html", "The buy box screen of the Investor Portal"],
].map(([k, letter, who, name, text, href, alt], i) => `        <a class="tour r-card" href="${href}" data-tour="${k}" style="--i:${i}"><div class="tour-in">
          <div class="tour-shot ph ph--screen" id="t-${k}"><div class="ph-w"><div class="ph-c"><picture>${sources(S, `card-${k}-full`, [720, 1080, 1600], "(max-width:640px) calc(100vw - 76px), 532px", 'media="(max-width:1000px)" width="1280" height="800" ')}${sources(S, `card-${k}`, [400, 800, 960, 1440], "400px")}<img src="${S}card-${k}-800.webp${ver(S)}" alt="${alt}" width="800" height="500" loading="lazy"></picture></div></div><span class="tag tag--in">Sample data</span></div>
          <div class="tour-body"><p class="label"><span class="num">${letter}</span> <b>· ${who}</b></p><h3 class="d-m">${name}</h3><p>${text}</p>
          <span class="tour-go">Start the ${name} ${ARROW}</span>
          <span class="tour-meta" data-tour-meta="${k}">${tourLine(k)}</span></div></div></a>`).join("\n")}
      </div>
    </div>
  </section>

  <!-- 02 WHAT IT DOES: one chapter per signature feature. Each plays the tour's own move: the screen, then its main feature.
       Camera boxes are data-cam, in CSS px of the picture: lw = picture px across the frame, from / to / phone = [x, y, width] (16:10).
       "to" and "phone" must equal the crops of the matching sharp slots in tools/site-map.json. -->
  <section class="sec" id="features">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">02</span> <b>/ 04 ·</b> What it does</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>Every screen has</span></span><span class="line" style="--i:3"><span>one main job.</span></span></h2>
      </div>
      <div class="feats">
${chapter({
  id: "lobby", label: "Lobby <b>· Admin</b>", h3: ["Your goals, and", "where you stand."], scene: "lobby",
  body: `<p class="r-rise" style="--i:5">The Lobby opens your day. It shows your goals for the day, the week and the month, the count so far and the time left.</p>`,
  cam: { lw: 1280, from: [0, 0, 1280], to: [268, 398, 656], phone: [596, 465, 328] },
  base: { slot: "lobby", w: 1280, h: 1100 }, detail: { slot: "lobby-goal" }, phone: { slot: "lobby-goal-phone" }, zoom: "lobby",
  chip: "The goal, the count, the time left", addr: "ogdeals.company/admin", alt: "The Lobby screen, moving in on the goal cards",
})}
${chapter({
  id: "newcity", flip: true, label: "Market Map <b>· Admin</b>", h3: ["Open a new city", "with one button."], scene: "newcity",
  body: `<p class="r-rise" style="--i:5">Pick a U.S. metro area. The app brings in public figures for every ZIP code in it. Then it gives each ZIP a rent-first grade.</p>
          <ul class="sources r-rise" style="--i:6" aria-label="Where the numbers come from">
            <li><b>HUD</b><span>Rent limits (Small Area Fair Market Rents)</span><i>Once a year</i></li>
            <li><b>U.S. Census Bureau</b><span>Area figures (American Community Survey)</span><i>Once a year</i></li>
            <li><b>Zillow Research</b><span>Home values and rents</span><i>Once a month</i></li>
          </ul>
          <p class="small r-rise" style="--i:6">Nobody types these numbers in. About once a month the app checks each source and recalculates the grades. The grade is a first look from public data. It does not replace walking the street.</p>`,
  /* the screen during a real run (Jacksonville, FL), shown whole since the app's wording change of 22.12. The camera lands on the seven steps:
     the same box as "run" of the Admin tour's new-city scene. Phones land on steps 1 to 6, inside the card. */
  cam: { lw: 1280, from: [0, 0, 1280], to: [250, 443, 640], phone: [267, 483.5, 474] },
  base: { slot: "newcity", w: 1280, h: 910 }, detail: { slot: "newcity-steps" }, phone: { slot: "newcity-steps-phone" }, zoom: "newcity",
  chip: "Each step names its source", addr: "ogdeals.company/admin/market/new-city", alt: "The Open a new city screen during a run, moving in on the seven steps, each with its source and its count",
})}

      <div class="feat rv" data-layers="2200" data-stack="1">
        <div class="feat-text">
          <span class="rule r-draw"></span>
          <p class="label r-rise" style="--i:1">Field Intel <b>· Admin</b></p>
          <h3><span class="line" style="--i:2"><span>One map</span></span><span class="line" style="--i:3"><span>for everything.</span></span></h3>
          <p class="r-rise" style="--i:5">The market research, your leads, sold comps (similar houses sold nearby) and where your buyers want to buy, on one map of your area.</p>
          <div class="toggles r-rise" style="--i:6" role="group" aria-label="What the map shows">
            <button class="tg" type="button" aria-pressed="true">Research</button>
            <button class="tg" type="button" aria-pressed="false">Leads</button>
            <button class="tg" type="button" aria-pressed="false">Comps</button>
            <button class="tg" type="button" aria-pressed="false">Buyer demand</button>
          </div>
          <a class="go r-rise" style="--i:6" href="${sceneHref("fieldmap")}" data-scene="admin:fieldmap">See it in the Admin tour ${ARROW}</a>
        </div>
        <div class="feat-shot r-screen" style="--i:2">
          <div class="frame" id="f-fieldmap"${zAttr("field", "ogdeals.company/admin/map")}>
            ${bar("ogdeals.company/admin/map", undefined, "field")}
            <!-- four pictures of the same map view (slots field-research, field-leads, field-comps, field-investors), in the order of the
                 Admin tour. Each one keeps the layers before it and adds its own, so the map fills up and ends with everything on it.
                 Never zoomed: the map's credit line stays in the picture. -->
            <div class="frame-view layers">
              ${layer("research", "The Field Intel map showing the market research by area", true)}
              ${layer("leads", "The same map with your leads added", false)}
              ${layer("comps", "The same map with sold comps added", false)}
              ${layer("investors", "The same map with every layer on: research, leads, sold comps and where your buyers want to buy", false)}
            </div>
          </div>
        </div>
      </div>
${chapter({
  id: "followups", flip: true, label: "Team Follow-Ups <b>· Admin</b>", h3: ["Every call", "leaves a trail."], scene: "followups",
  body: `<p class="r-rise" style="--i:5">Who to call back today, what was said on the last call, and the next step.</p>`,
  /* phones: the same screen captured at phone width (pbase), so every line of the call note reads whole. The camera comes down
     from the app's top bar to Dolores Whitcomb's card, which then stands whole in a taller frame. */
  cam: { lw: 1280, from: [0, 0, 1280], to: [242, 623, 704], p: { lw: 390, from: [0, 0, 390], to: [0, 68, 390], ar: [390, 438] } },
  base: { slot: "followups", w: 1280, h: 1300 }, pbase: { slot: "followups-pbase", w: 390, h: 506, ws: [780, 1170] }, detail: { slot: "followups-call" }, zoom: "followups",
  chip: "What happened on the last call", addr: "ogdeals.company/rep/follow-ups", alt: "The Team Follow-Ups screen, moving in on what happened on the last call",
})}
      </div>
      <p class="small foot-fig rv"><span class="r-fade" style="display:block">Market figures: ${FIGURES_BODY}</span></p>
    </div>
  </section>

  <!-- 03 PHOTOS. Slots spread-main, spread-detail, spread-wide (tools/place-photos.mjs). No place name beside a house that needs work. -->
  <section class="sec" id="place">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">03</span> <b>/ 04 ·</b> Where it comes from</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>Built for houses</span></span><span class="line" style="--i:3"><span>that need work.</span></span></h2>
      </div>
      <div class="band rv">
        ${photo({ slot: "spread-main", ws: [860, 1280, 1720], sizes: "(max-width:1000px) 90vw, min(856px, 60vw)", alt: "AI-generated image: a small two-story wooden house that needs work, with its porch light on at dusk", w: 1720, h: 1075, i: 0 })}
        ${photo({ slot: "spread-detail", ws: [420, 840, 1260], sizes: "(max-width:1000px) 38vw, min(432px, 31vw)", alt: "AI-generated image: an old brass key in the lock of a wooden front door", w: 1260, h: 1575, i: 2 })}
        <p class="lead band-line r-rise" style="--i:5">The method behind the app is rent first: how does the rent compare with the price? The numbers give a first look. Then you walk the house.</p>
        ${photo({ slot: "spread-wide", ws: [640, 1280, 1920], sizes: "(max-width:1000px) 96vw, min(636px, 45vw)", alt: "AI-generated image: a quiet street of modest houses at dusk with a few lit windows", w: 1920, h: 1080, i: 4 })}
      </div>
    </div>
  </section>

  <!-- THE TOURS AGAIN, one row, for the visitor who scrolled past -->
  <section class="sec sec--again" aria-label="The tours again">
    <div class="wrap">
      <div class="again rv">
        <p class="label r-rise">The three tours</p>
        <a class="go r-rise" style="--i:1" href="/os/tour_admin.html">Admin tour ${ARROW}</a>
        <a class="go r-rise" style="--i:2" href="/os/tour_sales.html">Sales Workspace tour ${ARROW}</a>
        <a class="go r-rise" style="--i:3" href="/os/tour_investor.html">Investor Portal tour ${ARROW}</a>
      </div>
    </div>
  </section>

  <!-- 04 JOIN CHOOSER (texts: council/05, section 4, word for word) -->
  <section class="sec paper" id="join">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">04</span> <b>/ 04 ·</b> Join</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>How do you want to join?</span></span></h2>
      </div>
      <div class="join rv">
        <article class="jcard r-card" style="--i:0">
          ${photo({ slot: "join-owner", ws: [420, 840, 1260], sizes: "(max-width:1000px) min(560px, 90vw), 420px", alt: "AI-generated image: a desk at night with a lamp, a closed laptop and a ring of keys", w: 1260, h: 709, ticks: false })}
          <p class="label"><span class="num">A</span> <b>· Wholesale business owner</b></p><h3 class="d-m">Run your wholesale business</h3>
          <p>Get a private workspace for your leads, calls, deals and buyers. Apply in one minute. We review every request by hand.</p>
          <a class="btn btn--ink" href="https://www.ogdeals.company/join">Request your workspace ${ARROW}</a>
          <div class="jcard-foot"><p class="small">Free during early access. Your data stays yours.</p><span class="opens">Opens ogdeals.company</span></div>
        </article>
        <article class="jcard r-card" style="--i:1">
          ${photo({ slot: "join-investor", ws: [420, 840, 1260], sizes: "(max-width:1000px) min(560px, 90vw), 420px", alt: "AI-generated image: three modest houses side by side at dusk, each with a lit window", w: 1260, h: 709, ticks: false })}
          <p class="label"><span class="num">B</span> <b>· Investor</b></p><h3 class="d-m">Buy houses as an investor</h3>
          <p>For people and companies that buy houses with their own money. The OG investor network is by invitation.</p>
          <a class="btn btn--ink" href="/os/investors.html">See how it works ${ARROW}</a>
          <div class="jcard-foot"><p class="small">${INVEST_SMALL}</p><span class="opens">Opens a page on this site</span></div>
        </article>
        <article class="jcard r-card" style="--i:2">
          ${photo({ slot: "join-rep", ws: [420, 840, 1260], sizes: "(max-width:1000px) min(560px, 90vw), 420px", alt: "AI-generated image: a desk by a window at dusk with a headset on a notepad and a small lamp", w: 1260, h: 709, ticks: false })}
          <p class="label"><span class="num">C</span> <b>· Sales rep for OG Group</b></p><h3 class="d-m">Become an OG sales rep</h3>
          <p>Call property owners for OG Group as an independent contractor. Pay is commission only, paid when a deal closes.</p>
          <a class="btn btn--ink" href="/os/reps.html">Apply as a sales rep ${ARROW}</a>
          <div class="jcard-foot"><p class="small">Not a job offer. No income is promised. OG Group is a new business.</p><span class="opens">Opens a page on this site</span></div>
        </article>
      </div>
      <div class="join-after rv"><p class="r-rise">Not sure? Email us at <a class="inline" href="mailto:${EMAIL}">${EMAIL}</a>.</p>
        <img class="lockup-full r-fade" style="--i:2" src="${B}og-group-name-528.webp" srcset="${B}og-group-name-352.webp 2x, ${B}og-group-name-528.webp 3x" alt="OG Group" width="176" height="94" loading="lazy"></div>
    </div>
  </section>
</main>

${footer(true)}

<!-- TOUR DATA: the numbers on the tour cards and the deep links of the chapters, as the tours were last built
     (tools/manifests/_tours.json). The same values are already written into the page above; site.js keeps them in step.
     scenes: the scene id of the Admin tour that each chapter links to (the part after # in the tour address; null = the tour's start). -->
<script type="application/json" id="tour-data">
{
  "admin":    { "screens": ${tourNum("admin", "screens")}, "minutes": ${tourNum("admin", "minutes")}, "scenes": ${JSON.stringify(Object.fromEntries(Object.keys(SCENES).map((k) => [k, sceneId(k)])))} },
  "sales":    { "screens": ${tourNum("sales", "screens")}, "minutes": ${tourNum("sales", "minutes")} },
  "investor": { "screens": ${tourNum("investor", "screens")}, "minutes": ${tourNum("investor", "minutes")} }
}
</script>
<script src="/os/assets/js/zoom.js?v=${hash("os/assets/js/zoom.js")}"></script>
<script src="/os/assets/js/site.js?v=${hash("os/assets/js/site.js")}"></script>
<script src="/os/assets/js/film.js?v=${hash("os/assets/js/film.js")}" defer></script>
</body>
</html>
`;

/* =====================================================================  SALES REP PAGE  */
const field = (id, label, input, opt, hint) => `<div class="field"><label for="${id}">${label}${opt ? ' <span class="hint">(optional)</span>' : ""}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
const reps = `${head({
  title: "Become an OG sales rep · OG OS",
  desc: "Call property owners for OG Group as an independent contractor. Pay is commission only, paid when a deal closes. No income is promised.",
  expect: "work",
  url: "/os/reps",
  preloads: `<link rel="preload" as="image" type="image/avif" imagesrcset="${set(P, "reps-hero", repsHeroW, "avif")}" imagesizes="max(112vw, 125vh)" fetchpriority="high">`,
})}
<body>
<a class="skip" href="#main">Skip to content</a>

${nav(false).replace(/ e e-nav| class="e"/g, "").replace(/class="link"/g, 'class="link"')}

<main id="main">
  <!-- HERO. Photo slot reps-hero. The rep form mode is data-rep-form on this section's parent: see #apply. -->
  <section class="hero hero--reps rv" id="top">
    <div class="hero-photo r-fade"><picture>${sources(P, "reps-hero", repsHeroW, "max(112vw, 125vh)")}<img src="${P}reps-hero-1920.webp?v=${QV}" alt="AI-generated image: a small home office corner at dusk with a lamp on and a headset on a notepad" width="2880" height="1620" fetchpriority="high"></picture></div>
    <div class="hero-scrim"></div>
    <div class="wrap">
      <span class="rule r-draw"></span>
      <p class="label r-rise" style="--i:1">For OG Group <b><i class="dot">· </i>not part of the software offer</b></p>
      <h1 class="d-xl"><span class="line" style="--i:2"><span>Become an</span></span><span class="line" style="--i:3"><span>OG sales rep</span></span></h1>
      <div class="cta r-rise" style="--i:5"><a class="btn btn--ghost" href="#apply">Go to the form</a></div>
    </div>
    <span class="tag tag--in r-fade" style="--i:6"><span class="t-ai"><span>AI-generated image.</span> <span>Not a real place.</span></span><span class="t-tmp">Temp photo. Final: AI image.</span></span>
  </section>

  <!-- THE PLAIN WORDS (council/05, section 4, word for word, in three short paragraphs) -->
  <section class="sec" id="role">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">01</span> <b>/ 03 ·</b> The role</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>In plain words.</span></span></h2>
      </div>
      <div class="inwords rv">
        <div class="inwords-text">
          <p class="lead r-rise" style="--i:0">You call owners of houses in the Cleveland area, learn about the house and the owner's plans, and keep in touch. You work in the OG OS Sales Workspace, with a script on screen.</p>
          <p class="lead r-rise" style="--i:1">You are an independent contractor, not an employee. There is no salary and no hourly pay. You earn a commission only when a deal you worked on closes. Some deals never close, and we cannot promise any income.</p>
          <p class="lead r-rise" style="--i:2">OG Group is a new business. We read every application and reply by email.</p>
        </div>
        <ul class="facts r-rise" style="--i:3" aria-label="The four facts">
          <li><span class="num">01</span>Independent contractor</li>
          <li><span class="num">02</span>Commission only</li>
          <li><span class="num">03</span>Paid when a deal closes</li>
          <li><span class="num">04</span>No income is promised</li>
        </ul>
      </div>
    </div>
  </section>

  <!-- WHERE YOU WORK. Picture slot reps-workspace (tools/site-map.json): the whole screen at every width; a tap opens it large -->
  <section class="sec" id="work" style="padding-top:0">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">02</span> <b>/ 03 ·</b> Where you work</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>The Sales Workspace.</span></span></h2>
        <p class="lead r-rise" style="--i:4">The app lines up the next call and shows the script. You talk and save the result.</p>
      </div>
      <div class="work rv">
        <div class="work-shot r-screen">
          <div class="frame" id="f-work"${zAttr("workspace", "ogdeals.company/rep")}>
            ${bar("ogdeals.company/rep", undefined, "workspace")}
            <div class="frame-view"><div class="settle"><picture>${sources(S, "reps-workspace", [640, 800, 960, 1280, 1600, 1920], WORK_SIZES)}<img class="base" src="${S}reps-workspace-1280.webp?v=${PV}" alt="The My Workspace screen of the Sales Workspace: today's numbers and the next lead to call" width="1280" height="800" loading="lazy"></picture></div></div>
          </div>
        </div>
        <div class="under r-fade" style="--i:8">${ZHINT}<p class="small">${SAMPLE_SHORT}</p>
          <a class="go" href="/os/tour_sales.html">Take the Sales Workspace tour ${ARROW}</a></div>
      </div>
    </div>
  </section>

  <!-- THE FORM. No server: it writes an email in the visitor's own email app (mailto). Without JavaScript the browser does the same
       through the form's mailto action. Nothing typed here is ever put in a web address that is sent to a server. -->
  <section class="sec paper" id="apply">
    <div class="wrap">
      <div class="sheet">
        <div class="head rv">
          <span class="rule r-draw"></span>
          <p class="label r-rise" style="--i:1"><span class="num">03</span> <b>/ 03 ·</b> Your details</p>
          <h2 class="d-l"><span class="line" style="--i:2"><span>Send your</span></span><span class="line" style="--i:3"><span>application.</span></span></h2>
          <p class="lead r-rise" style="--i:5">Fill in the form. Your own email app then opens with your answers, and you send the email yourself. This site does not keep what you type here.</p>
        </div>
        <form class="form rv" id="rep-form" action="mailto:${EMAIL}" method="post" enctype="text/plain" data-to="${EMAIL}">
          <div class="r-rise" style="display:grid;gap:var(--s-5)">
          ${field("f-name", "Full name", `<input id="f-name" name="name" type="text" autocomplete="name" required maxlength="80">`)}
          <div class="field-row">
            ${field("f-email", "Email", `<input id="f-email" name="email" type="email" autocomplete="email" required maxlength="120">`)}
            ${field("f-phone", "Phone", `<input id="f-phone" name="phone" type="tel" autocomplete="tel" maxlength="30">`, true)}
          </div>
          ${field("f-place", "City, state and country", `<input id="f-place" name="place" type="text" required maxlength="100">`)}
          <div class="field-row">
            ${field("f-zone", "Time zone", `<input id="f-zone" name="zone" type="text" maxlength="40" placeholder="For example: Eastern Time">`, true)}
            ${field("f-hours", "Hours free per week", `<input id="f-hours" name="hours" type="number" inputmode="numeric" min="1" max="80">`, true)}
          </div>
          ${field("f-exp", "Experience with phone sales", `<textarea id="f-exp" name="experience" maxlength="400" rows="3"></textarea>`, true, "A few lines are enough.")}
          <fieldset class="field"><legend>Do you hold a real estate license?</legend>
            <div class="radios">
              <label class="check"><input type="radio" name="license" value="no"> No</label>
              <label class="check"><input type="radio" name="license" value="yes"> Yes</label>
              <label class="vh" for="f-lic">Which state</label><input id="f-lic" name="license_state" type="text" maxlength="40" placeholder="If yes, which state" style="flex:1 1 200px">
            </div>
          </fieldset>
          ${field("f-heard", "How did you hear about us?", `<input id="f-heard" name="heard" type="text" maxlength="100">`, true)}
          ${field("f-msg", "Message", `<textarea id="f-msg" name="message" maxlength="600" rows="4"></textarea>`, true)}
          <div class="checks">
            <label class="check"><input type="checkbox" name="adult" value="yes" required> <span>I am 18 or older.</span></label>
            <label class="check"><input type="checkbox" name="agree" value="yes" required> <span>I agree that OG Group Holdings LLC may use these details to review my application and contact me about it by email or phone. See the <a class="inline" href="https://www.ogdeals.company/legal/privacy">Privacy Policy</a> (opens ogdeals.company).</span></label>
            <label class="check"><input type="checkbox" name="texts" value="yes"> <span>You may also text me about my application. Message and data rates may apply. Reply STOP to opt out. <span class="hint">(optional)</span></span></label>
          </div>
          <div class="send">
            <div class="send-row"><button class="btn btn--ink" type="submit">Write the email ${ARROW}</button><button class="btn btn--ghost" type="button" id="rep-copy">Copy my answers</button></div>
            <p class="says">This opens your email app. Nothing is sent until you press send.</p>
            <p class="form-status" id="rep-status" role="status" aria-live="polite" hidden></p>
            <p class="small">Sending this form is not a job offer or a contract. Pay is commission only. No income is promised.</p>
            <p class="small">The email goes to ${EMAIL}. We read every application and reply by email.</p>
          </div>
          </div>
        </form>
      </div>
    </div>
  </section>
</main>

${footer(false)}

<script src="/os/assets/js/zoom.js?v=${hash("os/assets/js/zoom.js")}"></script>
<script src="/os/assets/js/site.js?v=${hash("os/assets/js/site.js")}"></script>
</body>
</html>
`;

/* =====================================================================  INVESTOR PAGE
   The owner's decision of 22 Dec 2026: the app's old public investor page is not shown anywhere on this site. This page takes its
   place: what the network is, how it works on four real portal screens, the house, what it costs, and a way to ask for an
   invitation by email. Sign in stays on the app. Wording: council/05-trust-legal-copy.md (sections 3 and 4b) and the portal's own
   "How it works" texts. The fee and the days to cancel come from tools/copy.mjs. */
const invScene = (id) => `/os/tour_investor.html${TOURS.investor && (TOURS.investor.scenes || []).some((x) => x.id === id) ? "#" + id : ""}`;
const invGo = (id) => ({ href: invScene(id), text: "See it in the Investor Portal tour" });
const invHeroW = has3840("investors-hero") ? [...heroW, 3840] : heroW;
const INV_HERO_SIZES = "max(100vw, 178vh)";   // the hero fills the first screen: a 16:9 photo is 1.78 x the screen height wide
const investors = `${head({
  title: "For investors · OG OS",
  desc: "The OG investor network is for people and companies that buy houses with their own money. Say what you buy, see the deals that fit, check the numbers and decide. By invitation.",
  expect: "network",
  url: "/os/investors",
  preloads: `<link rel="preload" as="image" type="image/avif" imagesrcset="${set(P, "investors-hero", invHeroW, "avif")}" imagesizes="${INV_HERO_SIZES}" fetchpriority="high">`,
})}
<body>
<a class="skip" href="#main">Skip to content</a>

${nav(false).replace(/ e e-nav| class="e"/g, "")}

<main id="main">
  <!-- HERO. Photo slot investors-hero (the house stands in the right half of the picture, the words on the open sky). -->
  <section class="hero hero--reps hero--inv rv" id="top">
    <div class="hero-photo r-fade"><picture>${sources(P, "investors-hero", invHeroW, INV_HERO_SIZES)}<img src="${P}investors-hero-1920.webp?v=${QV}" alt="AI-generated image: a small white house at dusk with its porch light on and a path to the door" width="2880" height="1620" fetchpriority="high"></picture></div>
    <div class="hero-scrim"></div>
    <div class="wrap">
      <span class="rule r-draw"></span>
      <p class="label r-rise" style="--i:1">For investors <b><i class="dot">· </i>by invitation</b></p>
      <h1 class="d-xl"><span class="line" style="--i:2"><span>See the numbers.</span></span><span class="line" style="--i:3"><span>You decide.</span></span></h1>
      <p class="lead r-rise" style="--i:4">For people and companies that buy houses with their own money.</p>
      <div class="cta r-rise" style="--i:5"><a class="btn btn--gold" href="#invite">Ask for an invitation ${ARROW}</a><a class="btn btn--ghost" href="/os/tour_investor.html">Take the tour</a></div>
    </div>
    <span class="tag tag--in r-fade" style="--i:6"><span class="t-ai"><span>AI-generated image.</span> <span>Not a real property.</span></span><span class="t-tmp">Temp photo. Final: AI image.</span></span>
  </section>

  <!-- 01 THE PLAIN WORDS -->
  <section class="sec" id="network">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">01</span> <b>/ 05 ·</b> The network</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>In plain words.</span></span></h2>
      </div>
      <div class="inwords rv">
        <div class="inwords-text">
          <p class="lead r-rise" style="--i:0">The OG investor network is for people and companies that buy houses directly, with their own money. It is by invitation.</p>
          <p class="lead r-rise" style="--i:1">You say what you buy. Your home screen shows the deals that fit, and the Deal Board holds every approved deal. A person at OG reviews each deal before it goes out. You see the price, the repair estimate and the estimated value after repairs.</p>
          <p class="lead r-rise" style="--i:2">The numbers are estimates. You check them, you walk the house, and you decide. OG Group does not manage anyone's money.</p>
        </div>
        <ul class="facts r-rise" style="--i:3" aria-label="The four facts">
          <li><span class="num">01</span>By invitation</li>
          <li><span class="num">02</span>Free to join and to look</li>
          <li><span class="num">03</span>A ${RESERVE_FEE} fee only when you reserve a deal</li>
          <li><span class="num">04</span>${CANCEL_DAYS} days to cancel and get the fee back</li>
        </ul>
      </div>
    </div>
  </section>

  <!-- 02 HOW IT WORKS: four real screens of the Investor Portal, each with the tour's own move (the screen, then its main feature).
       Camera boxes as on the main page: "to" and "phone" equal the crops of the sharp slots inv-* in tools/site-map.json. -->
  <section class="sec" id="how" style="padding-top:0">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">02</span> <b>/ 05 ·</b> How it works</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>How it works,</span></span><span class="line" style="--i:3"><span>screen by screen.</span></span></h2>
      </div>
      <div class="feats">
${chapter({
  id: "inv-buybox", label: "My Buy Box <b>· Investor Portal</b>", h3: ["Say what", "you buy."], go: invGo("buy-box"),
  body: `<p class="r-rise" style="--i:5">Your buy box is what you want to buy: the areas, the price range, the kind of house and your plan. You can change it whenever you like.</p>`,
  /* phones: the form captured at phone width (pbase): one field under the other, each whole. The camera comes down from the card's
     top to the rows from ZIP codes to the price range. */
  cam: { lw: 1280, from: [0, 0, 1280], to: [140, 78, 1000], p: { lw: 390, from: [0, 0, 390], to: [0, 156, 390], ar: [390, 438] } },
  base: { slot: "inv-buybox", w: 1280, h: 800 }, pbase: { slot: "inv-buybox-pbase", w: 390, h: 594, ws: [780, 1170] }, detail: { slot: "inv-buybox-form" }, zoom: "inv-buybox",
  chip: "Areas, price range, kind of house, plan", addr: "ogdeals.company/portal/investor", alt: "The My Buy Box screen of the Investor Portal, moving in on the form: markets, ZIP codes, property types, strategy and price range, all filled in",
  extra: `
          ${ZHINT}`,
})}
${chapter({
  id: "inv-deals", flip: true, label: "My Deals <b>· Investor Portal</b>", h3: ["Only deals", "that fit."], go: invGo("my-deals"),
  body: `<p class="r-rise" style="--i:5">Your home screen lists the deals that fit your buy box, each with its match score. Every approved deal is also on the Deal Board. OG's review is not a guarantee: check the deal yourself.</p>`,
  cam: { lw: 1280, from: [0, 0, 1280], to: [762, 168.5, 440], phone: [766, 217, 368] },
  base: { slot: "inv-deals", w: 1280, h: 800 }, detail: { slot: "inv-deals-list" }, phone: { slot: "inv-deals-list-phone" }, zoom: "inv-deals",
  chip: "Matched to your buy box", addr: "ogdeals.company/portal/investor", alt: "The My Deals screen of the Investor Portal: a market map beside three deals matched to the investor, moving in on the list of matched deals",
  extra: `
          <p class="credit r-fade" style="--i:6">Map data ©2026 Google</p>`,
})}
${chapter({
  id: "inv-research", label: "Deal research <b>· Investor Portal</b>", h3: ["The numbers", "on one page."], go: invGo("deal-research"), tag: "Sample data · AI images",
  body: `<p class="r-rise" style="--i:5">The price, the estimated value after repairs (ARV), the repair estimate, photos and sold comps (similar houses sold nearby). Before you reserve you see the area and the ZIP code, not the exact address.</p>`,
  /* phones: the page captured at phone width (pbase). The camera comes down from the page's top to the photo, the photo strip and
     the price and ARV, all whole. */
  cam: { lw: 1280, from: [0, 0, 1280], to: [142, 440, 600], p: { lw: 390, from: [0, 0, 390], to: [0, 374, 390], ar: [390, 438] } },
  base: { slot: "inv-research", w: 1280, h: 1060 }, pbase: { slot: "inv-research-pbase", w: 390, h: 812, ws: [780, 1170] }, detail: { slot: "inv-research-numbers" }, zoom: "inv-research",
  chip: "Every number is an estimate", addr: "ogdeals.company/portal/deals", alt: "A deal research page of the Investor Portal: photos of the house and a row of numbers, moving in on the price, the ARV and the repair estimate",
})}
${chapter({
  id: "inv-reserve", flip: true, label: "Reserve <b>· Investor Portal</b>", h3: ["One deal,", "one investor."], go: invGo("reserve"),
  body: `<p class="r-rise" style="--i:5">Reserving holds the deal for you alone while you send the ${RESERVE_FEE} reservation fee. When the payment is confirmed you get the exact address and the wholesaler's contact. You have ${CANCEL_DAYS} days from your payment to cancel and get the fee back.</p>`,
  // the deal page in a 900 px window, taken tall: the camera travels from the sold comps down to the panel. Phones: their own capture (pbase)
  cam: { lw: 900, from: [0, 0, 900], to: [18, 459, 864], p: { lw: 390, from: [0, 0, 390], to: [0, 279, 390] } },
  base: { slot: "inv-reserve", w: 900, h: 1000 }, pbase: { slot: "inv-reserve-pbase", w: 390, h: 523 }, detail: { slot: "inv-reserve-panel" }, zoom: "inv-reserve",
  chip: `${RESERVE_FEE} to reserve · ${CANCEL_DAYS} days to cancel`, chipAt: "mid", addr: "ogdeals.company/portal/deals", alt: "A deal page: the sold comps on a map and in a list, and under them the panel Reserve this deal, with its fee and its refund line",
  // the credit of the comps map: phones show their own capture, which starts under the map, so the credit is left out there (credit--wide)
  extra: `<p class="credit credit--wide r-fade" style="--i:6">Map data ©2026 Google</p>`,
})}
      </div>
      <p class="small foot-fig rv"><span class="r-fade" style="display:block">${SAMPLE_SHORT} ${ASSIGN_BODY}</span></p>
    </div>
  </section>

  <!-- 03 THE HOUSE. Photo slots inv-band-main, ch-walk, inv-band-wide. No place name beside a house. -->
  <section class="sec" id="house" style="padding-top:0">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">03</span> <b>/ 05 ·</b> Step by step</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>From a match</span></span><span class="line" style="--i:3"><span>to the closing.</span></span></h2>
      </div>
      <div class="band rv">
        ${photo({ slot: "inv-band-main", ws: [860, 1280, 1720], sizes: "(max-width:1000px) 90vw, min(856px, 60vw)", alt: "AI-generated image: three modest houses side by side at dusk, each with a lit window", w: 1720, h: 1075, i: 0 })}
        ${photo({ slot: "ch-walk", ws: [640, 960, 1600], sizes: "(max-width:1000px) 38vw, min(432px, 31vw)", alt: "AI-generated image: an empty kitchen with old wooden cabinets and a worn floor, lit from the next room", w: 1600, h: 2000, i: 2 })}
        <p class="lead band-line r-rise" style="--i:5">When your payment is confirmed you get the exact address. Walk the house, compare what you see with the numbers, and ask the wholesaler in the deal room.</p>
        ${photo({ slot: "inv-band-wide", ws: [640, 1280, 1600], sizes: "(max-width:1000px) 96vw, min(636px, 45vw)", alt: "AI-generated image: a neighborhood of small houses at night, seen from above, with its street lights on", w: 1600, h: 900, i: 4 })}
      </div>
      <!-- the six steps, in the app's own order (its How it works screen). Time limits are settings of the app and are left to its screens. -->
      <ol class="steps rv" aria-label="The six steps">
        <li class="r-rise" style="--i:0"><span class="num">01</span><h3>You get a match</h3><p>A deal that fits your buy box arrives by notification and email.</p><span class="meta">Free</span></li>
        <li class="r-rise" style="--i:1"><span class="num">02</span><h3>You research</h3><p>The numbers, the photos and the sold comps are on one page. The exact address and the wholesaler's name stay hidden for now.</p><span class="meta">Free</span></li>
        <li class="r-rise" style="--i:2"><span class="num">03</span><h3>You reserve</h3><p>You send the ${RESERVE_FEE} reservation fee. The deal is held for you alone while you pay, and OG confirms the payment.</p><span class="meta">${RESERVE_FEE}</span></li>
        <li class="r-rise" style="--i:3"><span class="num">04</span><h3>The details open</h3><p>You get the exact address and the wholesaler's name, phone and email.</p><span class="meta">When the payment is confirmed</span></li>
        <li class="r-rise" style="--i:4"><span class="num">05</span><h3>You sign</h3><p>You and the wholesaler sign the assignment. The wholesaler uploads it, and you confirm it is the document you signed.</p><span class="meta">With the wholesaler</span></li>
        <li class="r-rise" style="--i:5"><span class="num">06</span><h3>You close</h3><p>Earnest money and the closing go through the title company.</p><span class="meta">Through the title company</span></li>
      </ol>
    </div>
  </section>

  <!-- 04 WHAT IT COSTS. Photo slot ch-deals. -->
  <section class="sec" id="cost" style="padding-top:0">
    <div class="wrap">
      <div class="head rv">
        <span class="rule r-draw"></span>
        <p class="label r-rise" style="--i:1"><span class="num">04</span> <b>/ 05 ·</b> What it costs</p>
        <h2 class="d-l"><span class="line" style="--i:2"><span>Free until you</span></span><span class="line" style="--i:3"><span>reserve a deal.</span></span></h2>
      </div>
      <div class="costs rv">
        <div class="costs-text">
          <ul class="sources costs-list r-rise" style="--i:0" aria-label="What it costs">
            <li><b>Joining and looking</b><span>Your buy box, your matched deals, the research pages and your questions to the wholesaler</span><i>$0</i></li>
            <li><b>Reserving a deal</b><span>Holds the deal for you alone while you send the fee. Then you get the address and the wholesaler's contact.</span><i>${RESERVE_FEE}</i></li>
            <li><b>If you cancel</b><span>Within ${CANCEL_DAYS} days of your payment, for any reason</span><i>Fee back</i></li>
            <li><b>If the deal falls through</b><span>On the wholesaler or title side</span><i>Fee back</i></li>
          </ul>
          <p class="r-rise" style="--i:2">The reservation fee is a fee for the platform. It is not earnest money and it is not part of the price. Earnest money and the closing go through the title company, as in any assignment. OG Group never holds deal funds.</p>
          <a class="go r-rise" style="--i:3" href="${invScene("how-it-works")}">See every step in the Investor Portal tour ${ARROW}</a>
        </div>
        ${photo({ slot: "ch-deals", ws: [640, 960, 1600], sizes: "(max-width:1000px) min(560px, 90vw), min(432px, 31vw)", alt: "AI-generated image: a ring of keys and a pen on a sheet of paper under a desk lamp", w: 1600, h: 2000, i: 1 })}
      </div>
    </div>
  </section>

  <!-- 05 THE FORM. No server: it writes an email in the visitor's own email app (mailto), like the sales rep form. -->
  <section class="sec paper" id="invite">
    <div class="wrap">
      <div class="sheet">
        <div class="head rv">
          <span class="rule r-draw"></span>
          <p class="label r-rise" style="--i:1"><span class="num">05</span> <b>/ 05 ·</b> Your invitation</p>
          <h2 class="d-l"><span class="line" style="--i:2"><span>Ask for</span></span><span class="line" style="--i:3"><span>an invitation.</span></span></h2>
          <p class="lead r-rise" style="--i:5">Fill in the form. Your own email app then opens with your answers, and you send the email yourself. This site does not keep what you type here.</p>
        </div>
        <form class="form rv" id="invite-form" action="mailto:${EMAIL}" method="post" enctype="text/plain" data-to="${EMAIL}">
          <div class="r-rise" style="display:grid;gap:var(--s-5)">
          ${field("i-name", "Full name", `<input id="i-name" name="name" type="text" autocomplete="name" required maxlength="80">`)}
          <div class="field-row">
            ${field("i-email", "Email", `<input id="i-email" name="email" type="email" autocomplete="email" required maxlength="120">`)}
            ${field("i-phone", "Phone", `<input id="i-phone" name="phone" type="tel" autocomplete="tel" maxlength="30">`, true)}
          </div>
          ${field("i-company", "Company", `<input id="i-company" name="company" type="text" autocomplete="organization" maxlength="100">`, true)}
          ${field("i-areas", "Where do you buy?", `<input id="i-areas" name="areas" type="text" required maxlength="160" placeholder="Cities or ZIP codes">`)}
          <div class="field-row">
            ${field("i-kind", "What kind of houses?", `<input id="i-kind" name="kind" type="text" maxlength="100" placeholder="For example: single family, rentals">`, true)}
            ${field("i-price", "Price range", `<input id="i-price" name="price" type="text" maxlength="60" placeholder="For example: $40,000 to $90,000">`, true)}
          </div>
          ${field("i-heard", "How did you hear about us?", `<input id="i-heard" name="heard" type="text" maxlength="100">`, true)}
          ${field("i-msg", "Message", `<textarea id="i-msg" name="message" maxlength="600" rows="4"></textarea>`, true)}
          <div class="checks">
            <label class="check"><input type="checkbox" name="adult" value="yes" required> <span>I am 18 or older.</span></label>
            <label class="check"><input type="checkbox" name="agree" value="yes" required> <span>I agree that OG Group Holdings LLC may use these details to review my request and contact me about it by email or phone. See the <a class="inline" href="https://www.ogdeals.company/legal/privacy" target="_blank" rel="noopener">Privacy Policy</a> (opens ogdeals.company in a new tab).</span></label>
            <label class="check"><input type="checkbox" name="texts" value="yes"> <span>You may also text me about my request. Message and data rates may apply. Reply STOP to opt out. <span class="hint">(optional)</span></span></label>
          </div>
          <div class="send">
            <div class="send-row"><button class="btn btn--ink" type="submit">Write the email ${ARROW}</button><button class="btn btn--ghost" type="button" id="invite-copy">Copy my answers</button></div>
            <p class="says">This opens your email app. Nothing is sent until you press send.</p>
            <p class="form-status" id="invite-status" role="status" aria-live="polite" hidden></p>
            <p class="small">${INVEST_SMALL}</p>
            <p class="small">The email goes to ${EMAIL}. We read every request and reply by email. Already invited? <a class="inline" href="https://www.ogdeals.company/login">Sign in</a> (opens ogdeals.company).</p>
          </div>
          </div>
        </form>
      </div>
    </div>
  </section>
</main>

${footer(false)}

<script src="/os/assets/js/zoom.js?v=${hash("os/assets/js/zoom.js")}"></script>
<script src="/os/assets/js/site.js?v=${hash("os/assets/js/site.js")}"></script>
</body>
</html>
`;

fs.writeFileSync(path.join(REPO, "os/index.html"), index);
fs.writeFileSync(path.join(REPO, "os/reps.html"), reps);
fs.writeFileSync(path.join(REPO, "os/investors.html"), investors);
console.log("os/index.html", index.length, "bytes · os/reps.html", reps.length, "bytes · os/investors.html", investors.length, "bytes · photos:", PHOTOS, "· picture versions", PV, QV);
