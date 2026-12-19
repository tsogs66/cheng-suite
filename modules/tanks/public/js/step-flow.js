/* Stepped pages start again from their first step once the work is done.
   A page of steps (Log Entry, ECA, e-ORB, Consumption Plan, Daily Soundings, Bunkering, Spares) is finished when its sheet
   was printed or its record saved. The page then says so here (done). The next time the page is shown (land) it goes back
   to step 1, so the next job does not begin on the last step of the last one. Moving between the steps again after that
   (resume) means the work is not finished after all, and nothing is reset.
   The same file sits in Voyage Chief and in Tank Chief. */
(function () {
  'use strict';
  if (window.ChengStepFlow) return;
  var KEY = 'chengStepDone';
  var pages = {};

  function read() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* storage blocked: kept for this session only */ } }
  function safe(fn) { try { return !!fn(); } catch (e) { return false; } }

  /* spec: { active(): is the page on screen, first(): show step 1 without scrolling, storageKey: where the page keeps its
     step, so that a reload also starts at 1 } */
  function register(name, spec) { pages[name] = spec || {}; }

  function done(name) {
    var names = name ? [name] : Object.keys(pages).filter(function (n) { return pages[n].active && safe(pages[n].active); });
    if (!names.length) return false;
    var o = read();
    names.forEach(function (n) {
      o[n] = Date.now();
      var sp = pages[n];
      if (sp && sp.storageKey) { try { localStorage.setItem(sp.storageKey, '1'); } catch (e) { /* ignore */ } }
    });
    write(o);
    return true;
  }
  /* done, and back to step 1 at once: for a page whose form was cleared by the save anyway */
  function finish(name) { done(name); return land(name); }
  function resume(name) { var o = read(); if (o[name]) { delete o[name]; write(o); } }
  function pending(name) { return !!read()[name]; }
  /* the page is shown again: back to step 1 if its work was finished */
  function land(name) {
    var o = read();
    if (!o[name]) return false;
    delete o[name]; write(o);
    var sp = pages[name];
    if (sp && sp.first) { try { sp.first(); } catch (e) { /* the page stays where it is */ } }
    return true;
  }
  /* the page is loaded: its stored step was already put back to 1 by done(), so only the mark is cleared */
  function init(name) { var o = read(); if (o[name]) { delete o[name]; write(o); } }

  /* a sheet that went to the printer finishes the page it was printed from */
  window.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || d.type !== 'chengaio-print-done' || !d.printed) return;
    done();
  });

  window.ChengStepFlow = { register: register, done: done, finish: finish, resume: resume, land: land, init: init, pending: pending };
})();
