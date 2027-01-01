const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

test('opening screen is the lineup view on the street photo, with a vertical now list and fitting day tabs', () => {
  assert.match(html, /url\("\/media\/street\.jpg"\)/);
  assert.equal(fs.existsSync(path.join(ROOT, 'public', 'media', 'street.jpg')), true);
  const home = html.slice(html.indexOf('id="panel-home"'), html.indexOf('id="panel-bar"'));
  assert.ok(home.indexOf('id="dayTabs"') < home.indexOf('id="featuredBarStrip"'));
  assert.ok(home.indexOf('id="featuredBarStrip"') < home.indexOf('PLAYING RIGHT NOW'));
  assert.ok(home.indexOf('PLAYING RIGHT NOW') < home.indexOf('id="nowList"'));
  assert.ok(home.indexOf('id="nowList"') < home.indexOf('id="lineupAnchor"'));
  assert.ok(home.indexOf('id="lineupAnchor"') < home.indexOf('id="lineupFilter"'));
  assert.ok(home.indexOf('id="lineupFilter"') < home.indexOf('id="lineup"'));
  assert.match(html, /class="time-block"/);
  assert.match(html, /Tap to see who's playing/);
  assert.doesNotMatch(home.slice(home.indexOf('id="lineupAnchor"'), home.indexOf('id="blockScreen"')), /data-window=/);
  assert.ok(home.indexOf('id="lineup"') < home.indexOf('id="barOfWeek"'));
  assert.ok(home.indexOf('id="barOfWeek"') < home.indexOf('id="hotPick"') || home.indexOf('id="hotPick"') < home.indexOf('id="street"'));
  assert.match(html, /class="day-tabs"/);
  assert.doesNotMatch(html, /class="now-strip"/);
  assert.match(html, /Broadway Walk/);
  assert.doesNotMatch(html, />Strip</);
  const tabs = html.slice(html.indexOf('.day-tabs{'), html.indexOf('.day-tabs button'));
  assert.doesNotMatch(tabs, /overflow-x|scroll-snap/);
});

test('playing right now keeps every act that is on, including each floor', () => {
  const bar = html.slice(html.indexOf('async function renderBar'), html.indexOf('function splitSets'));
  assert.match(bar, /grouped\.now\.filter\(s=>LiveBand\.isLiveBand\(s\)\)/);
  assert.doesNotMatch(bar, /grouped\.now\.find/);
  const block = html.slice(html.indexOf('function onNowBlock'), html.indexOf('function barSetsHtml'));
  assert.match(block, /named\.map/);
  assert.match(block, /Main Floor/);
  const now = html.slice(html.indexOf('async function nowPlaying'), html.indexOf('let walkData'));
  assert.match(now, /LiveBand\.isLiveBand/);
  assert.match(now, /#nowList/);
  assert.match(now, /hideSocial:true/);
  assert.doesNotMatch(now, /now-strip|nowStrip|set-social|\+ ?more/i);
  const nowCss = html.slice(html.indexOf('.now-list{'), html.indexOf('.sec{'));
  assert.doesNotMatch(nowCss, /max-height|overflow-y|overflow-x|scroll-snap/);
});

test('bar initials are gone; a logo renders only when a real logo url exists', () => {
  assert.equal(html.includes("hardrock:'HR'"), false);
  assert.equal(html.includes('function shortName'), false);
  assert.equal(html.includes('const SHORT'), false);
  const badge = html.slice(html.indexOf('function badge'), html.indexOf('function showPanel'));
  assert.match(badge, /if\(!u\)return ''/);
  assert.doesNotMatch(badge, /shortName|hue\(/);
  assert.match(badge, /LOGOS\[id\]/);
});

test('hot right now opens the artist page and does not change the stored pick', () => {
  const hot = html.slice(html.indexOf('function hotCard'), html.indexOf('async function picks'));
  assert.match(hot, /openBand\(/);
  assert.match(hot, /\/band\//);
  assert.doesNotMatch(hot, /openBar\(/);
  assert.match(server, /slug:band\?bandLinkFor\(band\):''/);
  const featured = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'featured.json'), 'utf8'));
  assert.equal(featured.hotRightNow.band, 'Father Jumanji');
  assert.equal(featured.hotRightNow.barId, 'acme');
});

test('the main page background is the street photo, not Ole Red or Second Fiddle footage', () => {
  assert.equal(/second fiddle/i.test(html), false);
  assert.equal(/blake shelton/i.test(html), false);
  const beforeWalk = html.slice(0, html.indexOf('const WALK_NAMES'));
  assert.equal(/ole red/i.test(beforeWalk), false);
  assert.match(html, /street\.jpg/);
});
