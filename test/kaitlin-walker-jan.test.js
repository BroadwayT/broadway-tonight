const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-kaitlin-walker-jan-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SOCIAL = require('../socials');
const ENG = require('../engaged');
const C = require('../confirmed');
const MANUAL = require('../manual-sets.json').sets;
const HANDLES = require('../handles.json');
const ENGAGED_BANDS = require('../engaged-bands.json');
const STORY_ENGAGED = require('../social/stories/engaged.json');

BARS.upsertBars(db);

const EXPECTED = [
  ['2027-01-02', 'redneckriviera', '14:00', '18:00'],
  ['2027-01-06', 'tinroof', '18:30', '22:00'],
  ['2027-01-07', 'luckybastard', '14:00', '18:00'],
  ['2027-01-13', 'tinroof', '18:30', '22:00'],
  ['2027-01-14', 'luckybastard', '14:00', '18:00'],
  ['2027-01-20', 'tinroof', '18:30', '22:00'],
  ['2027-01-21', 'luckybastard', '14:00', '18:00'],
  ['2027-01-23', 'redneckriviera', '14:00', '18:00'],
  ['2027-01-27', 'tinroof', '18:30', '22:00'],
  ['2027-01-28', 'luckybastard', '14:00', '18:00'],
  ['2027-01-30', 'redneckriviera', '14:00', '18:00']
];

function kaitlinJan() {
  return MANUAL.filter(m => String(m.band || '').toLowerCase() === 'kaitlin walker' && String(m.date || '').startsWith('2027-01-'));
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

test('Kaitlin Walker links to @intoxikaitlin and is marked engaged', () => {
  const s = SOCIAL.forBand('Kaitlin Walker');
  assert.deepEqual(s, { instagram: 'intoxikaitlin', tiktok: null });
  assert.equal(SOCIAL.instagramUrl(s.instagram), 'https://www.instagram.com/intoxikaitlin/');
  assert.equal(ENG.isEngaged({ band: 'Kaitlin Walker' }), true);
  assert.equal(ENG.isEngaged({ band: 'kaitlin walker' }), true);
  assert.equal(ENG.engagedInstagram({ band: 'Kaitlin Walker' }), 'intoxikaitlin');
  const listed = (HANDLES.bands || []).filter(b => String(b.name || '').toLowerCase() === 'kaitlin walker');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].instagram, 'intoxikaitlin');
  const ig = JSON.parse(fs.readFileSync(SOCIAL.IG_FILE, 'utf8'));
  assert.equal(ig.bands['kaitlin walker'].handle, 'intoxikaitlin');
  const engaged = (Array.isArray(ENGAGED_BANDS) ? ENGAGED_BANDS : ENGAGED_BANDS.bands).filter(b => String(b.name || '').toLowerCase() === 'kaitlin walker');
  assert.equal(engaged.length, 1);
  assert.equal(engaged[0].instagram, 'intoxikaitlin');
  assert.equal(STORY_ENGAGED.bands.includes('kaitlin walker'), true);
  assert.match(STORY_ENGAGED._sources['kaitlin walker'], /Dec 21, 2026/);
});

test('manual-sets.json lists Kaitlin Walker January 2027 Lower Broadway sets once, without Basement East', () => {
  const listed = kaitlinJan();
  assert.equal(listed.length, 11, JSON.stringify(listed));
  assert.deepEqual(
    listed.map(m => [m.date, m.bar, m.start, m.end]).sort(),
    EXPECTED.slice().sort()
  );
  for (const m of listed) {
    assert.equal(m.band, 'kaitlin walker');
    assert.equal(m.stage, null);
    assert.match(m.source, /@intoxikaitlin/);
    assert.match(m.source, /Dec 21, 2026/);
    assert.equal(C.isArtistSource(m.source, m.band), true);
  }
  assert.equal(listed.some(m => m.date === '2027-01-12'), false);
  assert.equal(MANUAL.some(m => /basement east/i.test(m.bar + ' ' + (m.source || '') + ' ' + (m.band || '')) && String(m.date || '').startsWith('2027-01-')), false);
  const keys = listed.map(m => m.date + '|' + m.bar + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual fills the open TBA slots for Kaitlin Walker January 2027 without duplicating', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [date, bar] of EXPECTED) {
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  for (const date of [...new Set(EXPECTED.map(r => r[0]))]) {
    L.applyManual(date);
    L.applyManual(date);
  }

  for (const [date, bar, start, end] of EXPECTED) {
    const named = rows(bar, date).filter(r => String(r.band || '').toLowerCase() === 'kaitlin walker');
    assert.equal(named.length, 1, JSON.stringify(rows(bar, date)));
    assert.deepEqual([named[0].set_start, named[0].set_end, named[0].stage, named[0].source], [start, end, null, 'manual']);
  }
});
