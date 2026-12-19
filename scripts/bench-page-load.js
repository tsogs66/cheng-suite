#!/usr/bin/env node
'use strict';
/* How long each page of the suite takes to open: from the tap on its menu entry until its frame has loaded and the loading
   splash is gone. Run it before and after a change that is meant to make pages open faster.
   Options: NET=wifi (a 20 Mbit/s link with 40 ms delay, like the ship's Wi-Fi), NET=slow (4 Mbit/s, 120 ms), CPU=4 (slow the processor down, like a phone), RUNS=2 (opens per page, the best is kept), ONLY=voyage,tanks
   (menu programs). Prints one line per page and the total. Not part of npm test (the times depend on the machine). */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('page load bench: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.BENCH_PORT || 8183), root = path.join(__dirname, '..');
const CPU = Number(process.env.CPU || 1), RUNS = Number(process.env.RUNS || 2), ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-bench-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.__noSplash = true; }, [ENT]);
    const p = await ctx.newPage();
    if (CPU > 1) { const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
    const NETS = { wifi: [40, 20], slow: [120, 4] };
    if (NETS[process.env.NET]) { const c2 = await ctx.newCDPSession(p); await c2.send('Network.enable'); await c2.send('Network.emulateNetworkConditions', { offline: false, latency: NETS[process.env.NET][0], downloadThroughput: NETS[process.env.NET][1] * 125000, uploadThroughput: NETS[process.env.NET][1] * 125000 }); }
    let bytes = 0; p.on('response', async (r) => { try { const l = Number(r.headers()['content-length'] || 0); bytes += l; } catch (e) { /* ignore */ } });
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(3000);
    const items = await p.$$eval('#sidebar .nav-item[data-module]', (a) => a.map((x) => ({ m: x.dataset.module, pg: x.dataset.page || '', t: x.textContent.trim() })));
    const rows = [];
    for (const it of items) {
      if (ONLY.length && !ONLY.includes(it.m)) continue;
      if (['license', 'about', 'ce-rob', 'ce-alerts', 'ce-summary', 'ce-inspect'].includes(it.m)) continue;
      let best = null;
      for (let run = 0; run < RUNS; run++) {
        await p.evaluate(() => { const h = document.querySelector('#sidebar [data-module="home"]'); if (h) h.click(); }); await p.waitForTimeout(Number(process.env.GAP || 2500));
        const t0 = Date.now(); bytes = 0;
        let tNav = 0;
        const onNav = (fr) => { if (!tNav && fr !== p.mainFrame() && /\/(voyage|tanks)\//.test(fr.url()) && !/aioLoadLatest|robOnly/.test(fr.url())) tNav = Date.now() - t0; };
        p.on('framenavigated', onNav);
        await p.evaluate(([m, pg]) => { const x = document.querySelector('#sidebar [data-module="' + m + '"]' + (pg ? '[data-page="' + pg + '"]' : '')); if (x) x.click(); }, [it.m, it.pg]);
        let tFrame = 0, tLoad = 0, tReady = 0;
        for (let i = 0; i < 300; i++) {
          await new Promise((r) => setTimeout(r, 100));
          const fr = p.frames().find((x) => x !== p.mainFrame() && /\/(voyage|tanks)\//.test(x.url()) && !/aioLoadLatest|robOnly/.test(x.url()));
          const now = Date.now() - t0;
          if (!fr) {
            /* a page of the shell itself */
            const own = await p.evaluate(() => { const h = document.querySelector('#aioPageHost, #main, main'); return !!(h && h.textContent.trim().length > 40 && !/Loading…/.test(h.textContent.slice(0, 60))); });
            if (own && now > 150) { tFrame = tLoad = tReady = now; break; }
            continue;
          }
          if (!tFrame) tFrame = tNav || now;
          const st = await fr.evaluate(() => { const sp = document.getElementById('loading-splash'); const splash = !!(sp && sp.getBoundingClientRect().height > 0 && getComputedStyle(sp).display !== 'none' && getComputedStyle(sp).opacity !== '0'); return { rs: document.readyState, splash }; }).catch(() => null);
          if (!st) continue;
          if (!tLoad && st.rs === 'complete') tLoad = now;
          if (tLoad && !st.splash) { tReady = now; break; }
        }
        p.off('framenavigated', onNav);
        const r = { page: it.m + (it.pg ? ':' + it.pg : ''), frame: tFrame, load: tLoad, ready: tReady || 16000 };
        if (!best || r.ready < best.ready) best = r;
      }
      rows.push(best);
      console.log(best.page.padEnd(26) + 'frame ' + String(best.frame).padStart(5) + ' ms   loaded ' + String(best.load).padStart(5) + ' ms   ready ' + String(best.ready).padStart(5) + ' ms');
    }
    const tot = rows.reduce((a, r) => a + r.ready, 0);
    console.log('pages: ' + rows.length + '   total ready ' + tot + ' ms   average ' + Math.round(tot / Math.max(1, rows.length)) + ' ms   (CPU x' + CPU + ')');
    await b.close();
  } finally { srv.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
