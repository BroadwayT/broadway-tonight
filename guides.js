// Server-rendered evergreen Broadway guides. Live set times come from the same
// named-live lineup the homepage uses. Hours, covers, and age rules are listed
// only when this repo already stores them. Otherwise the page says to check with the bar.
const SEO = require('./seo');
const TF = require('./public/timefmt');
const WALK = require('./public/broadway-walk');
const { BARS } = require('./bars');

const SITE = SEO.SITE;
const NYE_DATE = '2026-12-31';
const CHECK = 'Check with the bar';

const GUIDE_PATHS = [
  '/guides',
  '/broadway-music-times',
  '/broadway-cover-charges',
  '/broadway-bar-map',
  '/broadway-rooftop-bars',
  '/new-years-eve-broadway'
];

const GUIDES = [
  { path: '/broadway-music-times', title: 'What time live music starts', blurb: 'Today\'s first and last sets at every Lower Broadway bar, earliest first.' },
  { path: '/broadway-cover-charges', title: 'Cover charges and age rules', blurb: 'The no-cover walk-in norm, plus hours and age rules when this site has them on file.' },
  { path: '/broadway-bar-map', title: 'Block-by-block bar map', blurb: 'Every listed bar from the river to 5th Ave, North and South sides, with tonight\'s set counts.' },
  { path: '/broadway-rooftop-bars', title: 'Rooftop bars with live music', blurb: 'Rooftop stages pulled from tonight\'s posted sets, with times and bar pages.' },
  { path: '/new-years-eve-broadway', title: 'New Year\'s Eve on Broadway', blurb: 'Dec 31 lineups plus the verified ticketed vs free walk-in admission guide.' }
];

const WEBSITE = Object.fromEntries(BARS.map(b => [b[0], b[3] || '']));

function esc(s) { return SEO.escHtml(s); }
function nightKey(t) {
  const [h, m] = String(t || '').split(':').map(Number);
  return ((Number.isFinite(h) ? (h < 6 ? h + 24 : h) : 0) * 60) + (Number.isFinite(m) ? m : 0);
}
function clock(t) { return t ? TF.formatTime(t) : ''; }
function range(start, end) {
  if (!start && !end) return '';
  if (start && end) return clock(start) + ' to ' + clock(end);
  return clock(start || end);
}
function barHref(id) { return '/bar/' + encodeURIComponent(id); }
function barLink(bar) {
  return '<a href="' + esc(barHref(bar.id)) + '">' + esc(bar.name) + '</a>';
}
function blockLabel(bar) {
  const p = WALK.placeBar(bar.address);
  if (p.zone === 'broadway') return p.block + '00 block, ' + (p.side === 'north' ? 'North / Ryman side' : 'South side');
  return p.street || 'Near Broadway';
}
function hasStage(sets) {
  return (sets || []).some(s => String(s.stage || '').trim());
}
function roofSets(sets) {
  return (sets || []).filter(s => WALK.isRoofStage(s.stage));
}
function firstLast(sets) {
  if (!sets || !sets.length) return { first: null, lastStart: null, lastEnd: null, count: 0 };
  const ordered = sets.slice().sort((a, b) => nightKey(a.set_start) - nightKey(b.set_start));
  let last = ordered[0];
  for (const s of ordered) {
    const endKey = nightKey(s.set_end || s.set_start);
    const lastEnd = nightKey(last.set_end || last.set_start);
    if (endKey > lastEnd || (endKey === lastEnd && nightKey(s.set_start) > nightKey(last.set_start))) last = s;
  }
  return { first: ordered[0], lastStart: last, lastEnd: last.set_end || last.set_start, count: ordered.length };
}

function signupHtml(id) {
  return '<form class="signup" id="' + esc(id) + '" novalidate>' +
    '<h3>Get the weekend picks</h3>' +
    '<p class="subline">Every Thursday, the best sets for Friday to Sunday. Free, unsubscribe anytime.</p>' +
    '<div class="hp" aria-hidden="true"><label>Leave this blank <input type="text" name="hp_field" tabindex="-1" autocomplete="off" value=""></label></div>' +
    '<div class="signup-row">' +
    '<input type="email" name="email" placeholder="Email address" autocomplete="email" inputmode="email" maxlength="254" aria-label="Email address" autocapitalize="none" spellcheck="false">' +
    '<button type="submit">Send me the picks</button></div>' +
    '<p class="fine"><a href="/privacy">Privacy</a></p>' +
    '<p class="msg" role="status" hidden></p></form>';
}

function faqHtml(faqs) {
  return '<section class="faq"><h2>Questions</h2>' + faqs.map(f =>
    '<details open><summary>' + esc(f.q) + '</summary><p>' + f.a + '</p></details>'
  ).join('') + '</section>';
}

