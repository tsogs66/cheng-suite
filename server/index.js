/**
 * ChEng AIO unified gateway
 * - Shell UI at /
 * - Full Tank Chief at /tanks (API /tanks/api/*)
 * - Full Voyage Chief SPA at /voyage
 * - Voyage auth + sync proxied to Python on 127.0.0.1:8787
 */
'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { startVoyageSync, proxyToVoyage } = require('./voyage-sync');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.CHENG_PRO_DATA_DIR || path.join(ROOT, 'data');
process.env.CHENG_PRO_DATA_DIR = DATA_DIR;
process.env.TMS_DATA_DIR = DATA_DIR;

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const SYNC_PORT = Number(process.env.SYNC_PORT || 8787);

// Load Tank Chief after env is set so store picks up DATA_DIR
const tank = require('../modules/tanks/server');

const app = express();
app.use(cors({ origin: true, credentials: true }));
// JSON parsing for shell routes only; tank app has its own. Avoid double-parse on proxied bodies.
app.use((req, res, next) => {
  if (req.path.startsWith('/tanks')) return next();
  if (req.path.startsWith('/api/auth') || req.path.startsWith('/api/admin') ||
      req.path.startsWith('/api/voyage') || req.path.startsWith('/api/voyage-misc') ||
      req.path.startsWith('/api/vessels') ||
      req.path.startsWith('/api/assignments') || req.path.startsWith('/api/health')) {
    return next(); // proxy raw body
  }
  express.json({ limit: '50mb' })(req, res, next);
});

let voyageProxy = null;
let voyageMeta = null;

function requireVoyage(req, res, next) {
  if (!voyageProxy) return res.status(503).json({ error: 'Voyage sync starting' });
  return voyageProxy(req, res);
}

/* Per-user vessel data (license email). Tank module app has its own middleware;
 * shell vessel routes use the same store — scope them here too. */
const { parseScopedEntitlement } = require('./license-scope');
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/shell') && !req.path.startsWith('/api/status')
      && req.path !== '/api/admin/users' && req.path !== '/api/admin/inventory') {
    return next();
  }
  try {
    const store = require('../modules/tanks/server/store');
    const scope = parseScopedEntitlement(req, res);
    if (scope === null) return;
    if (typeof store.runWithUserScope === 'function') {
      return store.runWithUserScope({
        email: scope.email,
        master: scope.master,
        actAs: scope.actAs,
      }, () => next());
    }
  } catch { /* store not ready */ }
  return next();
});

