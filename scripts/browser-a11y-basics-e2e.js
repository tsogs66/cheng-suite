#!/usr/bin/env node
'use strict';
/* Accessibility basics at phone width: inputs have names, the zoom button and group headings are finger-sized or out of the tab
   order, there is a skip link to a real target, and a toast is spoken. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('a11y basics e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const root = path.join(__dirname, '..');
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const serve = (dir) => http.createServer((q, r) => { let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const scan = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const named = (i) => i.getAttribute('aria-label') || i.getAttribute('aria-labelledby') || i.getAttribute('title') || i.placeholder || (i.id && document.querySelector('label[for="' + i.id + '"]')) || i.closest('label') || (i.closest('.field') && i.closest('.field').querySelector('label'));
  const inputs = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')].filter(vis);
  const small = [...document.querySelectorAll('button,[role=button],a[href]')].filter(vis).filter((b) => b.tabIndex >= 0).filter((b) => { const r = b.getBoundingClientRect(); return r.height < 36 || r.width < 36; });
  const skip = document.querySelector('a.skip-link'); const target = skip && document.getElementById(skip.getAttribute('href').slice(1));
  return { unnamed: inputs.filter((i) => !named(i)).map((i) => i.id || i.name || i.tagName), small: small.map((b) => (b.id || b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)), skip: !!skip, target: !!target };
};
(async () => {
  const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const [label, dir, url] of [['Voyage Chief', 'modules/voyage/www', 'voyage_manager.html'], ['Tank Chief', 'modules/tanks/public', 'index.html']]) {
    const srv = serve(path.join(root, dir)); await new Promise((r) => srv.listen(0, r)); const port = srv.address().port;
    console.log('== ' + label);
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`http://localhost:${port}/${url}`); await p.waitForTimeout(1500);
    await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
    if (label === 'Voyage Chief') { await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(2500); }
    const r = await p.evaluate(scan);
    ck('every visible input has a name', r.unnamed.length === 0, r.unnamed);
    ck('no finger-sized target under 36 px that can be tabbed to', r.small.length === 0, r.small);
    ck('skip link exists and its target is on the page', r.skip && r.target, r);
    if (label === 'Tank Chief') {
      await p.evaluate(() => showToast('Saved the sounding'));
      await p.waitForTimeout(250);
      ck('a toast is written to the live region', await p.evaluate(() => (document.getElementById('a11yLive') || {}).textContent) === 'Saved the sounding');
    }
    ck('no page errors', errs.length === 0, errs);
    await ctx.close(); srv.close();
  }
  await b.close();
  const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  for (const f of ['modules/tanks/public/js/license.js', 'modules/voyage/www/license.js', 'apps/web/js/license.js']) {
    ck(f + ': licence form inputs carry a name', /<input id="licLockEmail" aria-label=/.test(src(f)) && /<input id="licLockKey" aria-label=/.test(src(f)) && /<input id="licLockServer" aria-label=/.test(src(f)));
  }
  const shellHtml = src('apps/web/index.html');
  ck('shell: skip link before the app, pointing at #main', /<a class="skip-link" href="#main">/.test(shellHtml) && /<main class="main" id="main"/.test(shellHtml));
  ck('shell: toast is written to a live region', /function announce\(/.test(src('apps/web/js/shell.js')) && /announce\(msg\)/.test(src('apps/web/js/shell.js')));
  console.log(fails ? 'a11y basics e2e: ' + fails + ' FAILED' : 'a11y basics e2e: all ok');
  process.exit(fails ? 1 : 0);
})();
