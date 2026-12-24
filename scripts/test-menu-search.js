#!/usr/bin/env node
'use strict';
/* The menu search ("Find a page"): ranking, and that every page in the menu can be found by its own name.
   Run: node scripts/test-menu-search.js */
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const S = require('../apps/web/js/menu-search.js');
let n = 0; const ok = (l) => { n++; console.log('  ok   ' + l); };

const html = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');
const items = [];
for (const m of html.matchAll(/<button[^>]*class="nav-item[^"]*"[^>]*data-module="([a-z-]+)"(?:[^>]*data-page="([a-z-]+)")?[^>]*>(.*?)<\/button>/g)) {
  const label = m[3].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();
  items.push({ key: m[1] + (m[2] ? ':' + m[2] : ''), label, group: '' });
}
assert.ok(items.length >= 40, 'menu buttons found: ' + items.length); ok(items.length + ' menu pages read from index.html');

for (const it of items) {
  const found = S.rank(it.label, items).slice(0, 3).map((e) => e.key);
  assert.ok(found.includes(it.key), 'searching "' + it.label + '" does not offer ' + it.key + ' in its first three: ' + found.join(', '));
}
ok('every page is among the first three results when its own name is typed');

const menu = fs.readFileSync(path.join(root, 'apps/web/js/menu-groups.js'), 'utf8');
const known = new Set(items.map((i) => i.key));
for (const k of Object.keys(S.KEYWORDS)) assert.ok(known.has(k), 'keyword entry for a page that is not in the menu: ' + k);
ok('every keyword entry belongs to a real menu page');
assert.ok(menu.includes("'voyage:entry'")); ok('menu-groups still defines the keys the search reads');

const first = (q) => { const r = S.rank(q, items); return r.length ? r[0].key : null; };
assert.strictEqual(first('noon'), 'voyage:entry'); ok('"noon" opens Log Entry first');
assert.strictEqual(first('oil record book'), 'eorb'); ok('"oil record book" finds e-ORB');
assert.strictEqual(first('slip'), 'performance'); ok('"slip" finds Performance');
assert.strictEqual(first('bilge'), 'tanks:misc'); ok('"bilge" finds Misc / Bilge');
assert.strictEqual(first('sounding'), 'tanks:fuel-report'); ok('"sounding" finds Daily Soundings');
assert.strictEqual(first('innage'), 'tanks:fuel-report'); ok('"innage" finds Daily Soundings');
assert.strictEqual(first('units'), 'converter'); ok('"units" finds Converter');
assert.strictEqual(first('drydock'), 'drydock'); ok('"drydock" finds Drydocking');
assert.strictEqual(first('sulphur'), 'eca'); ok('"sulphur" finds ECA');
assert.strictEqual(first('licence'), 'license'); ok('"licence" finds License');
assert.ok(S.rank('log entry', items)[0].key === 'voyage:entry'); ok('two words must both match');
assert.strictEqual(S.rank('log zzz', items).length, 0); ok('a word that matches nothing gives no result');
assert.strictEqual(S.rank('   ', items).length, 0); assert.strictEqual(S.rank('', items).length, 0); ok('a blank search offers nothing');
assert.strictEqual(S.norm('Backup &amp; Sync'), 'backup & sync'); ok('"&amp;" in a label reads as &');
assert.ok(S.rank('BACKUP', items).some((e) => e.key === 'backup')); ok('capital letters do not matter');
const idx = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');
assert.ok(idx.indexOf('/js/menu-search.js') > idx.indexOf('/js/menu-groups.js')); ok('menu-search.js loads after menu-groups.js');
console.log('menu search: ' + n + ' checks passed');
