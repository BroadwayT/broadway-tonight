// SEO for Google: robots.txt, sitemap.xml, and server-rendered <head> tags, JSON-LD and
// crawlable <noscript> lineup HTML for / and /bar/:id. Nothing here changes what visitors
// with JavaScript see: noscript content only shows when JavaScript is off.
const fs = require('fs'), path = require('path');
const LB = require('./public/live-band');
const TF = require('./public/timefmt');
const WALK = require('./public/broadway-walk');

function nightKey(t) {
  const [h, m] = String(t || '').split(':').map(Number);
  return ((Number.isFinite(h) ? (h < 6 ? h + 24 : h) : 0) * 60) + (Number.isFinite(m) ? m : 0);
}

function barFaqs(bar, sets, neighbors) {
  const named = sets || [];
  const who = named.length ? [...new Set(named.map(s => s.band))].slice(0, 6).join(', ') : '';
  const first = named.length ? named.slice().sort((a, b) => nightKey(a.set_start) - nightKey(b.set_start))[0] : null;
  const near = (neighbors || []).map(n => n.name).join(', ');
  return [
    {
      q: 'Who is playing at ' + bar.name + ' tonight?',
      a: named.length ? who + (named.length > 6 ? ', and more on this page.' : '.') : 'Named acts are not posted yet for tonight. The bar may still list live bands all day until names go up. Check back, or see tonight\'s full Broadway lineup.',
      html: named.length ? escHtml(who) + (named.length > 6 ? ', and more on this page.' : '.') : 'Named acts are not posted yet for tonight. The bar may still list live bands all day until names go up. Check back, or see tonight\'s full Broadway lineup.'
    },
    {
      q: 'What time does live music start at ' + bar.name + '?',
      a: first ? 'The first posted named set tonight starts at ' + TF.formatTime(first.set_start) + '.' : 'A named start time is not posted yet for tonight.',
      html: first ? 'The first posted named set tonight starts at ' + escHtml(TF.formatTime(first.set_start)) + '.' : 'A named start time is not posted yet for tonight.'
    },
    {
      q: 'Where is ' + bar.name + ' located on Broadway?',
      a: bar.name + ' is at ' + (bar.address || 'Lower Broadway') + ', Nashville. ' + (near ? 'Nearby bars on the same block: ' + near + '.' : 'See the block-by-block map for neighboring rooms.'),
      html: escHtml(bar.name) + ' is at ' + escHtml(bar.address || 'Lower Broadway') + ', Nashville. ' + (near ? 'Nearby bars on the same block: ' + neighbors.map(n => '<a href="/bar/' + escHtml(encodeURIComponent(n.id)) + '">' + escHtml(n.name) + '</a>').join(', ') + '.' : 'See the <a href="/broadway-bar-map">block-by-block map</a> for neighboring rooms.')
    }
  ];
}

const SITE = 'https://broadwaytonightnash.com';
const HOME_TITLE = 'Broadway Tonight | Live Music Lineup on Lower Broadway Nashville';
const HOME_DESC = 'Live music lineup tonight on Lower Broadway in Nashville. See who is playing right now across 37 honky-tonks, bar by bar and set by set.';
function homeDesc(barCount) {
  const n = Number(barCount) > 0 ? Number(barCount) : 37;
  return 'Live music lineup tonight on Lower Broadway in Nashville. See who is playing right now across ' + n + ' honky-tonks, bar by bar and set by set.';
}

function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Safe inside <script type="application/ld+json">: no "<" can close the tag or open a comment.
function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function ctOffset(ms) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'longOffset' })
    .formatToParts(new Date(ms)).find(p => p.type === 'timeZoneName').value;
  const m = name.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1] : '-06:00';
}
function addDays(iso, n) {
  return new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}
function hm(t) {
  const [h, m] = String(t || '').split(':').map(Number);
  return Number.isFinite(h) ? { h, m: Number.isFinite(m) ? m : 0 } : null;
}
// Night date is the evening's date; times before 6 AM belong to the next calendar day.
function isoAt(night, t) {
  const c = hm(t);
  if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(night)) return null;
  const day = c.h < 6 ? addDays(night, 1) : night;
  const hh = String(c.h).padStart(2, '0'), mm = String(c.m).padStart(2, '0');
  const offset = ctOffset(Date.parse(day + 'T' + hh + ':' + mm + ':00-06:00'));
  return day + 'T' + hh + ':' + mm + ':00' + offset;
}
function isoEnd(night, start, end) {
  const s = hm(start), e = hm(end);
  if (!s || !e) return null;
  let iso = isoAt(night, end);
  const sNight = (s.h < 6 ? s.h + 24 : s.h) * 60 + s.m, eNight = (e.h < 6 ? e.h + 24 : e.h) * 60 + e.m;
  if (eNight <= sNight && e.h >= 6) iso = isoAt(addDays(night, 1), end);
  return iso;
}

