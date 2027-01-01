const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-adcocks-start-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SOCIAL = require('../socials');
const SRC = require('../sources');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const ROOT = path.join(__dirname, '..');
const SLOTS = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='adcocks' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

test("Adcock's is on the canonical list at 417 Broadway with a Jan 1 2027 start", () => {
  const row = BARS.BARS.find(b => b[0] === 'adcocks');
  assert.ok(row);
  assert.equal(row[1], "Adcock's Honky Tonk");
  assert.equal(row[2], '417 Broadway');
  assert.equal(row[3], 'https://adcocksnash.com/');
  assert.equal(row[4], '2027-01-01');
  const ids = BARS.BARS.map(b => b[0]);
  assert.equal(ids.indexOf('adcocks'), ids.indexOf('roberts') + 1);
  assert.equal(ids.indexOf('layla'), ids.indexOf('adcocks') + 1);
  assert.equal(BARS.listedOn('adcocks', '2026-12-30'), false);
  assert.equal(BARS.listedOn('adcocks', '2026-12-31'), false);
  assert.equal(BARS.listedOn('adcocks', '2027-01-01'), true);
  assert.equal(BARS.listedOn('roberts', '2026-12-31'), true);
  assert.equal(BARS.listedBars('2026-12-31').some(b => b[0] === 'adcocks'), false);
  assert.equal(BARS.listedBars('2027-01-01').some(b => b[0] === 'adcocks'), true);
  assert.equal(SOCIAL.barInstagram('adcocks'), 'adcocksnash');
  const stored = db.prepare('SELECT name,address FROM bars WHERE id=?').get('adcocks');
  assert.equal(stored.name, "Adcock's Honky Tonk");
  assert.equal(stored.address, '417 Broadway');
});

test("Adcock's own JamJuice source skips DJ sets and manual-sets.json lists every named band set from Jan 1 onward", () => {
  assert.deepEqual(SRC.SOURCES.adcocks, [{ type: 'jamjuice', url: 'https://adcocksnash.com/live-music/', org: '69b83d55276da721a6495024', skipDJ: true }]);
  assert.equal(SRC.keepAct(SRC.SOURCES.adcocks[0], { name: 'Riley Naked', raw: 'DJ Rooftop' }), false);
  assert.equal(SRC.keepAct(SRC.SOURCES.adcocks[0], { name: 'Hunter West', raw: 'Band Band @ Adcock\'s Honkytonk' }), true);
  const listed = MANUAL.filter(m => m.bar === 'adcocks' && m.date >= '2027-01-01')
    .map(m => [m.date, m.band, m.start, m.end, m.stage])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[2].localeCompare(b[2]));
  assert.deepEqual(listed, [
    ['2027-01-01', '4 Dudes 1 Fiddle', '10:30', '14:00', 'Main Floor'],
    ['2027-01-01', 'Hunter West', '14:00', '18:00', 'Main Floor'],
    ['2027-01-01', 'Christina Brennan', '18:00', '22:00', 'Main Floor'],
    ['2027-01-01', 'Riley’s Naked', '22:00', '02:30', 'Main Floor'],
    ['2027-01-02', 'Highway Mannequins', '10:30', '14:00', 'Main Floor'],
    ['2027-01-02', 'Ashton Smith', '14:00', '18:00', 'Main Floor'],
    ['2027-01-02', 'Christina Brennan', '18:00', '22:00', 'Main Floor'],
    ['2027-01-02', "Riley's Naked", '22:00', '02:30', 'Main Floor'],
    ['2027-01-03', 'Justin Foster', '10:30', '14:00', 'Main Floor'],
    ['2027-01-03', 'Hunter West', '14:00', '18:00', 'Main Floor'],
    ['2027-01-03', "Pete's Diary", '18:00', '22:00', 'Main Floor'],
    ['2027-01-08', '4 Dudes 1 Fiddle', '10:30', '14:00', 'Main Floor'],
    ['2027-01-09', 'Highway Mannequins', '10:30', '14:00', 'Main Floor']
  ]);
  for (const m of MANUAL.filter(row => row.bar === 'adcocks' && row.date >= '2027-01-01')) {
    assert.match(m.source, /https:\/\/adcocksnash\.com\/live-music\//);
    assert.equal(/nashvillelineup\.com|nashvillemusiccalendar\.com/i.test(m.source), false);
  }
});

