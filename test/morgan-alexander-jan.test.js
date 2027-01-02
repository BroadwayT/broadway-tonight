const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-morgan-alexander-jan-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const PREFIX = "Morgan Alexander's official website https://www.morganalexandermusic.com/shows (Bandsintown tour widget), seen Jan 1, 2027: ";
const EXPECTED = [
  ['2027-01-11', 'olered', '11:00', '15:00', null, PREFIX + 'https://www.bandsintown.com/e/109331709'],
  ['2027-01-18', 'olered', '11:00', '15:00', null, PREFIX + 'https://www.bandsintown.com/e/109331714'],
  ['2027-01-25', 'olered', '11:00', '15:00', null, PREFIX + 'https://www.bandsintown.com/e/109331721'],
  ['2027-01-12', 'wildhorse', '19:00', '22:00', 'The Honky-Tonk', PREFIX + 'https://www.bandsintown.com/e/109331712'],
  ['2027-01-26', 'wildhorse', '19:00', '22:00', 'The Honky-Tonk', PREFIX + 'https://www.bandsintown.com/e/109331723'],
  ['2027-01-21', 'wildhorse', '15:30', '19:30', 'Hurricane Hall', PREFIX + 'https://www.bandsintown.com/e/109331715'],
  ['2027-01-23', 'wildhorse', '14:30', '18:30', 'Hurricane Hall', PREFIX + 'https://www.bandsintown.com/e/109331718']
];

function morganJan() {
  return MANUAL.filter(m => m.band === 'Morgan Alexander' && String(m.date || '').startsWith('2027-01-'));
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists Morgan Alexander January 2027 Ole Red and Category 10 sets once, with Category 10 stage labels', () => {
  const listed = morganJan();
  const added = listed.filter(m => EXPECTED.some(([date, bar, start]) => m.date === date && m.bar === bar && m.start === start));
  assert.equal(added.length, EXPECTED.length, JSON.stringify(added));
  assert.deepEqual(
    added.map(m => [m.date, m.bar, m.start, m.end, m.stage == null ? null : m.stage, m.source]).sort(),
    EXPECTED.slice().sort()
  );
  const jan5 = listed.find(m => m.date === '2027-01-05' && m.bar === 'wildhorse' && m.start === '19:00');
  assert.ok(jan5, JSON.stringify(listed));
  assert.equal(jan5.stage, 'The Honky-Tonk');
  const keys = listed.map(m => m.date + '|' + m.bar + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(listed.filter(m => m.date === '2027-01-04' && m.bar === 'olered').length, 1);
});

test('applyManual replaces overlapping TBA placeholders with Morgan Alexander January sets and does not duplicate', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  const nights = [...EXPECTED, ['2027-01-05', 'wildhorse', '19:00', '22:00', 'The Honky-Tonk']];
  for (const [date, bar] of nights) {
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  for (const date of [...new Set(nights.map(r => r[0]))]) {
    L.applyManual(date);
    L.applyManual(date);
  }

  for (const [date, bar, start, end, stage] of nights) {
    const list = rows(bar, date);
    const named = list.filter(r => r.band === 'Morgan Alexander');
    assert.equal(named.length, 1, date + ' ' + JSON.stringify(list));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, stage, 'manual']);
    const slotHour = +start.slice(0, 2);
    const slot = slotHour < 14 ? 0 : slotHour < 18 ? 1 : slotHour < 22 ? 2 : 3;
    const slotRows = list.filter(r => r.id === `${date}-${bar}-${slot}` || (r.set_start === start && r.band === 'Morgan Alexander'));
    assert.equal(slotRows.some(isPlaceholder), false, date + ' ' + JSON.stringify(list));
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
