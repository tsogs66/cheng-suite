#!/usr/bin/env node
// Builds the river and channel layer of the route map from OpenStreetMap (ODbL 1.0, (c) OpenStreetMap contributors):
//   the waterways ships use near the large and medium ports of the World Port Index: rivers and canals tagged ship=yes or CEMT class IV and up
//   or 100 m wide and more, and fairways.  -> data/map/detail-waterways.json (lines simplified with Douglas-Peucker, integers in 1/Q degree, delta-encoded)
// The raw answers are kept in data/map/source/osm/ (ignored by git), so a second run only asks for what is missing.
// Usage: node scripts/build-osm-waterways.js [--only "ANTWERP,NEW ORLEANS"] [--sizes L,M] [--out file]
// The public Overpass server is asked politely: one box at a time, a pause between boxes, a longer one after an error.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HOST = process.env.OVERPASS || 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
const CACHE = path.join(root, 'data/map/source/osm'); fs.mkdirSync(CACHE, { recursive: true });
const OUT = arg('--out', path.join(root, 'data/map/detail-waterways.json'));
const SIZES = arg('--sizes', 'L,M').split(',');
const ONLY = arg('--only', '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const Q = 10000, TOL = 0.0004;
const ports = JSON.parse(fs.readFileSync(path.join(root, 'data/ports/ports.json'), 'utf8')); const list = (ports.ports || ports)
  .filter((p) => SIZES.includes(p.size) && (!ONLY.length || ONLY.includes(String(p.name).toUpperCase())));
// one box per port (large ports a wider one), then boxes that touch are joined while they stay small enough to ask for in one go
let boxes = list.map((p) => { const r = p.size === 'L' ? 0.45 : 0.28; return [p.lat - r, p.lon - r, p.lat + r, p.lon + r]; });
const MAXSIDE = 2.0; let joined = true;
while (joined) {
  joined = false;
  outer: for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) {
      const u = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      if (u[2] - u[0] <= MAXSIDE && u[3] - u[1] <= MAXSIDE) { boxes[i] = u; boxes.splice(j, 1); joined = true; break outer; }
    }
  }
}
/* the rivers and ship channels that run well beyond their port (deep-draught traffic goes far up them): boxes [south, west, north, east] */
const CORRIDORS = [
  [28.6, -90.3, 29.7, -88.9], [29.6, -91.6, 30.7, -89.8], /* Mississippi: Southwest Pass, the delta and the river up to Baton Rouge */
  [29.2, -95.3, 29.8, -94.5], /* Galveston - Houston ship channel */
  [49.2, -0.4, 49.7, 1.4], /* Seine to Rouen */ [44.7, -1.3, 45.7, -0.3], /* Gironde */
  [51.2, 3.3, 51.5, 4.5], /* Scheldt to Antwerp */ [51.7, 3.8, 52.1, 4.6], /* Nieuwe Waterweg and Rotterdam */
  [53.4, 8.2, 54.1, 10.1], /* Elbe to Hamburg */ [53.0, 8.3, 53.8, 8.9], /* Weser to Bremen */ [53.8, 9.0, 54.4, 10.2], /* Kiel Canal */
  [51.3, 0.0, 51.7, 1.5], /* Thames estuary */ [53.4, -0.7, 53.8, 0.3], /* Humber */
  [38.7, -75.6, 40.2, -74.6], /* Delaware */ [37.0, -76.6, 37.5, -75.9], /* Chesapeake mouth */
  [45.3, -73.8, 47.2, -70.2], /* St Lawrence: Quebec - Montreal */
  [45.9, -124.1, 46.3, -122.7], /* Columbia */
  [-34.6, -58.6, -32.4, -57.5], /* Rio de la Plata, lower Parana */ [-33.4, -60.9, -32.6, -59.5],
  [31.2, 119.2, 32.2, 121.9], /* Yangtze: Shanghai to Nanjing */ [22.2, 113.2, 23.2, 114.4], /* Pearl River */
  [29.8, 32.2, 31.4, 32.7], /* Suez Canal */ [8.8, -80.0, 9.5, -79.4] /* Panama Canal */
];
if (!ONLY.length) CORRIDORS.forEach((b) => boxes.push(b.slice()));
boxes = boxes.map((b) => b.map((v) => Math.round(v * 1000) / 1000));
console.log(list.length + ' ports -> ' + boxes.length + ' boxes');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const query = (b) => `[out:json][timeout:180];(way["waterway"~"^(river|canal)$"]["ship"="yes"](${b});way["waterway"~"^(river|canal)$"]["CEMT"~"^(IV|V|VI|[4-7])"](${b});way["waterway"~"^(river|canal)$"]["width"~"^[0-9]{3,}"](${b});way["waterway"="fairway"](${b}););out tags geom qt;`;
async function fetchBox(b) {
  const key = path.join(CACHE, b.join('_') + '.json');
  if (fs.existsSync(key) && fs.statSync(key).size > 20) return JSON.parse(fs.readFileSync(key, 'utf8'));
  for (let tryN = 1; tryN <= 5; tryN++) {
    try {
      const txt = execFileSync('curl', ['-sS', '-m', '200', '--data-urlencode', 'data=' + query(b.join(',')), HOST], { maxBuffer: 256 * 1024 * 1024 }).toString();
      const j = JSON.parse(txt); if (!j.elements) throw new Error('no elements'); if (j.remark && /runtime error|timed out/i.test(j.remark)) throw new Error(j.remark);
      fs.writeFileSync(key, JSON.stringify(j)); return j;
    } catch (e) { console.log('  ' + b.join(',') + ' try ' + tryN + ': ' + String(e.message).slice(0, 80)); await sleep(8000 * tryN); }
  }
  console.log('  GAVE UP ' + b.join(',')); return { elements: [] };
}
function dp(pts, tol) {
  const n = pts.length; if (n < 3) return pts; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1; const ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) { const d = L === 0 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const cemt = (v) => { const s = String(v || '').toUpperCase(); if (/^VII/.test(s) || s === '7') return 7; if (/^VI/.test(s) || /^6/.test(s)) return 6; if (/^V/.test(s) || /^5/.test(s)) return 5; if (/^IV/.test(s) || /^4/.test(s)) return 4; return 0; };
(async () => {
  const seen = new Map();
  for (let i = 0; i < boxes.length; i++) {
    const had = fs.existsSync(path.join(CACHE, boxes[i].join('_') + '.json'));
    const j = await fetchBox(boxes[i]);
    for (const e of j.elements) if (e.type === 'way' && e.geometry && e.geometry.length > 1 && !seen.has(e.id)) seen.set(e.id, e);
    process.stdout.write('\r' + (i + 1) + '/' + boxes.length + ' boxes, ' + seen.size + ' ways   ');
    if (!had) await sleep(3000);
  }
  console.log('');
  const ways = []; let pts = 0;
  for (const e of seen.values()) {
    const t = e.tags || {}; const type = t.waterway === 'fairway' ? 2 : t.waterway === 'canal' ? 1 : 0;
    const s = dp(e.geometry.map((g) => [g.lon, g.lat]), TOL); if (s.length < 2) continue;
    const xs = s.map((p) => Math.round(p[0] * Q)), ys = s.map((p) => Math.round(p[1] * Q)); const f = [xs[0], ys[0]];
    for (let k = 1; k < s.length; k++) f.push(xs[k] - xs[k - 1], ys[k] - ys[k - 1]);
    const n = String(t['name:en'] || t.name || '').trim().slice(0, 40);
    ways.push({ n, t: type, c: cemt(t.CEMT), f }); pts += s.length;
  }
  const body = { format: 'detail-waterways-v1', q: Q, fetched: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright): rivers and canals used by ships (ship=yes, CEMT class IV and up, 100 m wide and more) and fairways, near the large and medium ports of the World Port Index', ways };
  fs.writeFileSync(OUT, JSON.stringify(body));
  console.log(ways.length + ' waterways, ' + pts + ' points -> ' + path.relative(root, OUT) + ' (' + Math.round(fs.statSync(OUT).size / 1024) + ' KB)');
})();
