const test = require('node:test');
const assert = require('node:assert/strict');

const SOCIAL = require('../socials');
const ENG = require('../engaged');
const C = require('../confirmed');
const MANUAL = require('../manual-sets.json').sets;

const OFF = new Set(['2026-12-25', '2026-12-26']);

function jessie(date) {
  return MANUAL.filter(m => m.band === 'Jessie Wilson' && m.date === date);
}

test('Jessie Wilson sets link to @jessiewilsonmusic on Instagram and TikTok', () => {
  const s = SOCIAL.forBand('Jessie Wilson');
  assert.deepEqual(s, { instagram: 'jessiewilsonmusic', tiktok: 'jessiewilsonmusic' });
  assert.equal(SOCIAL.instagramUrl(s.instagram), 'https://www.instagram.com/jessiewilsonmusic/');
  assert.equal(SOCIAL.tiktokUrl(s.tiktok), 'https://www.tiktok.com/@jessiewilsonmusic');
  assert.equal(ENG.isEngaged({ band: 'Jessie Wilson' }), true);
  assert.equal(ENG.isEngaged({ band: 'Someone Else', instagram: 'jessiewilsonmusic' }), true);
});

test('Jessie Wilson keeps Friday Luke rooftop 2-6 and Saturday Bell Bottoms Up 4-8, and is out Christmas weekend', () => {
  const fri = jessie('2026-12-18');
  const sat = jessie('2026-12-19');
  assert.equal(fri.length, 1);
  assert.deepEqual(
    [fri[0].bar, fri[0].start, fri[0].end, fri[0].stage],
    ['luke32', '14:00', '18:00', 'Rooftop Stage']
  );
  assert.equal(sat.length, 1);
  assert.deepEqual(
    [sat[0].bar, sat[0].start, sat[0].end, sat[0].stage],
    ['bellbottomsup', '16:00', '20:00', 'Rooftop Stage']
  );
  assert.equal(jessie('2026-12-25').length, 0);
  assert.equal(jessie('2026-12-26').length, 0);

  const nye = jessie('2026-12-31');
  assert.equal(nye.length, 1);
  assert.deepEqual(
    [nye[0].bar, nye[0].start, nye[0].end, nye[0].stage],
    ['casarosa', '14:00', '17:00', 'First Floor']
  );
  assert.match(nye[0].source, /casarosanashville\.com\/music/);

  const standing = MANUAL.filter(m => m.band === 'Jessie Wilson' && m.date >= '2026-12-18');
  assert.ok(standing.length >= 3);
  for (const m of standing) {
    assert.equal(OFF.has(m.date), false, m.date);
    if (m.date === '2026-12-31') {
      assert.deepEqual([m.bar, m.start, m.end, m.stage], ['casarosa', '14:00', '17:00', 'First Floor']);
      assert.match(m.source, /casarosanashville\.com\/music/);
      continue;
    }
    const day = new Date(m.date + 'T12:00:00Z').getUTCDay();
    if (day === 5) {
      assert.deepEqual([m.bar, m.start, m.end, m.stage], ['luke32', '14:00', '18:00', 'Rooftop Stage']);
    } else if (day === 6) {
      assert.deepEqual([m.bar, m.start, m.end, m.stage], ['bellbottomsup', '16:00', '20:00', 'Rooftop Stage']);
    } else {
      assert.fail('unexpected Jessie Wilson date ' + m.date);
    }
    assert.equal(C.isArtistSource(m.source, m.band), true);
    assert.equal(C.isConfirmed({
      date: m.date,
      bar_id: m.bar,
      band: m.band,
      set_start: m.start,
      source: 'manual'
    }), true);
  }
});
