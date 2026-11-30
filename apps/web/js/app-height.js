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
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', function () { setTimeout(apply, 60); setTimeout(apply, 400); });
  window.addEventListener('pageshow', apply);
  window.addEventListener('focus', apply);
  document.addEventListener('visibilitychange', apply);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', apply);
  /* the zoom buttons change html's style */
  try { new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['style'] }); } catch (e) { /* no observer */ }
  /* a toolbar that slides away does not always send an event */
  var n = 0;
  var t = setInterval(function () { apply(); if (++n > 40) clearInterval(t); }, 250);
})();
