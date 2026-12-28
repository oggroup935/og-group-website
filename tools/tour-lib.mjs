/**
 * Shared by encode-shots.mjs and build-tours.mjs: reads a manifest and the capture .json files, resolves boxes,
 * and lists every problem. No picture is decoded here (PNG sizes come from the file header), so `--check` is instant.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const MAN = path.join(HERE, "manifests");
export const CAPTURE_ROOT = "/home/user/demo-env/capture/out";
export const Cam = require(path.join(ROOT, "os/assets/js/tour.js"));      // the player's own camera math
export const LIMITS = { titleWords: 5, titleChars: 40, textWords: 18, textChars: 150, chapterWords: 30, nameChars: 22 };
export const WORLDS = {
  admin: { button: "Request your workspace", href: "https://www.ogdeals.company/join", small: "Opens ogdeals.company. Free during early access. Your data stays yours.",
    title: "That is the whole Admin side.", text: "Want to use it for your own business? Apply in one minute. We review every request by hand." },
  sales: { button: "Apply as a sales rep", href: "/os/reps.html", small: "Not a job offer. No income is promised. OG Group is a new business.",
    title: "That is the Sales Workspace.", text: "Want to work in it? You can call property owners for OG Group as an independent contractor. Pay is commission only, paid when a deal closes." },
  investor: { button: "Ask for an invitation", href: "/os/investors.html#invite", small: "Deals are assignments of purchase contracts. Numbers are estimates. This is not investment advice or an offer of securities.",
    title: "That is the Investor Portal.", text: "For people and companies that buy houses with their own money. The OG investor network is by invitation." },
};
/* wording rules of council/05-trust-legal-copy.md, section 7 (a hit is a warning, never silently changed) */
const BANNED = ["cockpit", "command deck", "war room", "engine", "intelligence", "operating system", "ecosystem", "network effect", "seamless", "powerful", "robust",
  "revolutionary", "game-changing", "next-gen", "cutting-edge", "world-class", "unlock", "supercharge", "leverage", "turnkey", "end-to-end", "frictionless", "ai-powered",
  "byok", "at rest", "gated", "attribution", "pipeline", "log in", "listing", "guaranteed", "passive income", "70% rule"];

export const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

