#!/usr/bin/env node
'use strict';
/* Bunkering plan and consumption plan against the original v1 copies.
   The remove-distillate control is left as v1 wrote it (confirm, clear the line, navigate), with one change on purpose:
   the plan now carries a removal marker so a removed line stays removed. In v1 the saved plan, the other device and a
   refresh brought it back. See modules/tanks/scripts/test-bunker-distillate-remove.js. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const curCP = require(path.join(root, 'modules/voyage/www/consumption-plan.js'));
const v1CP = require(path.join(root, 'history/cheng-pro/modules/voyage/www/consumption-plan.js'));
const curCore = require(path.join(root, 'modules/tanks/public/js/bunkering-core.js'));
const v1Core = require(path.join(root, 'history/cheng-pro/modules/tanks/public/js/bunkering-core.js'));

function leg(from, to, qty) {
  return { port: true, from, to, days: 1, fuels: [{ grade: 'LSMGO', daily: qty }] };
}
const plan = {
  v: 2,
  fuelSlots: 1,
  legs: [leg('Santos', 'Dakar', 400)],
  extra: [{ legTitle: 'France', legs: [leg('Dakar', 'Le Havre', 905)], stocks: {} }],
  stocks: { LSMGO: { label: 'LSMGO', currentRob: 110.757, qtyReceive: 0 } },
};
function lsmgo(api, src) {
  const c = api.combined(JSON.parse(JSON.stringify(src)));
  const g = c.grades.find((x) => api.normGrade(x.grade) === 'LSMGO');
  const leg2 = c.chain.sections[1].sums[api.normGrade('LSMGO')];
  return {
    total: Math.round(g.totalCons * 1000) / 1000,
    start: g.startRob,
    arrival: Math.round(g.arrivalRob * 1000) / 1000,
    leg2: Math.round(leg2.arrivalRob * 1000) / 1000,
    leg2cons: Math.round(leg2.totalCons * 1000) / 1000,
  };
}
const now = lsmgo(curCP, plan);
const then = lsmgo(v1CP, plan);
assert.deepStrictEqual(now, then, 'consumption figures diverged from v1');
assert.strictEqual(now.total, 1305);
assert.strictEqual(now.start, 110.757);
assert.strictEqual(now.arrival, -1194.243);
assert.strictEqual(now.leg2, -1194.243);
console.log('arrival ROB parity', JSON.stringify(now));

const removed = curCore.removeDistillateLine({ header: { a: 1 }, distillate: { header: { b: 2 } } });
const removedV1 = v1Core.removeDistillateLine({ header: { a: 1 }, distillate: { header: { b: 2 } } });
/* the marker is the only difference from v1 */
assert.strictEqual(typeof removed.distillateRemovedAt, 'string');
const { distillateRemovedAt: marker, ...removedRest } = removed;
assert.ok(marker);
assert.deepStrictEqual(removedRest, removedV1);
assert.strictEqual(removed.distillate, null);
assert.strictEqual(removed.header.a, 1);

function grab(file, start, end) {
  const s = fs.readFileSync(file, 'utf8');
  const i = s.indexOf(start);
  const j = s.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw new Error('slice missing in ' + file + ' ' + start);
  /* comments are not behaviour */
  /* the page's own confirmation dialog (askConfirm) stands in for the browser's confirm(); a handler that waits for it is async */
  return s.slice(i, j).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim()
    .replace(/\basync (\(\)|\(e\)) =>/g, '$1 =>').split('!await askConfirm(').join('!confirm(');
}
const curReport = path.join(root, 'modules/tanks/public/js/bunkering-report.js');
const v1Report = path.join(root, 'history/cheng-pro/modules/tanks/public/js/bunkering-report.js');
const curApp = path.join(root, 'modules/tanks/public/js/app.js');
const v1App = path.join(root, 'history/cheng-pro/modules/tanks/public/js/app.js');
assert.strictEqual(
  grab(curReport, "const rmD = document.getElementById('bp-remove-distillate');", "document.getElementById('bp-new')"),
  grab(v1Report, "const rmD = document.getElementById('bp-remove-distillate');", "document.getElementById('bp-new')"),
  'remove distillate line action diverged from v1'
);
assert.strictEqual(
  grab(curReport, "const addD = document.getElementById('bp-add-distillate');", "const rmD ="),
  grab(v1Report, "const addD = document.getElementById('bp-add-distillate');", "const rmD ="),
  'add distillate line action diverged from v1'
);
/* The scroll to the top is now window.chengGoTop(), which does window.scrollTo(0, 0) and the same for the boxes and the AIO shell. */
/* A run of steps that was printed or saved starts at step 1 again when it is entered from outside (step-flow.js): that block is the one addition. */
const navBody = grab(curApp, 'function navigate(page, tankId = null) {', 'async function persistPart').replace('window.chengGoTop()', 'window.scrollTo(0, 0)')
  .replace(/try \{ const fromGroup = [\s\S]*?\} catch \(_\) \{ \} /, '');
