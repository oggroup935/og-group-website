# OG OS tours: generator and player

`tools/` is not deployed (see `.vercelignore`). It turns captured pictures of real app screens plus a
manifest into the static tour pages under `os/`. Its output is committed; Vercel runs no build.

```
tools/manifests/<tour>.json        authoring file: chapters, scenes, beats, sentences, boxes by name   (you write this)
tools/manifests/<tour>.shots.json  index of the encoded pictures                                       (generated, commit it)
tools/encode-shots.mjs             capture masters (PNG + .json) -> os/shots/<tour>/*.avif|webp
tools/build-tours.mjs              manifest + index -> os/tour_<tour>.html (manifest inlined)
tools/check/                       local checks: frame strips, sharpness proof, input tests
os/assets/js/tour.js               the player (plain JavaScript, no dependencies)
os/assets/css/tour.css             the look; the first block holds every token
os/shots/<tour>/                   encoded pictures (generated, committed)
```

## Run

```sh
node tools/encode-shots.mjs admin        # reads /home/user/demo-env/capture/out/<captures>/, writes os/shots/admin/
node tools/build-tours.mjs admin         # writes os/tour_admin.html   (no argument: every manifest)
tools/check/serve.sh 4477                # http://localhost:4477/os/tour_admin.html  (serves the repo root; pages use /os/... paths)
```

`encode-shots` needs `sharp`: it uses `tools/node_modules/sharp` if present, otherwise `/home/user/demo-env/node_modules/sharp` (0.35).
It skips files that are newer than their master (`--force` re-encodes all; changing `SETTINGS` also does).
Encoding is slow on a busy machine (AVIF 4:4:4, about 5 to 15 s per 2560 px picture). Other captures folder: `--captures /abs/dir`.
Re-run `build-tours` after any change to a manifest, to `tour.js` or to `tour.css` (the page links them with a content hash, because
`/os/assets/*` is cached for 30 days).

## The manifest (`tools/manifests/<tour>.json`)

One scene = one app screen. Beat 1 shows the whole screen with the MACRO sentence. Beat 2 moves the camera to the
MAIN feature (a named box from the capture `.json`) with its sentence. Add beats only for a real sequence.
JSON has no comments; the example below is annotated, strip the `//` notes.

```jsonc
{
  "tour": "admin",                         // page: os/tour_admin.html, pictures: os/shots/admin/
  "name": "Admin tour",                    // shown in the top bar and the page title
  "captures": "admin-a",                   // folder under /home/user/demo-env/capture/out/ (default: same as "tour")
  "description": "For the business owner. See your leads, calls, deals and money in one place.",
  "intro": {                               // first card. "notice" defaults to the SAMPLE DATA line from council/05
    "kicker": "OG OS", "title": "Admin tour",
    "text": "For the business owner. See your leads, calls, deals and money in one place."
  },
  "end": { "kicker": "End of the tour", "title": "How do you want to join?" },   // the three join cards are fixed (wording of 05 section 4)
  "others": [                              // links on the end card to the other two tours
    { "name": "Sales Workspace tour", "href": "/os/tour_sales.html" },
    { "name": "Investor Portal tour", "href": "/os/tour_investor.html" }
  ],
  "shots": {                               // OPTIONAL. Add or correct boxes without a new capture, or bring in a picture from elsewhere
    "03-leads-center": { "boxes": { "score": { "x": 264, "y": 372, "w": 992, "h": 62 } } },   // layout px of the picture
    "extra": { "file": "/abs/path/picture.png", "dpr": 1 }
  },
  "chapters": [
    {
      "id": "day",                         // used in the URL (#ch/day)
      "title": "Start the day",            // up to 5 words
      "text": "One line for the chapter card.",
      "card": false,                       // OPTIONAL: no card before this chapter (useful for chapter 1, right after the intro)
      "scenes": [
        {
          "id": "lobby",                   // URL: #lobby (beat 1), #lobby/2 (beat 2). Lower-case, digits, dashes
          "shot": "01-lobby",              // capture id: <captures>/01-lobby.png + 01-lobby.json
          "frame": "browser",              // "browser" (default) or "phone" (for 390 px wide pictures)
          "address": "ogdeals.company/admin",          // the address pill
          "mapCredit": "Map data ©2026 Google",        // OPTIONAL: keeps a credit line visible on every beat of the scene
          "kicker": "Lobby",               // small label; default: the chapter title
          "title": "Your day at a glance", // up to 5 words
          "alt": "The Lobby screen: a greeting, five daily counts and the goals panel.",   // alt text of the picture (required)
          "beats": [
            { "text": "The Lobby greets you and shows where the business stands today." },          // beat 1: whole screen
            { "box": "goals", "text": "Pick a goal and the app counts it for you." },               // beat 2: push in on a named box
            { "box": "goals", "phoneBox": "goalsTight", "pad": 40, "phonePad": 10, "highlight": false,
              "title": "Other title", "kicker": "Other kicker", "text": "Every option of a box beat." },
            { "glide": "pipeline", "text": "On a tall picture the camera glides down to this box." }, // full width, scrolls like a page
            { "glide": 400, "text": "Or glide to a fixed offset (layout px from the top)." },
            { "shot": "01-lobby-goal-set", "text": "Another picture of the same screen cross-fades in place.", "alt": "The Lobby with a goal set." },
            { "box": "greeting", "detail": "01-lobby-dense", "detailAt": "greetingPad", "text": "A 6x capture is used for this push-in." }
          ]
        }
      ]
    }
  ]
}
```

