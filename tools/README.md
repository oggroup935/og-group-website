# OG OS tours: generator and player

`tools/` is not deployed (see `.vercelignore`). It turns captured pictures of real app screens plus a
manifest into the static tour pages under `os/`. Its output is committed; Vercel runs no build.

```
tools/manifests/<tour>.json        authoring file: chapters, scenes, beats, sentences, boxes by name   (you write this)
tools/manifests/<tour>.shots.json  index of the encoded pictures                                       (generated, commit it)
tools/manifests/_tours.json        numbers and deep links of every built tour, for the main page       (generated, commit it)
tools/encode-shots.mjs             capture masters (PNG + .json) -> os/shots/<tour>/*.avif|jpg
tools/build-tours.mjs              manifest + index -> os/tour_<tour>.html (tour inlined);  --check validates a manifest
tools/tour-lib.mjs                 shared: reads manifests and capture .json files, resolves boxes, finds problems
tools/copy.mjs                     the notices that tours and pages share, written once (sample data, AI photos, figures)
tools/check/                       local checks: frame strips, sharpness proof, input tests, step walks, smoothness scan
tools/build-pages.mjs              writes os/index.html, os/reps.html and os/investors.html (the three pages are GENERATED: never edit them by hand)
tools/site-map.json + encode-site.mjs   screen pictures of the main page: slots -> os/assets/img/site/screens/
tools/place-photos.mjs             puts the chosen photos into os/assets/img/site/photos/ in every size (give it a folder with ONLY the pictures to place)
tools/serve.mjs                    tiny preview server for the repo root
os/assets/js/tour.js               the player (plain JavaScript, no dependencies)
os/assets/css/tour.css             the look; the first block holds every token (art direction, sections 2 and 9)
os/shots/<tour>/                   encoded pictures (generated, committed). Files that start with "_" are not the encoder's.
```

## Run

```sh
node tools/build-tours.mjs --check admin   # 1. validate the manifest against the capture .json files (instant, writes nothing)
node tools/encode-shots.mjs admin          # 2. encode: reads /home/user/demo-env/capture/out/<captures>/, writes os/shots/admin/
node tools/build-tours.mjs admin           # 3. write os/tour_admin.html   (no argument: every manifest)
tools/check/serve.sh 4477                  # http://localhost:4477/os/tour_admin.html  (serves the repo root; pages use /os/... paths)
```

- `--check` and `encode-shots` take a tour name or a path to a manifest file. Both stop on an error; warnings do not stop them.
- `encode-shots` needs `sharp`: `tools/node_modules/sharp` if present, otherwise `/home/user/demo-env/node_modules/sharp` (0.35).
  Options: `--jobs N` (default: number of CPU cores), `--force` (encode everything again), `--captures /abs/dir`,
  `--no-verify` (skip the PSNR measurement), `--out /abs/dir` (scratch folder for tests; the index goes there too).
