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
  assert.equal(find('rippys'), '4TH \u2013 5TH AVE south');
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
  assert.equal(st.next.label, 'Next 10 PM: Diego Latorre');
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
  assert.equal(st.next.label, 'Next 10 PM: Late Act');
  assert.equal(BW.barStatus([{ band: 'A', set_start: '11:00', set_end: '14:00' }], '19:20').state, 'done');
  assert.equal(BW.barStatus([], '19:20').state, 'none');
  assert.equal(BW.barStatus([{ band: 'A', set_start: '21:00', set_end: '23:00' }], '19:20').state, 'later');
});