assert.strictEqual(
  navBody,
  grab(v1App, 'function navigate(page, tankId = null) {', 'async function persistPart'),
  'navigate() diverged from v1'
);
assert.ok(grab(curApp, 'function navigate(page, tankId = null) {', 'async function persistPart').includes('window.chengGoTop()'));
assert.ok(/window\.chengGoTop = function[\s\S]{0,200}window\.scrollTo\(0, 0\)/.test(fs.readFileSync(curApp, 'utf8')), 'chengGoTop scrolls the window to the top');
console.log('remove distillate line matches v1: confirm, clear the line, navigate, scroll to top');

const files = {
  cur: path.join(root, 'modules/voyage/www/consumption-plan.js'),
  v1: path.join(root, 'history/cheng-pro/modules/voyage/www/consumption-plan.js'),
};
const srv = http.createServer((q, res) => {
  const u = new URL(q.url, 'http://127.0.0.1');
  if (u.pathname === '/host.html') {
    const src = u.searchParams.get('src') === 'v1' ? 'v1' : 'cur';
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><meta charset=utf-8><body><div id=m></div><script src="/plan.js?src=' + src + '"></script>');
    return;
  }
  const src = u.searchParams.get('src') === 'v1' ? 'v1' : 'cur';
  fs.readFile(files[src], (err, buf) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/javascript' });
    res.end(buf);
  });
});

const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome'].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('Chrome is required for the button parity');
  process.exit(1);
}

