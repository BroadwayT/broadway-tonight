// Personal set picks for My Broadway Night.
// Selections live in localStorage keyed by lineup date. The share card is a
// 1080x1920 PNG drawn on canvas, with a client-side QR for the public site.
(function (root, factory) {
  const TF = typeof require === 'function' ? require('./timefmt') : (root && root.TimeFmt);
  const QR = typeof require === 'function' ? require('./qr-matrix') : (root && root.QRMatrix);
  const api = factory(TF, QR);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NightPlan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TF, QR) {
  'use strict';

  const SITE = 'broadwaytonightnash.com';
  const SITE_URL = 'https://broadwaytonightnash.com';
  const KEY_PREFIX = 'bt_my_night:';
  const CARD_W = 1080;
  const CARD_H = 1920;
  const COPY = {
    title: 'My Broadway Night',
    header: 'MY BROADWAY NIGHT',
    plan: 'Plan',
    picked: 'Picked',
    share: 'Share',
    shareSave: 'Share / Save Card',
    copyText: 'Copy as Text',
    copied: 'Copied',
    clear: 'Clear plan',
    remove: 'Remove',
    close: 'Close',
    empty: 'Pick sets from the lineup to build this card.',
    trigger: function (n) { return 'My Broadway Night (' + n + ') · Share'; }
  };

  function isIsoDate(v) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  }

  function storageKey(date) {
    return KEY_PREFIX + String(date || '');
  }

  function nightMin(raw) {
    if (TF && TF.formatTime) {
      // Reuse the same night axis as the lineup: times before 6 AM sort after 11 PM.
    }
    const s = String(raw == null ? '' : raw).trim().replace(/[\u202f\u00a0]/g, ' ');
    if (!s) return 9999;
    let h, min = 0;
    const ap = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i);
    if (ap) {
      h = +ap[1];
      min = ap[2] ? +ap[2] : 0;
      if (h === 12) h = 0;
      if (ap[3].toLowerCase() === 'p') h += 12;
    } else {
      const plain = s.match(/^(\d{1,2}):(\d{2})/);
      if (!plain) return 9999;
      h = +plain[1];
      min = +plain[2];
    }
    if (!Number.isFinite(h)) return 9999;
    return ((h < 6 ? h + 24 : h) * 60) + (Number.isFinite(min) ? min : 0);
  }

  function parseClock(raw) {
    const s = String(raw == null ? '' : raw).trim().replace(/[\u202f\u00a0]/g, ' ');
    if (!s) return null;
    let h, min = 0;
    const ap = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i);
    if (ap) {
      h = +ap[1];
      min = ap[2] ? +ap[2] : 0;
      if (h < 1 || h > 12 || min > 59) return null;
      if (h === 12) h = 0;
      if (ap[3].toLowerCase() === 'p') h += 12;
      return { h: h, min: min };
    }
    const plain = s.match(/^(\d{1,2}):(\d{2})/);
    if (!plain) return null;
    h = +plain[1];
    min = +plain[2];
    if (h > 23 || min > 59) return null;
    return { h: h, min: min };
  }

  // Always 12-hour with minutes, e.g. "6:00 PM".
  function formatStart(raw) {
    const p = parseClock(raw);
    if (!p) return raw == null ? '' : String(raw).trim();
    let h = p.h % 12;
    if (h === 0) h = 12;
    return h + ':' + String(p.min).padStart(2, '0') + ' ' + (p.h < 12 ? 'AM' : 'PM');
  }

  function formatCardDate(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 18));
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    }).formatToParts(dt);
    const get = t => {
      const p = parts.find(x => x.type === t);
      return p ? p.value : '';
    };
    return (get('weekday') + ' ' + get('month') + ' ' + get('day')).replace(/\./g, '').toUpperCase();
  }

  function pickId(set) {
    if (!set) return '';
    if (set.id) return String(set.id);
    if (set.setId) return String(set.setId);
    return [set.bar_id || set.barId || '', set.set_start || '', set.band || '', set.stage || ''].join('|');
  }

  function plain(text) {
    return String(text || '').replace(/[\u2012\u2013\u2014\u2015]/g, '-');
  }

  function floorOf(set) {
    return plain((set && (set.stage || set.floor)) || '').trim();
  }

  function snapshot(set, date) {
    return {
      id: pickId(set),
      date: date || set.date || '',
      set_start: set.set_start || '',
      set_end: set.set_end || '',
      band: plain(set.band || set.name || ''),
      bar: plain(set.bar || ''),
      bar_id: set.bar_id || set.barId || '',
      stage: floorOf(set)
    };
  }

  function sortSets(list) {
    return (list || []).slice().sort((a, b) => {
      const d = nightMin(a.set_start) - nightMin(b.set_start);
      if (d) return d;
      return String(a.band || '').localeCompare(String(b.band || '')) || String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function readStore(store) {
    if (store) return store;
    try { return rootLocalStorage(); } catch (e) { return null; }
  }

  function rootLocalStorage() {
    if (typeof localStorage !== 'undefined') return localStorage;
    return null;
  }

  function load(date, store) {
    const mem = readStore(store);
    if (!mem || !isIsoDate(date)) return [];
    try {
      const raw = mem.getItem(storageKey(date));
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? sortSets(list.filter(x => x && pickId(x))) : [];
    } catch (e) {
      return [];
    }
  }

  function save(date, list, store) {
    const mem = readStore(store);
    if (!mem || !isIsoDate(date)) return sortSets(list || []);
    const next = sortSets(list || []);
    try { mem.setItem(storageKey(date), JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function has(date, id, store) {
    return load(date, store).some(x => pickId(x) === String(id || ''));
  }

  function toggle(date, set, store) {
    const id = pickId(set);
    if (!id || !isIsoDate(date)) return load(date, store);
    const cur = load(date, store);
    const next = cur.some(x => pickId(x) === id)
      ? cur.filter(x => pickId(x) !== id)
      : cur.concat([snapshot(set, date)]);
    return save(date, next, store);
  }

  function remove(date, id, store) {
    return save(date, load(date, store).filter(x => pickId(x) !== String(id || '')), store);
  }

  function clear(date, store) {
    return save(date, [], store);
  }

  function lineFor(set) {
    const bits = [formatStart(set.set_start), plain(set.band || ''), plain(set.bar || '')];
    const floor = floorOf(set);
    if (floor) bits.push(floor);
    return bits.filter(Boolean).join(', ');
  }

  function copyText(list, date) {
    const rows = sortSets(list);
    const out = [COPY.title];
    const stamp = formatCardDate(date);
    if (stamp) out.push(stamp);
    for (const set of rows) out.push(lineFor(set));
    out.push(SITE);
    return out.join('\n');
  }

  function wrapText(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  function ellipsize(ctx, text, maxW) {
    let s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + '...').width > maxW) s = s.slice(0, -1);
    return s + '...';
  }

  function layoutFor(count) {
    const n = Math.max(0, count | 0);
    if (n <= 1) return { rowH: 420, gap: 28, time: 52, name: 68, meta: 36, pad: 48, radius: 32 };
    if (n === 2) return { rowH: 228, gap: 28, time: 36, name: 46, meta: 28, pad: 32, radius: 26 };
    if (n <= 4) return { rowH: 196, gap: 22, time: 32, name: 40, meta: 26, pad: 30, radius: 22 };
    if (n <= 6) return { rowH: 156, gap: 16, time: 28, name: 34, meta: 24, pad: 24, radius: 20 };
    if (n <= 8) return { rowH: 140, gap: 12, time: 24, name: 28, meta: 22, pad: 22, radius: 16 };
    return { rowH: 108, gap: 8, time: 22, name: 24, meta: 20, pad: 16, radius: 14 };
  }

  function qrMatrix(url) {
    if (!QR || !QR.create) return null;
    return QR.create(url || SITE_URL, { errorCorrectionLevel: 'M' });
  }

  function drawQr(ctx, matrix, x, y, size) {
    if (!matrix) return;
    const quiet = 4;
    const dim = matrix.size + quiet * 2;
    const cell = size / dim;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#07060a';
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (!matrix.get(col, row)) continue;
        ctx.fillRect(x + (col + quiet) * cell, y + (row + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  function drawCard(canvas, opts) {
    opts = opts || {};
    const sets = sortSets(opts.sets || []);
    const date = opts.date || '';
    const W = CARD_W;
    const H = CARD_H;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#16110a');
    bg.addColorStop(0.38, '#0c0b10');
    bg.addColorStop(1, '#07060a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.82, 80, 20, W * 0.82, 80, 620);
    glow.addColorStop(0, 'rgba(228,197,106,.34)');
    glow.addColorStop(1, 'rgba(228,197,106,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(228,197,106,.88)';
    ctx.lineWidth = 6;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = 'rgba(228,197,106,.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 52, W - 104, H - 104);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4c56a';
    ctx.font = '700 28px "DM Sans", sans-serif';
    ctx.fillText('BROADWAY TONIGHT', 88, 128);

    ctx.fillStyle = '#f6f1e8';
    ctx.font = '118px "Bebas Neue", Impact, sans-serif';
    ctx.fillText(COPY.header, 84, 248);

    ctx.fillStyle = '#f0d27a';
    ctx.font = '700 40px "DM Sans", sans-serif';
    ctx.fillText(formatCardDate(date) || 'TONIGHT', 88, 312);

    ctx.fillStyle = 'rgba(228,197,106,.55)';
    ctx.fillRect(88, 340, 220, 4);

    const footerTop = 1548;
    const bodyTop = 372;
    const bodyBottom = footerTop - 28;
    const avail = bodyBottom - bodyTop;
    const lay = layoutFor(sets.length);
    let rowH = lay.rowH;
    let gap = lay.gap;
    if (sets.length) {
      const used = sets.length * rowH + Math.max(0, sets.length - 1) * gap;
      if (used > avail) {
        rowH = Math.max(72, Math.floor((avail - Math.max(0, sets.length - 1) * 6) / sets.length));
        gap = 6;
      }
    }
    const blockH = sets.length ? sets.length * rowH + Math.max(0, sets.length - 1) * gap : 0;
    let y = bodyTop;
    if (sets.length === 1 && blockH < avail) y = bodyTop + Math.round((avail - blockH) / 2);
    else if (sets.length && blockH < avail) y = bodyTop + Math.round((avail - blockH) / 2);

    if (!sets.length) {
      ctx.fillStyle = '#cfc6b8';
      ctx.font = '400 34px "DM Sans", sans-serif';
      ctx.fillText(COPY.empty, 88, bodyTop + 80);
    }

    sets.forEach((set, i) => {
      const top = y;
      const h = rowH;
      ctx.fillStyle = 'rgba(255,255,255,.045)';
      ctx.strokeStyle = 'rgba(228,197,106,.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(80, top, W - 160, h, lay.radius);
      else ctx.rect(80, top, W - 160, h);
      ctx.fill();
      ctx.stroke();

      const floor = floorOf(set);
      const meta = [plain(set.bar || ''), floor].filter(Boolean).join('  ·  ');
      if (sets.length === 1) {
        ctx.fillStyle = '#f0d27a';
        ctx.font = '700 ' + lay.time + 'px "DM Sans", sans-serif';
        ctx.fillText(formatStart(set.set_start), 120, top + 108);
        ctx.fillStyle = '#f6f1e8';
        ctx.font = '700 ' + lay.name + 'px "DM Sans", sans-serif';
        const lines = wrapText(ctx, plain(set.band || ''), W - 240).slice(0, 3);
        lines.forEach((line, k) => ctx.fillText(ellipsize(ctx, line, W - 240), 120, top + 196 + k * 78));
        ctx.fillStyle = 'rgba(228,197,106,.55)';
        ctx.fillRect(120, top + 196 + lines.length * 78 + 8, 180, 4);
        ctx.fillStyle = '#cfc6b8';
        ctx.font = '500 ' + lay.meta + 'px "DM Sans", sans-serif';
        ctx.fillText(ellipsize(ctx, meta, W - 240), 120, top + 196 + lines.length * 78 + 60);
      } else {
        ctx.fillStyle = '#e4c56a';
        ctx.beginPath();
        ctx.arc(132, top + h / 2, Math.min(28, h / 2 - 16), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1408';
        ctx.font = Math.round(Math.min(36, h * 0.34)) + 'px "Bebas Neue", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), 132, top + h / 2 + 10);
        ctx.textAlign = 'left';

        const textX = 180;
        const textW = W - 280;
        const lineGap = sets.length <= 4 ? 10 : 8;
        const textBlock = lay.time + lineGap + lay.name + lineGap + lay.meta;
        const textTop = top + Math.max(lay.pad, Math.round((h - textBlock) / 2));
        const timeY = textTop + lay.time;
        const nameY = timeY + lineGap + lay.name;
        const metaY = Math.min(nameY + lineGap + lay.meta, top + h - lay.pad);
        ctx.fillStyle = '#f0d27a';
        ctx.font = '700 ' + lay.time + 'px "DM Sans", sans-serif';
        ctx.fillText(formatStart(set.set_start), textX, timeY);

        ctx.fillStyle = '#f6f1e8';
        ctx.font = '700 ' + lay.name + 'px "DM Sans", sans-serif';
        const nameLines = wrapText(ctx, plain(set.band || ''), textW);
        const name = ellipsize(ctx, nameLines[0], textW);
        ctx.fillText(name, textX, nameY);

        ctx.fillStyle = '#cfc6b8';
        ctx.font = '500 ' + lay.meta + 'px "DM Sans", sans-serif';
        ctx.fillText(ellipsize(ctx, meta, textW), textX, metaY);
      }
      y += h + gap;
    });

    const qrSize = 248;
    const qrX = W - 88 - qrSize;
    const qrY = 1608;
    ctx.fillStyle = '#ffffff';
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(qrX - 16, qrY - 16, qrSize + 32, qrSize + 32, 18);
      ctx.fill();
    } else {
      ctx.fillRect(qrX - 16, qrY - 16, qrSize + 32, qrSize + 32);
    }
    drawQr(ctx, qrMatrix(SITE_URL), qrX, qrY, qrSize);

    ctx.fillStyle = '#cfc6b8';
    ctx.font = '500 26px "DM Sans", sans-serif';
    ctx.fillText('Scan for the full lineup', 88, 1688);
    ctx.fillStyle = '#e4c56a';
    let siteSize = 56;
    ctx.font = siteSize + 'px "Bebas Neue", Impact, sans-serif';
    const siteMax = qrX - 28 - 84;
    while (siteSize > 36 && ctx.measureText(SITE).width > siteMax) {
      siteSize -= 2;
      ctx.font = siteSize + 'px "Bebas Neue", Impact, sans-serif';
    }
    ctx.fillText(SITE, 84, 1772);
    ctx.fillStyle = '#cfc6b8';
    ctx.font = '500 24px "DM Sans", sans-serif';
    ctx.fillText('Lower Broadway, Nashville', 88, 1824);

    return canvas;
  }

  return {
    SITE,
    SITE_URL,
    KEY_PREFIX,
    CARD_W,
    CARD_H,
    COPY,
    storageKey,
    isIsoDate,
    nightMin,
    formatStart,
    formatCardDate,
    pickId,
    floorOf,
    plain,
    snapshot,
    sortSets,
    load,
    save,
    has,
    toggle,
    remove,
    clear,
    lineFor,
    copyText,
    layoutFor,
    qrMatrix,
    drawCard
  };
});
