#!/usr/bin/env node
'use strict';
/* Layout gate: measures the shell, not the page text. For tablet portrait and
   landscape, phone landscape and a 1366x768 window it opens the shell home and
   an embedded Tank and Voyage page and checks that
   (1) the embedded frame ends inside the screen (and above the bottom bar),
   (2) the header, status strip and bottom bar do not overlap,
   (3) the page does not scroll sideways,
   (4) the draft label does not take taps from the page under it,
   (5) the zoom control sits in the header, not over the page,
   (6) the Home swipe panes scroll up and down (the panel rule once forced overflow:hidden),
   (7) no sideways scroller keeps an up/down swipe from reaching the page (overscroll-behavior contain on both axes),
   (8) the e-ORB book and browse tables fit their box on a tablet like v1 (no forced 1400-1600 px),
   (9) the grouped menu: nine groups, one open at a time (sidebar on Windows, More sheet on touch layouts).
   Skips when Chrome or playwright-core is missing, like the feature gate. */
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => {
  try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; }
});
let pw = null;
try { pw = require('playwright-core'); } catch (e) { /* skipped below */ }
if (!chrome || !pw) {
  console.log('layout gate: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')');
  process.exit(0);
}

const ENT = JSON.stringify({
  sku: 'cheng-aio', email: 'gate@test.local', master: true, addons: ['master'],
  graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z',
});
const UA = 'Mozilla/5.0 (Linux; Android 13; SM-X900) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const VIEWS = [
  { id: 'win1366', w: 1366, h: 768, touch: false },
  { id: 'tablet-landscape', w: 1024, h: 768, touch: true },
  { id: 'tablet-portrait', w: 768, h: 1024, touch: true },
  { id: 'phone-landscape', w: 844, h: 390, touch: true },
  { id: 'phone-portrait', w: 390, h: 844, touch: true },
];
const PAGES = [
  { id: 'home', module: 'home' },
  { id: 'tanks', module: 'tanks' },
  { id: 'voyage', module: 'voyage' },
  { id: 'eorb', module: 'eorb' },
];
/* Runs inside every document of the page (the shell and the embedded module). */
function measureTables() {
  const trapped = [];
  for (const e of document.querySelectorAll('*')) {
    const cs = getComputedStyle(e);
    if (!/(auto|scroll)/.test(cs.overflowX)) continue;
    if (e.scrollWidth <= e.clientWidth + 2) continue;
    const vertical = /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4;
    if (!vertical && cs.overscrollBehaviorY === 'contain') trapped.push(String(e.className).split(' ')[0] || e.tagName);
  }
  const wide = [];
  for (const sel of ['.orb-browse table', '#orbBook table', '.orb-book table']) {
    for (const t of document.querySelectorAll(sel)) {
      const box = t.closest('.orb-browse-scroll, .orb-book-wrap') || t.parentElement;
      if (box && box.clientWidth > 100 && t.getBoundingClientRect().width > box.clientWidth + 2) wide.push(sel + ' ' + Math.round(t.getBoundingClientRect().width) + '>' + box.clientWidth);
    }
  }
  return { trapped, wide };
}
const PORT = Number(process.env.LAYOUT_GATE_PORT || 8124);
const root = path.join(__dirname, '..');
const dataDir = path.join(require('os').tmpdir(), 'cheng-layout-gate-' + process.pid);
const fails = [];
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL'), name, detail || '');
  if (!ok) fails.push(name + (detail ? ': ' + detail : ''));
}
function waitListen() {
  return new Promise((resolve, reject) => {
    const tick = (n) => {
      http.get('http://127.0.0.1:' + PORT + '/', (res) => { res.resume(); resolve(); })
        .on('error', () => (n <= 0 ? reject(new Error('suite did not listen')) : setTimeout(() => tick(n - 1), 200)));
    };
    tick(50);
  });
}

