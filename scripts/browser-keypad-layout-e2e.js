#!/usr/bin/env node
'use strict';
/* The Log Entry arrangement must not change when the keypad opens or closes. A soft keyboard shortens the viewport, which turns a
   portrait tablet into a "landscape" one for media queries, and the Parameters step used to rearrange itself (cylinders 3 to 6 columns,
   engine room 4 to 8, ...). The viewport is shrunk here the way the keyboard does it and the grids are compared.
   Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; try { pw = require('playwright-core'); } catch (e) { /* skipped */ }
if (!chrome || !pw) { console.log('keypad layout e2e: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')'); process.exit(0); }
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ck = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a))); if (!ok) fails++; };
const GRIDS = { cyl: '#vsCylFields', er: '#vsErTankFields', weather: '.vs-weather-stack', ge: '.vs-ge-blr-inc-grid', run: '#vsRunFields' };
srv.listen(0, async () => {
  const port = srv.address().port; const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  for (const [label, W, H, keyH] of [['tablet portrait', 820, 1180, 640], ['tablet landscape', 1180, 820, 430]]) {
    console.log('== ' + label);
    const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: true, hasTouch: true });
    /* a keyboard shortens the viewport, not the screen: hold the screen at its size while the viewport is shrunk */
    await ctx.addInitScript(([w, h]) => { try { Object.defineProperty(window.screen, 'width', { get: () => w }); Object.defineProperty(window.screen, 'height', { get: () => h }); } catch (e) { /* ignore */ } }, [W, H]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(`http://localhost:${port}/voyage_manager.html`); await p.waitForTimeout(1200);
    await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
    await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
    await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); switchTab('entry'); }); await p.waitForTimeout(1500);
    const n = await p.evaluate(() => document.getElementById('in_selectEntry').options.length);
    for (let i = 1; i < n; i++) {
      await p.evaluate((k) => { const s = document.getElementById('in_selectEntry'); s.selectedIndex = k; s.dispatchEvent(new Event('change', { bubbles: true })); }, i); await p.waitForTimeout(1200);
      if (await p.evaluate(() => !!document.getElementById('voyageSummaryPanel') && document.getElementById('voyageSummaryPanel').offsetWidth > 0)) break;
    }
    await p.evaluate(() => { esSetStep(3, { quiet: true }); ['vsRunBlock', 'vsSeaReportBlock'].forEach((id) => { const e = document.getElementById(id); if (e) { e.hidden = false; e.style.display = ''; } }); }); await p.waitForTimeout(700);
    const measure = () => p.evaluate((g) => { const o = {}; Object.keys(g).forEach((k) => { const e = document.querySelector(g[k]); if (!e || !e.offsetWidth) { o[k] = null; return; } o[k] = { cols: getComputedStyle(e).gridTemplateColumns.split(' ').length, w: Math.round(e.getBoundingClientRect().width) }; }); return o; }, GRIDS);
    const open = await measure();
    await p.setViewportSize({ width: W, height: keyH }); await p.waitForTimeout(900);
    const kb = await measure();
    await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(900);
    const closed = await measure();
    ck('some of the grids are on the page', Object.values(open).filter(Boolean).length >= 3, true);
    ck('the keypad opening changes none of the arrangement', kb, open);
    ck('and closing it brings the same back', closed, open);
    ck('no page errors', errs, []);
    await ctx.close();
  }
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'keypad layout e2e: all ok'); process.exit(fails ? 1 : 0);
});
