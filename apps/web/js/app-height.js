/* The height the app has to fill.
 *
 * `100dvh` is meant to be the visible height, but some Android WebViews and tablet browsers report it about 120 px short
 * (system bar, taskbar, a toolbar that has hidden), so the app stopped short and the wallpaper showed under it.
 * window.innerHeight is what is really visible: it is kept in --app-h, and every full-height rule uses
 * var(--app-h, 100dvh) so the shell follows it when the bar comes and goes, the tablet turns or the window is resized. */
(function () {
  'use strict';
  var root = document.documentElement;
  var last = 0;
  function read() {
    var vv = window.visualViewport;
    var h = Math.round(window.innerHeight || 0);
    if (vv && vv.height) h = Math.max(h, Math.round(vv.height));
    return h;
  }
  /* The page zoom (ui-zoom.js) is a CSS zoom on <html>: every px length under it is scaled, so a height
     of innerHeight px shows only innerHeight x zoom on screen and leaves a band of wallpaper at the bottom
     when zoomed out. Divide by the zoom so the shell still reaches the bottom. */
  function zoomOf() {
    var z = parseFloat(root.style.zoom);
    return z > 0 && isFinite(z) ? z : 1;
  }
  function apply() {
    var h = read();
    if (!h) return;
    var z = zoomOf();
    var v = Math.round(h / z * 100) / 100;
    if (v === last) return;
    last = v;
    root.style.setProperty('--app-h', v + 'px');
  }
  /* Everything above the page (top bar, status strip) is taller than the 72 px the stylesheet assumes whenever the strip
     wraps or the bar grows a second row, so a page sized "screen minus 72 px minus the bottom bar" ran under the bottom
     bar and its last lines could not be reached. --chrome-h is the real height, measured. */
  function chrome() {
    var m = document.querySelector('.main');
    if (!m) return;
    var r = m.getBoundingClientRect();
    if (!r || !isFinite(r.top)) return;
    var z = zoomOf();
    var v = Math.max(0, Math.round(r.top / z));
    if (v === lastChrome) return;
    lastChrome = v;
    root.style.setProperty('--chrome-h', v + 'px');
  }
  var lastChrome = -1;
  function applyAll() { apply(); chrome(); }
  applyAll();
  window.addEventListener('resize', applyAll);
  document.addEventListener('DOMContentLoaded', function () {
    applyAll();
    try {
      var ro = new ResizeObserver(chrome);
      ['.topbar', '#statusStrip', '.status-strip', '.watch-strip'].forEach(function (q) { var e = document.querySelector(q); if (e) ro.observe(e); });
      new MutationObserver(function () { setTimeout(chrome, 30); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    } catch (e) { /* the timer below still re-measures */ }
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(applyAll);

  window.addEventListener('orientationchange', function () { setTimeout(applyAll, 60); setTimeout(applyAll, 400); });
  window.addEventListener('pageshow', apply);
  window.addEventListener('focus', apply);
  document.addEventListener('visibilitychange', apply);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', apply);
  /* the zoom buttons change html's style */
  try { new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['style'] }); } catch (e) { /* no observer */ }
  /* a toolbar that slides away does not always send an event */
  var n = 0;
  var t = setInterval(function () { applyAll(); if (++n > 40) clearInterval(t); }, 250);
})();
