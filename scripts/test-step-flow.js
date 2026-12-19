#!/usr/bin/env node
'use strict';
/* Stepped pages start again at step 1 once their work is printed or saved (step-flow.js). The helper's rules, that Voyage Chief
   and Tank Chief carry the same copy, that the preview tells the page a sheet really went to the printer (and not when it
   was only closed), and that every page of steps is wired. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let fails = 0; const ck = (l, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + l); if (!ok) fails++; };

const A = rd('modules/voyage/www/step-flow.js');
ck('Voyage Chief and Tank Chief carry the same step-flow.js', A === rd('modules/tanks/public/js/step-flow.js'));

function sandbox() {
  const store = {}; const listeners = [];
  const win = { addEventListener: (t, fn) => { if (t === 'message') listeners.push(fn); } };
  win.window = win;
  win.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  vm.createContext(win); vm.runInContext(A, win);
  return { F: win.ChengStepFlow, store, send: (d) => listeners.forEach((fn) => fn({ data: d })) };
}
{
  const { F, store, send } = sandbox(); const log = []; let on = true;
  F.register('eca', { active: () => on, first: () => log.push('first'), storageKey: 'step' });
  ck('nothing to reset before any work is finished', F.land('eca') === false && !log.length);
  send({ type: 'chengaio-print-done', printed: false });
  ck('a preview that was only closed finishes nothing', F.pending('eca') === false);
  send({ type: 'chengaio-print-done', printed: true });
  ck('a printed sheet finishes the page that is on screen', F.pending('eca') === true);
  ck('and the stored step goes back to 1 (a reload starts at step 1)', store.step === '1');
  ck('landing again goes to step 1 once', F.land('eca') === true && log.join() === 'first' && F.land('eca') === false);
  on = false; send({ type: 'chengaio-print-done', printed: true });
  ck('a page that is not on screen is not finished by a print', F.pending('eca') === false);
  on = true; F.done('eca'); F.resume('eca');
  ck('going through the steps again cancels it', F.pending('eca') === false && F.land('eca') === false);
  F.finish('eca');
  ck('finish is done and back to step 1 at once', log.length === 2 && F.pending('eca') === false);
  F.done('eca'); F.init('eca');
  ck('a page that loads fresh only clears the mark', F.pending('eca') === false && log.length === 2);
}
const bridge = rd('apps/web/js/print-bridge.js');
ck('the preview tells the page when a sheet went to the printer', /function notifyDone\(source, printed\)/.test(bridge) && /printed: !!printed/.test(bridge));
ck('closing the preview does not say printed', /q\('close'\)[^\n]*notifyDone\(source\); \}\)/.test(bridge) && /Escape[^\n]*notifyDone\(source\); \}/.test(bridge));
const V = rd('modules/voyage/www/voyage_manager.html');
ck('Voyage Chief index.html is the same page', V === rd('modules/voyage/www/index.html'));
['entry', 'eca', 'spares', 'orb'].forEach((n) => ck('Voyage Chief registers ' + n, new RegExp("F\\.register\\('" + n + "'").test(V)));
ck('Voyage Chief loads step-flow.js before the pages that use it', V.indexOf('<script src="step-flow.js">') > 0 && V.indexOf('<script src="step-flow.js">') < V.indexOf('<script src="consumption-plan.js">'));
ck('switchTab starts a finished page at step 1', /ChengStepFlow\.land\(pageName === 'bunkerplan' \? 'consplan' : pageName\)/.test(V));
ck('the step functions cancel the reset when the person moves', ["'entry'", "'eca'", "'spares'", "'orb'"].every((n) => V.includes("ChengStepFlow.resume(" + n + ")") || V.includes("ChengStepFlow.resume(" + n.replace(/'/g, "'") + ")")));
ck('the Log Entry save, e-ORB saves and Spares requisition tell the flow', /finish\('entry'\)/.test(V) && (V.match(/finish\('orb'\)/g) || []).length === 3 && /done\('spares'\)/.test(V));
const C = rd('modules/voyage/www/consumption-plan.js');
ck('Consumption Plan registers, resumes and is done on save and export', /register\('consplan'/.test(C) && /resume\('consplan'\)/.test(C) && (C.match(/done\('consplan'\)/g) || []).length === 2);
ck('both copies of consumption-plan.js are the same', C === rd('modules/tanks/public/js/consumption-plan.js'));
const T = rd('modules/tanks/public/index.html');
ck('Tank Chief loads step-flow.js first', T.indexOf('js/step-flow.js') > 0 && T.indexOf('js/step-flow.js') < T.indexOf('js/fuel-report.js'));
const FR = rd('modules/tanks/public/js/fuel-report.js'), APP = rd('modules/tanks/public/js/app.js'), BK = rd('modules/tanks/public/js/bunkering-report.js');
ck('Daily Soundings registers, is done on save and resumes on a step click', /register\('fuel-report'/.test(FR) && /done\('fuel-report'\)/.test(FR) && /resume\('fuel-report'\)/.test(FR));
ck('Bunkering registers, is done on the summary save, and lands from the shell', /register\('bunker'/.test(APP) && /done\('bunker'\)/.test(BK) && /chengaio-landed/.test(APP) && /chengaio-landed/.test(rd('apps/web/js/modules/bunkeringplan.js')));
ck('navigate starts a finished run at step 1 when it is entered from outside', /stepFlowGroup\(next\)/.test(APP) && /land\(toGroup\)/.test(APP));
for (const sw of ['modules/voyage/www/sw.js', 'modules/tanks/public/sw.js']) ck(sw + ' caches step-flow.js', /step-flow\.js/.test(rd(sw)));
console.log(fails ? 'step flow: ' + fails + ' FAILED' : 'step flow ok');
process.exit(fails ? 1 : 0);
