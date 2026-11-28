'use strict';
/* Real ChEng AIO pages for M/V FLAG EVI, touched at 800×1280. */
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Linux; Android 13; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const ENT = JSON.stringify({
  sku: 'cheng-aio', email: 'gate@test.local', master: true, addons: ['master'],
  graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z',
});

function post(port, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, path: urlPath, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        if (res.statusCode >= 400) reject(new Error(urlPath + ' ' + res.statusCode + ' ' + raw.slice(0, 200)));
        else resolve(raw ? JSON.parse(raw) : {});
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

async function swipe(page, x, y, dx, dy) {
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const steps = 8;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx * (i / steps), y: y + dy * (i / steps), id: 1 }],
    });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(50);
}

async function shotEdges(page, outDir, name, zoom, prefer) {
  const hit = await page.evaluate((prefer) => {
    const sel = prefer || '.scroll-x, .table-scroll, .orb-book-wrap, .orb-browse-scroll, .cp-overview, .cp-route';
    const docs = [{ doc: document, ox: 0, oy: 0 }];
    document.querySelectorAll('iframe').forEach((f) => {
      try {
        if (!f.contentDocument) return;
        const fr = f.getBoundingClientRect();
        if (fr.width < 40 || fr.height < 40) return;
        if (fr.right < 8 || fr.bottom < 8 || fr.left > window.innerWidth - 8 || fr.top > window.innerHeight - 8) return;
        docs.push({ doc: f.contentDocument, ox: fr.x, oy: fr.y });
      } catch (e) {}
    });
    document.querySelectorAll('[data-scroll-proof]').forEach((el) => el.removeAttribute('data-scroll-proof'));
    document.querySelectorAll('iframe').forEach((f) => {
      try { f.contentDocument.querySelectorAll('[data-scroll-proof]').forEach((el) => el.removeAttribute('data-scroll-proof')); } catch (e) {}
    });
    const found = [];
    docs.forEach(({ doc, ox, oy }) => {
      doc.querySelectorAll(sel).forEach((el) => {
        if (el.scrollWidth > el.clientWidth + 12) found.push({ el, ox, oy });
      });
    });
    if (!found.length) {
      let any = false;
      let clipped = false;
      docs.forEach(({ doc }) => {
        doc.querySelectorAll(sel).forEach((el) => {
          any = true;
          const r = el.getBoundingClientRect();
          const w = doc.defaultView.innerWidth;
          if (r.width > 20 && (r.right > w + 4 || r.left < -4)) clipped = true;
        });
      });
      if (any && !clipped) return { fits: true };
      return null;
    }
    found.sort((a, b) => (b.el.scrollWidth - b.el.clientWidth) - (a.el.scrollWidth - a.el.clientWidth));
    for (const pick of found) {
      pick.el.setAttribute('data-scroll-proof', '1');
      pick.el.scrollIntoView({ block: 'center', inline: 'nearest' });
      pick.el.scrollLeft = 0;
      let n = pick.el.parentElement;
      while (n) {
        if (n.scrollLeft) n.scrollLeft = 0;
        n = n.parentElement;
      }
      const r = pick.el.getBoundingClientRect();
      const win = pick.el.ownerDocument.defaultView;
      if (!win || r.width < 40 || r.height < 20) continue;
      if (r.bottom < 0 || r.top > win.innerHeight) continue;
      const px = Math.min(Math.max(r.left, 8) + 40, r.right - 8);
      const py = Math.min(Math.max(r.top, 8) + 20, r.bottom - 8);
      if (px < 0 || py < 0 || px > win.innerWidth || py > win.innerHeight) continue;
      return {
        x: px + pick.ox, y: py + pick.oy,
        w: r.width, h: r.height,
        sw: pick.el.scrollWidth, cw: pick.el.clientWidth,
        cls: String(pick.el.className),
      };
    }
    return { x: -1, note: found.slice(0, 4).map((p) => {
      const r = p.el.getBoundingClientRect();
      return String(p.el.className).slice(0, 24) + ' ' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + p.el.scrollWidth + '/' + p.el.clientWidth;
    }).join(' | ') };
  }, prefer || '');
  if (hit && hit.fits) return { pass: true, notes: 'sheet fits the screen' };
  if (!hit || hit.x === -1) return { pass: false, notes: hit && hit.note ? hit.note : 'no wide scroller on the real page' };
  let box = null;
  for (const frame of page.frames()) {
    const loc = frame.locator('[data-scroll-proof="1"]');
    if (await loc.count()) { box = await loc.first().boundingBox(); break; }
  }
  const size = page.viewportSize() || { width: 800, height: 1280 };
  const x = box ? Math.min(box.x + box.width * 0.55, box.x + box.width - 20) : hit.x;
  const y = box ? box.y + (box.height > 220 ? Math.min(110, box.height * 0.2) : 12) : hit.y;
  if (!box || x < 2 || y < 2 || x > size.width - 2 || y > size.height - 2) {
    return { pass: false, notes: 'scroller outside the screen ' + JSON.stringify(box) };
  }
  await page.screenshot({ path: path.join(outDir, name + '-z' + zoom + '-left.png') });
  await swipe(page, x, y, -280, 0);
  const moved = await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-proof="1"]')
      || [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.querySelector('[data-scroll-proof="1"]'); } catch (e) { return null; } }).find(Boolean);
    return el ? el.scrollLeft : 0;
  });
  await page.screenshot({ path: path.join(outDir, name + '-z' + zoom + '-right.png') });
  await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-proof="1"]')
      || [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.querySelector('[data-scroll-proof="1"]'); } catch (e) { return null; } }).find(Boolean);
    if (el) el.scrollLeft = 0;
  });
  if (moved < 16) {
    const under = await page.evaluate(([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const name = top ? (top.tagName + '.' + (top.className || '').toString().slice(0, 60)) : 'none';
      return name;
    }, [x, y]);
    const local = await page.evaluate(([px, py]) => {
      const f = [...document.querySelectorAll('iframe')].find((n) => {
        const r = n.getBoundingClientRect();
        return px >= r.x && px <= r.right && py >= r.y && py <= r.bottom;
      });
      if (!f || !f.contentDocument) return 'no-frame';
      const fr = f.getBoundingClientRect();
      const doc = f.contentDocument;
      const el = doc.elementFromPoint(px - fr.x, py - fr.y);
      const sc = doc.querySelector('[data-scroll-proof="1"]');
      const sr = sc ? sc.getBoundingClientRect() : null;
      return JSON.stringify({
        lx: Math.round(px - fr.x), ly: Math.round(py - fr.y),
        el: el ? el.tagName + '.' + String(el.className).slice(0, 40) : 'none',
        box: sr && { x: Math.round(sr.x), y: Math.round(sr.y), w: Math.round(sr.width), h: Math.round(sr.height) },
        ov: sc ? getComputedStyle(sc).overflowX : '',
        rules: sc ? (() => {
          const hits = [];
          const walk = (rules) => {
            for (const r of rules) {
              if (r.cssRules) walk(r.cssRules);
              if (!r.selectorText || !r.style || !(r.style.overflow || r.style.overflowX)) continue;
              try { if (sc.matches(r.selectorText)) hits.push((r.cssText || '').replace(/\s+/g, ' ').slice(0, 110)); } catch (e) {}
            }
          };
          for (const sh of doc.styleSheets) { try { walk(sh.cssRules); } catch (e) {} }
          return hits.slice(-6).join(';');
        })() : '',
      });
    }, [x, y]);
    return { pass: false, notes: 'touch did not move the real sheet (' + moved + ') ' + (hit.cls || '') + ' under ' + under + ' ' + local };
  }
  return { pass: true, notes: '' };
}

