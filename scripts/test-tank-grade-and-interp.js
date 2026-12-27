/* 1. The double interpolation button belongs to a tank added without a calibration table; once the calibration setup
      holds a table, the tank is worked from it.
   2. A fuel grade chosen on the tank's setup page decides residual / distillate, whatever the tank's name says. */
const assert = require('assert');
const calc = require('../modules/tanks/server/calc.js');
const FR = require('../modules/tanks/public/js/fuel-report-core.js');
const fs = require('fs');

const bare = { id: 'a', name: 'NEW TANK', calcType: 'doubleInterpManual', soundingMethod: 'doubleInterpManual', volumeCurve: { x: [0], v: [0] }, trimGrid: [], listGrid: [] };
assert.strictEqual(calc.isDoubleInterpManualTank(bare), true, 'no table: double interpolation applies');
assert.strictEqual(calc.usesDirectM3Input(bare), true);
const withCurve = { ...bare, volumeCurve: { x: [0, 100, 200], v: [0, 5, 12] } };
assert.strictEqual(calc.isDoubleInterpManualTank(withCurve), false, 'a volume curve in the setup: no double interpolation');
assert.strictEqual(calc.usesDirectM3Input(withCurve), false, 'and the reading is a level again');
const withGrid = { ...bare, trimGrid: [[0, 1, 2], [3, 4, 5]] };
assert.strictEqual(calc.isDoubleInterpManualTank(withGrid), false, 'a filled trim grid: no double interpolation');
assert.strictEqual(calc.isDoubleInterpManualTank({ calcType: 'direct', volumeCurve: { x: [0], v: [0] } }), false);
assert.strictEqual(calc.usesDirectM3Input({ calcType: 'gaugeDirect' }), true, 'gauge m3 tanks are unchanged');
/* the copy the browser loads agrees */
const src = fs.readFileSync(require.resolve('../modules/tanks/public/js/calc.js'), 'utf8');
assert.ok(/function tankHasCalibrationTable/.test(src) && /return !tankHasCalibrationTable\(tank\)/.test(src), 'public calc.js has the same rule');