function faqLd(faqs) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: String(f.plain || f.a).replace(/<[^>]+>/g, '') }
    }))
  };
}

function crumbsLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({
      '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path
    }))
  };
}

function crossLinks(current) {
  const links = GUIDES.filter(g => g.path !== current).map(g => '<a href="' + g.path + '">' + esc(g.title) + '</a>');
  links.unshift('<a href="/guides">All Broadway guides</a>');
  links.push('<a href="/">See tonight\'s full Broadway lineup</a>');
  return '<nav class="cross" aria-label="More Broadway guides">' + links.join('') + '</nav>';
}

function layout({ title, desc, path, crumbs, faqs, body, night }) {
  const canonical = SITE + path;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: title, url: canonical, description: desc, isPartOf: { '@type': 'WebSite', name: 'Broadway Tonight', url: SITE + '/' } },
      crumbsLd(crumbs),
      faqLd(faqs)
    ]
  };
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(desc) + '">' +
    '<link rel="canonical" href="' + esc(canonical) + '">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(desc) + '">' +
    '<meta property="og:url" content="' + esc(canonical) + '">' +
    '<meta property="og:type" content="website">' +
    '<meta property="og:site_name" content="Broadway Tonight">' +
    '<meta name="theme-color" content="#07060a">' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">' +
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">' +
    '<link rel="stylesheet" href="/guides.css">' +
    '<script type="application/ld+json">' + SEO.jsonLd(ld) + '<\/script>' +
    '</head><body><div class="wrap">' +
    '<header class="top"><a class="brand" href="/">BROADWAY <span>TONIGHT</span></a>' +
    '<nav><a href="/">Tonight\'s lineup</a><a href="/guides">Guides</a></nav></header>' +
    body +
    faqHtml(faqs) +
    signupHtml('signupGuide') +
    crossLinks(path) +
    '<p class="footer">Listings come from the bars, artists, and this site\'s live lineup. Set times can change. Hours, covers, and age rules that are not stored here are marked Check with the bar. Times are Nashville Central. ' +
    (night ? 'Lineup night: ' + esc(SEO.nightLabel(night)) + '. ' : '') +
    '<a href="/privacy">Privacy</a></p>' +
    '<p class="lineups-note">Lineups subject to change</p>' +
    '</div><script src="/guides-signup.js"></script></body></html>';
}

function directoryHtml(bars, byBar) {
  const placed = bars.map(b => ({ ...b, barId: b.id, streetOrder: 0 }));
  const layoutWalk = WALK.layout(placed);
  const blocks = [
    { key: 1, title: '100 block', sub: '1st Ave to 2nd Ave, by the river' },
    { key: 2, title: '200 block', sub: '2nd Ave to 3rd Ave' },
    { key: 3, title: '300 block', sub: '3rd Ave to 4th Ave' },
    { key: 4, title: '400 block', sub: '4th Ave to 5th Ave, Ryman end' },
    { key: 5, title: '500 block', sub: '5th Ave and the west end of Lower Broadway' }
  ];
  const byBlock = { 1: { north: [], south: [] }, 2: { north: [], south: [] }, 3: { north: [], south: [] }, 4: { north: [], south: [] }, 5: { north: [], south: [] } };
  const nearby = [];
  for (const bar of bars) {
    const p = WALK.placeBar(bar.address);
    const item = { ...bar, place: p, sets: (byBar[bar.id] || []).length };
    if (p.zone === 'broadway' && byBlock[p.block]) byBlock[p.block][p.side].push(item);
    else nearby.push(item);
  }
  for (const k of Object.keys(byBlock)) {
    byBlock[k].north.sort((a, b) => a.place.number - b.place.number);
    byBlock[k].south.sort((a, b) => a.place.number - b.place.number);
  }
  nearby.sort((a, b) => String(a.address).localeCompare(String(b.address)));

  function sideList(list) {
    if (!list.length) return '<p class="small">No listed bars on this side of the block.</p>';
    return '<ul class="barlist">' + list.map(b =>
      '<li><div>' + barLink(b) + '<div class="small">' + esc(b.address) + '</div></div>' +
      '<span class="pill">' + b.sets + (b.sets === 1 ? ' set' : ' sets') + ' today</span></li>'
    ).join('') + '</ul>';
  }

  let html = '';
  for (const blk of blocks) {
    const g = byBlock[blk.key];
    html += '<section class="block card"><h2>' + esc(blk.title) + '</h2><p class="small">' + esc(blk.sub) + '</p>';
    if (blk.key === 4) {
      html += '<p class="note card">The Second Fiddle at 420 Broadway, between Tootsie\'s and Layla\'s, permanently closed in January 2026. If you are looking for that room, it is no longer open.</p>';
    }
    if (blk.key === 5 && !g.north.length && !g.south.length) {
      html += '<p class="small">None of the ' + bars.length + ' bars on this site currently use a 500 Broadway street number. Nearby rooms just off 5th Ave are listed below.</p>';
    } else {
      html += '<div class="sides"><div class="side"><h3>North / Ryman side, even numbers</h3>' + sideList(g.north) + '</div>' +
        '<div class="side"><h3>South side, odd numbers</h3>' + sideList(g.south) + '</div></div>';
    }
    html += '</section>';
  }
  html += '<section class="block card"><h2>Just off Broadway</h2><p class="small">These rooms sit on the side streets around Lower Broadway, still a short walk from the honky-tonk blocks.</p>' +
    sideList(nearby) + '</section>';
  return html;
}

