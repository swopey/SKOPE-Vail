/* SKOPE live trail status.
   The lift feed says which lifts are turning. This says which RUNS are open,
   and which were groomed overnight. Same contract as skope-live.js: it never
   throws, and a failure returns null so the planner carries on unchanged.

   Only a run the feed positively reports as closed is ever closed. A name we
   cannot match is left alone, because guessing a closure is worse than missing
   one: it deletes real terrain from his day. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SkopeTrails = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FEED = 'https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/vail/terrain/latest.json';

  function norm(s) {
    s = String(s || '').toLowerCase().replace(/’/g, "'").replace(/&/g, ' and ');
    /* the feed writes Cady's Café with the accent and he writes Cafe */
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    s = s.replace(/\bn\.\s*/g, 'north ').replace(/\bs\.\s*/g, 'south ')
         .replace(/\be\.\s*/g, 'east ').replace(/\bw\.\s*/g, 'west ');
    s = s.replace(/\b(the|of|and)\b/g, ' ');
    return s.replace(/[^a-z0-9]/g, '');
  }
  /* his "(top)" and the feed's " - East" are the same run split up */
  function base(s) {
    s = String(s || '');
    s = s.replace(/\s*\((top|bottom|mid|middle|upper|lower|east|west|north|south)[^)]*\)\s*$/i, '');
    s = s.replace(/\s*-\s*(east|west|upper|lower|middle|north|south|top|bottom)\s*$/i, '');
    /* the feed tags race venues onto the end of an ordinary run name */
    s = s.replace(/\s*-\s*(race trail|race course|racing)\s*$/i, '');
    return s;
  }
  /* A LIFT CORRIDOR IS NOT A TRAIL. "Chair 11 Line" is the run under lift 11
     and it is skiable whenever that lift turns, so it is answered by the lift
     feed, not this one. Matching on the bare word "Line" was wrong: Fall Line
     and Old 9 Line are real runs. Only a numbered chair or carpet counts. */
  function liftLineNum(n) {
    var m = String(n || '').match(/^(?:chair|carpet)\s*(\d+[a-z]?)\s*line\b/i);
    return m ? m[1] : null;
  }
  function isLiftLine(n) { return liftLineNum(n) !== null; }

  /* NAMES THAT ARE THE SAME RUN SPELLED DIFFERENTLY. Only pairs that are
     unmistakably the same line: feed typos, accents, and his own longer
     form of a name the feed abbreviates. Anything I was not sure of is
     deliberately absent, because a wrong alias deletes open terrain. */
  var ALIAS = {
    "cjsglade": "cjsglades",
    "genghiskhan": "genghiskahn",
    "millcreekroad": "milcreekroad",
    "innermongoliabowl": "innermongolia",
    "outermongoliabowl": "outermongolia",
    "grandjunctioncatwalk": "grandjunctioncw",
    "blackforestracing": "blackforest",
    "sunupbowlheadwallridge": "headwallridge",
    "sunupbowlhighnoonridge": "highnoonridge",
    "touristtrap": "rivaridgetouristtrap",
    "shangrilaglade": "shangrila",
    "poppyfields": "poppyfieldswest",
    /* 2026-12-16. Every one of these was checked against the feed's own
       list before it was written down. The feed spells Lion's Way as one
       word and splits it the way his data does, so those two are exact.
       The rest are a named piece of a run the feed carries whole: the
       glade off O.S., the gully off Cheetah, the park on Avanti, the two
       ends of Silk Road. If the parent is shut, the piece is shut. */
    "upperlionsway": "lionswayupper",
    "lowerlionsway": "lionswaylower",
    "rudersrun": "ruders",
    "osouthglade": "osouth",   /* the matcher turns "S." into "south", so O.S. is osouth */
    "cadyscafecutover": "cadyscafe",
    "cheetahgully": "cheetah",
    "silkroadsiberiabowl": "silkroad",
    "silkroadmongoliabowl": "silkroad",
    "avantipark": "avanti",
    /* His call, 2026-12-16: "GS Alley could have used to have been called
       Slalom Alley, and now it's called GS Alley." Same run, the feed is
       still on the old name. The T-Bar condition below stays on top of
       this, because the feed cannot know the lift is standing. */
    "gsalley": "slalomalley"
  };

  /* WHAT THE MOUNTAIN DOES NOT PUBLISH, HE KNOWS. His rules, 2026-12-16.
     Vail's feed carries no line for these, so nothing could say whether they
     were open and they were quietly assumed to be. These are his answers,
     in his words, and they are conditions rather than fixed states, so they
     track the day instead of going stale:

       Top of 10 Access Road   open if Tin Pants is open. He considered
                               Flap Jack too and ruled it out himself:
                               "sometimes they won't count it from the top."
       Jake's Ride             open if the Golden Peak Terrain Park is open.
       China to Blue Sky       "only open whenever chair 36 and chair 37 are
         Bridge                running. That is the only way that will be
                               open." Tea Cup and Skyline, both, not either.
       GS Alley                "if the Golden Peak T-Bar is open, GS Alley,
       Fall Line               Fall Line and Golden Peak Race are open. Those
       Golden Peak Race        are the only way those three would be open."
                               He suspects GS Alley is what Vail now calls
                               Slalom Alley, but would not call it certain,
                               so it is a condition and not an alias.

     Where the feed DOES carry the run, both have to agree: his condition can
     shut something the feed calls open, because the feed does not know the
     lift is standing. It is never used to open something the feed has shut. */
  var DEPENDS = {
    "Top of 10 Access Road":    { run: "Tin Pants" },
    "Jake's Ride":              { run: "Golden Peak Terrain Park" },
    "China to Blue Sky Bridge": { lifts: ["p36", "p37"] },
    "GS Alley":                 { lifts: ["p16"] },
    "Fall Line":                { lifts: ["p16"] },
    "Golden Peak Race":         { lifts: ["p16"] }
  };

  /* Returns the runs his rules say are shut, given which lifts are turning.
     liftRunning(pid) answers true/false; leave it out and only the
     run-to-run rules are applied. */
  function closedByRule(out, liftRunning) {
    var shut = [];
    Object.keys(DEPENDS).forEach(function (name) {
      var d = DEPENDS[name], ok = null;
      if (d.run) {
        var parent = out.byRun[d.run];
        if (parent) ok = !!parent.open;
      }
      if (d.lifts && typeof liftRunning === 'function') {
        var all = d.lifts.every(function (p) { return liftRunning(p); });
        ok = (ok === null) ? all : (ok && all);
      }
      if (ok === false) shut.push(name);
    });
    return shut;
  }

  function sameLocalDay(iso) {
    if (!iso) return false;
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return false;
    /* the file carries Vail's own local date, so compare against Vail, not
       against wherever he happens to be holding the phone */
    var now = new Date();
    var vail = new Date(now.toLocaleString('en-US', { timeZone: 'America/Denver' }));
    var y = vail.getFullYear(),
        mo = String(vail.getMonth() + 1).padStart(2, '0'),
        d = String(vail.getDate()).padStart(2, '0');
    return m[1] === String(y) && m[2] === mo && m[3] === d;
  }

  function read(feed, runNames) {
    var out = { byRun: {}, closedRuns: [], groomed: [], open: [], matched: 0,
                unmatched: [], asOf: null, stale: true, trailCount: 0 };
    if (!feed || !feed.GroomingAreas) return out;

    var idx = {};
    (feed.GroomingAreas || []).forEach(function (a) {
      (a.Trails || []).forEach(function (t) {
        out.trailCount++;
        [norm(t.Name), norm(base(t.Name))].forEach(function (k) {
          if (!k) return;
          (idx[k] = idx[k] || []).push(t);
        });
      });
    });

    out.asOf = feed.sourceLastUpdated || feed.Date || feed.scrapedAt || null;
    /* a terrain file is written once a day. Yesterday's tells you nothing about
       today, so nothing is closed off a stale one. */
    out.stale = !sameLocalDay(feed.Date || feed.sourceLastUpdated || feed.scrapedAt);

    (runNames || []).forEach(function (r) {
      if (isLiftLine(r)) return;
      var hits = idx[norm(r)] || idx[ALIAS[norm(r)]] || idx[norm(base(r))];
      if (!hits || !hits.length) { out.unmatched.push(r); return; }
      out.matched++;
      var anyOpen = hits.some(function (t) { return !!t.IsOpen; });
      var anyGroomed = hits.some(function (t) { return !!t.IsGroomed; });
      out.byRun[r] = { open: anyOpen, groomed: anyGroomed,
                       difficulty: hits[0].Difficulty || null };
      if (anyOpen) out.open.push(r); else if (!out.stale) out.closedRuns.push(r);
      if (anyGroomed) out.groomed.push(r);
    });
    return out;
  }

  function load(runNames, opts) {
    opts = opts || {};
    var url = (opts.feed || FEED) + '?t=' + Math.floor(Date.now() / 300000);
    return fetch(url)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (j) { return read(j, runNames); })
      .catch(function () { return null; });
  }

  return { load: load, read: read, FEED: FEED, liftLineNum: liftLineNum,
           closedByRule: closedByRule, DEPENDS: DEPENDS };
}));