const named = { id: 'b', name: 'NO.2 MDO STORAGE TANK', category: 'fuel', fuelGrade: 'hfo' };
assert.strictEqual(FR.sectionForTank(named), 'do', 'by name it is distillate');
assert.strictEqual(FR.sectionForTank({ ...named, fuelGrade: 'hfo', fuelGradeLocked: true }), 'fuel', 'chosen as residual it is residual');
assert.strictEqual(FR.defaultFuelType({ ...named, fuelGrade: 'hfo', fuelGradeLocked: true }), 'hfo');
const hfoNamed = { id: 'c', name: 'NO.3 H.F.O. TANK (P)', category: 'fuel', fuelGrade: 'mgo', fuelGradeLocked: true };
assert.strictEqual(FR.sectionForTank(hfoNamed), 'do', 'chosen as distillate it is distillate');
/* a grade chosen on the setup page wins over the fuel the Monitoring row still carries (the sync on reload used to undo it) */
for (const [fromT, toGrade, toT] of [['hfo', 'mdo', 'mdo'], ['mdo', 'hfo', 'hfo']]) {
  const tk = { id: 'g', name: 'TANK', category: 'fuel', fuelGrade: toGrade, fuelGradeLocked: true };
  const form = { rows: { g: { fuelType: fromT, section: 'do' } } };
  const ch = FR.applyCarriedFuelGrades({ tanks: { fuel: [tk] } }, form);
  assert.strictEqual(tk.fuelGrade, toGrade, 'the chosen grade stays (' + fromT + ' -> ' + toGrade + ')');
  assert.strictEqual(form.rows.g.fuelType, toT, 'the row follows the tank');
  assert.ok(!form.rows.g.section, 'the old pin is released');
  assert.ok(ch.form && !ch.tanks, 'only the form is rewritten');
}
for (const f of ['modules/tanks/public/js/store-core.js', 'server/store.js']) {
  const t = fs.readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  assert.ok(/'fuelGrade'/.test(t) && /fuelGradeLocked/.test(t), f + ' keeps the grade sent with the calibration');
}
/* the carried-fuel sync names the tanks it changed, and saves only those tanks (never the whole tank book) */
{
  const tk = [{ id: 'x', name: 'NO.1 TANK', category: 'fuel', fuelGrade: 'hfo' }, { id: 'y', name: 'NO.2 TANK', category: 'fuel', fuelGrade: 'hfo' }];
  const ch = FR.applyCarriedFuelGrades({ tanks: { fuel: tk } }, { rows: { x: { fuelType: 'lsmgo' }, y: { fuelType: 'hfo' } } });
  assert.deepStrictEqual(ch.tankIds, ['x'], 'only the tank whose grade changed is named');
  assert.strictEqual(tk[0].fuelGrade, 'lsmgo');
  const appSrc = fs.readFileSync(require('path').join(__dirname, '..', 'modules/tanks/public/js/app.js'), 'utf8');
  const frSrc = fs.readFileSync(require('path').join(__dirname, '..', 'modules/tanks/public/js/fuel-report.js'), 'utf8');
  assert.ok(/persistTankGrades\(changed\.tankIds\)/.test(appSrc) && /persistTankGrades\(gradesChanged\.tankIds\)/.test(frSrc), 'both writers save per tank');
  assert.ok(!/persistPart\('tanks', bundle\.tanks\)/.test(appSrc) && !/persistPart\('tanks', bundle\.tanks\)/.test(frSrc), 'neither sends the whole tank book');
}
/* a device with an old copy changes one tank's grade: another tank's calibration saved by another device survives */
{
  const os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-stale-'));
  process.env.CHENG_PRO_DATA_DIR = dir; process.env.TMS_DATA_DIR = dir;
  const store = require('../modules/tanks/server/store');
  store.ensureDirs();
  store.createVessel({ id: 't', name: 'T', tanks: { fuel: [{ id: 'a', name: 'NO.1 TANK', category: 'fuel', fuelGrade: 'hfo', capacity: 100 }, { id: 'b', name: 'NO.2 TANK', category: 'fuel', fuelGrade: 'hfo', capacity: 100 }], lube: [], misc: [], water: [] }, readings: {} });
  store.updateCalibration('t', 'a', { capacity: 555 });            // device A edits tank a
  store.updateCalibration('t', 'b', { fuelGrade: 'mgo' });          // stale device B changes only tank b's grade
  const book = store.getVesselBundle('t').tanks.fuel;
  assert.strictEqual(book.find((t) => t.id === 'a').capacity, 555, 'the other tank keeps what device A saved');
  assert.strictEqual(book.find((t) => t.id === 'b').fuelGrade, 'mgo', 'the grade is saved');
  fs.rmSync(dir, { recursive: true, force: true });
}
/* a saved sheet row made before the grade was changed on setup follows the setup grade (list and grade totals agree) */
{
  const tk = [{ id: 'x', name: 'NO.3 H.F.O. TK (S)', category: 'fuel', fuelGrade: 'hfo', fuelGradeLocked: true, capacity: 100 }];
  const stale = { rows: { x: { fuelType: 'lsmgo', section: 'fuel' } } };
  const norm = FR.normalizeForm({ tanks: { fuel: tk } }, stale);
  assert.strictEqual(norm.rows.x.fuelType, 'hfo', 'row fuel follows the setup grade');
  assert.ok(!norm.rows.x.section, 'the old pin is released');
  assert.strictEqual(FR.sectionForRow(tk[0], norm.rows.x), 'fuel');
  tk[0].fuelGradeLocked = false;
  const kept = FR.normalizeForm({ tanks: { fuel: tk } }, stale);
  assert.strictEqual(kept.rows.x.fuelType, 'lsmgo', 'a grade never set on setup leaves the row alone');
}
console.log('tank grade / double interpolation: ok');