function renderGuidesHub({ bars, byBar, night }) {
  const title = 'Broadway Guides | Lower Broadway Nashville Honky-Tonk Directory';
  const desc = 'Evergreen Lower Broadway guides: music start times, cover charges, a block-by-block bar map, rooftop sets, and New Year\'s Eve, plus every bar page on Broadway Tonight.';
  const faqs = [
    { q: 'What is on the Broadway guides hub?', a: 'Five live-data guides for Lower Broadway, plus a directory of all ' + bars.length + ' bar pages grouped by block and side of the street.', plain: 'Five live-data guides for Lower Broadway, plus a directory of all ' + bars.length + ' bar pages grouped by block and side of the street.' },
    { q: 'Where can I see who is playing tonight?', a: 'Open <a href="/">tonight\'s full Broadway lineup</a> for the live board, or tap any bar name for that room\'s sets.', plain: 'Open tonight\'s full Broadway lineup for the live board, or tap any bar name for that room\'s sets.' },
    { q: 'Do these guides invent hours or cover charges?', a: 'No. Set times come from the live lineup. If hours, covers, or age rules are not stored for a bar, the page says Check with the bar.', plain: 'No. Set times come from the live lineup. If hours, covers, or age rules are not stored for a bar, the page says Check with the bar.' }
  ];
  const body = '<p class="kicker">Broadway guides</p><h1>Lower Broadway guides and bar directory</h1>' +
    '<p class="lede">Use these pages when you are planning a night on Honky Tonk Highway. Each guide reads the same live lineup as the homepage, then sends you to the bar pages for set-by-set detail.</p>' +
    '<p><a class="cta" href="/">See tonight\'s full Broadway lineup</a></p>' +
    '<div class="guide-grid">' + GUIDES.map(g =>
      '<a class="guide-card" href="' + g.path + '"><strong>' + esc(g.title) + '</strong><span>' + esc(g.blurb) + '</span></a>'
    ).join('') + '</div>' +
    '<h2>All ' + bars.length + ' bars, block by block</h2>' +
    '<p>Even street numbers on Broadway are the North / Ryman side. Odd numbers are the South side. Set counts are named live sets posted for tonight.</p>' +
    directoryHtml(bars, byBar);
  return layout({
    title, desc, path: '/guides', night,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }],
    faqs, body
  });
}

function musicRows(bars, byBar) {
  return bars.map(bar => {
    const sets = byBar[bar.id] || [];
    const fl = firstLast(sets);
    return { bar, sets, fl, floors: hasStage(sets), roofs: roofSets(sets).length > 0 };
  }).sort((a, b) => {
    if (!a.fl.first && !b.fl.first) return a.bar.name.localeCompare(b.bar.name);
    if (!a.fl.first) return 1;
    if (!b.fl.first) return -1;
    return nightKey(a.fl.first.set_start) - nightKey(b.fl.first.set_start) || a.bar.name.localeCompare(b.bar.name);
  });
}

