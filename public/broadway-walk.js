// Broadway Walk: place each bar on its Lower Broadway block and side, and work out
// who is on stage right now, how long is left, and who is up next. Shared by the
// client and the tests. Even street numbers on Broadway are the North Side (Ryman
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

  // sets: tonight's sets for one bar. nowHM: Central "HH:MM".
  function barStatus(sets, nowHM) {
    const LB = lb();
    const T = tf();
    const n = nowNightMin(nowHM);
    const live = [], upcoming = [];
    let tbaNow = false, tbaLater = false, any = false, lastEnd = null;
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
      if (n != null && n >= start && n < end) {
        if (named) live.push({ band: s.band || s.name, slug: s.bandSlug || '', stage, engaged: !!s.engaged, minsLeft: end - n, left: leftText(end - n), set_start: s.set_start, set_end: s.set_end });
        else tbaNow = true;
      } else if (n == null || start > n) {
        if (named) upcoming.push({ band: s.band || s.name, slug: s.bandSlug || '', stage, engaged: !!s.engaged, start, set_start: s.set_start, set_end: s.set_end });
        else tbaLater = true;
      }
    }
    live.sort((a, b) => (a.stage ? 1 : 0) - (b.stage ? 1 : 0) || String(a.stage || '').localeCompare(String(b.stage || '')));
    upcoming.sort((a, b) => a.start - b.start);
    const nx = upcoming[0] || null;
    const next = nx ? { ...nx, time: T ? T.formatTime(nx.set_start) : nx.set_start, label: 'Next ' + (T ? T.formatTime(nx.set_start) : nx.set_start) + ': ' + nx.band } : null;
    let state = 'none';
    if (live.length) state = 'live';
    else if (tbaNow) state = 'music';
    else if (next || tbaLater) state = 'later';
    else if (any) state = 'done';
    return { state, live, next, tbaNow, tbaLater, laterCount: upcoming.length, hasSets: any, lastEnd };
  }

  function ctClock(date) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date || new Date());
    const h = p.find(x => x.type === 'hour').value.padStart(2, '0');
    const m = p.find(x => x.type === 'minute').value.padStart(2, '0');
    return h + ':' + m;
  }

  return { BLOCKS, NEARBY, placeBar, layout, barStatus, leftText, nightMin, nowNightMin, ctClock };
});
