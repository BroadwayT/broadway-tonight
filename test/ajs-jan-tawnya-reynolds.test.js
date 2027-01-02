const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-ajs-jan-tawnya-reynolds-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const SOURCE = "Tawnya Reynolds artist website shows list https://tawnyareynoldsmusic.com/home (AJ's Good Time Bar, Nashville, TN). Site printed 11:00 PM for Jan 5, Jan 12, and Jan 19, a typo for her usual Tuesday 11 AM AJ's slot, confirmed by the owner. Jan 26 listed 12:00 PM.";
const EXPECTED = [
  ['2027-01-05', '11:00', '14:00'],
  ['2027-01-12', '11:00', '14:00'],
  ['2027-01-19', '11:00', '14:00'],
  ['2027-01-26', '12:00', '14:00']
];

function listed() {
  return MANUAL.filter(m => m.bar === 'ajs' && m.band === 'Tawnya Reynolds' && EXPECTED.some(([date, start]) => m.date === date && m.start === start));
}

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='ajs' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists the January AJ\'s Tawnya Reynolds sets once, with the existing spelling and main-floor stage', () => {
  const added = listed();
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.date, m.start, m.end, m.stage == null ? null : m.stage, m.source]).sort(),
    EXPECTED.map(([date, start, end]) => [date, start, end, null, SOURCE]).sort()
  );
  const prior = MANUAL.filter(m => /reynolds/i.test(m.band || '') && /tawnya/i.test(m.band || ''));
  assert.ok(prior.length > 0);
  assert.equal(prior.every(m => m.band === 'Tawnya Reynolds'), true, JSON.stringify(prior.map(m => m.band)));
  const keys = added.map(m => m.date + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping AJ\'s Live bands all day placeholders and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [date] of EXPECTED) {
    slots.forEach((s, i) => ins.run(`${date}-ajs-${i}`, 'ajs', 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2027-01-05');
  L.applyManual('2027-01-05');

  for (const [date, start, end] of EXPECTED) {
    const list = rows(date);
    const named = list.filter(r => r.band === 'Tawnya Reynolds');
    assert.equal(named.length, 1, date + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, null, 'manual']);
    const slotRows = list.filter(r => r.id === `${date}-ajs-0` || (r.set_start === start && r.band === 'Tawnya Reynolds'));
    assert.equal(slotRows.some(isPlaceholder), false, date + ' ' + JSON.stringify(list));
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
