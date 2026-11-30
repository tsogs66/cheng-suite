/**
 * The colour tokens of the Night (station) and Bright themes must stay readable together.
 * Bright once inherited Night's grey for muted text (#93a4b3 on #f7f3ea = 2.3:1) on every page; this holds the pairs that
 * the pages use to 4.5:1 (7:1 for the main text) so a token change cannot bring it back.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'apps/web/css/station-pages.css'), 'utf8');
let fails = 0;
function check(name, ok, detail) { console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  ' + detail)); if (!ok) fails++; }
function block(sel) {
  const i = css.indexOf('\n' + sel + ' {');
  if (i < 0) throw new Error('block missing: ' + sel);
  return css.slice(i, css.indexOf('}', i));
}
function tokens(sel) {
  const out = {};
  for (const m of block(sel).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}
const lum = (hex) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const night = tokens('html.station');
const bright = Object.assign({}, night, tokens('html.station.bright'));
for (const [name, t] of [['Night', night], ['Bright', bright]]) {
  for (const [fg, bgs, min] of [['text', ['bg', 'panel'], 7], ['text-dim', ['panel', 'panel2'], 4.5], ['muted', ['panel', 'panel2'], 4.5], ['brass', ['panel'], 4.5], ['accent-2', ['panel'], 4.5]]) {
    for (const bg of bgs) {
      const r = ratio(t[fg], t[bg]);
      check(`${name}: --${fg} on --${bg} is ${r.toFixed(1)}:1 (needs ${min}:1)`, r >= min, `${t[fg]} on ${t[bg]}`);
    }
  }
}
process.exit(fails ? 1 : 0);
