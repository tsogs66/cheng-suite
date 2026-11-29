/**
 * Grouped menu.
 *
 * The sidebar and the More sheet list 46 destinations. They are folded into nine groups; one group is open at a time, and
 * the group that holds the page on screen opens by itself. A short "Daily" strip under Home repeats the four pages used
 * most on watch. The buttons themselves are the ones shell.js already wired (they are moved, not copied), so every click,
 * licence rule and "active" state keeps working. The Daily strip holds proxies that click the real button.
 *
 * Add a page: add its button in index.html and its key (module or module:page) to one group below. A button that is in
 * no group is kept in a last group, "Other", so a page is never lost from the menu.
 */
(function () {
  'use strict';

  var GROUPS = [
    { id: 'home', label: 'Home', single: true, keys: ['home'] },
    { id: 'voyage', label: 'Voyage', keys: [
      'voyage:summary', 'voyage:entry', 'voyage:rob', 'voyage:consumption', 'voyage:voyageabstract',
      'voyage:rangetotals', 'voyage:trends', 'voyage:receipts', 'voyage:reports'] },
    { id: 'tanks', label: 'Tanks', keys: [
      'tanks:dashboard', 'tanks:fuel-report', 'tanks:fuel', 'tanks:lube', 'tanks:misc', 'tanks:water',
      'tanks:sounding-card', 'tanks:report'] },
    { id: 'bunkering', label: 'Bunkering & planning', keys: [
      'bunkerplan', 'bunkeringplan', 'tanks:bunker-after', 'tanks:bunker-summary'] },
    { id: 'compliance', label: 'Compliance', keys: [
      'ce-rob', 'ce-alerts', 'ce-summary', 'ce-inspect', 'eorb', 'eca'] },
    { id: 'engine', label: 'Engine & ship', keys: ['performance', 'spares', 'notes'] },
    { id: 'setup', label: 'Setup', keys: [
      'vessel', 'voyage:voyagesetup', 'voyage:shipsetup', 'voyage:setup', 'tanks:add-tank', 'tanks:calibration'] },
    { id: 'reference', label: 'Reference & help', keys: [
      'voyage:reference', 'voyage:guide', 'tanks:vcf-wcf', 'tanks:iso8217', 'tanks:about', 'about'] },
    { id: 'data', label: 'Data & licence', keys: ['backup', 'tanks:settings', 'license'] },
  ];
  var PINS = [['voyage:entry', 'Log Entry'], ['tanks:fuel-report', 'Monitoring'], ['bunkerplan', 'Cons. Plan'], ['bunkeringplan', 'Bunkering']];
  var STORE = 'chengMenuOpen';

  var open = '';
  try { open = localStorage.getItem(STORE) || ''; } catch (e) { /* storage blocked */ }

  function keyOf(el) {
    return (el.dataset.module || '') + (el.dataset.page ? ':' + el.dataset.page : '');
  }

  function groupOf(key) {
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].keys.indexOf(key) >= 0) return GROUPS[i].id;
    return 'other';
  }

  var sidebarGroups = [];
  var sheetGroups = [];
  var pins = [];

  function head(cls, label, count, controls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', controls);
    var l = document.createElement('span'); l.className = 'mg-label'; l.textContent = label;
    var n = document.createElement('span'); n.className = 'mg-count'; n.textContent = String(count);
    var c = document.createElement('span'); c.className = 'mg-chev'; c.setAttribute('aria-hidden', 'true');
    b.appendChild(l); b.appendChild(n); b.appendChild(c);
    return b;
  }

  function split(items) {
    var by = {};
    items.forEach(function (el) { var g = groupOf(keyOf(el)); (by[g] = by[g] || []).push(el); });
    var order = GROUPS.map(function (g) { return g.id; }).concat(['other']);
    return { by: by, order: order };
  }

  function buildSidebar() {
    var nav = document.querySelector('#sidebar nav');
    if (!nav || nav.dataset.grouped) return;
    var items = Array.prototype.slice.call(nav.querySelectorAll('.nav-item'));
    var parts = split(items);
    var frag = document.createDocumentFragment();
    parts.order.forEach(function (gid) {
      var list = parts.by[gid];
      if (!list || !list.length) return;
      var def = GROUPS.filter(function (g) { return g.id === gid; })[0] || { id: 'other', label: 'Other' };
      if (def.single) {
        list.forEach(function (el) { frag.appendChild(el); });
        frag.appendChild(buildPins());
        return;
      }
      var wrap = document.createElement('div');
      wrap.className = 'nav-group';
      wrap.dataset.group = gid;
      var box = document.createElement('div');
      box.className = 'nav-group-items';
      box.id = 'navGroup-' + gid;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', def.label);
      list.forEach(function (el) { box.appendChild(el); });
      wrap.appendChild(head('nav-group-head', def.label, list.length, box.id));
      wrap.appendChild(box);
      frag.appendChild(wrap);
      sidebarGroups.push({ id: gid, wrap: wrap, box: box, items: list });
    });
    nav.querySelectorAll('.nav-label').forEach(function (e) { e.remove(); });
    nav.appendChild(frag);
    nav.dataset.grouped = '1';
    nav.addEventListener('click', function (e) {
      var h = e.target.closest && e.target.closest('.nav-group-head');
      if (h) toggle(h.parentNode.dataset.group);
    });
  }

  function buildPins() {
    var strip = document.createElement('div');
    strip.className = 'nav-pins';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'Daily');
    var lab = document.createElement('div');
    lab.className = 'nav-pins-label';
    lab.textContent = 'Daily';
    strip.appendChild(lab);
    PINS.forEach(function (def) {
      var key = def[0];
      var orig = document.querySelector('#sidebar .nav-item[data-module="' + key.split(':')[0] + '"]' +
        (key.indexOf(':') > 0 ? '[data-page="' + key.split(':')[1] + '"]' : ':not([data-page])'));
      if (!orig) return;
      var p = orig.cloneNode(true);
      p.classList.add('nav-pin');
      p.classList.remove('active');
      p.removeAttribute('id');
      for (var n = p.lastChild; n; n = n.previousSibling) {
        if (n.nodeType === 3 && n.nodeValue.trim()) { n.nodeValue = def[1]; break; }
      }
      p.title = orig.textContent.trim();
      p.addEventListener('click', function () { orig.click(); });
      strip.appendChild(p);
      pins.push({ pin: p, orig: orig });
    });
    return strip;
  }

  function buildSheet() {
    var grid = document.querySelector('#bnMoreSheet .bn-more-grid');
    if (!grid || grid.dataset.grouped) return;
    var items = Array.prototype.slice.call(grid.querySelectorAll('.bn-more-item'));
    /* The sheet lists some pages twice under a different name (Noon report = Log Entry); keep the first of each. */
    var seen = {};
    var unique = items.filter(function (el) {
      var k = keyOf(el);
      if (seen[k]) { el.remove(); return false; }
      seen[k] = 1;
      return true;
    });
    var parts = split(unique);
    var frag = document.createDocumentFragment();
    parts.order.forEach(function (gid) {
      var list = parts.by[gid];
      if (!list || !list.length) return;
      var def = GROUPS.filter(function (g) { return g.id === gid; })[0] || { id: 'other', label: 'Other' };
      var wrap = document.createElement('div');
      wrap.className = 'bn-more-group';
      wrap.dataset.group = gid;
      var box = document.createElement('div');
      box.className = 'bn-more-items';
      box.id = 'moreGroup-' + gid;
      list.forEach(function (el) { box.appendChild(el); });
      if (def.single) {
        wrap.classList.add('single');
        wrap.appendChild(box);
      } else {
        wrap.appendChild(head('bn-more-group-head', def.label, list.length, box.id));
        wrap.appendChild(box);
      }
      frag.appendChild(wrap);
      sheetGroups.push({ id: gid, wrap: wrap, box: box, items: list, single: !!def.single });
    });
    grid.querySelectorAll('.bn-more-label').forEach(function (e) { e.remove(); });
    grid.appendChild(frag);
    grid.dataset.grouped = '1';
    grid.addEventListener('click', function (e) {
      var h = e.target.closest && e.target.closest('.bn-more-group-head');
      if (h) toggle(h.parentNode.dataset.group);
    });
  }

  function toggle(gid) {
    open = open === gid ? '' : gid;
    try { localStorage.setItem(STORE, open); } catch (e) { /* ignore */ }
    paintOpen();
  }

  function paintOpen() {
    [sidebarGroups, sheetGroups].forEach(function (list) {
      list.forEach(function (g) {
        if (g.single) return;
        var on = g.id === open;
        g.wrap.classList.toggle('open', on);
        var h = g.wrap.firstChild;
        if (h && h.setAttribute) h.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    });
  }

  var queued = false;
  function sync() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(function () {
      queued = false;
      /* the group of the page on screen opens */
      var act = document.querySelector('#sidebar .nav-group .nav-item.active, #bnMoreSheet .bn-more-group .bn-more-item.active');
      if (act) {
        var g = act.closest('.nav-group, .bn-more-group');
        if (g && g.dataset.group && g.dataset.group !== open && !g.classList.contains('single') && lastActive !== act.dataset.module + '|' + (act.dataset.page || '')) {
          open = g.dataset.group;
          try { localStorage.setItem(STORE, open); } catch (e) { /* ignore */ }
        }
        lastActive = act.dataset.module + '|' + (act.dataset.page || '');
      }
      paintOpen();
      pins.forEach(function (p) {
        p.pin.classList.toggle('active', p.orig.classList.contains('active'));
        p.pin.hidden = p.orig.hidden;
      });
      /* a group with nothing licensed is not shown */
      [sidebarGroups, sheetGroups].forEach(function (list) {
        list.forEach(function (g) {
          if (g.single) return;
          g.wrap.hidden = !g.items.some(function (el) { return !el.hidden; });
        });
      });
      var strip = document.querySelector('.nav-pins');
      if (strip) strip.hidden = !pins.some(function (p) { return !p.pin.hidden; });
    });
  }
  var lastActive = '';

  function start() {
    buildSidebar();
    buildSheet();
    if (!open) open = '';
    var targets = [document.querySelector('#sidebar nav'), document.querySelector('#bnMoreSheet .bn-more-grid')].filter(Boolean);
    if (window.MutationObserver) {
      var mo = new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          var t = list[i].target;
          if (t.classList && (t.classList.contains('nav-pin') || t.classList.contains('nav-group') || t.classList.contains('bn-more-group'))) continue;
          sync();
          return;
        }
      });
      targets.forEach(function (t) { mo.observe(t, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] }); });
    }
    sync();
  }

  window.ChengMenu = { GROUPS: GROUPS, PINS: PINS, open: function (gid) { open = gid || ''; paintOpen(); }, sync: sync };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