test("Adcock's placeholder grid starts on 2027-01-01 and earlier leftover rows are purged", () => {
  L.ensureDay('2026-12-31');
  L.ensureDay('2027-01-01');
  assert.equal(rows('2026-12-31').length, 0);
  assert.deepEqual(rows('2027-01-01').map(r => [r.band, r.set_start, r.set_end, r.source]), SLOTS.map(s => ['Live bands all day', s[0], s[1], 'grid']));

  db.prepare('INSERT OR IGNORE INTO bands(id,name) VALUES(?,?)').run('tba', 'Live bands all day');
  db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source) VALUES(?,?,?,?,?,?,?,?)')
    .run('2026-12-31-adcocks-0', 'adcocks', 'tba', '2026-12-31', '10:00', '14:00', '2026-12-31-slot0', 'grid');
  assert.equal(rows('2026-12-31').length, 1);
  assert.ok(L.purgeUnlisted() >= 1);
  assert.equal(rows('2026-12-31').length, 0);
  assert.equal(rows('2027-01-01').length, 4);
});

async function withServer(btNow, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-adcocks-api-'));
  const port = 42000 + Math.floor(Math.random() * 800);
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW: btNow },
    stdio: 'ignore'
  });
  try {
    for (let i = 0; i < 80; i++) {
      try { const r = await fetch(base + '/api/street'); if (r.ok) { await fn(base); return; } } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    throw new Error('server did not start');
  } finally {
    child.kill();
  }
}

test("before Jan 1 Adcock's is absent from tonight, street, sitemap, and the bar page, but Jan 1 lineup includes it", async () => {
  await withServer('2026-12-31T20:00:00Z', async (base) => {
    const today = await (await fetch(base + '/api/lineup?date=today')).json();
    assert.equal(today.date, '2026-12-31');
    assert.equal(today.bars.some(b => b.id === 'adcocks'), false);
    assert.equal((today.sets || []).some(s => s.bar_id === 'adcocks'), false);

    const street = await (await fetch(base + '/api/street')).json();
    assert.equal(street.bars.some(b => b.barId === 'adcocks'), false);

    const sitemap = await (await fetch(base + '/sitemap.xml')).text();
    assert.equal(sitemap.includes('/bar/adcocks'), false);

    const barPage = await fetch(base + '/bar/adcocks', { redirect: 'manual' });
    assert.equal(barPage.status, 302);
    assert.equal(barPage.headers.get('location'), '/');

    const barApi = await fetch(base + '/api/bars/adcocks');
    assert.equal(barApi.status, 404);

    const jan1 = await (await fetch(base + '/api/lineup?date=2027-01-01')).json();
    assert.equal(jan1.date, '2027-01-01');
    assert.equal(jan1.bars.some(b => b.id === 'adcocks'), true);
    const grid = (jan1.sets || []).filter(s => s.bar_id === 'adcocks');
    assert.equal(grid.length, 4, JSON.stringify(grid));
    assert.deepEqual(grid.map(s => [s.band, s.set_start, s.set_end, s.stage, s.source]), [
      ['4 Dudes 1 Fiddle', '10:30', '14:00', 'Main Floor', 'manual'],
      ['Hunter West', '14:00', '18:00', 'Main Floor', 'manual'],
      ['Christina Brennan', '18:00', '22:00', 'Main Floor', 'manual'],
      ["Riley's Naked", '22:00', '02:30', 'Main Floor', 'manual']
    ]);
  });
});

test("on Jan 1 Adcock's is listed with its placeholder grid and bar page", async () => {
  await withServer('2027-01-01T20:00:00Z', async (base) => {
    const today = await (await fetch(base + '/api/lineup?date=today')).json();
    assert.equal(today.date, '2027-01-01');
    assert.equal(today.bars.some(b => b.id === 'adcocks'), true);
    const grid = (today.sets || []).filter(s => s.bar_id === 'adcocks');
    assert.equal(grid.length, 4, JSON.stringify(grid));

    const street = await (await fetch(base + '/api/street')).json();
    const card = street.bars.find(b => b.barId === 'adcocks');
    assert.ok(card);
    assert.equal(card.name, "Adcock's Honky Tonk");
    assert.equal(card.address, '417 Broadway');

    const sitemap = await (await fetch(base + '/sitemap.xml')).text();
    assert.equal(sitemap.includes('/bar/adcocks'), true);

    const barPage = await fetch(base + '/bar/adcocks');
    assert.equal(barPage.status, 200);
    const html = await barPage.text();
    assert.match(html, /Adcock/);

    const barApi = await fetch(base + '/api/bars/adcocks');
    assert.equal(barApi.status, 200);
    const body = await barApi.json();
    assert.equal(body.name, "Adcock's Honky Tonk");
    assert.equal((body.sets || []).length, 4);
  });
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
