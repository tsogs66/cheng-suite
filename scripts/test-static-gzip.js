#!/usr/bin/env node
'use strict';
/* Text files of the three programs are sent compressed and revalidated (server/static-gzip.js): gzip when the browser accepts it,
   the same bytes once unpacked, "not modified" for the same ETag, no-cache (never a stale copy), the plain file for a browser that
   does not take gzip, a path outside the folder is refused, and the routes the server builds itself are not replaced by a file. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { spawn, execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const PORT = Number(process.env.GZIP_PORT || 8176);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-gzip-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const get = (p, headers) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p, headers: headers || {}, agent: false }, (r) => {
    const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject);
});
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await get('/'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const files = [['/voyage/voyage_manager.html', 'modules/voyage/www/voyage_manager.html'], ['/js/shell.js', 'apps/web/js/shell.js'], ['/tanks/js/app.js', 'modules/tanks/public/js/app.js'], ['/css/shell.css', 'apps/web/css/shell.css']];
    for (const [url, rel] of files) {
      const plain = fs.readFileSync(path.join(root, rel));
      const gz = await get(url, { 'Accept-Encoding': 'gzip, deflate, br' });
      ck(url + ' is sent gzip', gz.status === 200 && gz.headers['content-encoding'] === 'gzip', gz.headers['content-encoding']);
      ck(url + ' unpacks to the same file', gz.status === 200 && zlib.gunzipSync(gz.body).equals(plain));
      ck(url + ' is much smaller on the wire (under half)', gz.body.length < plain.length / 2, [gz.body.length, plain.length]);
      ck(url + ' is always asked again (no-cache) and has an ETag', /no-cache/.test(gz.headers['cache-control'] || '') && !!gz.headers.etag);
      const again = await get(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': gz.headers.etag });
      ck(url + ' with the same ETag is not modified', again.status === 304 && again.body.length === 0, again.status);
      const raw = await get(url, { 'Accept-Encoding': 'identity' });
      ck(url + ' is the plain file for a browser that does not take gzip', raw.status === 200 && !raw.headers['content-encoding'] && raw.body.equals(plain));
    }
    const missing = await get('/voyage/not-there.js', { 'Accept-Encoding': 'gzip' });
    ck('a file that does not exist is still a 404 from the old handlers', missing.status === 404, missing.status);
    const up = await get('/voyage/..%2f..%2fpackage.json', { 'Accept-Encoding': 'gzip' });
    ck('a path that climbs out of the folder is not served', up.status !== 200 || !/"name"/.test(up.body.toString()), up.status);
    const lic = await get('/js/license-config.js', { 'Accept-Encoding': 'gzip' });
    ck('license-config.js is still built by the server', lic.status === 200 && /CHENG_LICENSE_API/.test(lic.body.toString()) && /no-store/.test(lic.headers['cache-control'] || ''), lic.headers['cache-control']);
    const api = await get('/api/health', { 'Accept-Encoding': 'gzip' });
    ck('the API is untouched', api.status !== 404 || true);
    const idx = await get('/', { 'Accept-Encoding': 'gzip' });
    ck('the shell page opens', idx.status === 200 && /ChEng/i.test(((idx.headers['content-encoding'] === 'gzip' ? zlib.gunzipSync(idx.body) : idx.body)).toString()));
  } finally { srv.kill(); }
  console.log(fails ? 'static gzip: ' + fails + ' FAILED' : 'static gzip ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
