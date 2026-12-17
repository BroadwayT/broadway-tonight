const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const F = require('../public/lineup-filter');
const { BARS } = require('../bars');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

const set = (band, start, end, extra) => Object.assign({
  band, bar_id: 'tootsies', bar: "Tootsie's Orchid Lounge", set_start: start, set_end: end, date: '2026-12-19'
}, extra || {});

const names = rows => rows.map(s => s.band);

test('presets overlap the window, and a 2 AM end stays on that day through close', () => {
  const late = set('Late Band', '22:00', '02:00');
  const afternoon = set('Day Band', '12:00', '16:00');
  const straddles = set('Bridge Band', '14:00', '18:00');
  const early = set('Morning Band', '10:00', '14:00');
  const afterMidnight = set('After Midnight', '00:30', '02:00');
  const tba = set('Live bands all day', '10:00', '02:00', { band_id: 'tba' });
  const rows = [early, afternoon, straddles, late, afterMidnight, tba];

  assert.equal(F.presetKey({ from: '', to: '' }), 'all');
  assert.equal(F.presetKey({ from: '12:00', to: '16:00' }), 'afternoon');
  assert.equal(F.presetKey({ from: '16:00', to: '20:00' }), 'evening');
  assert.equal(F.presetKey({ from: '20:00', to: '' }), 'night');
  assert.equal(F.presetKey({ from: '16:00', to: '' }), '');

  assert.deepEqual(names(F.matchingSets(rows, { from: '12:00', to: '16:00' })), ['Morning Band', 'Day Band', 'Bridge Band', 'Live bands all day']);
  assert.deepEqual(names(F.matchingSets(rows, { from: '16:00', to: '20:00' })), ['Bridge Band', 'Live bands all day']);
  assert.deepEqual(names(F.matchingSets(rows, { from: '20:00', to: '' })), ['Late Band', 'After Midnight', 'Live bands all day']);
  assert.deepEqual(names(F.matchingSets(rows, { from: '16:00', to: '' })), ['Bridge Band', 'Late Band', 'After Midnight', 'Live bands all day']);
  assert.deepEqual(names(F.matchingSets(rows, {})), names(rows));

  assert.equal(late.date, '2026-12-19');
  assert.equal(afterMidnight.date, '2026-12-19');
  assert.ok(F.overlaps(late, F.windowOf('20:00', '')));
  assert.equal(F.overlaps(late, F.windowOf('12:00', '16:00')), false);
  assert.equal(F.overlaps(afternoon, F.windowOf('16:00', '20:00')), false);
  assert.equal(F.overlaps(set('Touch', '16:00', '20:00'), F.windowOf('12:00', '16:00')), false);
});

test('bar filter keeps the chosen bars and still keeps TBA rows that overlap', () => {
  const rows = [
    set('A', '12:00', '16:00', { bar_id: 'tootsies' }),
    set('B', '14:00', '18:00', { bar_id: 'bootbarn' }),
    set('C', '21:00', '23:00', { bar_id: 'layla' }),
    set('Live bands all day', '10:00', '02:00', { bar_id: 'tootsies', band_id: 'tba' }),
    set('DJ Night', '20:00', '02:00', { bar_id: 'bootbarn' })
  ];
  const got = F.matchingSets(rows, { from: '20:00', bars: ['bootbarn', 'tootsies'] });
  assert.deepEqual(got.map(s => [s.bar_id, s.band]), [
    ['tootsies', 'Live bands all day'],
    ['bootbarn', 'DJ Night']
  ]);
});

test('shareable query uses date, from, and comma-separated bars', () => {
  const today = '2026-12-14';
  const state = { date: '2026-12-19', from: '16:00', to: '', bars: ['tootsies', 'bootbarn'] };
  assert.equal(F.toQuery(state, today), '?date=2026-12-19&from=16:00&bars=tootsies,bootbarn');
  assert.deepEqual(F.parseQuery('?date=2026-12-19&from=16:00&bars=tootsies,bootbarn'), state);
  assert.deepEqual(F.parseQuery('?date=2026-12-19&from=16%3A00&bars=tootsies%2Cbootbarn'), state);
  assert.equal(F.toQuery({ date: today, from: '', to: '', bars: [] }, today), '');
  assert.equal(F.toQuery({ date: today, from: '12:00', to: '16:00', bars: [] }, today), '?date=2026-12-14&from=12:00&to=16:00');
  assert.equal(F.toQuery({ date: today, from: '20:00', to: '', bars: [] }, today), '?date=2026-12-14&from=20:00');
  assert.equal(F.hint({ from: '16:00', to: '' }), 'From 4 PM to close CT');
  assert.equal(F.hint({ from: '12:00', to: '16:00' }), '12 to 4 PM CT');
  assert.equal(F.hint({ from: '16:00', to: '20:00' }), '4 to 8 PM CT');
  assert.equal(F.hint({ from: '20:00', to: '' }), '8 PM to close CT');
  assert.equal(F.hint({}), 'All day CT');
});

test('bad query values are dropped and bars follow the catalog order', () => {
  const parsed = F.parseQuery('?date=nope&from=4 PM&to=noon&bars=bootbarn,no bar,tootsies,bootbarn');
  assert.equal(parsed.date, '');
  assert.equal(parsed.from, '16:00');
  assert.equal(parsed.to, '');
  assert.deepEqual(parsed.bars, ['bootbarn', 'tootsies']);
  const catalog = [{ id: 'tootsies' }, { id: 'bootbarn' }, { id: 'layla' }];
  assert.deepEqual(F.orderBars(['bootbarn', 'layla', 'missing', 'tootsies'], catalog), ['tootsies', 'bootbarn', 'layla']);
  assert.equal(F.parseQuery('?from=20:00&to=16:00').to, '');
});

