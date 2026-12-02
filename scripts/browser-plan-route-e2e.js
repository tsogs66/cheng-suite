#!/usr/bin/env node
'use strict';
/* Consumption Plan routes in a browser: a position typed as GPS coordinates stands for a port, a route file is loaded whole after a
   confirmation, the start and end can be dragged, the editor has Undo, and the first step has an Import route file button.
   Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; try { pw = require('playwright-core'); } catch (e) { /* skipped */ }
if (!chrome || !pw) { console.log('plan route e2e: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')'); process.exit(0); }
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ck = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a))); if (!ok) fails++; };
const GPX = (pts) => '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><rte><name>t</name>' + pts.map((p) => '<rtept lat="' + p[0] + '" lon="' + p[1] + '"/>').join('') + '</rte></gpx>';
srv.listen(0, async () => {
  const port = srv.address().port; const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1500, height: 1500 } }); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push('NATIVE DIALOG ' + d.message().slice(0, 50)); d.dismiss(); });
  await p.goto(`http://localhost:${port}/voyage_manager.html`); await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
  await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); switchTab('bunkerplan'); }); await p.waitForTimeout(2500);
  /* the route may be split into lines at an ECA: first From, last To, all the distances together */
  const leg = () => p.evaluate(() => { const rows = [...document.querySelectorAll('tr[data-row]')]; return { from: rows[0].querySelector('[data-f="from"]').value, to: rows[rows.length - 1].querySelector('[data-f="to"]').value, dist: String(rows.reduce((n, r) => n + (Number(r.querySelector('[data-f="distance"]').value) || 0), 0)) }; });
  console.log('== GPS in From / To');
  await p.fill('tr[data-row="0"] [data-f="from"]', "36°00.0'N 005°30.0'W"); await p.dispatchEvent('tr[data-row="0"] [data-f="from"]', 'change'); await p.waitForTimeout(600);
  await p.fill('tr[data-row="0"] [data-f="to"]', '40.55, -73.9'); await p.dispatchEvent('tr[data-row="0"] [data-f="to"]', 'change'); await p.waitForTimeout(3000);
  let l = await leg(); console.log('   ', JSON.stringify(l), (await p.evaluate(() => [...document.querySelectorAll('[class*=toast]')].map((e) => e.textContent).filter(Boolean).pop() || '')).slice(0, 120));
  ck('the typed positions stay as readable coordinates', [/^36°00\.00'N 005°30\.00'W$/.test(l.from), /^40°33\.00'N 073°54\.00'W$/.test(l.to)], [true, true]);
  ck('the distance is worked out from them', Number(l.dist) > 2500 && Number(l.dist) < 4200, true);
  console.log('== import with confirmation');
  await p.click('[data-act="sea-export"]'); await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelector('[data-map="edit"]').click()); await p.waitForTimeout(500);
  const wp = [[35.9, -6.2], [36.3, -9.9], [38.5, -12], [40.0, -30], [40.4, -60], [40.2, -72]];
  await p.setInputFiles('[data-map="xfile"]', { name: 'mine.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(GPX(wp)) }); await p.waitForTimeout(700);
  ck('the file asks before it is loaded', [await p.$$eval('.cp-askov [data-choice]', (a) => a.map((x) => x.dataset.choice))], [['whole', 'inner', 'no']]);
  await p.click('.cp-askov [data-choice="whole"]'); await p.waitForTimeout(600);
  await p.click('[data-map="coords"]'); await p.waitForTimeout(300);
  ck('all the points between the file start and end are waypoints', await p.$$eval('.cp-mapcoords tbody tr', (a) => a.length), wp.length - 2);
  ck('Undo is on after the import', await p.$eval('[data-map="undo"]', (e) => !e.disabled), true);
  await p.click('[data-map="undo"]'); await p.waitForTimeout(300);
  ck('Undo brings the earlier waypoints back', await p.$$eval('.cp-mapcoords tbody tr', (a) => a.length) !== wp.length - 2, true);
  ck('Redo is on after Undo', await p.$eval('[data-map="redo"]', (e) => !e.disabled), true);
  await p.click('[data-map="redo"]'); await p.waitForTimeout(300);
  ck('Redo loads the file again', await p.$$eval('.cp-mapcoords tbody tr', (a) => a.length), wp.length - 2);
  console.log('== drag the start');
  const pos = await p.evaluate(() => { const h = document.querySelector('.cp-mapcanvas'); const m = h._seaMap; const e = h._seaEdit.ends(); const a = m.project(e.from.lat, e.from.lon); const r = h.querySelector('canvas').getBoundingClientRect(); return { x: r.left + a[0], y: r.top + a[1], lat: e.from.lat, lon: e.from.lon }; });
  await p.mouse.move(pos.x, pos.y); await p.mouse.down(); await p.mouse.move(pos.x + 40, pos.y - 25, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  const moved = await p.evaluate(() => document.querySelector('.cp-mapcanvas')._seaEdit.ends());
  ck('the start point moved', [moved.from.moved === true, moved.from.lon > pos.lon], [true, true]);
  await p.click('[data-map="undo"]'); await p.waitForTimeout(300);
  ck('Undo puts the start back where it was', await p.evaluate((lon) => Math.abs(document.querySelector('.cp-mapcanvas')._seaEdit.ends().from.lon - lon) < 1e-6, pos.lon), true);
  await p.click('[data-map="redo"]'); await p.waitForTimeout(300);
  await p.click('[data-map="apply"]'); await p.waitForTimeout(600); if (await p.$('.cp-askov [data-ask="yes"]')) await p.click('.cp-askov [data-ask="yes"]'); await p.waitForTimeout(3000);
  l = await leg();
  ck('the line follows the new start (a position, not the old name)', /^\d+°/.test(l.from), true);
  ck('the distance is worked out again', Number(l.dist) > 2500, true);
  console.log('== import button on the first step');
  await p.evaluate(() => { document.querySelectorAll('.cp-mapov').forEach((e) => e.querySelector('[data-map="close"]') && e.querySelector('[data-map="close"]').click()); }); await p.waitForTimeout(500);
  ck('the Import route file button is on the first step', await p.isVisible('[data-act="route-import"]'), true);
  const importFile = async (pts) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act="route-import"]')]); await fc.setFiles({ name: 'voyage.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(GPX(pts)) }); await p.waitForTimeout(800); };
  await importFile([[40.6, 3.4], [37.9, -1], [36.0, -5.6], [36.2, -8], [38, -12], [40, -30], [40.4, -60], [40.2, -72]]);
  const ch = await p.$$eval('.cp-askov [data-choice]', (a) => a.map((x) => x.dataset.choice));
  ck('it offers to replace the matching line, or add a new one', ch, ['replace', 'new', 'no']);
  await p.click('.cp-askov [data-choice="replace"]'); await p.waitForTimeout(3500);
  l = await leg();
  ck('the route is loaded and calculated straight away', [/^36°|^\w/.test(l.from), Number(l.dist) > 2500], [true, true]);
  const manual = await p.evaluate(() => 1);
  await importFile([[43.3, -8.4], [44.5, -9], [47, -5], [48.4, -4.5]]);
  const ch2 = await p.$$eval('.cp-askov [data-choice]', (a) => a.map((x) => x.dataset.choice));
  ck('a route that matches no line is offered as a new line', ch2.includes('new'), true);
  await p.click('.cp-askov [data-choice="new"]'); await p.waitForTimeout(3500);
  const rows = await p.$$eval('tr[data-row]', (a) => a.length);
  ck('a new line was added and has a distance', [rows >= 2, await p.evaluate(() => { const r = [...document.querySelectorAll('tr[data-row]')].pop(); return Number(r.querySelector('[data-f="distance"]').value) > 100; })], [true, true]);
  console.log('== real ECDIS file (Furuno RTZ, Loxodrome legs)');
  const rtzPath = require('path').join(__dirname, 'fixtures', 'dunkirk-new-orleans-berth.rtz'); const rtzText = require('fs').readFileSync(rtzPath, 'utf8');
  const RXn = require('./route-exchange.js'); const pr = RXn.parse(rtzText, 'x.rtz');
  const R = 3440.065, dg = Math.PI / 180; const my = (la) => Math.log(Math.tan(Math.PI / 4 + la * dg / 2));
  let ecdisNm = 0; for (let i = 1; i < pr.points.length; i++) { const a = pr.points[i - 1], b = pr.points[i]; const dphi = (b.lat - a.lat) * dg, dpsi = my(b.lat) - my(a.lat), k = Math.abs(dpsi) > 1e-12 ? dphi / dpsi : Math.cos(a.lat * dg); ecdisNm += R * Math.sqrt(dphi * dphi + k * k * ((b.lon - a.lon) * dg) ** 2); }
  ck('the reader sees the legs as rhumb lines', pr.geometry, 'Loxodrome');
  const sumDist = () => p.evaluate(() => [...document.querySelectorAll('tr[data-row]')].reduce((t, r) => t + (Number(r.querySelector('[data-f="distance"]').value) || 0), 0));
  const before = await sumDist();
  { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act="route-import"]')]); await fc.setFiles({ name: 'DUNKIRK_TO_NEW_ORLEANS_BERTH.rtz', mimeType: 'application/xml', buffer: Buffer.from(rtzText) }); await p.waitForTimeout(800); }
  const ch3 = await p.$$eval('.cp-askov [data-choice]', (a) => a.map((x) => x.dataset.choice)); ck('the file is offered as a new line', ch3.includes('new'), true);
  const askTxt = await p.$eval('.cp-askov', (e) => e.textContent); ck('the question says the legs are rhumb lines', /rhumb-line legs/.test(askTxt), true);
  await p.click('.cp-askov [data-choice="new"]'); await p.waitForTimeout(5000);
  const added = (await sumDist()) - before;
  ck('the plan distance equals what the ECDIS adds up (' + Math.round(ecdisNm) + ' nm)', Math.abs(added - ecdisNm) <= 3, true);
  console.log('   file ' + ecdisNm.toFixed(1) + ' nm, plan ' + added + ' nm');
  await p.click('[data-act="sea-map-all"]'); await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelector('[data-map="edit"]').click()); await p.waitForTimeout(1200);
  const wsel = await p.$$eval('[data-map="which"] option', (a) => a.map((x) => x.textContent));
  if (wsel.length) await p.selectOption('[data-map="which"]', { index: wsel.length - 1 }); await p.waitForTimeout(800);
  ck('the editor draws the ECDIS route with rhumb-line legs, as it is plotted after Apply', await p.evaluate(() => [document.querySelector('.cp-mapcanvas')._seaEdit.rhumb(), document.querySelector('[data-map="rhumb"]').checked]), [true, true]);
  await p.evaluate(() => { document.querySelectorAll('.cp-mapov').forEach((e) => e.querySelector('[data-map="close"]') && e.querySelector('[data-map="close"]').click()); }); await p.waitForTimeout(400);
  ck('the route file pickers do not filter by type (tablets grey out .rtz files they do not know)', /accept/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'modules/voyage/www/consumption-plan.js'), 'utf8')), false);
  console.log('== zoom and detail');
  await p.click('[data-act="sea-map-all"]'); await p.waitForTimeout(2000);
  const kmax = await p.evaluate(() => { const m = document.querySelector('.cp-mapcanvas')._seaMap; for (let i = 0; i < 40; i++) m.zoom(1.6); return m.state().k; });
  ck('the map zooms in further than before (k above 9000)', kmax > 9000, true);
  ck('no page errors and no native dialogs', errs, []);
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'plan route e2e: all ok'); process.exit(fails ? 1 : 0);
});
