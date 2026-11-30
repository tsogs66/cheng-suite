/**
 * Bunker Summary → Voyage receipts: one receipt per tank that took fuel, with the delivery note's figures.
 */
'use strict';
const assert = require('assert');
const Core = require('../public/js/bunkering-core.js');
let pass = 0; let failed = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); } }

const mk = (id, name, grade, cap) => ({ id, name, fuelGrade: grade, side: 'port', fuelRole: 'storage', tankNo: 1, capacity: cap, capacityM3: cap,
  calibration: {}, calcType: 'doubleInterpManual', soundingMethod: 'doubleInterpManual' });
const tanks = [mk('t1', 'NO.1 HFO', 'hfo', 500), mk('t2', 'NO.2 HFO', 'hfo', 500), mk('t3', 'MGO TANK', 'mgo', 100)];
const rowsBefore = { t1: { reading: 10, fuelType: 'hfo', unitValue: 0.98, tempC: 40 }, t2: { reading: 10, fuelType: 'hfo', unitValue: 0.98, tempC: 40 }, t3: { reading: 10, fuelType: 'mdo', unitValue: 0.85, tempC: 40 } };
const rowsAfter = { t1: { ...rowsBefore.t1, reading: 200 }, t2: { ...rowsBefore.t2 }, t3: { ...rowsBefore.t3, reading: 50 } };
const bundle = { vessel: { name: 'T' }, voyage: {}, readings: {}, tanks: { fuel: tanks }, fuelReport: { header: {}, rows: rowsBefore }, bunkerAfter: { header: {}, rows: rowsAfter, updatedAt: '2026-11-30T00:00:00Z' } };
const after = Core.computeAfterBunkering(bundle, bundle.bunkerAfter, {});
const summary = {
  port: 'Fujairah', supplier: 'Acme Bunkers', bdnNumber: 'BDN-1001', events: { pumpStop: { date: '2026-11-29', time: '14:30' } },
  bdn: { fuelType: 'hfo', quantityMT: '400', sulphurPercent: '0.49', density15: '0.9910', lcv: '40.5', viscosity: '380' },
  bdn2: { fuelType: 'mdo', quantityMT: '30', sulphurPercent: '0.09', density15: '0.8500', lcv: '', viscosity: '5', number: 'BDN-1002' },
};
const out = Core.bunkerReceiptsFromSummary(bundle, summary, after);

check('only tanks that took fuel get a receipt', () => {
  assert.deepStrictEqual(out.receipts.map((r) => r.tankId).sort(), ['t1', 't3']);
});
check('the quantity is what the tank gained', () => {
  const r = out.receipts.find((x) => x.tankId === 't1');
  assert.ok(r.qty > 100, 'qty ' + r.qty);
});
check('each tank takes the delivery note of its grade', () => {
  const a = out.receipts.find((x) => x.tankId === 't1'); const b = out.receipts.find((x) => x.tankId === 't3');
  assert.strictEqual(a.bdnNo, 'BDN-1001'); assert.strictEqual(b.bdnNo, 'BDN-1002');
  assert.strictEqual(a.viscosity, 380); assert.strictEqual(b.viscosity, 5);
});
check('supplier, port and the pumping date come from the summary; density is in kg/m3', () => {
  const a = out.receipts[0];
  assert.strictEqual(a.company, 'Acme Bunkers'); assert.strictEqual(a.location, 'Fujairah');
  assert.strictEqual(a.date, '2026-11-29'); assert.strictEqual(a.time, '14:30');
  assert.strictEqual(Math.round(a.density15), 991);
});
check('a missing BDN number or pumping date is reported', () => {
  const o = Core.bunkerReceiptsFromSummary(bundle, { ...summary, bdnNumber: '', events: {}, date: '' }, after);
  assert.ok(o.problems.some((p) => /B\.D\.N\. number/.test(p)));
  assert.ok(o.problems.some((p) => /pumping date/.test(p)));
});
console.log(pass + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
