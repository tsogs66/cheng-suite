#!/usr/bin/env node
'use strict';
/* Boxes that sit side by side start at the same height. The first box of every card in the engine-room cards of the Log Entry
   (flowmeters, generators/boiler/incinerator, boiler hours row) is measured on a tablet held both ways.
   Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; try { pw = require('playwright-core'); } catch (e) { /* skipped */ }
if (!chrome || !pw) { console.log('align e2e: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')'); process.exit(0); }
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ck = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a))); if (!ok) fails++; };

const GROUPS = { 'flowmeters': ['#me_meter', '#ge_meter', '#blr_meter', '#cyl_meter', '#in_revCounter', '#in_fwProd'], 'run hours': ['#vs_blrRuntime', '#vs_incRuntime', '#vs_ge1_runhours', '#vs_ge2_runhours'], 'avg load': ['#vs_blrKw', '#vs_incKw', '#vs_ge1_kw', '#vs_ge2_kw'], 'boiler row': ['#vs_blrPeriod', '#vs_blrCons', '#vsGeArrLabel'] };
srv.listen(0, async () => {
  const port = srv.address().port; const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  for (const [label, W, H] of [['tablet portrait', 820, 1180], ['tablet landscape', 1180, 820], ['phone portrait', 412, 915], ['phone landscape', 915, 412]]) {
    console.log('== ' + label);
    const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(([w, h]) => { try { Object.defineProperty(window.screen, 'width', { get: () => w }); Object.defineProperty(window.screen, 'height', { get: () => h }); } catch (e) { /* ignore */ } }, [W, H]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(`http://localhost:${port}/voyage_manager.html`); await p.waitForTimeout(1200);
    await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
    await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
    await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); });
    await p.evaluate(() => switchTab('entry')); await p.waitForTimeout(700);
    await p.evaluate(() => { const s = document.getElementById('in_selectEntry'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500);
    for (const step of [1, 3]) {
      await p.evaluate((n) => esSetStep(n, { quiet: true }), step); await p.waitForTimeout(900);
      for (const [name, sels] of Object.entries(GROUPS)) {
        const pos = await p.evaluate((l) => l.map((s) => { const e = document.querySelector(s); if (!e || !e.offsetParent) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }).filter(Boolean), sels);
        /* boxes side by side: a different left edge and a top within one row's reach of each other (stacked boxes are not compared) */
        let worst = 0, pairs = 0;
        for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) { if (Math.abs(pos[i][0] - pos[j][0]) > 50 && Math.abs(pos[i][1] - pos[j][1]) < 60) { pairs++; worst = Math.max(worst, Math.abs(pos[i][1] - pos[j][1])); } }
        if (!pairs) continue;
        const row = [worst];
        ck(`step ${step}: ${name} start at the same height`, worst <= 2, true);
      }
    }
    ck('no page errors', errs, []);
    await ctx.close();
  }
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'align e2e: all ok'); process.exit(fails ? 1 : 0);
});