app.get('/api/admin/users', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    if (!store.isMasterScope || !store.isMasterScope()) {
      return res.status(403).json({ error: 'Forbidden — master license required' });
    }
    res.json({ users: store.listUserDatabases() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/admin/inventory', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    const voyageInventory = require('../modules/tanks/server/voyage-inventory');
    if (!store.isMasterScope || !store.isMasterScope()) {
      return res.status(403).json({ error: 'Forbidden — master license required' });
    }
    let licenses = [];
    try {
      const license = require('./license/store');
      licenses = license.listLicenses({});
    } catch (e) {
      licenses = [];
    }
    const users = store.listUserDatabases().map((u) => {
      let vessels = [];
      try {
        vessels = store.runWithUserScope(
          { email: u.emailSlug, master: true, actAs: u.emailSlug },
          () => store.listVessels()
        );
      } catch (_) {
        vessels = [];
      }
      return {
        emailSlug: u.emailSlug,
        vesselCount: u.vesselCount,
        vessels: (vessels || []).map((v) => ({
          id: v.id,
          name: v.name,
          imo: v.imo,
          updatedAt: v.updatedAt,
        })),
      };
    });
    let rootVessels = [];
    try {
      rootVessels = store.runWithUserScope(
        { email: null, master: false, actAs: null },
        () => store.listVessels()
      );
    } catch (_) {
      rootVessels = [];
    }
    const voyageLegs = voyageInventory.listAllVoyageLegs().map((leg) => ({
      ownerSlug: leg.ownerSlug,
      vesselSlug: leg.vesselSlug,
      voyageNo: leg.voyageNo,
      condition: leg.condition,
      updatedAt: leg.updatedAt,
    }));
    res.json({
      licenses,
      users,
      rootVessels: (rootVessels || []).map((v) => ({
        id: v.id,
        name: v.name,
        imo: v.imo,
        updatedAt: v.updatedAt,
      })),
      voyageLegs,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


/* ---------- Combined health ---------- */
app.get('/api/health', async (req, res) => {
  let voyage = null;
  try {
    voyage = await fetch(`http://127.0.0.1:${SYNC_PORT}/api/health`).then((r) => r.json());
  } catch (e) {
    voyage = { ok: false, error: e.message };
  }
  let tanks = null;
  try {
    const store = require('../modules/tanks/server/store');
    /* Same numbers /api/sync/ping reports, from the tank module itself: one
       /api/health call should answer "can this box take a chunked push?" for
       both modules, not just Voyage. */
    tanks = {
      ok: true,
      activeVesselId: store.getActiveVesselId(),
      vesselCount: store.listVessels().length,
      dataDir: store.DATA_DIR,
      ...tank.syncCapabilities(),
    };
  } catch (e) {
    tanks = { ok: false, error: e.message };
  }
  res.json({
    ok: true,
    product: 'cheng-aio',
    version: require('../package.json').version,
    modules: { voyage, tanks },
    time: new Date().toISOString(),
  });
});

/* Shell-friendly vessel list from tank store (shared ship folders).
 * License-email scope is applied by the middleware above (same plane as /tanks/api). */
app.get('/api/status', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json({
      settings: store.getSettings(),
      vessels: store.listVessels(),
      activeVesselId: store.getActiveVesselId(),
      voyageSync: !!voyageMeta,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/shell/vessels', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json({
      vessels: store.listVessels(),
      activeVesselId: store.getActiveVesselId(),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/shell/vessels/active', express.json(), (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json(store.setActiveVessel(req.body?.id || null));
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

app.post('/api/shell/vessels', express.json(), (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    const vessel = store.createVessel(req.body || {});
    res.status(201).json(vessel);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/shell/vessels/:id', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    const bundle = store.getVesselBundle(req.params.id);
    res.json({ vessel: bundle.vessel, assets: bundle.assets, meta: bundle.meta });
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

app.put('/api/shell/vessels/:id', express.json(), (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json(store.updateVesselDetails(req.params.id, req.body || {}));
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

app.put('/api/shell/vessels/:id/assets', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json(store.saveVesselPart(req.params.id, 'assets', req.body || {}));
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

app.delete('/api/shell/vessels/:id', (req, res) => {
  try {
    const store = require('../modules/tanks/server/store');
    res.json(store.deleteVessel(req.params.id));
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

/**
 * Disk mirror for the Windows/Electron license entitlement.
 * Chromium scopes localStorage to host:port — if the desktop loopback port ever
 * changes, browser storage looks empty. Keep a copy under CHENG_PRO_DATA_DIR so
 * the shell can restore activation after relaunch / update.
 */
function localLicensePath() {
  return path.join(DATA_DIR, 'desktop-license.json');
}

app.get('/api/shell/local-license', (req, res) => {
  try {
    const p = localLicensePath();
    if (!fs.existsSync(p)) return res.json({ ok: true, entitlement: null });
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    res.json({
      ok: true,
      entitlement: raw && raw.entitlement ? raw.entitlement : null,
      deviceId: raw && raw.deviceId ? raw.deviceId : null,
      savedAt: raw && raw.savedAt ? raw.savedAt : null,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/shell/local-license', express.json({ limit: '256kb' }), (req, res) => {
  try {
    const entitlement = req.body && req.body.entitlement ? req.body.entitlement : null;
    const deviceId = req.body && req.body.deviceId ? String(req.body.deviceId) : null;
    const p = localLicensePath();
    if (!entitlement) {
      try { fs.unlinkSync(p); } catch { /* ignore missing */ }
      return res.json({ ok: true, cleared: true });
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      p,
      JSON.stringify({
        entitlement,
        deviceId,
        savedAt: new Date().toISOString(),
      }, null, 2),
      'utf8'
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * Disk mirror for Voyage Backup → Server Sync credentials (URL + token).
 * Same origin-wipe class as the license: Chromium localStorage is host:port scoped.
 */
function localSyncCredsPath() {
  return path.join(DATA_DIR, 'desktop-sync-creds.json');
}

app.get('/api/shell/local-sync-creds', (req, res) => {
  try {
    const p = localSyncCredsPath();
    if (!fs.existsSync(p)) return res.json({ ok: true, credentials: null });
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    res.json({
      ok: true,
      credentials: raw && raw.credentials ? raw.credentials : null,
      savedAt: raw && raw.savedAt ? raw.savedAt : null,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/shell/local-sync-creds', express.json({ limit: '256kb' }), (req, res) => {
  try {
    const credentials = req.body && req.body.credentials ? req.body.credentials : null;
    const p = localSyncCredsPath();
    if (!credentials || typeof credentials !== 'object') {
      try { fs.unlinkSync(p); } catch { /* ignore missing */ }
      return res.json({ ok: true, cleared: true });
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      p,
      JSON.stringify({
        credentials,
        savedAt: new Date().toISOString(),
      }, null, 2),
      'utf8'
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* Tank peer sync at gateway root — Android/clients often use http://host:8080 without /tanks */
const { requireSyncAuth: requireGatewaySyncAuth } = require('./license-scope');
function forwardTankApi(req, res, next) {
  tank.app(req, res, next);
}

app.get('/api/sync/export', requireGatewaySyncAuth, forwardTankApi);
app.get('/api/sync/ping', forwardTankApi);
app.post('/api/sync/import', express.json({ limit: '50mb' }), requireGatewaySyncAuth, forwardTankApi);
app.post('/api/sync/probe', express.json({ limit: '1mb' }), requireGatewaySyncAuth, forwardTankApi);
app.post('/api/sync/pull', express.json({ limit: '1mb' }), requireGatewaySyncAuth, forwardTankApi);
app.post('/api/sync/push', express.json({ limit: '50mb' }), requireGatewaySyncAuth, forwardTankApi);
/* Live sync with another device on the same Wi-Fi/hotspot: the tank module answers, authenticated by its own pairing tokens. */
app.all('/api/lan/*', forwardTankApi);

/* Per-user license seats (yearly / lifetime, 60-day grace) */
const { mountLicenseRoutes } = require('./license/routes');
mountLicenseRoutes(app);

app.get('/js/license-config.js', (req, res) => {
  const raw = (process.env.LICENSE_SERVER_URL || process.env.CHENG_LICENSE_API || '').replace(/\/$/, '');
  let api = '';
  if (raw) {
    api = /\/api\/license$/i.test(raw) ? raw : `${raw}/api/license`;
  }
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'no-store');
  res.send(`window.CHENG_LICENSE_API=${JSON.stringify(api)};\n`);
});

/* Voyage Chief auth + sync + admin (full Python stack) */
app.use('/api/auth', requireVoyage);
app.use('/api/admin', requireVoyage);
app.use('/api/voyage', requireVoyage);
app.use('/api/voyage-misc', requireVoyage);
/* Live sync: pairing and presence for Voyage Chief devices on the same Wi-Fi/hotspot. */
app.use('/api/voyage-lan', requireVoyage);
app.use('/api/assignments', requireVoyage);
app.use('/api/vessels', requireVoyage);

/* Full Tank Chief */
/* Text files of the three programs: gzip, and "not modified" for a frame that opens the same page again (see static-gzip.js). */
{
  const { staticGzip } = require('./static-gzip');
  const tanksPublic = path.join(ROOT, 'modules', 'tanks', 'public');
  app.use(staticGzip([
    { prefix: '/voyage', dir: path.join(ROOT, 'modules', 'voyage', 'www') },
    { prefix: '/tanks', dir: tanksPublic },
    { prefix: '/embedded', dir: path.join(tanksPublic, 'embedded') },
    { prefix: '/', dir: path.join(ROOT, 'apps', 'web') },
  ]));
}

app.use('/tanks', tank.app);

/* LocalApi (and older clients) fetch /embedded/* from site root; Tank serves it under /tanks. */
app.use('/embedded', express.static(path.join(ROOT, 'modules', 'tanks', 'public', 'embedded'), {
  etag: false,
  maxAge: 0,
}));

/* Full Voyage Chief SPA */
const voyageWww = path.join(ROOT, 'modules', 'voyage', 'www');
app.use('/voyage', express.static(voyageWww, {
  etag: false,
  maxAge: 0,
  setHeaders(res, filePath) {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));
app.get('/voyage', (req, res) => res.redirect('/voyage/'));
app.get('/voyage/*', (req, res, next) => {
  if (path.extname(req.path)) return next();
  res.sendFile(path.join(voyageWww, 'index.html'));
});

/* ChEng AIO shell */
const webRoot = path.join(ROOT, 'apps', 'web');
app.use(express.static(webRoot, {
  etag: false,
  maxAge: 0,
  setHeaders(res, filePath) {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));

app.get('*', (req, res, next) => {
  if (
    req.path.startsWith('/api/') ||
    req.path.startsWith('/tanks') ||
    req.path.startsWith('/voyage') ||
    req.path === '/license-admin' ||
    req.path === '/license-admin.html'
  ) {
    return next();
  }
  res.sendFile(path.join(webRoot, 'index.html'));
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Server error' });
});

async function boot() {
  console.log(`ChEng AIO data directory: ${DATA_DIR}`);
  try {
    voyageMeta = await startVoyageSync({ port: SYNC_PORT, chengDataDir: DATA_DIR });
    voyageProxy = proxyToVoyage(voyageMeta.port);
    console.log(`Voyage sync+auth ready on 127.0.0.1:${voyageMeta.port}`);
  } catch (e) {
    console.error('Failed to start voyage sync:', e.message);
    console.error('Voyage module will be unavailable until Python sync starts.');
  }

  /* The Windows app keeps its whole server on 127.0.0.1, so a phone could never reach it. Live sync gets its own
     small listener on the network that answers ONLY what another paired device calls (hello, pair, status, vessel,
     apply) — everything else, and the local control routes, stay on loopback. */
  function startLanListener(mainPort) {
    if (HOST !== '127.0.0.1' && HOST !== 'localhost') return; /* already reachable: the main server answers */
    try {
      const peerPath = /^\/api\/lan\/((hello|pair|status|ask|apply|plan)$|vessel\/)/;
      const lanApp = express();
      lanApp.disable('x-powered-by');
      lanApp.use((req, res, next) => {
        if (!peerPath.test(req.path) || req.path === '/api/lan/pair/start') return res.status(404).json({ error: 'Not found' });
        return next();
      });
      lanApp.use('/api/lan', express.json({ limit: '50mb' }));
      lanApp.all('/api/lan/*', forwardTankApi);
      const want = Number(process.env.LAN_PORT) || 47617;
      const bind = (port, retry) => {
        const ls = lanApp.listen(port, '0.0.0.0', () => {
          console.log(`  Live sync (Wi-Fi): 0.0.0.0:${ls.address().port} (paired devices only)`);
          try { tank.lanSync.setPort(ls.address().port, '0.0.0.0'); } catch (_) { /* optional */ }
        });
        ls.on('error', (e) => {
          if (retry && e && e.code === 'EADDRINUSE') bind(0, false);
          else console.warn('Live sync listener not started:', e && e.message);
        });
      };
      bind(want, true);
    } catch (e) { console.warn('Live sync listener not started:', e && e.message); }
  }

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(PORT, HOST, () => {
      const base = `http://${HOST}:${s.address().port}`;
      console.log(`ChEng AIO listening on ${base}`);
      try { tank.lanSync.setPort(s.address().port, HOST); } catch (_) { /* live sync is optional */ }
      startLanListener(s.address().port);
      console.log(`  Shell:         ${base}/`);
      console.log(`  Tanks:         ${base}/tanks/`);
      console.log(`  Voyage:        ${base}/voyage/`);
      console.log(`  License admin: ${base}/license-admin`);
      resolve(s);
    });
    s.on('error', reject);
  });

  const shutdown = () => {
    if (voyageMeta?.child) {
      try { voyageMeta.child.kill('SIGTERM'); } catch { /* ignore */ }
    }
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

if (require.main === module) {
  boot().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { app, boot };