function renderMusicTimes({ bars, byBar, night }) {
  const rows = musicRows(bars, byBar);
  const withSets = rows.filter(r => r.fl.first);
  const earliest = withSets[0];
  let latest = null;
  for (const r of withSets) {
    if (!latest || nightKey(r.fl.lastEnd) > nightKey(latest.fl.lastEnd)) latest = r;
  }
  const byNoon = withSets.filter(r => nightKey(r.fl.first.set_start) <= 12 * 60).length;
  const totalSets = withSets.reduce((n, r) => n + r.fl.count, 0);
  const title = 'What Time Does Live Music Start on Broadway? Today\'s First and Last Sets';
  const desc = 'Today\'s first and last live sets on Lower Broadway, bar by bar. Earliest start, latest finish, how many rooms have music by noon, and links to every honky-tonk page.';
  const faqs = [
    {
      q: 'What time does live music start on Broadway today?',
      a: earliest
        ? 'Today the first posted named set starts at ' + esc(clock(earliest.fl.first.set_start)) + ' at ' + barLink(earliest.bar) + '. ' + byNoon + ' of ' + bars.length + ' bars have a named set starting by noon.'
        : 'Named set times are not posted yet for today. Check back, or open tonight\'s lineup.',
      plain: earliest
        ? 'Today the first posted named set starts at ' + clock(earliest.fl.first.set_start) + ' at ' + earliest.bar.name + '. ' + byNoon + ' of ' + bars.length + ' bars have a named set starting by noon.'
        : 'Named set times are not posted yet for today.'
    },
    {
      q: 'How late does the music go on Broadway tonight?',
      a: latest
        ? 'The latest posted finish today is ' + esc(clock(latest.fl.lastEnd)) + ' at ' + barLink(latest.bar) + '. Late sets can run past midnight.'
        : 'A latest finish is not posted yet.',
      plain: latest ? 'The latest posted finish today is ' + clock(latest.fl.lastEnd) + ' at ' + latest.bar.name + '.' : 'A latest finish is not posted yet.'
    },
    {
      q: 'Is there live music on Broadway every day?',
      a: 'Lower Broadway honky-tonks book live music across the week, including daytime sets. Open the lineup and switch days to see what is posted.',
      plain: 'Lower Broadway honky-tonks book live music across the week, including daytime sets. Open the lineup and switch days to see what is posted.'
    },
    {
      q: 'Do I need tickets for daytime music?',
      a: 'Most Broadway honky-tonks are free walk-in on a normal day, with tips for the band. Special events can differ. See <a href="/broadway-cover-charges">cover charges and age rules</a>.',
      plain: 'Most Broadway honky-tonks are free walk-in on a normal day, with tips for the band. Special events can differ.'
    }
  ];
  const floorLabel = r => r.roofs ? 'Rooftop sets listed' : r.floors ? 'Multi-floor sets listed' : 'Main floor or unlisted';
  const table = '<div class="table-wrap desktop-only"><table><thead><tr><th>Bar</th><th>Block</th><th>First set</th><th>Last set</th><th>Sets today</th><th>Floors</th></tr></thead><tbody>' +
    rows.map(r => '<tr><td>' + barLink(r.bar) + '<div class="small">' + esc(r.bar.address) + '</div></td><td>' + esc(blockLabel(r.bar)) + '</td><td>' +
      (r.fl.first ? esc(clock(r.fl.first.set_start)) : '<span class="muted">Not posted yet</span>') + '</td><td>' +
      (r.fl.lastStart ? esc(range(r.fl.lastStart.set_start, r.fl.lastStart.set_end)) : '<span class="muted">Not posted yet</span>') + '</td><td>' +
      r.fl.count + '</td><td>' + floorLabel(r) + '</td></tr>').join('') +
    '</tbody></table></div>' +
    '<div class="stack">' + rows.map(r => '<article><h3>' + barLink(r.bar) + '</h3><p class="small">' + esc(r.bar.address) + ' · ' + esc(blockLabel(r.bar)) + '</p><dl>' +
      '<div><dt>First set</dt><dd>' + (r.fl.first ? esc(clock(r.fl.first.set_start)) : 'Not posted yet') + '</dd></div>' +
      '<div><dt>Last set</dt><dd>' + (r.fl.lastStart ? esc(range(r.fl.lastStart.set_start, r.fl.lastStart.set_end)) : 'Not posted yet') + '</dd></div>' +
      '<div><dt>Sets today</dt><dd>' + r.fl.count + '</dd></div>' +
      '<div><dt>Floors</dt><dd>' + floorLabel(r) + '</dd></div></dl></article>').join('') + '</div>';
  const body = '<p class="kicker">Live music times</p><h1>What time does live music start on Broadway</h1>' +
    '<p class="datechip">' + esc(SEO.nightLabel(night) || 'Today') + ' · Nashville time</p>' +
    '<p class="lede">This table is today\'s live board, earliest first. It lists first set, last set, how many named sets each bar has posted, and whether rooftop or other floors are on the schedule, with a link into every bar page.</p>' +
    '<div class="stats">' +
    '<div class="stat"><b>' + (earliest ? esc(clock(earliest.fl.first.set_start)) : 'TBA') + '</b><span>Earliest set today</span></div>' +
    '<div class="stat"><b>' + (latest ? esc(clock(latest.fl.lastEnd)) : 'TBA') + '</b><span>Latest finish today</span></div>' +
    '<div class="stat"><b>' + byNoon + '</b><span>Bars with music by noon</span></div>' +
    '<div class="stat"><b>' + totalSets + '</b><span>Named live sets today</span></div>' +
    '</div>' + table +
    '<p class="small">Bars with no named sets yet stay on the list so you can still open the bar page. Times are Central.</p>';
  return layout({
    title, desc, path: '/broadway-music-times', night,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }, { name: 'Music times', path: '/broadway-music-times' }],
    faqs, body
  });
}

