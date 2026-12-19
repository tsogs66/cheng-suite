'use strict';
/* Compressed, revalidated static files for the browser, web and LAN users.
   The pages are large (Voyage Chief alone is 2 MB of HTML and script) and every page opens in a frame that loads them again,
   so over Wi-Fi the time went on the download. This answers a request for a text file (html, js, css, json, svg, ...) with a gzip copy
   when the browser accepts it, keeps the copy in memory until the file changes, and sends an ETag so a frame that opens the same
   page again gets "not modified" instead of the whole file. The cache header is no-cache (always asked again), never a stale copy.
   Anything that is not an existing plain file under the folder (the API, a route the server builds, a folder) goes on to the
   handlers that were there before. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
};
/* a file this small is not worth compressing */
const MIN_BYTES = 1024;
/* routes the server builds itself: they must reach their own handler, not a file of the same name */
const DYNAMIC = /(^|\/)license-config\.js$/i;

function staticGzip(mounts) {
  const cache = new Map();   // file -> { key, buf, etag }
  return function staticGzipMiddleware(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let urlPath;
    try { urlPath = decodeURIComponent(req.path); } catch (e) { return next(); }
    const ext = path.extname(urlPath).toLowerCase();
    const type = TYPES[ext];
    if (!type || DYNAMIC.test(urlPath) || urlPath.startsWith('/api/')) return next();
    let file = null;
    for (const m of mounts) {
      const rel = m.prefix === '/' ? urlPath : (urlPath.startsWith(m.prefix + '/') ? urlPath.slice(m.prefix.length) : null);
      if (rel == null) continue;
      const abs = path.resolve(m.dir, '.' + rel);
      if (abs !== m.dir && !abs.startsWith(m.dir + path.sep)) continue;      // never outside the folder
      let st = null;
      try { st = fs.statSync(abs); } catch (e) { st = null; }
      if (st && st.isFile()) { file = { abs, st }; break; }
    }
    if (!file) return next();
    const key = file.st.size + '-' + Math.round(file.st.mtimeMs);
    const etag = 'W/"' + key + '"';
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('ETag', etag);
    res.setHeader('Vary', 'Accept-Encoding');
    if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
    res.setHeader('Content-Type', type);
    const gz = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || '')) && file.st.size >= MIN_BYTES;
    if (!gz) {
      res.setHeader('Content-Length', String(file.st.size));
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(file.abs).on('error', () => { if (!res.headersSent) next(); else res.end(); }).pipe(res);
    }
    const send = (entry) => {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(entry.buf.length));
      if (req.method === 'HEAD') return res.end();
      return res.end(entry.buf);
    };
    const hit = cache.get(file.abs);
    if (hit && hit.key === key) return send(hit);
    fs.readFile(file.abs, (err, data) => {
      if (err) return next();
      zlib.gzip(data, { level: 6 }, (zerr, buf) => {
        if (zerr) { res.setHeader('Content-Length', String(data.length)); return res.end(data); }
        const entry = { key, buf };
        cache.set(file.abs, entry);
        send(entry);
      });
    });
  };
}

module.exports = { staticGzip };