export function pngSize(file) {
  const fd = fs.openSync(file, "r"), b = Buffer.alloc(24);
  fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd);
  if (b.toString("latin1", 1, 4) !== "PNG") throw new Error("not a PNG file: " + file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
export function listTours() {
  return fs.readdirSync(MAN).filter((f) => f.endsWith(".json") && !f.endsWith(".shots.json") && !f.startsWith("_")).map((f) => f.replace(/\.json$/, ""));
}
export function readManifest(tour) {
  const file = fs.existsSync(tour) && tour.endsWith(".json") ? path.resolve(tour) : path.join(MAN, tour + ".json");
  if (!fs.existsSync(file)) throw new Error(`no manifest ${file}`);
  let m;
  try { m = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  if (!m.tour) m.tour = path.basename(file, ".json");
  return m;
}
export const capturesDir = (m, arg) => path.resolve(arg || path.join(CAPTURE_ROOT, m.captures || m.tour));

/** one capture: size, density, boxes (after an optional crop), where it sits on its page */
export function shotLoader(m, capDir) {
  const cache = new Map();
  return (id) => {
    if (cache.has(id)) return cache.get(id);
    const over = (m.shots && m.shots[id]) || {};
    const file = over.file ? path.resolve(HERE, over.file) : path.join(capDir, id + ".png");
    const jsonFile = file.replace(/\.png$/i, ".json"), s = { id, file, problems: [], boxes: {}, missingBoxes: [] };
    cache.set(id, s);
    if (!fs.existsSync(file)) { s.missing = true; return s; }
    const j = fs.existsSync(jsonFile) ? JSON.parse(fs.readFileSync(jsonFile, "utf8")) : null;
    const size = pngSize(file), dpr = over.dpr || (j && j.dpr) || 1;
    const fw = Math.round(size.width / dpr), fh = Math.round(size.height / dpr);
    if (!j && !over.dpr) s.problems.push(["warn", `no ${path.basename(jsonFile)} beside the picture: density taken as 1x, no boxes`]);
    if (j && j.w && (j.w !== fw || j.h !== fh)) s.problems.push(["error", `.json says ${j.w}x${j.h} but the PNG is ${fw}x${fh} at ${dpr}x (the .json belongs to another picture: re-shoot the master)`]);
    if (j && j.draft) s.problems.push(["error", "the .json is from a draft run (1x): shoot the master"]);
    const draftFile = file.replace(/\.png$/i, ".draft.json");
    if (fs.existsSync(draftFile) && fs.statSync(draftFile).mtimeMs > fs.statSync(file).mtimeMs) s.problems.push(["note", "a draft was shot after this master (" + path.basename(draftFile) + "): the page may have changed, boxes may have moved"]);
    const all = { ...((j && j.boxes) || {}), ...(over.boxes || {}) };
    let crop = null;
    if (over.crop != null) {
      const c = typeof over.crop === "string" ? all[over.crop] : over.crop;
      if (!c) s.problems.push(["error", `crop "${over.crop}" is not a box of this shot`]);
      else { const x = Math.max(0, Math.floor(c.x)), y = Math.max(0, Math.floor(c.y)); crop = { x, y, w: Math.min(fw, Math.ceil(c.x + c.w)) - x, h: Math.min(fh, Math.ceil(c.y + c.h)) - y }; }
    }
    const W = crop ? crop.w : fw, H = crop ? crop.h : fh;
    for (const [name, b0] of Object.entries(all)) {
      const b = { x: b0.x - (crop ? crop.x : 0), y: b0.y - (crop ? crop.y : 0), w: b0.w, h: b0.h };
      const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(W, b.x + b.w), y1 = Math.min(H, b.y + b.h);
      if (x1 - x0 < 1 || y1 - y0 < 1) { s.boxes[name] = { gone: true }; continue; }
      const cut = Math.round(Math.max(x0 - b.x, y0 - b.y, b.x + b.w - x1, b.y + b.h - y1));
      s.boxes[name] = { x: +x0.toFixed(1), y: +y0.toFixed(1), w: +(x1 - x0).toFixed(1), h: +(y1 - y0).toFixed(1), cut: cut >= 1 ? cut : 0 };
    }
    Object.assign(s, {
      dpr, pxW: size.width, pxH: size.height, fullW: fw, fullH: fh, crop, w: W, h: H, clip: (j && j.clip) || null, page: (j && j.page) || null,
      missingBoxes: (j && j.missingBoxes) || [], meta: (j && j.meta) || null, stat: fs.statSync(file),
    });
    return s;
  };
}

/** where a dense (6x) shot sits inside its base picture, from the capture's own clip positions (layout px), or null */
export function denseAt(base, dense) {
  if (!base.clip || !dense.clip) return null;
  return { x: dense.clip.x - base.clip.x - (base.crop ? base.crop.x : 0), y: dense.clip.y - base.clip.y - (base.crop ? base.crop.y : 0) };
}

/**
 * Manifest -> the tour as the player needs it, plus every problem found.
 * Returns { chapters, scenes, shots: Map(id -> shot), details: [...], problems: [{level, where, msg}], minutes }.
 */
export function resolveTour(m, load) {
  const P = [], add = (level) => (where, msg) => P.push({ level, where, msg });
  const err = add("error"), warn = add("warn"), note = add("note");
  const chapters = [], scenes = [], shots = new Map(), details = [], ids = new Set(), chIds = new Set();
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(m.tour || "")) err("manifest", `"tour": use lower-case letters, digits, dashes`);
  if (!m.name) warn("manifest", `no "name" (shown in the top bar, for example "Admin tour")`);
  if (!WORLDS[m.world]) warn("manifest", `"world" must be "admin", "sales" or "investor": it picks the join button of the end card (now: none)`);

  const copy = (where, what, s, maxWords, maxChars) => {
    if (!s) return;
    if (words(s) > maxWords) warn(where, `${what} has ${words(s)} words (limit ${maxWords})`);
    else if (maxChars && s.length > maxChars) warn(where, `${what} has ${s.length} characters (limit ${maxChars})`);
    if (/!/.test(s)) warn(where, `${what}: no exclamation marks`);
    const low = " " + s.toLowerCase() + " ";
    for (const w of BANNED) if (new RegExp("[^a-z]" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^a-z]").test(low)) warn(where, `${what} uses "${w}" (style sheet of the trust file, section 7)`);
  };
  const photo = (where, p) => {
    if (!p) return undefined;
    if (!p.src || !/^\/os\//.test(p.src)) { err(where, `photo.src must be a site path that starts with /os/`); return undefined; }
    for (const f of [p.src, p.fallback]) if (f && !fs.existsSync(path.join(ROOT, f.split("?")[0]))) warn(where, `photo file ${f} is not there (yet)`);
    if (!p.alt) err(where, "photo has no alt text");
    else if (p.ai !== false && !/^AI-generated image: /.test(p.alt)) err(where, `the alt text of an AI photo must start with "AI-generated image: "`);
    return { src: p.src, fallback: p.fallback, alt: p.alt, position: p.position, ai: p.ai === false ? false : undefined };
  };
  const useShot = (id, where) => {
    const s = load(id);
    if (!shots.has(id)) {
      shots.set(id, s);
      if (s.missing) err(where, `shot "${id}": no master picture at ${s.file}`);
      else s.problems.forEach(([level, msg]) => P.push({ level, where: `shot ${id}`, msg }));
    }
    return s;
  };
  const boxOf = (s, name, where, what) => {
    if (name == null || s.missing) return null;
    if (typeof name === "object") {
      if (![name.x, name.y, name.w, name.h].every((v) => typeof v === "number" && isFinite(v))) { err(where, `${what}: a box written in place needs numbers x, y, w, h`); return null; }
      return { x: name.x, y: name.y, w: name.w, h: name.h };
    }
    const b = s.boxes[name];
    if (!b) {
      err(where, `${what} "${name}" is not in shot "${s.id}"` + (s.missingBoxes.includes(name) ? " (the capture run could not find it on the page)" : "") + `. It has: ${Object.keys(s.boxes).join(", ") || "no boxes"}`);
      return null;
    }
    if (b.gone) { err(where, `${what} "${name}" lies outside the picture of shot "${s.id}"`); return null; }
    if (b.cut) warn(where, `${what} "${name}" reaches ${b.cut} px past the edge of the picture: only the part inside is used`);
    return { x: b.x, y: b.y, w: b.w, h: b.h };
  };

  if (m.intro) { copy("intro", "title", m.intro.title, 9, 70); copy("intro", "text", m.intro.text, LIMITS.chapterWords); photo("intro", m.intro.photo); }
  if (m.end) { copy("end", "title", m.end.title, 9, 70); copy("end", "text", m.end.text, LIMITS.chapterWords); photo("end", m.end.photo); }
  (m.chapters || []).forEach((ch, ci) => {
    const cid = ch.id || "c" + (ci + 1), cw = `chapter ${cid}`;
    if (chIds.has(cid)) err(cw, "chapter id used twice"); chIds.add(cid);
    if (!ch.title) err(cw, "no title");
    copy(cw, "title", ch.title, LIMITS.titleWords, LIMITS.titleChars); copy(cw, "text", ch.text, LIMITS.chapterWords);
    chapters.push({ id: cid, title: ch.title || "", text: ch.text || "", card: ch.card === false ? false : undefined, photo: photo(cw, ch.photo) });
    if (!(ch.scenes || []).length) err(cw, "no scenes");
    (ch.scenes || []).forEach((sc) => {
      const sw = `scene ${sc.id}`, frame = sc.frame || "browser";
      if (!/^[a-z0-9][a-z0-9-]*$/.test(sc.id || "") || sc.id === "end" || sc.id === "ch") err(sw, `scene id: lower-case letters, digits and dashes (not "end", not "ch")`);
      if (ids.has(sc.id)) err(sw, "scene id used twice"); ids.add(sc.id);
      if (frame !== "browser" && frame !== "phone") err(sw, `"frame" is "browser" or "phone"`);
      const name = sc.name || sc.kicker;
      if (!name) warn(sw, `no "name" (the screen's name, for example "Lobby": used in the caption label, the rail and the chapter card)`);
      else if (name.length > LIMITS.nameChars) warn(sw, `name has ${name.length} characters (limit ${LIMITS.nameChars})`);
      if (!sc.title) err(sw, "no title");
      copy(sw, "title", sc.title, LIMITS.titleWords, LIMITS.titleChars);
      if (!sc.alt) err(sw, `no "alt" (what the screen is, in one sentence)`);
      if (!sc.address && frame === "browser") warn(sw, `no "address" for the address pill (for example "ogdeals.company/admin")`);
      const out = { id: sc.id, ch: ci, frame, address: sc.address || "", credit: sc.mapCredit || undefined, name: name || undefined, title: sc.title || "", alt: sc.alt || "", ai: sc.aiPhotos ? true : undefined, beats: [] };
      /* "keep": false = looked at and decided: the map's own credit line is not in this picture, or a push-in leaves it out, and the
         credit under the frame ("mapCredit") is the credit of the scene. Without that word a map scene with no "keep" is a warning. */
      const keepNames = sc.keep == null || sc.keep === false ? [] : [].concat(sc.keep);
      if (sc.mapCredit && sc.keep == null) warn(sw, `a map scene ("mapCredit") without "keep": name the box of the map's own credit line and add "keep": "<box>", so no beat crops it (or "keep": false when the credit under the frame has to do)`);
      let cur = sc.shot, w0 = null;
      if (!(sc.beats || []).length) err(sw, "no beats");
      (sc.beats || []).forEach((b, bi) => {
        const where = `${sc.id} beat ${bi + 1}`;
        cur = b.shot || cur;
        if (!cur) { err(where, `no "shot"`); return; }
        const s = useShot(cur, where);
        if (!b.text) err(where, `no sentence ("text")`);
        copy(where, "sentence", b.text, LIMITS.textWords, LIMITS.textChars); copy(where, "title", b.title, LIMITS.titleWords, LIMITS.titleChars);
        if (b.shot && bi > 0 && !b.alt) warn(where, `this beat changes the picture ("shot") but has no "alt" of its own`);
        const o = { shot: cur, text: b.text || "", title: b.title, name: b.name || b.kicker, label: b.label, alt: b.alt, mode: "full" };
        out.beats.push(o);
        if (s.missing) return;
        /* "mapCredit": false = looked at and decided: the page has a map, this picture of it shows none */
        if (s.meta && s.meta.needsMaps && sc.mapCredit == null && bi === 0) warn(where, `the capture says it shows a map (needsMaps): add "mapCredit" and "keep" (or "mapCredit": false when no map is in this picture)`);
        if (w0 != null && s.w !== w0) err(where, `shot "${cur}" is ${s.w} px wide but the scene started ${w0} px wide (pictures of one scene share a layout width)`);
        w0 = s.w;
        const env = frame === "phone" ? Cam.REF_ENVS.phoneFrame : Cam.REF_ENVS.desktop, needPx = frame === "phone" ? 1170 : 2560;
        if (bi === 0 && s.pxW < needPx) warn(where, `master "${cur}" is ${s.pxW} px wide (${s.dpr}x): the largest stage shows ${needPx} px, so it will be scaled up ${(needPx / s.pxW).toFixed(2)} times (soft)`);
        // a narrow picture in a browser frame is a close-up: fine when it has the pixels to fill the stage (line above)
        if (frame === "browser" && s.w < 600 && s.pxW < needPx) warn(where, `shot "${cur}" is ${s.w} px wide: a phone picture gets "frame": "phone"; a close-up for a browser frame needs ${needPx} px or more (capture it at a higher dpr)`);
        const keep = keepNames.map((k) => boxOf(s, k, where, `"keep" box`)).filter(Boolean);
        if (keep.length) o.keep = keep;
        if (b.glide != null) {
          if (typeof b.glide === "number") o.y = b.glide; else { o.mode = "glide"; o.box = boxOf(s, b.glide, where, "glide box"); o.pad = b.pad; if (!o.box) o.mode = "full"; }
        } else if (b.box != null) {
          const box = boxOf(s, b.box, where, "box");
          if (box) {
            o.mode = "box"; o.box = box; o.pad = b.pad;
            /* "phoneShot": on a phone this beat shows another picture of the same screen, captured in a narrow window. There the
               screen's lines wrap, where a close-up of the wide screen would cut them at the frame. "phoneView" and "phoneBox"
               are then read on that picture (no "phoneView": its full width, from the top). The player changes to it with a
               dissolve, since no camera move leads from one layout to the other. */
            let ps = s;
            if (b.phoneShot != null) {
              if (frame === "phone") warn(where, `"phoneShot" has no effect in a phone frame`);
              else {
                const x = useShot(b.phoneShot, where);
                if (!x.missing) {
                  ps = x; o.pshot = b.phoneShot;
                  if (x.w >= 600) warn(where, `"phoneShot" "${b.phoneShot}" is ${x.w} px wide: a picture for phones is captured in a window narrower than 600 px`);
                  if (x.pxW < 3 * x.w) warn(where, `"phoneShot" "${b.phoneShot}" is ${x.dpr}x: a phone shows up to 3 px per layout px, so it will be soft there`);
                }
              }
            }
            if (b.phoneBox != null) { o.pbox = boxOf(ps, b.phoneBox, where, "phoneBox") || undefined; if (frame === "phone") warn(where, `"phoneBox" has no effect in a phone frame`); }
            if (b.phonePad != null) o.ppad = b.phonePad;
            /* "phoneAir": the light's margin around the lit window on phones, in screen px: one number, or [top, right, bottom, left]
               (6 without it). For a window that stands close under another line, where the usual margin would reach into that line. */
            if (b.phoneAir != null) {
              const a = typeof b.phoneAir === "number" ? [b.phoneAir, b.phoneAir, b.phoneAir, b.phoneAir] : b.phoneAir;
              if (!Array.isArray(a) || a.length !== 4 || a.some((n) => typeof n !== "number" || n < 0 || n > 16)) err(where, `"phoneAir" is one number or [top, right, bottom, left], each from 0 to 16`);
              else o.pair = a;
            }
            /* "phoneView": the exact part of the picture a phone shows on this beat ({ x, y, w }: the height follows the stage, 1.6 to 1).
               With it "phoneBox" only names the lit window (leave it out for none) and "phonePad" has no effect. */
            const pvIn = b.phoneView != null ? b.phoneView : o.pshot ? { x: 0, y: 0, w: ps.w } : null;
            if (pvIn != null) {
              const v = typeof pvIn === "object" ? { h: pvIn.w / 1.6, ...pvIn } : pvIn, pv = boxOf(ps, v, where, "phoneView");
              if (frame === "phone") warn(where, `"phoneView" has no effect in a phone frame`);
              else if (pv) {
                o.pview = { x: pv.x, y: pv.y, w: pv.w, h: pv.w / 1.6 };
                if (pv.x < -0.5 || pv.y < -0.5 || pv.x + pv.w > ps.w + 0.5 || pv.y + pv.w / 1.6 > ps.h + 0.5) err(where, `"phoneView" ${Math.round(pv.x)},${Math.round(pv.y)} ${Math.round(pv.w)} x ${Math.round(pv.w / 1.6)} reaches outside the picture (${ps.w} x ${ps.h})`);
                if (o.pbox && (o.pbox.x < pv.x || o.pbox.y < pv.y || o.pbox.x + o.pbox.w > pv.x + pv.w || o.pbox.y + o.pbox.h > pv.y + pv.w / 1.6)) warn(where, `"phoneBox" (the lit window on phones) is not inside "phoneView"`);
                if (b.phonePad != null) note(where, `"phonePad" has no effect beside "phoneView"`);
              }
            }
            /* "phoneKeep": false = looked at and decided: on phones this beat shows the close-up named in "phoneView", and that
               close-up leaves the scene's "keep" boxes out. The wide view that holds them cannot be read on a phone (a panel
               beside a map), and the credit under the frame ("mapCredit") is the credit there. Wider stages still hold them. */
            if (b.phoneKeep != null) {
              if (b.phoneKeep !== false) err(where, `"phoneKeep" is false or left out`);
              else if (frame === "phone") warn(where, `"phoneKeep" has no effect in a phone frame`);
              else if (!o.pview || o.pshot) warn(where, `"phoneKeep" has no effect without a "phoneView" on the beat's own picture`);
              else if (!keep.length) note(where, `"phoneKeep" has no effect: the scene has no "keep"`);
            }
            o.hl = b.highlight === false ? undefined : true;
            let dense = null, at = null;
            if (b.detail) {
              dense = useShot(b.detail, where);
              if (!dense.missing) {
                at = denseAt(s, dense);
                if (!at && b.detailAt == null) note(where, `detail "${b.detail}": no clip position in the capture .json (old capture): it is placed by comparing pixels near the box. Re-shoot it, or name the place with "detailAt"`);
                if (dense.dpr <= s.dpr) warn(where, `detail "${b.detail}" is ${dense.dpr}x, not denser than the base (${s.dpr}x)`);
              } else dense = null;
            }
            const dpr = dense ? dense.dpr : s.dpr, pad = b.pad == null ? env.pad : b.pad;
            const want = Math.max(box.w + 2 * pad, (box.h + 2 * pad) * env.sw / env.sh), needD = env.sw * 2 / want;
            const r = Cam.rect({ w: s.w, h: s.h, dpr }, { mode: "box", box, pad: b.pad, keep }, env);
            if (!keep.length && needD > dpr + 0.01) {
              const fill = Math.round(100 * want / r.w), msg = `box "${typeof b.box === "string" ? b.box : "(in place)"}" is ${Math.round(box.w)} x ${Math.round(box.h)} px: framing it needs ${needD.toFixed(1)} master px per layout px, the master has ${dpr}. The camera stops at ${(dpr / 2).toFixed(1)}x and the box fills ${fill}% of the frame`;
              (fill < 55 ? warn : note)(where, msg + (fill < 55 ? `. Shoot a 6x "detail" of this area, or name a larger box` : ""));
            }
            if (dense && at && (at.x > r.x + 1 || at.y > r.y + 1 || at.x + dense.w < r.x + r.w - 1 || at.y + dense.h < r.y + r.h - 1))
              note(where, `detail "${dense.id}" (${dense.w} x ${dense.h} px) is smaller than the camera view (${Math.round(r.w)} x ${Math.round(r.h)} px at ${Math.round(r.x)},${Math.round(r.y)}): the rest of the view is the ${s.dpr}x master scaled up`);
            if (frame === "browser" && !o.pbox && !o.pview) {
              const pe = Cam.REF_ENVS.phoneL, pp = b.phonePad == null ? pe.pad : b.phonePad;
              if (box.w + 2 * pp > pe.sw / pe.minScale + 1 && !keep.length) note(where, `on phones this box (${Math.round(box.w)} px wide) is shown from its top-left corner, about ${Math.round(366 / 0.9)} x ${Math.round(229 / 0.9)} px of it. Add "phoneBox" to choose the part`);
            }
            /* pshot: the phone's view lies on that picture, and the encoder cuts no phone crop from this one */
            const ptarget = { mode: "view", box: o.pshot ? o.pview : Cam.phoneView({ w: s.w, h: s.h, dpr }, { view: o.pview, box: o.pbox || box, pad: b.phonePad != null ? b.phonePad : b.pad, keep }) };
            details.push({ where, scene: sc.id, beat: bi + 1, frame, shot: cur, pshot: o.pshot, target: { mode: "box", box, pad: b.pad, keep }, ptarget, dense: dense ? dense.id : null, denseAt: at, hint: b.detailAt != null ? boxOf(s, b.detailAt, where, "detailAt") : box });
          }
        }
        /* the map's own credit line must be inside the view on every beat, on the desktop stage and on phones */
        if (keep.length) for (const [en, e] of Object.entries(Cam.REF_ENVS)) {
          if ((frame === "phone") !== (en === "phoneFrame")) continue;
          const nar = e.minScale ? true : false;
          if (nar && o.pshot) continue;                       // another picture is shown there: the credit under the frame is its credit
          if (nar && o.pview && b.phoneKeep === false) continue;   // decided for this beat: the phone shows its close-up without them
          const t = nar && o.mode === "box" ? { mode: "view", box: Cam.phoneView({ w: s.w, h: s.h, dpr: s.dpr }, { view: o.pview, box: o.pbox || o.box, pad: o.ppad != null ? o.ppad : o.pad, keep }) } : { mode: o.mode, box: o.box, pad: o.pad, y: o.y, keep };
          const r = Cam.rect({ w: s.w, h: s.h, dpr: s.dpr }, t, e);
          for (const k of keep) if (k.x < r.x - 0.5 || k.y < r.y - 0.5 || k.x + k.w > r.x + r.w + 0.5 || k.y + k.h > r.y + r.h + 0.5) { err(where, `a "keep" box (the map's credit line) is outside the view on the ${en} stage: view ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)} x ${Math.round(r.h)}, box ${Math.round(k.x)},${Math.round(k.y)} ${Math.round(k.w)} x ${Math.round(k.h)}`); break; }
        }
      });
      scenes.push(out);
    });
  });
  if (!scenes.length) err("manifest", "no scenes");
  /* reading time, from the autoplay model: 4.2 s + 42 ms per character per beat, 1.4 s per move, 5 s per card */
  let ms = 5000 * 2;
  chapters.forEach((c) => { if (c.card !== false) ms += 5000; });
  scenes.forEach((sc) => sc.beats.forEach((b) => { ms += 4200 + 42 * b.text.length + 1400; }));
  return { chapters, scenes, shots, details, problems: P, minutes: Math.max(1, Math.round(ms / 60000)) };
}

export function printProblems(tour, problems, { quiet } = {}) {
  const by = (l) => problems.filter((p) => p.level === l);
  for (const [l, label] of [["error", "ERROR  "], ["warn", "warning"], ["note", "note   "]]) {
    if (l === "note" && quiet) continue;
    for (const p of by(l)) console.log(`  ${label}  ${p.where}: ${p.msg}`);
  }
  return { errors: by("error").length, warnings: by("warn").length, notes: by("note").length };
}
