#!/usr/bin/env node
/**
 * bar-fit: what the address in a frame's bar shows, and what the bar has room for.
 * Shared by the checks that look at a bar (tour-zoom, tour-walk, phone-pages).
 *
 *   const { BAR_FIT } = require("./bar-fit.cjs");
 *   await context.addInitScript(BAR_FIT);                       // every page of the context gets window.__barFit
 *   ... inside the page:  __barFit(pill, wholeAddress)          // pill = .t-addr, .zv-addr or .frame-addr
 *
 * THE RULE the pages follow (tour.js addrOf, zoom.js fitAddr, site.js fitBars): a bar shows the whole address; where the
 * whole address has no room, the site's name alone; where even that has no room, no address. It is never cut with dots.
 *
 * THE MEASURE is in fractions of a pixel: the width the words get, against the width they need when nothing shrinks them.
 * (scrollWidth and clientWidth are whole numbers. With them an address one pixel too long counted as a fit, the browser
 * cut it with dots, and the check that used the same numbers did not see it: Admin tour, Lead Archive, on a phone.)
 *
 * Returns { text, cut, want, ok }:
 *   text  what the bar shows ("" when the pill is left out)
 *   cut   the words shown are cut
 *   want  the most the bar has room for: the whole address, else its host alone, else ""
 *   ok    not cut, and the bar shows exactly what it has room for
 */
function barFit(chip, full) {
  const el = chip.querySelector("span"), was = el.textContent, hid = chip.hidden;
  const off = hid || getComputedStyle(chip).display === "none" || !chip.getClientRects().length;
  const fits = (t) => {
    el.textContent = t;
    const room = parseFloat(getComputedStyle(el).width);
    el.style.flex = "none";
    const need = parseFloat(getComputedStyle(el).width);
    el.style.flex = "";
    return need <= room + 0.01;
  };
  const cut = !off && (!fits(was) || el.scrollWidth > el.clientWidth);
  const host = full.split("/")[0];
  chip.hidden = false;
  const want = !full ? "" : fits(full) ? full : host !== full && fits(host) ? host : "";
  el.textContent = was; chip.hidden = hid;
  const text = off ? "" : was.trim();
  return { text, cut, want, ok: !cut && text === want };
}
module.exports = { BAR_FIT: `window.__barFit = ${barFit.toString()};` };
