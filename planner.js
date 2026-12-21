/* SKOPE planner P18 - goodMi reward; P17 - one run with a different opener is one lap; blacks win over blues when both asked; P16 - a day of named colours leans away from greens and cat tracks; P15 styles are vocabulary, not a menu */
/*
  SKOPE PLANNER — the day builder, in the browser.

  A faithful port of the Python in /home/claude/planner. Same rules, same ids,
  same numbers, so a day built here and a day built there agree. That is the
  point of it: OPEN-04 in his rule book is one planner running the app and the
  mocks, instead of a planner that only exists inside a chat session and dies
  with it.

  WHAT IS DELIBERATELY NOT HERE: canonicalisation. GRAPH-01, the fold that puts
  Mid-Vail, the top of #6 and five lift clusters onto single names, stays in
  Python and ships baked into the data as atomic legs. It is the piece that has
  broken most often and most quietly, and two copies of it would be two things
  to keep in step.

  No model, no key, no network. Rules and arithmetic.
*/
(function (root) {
  'use strict';

  var D = null;                       // the baked bundle
  var BAND = {easiest: 1, more: 2, most: 3, extreme: 4, park: 2,
              road_green: 1, road_blue: 2, road_black: 3};
  var ROAD = {road_green: 1, road_blue: 1, road_black: 1};
  var GONDOLA = {p1: 1, p19: 1};

  function load(data) { D = data; return API; }

  // ------------------------------------------------------------- the clock
  function mins(s) { var p = String(s).split(':'); return +p[0] * 60 + +p[1]; }

  function hhmm(m, caps) {
    m = Math.round(m);
    var h = Math.floor(m / 60), mi = m % 60;
    var ap = h < 12 ? 'am' : 'pm';
    h = (h % 12) || 12;
    var s = h + ':' + (mi < 10 ? '0' : '') + mi + ap;
    return caps ? s.toUpperCase() : s;          // 8:30am in a sentence, 8:30AM in caps
  }

  function daypart(t) {
    var cuts = [570, 690, 780, 870];
    for (var i = 0; i < cuts.length; i++) if (t < cuts[i]) return i;
    return 4;
  }

  // ------------------------------------------------------- names and aliases
  function keysFor(run) {
    var disp = D.alias[run] || run;
    return D.lookup[disp] || [run];
  }

  function first(dict, run, dflt) {
    var ks = keysFor(run);
    for (var i = 0; i < ks.length; i++) if (ks[i] in dict) return dict[ks[i]];
    return (run in dict) ? dict[run] : dflt;
  }

  function place(name) {
    if (!name) return null;
    var k = String(name).trim().toLowerCase();
    if (D.places[k]) return D.places[k];
    for (var p in D.places) if (D.places[p] === name) return name;
    if (/^(p\d|cluster:|junction:)/.test(name)) return name;
    throw new Error('no such place: ' + name);
  }

  // Runs show under the name he wants to read. Swingsville Ridge is what Vail
  // calls it and what he wants shown, while his labels, tags and areas all key
  // it as Swingsville (upper). Rename what he reads, leave what he built.
  function display(run) { return D.alias[run] || run; }

  function diffOf(run) { return first(D.runs, run, null); }

  function tierOfRuns(runs) {
    var t = 1;
    for (var i = 0; i < runs.length; i++) {
      var b = BAND[diffOf(runs[i])] || 1;
      if (b > t) t = b;
    }
    return t;
  }

  function ceilingOk(runs, band) {
    for (var i = 0; i < runs.length; i++) {
      var d = diffOf(runs[i]);
      if (d && (BAND[d] || 9) > band) return false;
    }
    return true;
  }

  function tagTier(run) {
    var v = first(D.tags, run, null);
    if (!v) return 'unmarked';
    if (v.must && v.adv) return 'signature';
    if (v.must) return 'staple';
    if (v.adv) return 'niche';
    return 'unmarked';
  }

  function stayedOn(a, b) {
    var ka = keysFor(a), kb = keysFor(b);
    for (var i = 0; i < ka.length; i++)
      for (var j = 0; j < kb.length; j++)
        if (D.straightSet['R' + ka[i] + '|' + kb[j]]) return true;
    return false;
  }

  // ---------------------------------------------------------- the mountain
  function Mountain(opt) {
    opt = opt || {};
    this.band = opt.band || 4;
    /* "A DAY OF BLUES AND BLACKS." The colours he asked for, e.g. ['more',
       'most']. Anything else, greens and every cat track, is skiing he did not
       ask for, and a route is charged for each minute of it. */
    this.wantDiff = (opt.wantDiff && opt.wantDiff.length) ? opt.wantDiff.slice() : null;
    this.noRoads = !!opt.noRoads;
    this.powder = !!opt.powder;
    /* A DAY HAS A CHARACTER, not just a skill band. His list: a groomer day,
       a powder day, a mogul day, a tree day, an off-the-beaten-path day, a
       black day. The style never removes a lap -- it RANKS them, so a day is
       still always buildable -- and the definitions live in the data so they
       can be read and corrected without touching code. */
    this.style = opt.style || null;
    /* "I want to lap High Noon, Sun Up, Sun Down." Naming lifts is not the
       same as naming a style: it lifts the day cap on those chairs and sends
       the day back to them, which is exactly what lapping means. */
    this.lapLifts = {};
    (opt.lapLifts || []).forEach(function (p) { this.lapLifts[p] = 1; }, this);
    this.hasLapLifts = (opt.lapLifts || []).length > 0;
    this.liveGroomed = {};
    /* a catwalk on the groom list is not a groomer to ski: his roads are
       labelled, and the groom report never pulls the day onto one */
    (opt.groomedRuns || []).forEach(function (r) { if (String(D.runs[r] || '').indexOf('road') !== 0) this.liveGroomed[r] = 1; }, this);

    /* A STYLE IS A DESCRIPTION OF A DAY, NOT AN ITEM ON A MENU.
       The seven named ones in the data are shortcuts, not the mechanism. A
       style can be: a name, a LIST of names, or a spec written out in full --
       any mix of tags, difficulties, areas, live grooming and run names. That
       is what makes the set of possible days open-ended instead of seven.

         'mogul'                                  a word it knows
         ['black','mogul']                        steep bumps: both must hold
         {tag:['quiet'], diff:['most']}           quiet blacks, written out
         ['tree', {notTag:['busy']}]              his trees, minus the crowds
       Where on the mountain stays where it already was, on req.areas.

       Within one spec the fields are OR'd, because "off the beaten path" means
       quiet OR worth seeking out. Across several specs they are AND'd, because
       "black mogul day" means both. Nothing is ever removed from the mountain:
       a style only RANKS, so a day is still always buildable. */
    var self9 = this;
    this.styleUnknown = [];
    /* WORDS, NOT A MENU. There is no list of approved styles to pick from.
       A word is understood if it means something the mountain already knows:
       a phrasing in the vocabulary, a tag on a run, a difficulty, or the name
       of a run. That is why trees stopped being a list locked inside a preset
       and became a tag like bumps and quiet -- so it can be combined with
       anything else. A word that means nothing is reported rather than
       silently ignored. */
    function specOf(x) {
      if (!x) return null;
      if (typeof x !== 'string') return x;
      var w = x.toLowerCase().trim(), nm, k;
      if (D.words && D.words[w]) return D.words[w];
      for (nm in (D.tags || {})) {
        for (k in D.tags[nm]) if (k.toLowerCase() === w) return {tag: [k], label: k};
      }
      for (nm in (D.runs || {})) {
        if (String(D.runs[nm]).toLowerCase() === w) return {diff: [String(D.runs[nm])], label: w};
      }
      for (nm in (D.runs || {})) if (nm.toLowerCase() === w) return {runs: [nm], label: nm};
      self9.styleUnknown.push(x);
      return null;
    }
    function setFor(sd) {
      var set = {}, nm, any = false;
      if (sd.live === 'groomed') { for (nm in self9.liveGroomed) set[nm] = 1; any = true; }
      if ((sd.runs || []).length) { any = true; (sd.runs || []).forEach(function (r) { set[r] = 1; }); }
      if ((sd.tag || []).length || (sd.diff || []).length) {
        any = true;
        for (nm in (D.runs || {})) {
          var tg = (D.tags || {})[nm] || {}, hit = false;
          (sd.tag || []).forEach(function (t) { if (tg[t]) hit = true; });
          (sd.diff || []).forEach(function (t) { if (D.runs[nm] === t) hit = true; });
          if (hit) set[nm] = 1;
        }
      }
      if (!any) { for (nm in (D.runs || {})) set[nm] = 1; }
      (sd.notTag || []).forEach(function (t) {
        for (var n2 in set) { var g2 = (D.tags || {})[n2] || {}; if (g2[t]) delete set[n2]; }
      });
      (sd.notRuns || []).forEach(function (r) { delete set[r]; });
      return set;
    }
    var specs = [];
    (Array.isArray(this.style) ? this.style : [this.style]).forEach(function (x) {
      var sp = specOf(x); if (sp) specs.push(sp);
    });
    this.styleDef = specs.length ? specs[0] : null;
    this.styleSpecs = specs;
    this.styleSet = null;
    if (specs.length) {
      var acc = setFor(specs[0]), k;
      for (k = 1; k < specs.length; k++) {
        var nxt = setFor(specs[k]), merged = {};
        for (var nm3 in acc) if (nxt[nm3]) merged[nm3] = 1;
        acc = merged;
      }
      this.styleSet = acc;
    }
    /* "I want to ski Ruder's Run today." Naming runs was only possible deep
       inside the route picker, never from the day request, so there was no way
       to ask for one. A named run joins the style set: same effect, which is
       what a pin should do -- the niche penalty comes off it and the descents
       that contain it get the discount. */
    if ((opt.wantRuns || []).length) {
      this.styleSet = this.styleSet || {};
      var ss = this.styleSet;
      (opt.wantRuns || []).forEach(function (r) { ss[r] = 1; });
      this.wantRuns = opt.wantRuns.slice();
    }
    this.season = opt.season || 'late';
    this.openMtn = mins(D.ops.open[this.season].mountain);
    this.openBS = mins(D.ops.open[this.season].blue_sky);
    this.closedLifts = {};
    (opt.closedLifts || []).forEach(function (p) { this.closedLifts[p] = 1; }, this);
    this.closedRuns = {};
    (opt.closedRuns || []).forEach(function (r) {
      keysFor(r).concat([r]).forEach(function (k) { this.closedRuns[k] = 1; }, this);
    }, this);
    this.openOnly = null;
    if (opt.openOnly) {
      this.openOnly = {};
      opt.openOnly.forEach(function (r) {
        keysFor(r).concat([r]).forEach(function (k) { this.openOnly[k] = 1; }, this);
      }, this);
    }
    // LIVE LAYER. All optional. Absent, the planner behaves exactly as before.
    // liveWaits: {pod: minutes} measured now. liveHours: {pod:{openMin,closeMin}}
    // from today's actual posted hours. liveAt: the snapshot's local clock.
    this.liveWaits = opt.liveWaits || null;
    this.liveHours = opt.liveHours || null;
    this.liveAt = (typeof opt.liveAt === 'number') ? opt.liveAt : null;
    this.cache = {};
    this.build();
  }

  Mountain.prototype.build = function () {
    // WHAT IS ACTUALLY SPINNING. A closure is a hard filter at the same rank as
    // a closing time: the leg is removed, not penalised, so the walker cannot
    // find it at any price. On 13 December none of the Back Bowls and none of
    // Blue Sky is open, and a plan that ignores that is fiction.
    var self = this, ski = {};
    D.legs.forEach(function (L) {
      var shut = false;
      for (var i = 0; i < L.r.length && !shut; i++) {
        var ks = keysFor(L.r[i]).concat([L.r[i]]);
        var isShut = ks.some(function (k) { return self.closedRuns[k]; });
        var notOpen = self.openOnly && !ks.some(function (k) { return self.openOnly[k]; });
        if (isShut || notOpen) shut = true;
      }
      if (shut) return;
      /* B82 data: TWO RUNS THAT DO NOT JOIN. He marked the step from Gopher
         Hill onto the Golden Peak Terrain Park with an X: "it's not a
         connection." A leg that steps straight from one to the other is not
         a route anyone can ski, so it is removed outright, the same way a
         closure is. The pairs live in the data, not in here. */
      var NL = (D.nolink || []);
      try { global.SKOPE_NOLINK = NL; } catch (e) {}
      try { if (typeof window !== 'undefined') window.SKOPE_NOLINK = NL; } catch (e) {}
      for (var z = 0; z + 1 < L.r.length; z++)
        for (var y = 0; y < NL.length; y++)
          if (NL[y][0] === L.r[z] && NL[y][1] === L.r[z + 1]) return;
      /* WHISKEY JACK OFF #14 GOES TO SUN UP BOWL OR NOWHERE. A leg that
         uses it without carrying on into Sun Up Bowl or Sleepytime Road is
         taken out of the mountain, so no lap, transfer or lunch route can
         ever be built from it (Sourdough, Boomer and Tin Pants still get you
         down off the top of #14). */
      if (L.r.indexOf('Whiskey Jack (top of 14)') >= 0 &&
          !L.r.some(function (r) { return r === 'Sleepytime Road' || /^Sun Up Bowl/.test(r); })) return;
      (ski[L.f] = ski[L.f] || []).push({from: L.f, to: L.t, minutes: L.m, runs: L.r});
    });
    this.ski = ski;
    this.board = {};
    for (var n in D.board) {
      var keep = D.board[n].filter(function (p) {
        if (!D.pods[p]) return false;
        // A download rides the SAME cable. If the lift is shut, so is the
        // ride down -- his six downloads are directions, not extra lifts.
        var par = D.pods[p].of || p;
        return !self.closedLifts[p] && !self.closedLifts[par];
      });
      if (keep.length) this.board[n] = keep;
    }
    this.boardOf = {};
    for (var nd in this.board)
      this.board[nd].forEach(function (p) { if (!(p in self.boardOf)) self.boardOf[p] = nd; });
  };

  Mountain.prototype.pod = function (p) { return D.pods[p] || {}; };
  // The uphill pod a download belongs to: hours, live waits and the powder
  // spike are all properties of the LIFT, not of the direction you ride it.
  Mountain.prototype.par = function (p) { return (D.pods[p] && D.pods[p].of) || p; };
  Mountain.prototype.isDown = function (p) { return !!(D.pods[p] && D.pods[p].down); };
  Mountain.prototype.liftName = function (p) { return this.pod(p).name || p; };
  Mountain.prototype.num = function (p) { return '#' + (this.pod(p).num || p); };
  Mountain.prototype.rise = function (p) { return this.pod(p).rise || 0; };
  Mountain.prototype.rideMin = function (p) { return this.pod(p).ride || 5; };
  Mountain.prototype.topOf = function (p) { return D.tops[p]; };
  /* How much of this lap is the kind of skiing he asked for: 0 to 1. Roads and
     cat tracks are not counted either way -- every day is part cat track, and
     holding that against a lap would just pick the laps with no way down. */
  Mountain.prototype.styleOf = function (runs) {
    if (!this.styleSet || !runs || !runs.length) return 0;
    var hit = 0, n = 0, self = this;
    runs.forEach(function (r) {
      if (String(D.runs[r] || '').indexOf('road') === 0) return;
      n++; if (self.styleSet[r]) hit++;
    });
    return n ? hit / n : 0;
  };
  Mountain.prototype.styleName = function () {
    if (!this.styleSpecs || !this.styleSpecs.length) return null;
    return this.styleSpecs.map(function (s) { return s.label || 'custom'; }).join(' + ');
  };
  /* how many runs a style actually covers, so a day that comes back thin can
     say "only 10 of your 37 tree runs are open" instead of looking broken */
  Mountain.prototype.styleCount = function () {
    if (!this.styleSet) return 0;
    var n = 0; for (var k in this.styleSet) n++; return n;
  };
  Mountain.prototype.opens = function (p) {
    var pp = this.par(p);
    var lh = this.liveHours && (this.liveHours[p] || this.liveHours[pp]);
    if (lh && typeof lh.openMin === 'number') return lh.openMin;
    return D.ops.blue_sky_lock.indexOf(pp) >= 0 ? this.openBS : this.openMtn;
  };
  Mountain.prototype.closes = function (p) {
    var pp = this.par(p);
    var lh = this.liveHours && (this.liveHours[p] || this.liveHours[pp]);
    if (lh && typeof lh.closeMin === 'number') return lh.closeMin;
    var tbl = D.ops.close[this.season];
    return mins(tbl[p] || tbl[pp] || (this.season === 'late' ? '16:00' : '15:30'));
  };
  Mountain.prototype.queue = function (p, t) {
    // A measured line beats a modelled one, but only near the time it was
    // measured. A 9am reading says nothing useful about a 2pm ride, so past
    // that window his daypart model takes back over.
    if (this.isDown(p)) {
      // HIS RULE: there are no lines for downloading. Gondola One is the one
      // exception and carries its own queue_min row.
      var dr = D.ops.queue_min[p];
      if (!dr) return 0;
      var dp = dr[daypart(t)];
      return (dp[0] + dp[1]) / 2;
    }
    if (this.liveWaits && this.liveAt !== null &&
        typeof this.liveWaits[p] === 'number' &&
        t >= this.liveAt - 20 && t <= this.liveAt + 90) {
      var lq = this.liveWaits[p];
      if (this.powder && D.ops.powder_spike.indexOf(p) >= 0) lq = Math.round(lq * 1.8 + 3);
      return lq;
    }
    var r = D.ops.queue_min[p];
    if (!r) return 0;
    var pair = r[daypart(t)], q = (pair[0] + pair[1]) / 2;
    if (this.powder && D.ops.powder_spike.indexOf(p) >= 0) q = Math.round(q * 1.8 + 3);
    return q;
  };
  // HOW FAST THEY TURN A LAP AROUND. His diagnosis of why an intermediate day
  // came out with an expert's vertical: three things separate the bands and
  // only two were modelled. Skill level is the band filter, pace down the run
  // is TIME-08, and the third is the LAP itself being longer, because they
  // stop, chat with people, take it in.
  Mountain.prototype.dwell = function () {
    return (D.ops.band_dwell || {})[String(this.band)] || 0;
  };
  Mountain.prototype.stopScale = function () {
    return (D.ops.band_stop || {})[String(this.band)] || 1;
  };
  Mountain.prototype.ride = function (p, t) {
    var q = this.queue(p, t), B = D.ops.buffer;
    return {pid: p, board: t, queue: q, rise: this.rise(p),
            top: t + q + B.load + this.rideMin(p) + B.unload + this.dwell()};
  };

  // TIME-08 with the TIME-09 taper. Band is the skier, tier is the leg's own
  // hardest terrain, and the full multiplier only gets the first couple of base
  // minutes because a long cat track is already slow for everybody.
  Mountain.prototype.pace = function (runs, base) {
    var row = D.ops.pace[String(this.band)], t = tierOfRuns(runs);
    while (!(String(t) in row) && t > 1) t--;
    var m = row[String(t)] || 1.0, T = D.ops.pace_taper;
    var head = Math.min(base, T.full_for_base_min);
    var tail = Math.max(0, base - T.full_for_base_min);
    return {minutes: head * m + tail * (1 + (m - 1) * T.excess_factor), mult: m, tier: t};
  };

  // ------------------------------------------------------------- the walker
  // THE ABILITY FILTER BELONGS INSIDE THE SEARCH, NOT AFTER IT, and THE LEG CAP
  // IS NOT A CONSTANT. Returning the forty cheapest routes and then rejecting
  // the ones above the skier's band gives a beginner forty expert routes and
  // nothing else, and a cap of six legs cuts every beginner line anyway, since
  // their way down is many short green pieces. Together those two said there
  // was no way down from Eagle's Nest when Coyote Crossing and Practice
  // Parkway plainly get you there.
  Mountain.prototype.legCap = function () { return 6 + 2 * (4 - this.band); };
  Mountain.prototype.canSki = function (runs) { return ceilingOk(runs, this.band); };

  Mountain.prototype.skiPaths = function (from, to, limit) {
    limit = limit || 40;
    var legs = this.legCap(), self = this;
    /* ON A DAY OF NAMED COLOURS THE SEARCH ITSELF LEANS AWAY FROM GREENS AND
       CAT TRACKS. Ranking only the 40 fastest ways down could never find the
       blue way down when the fast ones were all cat track, so the search
       orders by time plus a surcharge for the skiing he did not ask for (c),
       while the real minutes ride along untouched (m). */
    var lean = !!(this.wantDiff || this.noRoads);
    var out = [], seen = {}, pq = [{c: 0, m: 0, nodes: [from], runs: []}];
    while (pq.length && out.length < limit) {
      var mi = 0;
      for (var qi = 1; qi < pq.length; qi++) if (pq[qi].c < pq[mi].c) mi = qi;
      var cur = pq[mi]; pq.splice(mi, 1);
      var here = cur.nodes[cur.nodes.length - 1];
      if (here === to && cur.nodes.length > 1) { out.push({minutes: cur.m, nodes: cur.nodes, runs: cur.runs}); continue; }
      var k = here + '|' + cur.nodes.length;
      if (k in seen && cur.c > seen[k]) continue;
      seen[k] = cur.c;
      if (cur.nodes.length > legs) continue;
      (this.ski[here] || []).forEach(function (L) {
        if (cur.nodes.indexOf(L.to) >= 0) return;
        if (!self.canSki(L.runs)) return;
        /* and the same pair is refused across a leg boundary, which is where
           Gopher Hill onto the Golden Peak Terrain Park was coming from */
        var last = cur.runs[cur.runs.length - 1], first = L.runs && L.runs[0];
        if (last && first) {
          var NL2 = (D.nolink || []);
          for (var w2 = 0; w2 < NL2.length; w2++)
            if (NL2[w2][0] === last && NL2[w2][1] === first) return;
        }
        var extra = lean ? L.minutes * (2.5 * unwantedShare(L.runs, self.wantDiff, self.noRoads) + 0.8 * self.blueTax(L.runs)) : 0;
        pq.push({c: cur.c + L.minutes + extra, m: cur.m + L.minutes, nodes: cur.nodes.concat([L.to]),
                 runs: cur.runs.concat(L.runs)});
      });
    }
    return out;
  };

  // ------------------------------------------------- the rule layers (2 to 4)
  /* how much of a descent, by length, is skiing he did not ask for */
  function unwantedShare(runs, want, noRoads) {
    var tot = 0, bad = 0;
    runs.forEach(function (r) {
      var mi = first(D.len_mi, r, null), w = mi || 0.3, d = diffOf(r);
      tot += w;
      var isRoad = !!ROAD[d];
      if (isRoad ? (want || noRoads) : (want && want.indexOf(d) < 0)) bad += w;
    });
    return tot ? bad / tot : 0;
  }
  Mountain.prototype.unwantedMi = function (runs) {
    if (!this.wantDiff && !this.noRoads) return 0;
    var want = this.wantDiff, noRoads = this.noRoads, bad = 0;
    (runs || []).forEach(function (r) {
      var d = diffOf(r), isRoad = !!ROAD[d];
      if (isRoad ? (want || noRoads) : (want && want.indexOf(d) < 0)) bad += first(D.len_mi, r, null) || 0.3;
    });
    return bad;
  };
  /* "BLUES AND BLACKS" WAS COMING BACK ALMOST ALL BLUE, because a blue is
     usually the quicker way to the same chair and nothing said otherwise.
     When blacks were asked for, a blue costs a little more than a black, so
     where both go the same way the black wins, and the day is a real mix. */
  Mountain.prototype.blueTax = function (runs) {
    var w = this.wantDiff;
    if (!w || w.indexOf('most') < 0 || w.indexOf('more') < 0) return 0;
    var tot = 0, blue = 0;
    (runs || []).forEach(function (r) {
      var mi = first(D.len_mi, r, null) || 0.3, d = diffOf(r);
      tot += mi; if (d === 'more') blue += mi;
    });
    return tot ? blue / tot : 0;
  };
  /* miles of the skiing asked for, a black counted double when blacks were
     asked for */
  Mountain.prototype.goodMi = function (runs) {
    var w = this.wantDiff, mi = 0;
    if (!w) return 0;
    var blk = w.indexOf('most') >= 0 && w.indexOf('more') >= 0;
    (runs || []).forEach(function (r) {
      var d = diffOf(r), l = first(D.len_mi, r, null) || 0.3;
      if (w.indexOf(d) >= 0) mi += (blk && (d === 'most' || d === 'extreme')) ? 2 * l : l;
    });
    return mi;
  };
  Mountain.prototype.wantedShare = function (runs) {
    return 1 - unwantedShare(runs, this.wantDiff, this.noRoads);
  };
  function roadShare(runs) {
    var tot = 0, road = 0;
    runs.forEach(function (r) {
      var mi = first(D.len_mi, r, null), w = mi || 0.3;
      tot += w;
      if (ROAD[diffOf(r)]) road += w;
    });
    return tot ? road / tot : 0;
  }

  function userVal(section, id, key) {
    var u = D.user && D.user[section];
    if (!u) return null;
    for (var i = 0; i < u.length; i++)
      if (u[i].id === id) return key ? u[i].value[key] : u[i].value;
    return null;
  }

  Mountain.prototype.score = function (leg, dest, asked) {
    var runs = leg.runs, fired = [], cost = leg.minutes, band = this.band;
    var styleSet = this.styleSet;
    if (!ceilingOk(runs, band)) return {cost: Infinity, fired: ['USER-01']};

    /* WHISKEY JACK OFF THE TOP OF #14 IS ONLY A WAY INTO SUN UP BOWL.
       His rule: it exists to reach Sun Up Bowl and Sleepytime Road, nothing
       else. Banned here, the one place every path is judged (laps, getting
       across, the way to lunch), unless the same path carries on into Sun
       Up Bowl or Sleepytime Road. */
    if (runs.indexOf('Whiskey Jack (top of 14)') >= 0 &&
        !runs.some(function (r) { return r === 'Sleepytime Road' || /^Sun Up Bowl/.test(r); }))
      return {cost: Infinity, fired: ['WJ-14 access only']};

    // ROUTE-01, a ban and not a penalty: nobody at band 3 or above scoots a
    // road across the mountain, and there is no ski alternative, so the planner
    // has to ride a lift instead.
    if (band >= 3 && runs.indexOf('Sleepytime Road') >= 0 && leg.from !== leg.to)
      if (dest === 'p21.base' || dest === 'cluster:blue_sky')
        return {cost: Infinity, fired: ['ROUTE-01']};

    /* THE COLOURS HE ASKED FOR. Each minute of green or cat track on a
       blues-and-blacks day costs two and a half more, so the route that stays
       on blue and black wins whenever one exists. Still a cost, never a ban:
       some ways home are only a cat track. */
    if (this.wantDiff || this.noRoads) {
      var us = unwantedShare(runs, this.wantDiff, this.noRoads);
      if (us > 0) { cost += us * leg.minutes * 2.5; fired.push('not the skiing asked for'); }
      var bt = this.blueTax(runs);
      if (bt > 0) cost += bt * leg.minutes * 0.8;
    }
    /* A RUN HE TAKES OUT IS OUT. "No S. Rim. Period." (2026-12-20) */
    if (this._avoid && runs.some(function (r) { return this._avoid[r]; }, this)) return {cost: Infinity, fired: ['taken out']};
    /* CHAIR 7 LINE NEVER POPS UP UNLESS HE NAMES IT (2026-12-20) */
    if (runs.indexOf('Chair 7 Line') >= 0 && !(this._fav && this._fav['Chair 7 Line'])) return {cost: Infinity, fired: ['Chair 7 Line only when asked']};
    /* A LIFT LINE IS NEVER THE WAY SOMEWHERE. His rule (2026-12-19): "It's
       not required to take the lift line", there is always a real run to the
       next chair. So when the planner is only getting from A to B (off a
       lunch stop, across to the next chair), a line under a lift goes last.
       His natural ones are exempt: Chair 11 Line off the Rims, Chair 10 Line
       after Highline, Pete's on a powder day, Chair 15 Line, and any he names.
       Laps on lift lines are counted separately (two a day). */
    for (var li = 0; li < runs.length; li++) {
      var lm = /^(?:Chair|Carpet) (\d+) Line/.exec(runs[li]);
      if (!lm) continue;
      var lp = runs[li - 1] || '';
      if ((lm[1] === '11' && /^(N\.|S\.) Rim$/.test(lp)) || (lm[1] === '10' && /^Highline/.test(lp)) ||
          (lm[1] === '39' && this._powder) || lm[1] === '15' || (this._fav && this._fav[runs[li]])) continue;
      cost += 60; fired.push('lift line, not a way across: ' + runs[li]);
      break;
    }
    var rs = roadShare(runs);
    if (rs > 0) {
      var mult = (userVal('taste', 'USER-04', 'road_weight_multiplier')) || 1.5;
      cost += rs * leg.minutes * 0.6 * mult;
      fired.push('ROUTE-06+USER-04');
    }

    // ROUTE-02, the base approach. Riva Catwalk leads for Vail Village and
    // Golden Peak; Mill Creek Road and the run 38 sink. Destination-aware, so
    // Lionshead is untouched and still gets Mill Creek Road.
    var r2 = D.route2;
    if (r2 && r2.applies_to_destinations.indexOf(dest) >= 0) {
      if (runs.some(function (r) { return r2.demote_runs.indexOf(r) >= 0; })) {
        cost += 6; fired.push('ROUTE-02 demote');
      }
      if (runs.some(function (r) { return r2.prefer_runs.indexOf(r) >= 0; })) {
        cost -= 2; fired.push('ROUTE-02 prefer');
      }
    }

    // ROUTE-11. Off the bottom of #11 the catwalk is Northface, and Choker is
    // the Highline rule only. Ranked on road minutes ahead of clock minutes.
    var atEleven = (leg.from === 'p6.top' || leg.from === 'p11.base');
    if (atEleven || runs.indexOf('Choker Cut Off') >= 0 ||
        runs.indexOf('Northface Catwalk (top)') >= 0) {
      if (dest !== 'p10.base') {
        if (runs.indexOf('Choker Cut Off') >= 0) { cost += 5; fired.push('ROUTE-11 Choker demoted'); }
        if (runs.indexOf('Northface Catwalk (top)') >= 0) { cost -= 3; fired.push('ROUTE-11 Northface preferred'); }
      } else if (runs.indexOf('Choker Cut Off') >= 0) {
        cost -= 3; fired.push('ROUTE-11 Choker is the Highline rule');
      }
    }

    // THE TIER LIST. A niche line is not offered unless it was asked for by
    // name. This is what keeps WFO out of a normal day while leaving Sun Up
    // Catwalk as the way through.
    /* RUNS HE HAS MARKED RED. He drew red over Columbine and green over Upper
       Lion's Way on three separate laps. They reach the same place, so this
       makes the one he marked green win whenever both are available. The list
       is data, so a run comes off it the moment he says so. */
    (function () {
      var AV = D.avoidRuns || {};
      runs.forEach(function (r) {
        if (AV[r]) { cost += AV[r]; fired.push('marked red: ' + r); }
      });
    })();
    runs.forEach(function (r) {
      /* A STYLE IS A STANDING ASK. The niche penalty exists to keep WFO out of
         an ordinary day -- but on a TREE day WFO is the whole point. A run the
         style asked for is treated like a run asked for by name. */
      if (styleSet && styleSet[r]) return;
      if (tagTier(r) === 'niche' && asked.indexOf(r) < 0) {
        cost += 4; fired.push('tier: ' + r + ' is niche');
      }
    });
    /* ...and the descent itself is discounted by how much of it is the skiing
       he asked for. Without this the table prunes by TIME long before a style
       is ever consulted, which is why a tree day came back with one tree on
       it. Capped at six minutes so it tilts the choice without inventing a
       route that does not work. */
    if (styleSet) {
      var onS = 0, nS = 0;
      runs.forEach(function (r) {
        if (String(D.runs[r] || '').indexOf('road') === 0) return;
        nS++; if (styleSet[r]) onS++;
      });
      if (nS && onS) {
        cost -= 6 * (onS / nS);
        fired.push('style: ' + onS + ' of ' + nS + ' on style');
      }
    }
    return {cost: cost, fired: fired};
  };

  Mountain.prototype.pick = function (paths, dest, asked, legfrom) {
    var self = this, scored = paths.map(function (p) {
      var s = self.score({runs: p.runs, minutes: p.minutes,
                          from: legfrom || p.nodes[0], to: dest}, dest, asked);
      return {cost: s.cost, p: p, fired: s.fired};
    }).filter(function (x) { return x.cost !== Infinity; });

    // A NAMED RUN IS A PIN, NOT A DISCOUNT (ORDER-06). Taking the tier penalty
    // off WFO was not enough to route him to WFO, because the road weighting on
    // Sleepytime still buried it. A run asked for by name filters the
    // candidates rather than nudging their cost.
    if (asked.length) {
      var pinned = scored.filter(function (x) {
        return x.p.runs.some(function (r) { return asked.indexOf(r) >= 0; });
      });
      if (pinned.length) { scored = pinned; scored.forEach(function (x) { x.fired = x.fired.concat(['ORDER-06 pin']); }); }
    }

    // A NAMED RUN IS SKIED TO ITS OWN END. "Ski Yonder" means Yonder down to
    // the bottom of #9, not Yonder peeled off early onto Yonder Gully. Both are
    // legal and within half a minute, so without this the longer chain wins on
    // noise. His turn labels are the only thing that answers it: straight means
    // the line carried on under you.
    function peels(p) {
      var n = 0;
      for (var i = 0; i < p.runs.length - 1; i++)
        if (asked.indexOf(p.runs[i]) >= 0 && !stayedOn(p.runs[i], p.runs[i + 1])) n++;
      return n;
    }
    function key(x) { return x.cost + 2.0 * peels(x.p); }
    scored.sort(function (a, b) { return key(a) - key(b); });

    // GROOMING BREAKS A NEAR-TIE. Yonder against Yonder Gully: nearly the same,
    // interchangeable, but Yonder gets groomed and that is definitely a plus.
    if (scored.length > 1) {
      var g = (userVal('taste', 'USER-05', 'grooming') || 4) / 5;
      var floor = key(scored[0]);
      var span = Math.min(1.5, Math.max(0.5, floor * 0.20));
      var near = scored.filter(function (x) { return key(x) <= floor + span; });
      if (near.length > 1) {
        var groom = function (x) {
          return x.p.runs.filter(function (r) {
            return (D.groomedUsual || []).indexOf(r) >= 0;
          }).length;
        };
        near.sort(function (a, b) { return (groom(b) * g - groom(a) * g) || (key(a) - key(b)); });
        if (groom(near[0]) > 0) near[0].fired = near[0].fired.concat(['USER-05 grooming breaks the tie']);
        var rest = scored.filter(function (x) { return near.indexOf(x) < 0; });
        scored = near.concat(rest);
      }
    }
    return scored;
  };

  Mountain.prototype.hop = function (from, to, asked, avoid) {
    asked = asked || []; avoid = avoid || {};
    var ak = Object.keys(avoid).sort().join('~');
    var k = 'H' + from + '>' + to + '|' + asked.join(',') + '|' + ak;
    if (k in this.cache) return this.cache[k];
    var out = null;
    if (from === to) out = {minutes: 0, base: 0, runs: [], fired: [], stops: 0};
    else {
      var scored = this.pick(this.skiPaths(from, to, 40), to, asked, from);
      // THE REPEAT CAP REACHES TRAVEL TOO. A line already skied three times is
      // spent: take the next chain his rules rank, not the same one again.
      if (Object.keys(avoid).length) {
        var fresh = scored.filter(function (x) { return !avoid[x.p.runs.join('>')]; });
        if (fresh.length) scored = fresh;
      }
      if (scored.length) {
        var p = scored[0].p, base = p.minutes, pc = this.pace(p.runs, base);
        var stops = Math.max(0, p.runs.length - 1);
        out = {minutes: pc.minutes + stops * D.ops.buffer.stop * this.stopScale(), base: base,
               runs: p.runs, fired: scored[0].fired, stops: stops,
               mult: pc.mult, tier: pc.tier, nodes: p.nodes};
      }
    }
    this.cache[k] = out;
    return out;
  };

  // A LAP IS NOT ONE LINE. "A lap is the top 5 fastest ways back to that lift,
  // per lift." Asking for the single best chain makes every lap identical,
  // which is how three Boomers in a row happened.
  /* RUNS THAT ARE ONLY A WAY SOMEWHERE. Whiskey Jack off the top of #14
     feeds straight into Sun Up Bowl and onto Sleepytime Road; in his words
     it is "primarily used to get you to Sun Up Bowl or the back bowls", so
     it is not worth skiing as a Sourdough lap. Still used to get there. */
  var ACCESS_ONLY = {'Whiskey Jack (top of 14)': 1};
  function ACCESS_ONLY_HIT(runs) { return runs.some(function (r) { return ACCESS_ONLY[r]; }); }
  /* the run a line is named for: the base name with the most length that
     is not a cat track or road */
  /* the line with its greens and cat tracks taken out: "Ramshorn" and
     "Ramshorn > The Meadows" are both just Ramshorn, while "Lost Boy >
     Wildcard" and "Lost Boy > Dealer's Choice" stay two different laps */
  function mainOf(runs) {
    var core = [];
    runs.forEach(function (r) {
      var d = diffOf(r);
      if (ROAD[d] || d === 'easiest') return;
      if (core[core.length - 1] !== r) core.push(r);
    });
    return core.length ? core.join('>') : null;
  }
  Mountain.prototype.lapLines = function (top, base, k) {
    k = k || 5;
    var ck = 'L' + top + '>' + base + '|' + k;
    if (ck in this.cache) return this.cache[ck];
    var scored = this.pick(this.skiPaths(top, base, 60), base, [], top);
    var out = [], seen = {};
    /* a line that needs an access-only run is a lap only if there is no other */
    var allAccess = scored.every(function (x) { return !x.p.runs.length || ACCESS_ONLY_HIT(x.p.runs); });
    for (var i = 0; i < scored.length && out.length < k; i++) {
      var p = scored[i].p;
      if (!p.runs.length) continue;
      /* PRIDE > PRIDE IS PRIDE. A run drawn in two pieces with one name came
         out as its own lap line, so "Cub's Way > Bwana > Pride" and "...
         Pride > Pride" counted separately toward the three-a-day ceiling but
         looked identical on the card, which is how one line got skied six
         times. Same name twice in a row is one run. */
      var rn0 = [];
      p.runs.forEach(function (x) { if (!rn0.length || rn0[rn0.length - 1] !== x) rn0.push(x); });
      if (rn0.length !== p.runs.length) p = Object.assign({}, p, {runs: rn0});
      var sig = p.runs.join('>');
      if (seen[sig]) continue;
      seen[sig] = 1;
      var pc = this.pace(p.runs, p.minutes);
      /* ONE RUN, ONE LAP. "Timberline Catwalk > Northwoods > Flap Jack" and
         "Yeti's Face > Timberline Catwalk > Northwoods > Flap Jack" are the
         same run with a different first piece, so they were offered as two
         laps. When one is the other plus an opener, only one is kept: the
         one that fits the skier. Past a beginner that is the version with
         the real skiing in it (Yeti's Face), not the cat track. */
      /* ...and the same goes for the way OUT of a run. "Ramshorn" and
         "Ramshorn > The Meadows" are one lap: the Meadows wrap at the bottom
         is the beginner's way round, as he put it, another Yeti's Face and
         Timberline case. So two lines are one lap when the run they are
         named for (the biggest stretch that is not a cat track) is the same
         run once the greens and cat tracks are set aside. Past a beginner
         the direct one is kept; a beginner gets the wrap. */
      if (ACCESS_ONLY_HIT(p.runs) && !allAccess) continue;
      var self2 = this, clash = -1, mainB = mainOf(p.runs);
      for (var j = 0; j < out.length; j++) {
        var a = out[j].runs, b = p.runs, sh = a.length < b.length ? a : b, lo = a.length < b.length ? b : a;
        /* ...but only when the shorter line opens on a cat track. "Deuce's
           Wild > Showboat" is not "Showboat" with an opener: Deuce's Wild is
           its own run that funnels into the Showboat runout, the way the
           whole east side of Game Creek does (2026-12-20). */
        /* FUNNEL RUNS ARE A SHARED TAIL, NOT THE LAP (2026-12-21). Showboat,
           Sun Down Catwalk, Poppyfields: many runs end on them, so ending on
           the same one never makes two laps the same. A longer line only
           folds into a shorter one when the extra front piece is a cat track
           or green, or the shorter one itself starts on a cat track (Yeti's
           Face > Timberline Catwalk > Northwoods vs Timberline Catwalk >
           Northwoods). */
        if (sh.join('>') === lo.slice(lo.length - sh.length).join('>')) {
          var extra = lo.slice(0, lo.length - sh.length);
          var flatOnly = extra.every(function (r) { var dd = diffOf(r); return ROAD[dd] || dd === 'easiest'; });
          var shRoad = ROAD[diffOf(sh[0])] || diffOf(sh[0]) === 'easiest';
          if (flatOnly || shRoad) { clash = j; break; }
        }
        if (mainB && mainOf(a) === mainB) { clash = j; break; }
      }
      var item = {minutes: pc.minutes + Math.max(0, p.runs.length - 1) * D.ops.buffer.stop * this.stopScale(),
                  base: p.minutes, runs: p.runs, sig: sig};
      if (clash >= 0) {
        var flat = function (runs) {
          var t = 0, f = 0;
          runs.forEach(function (r) {
            var w = first(D.len_mi, r, null) || 0.3, d = diffOf(r);
            t += w; if (ROAD[d] || d === 'easiest') f += w;
          });
          return t ? f / t : 0;
        };
        var old = out[clash];
        var better = (self2.band >= 2) ? (flat(item.runs) < flat(old.runs)) : (flat(item.runs) > flat(old.runs));
        if (better) out[clash] = item;
        continue;
      }
      out.push(item);
    }
    this.cache[ck] = out;
    return out;
  };

  root.SKOPE_PLANNER_CORE = {load: load, Mountain: Mountain, mins: mins, hhmm: hhmm,
                             place: place, display: display, diffOf: diffOf,
                             BAND: BAND, GONDOLA: GONDOLA, keysFor: keysFor,
                             tagTier: tagTier, data: function () { return D; }};
  var API = root.SKOPE_PLANNER_CORE;
}(typeof window !== 'undefined' ? window : global));