function renderCoverCharges({ bars, byBar, night }) {
  const title = 'Broadway Cover Charges and Age Rules: Free Walk-In Honky-Tonks in Nashville';
  const desc = 'Most Lower Broadway honky-tonks are free walk-in with tips for the band. See the no-cover norm, daytime vs night age guidance, and each bar page. Unconfirmed rules say Check with the bar.';
  const faqs = [
    { q: 'Do Broadway bars charge a cover?', a: 'On a normal day, most Lower Broadway honky-tonks are free walk-in. You tip the band. Ticketed parties, New Year\'s Eve, and some VIP or skip-the-line passes are the usual exceptions.', plain: 'On a normal day, most Lower Broadway honky-tonks are free walk-in. You tip the band. Ticketed parties, New Year\'s Eve, and some VIP or skip-the-line passes are the usual exceptions.' },
    { q: 'Are Broadway honky-tonks all ages?', a: 'Daytime is often more flexible for families, and many rooms switch to 21+ later in the evening. The cutoff is not the same at every bar. This site does not store a verified age rule for each room, so check with the bar.', plain: 'Daytime is often more flexible for families, and many rooms switch to 21 plus later in the evening. The cutoff is not the same at every bar. Check with the bar.' },
    { q: 'Where are New Year\'s Eve ticket rules?', a: 'See the <a href="/new-years-eve-broadway">New Year\'s Eve on Broadway</a> guide for the verified Dec 31, 2026 admission list.', plain: 'See the New Year\'s Eve on Broadway guide for the verified Dec 31, 2026 admission list.' }
  ];
  const rows = bars.map(bar => {
    const site = WEBSITE[bar.id];
    return '<tr><td>' + barLink(bar) + '<div class="small">' + esc(bar.address) + '</div></td><td>' + esc(blockLabel(bar)) + '</td><td>' + CHECK + '</td><td>' + CHECK + '</td><td>' +
      (site ? '<a href="' + esc(site) + '" rel="noopener" target="_blank">Bar site</a>' : CHECK) + '</td><td>' + ((byBar[bar.id] || []).length) + ' sets today</td></tr>';
  }).join('');
  const body = '<p class="kicker">Covers and age rules</p><h1>Broadway cover charges and age rules</h1>' +
    '<p class="lede">Lower Broadway runs on a walk-in honky-tonk norm. Most rooms do not charge a cover to hear the band. You walk in, grab a drink if you are of age, and tip the musicians. The exceptions are special ticketed events, New Year\'s Eve parties, and optional VIP or skip-the-line passes.</p>' +
    '<div class="card goldnote"><h3>Daytime and night</h3><p>If you are bringing anyone under 21, go earlier in the day. Many honky-tonks are more open in the afternoon and move to 21+ after 6 PM or 9 PM. Those cutoffs are not stored as verified rules for each bar on this site. Ask at the door, or use the bar\'s own site.</p></div>' +
    '<div class="card note"><h3>What this table will not invent</h3><p>Hours, cover charges, and age rules are listed only when this app already has them on file. Right now those fields are not stored per bar, so every row says Check with the bar. Set counts are live.</p></div>' +
    '<div class="table-wrap desktop-only"><table><thead><tr><th>Bar</th><th>Block</th><th>Hours</th><th>Age rule</th><th>Source</th><th>Tonight</th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<div class="stack">' + bars.map(bar => {
      const site = WEBSITE[bar.id];
      return '<article><h3>' + barLink(bar) + '</h3><p class="small">' + esc(bar.address) + ' · ' + esc(blockLabel(bar)) + '</p><dl>' +
        '<div><dt>Hours</dt><dd>' + CHECK + '</dd></div>' +
        '<div><dt>Age rule</dt><dd>' + CHECK + '</dd></div>' +
        '<div><dt>Tonight</dt><dd>' + ((byBar[bar.id] || []).length) + ' sets</dd></div>' +
        '<div><dt>Source</dt><dd>' + (site ? '<a href="' + esc(site) + '" rel="noopener" target="_blank">Bar site</a>' : CHECK) + '</dd></div></dl></article>';
    }).join('') + '</div>' +
    '<p>Planning December 31? Read the <a href="/new-years-eve-broadway">New Year\'s Eve admission guide</a> before you go.</p>';
  return layout({
    title, desc, path: '/broadway-cover-charges', night,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }, { name: 'Cover charges', path: '/broadway-cover-charges' }],
    faqs, body
  });
}

