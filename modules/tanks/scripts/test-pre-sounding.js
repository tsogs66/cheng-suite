/**
 * Pre-bunkering Sounding: the delivery's own soundings, taken before the first hose is connected.
 *  - the plan, the after-bunkering report and the summary start from them; without them the daily soundings (Monitoring) are used
 *  - a saved plan keeps them
 */
'use strict';
const assert = require('assert');
const Core = require('../public/js/bunkering-core.js');
let pass = 0; let failed = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); } }

const tank = { id: 't1', name: 'NO.1 HFO', fuelGrade: 'hfo', side: 'port', fuelRole: 'storage', tankNo: 1, capacity: 500, capacityM3: 500,
  calibration: {}, calcType: 'doubleInterpManual', soundingMethod: 'doubleInterpManual' };
const mkForm = (reading) => ({ header: {}, rows: { t1: { reading, fuelType: 'hfo', unitValue: 0.98, tempC: 40 } } });
const monitoring = mkForm(10);
const pre = { ...mkForm(60), updatedAt: '2026-11-30T01:00:00Z' };
const bundle = (plan) => ({ vessel: { name: 'T' }, voyage: {}, readings: {}, tanks: { fuel: [tank] }, fuelReport: monitoring, bunkerPlan: plan || null });

check('without a Pre-bunkering Sounding the daily soundings are used', () => {
  assert.strictEqual(Core.preSoundingSource(bundle(null)), monitoring);
  assert.strictEqual(Core.preSoundingSource(bundle({ sequence: [] })), monitoring);
});
check('with one, it is used instead of Monitoring', () => {
  assert.strictEqual(Core.preSoundingSource(bundle({ preSounding: pre })), pre);
});
check('the ROB before bunkering follows it', () => {
  const a = Core.robBeforeBunkering(bundle(null), {}).byTank.get('t1');
  const b = Core.robBeforeBunkering(bundle({ preSounding: pre }), {}).byTank.get('t1');
  assert.ok(a && b && a.weightAirMT !== b.weightAirMT, 'ROB did not change: ' + (a && a.weightAirMT) + ' vs ' + (b && b.weightAirMT));
});
check('a new after-bunkering report starts from it', () => {
  const after = Core.emptyAfterReport(bundle({ preSounding: pre }), {});
  assert.strictEqual(String(after.rows.t1.reading), '60');
});
check('a saved plan keeps it, and a plan without one has none', () => {
  const b = bundle(null);
  assert.deepStrictEqual(Core.normalizePlan(b, { preSounding: pre }, {}).preSounding, pre);
  assert.strictEqual(Core.normalizePlan(b, {}, {}).preSounding, null);
});
console.log(pass + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