async function waitSel(page, sel, ms) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const ok = await page.evaluate((sel) => {
      const docs = [document];
      document.querySelectorAll('iframe').forEach((f) => { try { if (f.contentDocument) docs.push(f.contentDocument); } catch (e) {} });
      docs.forEach((d) => {
        const w = d.defaultView;
        if (!w || d.querySelector(sel)) return;
        if (sel.indexOf('cp-route') >= 0 && typeof w.renderBunkerPlan === 'function' && w.ConsumptionPlan) {
          try { w.renderBunkerPlan(); } catch (e) { w.__planErr = String(e); }
        }
      });
      return docs.some((d) => d.querySelector(sel));
    }, sel);
    if (ok) return true;
    await page.waitForTimeout(400);
  }
  return false;
}

async function clickNav(page, module, pageId) {
  await page.evaluate(([module, pageId]) => {
    const list = [...document.querySelectorAll('[data-module]')];
    const el = list.find((n) => n.dataset.module === module && (pageId ? n.dataset.page === pageId : !n.dataset.page) && n.getBoundingClientRect().width > 2)
      || list.find((n) => n.dataset.module === module && (pageId ? n.dataset.page === pageId : true));
    if (!el) throw new Error('no nav ' + module + ' ' + (pageId || ''));
    el.click();
  }, [module, pageId || '']);
  await page.waitForTimeout(1600);
}

