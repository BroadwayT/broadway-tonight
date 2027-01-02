const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-john-stone-jan-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const SOURCE = "John Stone's own shows page https://johnstonecountry.com/shows standing schedule (Kid Rock's Tue 6-10, Wed 6-10, Fri 2-6, Sat 2-6), matching the Honky Tonk School sheet";
const EVENING = ['2027-01-05', '2027-01-06', '2027-01-12', '2027-01-13', '2027-01-19', '2027-01-20', '2027-01-26', '2027-01-27'];
const AFTERNOON = ['2027-01-02', '2027-01-08', '2027-01-09', '2027-01-15', '2027-01-16', '2027-01-22', '2027-01-23', '2027-01-29', '2027-01-30'];
const EXPECTED = [
  ...EVENING.map(date => [date, '18:00', '22:00']),
  ...AFTERNOON.map(date => [date, '14:00', '18:00'])
];

function johnJan() {
  return MANUAL.filter(m => m.band === 'John Stone' && m.bar === 'kidrock' && String(m.date || '').startsWith('2027-01-'));
}

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='kidrock' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists John Stone January 2027 Kid Rock\'s standing schedule once, on Main Stage', () => {
  const listed = johnJan();
  assert.equal(listed.length, EXPECTED.length, JSON.stringify(listed));
  assert.deepEqual(
    listed.map(m => [m.date, m.start, m.end, m.stage, m.source]).sort(),
    EXPECTED.map(([date, start, end]) => [date, start, end, 'Main Stage', SOURCE]).sort()
  );
  const prior = MANUAL.filter(m => m.bar === 'kidrock' && /john stone/i.test(m.band || '') && m.date < '2027-01-01');
  assert.ok(prior.length > 0);
  assert.equal(prior.every(m => m.band === 'John Stone'), true, JSON.stringify(prior.map(m => m.band)));
  const keys = listed.map(m => m.date + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual replaces the overlapping Kid Rock\'s Live bands all day placeholders with John Stone and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [date] of EXPECTED) {
    slots.forEach((s, i) => ins.run(`${date}-kidrock-${i}`, 'kidrock', 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  for (const date of [...new Set(EXPECTED.map(r => r[0]))]) {
    L.applyManual(date);
    L.applyManual(date);
  }

  for (const [date, start, end] of EXPECTED) {
    const list = rows(date);
    const named = list.filter(r => r.band === 'John Stone');
    assert.equal(named.length, 1, date + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, 'Main Stage', 'manual']);
    const slotHour = +start.slice(0, 2);
    const slot = slotHour < 14 ? 0 : slotHour < 18 ? 1 : slotHour < 22 ? 2 : 3;
    const slotRows = list.filter(r => r.id === `${date}-kidrock-${slot}` || (r.set_start === start && r.band === 'John Stone'));
    assert.equal(slotRows.some(isPlaceholder), false, date + ' ' + JSON.stringify(list));
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
