#!/usr/bin/env node
/* Tiny static preview server for the website repo. node tools/serve.mjs [port] [root]
   "/os" and "/os/" serve os/index.html; ".html" is optional on page names. Like the live host (vercel.json), the bare address "/"
   and the short addresses /reps, /investors and /tour_* answer with a temporary redirect to the /os/ page. */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const PORT = +process.argv[2] || 4480, ROOT = path.resolve(process.argv[3] || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".avif": "image/avif", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".mp4": "video/mp4", ".vtt": "text/vtt; charset=utf-8" };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const to = p === "/" ? "/os" : /^\/(reps|investors|tour_[a-z]+)$/.test(p) ? "/os" + p : "";
  if (to) { res.writeHead(307, { location: to + new URL(req.url, "http://x").search, "cache-control": "no-store" }).end(); return; }
  if (p === "/os" || p === "/os/") p = "/os/index.html";
  let f = path.join(ROOT, path.normalize(p));
  if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html";
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const head = { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store", "accept-ranges": "bytes" };
  /* a part of a file, as the live host gives it: a film is fetched in parts, and a jump in it asks for the part it needs */
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (m && (m[1] || m[2])) {
    const start = m[1] ? +m[1] : Math.max(0, size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416, { "content-range": "bytes */" + size }).end(); return; }
    res.writeHead(206, { ...head, "content-range": "bytes " + start + "-" + end + "/" + size, "content-length": end - start + 1 });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(f, { start, end }).pipe(res); return;
  }
  res.writeHead(200, { ...head, "content-length": size });
  if (req.method === "HEAD") { res.end(); return; }
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log("preview on http://localhost:" + PORT + "/os/  root " + ROOT));
