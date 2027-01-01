const test = require('node:test');
const assert = require('node:assert');
const BW = require('../public/broadway-walk.js');
const { BARS } = require('../bars.js');

test('every bar lands on a Broadway block side or the nearby section, none dropped', () => {
  const bars = BARS.map(([barId, name, address], i) => ({ barId, name, address, streetOrder: i + 1 }));
  const L = BW.layout(bars);
  const placed = L.blocks.reduce((n, b) => n + b.north.length + b.south.length, 0) + L.nearby.bars.length;
  assert.equal(placed, BARS.length);
  assert.deepEqual(L.blocks.map(b => b.label), ['1ST \u2013 2ND AVE', '2ND \u2013 3RD AVE', '3RD \u2013 4TH AVE', '4TH \u2013 5TH AVE']);
  const find = id => {
    for (const b of L.blocks) for (const side of ['north', 'south']) if (b[side].some(x => x.barId === id)) return b.label + ' ' + side;
    return L.nearby.bars.some(x => x.barId === id) ? 'nearby' : null;
  };
  assert.equal(find('hardrock'), '1ST \u2013 2ND AVE north');
  assert.equal(find('acme'), '1ST \u2013 2ND AVE south');
  assert.equal(find('kidrock'), '2ND \u2013 3RD AVE south');
  assert.equal(find('olered'), '3RD \u2013 4TH AVE north');
  assert.equal(find('honkytonkcentral'), '3RD \u2013 4TH AVE south');
  assert.equal(find('tootsies'), '4TH \u2013 5TH AVE north');
  assert.equal(find('adcocks'), '4TH \u2013 5TH AVE south');
  assert.equal(find('rippys'), '4TH \u2013 5TH AVE south');
  const south400 = L.blocks[3].south.map(x => x.barId);
  assert.ok(south400.indexOf('flp') < south400.indexOf('adcocks'));
  assert.ok(south400.indexOf('adcocks') < south400.indexOf('boogiebar'));
  assert.equal(south400[south400.indexOf('adcocks') + 1], 'boogiebar');
  for (const id of ['dochollidays', 'stillery', 'wildhorse', 'bellbottomsup', 'thisbar', 'teddys']) assert.equal(find(id), 'nearby', id);
});

test('even numbers are North Side, odd are South Side, ordered river to 5th', () => {
  assert.deepEqual(BW.placeBar('416 Broadway'), { zone: 'broadway', block: 4, side: 'north', number: 416 });
  assert.deepEqual(BW.placeBar('423 Broadway'), { zone: 'broadway', block: 4, side: 'south', number: 423 });
  assert.equal(BW.placeBar('501 Broadway').zone, 'nearby');
  assert.equal(BW.placeBar('104 Rep. John Lewis Way S').street, '5th Ave (Rep. John Lewis Way) S');
  const L = BW.layout([{ barId: 'b', address: '422 Broadway' }, { barId: 'a', address: '400 Broadway' }]);
  assert.deepEqual(L.blocks[0].north.map(x => x.barId), ['a', 'b']);
});

test('bar status shows every stage on now, time left, and the next named set', () => {
  const sets = [
    { band: 'Main Band', set_start: '18:00', set_end: '22:00', stage: null },
    { band: 'Roof Band', set_start: '19:00', set_end: '20:05', stage: 'Rooftop', engaged: true },
    { band: 'Diego Latorre', set_start: '22:00', set_end: '02:00', stage: null },
    { band: 'DJ Spinz', set_start: '19:00', set_end: '23:00', stage: '2nd Floor' }
  ];
  const st = BW.barStatus(sets, '19:20');
  assert.equal(st.state, 'live');
  assert.deepEqual(st.live.map(a => [a.band, a.stage, a.left]), [['Main Band', null, '2h 40m left'], ['Roof Band', 'Rooftop', '45m left']]);
  assert.equal(st.live[1].engaged, true);
  assert.equal(st.next.label, 'Up next: Diego Latorre · 10 PM');
  const late = BW.barStatus(sets, '01:00');
  assert.deepEqual(late.live.map(a => a.left), ['1h left']);
  assert.equal(late.next, null);
});

