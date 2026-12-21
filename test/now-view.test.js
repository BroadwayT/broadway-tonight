const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');
const NowView = require('../public/now-view');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

test('live treatment is only for the current Broadway night', () => {
  assert.equal(NowView.isLiveNight('2026-12-20', '2026-12-20'), true);
  assert.equal(NowView.isLiveNight('2026-12-21', '2026-12-20'), false);
  assert.equal(NowView.isLiveNight('', '2026-12-20'), true);
  assert.equal(NowView.isLiveNight('2026-12-21', ''), false);
  assert.equal(NowView.isLiveNight('', ''), true);
});

test('the date badge follows the selected day, including tomorrow', () => {
  assert.equal(NowView.badgeDate('2026-12-21', '2026-12-20', '2026-12-20'), '2026-12-21');
  assert.equal(NowView.badgeDate('2026-12-20', '2026-12-20', '2026-12-20'), '2026-12-20');
  assert.equal(NowView.badgeDate('', '2026-12-20', '2026-12-20'), '2026-12-20');
});

test('a future day hides playing-right-now and the live clock, and keeps a schedule list', () => {
  const today = NowView.section('2026-12-20', '2026-12-20');
  assert.deepEqual(today, {
    live: true,
    heading: 'PLAYING RIGHT NOW',
    showClock: true,
    showList: true,
    showLiveList: true,
    badgeDate: '2026-12-20'
  });
  const tomorrow = NowView.section('2026-12-21', '2026-12-20');
  assert.equal(tomorrow.live, false);
  assert.equal(tomorrow.heading, '');
  assert.equal(tomorrow.showClock, false);
  assert.equal(tomorrow.showList, true);
  assert.equal(tomorrow.showLiveList, false);
  assert.equal(tomorrow.badgeDate, '2026-12-21');
});

test('ON NOW requires both the clock window and the selected date being today', () => {
  assert.equal(NowView.setIsLive('2026-12-20', '2026-12-20', true), true);
  assert.equal(NowView.setIsLive('2026-12-21', '2026-12-20', true), false);
  assert.equal(NowView.setIsLive('2026-12-20', '2026-12-20', false), false);
});

test('the lineup home view gates playing-right-now on the selected day', () => {
  assert.match(html, /script src="\/now-view\.js"/);
  const now = html.slice(html.indexOf('let nowReq=0;'), html.indexOf('let walkData'));
  assert.match(now, /NowView\.section\(selected,today\)/);
  assert.match(now, /if\(!view\.live\)/);
  assert.match(now, /NowView\.badgeDate/);
  assert.match(now, /PLAYING RIGHT NOW/);
  assert.match(now, /showTime\(d\.ctTime\)\+' CT'/);
  assert.match(now, /now:true/);
  const apply = html.slice(html.indexOf('function applyNowSection'), html.indexOf('function renderSelectedDaySchedule'));
  assert.match(apply, /selectedDayHeading\(selected\)/);
  assert.match(apply, /clock\.textContent=view\.showClock\?clock\.textContent:''/);
  const schedule = html.slice(html.indexOf('function renderSelectedDaySchedule'), html.indexOf('async function nowPlaying'));
  assert.match(schedule, /lineupPayload\.date!==selected/);
  assert.match(schedule, /now:false/);
  assert.doesNotMatch(schedule, /now:true/);
  assert.match(html, /function viewedNightDate\(\)\{\s*return lineupFilter\.date\|\|\(lineupPayload&&lineupPayload\.date\)/);
  const heading = html.slice(html.indexOf('function setLineupHeading'), html.indexOf('function lineupSummaryText'));
  assert.match(heading, /LINEUP/);
  const sets = html.slice(html.indexOf('function renderLineupSets'), html.indexOf('function renderBlockScreen'));
  assert.match(sets, /showNight\(d\.date\)/);
  assert.doesNotMatch(sets, /now:true/);
  assert.match(html, /applyLineupFilter\(\{\.\.\.lineupFilter,date:btn\.dataset\.date\}\)/);
  assert.match(html, /fetch\('\/api\/lineup\?date='\+encodeURIComponent\(requested\)\)/);
});

test('search, bar pages, and featured cards do not mark a non-today set as on now', () => {
  const search = html.slice(html.indexOf('async function runSearch'), html.indexOf("document.querySelectorAll('#ratingsSection"));
  assert.match(search, /\/api\/search\?q=/);
  assert.match(search, /&date=/);
  assert.match(search, /NowView\.setIsLive/);
  assert.match(serverSrc, /live:date===today&&inSet\(hm,r\.set_start,r\.set_end\)/);
  const upcoming = html.slice(html.indexOf('function upcomingDaysHtml'), html.indexOf('function byStart'));
  assert.match(upcoming, /barSetsHtml\(d\.sets\|\|\[\],'',id\)/);
  const featured = html.slice(html.indexOf('async function withTonightAt'), html.indexOf('async function withUpcomingDays'));
  assert.match(featured, /nowPlaying:isToday&&setPhase\(s,hm\)==='now'/);
  assert.match(serverSrc, /nowPlaying:i===0&&setIsOnNow\(s,hm\)/);
});

const PORT = 40110 + Math.floor(Math.random() * 700);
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

function nextNight(d) {
  const t = Date.parse(d + 'T12:00:00Z') + 24 * 3600e3;
  return new Date(t).toISOString().slice(0, 10);
}

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-now-view-'));
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir, BT_NOW },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/api/now');
      if (r.ok) return;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});

test.after(() => { if (child) child.kill(); });

test('search marks live sets only when the requested date is today', async () => {
  const today = ctNight(BT_NOW);
  const tomorrow = nextNight(today);
  const now = await (await fetch(base + '/api/now')).json();
  assert.equal(now.date, today);
  const liveNamed = (now.nowPlaying || []).find(s => s.band && !/tba|live music|live band/i.test(s.band));
  assert.ok(liveNamed, 'expected at least one named live set at the current CT time');
  const q = liveNamed.band.split(/\s+/)[0];
  const todaySearch = await (await fetch(base + '/api/search?q=' + encodeURIComponent(q))).json();
  assert.equal(todaySearch.date, today);
  assert.equal(todaySearch.today, today);
  assert.ok(todaySearch.matches.some(m => m.live), 'today search should still flag a currently playing set');

  const futureLineup = await (await fetch(base + '/api/lineup?date=' + tomorrow)).json();
  const futureBand = (futureLineup.sets || []).find(s => s.band && s.set_start && !/tba|live music/i.test(s.band));
  assert.ok(futureBand, 'expected a named set on the future lineup');
  const futureQ = futureBand.band.split(/\s+/)[0];
  const futureSearch = await (await fetch(base + '/api/search?q=' + encodeURIComponent(futureQ) + '&date=' + tomorrow)).json();
  assert.equal(futureSearch.date, tomorrow);
  assert.equal(futureSearch.today, today);
  assert.ok(futureSearch.matches.length > 0);
  assert.equal(futureSearch.matches.every(m => m.live === false), true);
});