module.exports = async function realPages({ browser, root, outDir }) {
  const port = 8136;
  const data = path.join(root, '.scroll-gate-data');
  fs.rmSync(data, { recursive: true, force: true });
  fs.mkdirSync(data, { recursive: true });
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      CHENG_PRO_DATA_DIR: data,
      TMS_DATA_DIR: data,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    let dead = false;
    server.once('exit', () => { dead = true; });
    const tick = (n) => {
      if (dead) { reject(new Error('real scroll server exited before it listened')); return; }
      http.get('http://127.0.0.1:' + port + '/', (res) => { res.resume(); resolve(); })
        .on('error', () => { if (n <= 0) reject(new Error('real scroll server did not listen')); else setTimeout(() => tick(n - 1), 200); });
    };
    tick(40);
  });
  const results = [];
  try {
    const vessel = await post(port, '/api/shell/vessels', { name: 'M/V FLAG EVI', imo: '9123456', flag: 'PA' });
    await post(port, '/api/shell/vessels/active', { id: vessel.id });
    const grades = ['hfo', 'lsfo', 'mdo', 'mgo', 'lsmgo'];
    for (let i = 0; i < 8; i++) {
      await post(port, '/tanks/api/vessels/' + vessel.id + '/tanks', {
        id: 'tk' + i,
        name: (i < 4 ? 'HFO/VLSFO SETTLING ' : 'MDO/MGO/LSMGO SERVICE ') + (i + 1),
        category: 'fuel',
        fuelGrade: grades[i % grades.length],
        capacity: 400 + i * 20,
        side: i % 2 ? 'starboard' : 'port',
        fuelRole: 'storage',
      });
    }
    const ctx = await browser.newContext({
      viewport: { width: 800, height: 1280 },
      hasTouch: true,
      isMobile: true,
      userAgent: UA,
      deviceScaleFactor: 2,
    });
    await ctx.addInitScript((raw) => {
      localStorage.setItem('chengAioLicenseEntitlement', raw);
      localStorage.setItem('chengAioLicenseEntitlementFb', raw);
    }, ENT);
    const page = await ctx.newPage();
    const pageErrs = [];
    page.on('pageerror', (e) => { pageErrs.push(String(e).slice(0, 180)); });
    page.__errs = pageErrs;
    await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    await page.evaluate(async () => {
      const stores = ['meta', 'entries', 'receipts', 'orbEntries'];
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('noonReportDB', 12);
        req.onupgradeneeded = () => {
          const d = req.result;
          stores.forEach((n) => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: n === 'meta' ? 'key' : 'id' }); });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const record = 'START POSITION: 12 DEG 12 MIN S, 55 DEG 55 MIN E, START TIME: 07:00 UTC, STOP POSITION: 12 DEG 40 MIN S, 56 DEG 02 MIN E, STOP TIME: 18:00 UTC';
      const orb = [];
      for (let i = 0; i < 12; i++) {
        orb.push({
          id: 'orb' + i, vesselId: 'flag-evi', part: 1, code: 'C', date: '2026-11-' + String(17 + (i % 10)).padStart(2, '0'),
          officerName: 'Chief Engineer', officerRank: 'C/E',
          lines: [{ itemNo: '11.' + i, text: record }],
        });
      }
      const plan = {
        v: 2, fuelSlots: 2, voyageNo: '67', remarks: '',
        legs: [{ port: false, from: 'Santos', to: 'Dakar', distance: 2400, speed: 13, fuels: [{ grade: 'LSFO', daily: 22 }, { grade: 'LSMGO', daily: 1.2 }] }],
        extra: [{
          legTitle: 'France',
          legs: [{ port: false, from: 'Dakar', to: 'Le Havre', distance: 3100, speed: 12.5, fuels: [{ grade: 'LSFO', daily: 20 }, { grade: 'LSMGO', daily: 1 }] }],
          stocks: {},
        }],
        stocks: {},
      };
      const setup = {
        vesselName: 'M/V FLAG EVI', imoNo: '9123456', voyageNumber: '67',
        departPort: 'Santos', arrivePort: 'Le Havre', voyageDistance: 6400,
        pitch: 7.2, mcrRpm: 90, mcrKw: 10000, initDateTime: '2026-11-27T12:00',
        bunkerPlan: plan,
        orbEntries: orb,
      };
      const e1 = { id: 'n1', vesselId: 'flag-evi', voyageNumber: '67', datetime: '2026-11-27T12:00', operation: 'NOON - AT SEA', distanceShip: 290, rpm: 76, speedShip: 12.1, slip: 2 };
      const e2 = { id: 'n2', vesselId: 'flag-evi', voyageNumber: '67', datetime: '2026-11-28T12:00', operation: 'NOON - AT SEA', distanceShip: 298, rpm: 77.2, speedShip: 12.4, slip: 2.1, kwEst: 4200, mcrPct: 42 };
      await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, 'readwrite');
        tx.objectStore('meta').put({ key: 'vessels', value: [{ id: 'flag-evi', name: 'M/V FLAG EVI', slug: 'flag-evi' }] });
        tx.objectStore('meta').put({ key: 'activeVesselId', value: 'flag-evi' });
        tx.objectStore('meta').put({ key: 'setup:flag-evi', value: setup });
        tx.objectStore('entries').put(e1);
        tx.objectStore('entries').put(e2);
        orb.forEach((row) => tx.objectStore('orbEntries').put(row));
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    const pages = [
      ['eorb-book', 'eorb', null, async (frame) => {
        if (!frame) return;
        await frame.evaluate(() => {
          const record = 'START POSITION: 12 DEG 12 MIN S, 55 DEG 55 MIN E, START TIME: 07:00 UTC, STOP POSITION: 12 DEG 40 MIN S, 56 DEG 02 MIN E, STOP TIME: 18:00 UTC';
          const rows = [];
          for (let i = 0; i < 12; i++) {
            rows.push({ id: 'orb' + i, part: 1, code: 'C', date: '2026-11-' + String(17 + (i % 10)).padStart(2, '0'), officerName: 'Chief Engineer', officerRank: 'C/E', lines: [{ itemNo: '11.' + i, text: record }] });
          }
          if (window.state) {
            window.state.orbEntries = rows;
            window.state.setup = window.state.setup || {};
            window.state.setup.vesselName = 'M/V FLAG EVI';
          }
          if (typeof renderOrbBook === 'function') renderOrbBook();
        });
      }],
      ['eorb-browse', 'eorb', null, async (frame) => {
        if (!frame) return;
        await frame.evaluate(() => {
          const browse = document.querySelector('[data-orb="browse"]');
          if (browse) browse.click();
          if (typeof renderOrbBrowse === 'function') renderOrbBrowse();
        });
      }],
      ['fuel-oil', 'tanks', 'fuel', null],
      ['tank-overview', 'home', null, async () => {
        await pageWaitHome(page);
      }],
      ['monitoring', 'tanks', 'fuel-report', null],
    ];

    async function pageWaitHome(p) {
      await p.evaluate(() => {
        const home = [...document.querySelectorAll('[data-module="home"]')].find((n) => n.getBoundingClientRect().width > 2);
        if (home) home.click();
      });
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const btn = document.querySelector('#homePaneNav [data-pane="tanks"]');
        if (btn) btn.click();
      });
      await p.waitForTimeout(400);
    }

    if (process.env.PLAN_ONLY !== '1') for (const [name, module, pageId, after] of pages) {
      try {
        if (name !== 'tank-overview') await clickNav(page, module, pageId);
        else await pageWaitHome(page);
        await page.waitForTimeout(1200);
        const frame = page.frames().find((f) => /voyage_manager|\/tanks/.test(f.url()));
        if (after && name !== 'tank-overview') await after(frame);
        const readyFor = name === 'eorb-book' ? '.orb-book table'
          : name === 'eorb-browse' ? '.orb-browse-scroll table'
          : name === 'fuel-oil' ? 'table.tank-table'
          : name === 'monitoring' ? 'table.fr-sheet'
          : '';
        if (readyFor) await waitSel(page, readyFor, 12000);
        await page.waitForTimeout(300);
        for (const zoom of [1]) {
          await page.evaluate((z) => {
            document.documentElement.style.zoom = z === 1 ? '' : String(z);
            document.documentElement.classList.toggle('cheng-zoomed', z !== 1);
            document.querySelectorAll('iframe').forEach((f) => {
              try {
                f.contentDocument.documentElement.style.zoom = z === 1 ? '' : String(z);
                f.contentDocument.documentElement.classList.toggle('cheng-zoomed', z !== 1);
              } catch (e) {}
            });
          }, zoom);
          await page.waitForTimeout(200);
          const prefer = name === 'eorb-book' ? '.orb-book-wrap'
            : name === 'eorb-browse' ? '.orb-browse-scroll, #orbBrowseBook, .orb-browse'
            : name === 'monitoring' ? '.fr-section .scroll-x'
            : name === 'tank-overview' ? '#homeFuelGrid, #homeTanksPanel, .tg-grid'
            : name === 'fuel-oil' ? '.scroll-x, table.tank-table'
            : '';
          const one = await shotEdges(page, outDir, 'real-' + name, zoom, prefer);
          results.push({ page: name, zoom, pass: one.pass, notes: one.notes });
          process.stdout.write((one.pass ? 'PASS ' : 'FAIL ') + 'real ' + name + ' @ ' + Math.round(zoom * 100) + '% ' + one.notes + '\n');
        }
        await page.evaluate(() => {
          document.documentElement.style.zoom = '';
          document.documentElement.classList.remove('cheng-zoomed');
        });
      } catch (err) {
        results.push({ page: name, zoom: 1, pass: false, notes: err.message });
        process.stdout.write('FAIL real ' + name + ' ' + err.message + '\n');
      }
    }

    if (process.env.PLAN_ONLY === '1') {
      results.push({ page: 'engine', zoom: 1, pass: true, notes: 'skipped' });
    } else {
    await page.evaluate(() => {
      const home = [...document.querySelectorAll('[data-module="home"]')].find((n) => n.getBoundingClientRect().width > 2);
      if (home) home.click();
    });
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      const home = [...document.querySelectorAll('[data-module="home"]')].find((n) => n.getBoundingClientRect().width > 2);
      if (home) home.click();
    });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const btn = document.querySelector('#homePaneNav [data-pane="engine"]');
      if (btn) btn.click();
    });
    await page.waitForTimeout(400);
    const speed = await page.locator('#homeEngineStats').innerText().catch(() => '');
    await page.locator('#homeEnginePanel').screenshot({ path: path.join(outDir, 'engine-800x1280.png') }).catch(() => page.screenshot({ path: path.join(outDir, 'engine-800x1280.png') }));
    const speedOk = /12\.40 kn/.test(speed) || /12\.4 kn/.test(speed);
    results.push({ page: 'engine', zoom: 1, pass: speedOk, notes: speedOk ? '' : speed.slice(0, 180) });
    process.stdout.write((speedOk ? 'PASS ' : 'FAIL ') + 'real engine ship speed\n' + speed + '\n');
    }

    page.on('dialog', (d) => d.accept());
    const planViews = process.env.PLAN_FAST === '1'
      ? [{ w: 800, h: 1280, tag: '800x1280' }]
      : [
        { w: 800, h: 1280, tag: '800x1280' },
        { w: 1280, h: 800, tag: '1280x800' },
      ];
    for (const vp of planViews) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.waitForTimeout(300);
      for (const spec of [
        ['cons-plan', 'bunkerplan', null, '.cp-route .table-scroll'],
        ['bunkering-plan', 'bunkeringplan', null, '.scroll-x:has(table.bp-sheet)'],
      ]) {
        const [name, module, pageId, prefer] = spec;
        try {
          await clickNav(page, module, pageId);
          const readySel = name === 'cons-plan' ? '.cp-route .table-scroll' : '.bp-sheet';
          const ready = await waitSel(page, readySel, 20000);
          if (name === 'bunkering-plan') {
            const frame0 = page.frames().find((f) => /\/tanks/.test(f.url()));
            if (frame0) await frame0.evaluate(() => { const m = document.querySelector('.main'); if (m) m.scrollLeft = 0; window.scrollTo(0, 0); });
          }
          if (!ready) {
            const why = await page.evaluate(() => {
              const frames = [...document.querySelectorAll('iframe')].map((f) => {
                let text = '';
                try {
                  const d = f.contentDocument;
                  const w = d && d.defaultView;
                  text = d ? ('ready=' + d.readyState + ' cp=' + !!(w && w.ConsumptionPlan) + ' err=' + (w && w.__planErr || '') + ' mountLen=' + ((d.getElementById('bunkerPlanMount') || {}).innerHTML || '').length + ' db=' + ((d.getElementById('dbStatus') || {}).textContent || '')) : 'no-doc';
                } catch (e) { text = String(e); }
                return (f.getAttribute('src') || '') + ' :: ' + text.replace(/\s+/g, ' ');
              });
              return frames.join(' || ');
            });
            results.push({ page: name + '-' + vp.tag, zoom: 1, pass: false, notes: 'page did not draw ' + readySel + ' ' + why.slice(0, 400) });
            process.stdout.write('FAIL real ' + name + ' ' + vp.tag + ' page did not draw ' + why.slice(0, 240) + ' ERR ' + (page.__errs || []).slice(-3).join(' | ') + '\n');
            continue;
          }
          const zooms = [1];
          for (const zoom of zooms) {
            await page.evaluate((z) => {
              const apply = (doc) => {
                doc.documentElement.style.zoom = z === 1 ? '' : String(z);
                doc.documentElement.classList.toggle('cheng-zoomed', z !== 1);
              };
              apply(document);
              document.querySelectorAll('iframe').forEach((f) => { try { apply(f.contentDocument); } catch (e) {} });
            }, zoom);
            await page.waitForTimeout(200);
            const one = await shotEdges(page, outDir, 'real-' + name + '-' + vp.tag, zoom, prefer);
            results.push({ page: name + '-' + vp.tag, zoom, pass: one.pass, notes: one.notes });
            process.stdout.write((one.pass ? 'PASS ' : 'FAIL ') + 'real ' + name + ' ' + vp.tag + ' @ ' + Math.round(zoom * 100) + '% ' + one.notes + '\n');
          }
          if (name === 'bunkering-plan' && vp.tag === '800x1280') {
            await page.evaluate(() => {
              const apply = (doc) => {
                doc.documentElement.style.zoom = '';
                doc.documentElement.classList.remove('cheng-zoomed');
              };
              apply(document);
              document.querySelectorAll('iframe').forEach((f) => { try { apply(f.contentDocument); } catch (e) {} });
            });
            const frame = page.frames().find((f) => /\/tanks/.test(f.url()));
            if (frame && !(await frame.locator('#bp-remove-distillate').count())) {
              const add = frame.locator('#bp-add-distillate');
              if (await add.count()) { await add.click(); await page.waitForTimeout(400); }
            }
            const gone = frame ? await frame.evaluate(() => {
              const rm = document.getElementById('bp-remove-distillate');
              if (!rm) return { missing: true };
              rm.click();
              return new Promise((resolve) => {
                setTimeout(() => {
                  resolve({
                    stillThere: !!document.getElementById('bp-remove-distillate'),
                    scrollY: window.scrollY || document.documentElement.scrollTop || 0,
                  });
                }, 500);
              });
            }) : { missing: true };
            await page.screenshot({ path: path.join(outDir, 'real-bunkering-after-remove-line.png') });
            const ok = gone && gone.stillThere === false && !gone.missing;
            results.push({ page: 'bunkering-remove-line', zoom: 1, pass: ok, notes: JSON.stringify(gone) });
            process.stdout.write((ok ? 'PASS ' : 'FAIL ') + 'real bunkering remove distillate line ' + JSON.stringify(gone) + '\n');
          }
        } catch (err) {
          results.push({ page: name + '-' + vp.tag, zoom: 1, pass: false, notes: err.message });
          process.stdout.write('FAIL real ' + name + ' ' + vp.tag + ' ' + err.message + '\n');
        }
      }
    }
    await page.setViewportSize({ width: 800, height: 1280 });
    await page.evaluate(() => {
      document.documentElement.style.zoom = '';
      document.documentElement.classList.remove('cheng-zoomed');
    });
    await ctx.close();
  } finally {
    server.kill('SIGTERM');
  }
  return results;
};
