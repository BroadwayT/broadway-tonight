const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const SEO = require('../seo.js');
const BARS = require('../bars.js');

const ROOT = path.join(__dirname, '..');
const PORT = 39000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + PORT;
let child, dir;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-seo-'));
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW: '2026-12-12T02:00:00Z' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(base + '/api/street'); if (r.ok) return; } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

const ldOf = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('robots.txt allows crawlers and points at the sitemap', async () => {
  const r = await fetch(base + '/robots.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/plain/);
  assert.equal(await r.text(), 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: https://broadwaytonightnash.com/sitemap.xml\n');
});

test('sitemap.xml lists home, guides, and all 37 bar pages with the Nashville date', async () => {
  const r = await fetch(base + '/sitemap.xml');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/xml/);
  const xml = await r.text();
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.equal(locs.length, 44);
  assert.equal(locs[0], 'https://broadwaytonightnash.com/');
  for (const path of ['/guides', '/broadway-music-times', '/broadway-cover-charges', '/broadway-bar-map', '/broadway-rooftop-bars', '/new-years-eve-broadway']) {
    assert.ok(locs.includes('https://broadwaytonightnash.com' + path), path);
  }
  for (const [id] of BARS.listedBars('2026-12-11')) assert.ok(locs.includes('https://broadwaytonightnash.com/bar/' + id), id);
  assert.equal(locs.includes('https://broadwaytonightnash.com/bar/adcocks'), false);
  assert.equal((xml.match(/<lastmod>2026-12-11<\/lastmod>/g) || []).length, 44);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});

test('homepage has the SEO title, description, canonical, og tags and valid JSON-LD', async () => {
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<title>Broadway Tonight \| Live Music Lineup on Lower Broadway Nashville<\/title>/);
  assert.match(html, /<meta name="description" content="Live music lineup tonight on Lower Broadway in Nashville\./);
  assert.equal((html.match(/<meta name="description"/g) || []).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/broadwaytonightnash\.com\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/broadwaytonightnash\.com\/">/);
  const [ld] = ldOf(html);
  const types = ld['@graph'].map(x => x['@type']);
  assert.ok(types.includes('WebSite'));
  const bars = ld['@graph'].find(x => x['@type'] === 'ItemList' && x.name === 'Lower Broadway bars');
  assert.equal(bars.numberOfItems, 37);
  const tonight = ld['@graph'].find(x => x['@type'] === 'ItemList' && /Live bands tonight/.test(x.name));
  if (tonight) for (const li of tonight.itemListElement) assert.ok(!/live bands all day|tba/i.test(li.item.performer.name));
  assert.match(html, /<noscript>/);
});

for (const id of ['tootsies', 'olered']) {
  test('/bar/' + id + ' has a dynamic title, description, canonical, JSON-LD and crawlable lineup', async () => {
    const r = await fetch(base + '/bar/' + id);
    assert.equal(r.status, 200);
    const html = await r.text();
    const bar = BARS.BARS.find(b => b[0] === id);
    assert.ok(html.includes('<title>' + SEO.escHtml(bar[1]) + ' Live Music Tonight | Broadway Tonight Nashville</title>'));
    assert.match(html, /<meta name="description" content="[^"]*Lower Broadway, Nashville[^"]*">/);
    assert.ok(html.includes('<link rel="canonical" href="https://broadwaytonightnash.com/bar/' + id + '">'));
    assert.ok(html.includes('<meta property="og:url" content="https://broadwaytonightnash.com/bar/' + id + '">'));
    const [ld] = ldOf(html);
    const venue = ld['@graph'][0];
    assert.deepEqual(venue['@type'], ['BarOrPub', 'MusicVenue']);
    assert.ok(ld['@graph'].some(x => x['@type'] === 'FAQPage'));
    assert.match(html, /Who is playing at /);
    assert.match(html, /href="\/guides"/);
    assert.equal(venue.name, bar[1]);
    assert.equal(venue.address.addressLocality, 'Nashville');
    const events = ld['@graph'].filter(x => x['@type'] === 'MusicEvent');
    const api = await (await fetch(base + '/api/bars/' + id)).json();
    const LB = require('../public/live-band.js');
    const named = (api.sets || []).filter(s => LB.isLiveBand(s));
    assert.equal(events.length, named.length);
    const ns = html.match(/<noscript>([\s\S]*?)<\/noscript>/)[1];
    assert.ok(ns.includes('<h1>' + SEO.escHtml(bar[1]) + ' live music tonight</h1>'));
    for (const s of named) assert.ok(ns.includes(SEO.escHtml(s.band)), s.band);
    assert.ok(!/Live bands all day/i.test(ns));
    assert.match(ns, /More bars nearby/);
    for (const e of events) {
      assert.match(e.startDate, /^2026-12-1[12]T\d\d:\d\d:00-06:00$/);
      assert.equal(e.eventStatus, 'https://schema.org/EventScheduled');
      assert.equal(e.offers, undefined);
    }
  });
}

test('unknown bar keeps the existing app page without crashing', async () => {
  const r = await fetch(base + '/bar/not-a-real-bar');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<title>Broadway Tonight<\/title>/);
});

test('escaping: HTML and JSON-LD cannot be broken out of', () => {
  assert.equal(SEO.escHtml('<b>"x"&\'y\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;');
  const s = SEO.jsonLd({ name: '<\/script><script>alert(1)<\/script>' });
  assert.ok(!s.includes('<'));
  assert.deepEqual(JSON.parse(s), { name: '<\/script><script>alert(1)<\/script>' });
  const html = SEO.renderBar('<html><head><title>Broadway Tonight</title>\n<meta name="description" content="x"></head><body></body></html>', {
    bar: { id: 'x', name: 'Bad <Bar>', address: '1 Broadway' }, bars: [{ id: 'x', name: 'Bad <Bar>', address: '1 Broadway' }],
    sets: [{ band: '<\/script><img src=x onerror=alert(1)>', set_start: '20:00', set_end: '23:00', stage: null }], night: '2026-12-11'
  });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('Bad <Bar>'));
  assert.equal(ldOf(html)[0]['@graph'][1].performer.name, '<\/script><img src=x onerror=alert(1)>');
});

test('Central ISO times roll past midnight onto the next day', () => {
  assert.equal(SEO.isoAt('2026-12-11', '18:30'), '2026-12-11T18:30:00-06:00');
  assert.equal(SEO.isoAt('2026-12-11', '01:00'), '2026-12-12T01:00:00-06:00');
  assert.equal(SEO.isoEnd('2026-12-11', '22:00', '02:00'), '2026-12-12T02:00:00-06:00');
  assert.equal(SEO.isoEnd('2026-12-11', '22:30', '02:30'), '2026-12-12T02:30:00-06:00');
  assert.equal(SEO.isoEnd('2026-12-11', '18:00', '22:00'), '2026-12-11T22:00:00-06:00');
});