Beat fields: `text` (the sentence, required, up to 18 words); `box` (push in) or `glide` (scroll) or neither (whole screen);
`phoneBox` (a tighter box used on narrow screens); `pad` / `phonePad` (air around the box in layout px, default 28 / 14);
`highlight` (thin gold frame on the box after the camera settles, default on, skipped when the box fills the screen);
`shot` (switch to another picture of the same screen: same layout width; it stays for the following beats);
`detail` + `detailAt` (a 6x capture of a small area: `detailAt` names a box of the base shot that sits where the dense
shot was cut, default the beat's box; the encoder confirms the exact place by comparing pixels and fails if they differ);
`title`, `kicker`, `alt` (override the scene's).

Boxes come from the capture `.json` (`boxes: { name: {x,y,w,h} }` in layout px). A box may also be written in place:
`"box": { "x": 264, "y": 372, "w": 992, "h": 62 }`.

`build-tours` stops on: unknown box or shot, missing sentence, a scene whose pictures differ in layout width. It warns on:
a title over 5 words, a sentence over 18 words, missing alt text or address.

## What the player does

- **Steps.** intro card, then per chapter a chapter card and its scenes' beats, then the end card with the three join links.
- **Input.** Wheel or trackpad (one gesture = one step: a gesture ends after 170 ms of quiet; a new push inside an inertia tail is
  recognised because the deltas grow again), keys (arrows, Space / Shift+Space, PageUp / PageDown, Home, End, Esc stops autoplay),
  click or tap on the stage (next), swipe (up or left = next), the two round buttons, the rail. Autoplay starts only from the
  Play button or "Play it for me" and stops on any input.
- **URL.** `#<scene>` and `#<scene>/<beat>`, `#ch/<chapter>`, `#end`. Stepping replaces the history entry (so Back leaves the tour
  in one press); jumps (rail, Home / End, "Watch again") push one, so Back returns to where you were. Editing the hash works.
- **Camera.** Target = the box plus padding, grown to the screen's shape, kept inside the picture, never closer than
  `dpr / 2` CSS px per layout px (4x master: 2x; 6x: 3x), so a 2x display never sees more than the master's real pixels.
  The move is a zoom about one fixed point with the scale changing at an even rate; easing and durations are tokens.
- **Sharpness.** The screen is sized in steps (1280, 1120, 960, 800, 640, 480 CSS px) and the base picture exists at exactly
  2x of each (2560 ... 1280), so on a 2x display the overview maps picture pixels to device pixels 1:1. For every push-in the
  encoder cuts a detail crop from the master at full density. It lives in the picture's own coordinates, under the same camera
  transform as the base, so it cannot drift; it fades in during the last part of the move and out as the camera leaves.
  The camera position is snapped to whole device pixels. At the zoom limit the crop is shown 1:1 with the master's pixels.
- **Scene changes.** The next picture is decoded (`img.decode()`), laid over the current one and dissolved in while it
  settles from 1.02 to 1 (the frame itself never fades, so there is no dip). Cards and frame changes (browser to phone)
  fade out, then in.
- **Layout.** On a desktop the caption sits beside the screen or under it: the player measures both and takes the one
  that gives the larger screen (beside wins on almost every landscape window). Sizes are tokens.
- **Interrupting.** Rule: never cut a move. A new request during a move makes the move finish at 1.9x speed, then the player
  goes straight to the newest target in one transition (requests in between are skipped). A held key walks on only as fast
  as moves finish.
- **Resize.** The layout follows at once (camera keyframes are in layout units inside a scaled wrapper, so a running move is
  not disturbed); when the move ends the camera is corrected for the new size, and a larger picture is fetched if needed.
- **Phone.** Below 760 px: caption under the stage, no rail (the top line shows progress), the screen is 4:5 or 1:1, the
  overview is the whole picture letterboxed, push-ins never draw the app above 1.3x real size, and use `phoneBox` if given.
- **Reduced motion.** No camera travel: every change is a cross-fade. `?motion=reduce` forces it for testing.
- **Accessibility.** Caption is an `aria-live` region; every picture has alt text; all controls are buttons or links in DOM
  order (back link, play, previous, next, rail); a status line announces "Scene 3 of 13, step 2 of 2"; without JavaScript
  the page shows the tour as a text outline with the join links.

## Picture quality (what was chosen and why)

Tested on the 4x Lobby master against the PNG at 100% and 300% (`/tmp/q/eye.png` during the build; numbers for a
2560 x 1600 crop with small gold text):

| setting | size | PSNR | worst pixel error | verdict at 300% |
|---|---|---|---|---|
| AVIF 4:4:4 q60 | 46 KB | 47.1 dB | 60 | letter edges soften, colour leaks into counters |
| AVIF 4:4:4 q72 | 59 KB | 48.7 dB | 44 | slight softening |
| **AVIF 4:4:4 q84** | **84 KB** | **50.0 dB** | **27** | **cannot tell from the master** |
| AVIF 4:4:4 q92 | 149 KB | 51.3 dB | 15 | same to the eye, 1.8x the bytes |
| AVIF 4:2:0 q84 | 80 KB | 46.6 dB | 108 | gold text edges turn pale (chroma smear) |
| WebP lossy q90 (always 4:2:0) | 107 KB | 45.5 dB | 93 | same smear |
| WebP lossy q92 + sharp chroma (`smartSubsample`) | about 140 KB | 46.4 dB | 110 | close; gold text a little paler at 300% |
| WebP near-lossless 60 | 734 KB | 61.6 dB | 2 | identical |
| AVIF lossless | 1224 KB | exact | 0 | no gain over the PNG |

Chosen: **AVIF, 4:4:4 chroma, quality 84, effort 5** for base pictures and detail crops. This is what every current browser
loads (Chrome 85+, Firefox 93+, Safari 16.4+).

Fallback: **WebP lossy q92 with `smartSubsample`**. Honest note: WebP can only keep full-resolution colour when it is
lossless, and near-lossless WebP is 5 to 9 times heavier than the AVIF (the demo tour alone was 32 MB of fallback files,
a full site would put hundreds of MB into the repo). The fallback is loaded only by browsers without AVIF (Safari before
16.4, a few percent of visitors); it is clean at 100% and slightly paler on small coloured text at 300%. To make the
fallback exact instead, set `webp: { nearLossless: true, quality: 60, effort: 4 }` and re-run (only WebP files are redone).

Resizing uses Lanczos3 from the 4x master. A detail crop is encoded at exactly the density the largest stage shows at 2x
(`2560 / camera width`, at most the master's own density), so the browser maps it 1:1 there and only ever sizes it down on
smaller stages. Settings live in `SETTINGS` at the top of `encode-shots.mjs`; `tour.v` in the page changes when pictures
change, so cached pictures are never stale.

## Checks (`tools/check/`)

```sh
tools/check/serve.sh 4477
node tools/check/strip.cjs --hash lobby --do next --frames 16 --out /tmp/strip.jpg     # slow-motion frame strip + change curve
node tools/check/sharp.cjs --hash lobby/3 --master /home/user/demo-env/capture/out/_engine-test/01-lobby.png --mdpr 4
node tools/check/exact.cjs --hash market/3 --vw 1800 --vh 960                           # is the screen a pixel-exact copy of the encoded file?
node tools/check/look.cjs --steps "intro,lobby,lobby/2,end" --out /tmp/look            # still pictures of chosen steps
node tools/check/input.cjs                                                             # wheel bursts, inertia, keys, clicks, resize, deep links, phone, reduced motion
node tools/check/auto.cjs                                                              # autoplay starts only when asked and stops on input; the WebP fallback path
kill $(cat /tmp/og-tour-serve.pid)
```

`strip.cjs` slows every animation through the browser's own animation clock and photographs evenly spaced frames; look at
the sheet. `sharp.cjs` compares the settled screen with the PNG master pixel for pixel and measures the offset between
"sharp crop shown" and "scaled base only".

## What was measured (headless Chromium, 21 Dec 2026)

- **Frame strips** (slow motion, change per frame): push-in rises and falls as one bell with no jump; scene dissolve
  never dips (the frame stays, only the picture changes); in-place second picture, tall-picture glide, phone push-in,
  card to scene and scene to card all without a single-frame spike. A second input 350 ms into a move: the first move
  finishes early, the second starts from rest, no cut.
- **Sharpness of a push-in at 2x** (`sharp.cjs`, Market Map, stage 1280): the settled screen against the PNG master, same
  rectangle, no resampling: 49.3 dB (the scaled base alone: 32.7 dB). At 300% the text cannot be told from the master.
  `exact.cjs`: the screen is the decoded file pixel for pixel (worst difference 1 of 255) for the overview (2.000 file px
  per layout px), a 4x push-in (4.000) and the 6x greeting (6.000).
- **No shift when the sharp crop appears**: best match between "crop shown" and "base only" is at 0, 0 device pixels
  (sub-pixel estimate 0.001 px); one pixel off is 11 to 13 times worse.
- **Autoplay and fallback** (`auto.cjs`): nothing plays until asked; a step settles about every 9 s; any key stops it;
  `?fmt=webp` loads only WebP files and still shows the detail crop.
- **Behaviour** (`input.cjs`, 34 checks): wheel burst = 1 step, trackpad swipe with a 1 s tail = 1, a second swipe inside
  the tail = 2, held key walks only as fast as moves finish, double press and triple click land where asked, resize in
  the middle of a move ends on the new layout's target on whole device pixels, deep link survives reload, rail jump +
  Back + Forward, focus order, `aria-live`, alt text, reduced motion (no travel, no scale), phone 390 x 844 with swipe
  and tap, no long task over 50 ms during transitions, only `transform` and `opacity` animate.
- **Weight of the shell**: page 14 KB + `tour.js` 43 KB + `tour.css` 21 KB = 23 KB gzipped, no library. Pictures load by
  need: the current scene, then the next and previous in the background, at the width the stage and display ask for.

## Known gaps (be honest with the owner)

- Only Chromium was available here. Safari and Firefox, a real GPU's frame pacing and a real trackpad are **not** checked.
- The WebP fallback keeps colour at half resolution (see above). AVIF is what nearly everyone gets.
- A 6x "dense" shot smaller than the camera rectangle leaves its surroundings at 4x scaled up (clean, a little softer).
- On a phone the overview of a desktop screen is the whole picture letterboxed: small by nature. Give phone scenes a
  `phoneBox`, or capture a 390 wide picture and use `"frame": "phone"`.
- Resizing the window in the middle of a move: the move finishes, then the camera makes one short correcting glide.
- The boxes of the demo tour are hand-estimated; real tours should take them from the capture `.json`.
- `/os/shots/` has no long cache header in `vercel.json` yet (pictures carry `?v=`, so a year would be safe).

## Re-skinning

Edit only the first block of `os/assets/css/tour.css`: colors, fonts, sizes, radii, shadows, easings, durations, frame
sizes, camera padding. The player reads the motion and layout tokens when it starts (and again when the layout switches
between desktop and phone). Then run `build-tours` so the page links the new file.

## Notes for the next person

- Paths are absolute (`/os/...`), as on the live site: serve the repo root locally.
- `os/tour_demo.html`, `tools/manifests/demo*.json` and `os/shots/demo/` are a test tour: delete them before release.
- Capture `.json` files do not record where a `clip: { selector }` shot was cut. That is why a 6x "dense" shot needs
  `detailAt` (a box of the base shot with the same selector and pad). If `run.cjs` wrote `clip: {x, y}` into the `.json`,
  the encoder could place dense shots with no hint.
- A dense shot should cover the whole camera rectangle of its beat (at 6x the camera shows 427 x 267 layout px on the
  largest stage). Where it is smaller, the rest of the crop is the 4x master scaled up: still clean, slightly softer.
- Map tiles are never sharper than 2x: do not push deep into them (master plan section 7).
