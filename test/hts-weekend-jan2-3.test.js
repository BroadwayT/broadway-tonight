const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-hts-weekend-jan2-3-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const SOURCE = 'Honky Tonk School sheet, fetched 2027-01-02';
const ADDED = MANUAL.filter(m => m.source === SOURCE);

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json adds the Honky Tonk School weekend rows once and leaves existing named sets in place', () => {
  assert.equal(ADDED.length, 66, JSON.stringify(ADDED.map(m => [m.date, m.bar, m.start, m.stage, m.band])));
  const keys = ADDED.map(m => [m.date, m.bar, m.band, m.start, m.stage || ''].join('|'));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(ADDED.every(m => m.date === '2027-01-02' || m.date === '2027-01-03'), true);
  assert.equal(ADDED.every(m => ['honkytonkcentral', 'tootsies', 'rippys', 'kidrock'].includes(m.bar)), true);

  const keep = [
    ['2027-01-02', 'honkytonkcentral', 'Dalton Black', '18:00', '3rd Floor'],
    ['2027-01-02', 'tootsies', 'Chad Hamm', '14:00', 'Front Room'],
    ['2027-01-03', 'tootsies', 'Chad Hamm', '14:00', 'Front Room'],
    ['2027-01-02', 'rippys', 'Jenny Wynn', '14:00', 'Rooftop'],
    ['2027-01-02', 'rippys', 'Vinnie / band', '18:00', null],
    ['2027-01-02', 'kidrock', 'Pierce White and the Enablers', '10:00', 'Main Stage'],
    ['2027-01-02', 'kidrock', 'Orio', '18:00', 'Rooftop'],
    ['2027-01-02', 'kidrock', 'John Stone', '14:00', 'Main Stage'],
    ['2027-01-02', 'kidrock', 'Marie Wise-Hawkins', '18:00', '2nd Floor']
  ];
  for (const [date, bar, band, start, stage] of keep) {
    const hit = MANUAL.filter(m => m.date === date && m.bar === bar && m.band === band && m.start === start && (m.stage || null) === stage);
    assert.equal(hit.length, 1, JSON.stringify({ date, bar, band, start, stage, hit }));
  }

  assert.equal(ADDED.some(m => m.date === '2027-01-02' && m.bar === 'kidrock' && m.band === 'John Stone'), false);
  assert.equal(ADDED.some(m => m.date === '2027-01-02' && m.bar === 'kidrock' && /marie wise/i.test(m.band || '')), false);
  assert.equal(MANUAL.some(m => m.date === '2027-01-02' && m.bar === 'tootsies' && m.start === '14:00' && m.band === 'Darren T'), false);
  assert.equal(MANUAL.some(m => m.date === '2027-01-03' && m.bar === 'tootsies' && m.start === '14:00' && m.band === 'Rod Jansen' && !m.stage), false);
});

test('applyManual fills overlapping Live bands all day slots for the HTS weekend rows and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const date of ['2027-01-02', '2027-01-03']) {
    for (const bar of ['honkytonkcentral', 'tootsies', 'rippys', 'kidrock']) {
      slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
    }
  }

  L.applyManual('2027-01-02');
  L.applyManual('2027-01-02');

  for (const m of ADDED) {
    const list = rows(m.bar, m.date);
    const named = list.filter(r => r.band === m.band && r.set_start === m.start && String(r.stage || '') === String(m.stage || ''));
    assert.equal(named.length, 1, JSON.stringify({ m, list }));
    assert.equal(named[0].source, 'manual');
  }

  const htcSat = rows('honkytonkcentral', '2027-01-02');
  assert.equal(htcSat.some(r => r.band === 'Dalton Black' && r.stage === '3rd Floor'), true, JSON.stringify(htcSat));
  assert.equal(htcSat.some(r => r.set_start === '10:00' && isPlaceholder(r)), false, JSON.stringify(htcSat));

  const tootsSat = rows('tootsies', '2027-01-02');
  assert.equal(tootsSat.filter(r => r.band === 'Chad Hamm').length, 1, JSON.stringify(tootsSat));
  assert.equal(tootsSat.some(r => r.band === 'Darren T' && r.set_start === '14:00' && !r.stage), false, JSON.stringify(tootsSat));

  const kidSat = rows('kidrock', '2027-01-02');
  assert.equal(kidSat.filter(r => r.band === 'Pierce White and the Enablers').length, 1, JSON.stringify(kidSat));
  assert.equal(kidSat.filter(r => r.band === 'Orio').length, 1, JSON.stringify(kidSat));
  assert.equal(kidSat.filter(r => r.band === 'John Stone').length, 1, JSON.stringify(kidSat));
  assert.equal(kidSat.filter(r => r.band === 'Marie Wise-Hawkins').length, 1, JSON.stringify(kidSat));
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
