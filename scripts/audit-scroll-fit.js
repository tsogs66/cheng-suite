#!/usr/bin/env node
'use strict';
/* Scroll and fit audit. Opens every menu destination at phone, tablet and desktop sizes (touch and mouse), and for each page:
   - REACH: if the page is taller than the screen, a real wheel / swipe moves it, and the very bottom of the content can be
     brought above the bottom bar;
   - FIT: nothing sticks out sideways (outside a scroll box made for that), and nothing important is cut off at the right.
   Prints one line per problem and exits 1 when there is any. Run: node scripts/audit-scroll-fit.js [--quiet] [--only=vessel,about]
   Skips without Chrome or playwright-core. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('scroll/fit audit: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.AUDIT_PORT || 8195), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-audit-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
const args = process.argv.slice(2); const QUIET = args.includes('--quiet');
const VIEWF = (args.find((a) => a.startsWith('--views=')) || '').replace('--views=', '').split(',').filter(Boolean);
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').replace('--only=', '').split(',').filter(Boolean);
const VIEWS = [
  { id: 'phone-portrait 390x844', w: 390, h: 844, touch: true },
  { id: 'phone-landscape 844x390', w: 844, h: 390, touch: true },
  { id: 'tablet-portrait 800x1280', w: 800, h: 1280, touch: true },
  { id: 'tablet-landscape 1280x800', w: 1280, h: 800, touch: true },
  { id: 'laptop 1366x768', w: 1366, h: 768, touch: false },
  { id: 'small-window 1024x600', w: 1024, h: 600, touch: false },
  { id: 'desktop 1920x1080', w: 1920, h: 1080, touch: false },
];
const found = [];
const note = (view, page, what) => { found.push({ view, page, what }); if (!QUIET) console.log('  PROBLEM [' + view + '] ' + page + ': ' + what); };

/* runs in the top window: measures the page, including same-origin frames, in top-window coordinates */
function measure() {
  const out = { maxBottom: 0, lastTag: '', sideways: [], docOverflow: 0 };
  const bar = document.querySelector('.bottom-nav, #bottomNav, nav.bottom') ;
  const barRect = bar && bar.getBoundingClientRect().height > 0 && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect() : null;
  /* only a bar along the BOTTOM takes room from the page; a side rail (tablet landscape) or a top chip row (phone landscape) does not */
  out.barTop = barRect && barRect.top > innerHeight * 0.5 && barRect.width > innerWidth * 0.5 ? barRect.top : innerHeight;
  const seen = [];
  function walk(doc, ox, oy, depth, rootEl) {
    const win = doc.defaultView;
    const all = (rootEl || doc.body).querySelectorAll('*');
    for (const el of all) {
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed' || cs.position === 'sticky') continue;
      if (el.closest('[hidden], [aria-hidden="true"], #menuSearchResults, .toast, #toast, .loading-splash, [data-dirty-dialog], .aio-background-save')) continue;
      /* the body of a closed <details> is not shown */
      { let hid = false; for (let d = el.parentElement && el.parentElement.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { if (!d.open && !(el.closest('summary') && el.closest('summary').parentElement === d)) { hid = true; break; } } if (hid) continue; }
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'IFRAME') {
        if (el.tagName === 'IFRAME' && depth < 2) { try { const r = el.getBoundingClientRect(); walk(el.contentDocument, ox + r.left, oy + r.top, depth + 1, null); } catch (e) { /* cross origin */ } }
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      /* a Home pane waiting to the right of the screen is reached by swiping sideways, not by scrolling down */
      if (ox + r.left >= innerWidth - 1) continue;
      /* inside a box that scrolls on its own (table scroller, code box) does not count as the page being wider/taller */
      let inScroller = false;
      for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) {
        const pc = win.getComputedStyle(p);
        if ((pc.overflowX === 'auto' || pc.overflowX === 'scroll' || pc.overflowX === 'hidden' || pc.overflowX === 'clip') && p.scrollWidth > p.clientWidth + 1 && p !== doc.documentElement) { inScroller = true; break; }
      }
      const right = ox + r.right, bottom = oy + r.bottom;
      if (!inScroller && right > innerWidth + 2 && r.width < innerWidth * 2) out.sideways.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')) + ' +' + Math.round(right - innerWidth));
      if (bottom > out.maxBottom) { out.maxBottom = bottom; out.lastTag = (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')); }
    }
    return;
  }
  walk(document, 0, 0, 0, document.querySelector('.main') || document.body);
  out.docOverflow = document.documentElement.scrollWidth - innerWidth;
  out.sideways = out.sideways.slice(0, 4);
  return out;
}

(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    let checked = 0;
    for (const v of VIEWS) {
      if (VIEWF.length && !VIEWF.some((f) => v.id.startsWith(f))) continue;
      const ctx = await b.newContext({ viewport: { width: v.w, height: v.h }, screen: { width: v.w, height: v.h }, isMobile: v.touch, hasTouch: v.touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('[data-module]', { state: 'attached' }); await p.waitForTimeout(2500);
      const keys = await p.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].map((a) => ({ k: a.dataset.module + (a.dataset.page ? ':' + a.dataset.page : ''), t: a.textContent.trim() })));
      for (const { k, t } of keys) {
        if (ONLY.length && !ONLY.some((o) => k === o || k.startsWith(o + ':') || k.split(':')[0] === o)) continue;
        await p.evaluate((key) => {
          const [m, pg] = key.split(':'); const sel = (root) => [...document.querySelectorAll(root)].find((x) => x.dataset.module === m && (x.dataset.page || '') === (pg || ''));
          const a = sel('#sidebar .nav-item') || sel('#bnMoreSheet .bn-more-item') || sel('.bottom-item'); if (a) a.click();
        }, k);
        await p.waitForTimeout(k.startsWith('voyage') || k.startsWith('tanks') || /^(eca|eorb|spares|bunker|performance)/.test(k) ? 3600 : 1400);
        checked++;
        const label = k + ' "' + t + '"';
        let m = await p.evaluate(measure);
        const limit = m.barTop;
        if (m.docOverflow > 2) note(v.id, label, 'whole page is ' + m.docOverflow + 'px wider than the screen');
        if (m.sideways.length) note(v.id, label, 'sticks out to the right: ' + m.sideways.join(', '));
        if (m.maxBottom > limit + 4) {
          /* taller than the screen: it must scroll, and the end must come up above the bottom bar */
          const x = Math.round(v.w / 2), y = Math.round(Math.min(v.h - 140, Math.max(160, v.h / 2)));
          const bottomsAfter = [];
          const swipes = Math.min(80, Math.max(14, Math.ceil((m.maxBottom - limit) / (v.h * 0.45)) + 4));
          for (let i = 0; i < swipes; i++) {
            if (v.touch) {
              /* a swipe up as a real touch sequence (the same one the scroll-gate test uses) */
              const cdp = await ctx.newCDPSession(p);
              await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
              const dy = -Math.round(v.h * 0.6);
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
              for (let st = 1; st <= 8; st++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * (st / 8), id: 1 }] });
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
              await cdp.detach();
            } else {
              await p.mouse.move(x, y); await p.mouse.wheel(0, Math.round(v.h * 0.6));
            }
            await p.waitForTimeout(160);
            const mm = await p.evaluate(measure);
            bottomsAfter.push(mm.maxBottom);
            if (mm.maxBottom <= limit + 4) break;
          }
          const best = Math.min(m.maxBottom, ...bottomsAfter);
          if (best > limit + 4 && !(m.maxBottom - best >= 20 && best <= limit + 30)) { /* within 30px after a real scroll is the box's own padding */
            const moved = Math.round(m.maxBottom - best);
            note(v.id, label, moved < 20 ? 'does not scroll (content ends ' + Math.round(m.maxBottom - limit) + 'px below the screen, last item ' + m.lastTag + ')' : 'scrolls but the end stays ' + Math.round(best - limit) + 'px below the screen (last item ' + m.lastTag + ')');
          }
        }
      }
      if (errs.length) note(v.id, 'page errors', errs.slice(0, 2).join(' | '));
      await ctx.close();
    }
    await b.close();
    console.log('scroll/fit audit: ' + checked + ' page views checked, ' + found.length + ' problem(s)');
  } finally { srv.kill(); }
  if (args.includes('--json')) fs.writeFileSync(path.join(root, 'scroll-fit-audit.json'), JSON.stringify(found, null, 2));
  process.exit(found.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