test('placeholder-only bars read as live music, not an empty wall', () => {
  const st = BW.barStatus([
    { band: 'Live bands all day', band_id: 'tba', set_start: '10:00', set_end: '02:00' },
    { band: 'Late Act', set_start: '22:00', set_end: '02:00', stage: 'Upstairs' }
  ], '19:20');
  assert.equal(st.state, 'music');
  assert.equal(st.next.label, 'Up next: Late Act · 10 PM · Upstairs');
  assert.equal(BW.barStatus([{ band: 'A', set_start: '11:00', set_end: '14:00' }], '19:20').state, 'done');
  assert.equal(BW.barStatus([], '19:20').state, 'none');
  assert.equal(BW.barStatus([{ band: 'A', set_start: '21:00', set_end: '23:00' }], '19:20').state, 'later');
});

const C = require('../confirmed.js');

test('time switcher maps slots to Central times and badges', () => {
  assert.equal(BW.slotTime('now', '19:40'), '19:40');
  assert.equal(BW.slotTime('8pm', '19:40'), '20:00');
  assert.equal(BW.slotTime('10pm', '19:40'), '22:00');
  assert.equal(BW.slotTime('late', '19:40'), '23:30');
  assert.equal(BW.slotBadge('now', '19:40'), 'LIVE \u00b7 7:40 PM CT');
  assert.equal(BW.slotBadge('10pm', '19:40'), 'AT 10:00 PM CT');
  assert.equal(BW.slotBadge('late', '01:05'), 'AT 11:30 PM CT');
  const sets = [{ band: 'Early', set_start: '18:00', set_end: '22:00' }, { band: 'Late Show', set_start: '22:00', set_end: '02:00', stage: 'Rooftop' }];
  assert.deepEqual(BW.barStatus(sets, BW.slotTime('8pm')).live.map(a => a.band), ['Early']);
  assert.deepEqual(BW.barStatus(sets, BW.slotTime('late')).live.map(a => [a.band, a.stage]), [['Late Show', 'Rooftop']]);
});

test('progress bar is the elapsed share of the set, across midnight too', () => {
  assert.equal(BW.progress({ set_start: '18:00', set_end: '22:00' }, '19:00'), 25);
  assert.equal(BW.progress({ set_start: '22:00', set_end: '02:00' }, '00:00'), 50);
  assert.equal(BW.progress({ set_start: '18:00', set_end: '22:00' }, '17:00'), null);
  assert.equal(BW.progress({ set_start: '18:00', set_end: '22:00' }, '22:00'), null);
  assert.equal(BW.barStatus([{ band: 'A', set_start: '18:00', set_end: '22:00' }], '21:00').live[0].pct, 75);
});

test('filters: rooftops and artist picks in the slot, falling back to tonight, then none', () => {
  const bars = [{ barId: 'a' }, { barId: 'b' }, { barId: 'c' }];
  const by = {
    a: [{ band: 'Roof Act', set_start: '18:00', set_end: '22:00', stage: 'Rooftop' }],
    b: [{ band: 'Pick Act', set_start: '22:00', set_end: '02:00', engaged: true }],
    c: [{ band: 'Plain', set_start: '18:00', set_end: '22:00', stage: '2nd Floor' }, { band: 'Live bands all day', band_id: 'tba', source: 'grid', set_start: '10:00', set_end: '02:00', engaged: true }]
  };
  assert.equal(BW.filterBars(bars, by, '19:00', 'all').ids.size, 3);
  const roof = BW.filterBars(bars, by, '19:00', 'rooftops');
  assert.deepEqual([...roof.ids], ['a']); assert.equal(roof.mode, 'slot');
  const picksNow = BW.filterBars(bars, by, '19:00', 'picks');
  assert.deepEqual([...picksNow.ids], ['b']); assert.equal(picksNow.mode, 'tonight');
  assert.equal(BW.filterBars(bars, by, '23:00', 'picks').mode, 'slot');
  const none = BW.filterBars([{ barId: 'c' }], by, '19:00', 'rooftops');
  assert.equal(none.mode, 'none'); assert.equal(none.ids.size, 0);
  assert.equal(BW.isRoofStage('Cantina Rooftop'), true);
  assert.equal(BW.isRoofStage('Upstairs'), true);
  assert.equal(BW.isRoofStage('Main Stage'), false);
});

