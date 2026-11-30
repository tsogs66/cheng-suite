/* The embedded program (Voyage Chief, Tank Chief, e-ORB ...) fills the screen from its top edge to the bottom bar, whatever the
 * CSS arithmetic says: on some tablets the pane stopped 90 to 130 px short of the bar (a dead band of wallpaper), and it changed
 * again when the keyboard opened. The frame's wrapper is measured against what is really there (the bar's top edge, or the
 * bottom of the visible window) and given exactly that height. Re-measured when the window, the keyboard, the header or the
 * page changes. */
(function () {
  'use strict';
  var root = document.documentElement;
  var queued = false;

  function visibleBottom() {
    var vv = window.visualViewport;
    var h = Math.round(window.innerHeight || 0);
    if (vv && vv.height) h = Math.min(h || 1e9, Math.round(vv.height + vv.offsetTop));
    return h;
  }
  function barTop() {
    var bn = document.querySelector('.bottom-nav');
    if (!bn) return null;
    var cs = getComputedStyle(bn);
    if (cs.display === 'none' || cs.visibility === 'hidden' || bn.getBoundingClientRect().height < 20) return null;
    /* only a bar fixed to the bottom edge limits the page; a chip row in the header does not */
    if (cs.position !== 'fixed' && cs.position !== 'sticky') return null;
    var r = bn.getBoundingClientRect();
    return r.top > window.innerHeight / 2 ? r.top : null;
  }
  function fit() {
    queued = false;
    var wraps = document.querySelectorAll('.aio-embed-wrap:not(.aio-background-save), .eorb-embed-wrap:not(.aio-background-save)');
    if (!wraps.length) return;
    var limit = visibleBottom();
    var bar = barTop();
    if (bar != null) limit = Math.min(limit, Math.round(bar));
    wraps.forEach(function (w) {
      if (!w.offsetParent && getComputedStyle(w).position !== 'fixed') return;
      var top = w.getBoundingClientRect().top;
      var room = Math.floor(limit - top);
      if (room < 160) return;          /* a window too small to say: leave it to the stylesheet */
      /* the page may itself be zoomed (ui-zoom.js): a px height is scaled by it, a measured position is not */
      var z = parseFloat(root.style.zoom); if (!(z > 0) || !isFinite(z)) z = 1;
      var want = Math.floor(room / z) + 'px';
      if (w.style.height !== want) { w.style.height = want; w.style.flex = '0 0 auto'; w.style.minHeight = '0'; }
    });
  }
  function schedule() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(fit);
  }
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', function () { setTimeout(schedule, 100); setTimeout(schedule, 450); });
  window.addEventListener('pageshow', schedule);
  document.addEventListener('focusin', function () { setTimeout(schedule, 120); setTimeout(schedule, 450); });
  document.addEventListener('focusout', function () { setTimeout(schedule, 120); setTimeout(schedule, 450); });
  document.addEventListener('visibilitychange', schedule);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', schedule); window.visualViewport.addEventListener('scroll', schedule); }
  /* a frame arriving, a menu changing, the header growing a second row */
  try {
    var mo = new MutationObserver(schedule);
    mo.observe(document.body || root, { childList: true, subtree: true });
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  } catch (_) { /* old browser: the timer below still re-measures */ }
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule);
    var watch = function () { ['.topbar', '#statusStrip', '.status-strip', '.bottom-nav'].forEach(function (s) { var el = document.querySelector(s); if (el) ro.observe(el); }); };
    watch(); setTimeout(watch, 1500);
  }
  var n = 0;
  var t = setInterval(function () { schedule(); if (++n > 40) clearInterval(t); }, 500);
  schedule();
  window.ChengEmbedFit = { fit: fit };
})();
