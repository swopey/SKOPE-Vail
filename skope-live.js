/* SKOPE live lift status.
   Reads the public Vail lift feed and turns it into something the planner
   understands: which pods are shut, what the lines are, and real hours.

   Never throws. If the feed is unreachable the caller gets null and the app
   carries on with the static model, exactly as it does today. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SkopeLive = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FEED = 'https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/vail/lifts/index.json';

  function mins(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return null;
    var m = hhmm.match(/^(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }

  /* the snapshot's own local clock, so we never trust the viewer's device */
  function localMins(f) {
    var m = String(f.localTime || '').match(/\s(\d{2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }

  function norm(s) { return String(s || '').trim().toLowerCase(); }

  function read(feed, map) {
    var pod = (map && map.pod) || {};
    var byName = {};
    (feed.lifts || []).forEach(function (f) { byName[f.name] = f; });

    var out = { byPod: {}, closedNow: [], closedToday: [], waits: {}, hours: {},
                asOf: null, resort: feed.resortName || 'Vail', count: 0, stale: false };

    Object.keys(pod).forEach(function (p) {
      var f = byName[pod[p]];
      if (!f) return;
      var st = norm(f.status);
      var open = mins(f.openTime), close = mins(f.closeTime), now = localMins(f);
      var rec = {
        pod: p,
        name: f.name,
        status: f.status,
        running: st === 'open',
        scheduled: st === 'scheduled',
        wait: (typeof f.waitMinutes === 'number') ? f.waitMinutes : null,
        openTime: f.openTime || null,
        closeTime: f.closeTime || null,
        mountain: f.mountain || null,
        /* SCHEDULED IS THE METRE STICK - his call, 2026-12-16.
           A lift counts as part of today only if the feed positively says so:
           "Open" (turning now) or "Scheduled" (runs today, not this minute).
           ANYTHING else is shut, including a status we have never seen.
           Read the other way round - shut only when it says "Closed" - a new
           or blank status would fall through as available, which is the same
           shape of mistake that put him in Blue Sky in the first place.
           This used to be believed only while the lift should have been
           turning, so that a reading taken after the lifts stopped could not
           be mistaken for one that never ran. The cost was worse than the
           cure: from the moment a lift's closing time passed it came back as
           available, and a day planned at half four put him in Blue Sky with
           nothing moving.
           The feed answers this itself. A lift that RAN today and has since
           finished reads "Scheduled", not "Closed" - Game Creek, Born Free
           and Sourdough all did, having stopped at three. "Closed" is the
           feed saying the lift is not running today at all, and the hour it
           was read makes no difference to that. */
        shutForDay: !(st === 'open' || st === 'scheduled')
      };
      out.byPod[p] = rec;
      out.count++;
      if (!rec.running) out.closedNow.push(p);
      if (rec.shutForDay) out.closedToday.push(p);
      if (rec.wait !== null) out.waits[p] = rec.wait;
      if (open !== null && close !== null) {
        out.hours[p] = { open: f.openTime, close: f.closeTime, openMin: open, closeMin: close };
      }
      if (!out.asOf && f.timestamp) { out.asOf = f.timestamp; out.asOfMin = now; }
    });

    if (out.asOf) {
      var age = (Date.now() - Date.parse(out.asOf)) / 60000;
      out.ageMinutes = Math.round(age);
      out.stale = age > 45;          /* the feed refreshes every 5 min while lifts run */
    }
    return out;
  }

  function load(opts) {
    opts = opts || {};
    var feedUrl = opts.feed || FEED;
    var mapUrl = opts.map || 'skope-lifts-map.json';
    var bust = '?t=' + Math.floor(Date.now() / 60000);   /* one cache key per minute */
    return Promise.all([
      fetch(feedUrl + bust).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }),
      opts.mapData ? Promise.resolve(opts.mapData)
                   : fetch(mapUrl + bust).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    ]).then(function (a) {
      return read(a[0], a[1]);
    }).catch(function () {
      return null;      /* caller falls back to the static model */
    });
  }

  return { load: load, read: read, FEED: FEED };
}));
