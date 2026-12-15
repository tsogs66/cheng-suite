#!/usr/bin/env node
'use strict';
/* Wide sheets must move under a finger, at the tablet sizes and at the
   in-app zoom steps. Assigning scrollLeft is not the check: a real touch
   drag has to reach both edges. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome'].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('scroll gate: Chrome is required');
  process.exit(1);
}

const css = [
  fs.readFileSync(path.join(root, 'apps/web/css/station-pages.css'), 'utf8'),
  fs.readFileSync(path.join(root, 'modules/tanks/public/css/app.css'), 'utf8'),
].join('\n');

const cols = ['TANK', 'ROB vs Log Book', 'Oil quantity', 'Received quantity', 'Fuel consumption', 'HFO', 'VLSFO', 'MDO', 'MGO', 'LSMGO', 'MT', 'Temp', 'Density', 'Notes'];
const head = cols.map((c) => `<th>${c}</th>`).join('');
const cell = cols.map((c, i) => `<td>${c === 'TANK' ? 'Settling No.1' : (1000 + i).toFixed(1)}</td>`).join('');
const rows = Array.from({ length: 16 }, (_, n) => `<tr>${cell.replace('Settling No.1', 'Tank ' + (n + 1))}</tr>`).join('');
const record = 'START POSITION: 12 DEG 12 MIN S, 55 DEG 55 MIN E, START TIME: 07:00 UTC, STOP POSITION: 12 DEG 40 MIN S, 56 DEG 02 MIN E, STOP TIME: 18:00 UTC';

const html = `<!DOCTYPE html><html class="station"><head><meta charset="utf-8"><style>
${css}
body{margin:0;background:#0b1218;color:#eee}
.main{height:100vh;overflow:auto}
.orb-browse-scroll{max-width:100%;overflow:auto;max-height:220px;touch-action:pan-x pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.orb-browse table{min-width:720px;width:max(100%,720px);border-collapse:collapse}
.orb-browse td,.orb-browse th{border:1px solid #999;padding:6px;color:#111;background:#fff}
.orb-browse td.orb-record{white-space:normal;min-width:240px}
</style></head><body>
<div class="app-shell"><div class="workspace"><main class="main">
  <h2>Fuel oil</h2>
  <div class="scroll-x" id="fuel"><table class="tank-table" style="min-width:1600px"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>
  <h2>Monitoring</h2>
  <div class="scroll-x" id="mon"><table class="fr-sheet" style="min-width:1600px"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>
  <h2>All voyage legs side by side</h2>
  <div class="table-scroll" id="legs"><table style="min-width:1400px"><thead><tr><th>Figure</th><th>Leg 1 Brazil</th><th>Leg 2 Atlantic</th><th>Leg 3 France</th><th>Combined</th></tr></thead>
    <tbody><tr><th>Distance</th><td>2400</td><td>3100</td><td>800</td><td>6300</td></tr></tbody></table></div>
  <section id="after">Leg figures — this heading must stay clear of the table.</section>
  <h2>e-ORB</h2>
  <div class="orb-browse-scroll" id="orb"><table class="orb-browse"><thead><tr><th>Date</th><th>Code</th><th>Item No.</th><th>Record</th></tr></thead>
    <tbody>${Array.from({ length: 14 }, (_, i) => `<tr><td>Nov ${i + 1}</td><td>C</td><td>11.${i}</td><td class="orb-record">${record}</td></tr>`).join('')}</tbody></table></div>
</main></div></div>
</body></html>`;

const VIEWPORTS = [
  { tag: '800x1280', w: 800, h: 1280 },
  { tag: '1280x800', w: 1280, h: 800 },
  { tag: '1366x1024', w: 1366, h: 1024 },
];
const ZOOMS = [1, 1.25, 1.5, 2];
const UA = 'Mozilla/5.0 (Linux; Android 13; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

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
  await page.waitForTimeout(40);
}

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const outDir = '/opt/cursor/artifacts/scroll-gate';
  fs.mkdirSync(outDir, { recursive: true });
  const results = [];

  for (const vp of VIEWPORTS) {
    for (const zoom of ZOOMS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        hasTouch: true,
        isMobile: true,
        userAgent: UA,
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate((z) => {
        document.documentElement.style.zoom = z === 1 ? '' : String(z);
        document.documentElement.classList.toggle('cheng-zoomed', z !== 1);
      }, zoom);
      await page.evaluate(() => (document.fonts && document.fonts.ready) || null);
      await page.waitForTimeout(120);
      const ids = ['fuel', 'mon', 'legs', 'orb'];
      let pass = true;
      const notes = [];
      for (const id of ids) {
        await page.locator('#' + id).evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
        const box = await page.locator('#' + id).boundingBox();
        if (!box || box.width < 20) {
          pass = false;
          notes.push(id + ' missing');
          continue;
        }
        const before = await page.locator('#' + id).evaluate((el) => ({
          l: el.scrollLeft, t: el.scrollTop, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
        }));
        const wide = before.sw > before.cw + 4;
        const tall = before.sh > before.ch + 4;
        if (wide) {
          await page.locator('#' + id).evaluate((el) => { el.scrollLeft = 0; });
          const size = page.viewportSize();
          const midX = Math.max(24, Math.min(size.width - 24, box.x + Math.min(box.width * 0.6, 280)));
          const midY = Math.max(24, Math.min(size.height - 24, box.y + Math.min(box.height * 0.45, 70)));
          await swipe(page, midX, midY, -260, 0);
          const after = await page.locator('#' + id).evaluate((el) => el.scrollLeft);
          if (after < 20) {
            pass = false;
            notes.push(id + ' did not move right (' + after + ')');
          }
          await swipe(page, Math.max(24, midX - 200), midY, 260, 0);
          const back = await page.locator('#' + id).evaluate((el) => el.scrollLeft);
          if (back > after - 10) {
            pass = false;
            notes.push(id + ' did not move left (' + back + ' from ' + after + ')');
          }
        }
        if (tall) {
          await page.locator('#' + id).evaluate((el) => { el.scrollIntoView({ block: 'center', inline: 'nearest' }); el.scrollTop = 0; });
          const box = await page.locator('#' + id).boundingBox();
          const size = page.viewportSize();
          const midX = Math.max(24, Math.min(size.width - 24, box.x + Math.min(box.width * 0.3, 120)));
          const midY = Math.max(box.y + 16, Math.min(size.height - 24, box.y + box.height * 0.65));
          await swipe(page, midX, midY, 0, -Math.min(70, box.height * 0.35));
          const top = await page.locator('#' + id).evaluate((el) => el.scrollTop);
          if (top < 8) {
            pass = false;
            notes.push(id + ' did not scroll down (' + top + ')');
          }
        }
        if (!wide && !tall && id !== 'legs') {
          notes.push(id + ' did not overflow ' + before.sw + '/' + before.cw);
          if (before.sw <= before.cw + 4 && id !== 'mon') {
            /* monitoring uses width 100% and may fit; fuel and orb must overflow */
            if (id === 'fuel' || id === 'orb') {
              pass = false;
            }
          }
        }
      }
      /* Layout can still be settling just after setContent (fonts, scrollbars, the sticky column's width). A real fault stays;
         a settling one goes away, so each geometry check is repeated for up to ~1.2 s and only a check that keeps failing counts. */
      const settle = async (fn) => {
        let bad = true;
        for (let i = 0; i < 8 && bad; i++) {
          bad = await page.evaluate(fn);
          if (bad) await page.waitForTimeout(150);
        }
        return bad;
      };
      const overlap = await settle(() => {
        const table = document.querySelector('#legs');
        const after = document.querySelector('#after');
        if (!table || !after) return true;
        const a = table.getBoundingClientRect();
        const b = after.getBoundingClientRect();
        return a.bottom > b.top + 2;
      });
      if (overlap) {
        pass = false;
        notes.push('legs overlap the next section');
      }
      const covered = await settle(() => {
        const row = document.querySelector('#legs tbody tr');
        if (!row) return false;
        const name = row.querySelector('th, td');
        const val = row.querySelector('td');
        if (!name || !val) return false;
        return name.getBoundingClientRect().right > val.getBoundingClientRect().left + 12;
      });
      if (covered) {
        pass = false;
        notes.push('sticky column covers the first leg figure');
      }
      if (vp.tag === '800x1280' && (zoom === 1 || zoom === 1.5)) {
        for (const id of ['fuel', 'mon', 'legs']) {
          const el = page.locator('#' + id);
          await el.evaluate((node) => { node.scrollLeft = 0; });
          await page.screenshot({ path: path.join(outDir, 'fixture-' + id + '-z' + zoom + '-left.png') });
          await el.evaluate((node) => { node.scrollLeft = node.scrollWidth; });
          await page.screenshot({ path: path.join(outDir, 'fixture-' + id + '-z' + zoom + '-right.png') });
          await el.evaluate((node) => { node.scrollLeft = 0; });
        }
      }
      results.push({ viewport: vp.tag, zoom, pass, notes });
      await ctx.close();
      process.stdout.write((pass ? 'PASS ' : 'FAIL ') + vp.tag + ' @ ' + Math.round(zoom * 100) + '% ' + notes.join('; ') + '\n');
    }
  }

  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.pass);
  assert.strictEqual(failed.length, 0, failed.map((f) => f.viewport + '@' + f.zoom + ' ' + f.notes.join(', ')).join('\n'));
  console.log('scroll gate ok ' + results.length + ' viewport/zoom cells');
  const real = await require('./real-scroll-pages')({ browser, root, outDir });
  const realFail = real.filter((r) => !r.pass);
  fs.writeFileSync(path.join(outDir, 'real-results.json'), JSON.stringify(real, null, 2));
  assert.strictEqual(realFail.length, 0, realFail.map((f) => f.page + '@' + f.zoom + ' ' + f.notes).join('\n'));
  console.log('real pages ok ' + real.length);
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
