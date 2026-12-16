// Day, time, and bar filter for the public lineup.
// Times are America/Chicago. A set matches when its span overlaps the window.
// Ends after midnight (set_end 02:00) stay on that lineup date and run up to close.
(function (root, factory) {
  const TF = typeof require === 'function' ? require('./timefmt') : (root && root.TimeFmt);
  const api = factory(TF);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LineupFilter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TF) {
  'use strict';

  // 6:00 AM ends the Broadway night. On this axis that is 30:00, after 2:00 AM.
  const CLOSE = 30 * 60;
  const DAY_CAP = 180;

  const PRESETS = [
    { key: 'all', label: 'All day', from: '', to: '', hint: 'All day CT' },
    { key: 'afternoon', label: 'Afternoon', from: '12:00', to: '16:00', hint: '12 to 4 PM CT' },
    { key: 'evening', label: 'Evening', from: '16:00', to: '20:00', hint: '4 to 8 PM CT' },
    { key: 'night', label: 'Night', from: '20:00', to: '', hint: '8 PM to close CT' }
  ];

  const COPY = {
    day: 'Day',
    time: 'Time',
    ct: 'CT',
    from: 'From',
    toClose: 'to close',
    anyStart: 'Any start',
    bars: 'Bars',
    anyBar: 'Any bar',
    clear: 'Clear filters',
    empty: 'No sets in this window.',
    loading: 'Loading this day.'
  };

  // Hourly "from" choices, 10 AM through 11 PM. Each one runs to close.
  const FROM_TIMES = [];
  for (let h = 10; h <= 23; h++) FROM_TIMES.push(String(h).padStart(2, '0') + ':00');

  function isIsoDate(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    const [y, m, d] = String(v).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function addDays(iso, n) {
    if (!isIsoDate(iso)) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }

  function daysFrom(today, through) {
    if (!isIsoDate(today)) return [];
    const end = isIsoDate(through) && through >= today ? through : today;
    const out = [];
    let d = today;
    for (let i = 0; i < DAY_CAP && d && d <= end; i++) {
      out.push(d);
      d = addDays(d, 1);
    }
    return out;
  }

  function clampDate(date, today, through) {
    const days = daysFrom(today, through);
    if (date && days.indexOf(date) !== -1) return date;
    return days[0] || (isIsoDate(today) ? today : '');
  }

  // Minutes on the Broadway-night axis. 02:00 is 26:00, later than 10 PM.
  function axisMin(raw) {
    if (raw == null) return null;
    const s = String(raw).trim().replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ');
    if (!s) return null;
    let h;
    let min = 0;
    const ap = s.match(/^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i);
    if (ap) {
      h = +ap[1];
      min = ap[2] ? +ap[2] : 0;
      if (h < 1 || h > 12 || min > 59) return null;
      if (h === 12) h = 0;
      if (ap[4].toLowerCase() === 'p') h += 12;
    } else {
      const plain = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
      if (!plain) return null;
      h = +plain[1];
      min = +plain[2];
      if (min > 59) return null;
      if (h === 24 && min === 0) h = 0;
      if (h > 23) return null;
    }
    if (h < 6) h += 24;
    return h * 60 + min;
  }

  function normHM(raw) {
    const n = axisMin(raw);
    if (n == null) return '';
    let h = Math.floor(n / 60);
    const min = n % 60;
    if (h >= 24) h -= 24;
    return String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
  }

  // [start, end) on the night axis. A missing end, or an end at/before the start
  // once midnight is accounted for, runs through close (6 AM).
  function spanOf(set) {
    const start = axisMin(set && set.set_start);
    if (start == null) return null;
    let end = axisMin(set && set.set_end);
    if (end == null || end <= start) end = end == null ? CLOSE : end + 24 * 60;
    if (end > CLOSE) end = CLOSE;
    return [start, end];
  }

  function windowOf(from, to) {
    const start = from ? axisMin(from) : null;
    const end = to ? axisMin(to) : null;
    if (start == null && end == null) return null;
    const a = start == null ? 6 * 60 : start;
    let b = end == null ? CLOSE : end;
    if (b <= a) b += 24 * 60;
    if (b > CLOSE) b = CLOSE;
    return [a, b];
  }

  function overlaps(set, win) {
    if (!win) return true;
    const span = spanOf(set);
    if (!span) return false;
    return span[0] < win[1] && span[1] > win[0];
  }

  function presetKey(state) {
    const from = (state && state.from) || '';
    const to = (state && state.to) || '';
    if (!from && !to) return 'all';
    for (let i = 0; i < PRESETS.length; i++) {
      const p = PRESETS[i];
      if (p.key !== 'all' && p.from === from && p.to === to) return p.key;
    }
    return '';
  }

  function presetByKey(key) {
    for (let i = 0; i < PRESETS.length; i++) if (PRESETS[i].key === key) return PRESETS[i];
    return PRESETS[0];
  }

  function clockLabel(hm) {
    if (!hm) return '';
    if (TF && TF.formatTime) return TF.formatTime(hm);
    return hm;
  }

  function hint(state) {
    const key = presetKey(state || {});
    if (key) return presetByKey(key).hint;
    const from = state.from || '';
    const to = state.to || '';
    if (from && to) return clockLabel(from) + ' to ' + clockLabel(to) + ' CT';
    if (from) return 'From ' + clockLabel(from) + ' to close CT';
    if (to) return 'Until ' + clockLabel(to) + ' CT';
    return PRESETS[0].hint;
  }

  function barId(raw) {
    const id = String(raw || '').trim().toLowerCase();
    return /^[a-z0-9]+$/.test(id) ? id : '';
  }

  function parseBars(raw) {
    const out = [];
    const seen = new Set();
    String(raw || '').split(',').forEach(part => {
      const id = barId(part);
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push(id);
    });
    return out;
  }

  // Keep catalog order so a shared link does not change when boxes are tapped
  // in a different order. Ids missing from the catalog are dropped once a
  // catalog is provided, and kept in URL order when it is not.
  function orderBars(ids, catalog) {
    const want = parseBars((ids || []).join(','));
    if (!catalog || !catalog.length) return want;
    const known = new Set();
    const out = [];
    for (let i = 0; i < catalog.length; i++) {
      const id = barId(catalog[i] && catalog[i].id != null ? catalog[i].id : catalog[i]);
      if (!id || !want.includes(id) || known.has(id)) continue;
      known.add(id);
      out.push(id);
    }
    return out;
  }

  function parseQuery(search) {
    const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    const date = isIsoDate(q.get('date')) ? q.get('date') : '';
    const from = normHM(q.get('from'));
    let to = normHM(q.get('to'));
    if (from && to && axisMin(to) <= axisMin(from)) to = '';
    return { date, from, to, bars: parseBars(q.get('bars')) };
  }

  function sameFilter(a, b, today) {
  const norm = s => ({
    date: (s && s.date) || today || '',
    from: (s && s.from) || '',
    to: (s && s.to) || '',
    bars: ((s && s.bars) || []).join(',')
  });
  const x = norm(a), y = norm(b);
  return x.date === y.date && x.from === y.from && x.to === y.to && x.bars === y.bars;
}

function isDefault(state, today) {
    const date = (state && state.date) || '';
    const from = (state && state.from) || '';
    const to = (state && state.to) || '';
    const bars = (state && state.bars) || [];
    return (!date || date === today) && !from && !to && !bars.length;
  }

  // `?date=2026-12-19&from=16:00&bars=tootsies,bootbarn`
  // Commas stay literal. The default today / all day / any bar view adds nothing.
  function toQuery(state, today) {
    state = state || {};
    if (isDefault(state, today)) return '';
    const parts = [];
    if (state.date && isIsoDate(state.date)) parts.push('date=' + state.date);
    if (state.from) parts.push('from=' + state.from);
    if (state.to) parts.push('to=' + state.to);
    if (state.bars && state.bars.length) parts.push('bars=' + state.bars.join(','));
    return parts.length ? '?' + parts.join('&') : '';
  }

  // Group by start time on the Broadway night. 2:00 AM is night, not morning.
  function startBlock(setOrTime) {
    const raw = setOrTime && typeof setOrTime === 'object' ? setOrTime.set_start : setOrTime;
    const m = axisMin(raw);
    if (m == null) return '';
    if (m >= 6 * 60 && m < 12 * 60) return 'morning';
    if (m >= 12 * 60 && m < 16 * 60) return 'afternoon';
    if (m >= 16 * 60 && m < 20 * 60) return 'evening';
    return 'night';
  }

  function matchingSets(sets, state) {
    const win = windowOf(state && state.from, state && state.to);
    const bars = new Set(parseBars(((state && state.bars) || []).join(',')));
    return (sets || []).filter(s => {
      if (bars.size && !bars.has(barId(s && s.bar_id))) return false;
      return overlaps(s, win);
    });
  }

  return {
    CLOSE,
    PRESETS,
    COPY,
    FROM_TIMES,
    isIsoDate,
    addDays,
    daysFrom,
    clampDate,
    axisMin,
    normHM,
    spanOf,
    windowOf,
    overlaps,
    startBlock,
    presetKey,
    presetByKey,
    hint,
    parseBars,
    orderBars,
    parseQuery,
    sameFilter,
    isDefault,
    toQuery,
    matchingSets
  };
});