function renderBarMap({ bars, byBar, night }) {
  const title = 'Lower Broadway Bar Map: Block-by-Block Honky-Tonk Guide';
  const desc = 'Walk Lower Broadway block by block from the Cumberland River to 5th Ave. North and South sides, live set counts, and a link to every bar page on Broadway Tonight.';
  const faqs = [
    { q: 'Which side of Broadway is the Ryman side?', a: 'Even street numbers on Broadway are the North / Ryman side. Odd numbers are the South side.', plain: 'Even street numbers on Broadway are the North / Ryman side. Odd numbers are the South side.' },
    { q: 'Is The Second Fiddle still open?', a: 'No. The Second Fiddle at 420 Broadway, between Tootsie\'s and Layla\'s, permanently closed in January 2026.', plain: 'No. The Second Fiddle at 420 Broadway, between Tootsie\'s and Layla\'s, permanently closed in January 2026.' },
    { q: 'How do I see who is playing at a bar?', a: 'Tap the bar name to open its live page, or start from <a href="/">tonight\'s full Broadway lineup</a>.', plain: 'Tap the bar name to open its live page, or start from tonight\'s full Broadway lineup.' }
  ];
  const body = '<p class="kicker">Block by block</p><h1>Lower Broadway bar map</h1>' +
    '<p class="datechip">' + esc(SEO.nightLabel(night) || 'Today') + '</p>' +
    '<p class="lede">Start at the river and walk toward 5th Ave. Each block lists the North / Ryman side and the South side from the bar\'s actual street address, with tonight\'s named set count and a link to the bar page.</p>' +
    directoryHtml(bars, byBar);
  return layout({
    title, desc, path: '/broadway-bar-map', night,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }, { name: 'Bar map', path: '/broadway-bar-map' }],
    faqs, body
  });
}

function renderRooftops({ bars, byBar, night, roofBarIds }) {
  const title = 'Best Rooftop Bars on Broadway Nashville With Live Music Tonight';
  const desc = 'Broadway rooftop bars with live music tonight. See posted rooftop sets and times, then open each bar page for the full lineup.';
  const roofIds = new Set(roofBarIds || []);
  for (const bar of bars) if (roofSets(byBar[bar.id] || []).length) roofIds.add(bar.id);
  const roofBars = bars.filter(b => roofIds.has(b.id));
  const tonightRoofSets = [];
  for (const bar of roofBars) for (const s of roofSets(byBar[bar.id] || [])) tonightRoofSets.push({ bar, set: s });
  tonightRoofSets.sort((a, b) => nightKey(a.set.set_start) - nightKey(b.set.set_start) || a.bar.name.localeCompare(b.bar.name));
  const faqs = [
    { q: 'Which Broadway bars have rooftop music tonight?', a: roofBars.length ? roofBars.length + ' bars on this site have rooftop stages in the lineup data. Tonight ' + tonightRoofSets.length + ' named rooftop sets are posted.' : 'No rooftop stages are marked in the current lineup data.', plain: roofBars.length ? roofBars.length + ' bars on this site have rooftop stages in the lineup data. Tonight ' + tonightRoofSets.length + ' named rooftop sets are posted.' : 'No rooftop stages are marked in the current lineup data.' },
    { q: 'Do rooftops always have a cover?', a: 'Cover rules are not stored per bar on this site. Check with the bar. On New Year\'s Eve some rooftops are ticketed. See the NYE guide.', plain: 'Cover rules are not stored per bar on this site. Check with the bar.' },
    { q: 'Where do these set times come from?', a: 'They come from the same live lineup as the homepage. If a rooftop set is not posted yet, the bar page will say so.', plain: 'They come from the same live lineup as the homepage. If a rooftop set is not posted yet, the bar page will say so.' }
  ];
  const list = roofBars.map(bar => {
    const sets = roofSets(byBar[bar.id] || []);
    return '<article class="card"><h3>' + barLink(bar) + '</h3><p class="small">' + esc(bar.address) + ' · ' + esc(blockLabel(bar)) + '</p>' +
      (sets.length
        ? '<ul class="setlist">' + sets.map(s => '<li>' + esc(range(s.set_start, s.set_end)) + ': ' + esc(s.band) + (s.stage ? ' <span class="tag">' + esc(s.stage) + '</span>' : '') + '</li>').join('') + '</ul>'
        : '<p class="muted">No named rooftop sets posted tonight.</p>') +
      '</article>';
  }).join('') || '<p class="card">No rooftop stages are marked in the current data.</p>';
  const body = '<p class="kicker">Rooftops tonight</p><h1>Best rooftop bars on Broadway with live music tonight</h1>' +
    '<p class="datechip">' + esc(SEO.nightLabel(night) || 'Today') + '</p>' +
    '<p class="lede">These rooms have rooftop or roof-stage sets in Broadway Tonight\'s lineup data. Tonight\'s posted rooftop sets are listed with Nashville times. Open the bar page for every floor.</p>' +
    '<div class="stats"><div class="stat"><b>' + roofBars.length + '</b><span>Bars with rooftop stages on file</span></div>' +
    '<div class="stat"><b>' + tonightRoofSets.length + '</b><span>Named rooftop sets tonight</span></div></div>' +
    list;
  return layout({
    title, desc, path: '/broadway-rooftop-bars', night,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }, { name: 'Rooftop bars', path: '/broadway-rooftop-bars' }],
    faqs, body
  });
}

