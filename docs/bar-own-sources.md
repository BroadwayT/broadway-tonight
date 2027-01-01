## Morning lineup check, Friday November 20, 2026 (added pages)

- Ole Red Nashville, per-day lineup for any date: the site's own calendar widget posts `action=olered_get_calendar` with `args[date]=MM/DD/YYYY` to `https://olered.com/nashville/wp-admin/admin-ajax.php` (the same call the "View Next Day" button makes). The response mixes all Ole Red locations; Nashville rows are the ones with no location label. Special closures are on `https://olered.com/nashville/wp-json/tribe/events/v1/events`. A Nov 26 listing there reads CLOSED while the calendar widget shows a THANKSGIVING 11:00 AM-10:00 PM listing, so Nov 26 was not changed.
- Category 10 Nashville, per-day lineup for any date: `action=cat_10_get_calendar` with `args[date]=MM/DD/YYYY` to `https://www.category10.com/nashville/wp-admin/admin-ajax.php` (the same call the calendar's Previous/Next buttons make). Nov 26 reads "Closed for Thanksgiving 11:00 AM - 12:00 AM".
- Bootleggers Inn: https://www.bootleggersnashville.com/event-list lists named sets per day (Rocky Bottom and Cullen Greer Nov 20, Zach Neal Nov 22 were missing from the site before this check).
- Layla's Honky Tonk: https://www.laylasnashville.com/livemusic says "see our LIVE MUSIC SCHEDULE below" but the schedule widget is empty without JavaScript. Nothing readable there for Nov 20-26.
- Margaritaville Nashville: https://www.margaritavillenashville.com/calendar still says "Check back soon! There are no events at this time." (Nov 20).
- Lucky Bastard Saloon: https://luckybastardsaloon.com/ returns a Cloudflare challenge (403) to non-browser fetches.

## Morning lineup check, Saturday November 21, 2026 (added pages)

- The Stage on Broadway: https://thestageonbroadway.com/calendar embeds a BeatGig (dusk.fm) calendar. Its public venue page https://dusk.fm/venues/thestageonbroadway carries the full list as JSON-LD (`bookingsJsonLdString` in `__NEXT_DATA__`): named sets with start and end for all three floors, with no floor label, and the "Z" times are really Central. Instagram: @stageonbroadway (rooftop schedule slide, undated, posted the morning of Nov 21).
- Friends in Low Places: @friendsbarnash story slides "TODAY AT FLIP" (main stage) and "ON THE ROOFTOP" (Oasis) list that day's sets. Oasis DJs (BMAC, DJ Tanner, Rod Youree) are not listed on the site.
- Ole Red: @olered (no schedule in stories Nov 21). Per-day Nashville rows via the olered_get_calendar call (rows labeled "Ole Red Nashville" only).
- Category 10: @officialcategory10 (no Nashville schedule in stories Nov 21). Per-day rows via cat_10_get_calendar.
- Bootleggers Inn: @bootleggersinn (holiday party promo only). The event-list page lists named sets for Nov 21-23.
- Kane Brown's On Broadway: @kanebrownsonbroadway. Tootsie's: @tootsiesvip. Neither posted sets in stories Nov 21.
- Acme: https://www.acmefeedandseed.com/calendar?format=json returns the full event list (Squarespace). Its Nov 21 8 PM slot, previously Wild Bill & The Bruisers, now reads TBA.
- Luke's 32 Bridge: https://lukes32bridge.com/live-music/ returned a bot-check page to the box on Nov 21.

## Morning lineup check, Monday December 7, 2026 (added pages)

- Whiskey River Saloon: Instagram @whiskeyriversaloonnashville posts a dated "LIVE MUSIC" story with that day's named sets (Dec 7: Aaron Holt 12-4 PM, Zack Whitley 4-8 PM, Trent Ingram 8 PM-12 AM).

## TBA check, Monday December 7, 2026 (added pages)

- TC Restaurant Group bars post a weekly lineup as plain HTML with dated rows (Monday 11/30/2026 style, name, stage, time): https://jasonaldeansbar.com/nashville/music/, https://mwthisbar.com/music/ (This Bar), https://postysbar.com/music/, https://bellbottomsupbar.com/music/ (Bell Bottoms Up), https://casarosanashville.com/music/. Luke's 32 Bridge uses https://lukes32bridge.com/live-music/. At 9:50 AM PT on Dec 7 all of them still showed the week of Nov 30 to Dec 6, so Dec 7 was not posted yet; recheck later in the day.
- Doc Holliday's Saloon: https://www.dochollidaysnashville.com/livemusic is a Wix events calendar. Dec 7 read "No events".
- Teddy's Tavern: https://teddystaverntn.com/calendar still shows the Aug 3 to 9, 2026 schedule (stale).
- Bandsintown venue pages return a bot check (403) to curl.

## Morning lineup check, Friday January 1, 2027 (added pages)

- Adcock's Honky Tonk: https://adcocksnash.com/live-music/ embeds JamJuice org `69b83d55276da721a6495024`. The page script labels First Floor as Main floor. Hours on https://adcocksnash.com/visit/: 10 AM to 2 AM every day through Sunday, January 3. Instagram @adcocksnash is linked from the bar site; the profile itself returned a login wall from this check.
