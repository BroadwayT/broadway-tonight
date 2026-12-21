// Live "playing right now" treatment belongs only to the current Broadway night.
// A future (or any non-today) day tab still shows that day's lineup, without ON NOW.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NowView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function isIsoDate(v) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  }

  // Unknown today with no selected day is the default live home view.
  // A selected date with unknown today is live only when today later matches.
  function isLiveNight(selected, today) {
    const day = isIsoDate(selected) ? selected : '';
    const night = isIsoDate(today) ? today : '';
    if (!night) return !day;
    if (!day) return true;
    return day === night;
  }

  function badgeDate(selected, today, nowDate) {
    if (isIsoDate(selected)) return selected;
    if (isIsoDate(nowDate)) return nowDate;
    if (isIsoDate(today)) return today;
    return '';
  }

  function section(selected, today) {
    const live = isLiveNight(selected, today);
    return {
      live,
      heading: live ? 'PLAYING RIGHT NOW' : '',
      showClock: live,
      showList: true,
      showLiveList: live,
      badgeDate: badgeDate(selected, today, '')
    };
  }

  function setIsLive(setDate, today, clockLive) {
    return !!clockLive && isLiveNight(setDate, today);
  }

  return {
    isIsoDate,
    isLiveNight,
    badgeDate,
    section,
    setIsLive
  };
});
