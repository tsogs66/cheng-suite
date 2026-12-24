#!/usr/bin/env node
'use strict';
/* Tank Chief and the shell ask every question in the page's own dialog (confirm-dialog.js), because the browser's confirm()
   is refused (answers "no") inside some embedded frames and apps. Run: node scripts/test-no-native-confirm-tank-shell.js */
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..');
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const bare = (src) => (strip(src).match(/(^|[^.\w$])(window\.)?confirm\s*\(/g) || []).length + (strip(src).match(/window\.confirm\s*\(/g) || []).length;
const files = ['apps/web/js/modules/backup.js', 'apps/web/js/modules/license.js', 'apps/web/js/modules/vessel.js', 'apps/web/js/modules/notes.js', 'apps/web/js/modules/drydock.js',
  'modules/tanks/public/js/app.js', 'modules/tanks/public/js/bunkering-report.js', 'modules/tanks/public/js/fuel-report.js', 'modules/tanks/public/js/notes.js', 'modules/voyage/www/notes.js'];
for (const f of files) ck(f + ': no native confirm() call', bare(read(f)) === 0, bare(read(f)));
ck('the dialog file is the same in the shell and in Tank Chief', read('apps/web/js/confirm-dialog.js') === read('modules/tanks/public/js/confirm-dialog.js'));
ck('shell page loads confirm-dialog.js', /<script src="\/js\/confirm-dialog\.js"><\/script>/.test(read('apps/web/index.html')));
ck('Tank Chief page loads confirm-dialog.js', /<script src="js\/confirm-dialog\.js"><\/script>/.test(read('modules/tanks/public/index.html')));
ck('Voyage notes use the page dialog (Voyage Chief defines askConfirm)', /askConfirm/.test(read('modules/voyage/www/notes.js')) && /function askConfirm\(/.test(read('modules/voyage/www/voyage_manager.html')));

const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
(async () => {
  if (chrome && pw) {
    const dir = path.join(root, 'modules/tanks/public');
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
    const srv = http.createServer((q, r) => { let f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
    await new Promise((r) => srv.listen(0, r));
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const p = await b.newPage({ viewport: { width: 390, height: 800 } }); const errs = []; let native = 0;
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { native++; d.dismiss(); });
    await p.goto(`http://localhost:${srv.address().port}/index.html`); await p.waitForTimeout(1500);
    ck('askConfirm is defined on the Tank Chief page', await p.evaluate(() => typeof askConfirm === 'function'));
    const ask = (msg) => p.evaluate((m) => { window.__a = undefined; askConfirm(m, 'Remove').then((v) => { window.__a = v; }); return true; }, msg);
    const para = () => p.evaluate(() => { const d = document.querySelector('[data-ask-confirm] p'); return d ? { h: Math.round(d.getBoundingClientRect().height), lh: parseFloat(getComputedStyle(d).lineHeight) || 20, yes: document.querySelector('[data-ask-confirm] [data-a="yes"]').textContent, focus: document.activeElement && document.activeElement.getAttribute('data-a') } : null; });
    await ask('Remove the line?\n\nIts figures are cleared.'); await p.waitForTimeout(150);
    const d = await para(); ck('the question is drawn by the page, with the given button name', !!d && d.yes === 'Remove', d);
    ck('line breaks show', d && d.h > d.lh * 2.5, d);
    ck('the main button has the focus', d && d.focus === 'yes', d);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ck('Escape answers no', (await p.evaluate(() => window.__a)) === false && !(await para()));
    await ask('Sure?'); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    ck('Enter answers yes', (await p.evaluate(() => window.__a)) === true);
    await ask('Sure?'); await p.waitForTimeout(100); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    ck('Tab moves to Cancel and Enter then answers no', (await p.evaluate(() => window.__a)) === false);
    await ask('Sure?'); await p.waitForTimeout(100); await p.mouse.click(5, 5); await p.waitForTimeout(100);
    ck('a tap outside answers no', (await p.evaluate(() => window.__a)) === false);
    ck('no native dialog appeared', native === 0, native); ck('no page errors', errs.length === 0, errs);
    await b.close(); srv.close();
  } else console.log('  (browser part skipped: no Chrome or playwright-core)');
  console.log(fails ? 'no native confirm (tank, shell): ' + fails + ' FAILED' : 'no native confirm (tank, shell): ok');
  process.exit(fails ? 1 : 0);
})();
