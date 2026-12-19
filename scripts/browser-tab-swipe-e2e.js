#!/usr/bin/env node
'use strict';
/* Swipe sideways to change tab or step on a touch screen: a swipe to the left goes to the next tab or step, to the right to the
   one before, the page turns while it changes, and it keeps out of the way of text fields, tables that scroll sideways, a swipe that
   is mostly vertical, the edge of the screen and a mouse. Covers Voyage tabs (Receipts), the ECA step bar, Daily Soundings (Tank
   Chief) and the Spares tabs. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('tab swipe e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.SWIPE_PORT || 8185), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-swipe-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
/* one finger from (x0,y0) to (x1,y1) in a few moves, inside the frame's own document */
const SWIPE = (a) => {
  let { x0, y0, x1, y1, target } = a;
  /* just under a row of tabs or steps: empty page, not a field */
  if (a.below) { const g = document.querySelector(a.below); const r = g.getBoundingClientRect(); y0 = Math.round(r.bottom + 10); y1 = y0 + (a.dy || 4); }
  const el = target ? document.querySelector(target) : document.elementFromPoint(x0, y0);
  const mk = (type, x, y) => {
    const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
  };
  mk('touchstart', x0, y0);
  for (let i = 1; i <= 6; i++) mk('touchmove', x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6);
  mk('touchend', x1, y1);
};
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); localStorage.setItem('chengSwipeHintSeen', '1'); } catch (e) { /* no storage */ } window.__noSplash = true; }, [ENT]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
    const open = async (mod, page, ready) => {
      for (let a = 0; a < 3; a++) {
        await p.evaluate(([m, pg]) => { const more = document.querySelector('#bnMore, .bn-more, [data-module="more"]'); const sel = (pre) => pre + '[data-module="' + m + '"]' + (pg ? '[data-page="' + pg + '"]' : ''); let x = document.querySelector(sel('#sidebar ')) || document.querySelector(sel('#bnMoreSheet ')) || document.querySelector(sel('')); if (!x && more) { more.click(); x = document.querySelector(sel('#bnMoreSheet ')); } if (x) x.click(); }, [mod, page]);
        await p.waitForTimeout(2200);
        const f = p.frames().find((x) => x !== p.mainFrame() && !/aioLoadLatest|robOnly/.test(x.url()) && new RegExp(mod === 'tanks' ? 'tanks' : 'voyage', 'i').test(x.url()));
        if (f && await f.waitForSelector(ready, { state: 'visible', timeout: 9000 }).then(() => true).catch(() => false)) return f;
      }
      return null;
    };
    const swipe = async (f, a) => { await f.evaluate(SWIPE, a); await p.waitForTimeout(700); };

    /* Spares: four tabs, one frame */
    let f = await open('spares', '', '#spTabs [data-sptab]');
    ck('Spares opened', !!f);
    if (f) {
      const cur = () => f.evaluate(() => spTab);
      const before = await cur();
      await swipe(f, { x0: 330, x1: 120, below: '#spTabs' });
      ck('a swipe to the left goes to the next tab', Number(await cur()) === Number(before) + 1, [before, await cur()]);
      await swipe(f, { x0: 120, x1: 330, below: '#spTabs' });
      ck('a swipe to the right goes back', await cur() === before, await cur());
      await swipe(f, { x0: 120, x1: 330, below: '#spTabs' });
      ck('on the first tab a swipe to the right stays', await cur() === before);
      await swipe(f, { x0: 330, y0: 400, x1: 300, y1: 700 });
      ck('a swipe that is mostly vertical changes nothing', await cur() === before);
      await swipe(f, { x0: 8, y0: 520, x1: 250, y1: 525 });
      ck('a swipe that starts at the edge of the screen (system Back) changes nothing', await cur() === before);
      await swipe(f, { x0: 330, y0: 520, x1: 300, y1: 524 });
      ck('a short slow-ish drag does not turn the page', await cur() === before);
      const mouse = await f.evaluate(() => { const el = document.elementFromPoint(330, 520); el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 330, clientY: 520 })); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 120, clientY: 520 })); return spTab; });
      ck('a mouse does not swipe', mouse === before);
      await f.evaluate(() => { const i = document.createElement('input'); i.id = 'swipeProbe'; i.style.cssText = 'position:fixed;left:40px;top:480px;width:340px;height:60px;z-index:99999'; document.body.appendChild(i); });
      await swipe(f, { x0: 330, y0: 510, x1: 90, y1: 512, target: '#swipeProbe' });
      ck('a swipe that starts in a text field changes nothing', await cur() === before);
      await f.evaluate(() => { const d = document.createElement('div'); d.id = 'swipeScroller'; d.style.cssText = 'position:fixed;left:0;top:480px;width:412px;height:80px;overflow-x:auto;z-index:99999;background:#222'; d.innerHTML = '<div style="width:1200px;height:40px">wide table</div>'; document.body.appendChild(d); });
      await swipe(f, { x0: 330, y0: 510, x1: 90, y1: 512, target: '#swipeScroller > div' });
      ck('a swipe on something that scrolls sideways changes nothing', await cur() === before);
      /* the page turns: the animation runs while it changes */
      const anim = await f.evaluate(async (a) => {
        const seen = { animated: false };
        const orig = Element.prototype.animate;
        Element.prototype.animate = function () { seen.animated = true; return orig.apply(this, arguments); };
        window.__swipeSeen = seen; return true;
      });
      await swipe(f, { x0: 330, x1: 120, below: '#spTabs' });
      ck('the page turns (animated) when it changes tab', await f.evaluate(() => window.__swipeSeen.animated === true) && Number(await cur()) === Number(before) + 1);
    }

    /* ECA: four steps */
    f = await open('eca', '', '#ecaSteps .es-btn');
    ck('ECA opened', !!f);
    if (f) {
      const step = () => f.evaluate(() => ecaStep);
      await swipe(f, { x0: 330, x1: 110, below: '#ecaSteps' });
      ck('ECA: a swipe to the left goes to step 2', await step() === 2, await step());
      await swipe(f, { x0: 330, x1: 110, below: '#ecaSteps' });
      ck('ECA: and again to step 3', await step() === 3, await step());
      await swipe(f, { x0: 110, x1: 330, below: '#ecaSteps' });
      ck('ECA: a swipe to the right goes back to step 2', await step() === 2, await step());
    }

    /* the page also turns when the step changes by a tap or Back / Next (not only by a swipe) */
    f = await open('eca', '', '#ecaSteps .es-btn');
    if (f) {
      await f.evaluate(() => { window.__chengFlipTest = true; window.__turns = []; const o = Element.prototype.animate; Element.prototype.animate = function (kf) { window.__turns.push(String(kf && kf[0] && kf[0].transform)); return o.apply(this, arguments); }; });
      await p.waitForTimeout(4500);
      await f.click('#ecaNext'); await p.waitForTimeout(900);
      let turns = await f.evaluate(() => window.__turns.slice());
      ck('ECA: Next turns the page, the new page swinging in from the right', turns.length >= 1 && /62deg/.test(turns[0]), turns);
      await f.evaluate(() => { window.__turns = []; });
      await f.click('#ecaBack'); await p.waitForTimeout(900);
      turns = await f.evaluate(() => window.__turns.slice());
      ck('ECA: Back turns it the other way', turns.length >= 1 && /-62deg/.test(turns[0]), turns);
      await f.evaluate(() => { window.__turns = []; });
      await f.click('#ecaSteps .es-btn[data-eca="3"]'); await p.waitForTimeout(900);
      turns = await f.evaluate(() => window.__turns.slice());
      ck('ECA: a tap on a step button turns it too', turns.length >= 1, turns);
      await f.evaluate(() => { window.__turns = []; });
      await f.click('#ecaSteps .es-btn[data-eca="3"]'); await p.waitForTimeout(700);
      ck('ECA: a tap on the step that is already open does not turn it', (await f.evaluate(() => window.__turns.length)) === 0);
      await f.evaluate(() => { window.__chengFlipTest = false; window.__turns = []; });
      await f.click('#ecaSteps .es-btn[data-eca="1"]'); await p.waitForTimeout(700);
      ck('an automated browser keeps the screen still unless asked (measurements are taken after a click)', (await f.evaluate(() => window.__turns.length)) === 0);
    }

    /* Voyage tabs on Receipts (in the page frame of Voyage Chief) */
    f = await open('voyage', 'receipts', '#page-receipts.active [data-pg-tabs] .pg-tab');
    ck('Receipts opened', !!f);
    if (f) {
      const tabNow = () => f.evaluate(() => (document.querySelector('#page-receipts .pg-tab.active') || {}).dataset.pgTab);
      const t0 = await tabNow();
      await swipe(f, { x0: 330, x1: 110, below: '#page-receipts [data-pg-tabs]' });
      const t1 = await tabNow();
      ck('Receipts: a swipe to the left goes to the next tab', t1 && t1 !== t0, [t0, t1]);
      await swipe(f, { x0: 110, x1: 330, below: '#page-receipts [data-pg-tabs]' });
      ck('Receipts: a swipe to the right goes back', await tabNow() === t0);
    }

    /* Daily Soundings in Tank Chief */
    f = await open('tanks', 'fuel-report', '[data-fr-step]');
    ck('Daily Soundings opened', !!f);
    if (f) {
      const stepNow = () => f.evaluate(() => { const b = document.querySelector('[data-fr-step][aria-current="step"]'); return b ? Number(b.dataset.frStep) : 0; });
      const s0 = await stepNow();
      await swipe(f, { x0: 330, x1: 110, below: '.fr-steps' });
      ck('Daily Soundings: a swipe to the left goes to the next step', await stepNow() === s0 + 1, [s0, await stepNow()]);
      await swipe(f, { x0: 110, x1: 330, below: '.fr-steps' });
      ck('Daily Soundings: a swipe to the right goes back', await stepNow() === s0);
    }
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'tab swipe e2e: ' + fails + ' FAILED' : 'tab swipe e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
