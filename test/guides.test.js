const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const BARS = require('../bars.js');
const LISTED = BARS.listedBars('2026-12-26');
const SEO = require('../seo.js');

const ROOT = path.join(__dirname, '..');
const PORT = 41000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + PORT;
let child, dir;

const GUIDE_PATHS = [
  '/guides',
  '/broadway-music-times',
  '/broadway-cover-charges',
  '/broadway-bar-map',
  '/broadway-rooftop-bars',
  '/new-years-eve-broadway'
];

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-guides-'));
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW: '2026-12-26T20:00:00Z' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(base + '/api/street'); if (r.ok) return; } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

const ldOf = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

function assertGuideChrome(html, pathName) {
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.equal((html.match(/<meta name="description"/g) || []).length, 1);
  assert.ok(html.includes('<link rel="canonical" href="https://broadwaytonightnash.com' + pathName + '">'));
  assert.ok(html.includes('<meta property="og:url" content="https://broadwaytonightnash.com' + pathName + '">'));
  assert.match(html, /<meta property="og:title"/);
  assert.match(html, /<meta property="og:description"/);
  const graphs = ldOf(html);
  assert.ok(graphs.length >= 1);
  const types = graphs.flatMap(g => (g['@graph'] || [g]).map(x => x['@type']));
  assert.ok(types.includes('FAQPage'), pathName + ' missing FAQPage');
  assert.ok(types.includes('BreadcrumbList'), pathName + ' missing BreadcrumbList');
  assert.match(html, /Get the weekend picks/);
  assert.match(html, /\/api\/subscribe|guides-signup\.js/);
  assert.match(html, /name="hp_field"/);
  assert.match(html, /href="\/bar\//);
  assert.match(html, /See tonight's full Broadway lineup/);
  const visible = html.replace(/<!doctype html>/i, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  assert.doesNotMatch(visible, /!/);
  assert.doesNotMatch(visible, /\u2014/);
}

for (const pathName of GUIDE_PATHS) {
  test(pathName + ' returns SSR HTML with FAQ, signup, and bar links', async () => {
    const r = await fetch(base + pathName);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /html/);
    const html = await r.text();
    assertGuideChrome(html, pathName);
    for (const other of GUIDE_PATHS) {
      if (other !== pathName) assert.ok(html.includes('href="' + other + '"'), pathName + ' missing ' + other);
    }
  });
}

test('/guides lists all 37 bars', async () => {
  const html = await (await fetch(base + '/guides')).text();
  for (const [id, name] of LISTED) {
    assert.ok(html.includes('/bar/' + id), id);
    assert.ok(html.includes(SEO.escHtml(name)), name);
  }
  assert.equal(html.includes('/bar/adcocks'), false);
  assert.match(html, /100 block/);
  assert.match(html, /400 block/);
  assert.match(html, /500 block/);
  assert.match(html, /North \/ Ryman side/);
});

test('/broadway-music-times shows live summary stats and all 37 bars earliest first', async () => {
  const html = await (await fetch(base + '/broadway-music-times')).text();
  assert.match(html, /Earliest set today/);
  assert.match(html, /Latest finish today/);
  assert.match(html, /Bars with music by noon/);
  assert.match(html, /Named live sets today/);
  for (const [id] of LISTED) assert.ok(html.includes('/bar/' + id), id);
  assert.equal(html.includes('/bar/adcocks'), false);
  assert.match(html, /First set/);
  assert.match(html, /Last set/);
});

test('/broadway-cover-charges does not invent hours or age rules', async () => {
  const html = await (await fetch(base + '/broadway-cover-charges')).text();
  assert.match(html, /free walk-in/i);
  assert.match(html, /Check with the bar/);
  assert.match(html, /21\+/);
  for (const [id] of LISTED) assert.ok(html.includes('/bar/' + id), id);
  assert.equal(html.includes('/bar/adcocks'), false);
});

test('/broadway-bar-map notes The Second Fiddle closure and live set counts', async () => {
  const html = await (await fetch(base + '/broadway-bar-map')).text();
  assert.match(html, /Second Fiddle/);
  assert.match(html, /420 Broadway/);
  assert.match(html, /January 2026/);
  assert.match(html, /sets today/);
  for (const [id] of LISTED) assert.ok(html.includes('/bar/' + id), id);
  assert.equal(html.includes('/bar/adcocks'), false);
});

test('/broadway-rooftop-bars lists rooftop rooms from schedule data', async () => {
  const html = await (await fetch(base + '/broadway-rooftop-bars')).text();
  assert.match(html, /Rooftops tonight|rooftop/i);
  assert.match(html, /href="\/bar\//);
});

test('/new-years-eve-broadway shows Dec 31 lineups and the verified admission guide', async () => {
  const html = await (await fetch(base + '/new-years-eve-broadway')).text();
  assert.match(html, /December 31, 2026/);
  assert.match(html, /Acme Feed/);
  assert.match(html, /free GA all night/);
  assert.match(html, /Category 10/);
  assert.match(html, /AJ/);
  assert.match(html, /\$150 NYE Fast Pass/);
  assert.match(html, /Bell Bottoms Up/);
  assert.match(html, /Platinum Pass/);
  assert.match(html, /Big Bash/);
  assert.match(html, /Hume-Fogg/);
  assert.match(html, /Ole Red/);
  const sets = [...html.matchAll(/<li>\d/g)];
  assert.ok(html.includes('named live sets posted') || html.includes('Dec 31 lineup'));
  const api = await (await fetch(base + '/api/lineup?date=2026-12-31')).json();
  const LB = require('../public/live-band.js');
  const named = (api.sets || []).filter(s => LB.isLiveBand(s));
  assert.ok(named.length >= 83, 'expected 83+ named Dec 31 sets, got ' + named.length);
  for (const s of named.slice(0, 12)) assert.ok(html.includes(s.band.replace(/&/g, '&amp;')) || html.includes(s.band), s.band);
});

test('homepage and a bar page link to the guides hub', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /href="\/guides"/);
  assert.match(home, /href="\/broadway-music-times"/);
  const bar = await (await fetch(base + '/bar/tootsies')).text();
  assert.match(bar, /href="\/guides"/);
  assert.match(bar, /FAQPage/);
  assert.match(bar, /Who is playing at /);
  assert.match(bar, /Where is /);
});

test('sitemap lists 44 URLs including the six guide routes', async () => {
  const xml = await (await fetch(base + '/sitemap.xml')).text();
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.equal(locs.length, 44);
  for (const pathName of GUIDE_PATHS) assert.ok(locs.includes('https://broadwaytonightnash.com' + pathName), pathName);
});

test('google verification file stays untouched', async () => {
  const r = await fetch(base + '/google7b9c13c99a060c88.html');
  assert.equal(await r.text(), 'google-site-verification: google7b9c13c99a060c88.html');
});
