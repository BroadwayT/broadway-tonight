const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-ajs-weekend-regulars-jan2-3-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const SOURCE = "AJ's Good Time Bar weekly schedule pattern (same slot every week since at least Jun 2026, AJ's Instagram schedules)";
const EXPECTED = [
  ['2027-01-02', 'Blair Joseph', '11:00', '14:00'],
  ['2027-01-02', 'Good Company', '14:00', '18:00'],
  ['2027-01-02', 'Easton Hamlin', '18:00', '22:00'],
  ['2027-01-02', 'Trey Calloway', '22:00', '01:00'],
  ['2027-01-03', 'Russell Brown', '11:00', '14:00'],
  ['2027-01-03', 'Addison Simmons', '18:00', '22:00'],
  ['2027-01-03', "90's Proof", '22:00', '01:00']
];

function listed() {
  return MANUAL.filter(m => m.bar === 'ajs' && m.source === SOURCE);
}

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='ajs' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists the Jan 2-3 AJ\'s weekend regulars once, with existing spellings and prior slot times', () => {
  const added = listed();
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.date, m.band, m.start, m.end, m.stage == null ? null : m.stage, m.source]).sort(),
    EXPECTED.map(([date, band, start, end]) => [date, band, start, end, null, SOURCE]).sort()
  );
  for (const band of ['Blair Joseph', 'Good Company', 'Easton Hamlin', 'Trey Calloway', 'Russell Brown', 'Addison Simmons', "90's Proof"]) {
    const prior = MANUAL.filter(m => m.bar === 'ajs' && m.band === band && m.date < '2027-01-02');
    assert.ok(prior.length > 0, band);
  }
  const bruiser = MANUAL.filter(m => m.bar === 'ajs' && m.date === '2027-01-03' && m.band === 'The Bruisers');
  assert.equal(bruiser.length, 1, JSON.stringify(bruiser));
  assert.deepEqual([bruiser[0].start, bruiser[0].end, bruiser[0].stage], ['14:30', '17:45', null]);
  const keys = added.map(m => m.date + '|' + m.band + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping AJ\'s Live bands all day placeholders and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const date of ['2027-01-02', '2027-01-03']) {
    slots.forEach((s, i) => ins.run(`${date}-ajs-${i}`, 'ajs', 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2027-01-02');
  L.applyManual('2027-01-02');

  for (const [date, band, start, end] of EXPECTED) {
    const list = rows(date);
    const named = list.filter(r => r.band === band);
    assert.equal(named.length, 1, date + ' ' + band + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, null, 'manual']);
    const slotHour = +start.slice(0, 2);
    const slot = slotHour < 14 ? 0 : slotHour < 18 ? 1 : slotHour < 22 ? 2 : 3;
    const slotRows = list.filter(r => r.id === `${date}-ajs-${slot}` || (r.set_start === start && r.band === band));
    assert.equal(slotRows.some(isPlaceholder), false, date + ' ' + band + ' ' + JSON.stringify(list));
  }

  const sun = rows('2027-01-03');
  assert.equal(sun.filter(r => r.band === 'The Bruisers').length, 1, JSON.stringify(sun));
  assert.deepEqual(
    [sun.find(r => r.band === 'The Bruisers').set_start, sun.find(r => r.band === 'The Bruisers').set_end],
    ['14:30', '17:45']
  );
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
