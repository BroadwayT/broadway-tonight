const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

test('homepage keeps the full Featured Bar below the lineup and adds a slim strip near the top', () => {
  const home = html.slice(html.indexOf('id="panel-home"'), html.indexOf('id="panel-bar"'));
  assert.ok(home.indexOf('id="dayTabs"') < home.indexOf('id="featuredBarStrip"'));
  assert.ok(home.indexOf('id="featuredBarStrip"') < home.indexOf('PLAYING RIGHT NOW'));
  assert.ok(home.indexOf('id="nowList"') < home.indexOf('id="lineupAnchor"'));
  assert.ok(home.indexOf('id="lineup"') < home.indexOf('id="barOfWeek"'));
  assert.match(html, /function featuredBarStrip/);
  assert.match(html, /featuredBarStrip\(p\.barOfTheWeek\)/);
  const stripFn = html.slice(html.indexOf('function featuredBarStrip'), html.indexOf('let nowReq=0'));
  assert.match(stripFn, /Featured Bar/);
  assert.match(stripFn, />Visit</);
  assert.match(stripFn, /data-out="website"/);
  assert.match(stripFn, /target="_blank"/);
  assert.match(stripFn, /w\.website/);
  const copy = [...stripFn.matchAll(/>([^<]+)</g)].map(m => m[1]).join(' ');
  assert.doesNotMatch(copy, /!/);
  assert.doesNotMatch(copy, /\u2014|\u2013/);
  const css = html.slice(html.indexOf('.featured-bar-strip{'), html.indexOf('a.card{display:block'));
  assert.match(css, /min-height:40px/);
  assert.match(css, /white-space:nowrap/);
});

test('outbound artist and social links send a destination type the collector can store', () => {
  assert.match(html, /function outboundKind/);
  assert.match(html, /data-out="instagram"/);
  assert.match(html, /data-out="tiktok"/);
  assert.match(html, /data-out="youtube"/);
  const social = html.slice(html.indexOf('function socialBits'), html.indexOf('function socialLinks'));
  assert.match(social, /data-out="instagram"/);
  assert.match(social, /data-out="tiktok"/);
  const band = html.slice(html.indexOf('async function renderBand'), html.indexOf('let curBar=null'));
  assert.match(band, /data-out="instagram"/);
  assert.match(band, /data-out="tiktok"/);
  const spot = html.slice(html.indexOf('function spotCard'), html.indexOf('function hotCard'));
  assert.match(spot, /data-out="instagram"/);
  assert.match(spot, /data-out="tiktok"/);
  assert.match(spot, /data-out="website"/);
  const week = html.slice(html.indexOf('function weekCard'), html.indexOf('function spotCard'));
  assert.match(week, /data-out="website"/);
  const click = html.slice(html.indexOf("document.addEventListener('click'"), html.indexOf('const esc='));
  assert.match(click, /outboundKind/);
  assert.match(click, /trackOut\(bar,kind\)/);
});