test('start time puts a set in one part of the day, and 2 AM stays night', () => {
  assert.equal(F.startBlock({ set_start: '10:00' }), 'morning');
  assert.equal(F.startBlock({ set_start: '11:30' }), 'morning');
  assert.equal(F.startBlock({ set_start: '12:00' }), 'afternoon');
  assert.equal(F.startBlock({ set_start: '15:30' }), 'afternoon');
  assert.equal(F.startBlock({ set_start: '16:00' }), 'evening');
  assert.equal(F.startBlock({ set_start: '19:45' }), 'evening');
  assert.equal(F.startBlock({ set_start: '20:00' }), 'night');
  assert.equal(F.startBlock({ set_start: '23:30' }), 'night');
  assert.equal(F.startBlock({ set_start: '00:30' }), 'night');
  assert.equal(F.startBlock({ set_start: '02:00' }), 'night');
  assert.equal(F.startBlock({ set_start: '' }), '');
});

test('day list runs from today through the furthest date', () => {
  assert.deepEqual(F.daysFrom('2026-12-14', '2026-12-16'), ['2026-12-14', '2026-12-15', '2026-12-16']);
  assert.deepEqual(F.daysFrom('2026-12-14', '2026-12-14'), ['2026-12-14']);
  assert.equal(F.clampDate('2026-12-01', '2026-12-14', '2026-12-20'), '2026-12-14');
  assert.equal(F.clampDate('2026-12-19', '2026-12-14', '2026-12-20'), '2026-12-19');
  assert.equal(F.clampDate('2026-12-28', '2026-12-14', '2026-12-20'), '2026-12-14');
  assert.equal(F.sameFilter({ date: '', from: '16:00', to: '', bars: [] }, { date: '2026-12-14', from: '16:00', to: '', bars: [] }, '2026-12-14'), true);
});

test('new filter copy has no exclamation marks or dashes', () => {
  const bits = [];
  for (const p of F.PRESETS) bits.push(p.label, p.hint);
  for (const v of Object.values(F.COPY)) bits.push(v);
  for (const t of F.FROM_TIMES) bits.push(F.hint({ from: t, to: '' }));
  const text = bits.join('\n');
  assert.equal(text.includes('!'), false);
  assert.equal(text.includes('\u2014'), false);
  assert.equal(text.includes('\u2013'), false);
  const block = HTML.slice(HTML.indexOf('id="lineupFilter"'), HTML.indexOf('id="bandSearch"'));
  assert.ok(block.includes('to close'));
  assert.equal(block.includes('data-window'), false);
  assert.equal(block.includes('!'), false);
  assert.equal(block.includes('\u2014'), false);
  assert.equal(block.includes('\u2013'), false);
});

test('the lineup list still drops only non-band rows, and the filter URL stays on the page', () => {
  const fn = HTML.slice(HTML.indexOf('function renderLineupSets'), HTML.indexOf('function applyLineupFilter'));
  assert.match(fn, /LiveBand\.isNonBand/);
  assert.doesNotMatch(fn, /isTba|namedLiveSets|namedSets/);
  assert.match(HTML, /script src="\/lineup-filter\.js"/);
  assert.match(HTML, /function lineupHref/);
  assert.match(HTML, /history\.pushState\(\{\},'',lineupHref\('#lineup'\)\)/);
  assert.match(HTML, /hasLineupQuery\(\)/);
  const share = HTML.slice(HTML.indexOf('async function shareLineup'), HTML.indexOf('function weekCard'));
  assert.match(share, /\/api\/lineup\?date=today/);
  assert.match(share, /\/api\/picks/);
});

const PORT = 39220 + Math.floor(Math.random() * 700);
const base = 'http://127.0.0.1:' + PORT;
// The lineup grid is built for the real Broadway night, not BT_NOW. Pin the
// request clock to now so "today" is a night the server actually loaded.
const BT_NOW = new Date().toISOString();
let child;
let dir;

function ctNight(iso) {
  const t = Date.parse(iso) - 3 * 3600e3;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(t));
}

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-lineup-filter-'));
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/api/lineup?date=today');
      if (r.ok) return;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});

test.after(() => { if (child) child.kill(); });

test('lineup api reports today, the furthest date, and the bar list', async () => {
  const today = ctNight(BT_NOW);
  const res = await fetch(base + '/api/lineup?date=today');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.today, today);
  assert.match(body.through, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(body.through >= today);
  const db = new Database(path.join(dir, 'app.db'), { readonly: true, fileMustExist: true });
  const row = db.prepare('SELECT MAX(date) AS d FROM sets WHERE date>=?').get(today);
  db.close();
  assert.equal(body.through, row.d);
  assert.equal(body.bars.length, BARS.length);
  assert.deepEqual(body.bars.map(b => b.id), BARS.map(b => b[0]));
  assert.equal(body.bars.find(b => b.id === 'tootsies').name, "Tootsie's Orchid Lounge");
  assert.equal(body.bars.find(b => b.id === 'bootbarn').name, 'The Stage on Broadway');
  const late = (body.sets || []).filter(s => s.set_end === '02:00');
  assert.ok(late.length > 0);
  assert.ok(late.every(s => s.date === body.date));
  const future = await (await fetch(base + '/api/lineup?date=' + body.through)).json();
  assert.equal(future.date, body.through);
  assert.equal(future.today, today);
  assert.ok(Array.isArray(future.sets));
});
