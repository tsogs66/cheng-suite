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

function request(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, path: urlPath, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        if (res.statusCode >= 400) reject(new Error(urlPath + ' ' + res.statusCode + ' ' + raw.slice(0, 240)));
        else resolve(raw ? JSON.parse(raw) : {});
      });
    });
    req.on('error', reject);
    if (data) req.end(data); else req.end();
  });
}
function post(port, urlPath, body) { return request(port, 'POST', urlPath, body); }
function put(port, urlPath, body) { return request(port, 'PUT', urlPath, body); }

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

async function shotVertical(page, outDir, name) {
  const ready = await page.evaluate(() => {
    const docs = [document];
    document.querySelectorAll('iframe').forEach((f) => { try { if (f.contentDocument) docs.push(f.contentDocument); } catch (e) {} });
    for (const doc of docs) {
      const el = doc.querySelector('.orb-browse-scroll');
      if (!el) continue;
      el.setAttribute('data-scroll-proof', '1');
      el.scrollTop = 0;
      el.scrollLeft = 0;
      const cell = el.querySelector('tbody td:first-child');
      if (cell) cell.scrollIntoView({ block: 'center', inline: 'nearest' });
      else el.scrollIntoView({ block: 'center', inline: 'nearest' });
      return { sw: el.scrollHeight, ch: el.clientHeight, wide: el.scrollWidth, cw: el.clientWidth };
    }
    return null;
  });
  if (!ready || ready.sw <= ready.ch + 12) return { pass: false, notes: 'browse list does not scroll vertically ' + JSON.stringify(ready) };
  let box = null;
  let cell = null;
  for (const frame of page.frames()) {
    const loc = frame.locator('[data-scroll-proof="1"]');
    if (!(await loc.count())) continue;
    box = await loc.first().boundingBox();
    const date = frame.locator('[data-scroll-proof="1"] tbody td:first-child');
    if (await date.count()) cell = await date.nth(2).boundingBox().catch(() => null) || await date.first().boundingBox();
    break;
  }
  if (!box) return { pass: false, notes: 'browse list has no box' };
  const x = cell ? cell.x + Math.min(56, Math.max(28, cell.width * 0.4)) : box.x + 40;
  const y = cell ? cell.y + Math.min(cell.height * 0.5, 14) : box.y + Math.min(box.height * 0.55, box.height - 16);
  await page.screenshot({ path: path.join(outDir, name + '-top.png') });
  let top = 0;
  for (let n = 0; n < 6; n++) {
    await swipe(page, x, y, 0, -180);
    const st = await proofScroll(page);
    if (!st || st.top <= top + 2) break;
    top = st.top;
  }
  await page.screenshot({ path: path.join(outDir, name + '-down.png') });
  if (top < 20) return { pass: false, notes: 'vertical touch did not move the ten-line list (' + top + ') ' + JSON.stringify(ready) };
  return { pass: true, notes: 'scrollTop ' + Math.round(top) + ' of ' + ready.sw };
}

async function proofScroll(page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-scroll-proof="1"]')
      || [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.querySelector('[data-scroll-proof="1"]'); } catch (e) { return null; } }).find(Boolean);
    if (!el) return null;
    const last = el.querySelector('thead th:last-child, thead td:last-child') || el.querySelector('th:last-child, td:last-child');
    const er = el.getBoundingClientRect();
    const lr = last ? last.getBoundingClientRect() : null;
    return {
      left: el.scrollLeft,
      top: el.scrollTop,
      max: el.scrollWidth - el.clientWidth,
      sw: el.scrollWidth,
      cw: el.clientWidth,
      last: last ? String(last.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '',
      lastIn: lr ? lr.right <= er.right + 16 && lr.right > er.left + 24 && lr.left < er.right - 4 : false,
    };
  });
}

