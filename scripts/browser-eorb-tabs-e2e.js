#!/usr/bin/env node
'use strict';
/* e-ORB New Entry and Vessel Setup: three steps, live preview, save on every setup step,
   scroll to the top on a step change, and a discard / save / stay guard. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => {
  try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; }
});
let pw = null;
try { pw = require('playwright-core'); } catch (e) { /* skipped */ }
if (!chrome || !pw) {
  console.log('eorb tabs e2e: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')');
  process.exit(0);
}
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, b) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    r.end(b);
  });
});
let fails = 0;
const ck = (l, a, e) => {
  const ok = JSON.stringify(a) === JSON.stringify(e);
  console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a)));
  if (!ok) fails++;
};
const vis = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].some((el) => {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && r.width > 2 && r.height > 2;
}), sel);

srv.listen(0, async () => {
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto('http://127.0.0.1:' + port + '/voyage_manager.html');
  await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); });
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    document.getElementById('chengLicenseLock')?.remove();
    document.querySelectorAll('.page').forEach((el) => el.classList.toggle('active', el.id === 'page-orb'));
    if (typeof renderOrbUi === 'function') renderOrbUi();
    switchOrbPanel('setup');
  });
  await p.waitForTimeout(800);

  console.log('== vessel setup steps');
  ck('three setup tabs', await p.evaluate(() => document.querySelectorAll('#orbSetupSteps .es-btn').length), 3);
  for (const n of [1, 2, 3]) {
    await p.evaluate((step) => window.setOrbSetupStep(step), n);
    ck('setup step ' + n + ' shows Save ORB Setup', await vis(p, '#orbPanelSetup .btn-row .primary, #orbPanelSetup [data-orb-save-setup]'), true);
  }
  const scrolled = await p.evaluate(() => {
    let calls = 0;
    const orig = window.chengGoTop;
    window.chengGoTop = function () { calls += 1; return orig.apply(this, arguments); };
    document.documentElement.scrollTop = 240;
    window.setOrbSetupStep(2);
    window.chengGoTop = orig;
    return calls > 0 && document.documentElement.scrollTop === 0;
  });
  ck('setup step change scrolls to the top', scrolled, true);

  console.log('== new entry steps');
  await p.evaluate(() => switchOrbPanel('new'));
  ck('three new-entry tabs', await p.evaluate(() => document.querySelectorAll('#orbNewSteps .es-btn').length), 3);
  ck('tab 1 shows the operation picker', await vis(p, '#orbScenarioGroups'), true);
  ck('clean navigation does not raise the guard', await p.evaluate(() => {
    switchOrbPanel('browse');
    const blocked = !!document.getElementById('orbLeaveGuard');
    switchOrbPanel('new');
    return blocked;
  }), false);
  await p.evaluate(() => {
    const card = document.querySelector('.orb-scenario-card');
    if (card) card.click();
  });
  await p.waitForTimeout(300);
  /* the first entry asks the guided-e-ORB disclaimer in the page's own dialog (a native confirm() is refused in some frames) */
  await p.evaluate(() => { const y = document.querySelector('[role="dialog"] [data-a="yes"]'); if (y) y.click(); });
  await p.waitForTimeout(400);
  ck('picking an operation opens tab 2', await p.evaluate(() => document.getElementById('orbPanelNew').dataset.nstep), '2');
  ck('tab 2 shows the form', await vis(p, '#orbEntryWizard [data-nstep="2"], #orbWeeklyWizard [data-nstep="2"]'), true);
  ck('tab 2 hides the preview', await vis(p, '#orbPreview, #orbWeeklyPreview'), false);
  await p.evaluate(() => window.setOrbNewStep(3));
  ck('tab 3 shows the live preview', await vis(p, '#orbPreview, #orbWeeklyPreview'), true);
  ck('tab 3 shows Save', await vis(p, '#btnOrbSaveEntry, #btnOrbSaveWeekly'), true);
  ck('tab 3 shows Print and Discard', await p.evaluate(() => {
    const rows = [...document.querySelectorAll('#orbEntryWizard > .btn-row, #orbWeeklyWizard > .btn-row')];
    const row = rows.find((r) => r.getBoundingClientRect().height > 2);
    const t = row ? row.innerText : '';
    return /print/i.test(t) && /discard/i.test(t);
  }), true);
  await p.evaluate(() => document.querySelector('#orbSubtabs [data-orb="setup"]').click());
  await p.waitForTimeout(200);
  ck('leaving a draft raises the guard', await vis(p, '#orbLeaveGuard'), true);
  await p.click('#orbLeaveGuard [data-a="stay"]');
  ck('Stay keeps New Entry', await p.evaluate(() => document.getElementById('orbPanelNew').classList.contains('active')), true);
  await p.evaluate(() => document.querySelector('#orbSubtabs [data-orb="codes"]').click());
  await p.waitForTimeout(200);
  await p.click('#orbLeaveGuard [data-a="discard"]');
  ck('Discard drops the draft and leaves', await p.evaluate(() => ({
    guard: !!document.getElementById('orbLeaveGuard'),
    dirty: window.orbEntryNeedsGuard(),
    codes: document.getElementById('orbPanelCodes').classList.contains('active'),
  })), { guard: false, dirty: false, codes: true });
  ck('no page errors', errs.join('; '), '');

  await b.close();
  srv.close();
  if (fails) process.exit(1);
  console.log('eorb tabs e2e: all ok');
});