function nightLabel(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    .format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 18)));
}

function robotsTxt() {
  return 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: ' + SITE + '/sitemap.xml\n';
}

const GUIDE_LOCS = [
  ['/guides', '0.9'],
  ['/broadway-music-times', '0.9'],
  ['/broadway-cover-charges', '0.8'],
  ['/broadway-bar-map', '0.8'],
  ['/broadway-rooftop-bars', '0.8'],
  ['/new-years-eve-broadway', '0.8']
];

function sitemapXml(bars, today) {
  const url = (loc, pr) => '  <url>\n    <loc>' + escHtml(loc) + '</loc>\n    <lastmod>' + escHtml(today) + '</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>' + pr + '</priority>\n  </url>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [url(SITE + '/', '1.0'), ...GUIDE_LOCS.map(([p, pr]) => url(SITE + p, pr)), ...bars.map(b => url(SITE + '/bar/' + encodeURIComponent(b.id), '0.8'))].join('\n') +
    '\n</urlset>\n';
}

function guideNavHtml() {
  return '<nav><h2>Broadway guides</h2><ul>' +
    '<li><a href="/guides">All Broadway guides</a></li>' +
    '<li><a href="/broadway-music-times">What time live music starts on Broadway</a></li>' +
    '<li><a href="/broadway-cover-charges">Cover charges and age rules</a></li>' +
    '<li><a href="/broadway-bar-map">Block-by-block bar map</a></li>' +
    '<li><a href="/broadway-rooftop-bars">Rooftop bars with live music tonight</a></li>' +
    '<li><a href="/new-years-eve-broadway">New Year\'s Eve on Broadway</a></li>' +
    '</ul></nav>';
}

function venueLd(bar) {
  return {
    '@type': ['BarOrPub', 'MusicVenue'],
    '@id': SITE + '/bar/' + encodeURIComponent(bar.id) + '#venue',
    name: bar.name,
    url: SITE + '/bar/' + encodeURIComponent(bar.id),
    address: { '@type': 'PostalAddress', streetAddress: bar.address || '', addressLocality: 'Nashville', addressRegion: 'TN', addressCountry: 'US' }
  };
}

// sets: tonight's rows for the bar (already named-live filtered), sorted by start.
function eventLd(bar, s, night) {
  const ev = {
    '@type': 'MusicEvent',
    name: s.band + ' at ' + bar.name,
    startDate: isoAt(night, s.set_start),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: { '@id': SITE + '/bar/' + encodeURIComponent(bar.id) + '#venue', '@type': 'MusicVenue', name: bar.name, address: { '@type': 'PostalAddress', streetAddress: bar.address || '', addressLocality: 'Nashville', addressRegion: 'TN', addressCountry: 'US' } },
    performer: { '@type': 'MusicGroup', name: s.band },
    url: SITE + '/bar/' + encodeURIComponent(bar.id)
  };
  const end = isoEnd(night, s.set_start, s.set_end);
  if (end) ev.endDate = end;
  return ev;
}

function setLine(s) {
  const stage = String(s.stage || '').trim();
  return TF.formatRange(s.set_start, s.set_end) + ': ' + s.band + (stage ? ' (' + stage + ')' : '');
}

function barLinks(bars) {
  return '<ul>' + bars.map(b => '<li><a href="/bar/' + escHtml(encodeURIComponent(b.id)) + '">' + escHtml(b.name) + '</a>' + (b.address ? ' (' + escHtml(b.address) + ')' : '') + '</li>').join('') + '</ul>';
}

function sameBlock(bar, bars) {
  const p = WALK.placeBar(bar.address);
  return bars.filter(b => {
    if (b.id === bar.id) return false;
    const q = WALK.placeBar(b.address);
    return p.zone === q.zone && (p.zone !== 'broadway' || p.block === q.block);
  });
}

function headTags({ title, desc, canonical, ld }) {
  return [
    '<meta name="description" content="' + escHtml(desc) + '">',
    '<link rel="canonical" href="' + escHtml(canonical) + '">',
    '<meta property="og:title" content="' + escHtml(title) + '">',
    '<meta property="og:description" content="' + escHtml(desc) + '">',
    '<meta property="og:url" content="' + escHtml(canonical) + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Broadway Tonight">',
    '<script type="application/ld+json">' + jsonLd(ld) + '<\/script>'
  ].join('\n');
}

