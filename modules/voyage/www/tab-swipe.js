/* Swipe sideways to change tab or step, with the page turning like a page of a book.
   On a touch screen (the Android app, a tablet) a swipe to the left goes to the next tab or step of the page and a swipe to the
   right to the one before. It works on every page that has a row of tabs or steps (the Voyage tabs, the step bars of Log Entry,
   ECA, e-ORB, Consumption Plan, Daily Soundings and Bunkering, Spares, Trends) by pressing the same button a tap would.
   It stays out of the way of everything that already moves sideways: tables and lists that scroll, the route map, the
   Home screens, text fields, the print preview and dialogs, and of the edge of the screen (the system Back gesture).
   The page also turns, with no swipe, whenever the tab or step changes (a tap on a tab or step, Back and Next, or the page moving on
   by itself after Calculate or Save): the new page swings in from the side it belongs to, like the next page of a book.
   The same file sits in the suite shell, Voyage Chief and Tank Chief. */
(function () {
  'use strict';
  if (window.ChengTabSwipe) return;

  var GROUPS = '.pg-tabs, .es-bar, .cps-bar, .tr-subtabs, .bk-steps';
  var BUTTONS = '.pg-tab, .es-btn, .cps-btn, .bk-step, .tr-subtabs > button';
  var BLOCK = 'input, textarea, select, [contenteditable="true"], canvas, svg, video, .no-swipe, .leaflet-container, #chengPrintPreview, dialog, [role="dialog"], [aria-modal="true"], .sp-modal, .cp-map, .cp-mapwrap';
  var MIN_DX = 64, EDGE = 22;
  var HINT_KEY = 'chengSwipeHintSeen';

  function touchScreen() {
    try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) { /* ignore */ }
    try { return (navigator.maxTouchPoints || 0) > 0 && 'ontouchstart' in window; } catch (e) { return false; }
  }
  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function shown(el) {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.closest && el.closest('[hidden]')) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  }
  function usable(b) { return shown(b) && !b.disabled && !b.classList.contains('is-off') && b.getAttribute('aria-disabled') !== 'true'; }
  function isCurrent(b) {
    if (b.getAttribute('aria-selected') === 'true') return true;
    var c = b.getAttribute('aria-current');
    if (c && c !== 'false') return true;
    return b.classList.contains('active') || b.classList.contains('on') || b.classList.contains('is-on') || b.classList.contains('primary');
  }
  /* the row of tabs or steps that belongs to the touch: the nearest one above it, or else the first below */
  function groupAt(y) {
    var best = null, bestTop = -1e9, first = null, firstTop = 1e9;
    var list = document.querySelectorAll(GROUPS);
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (!shown(g)) continue;
      var btns = [].slice.call(g.querySelectorAll(BUTTONS)).filter(usable);
      if (btns.length < 2) continue;
      var top = g.getBoundingClientRect().top;
      if (top <= y && top > bestTop) { best = { group: g, buttons: btns }; bestTop = top; }
      if (top > y && top < firstTop) { first = { group: g, buttons: btns }; firstTop = top; }
    }
    return best || first;
  }
  /* something that scrolls sideways under the finger keeps the swipe for itself */
  function scrollsSideways(el, stop) {
    for (var n = el; n && n !== stop && n.nodeType === 1; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 4) return true;
    }
    return false;
  }
  function pageOf(group) {
    return group.closest('.page.active') || group.closest('#main') || group.closest('main') || group.parentElement;
  }

  var st = null, busy = false;

  function reset(el) { if (el) { el.style.transform = ''; el.style.transformOrigin = ''; } }

  function onStart(e) {
    st = null;
    if (busy || !touchScreen() || !e.touches || e.touches.length !== 1) return;
    var t = e.touches[0], tg = e.target;
    if (t.clientX < EDGE || t.clientX > (window.innerWidth || 0) - EDGE) return;
    if (!tg || !tg.closest || tg.closest(BLOCK) || tg.closest(GROUPS)) return;
    if (scrollsSideways(tg, document.body)) return;
    var g = groupAt(t.clientY);
    if (!g) return;
    st = { x: t.clientX, y: t.clientY, t: Date.now(), g: g, mode: '', el: pageOf(g.group) };
  }
  function onMove(e) {
    if (!st || !e.touches) return;
    if (e.touches.length !== 1) { reset(st.el); st = null; return; }
    var t = e.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (!st.mode) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { st = null; return; }
      if (Math.abs(dx) > 12 && Math.abs(dx) > 1.6 * Math.abs(dy)) st.mode = 'x';
      else return;
    }
    /* the page leans a little with the finger */
    var i = idx(st.g), has = dx < 0 ? i < st.g.buttons.length - 1 : i > 0;
    var lean = Math.max(-14, Math.min(14, dx * (has ? 0.09 : 0.03)));
    if (st.el && !reduced()) {
      st.el.style.transformOrigin = dx < 0 ? 'left center' : 'right center';
      st.el.style.transform = 'perspective(1100px) rotateY(' + lean.toFixed(2) + 'deg)';
    }
  }
  function idx(g) {
    for (var i = 0; i < g.buttons.length; i++) if (isCurrent(g.buttons[i])) return i;
    return -1;
  }
  function onEnd(e) {
    var s = st; st = null;
    if (!s || s.mode !== 'x') { if (s) reset(s.el); return; }
    var t = (e.changedTouches && e.changedTouches[0]) || null;
    var dx = t ? t.clientX - s.x : 0, dt = Math.max(1, Date.now() - s.t);
    var fast = Math.abs(dx) > 40 && Math.abs(dx) / dt > 0.55;
    if (Math.abs(dx) < MIN_DX && !fast) { settle(s.el); return; }
    swipe(dx < 0 ? 1 : -1, s);
  }
  function settle(el) {
    if (!el) return;
    if (reduced() || !el.animate) { reset(el); return; }
    var from = getComputedStyle(el).transform;
    var a = el.animate([{ transform: from === 'none' ? 'none' : from }, { transform: 'perspective(1100px) rotateY(0deg)' }], { duration: 140, easing: 'ease-out' });
    a.onfinish = a.oncancel = function () { reset(el); };
  }

  /* go to the next (+1) or the previous (-1) tab or step, turning the page */
  function swipe(dir, s) {
    s = s || (function () { var g = groupAt(window.innerHeight / 2); return g ? { g: g, el: pageOf(g.group) } : null; })();
    if (!s || busy) return false;
    var g = s.g, i = idx(g), j = i + dir;
    var el = s.el;
    if (i < 0 || j < 0 || j >= g.buttons.length) { settle(el); return false; }
    var change = function () { try { g.buttons[j].click(); } catch (err) { /* the page stays */ } };
    if (!el || !el.animate || reduced()) { reset(el); change(); return true; }
    busy = true;
    var P = 'perspective(1100px) rotateY(';
    var away = (dir > 0 ? -72 : 72), back = (dir > 0 ? 72 : -72);
    el.style.willChange = 'transform, opacity';
    el.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
    var out = el.animate([{ transform: getComputedStyle(el).transform === 'none' ? P + '0deg)' : getComputedStyle(el).transform, opacity: 1 }, { transform: P + away + 'deg)', opacity: 0.1 }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
    var finished = false;
    function arrive() {
      if (finished) return; finished = true;
      try { out.cancel(); } catch (err) { /* ignore */ }
      change();
      el.style.transformOrigin = dir > 0 ? 'right center' : 'left center';
      var inn = el.animate([{ transform: P + back + 'deg)', opacity: 0.1 }, { transform: P + '0deg)', opacity: 1 }], { duration: 210, easing: 'ease-out' });
      var done = function () { reset(el); el.style.willChange = ''; busy = false; hintDone(); };
      inn.onfinish = inn.oncancel = done;
      setTimeout(function () { if (busy) done(); }, 600);
    }
    out.onfinish = arrive;
    setTimeout(arrive, 400);
    return true;
  }

  /* a short line the first time, so the swipe is found */
  var hintTimer = 0;
  function hintSeen() { try { return localStorage.getItem(HINT_KEY) === '1'; } catch (e) { return false; } }
  function hintDone() {
    try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* ignore */ }
    var h = document.getElementById('chengSwipeHint'); if (h) h.remove();
  }
  function maybeHint() {
    if (hintSeen() || !touchScreen() || document.getElementById('chengSwipeHint')) return;
    var g = groupAt(window.innerHeight / 2); if (!g) return;
    var h = document.createElement('div');
    h.id = 'chengSwipeHint'; h.setAttribute('role', 'status');
    h.textContent = 'Tip: swipe left or right to turn to the next or the previous tab.';
    h.style.cssText = 'position:fixed;left:50%;bottom:calc(72px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147482000;max-width:calc(100vw - 32px);padding:9px 14px;border-radius:999px;background:rgba(20,24,32,.92);color:#fff;font:13px/1.3 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.4);pointer-events:none;text-align:center';
    (document.body || document.documentElement).appendChild(h);
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* ignore */ } if (h.parentNode) h.remove(); }, 4200);
  }

  /* ---- the page turns whenever the tab or step changes, whoever changed it ---- */
  var lastIdx = {};          // row key -> the index that was current last time
  var rowSeenAt = performance.now ? performance.now() : 0;
  function rowKey(g, n) { return (g.id || g.getAttribute('data-pg-tabs') || g.className) + ':' + n; }
  function rowState(g) {
    var btns = [].slice.call(g.querySelectorAll(BUTTONS)).filter(function (b) { return !b.disabled; });
    if (btns.length < 2) return null;
    var i = -1;
    for (var k = 0; k < btns.length; k++) if (isCurrent(btns[k])) { i = k; break; }
    return { key: rowKey(g, btns.length), idx: i, shownNow: shown(g) };
  }
  /* an automated browser keeps its screens still (measurements are taken right after a click): ChengFlipTest turns the turn back on */
  function flipAllowed() {
    if (reduced()) return false;
    try { if (navigator.webdriver && !window.__chengFlipTest) return false; } catch (e) { /* ignore */ }
    return true;
  }
  function flipIn(el, dir) {
    if (!el || !el.animate || busy || !flipAllowed()) return;
    busy = true;
    var P = 'perspective(1100px) rotateY(';
    el.style.willChange = 'transform, opacity';
    el.style.transformOrigin = dir > 0 ? 'right center' : 'left center';
    var a = el.animate([{ transform: P + (dir > 0 ? 62 : -62) + 'deg)', opacity: 0.15 }, { transform: P + '0deg)', opacity: 1 }], { duration: 230, easing: 'ease-out' });
    var done = function () { el.style.transform = ''; el.style.transformOrigin = ''; el.style.willChange = ''; busy = false; hintDone(); };
    a.onfinish = a.oncancel = done;
    setTimeout(function () { if (busy) done(); }, 600);
  }
  var scanQueued = false;
  function scanRows() {
    scanQueued = false;
    var rows = document.querySelectorAll(GROUPS);
    var young = (performance.now ? performance.now() : 0) - rowSeenAt < 4000;     // the page is still starting: only learn where each row is
    for (var i = 0; i < rows.length; i++) {
      var g = rows[i], st = rowState(g);
      if (!st || st.idx < 0) continue;
      var before = lastIdx[st.key];
      lastIdx[st.key] = st.idx;
      if (before === undefined || before === st.idx || !st.shownNow || young) continue;
      flipIn(pageOf(g), st.idx > before ? 1 : -1);
    }
  }
  function queueScan() { if (scanQueued) return; scanQueued = true; (window.requestAnimationFrame || setTimeout)(scanRows); }
  try {
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var t = list[i].target;
        if (t && t.nodeType === 1 && ((t.closest && t.closest(GROUPS)) || (list[i].addedNodes && list[i].addedNodes.length))) { queueScan(); return; }
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-current', 'aria-selected'], childList: true });
  } catch (e) { /* no observer: the swipe still turns the page */ }
  document.addEventListener('DOMContentLoaded', queueScan);
  window.addEventListener('load', function () { queueScan(); setTimeout(queueScan, 1500); });

  document.addEventListener('touchstart', onStart, { passive: true });
  document.addEventListener('touchmove', onMove, { passive: true });
  document.addEventListener('touchend', onEnd, { passive: true });
  document.addEventListener('touchcancel', function () { if (st) reset(st.el); st = null; }, { passive: true });
  if (touchScreen()) setTimeout(maybeHint, 3500);

  window.ChengTabSwipe = { swipe: swipe, groupAt: groupAt, touchScreen: touchScreen, flipIn: flipIn };
})();
