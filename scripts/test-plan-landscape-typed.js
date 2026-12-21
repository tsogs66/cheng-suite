/* Bunkering Plan on an Android tablet:
   1. the keypad shortens the screen to a landscape window under 500 px high — that must not switch the tablet to the
      phone's card layout (the pumping rows came apart); only a phone-sized width does.
   2. what is typed into the plan and not yet saved must not be replaced by the server's copy of the same row. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let failed = 0;
function ok(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failed++; }

for (const f of ['apps/web/css/station-pages.css', 'apps/web/css/ce.css']) {
  const css = read(f);
  const phone = css.match(/@media[^{]*\(max-width: 599px\)[^{]*\{/g) || [];
  ok(phone.length > 0, f + ' has the phone card layout');
  ok(phone.every((m) => !/\(max-height: 500px\) and \(orientation: landscape\)/.test(m) || /max-width: 940px/.test(m)),
    f + ': a short landscape window is a phone only when it is also narrow');
}
const sp = read('apps/web/css/station-pages.css');
ok(/@media \(min-width: 600px\) and \(min-height: 501px\), \(min-width: 941px\) and \(max-height: 500px\)/.test(sp),
  'tablet table layout also applies when the keypad shortens a wide screen');

const src = read('modules/tanks/public/js/bunkering-report.js');
ok(/function draftUnsaved\(path\)/.test(src), 'draftUnsaved exists');
const watch = src.slice(src.indexOf('function startRemoteWatch'), src.indexOf('function startRemoteWatch') + 3500);
const iFirst = watch.indexOf("draftUnsaved('bunker-plan')");
const iFetch = watch.indexOf('Api.request');
const iSecond = watch.indexOf("draftUnsaved('bunker-plan')", iFetch);
ok(iFirst > -1 && iFirst < iFetch, 'remote watch skips the beat while a typed change is unsaved');
ok(iSecond > iFetch, 'and again after the fetch (typing can start while the request is out)');
ok(/remoteDrawPending \|\| typingInPlan\(\) \|\| draftUnsaved\('bunker-plan'\)/.test(src), 'a waiting redraw is held back too');
ok(/draftSaving\[path\] = \(draftSaving\[path\] \|\| 0\) \+ 1/.test(src), 'a save in flight counts as unsaved');
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('plan landscape / typed data checks passed');
