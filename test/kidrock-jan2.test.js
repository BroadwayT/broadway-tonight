const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-kidrock-jan2-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const DATE = '2027-01-02';
const BAR = 'kidrock';
const PIERCE_SOURCE = "Pierce White and the Enablers' sax player Zach Gilbert (TikTok @ventsolo) DM to Broadway Tonight Dec 19, 2026: Kid Rock's Main Stage Fri/Sat 10 AM; matches Honky Tonk School Kid Rock's sheet Saturday Main 10 AM";
const ORIO_SOURCE = "Anthony Orio's own Instagram post https://www.instagram.com/p/DhitUS5vKv3/ (Dec 29, 2026): Kid Rock's rooftop Jan 2 6-10 PM";
const EXPECTED = [
  ['Pierce White and the Enablers', '10:00', '14:00', 'Main Stage', PIERCE_SOURCE],
  ['Orio', '18:00', '22:00', 'Rooftop', ORIO_SOURCE]
];

function listed() {
  return MANUAL.filter(m => m.date === DATE && m.bar === BAR && EXPECTED.some(([band, start]) => m.band === band && m.start === start));
}

function rows() {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(BAR, DATE);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists the Jan 2 Kid Rock\'s Pierce White and Orio sets once, with existing names and stages', () => {
  const added = listed();
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.band, m.start, m.end, m.stage, m.source]).sort(),
    EXPECTED.slice().sort()
  );
  const priorPierce = MANUAL.filter(m => m.bar === BAR && /pierce white/i.test(m.band || '') && m.date >= '2026-12-19');
  assert.ok(priorPierce.length > 0);
  assert.equal(priorPierce.every(m => m.band === 'Pierce White and the Enablers' && m.stage === 'Main Stage'), true, JSON.stringify(priorPierce));
  const priorOrio = MANUAL.filter(m => m.bar === BAR && m.band === 'Orio' && m.date >= '2026-12-10');
  assert.ok(priorOrio.length > 0);
  assert.equal(priorOrio.every(m => m.stage === 'Rooftop'), true, JSON.stringify(priorOrio));
  assert.equal(MANUAL.some(m => m.date === DATE && m.bar === BAR && /anthony orio/i.test(m.band || '')), false);
  const keys = added.map(m => m.date + '|' + m.bar + '|' + m.band + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping Kid Rock\'s Live bands all day placeholders and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  slots.forEach((s, i) => ins.run(`${DATE}-${BAR}-${i}`, BAR, 'tba', DATE, s[0], s[1], `${DATE}-slot${i}`, 'grid', null));

  L.applyManual(DATE);
  L.applyManual(DATE);

  const list = rows();
  for (const [band, start, end, stage] of EXPECTED) {
    const named = list.filter(r => r.band === band);
    assert.equal(named.length, 1, band + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, stage, 'manual']);
    const slotHour = +start.slice(0, 2);
    const slot = slotHour < 14 ? 0 : slotHour < 18 ? 1 : slotHour < 22 ? 2 : 3;
    const slotRows = list.filter(r => r.id === `${DATE}-${BAR}-${slot}` || (r.set_start === start && r.band === band));
    assert.equal(slotRows.some(isPlaceholder), false, band + ' ' + JSON.stringify(list));
  }
  assert.equal(list.filter(r => r.set_start === '10:00').length, 1, JSON.stringify(list));
  assert.equal(list.filter(r => r.band === 'Orio').length, 1, JSON.stringify(list));
  assert.equal(list.filter(r => r.set_start === '18:00' && isPlaceholder(r)).length, 0, JSON.stringify(list));
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