function measure() {
  const box = (s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    if (cs.display === 'none' || r.height < 2) return null;
    return { t: r.top, b: r.bottom, l: r.left, r: r.right };
  };
  const top = box('.app > .topbar');
  const strip = box('.app > .watch-strip, .app > #watchStrip');
  let nav = box('.app > .bottom-nav');
  const atBottom = nav && nav.t > innerHeight / 2;
  const limit = atBottom ? nav.t : innerHeight;
  const frames = [...document.querySelectorAll('iframe')].filter((x) => {
    const r = x.getBoundingClientRect();
    if (r.width < 100 || r.height < 50) return false;
    if (x.classList.contains('home-embed-frame')) return false;   /* Home's tabs hold tall pages that scroll with the tab */
    for (let e = x; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || e.hidden) return false;
    }
    return true;
  });
  const fr = frames.length ? frames[frames.length - 1].getBoundingClientRect() : null;
  const parts = [['topbar', top], ['strip', strip], ['nav', nav && !atBottom ? nav : null]].filter((x) => x[1]);
  const overlaps = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i][1]; const b = parts[j][1];
      const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      if (oy > 2 && ox > 2) overlaps.push(parts[i][0] + '/' + parts[j][0] + ' ' + Math.round(oy) + 'px');
    }
  }
  const draft = document.getElementById('ceDraftLine');
  const z = document.querySelector('#ceUiZoom, .cz-inline, .cz-btn');
  const zr = z ? z.getBoundingClientRect() : null;
  const tb = top;
  return {
    clipped: fr ? Math.max(0, Math.round(fr.bottom - limit)) : 0,
    hasFrame: !!fr,
    gap: fr ? Math.round(limit - fr.bottom) : null,
    overlaps,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    panesScroll: [...document.querySelectorAll('.home-pane')].every((e) => getComputedStyle(e).overflowY !== 'hidden' || document.documentElement.classList.contains('phone-panes') === false),
    draftPassThrough: draft ? getComputedStyle(draft).pointerEvents === 'none' : true,
    zoomInHeader: zr && tb ? zr.top >= tb.t - 1 && zr.bottom <= tb.b + 1 : true,
  };
}

