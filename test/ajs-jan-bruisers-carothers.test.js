const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-ajs-jan-bruisers-carothers-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const BRUISERS_SOURCE = "Bandsintown (AJ's Good Time Bar, 421 Broadway)";
const JAMES_SOURCE = 'Bandsintown';
const EXPECTED = [
  ['2027-01-03', 'The Bruisers', '14:30', '17:45', BRUISERS_SOURCE],
  ['2027-01-06', 'The Bruisers', '14:30', '17:45', BRUISERS_SOURCE],
  ['2027-01-10', 'The Bruisers', '14:30', '17:45', BRUISERS_SOURCE],
  ['2027-01-13', 'The Bruisers', '14:30', '17:45', BRUISERS_SOURCE],
  ['2027-01-06', 'James Carothers', '11:00', '14:00', JAMES_SOURCE],
  ['2027-01-13', 'James Carothers', '11:00', '14:00', JAMES_SOURCE],
  ['2027-01-20', 'James Carothers', '11:00', '14:00', JAMES_SOURCE]
];

function listed() {
  return MANUAL.filter(m => m.bar === 'ajs' && EXPECTED.some(([date, band, start]) => m.date === date && m.band === band && m.start === start));
}

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='ajs' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists the January AJ\'s Bruisers and James Carothers sets once, with existing names and main-floor stage', () => {
  const added = listed();
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.date, m.band, m.start, m.end, m.stage == null ? null : m.stage, m.source]).sort(),
    EXPECTED.map(([date, band, start, end, source]) => [date, band, start, end, null, source]).sort()
  );
  const priorBruisers = MANUAL.filter(m => m.bar === 'ajs' && /bruiser/i.test(m.band || ''));
  assert.ok(priorBruisers.length > 0);
  assert.equal(priorBruisers.every(m => m.band === 'The Bruisers'), true, JSON.stringify(priorBruisers.map(m => m.band)));
  const priorJames = MANUAL.filter(m => m.bar === 'ajs' && /carothers/i.test(m.band || ''));
  assert.ok(priorJames.length > 0);
  assert.equal(priorJames.every(m => m.band === 'James Carothers'), true, JSON.stringify(priorJames.map(m => m.band)));
  const keys = added.map(m => m.date + '|' + m.band + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping AJ\'s Live bands all day placeholders and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const date of [...new Set(EXPECTED.map(r => r[0]))]) {
    slots.forEach((s, i) => ins.run(`${date}-ajs-${i}`, 'ajs', 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2027-01-03');
  L.applyManual('2027-01-03');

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
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
