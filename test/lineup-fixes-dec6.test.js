const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-lineup-fixes-dec6-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SRC = require('../sources');
const MANUAL = require('../manual-sets.json').sets;

BARS.upsertBars(db);

const rows = (bar, date) => MANUAL.filter(m => m.bar === bar && m.date === date);
const names = (bar, date) => rows(bar, date).map(m => m.band);

test('DJ filter applies only to Ole Red and Whiskey Row sources', () => {
  const or = SRC.SOURCES.olered[0], wr = SRC.SOURCES.whiskeyrow[0], tr = SRC.SOURCES.tinroof[0];
  assert.equal(SRC.keepAct(or, { name: 'Titans DJ' }), false);
  assert.equal(SRC.keepAct(or, { name: 'DJ Hightower [Premier]' }), false);
  assert.equal(SRC.keepAct(or, { name: 'Matt Ferranti' }), true);
  assert.equal(SRC.keepAct(wr, { name: 'Ryan Lee', raw: 'Late Night Rooftop DJ' }), false);
  assert.equal(SRC.keepAct(wr, { name: 'DJ Travisty', raw: 'Late Night Rooftop DJ' }), false);
  assert.equal(SRC.keepAct(wr, { name: 'Noah Garner', raw: 'Morning Full Band Set' }), true);
  assert.equal(SRC.keepAct(tr, { name: 'DJ RO 615', raw: 'Eagles After Dark DJ' }), true);
});

test('stored scraped DJ rows at Ole Red are dropped, other rows stay', () => {
  db.prepare('INSERT OR IGNORE INTO bands(id,name) VALUES(?,?)').run('act_titans_dj', 'Titans DJ');
  db.prepare('INSERT OR IGNORE INTO bands(id,name) VALUES(?,?)').run('act_real_band', 'Real Band');
  db.prepare('INSERT OR IGNORE INTO bands(id,name) VALUES(?,?)').run('act_tin_dj', 'DJ RO 615');
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,source_url) VALUES(?,?,?,?,?,?,?,?,?)');
  ins.run('2026-12-06-olered-0-x2', 'olered', 'act_titans_dj', '2026-12-06', '10:00', '12:00', '2026-12-06-slot0', 'bar', 'https://olered.com/nashville/calendar/');
  ins.run('2026-12-06-olered-1', 'olered', 'act_titans_dj', '2026-12-06', '14:00', '16:00', '2026-12-06-slot1', 'bar', 'https://olered.com/nashville/calendar/');
  ins.run('2026-12-06-olered-2', 'olered', 'act_real_band', '2026-12-06', '18:00', '22:00', '2026-12-06-slot2', 'bar', 'https://olered.com/nashville/calendar/');
  ins.run('2026-12-06-tinroof-1', 'tinroof', 'act_tin_dj', '2026-12-06', '15:00', '19:00', '2026-12-06-slot1', 'bar', 'https://tinroofbroadway.com/live-music-events/');
  L.dropSkippedDJs('2026-12-06');
  assert.equal(db.prepare('SELECT 1 FROM sets WHERE id=?').get('2026-12-06-olered-0-x2'), undefined);
  const g = db.prepare('SELECT band_id,source,set_start,set_end FROM sets WHERE id=?').get('2026-12-06-olered-1');
  assert.deepEqual(g, { band_id: 'tba', source: 'grid', set_start: '14:00', set_end: '18:00' });
  assert.equal(db.prepare('SELECT band_id FROM sets WHERE id=?').get('2026-12-06-olered-2').band_id, 'act_real_band');
  assert.equal(db.prepare('SELECT band_id FROM sets WHERE id=?').get('2026-12-06-tinroof-1').band_id, 'act_tin_dj');
});

test('manual sets match the bars own pages for Dec 6 and 7', () => {
  assert.ok(!names('wildhorse', '2026-12-06').includes('Andrea Guess'));
  assert.ok(names('wildhorse', '2026-12-06').includes('Tawna Goforth'));
  assert.ok(!names('tinroof', '2026-12-06').includes('Trey Lewis'));
  const hype = rows('tinroof', '2026-12-06').find(m => m.band === 'Hype Creek');
  assert.equal(hype.start, '22:30'); assert.equal(hype.end, '02:30');
  assert.ok(!names('goodnight', '2026-12-07').includes('Layken Urie'));
  const mk = rows('goodnight', '2026-12-07').find(m => m.band === 'Mike Kindel');
  assert.equal(mk.start, '21:00'); assert.equal(mk.end, '01:00');
  // Legends: the bar lists Los Honky Tonkers; T.J. Powers stays because his own post lists Legends that day.
  assert.ok(names('legends', '2026-12-06').includes('Los Honky Tonkers'));
  assert.ok(names('legends', '2026-12-06').includes('T.J. Powers'));
});

test('no Whiskey Row DJ rows and no other-location Ole Red rows in manual sets', () => {
  for (const d of ['2026-12-06', '2026-12-07']) for (const n of names('whiskeyrow', d)) assert.ok(!['Ryan Lee', '3eachhouse', 'D-Wake'].includes(n), n);
  const other = ['Brian Allison', 'Billy Mac', 'Taylor Teasley and Tori Hughes', 'Michael Vango', 'Lexi Lew', 'Frank Garrett & Left of Centre', 'Gracia', 'Desert Heat'];
  for (const m of MANUAL) if (m.bar === 'olered' && m.date >= '2026-12-06' && m.date <= '2026-12-12') assert.ok(!other.includes(m.band), m.band + ' ' + m.date);
  const nash = ['Matt Ferranti', 'Renata The Band', 'Bellim', 'Mathew Barringer', 'The Overall Protocol'];
  assert.deepEqual(names('olered', '2026-12-06').sort(), nash.slice().sort());
});
