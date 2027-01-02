const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-chad-hamm-jan-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const SOURCE = "Chad Hamm's own Instagram DM to Broadway Tonight, Jan 1, 2027 6:04 PM PT: new 2027 Tootsie's schedule WED 2-6 front room, FRI 2-6 back room, SAT 2-6 front room, SUN 2-6 front room. Matches his Dec 31, 2026 IG post https://www.instagram.com/p/DhnpZtegFNY/";
const STAGE_BY_DAY = { 0: 'Front Room', 3: 'Front Room', 5: 'Back Room', 6: 'Front Room' };

function expectedDates() {
  const out = [];
  for (let d = 2; d <= 31; d++) {
    const date = '2027-01-' + String(d).padStart(2, '0');
    const stage = STAGE_BY_DAY[new Date(date + 'T12:00:00Z').getUTCDay()];
    if (stage) out.push([date, stage]);
  }
  return out;
}

function chadJan() {
  return MANUAL.filter(m => m.band === 'Chad Hamm' && String(m.date || '') >= '2027-01-02' && String(m.date || '') <= '2027-01-31');
}

function rows(date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='tootsies' AND s.date=? ORDER BY s.set_start,s.id").all(date);
}

function isPlaceholder(r) {
  return r.band === 'Live bands all day' || r.band_id === 'tba' || r.source === 'grid';
}

test('manual-sets.json lists Chad Hamm Tootsie\'s January 2027 standing schedule once, with Front Room and Back Room', () => {
  const expected = expectedDates();
  const listed = chadJan();
  assert.equal(listed.length, expected.length, JSON.stringify(listed));
  assert.deepEqual(
    listed.map(m => [m.date, m.bar, m.start, m.end, m.stage, m.source]).sort(),
    expected.map(([date, stage]) => [date, 'tootsies', '14:00', '18:00', stage, SOURCE]).sort()
  );
  const keys = listed.map(m => m.date + '|' + m.bar + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
  const otherJan = MANUAL.filter(m => /chad hamm/i.test(m.band || '') && String(m.date || '').startsWith('2027-01-') && (m.date < '2027-01-02' || m.date > '2027-01-31' || m.bar !== 'tootsies' || m.start !== '14:00'));
  assert.deepEqual(otherJan.map(m => [m.date, m.bar, m.start, m.end, m.stage]), [['2027-01-01', 'tootsies', '14:00', '18:00', 'Back Room']]);
  const otherTootsies = MANUAL.filter(m => m.bar === 'tootsies' && String(m.date || '') >= '2027-01-02' && String(m.date || '') <= '2027-01-31' && m.start === '14:00' && m.band !== 'Chad Hamm' && (m.stage == null || m.stage === '' || m.stage === 'Front Room' || m.stage === 'Back Room'));
  assert.deepEqual(otherTootsies, []);
});

test('applyManual replaces the Tootsie\'s 2 PM Live bands all day placeholder with Chad Hamm and does not duplicate', () => {
  const expected = expectedDates();
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [date] of expected) {
    slots.forEach((s, i) => ins.run(`${date}-tootsies-${i}`, 'tootsies', 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2027-01-02');
  L.applyManual('2027-01-02');

  for (const [date, stage] of expected) {
    const list = rows(date);
    const chad = list.filter(r => r.band === 'Chad Hamm');
    assert.equal(chad.length, 1, date + ' ' + JSON.stringify(list));
    assert.deepEqual([chad[0].set_start, chad[0].set_end, chad[0].stage, chad[0].source], ['14:00', '18:00', stage, 'manual']);
    const twoPm = list.filter(r => r.set_start === '14:00');
    const chadSlot = twoPm.filter(r => r.band === 'Chad Hamm' || r.stage === stage || !r.stage);
    assert.equal(chadSlot.filter(r => r.band === 'Chad Hamm').length, 1, date + ' ' + JSON.stringify(twoPm));
    assert.equal(chadSlot.some(isPlaceholder), false, date + ' ' + JSON.stringify(twoPm));
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
