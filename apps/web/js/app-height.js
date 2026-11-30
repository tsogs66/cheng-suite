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
  function apply() {
    var h = read();
    if (!h || h === last) return;
    last = h;
    root.style.setProperty('--app-h', h + 'px');
  }
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', function () { setTimeout(apply, 60); setTimeout(apply, 400); });
  window.addEventListener('pageshow', apply);
  window.addEventListener('focus', apply);
  document.addEventListener('visibilitychange', apply);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', apply);
  /* a toolbar that slides away does not always send an event */
  var n = 0;
  var t = setInterval(function () { apply(); if (++n > 40) clearInterval(t); }, 250);
})();
