const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-holiday-hours-dec24-25-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json');

BARS.upsertBars(db);

const ROOT = path.join(__dirname, '..');
const BT_NOW = '2026-12-22T20:00:00-06:00';
const SLOTS = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
const STARTS = SLOTS.map(s => s[0]);

const DOC_KEEP = [
  ['2026-12-22', 'Lucas Alexander', '12:00', '15:00'],
  ['2026-12-22', 'Tanner Burch', '15:00', '18:00'],
  ['2026-12-22', 'Billy Masters', '18:00', '22:00'],
  ['2026-12-22', 'Johnny Gray', '22:00', '02:00'],
  ['2026-12-23', 'Zack Neal', '12:00', '15:00'],
  ['2026-12-23', 'George Shingleton', '15:00', '18:00'],
  ['2026-12-23', 'Dylan Farrell', '18:00', '22:00'],
  ['2026-12-23', 'Billy Masters', '22:00', '02:00']
];

const DOC_24 = [
  ['Tanner Burch', '12:00', '15:00'],
  ['Luke Landers', '15:00', '18:00'],
  ['Addison Simmons', '18:00', '22:00'],
  ['Mijo Rodriguez', '22:00', '02:00']
];

function listed(date, bar, band) {
  return (MANUAL.sets || []).filter(m => m.date === date && m.bar === bar && m.band === band);
}