- A file is encoded again only when its inputs changed (the SHA-1 of the master's bytes, the crop, the operation, `SETTINGS`).
  Touching a master or changing a sentence costs nothing. A second run of an unchanged tour takes about 3 seconds.
- Run `build-tours` again after any change to a manifest, to `tour.js` or to `tour.css` (the page links them with a content
  hash, because `/os/assets/*` is cached for 30 days).

## The manifest (`tools/manifests/<tour>.json`)

One scene = one app screen. **Beat 1** shows the whole screen with the MACRO sentence ("what it is for"). **Beat 2** moves
the camera to the MAIN feature (a named box from the capture `.json`) with its sentence ("its main feature"). Add beats only
for a real sequence. Plain JSON: no comments, no trailing commas.

### Top level

| field | required | meaning |
|---|---|---|
| `tour` | yes | `admin`, `sales`, `investor`. Page: `os/tour_<tour>.html`, pictures: `os/shots/<tour>/`. Lower-case letters, digits, dashes. |
| `name` | yes | "Admin tour", "Sales Workspace tour", "Investor Portal tour". Shown in the top bar, the page title, the intro label ("ADMIN TOUR · 13 SCREENS · ABOUT 4 MINUTES", counted for you) and the end label ("END OF THE ADMIN TOUR"). |
| `world` | yes | `"admin"`, `"sales"` or `"investor"`. Picks the end card's join button, its small line and the default end title and sentence (wording of the trust file, section 4; the table is `WORLDS` in `tools/tour-lib.mjs`). |
| `captures` | no | Folder under `/home/user/demo-env/capture/out/` (default: same as `tour`). For example `"admin-a"`. One folder per manifest; pictures from elsewhere come in through `shots` (below). |
| `description` | no | The page's meta description. |
| `intro` | no | `{ "title": "...", "text": "...", "photo": {...} }`. Title up to 9 words (default: `name`), one or two sentences. Optional: `"kicker"` (replaces the counted line), `"start"`, `"auto"` (button words). The sample-data line and the AI-photo notice are added for you. |
| `end` | no | `{ "title": "...", "text": "...", "photo": {...} }`. Defaults come from `world`. Optional `"kicker"`. |
| `others` | no | The two small cards on the end card: `[{ "name": "Sales Workspace", "href": "/os/tour_sales.html" }, { "name": "Investor Portal", "href": "/os/tour_investor.html" }]`. |
| `shots` | no | Per picture id: add or correct boxes, crop a picture, or bring in a picture from another folder (below). |
| `chapters` | yes | The tour, in order. |

**Photo** (on `intro`, `end` and each chapter): `{ "src": "/os/assets/img/site/<file>.avif", "fallback": "/os/assets/img/site/<file>.jpg",
"alt": "AI-generated image: a porch with the light on.", "position": "50% 40%" }`. `src` must be a site path under `/os/`.
`alt` is required and, for an AI picture, must start with `AI-generated image: `. The tag `AI IMAGE` is added by the player
(long form "AI-generated image. Not a real property." on the end card). A real photo: add `"ai": false` (no tag). No photo: the
card is text only. Photos are 4:5 on desktop and cropped to 4:3 on phones (`position` = CSS `object-position`).

**`shots`**: `"<shot id>": { ... }` with any of
- `"boxes": { "score": { "x": 264, "y": 372, "w": 992, "h": 62 } }` : extra or corrected boxes, in layout px of the master picture;
- `"crop": "safeArea"` or `"crop": { "x": 0, "y": 0, "w": 1280, "h": 520 }` : the encoder cuts the master to this box first, so
  nothing outside it is in any file that ships. Use it for a screen that must not be shown whole (art direction, section 9,
  "Screens that must not be shown whole"). Box coordinates of that shot then count from the crop's corner (done for you);
- `"file": "/abs/path/picture.png"` (+ `"dpr": 4` if there is no `.json` beside it) : a picture from another folder. The id is
  then a name you choose. Its `.json` beside it is read if it exists.

### Chapter

| field | required | meaning |
|---|---|---|
| `id` | yes | Used in the URL (`#ch/<id>`). |
| `title` | yes | Up to 5 words. Caption line "CHAPTER 2 · WORK THE FIELD", the chapter card, the rail's groups. |
| `text` | yes | One sentence for the chapter card (up to 30 words). |
| `card` | no | `false`: no card before this chapter (use it for chapter 1, which comes right after the intro). |
| `photo` | no | See Photo. |
| `scenes` | yes | At least one. |

### Scene

| field | required | meaning |
|---|---|---|
| `id` | yes | Deep link: `#<id>` (beat 1), `#<id>/2` (beat 2). Lower-case letters, digits, dashes. Unique in the tour. Not `end`, not `ch`. |
| `shot` | yes | Capture id: `<captures>/<shot>.png` + `<shot>.json`. |
| `name` | yes | The screen's name: "Lobby", "Field Map". Up to 22 characters. Caption label ("LOBBY · WHAT IT IS FOR"), rail label ("02 · Lobby"), chapter card list. (`kicker` is read as an old spelling of `name`.) |
| `title` | yes | Up to 5 words, up to 40 characters. |
| `alt` | yes | Alt text of the picture: what the screen is, one sentence. Missing = error. |
| `address` | yes for browser frames | The address pill: `"ogdeals.company/admin/leads"`. No ids, no query strings. |
| `frame` | no | `"browser"` (default) or `"phone"` (for 390 px wide captures). |
| `aiPhotos` | no | `true` when the screen itself shows AI photos (deal photos, lead photos): the frame's tag reads `SAMPLE DATA · AI IMAGES` instead of `SAMPLE DATA` (decision B3). |
| `mapCredit` | map scenes | The map's credit as text, for example `"Map data ©2026 Google"`. Shown under the frame on every beat (on phones it replaces the "A real screen..." line). `false` = looked at: the page has a map, but no map is in this picture (a close-up of a panel), so no credit line is shown. |
| `keep` | map scenes | Box name (or a list of names, or a box written in place) that must stay inside the view on **every** beat: the box of the map's own credit line. The camera of a push-in is widened to include it; the check fails a whole-screen or glide beat that leaves it out. `false` = looked at: the map's own credit line is not in this picture (the window cuts the map) or a push-in has to leave it out, and the credit under the frame is the scene's credit. A box written in place can also hold every push-in of the scene against an edge of the picture (see "Map scenes"). |
| `beats` | yes | At least one. |

### Beat

| field | meaning |
|---|---|
| `text` | The sentence. Required. Up to 18 words and 150 characters. |
| `title` | A title for this beat only (default: the scene's). Up to 5 words. |
| `label` | The second half of the gold label. Default: "What it is for" on beat 1, "Its main feature" on every later beat. |
| `name` | Another screen name for this beat only (rare). |
| `box` | Push in on a named box (or `{ "x":..., "y":..., "w":..., "h":... }` written in place). |
| `phoneBox` | A tighter box used on phones (screens narrower than 480 CSS px). See "Phones". |
| `pad` / `phonePad` | Air around the box in layout px. Default 28 / 14. |
| `phoneView` | The exact part of the picture a phone shows on this beat: `{ "x":..., "y":..., "w":... }` in layout px (the height is w / 1.6). The same content on every phone width. With it `phoneBox` only names the lit window (leave it out for none) and `phonePad` has no effect. |
| `phoneShot` | Id of a picture of this screen captured in a narrow window (450 layout px). Phones show it on this beat instead of a close-up of the wide screen: its lines wrap, so none is cut. `phoneView` and `phoneBox` are then read on that picture. |
| `phoneKeep` | `false`, beside `phoneView`, in a scene with `keep`: looked at and decided that on phones this beat shows its close-up without the `keep` boxes. The wide view that holds them cannot be read on a phone (a panel beside a map), and the credit under the frame is the credit there. Wider screens still hold them. Without it a phone view that leaves a `keep` box out is an error. |
| `phoneAir` | The light's margin around the lit window on phones, in screen px: one number or `[top, right, bottom, left]`, each 0 to 16. Default 6. For a box that stands close under another line. |
| `highlight` | `false`: do not dim the surroundings after the camera lands. Default: on (skipped by itself when the box fills the screen). |
| `glide` | Instead of `box`: keep the full width and scroll down like a page, to a named box or to a number (layout px from the top). |
| `shot` | Switch to another picture of the same screen (same layout width). It cross-fades in place and stays for the following beats. Give the beat its own `alt`. |
| `detail` | Id of a 6x capture of a small area, for a deeper push-in on this `box`. See "6x detail shots". |
| `detailAt` | Only for old captures without `clip` in their `.json`: the box of the base shot that sits where the 6x shot was cut. |
| `alt` | Alt text for this beat's picture (when `shot` changes it). |

### One full example scene for each kind of beat

```json
{
  "tour": "admin", "name": "Admin tour", "world": "admin", "captures": "admin-a",
  "description": "For the business owner. See your leads, calls, deals and money in one place.",
  "intro": { "title": "Run the whole business from one place.", "text": "For the business owner. See your leads, calls, deals and money in one place.",
             "photo": { "src": "/os/assets/img/site/intro-admin.avif", "fallback": "/os/assets/img/site/intro-admin.jpg", "alt": "AI-generated image: a desk with a lamp on in the evening." } },
  "end": { "photo": { "src": "/os/assets/img/site/end-card.avif", "fallback": "/os/assets/img/site/end-card.jpg", "alt": "AI-generated image: a front door with the porch light on." } },
  "others": [ { "name": "Sales Workspace", "href": "/os/tour_sales.html" }, { "name": "Investor Portal", "href": "/os/tour_investor.html" } ],
  "shots": {
    "20-market-map": { "crop": "safeArea" },
    "04-field-intel": { "boxes": { "areas": { "x": 836, "y": 438, "w": 420, "h": 362 } } }
  },
  "chapters": [
    {
      "id": "day", "title": "Start the day", "text": "The screens a business owner opens first.", "card": false,
      "scenes": [
        {
          "id": "lobby", "shot": "01-lobby-goals", "address": "ogdeals.company/admin",
          "name": "Lobby", "title": "Your day against your goals",
          "alt": "The Lobby screen: a greeting, five counts for today and the goals panel.",
          "beats": [
            { "text": "The Lobby greets you and shows where the business stands today." },
            { "box": "goals", "phoneBox": "conversations", "title": "The goal and the count",
              "text": "Set a goal for the week or the month. The app counts it for you." }
          ]
        },
        {
          "id": "leads", "shot": "03-leads-center", "address": "ogdeals.company/admin/leads",
          "name": "Leads Center", "title": "Every lead in one list",
          "alt": "The Leads Center: tabs, an overview of the whole list and the lead cards.",
          "beats": [
            { "text": "The Leads Center holds every lead your business has." },
            { "box": "overview", "pad": 40, "phonePad": 10, "highlight": false, "text": "The overview counts the list, so you see where to work first." },
            { "glide": "firstcard", "label": "Further down", "text": "Each lead is a card with its score and its next step." },
            { "glide": 0, "text": "A number glides to a fixed offset from the top (here: back to the top)." }
          ]
        },
        {
          "id": "upload", "shot": "02-upload-center", "address": "ogdeals.company/admin/upload",
          "name": "Upload", "title": "Bring your list in",
          "alt": "The Upload screen before a file is chosen.",
          "beats": [
            { "text": "Upload a list of owners and the app checks every row." },
            { "shot": "02-import-check", "alt": "The Upload screen after the check: rows counted and sorted.", "text": "After the check you see what will be added and what is skipped." },
            { "box": "summary", "text": "A push-in on a box of the second picture." }
          ]
        },
        {
          "id": "greeting", "shot": "01-lobby-welcome", "address": "ogdeals.company/admin",
          "name": "Lobby", "title": "A deeper push-in",
          "alt": "The Lobby screen with the welcome panel open.",
          "beats": [
            { "text": "Beat 1 is always the whole screen." },
            { "box": "greeting", "detail": "01-lobby-greeting-6x", "text": "With a 6x capture of this area the camera goes three times closer." }
          ]
        }
      ]
    },
    {
      "id": "field", "title": "Work the field", "text": "Leads, sold houses and graded areas on one map.",
      "photo": { "src": "/os/assets/img/site/ch-field.avif", "alt": "AI-generated image: a quiet street at dusk." },
      "scenes": [
        {
          "id": "field-map", "shot": "04-field-intel", "address": "ogdeals.company/admin/map",
          "mapCredit": "Map data ©2026 Google", "keep": "mapCredit",
          "name": "Field Map", "title": "Everything on one map",
          "alt": "The Field Map: leads, sold houses and graded ZIP areas on one map of the Cleveland area.",
          "beats": [
            { "text": "Leads, sold houses and graded areas share one map." },
            { "box": "areas", "text": "Each ZIP shows its estimated rent, prices and your leads." },
            { "shot": "04-field-layer-comps", "alt": "The Field Map with only the sold houses shown.", "text": "A second capture at another real map zoom cross-fades in place." }
          ]
        },
        {
          "id": "deal-photos", "shot": "11-deal-top", "address": "ogdeals.company/admin/deals", "aiPhotos": true,
          "name": "Deal page", "title": "The deal on one page",
          "alt": "A deal page with photos of the house, the price and the buyer.",
          "beats": [ { "text": "This screen shows AI photos inside the app, so its tag says so." } ]
        },
        {
          "id": "phone-view", "shot": "30-portal-phone", "frame": "phone", "address": "ogdeals.company/invest/open",
          "name": "On a phone", "title": "The same deal on a phone",
          "alt": "An open deal page on a phone.",
          "beats": [
            { "text": "A 390 px wide capture sits in a quiet phone frame." },
            { "box": "price", "text": "The camera pushes in on a phone picture the same way." }
          ]
        }
      ]
    }
  ]
}
```
(The shot ids and box names above are examples. Take the real ones from the capture folder; `--check` tells you what each shot has.
A working manifest on real masters: `tools/manifests/demo.json`.)

### Rules

**Box names.** A box is a name from the capture's `.json` (`"boxes": { "goals": { "x", "y", "w", "h" } }`), in layout px of the
picture (CSS px, counted from the picture's top-left corner). Names are case-sensitive. The camera goes where the box is, so
a wrong box is a wrong camera: look at `capture/out/<tour>/preview/<id>.jpg` (boxes drawn in red). `--check` reports a name
that does not exist (and lists the names the shot has), a name the capture run could not find on the page (`missingBoxes`),
a box that lies outside the picture (error) and a box cut by the picture's edge (warning: only the part inside is used).

**The camera.** No `box`: the full width of the picture from its top, in the 16:10 window. `box`: the box plus `pad`, grown to
16:10, centered, kept inside the picture. It never goes closer than the master has pixels for on a 2x display: a 4x master
is shown at most 2 CSS px per layout px (640 x 400 layout px fill the largest stage), a 6x detail at most 3 (427 x 267).
A smaller box is simply shown smaller inside that view; `--check` says how much of the frame it fills and warns under 55%.
A push under 2x takes 1.2 s, a push of 2x or more and any move back out takes 1.6 s. `glide`: full width, the box centered in
the window (or its top edge 32 px under the window's top when it is taller than the window).

**Phones** (screens narrower than 480 CSS px). The frame is 16:10 and about 366 px wide. Beat 1 shows the whole screen, for
orientation. A push-in ends at 0.9 of real size or more (and never above 1.33): the view is about 407 x 254 layout px. A box
larger than that is shown **from its top-left corner**. Give `phoneBox` to choose the part that matters (the number, the
headline, the first row). `--check` prints a note for every box that will be cut this way.

Better than a tighter box: say exactly what the phone shows. `phoneView` fixes the part of the picture, chosen so that no
word is cut at any edge. Where the wide screen's lines cannot fit a phone at all, `phoneShot` names a capture of the same
screen in a 450 px window (ids ending in `-n` in the capture specs): the text wraps there as it does in the app on a phone.
The player changes to that picture with a camera move when the view stays in place, and with a calm cross-fade otherwise.
`node tools/check/tour-phone-edges.mjs --all` reads the masters and fails when a phone close-up cuts ink at an edge.

**Phone frames.** A 390 px wide capture (viewport 390 x 844) gets `"frame": "phone"`. Do not put a phone picture in a browser
frame (warning). `phoneBox` has no effect there. Pictures of one scene must share a layout width (error).

**6x detail shots.** For a deep push-in on a small, dense area: capture that area alone with `clip: { selector, pad }` and
`dpr: 6`, in the same page state as the base shot, then name it in the beat: `"box": "greeting", "detail": "<6x shot id>"`.
The encoder places it from the `clip` position the capture runner writes into both `.json` files and confirms the place by
comparing pixels (it stops if they differ: wrong state or wrong shot). Old captures without `clip`: add `"detailAt": "<box>"`,
a box of the base shot with the same selector and pad; the place is then searched within 3 px. The 6x picture should cover
the whole camera view of its beat (427 x 267 layout px on the largest stage): where it is smaller, the rest of the view is the
4x master scaled up (clean, a little softer). `--check` prints the sizes when that happens.

**Map scenes.** Map tiles are never sharper than 2x: do not push deep into the tiles. Push in on the panel beside the map, or
use two captures at two real map zooms (`"shot"` on a later beat cross-fades them). Every map scene has `mapCredit` (the text)
and `keep` (the box of the map's own credit line, named in the capture spec). With `keep`, every push-in is widened so the
credit line stays inside the view, uncropped, also on phones. `--check` gives an error when a beat would leave it out and a
warning when a capture is marked `needsMaps` but the scene has no `mapCredit`.

Two more uses, both on the Market Map (a map with a panel of text beside it). A phone cannot read the panel in a view that
wide: give the beat a `phoneView` on the panel and `"phoneKeep": false`, and phones show that close-up while wider screens
keep the map and its credit line. And `keep` takes a box written in place that only holds the view against an edge: a thin
strip along the picture's lower edge (`{ "x": 300, "y": 784, "w": 900, "h": 12 }`) makes every push-in end at the picture's
bottom, where it cuts no button of the map and no row of the panel. Where no push-in can hold the whole credit line (the
Sales map is wider), name the part with the copyright text in place, so that this part stays in every view.

The same holds for a card with a map in it. On the investor's My Deals screen the Market card has buttons from edge to
edge, so a close-up of the deals beside it would cut one of them: the scene keeps the card's box, written in place, and
wide screens get a gentle push-in on both cards with the light on the deals. Phones get the deals alone (`phoneView`).

**Alt texts.** Scene `alt`: what the screen is and what is on it, one sentence ("The Lobby screen: a greeting, five counts for
today and the goals panel."). A beat that changes the picture gets its own `alt`. AI photos: `AI-generated image: ...`.
Detail crops carry an empty alt (they are copies).

**Caption lengths and words** (trust file, section 7; `--check` warns). Title: up to 5 words and 40 characters. Sentence: up
to 18 words and 150 characters, one idea, "you" and "your", present tense. Screen name: up to 22 characters. Chapter text and
card texts: up to 30 words. No exclamation marks. Words from the banned list (cockpit, engine, pipeline, powerful ...) are
reported. Calculated figures are "estimated" or "suggested" on first mention.

### `--check`

`node tools/build-tours.mjs --check <tour or path>` reads the manifest and the capture `.json` files (and only the first
24 bytes of each PNG, for its size). It encodes nothing and writes nothing. Exit code 1 when there is an error.

- **Errors** (encode and build refuse): a missing master picture, a `.json` that belongs to another picture or to a draft run,
  an unknown or outside box, a scene without `alt`, `title` or beats, a beat without `text`, scene ids used twice, pictures of
  one scene with different widths, a `keep` box outside a beat's view, an AI photo whose alt does not start as required.
- **Warnings**: text too long, banned words, no `name` or `address`, a box cut by the picture's edge, a box that needs more
  pixels than the master has (with the numbers), a master narrower than the largest stage, a map scene without `keep`,
  a photo file that is not there yet.
- **Notes**: boxes that phones will show from their corner, a 6x shot smaller than the view, a draft shot after the master.

## Links and addresses (for the main page)

- Tours: `/os/tour_admin.html`, `/os/tour_sales.html`, `/os/tour_investor.html`. Home: `/os/`. Rep page: `/os/reps.html`.
  On `os.oggroupholdingsllc.com` the bare address `/` and the short addresses `/tour_admin`, `/tour_sales`,
  `/tour_investor`, `/reps`, `/investors` are temporary redirects in `vercel.json` to the `/os/...` addresses.
  They must be redirects, not rewrites: Vercel serves an existing file before it looks at a rewrite (the seller site's
  `index.html` sits at the root, so a rewrite of `/` never ran), and with `cleanUrls` a rewrite whose destination ends
  in `.html` finds nothing. Found on the live host on 22.12.2026: `/` showed the seller site and the short addresses
  gave 404. A host rule cannot be tried on a preview link (another host): check it on the live host after a merge.
- **Deep links**: `/os/tour_admin.html#<scene id>` opens that screen at beat 1 without the intro card; `#<scene id>/2` opens
  beat 2; `#ch/<chapter id>` a chapter card; `#end` the end card. An unknown id opens the intro.
- `tools/manifests/_tours.json` is rewritten by every build: per tour `screens`, `minutes`, the ready line
  `"13 screens · about 4 minutes"`, and every scene's `id`, `href`, `name`, `chapter` and first `shot`.
- The tour's top bar links to `/os/` (mark), `/os/#tours` ("All tours" and the close button) and `/os/#join` ("Join", and
  "Other ways to join" on the end card). The main page needs elements with `id="tours"` and `id="join"`.
  The close button goes back in history when the visitor came from the main page and has not jumped inside the tour
  (so the main page reopens where it was); otherwise it follows its link.
- **Page to page (view transitions).** `tour.css` carries `@view-transition { navigation: auto; }` inside
  `@media (prefers-reduced-motion: no-preference)`. The header mark has `view-transition-name: og-mark`. The stage frame
  (`#t-device`) has `view-transition-name: og-stage` whenever a screen is the current step. A link with a scene id
  (`...#lobby`) puts the frame on screen in the very first painted frame (the player script is render-blocking and lays the
  frame out before the first paint), so the card's picture on the main page can grow into it; the picture inside then joins
  with a plain 320 ms fade. A link without a scene id opens the intro card: there is no `og-stage` on that view, so the
  main page's picture simply cross-fades with the page, and the intro plays as usual. Browsers without the feature
  navigate plainly.
- **Cache.** Picture names carry the first 8 hex digits of the SHA-1 of their own bytes
  (`01-lobby-goals-2560.4eaec8f3.avif`), so `vercel.json` sets `Cache-Control: public, max-age=31536000, immutable` for
  `/os/shots/*`. `/os/assets/*` stays at 30 days; `tour.js` and `tour.css` are linked with `?v=<hash>`.

## What the player does

- **Steps.** Intro card, then per chapter a chapter card and its scenes' beats, then the end card.
- **Layout** (art direction, section 9). Top bar 64 px with the mark, the tour's name, Play, "All tours", "Join", close; its
  bottom edge is the progress line. Caption column on the left (counter, chapter line, gold rule, gold label, title,
  sentence, one short bar per beat, Back and Next). The frame in the middle, the rail of ticks on the right. Below 820 px:
  one column (frame, caption, Next full width, a row of ticks at the bottom).
- **Input.** Wheel or trackpad (one gesture = one step), keys (arrows, Space / Shift+Space, PageUp / PageDown, Home, End,
  Esc stops autoplay), click or tap on the picture (next), swipe (up or left = next), Back / Next, the rail. Autoplay starts
  only from Play or "Play it for me" and stops on any input.
- **URL.** `#<scene>`, `#<scene>/<beat>`, `#ch/<chapter>`, `#end`. Stepping replaces the history entry (Back leaves the tour
  in one press); jumps (rail, Home / End, "Watch again") push one. Editing the hash works.
- **Sharpness.** The screen is sized in steps (1280, 1120, 960, 800, 640, 480 CSS px wide) and the base picture exists at
  exactly 2x of each, so on a 2x display the overview maps picture pixels to device pixels 1:1. For every push-in the encoder
  cuts a detail crop at exactly the density the reference stage shows. It lives in the picture's own coordinates under the
  same camera transform as the base, so it cannot drift; it fades in during the last 320 ms of the move. The camera position
  is snapped to whole device pixels. A crop is used only when it covers the whole view.
- **The lit window.** When the camera has landed, everything outside the main feature dims one step (`--spot-dim`), 600 ms.
  No rings, no arrows.
- **Scene changes.** The next picture is decoded first, then dissolves in over the old one while it settles from 1.03 to 1;
  the old one drifts to 1.03 underneath. The frame, its bar and its tag never move; the address cross-fades.
- **Interrupting.** Rule: never cut a move. A new request during a move makes the move finish at 1.9x speed, then the player
  goes straight to the newest target in one transition (requests in between are skipped). A held key walks on only as fast
  as moves finish. The dim and a card photo's slow settle are not part of the step: they never hold up the next input.
- **Resize.** The layout follows at once; a running move finishes, then the camera makes one short correcting glide.
- **Reduced motion.** No camera travel, no scale, no wipe: every change is a short cross-fade. `?motion=reduce` forces it.
- **Accessibility.** The caption is an `aria-live` region; every picture has alt text; all controls are buttons or links in
  DOM order; a status line announces "Screen 3 of 13, step 2 of 2"; the rail's current tick has `aria-current="step"`;
  without JavaScript the page shows the tour as a text outline with the join links.

## Where the player differs from the art direction's text, and why

1. **Scene change.** Section 9 says the old picture fades to 0 while the new one fades in. Here the old picture stays opaque
   underneath until it is covered. A fade to 0 lets the frame's page color show through for a moment: the whole screen dips
   lighter and comes back. Token values (700 ms / 900 ms / 300 ms apart / 1.03) are the art direction's.
2. **Opacity easing of whole pictures.** `--tour-scene-in` is `cubic-bezier(.16,1,.3,1)`: used for opacity, a bright screen
   reaches half strength in the first 0.1 s (it pops). Scale uses the token's curve; opacity uses `--tour-fade-ease`
   (even). One token to change if the art director wants the original. The spot's dim uses the same even curve for its
   600 ms: measured with the token's own curve, 83% of the dim arrived in the first 150 ms (a pop).
   Round 3 (frame by frame scan, `smooth.cjs`): the first even curve, `cubic-bezier(.4,0,.3,1)`, still did 70% of a fade in
   its first half, so a bright screen leaving for a chapter card changed 32 of 255 levels in 100 ms. The curve is now the
   symmetric `cubic-bezier(.33,0,.67,1)` (soft at both ends, highest rate about 1.5x a straight line).
   The lit window: it used to go out in one frame whenever the next beat had a window too (the waiting fade-in's "before"
   value won over the fade-out). Now it fades over 450 ms, rides with the picture while the camera leaves (`spotRide`),
   and only then is moved and lit again (`spotGone`).
3. **`--tour-lock` (1200 ms).** Applied inside one unbroken stream of wheel events (a trackpad's inertia tail): a second step
   needs the lock to have passed and a new push. Separate gestures, keys and clicks follow the interrupt rule above
   (finish faster, then go), as approved in round 1. To drop them instead: one line in `request()`.
4. **Stage size.** The frame takes the largest of six fixed widths that fits, not every pixel it could
   (1440 x 900: 960 px, not 1014). That is what keeps the overview pixel-exact on 2x displays.
5. **Autoplay** ("Play" in the top bar, "Play it for me" on the intro) is not in section 9. Kept from round 1.
6. **Phones.** Section 11 asks for about 2.2x on every later beat. The rule here is the stricter one of the same section:
   a push-in ends at 0.9 of real size or more. `keep` (map credit) overrides it.
7. **Scene to card.** The whole frame fades out in `--tour-scene-out` (700 ms), not in the cards' short exit (450 ms):
   a bright screen going dark in 450 ms measured as a jump (44 of 255 mean change in one 150 ms step; now 35, over three).

## Picture quality and encode speed

Settings: `SETTINGS` at the top of `encode-shots.mjs`. Measured on the 4x Lobby master, 2560 x 1600 px, against the same
pixels before encoding (one thread, on this shared machine; "text" = the goals panel, 2008 x 833 px of small type):

| setting | size | time | PSNR | PSNR text | worst pixel | SSIM text |
|---|---|---|---|---|---|---|
| AVIF 4:4:4 q84 effort 5 (round 1) | 158 KB | 18.8 s | 48.68 dB | 48.43 dB | 37 | 0.99872 |
| AVIF 4:4:4 q84 effort 4 | 159 KB | 12.5 s | 48.35 | 48.11 | 32 | 0.99866 |
| AVIF 4:4:4 q84 effort 3 | 175 KB | 2.2 s | 48.01 | 47.64 | 37 | 0.99827 |
| AVIF 4:4:4 q84 effort 2 | 180 KB | 1.4 s | 47.61 | 47.20 | 39 | 0.99813 |
| **AVIF 4:4:4 q88 effort 3 (now)** | **211 KB** | **3.6 s** | **49.31** | **48.99** | **27** | **0.99857** |
| AVIF 4:4:4 q90 effort 3 | 223 KB | 3.3 s | 49.61 | 49.32 | 28 | 0.99869 |
| WebP lossy q92 + sharp chroma (round 1 fallback) | 195 KB | 1.0 s | 44.75 | 44.13 | 125 | 0.99763 |
| WebP lossy q96 + sharp chroma | 281 KB | 0.9 s | 45.45 | 44.77 | 126 | 0.99801 |
| JPEG 4:4:4 q90 (mozjpeg) | 347 KB | 0.6 s | 42.97 | 42.47 | 54 | 0.99493 |
| **JPEG 4:4:4 q92 progressive (fallback now)** | **456 KB** | **0.1 s** | **46.00** | **45.84** | **35** | **0.99670** |
| JPEG 4:4:4 q95 | 609 KB | 0.1 s | 48.05 | 47.92 | 25 | 0.99805 |
| WebP near-lossless 60 | 888 KB | 3.8 s | 56.38 | 55.71 | 2 | 0.99974 |
| PNG 256 colors | 607 KB | 1.4 s | 48.74 | 47.20 | 50 | 0.99669 |

- **AVIF: effort 5 -> 3, quality 84 -> 88.** Five times faster, 0.6 dB better than round 1 on the whole picture and on the
  text region, worst pixel 27 instead of 37, SSIM lower by 0.00015, 34% more bytes: 211 KB for the busiest screen, inside
  the art direction's budget (2560 px base: 220 KB or less). Not compared by eye at 300% in round 2 (numbers only).
- **Fallback: JPEG 4:4:4 instead of WebP.** Lossy WebP can only store color at half resolution; that is the smear on small
  colored text (worst pixel 125). JPEG at 4:4:4 keeps full-resolution color (worst pixel 35, +1.3 dB) and every browser
  reads it. It costs 2.3 times the bytes of the WebP, so the fallback is made only at the base widths 1280 and 2560 and at
  the full width of each detail crop. Only browsers without AVIF load it (Safari before 16.4). `?fmt=fallback` forces it.
- **Speed, 4 workers on this shared machine.** Demo tour (7 masters, 124 files): 61 s the first time, 3.4 s when only the
  fallback setting changed (every AVIF skipped by its key). Test set of 23 admin-a masters with 57 beats (359 files): 121 s,
  AVIF min 43.85 dB, median 49.43 dB; JPEG min 41.98 dB, median 46.41 dB. At that rate 100 shots take about 9 minutes.
  Weight of that set: AVIF 31.5 MB + JPEG 33.3 MB, so 100 shots are near 140 MB + 145 MB in the repository.
- Every encoded file's PSNR against its own source pixels is measured at encode time and stored in `<tour>.shots.json`
  (`files.*.psnr`, `.max`); the run prints the minimum and the median per format.

## Checks (`tools/check/`)

```sh
tools/check/serve.sh 4477                                                               # stop: kill $(cat /tmp/og-tour-serve.pid)
node tools/check/strip.cjs --hash lobby --do next --frames 16 --out /tmp/strip.jpg     # slow-motion frame strip + change curve
node tools/check/sharp.cjs --hash lobby/2 --master /home/user/demo-env/capture/out/admin-a/01-lobby-goals.png --mdpr 4
node tools/check/exact.cjs --hash lobby --vw 1440 --vh 900                              # is the screen a pixel-exact copy of the encoded file? (also --hash lobby/3)
node tools/check/look.cjs --steps "intro,lobby,lobby/2,end" --out /tmp/look            # still pictures of chosen steps
node tools/check/input.cjs                                                             # wheel, inertia, keys, clicks, resize, deep links, phone, reduced motion
node tools/check/auto.cjs                                                              # NOT updated in round 2 (still asks for ?fmt=webp and the old scene names): fix before use
node tools/serve.mjs 4480                                                              # plain preview server, also knows the short addresses (/reps, /tour_admin)
node tools/check/tour-walk.cjs --url http://localhost:4480/os/tour_admin.html --out /tmp/walk/admin [--mobile]   # every step as contact sheets + a report on the words in the frame bar
node tools/check/tour-shot.cjs --url http://localhost:4480/os/tour_admin.html --steps "market,market/2" --out /tmp/shots [--mobile]   # chosen steps at full size
node tools/check/tour-smooth.cjs --url http://localhost:4480/os/tour_admin.html --out /tmp/smooth [--mobile]     # every step change at quarter speed, a frame per 100 ms; flags jumps
node tools/check/page-checks.cjs                                                       # main page and rep page: layout, focus, no-JS, reduced motion, sharpness, form
node tools/check/page-entry.cjs                                                        # the entry of the main page, frame by frame, three sizes
node tools/check/hero-fit.cjs [--out dir] [--sizes 1280x720,820x1180]                  # first screen of the main page at 82 window sizes: is the house clear of the words?
node tools/check/land-fit.cjs [--out dir] [--sizes 667x331,844x390] [--pages index,reps,investors]   # a phone held the wide way: the first screen of the three pages at 22 window sizes
node tools/check/tour-fit.cjs [--tours admin] [--sizes 390x664,844x390] [--shots]      # every step of a tour at 26 window sizes: Next whole and reachable, words fit, card button in the first view
node tools/check/tour-stall.cjs [--tours admin] [--back]                               # every step change with every frame 400 ms late: reports a step that never comes to rest (a frozen tour)
node tools/check/tour-phone-edges.mjs --all                                              # every phone close-up, read on the masters: fails when a word is cut at an edge of the view (no browser)
node tools/check/tour-notes.cjs investor [outdir]                                      # the "Sources and notes" window of a tour at six window sizes
node tools/check/investor-page.cjs [outdir]                                            # investor page: cameras (laptop, phone), arrival at #invite, tour links and the way back, the form, reduced motion, no-JS, 7 sizes
```

## What was measured in round 2

All in headless Chromium with software drawing, 2x unless said. Nothing here was seen in Safari, in Firefox, on a real
GPU, with a real trackpad or on a real phone.

**Moves** (`strip.cjs`, 0.05 speed; the number is the mean change of the picture, of 255, between two frames 125 to 150 ms apart):

| move | result |
|---|---|
| push-in, Lobby 1 -> 2 | one smooth hill: 2.3, 6.3, 7.9, 8.7, 9.6, 9.5, 8.4, 7.2, 4.7, 4.4, 4.0, 1.1, 0.2. No spike |
| deep push, Lobby 2 -> 3 | camera the same shape (peak 9.6); the spot's dim then arrives over five frames (6.0, 13.6, 8.0, 3.1, 0.3). Before the fix: 19.3 in one frame |
| scene change, Lobby 3 -> Leads Center | dim off in 0.3 s (15.5, 17.2), then the new screen dissolves in over the old one: 3.4, 3.9, 4.2, 2.7, 1.1. Settled at 1.35 s |
| card -> scene (intro -> Lobby) | 0.4, 4.6, 11.1, 7.7, 30.1, 33.6, 17.9, 9.0, 3.8: dark page to bright screen, the fade's own S-curve, no step |
| scene -> chapter card | 4.6, 35.3, 29.5, 10.6, 1.7, then the photo's wipe (1 to 5). Before the fix: 20.6, 44.1, 9.3 |
| interrupt (second Next 0.35 s into the first move) | the first move ends at its own target (hurried), 1.1 at the hand-over, then the second move as one hill (3.8 ... 10.2 ... 1.5). Never a cut |

**Pictures**

- Overview frames are pixel-exact: screen against the decoded AVIF, worst channel difference 1 of 255, at 1440 x 900 and
  at 1800 x 960 (`exact.cjs --hash lobby`).
- The sharp crop and the base under it do not shift against each other: best whole-pixel offset 0, 0; sub-pixel estimate
  0.1 device px (`sharp.cjs`, Lobby 2 and Lobby 3). The 200% sheet shows the crop as crisp as the PNG master and clearly
  crisper than the scaled base (mean error against the master 1.62 with the crop, 2.40 without).
- **Push-in at the master's own density is pixel-exact** (`exact.cjs --hash lobby/3`, 1440 x 900: worst difference 1 of
  255). It was not until 19:12: 4.1% of values were off by more than 1, worst 71, along every edge. Cause: `will-change`
  kept on the pictures at rest made the browser stretch an older painting. The hints now apply only while
  `aria-busy="true"` (one rule in `tour.css`). Seen in headless software drawing only: check a real GPU.
- **OPEN: a gentle push-in is not pixel-exact.** Lobby 2 on a 1280 px stage (crop at 2.415 px per layout px): 6.0% of values
  differ by more than 1, worst 113. The encoder cuts such a crop on whole layout pixels, not on the screen's pixel grid at
  that zoom, so the browser shifts it by a fraction of a pixel. It still carries more detail than the base under it.
  To close it: cut the crop on the reference camera's device grid in `encode-shots.mjs` (sub-pixel resample of the master).
- A detail crop exists in two widths only (full and half). On stages other than the one it was cut for, the browser
  scales it (0.5 to 0.875): more pixels than the screen has, but not 1:1.
- `sharp.cjs` prints a PSNR near 28 dB for both rows: its screenshot starts one device pixel beside the screen, so
  that number says nothing. `exact.cjs` searches the offset; `sharp.cjs` does not yet.

**Input** (`input.cjs`): 34 of 34 pass. Wheel burst, 1 s inertia tail, held key, double key, three clicks, Home / End /
PageUp / Space, resize during a move, deep link after reload, rail jump with Back and Forward, focus order, aria-live,
no long tasks, only transform and opacity animate, reduced motion (no camera travel), phone swipes and tap. Three
failed on the first run: two background-color transitions on the small ticks (removed), and two expectations of the test
itself (the button's class name; two swipes 0.55 s apart are two steps, the second taken only after the lock time).

**Looked at, not measured**: desktop 1440 x 900 (intro, Lobby 1 to 3, chapter card, map scene, end card); phone 390 x 844
at 3x (Lobby 2, chapter card: no overlap in the frame's bar, photo above the text). `?fmt=fallback` loads only the JPEG
files (base 2560, crop 2565), no page errors.

**Not checked at all**

- The page-to-page view transition (names `og-mark`, `og-stage`): written, never run against the main page.
- Safari, Firefox, a real GPU, a real trackpad, a real phone, a phone-framed scene inside the phone layout.
- AVIF q88 effort 3 by eye at 300% (numbers only).
- A real 6x capture with `clip` in its JSON (the placement code ran only on the older `detailAt` path); `crop` on a real shot.
- `auto.cjs` (autoplay) after the restyle.
- `--captures <dir>` in a build (added at the end of round 2; only the plain build of the demo was run after it).

## Notes for the next person

- Paths are absolute (`/os/...`), as on the live site: serve the repo root locally.
- The test tour (`tour_demo`) was deleted in round 3. The check tools now open `tour_admin.html` by default.
- The camera's own numbers (padding 28 / 14, phone limits 0.9 and 1.33, the 480 px line) are constants at the top of
  `tour.js`, not CSS tokens, because the encoder cuts the detail crops with the same numbers. Change them there, then
  re-encode.
- Font files: the six of the main page, in `os/assets/fonts/` (`c0779881fc05.woff2`, Sora 600, was copied in from the
  prototype in round 2).

## Round 2 log (F2, 21 Dec 2026, started 18:20 UTC)

- 18:24 Read the brief, the master plan, decisions 11, the art direction, the trust file, the mock. Plan written.
- 18:45 Done and running: new `tour.css` (tokens of sections 2 and 9), new page shell, `tour.js` (caption column, spot dim,
  rail ticks, intro / chapter / end cards with photo wipe, tags of B3, phone 16:10 frame with the 0.9 rule, `keep`, view
  transition names), `tour-lib.mjs`, `--check`, the parallel encoder with content hashes, `vercel.json`, the demo tour on
  five admin-a masters. First looks at 1440 x 900 and 390 x 844: no page errors.
- 18:52 Speed test: 23 masters, 359 files, 121 s.
- 18:56 Frame strips of six moves. Two fixes from them: the spot's dim on the even curve; scene to card in 700 ms.
- 19:02 `sharp.cjs`, `exact.cjs`: overview exact, no shift between crop and base, push-in NOT pixel-exact (open, see above).
  The frame is now moved onto whole device pixels after layout (the stage cell started at x = 372.59).
- 19:09 `input.cjs` 34 of 34 after removing two color transitions and correcting two expectations. Phone looks, fallback run.
- 19:12 Found why push-ins were resampled (`will-change` at rest); fixed in `tour.css`; Lobby 3 is pixel-exact again.
- 19:15 `input.cjs` again after that change: 34 of 34.
- Not done: view transition test, `auto.cjs`, crops of gentle push-ins on the device grid.
- Server left running: `tools/check/serve.sh 4477` (stop: `kill $(cat /tmp/og-tour-serve.pid)`).

## Round 3 (22 Dec 2026): where the pictures come from, and how to take one again

The pictures are taken from the real app, running as a private local copy with sample data ("OG Group", made-up people,
real public market numbers). That copy is NOT in this repository. Its tools, seeds, database snapshots and the 4x master
pictures are saved in the project folder `og-os-site/demo-env/` (see the README there). In the build container it lives
in `/home/user/demo-env`.

- **One capture runner**: `capture/run.cjs <spec> [--only id,id] [--draft] [--out dir] [--clock keep|ISO]`. A spec
  (`capture/specs/admin-a|admin-b|sales|investors.cjs`) lists the shots: who is signed in, the address, the real
  gestures (click, hover, scroll) and the named boxes. Each master is a PNG at 4x of a 1280 x 800 window plus a `.json`
  with the boxes, the `clip`, `capturedAt`, `demoAt` and `glass`.
- **Fixed demo clock**: `capture/reshoot.sh <spec> <id>[,<id>]` restarts the app with its clock at the moment the master
  was first taken (libfaketime) and moves the browser's clock there too, so counters, due lists and greetings come out
  the same on any day. Shots listed together must be neighbours in time. `capture/reshoot.sh off` = real clock.
  The database keeps real time: look closely at any screen that WRITES while the clock is moved.
- **Frosted glass needs the GL compositor.** The app's top bar, cards and menus are frosted (`backdrop-filter`).
  Headless Chromium draws that in software and gets it wrong: text under a frosted bar shows through sharp and faint.
  `reshoot.sh` therefore runs the full browser under `xvfb-run` with ANGLE on SwiftShader (`CAPTURE_GL=1`), and the
  runner refuses to start unless `chrome://gpu` reports "Compositing: Hardware accelerated". The master's `.json` says
  `"glass": "gl"` or `"sw"`. Any SCROLLED picture with a frosted bar in the frame must be `gl`. Unscrolled pictures are
  the same both ways (measured: at most 11 levels apart).
- **Close-ups** (`dpr: 8` with a `clip` function in the spec) are taken when a beat goes closer than the 4x master
  allows, for example the source line of a ZIP card.
- **Honesty rule**: a spec may hide only a display bug that the app's own polish change fixes, or a line that exists only
  because the private copy has no phone account or key. Gestures are real ones. Nothing is drawn over a picture.
- **After a change to the sample data**, dump the text of every screen before and after and compare, so every picture
  that changed is taken again and no two screens disagree on a number (`scratch-tools.tgz`: `acq/dump.cjs`, `sweep.cjs`).
- **A `crop` shorter than 16:10 letterboxes the frame.** Prefer to capture the window scrolled to the right place.
  The Market Map pictures are scrolled so that the top bar, 28 px of the page and the whole color legend are in the
  window (offset 82 in the specs), and the tours use the full picture with no crop.
- **Map pictures**: keep Google's logo and the map credit visible (no chip or button of the app may sit on them), and
  give the scene a `mapCredit` line.

What changed in the player in round 3: a lit window no longer goes dark for one frame when the next step also has one;
the fading window rides with the camera; the card photo fades in; a two-line label when a step name is long
(`fitLabel`, class `is-two`); the address pill is never blank.

## The first screen (22 Dec 2026): the photo's subject and the words never share a spot

The hero photo has a subject on its right half (the house; on the rep page the lamp and the window). Rules in
`os/assets/css/site.css`, block "main hero":

- **Side by side** (words left, subject right) is the base. The photo's box is wider than the hero and runs out on the
  right (main page 8%, rep page 12%), which moves the subject away from the headline. The headline stops at 78px
  (rep page 68px): larger, its last line reached the roof on 1536 to 1680 wide screens.
- **Stacked** (photo band on top, words under it) in a phone, a window narrower than 800px and a window squarer than
  6:5. Two grid rows: the words take what they need, the photo takes the rest of the first screen and never less than
  `--band-min`, which is what the whole house needs between the header and its tag.
- **A phone held the wide way** has a first screen of its own, side by side and compact (see "A phone held the wide
  way" at the end of this file).
- Phones show the same 16:9 photo as desktops (there is no phone cut any more): the whole house must be in view.
- The photo's tag ("AI-generated image...") is the last child of the text column on the main page. Side by side it
  closes the column, so it cannot sit on a button in a short window. Stacked it is the picture's caption, on the lower
  left of the band.
- In a short window (740px high or less) the steps are tighter and the headline a little smaller, so the first screen
  still ends on the top edge of the app window.

`node tools/check/hero-fit.cjs` measures all of this on the real page (distance between each piece of text and the
house's outline, pieces sitting on each other, headline lines, what is below the first screen) and writes one still
per size. The sizes it still lists are known and accepted: on a tablet on its side the house's right wall runs out of
the window by 8 to 12%, and in small square windows and small phones the buttons are below the first screen. **A new hero photo needs a new outline**: the constant `HOUSE` at the top of the tool (shares of the
photo's width and height, traced by eye on a brightened copy).

## Tours in every window (22 Dec 2026): the picture takes the room the words leave

Found by testing with real phone windows. A phone's browser shows its bars, so a 390x844 screen is a 390x664 window, and
a small iPhone is 375x548. At those sizes the old layout cut the Next button on every phone-shaped screen, and on a
small iPhone it cut the text on 35 of 41 steps. A phone held sideways showed only the picture.

What the player does now (`measure()` in `tour.js`, sizes in `tour.css` under `[data-tight]`):

- **One column or two.** One column (picture above the words) below 820 px and on an upright tablet (narrower than
  1100 px and clearly taller than wide). Two columns otherwise, also for a window shorter than 500 px that is wider than
  tall (a phone on its side).
- **The words are measured first.** `capNeed()` fills a hidden copy of the caption with every step of the tour and takes
  the tallest. In one column the picture gets what is left: it may give up 6% of its width, then the tighter set of sizes
  is tried (`data-tight="1"`), then it may give up 22%, and only then do the words scroll. In two columns a short window
  gets `data-tight="1"` (no hint line, smaller gaps) and a very short one `data-tight="2"` (small type, one line for the
  count and the chapter).
- **Next never leaves the window.** In one column and in `data-tight="2"` the buttons are held at the bottom of the words
  (`position: sticky`); words taller than their place scroll under them.
- **A phone-shaped frame in one column** is at most half the window high, never so high that the words lose their place,
  never lower than the wide frame. It then shows only the top of the phone's screen at a readable width, and the picture
  fades into the frame at its lower edge (`data-crop`) instead of being cut through a line of text.
- **Between a wide frame and a phone-shaped one** the words have to move. They glide (`stageShift`, 700 ms) while the
  shorter of the two frames is the one on screen: nothing is covered and nothing hops. With reduced motion they leave
  with the old frame and come back with the new one.
- **Cards.** In one column the card's photo takes the room that is left over, so the card's main button is in the first
  view (`fitCardPhoto`); the fold falls in the gap under that button, so the next button never shows as a sliver. In
  `data-tight="2"` the photo stands beside the words at the window's height. In two columns a window too short for a
  card at full size gets the tighter card sizes first (`data-tall="1"` on the card: at 1366x625 every card then fits
  whole). Only if the words still do not fit (`data-tall="2"`) do they scroll, and the photo then stands still beside
  them, whole (it used to slide down and be cut by the window). A card that scrolls has a soft lower edge
  (`data-scroll`, a mask shorter than the card's bottom padding), so a line of words is never cut through.
- **The rail** closes its gaps when the window is too short (or too narrow) for all the ticks of a long tour.

`node tools/check/tour-fit.cjs` walks every step at 26 window sizes (phones with and without the browser's bars, phones on
their side, tablets, laptops down to a 600 px high window) and fails when Next is cut or covered, the frame leaves the
window or touches the words, a line runs out of its column, or a card's main button is below the first view. It also
lists where words scroll, and reports a step that never comes to rest.

### A tour that froze (found 22 Dec 2026, fixed)

The walk at 26 sizes sometimes reported "step N never came to rest". It was a real freeze, and an old one: when a frame
came late during a zoom (a busy laptop, a phone waking up), the tour stopped for good and no button brought it back.

Cause: a step waits for all its animations (`Timeline.end()`). The gold marker's ride (`spotRiding`) is one of them, and
`spotIn()` cancels it when the marker's own fade ends first. `end()` asked each animation for its `finished` promise
only at that moment. A cancelled animation hands out a new promise that never settles, so the step waited for ever.

Fix: `Timeline.add()` takes the promise when the animation is made (`an._fin`) and `end()` waits for that one. A
cancelled animation then counts as done.

`node tools/check/tour-stall.cjs` plays every step change with every frame 400 ms late, forward and with `--back`
backward, and fails if a step never comes to rest. Keep it in the list of checks after any change to the player's
timing.


## 22 Dec 2026, later: shared notices, the notes window, the Investor tour

**One text, one place.** `tools/copy.mjs` holds the notices that more than one page prints: what "SAMPLE DATA" means,
what "AI IMAGE" means, and where the market figures come from. `build-tours.mjs` and `build-pages.mjs` both read them.
Change a notice there and rebuild the tours, then the pages.

**"Sources and notes" in a tour.** The opening card and the closing card each carry a small link. It opens a window
with the three notices. The tour does not move while it is open; Escape, its button and a click beside it close it,
and the focus goes back to the link. `node tools/check/tour-notes.cjs <tour>` opens it at six window sizes and checks
that the step number stays, that it closes all three ways and that Next still works after.

**The Investor tour opens inside the portal.** The owner's rule of 22.12: the app's old public investor page
(`ogdeals.company/invest`) is never shown on this site. The tour starts with My Deals and My Buy Box, and its last
button leads to an invitation, not to that page. Do not bring a picture of that page back.

**The reservation fee and the cancel window are sample settings.** The private copy runs with a $20 reservation fee
and 10 days to cancel after paying, the owner's figures of 22.12. A caption that names them must match the picture
beside it: take the pictures again if the setting changes.

**Phones show a small part of a wide screen.** A close-up on a phone is about 407 x 254 picture px (see "Phones").
For a wide panel, give a `phoneBox` (tours) or a `phone` slot and camera box (pages) that holds whole lines. Where a
panel's lines are wider than that, they are cut at the right: give the beat a `phoneShot`, a phone-wide capture of that
screen (tours), or a `pbase` picture (pages).

## The investor page (22 Dec 2026): `os/investors.html`

The owner's decision of 22.12: investors get a page of their own on this site, in the same design line as the main
page. The app's old public page (`ogdeals.company/invest`) is not shown and not linked. Sign in stays on the app.

**It is generated.** `tools/build-pages.mjs` writes it with the main page and the rep page (block "INVESTOR PAGE").
The fee, the cancel window and the two legal lines come from `tools/copy.mjs` (`RESERVE_FEE`, `CANCEL_DAYS`,
`ASSIGN_BODY`, `INVEST_SMALL`): change them there, never in the page. Short address on the live host: `/investors`
(`vercel.json`). The join card B of the main page and the last card of the Investor tour both lead to it
(`WORLDS.investor` in `tools/tour-lib.mjs` points at `/os/investors.html#invite`).

**Its parts.** A first screen that fills the window (photo slot `investors-hero`; the house stands in the right half,
the words on the open sky; stacked on phones and upright tablets). 01 the network in plain words. 02 four chapters
with a camera, each one real screen of the Investor Portal (slots `inv-*` in `tools/site-map.json`). 03 a photo band
and the six steps from a match to the closing, in the app's own order (its How it works screen); time limits are
settings of the app and are left to its screens. 04 what it costs. 05 the invitation form: no server, it writes an
email in the visitor's own email app, like the rep form (`inviteForm()` in `site.js`).

**A base picture of its own for phones (`pbase`, data-cam `p`).** The Reserve panel's lines are about 850 px long
on a laptop, so no phone close-up of the laptop capture can hold them whole. That chapter therefore has two base
pictures: `inv-reserve` (the deal page in a 900 px window, taken tall, 900 x 1000: the camera travels from the sold
comps down to the panel) and `inv-reserve-pbase` (the same screen captured at phone width, 390 px). The `<picture>`
chooses by `media="(max-width:640px)"`, and `setCams()` in `site.js` reads the phone framings from `p: { lw, from,
to }`. The phone picture is already the size of the frame, so no close-up is laid over it. This is the pattern for
any chapter whose phone close-up cuts lines (the main page's Follow-Ups chapter is the next one): take the screen
at 390 px (`...PHONE` in the capture spec), add a `-pbase` slot with a crop that starts at the first framing, and
give the chapter `pbase` and `cam.p`.

**The note beside a button (`chipAt: "mid"`).** A chapter's note normally stands in the lower right corner of the
frame. Where that corner holds something to read (Reserve: the Pass button), `chipAt: "mid"` lifts it to the empty
place beside the panel's own button (`.cam-note--mid`, a height in percent of the frame: measure it on the close-up).

**Arrival.** An address with `#` (the tour's last card leads to `#invite`) and a return with the browser's Back
button land at once: the head script switches the page's slow scroll off until the page stands. The slow scroll is
for links inside the page only.

**`tools/place-photos.mjs`: give it a folder that holds ONLY the pictures to place.** The tool re-encodes every slot
whose picture it finds in the folder, and it deletes a slot's optional 3840 px files when the source is smaller.
`final/site/` still holds old 2560 px versions of `hero.png` and `reps-hero.png`: running the tool on that folder
overwrote both heroes and removed their 3840 files (22.12; put back from git). The investor page's three pictures
live in their own folder, `final/investors/` (`investors-hero`, `inv-band-main`, `inv-band-wide`, `_crop.json`).

**Checks.** `tools/check/investor-page.cjs` (above). `page-checks.cjs` and `hero-fit.cjs` still know the main page
and the rep page only.

## The enlarged screen and the film (22 Dec 2026, evening)

### One viewer for pages and tours: `os/assets/js/zoom.js`

A screen picture opens whole and large in a dialog: it grows out of its frame and goes back into it; there it is
dragged, pinched, wheeled, stepped with two buttons, and closed (button, Escape, a tap beside it, Back). The dialog's
styles are inside the script, so a page needs nothing but the script tag. `window.OGZoom = { open(source, event),
close(), isOpen() }`. A **source** says what opens and where it stands (the head of `zoom.js` lists every field):
`z` (size of the capture, the file widths, the words of the two bars), `url(width)`, `seat()` (where the frame's own
picture stands now), `pics(seat)` (the pictures the frame shows, which stand in until the large file is there),
`inside(target)`, `hide(on)` (the frame stands empty while its picture is out).

- **Pages** (`site.js`, `zoomViewer()`): every frame with `data-zoom` (table `Z` in `build-pages.mjs`). A click or tap
  on the picture, or the small button in the frame's bar, opens it.
- **Tours** (`tour.js`, `zoomSource()` / `openZoom()`): the button `#t-zoom` in the frame's bar (in the phone frame:
  under the screen, beside the tag). The owner's rule (22.12): the button opens the whole screen, **a click on the
  picture stays "next step"**. What the step shows is what opens (its phone capture where the step has one), from the
  very view the camera holds. While it is open the tour does not listen to keys or the wheel and autoplay is stopped;
  pressed during a move, it opens when the move has landed (`zoomWant`, read in `idle()`).

What the viewer does by itself: the first file comes first and a larger one only when the size shown has more device
pixels than it holds; a thin gold line under the top bar when a file takes more than 450 ms; an address that has no
room in the bar shows its host alone (never cut with dots, see below); the bars come when the dark backdrop is whole and go
before it goes; on a tablet (the whole screen fits at 0.6 of its real size or more) it opens whole; slim bars on a
phone held the wide way; with a map credit the narrow lower bar shows the credit, not the hint.

**The address in a bar is never cut with dots.** Three bars show where a screen lives: the frame's bar on a page
(`site.js`, `fitBars()`), the frame's bar in a tour (`tour.js`, `addrOf()`), and the viewer's top bar (`zoom.js`,
`fitAddr()`). All three follow one rule: the whole address; where it has no room beside the tag, the site's name alone
(`ogdeals.company`); where even that has no room, no address (the pill is left out with `hidden`, the tag stays whole
at the right). The tag is never shortened. In practice only a bar with the long tag "Sample data · AI images" goes
without an address, and only on a phone under about 400 px wide.
The fit is measured in fractions of a pixel: the width the words get (`getComputedStyle(span).width`) against the
width they need when nothing shrinks them (the same, with `flex: none` for that one read). Do not go back to
`scrollWidth` and `clientWidth`: they are whole numbers, so an address one pixel too long counted as a fit and the
browser cut it ("ogdeals.company/admin/disqualifi…" in the Admin tour on a phone, found 22.12 in a walk sheet). In a
tour the address is measured beside the tag it will stand next to, also while the old tag is still fading out.
Without the script a page's bar falls back to its style, which shortens the address with dots.
`tools/check/bar-fit.cjs` is the same measure for the checks: `phone-pages.cjs` (every page frame and every viewer
bar), `tour-zoom.cjs`, and `tour-walk.cjs`, which marks a step `ADDR-CUT` (cut) or `ADDR-SHORT` (the bar has room for
more than it shows).

**The chapter line of a tour is never cut with dots either** (`tour.js`, `fitChapter()`). On a phone, and in a tight
desktop window, the count and the chapter share one line ("03 / 12  Chapter 2 · Look before you pay"). Up to 22.12
that line ended in dots where it had no room: every step on a phone 360 px wide, the first chapter of the Investor
tour up to 390 px. Now a line without room shows the chapter's name alone ("Look before you pay"); the count stays.
Where even the name has no room beside the count (a phone held the wide way up to about 700 px wide, where the caption
column is 240 px), the line is left out and the count stands alone. Same measure as the bars. `tour-walk.cjs` marks a
step `CHAPTER-CUT` when the line is cut and `CHAPTER-LEFT-OUT-WITH-ROOM` when it is left out although the name fits,
and prints on how many steps the name stands alone (430 px wide: none) and on how many the line is left out.

**One more width for tour screens: 3840 px, AVIF only** (`SETTINGS.zoomPx` in `encode-shots.mjs`). On a phone a desktop
screen opens at 0.8 of its real size, 1024 CSS px. On a phone with 3 device px per CSS px that is 3072 px, more than
the 2560 px file holds, so the picture would be stretched 1.2 times. The viewer asks for the 3840 px file only then
(and when the visitor zooms in). The stage is at most 1280 CSS px wide, so it asks for this file only on a display
with more than 2 device px per CSS px. No
fallback is made at this width: a browser without AVIF stays on 2560. 78 files, 32.8 MB in the repo (431 KB a file on
average, the largest 1.2 MB); the one small capture that is narrower than 3840 px has none.

### The film: `os/assets/film/`, `os/assets/js/film.js`

The owner's decision (22.12): the narrated film (2:55) is the headline of the main page. The first screen keeps its
photo (the film opens on the same photo); its first, gold button is "Watch the film · 2:55", then "See the three
tours", then the plain link "How to join". The lede lost its second sentence.

- **Files.** `og-os-film-1080p60.mp4` (computers and tablets, about 47 MB), `og-os-film-1080p30.mp4` (phones and small
  windows, about 32 MB), `og-os-film.en.vtt` (the narration as captions, cut at sentence ends). Each mp4 stays under
  50 MB (GitHub warns above that). The master (9 Mbit/s) is not in the repo: `/mnt/project-files/lior-video/
  OG_OS_Film_v2_new-map-2_master_1080p60.mp4` (28 Dec 2026, the second take of that day; the first master is
  `OG_OS_Film_v2_master_1080p60.mp4`), its sources in `lior-video/src/` (the caption times come from `timeline.json`).
- **A new app picture in the film** (28 Dec 2026: the two Market Map shots). The film's app pictures are this site's own
  2560 px fallback JPEGs (`os/shots/<tour>/<shot>-2560.<hash>.jpg`), copied into the source's `shots/` as
  `<tour>__<shot>.jpg`; each shot's camera is a rectangle in that picture's pixels in `render.py` (`SHOTS`). Swap the
  picture, re-fit the rectangle so no button is cut, render every frame again (`render.py 0 10480` piped into x264:
  preset slow, crf 13, a key frame every 120 frames, the audio stream copied from the previous master), then make the two
  files above. The colours must stay those of the approved film: pipe the frames as the first render did (rgb24, no
  explicit matrix). Check: compare every frame with the previous master (ffmpeg's `psnr` filter); outside the changed
  shots every frame must stay the same picture (two encodes of one frame differ by rounding only: 40 dB or more). On
  28 Dec the changed frames were 81.4 to 88.0 s and 157.8 to 166.2 s, and the audio was identical. A second take the
  same day (the app had graded three more counties) replaced the Cleveland picture alone: 157.8 to 166.2 s changed,
  the next three seconds differ by the encoder's rounding only (46 dB or more, up to the key frame at 169.3 s), and
  the other 9,793 frames decode to exactly the same picture. What the picture render needs is packed in
  `lior-video/src/video-v2-new-map-2-render-kit.tgz` (the audio sources stay in `video-v2-src.tgz`).
- **Encodes** (two passes, so the size is known beforehand; checked by eye against the master on the dark sky of the
  first photo and on app text):

  ```sh
  C="-pix_fmt yuv420p -profile:v high -color_primaries bt709 -color_trc bt709 -colorspace bt709 -x264-params aq-mode=3"
  ffmpeg -y -i master.mp4 -map 0:v:0 -an -c:v libx264 -preset slow -b:v 2000k -maxrate 4500k -bufsize 9000k -g 120 -keyint_min 60 -level 4.2 $C -pass 1 -passlogfile p60 -f null /dev/null
  ffmpeg -y -i master.mp4 -map 0:v:0 -map 0:a:0 -c:v libx264 -preset slow -b:v 2000k -maxrate 4500k -bufsize 9000k -g 120 -keyint_min 60 -level 4.2 $C -pass 2 -passlogfile p60 -c:a aac -b:a 144k -ar 48000 -movflags +faststart og-os-film-1080p60.mp4
  ffmpeg -y -i master.mp4 -map 0:v:0 -an -r 30 -c:v libx264 -preset slow -b:v 1300k -maxrate 3000k -bufsize 6000k -g 60 -keyint_min 30 -level 4.0 $C -pass 1 -passlogfile p30 -f null /dev/null
  ffmpeg -y -i master.mp4 -map 0:v:0 -map 0:a:0 -r 30 -c:v libx264 -preset slow -b:v 1300k -maxrate 3000k -bufsize 6000k -g 60 -keyint_min 30 -level 4.0 $C -pass 2 -passlogfile p30 -c:a aac -b:a 128k -ar 48000 -movflags +faststart og-os-film-1080p30.mp4
  ```
- **The page** (`build-pages.mjs`, `FILM`): the button is a plain link to the 30 fps file and carries
  `data-film = { hd, sd, cc }`. The film's length on the button is read from the captions file: its `NOTE` line must
  hold it, like `(2:55)`. A new film = new files under the same names, a new `.vtt`, then `node tools/build-pages.mjs`
  (the `?v=` of each file follows its bytes).
- **The player** (`film.js`): a dialog on the film's own night colour with the browser's own controls. Nothing of the
  film is fetched before the visitor reaches for the button (pointer, touch or focus: then only its first kB). A phone
  gets the 30 fps file full screen, the wide way round where the browser allows (an iPhone opens its own player).
  Closing: button, Escape, Back, a click beside the film, leaving full screen on a phone, the film's end. Opened again,
  it goes on where it was left. Captions are off until the visitor turns them on.
- `tools/serve.mjs` answers `Range` requests (a film is fetched in parts), as the live host does.

### The first screen after the film button

`tools/check/hero-fit.cjs` now measures the FIRST button (the film): it must be in the first view. Two rules came
with it (`site.css`, main hero): in a short side-by-side window the words stand a little above the middle (1280 x 720:
the headline's last line stays clear of the porch roof); on a short phone (up to 600 px high, an iPhone SE with the
browser's bars) the band is 274 px, the gold line is left out and the steps are tighter. Still "to look at" there:
windows that are wide and short at once without being a phone on its side (850 x 700, 700 x 500): the photo band fills
the first view and the film button is one scroll down.

**The film row beside the house.** Side by side, the film button, the tours button and the link to the join section in
one row are about 530 px wide, and in a window narrower than 1240 px that row reached the porch (a tablet held the wide way:
the link stood on the porch post). The row is now kept too narrow for all three there (`site.css`, "main hero"):
from 1024 px the two buttons with the link under them; narrower, or nearly square up to 1100 px, the two buttons one
under the other, equally wide, with the link last; narrower and short as well (up to 760 px high), the film button in the
first row, the tours button and the link in the second. Stacked, the row is as everywhere. `hero-fit.cjs` has nine sizes
for it. One size stays "to look at": at 800 x 600 the photo's tag ends over the dark bushes at the house's lower left
(the outline counts them), not over the house.

### Checks

```sh
node tools/check/phone-pages.cjs [outdir] [--sizes 430x719] [--pages index,reps,investors] [--no-desktop]   # the three pages at five phone windows + a laptop: whole screens, every frame's enlarged view (open, drag, pinch, buttons, X, Back)
node tools/check/tour-zoom.cjs [outdir] [--tours admin] [--sizes 430x719,1440x900] [--dpr 2] [--all]         # the tours' enlarge button: in the bar, opens the step's picture sharp, the tour stands still meanwhile, X / Back / Escape, a click on the picture is still "next"
node tools/check/tour-zoom.cjs [outdir] --sizes 430x719 --dpr 3                                              # the same on a 3x phone: the 3840 px file must follow the first one
```

## A phone held the wide way (22 Dec 2026, night): the first screen of the three pages

Before, a phone on its side got the stacked first screen on the main page (the photo filled the view, the headline and
the film button were one scroll down), and on the other two pages the headline or the first button was cut by the lower
edge. Now these windows have a first screen of their own (`site.css`, block "a phone held the wide way"):

- **Which windows.** 641 to 1000 px wide, at most 520 px tall, and at least 7:4 wide to tall. The four stacked blocks
  leave these windows out with a nested `@media not all and (...)`, which every browser reads (a `not` inside a
  condition list needs a newer one). A phone's browser shows 667 x 331 for a 667 x 375 screen (the address bar), and
  750 x 340 for an 844 x 390 screen with a notch: the checks use those sizes too.
- **Everything first in one view.** The header is the phone header (64 px). The gold line is left out, the buttons are
  44 px tall (a finger's size, never less), and there is no peek of the app window: the hero is exactly the first screen
  (`--hh`, never less than 300 px).
- **Main page.** The photo keeps its whole height, so the whole house stands between the header and the lower edge
  whatever the window: its box is 16:9 of the hero's height and stands at the right (3% out). The hero is wider than
  that box, and **no edge may show where the photo ends**. Three layers do it: the hero's own background carries the
  photo's left edge on to the left (a top-to-bottom gradient of the colours of the photo's leftmost 3%: the sky, a soft
  horizon, the dark ground; **a new photo needs new colours**), the photo comes in over it through an eased mask (0 to
  40% of its box, the shape of a smooth step, so neither end of the fade can be found), and one scrim over both darkens
  the side of the words, ending at the house (`--hx`). A straight fade into the flat page colour showed as a soft
  vertical edge (council look, 22 Dec). The house's left side is at `103vw - 0.93 x --hh` (`--hx`); `--col` is the room
  the words have left of it, 28 px clear. The headline's size is the smaller of `--col / 9.1` (its longest line is 8.75 x its size) and what the
  height allows (three lines, the lead, and one or two rows of buttons: `--rows` is 0 where all three fit in one row,
  472 px, and 52 px otherwise), between 26 and 44 px. Where the three do not fit one row, the film button has the first
  row to itself and the tours button and the link share the second (the film button's right margin does it): the link
  never stands alone. The tag stands under the house in two short lines (the builder writes its two sentences as two
  spans): in one line it would reach the buttons in a wide low window. The app window under the hero starts 20 px
  lower here: with no peek, the hairline round its frame showed as a line in the last row of the first view.
- **Rep page and investor page.** The hero is the first screen (it was 70% of it with a floor of 540 px, and 380 px).
  The headline follows the width and the height. Rep page: the label breaks at its dot and the photo's box runs further
  out in a narrow window, so the lamp stays clear of the label; the tag stands lower left, on the wall. Investor page:
  the lead and the buttons keep left of the house (`--col`), the tag stands lower right, in one line.

`node tools/check/land-fit.cjs` checks all of it on the real pages at 22 phone windows (66 first screens): every part
whole in the first view and under the header, nothing on anything else, 20 px or more between the words and the photo's
subject, the subject whole in view, the tag not on it, every button 44 px high with its words on one line, no link
alone on a row, the app window's frame out of the first view, no sideways scroll. The subjects' outlines are in the tool
(**a new photo needs a new outline**). `hero-fit.cjs` has the main page's phone-on-its-side sizes too and calls the mode
"land"; there the tag is counted on its own (it stands under the house and must not cover it).

Not covered: a window that is wide and low without being a phone on its side (850 x 700, 700 x 500, 900 x 520) is
still stacked, and a phone on its side narrower than 641 px (568 x 320) keeps the phone layout.

In the same round: the investor page's Reserve chapter printed "Map data ©2026 Google" under its frame on phones too,
where the frame shows the phone capture (`pbase`), which starts under the comps map. The credit has the class
`credit--wide` now and is left out at 640 px and narrower. The My Deals chapter keeps its credit on phones: its picture
starts on the whole screen, with the map in it.

Also: the small note under the Sign in button ("Opens ogdeals.company") has a soft dark shadow at every window size.
It often stands on a photo (on the rep page on the window's glass), where it read weakly.

