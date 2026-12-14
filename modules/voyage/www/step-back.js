/* The Android Back button inside a stepped page. A page of numbered steps (Log Entry, ECA, Daily Soundings, e-ORB, Consumption
   Plan) is one page of the app; Back used to leave it. Inside ChEng AIO this tells the shell whether the page can go back one
   step, and when the shell asks, does what the page's own "‹ Back" button does. Standing alone it does nothing. */
(function () {
  'use strict';
  if (window.parent === window) return;
  /* the step bars' Back buttons: Log Entry, ECA, Daily Soundings, Consumption Plan, e-ORB */
  var SEL = '#esBack, #ecaBack, [data-fr-go="-1"], .cps-back, [data-step-go="-1"]';

  function backButton() {
    var list = document.querySelectorAll(SEL);
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.disabled || b.hidden || b.closest('[hidden]')) continue;
      if (b.offsetParent === null || b.getBoundingClientRect().width === 0) continue;
      return b;
    }
    return null;
  }

  var last = null, timer = 0;
  function report(force) {
    var can = !!backButton();
    if (!force && can === last) return;
    last = can;
    try { window.parent.postMessage({ type: 'cheng-step-state', canBack: can }, '*'); } catch (e) { /* no parent */ }
  }
  function later() { clearTimeout(timer); timer = setTimeout(function () { report(false); }, 60); }

  window.addEventListener('message', function (e) {
    var d = e && e.data;
    if (e.source !== window.parent || !d || d.type !== 'cheng-step-back') return;
    var b = backButton();
    if (b) b.click();
    setTimeout(function () { report(true); }, 80);
  });

  function start() {
    if (window.MutationObserver) {
      new MutationObserver(later).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class', 'style'] });
    }
    document.addEventListener('click', later, true);
    window.addEventListener('focus', function () { report(true); });
    setInterval(function () { report(false); }, 1500);
    report(true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}());