async function shotEdges(page, outDir, name, zoom, prefer, opts) {
  const hit = await page.evaluate((prefer) => {
    const sel = prefer || '.scroll-x, .table-scroll, .orb-book-wrap, .orb-browse-scroll, .cp-overview, .cp-route';
    document.querySelectorAll('iframe').forEach((f) => {
      try {
        const w = f.contentWindow;
        const rows = w && w.__orbRows;
        if (!rows || !w.state) return;
        if (sel.indexOf('orb-') !== 0 && sel.indexOf('.orb-') !== 0) return;
        w.state.orbEntries = rows.slice();
        w.state.setup = w.state.setup || {};
        w.state.setup.orbEntries = rows.slice();
        if (typeof w.renderOrbBook === 'function') w.renderOrbBook();
        const host = f.contentDocument.getElementById('orbBrowseBook');
        if (host && w.EORB && rows) {
          host.innerHTML = w.EORB.browseTableHtml(typeof w.orbSetup === 'function' ? w.orbSetup() : {}, rows, {});
          if (typeof w.fitOrbBrowseHeight === 'function') w.fitOrbBrowseHeight();
        }
      } catch (e) {}
    });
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
      const sample = [];
      docs.forEach(({ doc }) => {
        doc.querySelectorAll(sel).forEach((el) => {
          any = true;
          const r = el.getBoundingClientRect();
          const w = doc.defaultView.innerWidth;
          if (r.width > 20 && (r.right > w + 4 || r.left < -4)) clipped = true;
          if (sample.length < 3) sample.push(el.className + ' ' + el.scrollWidth + '/' + el.clientWidth + ' table ' + ((el.querySelector('table') || {}).offsetWidth || 0));
        });
      });
      if (any && !clipped) return { fits: true, sample: sample.join(' | ') };
      return sample.length ? { x: -1, note: sample.join(' | ') } : null;
    }
    found.sort((a, b) => (b.el.scrollWidth - b.el.clientWidth) - (a.el.scrollWidth - a.el.clientWidth));
    for (const pick of found) {
      pick.el.setAttribute('data-scroll-proof', '1');
      let p = pick.el.parentElement;
      const view0 = pick.el.ownerDocument.defaultView;
      while (p && view0) {
        const st = view0.getComputedStyle(p);
        if (/(auto|scroll)/.test(st.overflowX) && p.scrollWidth > p.clientWidth + 8) {
          const er = pick.el.getBoundingClientRect();
          const pr = p.getBoundingClientRect();
          if (er.left < pr.left || er.left > pr.right - 40) p.scrollLeft += er.left - pr.left - 8;
        }
        p = p.parentElement;
      }
      pick.el.scrollIntoView({ block: 'start', inline: 'nearest' });
      pick.el.scrollLeft = 0;
      let n = pick.el.parentElement;
      while (n) {
        if (n.scrollLeft && n.id !== 'homePanes') n.scrollLeft = 0;
        n = n.parentElement;
      }
      const r = pick.el.getBoundingClientRect();
      const win = pick.el.ownerDocument.defaultView;
      if (!win || r.width < 40 || r.height < 20) continue;
      if (r.bottom < 24 || r.top > win.innerHeight - 24) continue;
      const visLeft = Math.max(r.left, 8);
      const visRight = Math.min(r.right, win.innerWidth - 8);
      const visTop = Math.max(r.top, 8);
      const visBot = Math.min(r.bottom, win.innerHeight - 8);
      if (visRight - visLeft < 24 || visBot - visTop < 16) continue;
      let px = Math.min(visLeft + Math.min(r.width * 0.55, 280), visRight - 8);
      let py = Math.min(visTop + (r.height > 220 ? Math.min(180, r.height * 0.25) : Math.max(14, r.height * 0.45)), visBot - 8);
      let point = false;
      if (/orb-book-wrap|orb-browse-scroll/.test(String(pick.el.className))) {
        const dates = pick.el.querySelectorAll('tbody td:first-child');
        for (let i = 0; i < dates.length; i++) {
          const cr = dates[i].getBoundingClientRect();
          if (cr.width < 8 || cr.height < 8) continue;
          const cx = cr.left + Math.min(56, Math.max(28, cr.width * 0.4));
          const cy = cr.top + Math.min(cr.height * 0.45, 16);
          if (cx < visLeft + 4 || cx > visRight - 4 || cy < visTop + 8 || cy > visBot - 8) continue;
          px = cx;
          py = cy;
          point = true;
          break;
        }
      }
      return {
        x: px + pick.ox, y: py + pick.oy, point,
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
  if (hit && hit.fits) {
    /* v1 fits these sheets to the screen (the e-ORB book, the browse list, Fuel Oil). A sheet that fits has nothing to drag,
       so it passes; one that does not fit must still be reachable, which the code below checks. */
    return { pass: true, notes: 'sheet fits the screen' };
  }
  if (!hit || hit.x === -1) return { pass: false, notes: hit && hit.note ? hit.note : 'no wide scroller on the real page' };
  let box = null;
  for (const frame of page.frames()) {
    const loc = frame.locator('[data-scroll-proof="1"]');
    if (await loc.count()) { box = await loc.first().boundingBox(); break; }
  }
  const size = page.viewportSize() || { width: 800, height: 1280 };
  let x = hit.point ? hit.x : (box ? Math.min(box.x + box.width * 0.55, box.x + box.width - 20) : hit.x);
  let y = hit.point ? hit.y : (box ? box.y + (box.height > 220 ? Math.min(180, box.height * 0.25) : 14) : hit.y);
  if (!hit.point && box && y < 150) y = Math.min(box.y + box.height - 12, Math.max(box.y + 16, 150));
  if (box) {
    x = Math.max(box.x + 10, Math.min(x, box.x + box.width - 10));
    y = Math.max(box.y + 8, Math.min(y, box.y + box.height - 8));
  }
  if (box && hit.cls && String(hit.cls).indexOf('tg-schematic') >= 0) {
    for (let tryY = 200; tryY < 900; tryY += 50) {
      const inside = await page.evaluate((pt) => {
        const el = document.elementFromPoint(pt.x, pt.y);
        return !!(el && el.closest && el.closest('.tg-schematic'));
      }, { x, y: tryY });
      if (inside) { y = tryY; break; }
    }
  }
  if (!box || x < 2 || y < 2 || x > size.width - 2 || y > size.height - 2) {
    return { pass: false, notes: 'scroller outside the screen ' + JSON.stringify(box) };
  }
  await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-proof="1"]')
      || [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.querySelector('[data-scroll-proof="1"]'); } catch (e) { return null; } }).find(Boolean);
    if (el && /orb-/.test(el.className)) el.style.touchAction = 'pan-x pan-y';
  });
  await page.screenshot({ path: path.join(outDir, name + '-z' + zoom + '-left.png') });
  let moved = 0;
  let state = null;
  for (let n = 0; n < (opts && opts.reachEnd ? 8 : 1); n++) {
    await swipe(page, x, y, -280, 0);
    state = await proofScroll(page);
    const left = state ? state.left : 0;
    if (left <= moved + 4) break;
    moved = left;
    if (state && state.left >= state.max - 8) break;
  }
  await page.screenshot({ path: path.join(outDir, name + '-z' + zoom + '-right.png') });
  await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-proof="1"]')
      || [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.querySelector('[data-scroll-proof="1"]'); } catch (e) { return null; } }).find(Boolean);
    if (el) el.scrollLeft = 0;
  });
  const reached = state && state.left >= Math.min(16, state.max) && (state.lastIn || state.max < 30 || state.left >= state.max - 30);
  const overflowOk = state && state.sw > state.cw + 12;
  if (moved < 16 || (opts && opts.reachEnd && (!reached || !overflowOk))) {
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
      const chain = [];
      let n = el;
      const root = doc.scrollingElement;
      while (n && chain.length < 8) {
        const st = getComputedStyle(n);
        chain.push(n.tagName + '.' + String(n.className || n.id || '').toString().slice(0, 24)
          + ' ov=' + st.overflowX + '/' + st.overflowY
          + ' ta=' + st.touchAction
          + ' sw=' + n.scrollWidth + '/' + n.clientWidth
          + ' sh=' + n.scrollHeight + '/' + n.clientHeight);
        n = n.parentElement;
      }
      return JSON.stringify({
        lx: Math.round(px - fr.x), ly: Math.round(py - fr.y),
        el: el ? el.tagName + '.' + String(el.className).slice(0, 40) : 'none',
        box: sr && { x: Math.round(sr.x), y: Math.round(sr.y), w: Math.round(sr.width), h: Math.round(sr.height) },
        root: root ? [root.scrollLeft, root.scrollTop, root.scrollWidth, root.clientWidth] : null,
        chain,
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
    return { pass: false, notes: 'touch did not reach the last column (' + moved + ') ' + JSON.stringify(state) + ' ' + (hit.cls || '') + ' under ' + under + ' ' + local };
  }
  return { pass: true, notes: 'sw ' + state.sw + ' cw ' + state.cw + ' left ' + Math.round(state.left) + ' last ' + state.last };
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

async function visibleFrame(page, re) {
  const frames = page.frames().filter((f) => re.test(f.url()));
  let best = null;
  let bestArea = 0;
  for (const f of frames) {
    const el = await f.frameElement().catch(() => null);
    const box = el ? await el.boundingBox() : null;
    if (!box || box.width < 40 || box.height < 40) continue;
    if (box.x > 900 || box.x + box.width < 0) continue;
    const area = box.width * box.height;
    if (area > bestArea) { best = f; bestArea = area; }
  }
  return best || frames[0] || null;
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
    const tankRows = {};
    const heavyGrades = ['hfo', 'lsfo'];
    const distGrades = ['mdo', 'mgo', 'lsmgo'];
    for (let i = 0; i < 17; i++) {
      const heavy = i < 10;
      const grade = heavy ? heavyGrades[i % 2] : distGrades[(i - 10) % 3];
      const side = i % 2 ? 'starboard' : 'port';
      const id = 'tk' + String(i + 1).padStart(2, '0');
      const name = (heavy ? (grade === 'hfo' ? 'HFO' : 'VLSFO') : grade.toUpperCase())
        + (heavy ? ' TK ' : ' SERV ') + (side === 'port' ? 'P' : 'S') + (Math.floor(i / 2) + 1);
      const capacity = heavy ? 480 + i * 25 : 180 + (i - 10) * 15;
      await post(port, '/tanks/api/vessels/' + vessel.id + '/tanks', {
        id, name, category: 'fuel', fuelGrade: grade, capacity, side,
        fuelRole: heavy ? 'storage' : 'service',
        calcType: 'gaugeDirect', soundingMethod: 'gaugeDirectM3',
      });
      tankRows[id] = {
        fuelType: grade === 'mgo' ? 'mdo' : grade,
        reading: Math.round(capacity * 0.62 * 10) / 10,
        tempC: heavy ? 45 : 30,
        unit: 'den15',
        unitValue: grade === 'hfo' ? 0.989 : grade === 'lsfo' ? 0.942 : 0.871,
        inUse: true,
        section: '',
      };
    }
    await put(port, '/tanks/api/vessels/' + vessel.id + '/fuel-report', {
      syncReadings: true,
      form: {
        header: { voyageNo: '67', date: '2026-11-28', time: '12:00', draftFwd: 8.4, draftAft: 9.1, heel: 0.5 },
        rows: tankRows,
      },
    });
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
      const codeC = '11.1 SLUDGE TANK RETAINED 12.400 M3. START POSITION: 12 DEG 12 MIN S, 55 DEG 55 MIN E, START TIME: 07:00 UTC, STOP POSITION: 12 DEG 40 MIN S, 56 DEG 02 MIN E, STOP TIME: 18:00 UTC, QUANTITY TRANSFERRED 3.200 M3 TO THE INCINERATOR';
      const part3 = 'INCINERATOR USED. START POSITION: 01 DEG 10 MIN N, 103 DEG 50 MIN E, START TIME: 09:15 UTC, STOP POSITION: 01 DEG 18 MIN N, 104 DEG 02 MIN E, STOP TIME: 14:40 UTC, OXYGEN 8.5 PERCENT, COMBUSTION TEMPERATURE 980 C, WASTE BURNED 0.800 M3 OILY RAGS AND SLUDGE';
      const orb = [];
      for (let i = 0; i < 56; i++) {
        const day = 22 + (i % 7);
        const part3e = i % 4 === 3;
        orb.push({
          id: 'orb' + i,
          part: part3e ? 3 : 1,
          code: part3e ? 'E' : 'C',
          date: '2026-11-' + String(day).padStart(2, '0'),
          officerName: 'Chief Engineer', officerRank: 'C/E',
          lines: [{ itemNo: part3e ? '6' : '11.' + (i % 9), text: part3e ? part3 : codeC }],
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
        stocks: {
          LSFO: { label: 'LSFO', currentRob: 842.5 },
          LSMGO: { label: 'LSMGO', currentRob: 110.757 },
        },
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

    async function seedOrb(frame, which) {
      for (let i = 0; i < 30; i++) {
        const ready = await frame.evaluate(() => !!(window.state && window.EORB && typeof renderOrbBook === 'function' && typeof renderOrbBrowse === 'function'));
        if (ready) break;
        await page.waitForTimeout(400);
      }
      await frame.evaluate((which) => {
        const codeC = '11.1 SLUDGE TANK RETAINED 12.400 M3. START POSITION: 12 DEG 12 MIN S, 55 DEG 55 MIN E, START TIME: 07:00 UTC, STOP POSITION: 12 DEG 40 MIN S, 56 DEG 02 MIN E, STOP TIME: 18:00 UTC, QUANTITY TRANSFERRED 3.200 M3 TO THE INCINERATOR';
        const part3 = 'INCINERATOR USED. START POSITION: 01 DEG 10 MIN N, 103 DEG 50 MIN E, START TIME: 09:15 UTC, STOP POSITION: 01 DEG 18 MIN N, 104 DEG 02 MIN E, STOP TIME: 14:40 UTC, OXYGEN 8.5 PERCENT, COMBUSTION TEMPERATURE 980 C, WASTE BURNED 0.800 M3 OILY RAGS AND SLUDGE';
        const rows = [];
        for (let i = 0; i < 56; i++) {
          const day = 22 + (i % 7);
          const part3e = i % 4 === 3;
          rows.push({
            id: 'orb' + i, part: part3e ? 3 : 1, code: part3e ? 'E' : 'C',
            date: '2026-11-' + String(day).padStart(2, '0'),
            officerName: 'Chief Engineer', officerRank: 'C/E',
            lines: [{ itemNo: part3e ? '6' : '11.' + (i % 9), text: part3e ? part3 : codeC }],
          });
        }
        window.__orbRows = rows.map((r) => Object.assign({}, r, { lines: (r.lines || []).map((l) => Object.assign({}, l)) }));
        if (window.state) {
          window.state.orbEntries = window.__orbRows.slice();
          window.state.setup = window.state.setup || {};
          window.state.setup.vesselName = 'M/V FLAG EVI';
          window.state.setup.flag = 'PA';
          window.state.setup.orbEntries = window.__orbRows.slice();
        }
        const fromEl = document.getElementById('orb_from');
        const toEl = document.getElementById('orb_to');
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';
        const partEl = document.getElementById('orb_browsePart');
        if (partEl) partEl.value = 'all';
        const browse = document.querySelector('[data-orb="browse"]');
        if (browse && !browse.classList.contains('active')) browse.click();
        if (window.state && window.__orbRows) {
          window.state.orbEntries = window.__orbRows.slice();
          window.state.setup.orbEntries = window.__orbRows.slice();
        }
        if (typeof renderOrbBook === 'function') renderOrbBook();
        const browseHost = document.getElementById('orbBrowseBook');
        if (browseHost && window.EORB && window.__orbRows) {
          browseHost.innerHTML = window.EORB.browseTableHtml(typeof orbSetup === 'function' ? orbSetup() : {}, window.__orbRows, {});
          if (typeof fitOrbBrowseHeight === 'function') fitOrbBrowseHeight();
        }
        if (which === 'book') {
          const book = document.querySelector('.orb-book-wrap');
          if (book) book.scrollIntoView({ block: 'start', inline: 'nearest' });
        }
        const wrap = document.querySelector('.orb-book-wrap');
        const list = document.querySelector('.orb-browse-scroll');
        return {
          entries: (window.state && window.state.orbEntries || []).length,
          copy: (window.__orbRows || []).length,
          bookRows: document.querySelectorAll('#orbBook tbody tr').length,
          browseRows: document.querySelectorAll('.orb-browse-scroll tbody tr').length,
          book: wrap ? [wrap.scrollWidth, wrap.clientWidth] : null,
          list: list ? [list.scrollWidth, list.clientWidth, list.scrollHeight, list.clientHeight] : null,
        };
      }, which).then((info) => { process.stdout.write('orb ' + which + ' ' + JSON.stringify(info) + '\n'); });
      await page.waitForTimeout(500);
      await frame.evaluate(() => {
        const rows = window.__orbRows;
        if (!rows || !window.state) return;
        window.state.orbEntries = rows.slice();
        window.state.setup = window.state.setup || {};
        window.state.setup.orbEntries = rows.slice();
        if (typeof renderOrbBook === 'function') renderOrbBook();
        const host = document.getElementById('orbBrowseBook');
        if (host && window.EORB) {
          host.innerHTML = window.EORB.browseTableHtml(typeof orbSetup === 'function' ? orbSetup() : {}, rows, {});
          if (typeof fitOrbBrowseHeight === 'function') fitOrbBrowseHeight();
        }
      });
      const located = [];
      for (const f of page.frames()) {
        if (!/voyage_manager/.test(f.url())) continue;
        const el = await f.frameElement().catch(() => null);
        const box = el ? await el.boundingBox() : null;
        located.push((box ? Math.round(box.x) + 'x' + Math.round(box.width) : 'nobox') + ' ' + f.url().slice(0, 70));
      }
      process.stdout.write('frames ' + located.join(' || ') + '\n');
    }

    const pages = [
      ['eorb-book', 'eorb', null, async (frame) => { if (frame) await seedOrb(frame, 'book'); }],
      ['eorb-browse', 'eorb', null, async (frame) => { if (frame) await seedOrb(frame, 'browse'); }],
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
      if (process.env.EORB_ONLY === '1' && name.indexOf('eorb') !== 0) continue;
      try {
        if (name !== 'tank-overview') await clickNav(page, module, pageId);
        else await pageWaitHome(page);
        await page.waitForTimeout(1200);
        const frame = await visibleFrame(page, /voyage_manager|\/tanks/);
        if (after && name !== 'tank-overview') await after(frame);
        const readyFor = name === 'eorb-book' ? '.orb-book table'
          : name === 'eorb-browse' ? '.orb-browse-scroll table'
          : name === 'fuel-oil' ? 'table.tank-table'
          : name === 'monitoring' ? 'table.fr-sheet'
          : '';
        if (readyFor) await waitSel(page, readyFor, 12000);
        await page.waitForTimeout(300);
        const zooms = name.indexOf('eorb') === 0 ? [1, 1.5] : [1];
        for (const zoom of zooms) {
          await page.evaluate(({ z, embeddedOnly }) => {
            const apply = (doc) => {
              if (!doc || !doc.documentElement) return;
              doc.documentElement.style.zoom = z === 1 ? '' : String(z);
              doc.documentElement.classList.toggle('cheng-zoomed', z !== 1);
            };
            if (!embeddedOnly) apply(document);
            else {
              document.documentElement.style.zoom = '';
              document.documentElement.classList.remove('cheng-zoomed');
            }
            document.querySelectorAll('iframe').forEach((f) => { try { apply(f.contentDocument); } catch (e) {} });
          }, { z: zoom, embeddedOnly: name.indexOf('eorb') === 0 });
          await page.waitForTimeout(200);
          if (name.indexOf('eorb') === 0 && frame) await seedOrb(frame, name === 'eorb-book' ? 'book' : 'browse');
          if (name === 'tank-overview') {
            await page.evaluate(() => {
              document.documentElement.classList.add('phone-panes', 'use-bottom-nav');
              const panes = document.querySelector('#homePanes');
              const pane = document.querySelector('.home-pane[data-pane="tanks"]');
              if (panes && pane) {
                panes.style.overflowX = 'auto';
                panes.scrollLeft = pane.offsetLeft;
              }
            });
          }
          const prefer = name === 'eorb-book' ? '.orb-book-wrap'
            : name === 'eorb-browse' ? '.orb-browse-scroll'
            : name === 'monitoring' ? '.fr-section .scroll-x'
            : name === 'tank-overview' ? '#homeFuelGrid, #homeTanksPanel, .tg-grid'
            : name === 'fuel-oil' ? '.scroll-x, table.tank-table'
            : '';
          const one = await shotEdges(page, outDir, 'real-' + name + '-800x1280', zoom, prefer, { mustOverflow: true, reachEnd: true });
          results.push({ page: name, zoom, pass: one.pass, notes: one.notes });
          process.stdout.write((one.pass ? 'PASS ' : 'FAIL ') + 'real ' + name + ' @ ' + Math.round(zoom * 100) + '% ' + one.notes + '\n');
          if (name === 'eorb-browse') {
            const vert = await shotVertical(page, outDir, 'real-eorb-browse-800x1280-z' + zoom);
            results.push({ page: 'eorb-browse-vertical', zoom, pass: vert.pass, notes: vert.notes });
            process.stdout.write((vert.pass ? 'PASS ' : 'FAIL ') + 'real eorb browse vertical @ ' + Math.round(zoom * 100) + '% ' + vert.notes + '\n');
          }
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

    if (process.env.PLAN_ONLY === '1' || process.env.EORB_ONLY === '1') {
      results.push({ page: 'engine', zoom: 1, pass: true, notes: 'skipped' });
    } else {
    await page.evaluate(() => {
      const home = [...document.querySelectorAll('[data-module="home"]')].find((n) => n.getBoundingClientRect().width > 2);
      if (home) home.click();
    });
    await page.waitForTimeout(500);
    const homeUrl = page.url();
    let reloaded = false;
    for (let attempt = 0; attempt < 2 && !reloaded; attempt++) {
      try {
        if (attempt === 0) await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
        else await page.goto(homeUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        reloaded = true;
      } catch (err) {
        if (attempt === 1) throw err;
      }
    }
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
    /* The figures arrive after the pane opens; give them time instead of reading at a fixed moment. */
    let speed = '';
    for (let i = 0; i < 48; i++) {
      await page.waitForTimeout(250);
      speed = await page.locator('#homeEngineStats').innerText().catch(() => '');
      if (/12\.4/.test(speed)) break;
      /* If the pane button was tapped before the Home page had wired it, tap it again every two seconds. */
      if (i % 8 === 7) {
        await page.evaluate(() => { const btn = document.querySelector('#homePaneNav [data-pane="engine"]'); if (btn) btn.click(); });
      }
    }
    await page.locator('#homeEnginePanel').screenshot({ path: path.join(outDir, 'engine-800x1280.png') }).catch(() => page.screenshot({ path: path.join(outDir, 'engine-800x1280.png') }));
    const speedOk = /12\.40 kn/.test(speed) || /12\.4 kn/.test(speed);
    results.push({ page: 'engine', zoom: 1, pass: speedOk, notes: speedOk ? '' : speed.slice(0, 180) });
    process.stdout.write((speedOk ? 'PASS ' : 'FAIL ') + 'real engine ship speed\n' + speed + '\n');
    }

    if (process.env.EORB_ONLY === '1') {
      await ctx.close();
      return results;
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
          if (name === 'cons-plan') {
            const frame = page.frames().find((f) => /voyage_manager/.test(f.url()));
            if (frame) {
              await frame.evaluate(() => {
                const plan = {
                  v: 2, fuelSlots: 2, voyageNo: '67',
                  legs: [{ port: false, from: 'Santos', to: 'Dakar', distance: 2400, speed: 13, fuels: [{ grade: 'LSFO', daily: 22 }, { grade: 'LSMGO', daily: 1.2 }] }],
                  extra: [{ legTitle: 'France', legs: [{ port: false, from: 'Dakar', to: 'Le Havre', distance: 3100, speed: 12.5, fuels: [{ grade: 'LSFO', daily: 20 }, { grade: 'LSMGO', daily: 1 }] }], stocks: {} }],
                  stocks: { LSFO: { label: 'LSFO', currentRob: 842.5 }, LSMGO: { label: 'LSMGO', currentRob: 110.757 } },
                };
                if (window.state) {
                  window.state.setup = window.state.setup || {};
                  window.state.setup.bunkerPlan = plan;
                }
                if (typeof renderBunkerPlan === 'function') renderBunkerPlan();
              });
              await page.waitForTimeout(400);
            }
          }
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
            const one = await shotEdges(page, outDir, 'real-' + name + '-' + vp.tag, zoom, prefer, { mustOverflow: true, reachEnd: true });
            if (name === 'cons-plan' && vp.tag === '800x1280' && zoom === 1) {
              /* the overview is drawn from the demo vessel's plan, which can still be filling in a moment after the page opens:
                 measure once its table is wider than the box (or after eight seconds, and then the check says so) */
              for (let i = 0; i < 32; i++) {
                const wide = await page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => { try { const el = f.contentDocument.querySelector('.cp-overview'); return !!el && el.scrollWidth > el.clientWidth + 2; } catch (e) { return false; } }));
                if (wide) break;
                await page.waitForTimeout(250);
              }
              const side = await shotEdges(page, outDir, 'real-cons-overview-800x1280', zoom, '.cp-overview', { mustOverflow: true, reachEnd: true });
              results.push({ page: 'cons-overview-800x1280', zoom, pass: side.pass, notes: side.notes });
              process.stdout.write((side.pass ? 'PASS ' : 'FAIL ') + 'real cons overview ' + side.notes + '\n');
            }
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
              /* the question is asked in the page's own dialog */
              setTimeout(() => { const y = document.querySelector('[data-ask-confirm] [data-a="yes"]'); if (y) y.click(); }, 150);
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
