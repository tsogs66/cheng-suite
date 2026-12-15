#!/usr/bin/env node
'use strict';
/* Every page sits in the same designed container as Fleet Register: a wide card (class panel / form-panel) with the colored
   border, holding the page's content. This opens every menu destination and reports the pages that have no wide card, or whose
   card holds only a small part of the content. Run: node scripts/audit-containers.js. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('container audit: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.AUDIT_PORT || 8197), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-cont-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
function measure() {
  const out = { cards: 0, widest: 0, coverage: 0, content: 0, total: 0 };
  function walk(doc, ox, oy, depth, rootEl) {
    const win = doc.defaultView;
    const vw = win.innerWidth;
    const nodes = [...(rootEl || doc.body).querySelectorAll('*')];
    for (const el of nodes) {
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.closest('[hidden], .aio-background-save, #menuSearchResults, [data-dirty-dialog], header, .watch-strip, .topbar, #activityBanner')) continue;
      if (el.tagName === 'IFRAME' && depth < 2) { try { const r = el.getBoundingClientRect(); walk(el.contentDocument, ox + r.left, oy + r.top, depth + 1, null); } catch (e) { /* cross origin */ } continue; }
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const isCard = /(^|\s)(panel|form-panel)(\s|$)/.test(el.className && typeof el.className === 'string' ? el.className : '') && !/pg-gone|vt-gone/.test(el.className);
      if (isCard && r.width >= vw * 0.55 && r.height > 60) { out.cards++; out.widest = Math.max(out.widest, Math.round(r.width)); out.coverage += r.height; }
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON|TABLE|H1|H2|H3|P)$/.test(el.tagName)) { out.content++; if (el.closest('.panel, .form-panel')) out.total++; }
    }
  }
  walk(document, 0, 0, 0, document.querySelector('.main') || document.body);
  return out;
}
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  const bad = [];
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
    const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('[data-module]', { state: 'attached' }); await p.waitForTimeout(2500);
    const keys = await p.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].map((a) => ({ k: a.dataset.module + (a.dataset.page ? ':' + a.dataset.page : ''), t: a.textContent.trim() })));
    for (const { k, t } of keys) {
      await p.evaluate((key) => { const [m, pg] = key.split(':'); const a = [...document.querySelectorAll('#sidebar .nav-item')].find((x) => x.dataset.module === m && (x.dataset.page || '') === (pg || '')); if (a) a.click(); }, k);
      await p.waitForTimeout(/^(voyage|tanks|eca|eorb|spares|bunker|performance)/.test(k) ? 3600 : 1400);
      const m = await p.evaluate(measure);
      const inCard = m.content ? m.total / m.content : 0;
      const line = (k + ' "' + t + '"').padEnd(48) + ' cards=' + m.cards + ' widest=' + m.widest + 'px content-in-cards=' + Math.round(inCard * 100) + '%';
      const flag = m.cards === 0 || inCard < 0.6;
      console.log((flag ? '  NO-CARD ' : '  ok      ') + line);
      if (flag) bad.push(k);
    }
    await b.close();
  } finally { srv.kill(); }
  console.log('container audit: ' + bad.length + ' page(s) without the page card: ' + bad.join(', '));
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
