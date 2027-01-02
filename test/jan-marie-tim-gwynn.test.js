const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-jan-marie-tim-gwynn-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const MARIE_SOURCE = "Marie Wise-Hawkins' own Facebook flyer 'New Year's Week Shows', about Dec 27, 2026: Kid Rock's 2nd Floor, Saturday Jan 2, 6-10 PM";
const TIM_SOURCE = "Tim Andrews' own Facebook posts, Dec 12 and Dec 18, 2026: weekly Friday through Monday, 6 PM at Rippy's";
const GWYNN_SOURCE = "Gwynn Sisters' own Instagram and Facebook posts, Dec 21, 2026: Rippy's Friday Jan 8, 10 AM-2 PM";

const EXPECTED = [
  ['2027-01-02', 'kidrock', 'Marie Wise-Hawkins', '18:00', '22:00', '2nd Floor', MARIE_SOURCE],
  ['2027-01-04', 'rippys', 'Tim Andrews', '18:00', '22:00', null, TIM_SOURCE],
  ['2027-01-08', 'rippys', 'Tim Andrews', '18:00', '22:00', 'Side Room', TIM_SOURCE],
  ['2027-01-09', 'rippys', 'Tim Andrews', '18:00', '22:00', 'Side Room', TIM_SOURCE],
  ['2027-01-10', 'rippys', 'Tim Andrews', '18:00', '22:00', null, TIM_SOURCE],
  ['2027-01-08', 'rippys', 'Gwynn Sisters', '10:00', '14:00', 'Side Room', GWYNN_SOURCE]
];

function listed() {
  return MANUAL.filter(m => EXPECTED.some(([date, bar, band, start]) => m.date === date && m.bar === bar && m.band === band && m.start === start));
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists the new Marie, Tim Andrews, and Gwynn Sisters January sets once, with existing names and stages', () => {
  const added = listed();
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.date, m.bar, m.band, m.start, m.end, m.stage == null ? null : m.stage, m.source]).sort(),
    EXPECTED.slice().sort()
  );
  assert.equal(MANUAL.some(m => /the gwynn sisters/i.test(m.band || '')), false);
  assert.equal(MANUAL.filter(m => m.bar === 'rippys' && m.band === 'Tim Andrews' && ['2027-01-04', '2027-01-08', '2027-01-09', '2027-01-10'].includes(m.date)).length, 4);
  const priorMarie = MANUAL.filter(m => m.bar === 'kidrock' && m.band === 'Marie Wise-Hawkins');
  assert.ok(priorMarie.length >= 2);
  assert.equal(priorMarie.every(m => m.stage === '2nd Floor'), true, JSON.stringify(priorMarie));
  const priorGwynn = MANUAL.filter(m => m.bar === 'rippys' && m.band === 'Gwynn Sisters' && m.date >= '2026-12-11');
  assert.ok(priorGwynn.length > 0);
  assert.equal(priorGwynn.every(m => m.stage === 'Side Room'), true, JSON.stringify(priorGwynn));
  const keys = added.map(m => m.date + '|' + m.bar + '|' + m.band + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping Live bands all day placeholders for the new January sets and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [date, bar] of EXPECTED) {
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  for (const date of [...new Set(EXPECTED.map(r => r[0]))]) {
    L.applyManual(date);
    L.applyManual(date);
  }

  for (const [date, bar, band, start, end, stage] of EXPECTED) {
    const list = rows(bar, date);
    const named = list.filter(r => r.band === band);
    assert.equal(named.length, 1, date + ' ' + band + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, stage, 'manual']);
    const slotHour = +start.slice(0, 2);
    const slot = slotHour < 14 ? 0 : slotHour < 18 ? 1 : slotHour < 22 ? 2 : 3;
    const slotRows = list.filter(r => r.id === `${date}-${bar}-${slot}` || (r.set_start === start && r.band === band));
    assert.equal(slotRows.some(isPlaceholder), false, date + ' ' + band + ' ' + JSON.stringify(list));
  }

  const kidrock = rows('kidrock', '2027-01-02');
  assert.equal(kidrock.filter(r => r.band === 'Orio').length, 1, JSON.stringify(kidrock));
  assert.equal(kidrock.filter(r => r.band === 'Marie Wise-Hawkins').length, 1, JSON.stringify(kidrock));
  assert.equal(kidrock.filter(r => r.set_start === '18:00' && isPlaceholder(r)).length, 0, JSON.stringify(kidrock));
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
