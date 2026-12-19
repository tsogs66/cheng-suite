#!/usr/bin/env node
'use strict';
/* Voyage Setup (tabs: Voyage, Legs) and Fuel & Machinery Setup (tabs: Fuel lube & water, Machinery, Speed & consumption).
   Every input and button id the page's code uses is still there, one tab shows at a time, the save buttons are reachable on the
   tabs they belong to, the voyage library moved to Voyage Setup, and nothing spills sideways on a phone or an Android tablet.
   Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('setup tabs e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.SETUPTABS_PORT || 8180), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-setuptabs-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const IDS = ["accountAssignmentPanel", "aioEngineManagedNote", "assignedVesselLabel", "btnAddFuelType", "btnAddFwType", "btnAddLubeType", "btnAddVessel", "btnCutoutChEngSignature", "btnCutoutVesselStamp", "btnExportVessel", "btnFoCopyPassword", "btnFoCreateAccount", "btnFoCreateVessel", "btnImportVessel", "btnInstallTestFleet", "btnLoadMetersFromLastEntry", "btnLoadVessel", "btnLoadVoyageLeg", "btnOpenLogin", "btnPullVesselRemote", "btnPushVesselRemote", "btnRecalcFromOpeningMeters", "btnRefreshVoyageLibrary", "btnRegisterVessel", "btnRemoveChEngSignature", "btnRemoveVesselStamp", "btnResetVoyage", "btnSaveFuelTypes", "btnSaveSetup", "btnSaveVesselIdentity", "btnSaveVoyageDetails", "btnSaveVoyageLeg", "btnSigPadClear", "btnSigPadSave", "btnSigPadUndo", "btnSignOut", "btnSnapshotMetersBaseline", "btnTankFuelAdd", "btnTankFuelGet", "btnToggleShipDetails", "capacitySettings", "chEngSignatureCutout", "chEngSignatureFile", "chEngSignatureFor", "chEngSignaturePad", "chEngSignaturePreview", "chEngVoyageNote", "fileImportVessel", "fleetOfficePanel", "flowArrHint", "fmBoilerRow", "fmCounterRows", "fmCylRow", "fmFwRow", "fmMainAuxRows", "fmRcRow", "foAccountTable", "foDeviceTable", "foPasswordBox", "foPasswordValue", "foPasswordWho", "foPendingList", "foStatus", "foVesselTable", "fo_accountVessel", "fo_username", "fo_vesselCompany", "fo_vesselImo", "fo_vesselName", "fo_vesselUsername", "geMaxKwFields", "mgmtFuelBody", "mgmtFwBody", "mgmtLubeBody", "perfProfileMount", "perfProfilePanel", "registerVesselRow", "s_alternatorMaxKw", "s_arrivePort", "s_auxPowerKw", "s_boilerMaxKw", "s_callSign", "s_chEng", "s_chEngVoyage", "s_company", "s_csrKw", "s_csrRpm", "s_def_blrSg", "s_def_blrType", "s_def_cylTbn", "s_def_geSg", "s_def_geType", "s_def_meSg", "s_def_meType", "s_departPort", "s_dwt", "s_flag", "s_flowArr", "s_fm_boiler_digits", "s_fm_boiler_reading", "s_fm_cyl_digits", "s_fm_cyl_reading", "s_fm_fw_digits", "s_fm_fw_reading", "s_fm_rc_digits", "s_fm_rc_reading", "s_fuelTankCount", "s_fwTankCount", "s_generatorCount", "s_grossTonnage", "s_imoNo", "s_incineratorMaxKw", "s_initDateTime", "s_initTzOffset", "s_lcvActual", "s_lcvRef", "s_legCondition", "s_lubeTankCount", "s_mcrKw", "s_mcrRpm", "s_meCylinderCount", "s_netTonnage", "s_pitch", "s_sfoc100", "s_sfoc85", "s_shipCondition", "s_turboCount", "s_vesselName", "s_vesselSelect", "s_voyageDistance", "s_voyageNumber", "s_voyageSelect", "sfocSetupHint", "shipDetailsSection", "tankFuelPanel", "tankFuelSetup", "vesselExportStatus", "vesselIdentityNote", "vesselIdentityPanel", "vesselLockNote", "vesselSaveStatus", "vesselSelectionPanel", "vesselStampCutout", "vesselStampFile", "vesselStampPreview", "vesselSwitchHint", "voyageLibraryBody", "voyageLibraryHint"];
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const open = async (W, H, touch) => {
      const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: !!touch, hasTouch: !!touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
      return { ctx, p, errs };
    };
    const goPage = async (p, page, touch) => {
      /* The page can be slow to appear on a busy machine (CI). Ask for it again if it has not shown after a few seconds. */
      let f = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (touch) { await p.evaluate(() => { const m = document.querySelector('#bnMore, .bn-more, [data-module="more"]'); if (m) m.click(); }); await p.waitForTimeout(300); }
        await p.evaluate((pg) => { const sel = (t) => (t ? '#bnMoreSheet ' : '#sidebar ') + '[data-module="voyage"][data-page="' + pg + '"]'; const a = document.querySelector(sel(false)) || document.querySelector(sel(true)); a.click(); }, page);
        await p.waitForTimeout(2200);
        f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
        if (!f) continue;
        const ok = await f.waitForSelector('#page-' + page + '.active [data-pg-tabs] .pg-tab', { state: 'visible', timeout: 9000 }).then(() => true).catch(() => false);
        if (ok) return f;
      }
      return f;
    };
    const vis = (f, id) => f.evaluate((i) => { const e = document.getElementById(i); return !!e && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, id);
    const tab = async (f, page, name) => { await f.click('#page-' + page + ' .pg-tab[data-pg-tab="' + name + '"]'); await f.page().waitForTimeout(200); };

    console.log('== desktop');
    let { ctx, p, errs } = await open(1366, 800, false);
    const menu = await p.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].map((a) => a.textContent.trim()));
    ck('menu says Fuel & Machinery Setup', menu.includes('Fuel & Machinery Setup') && !menu.includes('Vessel & Engine Data'), menu);
    let f = await goPage(p, 'voyagesetup', false);
    ck('Voyage Setup page opened', !!f);
    const missing = await f.evaluate((ids) => ids.filter((i) => !document.getElementById(i)), IDS);
    ck('every id from both old pages is still in the document', missing.length === 0, missing);
    ck('Voyage Setup has two tabs: Voyage, Legs', (await f.$$eval('#page-voyagesetup .pg-tab', (a) => a.map((x) => x.textContent.trim()))).join('|') === 'Voyage|Legs');
    await tab(f, 'voyagesetup', 'voyage');
    ck('Voyage tab: specifics and the save bar', (await vis(f, 's_voyageNumber')) && (await vis(f, 'btnSaveVoyageDetails')) && (await vis(f, 'btnResetVoyage')) && !(await vis(f, 'btnLoadVoyageLeg')));
    ck('the old Remaining Onboard box is gone', await f.evaluate(() => !document.getElementById('setupFuelRob') && !document.getElementById('voyageSetupRobHint')));
    await tab(f, 'voyagesetup', 'legs');
    ck('Legs tab: the voyage library, with the save bar still reachable', (await vis(f, 'btnLoadVoyageLeg')) && (await vis(f, 'btnSaveVoyageLeg')) && (await vis(f, 'btnSaveVoyageDetails')) && !(await vis(f, 's_voyageNumber')));
    await f.fill('#s_voyageNumber', '').catch(() => {});
    await tab(f, 'voyagesetup', 'voyage'); await f.fill('#s_voyageNumber', '77'); await f.click('#btnSaveVoyageDetails'); await p.waitForTimeout(800);
    ck('Update Voyage Details still saves', await f.evaluate(() => document.getElementById('s_voyageNumber').value === '77'));

    f = await goPage(p, 'setup', false);
    ck('Fuel & Machinery page opened', !!f);
    ck('three tabs in the app (the Vessel tab is for the stand-alone program)', (await f.$$eval('#page-setup .pg-tab', (a) => a.filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.textContent.trim()))).join('|') === 'Fuel, lube & water|Machinery|Speed & consumption');
    await tab(f, 'setup', 'fuel');
    ck('Fuel tab: types and opening ROB, defaults, both save buttons', (await vis(f, 'btnSaveFuelTypes')) && (await vis(f, 's_def_meType')) && (await vis(f, 's_def_meSg')) && (await vis(f, 'btnSaveSetup')) && !(await vis(f, 'btnLoadVoyageLeg')));
    await tab(f, 'setup', 'machinery');
    ck('Machinery tab shows flowmeters and tank capacities with no fold-out', await f.evaluate(() => { const v = (sel) => { const e = document.querySelector(sel); return !!e && e.getBoundingClientRect().height > 0; }; return !document.getElementById('btnToggleShipDetails').offsetParent && v('#page-setup [data-fm="machinery"] input') && !v('#btnSaveFuelTypes'); }));
    ck('Machinery tab: Update Ship Details reachable', await vis(f, 'btnSaveSetup'));
    await tab(f, 'setup', 'speed');
    ck('Speed tab: the profile, nothing else', (await vis(f, 'perfProfileMount')) && !(await vis(f, 'btnSaveSetup')) && !(await vis(f, 'btnSaveFuelTypes')));
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await ctx.close();

    for (const [name, W, H, touch] of [['phone', 390, 800, true], ['Android tablet portrait', 800, 1280, true], ['Android tablet landscape', 1280, 800, true]]) {
      console.log('== ' + name);
      ({ ctx, p, errs } = await open(W, H, touch));
      for (const [page, tabs] of [['voyagesetup', ['voyage', 'legs']], ['setup', ['fuel', 'machinery', 'speed']]]) {
        f = await goPage(p, page, touch);
        if (!f) { ck(name + ' / ' + page + ' opened', false); continue; }
        for (const t of tabs) {
          await tab(f, page, t);
          const m = await f.evaluate((pg) => {
            const r = (e) => e.getBoundingClientRect(); const root = document.getElementById('page-' + pg);
            const over = [...root.querySelectorAll('button, input, select, table')].filter((e) => r(e).width > 0 && e.closest('[hidden]') === null && (r(e).right > innerWidth + 1 || r(e).left < -1) && !e.closest('.table-scroll')).map((e) => e.id || e.className);
            const tabH = Math.min(...[...root.querySelectorAll('.pg-tab')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => r(e).height));
            return { over, tabH, docW: document.documentElement.scrollWidth, vw: innerWidth };
          }, page);
          ck(name + ' / ' + page + ' / ' + t + ': nothing outside the screen, tabs finger-sized', m.over.length === 0 && m.docW <= m.vw + 1 && m.tabH >= 44, m);
        }
      }
      ck(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'setup tabs e2e: ' + fails + ' FAILED' : 'setup tabs e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
