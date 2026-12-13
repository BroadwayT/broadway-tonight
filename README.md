# Broadway Tonight — MVP
Lower Broadway lineup + one-tap set ratings + Hot Right Now leaderboards. Scoring per `/workspace/broadway-hotscore-mvp-spec.md` (see `scoring.js`).
## Run
    npm install
    npm run seed     # resets data/app.db with sample lineup for tonight (CT) + fake ratings
    npm start        # http://127.0.0.1:3847/  (bound to localhost only)
## Picks
`data/featured.json` drives Featured Bar, Featured Artist, and Hot Right Now. The public site shows those sections as Featured Bar and Featured Artist, with no “Week of” date. The JSON keys stay `barOfTheWeek` and `bandSpotlight` so `/api/picks` stays compatible. Leave `barOfTheWeek.barId` blank, `bandSpotlight.name` blank, and `hotRightNow` without a bar or band, and that block stays hidden. `image` and `photo` are https URLs or paths on this site. `handle`, `instagram`, and `tiktok` are names, with or without @. `weekOf` is still stored as the Monday of a promo week (`YYYY-MM-DD`) and is still returned by `/api/picks` when that Monday is within the last 7 days. The site does not display it. `offers` is a list of `{title, detail}` taken from the bar's own site. `imageCredit` is a short photo credit, such as “Photo from thestageonbroadway.com”. `bands` is a list of band slugs. The card shows only those acts, with each one’s next set at that bar. `barOfTheWeek.engageNote` sits above that list. Leave it blank and the site uses its default sentence. `bandSpotlight.engageNote` defaults to an empty string and is not shown on the Featured Artist card. `video` is optional `{src, poster, sourceUrl}` and only for a clip the band posted of themselves performing. Next Broadway times are filled from the lineup when the featured artist name matches.

Set them in the file, or with the admin key:

    curl -X POST -H "x-admin-key: $ADMIN_KEY" -H 'content-type: application/json' \
      -d '{"barOfTheWeek":{"barId":"whiskeybent","blurb":"...","handle":"whiskeybent","weekOf":"2026-11-02"},"hotRightNow":{"barId":"whiskeybent","band":"House band","line":"..."}}' \
      http://127.0.0.1:3847/api/admin/featured

<!-- sample, not live. Copy into data/featured.json when you want it on the site.
{
  "barOfTheWeek": {
    "barId": "bootbarn",
    "blurb": "Honky-tonk at 412 Broadway, with live country music on three floors.",
    "history": "Two or three plain sentences from the bar's own site.",
    "offers": [{"title": "Live music", "detail": "What their site lists."}],
    "website": "https://thestageonbroadway.com/",
    "sourceUrl": "https://thestageonbroadway.com/about-us/",
    "image": "",
    "imageCredit": "",
    "handle": "",
    "weekOf": "2026-11-02",
    "bands": ["mac-watts", "kristine-kabbes-and-the-skallywags", "conner-sweet-band", "rachael-turner"],
    "engageNote": ""
  },
  "bandSpotlight": {
    "name": "Mac Watts",
    "photo": "",
    "photoCredit": "Photo from the artist's own site",
    "story": "Two or three sentences from public bios.",
    "nextBroadwaySets": [],
    "instagram": "macwattsmusic",
    "tiktok": "",
    "website": "https://macwattsmusic.com/",
    "video": null,
    "engageNote": ""
  },
  "hotRightNow": {
    "barId": "bootbarn",
    "band": "Kristine Kabbes and the Skallywags",
    "line": "On the lineup at The Stage on Broadway."
  }
}
-->

## Analytics
Anonymous page views and sponsor-link clicks live in the same SQLite file as the rest of the app (`DB_PATH`, or `data/app.db` when that is unset). Nothing here uses a cookie or a third-party script. The stats page is off until `ANALYTICS_TOKEN` is set on the host.

- `GET /stats?token=...&from=YYYY-MM-DD&to=YYYY-MM-DD` — private page, last 7 America/Chicago days when the dates are omitted
- `GET /api/stats` — same numbers as JSON. Send the token as `?token=`, the `x-analytics-token` header, or `Authorization: Bearer`

Treat the token like a password. A bookmark of `/stats?token=...` is the private page. The same page shows how many people are on the weekend picks list, and links to `GET /api/subscribers.csv` (active subscribers only, same token).

## Weekend picks
The lineup and bar pages post to `POST /api/subscribe` with `{email, hp_field, source, utm_source, utm_medium, utm_campaign}`. The email is trimmed and lowercased. `hp_field` is a hidden honeypot and must be empty. Five attempts per IP per hour. Rows live in `subscribers` in the same SQLite file (`email` unique, `created_at`, source page and utm tags, `status` `active` or `unsubscribed`, `unsubscribe_token`). No confirmation email is sent. `GET /unsubscribe?token=...` marks that row unsubscribed. A successful signup is also a first-party `subscribe` event, without the email address.

## API
- `GET /api/lineup?date=today` · `POST /api/ratings {barId,bandId,setId,rating,checkIn}`
- `GET /api/picks` · `GET|POST /api/admin/featured` (admin key)
- `GET /api/leaderboards/tonight|week|streak` · `GET /api/bars/:id/score` · `GET /api/featured` · `GET /api/admin/review` (spike queue)
## Files
`server.js` API + anti-gaming · `scoring.js` formulas · `db.js` schema · `scripts/seed.js` sample data (real scraper plugs in here later) · `public/index.html` mobile UI.
