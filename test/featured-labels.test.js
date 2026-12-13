const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PUBLIC_HTML = path.join(ROOT, 'public', 'index.html');

const RETIRED = [
  'Bar of the Week',
  'Band of the Week',
  'Band Spotlight',
  'Band spotlight',
  'Artist of the Week',
  'Week of '
];

test('the public page calls the sections Featured Artist and Featured Bar', () => {
  const html = fs.readFileSync(PUBLIC_HTML, 'utf8');
  assert.match(html, />Featured Artist</);
  assert.equal((html.match(/>Featured Bar</g) || []).length, 2);
  assert.match(html, /· Featured Bar/);
  assert.match(html, /is the Featured Bar on Broadway Tonight/);
  assert.match(html, /· Featured Artist/);
  assert.match(html, /is the Featured Artist on Broadway Tonight/);
  for (const old of RETIRED) assert.equal(html.includes(old), false, old);
  assert.equal(html.includes('week-when'), false);
  assert.equal(html.includes('weekLabel'), false);
  assert.equal(html.includes('w.weekOf'), false);
});

test('share-lineup copy no longer names a weekly feature', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'share-lineup.js'), 'utf8');
  for (const old of ['Band of the Week', 'Bar of the Week', 'Band Spotlight', 'Artist of the Week']) {
    assert.equal(js.includes(old), false, old);
  }
});

test('/api/picks keeps its keys and the stored featured artist and bar', async () => {
  const featured = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'featured.json'), 'utf8'));
  assert.equal(featured.bandSpotlight.name, 'Joe Barron');
  assert.equal(featured.barOfTheWeek.barId, 'postys');
  assert.equal(featured.barOfTheWeek.weekOf, '2026-11-16');
  assert.equal(featured.hotRightNow.band, 'Conner Sweet Band');
  assert.equal(featured.hotRightNow.barId, 'bootbarn');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-picks-'));
  const port = 39100 + Math.floor(Math.random() * 800);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: path.join(dir, 'app.db'),
      DATA_DIR: dir,
      BT_NOW: '2026-11-18T18:00:00Z'
    },
    stdio: 'ignore'
  });
  const base = 'http://127.0.0.1:' + port;
  try {
    let picks = null;
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch(base + '/api/picks');
        if (r.ok) { picks = await r.json(); break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    assert.ok(picks, 'server did not start');
    assert.equal(picks.bandSpotlight.name, featured.bandSpotlight.name);
    assert.equal(picks.barOfTheWeek.barId, featured.barOfTheWeek.barId);
    assert.equal(picks.barOfTheWeek.name, "Post Malone's Posty's");
    assert.equal(typeof picks.barOfTheWeek.weekOf, 'string');
    assert.equal(Object.prototype.hasOwnProperty.call(picks.barOfTheWeek, 'weekOf'), true);
    assert.equal(picks.hotRightNow.band, 'Conner Sweet Band');
    assert.equal(picks.hotRightNow.barName, 'The Stage on Broadway');
    assert.deepEqual(Object.keys(picks).sort(), ['bandSpotlight', 'barOfTheWeek', 'hotRightNow']);

    const bar = await (await fetch(base + '/api/bars/postys')).json();
    assert.equal(typeof bar.barOfTheWeek, 'object');
    assert.equal(bar.barOfTheWeek.blurb, featured.barOfTheWeek.blurb);
    const html = await (await fetch(base + '/')).text();
    for (const old of RETIRED) assert.equal(html.includes(old), false, old);
  } finally {
    child.kill();
  }
});
