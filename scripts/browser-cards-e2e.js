#!/usr/bin/env node
'use strict';
/* The printed cards: the Flowmeter card is four to an A4 (nothing cut off, every card the same size) with the temperature and ROB lines; the
   Log Entry Data Card has E/R S/W S/T Fuel in one row, the scavenge group in two columns and one FW ROB line per fresh-water tank (P: S:);
   the Parameters tab lists the scavenge group in the asked order. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('cards e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
srv.listen(0, async () => {
  const port = srv.address().port; const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1180, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://localhost:${port}/voyage_manager.html`); await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
  await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); });

  console.log('== Parameters tab order');
  await p.evaluate(() => switchTab('entry')); await p.waitForTimeout(600);
  const order = await p.evaluate(() => [...document.querySelectorAll('#vsOthersFields input')].map((i) => i.id));
  ck('scavenge, LO, air cooler, pressure diff, pump mark in the asked order', JSON.stringify(order) === JSON.stringify(['vs_scavTemp', 'vs_scavPress', 'vs_meLoTemp', 'vs_meLoPress', 'vs_acIn', 'vs_acOut', 'vs_pressDiff', 'vs_pumpMark']), order);

  console.log('== Flowmeter card');
  for (const arr of ['SINGLE', 'DUAL_BOTH']) {
    for (const mode of ['all', 'fuel']) {
      const r = await p.evaluate(({ arr, mode }) => {
        state.setup.flowArr = arr; const sel = document.getElementById('s_flowArr'); if (sel) sel.value = arr;
        const q = document.createElement('iframe'); q.style.cssText = 'position:fixed;left:-9999px;width:794px;height:1123px;border:0'; document.body.appendChild(q);
        q.contentDocument.open(); q.contentDocument.write(buildFlowmeterRecordPrintDocument(buildFlowmeterRecordPageHtml(mode), { title: 't' })); q.contentDocument.close();
        const d = q.contentDocument;
        const slips = [...d.querySelectorAll('.pr-fm-slip-inner')];
        const out = { n: slips.length, over: slips.some((e) => e.scrollHeight > e.clientHeight + 1), dw: Math.max(...slips.map((e) => e.getBoundingClientRect().width)) - Math.min(...slips.map((e) => e.getBoundingClientRect().width)), dh: Math.max(...slips.map((e) => e.getBoundingClientRect().height)) - Math.min(...slips.map((e) => e.getBoundingClientRect().height)), temps: d.querySelectorAll('.pr-fm-temps').length === 8, robs: d.querySelectorAll('.pr-fm-robs').length === 8, perRow: Math.max(...[...d.querySelectorAll('.pr-fm-xrow')].map((r) => r.children.length)), page: Math.round(d.querySelector('.pr-fm-page').getBoundingClientRect().height) };
        q.remove(); return out;
      }, { arr, mode });
      ck(`${arr} / ${mode}: four cards, none cut off, all the same size, both added blocks, two entries to a row`, r.n === 4 && !r.over && r.dw < 2 && r.dh < 2 && r.temps && r.robs && r.perRow <= 2, r);
    }
  }

  console.log('== Fresh-water tank letters');
  const letters = await p.evaluate(() => {
    const saved = state.setup.fwTanks;
    const out = {};
    state.setup.fwTanks = [{ id: 'a', name: 'FW TANK PORT' }, { id: 'b', name: 'FW TANK STBD' }]; out.ps = fwTankInitials();
    state.setup.fwTanks = [{ id: 'a', name: 'FORWARD FW TANK' }, { id: 'b', name: 'AFT FW TANK' }]; out.fa = fwTankInitials();
    state.setup.fwTanks = [{ id: 'a', name: 'FRESH WATER' }]; out.one = fwTankInitials();
    state.setup.fwTanks = [{ id: 'a', name: 'TANK X' }, { id: 'b', name: 'TANK X2' }]; out.dup = fwTankInitials();
    state.setup.fwTanks = [{ id: 'a', name: 'FW TANK PORT' }, { id: 'b', name: 'FW TANK STBD' }];
    out.card = buildLogEntryDataHalfHtml();
    state.setup.fwTanks = saved; return out;
  });
  ck('port and starboard give P and S', JSON.stringify(letters.ps) === '["P","S"]', letters.ps);
  ck('forward and aft give F and A', JSON.stringify(letters.fa) === '["F","A"]', letters.fa);
  ck('one tank gives one plain FW ROB line', letters.one.length === 0, letters.one);
  ck('names with the same letter fall back to numbers', new Set(letters.dup).size === letters.dup.length, letters.dup);
  ck('the Log Entry Data Card has P: and S: lines for the reader', /data-card-field="fwRob:1"/.test(letters.card) && /data-card-field="fwRob:2"/.test(letters.card) && />P:<\/span>/.test(letters.card) && />S:<\/span>/.test(letters.card));

  console.log('== Log Entry Data Card');
  const card = await p.evaluate(() => {
    const q = document.createElement('iframe'); q.style.cssText = 'position:fixed;left:-9999px;width:1123px;height:794px;border:0'; document.body.appendChild(q);
    q.contentDocument.open(); q.contentDocument.write(buildLogEntryDataPrintDocument(buildLogEntryDataPageHtml())); q.contentDocument.close();
    const d = q.contentDocument;
    const lbl = (key) => { const f = d.querySelector('.pr-led-copy [data-card-field="' + key + '"]'); const e = f && f.parentElement; return e ? Math.round(e.getBoundingClientRect().top) + ':' + Math.round(e.getBoundingClientRect().left) : null; };
    const out = { er: lbl('erTemp'), sw: lbl('seaTemp'), st: lbl('stTemp'), fuel: lbl('fuelTemp'), scav: lbl('scavTemp'), scavP: lbl('scavPress'), lo: lbl('meLoTemp'), loP: lbl('meLoPress'), acIn: lbl('acIn'), acOut: lbl('acOut'), pd: lbl('pressDiff'), pm: lbl('pumpMark') };
    const inner = d.querySelector('.pr-led-copy .pr-led-inner'); out.over = inner ? inner.scrollHeight > inner.clientHeight + 2 : null;
    q.remove(); return out;
  });
  const top = (v) => Number(String(v).split(':')[0]), left = (v) => Number(String(v).split(':')[1]);
  ck('E/R, S/W, S/T and Fuel in one row, in that order', [card.er, card.sw, card.st, card.fuel].every(Boolean) && top(card.er) === top(card.sw) && top(card.sw) === top(card.st) && top(card.st) === top(card.fuel) && left(card.er) < left(card.sw) && left(card.sw) < left(card.st) && left(card.st) < left(card.fuel), card);
  ck('scavenge group: two columns, four rows, in the asked order', top(card.scav) === top(card.scavP) && top(card.lo) === top(card.loP) && top(card.acIn) === top(card.acOut) && top(card.pd) === top(card.pm) && top(card.scav) < top(card.lo) && top(card.lo) < top(card.acIn) && top(card.acIn) < top(card.pd) && left(card.scav) === left(card.lo) && left(card.scav) < left(card.scavP), card);
  ck('the card is not cut off', card.over === false, card);
  ck('no page errors', errs.length === 0, errs.slice(0, 2));
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'cards e2e: all ok'); process.exit(fails ? 1 : 0);
});
