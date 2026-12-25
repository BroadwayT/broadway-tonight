const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-acme-nye-dec31-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SOCIAL = require('../socials');
const MANUAL = require('../manual-sets.json').sets;
const HANDLES = require('../handles.json');

BARS.upsertBars(db);

const DATE = '2026-12-31';
const EXPECTED = [
  ['Space Cowboys', '12:00', '15:00'],
  ['Dylan Farrell', '17:00', '19:30'],
  ['DeRobert & the Half-Truths', '20:30', '22:00'],
  ['Midnight Rodeo', '22:30', '01:30']
];
const SKIPPED = /mgr mike|nashville nye party|rooftop dj/i;

function acmeNye() {
  return MANUAL.filter(m => m.bar === 'acme' && m.date === DATE);
}

function rows() {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='acme' AND s.date=? ORDER BY s.set_start,s.id").all(DATE);
}

test('Dylan Farrell links to @dylanfarrellmusic without a duplicate handles.json row', () => {
  const s = SOCIAL.forBand('Dylan Farrell');
  assert.deepEqual(s, { instagram: 'dylanfarrellmusic', tiktok: null });
  assert.equal(SOCIAL.instagramUrl(s.instagram), 'https://www.instagram.com/dylanfarrellmusic/');
  const listed = (HANDLES.bands || []).filter(b => String(b.name || '').toLowerCase() === 'dylan farrell');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].instagram, 'dylanfarrellmusic');
  const ig = JSON.parse(fs.readFileSync(SOCIAL.IG_FILE, 'utf8'));
  assert.equal(ig.bands['dylan farrell'].handle, 'dylanfarrellmusic');
  for (const name of ['Space Cowboys', 'DeRobert & the Half-Truths', 'Midnight Rodeo']) {
    assert.equal(SOCIAL.forBand(name).instagram, null, name);
  }
});

test('manual-sets.json lists the four Acme Feed & Seed Dec 31 Midnight Rodeo flyer sets once', () => {
  // The rooftop DJ set (MGR Mike, official calendar) was added later from the NYE research; the four flyer sets stay unchanged.
  const listed = acmeNye().filter(m => m.stage == null);
  assert.equal(listed.length, 4, JSON.stringify(listed));
  assert.deepEqual(listed.map(m => [m.band, m.start, m.end]), EXPECTED);
  const rooftop = acmeNye().filter(m => m.stage != null);
  assert.deepEqual(rooftop.map(m => [m.band, m.start, m.end, m.stage]), [['MGR Mike', '21:00', '01:30', 'Rooftop']]);
  for (const m of listed) {
    assert.equal(m.stage, null);
    assert.match(m.source, /@acmenashville/);
    assert.match(m.source, /acmefeedandseed\.com\/calendar/);
    assert.equal(SKIPPED.test(m.band), false, m.band);
  }
  assert.equal(listed[3].end, '01:30');
  assert.equal(listed.some(m => m.date === '2027-01-01'), false);
  const skipped = MANUAL.filter(m => m.bar === 'acme' && m.date === DATE && m.stage == null && SKIPPED.test(m.band + ' ' + (m.source || '')));
  assert.equal(skipped.length, 0, JSON.stringify(skipped));
  const keys = listed.map(m => m.band + '|' + m.start);
  assert.equal(new Set(keys).size, keys.length);
});

test('applyManual fills Acme Dec 31 TBA slots with the four flyer sets and keeps Midnight Rodeo overnight on Dec 31', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  slots.forEach((s, i) => ins.run(`${DATE}-acme-${i}`, 'acme', 'tba', DATE, s[0], s[1], `${DATE}-slot${i}`, 'grid', null));

  L.applyManual(DATE);
  L.applyManual(DATE);

  const named = rows().filter(r => r.band_id !== 'tba' && r.stage == null);
  assert.equal(named.length, 4, JSON.stringify(rows()));
  assert.deepEqual(named.map(r => [r.band, r.set_start, r.set_end, r.stage, r.source]), EXPECTED.map(([band, start, end]) => [band, start, end, null, 'manual']));
  assert.equal(named.some(r => SKIPPED.test(r.band)), false);
  const rooftop = rows().filter(r => r.band_id !== 'tba' && r.stage != null);
  assert.deepEqual(rooftop.map(r => [r.band, r.set_start, r.set_end, r.stage]), [['MGR Mike', '21:00', '01:30', 'Rooftop']]);
  const overnight = named.find(r => r.band === 'Midnight Rodeo');
  assert.deepEqual([overnight.set_start, overnight.set_end], ['22:30', '01:30']);
  const jan1 = db.prepare("SELECT s.id FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id='acme' AND s.date='2027-01-01' AND b.name='Midnight Rodeo'").all();
  assert.equal(jan1.length, 0);
});
