const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = path.join(os.tmpdir(), 'bt-mac-watts-dec-' + process.pid + '.db');

const db = require('../db');
const BARS = require('../bars');
const L = require('../lineup');
const SOCIAL = require('../socials');
const ENG = require('../engaged');
const MANUAL = require('../manual-sets.json').sets;
const HANDLES = require('../handles.json');

BARS.upsertBars(db);

function mac(date, bar) {
  return MANUAL.filter(m => m.band === 'Mac Watts' && m.date === date && m.bar === bar);
}

function rows(bar, date) {
  return db.prepare("SELECT s.id,s.band_id,s.set_start,s.set_end,s.stage,s.source,b.name band FROM sets s JOIN bands b ON b.id=s.band_id WHERE s.bar_id=? AND s.date=? ORDER BY s.set_start,s.id").all(bar, date);
}

test('Mac Watts keeps @macwattsmusic on Instagram and TikTok without a duplicate handles.json row', () => {
  const s = SOCIAL.forBand('Mac Watts');
  assert.deepEqual(s, { instagram: 'macwattsmusic', tiktok: 'macwattsmusic' });
  assert.equal(SOCIAL.instagramUrl(s.instagram), 'https://www.instagram.com/macwattsmusic/');
  assert.equal(SOCIAL.tiktokUrl(s.tiktok), 'https://www.tiktok.com/@macwattsmusic');
  assert.equal(ENG.isEngaged({ band: 'Mac Watts' }), true);
  const listed = (HANDLES.bands || []).filter(b => String(b.name || '').toLowerCase() === 'mac watts');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].instagram, 'macwattsmusic');
  const ig = JSON.parse(fs.readFileSync(SOCIAL.IG_FILE, 'utf8'));
  assert.equal(ig.bands['mac watts'].handle, 'macwattsmusic');
});

test('manual-sets.json lists Mac Watts remaining December 2026 sets once, with bar slot times', () => {
  const teddys = mac('2026-12-28', 'teddys');
  const stage = mac('2026-12-30', 'bootbarn');
  const friends = mac('2026-12-30', 'flp');
  assert.equal(teddys.length, 1, JSON.stringify(teddys));
  assert.equal(stage.length, 1, JSON.stringify(stage));
  assert.equal(friends.length, 1, JSON.stringify(friends));
  assert.deepEqual([teddys[0].start, teddys[0].end, teddys[0].stage], ['19:30', '22:30', null]);
  assert.deepEqual([stage[0].start, stage[0].end, stage[0].stage], ['14:45', '18:15', null]);
  assert.deepEqual([friends[0].start, friends[0].end, friends[0].stage], ['18:00', '22:00', null]);
  assert.match(teddys[0].source, /@macwattsmusic/);
  assert.match(stage[0].source, /14:45-18:15/);
  assert.match(friends[0].source, /6 pm - 10 pm/);
  const remaining = MANUAL.filter(m => m.band === 'Mac Watts' && m.date >= '2026-12-24');
  assert.deepEqual(
    remaining.map(m => [m.date, m.bar, m.start, m.end]).sort(),
    [
      ['2026-12-28', 'teddys', '19:30', '22:30'],
      ['2026-12-30', 'bootbarn', '14:45', '18:15'],
      ['2026-12-30', 'flp', '18:00', '22:00']
    ]
  );
});

test('applyManual fills the open TBA slots for Mac Watts Dec 28 and Dec 30 without duplicating', () => {
  const ins = db.prepare('INSERT OR REPLACE INTO sets(id,bar_id,band_id,date,set_start,set_end,set_window_id,source,stage) VALUES(?,?,?,?,?,?,?,?,?)');
  const slots = [['10:00', '14:00'], ['14:00', '18:00'], ['18:00', '22:00'], ['22:00', '02:00']];
  for (const [bar, date] of [['teddys', '2026-12-28'], ['bootbarn', '2026-12-30'], ['flp', '2026-12-30']]) {
    slots.forEach((s, i) => ins.run(`${date}-${bar}-${i}`, bar, 'tba', date, s[0], s[1], `${date}-slot${i}`, 'grid', null));
  }

  L.applyManual('2026-12-28');
  L.applyManual('2026-12-28');

  const teddys = rows('teddys', '2026-12-28').filter(r => r.band === 'Mac Watts');
  assert.equal(teddys.length, 1, JSON.stringify(rows('teddys', '2026-12-28')));
  assert.deepEqual([teddys[0].set_start, teddys[0].set_end, teddys[0].stage, teddys[0].source], ['19:30', '22:30', null, 'manual']);
  assert.equal(rows('teddys', '2026-12-28').some(r => r.band_id === 'tba' && r.set_start === '18:00'), false);

  const stage = rows('bootbarn', '2026-12-30').filter(r => r.band === 'Mac Watts');
  assert.equal(stage.length, 1, JSON.stringify(rows('bootbarn', '2026-12-30')));
  assert.deepEqual([stage[0].set_start, stage[0].set_end, stage[0].stage, stage[0].source], ['14:45', '18:15', null, 'manual']);
  assert.equal(rows('bootbarn', '2026-12-30').some(r => r.band_id === 'tba' && r.set_start === '14:00'), false);

  const friends = rows('flp', '2026-12-30').filter(r => r.band === 'Mac Watts');
  assert.equal(friends.length, 1, JSON.stringify(rows('flp', '2026-12-30')));
  assert.deepEqual([friends[0].set_start, friends[0].set_end, friends[0].stage, friends[0].source], ['18:00', '22:00', null, 'manual']);
  assert.equal(rows('flp', '2026-12-30').some(r => r.band_id === 'tba' && r.set_start === '18:00'), false);
});
