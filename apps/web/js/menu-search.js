/* "Find a page": a search box above the menu (side menu and the More sheet). Type a few letters of a page's name, or what
   you want to do ("noon", "oil record book", "slip", "bilge"), and press Enter or tap a result. Ctrl+K or "/" jumps to it.
   The pages are the menu's own buttons, so a page that is not on the licence is never offered and a result does exactly
   what the menu button does. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChengMenuSearch = factory(root);
}(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';

  /* Words people use for a page that are not in its name. Key = module or module:page, as the menu keys them. */
  var KEYWORDS = {
    'home': 'dashboard overview start',
    'voyage:summary': 'voyage summary progress weather',
    'voyage:entry': 'noon report log entry watch flowmeter meter operation departure arrival',
    'voyage:rob': 'remaining on board fuel stock',
    'voyage:consumption': 'consumption fuel burn',
    'voyage:voyageabstract': 'abstract',
    'voyage:rangetotals': 'totals period range',
    'voyage:trends': 'trend chart graph',
    'voyage:receipts': 'receipt bunker bdn delivery',
    'voyage:reports': 'print report noon to noon',
    'voyage:reference': 'ports distance port list wpi reference',
    'voyage:guide': 'guide help how to',
    'voyage:voyagesetup': 'setup voyage specifics opening rob',
    'voyage:setup': 'fuel machinery setup vessel data engine generators cylinders turbochargers flowmeter',
    'tanks:dashboard': 'tank summary overview',
    'tanks:fuel-report': 'soundings sounding innage ullage dip daily tank report fuel report',
    'tanks:fuel': 'fuel oil hfo tanks',
    'tanks:lube': 'lube lubricating oil',
    'tanks:misc': 'bilge sludge misc',
    'tanks:water': 'fresh water fw',
    'tanks:add-tank': 'new tank',
    'tanks:calibration': 'calibration table tank table',
    'tanks:sounding-card': 'sounding card print',
    'tanks:report': 'tank report voyage report',
    'tanks:vcf-wcf': 'vcf wcf density correction factor',
    'tanks': 'iso 8217 fuel specification',
    'tanks:about': 'about tank chief',
    'bunkerplan': 'consumption plan voyage plan route speed sea passage',
    'bunkeringplan': 'bunkering bunker plan pumping rate fill',
    'eca': 'eca changeover sulphur low sulphur emission fuel changeover',
    'eorb': 'oil record book orb marpol',
    'performance': 'performance slip rpm power mcr sfoc engine speed',
    'spares': 'spares requisition stores order',
    'drydock': 'drydock drydocking dockyard survey special survey repair spec pintle weardown anode',
    'converter': 'converter units conversion formula calculator',
    'notes': 'notes reminders',
    'vessel': 'vessel setup fleet register ship particulars imo',
    'backup': 'backup restore sync export import file database server voyage tank peer undo history deleted csv dcs handover tab',
    'license': 'license licence key activate pair',
    'about': 'about guide help release version update',
    'ce-rob': 'rob reconciliation sounded logbook difference',
    'ce-alerts': 'limit alerts warning overfill',
    'ce-summary': 'voyage summary superintendent',
    'ce-inspect': 'pre inspection check psc port state'
  };

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/&amp;/g, '&').replace(/[^a-z0-9&+]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** entries: [{ key, label, group }]. Returns the entries that match every word typed, best first. */
  function rank(query, entries) {
    var words = norm(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    var out = [];
    entries.forEach(function (e, idx) {
      var label = norm(e.label), group = norm(e.group), keys = norm(KEYWORDS[e.key] || '');
      var labelWords = label.split(' ');
      var score = 0, ok = true;
      words.forEach(function (w) {
        var s = 0;
        if (label === w) s = 100;
        else if (keys.split(' ').indexOf(w) >= 0) s = 90;
        else if (label.indexOf(w) === 0) s = 80;
        else if (labelWords.some(function (lw) { return lw.indexOf(w) === 0; })) s = 60;
        else if (label.indexOf(w) >= 0) s = 40;
        else if (keys.split(' ').some(function (k) { return k.indexOf(w) === 0; })) s = 30;
        else if (keys.indexOf(w) >= 0) s = 20;
        else if (group.indexOf(w) === 0) s = 10;
        if (!s) ok = false; else score += s;
      });
      if (ok) out.push({ e: e, score: score, idx: idx });
    });
    out.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return out.map(function (x) { return x.e; });
  }

  /* ----------------------------------------------------------------------------------------------------- the page part */
  function init() {
    var doc = win.document;
    if (!doc || doc.getElementById('menuSearch')) return;
    var menu = win.ChengMenu || {};
    var GROUPS = menu.GROUPS || [];

    function keyOf(el) { return (el.dataset.module || '') + (el.dataset.page ? ':' + el.dataset.page : ''); }
    function groupLabel(key) {
      for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].keys.indexOf(key) >= 0) return GROUPS[i].label;
      return '';
    }
    function labelOf(el) {
      var t = '';
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) t += n.nodeValue; else if (n.nodeType === 1 && !/^(IMG|SVG)$/i.test(n.tagName) && !/(plate|mark|badge|count)/.test(n.className || '')) t += n.textContent;
      }
      return t.replace(/\s+/g, ' ').trim() || el.textContent.replace(/\s+/g, ' ').trim();
    }
    function visible(el) { return !el.hidden && !el.closest('[hidden]'); }

    /* the buttons of one list, deduplicated by page, then the other list's buttons for pages this one lacks */
    function sources(primarySel, fallbackSel) {
      var seen = {}, out = [];
      [primarySel, fallbackSel].forEach(function (sel) {
        Array.prototype.forEach.call(doc.querySelectorAll(sel), function (el) {
          var k = keyOf(el);
          if (!k || seen[k] || el.classList.contains('nav-pin') || !visible(el)) return;
          seen[k] = 1;
          out.push({ key: k, label: labelOf(el), group: groupLabel(k), el: el });
        });
      });
      return out;
    }

    function build(host, idPrefix, primarySel, fallbackSel, after) {
      var box = doc.createElement('div');
      box.className = 'ms-box';
      box.setAttribute('role', 'search');
      var input = doc.createElement('input');
      input.type = 'search'; input.id = idPrefix; input.className = 'ms-input';
      input.placeholder = 'Find a page…';
      input.setAttribute('aria-label', 'Find a page');
      input.setAttribute('autocomplete', 'off'); input.setAttribute('autocapitalize', 'off'); input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'go');
      input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-autocomplete', 'list');
      var list = doc.createElement('div');
      list.className = 'ms-results'; list.id = idPrefix + 'Results'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Matching pages');
      list.hidden = true;
      input.setAttribute('aria-controls', list.id);
      var note = doc.createElement('div');
      note.className = 'ms-note'; note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite');
      box.appendChild(input); box.appendChild(list); box.appendChild(note);
      host.insertBefore(box, host.firstChild);

      var shown = [], active = -1;
      function paintActive() {
        Array.prototype.forEach.call(list.children, function (b, i) {
          var on = i === active;
          b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
          if (on) { input.setAttribute('aria-activedescendant', b.id); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }
        });
        if (active < 0) input.removeAttribute('aria-activedescendant');
      }
      function clear() {
        input.value = ''; shown = []; active = -1; list.innerHTML = ''; list.hidden = true; note.textContent = '';
        input.setAttribute('aria-expanded', 'false'); host.classList.remove('ms-searching');
      }
      function go(i) {
        var r = shown[i]; if (!r) return;
        clear();
        r.el.click();
      }
      function run() {
        var q = input.value;
        if (!norm(q)) { clear(); return; }
        var src = sources(primarySel, fallbackSel);
        var found = rank(q, src);
        var byKey = {}; src.forEach(function (s) { byKey[s.key] = s; });
        shown = found.map(function (e) { return byKey[e.key]; });
        host.classList.add('ms-searching');
        list.innerHTML = '';
        shown.forEach(function (r, i) {
          var b = doc.createElement('button');
          b.type = 'button'; b.className = 'ms-result'; b.id = idPrefix + 'R' + i; b.setAttribute('role', 'option'); b.tabIndex = -1;
          var l = doc.createElement('span'); l.className = 'ms-label'; l.textContent = r.label;
          var g = doc.createElement('span'); g.className = 'ms-group'; g.textContent = r.group;
          b.appendChild(l); b.appendChild(g);
          b.addEventListener('click', function () { go(i); });
          list.appendChild(b);
        });
        list.hidden = !shown.length;
        input.setAttribute('aria-expanded', shown.length ? 'true' : 'false');
        active = shown.length ? 0 : -1;
        note.textContent = shown.length ? shown.length + (shown.length === 1 ? ' page' : ' pages') + ' found. Press Enter to open the first.' : 'No page matches “' + q.trim() + '”.';
        paintActive();
      }
      input.addEventListener('input', run);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { if (shown.length) { e.preventDefault(); active = (active + 1) % shown.length; paintActive(); } }
        else if (e.key === 'ArrowUp') { if (shown.length) { e.preventDefault(); active = (active - 1 + shown.length) % shown.length; paintActive(); } }
        else if (e.key === 'Enter') { if (active >= 0) { e.preventDefault(); go(active); } }
        else if (e.key === 'Escape') { if (input.value) { e.preventDefault(); e.stopPropagation(); clear(); } }
      });
      /* a native clear (x) button on a search field */
      input.addEventListener('search', function () { if (!input.value) clear(); });
      return { input: input, clear: clear };
    }

    var side = null, sheet = null;
    var nav = doc.querySelector('#sidebar nav');
    if (nav) side = build(nav, 'menuSearch', '#sidebar .nav-item', '#bnMoreSheet .bn-more-item');
    var grid = doc.querySelector('#bnMoreSheet .bn-more-grid');
    if (grid) sheet = build(grid, 'moreSearch', '#bnMoreSheet .bn-more-item', '#sidebar .nav-item');

    function shown(el) { return !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0; }
    doc.addEventListener('keydown', function (e) {
      var t = e.target, tag = t && t.tagName;
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
      var hot = ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey);
      if (!hot) return;
      if (side && shown(side.input)) { e.preventDefault(); side.input.focus(); side.input.select(); return; }
      var more = doc.querySelector('.bottom-item[data-module="more"], [data-module="more"]');
      if (sheet && more) {
        e.preventDefault();
        more.click();
        setTimeout(function () { if (shown(sheet.input)) { sheet.input.focus(); sheet.input.select(); } }, 60);
      }
    });
    /* the More sheet starts a fresh search each time it opens */
    var sheetEl = doc.getElementById('bnMoreSheet');
    if (sheetEl && sheet && win.MutationObserver) {
      new win.MutationObserver(function () { if (sheetEl.getAttribute('aria-hidden') === 'true') sheet.clear(); }).observe(sheetEl, { attributes: true, attributeFilter: ['aria-hidden', 'class'] });
    }
  }

  if (win && win.document) {
    if (win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
    else setTimeout(init, 0);
  }
  return { rank: rank, norm: norm, KEYWORDS: KEYWORDS, init: init };
}));
