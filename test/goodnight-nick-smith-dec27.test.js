const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-goodnight-nick-smith-dec27-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SOCIAL = require('../socials');
const MANUAL = require('../manual-sets.json').sets;
const HANDLES = require('../handles.json');

BARS.upsertBars(db);

const GOODNIGHT = [
  ['Jabe Burgess', '10:00', '14:00'],
  ['Maggie Baker', '14:00', '18:00'],
  ['Thomas Larson', '18:00', '22:00'],
  ['RATILLA', '22:00', '02:30']
];

const NICK = [
  ['2026-12-28', 'jbjs', '12:00', '16:00', null],
  ['2026-12-29', 'wildhorse', '14:30', '18:30', null],
  ['2026-12-30', 'jbjs', '15:00', '18:00', null],
  ['2026-12-31', 'flp', '11:00', '14:00', null],
  ['2026-12-31', 'bootleggers', '21:00', '01:00', 'With John Hibbard & The Haybirds; NYE ticketed show (code NYE1)'],
  ['2027-01-01', 'bootleggers', '10:00', '14:00', 'Acoustic']
];

const HANDLE_ROWS = [
  ['Maggie Baker', 'maggiebakermusic'],
  ['Thomas Larson', 'thomaslarsonmusic'],
  ['RATILLA', 'ratillaband'],
  ['Nick Tyler', 'ntylermusic'],
  ['Jabe Burgess', 'jabeburgess'],
  ['Nick Smith', 'nicksmithnashville']
];

function listed(date, bar, band) {
  return MANUAL.filter(m => m.date === date && m.bar === bar && m.band === band);
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.note,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

test('artist Instagram handles are stored once for the Dec 27 Goodnight and Nick Smith updates', () => {
  const ig = JSON.parse(fs.readFileSync(SOCIAL.IG_FILE, 'utf8'));
  for (const [name, handle] of HANDLE_ROWS) {
    assert.equal(SOCIAL.forBand(name).instagram, handle, name);
    const listedHandles = (HANDLES.bands || []).filter(b => String(b.name || '').toLowerCase() === name.toLowerCase());
    assert.equal(listedHandles.length, 1, name);
    assert.equal(listedHandles[0].instagram, handle, name);
    assert.equal(ig.bands[name.toLowerCase()].handle, handle, name);
  }
});

test('manual-sets.json lists Goodnight Dec 27 Main Floor sets once and does not invent a Nick Tyler row', () => {
  for (const [band, start, end] of GOODNIGHT) {
    const hits = listed('2026-12-27', 'goodnight', band);
    assert.equal(hits.length, 1, JSON.stringify({ band, hits }));
    assert.deepEqual([hits[0].start, hits[0].end, hits[0].stage ?? null], [start, end, null]);
    assert.match(hits[0].source, /@goodnightnash/);
  }
  assert.equal(listed('2026-12-27', 'goodnight', 'Maggie Baker').length, 1);
  assert.equal(MANUAL.some(m => m.date === '2026-12-27' && m.bar === 'goodnight' && /nick tyler/i.test(m.band)), false);
  const keys = GOODNIGHT.map(([band, start]) => band + '|' + start);
  assert.equal(new Set(keys).size, keys.length);
});

test('manual-sets.json lists Nick Smith Dec 28-Jan 1 sets once, with Acoustic on Jan 1', () => {
  for (const [date, bar, start, end, note] of NICK) {
    const hits = listed(date, bar, 'Nick Smith');
    assert.equal(hits.length, 1, JSON.stringify({ date, bar, hits }));
    assert.deepEqual([hits[0].start, hits[0].end, hits[0].note ?? null], [start, end, note]);
  }
  assert.equal(BARS.BARS.find(b => b[0] === 'jbjs')[1], "JBJ's Nashville");
  assert.equal(BARS.BARS.find(b => b[0] === 'wildhorse')[1], "Luke Combs' Category 10");
  assert.equal(BARS.BARS.find(b => b[0] === 'flp')[1], "Garth Brooks' Friends in Low Places");
  assert.equal(BARS.BARS.find(b => b[0] === 'bootleggers')[1], 'Bootleggers Inn');
});

test('applyManual loads the Goodnight Dec 27 and Nick Smith sets without duplicating', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  const nights = [
    ['2026-12-27', 'goodnight'],
    ...NICK.map(([date, bar]) => [date, bar])
  ];
  for (const [date, bar] of nights) {
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  for (const date of [...new Set(nights.map(r => r[0]))]) {
    L.applyManual(date);
    L.applyManual(date);
  }

  for (const [band, start, end] of GOODNIGHT) {
    const named = rows('goodnight', '2026-12-27').filter(r => r.band === band && r.set_start === start);
    assert.equal(named.length, 1, JSON.stringify({ band, rows: rows('goodnight', '2026-12-27') }));
    assert.deepEqual([named[0].set_end, named[0].stage, named[0].source], [end, null, 'manual']);
  }

  for (const [date, bar, start, end, note] of NICK) {
    const named = rows(bar, date).filter(r => r.band === 'Nick Smith');
    assert.equal(named.length, 1, JSON.stringify({ date, bar, rows: rows(bar, date) }));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].note || null, named[0].source], [start, end, note, 'manual']);
  }
});

test.after(() => {
  try { fs.unlinkSync(process.env.DB_PATH); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-wal'); } catch (e) {}
  try { fs.unlinkSync(process.env.DB_PATH + '-shm'); } catch (e) {}
});
