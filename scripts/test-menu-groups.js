#!/usr/bin/env node
'use strict';
/* The grouped menu (apps/web/js/menu-groups.js): every sidebar button and every More-sheet button is in exactly one group,
   no group names a page that has no button, and the Daily strip only points at real buttons. A page added to index.html
   without a group would still show (in "Other"), but this test says so, so it gets a proper home. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');
const src = fs.readFileSync(path.join(root, 'apps/web/js/menu-groups.js'), 'utf8');

let fails = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || !detail ? '' : ': ' + detail));
  if (!ok) fails++;
}

/* GROUPS and PINS come from the file itself, run with a stub window */
const sandbox = { window: {}, document: { readyState: 'loading', addEventListener() {} }, localStorage: { getItem() { return ''; }, setItem() {} } };
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
const menu = sandbox.window.ChengMenu;
check('menu-groups.js exposes its groups', !!menu && Array.isArray(menu.GROUPS) && menu.GROUPS.length >= 5);

function keysIn(re) {
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const mod = (tag.match(/data-module="([^"]+)"/) || [])[1];
    const page = (tag.match(/data-page="([^"]+)"/) || [])[1];
    if (!mod || mod === 'more') continue;
    out.push(mod + (page ? ':' + page : ''));
  }
  return out;
}
const sidebar = keysIn(/<button[^>]*class="nav-item[^"]*"[^>]*>/g);
const sheet = [...new Set(keysIn(/<button[^>]*class="bn-more-item[^"]*"[^>]*>/g))];
const grouped = [].concat(...menu.GROUPS.map((g) => g.keys));

check('sidebar has the 46 destinations', sidebar.length === 46, String(sidebar.length));
check('no page is in two groups', new Set(grouped).size === grouped.length,
  grouped.filter((k, i) => grouped.indexOf(k) !== i).join(', '));
check('every sidebar button is in a group', sidebar.every((k) => grouped.includes(k)),
  sidebar.filter((k) => !grouped.includes(k)).join(', '));
check('every More-sheet button is in a group', sheet.every((k) => grouped.includes(k)),
  sheet.filter((k) => !grouped.includes(k)).join(', '));
check('every grouped page has a sidebar button', grouped.every((k) => sidebar.includes(k)),
  grouped.filter((k) => !sidebar.includes(k)).join(', '));
check('Daily pages are real sidebar buttons', menu.PINS.every((p) => sidebar.includes(p[0])),
  menu.PINS.filter((p) => !sidebar.includes(p[0])).map((p) => p[0]).join(', '));
check('group ids are unique', new Set(menu.GROUPS.map((g) => g.id)).size === menu.GROUPS.length);

process.exit(fails ? 1 : 0);
