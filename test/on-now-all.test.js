const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const ENG = require('../engaged');

test('On now pill shows for every named set that is playing, not only engaged artists', () => {
  assert.match(html, /opt\.now&&LiveBand\.isLiveBand\(s\)\?`<span class="set-live">\$\{onNowPill\(\)\}/);
  assert.match(html, /NowView\.setIsLive\(d\.date\|\|searchDate,lineupToday\|\|d\.today\|\|'',m\.live\)&&LiveBand\.isLiveBand\(m\)\?`<div class="set-live">\$\{onNowPill\(\)\}/);
  assert.match(html, /const pill=!tba&&LiveBand\.isLiveBand\(set\)\?onNowPill\(\):'';/);
  assert.doesNotMatch(html, /opt\.now&&s\.engaged/);
  assert.doesNotMatch(html, /m\.live&&m\.engaged/);
  assert.doesNotMatch(html, /set\.engaged&&!tba\?onNowPill/);
});

test('engaged artists get their Instagram handle under the name, and notes stay private', () => {
  assert.match(html, /function engagedIgLink\(/);
  assert.match(html, /https:\/\/www\.instagram\.com\/\$\{encodeURIComponent\(h\)\}\//);
  assert.equal(ENG.engagedInstagram({ band: 'Wendy Newcomer' }), 'wendynewcomer');
  assert.equal(ENG.engagedInstagram({ band: 'Wendy Newcomer & the Nashville Cats' }), 'wendynewcomer');
  assert.equal(ENG.engagedInstagram({ band: 'Isaac Cole' }), 'isaaccolemusic');
  assert.equal(ENG.engagedInstagram({ band: 'One Last Troubadour' }), 'onelasttroubadour');
  assert.equal(ENG.engagedInstagram({ band: 'Nick Smith' }), '');
  assert.equal(ENG.engagedInstagram({ band: 'Dalton Black' }), '');
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'engaged-bands.json'), 'utf8'));
  const notes = (Array.isArray(list) ? list : list.bands).map(b => b && b.note).filter(Boolean);
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(server, /engagedIg:/);
  assert.doesNotMatch(server, /engaged-bands[\s\S]{0,40}\.note/);
  for (const n of notes) assert.equal(html.includes(n), false);
});
