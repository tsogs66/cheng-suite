#!/usr/bin/env node
'use strict';
/* Bunkering Plan: a removed distillate line stays removed after a few seconds, after a refresh, after a refresh made
   straight away (before the draft is saved), and against a stale copy from another device; a line added again stays.
   Skips when Chrome or playwright-core is absent. */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null;
for (const name of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(name); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('bunker distillate e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }

const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.DISTILLATE_PORT || 8137);
const root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-distillate-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : '')); if (!ok) fails++; };
const planFile = () => path.join(DATA, 'vessels', fs.readdirSync(path.join(DATA, 'vessels'))[0], 'bunker-plan.json');
const stored = () => JSON.parse(fs.readFileSync(planFile(), 'utf8'));

(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) {
      try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); }
    }
    const browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } }, ENT);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e.message || e)));
    page.on('dialog', (d) => d.accept());
    const frame = async () => { for (let i = 0; i < 40; i++) { const f = page.frames().find((x) => x !== page.mainFrame() && !/robOnly|aioLoadLatest/.test(x.url()) && /\/tanks\//.test(x.url())); if (f) return f; await page.waitForTimeout(250); } return null; };
    const open = async () => {
      await page.goto('http://127.0.0.1:' + PORT + '/');
      await page.waitForSelector('#sidebar .nav-item', { state: 'attached' });
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'bunkeringplan'); if (el) el.click(); });
      await page.waitForTimeout(4500);
      return frame();
    };
    const hasLine = (f) => f.evaluate(() => !!document.getElementById('bp-remove-distillate'));

    let f = await open();
    check('the plan opens without a distillate line', !(await hasLine(f)));
    await f.click('#bp-add-distillate'); await page.waitForTimeout(3500); f = await frame();
    check('adding a distillate line shows it', await hasLine(f));
    check('the added line is saved', !!stored().distillate);

    await f.click('#bp-remove-distillate'); await f.waitForSelector('[data-ask-confirm] [data-a="yes"]'); await f.click('[data-ask-confirm] [data-a="yes"]'); await page.waitForTimeout(3500); f = await frame();
    check('removing it takes it off the page', !(await hasLine(f)));
    check('the removal is saved', stored().distillate === null && !!stored().distillateRemovedAt);
    await page.waitForTimeout(3500); f = await frame();
    check('it does not come back by itself (the page re-reads the saved plan every 2.5 s)', !(await hasLine(f)));
    f = await open();
    check('it does not come back after a refresh', !(await hasLine(f)));

    /* another device still holding the old copy saves it: the removal stands */
    const old = { ...stored(), distillate: { ...stored(), distillate: null, distillateRemovedAt: null, addedAt: '2000-01-01T00:00:00.000Z' }, distillateRemovedAt: null };
    const vid = path.basename(path.dirname(planFile()));
    const res = await page.evaluate(async ({ vid, old }) => { const r = await fetch('/tanks/api/vessels/' + vid + '/bunker-plan', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ form: old }) }); return r.status; }, { vid, old });
    check('a stale copy from another device is accepted by the server (HTTP ' + res + ')', res === 200);
    check('and it does not bring the line back', stored().distillate === null);

    await f.click('#bp-add-distillate'); await page.waitForTimeout(3500); f = await frame();
    check('adding the line again works', await hasLine(f));
    f = await open();
    check('and the new line is still there after a refresh', await hasLine(f));

    /* refresh straight after removing, before the timed save: the draft kept in local storage carries the removal */
    await f.click('#bp-remove-distillate'); await f.waitForSelector('[data-ask-confirm] [data-a="yes"]'); await f.click('[data-ask-confirm] [data-a="yes"]'); await page.waitForTimeout(250);
    f = await open();
    check('a refresh made right after removing does not bring it back either', !(await hasLine(f)));
    check('no page errors', errors.length === 0, errors.slice(0, 2).join('; '));
    await browser.close();
  } finally { srv.kill('SIGTERM'); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) { /* temp */ } }
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
