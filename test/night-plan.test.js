const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const NightPlan = require('../public/night-plan');
const QRMatrix = require('../public/qr-matrix');
const QR = require('qrcode');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

function memoryStore() {
  const bag = new Map();
  return {
    getItem(k) { return bag.has(k) ? bag.get(k) : null; },
    setItem(k, v) { bag.set(k, String(v)); }
  };
}

const sets = [
  { id: 'late', date: '2026-12-18', set_start: '01:00', band: 'Night Owl', bar: "Tootsie's Orchid Lounge", stage: 'Rooftop Stage' },
  { id: 'early', date: '2026-12-18', set_start: '18:00', band: 'Joe Barron', bar: "Morgan Wallen's This Bar", stage: '' },
  { id: 'mid', date: '2026-12-18', set_start: '20:30', band: 'Conner Sweet Band', bar: 'The Stage on Broadway', stage: 'Friendly Shadows \u2013 2nd Floor' }
];

test('picks persist in localStorage keyed by date and survive a reload', () => {
  const store = memoryStore();
  NightPlan.toggle('2026-12-18', sets[1], store);
  NightPlan.toggle('2026-12-18', sets[2], store);
  NightPlan.toggle('2026-12-19', sets[0], store);
  assert.equal(NightPlan.storageKey('2026-12-18'), 'bt_my_night:2026-12-18');
  assert.deepEqual(NightPlan.load('2026-12-18', store).map(s => s.id), ['early', 'mid']);
  assert.deepEqual(NightPlan.load('2026-12-19', store).map(s => s.id), ['late']);
  NightPlan.toggle('2026-12-18', sets[1], store);
  assert.deepEqual(NightPlan.load('2026-12-18', store).map(s => s.id), ['mid']);
  NightPlan.clear('2026-12-18', store);
  assert.deepEqual(NightPlan.load('2026-12-18', store), []);
});

test('picked sets sort by Broadway night start time, including after midnight', () => {
  assert.deepEqual(NightPlan.sortSets(sets).map(s => s.id), ['early', 'mid', 'late']);
});

test('card and copy text use 12-hour times with minutes, artist, bar, and floor', () => {
  assert.equal(NightPlan.formatStart('18:00'), '6:00 PM');
  assert.equal(NightPlan.formatStart('20:30'), '8:30 PM');
  assert.equal(NightPlan.formatStart('01:00'), '1:00 AM');
  assert.equal(NightPlan.formatCardDate('2026-12-18'), 'FRI DEC 18');
  const text = NightPlan.copyText(sets, '2026-12-18');
  assert.equal(text.split('\n')[0], 'My Broadway Night');
  assert.equal(text.split('\n')[1], 'FRI DEC 18');
  assert.match(text, /6:00 PM, Joe Barron, Morgan Wallen's This Bar/);
  assert.match(text, /8:30 PM, Conner Sweet Band, The Stage on Broadway, Friendly Shadows - 2nd Floor/);
  assert.equal(NightPlan.plain('Friendly Shadows \u2013 2nd Floor'), 'Friendly Shadows - 2nd Floor');
  assert.match(text, /1:00 AM, Night Owl, Tootsie's Orchid Lounge, Rooftop Stage/);
  assert.equal(text.trim().endsWith('broadwaytonightnash.com'), true);
  assert.equal(text.includes('!'), false);
  assert.equal(text.includes('\u2014'), false);
  assert.equal(text.includes('\u2013'), false);
});

test('share card copy has no exclamation marks or em dashes', () => {
  const bits = Object.values(NightPlan.COPY).map(v => typeof v === 'function' ? v(3) : v).join('\n');
  assert.equal(bits.includes('!'), false);
  assert.equal(bits.includes('\u2014'), false);
  assert.equal(NightPlan.COPY.trigger(3), 'My Broadway Night (3) · Share');
  assert.equal(NightPlan.CARD_W, 1080);
  assert.equal(NightPlan.CARD_H, 1920);
  assert.equal(NightPlan.SITE_URL, 'https://broadwaytonightnash.com');
});

test('client QR matrix matches the site URL and stays scannable', () => {
  const mine = QRMatrix.create('https://broadwaytonightnash.com');
  const ref = QR.create('https://broadwaytonightnash.com', { errorCorrectionLevel: 'M' });
  assert.equal(mine.size, ref.modules.size);
  for (let y = 0; y < mine.size; y++) {
    for (let x = 0; x < mine.size; x++) {
      assert.equal(mine.get(x, y), !!ref.modules.get(y, x));
    }
  }
  assert.equal(mine.get(0, 0), true);
  assert.equal(mine.get(1, 1), false);
  assert.equal(mine.get(3, 3), true);
});

test('lineup page wires set picks, the floating share bar, and the night plan sheet', () => {
  assert.match(HTML, /script src="\/qr-matrix\.js"/);
  assert.match(HTML, /script src="\/night-plan\.js"/);
  assert.match(HTML, /id="nightPlanBar"/);
  assert.match(HTML, /id="nightPlanSheet"/);
  assert.match(HTML, /Share \/ Save Card/);
  assert.match(HTML, /Copy as Text/);
  assert.match(HTML, /Clear plan/);
  assert.match(HTML, /pick:true/);
  assert.match(HTML, /function toggleNightPick/);
  assert.match(HTML, /navigator\.share/);
  const sheet = HTML.slice(HTML.indexOf('id="nightPlanSheet"'), HTML.indexOf('id="tipSheet"'));
  assert.equal(sheet.includes('!'), false);
  assert.equal(sheet.includes('\u2014'), false);
  const bar = HTML.slice(HTML.indexOf('id="nightPlanBar"'), HTML.indexOf('id="nightCardSheet"'));
  assert.equal(bar.includes('!'), false);
});