test('Artist Confirmed badge: engaged or artist-sourced manual sets, never TBA or grid rows', () => {
  assert.equal(BW.isArtistConfirmed({ band: 'Dalton Black', engaged: true, source: 'manual' }), true);
  assert.equal(BW.isArtistConfirmed({ band: 'Jackson Capps', artistConfirmed: true, source: 'manual' }), true);
  assert.equal(BW.isArtistConfirmed({ band: 'Live bands all day', band_id: 'tba', engaged: true, source: 'grid' }), false);
  assert.equal(BW.isArtistConfirmed({ band: 'Someone', engaged: true, source: 'grid' }), false);
  assert.equal(BW.isArtistConfirmed({ band: 'DJ Spinz', engaged: true }), false);
  assert.equal(BW.isArtistConfirmed({ band: 'House Band', source: 'manual' }), false);
  assert.equal(C.isArtistSource("The Huffer Brothers' own Instagram post (@thehufferbrothers)", 'The Huffer Brothers'), true);
  assert.equal(C.isArtistSource("Kristine Kabbes' own Instagram post", 'Kristine Kabbes and the Skallywags'), true);
  assert.equal(C.isArtistSource('Artist DM (Jackson Capps @jacksoncapps)', 'Jackson Capps'), true);
  assert.equal(C.isArtistSource("Lucky Bastard Saloon's own Instagram story", 'Theresa Veneziano'), false);
  assert.equal(C.isArtistSource('The Stage on Broadway official calendar https://thestageonbroadway.com/calendar/', 'Ben Law'), false);
  const idx = C.buildIndex([{ date: '2026-12-11', bar: 'tootsies', band: 'Jackson Capps', start: '18:00', source: 'Artist DM (Jackson Capps)' }, { date: '2026-12-11', bar: 'acme', band: 'The Cowpokes', start: '12:00', source: 'Acme Feed & Seed official calendar' }]);
  const rows = C.tagConfirmed([
    { date: '2026-12-11', bar_id: 'tootsies', band: 'Jackson Capps', set_start: '18:00', source: 'manual' },
    { date: '2026-12-11', bar_id: 'acme', band: 'The Cowpokes', set_start: '12:00', source: 'manual' },
    { date: '2026-12-11', bar_id: 'acme', band: 'Live bands all day', band_id: 'tba', set_start: '10:00', source: 'grid', engaged: true },
    { date: '2026-12-11', bar_id: 'boogiebar', band: 'Dalton Black', set_start: '16:00', source: 'manual', engaged: true }
  ], idx);
  assert.deepEqual(rows.map(r => r.artistConfirmed), [true, false, false, true]);
});