function inject(html, title, head, noscript) {
  let out = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + escHtml(title) + '</title>');
  out = out.replace(/\s*<meta name="description"[^>]*>/, '');
  out = out.replace('</head>', head + '\n</head>');
  out = out.replace(/<body([^>]*)>/, '<body$1>\n<noscript>\n' + noscript + '\n</noscript>');
  return out;
}

// bars: [{id,name,address}] in street order. byBar: {barId: named live sets tonight}.
function renderHome(html, { bars, byBar, night }) {
  const label = nightLabel(night);
  const items = bars.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/bar/' + encodeURIComponent(b.id), name: b.name }));
  const events = [];
  for (const b of bars) for (const s of byBar[b.id] || []) events.push(eventLd(b, s, night));
  const desc = homeDesc(bars.length);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': SITE + '/#website', name: 'Broadway Tonight', url: SITE + '/', description: desc },
      { '@type': 'ItemList', name: 'Lower Broadway bars', numberOfItems: items.length, itemListElement: items },
      ...(events.length ? [{ '@type': 'ItemList', name: 'Live bands tonight on Lower Broadway' + (label ? ', ' + label : ''), numberOfItems: events.length, itemListElement: events.map((e, i) => ({ '@type': 'ListItem', position: i + 1, item: e })) }] : [])
    ]
  };
  const head = headTags({ title: HOME_TITLE, desc, canonical: SITE + '/', ld });
  const noscript = '<h2>Live music tonight on Lower Broadway, Nashville' + (label ? ' (' + escHtml(label) + ')' : '') + '</h2>\n' +
    bars.map(b => {
      const sets = byBar[b.id] || [];
      return '<section><h3><a href="/bar/' + escHtml(encodeURIComponent(b.id)) + '">' + escHtml(b.name) + '</a></h3><p>' + escHtml(b.address || '') + ', Nashville, TN</p>' +
        (sets.length ? '<ul>' + sets.map(s => '<li>' + escHtml(setLine(s)) + '</li>').join('') + '</ul>' : '<p>Set times not posted yet.</p>') + '</section>';
    }).join('\n') + '\n' + guideNavHtml();
  return inject(html, HOME_TITLE, head, noscript);
}

function barDescription(bar, sets) {
  const where = bar.name + ' at ' + (bar.address || 'Lower Broadway') + ', Lower Broadway, Nashville';
  if (!sets.length) return where + '. See tonight\'s live music lineup, set times and who is playing next on Broadway Tonight.';
  const names = [...new Set(sets.map(s => s.band))];
  const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ' and more' : '');
  return where + ': live music tonight with ' + shown + '. Set times and lineup on Broadway Tonight.';
}

function renderBar(html, { bar, bars, sets, night }) {
  const title = bar.name + ' Live Music Tonight | Broadway Tonight Nashville';
  const desc = barDescription(bar, sets);
  const canonical = SITE + '/bar/' + encodeURIComponent(bar.id);
  const near = sameBlock(bar, bars);
  const faqs = barFaqs(bar, sets, near);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      venueLd(bar),
      ...sets.map(s => eventLd(bar, s, night)),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Broadway Tonight', item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: bar.name, item: canonical }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
      }
    ]
  };
  const head = headTags({ title, desc, canonical, ld });
  const label = nightLabel(night);
  const noscript = '<article><h1>' + escHtml(bar.name) + ' live music tonight</h1>\n<p>' + escHtml(bar.address || '') + ', Nashville, TN</p>\n' +
    '<h2>Tonight\'s lineup' + (label ? ' (' + escHtml(label) + ')' : '') + '</h2>\n' +
    (sets.length ? '<ul>' + sets.map(s => '<li>' + escHtml(setLine(s)) + '</li>').join('') + '</ul>' : '<p>Set times not posted yet.</p>') +
    (near.length ? '\n<h2>More bars nearby</h2>\n' + barLinks(near) : '') +
    '\n<section><h2>Questions</h2>' + faqs.map(f => '<h3>' + escHtml(f.q) + '</h3><p>' + f.html + '</p>').join('') + '</section>' +
    '\n' + guideNavHtml() +
    '\n<p><a href="/">Full Lower Broadway lineup tonight on Broadway Tonight</a></p></article>';
  return inject(html, title, head, noscript);
}

module.exports = { SITE, HOME_TITLE, HOME_DESC, homeDesc, escHtml, jsonLd, isoAt, isoEnd, robotsTxt, sitemapXml, renderHome, renderBar, nightLabel, GUIDE_LOCS, barFaqs, sameBlock };