function closures(bar, date) {
  return (MANUAL.closures || []).filter(c => c.bar === bar && c.date === date);
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

function seedGrid(bar, date) {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  SLOTS.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
}

test('manual-sets.json keeps Doc Holliday Dec 22-23 and adds the Dec 24 story lineup', () => {
  for (const [date, band, start, end] of DOC_KEEP) {
    const hits = listed(date, 'dochollidays', band).filter(m => m.start === start);
    assert.equal(hits.length, 1, JSON.stringify({ date, band, start, hits }));
    assert.equal(hits[0].end, end);
  }
  for (const [band, start, end] of DOC_24) {
    const hits = listed('2026-12-24', 'dochollidays', band);
    assert.equal(hits.length, 1, JSON.stringify({ band, hits }));
    assert.deepEqual([hits[0].start, hits[0].end, hits[0].stage ?? null], [start, end, null]);
  }
  assert.equal((MANUAL.sets || []).filter(m => m.bar === 'dochollidays' && m.date === '2026-12-24').length, 4);
});

test('manual-sets.json records JBJ and Hank holiday hours and keeps named sets inside those hours', () => {
  assert.deepEqual(closures('jbjs', '2026-12-24').map(c => [c.closed_from, c.closed_to]), [
    ['10:00', '12:00'],
    ['18:00', '03:00']
  ]);
  assert.deepEqual(closures('jbjs', '2026-12-25').map(c => [c.closed_from, c.closed_to]), [
    ['10:00', '15:00'],
    ['22:00', '03:00']
  ]);
  assert.deepEqual(closures('boogiebar', '2026-12-24').map(c => [c.closed_from, c.closed_to]), [
    ['10:00', '12:00'],
    ['18:00', '03:00']
  ]);
  assert.deepEqual(closures('boogiebar', '2026-12-25').map(c => [c.closed_from, c.closed_to]), [
    ['10:00', '14:00'],
    ['22:00', '03:00']
  ]);

  assert.deepEqual(listed('2026-12-24', 'jbjs', 'Sara Avalos').map(m => [m.start, m.end]), [['12:00', '15:00']]);
  assert.deepEqual(listed('2026-12-24', 'jbjs', 'Hand Over Face').map(m => [m.start, m.end]), [['15:00', '18:00']]);
  assert.deepEqual(listed('2026-12-25', 'jbjs', 'Ben Owens').map(m => [m.start, m.end]), [['15:00', '18:00']]);
  assert.deepEqual(listed('2026-12-25', 'jbjs', 'Hand Over Face').map(m => [m.start, m.end]), [['21:00', '23:00']]);

  assert.equal(listed('2026-12-24', 'boogiebar', 'Donny Lee').length, 0);
  assert.deepEqual(listed('2026-12-24', 'boogiebar', 'Ben Owens').map(m => [m.start, m.end, m.stage]), [['13:00', '17:00', '3rd Floor']]);
  assert.deepEqual(listed('2026-12-25', 'boogiebar', '4 Dudes 1 Fiddle').map(m => [m.start, m.end]), [['14:00', '18:00']]);
  assert.deepEqual(listed('2026-12-25', 'boogiebar', 'Dixon Darling').map(m => [m.start, m.end, m.stage]), [['15:00', '19:00', '3rd Floor']]);
  assert.deepEqual(listed('2026-12-25', 'boogiebar', 'Donny Lee').map(m => [m.start, m.end]), [['18:30', '22:00']]);
});

test('applyManual loads Doc Holliday Dec 24 and drops holiday-hour placeholders outside posted hours', () => {
  for (const date of ['2026-12-22', '2026-12-23', '2026-12-24']) seedGrid('dochollidays', date);
  for (const bar of ['jbjs', 'boogiebar']) {
    for (const date of ['2026-12-24', '2026-12-25']) seedGrid(bar, date);
  }

  L.applyManual('2026-12-22');
  L.applyManual('2026-12-22');

  for (const [date, band, start, end] of DOC_KEEP) {
    const named = rows('dochollidays', date).filter(r => r.band === band && r.set_start === start);
    assert.equal(named.length, 1, JSON.stringify({ date, band, rows: rows('dochollidays', date) }));
    assert.equal(named[0].set_end, end);
  }
  assert.deepEqual(rows('dochollidays', '2026-12-24').filter(r => !isPlaceholder(r)).map(r => [r.band, r.set_start, r.set_end]), DOC_24);
  assert.equal(rows('dochollidays', '2026-12-24').some(isPlaceholder), false);

  for (const start of STARTS) {
    assert.equal(L.isClosed('jbjs', '2026-12-24', start), start === '10:00' || start === '18:00' || start === '22:00', 'jbjs 24 ' + start);
    assert.equal(L.isClosed('jbjs', '2026-12-25', start), start === '10:00' || start === '14:00' || start === '22:00', 'jbjs 25 ' + start);
    assert.equal(L.isClosed('boogiebar', '2026-12-24', start), start === '10:00' || start === '18:00' || start === '22:00', 'hanks 24 ' + start);
    assert.equal(L.isClosed('boogiebar', '2026-12-25', start), start === '10:00' || start === '22:00', 'hanks 25 ' + start);
  }

  const jbj24 = rows('jbjs', '2026-12-24');
  assert.deepEqual(jbj24.filter(r => !isPlaceholder(r)).map(r => [r.band, r.set_start, r.set_end]), [
    ['Sara Avalos', '12:00', '15:00'],
    ['Hand Over Face', '15:00', '18:00']
  ], JSON.stringify(jbj24));
  assert.equal(jbj24.some(isPlaceholder), false, JSON.stringify(jbj24));

  const jbj25 = rows('jbjs', '2026-12-25');
  assert.deepEqual(jbj25.filter(r => !isPlaceholder(r)).map(r => [r.band, r.set_start, r.set_end]), [
    ['Ben Owens', '15:00', '18:00'],
    ['Hand Over Face', '21:00', '23:00']
  ], JSON.stringify(jbj25));
  assert.equal(jbj25.some(isPlaceholder), false, JSON.stringify(jbj25));

  const hank24 = rows('boogiebar', '2026-12-24');
  assert.deepEqual(hank24.filter(r => !isPlaceholder(r)).map(r => [r.band, r.set_start, r.set_end, r.stage]), [
    ['Ben Owens', '13:00', '17:00', '3rd Floor']
  ], JSON.stringify(hank24));
  assert.deepEqual(hank24.filter(isPlaceholder).map(r => [r.set_start, r.set_end]), [
    ['14:00', '18:00']
  ], JSON.stringify(hank24));

  const hank25 = rows('boogiebar', '2026-12-25');
  assert.deepEqual(hank25.filter(r => !isPlaceholder(r)).map(r => [r.band, r.set_start, r.set_end, r.stage || null]), [
    ['4 Dudes 1 Fiddle', '14:00', '18:00', null],
    ['Dixon Darling', '15:00', '19:00', '3rd Floor'],
    ['Donny Lee', '18:30', '22:00', null]
  ], JSON.stringify(hank25));
  assert.equal(hank25.some(isPlaceholder), false, JSON.stringify(hank25));
});

test('GET /api/lineup returns the Dec 24-25 holiday updates', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-holiday-hours-api-'));
  const port = 39900 + Math.floor(Math.random() * 700);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW },
    stdio: 'ignore'
  });
  const base = 'http://127.0.0.1:' + port;
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch(base + '/api/lineup?date=2026-12-24');
        if (r.ok) { ready = true; break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    assert.equal(ready, true, 'server did not start');

    const dec24 = await (await fetch(base + '/api/lineup?date=2026-12-24')).json();
    const dec25 = await (await fetch(base + '/api/lineup?date=2026-12-25')).json();

    for (const [band, start, end] of DOC_24) {
      const hits = (dec24.sets || []).filter(s => s.bar_id === 'dochollidays' && s.band === band && s.set_start === start);
      assert.equal(hits.length, 1, JSON.stringify({ band, hits }));
      assert.equal(hits[0].set_end, end);
    }

    const jbj24 = (dec24.sets || []).filter(s => s.bar_id === 'jbjs');
    assert.equal(jbj24.some(s => s.band === 'Live bands all day' || s.band_id === 'tba'), false, JSON.stringify(jbj24));
    assert.equal(jbj24.some(s => s.band === 'Sara Avalos' && s.set_start === '12:00' && s.set_end === '15:00'), true);
    assert.equal(jbj24.some(s => s.band === 'Hand Over Face' && s.set_start === '15:00' && s.set_end === '18:00'), true);

    const jbj25 = (dec25.sets || []).filter(s => s.bar_id === 'jbjs');
    assert.equal(jbj25.some(s => s.band === 'Live bands all day' || s.band_id === 'tba'), false, JSON.stringify(jbj25));
    assert.equal(jbj25.some(s => s.band === 'Hand Over Face' && s.set_start === '21:00' && s.set_end === '23:00'), true);

    const hank24 = (dec24.sets || []).filter(s => s.bar_id === 'boogiebar');
    assert.equal(hank24.some(s => (s.band === 'Live bands all day' || s.band_id === 'tba') && s.set_start !== '14:00'), false, JSON.stringify(hank24));
    assert.equal(hank24.some(s => s.band === 'Donny Lee'), false, JSON.stringify(hank24));

    const hank25 = (dec25.sets || []).filter(s => s.bar_id === 'boogiebar');
    assert.equal(hank25.some(s => (s.band === 'Live bands all day' || s.band_id === 'tba') && (s.set_start === '10:00' || s.set_start === '22:00')), false, JSON.stringify(hank25));
  } finally {
    child.kill();
  }
});

test('all-day Christmas closures are marked closed tonight, partial closures are not', () => {
  assert.equal(L.closedTonight('tootsies', '2026-12-25'), true);
  assert.equal(L.closedTonight('rippys', '2026-12-25'), true);
  assert.equal(L.closedTonight('roberts', '2026-12-25'), false);
  assert.equal(L.closedTonight('goodnight', '2026-12-25'), false);
  assert.equal(L.closedTonight('boogiebar', '2026-12-25'), false);
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