(async () => {
  fs.mkdirSync(dataDir, { recursive: true });
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: dataDir, TMS_DATA_DIR: dataDir }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (b) => { log += b; });
  server.stderr.on('data', (b) => { log += b; });
  let browser;
  try {
    await waitListen();
    browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const v of VIEWS) {
      const ctx = await browser.newContext({
        viewport: { width: v.w, height: v.h }, hasTouch: v.touch, isMobile: v.touch, userAgent: v.touch ? UA : undefined,
      });
      await ctx.addInitScript((raw) => {
        try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ }
        window.print = function () {}; window.confirm = function () { return false; };
        window.prompt = function () { return null; }; window.alert = function () {};
      }, ENT);
      for (const pg of PAGES) {
        const page = await ctx.newPage();
        await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForSelector('[data-module]', { state: 'attached', timeout: 15000 });
        await page.waitForTimeout(1500);
        if (pg.module !== 'home') {
          await page.evaluate((m) => {
            const els = [...document.querySelectorAll('.nav-item,.bottom-item,[data-module]')].filter((n) => (n.dataset.module || '') === m);
            const el = els.find((n) => n.classList.contains('nav-item')) || els[0];
            if (el) el.click();
          }, pg.module);
          await page.waitForTimeout(3000);
        }
        /* The embedded frame can still be resizing a moment after the page opens (the tablet-portrait "dead band" flake). A real
           fault stays put, so measure again for up to ~2.4 s and judge the first clean reading, or the last one. */
        let m = await page.evaluate(measure);
        for (let i = 0; i < 6 && !(m.clipped <= 2 && (m.gap == null || m.gap <= 6) && m.overlaps.length === 0 && m.sideways <= 1); i++) {
          await page.waitForTimeout(400);
          m = await page.evaluate(measure);
        }
        const tag = v.id + ' ' + pg.id;
        if (pg.module !== 'home') check(tag + ' embedded page is shown', m.hasFrame);
        check(tag + ' frame ends inside the screen', m.clipped <= 2, m.clipped + 'px cut off');
        if (pg.module !== 'home' && m.hasFrame) check(tag + ' no dead band under the page', m.gap == null || m.gap <= 6, m.gap + 'px gap above the bottom bar');
        check(tag + ' header parts do not overlap', m.overlaps.length === 0, m.overlaps.join(', '));
        check(tag + ' no sideways scroll', m.sideways <= 1, m.sideways + 'px');
        if (v.touch) {
          const under = await page.evaluate(() => {
            const nav = document.querySelector('.bottom-nav'); const main = document.querySelector('.main');
            if (!nav || !main || nav.getBoundingClientRect().height < 20 || getComputedStyle(nav).position !== 'fixed') return null;
            const nt = nav.getBoundingClientRect().top; if (nt < innerHeight / 2) return null;
            return Math.round(main.getBoundingClientRect().bottom - nt);
          });
          if (under != null && pg.module === 'home') check(tag + ' page does not run under the bottom bar', under <= 2, under + 'px under the bar');
        }
        if (pg.module === 'home' && v.touch) {
          /* Zoomed out, the page is scaled: the shell has to stay as tall as the screen, or wallpaper shows under it. */
          const z = await page.evaluate(() => {
            document.documentElement.style.zoom = '0.9'; document.documentElement.classList.add('cheng-zoomed');
            return new Promise((res) => setTimeout(() => {
              const nav = document.querySelector('.bottom-nav'); const pane = document.querySelector('.main');
              const out = nav && pane && nav.getBoundingClientRect().height > 0
                ? Math.round(nav.getBoundingClientRect().top - pane.getBoundingClientRect().bottom) : null;
              document.documentElement.style.zoom = ''; document.documentElement.classList.remove('cheng-zoomed');
              res(out);
            }, 700));
          });
          if (z != null) check(tag + ' reaches the bottom bar when zoomed out', z <= 4, z + 'px of wallpaper above the bar');
        }
        check(tag + ' home panes can scroll', m.panesScroll);
        const traps = [];
        const wides = [];
        for (const f of page.frames()) {
          try { const t = await f.evaluate(measureTables); traps.push(...t.trapped); wides.push(...t.wide); } catch (e) { /* a frame that is gone */ }
        }
        check(tag + ' no scroller traps an up/down swipe', traps.length === 0, traps.join(', '));
        if (pg.module === 'eorb') check(tag + ' e-ORB tables fit their box', wides.length === 0, wides.join(', '));
        check(tag + ' draft label lets taps through', m.draftPassThrough);
        check(tag + ' zoom control is in the header', m.zoomInHeader);
        await page.close();
      }
      {
        const page = await ctx.newPage();
        await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForSelector('[data-module]', { state: 'attached', timeout: 15000 });
        await page.waitForTimeout(2500);
        const tag = v.id + ' menu';
        if (v.touch) {
          await page.evaluate(() => { const b = document.querySelector('.bottom-item[data-touch="more"]'); if (b) b.click(); });
          await page.waitForTimeout(600);
          const r = await page.evaluate(() => {
            /* The landscape tablet's More widens the side rail into the sidebar (grouped too); the others open the sheet. */
            const rail = document.documentElement.classList.contains('tablet-rail');
            const sel = rail ? '#sidebar .nav-group-head' : '.bn-more-group-head';
            const heads = [...document.querySelectorAll(sel)].filter((h) => h.offsetParent !== null);
            if (heads.length >= 2) { heads[0].click(); heads[1].click(); }
            return { heads: heads.length, open: document.querySelectorAll(rail ? '#sidebar .nav-group.open' : '.bn-more-group.open').length,
              items: document.querySelectorAll(rail ? '#sidebar .nav-item:not(.nav-pin)' : '.bn-more-item').length };
          });
          check(tag + ' More sheet has the groups', r.heads >= 6, String(r.heads));
          check(tag + ' More sheet keeps all 44 pages', r.items === 44, String(r.items));
          check(tag + ' More sheet opens one group at a time', r.open === 1, String(r.open));
        } else {
          const r = await page.evaluate(() => {
            const heads = [...document.querySelectorAll('#sidebar .nav-group-head')].filter((h) => h.offsetParent !== null);
            if (heads.length >= 2) { heads[0].click(); heads[1].click(); }
            return { heads: heads.length, open: document.querySelectorAll('#sidebar .nav-group.open').length,
              items: document.querySelectorAll('#sidebar .nav-item:not(.nav-pin)').length,
              pins: document.querySelectorAll('#sidebar .nav-pin').length };
          });
          check(tag + ' sidebar has the groups', r.heads >= 6, String(r.heads));
          check(tag + ' sidebar keeps all 44 pages', r.items === 44, String(r.items));
          check(tag + ' sidebar opens one group at a time', r.open === 1, String(r.open));
          check(tag + ' Daily strip has its four pages', r.pins === 4, String(r.pins));
        }
        await page.close();
      }
      if (v.id === 'phone-portrait') {
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 160)));
        await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForSelector('[data-module]', { state: 'attached', timeout: 15000 });
        await page.waitForTimeout(1200);
        const headerHits = await page.evaluate(() => {
          const sels = ['.brand', '.health-dot', '#headerVersion', '#headerRegistered', '#cheng-zoom'];
          const boxes = sels.map((s) => {
            const e = document.querySelector(s);
            if (!e) return null;
            const cs = getComputedStyle(e);
            const r = e.getBoundingClientRect();
            if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 2 || r.height < 2) return null;
            return { s, t: r.top, b: r.bottom, l: r.left, r: r.right };
          }).filter(Boolean);
          const bad = [];
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i]; const b = boxes[j];
              const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
              const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
              if (oy > 2 && ox > 2) bad.push(a.s + '/' + b.s);
            }
          }
          return bad;
        });
        check('phone-portrait header parts do not overlap', headerHits.length === 0, headerHits.join(', '));
        const headerRow = await page.evaluate(() => {
          const bar = document.querySelector('.topbar');
          const brand = document.querySelector('.brand');
          const dot = document.querySelector('.health-dot');
          if (!bar || !brand || !dot) return { ok: false };
          const br = bar.getBoundingClientRect();
          const a = brand.getBoundingClientRect();
          const b = dot.getBoundingClientRect();
          const same = Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 20;
          return {
            ok: same && br.height < 96 && !document.querySelector('.topbar #activeVessel') && !document.querySelector('.topbar #btnLoadVesselData'),
            h: Math.round(br.height),
            same,
          };
        });
        check('phone header is one row without the vessel list', headerRow.ok, JSON.stringify(headerRow));
        await page.evaluate(() => {
          const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'vessel' && !n.dataset.page);
          if (el) el.click();
        });
        await page.waitForSelector('#btnLoadVesselData', { timeout: 15000 }).catch(() => {});
        const loadPlace = await page.evaluate(() => {
          const btn = document.getElementById('btnLoadVesselData');
          if (!btn) return { found: false };
          const r = btn.getBoundingClientRect();
          const cs = getComputedStyle(btn);
          return {
            found: true,
            inHeader: !!btn.closest('.topbar'),
            onSetup: !!btn.closest('.vessel-setup-page'),
            visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 2 && r.height > 2,
          };
        });
        check('phone Vessel Setup shows Load vessel data', loadPlace.found && loadPlace.onSetup && loadPlace.visible && !loadPlace.inHeader, JSON.stringify(loadPlace));
        const listPlace = await page.evaluate(() => {
          const sel = document.getElementById('activeVessel');
          if (!sel) return { found: false };
          const r = sel.getBoundingClientRect();
          const cs = getComputedStyle(sel);
          const btn = document.getElementById('btnLoadVesselData');
          const br = btn ? btn.getBoundingClientRect() : null;
          return {
            found: true,
            inHeader: !!sel.closest('.topbar'),
            onBar: !!sel.closest('.vessel-load-bar'),
            visible: cs.display !== 'none' && r.width > 2 && r.height > 2,
            besideOrAbove: !!(br && (sel.getBoundingClientRect().bottom <= br.top + 8 || Math.abs(r.top - br.top) < 24)),
          };
        });
        check('phone Vessel Setup shows the vessel list with Load vessel data', listPlace.found && listPlace.onBar && listPlace.visible && !listPlace.inHeader && listPlace.besideOrAbove, JSON.stringify(listPlace));
        async function voyageFrame() {
          for (const f of page.frames()) {
            if (!/voyage_manager/.test(f.url())) continue;
            const el = await f.frameElement().catch(() => null);
            const box = el && await el.boundingBox();
            if (box && box.width > 80 && box.height > 80 && box.x >= -2 && box.x < v.w) return f;
          }
          return null;
        }
        async function noonBar(frame) {
          return frame.evaluate(() => {
            const bar = document.querySelector('.noon-step-bar');
            if (!bar) return { present: false, visible: false };
            const cs = getComputedStyle(bar);
            const r = bar.getBoundingClientRect();
            const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 2 && r.height > 2;
            const entry = document.getElementById('entrySteps');
            const er = entry ? entry.getBoundingClientRect() : null;
            const entryVisible = !!(entry && er && er.height > 2 && getComputedStyle(entry).display !== 'none');
            return { present: true, visible, entryVisible, text: (bar.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80) };
          });
        }
        await page.evaluate(() => {
          const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'voyage' && n.dataset.page === 'entry');
          if (el) el.click();
        });
        await page.waitForTimeout(2000);
        let frame = await voyageFrame();
        if (!frame) check('phone-portrait log entry frame', false, 'no voyage frame');
        else {
          await frame.waitForSelector('#entrySteps', { timeout: 15000 }).catch(() => {});
          const info = await noonBar(frame);
          check('phone-portrait log entry keeps the noon step bar hidden', info.present && !info.visible, info.text || 'missing');
          check('phone-portrait log entry shows its own step bar', info.entryVisible);
        }
        await page.evaluate(() => {
          const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'eca');
          if (el) el.click();
        });
        await page.waitForTimeout(2000);
        frame = await voyageFrame();
        if (!frame) check('phone-portrait eca frame', false, 'no voyage frame');
        else {
          const info = await noonBar(frame);
          check('phone-portrait ECA does not show the noon step bar', !info.visible, info.text || '');
        }
        check('phone-portrait step check stays quiet', errors.length === 0, errors.join('; '));
        await page.close();
      }
      await ctx.close();
    }
  } catch (e) {
    console.error(log.slice(-500));
    fails.push(String(e && e.stack || e));
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (fails.length) {
    console.log('\nlayout gate: ' + fails.length + ' failure(s)');
    process.exit(1);
  }
  console.log('\nlayout gate: all checks passed');
})();