(async () => {
  const { chromium } = require('playwright-core');
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  const errs = [];
  const fails = [];
  function check(label, a, b) {
    const ok = JSON.stringify(a) === JSON.stringify(b);
    console.log((ok ? '  ok   ' : '  FAIL ') + label);
    if (!ok) fails.push(label + '\n    cur ' + JSON.stringify(a) + '\n    v1  ' + JSON.stringify(b));
  }
  async function open(which) {
    const page = await browser.newPage({ viewport: { width: 800, height: 1280 }, hasTouch: true });
    page.on('pageerror', (e) => errs.push(which + ' ' + e.message));
    /* the plan page is in four steps; this test drives all of it, so it shows every step at once */
    await page.addInitScript(() => { new MutationObserver(() => { const m = document.getElementById('m'); if (m && !m.classList.contains('cps-all')) m.classList.add('cps-all'); }).observe(document, { childList: true, subtree: true }); });
    await page.goto('http://127.0.0.1:' + port + '/host.html?src=' + which);
    await page.evaluate(() => {
      window.__rob = { LSMGO: 110.757 };
      window.__tank = { LSMGO: 80 };
      window.__profile = null;
      window.__stats = { LSMGO: { sea: 12, port: 2 } };
      window.__toasts = [];
      const sea = () => Promise.resolve({
        ports: { search() { return []; }, byId() { return null; } },
        router: { route() { return { ok: false }; } },
        SeaRoute: { PASSAGES: [{ id: 'suez', label: 'Suez Canal' }], AREAS: [{ id: 'ice', label: 'Ice' }] },
        Eca: { ZONES: [{ id: 'med', label: 'Mediterranean', from: null }], inForce() { return ['med']; } },
      });
      const buttons = [
        { id: 'load-log-rob', label: 'Load Voyage ROB', onClick() { return { rob: window.__rob, message: 'Current ROB loaded from the log', empty: 'No ROB in the log yet' }; } },
        { id: 'suggest-daily', label: 'Suggest MT/day from log', onClick({ plan }) {
          const n = window.ConsumptionPlan.suggestDaily(plan, window.__stats);
          return { changed: n, message: String(n), empty: 'Nothing filled' };
        } },
        { id: 'load-tank-rob', label: 'Load Tank ROB', onClick() { return { rob: window.__tank, message: 'Tank ROB loaded', empty: 'none' }; } },
      ];
      const host = document.getElementById('m');
      window.__ctl = window.ConsumptionPlan.mount(host, {
        fuels: () => [{ id: 'LSMGO' }],
        load: () => ({ plan: null, history: [] }),
        persist: (d) => { window.__saved = JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
        vesselName: () => 'M/V FLAG EVI',
        voyageNo: () => '67',
        profile: () => window.__profile,
        saveProfile: (p) => { window.__profile = JSON.parse(JSON.stringify(p)); },
        condition: () => 'ballast',
        toast: (m) => { window.__toasts.push(m); },
        sea,
        buttons,
        printSheet: () => { window.__printed = (window.__printed || 0) + 1; },
        printHeader: () => '',
        printSignature: () => '',
        printMetaGrid: () => '',
      });
    });
    await page.waitForSelector('[data-btn="load-log-rob"]');
    await page.waitForTimeout(200);
    return page;
  }
  async function snap(page) {
    return page.evaluate(() => {
      const p = JSON.parse(JSON.stringify(window.__ctl.plan()));
      delete p.date;
      return p;
    });
  }
  async function both(label, fn) {
    await fn(cur);
    await fn(v1);
    await cur.waitForTimeout(200);
    await v1.waitForTimeout(80);
    check(label, await snap(cur), await snap(v1));
  }
  async function yes(page) {
    await page.click('.cp-askov [data-ask="yes"]');
    await page.waitForTimeout(150);
  }
  const cur = await open('cur');
  const v1 = await open('v1');
  await both('type route', async (p) => {
    await p.fill('tr[data-row="0"] [data-f="from"]', 'Santos');
    await p.fill('tr[data-row="0"] [data-f="to"]', 'Dakar');
    await p.fill('tr[data-row="0"] [data-f="distance"]', '2400');
    await p.fill('[data-ov="speed"]', '12');
    await p.fill('[data-ov="sea"][data-s="0"]', '18');
  });
  const overflow = await cur.locator('.cp-route .table-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
  console.log((overflow > 16 ? '  ok   ' : '  FAIL ') + 'route table overflows at 800px by ' + overflow);
  if (!(overflow > 16)) fails.push('route table does not overflow at 800px');
  await both('Load Voyage ROB', async (p) => { await p.click('[data-btn="load-log-rob"]'); });
  await both('Suggest MT/day from log', async (p) => { await p.click('[data-btn="suggest-daily"]'); });
  /* the tank figure arrives from a bridge a moment after the tap; let both copies settle before the next step reads them */
  await both('Load Tank ROB', async (p) => { await p.click('[data-btn="load-tank-rob"]'); await p.waitForTimeout(700); });
  check('ROB is the tank figure', (await snap(cur)).stocks.LSMGO.currentRob, 80);
  await both('edit then undo', async (p) => {
    await p.fill('[data-cp="voyageNo"]', '99');
    await p.click('[data-btn="undo"]');
  });
  await both('redo', async (p) => { await p.click('[data-btn="redo"]'); });
  await both('add fuel column', async (p) => { await p.click('[data-act="add-fuel"]'); });
  await both('remove fuel column', async (p) => { await p.click('[data-act="remove-fuel"]'); });
  await both('add destination', async (p) => { await p.click('[data-act="add-leg"]'); });
  await both('remove last line', async (p) => { await p.click('[data-act="remove-leg"]'); });
  await both('add next voyage leg', async (p) => { await p.click('[data-act="add-voyage"]'); });
  await both('remove last voyage leg', async (p) => {
    await p.fill('[data-sec="1"] tr[data-row="0"] [data-f="from"]', 'Dakar');
    await p.click('[data-act="remove-voyage"]');
    await yes(p);
  });
  await both('loading condition', async (p) => { await p.selectOption('[data-cp="cond"]', 'laden'); });
  await both('speed profile', async (p) => {
    await p.click('details.cp-profile > summary');
    await p.waitForSelector('[data-t="sea"][data-c="ballast"][data-m="full"][data-k="kn"]');
    await p.fill('[data-t="sea"][data-c="ballast"][data-m="full"][data-k="kn"]', '13.5');
    await p.waitForTimeout(500);
  });
  check('profile saved', await cur.evaluate(() => window.__profile && window.__profile.sea.ballast.full.kn), await v1.evaluate(() => window.__profile && window.__profile.sea.ballast.full.kn));
  await both('route options', async (p) => {
    await p.click('details.cp-seaopts > summary');
    await p.click('[data-sea-avoid="suez"]');
    await p.click('[data-sea-pilotsplit]');
    await p.selectOption('[data-sea-ecafuel]', 'LSMGO');
  });
  await both('clear', async (p) => {
    await p.click('[data-btn="clear"]');
    await yes(p);
  });

  const shown = await (async () => {
    const page = await browser.newPage({ viewport: { width: 800, height: 1280 } });
    /* the plan page is in four steps; this test drives all of it, so it shows every step at once */
    await page.addInitScript(() => { new MutationObserver(() => { const m = document.getElementById('m'); if (m && !m.classList.contains('cps-all')) m.classList.add('cps-all'); }).observe(document, { childList: true, subtree: true }); });
    await page.goto('http://127.0.0.1:' + port + '/host.html?src=cur');
    const text = await page.evaluate((saved) => {
      const host = document.getElementById('m');
      window.ConsumptionPlan.mount(host, {
        fuels: () => [{ id: 'LSMGO' }],
        load: () => ({ plan: saved, history: [] }),
        persist: () => Promise.resolve(),
        voyageNo: () => '67',
        toast: () => {},
        printSheet: () => {}, printHeader: () => '', printSignature: () => '', printMetaGrid: () => '',
      });
      return host.innerText;
    }, plan);
    await page.close();
    return text;
  })();
  const shows = shown.includes('-1194.243') && shown.includes('110.757') && shown.includes('1305.000');
  console.log((shows ? '  ok   ' : '  FAIL ') + 'page shows the v1 arrival figures');
  if (!shows) fails.push('page text missing -1194.243 / 110.757 / 1305.000');

  const box = await cur.locator('.cp-route .table-scroll').boundingBox();
  const wide = await cur.locator('.cp-route .table-scroll').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  console.log('route scroller', JSON.stringify(wide), 'box', JSON.stringify(box));

  await cur.close();
  await v1.close();
  await browser.close();
  srv.close();
  if (errs.length) fails.push('page errors ' + errs.join(' | '));
  if (fails.length) {
    console.error(fails.join('\n'));
    process.exit(1);
  }
  console.log('bunker plan buttons match v1');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
