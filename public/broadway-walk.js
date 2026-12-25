// Broadway Walk: place each bar on its Lower Broadway block and side, and work out
// who is on stage at a given Central time, how long is left, and who is up next. Shared by
// the client and the tests. Even street numbers on Broadway are the North Side (Ryman
// side), odd numbers are the South Side. 100s = 1st-2nd Ave, 200s = 2nd-3rd, etc.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BroadwayWalk = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const BLOCKS = [
    { key: 'b1', label: '1ST \u2013 2ND AVE', sub: 'By the river' },
    { key: 'b2', label: '2ND \u2013 3RD AVE', sub: '' },
    { key: 'b3', label: '3RD \u2013 4TH AVE', sub: '' },
    { key: 'b4', label: '4TH \u2013 5TH AVE', sub: 'Ryman end' }
  ];
  const NEARBY = { key: 'nearby', label: '5TH AVE & NEARBY', sub: 'Just off Broadway' };
  // Time-of-night switcher. "now" follows the live Central clock.
  const SLOTS = [
    { key: 'now', label: 'Now', hm: null },
    { key: '8pm', label: '8 PM', hm: '20:00' },
    { key: '10pm', label: '10 PM', hm: '22:00' },
    { key: 'late', label: 'Late', hm: '23:30' }
  ];
  const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'rooftops', label: 'Rooftops' },
    { key: 'picks', label: 'Artist Picks' }
  ];
  const ROOF_RE = /\b(roof ?top|roof|upstairs|patio|terrace|deck)\b/i;

  function lb() {
    if (root && root.LiveBand) return root.LiveBand;
    if (typeof require === 'function') return require('./live-band.js');
    return null;
  }
  function tf() {
    if (root && root.TimeFmt) return root.TimeFmt;
    if (typeof require === 'function') return require('./timefmt.js');
    return null;
  }

  // "300 Broadway" -> { zone:'broadway', block:3, side:'north', number:300 }
  // "112 2nd Ave N" -> { zone:'nearby', street:'2nd Ave N', number:112 }
  function placeBar(address) {
    const a = String(address || '').trim();
    const m = a.match(/^(\d+)\s+(?:Lower\s+)?Broadway\b/i);
    if (m) {
      const n = +m[1];
      const block = Math.floor(n / 100);
      if (block >= 1 && block <= 4) {
        return { zone: 'broadway', block, side: n % 2 === 0 ? 'north' : 'south', number: n };
      }
      return { zone: 'nearby', street: 'Broadway', number: n };
    }
    const o = a.match(/^(\d+)\s+(.+)$/);
    let street = o ? o[2] : a;
    street = street.replace(/^Rep\.? John Lewis Way/i, '5th Ave (Rep. John Lewis Way)');
    return { zone: 'nearby', street, number: o ? +o[1] : 0 };
  }

  // Group bars ({barId,name,address}) into ordered blocks with north/south columns.
  function layout(bars) {
    const blocks = BLOCKS.map(b => ({ ...b, north: [], south: [] }));
    const nearby = { ...NEARBY, bars: [] };
    for (const bar of bars || []) {
      const p = placeBar(bar.address);
      const item = { ...bar, place: p };
      if (p.zone === 'broadway') blocks[p.block - 1][p.side].push(item);
      else nearby.bars.push(item);
    }
    for (const b of blocks) {
      b.north.sort((x, y) => x.place.number - y.place.number);
      b.south.sort((x, y) => x.place.number - y.place.number);
    }
    nearby.bars.sort((x, y) => (x.streetOrder || 99) - (y.streetOrder || 99));
    return { blocks: blocks.filter(b => b.north.length || b.south.length), nearby };
  }

  function clockMin(hm) {
    const p = String(hm || '').split(':'), h = +p[0], m = +p[1];
    if (!Number.isFinite(h) || String(hm || '').indexOf(':') < 0) return null;
    return { h, m: Number.isFinite(m) ? m : 0 };
  }
  // Night minutes: times before 6 AM belong to the night before (01:00 -> 25:00).
  function nightMin(hm) {
    const c = clockMin(hm);
    if (!c) return null;
    return (c.h < 6 ? c.h + 24 : c.h) * 60 + c.m;
  }
  function nowNightMin(hm) {
    const c = clockMin(hm);
    if (!c) return null;
    return (c.h < 3 ? c.h + 24 : c.h) * 60 + c.m;
  }

  function leftText(mins) {
    const m = Math.max(1, Math.round(mins));
    const h = Math.floor(m / 60), r = m % 60;
    if (!h) return r + 'm left';
    return r ? h + 'h ' + r + 'm left' : h + 'h left';
  }

  // Elapsed share of a set at nowHM, 0-100 (whole numbers). Null when not playing.
  function progress(set, nowHM) {
    const s = nightMin(set && set.set_start), n = nowNightMin(nowHM);
    let e = nightMin(set && set.set_end);
    if (s == null || n == null) return null;
    if (e == null || e <= s) e = s + 1;
    if (n < s || n >= e) return null;
    return Math.max(0, Math.min(100, Math.round(((n - s) / (e - s)) * 100)));
  }

  function isRoofStage(stage) { return ROOF_RE.test(String(stage || '')); }

  // Artist-Confirmed: engaged artist or the server's artistConfirmed flag. Never TBA,
  // "Live bands all day", grid placeholders, or non-band events.
  function isArtistConfirmed(s) {
    const LB = lb();
    if (!s || s.source === 'grid' || s.band_id === 'tba') return false;
    if (LB && !LB.isLiveBand(s)) return false;
    return s.engaged === true || s.artistConfirmed === true;
  }

  // Selected slot -> Central "HH:MM". "now" uses nowHM.
  function slotTime(slot, nowHM) {
    const s = SLOTS.find(x => x.key === slot);
    return s && s.hm ? s.hm : nowHM;
  }
  function clockLabel(hm) {
    const c = clockMin(hm);
    if (!c) return '';
    let h = c.h % 12; if (h === 0) h = 12;
    return h + ':' + String(c.m).padStart(2, '0') + ' ' + (c.h < 12 ? 'AM' : 'PM');
  }
  // Top status badge: "LIVE · 7:40 PM CT" for now, "AT 10:00 PM CT" for a jump-ahead slot.
  function slotBadge(slot, nowHM) {
    const hm = slotTime(slot, nowHM);
    return slot === 'now' || !SLOTS.some(x => x.key === slot && x.hm) ? 'LIVE \u00b7 ' + clockLabel(hm) + ' CT' : 'AT ' + clockLabel(hm) + ' CT';
  }

  // Remaining time for a set that is on at nowHM. Null when the set is not playing.
  function timeLeft(set, nowHM) {
    const s = nightMin(set && set.set_start), n = nowNightMin(nowHM);
    let e = nightMin(set && set.set_end);
    if (s == null || n == null) return null;
    if (e == null || e <= s) e = s + 1;
    if (n < s || n >= e) return null;
    return leftText(e - n);
  }

  function upNextLabel(next) {
    if (!next) return '';
    const time = next.time || next.set_start || '';
    const stage = String(next.stage || '').trim();
    return 'Up next: ' + (next.band || '') + (time ? ' · ' + time : '') + (stage ? ' · ' + stage : '');
  }

  // sets: tonight's sets for one bar. nowHM: Central "HH:MM".
  // opt.live === false skips the playing-now window (future dates).
  // opt.closed marks a bar with no remaining sets as closed tonight.
  function barStatus(sets, nowHM, opt) {
    opt = opt || {};
    const liveOk = opt.live !== false;
    const LB = lb();
    const T = tf();
    const n = liveOk ? nowNightMin(nowHM) : null;
    const live = [], upcoming = [];
    let tbaNow = false, tbaLater = false, any = false, lastEnd = null, roofTonight = false, pickTonight = false;
    for (const s of sets || []) {
      if (LB && LB.isNonBand(s)) continue;
      const start = nightMin(s.set_start);
      if (start == null) continue;
      let end = nightMin(s.set_end);
      if (end == null || end <= start) end = start + 1;
      any = true;
      if (lastEnd == null || end > lastEnd) lastEnd = end;
      const named = LB ? LB.isLiveBand(s) : true;
      const stage = String(s.stage || '').trim() || null;
      const confirmed = isArtistConfirmed(s);
      if (named && isRoofStage(stage)) roofTonight = true;
      if (confirmed) pickTonight = true;
      if (liveOk && n != null && n >= start && n < end) {
        if (named) live.push({ band: s.band || s.name, slug: s.bandSlug || '', stage, roof: isRoofStage(stage), engaged: !!s.engaged, confirmed, minsLeft: end - n, left: leftText(end - n), pct: progress(s, nowHM), set_start: s.set_start, set_end: s.set_end });
        else tbaNow = true;
      } else if (!liveOk || n == null || start > n) {
        if (named) upcoming.push({ band: s.band || s.name, slug: s.bandSlug || '', stage, roof: isRoofStage(stage), engaged: !!s.engaged, confirmed, start, set_start: s.set_start, set_end: s.set_end });
        else tbaLater = true;
      }
    }
    live.sort((a, b) => (a.stage ? 1 : 0) - (b.stage ? 1 : 0) || String(a.stage || '').localeCompare(String(b.stage || '')));
    upcoming.sort((a, b) => a.start - b.start);
    const nx = upcoming[0] || null;
    const nextTime = nx ? (T ? T.formatTime(nx.set_start) : nx.set_start) : '';
    const next = nx ? { ...nx, time: nextTime, label: upNextLabel({ ...nx, time: nextTime }) } : null;
    let state = 'none';
    if (live.length) state = 'live';
    else if (tbaNow) state = 'music';
    else if (next || tbaLater) state = 'later';
    else if (any) state = 'done';
    else if (opt.closed) state = 'closed';
    return {
      state, live, next, tbaNow, tbaLater, laterCount: upcoming.length, hasSets: any, lastEnd,
      roofNow: live.some(a => a.roof), roofTonight,
      pickNow: live.some(a => a.confirmed), pickTonight
    };
  }

  // Which bars a filter shows at nowHM. Falls back to "anytime tonight" when nothing
  // matches in the slot. Returns { ids:Set, mode:'all'|'slot'|'tonight'|'none' }.
  function filterBars(bars, setsByBar, nowHM, filter) {
    const ids = new Set();
    if (!filter || filter === 'all') {
      for (const b of bars || []) ids.add(b.barId);
      return { ids, mode: 'all' };
    }
    const nowKey = filter === 'rooftops' ? 'roofNow' : 'pickNow';
    const nightKey = filter === 'rooftops' ? 'roofTonight' : 'pickTonight';
    const st = (bars || []).map(b => [b.barId, barStatus((setsByBar && setsByBar[b.barId]) || [], nowHM)]);
    for (const [id, s] of st) if (s[nowKey]) ids.add(id);
    if (ids.size) return { ids, mode: 'slot' };
    for (const [id, s] of st) if (s[nightKey]) ids.add(id);
    return { ids, mode: ids.size ? 'tonight' : 'none' };
  }

  // Night card stop for a planned bar: the set on at hm, else the next named set, else the
  // last named set of the night.
  function planStop(sets, nowHM) {
    const st = barStatus(sets, nowHM);
    const LB = lb();
    if (st.live.length) return st.live[0];
    if (st.next) return st.next;
    const named = (sets || []).filter(s => (LB ? LB.isLiveBand(s) : true) && nightMin(s.set_start) != null)
      .sort((a, b) => nightMin(a.set_start) - nightMin(b.set_start));
    const s = named[named.length - 1];
    return s ? { band: s.band, stage: String(s.stage || '').trim() || null, set_start: s.set_start, set_end: s.set_end, confirmed: isArtistConfirmed(s) } : null;
  }

  function ctClock(date) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date || new Date());
    const h = p.find(x => x.type === 'hour').value.padStart(2, '0');
    const m = p.find(x => x.type === 'minute').value.padStart(2, '0');
    return h + ':' + m;
  }

  return { BLOCKS, NEARBY, SLOTS, FILTERS, placeBar, layout, barStatus, leftText, timeLeft, upNextLabel, progress, isRoofStage, isArtistConfirmed, slotTime, slotBadge, clockLabel, filterBars, planStop, nightMin, nowNightMin, ctClock };
});
