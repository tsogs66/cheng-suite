#!/usr/bin/env node
'use strict';
/* The browser's own confirm() is refused (answers "no") inside some embedded frames and apps, so Voyage Chief asks every
   question in its own dialog (askConfirm). This guards the source, and checks the dialog in a browser when one is there.
   Run: node scripts/test-no-native-confirm.js */
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..');
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const bare = (src) => (strip(src).match(/(^|[^.\w$])confirm\s*\(/g) || []).length;

for (const f of ['modules/voyage/www/voyage_manager.html', 'modules/voyage/www/fuel-changeover-log.js']) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  ck(f + ': no native confirm() call is left', bare(src) === 0, bare(src));
}
const html = fs.readFileSync(path.join(root, 'modules/voyage/www/voyage_manager.html'), 'utf8');
ck('askConfirm keeps line breaks in the message', /style\.whiteSpace = 'pre-line'/.test(html));
ck('index.html is a copy of voyage_manager.html', html === fs.readFileSync(path.join(root, 'modules/voyage/www/index.html'), 'utf8'));

const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
(async () => {
  if (chrome && pw) {
    const vroot = path.join(root, 'modules/voyage/www');
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
    const srv = http.createServer((q, r) => { let f = path.join(vroot, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
    await new Promise((r) => srv.listen(0, r));
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const p = await b.newPage({ viewport: { width: 390, height: 800 } }); const errs = []; let native = 0;
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { native++; d.dismiss(); });
    await p.goto(`http://localhost:${srv.address().port}/voyage_manager.html`); await p.waitForTimeout(1200);
    await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
    const ask = (msg) => p.evaluate((m) => { window.__a = undefined; askConfirm(m).then((v) => { window.__a = v; }); return true; }, msg);
    const dlg = () => p.evaluate(() => { const d = document.querySelector('[role="dialog"] [data-a="yes"]'); if (!d) return null; const para = d.closest('[role="dialog"]').querySelector('p'); return { text: para.textContent, h: Math.round(para.getBoundingClientRect().height), lh: parseFloat(getComputedStyle(para).lineHeight) || 20 }; });
    await ask('First line\n\nSecond line'); await p.waitForTimeout(150);
    const d = await dlg(); ck('the question is drawn by the page', !!d);
    ck('line breaks show (more than two lines tall)', d && d.h > d.lh * 2.5, d);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ck('Escape answers no and closes it', (await p.evaluate(() => window.__a)) === false && !(await dlg()));
    await ask('Sure?'); await p.waitForTimeout(100); await p.click('[role="dialog"] [data-a="yes"]'); await p.waitForTimeout(100);
    ck('OK answers yes', (await p.evaluate(() => window.__a)) === true);
    await ask('Sure?'); await p.waitForTimeout(100); await p.click('[role="dialog"] [data-a="no"]').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(100);
    ck('Cancel answers no', (await p.evaluate(() => window.__a)) === false);
    ck('no native dialog appeared', native === 0, native); ck('no page errors', errs.length === 0, errs);
    await b.close(); srv.close();
  } else console.log('  (browser part skipped: no Chrome or playwright-core)');
  console.log(fails ? 'no native confirm: ' + fails + ' FAILED' : 'no native confirm: ok');
  process.exit(fails ? 1 : 0);
})();
