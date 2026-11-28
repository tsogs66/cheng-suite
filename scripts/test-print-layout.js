#!/usr/bin/env node
'use strict';
/* The noon / voyage-summary print is a separate document. Its CSS is sliced out
   of the page styles and inlined. This checks that slice still holds the v1
   rules, and that a rendered A4 sheet keeps each label in its own cell, clear
   of the value, with the ROB table inside the page. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const voyagePath = path.join(root, 'modules/voyage/www/voyage_manager.html');
const voyage = fs.readFileSync(voyagePath, 'utf8');
const END = '.pr-header{ display:none; }';

function styleBlocks(html) {
  const blocks = [];
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(html))) blocks.push(m[1]);
  return blocks;
}

function sliceCss(text) {
  const start = text.indexOf('.pr-page{');
  const end = text.indexOf(END);
  if (start < 0 || end < start) return '';
  return text.slice(start, end + END.length);
}

const blocks = styleBlocks(voyage);
assert.ok(blocks.length > 1, 'the page has more than one style tag');
assert.strictEqual(sliceCss(blocks[0]), '', 'the first style tag still has no print rules');
const css = sliceCss(blocks.join('\n'));
assert.ok(css.length > 1000, 'print CSS was recovered from a later style tag');
assert.ok(/\.pr-row\{[^}]*display:\s*flex/.test(css), 'a key/value row is a flex line');
assert.ok(/\.pr-row\{[^}]*gap:/.test(css), 'the label and the value are spaced');
assert.ok(css.includes('.pr-meta-lbl{') && /display:\s*block/.test(css.slice(css.indexOf('.pr-meta-lbl{'), css.indexOf('.pr-meta-lbl{') + 180)), 'a meta label sits on its own line');
assert.ok(css.includes('width:100%'), 'print tables are sized to the sheet');

const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome'].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('print layout: Chrome is required to measure the sheet');
  process.exit(1);
}

const ROB = ['LSFO', 'LSMGO', 'CYL HIGH', 'CYL LOW', 'ME SYS OIL', 'GE SYS OIL', 'TOTAL LUBES', 'FW TK 1', 'FW TK 2', 'TOTAL WATER'];

function fuelTable(port) {
  if (port) {
    return `<table class="pr-table"><tr><th>Unit</th><th>DO/GO</th></tr>
      <tr><td class="row-lbl">Main Engine</td><td>—</td></tr>
      <tr><td class="row-lbl">Diesel Generator</td><td>4.190</td></tr>
      <tr><td class="row-lbl">Boiler</td><td>1.910</td></tr>
      <tr class="pr-total"><td class="row-lbl"><strong>Total</strong></td><td><strong>6.100</strong></td></tr></table>`;
  }
  return `<table class="pr-table"><tr><th>Unit</th><th>FUEL</th><th>DO/GO</th></tr>
    <tr><td class="row-lbl">Main Engine</td><td>18.400</td><td>—</td></tr>
    <tr><td class="row-lbl">Diesel Generator</td><td>—</td><td>2.150</td></tr>
    <tr><td class="row-lbl">Boiler</td><td>—</td><td>0.640</td></tr>
    <tr class="pr-total"><td class="row-lbl"><strong>Total</strong></td><td><strong>18.400</strong></td><td><strong>2.790</strong></td></tr></table>`;
}

function sheet(port) {
  const title = port ? 'Noon - At Port' : 'Noon - At Sea';
  const robHead = ROB.map((h) => `<th>${h}<span class="pr-rob-unit">${/FW|WATER/.test(h) ? 'm³' : 'L'}</span></th>`).join('');
  const robCell = ROB.map(() => '<td>12.340</td>').join('');
  return `<div class="pr-sheet pr-sheet-noon">
    <header class="pr-doc-header">
      <div><div class="pr-doc-vessel">M/V FLAG EVI</div><div class="pr-doc-dept">Panama — 9123456</div></div>
      <div class="pr-doc-title-wrap"><h1 class="pr-doc-title">${title}</h1><div class="pr-doc-subtitle">Voyage Chief — Voyage Summary</div></div>
      <div class="pr-doc-voyage"><span class="pr-doc-voy-label">Voyage No.</span><span class="pr-doc-voy-num">67</span></div>
    </header>
    <div class="pr-meta cols3">
      <div class="pr-meta-cell"><span class="pr-meta-lbl">Date &amp; Time</span><span class="pr-meta-val">Nov 28, 2026, 12:00 PM</span></div>
      <div class="pr-meta-cell"><span class="pr-meta-lbl">Last Report</span><span class="pr-meta-val">Nov 27, 2026, 12:00 PM</span></div>
      <div class="pr-meta-cell"><span class="pr-meta-lbl">Route</span><span class="pr-meta-val">Brazil → France</span></div>
    </div>
    <div class="pr-kpi">
      <div class="pr-kpi-item"><div class="pr-kpi-val">24.00</div><div class="pr-kpi-lbl">Run Hrs (This Report)</div></div>
      <div class="pr-kpi-item"><div class="pr-kpi-val">0.00</div><div class="pr-kpi-lbl">Ship Dist (nm)</div></div>
    </div>
    <div class="pr-noon-cols">
      <div class="pr-noon-col">
        <section class="pr-section"><h3 class="pr-section-title">Voyage Averages</h3><div class="pr-section-body">
          <div class="pr-row" id="rpm"><span class="pr-row-lbl">Average RPM</span><span class="pr-row-val">77.16</span></div>
          <div class="pr-row"><span class="pr-row-lbl">Average Slip %</span><span class="pr-row-val">2.10</span></div>
        </div></section>
        <section class="pr-section"><h3 class="pr-section-title">Fuel Consumption (MT)</h3><div class="pr-section-body">${fuelTable(port)}</div></section>
        <section class="pr-section"><h3 class="pr-section-title">Fresh Water</h3><div class="pr-section-body">
          <div class="pr-row" id="fw"><span class="pr-row-lbl">Produced</span><span class="pr-row-val">0.00 m³</span></div>
        </div></section>
        <section class="pr-section"><h3 class="pr-section-title">Boiler &amp; Incinerator</h3><div class="pr-section-body">
          <div class="pr-row" id="blr"><span class="pr-row-lbl">Boiler Runtime (cum.)</span><span class="pr-row-val">77.40 hrs</span></div>
        </div></section>
      </div>
      <div class="pr-noon-col">
        <section class="pr-section"><h3 class="pr-section-title">Engine Room &amp; Tank Readings</h3><div class="pr-section-body">
          <div class="pr-row" id="er"><span class="pr-row-lbl">E.R. Temperature</span><span class="pr-row-val">17.00 °C</span></div>
        </div></section>
      </div>
      <div class="pr-noon-col">
        <section class="pr-section"><h3 class="pr-section-title">Generators — 2 sets</h3><div class="pr-section-body">
          <table class="pr-table" id="ge">
            <tr><th>Reading</th><th>A/E #1</th><th>A/E #2</th></tr>
            <tr><td class="row-lbl">Hrs</td><td>12.00</td><td>12.00</td></tr>
            <tr><td class="row-lbl">kW</td><td>280</td><td>260</td></tr>
          </table>
          <div class="pr-row" id="load"><span class="pr-row-lbl">Voy Avg Load %</span><span class="pr-row-val">37.37%</span></div>
        </div></section>
      </div>
    </div>
    <section class="pr-section"><h3 class="pr-section-title">Remaining On Board</h3><div class="pr-section-body">
      <table class="pr-table pr-table-rob" id="rob">
        <tr><th></th>${robHead}</tr>
        <tr><td class="row-lbl">Previous</td>${robCell}</tr>
        <tr class="rob-present-row"><td class="row-lbl">Present R.O.B.</td>${robCell}</tr>
      </table>
    </div></section>
  </div>`;
}

function documentHtml(inner, printCss) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    @page{ size: A4 portrait; margin: 0; }
    html, body{ margin:0; padding:0; background:#fff; width:210mm; }
    .pr-page-portrait{ width:210mm; box-sizing:border-box; padding:5mm 5.5mm; background:#fff; }
    ${printCss || ''}
  </style></head><body><div class="pr-page-portrait" id="page">${inner}</div></body></html>`;
}

function box(rect) {
  return { x: rect.x, y: rect.y, r: rect.right, b: rect.bottom, w: rect.width, h: rect.height };
}

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const outDir = '/opt/cursor/artifacts/print-layout';
  fs.mkdirSync(outDir, { recursive: true });

  async function render(name, printCss, port) {
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
    await page.setContent(documentHtml(sheet(port), printCss), { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' });
    const measure = await page.evaluate(() => {
      const pageEl = document.getElementById('page');
      const row = document.getElementById('rpm');
      const lbl = row.querySelector('.pr-row-lbl').getBoundingClientRect();
      const val = row.querySelector('.pr-row-val').getBoundingClientRect();
      const meta = document.querySelector('.pr-meta-lbl').getBoundingClientRect();
      const metaVal = document.querySelector('.pr-meta-val').getBoundingClientRect();
      const voyL = document.querySelector('.pr-doc-voy-label').getBoundingClientRect();
      const voyN = document.querySelector('.pr-doc-voy-num').getBoundingClientRect();
      const kpiV = document.querySelector('.pr-kpi-val').getBoundingClientRect();
      const kpiL = document.querySelector('.pr-kpi-lbl').getBoundingClientRect();
      const rob = document.getElementById('rob');
      const heads = [...rob.querySelectorAll('th')].map((th) => th.getBoundingClientRect());
      const geHeads = [...document.querySelectorAll('#ge th')].map((th) => th.getBoundingClientRect());
      const cs = getComputedStyle(row);
      return {
        pageW: pageEl.clientWidth,
        rowDisplay: cs.display,
        gap: cs.columnGap || cs.gap,
        lbl: { x: lbl.x, y: lbl.y, r: lbl.right, w: lbl.width },
        val: { x: val.x, y: val.y, w: val.width },
        meta: { y: meta.y, b: meta.bottom, x: meta.x },
        metaVal: { y: metaVal.y, x: metaVal.x },
        voyL: { y: voyL.y, b: voyL.bottom, r: voyL.right },
        voyN: { y: voyN.y, x: voyN.x },
        kpiV: { y: kpiV.y, b: kpiV.bottom, x: kpiV.x },
        kpiL: { y: kpiL.y, x: kpiL.x },
        robW: rob.getBoundingClientRect().width,
        robScroll: rob.scrollWidth,
        heads: heads.map((h) => ({ x: h.x, r: h.right, y: h.y, w: h.width })),
        ge: geHeads.map((h) => ({ x: h.x, r: h.right, y: h.y, w: h.width })),
      };
    });
    await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: true });
    await page.pdf({
      path: path.join(outDir, name + '.pdf'),
      width: '210mm',
      height: '297mm',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    await page.close();
    return measure;
  }

  const broken = await render('noon-at-port-before', '', true);
  const fixed = await render('noon-at-port', css, true);
  const sea = await render('noon-at-sea', css, false);

  assert.notStrictEqual(broken.rowDisplay, 'flex', 'without the print CSS the row is not a column pair');
  const glued = (broken.val.x - broken.lbl.r) < 4 && Math.abs(broken.val.y - broken.lbl.y) < 8;
  assert.ok(glued, 'without the print CSS the value sits against the label ' + JSON.stringify({ lbl: broken.lbl, val: broken.val, gap: broken.gap }));

  function assertSheet(name, m) {
    assert.strictEqual(m.rowDisplay, 'flex', name + ' row is a flex pair');
    const gap = parseFloat(m.gap);
    assert.ok(gap >= 1, name + ' label and value are separated (' + m.gap + ')');
    assert.ok(m.val.x >= m.lbl.r - 0.5, name + ' value starts after the label');
    assert.ok(m.metaVal.y >= m.meta.b - 1, name + ' date sits under its label');
    assert.ok(m.voyN.y >= m.voyL.b - 1 || m.voyN.x >= m.voyL.r - 0.5, name + ' voyage number is not glued to its label');
    assert.ok(m.kpiL.y >= m.kpiV.b - 1, name + ' run-hours caption sits under 24.00');
    assert.ok(m.kpiL.x < m.kpiV.x + 40, name + ' run-hours caption belongs to the 24.00 chip');
    assert.ok(m.robW <= m.pageW + 1, name + ' ROB table is wider than the page (' + m.robW.toFixed(1) + ' > ' + m.pageW + ')');
    for (let i = 1; i < m.heads.length; i++) {
      assert.ok(m.heads[i].x >= m.heads[i - 1].r - 1, name + ' ROB columns overlap at ' + i);
      assert.ok(Math.abs(m.heads[i].y - m.heads[0].y) < 2, name + ' ROB headers share a row');
      assert.ok(m.heads[i].w >= 8, name + ' ROB column ' + i + ' is clipped (' + m.heads[i].w.toFixed(1) + 'px)');
    }
    for (let i = 1; i < m.ge.length; i++) {
      assert.ok(m.ge[i].x >= m.ge[i - 1].r - 1, name + ' generator columns overlap');
      assert.ok(Math.abs(m.ge[i].y - m.ge[0].y) < 2, name + ' generator headers share a row');
    }
  }

  assertSheet('at-port', fixed);
  assertSheet('at-sea', sea);

  const b64 = (file) => fs.readFileSync(path.join(outDir, file)).toString('base64');
  const pair = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await pair.setContent(`<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    body{margin:0;background:#ddd;font:14px sans-serif}
    .row{display:flex;gap:12px;padding:12px;align-items:flex-start}
    figure{margin:0} figcaption{font-weight:700;margin:0 0 6px}
    img{width:760px;height:auto;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.2)}
  </style></head><body>
    <div class="row"><figure><figcaption>Before — print CSS missing</figcaption><img src="data:image/png;base64,${b64('noon-at-port-before.png')}"></figure>
    <figure><figcaption>After — v1 print CSS restored</figcaption><img src="data:image/png;base64,${b64('noon-at-port.png')}"></figure></div>
  </body></html>`, { waitUntil: 'load' });
  await pair.screenshot({ path: path.join(outDir, 'noon-at-port-side-by-side.png'), fullPage: true });
  await pair.close();
  await browser.close();
  console.log('print layout ok');
  console.log('sheets', outDir);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
