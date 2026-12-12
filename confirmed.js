// Artist-Confirmed sets: an engaged artist, or a manual set whose source is the artist's
// own post, site, or message to Broadway Tonight. Bar calendars and grid/TBA rows are not
// artist-confirmed. Adds artistConfirmed:true|false to lineup rows.
const LB = require('./public/live-band');

function norm(s) {
  return String(s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
}

function isArtistSource(source, band) {
  const s = norm(source), b = norm(band);
  if (!s) return false;
  if (/\bartist[- ](provided|dm|sent|confirmed|text|email|flyer|post)\b/.test(s)) return true;
  if (/\bdm to broadway tonight\b|\bsent (?:to )?broadway tonight by the artist\b/.test(s)) return true;
  if (!b) return false;
  if (s.startsWith(b + "'s own") || s.startsWith(b + "' own") || s.startsWith(b + ' own')) return true;
  if (s.includes(b + "'s own ") || s.includes(b + "' own ")) return true;
  // "Kristine Kabbes' own Instagram post" for "Kristine Kabbes and the Skallywags"
  const lead = s.match(/^(.{3,60}?)(?:'s|') own\b/);
  if (lead && (b === lead[1] || b.startsWith(lead[1] + ' '))) return true;
  return false;
}

function manualKey(date, bar, band, start) {
  return [date, bar, norm(band), start].join('|');
}

function buildIndex(manualSets) {
  const idx = new Map();
  for (const m of manualSets || []) {
    if (!m || !m.date || !m.bar || !m.band || !m.start) continue;
    const k = manualKey(m.date, m.bar, m.band, m.start);
    if (isArtistSource(m.source, m.band)) idx.set(k, true);
    else if (!idx.has(k)) idx.set(k, false);
  }
  return idx;
}

let INDEX = null;
function defaultIndex() {
  if (INDEX) return INDEX;
  try { INDEX = buildIndex(require('./manual-sets.json').sets || []); }
  catch (e) { INDEX = new Map(); }
  return INDEX;
}

function isConfirmed(row, idx) {
  if (!row || row.source === 'grid' || row.band_id === 'tba') return false;
  if (!LB.isLiveBand(row)) return false;
  if (row.engaged === true) return true;
  if (row.source !== 'manual') return false;
  return (idx || defaultIndex()).get(manualKey(row.date, row.bar_id, row.band, row.set_start)) === true;
}

function tagConfirmed(rows, idx) {
  return (rows || []).map(r => ({ ...r, artistConfirmed: isConfirmed(r, idx) }));
}

module.exports = { isArtistSource, buildIndex, isConfirmed, tagConfirmed, manualKey };