function nyeBarLink(id, name) {
  return '<a href="' + esc(barHref(id)) + '">' + esc(name) + '</a>';
}

function renderNye({ bars, nyeByBar, night }) {
  const title = 'New Year\'s Eve on Broadway Nashville 2026: Ticketed vs. Free Walk-In Bars and Lineups';
  const desc = 'New Year\'s Eve 2026 on Lower Broadway: live Dec 31 lineups, verified free walk-in bars, ticketed parties, the Platinum Pass, and Nashville\'s Big Bash.';
  const groups = bars.map(bar => ({ bar, sets: nyeByBar[bar.id] || [] })).filter(g => g.sets.length);
  const total = groups.reduce((n, g) => n + g.sets.length, 0);
  const faqs = [
    { q: 'Which Broadway bars are free walk-in on New Year\'s Eve 2026?', a: 'Confirmed free general admission: Acme Feed & Seed, Luke Combs\' Category 10, and AJ\'s Good Time Bar. Whiskey River Saloon and Lucky Bastard Saloon share an optional $150 NYE Fast Pass for skip-the-line access.', plain: 'Confirmed free general admission: Acme Feed and Seed, Luke Combs Category 10, and AJ\'s Good Time Bar. Whiskey River Saloon and Lucky Bastard Saloon share an optional $150 NYE Fast Pass for skip-the-line access.' },
    { q: 'How many Dec 31 sets are posted?', a: total + ' named live sets are posted for Thursday, December 31, 2026 across ' + groups.length + ' bars on this site.', plain: total + ' named live sets are posted for Thursday, December 31, 2026 across ' + groups.length + ' bars on this site.' },
    { q: 'What is Nashville\'s Big Bash?', a: 'Jack Daniel\'s New Year\'s Eve Live: Nashville\'s Big Bash is the free concert at Bicentennial Capitol Mall State Park. It opens at 5:30 PM, with live music from 7 PM and a midnight Music Note drop plus fireworks.', plain: 'Jack Daniel\'s New Year\'s Eve Live: Nashville\'s Big Bash is the free concert at Bicentennial Capitol Mall State Park. It opens at 5:30 PM, with live music from 7 PM and a midnight Music Note drop plus fireworks.' }
  ];
  const free = '<div class="card goldnote"><h2>Confirmed free walk-in general admission</h2><ul>' +
    '<li>' + nyeBarLink('acme', 'Acme Feed & Seed') + ': free GA all night, 21+, VIP tables optional.</li>' +
    '<li>' + nyeBarLink('wildhorse', 'Luke Combs\' Category 10') + ': free GA, 21+ after 7 PM, optional VIP mezzanine.</li>' +
    '<li>' + nyeBarLink('ajs', 'AJ\'s Good Time Bar') + ': free GA, first come first served, optional VIP 10 PM to 1 AM.</li>' +
    '</ul><p>' + nyeBarLink('whiskeyriver', 'Whiskey River Saloon') + ' and ' + nyeBarLink('luckybastard', 'Lucky Bastard Saloon') + ' offer a shared optional $150 NYE Fast Pass for skip-the-line access.</p></div>';
  const ticketed = '<div class="card"><h2>Confirmed ticketed NYE parties</h2><p class="small">Prices are subject to change. Check the venue.</p><ul>' +
    '<li>' + nyeBarLink('bellbottomsup', 'Lainey Wilson\'s Bell Bottoms Up') + ': GA $30 / $36.52 with fees, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('goodnight', 'Jelly Roll\'s Goodnight Nashville') + ': Honky Tonk and XO Bunnie\'s GA from $25, rooftop from $150.</li>' +
    '<li>' + nyeBarLink('tinroof', 'Tin Roof Broadway') + ': GA $36.52, LineSkip $78.10, VIP $238.49, 7 PM to 3 AM, 21+.</li>' +
    '<li>' + nyeBarLink('luke32', 'Luke\'s 32 Bridge') + ': main floors GA $40 / $48.40 with fees, rooftop $125, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('casarosa', 'Miranda Lambert\'s Casa Rosa') + ': GA $40 / $48.40 with fees, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('aldeans', 'Jason Aldean\'s') + ': main floor GA $50 / $60.29 with fees, rooftop $150, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('hardrock', 'Hard Rock Cafe') + ': GA $50, VIP $150, 9 PM to 1 AM.</li>' +
    '<li>' + nyeBarLink('flp', 'Garth Brooks\' Friends in Low Places') + ': heated rooftop VIP from $50, party 9 PM to 2 AM.</li>' +
    '<li>' + nyeBarLink('postys', 'Post Malone\'s Posty\'s') + ': full-venue GA $125 / $149.38 with fees, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('thisbar', 'Morgan Wallen\'s This Bar') + ': full-venue GA $150 / $179.09 with fees, 7 PM to 2 AM, 21+.</li>' +
    '<li>' + nyeBarLink('bootleggers', 'Bootleggers Inn') + ': Gold VIP inclusive $150, doors 8:45 PM to 2 AM.</li>' +
    '<li>' + nyeBarLink('chiefs', 'Eric Church\'s Chief\'s') + ': GA sold out, VIP balcony $200, 7 PM to 3 AM, 21+.</li>' +
    '<li>' + nyeBarLink('redneckriviera', 'Redneck Riviera') + ': VIP bash from 9 PM, VIP from $250, 21+.</li>' +
    '<li>' + nyeBarLink('olered', 'Ole Red') + ': event from 9 PM, 21+ after 9 PM, Skip the Line pass, VIP tables sold out.</li>' +
    '<li>' + nyeBarLink('kanebrown', 'Kane Brown\'s On Broadway') + ': 7 PM to 2 AM, doors 6 PM, 21+, ticketed.</li>' +
    '</ul></div>';
  const platinum = '<div class="card note"><h2>Platinum Pass</h2><p>$275 ($327.59 with fees) covers all six TC Restaurant Group bars: Luke\'s, Aldean\'s, This Bar, Posty\'s, Casa Rosa, and Bell Bottoms Up, with expedited entry and re-entry.</p></div>';
  const bash = '<div class="card"><h2>Nashville\'s Big Bash</h2><p>Jack Daniel\'s New Year\'s Eve Live: Nashville\'s Big Bash is at Bicentennial Capitol Mall State Park. It is free, opens at 5:30 PM, and has live music from 7 PM. At midnight there is a Music Note drop and 90 seconds of fireworks. A free shuttle runs between Broadway in front of Hume-Fogg and Bicentennial Mall every 10 minutes from 6:15 PM to 1:30 AM.</p></div>';
  const lineup = '<h2>Dec 31 lineup, bar by bar</h2><p>' + total + ' named live sets posted for Thursday, December 31, 2026. Lineups can still change. Open each bar page for the latest board.</p>' +
    (groups.length ? groups.map(g =>
      '<article class="card nye-bar"><h3>' + barLink(g.bar) + '</h3><p class="small">' + esc(g.bar.address) + '</p><ul class="setlist">' +
      g.sets.map(s => '<li>' + esc(range(s.set_start, s.set_end)) + ': ' + esc(s.band) + (s.stage ? ' <span class="tag">' + esc(s.stage) + '</span>' : '') + '</li>').join('') +
      '</ul></article>'
    ).join('') : '<p class="card">Dec 31 named sets are not posted yet.</p>');
  const body = '<p class="kicker">New Year\'s Eve 2026</p><h1>New Year\'s Eve on Broadway Nashville</h1>' +
    '<p class="datechip">Thursday, December 31, 2026</p>' +
    '<p class="lede">Some Broadway rooms stay free walk-in on New Year\'s Eve. Others sell tickets, rooftop passes, or skip-the-line entry. This page lists the verified admission notes, then the live Dec 31 lineup from the same database as the rest of the site.</p>' +
    free + ticketed + platinum + bash + lineup;
  return layout({
    title, desc, path: '/new-years-eve-broadway', night: NYE_DATE,
    crumbs: [{ name: 'Broadway Tonight', path: '/' }, { name: 'Guides', path: '/guides' }, { name: 'New Year\'s Eve', path: '/new-years-eve-broadway' }],
    faqs, body
  });
}

module.exports = {
  GUIDE_PATHS, GUIDES, NYE_DATE, CHECK,
  renderGuidesHub, renderMusicTimes, renderCoverCharges, renderBarMap, renderRooftops, renderNye,
  directoryHtml, signupHtml
};