test('time left, midnight crossing, Up next, TBA, closed, and future dates', () => {
  assert.equal(BW.timeLeft({ set_start: '18:00', set_end: '22:00' }, '21:15'), '45m left');
  assert.equal(BW.timeLeft({ set_start: '18:00', set_end: '22:00' }, '20:40'), '1h 20m left');
  assert.equal(BW.timeLeft({ set_start: '22:00', set_end: '02:00' }, '00:40'), '1h 20m left');
  assert.equal(BW.timeLeft({ set_start: '22:00', set_end: '02:00' }, '21:00'), null);
  assert.equal(BW.leftText(45), '45m left');
  assert.equal(BW.leftText(80), '1h 20m left');

  const overnight = BW.barStatus([
    { band: 'Late Show', set_start: '22:00', set_end: '02:00', stage: 'Rooftop' },
    { band: 'After Hours', set_start: '02:00', set_end: '03:00' }
  ], '01:00');
  assert.equal(overnight.live[0].left, '1h left');
  assert.equal(overnight.next.label, 'Up next: After Hours · 2 AM');
  assert.equal(overnight.next.band, 'After Hours');
  assert.equal(overnight.next.time, '2 AM');

  const rooftopNext = BW.barStatus([
    { band: 'Main Band', set_start: '18:00', set_end: '22:00' },
    { band: 'Roof Band', set_start: '22:00', set_end: '02:00', stage: 'Rooftop Stage' }
  ], '19:20');
  assert.equal(rooftopNext.next.label, 'Up next: Roof Band · 10 PM · Rooftop Stage');
  assert.equal(BW.upNextLabel(rooftopNext.next), rooftopNext.next.label);

  const tba = BW.barStatus([
    { band: 'Live bands all day', band_id: 'tba', set_start: '10:00', set_end: '02:00' },
    { band: 'Late Act', set_start: '22:00', set_end: '02:00', stage: '3rd Floor' }
  ], '19:20');
  assert.equal(tba.state, 'music');
  assert.equal(tba.live.length, 0);
  assert.equal(tba.next.label, 'Up next: Late Act · 10 PM · 3rd Floor');

  assert.equal(BW.barStatus([], '19:20', { closed: true }).state, 'closed');
  assert.equal(BW.barStatus([], '19:20').state, 'none');

  const future = BW.barStatus([
    { band: 'Main Band', set_start: '18:00', set_end: '22:00' },
    { band: 'Late Show', set_start: '22:00', set_end: '02:00' }
  ], '19:20', { live: false });
  assert.equal(future.live.length, 0);
  assert.equal(future.state, 'later');
  assert.equal(future.next.band, 'Main Band');
});

test('night card stop: set on at the slot, else next, else last named set', () => {
  const sets = [{ band: 'Day Act', set_start: '14:00', set_end: '18:00' }, { band: 'Night Act', set_start: '22:00', set_end: '02:00', stage: 'Rooftop' }];
  assert.equal(BW.planStop(sets, '15:00').band, 'Day Act');
  assert.equal(BW.planStop(sets, '19:00').band, 'Night Act');
  assert.equal(BW.planStop(sets, '23:00').stage, 'Rooftop');
  assert.equal(BW.planStop([{ band: 'Day Act', set_start: '14:00', set_end: '18:00' }], '20:00').band, 'Day Act');
  assert.equal(BW.planStop([], '20:00'), null);
});

test('cards render floor pills, live time left, and Up next without bangs or em dashes', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const walk = html.slice(html.indexOf('function walkCard'), html.indexOf('function walkPlan'));
  assert.match(walk, /floorTag/);
  assert.match(walk, /walk-left/);
  assert.match(walk, /upNextLine\(st\.next\)/);
  assert.match(walk, /Closed tonight/);
  assert.match(walk, /walkIsLive/);
  assert.match(html, /No sets are live right now on this day/);
  assert.match(html, /Up next:/);
  assert.match(html, /function floorTag/);
  assert.match(html, /class="floor-tag walk-tag"/);
  const card = html.slice(html.indexOf('function setCard'), html.indexOf('const TIPMAP'));
  assert.match(card, /floorTag\(floor\)/);
  assert.match(card, /set-left/);
  assert.match(card, /upNextLine\(opt\.upNext\)/);
  assert.match(html, /data-left-end/);
  assert.match(html, /tickCountdowns/);
  for (const phrase of ['Up next:', 'Closed tonight', 'Main Floor', 'No bars']) {
    assert.equal(phrase.includes('!'), false, phrase);
    assert.equal(phrase.includes('\u2014'), false, phrase);
    assert.equal(html.includes(phrase), true, phrase);
  }
});
