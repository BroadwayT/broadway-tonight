const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-ig-stories-dec22-27-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const ROOT = path.join(__dirname, '..');
const BT_NOW = '2026-12-22T20:00:00-06:00';

const EXPECTED = [
  ['2026-12-22', 'luckybastard', 'Cullen Greer', '12:00', '16:00', null],
  ['2026-12-22', 'luckybastard', 'Krista Dudley', '16:00', '20:00', null],
  ['2026-12-22', 'luckybastard', 'Ricky Rooker', '20:00', '00:00', null],
  ['2026-12-22', 'whiskeyriver', 'Eddie Bustamante', '12:00', '16:00', null],
  ['2026-12-22', 'whiskeyriver', 'Annie Gavin', '16:00', '20:00', null],
  ['2026-12-22', 'whiskeyriver', 'Tanglewood Band', '20:00', '00:00', null],
  ['2026-12-22', 'legends', 'T.J. Powers', '10:00', '14:15', null],
  ['2026-12-22', 'legends', 'Chad Caprio', '14:15', '18:15', null],
  ['2026-12-22', 'legends', 'Jason McPhail', '18:15', '22:15', null],
  ['2026-12-22', 'legends', 'Blake Dixon', '22:15', '02:30', null],
  ['2026-12-22', 'ajs', 'Rodney Griffin', '14:30', '17:45', null],
  ['2026-12-22', 'wildhorse', 'John Hibbard and The Haybirds', '15:30', '19:30', null],
  ['2026-12-22', 'wildhorse', 'Nick Smith', '17:00', '21:00', null],
  ['2026-12-22', 'rippys', 'Friends With Bennys', '22:00', '02:00', null],
  ['2026-12-23', 'jbjs', 'Nick Smith', '15:00', '18:00', null],
  ['2026-12-23', 'olered', 'Nick Smith', '20:00', '00:00', null],
  ['2026-12-23', 'whiskeyriver', 'Macartney Reinhardt', '16:00', '20:00', null],
  ['2026-12-23', 'legends', 'Ken Williams', '22:00', '02:30', null],
  ['2026-12-26', 'bootleggers', 'Jake Holder Duo', '10:00', '14:00', null],
  ['2026-12-26', 'bootleggers', 'Rocky Bottom', '14:00', '18:00', null],
  ['2026-12-26', 'bootleggers', 'Rexton Lee Band', '18:00', '22:00', null],
  ['2026-12-26', 'bootleggers', 'Jesse Cain Band', '22:00', '02:00', null],
  ['2026-12-26', 'bootleggers', 'Justin Lee Band', '18:30', '22:30', 'Upstairs'],
  ['2026-12-27', 'bootleggers', 'Zack Neal', '10:00', '14:00', null],
  ['2026-12-27', 'bootleggers', 'Rocky Bottom', '14:00', '18:00', null],
  ['2026-12-27', 'bootleggers', 'Justin Lee Band', '18:00', '22:00', null],
  ['2026-12-27', 'bootleggers', 'ChiliDawg & the Pound', '22:00', '02:00', null]
];

function listed(date, bar, band) {
  return MANUAL.filter(m => m.date === date && m.bar === bar && m.band === band);
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

test('manual-sets.json lists the Dec 22-27 Instagram story sets once, with repo names and close times', () => {
  for (const [date, bar, band, start, end, stage] of EXPECTED) {
    const hits = listed(date, bar, band);
    assert.equal(hits.length, 1, JSON.stringify({ date, bar, band, hits }));
    assert.deepEqual([hits[0].start, hits[0].end, hits[0].stage ?? null], [start, end, stage]);
  }

  assert.equal(listed('2026-12-22', 'legends', 'Chad Caprio (The Other Guys)').length, 0);
  assert.equal(MANUAL.some(m => /mcortney|mccourtney|mccortney/i.test(m.band)), false);
  assert.equal(BARS.BARS.some(b => /twelve thirty|12\/30/i.test(b[1] + ' ' + b[0])), false);
  assert.equal(MANUAL.some(m => m.date === '2026-12-24' && /mike kindel/i.test(m.band) && /twelve|12\/30/i.test(String(m.bar) + ' ' + (m.source || ''))), false);

  const keys = EXPECTED.map(([date, bar, band, start]) => date + '|' + bar + '|' + band + '|' + start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual loads the Dec 22-27 story sets without duplicating named rows', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  const nights = [...new Set(EXPECTED.map(r => r[0] + '|' + r[1]))];
  for (const key of nights) {
    const [date, bar] = key.split('|');
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2026-12-22');
  L.applyManual('2026-12-22');

  for (const [date, bar, band, start, end, stage] of EXPECTED) {
    const named = rows(bar, date).filter(r => r.band === band && r.set_start === start);
    assert.equal(named.length, 1, JSON.stringify({ date, bar, band, rows: rows(bar, date) }));
    assert.deepEqual([named[0].set_end, named[0].stage, named[0].source], [end, stage, 'manual']);
  }

  const whiskeyTue = rows('whiskeyriver', '2026-12-22').filter(r => r.band_id !== 'tba');
  assert.equal(whiskeyTue.filter(r => r.band === 'Tanglewood Band').length, 1);
  assert.equal(whiskeyTue.some(r => r.band === 'Tanglewood Band' && r.set_start === '16:00'), false);
  assert.equal(rows('luckybastard', '2026-12-22').filter(r => r.band === 'Krista Dudley').length, 1);
  assert.equal(rows('wildhorse', '2026-12-22').filter(r => r.band === 'Nick Smith').length, 1);
});

test('GET /api/lineup returns the Dec 22-27 story sets', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-ig-stories-api-'));
  const port = 39200 + Math.floor(Math.random() * 700);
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
        const r = await fetch(base + '/api/lineup?date=2026-12-22');
        if (r.ok) { ready = true; break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    assert.equal(ready, true, 'server did not start');

    for (const date of ['2026-12-22', '2026-12-23', '2026-12-26', '2026-12-27']) {
      const body = await (await fetch(base + '/api/lineup?date=' + date)).json();
      assert.equal(body.date, date);
      for (const [d, bar, band, start, end, stage] of EXPECTED.filter(r => r[0] === date)) {
        const hits = (body.sets || []).filter(s => s.bar_id === bar && s.band === band && s.set_start === start);
        assert.equal(hits.length, 1, JSON.stringify({ date, bar, band, start, hits }));
        assert.equal(hits[0].set_end, end);
        assert.equal(hits[0].stage || null, stage);
      }
    }
  } finally {
    child.kill();
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
