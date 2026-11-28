/**
 * Bunkering plan: a distillate line that was removed stays removed.
 * Before, the merge kept a line that one side still had ("taking a line away on one device is not carried to the
 * other"), so the saved plan, the other device and a refresh all brought the removed line back.
 */
'use strict';
const assert = require('assert');
const Core = require('../public/js/bunkering-core.js');
const Store = require('../public/js/store-core.js');
let pass = 0; let failed = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); } }

const mk = (id, name, grade, side) => ({ id, name, fuelGrade: grade, side, fuelRole: 'storage', tankNo: 1, capacityM3: 500, calibration: {} });
const bundle = { vessel: { name: 'T' }, voyage: {}, readings: {}, tanks: [mk('h1', 'NO.1 HFO P', 'hfo', 'port'), mk('m1', 'MGO STOR P', 'mdo', 'port')] };
const T = (n) => '2026-11-28T10:' + String(n).padStart(2, '0') + ':00.000Z';
const base = () => Core.normalizePlan(bundle, { header: { fuelType: 'hfo', deliveryRateMTPerHour: 200, bunkerQuantityMT: 800 }, sequence: [{ tankId: 'h1', targetVolumeM3: 300 }] });
/* what the server holds after a plan with a distillate line was saved at 10:05 */
const stored = () => {
  const p = Core.addDistillateLine(bundle, base(), undefined, T(5));
  p.updatedAt = T(5); p.distillate.sequence = p.distillate.sequence.map((s) => ({ ...s, at: T(5) }));
  return p;
};

check('removing keeps a removal marker; the line is gone', () => {
  const r = Core.removeDistillateLine(stored(), T(10));
  assert.strictEqual(r.distillate, null); assert.strictEqual(r.distillateRemovedAt, T(10));
});
check('the marker and the line stamp survive normalizing (the server saves the normalized form)', () => {
  assert.strictEqual(Core.normalizePlan(bundle, Core.removeDistillateLine(stored(), T(10))).distillateRemovedAt, T(10));
  assert.strictEqual(Core.normalizePlan(bundle, Core.addDistillateLine(bundle, base(), undefined, T(7))).distillate.addedAt, T(7));
  assert.strictEqual(Core.normalizePlan(bundle, base()).distillateRemovedAt, null);
});
check('THE BUG: saving a removal over a stored plan that still has the line removes it', () => {
  const merged = Store.mergeBunkerPlanDocs(stored(), Core.removeDistillateLine(stored(), T(10)));
  assert.strictEqual(merged.distillate, null); assert.strictEqual(merged.distillateRemovedAt, T(10));
});
check('the order of the two sides does not matter', () => {
  const merged = Store.mergeBunkerPlanDocs(Core.removeDistillateLine(stored(), T(10)), stored());
  assert.strictEqual(merged.distillate, null);
});
check('an older copy that still has the line (another device, a recovered draft) does not bring it back', () => {
  const stillRemoved = Store.mergeBunkerPlanDocs(stored(), Core.removeDistillateLine(stored(), T(10)));
  assert.strictEqual(Store.mergeBunkerPlanDocs(stillRemoved, stored()).distillate, null);
  assert.strictEqual(Store.mergeBunkerPlanDocs(stored(), stillRemoved).distillate, null);
});
check('a line added again after the removal is kept', () => {
  const removed = Store.mergeBunkerPlanDocs(stored(), Core.removeDistillateLine(stored(), T(10)));
  const readded = Core.addDistillateLine(bundle, { ...removed }, undefined, T(20));
  const merged = Store.mergeBunkerPlanDocs(removed, readded);
  assert.ok(merged.distillate, 'line kept'); assert.strictEqual(merged.distillate.addedAt, T(20));
});
check('a line edited after the removal (on the other device) wins', () => {
  const removed = Store.mergeBunkerPlanDocs(stored(), Core.removeDistillateLine(stored(), T(10)));
  const edited = stored(); edited.distillate.sequence[0].at = T(30);
  assert.ok(Store.mergeBunkerPlanDocs(removed, edited).distillate);
});
check('a plan that never had a removal behaves as before: a line one side has is kept', () => {
  const a = stored(); const b = base();
  assert.ok(Store.mergeBunkerPlanDocs(a, b).distillate); assert.ok(Store.mergeBunkerPlanDocs(b, a).distillate);
  assert.strictEqual(Store.mergeBunkerPlanDocs(b, base()).distillate, null);
});
check('two lines on both sides still merge piece by piece', () => {
  const a = stored(); const b = stored(); b.distillate.sequence[0].at = T(9); b.distillate.sequence[0].targetVolumeM3 = 111;
  assert.strictEqual(Store.mergeBunkerPlanDocs(a, b).distillate.sequence[0].targetVolumeM3, 111);
});
check('the server dates a removal on its own clock, so a slow device clock cannot make it look older than the line', () => {
  const cur = stored();                                   /* line stamped 10:05 by the server */
  const slow = Core.removeDistillateLine(stored(), T(1)); /* the device clock says 10:01 */
  const out = Store.stampPlanChanges(cur, slow, T(40));
  assert.strictEqual(out.distillateRemovedAt, T(40));
  assert.strictEqual(Store.mergeBunkerPlanDocs(cur, out).distillate, null);
});
check('a repeated save of the same removal is not re-dated', () => {
  const cur = Store.mergeBunkerPlanDocs(stored(), Store.stampPlanChanges(stored(), Core.removeDistillateLine(stored(), T(10)), T(40)));
  assert.strictEqual(cur.distillateRemovedAt, T(40));
  assert.strictEqual(Store.stampPlanChanges(cur, { ...cur }, T(50)).distillateRemovedAt, T(40));
});
check('the two stamp functions (core and merge) agree', () => {
  const d = stored().distillate; d.updatedAt = T(6); d.sequence[0].at = T(8); d.addedAt = T(4);
  assert.strictEqual(Core.distillateStamp(d), T(8));
  const removed = Core.removeDistillateLine({ ...stored(), distillate: null }, T(8));
  assert.ok(Store.mergeBunkerPlanDocs(removed, { ...stored(), distillate: d }).distillate === null, 'stamp equal to the marker is not newer');
  d.sequence[0].at = T(9);
  assert.ok(Store.mergeBunkerPlanDocs(removed, { ...stored(), distillate: d }).distillate, 'stamp newer than the marker stays');
});
console.log(failed ? `\nFAILED — ${failed} of ${pass + failed} checks` : `\nPASSED — ${pass} checks`);
process.exit(failed ? 1 : 0);
