/* SKOPE planner-day D15 - runs and chairs he takes out stay out; D14 - every level gets sensible colour defaults; the day score rewards the skiing asked for; named runs get laps; beginner lifts not used past beginner; D13 - routes wait for a lift to open; laps ranked by the colours asked for, blacks first; Gondola One not lapped on a colour day; D12 - Little Eagle, Gopher Hill and the carpets are beginner only; a blues-and-blacks day stays on blues and blacks; was D10 - lunch and any number of breaks, each its own stop; was D9 - a ride down is only ever the last move home (except #6 to its mid station) - 2026-12-18 */
/*
  SKOPE PLANNER — the day builder, in the browser. Part two.

  ORDER-04 and ORDER-06 made real: order exhaustively INSIDE an area, then beam
  search over area sequences. An area holds at most four lifts, so every legal
  permutation can be enumerated and the space collapses to something provably
  best rather than heuristic. Searching lift by lift instead gives the scattered
  day he rejected: "26 of 26 is not enough if you're popping around and
  circling back."
*/
(function (root) {
  'use strict';
  var C = root.SKOPE_PLANNER_CORE;
  var hhmm = C.hhmm, mins = C.mins;

  function D() { return C.data(); }
  function AREAS() { return D().ops.areas; }
  function areaOf(pid) {
    var A = AREAS();
    for (var a in A) if (A[a].indexOf(pid) >= 0) return a;
    return null;
  }

  // ----------------------------------------------------------- moving about
  /* Would he ride down here instead of skiing out? Only when a download goes
     exactly where he is going, it is running, and the ski route is mostly cat
     track. A lower band gets the benefit sooner, because scraping a flat road
     is worse the less confident you are. */
  /* HIS RULE (2026-12-18): "people are not gonna typically download for the
     sake of downloading." The one ride down that earns its place by itself is
     Riva Bahn from the top to its MID station: it puts you on the runs off
     the mid station, the terrain park and the Golden Peak T-bar. Every other
     download happens only when the day he typed asks for one -- at the end
     of the day, for lunch, or anywhere if he just said "download". */
  function dlWanted(M) {
    var dl = M._dl;
    if (!dl) return false;
    return !!(dl.any || (dl.end && M._purpose === 'home') || (dl.lunch && M._purpose === 'lunch'));
  }
  function dlOK(M, pid) {
    /* HIS RULE, 2026-12-18 (second pass): "the download needs to be the
       last step in the day only, for everything besides Riva Bahn to the
       mid station." #6 from the top to its mid station is a way to the
       skiing and is fine at any hour. Every other ride down is only ever
       the last move home, and only when the day says so (download at the
       end, a beginner who chose to ride down) or there is no way to ski
       home at all. A lunch download happens only if he asked for one. */
    if (pid === 'p6dm') return true;
    var dl = M._dl;
    if (M._purpose === 'lunch') return !!(dl && dl.lunch);
    if (M._purpose !== 'home') return false;
    if (M._forced) return true;
    if (dl && dl.none) return false;
    if (dl && (dl.ok || dl.end || dl.any)) return true;
    if (M.band <= 1) return true;
    return false;
  }

  function downloadInstead(M, from, to, t, h) {
    var pods = D().pods || {}, RR = D().runs || {}, out = null;
    var roads = 0, n = 0;
    (h.runs || []).forEach(function (r) {
      n++; if (String(RR[r] || '').indexOf('road') === 0) roads++;
    });
    var roadShare = n ? roads / n : 0;
    var need = (M.band <= 2) ? 0.34 : 0.60;
    /* Two ways to qualify, because his rule has two halves. Either the way out
       is mostly cat track, OR it is simply a long slog -- at band 1 the ski
       out of Eagle's Nest is 35 minutes of Cub's Way and Gitalong Road three
       times each, which is the thing he described even though only 31% of it
       is tagged road. A download then has to be clearly faster, not just
       available. */
    var longSki = (M.band <= 2) ? 18 : 26;
    var slog = (h.minutes >= longSki);
    var asked = dlWanted(M);
    if (!asked && roadShare < need && !slog) return null;
    (M.board[from] || []).forEach(function (pid) {
      var pod = pods[pid] || {};
      if (!pod.down) return;
      if (!dlOK(M, pid)) return;
      if (M.topOf(pid) !== to) return;
      var bt = t;
      if (bt < M.opens(pid) || bt > M.closes(pid)) return;
      var r = M.ride(pid, bt), mins2 = r.top - bt;
      /* it may be slower than skiing out and still be the right call, but not
         by a wide margin */
      if (asked) {
        /* he asked to ride down: any download that goes where he is going */
      } else if (slog && roadShare < need) {
        /* qualified only on length: the ride has to actually save real time */
        if (mins2 > h.minutes * 0.75) return;
      } else if (mins2 > h.minutes * 1.6 + 5) return;
      if (!out || mins2 < out.minutes)
        out = {minutes: mins2, moves: [{kind: 'lift', pid: pid, minutes: mins2, to: to, rise: r.rise}]};
    });
    return out;
  }

  /* SPEED: the same trip at the same minute is asked for over and over while
     the day is being built (every ordering tries it again). The answer can
     not change, so it is worked out once and remembered for this build. */
  /* GOOD DEFAULTS. A skier who did not name colours still skis like their
     level: a strong skier wants blues and blacks, an expert the lot, an
     intermediate blues. Without this an expert day came back 2% black and a
     third cat track, because only a day that NAMED colours leaned away from
     the flats. A beginner keeps the plain day. */
  function defaultColours(band) {
    if (band >= 4) return ['more', 'most', 'extreme'];
    if (band === 3) return ['more', 'most'];
    if (band === 2) return ['more'];
    return null;
  }

  function travel(M, from, to, t, avoid, prefer, preferAt) {
    if (from === to) return {minutes: 0, moves: []};
    var tc = M.__tc || (M.__tc = {});
    var tk0 = [from, to, t, avoid ? Object.keys(avoid).sort().join('~') : '',
               prefer ? prefer.join(',') : '', preferAt || '', M._purpose || '',
               M._dl ? JSON.stringify(M._dl) : '', M._noLift || '', M.band].join('\u00a7');
    /* a copy goes out each time, so nothing a caller does to its rows can
       change what the next caller gets (the runs lists are never edited in
       place, so they are shared) */
    function cp(r) {
      return r ? {minutes: r.minutes, moves: r.moves.map(function (m) {
        return {kind: m.kind, runs: m.runs, minutes: m.minutes, to: m.to, pid: m.pid, rise: m.rise};
      })} : r;
    }
    if (tk0 in tc) {
      var hit = tc[tk0];
      M._forced = hit.f;
      return cp(hit.r);
    }
    var res = travel0(M, from, to, t, avoid, prefer, preferAt);
    tc[tk0] = {f: M._forced, r: cp(res)};
    return res;
  }
  function NOLINK_LIST() {
    try { return (typeof window !== 'undefined' && window.SKOPE_NOLINK) ||
                 (typeof global !== 'undefined' && global.SKOPE_NOLINK) || []; } catch (e) { return []; }
  }
  function travel0(M, from, to, t, avoid, prefer, preferAt) {
    var skiHome = null;
    var h = M.hop(from, to, [], avoid);
    M._forced = !h || !ceil(M, h.runs);
    if (h) {
      /* HIS RULE: "ride down when the alternative is a long flat cat track
         that is likely crowded and icy, or when the day ends at a base you
         are staying at." This line used to return the ski route the instant
         one existed, so a download was never even considered on the way home
         -- which is why his Lionshead pattern ("use Eagle's Nest to reach the
         top of #19 and download") could not come out of the planner. A
         download only wins when the ski alternative really is mostly road. */
      var dl = downloadInstead(M, from, to, t, h);
      if (dl) return dl;
      skiHome = {minutes: h.minutes, moves: [{kind: 'ski', runs: h.runs, minutes: h.minutes, to: to}]};
      /* A SHORT SKI OUT IS THE ANSWER. A LONG ONE IS NOT.
         Returning here unconditionally meant the ride-aware search below only
         ran when there was no way to ski at all, so "ski to the top of #19 and
         download" could never be found: the download is two moves away, not
         one. When the ski out is a slog, let the search run and compare, and
         accept its answer only if it really rides DOWN and really saves time. */
      if (h.minutes < ((M.band <= 2) ? 18 : 26) && !dlWanted(M)) return skiHome;
    }
    // RIDING COUNTS AS GETTING THERE. Game Creek has one lift out, and reaching
    // a bowl needs a front-side ride, so when there is no ski route at all this
    // searches skis and chairs together on the clock.
    /* ASKED TO RIDE DOWN: the search has to find a way that includes a ride
       down, not just the fastest way, or skiing out always wins the race. */
    /* asked to ride down: look for a way that rides down first, and only
       if there is none fall back to the plain fastest way */
    var __tries = dlWanted(M) ? [true, false] : [false];
    for (var __ti = 0; __ti < __tries.length; __ti++) {
      var __got = (function (__nd) {
    var needDown = __nd;
    function K(at, dn) { return needDown && dn ? at + '|d' : at; }
    /* w is what the search ranks by: the clock, plus a surcharge on a day of
       named colours for every minute of green or cat track. c stays the clock. */
    var lean = !!(M.wantDiff || M.noRoads);
    var best = {}, pq = [{c: 0, w: 0, at: from, moves: [], dn: false}];
    best[K(from, false)] = 0;
    var guard = 0;
    function acceptable(found) {
      if (!skiHome) return found;
      var ridesDown = found.moves.some(function (mv) {
        return mv.kind === 'lift' && ((D().pods || {})[mv.pid] || {}).down;
      });
      if (!ridesDown) return skiHome;
      /* asked for a download: ride down if there is one to ride, as long as
         it is not a silly detour */
      if (dlWanted(M)) return (found.minutes <= skiHome.minutes * 1.6 + 10) ? found : skiHome;
      return (found.minutes <= skiHome.minutes * 0.8) ? found : skiHome;
    }
    while (pq.length && guard++ < 4000) {
      /* take the cheapest without re-sorting the whole queue every time */
      var mi = 0;
      for (var qi = 1; qi < pq.length; qi++) if (pq[qi].w < pq[mi].w) mi = qi;
      var cur = pq[mi]; pq.splice(mi, 1);
      if (cur.at === to && (!needDown || cur.dn)) return acceptable({minutes: cur.c, moves: cur.moves});
      var ck = K(cur.at, cur.dn);
      if (cur.w > (best[ck] === undefined ? Infinity : best[ck]) + 1e-9) continue;
      (M.ski[cur.at] || []).forEach(function (L) {
        /* WHAT AN EDGE COSTS NEVER CHANGES DURING A DAY, so it is worked out
           once per edge per mountain, not every time the search touches it.
           With the back bowls and Blue Sky open this search runs hundreds of
           thousands of times, and recomputing the pace and the colour share
           on each touch was most of a fifty-second day. */
        var ec = L.__ec;
        if (!ec || ec.M !== M) {
          var okc = ceil(M, L.runs), pm0 = 0, lw0 = 0, av0 = 0;
          if (okc) {
            var pc = M.pace(L.runs, L.minutes);
            pm0 = pc.minutes + Math.max(0, L.runs.length - 1) * D().ops.buffer.stop * M.stopScale();
            lw0 = lean ? pm0 * 2.5 * (1 - M.wantedShare(L.runs)) : 0;
            av0 = (M._avoid && L.runs.some(function (x) { return M._avoid[x]; })) ? 60 : 0;
            /* never the way across: there is always a real run to the next chair (his rule, 2026-12-19); a lift line is only used if there is truly no other way */
            if (cappedLiftLine(L.runs, M)) av0 += 60;
          }
          ec = L.__ec = {M: M, ok: okc, pm: pm0, lw: lw0, av: av0};
        }
        if (!ec.ok) return;
        var pm = ec.pm;
        var nc = cur.c + pm;
        var nw = cur.w + pm + ec.lw + ec.av;
        var lk = K(L.to, cur.dn);
        if (nw < (best[lk] === undefined ? Infinity : best[lk]) - 1e-9) {
          best[lk] = nw;
          /* B82 data: two runs he says do not join never land back to back,
             however the day happens to be stitched together. */
          var __lastSki = null;
          for (var __z = cur.moves.length - 1; __z >= 0; __z--)
            if (cur.moves[__z].kind === 'ski' && cur.moves[__z].runs && cur.moves[__z].runs.length) {
              __lastSki = cur.moves[__z].runs[cur.moves[__z].runs.length - 1]; break;
            }
          if (__lastSki && L.runs && L.runs.length) {
            var __NL = NOLINK_LIST();
            for (var __y = 0; __y < __NL.length; __y++)
              if (__NL[__y][0] === __lastSki && __NL[__y][1] === L.runs[0]) return;
          }
          pq.push({c: nc, w: nw, at: L.to, dn: (needDown && !(M._dl && M._dl.any)) ? false : cur.dn, moves: cur.moves.concat([{kind: 'ski', runs: L.runs, minutes: pm, to: L.to}])});
        }
      });
      (M.board[cur.at] || []).forEach(function (pid) {
        /* a ride down he did not ask for is not a way to get anywhere --
           unless there is no way to ski there at all (early season, when the
           bottom of the mountain has no snow and the gondola is the way off) */
        if (((D().pods || {})[pid] || {}).down && !dlOK(M, pid)) return;
        if (M._noLift && pid === M._noLift) return;
        /* Little Eagle, Gopher Hill and the carpets are not a way round the
           mountain for anyone past a beginner */
        if (M.band >= 2 && D().ops.beginner_only_lifts.indexOf(pid) >= 0) return;
        /* A LIFT THAT IS NOT OPEN YET IS A WAIT, NOT A DEAD END. Asked to
           start at 8:30 from Golden Peak, every way up the mountain was
           "impossible" until the chairs opened, so whole areas (the front
           side, Lionshead) were thrown out of the day. Now you wait for the
           first chair. */
        var bt = t + cur.c;
        if (bt < M.opens(pid)) bt = M.opens(pid);
        if (bt > M.closes(pid)) return;
        var r = M.ride(pid, bt), top = M.topOf(pid);
        if (!top) return;
        var nc = r.top - t, nw = cur.w + (r.top - t - cur.c);
        // THE WAY OUT OF A BASE IS HIS CALL. Gondola One out of Vail Village,
        // Eagle Bahn or Born Free out of Lionshead, Riva Bahn out of Golden
        // Peak. Only at that base, and graded by his order.
        // FORCED MEANS FORCED. A head start was not enough, because a 1,517 ft
        // ride can never win a race against a 188 ft one.
        if (prefer && prefer.length && cur.at === preferAt && prefer.indexOf(pid) < 0) return;
        /* the ride down he asked for: at the end of the day it has to be the
           LAST move, into the base; #6 to its mid station does not count */
        var isDl = !!((D().pods || {})[pid] || {}).down && pid !== 'p6dm';
        var ndn = (needDown && !(M._dl && M._dl.any)) ? isDl : (cur.dn || isDl), tk = K(top, ndn);
        if (nw < (best[tk] === undefined ? Infinity : best[tk]) - 1e-9) {
          best[tk] = nw;
          pq.push({c: nc, w: nw, at: top, dn: ndn, moves: cur.moves.concat([{kind: 'lift', pid: pid, minutes: nc - cur.c, to: top, rise: r.rise}])});
        }
      });
    }
        return undefined;
      })(__tries[__ti]);
      if (__got) return __got;
    }
    return skiHome || null;
  }

  function ceil(M, runs) {
    for (var i = 0; i < runs.length; i++) {
      var d = C.diffOf(runs[i]);
      if (d && (C.BAND[d] || 9) > M.band) return false;
    }
    return true;
  }

  // -------------------------------------------------------------- ordering
  function permutations(a) {
    if (a.length <= 1) return [a.slice()];
    var out = [];
    a.forEach(function (x, i) {
      var rest = a.slice(0, i).concat(a.slice(i + 1));
      permutations(rest).forEach(function (p) { out.push([x].concat(p)); });
    });
    return out;
  }

  // ORDER-03's three structural laws are not preferences, they are forced by
  // in-degree, and hand-ordering keeps failing on exactly these three: #16's
  // only predecessor is 6m, #22's is #21, and Blue Sky locks 37 then 38 then 39.
  function orders(lifts) {
    var laws = D().ops.structural_laws, lock = D().ops.blue_sky_lock;
    return permutations(lifts).filter(function (perm) {
      for (var i = 0; i < laws.length; i++) {
        var a = laws[i][0], b = laws[i][1];
        if (perm.indexOf(b) >= 0 && (perm.indexOf(a) < 0 || perm.indexOf(a) !== perm.indexOf(b) - 1)) return false;
      }
      var bs = perm.filter(function (p) { return lock.indexOf(p) >= 0; });
      for (var j = 1; j < bs.length; j++)
        if (lock.indexOf(bs[j]) < lock.indexOf(bs[j - 1])) return false;
      return true;
    });
  }

  // A CUL-DE-SAC IS ORDERED INSIDE ITS NEIGHBOUR (ORDER-07). Cascade's base
  // only leaves by riding #20 and #20 only reaches Lionshead, so Cascade is
  // visited DURING the Lionshead sweep with an unridden Lionshead lift left to
  // climb out on. Bonus lifts are filtered BEFORE any permutation, or Golden
  // Peak becomes unsolvable (#16 needs 6m) and the search returns nothing.
  function orderingGroups(liftSet) {
    var A = AREAS(), groups = {};
    for (var a in A) {
      var got = A[a].filter(function (p) { return liftSet[p]; });
      if (got.length) groups[a] = got;
    }
    var sac = D().ops.cul_de_sac;
    for (var s in sac) {
      var host = sac[s];
      if (groups[s] && groups[host]) {
        groups[host + ' & ' + s] = groups[host].concat(groups[s]);
        delete groups[host]; delete groups[s];
      }
    }
    return groups;
  }

  // ------------------------------------------------------------------ laps
  /* the day so far is shared by every branch of the search and never edited,
     so its counts are worked out once and kept on it; only the few rows of
     the branch being tried are counted each time */
  function seenPlus(base, extra) {
    var b = base.__sp;
    if (!b || base.__spn !== base.length) { b = seenPaths(base); try { base.__sp = b; base.__spn = base.length; } catch (e) {} }
    var out = {};
    for (var k in b) out[k] = b[k];
    if (extra.length) {
      var e = seenPaths(extra);
      for (var k2 in e) out[k2] = (out[k2] || 0) + e[k2];
    }
    return out;
  }
  function seenPaths(rows) {
    /* COUNT WHAT THE CARD WILL SHOW. A trip across the mountain comes out of
       the search one leg per row and is only joined into one descent at the
       end, so "Cub's Way > Bwana (top) > Pride" skied as a way across was
       counted as three different one-run rows and never matched the lap of
       the same line. That is how one line reached four and five in a day
       past his ceiling of three. Join first, then count. */
    var out = {}, cur = null;
    function flush() { if (cur) { var k = cur.join('>'); out[k] = (out[k] || 0) + 1; } cur = null; }
    rows.forEach(function (r) {
      if (r.kind === 'ski') {
        if (!cur) cur = [];
        r.runs.forEach(function (x) { if (!cur.length || cur[cur.length - 1] !== x) cur.push(x); });
      } else flush();
    });
    flush();
    return out;
  }

  /* ------------------------------------------------------------- likes
     ONE SCORE FOR "HE WOULD RATHER SKI THIS". It used to be a yes/no on runs
     he named. Now it carries everything that makes one way down better than
     another for this person on this day:
       runs named in the message ........................ 3
       runs he kept asking for or thumbed up before ..... his learned score
       today's groomers, on a Groom Report day .......... up to 2
       ungroomed bumps and trees, on a powder day ....... up to 1.5, Forever more
       spring only: hard ungroomed snow before it softens, scaled by how
       exposed the bowl is (his west-to-east numbers) and by how much firm
       snow this skier minds. Groomers, cat tracks and the panoramic line are
       exempt, and in winter the curve is flat, exactly as he described it. */
  var SEV = {'17': 7, '5': 7, '9': 5, '36': 5, '21': 5, '22': 1};
  var TOL = {1: 1.2, 2: 1.0, 3: 0.5, 4: 0.22};
  var BRUTAL = {'Forever': 1, 'Sun Down Bowl': 1};
  var STARPOW = {'Forever': 1, 'WFO': 1};
  var SCENIC = {'Ptarmigan Ridge': 1, 'O.S.': 1, 'Sun Down Catwalk': 1};
  function firmAt(t) {
    if (t == null) return 0;
    if (t < 600) return 1.0; if (t < 660) return 0.72; if (t < 720) return 0.40;
    if (t < 780) return 0.24; if (t < 810) return 0.10; return -0.28;
  }
  function isSpring(dateStr) {
    var m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return false;
    var mo = +m[2], dy = +m[3];
    return (mo === 3 && dy >= 8) || mo === 4 || mo === 5 || mo === 6;
  }
  function likeSetup(M, req) {
    var W = {}, any = false;
    (req.favRuns || []).forEach(function (r) { W[r] = 3; any = true; });
    var lr = req.likeRuns || {};
    Object.keys(lr).forEach(function (r) { if ((W[r] || 0) < lr[r]) { W[r] = lr[r]; any = true; } });
    M._wt = W;
    M._groomed = {};
    (req.groomedRuns || []).forEach(function (r) { if (String((D().runs || {})[r] || '').indexOf('road') !== 0) M._groomed[r] = 1; });
    M._groomFocus = req.groomFocus || null;
    M._lapAllDay = !!req.lapAllDay;
    /* a grooming report he tied to the morning (or first thing, or the
       afternoon) only pulls on the chairs of the areas he named with it */
    M._groomLifts = null;
    if (req.groomFocus && req.groomOrder && req.order && req.order[req.groomOrder] && (req.order[req.groomOrder].areas || []).length) {
      M._groomLifts = {};
      req.order[req.groomOrder].areas.forEach(function (a) { (AREAS()[a] || []).forEach(function (p) { M._groomLifts[p] = 1; }); });
    }
    M._powder = !!req.powder;
    M._spring = isSpring(req.date) && !req.powder;
    M._cap = req.repeatCap || 3;
    M._hasFav = any || !!M._groomFocus || M._powder || M._spring;
    var R = D().runs || {}, T = D().tags || {}, LN = D().liftnum || {};
    M.likeOf = function (runs, t, pid) {
      if (!runs || !runs.length) return 0;
      var best = 0, n = 0, groom = 0, pow = 0, star = 0, hard = 0, brutal = 0;
      runs.forEach(function (r) {
        var w = W[r] || 0;
        if (w > best) best = w;
        var d = String(R[r] || '');
        if (d.indexOf('road') === 0 || SCENIC[r]) return;
        n++;
        if (M._groomed[r]) { groom++; return; }
        var tg = T[r] || {};
        var rough = d === 'most' || d === 'extreme' || tg.bumps || tg.trees || tg.south;
        if (rough) { pow++; hard++; if (STARPOW[r]) star = 1; if (BRUTAL[r]) brutal = 1; }
      });
      var v = best;
      if (!n) return v;
      if (M._groomFocus && (!M._groomLifts || M._groomLifts[pid])) v += 2 * groom / n;
      if (M._powder) {
        v += 1.5 * pow / n + star * 1.5;
        /* his powder rule: the back bowls are THE thing, Sun Down most of all */
        var num = String(LN[pid] || '');
        if (num === '17') v += 1.5; else if (SEV[num] || /^3[789]$/.test(num)) v += 1;
      }
      if (M._spring && hard) {
        var sev = SEV[String(LN[pid] || '')] || 4;
        v -= firmAt(t) * (sev / 7) * (TOL[M.band || 4] || 1) * 3 * (hard / n) * (brutal ? 1.7 : 1);
      }
      return v;
    };
  }

  /* LIFT LINES. His rule (2026-12-19): skiing under a chair is a real run
     and stays on the mountain, but it is not something to steer people into.
     The ones that are just part of how a run is skied are free: Chair 11
     Line off N. or S. Rim, Chair 10 Line after Highline, Pete's line (39) on a
     powder day, and the green Chair 15 Line on Little Eagle. Every other
     lift line is a CAPPED one: at most two descents a day carry one (four on
     a powder day, no limit when he names it), and it is never the default
     way across the mountain. */
  function cappedLiftLine(runs, M) {
    for (var i = 0; i < runs.length; i++) {
      var r = runs[i], m = /^(?:Chair|Carpet) (\d+) Line/.exec(r);
      if (!m) continue;
      var prev = runs[i - 1] || '';
      if (m[1] === '11' && /^(N\.|S\.) Rim$/.test(prev)) continue;
      if (m[1] === '10' && /^Highline/.test(prev)) continue;
      if (m[1] === '39' && M && M._powder) continue;
      if (m[1] === '15') continue;
      if (M && M._fav && M._fav[r]) continue;
      return true;
    }
    return false;
  }
  function lapOptions(M, node, t, used, cap, relax) {
    var L1 = D().ops.lap_tier['1'], L2 = D().ops.lap_tier['2'], out = [];
    (M.board[node] || []).forEach(function (pid) {
      var tier = L1.indexOf(pid) >= 0 ? 1 : (L2.indexOf(pid) >= 0 ? 2 : 0);
      if (!tier) return;
      if (t < M.opens(pid) || t > M.closes(pid)) return;
      var top = M.topOf(pid);
      M.lapLines(top, node).forEach(function (back) {
        if (M._avoid && back.runs.some(function (x) { return M._avoid[x]; })) return;
        /* a chair he asked to lap repeats its lines as often as the day needs */
        if (!relax && (used[back.sig] || 0) >= (M.lapLifts && M.lapLifts[pid] ? 99 : (M._cap || 3))) return;
        /* lift lines: two a day at most, see cappedLiftLine */
        if (!relax && cappedLiftLine(back.runs, M)) {
          var lim = M._powder ? 4 : 2, n0 = 0;
          for (var sg in used) if (cappedLiftLine(sg.split('>'), M)) n0 += used[sg];
          if (n0 >= lim) return;
        }
        var r = M.ride(pid, t);
        out.push({pid: pid, minutes: (r.top - t) + back.minutes, rise: r.rise,
                  runs: back.runs, sig: back.sig, queue: r.queue, tier: tier,
                  back: back.minutes});
      });
    });
    // best vertical per minute, tier 1 ahead of tier 2, fresh lines ahead of
    // ones already skied: novelty is 5 of 5 on his taste dial
    /* A STYLE OUTRANKS EVERYTHING BUT THE SKILL BAND. If he asked for a tree
       day, the tree laps go first; novelty and vertical-per-minute then order
       what is left, exactly as before. Scored in thirds so two laps that are
       much the same still fall back to the old ordering instead of chasing
       one extra tagged run. With no style asked for, styleOf returns 0 for
       everything and this sort is the old sort. */
    var band3 = function (L) { return Math.round(M.styleOf(L.runs) * 3); };
    out.sort(function (a, b) {
      /* When a style is asked for it OUTRANKS tier. Tier prefers the gentler
         leg, which is right for a plain day and wrong for a black day: it was
         quietly cancelling the very thing he asked for. Ability is already a
         hard filter elsewhere, so nothing unsafe gets through here. */
      if (M.hasLapLifts) {
        var la = M.lapLifts[a.pid] ? 0 : 1, lb = M.lapLifts[b.pid] ? 0 : 1;
        if (la !== lb) return la - lb;
      }
      if (M.styleSet) {
        var sa = band3(a), sb = band3(b);
        if (sa !== sb) return sb - sa;
      }
      /* THE COLOURS HE ASKED FOR PICK THE LAP. On a blues-and-blacks day the
         laps with his colours go first, and with blacks asked for a black
         lap outranks a blue one; then the usual order. */
      /* WHAT HE LIKES GOES FIRST: runs he named, runs he has kept and
         thumbed up before, today's groomers on a Groom Report day, powder
         on a powder day, and in spring the soft side of the clock. One
         score, bucketed so near-equal laps fall back to the usual order. */
      if (M._hasFav) {
        var fa = Math.round(M.likeOf(a.runs, t, a.pid) * 2);
        var fb = Math.round(M.likeOf(b.runs, t, b.pid) * 2);
        if (fa !== fb) return fb - fa;
      }
      if (M.wantDiff) {
        var ca = Math.round((M.wantedShare(a.runs) - 0.5 * M.blueTax(a.runs)) * 4);
        var cb = Math.round((M.wantedShare(b.runs) - 0.5 * M.blueTax(b.runs)) * 4);
        if (ca !== cb) return cb - ca;
      }
      return (a.tier - b.tier) ||
             ((used[a.sig] || 0) - (used[b.sig] || 0)) ||
             (b.rise / Math.max(b.minutes, 1) - a.rise / Math.max(a.minutes, 1));
    });
    return out;
  }

  // Fill the time between here and the next commitment with laps, rather than
  // standing in a line early or arriving at lunch an hour before you wanted it.
  // This is what turns a sweep into a day.
  /* HOW MANY TIMES ONE LIFT CAN BE LAPPED IN A DAY.
     The cap used to be per stretch, so a lift could take three laps before
     lunch and three more after. Golden Peak T-bar came out with six, which
     is not a day anyone skis. His words: "No one is doing ten laps on the
     t-bar if it's even open." The cap now runs across the whole day and
     scales with how much the lift actually climbs, because a 683ft beginner
     lift and a 2,000ft gondola are not the same proposition. A low band gets
     one more, since learning really does mean lapping the same small lift. */
  function liftDayCap(M, pid) {
    var pod = (D().pods || {})[pid] || {};
    var rise = +pod.rise || 0;
    var cap = rise < 400 ? 2 : (rise < 900 ? 3 : 4);
    if (M.band <= 2) cap += 1;
    /* A LIFT HE NAMED IS A LIFT HE WANTS TO LAP. The cap is there to stop a
       day doing ten laps on the t-bar nobody asked for; it should not stop a
       day doing what he did ask for. */
    if (M.lapLifts && M.lapLifts[pid]) cap = Math.max(cap, M._lapAllDay ? 60 : 12);
    if (M._capOv && M._capOv[pid]) cap = Math.max(cap, M._capOv[pid]);
    return cap;
  }
  function lapsSoFar(used, pid) { return used['__lift:' + pid] || 0; }

  /* HOW MANY TIMES THE LINE JUST SKIED HAS BEEN SKIED BACK TO BACK.
     His rule, 2026-12-16: "two of the exact same path down is probably the
     max... you can return back to it later, but back to back that probably
     needs to be the max." Three in a row reads as a stuck record even when
     the run is a good one, and the day already carries a cap of three for
     the whole day, which is his ceiling. This is only about consecutive. */
  function tailRepeat(rows) {
    var last = null, n = 0, i, k;
    for (i = rows.length - 1; i >= 0; i--) {
      if (rows[i].kind !== 'ski') continue;
      k = rows[i].runs.join('>');
      if (last === null) { last = k; n = 1; }
      else if (k === last) n++;
      else break;
    }
    return {sig: last, n: n};
  }

  /* The lap list, with the variety rules let go one tier at a time rather
     than leaving a skier standing at the bottom of the only open chair. */
  /* HOW MANY RIDES IN A ROW ON THE SAME CHAIR the day ends with */
  function chairStreak(rows) {
    var pid = null, n = 0;
    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      if (r.kind === 'lunch') break;
      if (r.kind !== 'lift') continue;
      if (pid === null) { pid = r.pid; n = 1; } else if (r.pid === pid) n++; else break;
    }
    return {pid: pid, n: n};
  }
  /* SPRINKLE SOMETHING ELSE IN. His call (2026-12-20): six straight laps on
     one chair "feels very repetitive", so after three rides in a row on one
     chair the next lap is on a different one nearby (a Wildwood or a
     Mountain Top lap) before coming back. Only on a mountain with more than
     a handful of chairs open. */
  var STREAK_MAX = 3, STREAK_LIM = STREAK_MAX;
  function pickable(M, here, clock, used, runsOf, liftCap, btb, streak) {
    return lapOptions(M, here, clock, used).filter(function (L) {
      return !(streak && streak.n >= STREAK_LIM && L.pid === streak.pid && !thinMountain(M) && !(M.lapLifts && M.lapLifts[L.pid]) && !(M._capOv && M._capOv[L.pid] >= 12)) &&
             !(btb.n >= 2 && L.runs.join('>') === btb.sig && !(M._lapAllDay && M.lapLifts && M.lapLifts[L.pid])) &&
             ((runsOf[L.pid] || 0) < liftCap || (M._lapAllDay && M.lapLifts && M.lapLifts[L.pid])) &&
             lapsSoFar(used, L.pid) < liftDayCap(M, L.pid);
    });
  }

  /* ONLY WHEN THERE IS NOWHERE ELSE TO GO. Letting go of the variety rules
     the moment a node ran dry meant the day lapped the same line five times
     over rather than riding to the next chair, so this is reached only after
     the search for somewhere else to ski has come back with nothing. */
  /* IS THIS AN EARLY SEASON MOUNTAIN? Counting the chairs you can actually
     lap. With the hill open this is twenty-odd and nothing below ever
     relaxes, so a normal day is untouched; in the first weeks of the season
     it is two or three and the variety rules have to give. */
  function thinMountain(M) {
    var L1 = D().ops.lap_tier['1'], L2 = D().ops.lap_tier['2'], seen = {}, n = 0;
    Object.keys(M.board || {}).forEach(function (nd) {
      (M.board[nd] || []).forEach(function (pid) {
        if (seen[pid]) return;
        if (L1.indexOf(pid) < 0 && L2.indexOf(pid) < 0) return;
        seen[pid] = 1; n++;
      });
    });
    return n <= 4;
  }

  function pickableRelaxed(M, here, clock, used, runsOf, liftCap) {
    /* THREE OF THE SAME LINE IN A DAY IS THE CEILING AND IT DOES NOT MOVE.
       It is his own rule and his own audit fails a day that breaks it, so
       what gives way here is the two-in-a-row rule and the per-lift count,
       never the three. A day on one chair therefore gets shorter rather
       than turning into the same line ten times over. */
    var tiers = [
      function (L) { return (runsOf[L.pid] || 0) < liftCap &&
                            lapsSoFar(used, L.pid) < liftDayCap(M, L.pid); },
      function (L) { return (runsOf[L.pid] || 0) < liftCap; },
      function () { return true; }
    ];
    for (var i = 0; i < tiers.length; i++) {
      var out = lapOptions(M, here, clock, used).filter(tiers[i]);
      if (out.length) return out;
    }
    return [];
  }

  function stretch(M, node, clock, until, used, rows, rise, returnTo, liftCap, pack) {
    liftCap = liftCap || 3;
    // The fill was lapping every spare minute, which is the all-out day his own
    // benchmark puts at 48,000 to 54,000 ft. A pin still gets the whole gap,
    // because a pin outranks taste (ORDER-06).
    var share = pack ? 1 : ((D().ops.fill_share || {})[String(M.band)] || 1);
    if (share < 1 && until > clock) until = clock + (until - clock) * share;
    var here = node, runsOf = {}, guard = 0;
    while (guard++ < 60) {
      /* VARIETY BENDS, IT DOES NOT SNAP. His rule, 2026-12-16: "that repeat
         rule is going to have to break whenever there's only so much open in
         the season, like the first couple of weeks when it's one run open
         essentially. Don't just completely forget how to work."
         So the caps are preferences, tried hardest first and let go one at a
         time, and only when the alternative is standing still: first the two
         in a row, then the three in a day, then the per-lift count. With a
         mountain's worth of terrain open, nothing past the first tier is ever
         reached and the day looks exactly as it did. */
      var btb = tailRepeat(rows);
      var stk = chairStreak(rows);
      var avail = pickable(M, here, clock, used, runsOf, liftCap, btb, stk);
      if (!avail.length) {
        // IF THERE IS NOTHING TO LAP WHERE YOU STAND, GO WHERE THERE IS. Two
        // Elk sits on top of Sourdough and no lift boards there, so a fill that
        // can only lap its own spot gives up at lunch.
        var best = null;
        for (var nd in M.board) {
          if (nd === here) continue;
          var tr = travel(M, here, nd, clock);
          if (!tr || !tr.moves.length) continue;
          if (!pickable(M, nd, clock + tr.minutes, used, runsOf, liftCap, btb, stk).length) continue;
          var back = 0;
          if (returnTo) {
            /* back by skiing if it can, otherwise with a ride (a Mountain
               Top lap that ends back at Northwoods is still a way back) */
            var rb = M.hop(nd, returnTo) || travel(M, nd, returnTo, clock + tr.minutes);
            if (!rb) continue;
            back = rb.minutes;
          }
          if (clock + tr.minutes + back > until) continue;
          if (!best || tr.minutes < best.m) best = {m: tr.minutes, nd: nd, moves: tr.moves};
        }
        if (!best) {
          /* nowhere else to ski: on a thin mountain the caps give way */
          if (!thinMountain(M)) break;
          avail = pickableRelaxed(M, here, clock, used, runsOf, liftCap);
          if (!avail.length) break;
          var placedR = false;
          for (var ri = 0; ri < avail.length; ri++) {
            var LR = avail[ri];
            if (clock + LR.minutes > until) continue;
            runsOf[LR.pid] = (runsOf[LR.pid] || 0) + 1;
            used['__lift:' + LR.pid] = lapsSoFar(used, LR.pid) + 1;
            rows.push({kind: 'lift', pid: LR.pid, at: clock, rise: LR.rise, queue: LR.queue, lap: true});
            clock += LR.minutes - LR.back;
            rows.push({kind: 'ski', runs: LR.runs, at: clock});
            clock += LR.back;
            rise += LR.rise;
            used[LR.sig] = (used[LR.sig] || 0) + 1;
            placedR = true;
            break;
          }
          if (!placedR) break;
          continue;
        }
        best.moves.forEach(function (mv) {
          if (mv.kind === 'lift') { rows.push({kind: 'lift', pid: mv.pid, at: clock, rise: mv.rise, access: true}); rise += mv.rise; }
          else rows.push({kind: 'ski', runs: mv.runs, at: clock});
          clock += mv.minutes;
        });
        here = best.nd;
        btb = tailRepeat(rows);
        avail = pickable(M, here, clock, used, runsOf, liftCap, btb);
      }
      var placed = false;
      for (var i = 0; i < avail.length; i++) {
        var L = avail[i];
        if (clock + L.minutes <= until) {
          runsOf[L.pid] = (runsOf[L.pid] || 0) + 1;
          used['__lift:' + L.pid] = lapsSoFar(used, L.pid) + 1;
          rows.push({kind: 'lift', pid: L.pid, at: clock, rise: L.rise, queue: L.queue, lap: true});
          clock += L.minutes - L.back;
          rows.push({kind: 'ski', runs: L.runs, at: clock});
          clock += L.back;
          rise += L.rise;
          used[L.sig] = (used[L.sig] || 0) + 1;
          placed = true;
          break;
        }
      }
      if (!placed) break;
    }
    if (returnTo && here !== returnTo) {
      var b = M.hop(here, returnTo);
      if (b) {
        if (b.runs.length) rows.push({kind: 'ski', runs: b.runs, at: clock});
        clock += b.minutes;
        here = returnTo;
      } else {
        var bt = travel(M, here, returnTo, clock);
        if (bt) {
          bt.moves.forEach(function (mv) {
            if (mv.kind === 'lift') { rows.push({kind: 'lift', pid: mv.pid, at: clock, rise: mv.rise, access: true}); rise += mv.rise; }
            else rows.push({kind: 'ski', runs: mv.runs, at: clock});
            clock += mv.minutes;
          });
          here = returnTo;
        }
      }
    }
    return {clock: clock, rise: rise, node: here};
  }

  // ------------------------------------------------------------------ walk
  function walkArea(M, startNode, t, seq, pins, state) {
    var rows = [], node = startNode, clock = t, rise = 0, B = D().ops.buffer;
    for (var i = 0; i < seq.length; i++) {
      var pid = seq[i], bn = M.boardOf[pid];
      if (!bn) return null;
      /* the time he gave this area is used up: the rest of its chairs wait */
      if (state.am && state.am.left <= 0 && clock >= state.am.until - 5 && i > 0) continue;
      if (node !== bn) {
        var cnt = seenPlus(state.allRows || [], rows), spent = {};
        for (var k in cnt) if (cnt[k] >= 3) spent[k] = 1;
        // A LIFT A SKIER CANNOT REACH DROPS OUT, IT DOES NOT KILL THE DAY.
        // Pride #26 is in the Lionshead area and a beginner cannot legally get
        // to its base, so one unreachable chair meant no beginner day at all.
        if (!travel(M, node, bn, clock)) {
          (state.dropped = state.dropped || []).push(pid);
          continue;
        }
        // The forced exit governs the ride OUT of lunch and nothing after it.
        var xp = state.exitUsed ? null : state.exitPref;
        var tr = travel(M, node, bn, clock, spent, xp, state.exitAt);
        if (xp && xp.length && tr && tr.moves.some(function (m) { return m.kind === 'lift'; }))
          state.exitUsed = true;
        if (!tr) return null;
        tr.moves.forEach(function (mv) {
          if (mv.kind === 'lift') { rows.push({kind: 'lift', pid: mv.pid, at: clock, rise: mv.rise, access: true}); rise += mv.rise; }
          else rows.push({kind: 'ski', runs: mv.runs, at: clock});
          clock += mv.minutes;
        });
        node = bn;
      }
      if (clock < M.opens(pid)) clock = M.opens(pid);
      // THE LUNCH WINDOW, his rule: five minutes either side for a walk-in, and
      // no late side at all anywhere that takes a reservation ("you gotta be
      // early if not on time"). If riding now would sit you down too early, lap
      // where you stand until it is time.
      /* LUNCH AND BREAKS ARE STOPS, IN TIME ORDER. Whichever one is next is
         the one this chair can serve. */
      var cs0 = (pins.stops || [])[state.si || 0];
      var lv = cs0 ? [cs0.venue, cs0.want] : null;
      if (lv && !state.lunchDone && D().ops.venues[lv[0]].ride.indexOf(pid) >= 0) {
        var W = D().ops.lunch_window;
        var late = D().ops.venues[lv[0]].reservation ? W.reservation_late : W.walkin_late;
        var rideLen = M.queue(pid, clock) + B.load + M.rideMin(pid) + B.unload;
        var want = lv[1] - rideLen;
        if (clock < want - late) {
          var cnt2 = seenPlus(state.allRows || [], rows);
          // A PIN OUTRANKS LAP VARIETY (ORDER-06). The three-per-PATH cap still
          // holds, so six laps means six different lines.
          STREAK_LIM = STREAK_MAX - 1;
          var st;
          try { st = stretch(M, bn, clock, want, cnt2, rows, 0, bn, 6, true); }
          finally { STREAK_LIM = STREAK_MAX; }
          clock = st.clock;
          state.riseExtra = (state.riseExtra || 0) + st.rise;
        }
      }
      if (state.am && state.am.left > 0 && (state.am.pm || !(state.lunchDone && (pins.stops || []).length)) && clock < state.am.until - 12) {
        var wA = state.am.w ? state.am.w(pid) : 1;
        var shareA = (state.am.until - clock) * wA / state.am.left;
        /* a pod he named takes the time, the others in its area only bleed
           in: about twenty minutes each */
        if (state.am.named && state.am.named.length) {
          var oth = state.am.othersLeft || 0;
          if (wA > 1) shareA = (state.am.until - clock) - 20 * oth;
          else { shareA = Math.min(20, state.am.until - clock); state.am.othersLeft = Math.max(0, oth - 1); }
        }
        if (shareA > 12) {
          var cntA = seenPlus(state.allRows || [], rows);
          /* the walk rides this chair once more right after, so the laps
             here stop one short of three in a row */
          STREAK_LIM = STREAK_MAX - 1;
          var stA;
          try { stA = stretch(M, bn, clock, clock + shareA - 8, cntA, rows, 0, bn, (wA > 1 || (M._capOv && M._capOv[pid] >= 12)) ? 40 : 6, true); }
          finally { STREAK_LIM = STREAK_MAX; }
          clock = stA.clock;
          state.riseExtra = (state.riseExtra || 0) + stA.rise;
        }
        state.am.left -= wA;
      }
      if (clock > M.closes(pid)) { if (state.am) continue; return null; }
      var r = M.ride(pid, clock);
      rows.push({kind: 'lift', pid: pid, at: clock, rise: r.rise, queue: r.queue});
      rise += r.rise;
      clock = r.top;
      node = M.topOf(pid);
      // THE LUNCH PAUSE GOES INSIDE THE CLOCK DURING THE SEARCH. Tracking only
      // when #14 gets ridden reported 2:48pm on a day that finished 3:34pm and
      // would have failed the Blue Sky closes once 40 minutes went in.
      /* still well before the window after the stretch: this chair is not
         lunch, keep skiing and eat on a later ride up (see eatAt) */
      var Wl = D().ops.lunch_window, lvv = lv && D().ops.venues[lv[0]];
      var tooSoon = lv && lvv && clock < lv[1] - (lvv.reservation ? Wl.reservation_early : Wl.walkin_early) - 30;
      if (lv && !state.lunchDone && !tooSoon && lvv.ride.indexOf(pid) >= 0) {
        markStop(pins, state, clock);
        rows.push({kind: 'lunch', venue: lv[0], at: clock, stop: cs0.kind, min: cs0.min});
        clock += cs0.min;
      }
    }
    return {rows: rows, clock: clock, node: node, rise: rise + (state.riseExtra || 0),
            dropped: state.dropped || []};
  }

  // A DESCENT IS ONE CHAIN. The search emits one row per atomic leg, so Post
  // Road came out as three rows at the same minute and read as three repeats of
  // a run skied once. Flap Jack / Flap Jack is the same artifact inside a chain.
  function tidy(rows) {
    var out = [];
    rows.forEach(function (r) {
      if (r.kind === 'ski' && out.length && out[out.length - 1].kind === 'ski') {
        var prev = out[out.length - 1], runs = prev.runs.slice();
        r.runs.forEach(function (x) { if (!runs.length || runs[runs.length - 1] !== x) runs.push(x); });
        prev.runs = runs;
        return;
      }
      if (r.kind === 'ski') {
        var runs2 = [];
        r.runs.forEach(function (x) { if (!runs2.length || runs2[runs2.length - 1] !== x) runs2.push(x); });
        r = Object.assign({}, r, {runs: runs2});
      }
      out.push(Object.assign({}, r));
    });
    return out;
  }

  // Ski to the door and eat. For the venues no lift rides you to: a village
  // base, the Dawg Haus, Mid-Vail. A walk-in gets five minutes either side and
  // you sit down when you get there; anywhere that takes a reservation, and
  // anything at the bottom of a village, gets no late side at all, so if you
  // would arrive early you lap on the way rather than stand at the door.
  /* one stop done: the next one in time order becomes the live one */
  function markStop(pins, state, at) {
    var k = state.si || 0, sp = pins.stops[k];
    state.stopAt = (state.stopAt || []).concat([at]);
    if (sp.kind === 'lunch') state.lunchAt = at;
    state.si = k + 1;
    state.lunchDone = state.si >= pins.stops.length;
  }

  function eatAt(M, node, clock, pins, state, k) {
    if (k === undefined) k = state.si || 0;
    /* this stop already happened on a chair earlier in the day */
    if ((state.si || 0) > k) return {rows: [], clock: clock, node: node, rise: 0};
    /* an earlier stop has not happened yet: stops go in time order */
    if ((state.si || 0) < k) return null;
    var sp = pins.stops[k];
    var venue = sp.venue, want = sp.want;
    var dest = D().ops.venues[venue].node;
    if (!dest) return null;
    var rows = [], c = clock, rise = 0;
    M._purpose = 'lunch';
    var tr = travel(M, node, dest, c);
    M._purpose = null;
    if (!tr) return null;
    var rideIn = tr.moves.reduce(function (a, m) { return a + m.minutes; }, 0);
    var W = D().ops.lunch_window;
    var late = D().ops.venues[venue].reservation ? W.reservation_late : W.walkin_late;
    if (c + rideIn < want - late) {
      var st = stretch(M, node, c, want - rideIn, seenPlus(state.allRows || [], []),
                       rows, 0, node, 6, true);
      c = st.clock; rise += st.rise; node = st.node;
      M._purpose = 'lunch';
      tr = travel(M, node, dest, c);
      M._purpose = null;
      if (!tr) return null;
    }
    /* TOO EARLY IS NOT LUNCH. A beginner at Eagle's Nest by 9:40 with
       nothing to lap up there sat down to "lunch" at 10:02 when he asked for
       noon. Arriving more than half an hour before the window opens is
       turned down here, so the sweep has to put other skiing first. */
    var arrive = c + tr.moves.reduce(function (a, m) { return a + m.minutes; }, 0);
    var Wn = D().ops.lunch_window, earlyOk = D().ops.venues[venue].reservation ? Wn.reservation_early : Wn.walkin_early;
    if (arrive < want - earlyOk - 30) return null;
    tr.moves.forEach(function (mv) {
      if (mv.kind === 'lift') { rows.push({kind: 'lift', pid: mv.pid, at: c, rise: mv.rise, access: true}); rise += mv.rise; }
      else rows.push({kind: 'ski', runs: mv.runs, at: c});
      c += mv.minutes;
    });
    markStop(pins, state, c);
    rows.push({kind: 'lunch', venue: venue, at: c, stop: sp.kind, min: sp.min});
    c += sp.min;
    state.exitAt = dest;
    // Gopher Hill is in the list for a beginner and out of it for everybody
    // else, the same shape as his Wapiti #24 rule. Two Elk has no exit rule at
    // all: his words, after lunch you can ride literally anything.
    var ek = M.band <= 2 ? 'exit_beginner' : 'exit';
    state.exitPref = D().ops.venues[venue][ek] || D().ops.venues[venue].exit || [];
    state.exitUsed = false;
    return {rows: rows, clock: c, node: dest, rise: rise};
  }

  function mountainFor(req) {
    var M = mountainBare(req);
    M._dl = req.download || null;
    M._fav = {};
    (req.favRuns || []).forEach(function (r) { M._fav[r] = 1; });
    likeSetup(M, req);
    M._capOv = req.liftCapOverride || null;
    M._avoid = {};
    (req.avoidRuns || []).forEach(function (r) { M._avoid[r] = 1; });
    return M;
  }
  function mountainBare(req) {
    return new C.Mountain({band: req.band || 4, powder: !!req.powder,
                            season: req.season || 'late',
                            closedLifts: req.closedLifts || [],
                            closedRuns: req.closedRuns || [],
                            openOnly: req.openOnly || null,
                            liveWaits: req.liveWaits || null,
                            liveHours: req.liveHours || null,
                            liveAt: (typeof req.liveAt === 'number') ? req.liveAt : null,
                            style: req.style || null,
                            lapLifts: req.lapLifts || [],
                            wantRuns: req.wantRuns || [],
                            groomedRuns: req.groomedRuns || [],
                            wantDiff: req.wantDiff || defaultColours(req.band || 4), noRoads: !!req.noRoads});
  }
  function buildOnce(req) {
    var M = new C.Mountain({band: req.band || 4, powder: !!req.powder,
                            season: req.season || 'late',
                            closedLifts: req.closedLifts || [],
                            closedRuns: req.closedRuns || [],
                            openOnly: req.openOnly || null,
                            liveWaits: req.liveWaits || null,
                            liveHours: req.liveHours || null,
                            liveAt: (typeof req.liveAt === 'number') ? req.liveAt : null,
                            style: req.style || null,
                            lapLifts: req.lapLifts || [],
                            wantRuns: req.wantRuns || [],
                            groomedRuns: req.groomedRuns || [],
                            wantDiff: req.wantDiff || defaultColours(req.band || 4), noRoads: !!req.noRoads});
    M._dl = req.download || null;
    /* RUNS HE NAMED ("more Northstar runs"). A lap preference and a reward in
       the day's score, nothing more: they do not reroute every trip across
       the mountain, which is what treating them as a style did, and that
       cost the lunch time and, in the end, the Northstar laps themselves. */
    M._fav = {};
    (req.favRuns || []).forEach(function (r) { M._fav[r] = 1; });
    likeSetup(M, req);
    M._capOv = req.liftCapOverride || null;
    /* ...and runs he took out ("get rid of Ruder's Run") cost a lot wherever
       they turn up, and are never offered as a lap */
    M._avoid = {};
    (req.avoidRuns || []).forEach(function (r) { M._avoid[r] = 1; });
    var t0 = mins(req.startTime || '08:30');
    var start = C.place(req.start), finish = C.place(req.finish || req.start);
    var pins = {lunch: null, lunchMin: req.lunchMin || 40, stops: []};
    /* A LUNCH THE MOUNTAIN DOES NOT SERVE IS NOT A REASON TO THROW.
       Anything that was not a [venue, time] pair for a venue we actually
       carry went straight through to ops.venues[...] and died on .ride,
       and the screen showed "that broke the planner" instead of a day. */
    if (req.lunch && req.lunch.length === 2 &&
        D().ops.venues[req.lunch[0]] && D().ops.venues[req.lunch[0]].ride) {
      pins.lunch = [req.lunch[0], mins(req.lunch[1])];
      pins.stops.push({venue: req.lunch[0], want: mins(req.lunch[1]),
                       min: req.lunchMin || 40, kind: req.isBreak ? 'break' : 'lunch'});
    }
    /* BREAKS ON TOP OF LUNCH. A break is its own stop: its place, its time,
       and how long he sits (20 minutes unless he says). */
    (req.breaks || []).forEach(function (b) {
      if (!b || !D().ops.venues[b[0]] || !D().ops.venues[b[0]].ride || !b[1]) return;
      pins.stops.push({venue: b[0], want: mins(b[1]), min: b[2] || 20, kind: 'break'});
    });
    pins.stops.sort(function (a, b) { return a.want - b.want; });
    if (!pins.lunch && pins.stops.length) pins.lunch = [pins.stops[0].venue, pins.stops[0].want];

    var liftSet = {}, A = AREAS();
    if (req.lifts) req.lifts.forEach(function (p) { liftSet[p] = 1; });
    else {
      var want = req.areas || Object.keys(A);
      want.forEach(function (a) { (A[a] || []).forEach(function (p) { liftSet[p] = 1; }); });
      D().ops.bonus_lifts.forEach(function (p) { if ((req.keepBonus || []).indexOf(p) < 0) delete liftSet[p]; });
      (req.keepBonus || []).forEach(function (p) { liftSet[p] = 1; });
    }
    /* HIS LIST: Little Eagle, Gopher Hill and the carpets are truly beginner
       only. Nobody past a first-timer laps them. The gondolas and every
       other chair stay. */
    if ((req.band || 4) >= 2) D().ops.beginner_only_lifts.forEach(function (p) { delete liftSet[p]; });
    /* GONDOLA ONE IS THE WAY UP, NOT A LAP, on a day of named colours. Every
       lap of it ends in Vail Village, and the only ways down there are the
       Riva Catwalk or Lion's Way, which is exactly the long flat way down he
       does not want. It still carries him up from the village whenever the
       day needs it; it just is not swept as a chair to lap. */
    if (M.wantDiff || req.noRoads) delete liftSet.p1;
    (req.closedLifts || []).forEach(function (p) { delete liftSet[p]; });
    Object.keys(liftSet).forEach(function (p) { if (!D().pods[p]) delete liftSet[p]; });
    /* a chair whose every way down uses a run he took out goes too */
    if (Object.keys(M._avoid || {}).length) Object.keys(liftSet).forEach(function (p) {
      var top = M.topOf(p), bn = M.boardOf[p];
      if (!top || !bn) return;
      var ls = M.lapLines(top, bn);
      if (ls.length && ls.every(function (l) { return l.runs.some(function (x) { return M._avoid[x]; }); })) delete liftSet[p];
    });
    /* chairs he took out of the day are not lapped */
    (req.dropLifts || []).forEach(function (p) { delete liftSet[p]; if (p === 'p6') delete liftSet.p6m; });
    // a pinned venue drags its carrier lift into the day even when the area it
    // belongs to was never asked for
    pins.stops.forEach(function (sp) {
      var carriers = D().ops.venues[sp.venue].ride;
      if (carriers.length && !carriers.some(function (p) { return liftSet[p]; })) liftSet[carriers[0]] = 1;
    });

    var groups = orderingGroups(liftSet), names = Object.keys(groups), perms = {};
    names.forEach(function (a) { perms[a] = orders(groups[a]); });
    /* AN AREA THAT IS ONLY REACHED BY MILES OF GREEN AND CAT TRACK CAN BE
       LEFT OUT on a day of named colours. The sweep used to have to visit
       every area, so a blues-and-blacks day still crossed the whole mountain
       on flats to tick off Lionshead and Golden Peak. Leaving one out costs
       something, so it only happens when getting there would cost more. The
       time saved goes into more laps at the end of the day. */
    var SKIPAREA = '__skip__';
    /* (turned off: with nothing rewarding the skiing itself, leaving areas
       out always looked cheaper, and a whole day collapsed onto two chairs) */
    /* a day he gave an order to ("the morning in Game Creek, then whatever")
       does not owe every other area a visit: the time he gave the morning
       areas comes out of the rest */
    if (req.allowSkip !== false && (M.wantDiff || M.noRoads || req.forceSkip || req.lapAllDay || (req.order && Object.keys(req.order).length))) names.forEach(function (a) { perms[a] = perms[a].concat([SKIPAREA]); });
    if (!names.length) return null;
    // A SKI-TO LUNCH IS A STEP THE SWEEP ORDERS, not a coincidence. Two Elk
    // hangs off a lift, so pinning it pins #14. A village base hangs off
    // nothing, so a front-side day with lunch at the bottom of Vail Village
    // returned nothing at all until the stop got the standing of an area.
    // A LUNCH STOP IS A STEP THE SWEEP ORDERS, for every venue. His correction:
    // TWO ELK HAS TWO WAYS IN, Sourdough #14 to the door and Orient #21 skied
    // from its top, so pinning only the ride lifts made #14 the single answer.
    var stopName = {};
    pins.stops.forEach(function (sp, k) {
      var nmS = '** ' + sp.venue + (k ? ' #' + k : '');
      stopName[nmS] = k;
      names.push(nmS);
      perms[nmS] = [[]];
    });

    var OR = req.order || {};
    var FIRSTA = [].concat(((OR.first && !(OR.first.runs || []).length) ? OR.first.areas : []) || [], (OR.am || {}).areas || []);
    var LASTA = ((OR.pm || {}).areas || []).filter(function (a) { return FIRSTA.indexOf(a) < 0; });
    /* WHO GETS WHICH PART OF THE DAY. Areas named for the morning fill the
       time to lunch (or noon). Areas named for the afternoon fill the time
       from then to the end of the day, and when only the afternoon was
       named, the rest of the mountain gets the morning so the afternoon is
       left for them. "Lap X all day" gives X the whole day. */
    var lw0 = pins.stops.length ? pins.stops[0].want : null;
    var AMUNTIL = null, AMSET = [], PMSET = ((OR.pm || {}).areas || []).slice();
    var PMUNTIL = mins(req.finishBy || '15:30') - 25;
    if (req.lapAllDay && (req.areas || []).length) {
      AMSET = req.areas.slice(); AMUNTIL = (lw0 && lw0 < 14 * 60) ? lw0 - 15 : PMUNTIL;
      AMSET.forEach(function (a) { if (FIRSTA.indexOf(a) < 0) FIRSTA.push(a); });
    }
    else if (OR.am && (OR.am.areas || []).length) { AMSET = OR.am.areas.slice(); AMUNTIL = (lw0 && lw0 < 14 * 60) ? lw0 - 15 : 12 * 60; }
    else if (PMSET.length) {
      AMUNTIL = (lw0 && lw0 < 14 * 60) ? lw0 - 15 : 12 * 60;
      AMSET = names.filter(function (n2) { return !(n2 in stopName) && !PMSET.some(function (x) { return n2 === x || n2.indexOf(x) >= 0; }); });
    }
    /* an area he named for part of the day can be lapped for that part:
       its chairs are not held to the usual few rides a day */
    var namedSets = [].concat((OR.am || {}).areas || [], (OR.pm || {}).areas || []);
    if (namedSets.length) {
      M._capOv = M._capOv || {};
      namedSets.forEach(function (a) { (AREAS()[a] || []).forEach(function (p) { M._capOv[p] = Math.max(M._capOv[p] || 0, 12); }); });
    }
    function rankIn(n, L) { for (var q = 0; q < L.length; q++) if (n === L[q] || n.indexOf(L[q]) >= 0) return q; return 99; }
    function inList(n, L) { return L.some(function (x) { return n === x || n.indexOf(x) >= 0; }); }
    /* HIS POD ORDER inside an area: "Northwoods" is the #11 pod, so in
       Northeast Bowl #11 comes before Sourdough #14 */
    var podFirst = [].concat((OR.first || {}).lifts || [], (OR.am || {}).lifts || [], (OR.pm || {}).lifts || [], req.lapLifts || []);
    if (podFirst.length) names.forEach(function (a) {
      if (a in stopName) return;
      var keep = perms[a].filter(function (seq) {
        if (seq === SKIPAREA) return true;
        var named = podFirst.filter(function (p) { return seq.indexOf(p) >= 0; });
        for (var q = 0; q < named.length; q++) if (seq[q] !== named[q]) return false;
        return true;
      });
      if (keep.some(function (x) { return x !== SKIPAREA; })) perms[a] = keep;
    });
    var beamWidth = req.beam || 24, full = (1 << names.length) - 1;
    var layer = {};
    layer[0] = [{sc: 0, clock: t0, node: start, rows: [], rise: 0, lunchDone: !pins.stops.length, lunchAt: null,
                 si: 0, stopAt: [], used: {}}];
    var done = null;

    for (var step = 0; step < names.length; step++) {
      var nxt = {};
      for (var mask in layer) {
        layer[mask].forEach(function (S) {
          names.forEach(function (a, i) {
            if (+mask & (1 << i)) return;
            /* HIS ORDER. Areas he wants first (first thing, the morning) are
               swept before any other area; areas he wants last (the
               afternoon) after every other one. A lunch stop sits wherever
               its time puts it. */
            /* THE AFTERNOON IS THEIRS: with a lunch stop, areas he named for
               the afternoon wait for lunch, and nothing else is started
               after it */
            var onlySkip = false;
            if (PMSET.length && pins.stops.length && !(a in stopName)) {
              var stopDone = names.some(function (n2, j) { return (n2 in stopName) && (+mask & (1 << j)); });
              var isPM = inList(a, PMSET);
              if (isPM && !stopDone) return;
              if (!isPM && stopDone) { if (!perms[a].some(function (x) { return x === SKIPAREA; })) return; onlySkip = true; }
            }
            /* lunch comes after the areas he wanted first, not before them */
            if ((a in stopName) && (req.lapAllDay || (OR.am && (OR.am.areas || []).length)) &&
                names.some(function (n2, j) { return !(+mask & (1 << j)) && !(n2 in stopName) && inList(n2, FIRSTA); })) return;
            if (!(a in stopName)) {
              var isF = inList(a, FIRSTA), isL = inList(a, LASTA);
              if (!isF && FIRSTA.length && names.some(function (n2, j) { return !(+mask & (1 << j)) && inList(n2, FIRSTA); })) return;
              /* and among them, in the order he said them */
              if (isF) {
                var myK = rankIn(a, FIRSTA);
                if (names.some(function (n2, j) { return !(+mask & (1 << j)) && j !== i && inList(n2, FIRSTA) && rankIn(n2, FIRSTA) < myK; })) return;
              }
              if (isL) {
                var myL = rankIn(a, LASTA);
                if (names.some(function (n2, j) { return !(+mask & (1 << j)) && j !== i && inList(n2, LASTA) && rankIn(n2, LASTA) < myL; })) return;
              }
              if (isL && names.some(function (n2, j) { return !(+mask & (1 << j)) && !(n2 in stopName) && !inList(n2, LASTA) && !inList(n2, FIRSTA); })) return;
            }
            perms[a].forEach(function (seq) {
              if (onlySkip && seq !== SKIPAREA) return;
              if (seq === SKIPAREA && (inList(a, FIRSTA) || inList(a, LASTA))) return;
              var st = {lunchDone: S.lunchDone, lunchAt: S.lunchAt, si: S.si, stopAt: S.stopAt,
                        used: Object.assign({}, S.used), allRows: S.rows,
                        exitPref: S.exitPref, exitAt: S.exitAt,
                        exitUsed: S.exitUsed};
              var w;
              if (a in stopName) {
                // ALREADY EATEN IS ALREADY DONE. Skipping the stop when lunch
                // fired during an area walk left it permanently unticked, so
                // the sweep could never complete and the day came back empty.
                w = eatAt(M, S.node, S.clock, pins, st, stopName[a]);
              } else if (seq === SKIPAREA) {
                w = {rows: [], clock: S.clock, node: S.node, rise: 0, skipped: true};
              } else {
                /* THE MORNING IS THEIRS. Areas he named for the morning get the
                   morning: their chairs share the time until lunch (or noon),
                   lapped, before the day moves on. */
                var inAM = AMUNTIL && inList(a, AMSET), inPM = !inAM && inList(a, PMSET);
                if (inAM || inPM) {
                  var SET = inAM ? AMSET : PMSET, UNTIL = inAM ? AMUNTIL : PMUNTIL;
                  /* EACH MORNING AREA GETS ITS SHARE of the time to lunch
                     (or noon). Inside an area, the pod he named takes it and
                     the other chairs there only bleed in: a named chair
                     counts three times */
                  var amLeft = 1;
                  names.forEach(function (n2, j) {
                    if (j !== i && !(+mask & (1 << j)) && inList(n2, SET)) amLeft++;
                  });
                  var untilA = S.clock + Math.max(0, UNTIL - S.clock) / amLeft;
                  var wOf = function (p) { return podFirst.indexOf(p) >= 0 ? 3 : 1; };
                  var leftN = 0, othN = 0;
                  seq.forEach(function (p) { leftN += wOf(p); if (podFirst.indexOf(p) < 0) othN++; });
                  var hasNamed = seq.some(function (p) { return podFirst.indexOf(p) >= 0; });
                  st.am = {until: untilA, left: leftN, w: wOf, named: hasNamed ? podFirst : [], othersLeft: othN, pm: inPM || UNTIL > 13 * 60};
                }
                w = walkArea(M, S.node, S.clock, seq, pins, st);
              }
              if (!w) return;
              var nm = (+mask) | (1 << i);
              var nrows = S.rows.concat([{kind: 'area', name: a, at: S.clock}], w.rows);
              if (w.dropped && w.dropped.length)
                nrows = nrows.concat([{kind: 'dropped', lifts: w.dropped, at: w.clock}]);
              var pen = w.skipped ? (+(req.skipPen || 25)) : 0;
              /* every step after a stop keeps paying for how far it missed,
                 the same weight lunch always carried */
              for (var sk = 0; sk < (st.si || 0); sk++)
                pen += Math.abs(st.stopAt[sk] - pins.stops[sk].want) * 3;
              // THE FIRST CHAIR AFTER A BASE LUNCH IS THE WAY OUT. Preferring
              // it inside travel is not enough: when the area swept next OWNS
              // the base, its own permutation picks the lift.
              if (S.exitPref && S.exitPref.length && S.exitAt && w.rows.length) {
                var fl = null;
                for (var q = 0; q < w.rows.length && !fl; q++) if (w.rows[q].kind === 'lift') fl = w.rows[q];
                if (fl && M.boardOf[fl.pid] === S.exitAt) {
                  if (S.exitPref.indexOf(fl.pid) < 0) return;   // forced
                  pen += 2 * S.exitPref.indexOf(fl.pid);
                }
              }
              // ORDER-02 AND ORDER-01 TOGETHER. Riding a lift that belongs to
              // an area still unswept is the loop he refuses. It stays legal,
              // because reaching the bowls genuinely needs a front-side ride,
              // but it has to cost something.
              w.rows.forEach(function (rr) {
                if (rr.kind === 'lift' && rr.access) {
                  var ao = areaOf(rr.pid), idx = -1;
                  names.forEach(function (n2, j) { if (n2.indexOf(ao) >= 0) idx = j; });
                  if (ao && idx >= 0 && !((nm >> idx) & 1)) pen += 8;
                }
              });
              /* every mile of green or cat track he did not ask for counts
                 against the whole day, so the beam keeps the days that stay
                 on his colours */
              if (M.wantDiff || M.noRoads) {
                w.rows.forEach(function (rr) {
                  if (rr.kind === 'ski' && rr.runs) {
                    pen += M.unwantedMi(rr.runs) * 25;
                    /* and the skiing he asked for counts FOR the day: every mile of
                       it, a black double when blacks were asked for. With only
                       costs and no reward, the sweep could not tell a pod full of
                       blacks from a lift ridden once to tick it off. */
                    pen -= M.goodMi(rr.runs) * (+(req.goodW || 6));
                  }
                });
              }
              if (M._hasFav) {
                var lp = null;
                w.rows.forEach(function (rr) {
                  if (rr.kind === 'lift') lp = rr.pid;
                  if (rr.kind === 'ski' && rr.runs) {
                    var lk = M.likeOf(rr.runs, rr.at, lp);
                    pen -= 4 * Math.max(-4, Math.min(4, lk));
                  }
                });
              }
              (nxt[nm] = nxt[nm] || {});
              (nxt[nm][w.node] = nxt[nm][w.node] || []).push({
                sc: S.sc + pen, clock: w.clock, node: w.node, rows: nrows,
                rise: S.rise + w.rise, lunchDone: st.lunchDone, lunchAt: st.lunchAt,
                si: st.si, stopAt: st.stopAt,
                used: st.used, exitPref: st.exitPref, exitAt: st.exitAt,
                exitUsed: st.exitUsed});
            });
          });
        });
      }
      layer = {};
      for (var nm2 in nxt) {
        var keep = [];
        for (var nd in nxt[nm2]) {
          var cs = nxt[nm2][nd];
          cs.sort(function (a, b) { return (a.sc - b.sc) || (a.clock - b.clock); });
          keep = keep.concat(cs.slice(0, 2));
        }
        keep.sort(function (a, b) { return (a.sc - b.sc) || (a.clock - b.clock); });
        layer[nm2] = keep.slice(0, beamWidth);
      }
      /* ONE LIMIT ACROSS THE WHOLE LAYER, not only per set of areas. With
         the back bowls and Blue Sky open there are nine areas, and the
         number of "which areas are done so far" sets grows into the hundreds
         by the middle of the day, each carrying its own two dozen branches.
         That was most of a fifty-second plan. The best branches overall are
         kept, so a good order is still found; the hopeless ones stop early. */
      var GCAP = req.globalBeam || 160, allS = [];
      for (var nm3 in layer) layer[nm3].forEach(function (st) { allS.push({m: nm3, s: st}); });
      if (allS.length > GCAP) {
        allS.sort(function (a, b) { return (a.s.sc - b.s.sc) || (a.s.clock - b.s.clock); });
        var kept = {};
        allS.slice(0, GCAP).forEach(function (x) { (kept[x.m] = kept[x.m] || []).push(x.s); });
        layer = kept;
      }
      if (layer[full]) { done = layer[full]; break; }
    }
    if (!done) return null;

    /* "DOWNLOAD AT THE END" MEANS THE DAY ENDS ON A RIDE DOWN. Skiing the
       last runs down to the bottom and only then looking for a download left
       nothing to ride. So the way home is: get to where a download into the
       finish boards (Mid-Vail for Gondola One, Eagle's Nest or the top of
       #8 for Lionshead, the top of #20 for Cascade), then ride it down. */
    function homeTrip(node, c) {
      var dl = M._dl;
      if (dl && (dl.end || dl.any)) {
        var bestT = null;
        Object.keys(M.board).forEach(function (bn) {
          (M.board[bn] || []).forEach(function (pid) {
            var pod = (D().pods || {})[pid] || {};
            if (!pod.down || pid === 'p6dm' || M.topOf(pid) !== finish) return;
            /* never ride a gondola up just to ride it straight back down:
               look for the way there with that lift left out */
            var upLift = pod.of || pid.replace(/d$/, '');
            M._noLift = upLift;
            var t1 = (bn === node) ? {minutes: 0, moves: []} : travel(M, node, bn, c);
            M._noLift = null;
            if (!t1) return;
            var bt = c + t1.minutes;
            if (bt < M.opens(pid) || bt > M.closes(pid)) return;
            var r = M.ride(pid, bt), m2 = r.top - bt;
            var tot = t1.minutes + m2;
            if (!bestT || tot < bestT.minutes)
              bestT = {minutes: tot, bn: bn, rideMin: m2,
                       moves: t1.moves.concat([{kind: 'lift', pid: pid, minutes: m2, to: finish, rise: r.rise}])};
          });
        });
        if (bestT) return bestT;
      }
      M._purpose = 'home';
      var h0 = travel(M, node, finish, c);
      M._purpose = null;
      return h0;
    }

    var out = [];
    done.slice(0, 6).forEach(function (S) {
      if (pins.stops.length && !S.lunchDone) return;
      var rws = S.rows.slice(), c = S.clock, rise = S.rise, node = S.node;
      /* ASKED TO END ON A RIDE DOWN, BUT THE DAY ALREADY ENDS LOW. The sweep
         fills the day right up to the finish and leaves him near the bottom,
         after the lifts back up to Mid-Vail have stopped. Step back through
         the afternoon to the latest chair he could still take toward the
         ride down, cut the day there, and let the stretch below fill the
         time that is left. Never back into lunch. */
      /* A DAY THAT RUNS LONG IS TRIMMED, NOT THROWN AWAY. Without the mid-day
         rides down a beginner covers less ground, every sweep came home after
         four and the whole day came back empty. Step back to the latest chair
         that still gets him home by the finish, and end the day there. The
         same step-back serves "download at the end" (see below). */
      var trimmed = false;
      var wantDl = !!(M._dl && (M._dl.end || M._dl.any));
      var fb = req.finishBy ? mins(req.finishBy) : null;
      var hk0 = homeTrip(node, c);
      var late = fb !== null && (!hk0 || c + hk0.minutes > fb);
      if (late || (wantDl && (!hk0 || !hk0.bn))) {
        var hk = null;
        if (true) {
          for (var bi = rws.length - 1; bi > 0; bi--) {
            var rr = rws[bi];
            if (rr.kind !== 'lift' || !rr.pid) continue;
            var lastStop = (S.stopAt && S.stopAt.length) ? S.stopAt[S.stopAt.length - 1] : null;
            if (lastStop !== null && rr.at <= lastStop) break;
            var bns = Object.keys(M.board).filter(function (n2) { return (M.board[n2] || []).indexOf(rr.pid) >= 0; });
            var hit = null;
            for (var bj = 0; bj < bns.length && !hit; bj++) {
              var hh = homeTrip(bns[bj], rr.at);
              if (hh && (!wantDl || hh.bn) && (fb === null || rr.at + hh.minutes <= fb)) hit = bns[bj];
            }
            if (hit) {
              trimmed = late;
              rws = rws.slice(0, bi); c = rr.at; node = hit;
              rise = rws.reduce(function (a, x) { return a + ((x.kind === 'lift' && x.rise) ? x.rise : 0); }, 0);
              break;
            }
          }
        }
      }
      var pre = {rws: rws.slice(), c: c, rise: rise, node: node};
      // USE THE WHOLE DAY. He skis first chair to last chair (USER-07), so a
      // sweep that runs out of lifts at half twelve is not the day he asked for.
      if (req.finishBy) {
        /* MEASURE THE WAY HOME FROM WHERE YOU END UP, NOT WHERE YOU STARTED.
           The time to get home was read ONCE, from wherever the sweep had
           left him, and that whole amount was held back. The stretch then
           usually finished somewhere much closer to the village, so the
           real trip home was a fraction of what had been reserved and the
           difference was simply lost. Asked for half three, the day came
           back at quarter to three with Avanti still turning for another
           three quarters of an hour. Stretch, see where that leaves you,
           measure the way home again, and use whatever is still going. */
        for (var pass = 0; pass < 4; pass++) {
          var home0 = homeTrip(node, c);
          if (!home0) break;
          var budget = mins(req.finishBy) - home0.minutes;
          if (budget <= c + 1) break;
          if (home0.bn) {
            /* ENDING ON A RIDE DOWN (Gondola One from Mid-Vail, Eagle Bahn
               from Eagle's Nest...). Laps that end low on the mountain after
               the lifts up have closed leave no way back to the gondola, so
               try the full stretch first and, if it strands him, ten minutes
               less, and keep the longest one that still gets him to the ride
               down before it stops. Nothing more is given up than that. */
            var okT = null;
            for (var cut = 0; cut <= 120 && !okT; cut += 10) {
              var trial = rws.slice();
              var stT = stretch(M, node, c, budget - cut, seenPaths(trial), trial, 0);
              if (!stT || stT.clock <= c + 1) break;
              var h1 = homeTrip(stT.node, stT.clock);
              if (h1 && h1.bn && stT.clock + h1.minutes <= mins(req.finishBy)) okT = {st: stT, rows: trial};
            }
            if (!okT) break;
            rws = okT.rows; c = okT.st.clock; rise += okT.st.rise; node = okT.st.node;
            continue;
          }
          var st2 = stretch(M, node, c, budget, seenPaths(rws), rws, 0);
          if (!st2 || st2.clock <= c + 1) break;
          c = st2.clock; rise += st2.rise; node = st2.node;
        }
      }
      var home = homeTrip(node, c);
      /* THE FILL MUST NOT STRAND HIM. The extra laps can end somewhere the
         way home is longer than the one measured (Lionshead, when the day
         ends at Golden Peak), or behind a chair that has stopped. Then the
         day goes back to how it stood before the fill, rather than being
         thrown away. */
      if (!home || (req.finishBy && c + home.minutes > mins(req.finishBy))) {
        rws = pre.rws; c = pre.c; rise = pre.rise; node = pre.node;
        home = homeTrip(node, c);
        /* fill again, a little shorter each time, until it gets him home */
        var h0 = home, fbm = req.finishBy ? mins(req.finishBy) : null;
        if (h0 && fbm !== null) {
          for (var cutF = 15; cutF <= 150; cutF += 15) {
            var trialF = pre.rws.slice();
            var stF = stretch(M, pre.node, pre.c, fbm - h0.minutes - cutF, seenPaths(trialF), trialF, 0);
            if (!stF || stF.clock <= pre.c + 1) break;
            var hF = homeTrip(stF.node, stF.clock);
            if (hF && stF.clock + hF.minutes <= fbm) {
              rws = trialF; c = stF.clock; rise = pre.rise + stF.rise; node = stF.node; home = hF;
              break;
            }
          }
        }
      }
      if (!home) return;
      home.moves.forEach(function (mv) {
        if (mv.kind === 'lift') { rws.push({kind: 'lift', pid: mv.pid, at: c, rise: mv.rise, access: true}); rise += mv.rise; }
        else rws.push({kind: 'ski', runs: mv.runs, at: c});
        c += mv.minutes;
      });
      if (req.finishBy && c > mins(req.finishBy)) return;
      out.push({score: S.sc, finish: c, rows: tidy(rws), rise: rise, lunchAt: S.lunchAt, stopAt: S.stopAt, M: M, trimmed: trimmed});
    });
    // A PIN IS A CONSTRAINT, SO IT DECIDES THE PICK. Scoring alone let a plan
    // whose lunch landed ten minutes early beat one that hit the window.
    function misses(p) {
      var n = 0;
      pins.stops.forEach(function (sp, k) {
        var at = (p.stopAt || [])[k];
        if (at === null || at === undefined) { n++; return; }
        var v = D().ops.venues[sp.venue], W = D().ops.lunch_window;
        var late = v.reservation ? W.reservation_late : W.walkin_late;
        var early = v.reservation ? W.reservation_early : W.walkin_early;
        var got = Math.round(at), want = Math.round(sp.want);
        if (!(got >= want - early && got <= want + late)) n++;
      });
      return n;
    }
    /* HOW MUCH OF THIS DAY IS THE SKIING HE ASKED FOR. The lap ordering alone
       could not deliver a style, because the day that gets chosen is picked
       here, by score, out of every permutation built. So the style has to be
       part of THIS comparison. Measured in twentieths so a trivial difference
       does not outrank the day's own quality, and skipped entirely when no
       style was asked for. */
    function onStyle(p) {
      if (!M.styleSet) return 0;
      var hit = 0, n = 0, RR = D().runs || {};
      p.rows.forEach(function (r) {
        if (r.kind !== 'ski' || !r.runs) return;
        r.runs.forEach(function (x) {
          if (String(RR[x] || '').indexOf('road') === 0) return;
          n++; if (M.styleSet[x]) hit++;
        });
      });
      return n ? hit / n : 0;
    }
    /* Rides on the chairs he named. Same reason as onStyle: the day is chosen
       here, so wanting to lap High Noon has to count here or it counts
       nowhere. */
    function lapsNamed(p) {
      if (!M.hasLapLifts) return 0;
      var n = 0;
      p.rows.forEach(function (r) {
        if (r.kind === 'lift' && M.lapLifts[r.pid]) n++;
      });
      return n;
    }
    out.sort(function (a, b) {
      /* a day that had to be cut short only wins when nothing else fits */
      return (misses(a) - misses(b)) || ((a.trimmed ? 1 : 0) - (b.trimmed ? 1 : 0)) ||
             (lapsNamed(b) - lapsNamed(a)) ||
             (Math.round(onStyle(b) * 20) - Math.round(onStyle(a) * 20)) ||
             (a.score - b.score) || (a.finish - b.finish);
    });
    return out[0] || null;
  }

  // ----------------------------------------------------------------- audit
  // A plan that renders is not a plan that is legal, and every bug in this
  // project so far has been found by measuring rather than by reading.
  function audit(plan, req) {
    var M = plan.M, bad = [], note = [], lifts = plan.rows.filter(function (r) { return r.kind === 'lift'; });
    lifts.forEach(function (r) {
      if (r.at < M.opens(r.pid) - 1e-6)
        bad.push(M.liftName(r.pid) + ' ' + M.num(r.pid) + ' boards ' + hhmm(r.at) + ', opens ' + hhmm(M.opens(r.pid)));
      if (r.at > M.closes(r.pid) + 1e-6)
        bad.push(M.liftName(r.pid) + ' ' + M.num(r.pid) + ' boards ' + hhmm(r.at) + ', closed ' + hhmm(M.closes(r.pid)));
    });
    plan.rows.forEach(function (r) {
      if (r.kind !== 'ski') return;
      var over = r.runs.filter(function (x) { return (C.BAND[C.diffOf(x)] || 0) > M.band; });
      if (over.length) bad.push('above the ceiling at ' + hhmm(r.at) + ': ' + over.join(', '));
    });
    var seen = seenPaths(plan.rows);
    for (var k in seen) if (seen[k] > (req && req.repeatCap > 3 ? req.repeatCap : 3)) bad.push(seen[k] + ' repeats of ' + k.split('>').join(' / '));
    if (req.lunch) {
      var want = mins(req.lunch[1]), got = plan.lunchAt;
      if (got === null || got === undefined) bad.push('lunch at ' + req.lunch[0] + ' never happened');
      else {
        // EARLY IS FINE WHERE LATE IS NOT: "you gotta be early if not on time."
        var W = D().ops.lunch_window, res = D().ops.venues[req.lunch[0]].reservation;
        var late = res ? W.reservation_late : W.walkin_late;
        var early = res ? W.reservation_early : W.walkin_early;
        got = Math.round(got); want = Math.round(want);
        /* HIS RULE: UNLESS IT IS A RESERVATION, THERE IS WIGGLE ROOM.
           Missing the minute at a walk-in was killing the whole day, so a
           beginner or intermediate asking for Mid-Vail at 12:30 got no day
           at all and the app fell back to a smaller one that left lifts out.
           You do not get turned away from a cafeteria for being late. A
           reservation still has to be kept, and that still fails the day. */
        if (got > want + late || got < want - early) {
          if (res) bad.push(req.lunch[0] + ' at ' + hhmm(got) + ', asked for ' + hhmm(want));
          else note.push('lunch at ' + req.lunch[0] + ' came out ' + hhmm(got) +
                         ' rather than ' + hhmm(want) + ', which a walk-in allows');
        }
      }
    }
    // THE LAST CHAIR IS NEVER A GONDOLA. You stay up top with your skis on.
    if (lifts.length && C.GONDOLA[lifts[lifts.length - 1].pid])
      note.push('last chair is ' + M.liftName(lifts[lifts.length - 1].pid) + ', a gondola');
    if (req.finishBy && plan.finish > mins(req.finishBy) + 1e-6)
      bad.push('finishes ' + hhmm(plan.finish) + ', asked for ' + req.finishBy);
    if (plan.rise > 60000) bad.push(Math.round(plan.rise) + ' ft, past his all-out ceiling');
    // Name what was left out. A skier who asked for an area and silently did
    // not get one of its lifts deserves to be told which, and why.
    /* SAY IT ONCE. Every dropped area added its own copy of the same
       sentence, so the card came back reading "out of reach at this level,
       so left out:" eight times over in one run-on paragraph. One sentence,
       one list, no repeats. */
    var droppedLifts = [], seenDrop = {};
    plan.rows.forEach(function (r) {
      if (r.kind !== 'dropped' || !r.lifts) return;
      r.lifts.forEach(function (p) {
        if (seenDrop[p]) return;
        seenDrop[p] = 1;
        droppedLifts.push(M.liftName(p) + ' ' + M.num(p));
      });
    });
    if (droppedLifts.length)
      note.push('out of reach at this level, so left out: ' + droppedLifts.join(', '));
    return {bad: bad, note: note, ok: !bad.length};
  }

  /* HIS RULE: UNLESS IT IS A RESERVATION, THERE IS WIGGLE ROOM.
     Mid-Vail at 12:00 builds a 16 ride day and Mid-Vail at 13:00 builds a
     14 ride day, but Mid-Vail at 12:30 built NO day at all, so the app fell
     back to a cut-down day that left lifts out and the card read as though
     an intermediate could not ride Wildwood. One minute should never cost
     you the day. At a walk-in the time slides a little until it fits, and
     the day you get is the proper one. A reservation is kept to the minute,
     because that is a table someone is holding for you. */
  /* THREE OF ONE LINE IS THE CEILING, CHECKED ON THE FINISHED DAY.
     The search counts repeats as it goes, but a line can also turn up as a
     way across the mountain or a chair ridden to start an area, and those
     reach the card by other doors. So the finished day is read the way the
     card shows it, and any fourth (or later) run of one line is swapped for
     another way down the same chair to the same bottom: same lift, same
     place, only that lap changes. A swap that would push the day past the
     time he asked to finish by is not made. */
  function capRepeats(plan, req) {
    if (!plan || !plan.M || !plan.rows) return plan;
    var M = plan.M, rows = plan.rows, cap = req.repeatCap || 3;
    var end = req.finishBy ? mins(req.finishBy) : null;
    for (var pass = 0; pass < 3; pass++) {
      var cnt = {}, changed = false;
      rows.forEach(function (r) { if (r.kind === 'ski' && r.runs) { var k = r.runs.join('>'); cnt[k] = (cnt[k] || 0) + 1; } });
      var seen = {};
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (r.kind !== 'ski' || !r.runs) continue;
        var k = r.runs.join('>');
        seen[k] = (seen[k] || 0) + 1;
        if (seen[k] <= cap) continue;
        var prev = rows[i - 1], next = null;
        for (var j = i + 1; j < rows.length; j++) if (rows[j].kind === 'lift') { next = rows[j]; break; }
        if (!prev || prev.kind !== 'lift' || !next) continue;
        if (M.lapLifts && M.lapLifts[prev.pid]) continue;
        var top = M.topOf(prev.pid), bot = M.boardOf[next.pid];
        if (!top || !bot) continue;
        var lines = M.lapLines(top, bot, 25), old = null, best = null;
        lines.forEach(function (L) { if (L.sig === k) old = L; });
        lines.forEach(function (L) {
          if (L.sig === k || (cnt[L.sig] || 0) >= cap) return;
          if (M._avoid && L.runs.some(function (x) { return M._avoid[x]; })) return;
          var d = old ? L.minutes - old.minutes : 0;
          /* closest to his colours first, then closest in time */
          var u = (M.unwantedMi && M.wantDiff) ? Math.round(M.unwantedMi(L.runs) * 2) : 0;
          if (!best || u < best.u || (u === best.u && Math.abs(d) < Math.abs(best.d))) best = {L: L, d: d, u: u};
        });
        if (!best) continue;
        var dl = Math.round(best.d);
        if (dl > 0 && end && plan.finish + dl > end) continue;
        rows[i] = {kind: 'ski', runs: best.L.runs.slice(), at: r.at};
        if (dl) {
          for (var q = i + 1; q < rows.length; q++) if (typeof rows[q].at === 'number') rows[q].at += dl;
          plan.finish += dl;
          if (plan.lunchAt != null && plan.lunchAt > r.at) plan.lunchAt += dl;
        }
        cnt[k]--; cnt[best.L.sig] = (cnt[best.L.sig] || 0) + 1; seen[k]--;
        changed = true;
      }
      if (!changed) break;
    }
    return plan;
  }

  function build(req) {
    /* a run named only for a first lap is not a favourite for the whole day */
    if ((req.firstLaps || []).length && (req.favRuns || []).length && !req.__flfav) {
      var flr = {}; req.firstLaps.forEach(function (fl) { (fl.runs || []).forEach(function (r) { flr[r] = 1; }); });
      var rf = {}; for (var kf in req) rf[kf] = req[kf];
      rf.favRuns = req.favRuns.filter(function (r) { return !flr[r]; }); rf.__flfav = true; req = rf;
    }
    /* VARIETY: every line once, as far as the day allows */
    if (req.variety && !req.repeatCap) { var rv = {}; for (var kv in req) rv[kv] = req[kv]; rv.repeatCap = 1; req = rv; }
    var OR = req.order || {};
    /* a run named first thing opens the day, and so does a run named for
       the morning: "Northwoods and Game Creek in the morning" starts on
       Northwoods, then the rest of those areas */
    var openRuns = (OR.first && (OR.first.runs || []).length) ? OR.first.runs :
                   (OR.am && (OR.am.runs || []).length && OR.am.runFirst) ? OR.am.runs.slice(0, 1) : null;
    if (openRuns && !req.__opened) {
      var fp = buildFirst(req, openRuns);
      if (fp) return req.__opened ? fp : capRepeats(setFirstLaps(breakStreaks(fp, req), req), req);
    }
    var bp = capRepeats(build0(req), req);
    return req.__opened ? bp : capRepeats(setFirstLaps(breakStreaks(bp, req), req), req);
  }
  /* "MY FIRST LAP ON GAME CREEK IS DEALER'S CHOICE." The first time the day
     laps that chair, the way down is a line with that run in it; the rest of
     the day moves by the minute or two it costs. */
  function setFirstLaps(plan, req) {
    if (!plan || !plan.rows || !plan.M || !(req.firstLaps || []).length) return plan;
    var M = plan.M, rows = plan.rows;
    req.firstLaps.forEach(function (fl) {
      if (!fl.runs || !fl.runs.length) return;
      var left = Math.max(1, fl.n || 1);
      for (var i = 0; i < rows.length && left > 0; i++) {
        if (rows[i].kind !== 'lift' || rows[i].pid !== fl.pid) continue;
        var k = i + 1;
        while (k < rows.length && rows[k].kind !== 'ski' && rows[k].kind !== 'lift') k++;
        if (k >= rows.length || rows[k].kind !== 'ski') continue;
        var nx = null;
        for (var j = k + 1; j < rows.length; j++) { if (rows[j].kind === 'lunch') break; if (rows[j].kind === 'lift') { nx = rows[j]; break; } }
        if (!nx) continue;
        if (fl.runs.every(function (r) { return rows[k].runs.indexOf(r) >= 0; })) { left--; continue; }
        var top = M.topOf(fl.pid), bot = M.boardOf[nx.pid];
        var Ls = (M.lapLines(top, bot, 30) || []).filter(function (L) { return fl.runs.every(function (r) { return L.runs.indexOf(r) >= 0; }); });
        if (!Ls.length) continue;
        var old = M.lapLines(top, bot, 30).filter(function (L) { return L.runs.join('>') === rows[k].runs.join('>'); })[0];
        var d = Math.round(old ? Ls[0].minutes - old.minutes : 0);
        rows[k] = {kind: 'ski', runs: Ls[0].runs.slice(), at: rows[k].at};
        if (d) {
          for (var q = k + 1; q < rows.length; q++) if (typeof rows[q].at === 'number') rows[q].at += d;
          plan.finish += d;
          if (plan.lunchAt != null && plan.lunchAt > rows[k].at) plan.lunchAt += d;
        }
        left--;
      }
    });
    return plan;
  }
  /* NO MORE THAN THREE IN A ROW ON ONE CHAIR. His call (2026-12-20): six
     straight Northwoods laps "feels very repetitive, it should still sprinkle
     in other stuff, a Wildwood or Mountain Top lap". After the third ride in
     a row on one chair, the next way down goes to a chair nearby instead,
     one lap there, and on back to where the day was going. Whatever chair
     costs the fewest minutes wins; the end of the day gives up a lap if
     that is what it takes to fit. */
  /* take out the lap straight after the ride at rows[i]: the next ride, if
     it is the same chair, and the way down from it, back to the same base */
  function dropLap(plan, i) {
    var rows = plan.rows, M = plan.M, j = -1, k = -1;
    for (var q = i + 1; q < rows.length; q++) { if (rows[q].kind === 'lunch') return null; if (rows[q].kind === 'lift') { j = q; break; } }
    if (j < 0 || rows[j].pid !== rows[i].pid) return null;
    for (var q2 = j + 1; q2 < rows.length; q2++) { if (rows[q2].kind === 'lunch') return null; if (rows[q2].kind === 'lift') { k = q2; break; } }
    if (k < 0) return null;
    var d = rows[k].at - rows[j].at;
    var nr = rows.slice(0, j).concat(rows.slice(k)).map(function (x) { var y = {}; for (var kk in x) y[kk] = x[kk]; return y; });
    shiftFrom(nr, j, -d);
    var np = {}; for (var kp in plan) np[kp] = plan[kp];
    np.rows = nr; np.finish = plan.finish - d; np.rise = plan.rise - (rows[j].rise || 0);
    if (np.lunchAt != null && np.lunchAt > rows[j].at) np.lunchAt -= d;
    return np;
  }
  function breakStreaks(plan, req) {
    if (!plan || !plan.rows || !plan.M || thinMountain(plan.M)) return plan;
    var trimsUsed = 0, skipPid = {};
    for (var pass = 0; pass < 8; pass++) {
      var rows = plan.rows, at = -1, prev = null, n = 0;
      for (var k = 0; k < rows.length; k++) {
        var r = rows[k];
        if (r.kind === 'lunch') { prev = null; n = 0; continue; }
        if (r.kind !== 'lift') continue;
        if (r.pid === prev) n++; else { prev = r.pid; n = 1; }
        if (n === 3 && !skipPid[r.pid]) {
          /* only if the next ride is that chair again */
          for (var q = k + 1; q < rows.length; q++) {
            if (rows[q].kind === 'lunch') break;
            if (rows[q].kind === 'lift') { if (rows[q].pid === r.pid) at = k; break; }
          }
          if (at >= 0) break;
        }
      }
      if (at < 0) return plan;
      var pid = rows[at].pid, best = null, M = plan.M;
      /* a chair he asked to lap is his to lap */
      if ((req.lapLifts || []).indexOf(pid) >= 0) { skipPid[pid] = 1; continue; }
      /* lunch may slip up to ten minutes from where it already is for it */
      var reqS = req;
      var oldLunch = rows.filter(function (x) { return x.kind === 'lunch' && x.stop !== 'break'; })[0];
      if (req.lunch && oldLunch) {
        reqS = {}; for (var kq in req) reqS[kq] = req[kq];
        var lt = Math.round(Math.min(Math.max(oldLunch.at, mins(req.lunch[1])) + 3, mins(req.lunch[1]) + 4));
        reqS.lunch = [req.lunch[0], ('0' + Math.floor(lt / 60)).slice(-2) + ':' + ('0' + (lt % 60)).slice(-2)];
      }
      /* the sprinkle takes the place of the fourth lap on that chair, so
         lunch and the rest of the day stay where they were */
      var base0 = dropLap(plan, at);
      Object.keys(M.boardOf || {}).forEach(function (p) {
        if (p === pid || (D().pods[p] || {}).down || D().ops.beginner_only_lifts.indexOf(p) >= 0) return;
        if ((req.closedLifts || []).indexOf(p) >= 0) return;
        /* a real lap chair (a Wildwood, a Mountain Top), never a gondola or
           the base lift out of Golden Peak */
        var LT = D().ops.lap_tier || {};
        if ((LT['1'] || []).indexOf(p) < 0 && (LT['2'] || []).indexOf(p) < 0) return;
        [base0, plan].forEach(function (from) {
          if (!from) return;
                    var np = insertAfter(from, reqS, at, p);
          /* once a day, the last lap of the day can make way for it */
          if (!np && !trimsUsed) { var pf = trimLaps(from, 1); if (pf) { np = insertAfter(pf, reqS, at, p); if (np) np.__trim = 1; } }
          if (!np) return;
          /* never past the three-times rule, and never a ride down mid-day */
          var capN = Math.max(3, req.repeatCap || 3), cntN = {}, cntO = {}, over = false;
          from.rows.forEach(function (x) { if (x.kind === 'ski' && x.runs) { var kx = x.runs.join('>'); cntO[kx] = (cntO[kx] || 0) + 1; } });
          np.rows.forEach(function (x) { if (x.kind === 'ski' && x.runs) { var kx = x.runs.join('>'); cntN[kx] = (cntN[kx] || 0) + 1; } });
          Object.keys(cntN).forEach(function (kx) { if (cntN[kx] > Math.max(capN, cntO[kx] || 0)) over = true; });
          if (over) return;
          var downs = function (pl) { return pl.rows.filter(function (x) { return x.kind === 'lift' && (D().pods[x.pid] || {}).down; }).length; };
          if (downs(np) > downs(from)) return;
          var midDowns = function (pl) { var n = 0, rs = pl.rows; rs.forEach(function (x, ix) { if (x.kind === 'lift' && (D().pods[x.pid] || {}).down && x.pid !== 'p6dm' && rs.slice(ix + 1).some(function (y) { return y.kind === 'lift'; })) n++; }); return n; };
          if (midDowns(np) > midDowns(from)) return;
          /* and no sprinkle whose way back is mostly catwalk */
          var roady = function (pl) { return pl.rows.filter(function (x) { if (x.kind !== 'ski' || !x.runs || x.runs.length < 2) return false; var nr = x.runs.filter(function (r) { return String((D().runs || {})[r] || '').indexOf('road') === 0; }).length; return nr * 2 >= x.runs.length; }).length; };
          if (roady(np) > Math.min(roady(from), roady(plan))) return;
          /* and no new lift lines: his rule keeps them out of the way across */
          var lls = function (pl) { return pl.rows.filter(function (x) { return x.kind === 'ski' && x.runs && cappedLiftLine(x.runs, pl.M); }).length; };
          if (lls(np) > Math.max(lls(from), lls(plan)) || lls(capRepeats(np, req)) > Math.max(2, lls(plan))) return;
          /* one other chair, not a tour: the inserted stretch rides at most two */
          var extra = np.rows.filter(function (x) { return x.kind === 'lift'; }).length - from.rows.filter(function (x) { return x.kind === 'lift'; }).length;
          if (extra > 2) return;
          /* a chair from somewhere else on the mountain first (a Wildwood,
             a Mountain Top), then the quickest */
          np.__away = areaOf(p) !== areaOf(pid) ? 0 : 1;
          /* and a sprinkle that is real skiing at his level, not a long flat
             way back: every mile below his colours costs fifteen minutes */
          var um = 0;
          if (M.unwantedMi) np.rows.forEach(function (x) { if (x.kind === 'ski' && x.runs) um += M.unwantedMi(x.runs) || 0; });
          np.__cost = np.finish + 15 * um;
          if (!best || np.__away < best.__away || (np.__away === best.__away &&
              (np.__cost < best.__cost - 0.5 || (Math.abs(np.__cost - best.__cost) <= 0.5 && np.rise > best.rise)))) best = np;
        });
      });
      if (!best) return plan;
      if (best.__trim) trimsUsed++;
      var cr = capRepeats(best, req);
      var llsP = function (pl) { return pl.rows.filter(function (x) { return x.kind === 'ski' && x.runs && cappedLiftLine(x.runs, pl.M); }).length; };
      if (llsP(cr) > Math.max(2, llsP(plan))) cr = best;
      if (llsP(cr) > Math.max(2, llsP(plan))) return plan;
      plan = cr;
    }
    return plan;
  }
  /* FIRST THING MEANS FIRST. "I want to ski Northwoods first thing": the
     quickest way from the start to a chair that has that run as a way down,
     that run as the first real descent of the day, and the rest of the day
     built on from the bottom of it. */
  function buildFirst(req, runs) {
    var M = mountainFor(req);
    var start = C.place(req.start), t0 = mins(req.startTime || '08:30');
    if (!start) return null;
    var want = runs.map(baseName), best = null;
    Object.keys(D().pods || {}).forEach(function (p) {
      if ((D().pods[p] || {}).down || D().ops.beginner_only_lifts.indexOf(p) >= 0) return;
      if ((req.closedLifts || []).indexOf(p) >= 0) return;
      var top = M.topOf(p), bn = M.boardOf[p];
      if (!top || !bn) return;
      /* the run by its own name first: "Northwoods" is Northwoods, not
         Northwoods (Yeti's Face); the base name only when no line has it */
      /* every way down from this chair that holds the run: back to the
         chair, or on to wherever the run itself comes out */
      var ends = {}; ends[bn] = 1;
      (D().legs || []).forEach(function (lg) { if (lg.r.some(function (x) { return runs.indexOf(x) >= 0 || want.indexOf(baseName(x)) >= 0; })) ends[lg.t] = 1; });
      var all = [];
      Object.keys(ends).forEach(function (e) { (M.lapLines(top, e, 30) || []).forEach(function (L) { all.push({runs: L.runs, minutes: L.minutes, to: e}); }); });
      var Ls = all.filter(function (L) { return runs.every(function (r) { return L.runs.indexOf(r) >= 0; }); });
      if (!Ls.length) Ls = all.filter(function (L) {
        return want.every(function (b) { return L.runs.some(function (x) { return baseName(x) === b; }); });
      });
      if (!Ls.length) return;
      Ls.sort(function (x, y) { return x.minutes - y.minutes; });
      var L = Ls[0], seg = [], c = t0, rise = 0;
      if (start !== bn) {
        var tr = travel(M, start, bn, c);
        if (!tr) return;
        /* the way there must not already ski the run: then THAT is first */
        var a = movesToRows(tr.moves, c, seg); c = a.c; rise += a.rise;
      }
      if (c < M.opens(p)) c = M.opens(p);
      if (c > M.closes(p)) return;
      var rd = M.ride(p, c);
      seg.push({kind: 'lift', pid: p, at: c, rise: rd.rise, queue: rd.queue, lap: true});
      rise += rd.rise; c = rd.top;
      seg.push({kind: 'ski', runs: L.runs.slice(), at: c}); c += L.minutes;
      /* the quickest to the bottom of the run wins, and a way there that
         skis anything first loses to one that does not */
      var pre = seg.filter(function (x) { return x.kind === 'ski'; }).length - 1;
      var key = c + 25 * Math.max(0, pre);
      if (!best || key < best.key) best = {seg: seg, c: c, key: key, rise: rise, node: L.to};
    });
    if (!best) return null;
    var r2 = {}; for (var k in req) r2[k] = req[k];
    r2.__opened = true;
    r2.start = best.node;
    var tt = Math.round(best.c);
    r2.startTime = ('0' + Math.floor(tt / 60)).slice(-2) + ':' + ('0' + (tt % 60)).slice(-2);
    r2.breaks = (req.breaks || []).filter(function (b) { return b && b[1] && mins(b[1]) > tt; });
    var rest = build(r2);
    if (!rest) return null;
    var rows = tidy(best.seg).concat(rest.rows);
    return {rows: rows, rise: best.rise + rest.rise, finish: rest.finish, lunchAt: rest.lunchAt,
            M: rest.M, lunchMoved: rest.lunchMoved, lunchDropped: rest.lunchDropped, opened: runs};
  }
  function build0(req) {
    var first = buildOnce(req);
    /* the layer limit is a speed-up, never a reason for no day: if nothing
       came back, search again without it */
    if (!first && !req.globalBeam) {
      var wide = {}; for (var kw in req) wide[kw] = req[kw];
      wide.globalBeam = 1e9;
      first = buildOnce(wide);
    }
    /* STILL NOTHING: the day could not fit every area and still get home in
       time. Let it leave an area out rather than come back empty. */
    if (!first && req.allowSkip !== false) {
      var sk = {}; for (var ks in req) sk[ks] = req[ks];
      sk.forceSkip = true;
      first = buildOnce(sk);
    }
    if (first || !req.lunch || !req.lunch.length) return first;
    var venue = D().ops.venues[req.lunch[0]];
    if (!venue || venue.reservation) return first;
    var want = mins(req.lunch[1]);
    var tries = [10, -10, 20, -20, 30, -30, 45, -45];
    for (var i = 0; i < tries.length; i++) {
      var t = want + tries[i];
      if (t < 11 * 60 || t > 14 * 60 + 30) continue;
      var alt = {};
      for (var k in req) alt[k] = req[k];
      /* written as 11:50, not 11:50am: hhmm() is the screen's format, and
         mins() cannot read the am/pm back, so every retry ran with no lunch
         time at all and lunch landed wherever (10:02 on a noon booking) */
      alt.lunch = [req.lunch[0], ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2)];
      var p = buildOnce(alt);
      if (p) { p.lunchMoved = tries[i]; return p; }
    }
    return first;
  }

  /* ------------------------------------------------------------- live
     THE DAY CHANGES ON THE HILL. "I'm running 20 minutes late", "my legs are
     done", "take me home", or a chair that stops turning at noon. What has
     already been skied stays exactly as it was. From the next chair he is
     heading for, the rest of the day is built again with what is left: the
     clock he will actually be there, lunch if it has not happened yet (never
     earlier than he can get there), the breaks still to come, and the same
     finish. opts:
       late      minutes behind the plan (0 if on time)
       cut       the clock now, in minutes (where on the plan he is)
       easier    one notch easier from here (tired legs)
       home      no more laps: the way home from the next chair
       finishBy  a new time to be done by
       closed    lifts / runs now closed, added to the request */
  function replan(prev, req, opts) {
    if (!prev || !prev.rows) return null;
    var rows = prev.rows, late = opts.late || 0, cut = opts.cut;
    var planned = cut - late, k = -1;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].kind === 'lift' && rows[i].at >= planned) { k = i; break; }
    }
    if (k < 0) return null;
    var M0 = prev.M, node = M0.boardOf[rows[k].pid];
    if (!node) return null;
    var t = Math.round(Math.max(rows[k].at + late, cut));
    var keep = rows.slice(0, k);
    var keepRise = keep.reduce(function (a, x) { return a + ((x.kind === 'lift' && x.rise) ? x.rise : 0); }, 0);
    var lunchDone = keep.some(function (x) { return x.kind === 'lunch' && x.stop !== 'break'; });
    var r2 = {};
    for (var key in req) r2[key] = req[key];
    r2.start = node;
    r2.startTime = ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2);
    if (opts.finishBy) r2.finishBy = opts.finishBy;
    if (opts.closedLifts) r2.closedLifts = (r2.closedLifts || []).concat(opts.closedLifts);
    if (opts.closedRuns) r2.closedRuns = (r2.closedRuns || []).concat(opts.closedRuns);
    if (opts.liveWaits) r2.liveWaits = opts.liveWaits;
    if (lunchDone || !req.lunch) r2.lunch = null;
    else {
      var lw = mins(req.lunch[1]);
      if (lw < t + 10) { lw = Math.round(t + 10); r2.lunch = [req.lunch[0], ('0' + Math.floor(lw / 60)).slice(-2) + ':' + ('0' + (lw % 60)).slice(-2)]; }
    }
    r2.breaks = (req.breaks || []).filter(function (b) { return b && b[1] && mins(b[1]) > t; });
    if (opts.easier) {
      r2.band = Math.max(1, (req.band || 4) - 1);
      if (r2.wantDiff) {
        var wd = r2.wantDiff.filter(function (d) { return d !== 'extreme'; });
        if ((req.band || 4) <= 3) wd = wd.filter(function (d) { return d !== 'most'; });
        if (wd.indexOf('more') < 0 && r2.band >= 2) wd.push('more');
        r2.wantDiff = wd;
      }
      r2.noRoads = r2.noRoads || r2.band >= 2;
    }
    var np = null;
    if (opts.home) {
      var M = new C.Mountain({band: r2.band || 4, season: r2.season || 'late',
                              closedLifts: r2.closedLifts || [], closedRuns: r2.closedRuns || [],
                              liveWaits: r2.liveWaits || null, liveHours: r2.liveHours || null});
      var fin = C.place(req.finish || req.start), tr = travel(M, node, fin, t);
      if (!tr) return null;
      var hr = [], c = t, rise = 0;
      tr.moves.forEach(function (mv) {
        if (mv.kind === 'lift') { hr.push({kind: 'lift', pid: mv.pid, at: c, rise: mv.rise, access: true}); rise += mv.rise; }
        else hr.push({kind: 'ski', runs: mv.runs, at: c});
        c += mv.minutes;
      });
      np = {rows: tidy(hr), rise: rise, finish: c, M: M};
    } else {
      np = build(r2);
      if (!np && r2.lunch) { r2.lunch = null; np = build(r2); if (np) np.lunchDropped = true; }
    }
    if (!np) return null;
    return {rows: keep.concat(np.rows), rise: keepRise + np.rise, finish: np.finish,
            lunchAt: lunchDone ? prev.lunchAt : np.lunchAt, M: np.M,
            from: {at: t, node: node, pid: rows[k].pid, index: keep.length},
            lunchDropped: !!np.lunchDropped, req2: r2};
  }

  /* ------------------------------------------------------------ goals
     HIS CHALLENGES, BUILT INTO A DAY. Ask for one in Your Day and the day
     is built to close it, then checked against the rule as he wrote it. The
     check is the source of truth: the card only says a challenge is closed
     when the rows prove it.

     Most are added to a normal day by INSERTING rides: after a ride on one
     chair, ski to the other, ride it, and ski on to wherever the day was
     going next. The rest of the day only shifts by the minutes that adds,
     and an insertion that would break the finish time, a chair's hours or
     lunch is not made. */
  var CHALLENGE_ORDERS = {
    gp_v: [12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 5, 9, 17, 7, 2, 19, 26, 15, 20, 8, 1, 3, 4],
    gp_l: [12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 5, 9, 17, 7, 8, 26, 15, 20, 19, 2, 4, 1, 3],
    vv_v: [1, 4, 3, 7, 2, 12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 5, 9, 17, 26, 15, 19, 20, 8],
    vv_l: [1, 4, 3, 7, 2, 12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 9, 17, 5, 8, 26, 20, 19, 15],
    lh:   [19, 26, 15, 20, 8, 1, 3, 4, 12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 5, 9, 17, 7, 2],
    cas:  [20, 19, 26, 15, 8, 1, 3, 4, 12, 6, 11, 10, 14, 21, 22, 37, 38, 39, 36, 5, 9, 17, 7, 2]
  };
  var LEGACY = ['Gopher Hill', 'Windisch Way', 'Tin Pants', 'Whistle Pig', "Ruder's Run", 'Hunky Dory',
                'Riva Ridge', 'The Skipper', "Roger's Run"];
  var GOALS = {
    woods:  {name: 'In The Woods', pair: ['p11', 'p3'], says: 'Northwoods and Wildwood back to back'},
    suns:   {name: 'Sunrise To Sunset', pair: ['p9', 'p17'], says: 'Sun Up and Sun Down back to back'},
    riva:   {name: 'Riva Round Trip', riva: true, says: 'Riva Bahn, then Northwoods, then Riva Ridge top to bottom'},
    bakers: {name: "A Baker's Dozen", count: {pid: 'p14', n: 12}, says: 'Sourdough twelve times'},
    bonus:  {name: 'Bonus Base', lifts: ['p20'], says: 'a ride on Cascade Village #20'},
    legacy: {name: 'Legacy Laps', runs: LEGACY, says: "all nine of Vail's Legacy Stops runs"},
    pplh:   {name: 'PPLH', runs: ['Prima (top)', 'Pronto', 'Log Chute', 'Highline'], lifts: ['p10'],
             says: 'Prima, Pronto and Log Chute, then Highline #10 and Highline'},
    chairlift: {name: 'The Chairlift Challenge', chairlift: true, says: 'every lift, no repeats'}
  };
  function pidOfNum(n) {
    var LN = D().liftnum || {};
    for (var p in LN) if (String(LN[p]) === String(n)) return p;
    return null;
  }
  function liftsIn(rows) { return rows.filter(function (r) { return r.kind === 'lift'; }); }
  function shiftFrom(rows, k, d) { for (var q = k; q < rows.length; q++) if (typeof rows[q].at === 'number') rows[q].at += d; }
  function movesToRows(moves, c, out) {
    var rise = 0;
    moves.forEach(function (mv) {
      if (mv.kind === 'lift') { out.push({kind: 'lift', pid: mv.pid, at: c, rise: mv.rise, access: true}); rise += mv.rise; }
      else out.push({kind: 'ski', runs: mv.runs, at: c});
      c += mv.minutes;
    });
    return {c: c, rise: rise};
  }
  /* MAKE ROOM. A full day has no spare minutes to add a goal into, so the
     last few plain laps (a ride and the run straight back to that chair)
     come out first, from the end of the day backwards. Nothing else moves
     but the clock. */
  function trimLaps(plan, n) {
    var M = plan.M, rows = plan.rows.map(function (x) { var y = {}; for (var k in x) y[k] = x[k]; return y; });
    var cut = 0, freed = 0;
    for (var i = rows.length - 2; i > 0 && cut < n; i--) {
      var r = rows[i], sk = rows[i + 1], nx = null;
      if (r.kind !== 'lift' || !r.lap || !sk || sk.kind !== 'ski') continue;
      for (var q = i + 2; q < rows.length; q++) if (rows[q].kind === 'lift' || rows[q].kind === 'lunch') { nx = rows[q]; break; }
      if (!nx || nx.kind !== 'lift' || M.boardOf[nx.pid] !== M.boardOf[r.pid]) continue;
      var d = nx.at - r.at;
      rows.splice(i, 2);
      shiftFrom(rows, i, -d);
      freed += d; cut++;
    }
    if (!cut) return null;
    var np = {}; for (var k2 in plan) np[k2] = plan[k2];
    np.rows = rows; np.finish = plan.finish - freed;
    np.rise = rows.reduce(function (a, x) { return a + ((x.kind === 'lift' && x.rise) ? x.rise : 0); }, 0);
    if (plan.lunchAt != null) {
      var lr = rows.filter(function (x) { return x.kind === 'lunch' && x.stop !== 'break'; })[0];
      np.lunchAt = lr ? lr.at : plan.lunchAt;
    }
    return np;
  }
  /* try fn on the day as it is, then with one, two, ... laps taken out */
  function withRoom(plan, fn) {
    for (var n = 0; n <= 6; n++) {
      var p = n ? trimLaps(plan, n) : plan;
      if (!p) return null;
      var out = fn(p);
      if (out) return out;
    }
    return null;
  }
  /* insert a ride on pid straight after the ride at rows[i] */
  function insertAfter(plan, req, i, pid, descent, approach) {
    var M = plan.M, rows = plan.rows, r = rows[i];
    if (!r || r.kind !== 'lift') return null;
    var j = -1;
    for (var q = i + 1; q < rows.length; q++) {
      if (rows[q].kind === 'lunch') return null;      /* never cut through a meal */
      if (rows[q].kind === 'lift') { j = q; break; }
    }
    var top = M.topOf(r.pid), base = M.boardOf[pid];
    if (!top || !base) return null;
    var t = j >= 0 ? rows[j].at : plan.finish;
    var c = (rows[i + 1] && typeof rows[i + 1].at === 'number') ? rows[i + 1].at : t;
    var seg = [], rise = 0;
    var ap = approach ? approach(M, top, base) : null;
    if (approach && !ap && !approach.soft) return null;
    if (ap) {
      seg.push({kind: 'ski', runs: ap.runs, at: c}); c += ap.minutes;
    } else {
      var tr = travel(M, top, base, c);
      if (!tr) return null;
      var a = movesToRows(tr.moves, c, seg); c = a.c; rise += a.rise;
    }
    if (c < M.opens(pid)) c = M.opens(pid);
    if (c > M.closes(pid)) return null;
    var rd = M.ride(pid, c);
    seg.push({kind: 'lift', pid: pid, at: c, rise: rd.rise, queue: rd.queue, goal: true});
    rise += rd.rise; c = rd.top;
    var top2 = M.topOf(pid);
    var dest = j >= 0 ? M.boardOf[rows[j].pid] : C.place(req.finish || req.start);
    var dl = descent ? descent(M, top2, dest) : null;
    if (descent && !dl && !descent.soft) return null;
    if (dl) {
      seg.push({kind: 'ski', runs: dl.runs, at: c}); c += dl.minutes;
      /* then on from the bottom of that line to wherever the day goes next */
      if (dl.to && dl.to !== dest) {
        var tr3 = travel(M, dl.to, dest, c);
        if (!tr3) return null;
        var b3 = movesToRows(tr3.moves, c, seg); c = b3.c; rise += b3.rise;
      }
    } else {
      var tr2 = travel(M, top2, dest, c);
      if (!tr2) return null;
      var b = movesToRows(tr2.moves, c, seg); c = b.c; rise += b.rise;
    }
    var delta = c - t;
    var end = req.finishBy ? mins(req.finishBy) : 24 * 60;
    if (plan.finish + delta > end + 2) return null;
    var nr = rows.slice(0, i + 1).concat(seg, rows.slice(j >= 0 ? j : rows.length).map(function (x) {
      var y = {}; for (var k in x) y[k] = x[k]; return y;
    }));
    shiftFrom(nr, i + 1 + seg.length, delta);
    /* LUNCH STAYS WHEN HE ASKED FOR IT. An insert before lunch pushes it
       later; past ten minutes late it goes after lunch instead, or not at all. */
    if (req.lunch && delta > 0) {
      var want = mins(req.lunch[1]);
      var oldL = rows.filter(function (x) { return x.kind === 'lunch' && x.stop !== 'break'; })[0];
      var newL = nr.filter(function (x) { return x.kind === 'lunch' && x.stop !== 'break'; })[0];
      if (oldL && newL && newL.at > want + 10 && newL.at > oldL.at + 1) return null;
    }
    var np = {};
    for (var k2 in plan) np[k2] = plan[k2];
    np.rows = tidy(nr); np.finish = plan.finish + delta; np.rise = plan.rise + rise;
    if (plan.lunchAt != null && plan.lunchAt > r.at) np.lunchAt = plan.lunchAt + delta;
    /* a later chair pushed past its closing is not a trade worth making */
    var bad0 = audit(plan, req).bad.length, bad1 = audit(np, req).bad.length;
    if (bad1 > bad0) return null;
    return np;
  }
  function backToBack(rows, a, b) {
    var L = liftsIn(rows);
    for (var i = 0; i + 1 < L.length; i++) {
      if ((L[i].pid === a && L[i + 1].pid === b) || (L[i].pid === b && L[i + 1].pid === a)) return true;
    }
    return false;
  }
  var RIVA_ESCAPE = {'Trans Montane': 1, 'Skid Road (top)': 1, 'Skid Road (bottom)': 1, 'Compromise': 1};
  function rivaLine(M, top, dest) {
    /* Riva Ridge top to bottom, Tourist Trap included, none of his three
       escapes, then on to wherever the day goes next */
    var ends = [M.boardOf.p6, M.boardOf.p1].filter(Boolean);
    var best = null;
    ends.forEach(function (e) {
      (M.lapLines(top, e, 40) || []).forEach(function (L) {
        if (L.runs.indexOf('Riva Ridge (top)') < 0 || L.runs.indexOf('Riva Ridge (bottom)') < 0) return;
        if (L.runs.some(function (x) { return RIVA_ESCAPE[x]; })) return;
        if (!best || L.minutes < best.minutes) best = {runs: L.runs, minutes: L.minutes, to: e};
      });
    });
    return best;
  }
  function rivaDone(rows) {
    var L = [];
    rows.forEach(function (r, i) { if (r.kind === 'lift') L.push(i); });
    for (var a = 0; a + 1 < L.length; a++) {
      if (rows[L[a]].pid !== 'p6' || rows[L[a + 1]].pid !== 'p11') continue;
      var runs = [];
      for (var q = L[a + 1] + 1; q < rows.length && rows[q].kind !== 'lift'; q++) if (rows[q].runs) runs = runs.concat(rows[q].runs);
      if (runs.indexOf('Riva Ridge (top)') >= 0 && runs.indexOf('Riva Ridge (bottom)') >= 0 &&
          !runs.some(function (x) { return RIVA_ESCAPE[x]; })) return true;
    }
    return false;
  }
  function baseName(r) { return String(r).replace(/\s*\(.*?\)\s*/g, ' ').trim(); }
  function goalCheck(plan, g) {
    var rows = plan.rows, have = {};
    rows.forEach(function (r) { if (r.runs) r.runs.forEach(function (x) { have[baseName(x)] = 1; have[x] = 1; }); });
    if (g.pair) return {met: backToBack(rows, g.pair[0], g.pair[1])};
    if (g.riva) return {met: rivaDone(rows)};
    if (g.count) {
      var n = liftsIn(rows).filter(function (r) { return r.pid === g.count.pid; }).length;
      return {met: n >= g.count.n, n: n};
    }
    if (g.chairlift) {
      var want = CHALLENGE_ORDERS.gp_v.map(pidOfNum), got = {}, rep = false;
      liftsIn(rows).forEach(function (r) { var p = r.pid === 'p6m' ? 'p6' : r.pid; if (got[p]) rep = true; got[p] = 1; });
      var miss = want.filter(function (p) { return !got[p]; });
      return {met: !miss.length && !rep, missing: miss};
    }
    var missR = (g.runs || []).filter(function (r) { return !have[r] && !have[baseName(r)]; });
    var gotL = {};
    liftsIn(rows).forEach(function (r) { gotL[r.pid] = 1; });
    var missL = (g.lifts || []).filter(function (p) { return !gotL[p]; });
    return {met: !missR.length && !missL.length, missingRuns: missR, missingLifts: missL};
  }
  /* What can not happen today, before anything is built: a chair or run he
     needs that the feed says is shut. */
  function goalBlocked(g, req) {
    var shutL = {}, shutR = {};
    (req.closedLifts || []).forEach(function (p) { shutL[p] = 1; });
    (req.closedRuns || []).forEach(function (r) { shutR[r] = 1; shutR[baseName(r)] = shutR[baseName(r)] || 0; });
    var needL = [].concat(g.pair || [], g.lifts || [], g.count ? [g.count.pid] : [], g.riva ? ['p6', 'p11'] : []);
    if (g.chairlift) needL = CHALLENGE_ORDERS.gp_v.map(pidOfNum);
    var lifts = needL.filter(function (p) { return shutL[p]; });
    var runs = (g.runs || []).filter(function (r) {
      return Object.keys(D().runs).some(function (x) { return baseName(x) === baseName(r) && shutR[x]; }) &&
             !Object.keys(D().runs).some(function (x) { return baseName(x) === baseName(r) && !shutR[x]; });
    });
    if (g.riva && ['Riva Ridge (top)', 'Riva Ridge (bottom)', 'Tourist Trap'].some(function (r) { return shutR[r]; })) runs.push('Riva Ridge');
    return {lifts: lifts, runs: runs};
  }
  function chairliftDay(req) {
    var st = String(req.start || '').toLowerCase(), fi = String(req.finish || req.start || '').toLowerCase();
    var lhEnd = /lionshead|cascade/.test(fi);
    var key = /golden/.test(st) ? (lhEnd ? 'gp_l' : 'gp_v') : /lionshead/.test(st) ? 'lh' :
              /cascade/.test(st) ? 'cas' : (lhEnd ? 'vv_l' : 'vv_v');
    var seq = CHALLENGE_ORDERS[key].map(pidOfNum).filter(Boolean);
    var M = new C.Mountain({band: 4, season: req.season || 'late', closedLifts: req.closedLifts || [],
                            closedRuns: req.closedRuns || [], liveWaits: req.liveWaits || null,
                            liveHours: req.liveHours || null, liveAt: req.liveAt});
    M._fav = {}; likeSetup(M, {});
    var pins = {lunch: null, lunchMin: req.lunchMin || 40, stops: []};
    if (req.lunch && D().ops.venues[req.lunch[0]] && D().ops.venues[req.lunch[0]].ride)
      pins.stops.push({venue: req.lunch[0], want: mins(req.lunch[1]), min: req.lunchMin || 40, kind: 'lunch'});
    if (pins.stops.length) pins.lunch = [pins.stops[0].venue, pins.stops[0].want];
    var t0 = mins(req.startTime || '08:30'), start = C.place(req.start), fin = C.place(req.finish || req.start);
    var w = walkArea(M, start, t0, seq, pins, {allRows: []});
    if (!w) return null;
    var rows = w.rows, c = w.clock, rise = w.rise;
    var tr = travel(M, w.node, fin, c);
    if (tr) { var h = movesToRows(tr.moves, c, rows); c = h.c; rise += h.rise; }
    var lunchRow = rows.filter(function (r) { return r.kind === 'lunch'; })[0];
    return {rows: tidy(rows), rise: rise, finish: c, M: M, lunchAt: lunchRow ? lunchRow.at : null,
            dropped: w.dropped || []};
  }
  /* A RUN HE NEEDS FOR A GOAL. Cheapest first: a lap already in the day on
     a chair that has that run as a way down gets that way down instead.
     Otherwise a lap on such a chair is added after the ride it costs least
     to add it to. */
  function lapWith(M, pid, base) {
    var top = M.topOf(pid), bn = M.boardOf[pid];
    if (!top || !bn) return [];
    return (M.lapLines(top, bn, 40) || []).filter(function (L) { return L.runs.some(function (x) { return baseName(x) === base; }); });
  }
  function runsFill(plan, req, runs) {
    var M = plan.M;
    var has = function (p, bb) { return p.rows.some(function (r) { return r.runs && r.runs.some(function (x) { return baseName(x) === bb; }); }); };
    /* an insert replaces the skiing after one ride, so it must not take away
       a goal run that is already in the day */
    var keepsAll = function (np) {
      return runs.every(function (r) { var bb = baseName(r); return !has(plan, bb) || has(np, bb); });
    };
    runs.forEach(function (want) {
      var b = baseName(want);
      var hasIt = function (p) { return has(p, b); };
      if (hasIt(plan)) return;
      var done = null;
      /* a) swap a lap already in the day */
      plan.rows.forEach(function (r, i) {
        if (done || r.kind !== 'ski' || !r.runs) return;
        var prev = plan.rows[i - 1], nx = null;
        for (var q = i + 1; q < plan.rows.length; q++) if (plan.rows[q].kind === 'lift') { nx = plan.rows[q]; break; }
        if (!prev || prev.kind !== 'lift' || !nx || M.boardOf[nx.pid] !== M.boardOf[prev.pid]) return;
        var opts = lapWith(M, prev.pid, b);
        if (!opts.length) return;
        var old = (M.lapLines(M.topOf(prev.pid), M.boardOf[prev.pid], 40) || []).filter(function (L) { return L.runs.join('>') === r.runs.join('>'); })[0];
        var L = opts[0], d = old ? Math.round(L.minutes - old.minutes) : 0;
        var end = req.finishBy ? mins(req.finishBy) : 1440;
        if (plan.finish + d > end + 2) return;
        var np = {}; for (var k in plan) np[k] = plan[k];
        np.rows = plan.rows.map(function (x) { var y = {}; for (var kk in x) y[kk] = x[kk]; return y; });
        np.rows[i] = {kind: 'ski', runs: L.runs.slice(), at: r.at};
        shiftFrom(np.rows, i + 1, d); np.finish = plan.finish + d;
        if (np.lunchAt != null && np.lunchAt > r.at) np.lunchAt += d;
        if (audit(np, req).bad.length <= audit(plan, req).bad.length && keepsAll(np)) done = np;
      });
      /* b) add a ride on a chair whose way down has it: back to that
         chair, or down to wherever the run itself ends, and on from there */
      if (!done) {
        var cands = [];
        Object.keys(D().pods || {}).forEach(function (p) {
          var L = lapWith(M, p, b)[0];
          if (L) cands.push({p: p, runs: L.runs, minutes: L.minutes, to: M.boardOf[p]});
        });
        if (!cands.length) {
          var ends = {};
          (D().legs || []).forEach(function (lg) { if (lg.r.some(function (x) { return baseName(x) === b; })) ends[lg.t] = 1; });
          Object.keys(D().pods || {}).forEach(function (p) {
            var top = M.topOf(p);
            if (!top || D().ops.beginner_only_lifts.indexOf(p) >= 0 || ((D().pods[p] || {}).down)) return;
            Object.keys(ends).forEach(function (e) {
              var Ls = (M.lapLines(top, e, 30) || []).filter(function (L) { return L.runs.some(function (x) { return baseName(x) === b; }); });
              if (Ls.length) cands.push({p: p, runs: Ls[0].runs, minutes: Ls[0].minutes, to: e});
            });
          });
        }
        cands.forEach(function (cd) {
          plan.rows.forEach(function (r, i) {
            if (r.kind !== 'lift') return;
            var np = insertAfter(plan, req, i, cd.p, function () {
              return {runs: cd.runs, minutes: cd.minutes, to: cd.to};
            });
            if (np && keepsAll(np) && (!done || np.finish < done.finish)) done = np;
          });
        });
      }
      if (done) plan = done;
    });
    return plan;
  }
  /* PPLH, his line: from the top of 4, 5 or 11, Prima, Pronto and Log Chute
     down to Highline #10, ride it, ski Highline */
  function pplhFill(plan, req) {
    var best = null;
    plan.rows.forEach(function (r, i) {
      if (r.kind !== 'lift' || ['p4', 'p5', 'p11'].indexOf(r.pid) < 0) return;
      var np = insertAfter(plan, req, i, 'p10',
        function (M, top, dest) {
          var bn = M.boardOf.p10;
          var L = (M.lapLines(M.topOf('p10'), bn, 40) || []).filter(function (x) { return x.runs.indexOf('Highline') >= 0; })[0];
          return L ? {runs: L.runs, minutes: L.minutes, to: bn} : null;
        },
        function (M, top, base) {
          /* Prima and Pronto end at the bottom of Northwoods, and Log Chute
             carries on from there to Highline: two pieces, one descent */
          var mid = M.boardOf.p11;
          var A = (M.lapLines(top, mid, 60) || []).filter(function (x) { return x.runs.indexOf('Pronto') >= 0; })[0];
          var B = (M.lapLines(mid, base, 20) || []).filter(function (x) { return x.runs.indexOf('Log Chute') >= 0; })[0];
          if (!A || !B) return null;
          return {runs: A.runs.concat(B.runs), minutes: A.minutes + B.minutes};
        });
      if (np && (!best || np.finish < best.finish)) best = np;
    });
    return best;
  }

  /* build a day that closes goal id */
  function buildGoal(req, id) {
    var g = GOALS[id];
    if (!g) return null;
    var blocked = goalBlocked(g, req);
    if (blocked.lifts.length || blocked.runs.length) return {goal: g, id: id, blocked: blocked, plan: null};
    var plan = null, r2 = {};
    for (var k in req) r2[k] = req[k];
    if (g.chairlift) {
      plan = chairliftDay(r2);
    } else {
      if (g.runs) {
        /* only the runs this skier's level allows: a blue skier's Legacy
           Laps is the greens and blues, never a black to tick a box */
        var BANDOF = {easiest: 1, more: 2, most: 3, extreme: 4};
        var okRun = function (r) {
          var worst = 0;
          Object.keys(D().runs).forEach(function (x) { if (baseName(x) === baseName(r)) worst = Math.max(worst, BANDOF[D().runs[x]] || 1); });
          return worst <= (r2.band || 4);
        };
        var mine = g.runs.filter(okRun);
        if (mine.length < g.runs.length) {
          g = {name: g.name, runs: mine, lifts: g.lifts, says: g.says,
               partOf: g.runs.length, skipped: g.runs.filter(function (r) { return !okRun(r); })};
        }
        var want = [];
        Object.keys(D().runs).forEach(function (x) { if (g.runs.some(function (r) { return baseName(x) === baseName(r); })) want.push(x); });
        r2.favRuns = (r2.favRuns || []).concat(want);
      }
      if (g.lifts) r2.lapLifts = (r2.lapLifts || []).concat(g.lifts);
      if (g.lifts && g.lifts.indexOf('p20') >= 0) r2.keepBonus = ['p20'];
      if (g.count) {
        r2.lapLifts = (r2.lapLifts || []).concat([g.count.pid]); r2.liftCapOverride = {}; r2.liftCapOverride[g.count.pid] = g.count.n + 2;
        /* twelve rides on a chair with three ways down cannot keep to three of
           each, so a counter challenge spreads them as evenly as it can */
        var MC = new C.Mountain({band: r2.band || 4, season: r2.season || 'late', closedLifts: r2.closedLifts || [], closedRuns: r2.closedRuns || []});
        var nl = (MC.lapLines(MC.topOf(g.count.pid), MC.boardOf[g.count.pid], 25) || []).length || 1;
        r2.repeatCap = Math.max(3, Math.ceil(g.count.n / nl));
      }
      /* ROOM FOR THE GOAL. A full day has no spare minutes, so if the goal
         will not fit into the day as built, the day is built again ending
         half an hour earlier (then an hour, then an hour and a half) and the
         goal is fitted into the time that frees, against the real finish. */
      var fb0 = mins(r2.finishBy || '15:30'), firstPlan = null, gotIt = null;
      var maxShrink = g.runs ? 150 : 90;
      for (var shrink = 0; shrink <= maxShrink && !gotIt; shrink += 30) {
        var rb = {};
        for (var kb in r2) rb[kb] = r2[kb];
        if (shrink) rb.finishBy = ('0' + Math.floor((fb0 - shrink) / 60)).slice(-2) + ':' + ('0' + ((fb0 - shrink) % 60)).slice(-2);
        var base0 = build(rb);
        if (!base0) continue;
        var filled = fillGoal(base0, r2, g, id);
        if (!filled) continue;
        var ck = goalCheck(filled, g);
        if (ck.met) gotIt = filled;
        /* if it never closes, keep the try that got closest */
        var miss = (ck.missingRuns || []).length + (ck.missingLifts || []).length + (ck.n != null ? g.count.n - ck.n : 0);
        if (!firstPlan || miss < firstPlan.miss) firstPlan = {plan: filled, miss: miss};
      }
      plan = gotIt || (firstPlan && firstPlan.plan);
    }
    if (plan) plan = capRepeats(plan, r2);
    return {goal: g, id: id, plan: plan, check: plan ? goalCheck(plan, g) : null, req: r2};
  }
  function fillGoal(plan, r2, g, id) {
    {
      /* pairs and the Riva trip are closed by inserting rides */
      if (plan && g.pair && !backToBack(plan.rows, g.pair[0], g.pair[1])) {
        var best = withRoom(plan, function (pl) {
          var b = null;
          [[g.pair[0], g.pair[1]], [g.pair[1], g.pair[0]]].forEach(function (pr) {
            pl.rows.forEach(function (r, i) {
              if (r.kind !== 'lift' || r.pid !== pr[0]) return;
              var np = insertAfter(pl, r2, i, pr[1]);
              if (np && (!b || np.finish < b.finish)) b = np;
            });
          });
          if (!b) {
            /* neither chair in the day: put both in after the ride that costs least */
            pl.rows.forEach(function (r, i) {
              if (r.kind !== 'lift') return;
              var a1 = insertAfter(pl, r2, i, g.pair[0]);
              if (!a1) return;
              var ai = -1;
              a1.rows.forEach(function (x, xi) { if (x.goal && ai < 0) ai = xi; });
              var a2 = ai >= 0 ? insertAfter(a1, r2, ai, g.pair[1]) : null;
              if (a2 && (!b || a2.finish < b.finish)) b = a2;
            });
          }
          return b;
        });
        if (best) plan = best;
      }
      if (plan && g.riva && !rivaDone(plan.rows)) {
        var bestR = withRoom(plan, function (pl) {
          var b = null;
          pl.rows.forEach(function (r, i) {
            if (r.kind !== 'lift' || r.pid !== 'p6') return;
            var np = insertAfter(pl, r2, i, 'p11', function (M, top, dest) { return rivaLine(M, top, dest); });
            if (np && (!b || np.finish < b.finish)) b = np;
          });
          return b;
        });
        if (bestR) plan = bestR;
      }
      if (plan && id === 'pplh') plan = withRoom(plan, function (pl) { return pplhFill(pl, r2); }) || plan;
      if (plan && g.lifts) g.lifts.forEach(function (p) {
        if (plan.rows.some(function (r) { return r.kind === 'lift' && r.pid === p; })) return;
        var bestL = withRoom(plan, function (pl) {
          var b = null;
          pl.rows.forEach(function (r, i) {
            if (r.kind !== 'lift') return;
            var np = insertAfter(pl, r2, i, p);
            if (np && (!b || np.finish < b.finish)) b = np;
          });
          return b;
        });
        if (bestL) plan = bestL;
      });
      if (plan && g.runs && id !== 'pplh') {
        plan = runsFill(plan, r2, g.runs) || plan;
        if (!goalCheck(plan, g).met) {
          var roomy = withRoom(plan, function (pl) {
            var x = runsFill(pl, r2, g.runs);
            return x && goalCheck(x, g).met ? x : null;
          });
          if (roomy) plan = roomy;
        }
      }
      if (plan && g.count) {
        for (var guard = 0; guard < 12; guard++) {
          var n = plan.rows.filter(function (r) { return r.kind === 'lift' && r.pid === g.count.pid; }).length;
          if (n >= g.count.n) break;
          var ins = withRoom(plan, function (pl) {
            /* the run between rides, and after the new one: the way down
               this chair skied least so far, so twelve rides still never
               means more than three of one line. Any ride in the day can
               take the extra one, not only another ride on the same chair. */
            var used = {};
            pl.rows.forEach(function (r) { if (r.runs) { var kk = r.runs.join('>'); used[kk] = (used[kk] || 0) + 1; } });
            var cp = g.count.pid;
            var least = function (M3, top, to) {
              var Ls = (M3.lapLines(top, to, 40) || []).filter(function (L) { return (used[L.sig] || 0) < 3; })
                .sort(function (a, b) { return ((used[a.sig] || 0) - (used[b.sig] || 0)) || (a.minutes - b.minutes); });
              if (!Ls.length) return null;
              return {runs: Ls[0].runs, minutes: Ls[0].minutes, to: to};
            };
            var bestI = null;
            pl.rows.forEach(function (r, q) {
              if (r.kind !== 'lift') return;
              var dsc = function (M3, top, dest) { return M3.boardOf[cp] === dest ? least(M3, top, dest) : null; };
              var apr = function (M3, top, base) { return r.pid === cp ? least(M3, top, base) : null; };
              dsc.soft = true; apr.soft = true;
              var x = insertAfter(pl, r2, q, cp, dsc, apr);
              if (x && (!bestI || x.finish < bestI.finish)) bestI = x;
            });
            return bestI;
          });
          if (!ins) break;
          plan = ins;
        }
      }
    }
    return plan;
  }

  /* DEADLINE SKOPES, his priority. "Last chair on Highline", "make Pete's
     before it closes": the day is built, then that chair is ridden as close
     to its closing as the day allows, and the card says by how much. */
  function buildDeadline(req, pid) {
    /* The day is built to END at the bottom of that chair just before it
       closes; then he rides it, and skis home from the top. If the way home
       does not fit his finish time, the first part ends ten minutes sooner
       and it tries again. */
    var M0 = new C.Mountain({band: req.band || 4, season: req.season || 'late',
                             closedLifts: req.closedLifts || [], closedRuns: req.closedRuns || [],
                             liveHours: req.liveHours || null, liveAt: req.liveAt});
    var close = M0.closes(pid), base = M0.boardOf[pid], top = M0.topOf(pid);
    if (!base || !top) return null;
    var end = mins(req.finishBy || '15:30'), fin = C.place(req.finish || req.start);
    var hh = function (m) { m = Math.round(m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
    for (var back = 3; back <= 63; back += 10) {
      var r2 = {};
      for (var k in req) r2[k] = req[k];
      r2.finish = base; r2.finishBy = hh(Math.min(close, end) - back);
      r2.download = null;
      var first = build(r2);
      if (!first) continue;
      var M = first.M, c = Math.max(first.finish, M.opens(pid));
      if (c > close) continue;
      var rows = first.rows.slice(), rd = M.ride(pid, c), rise = first.rise;
      rows.push({kind: 'lift', pid: pid, at: c, rise: rd.rise, queue: rd.queue, goal: true});
      var at = c;
      c = rd.top; rise += rd.rise;
      var tr = travel(M, top, fin, c);
      if (!tr) continue;
      var h = movesToRows(tr.moves, c, rows); c = h.c; rise += h.rise;
      if (c > end) continue;
      var plan = {rows: tidy(rows), rise: rise, finish: c, M: M, lunchAt: first.lunchAt};
      return {plan: capRepeats(plan, req), pid: pid, at: at, close: close};
    }
    return {plan: build(req), pid: pid, at: null, close: close};
  }

  root.SKOPE_PLANNER = {fillRuns: function (plan, req, runs) { var p = withRoom(plan, function (pl) { var x = runsFill(pl, req, runs); return x !== pl ? x : null; }); return p ? capRepeats(p, req) : plan; }, buildDeadline: buildDeadline, _ins: insertAfter, _trim: trimLaps, _rf: runsFill, _lw: lapWith, build: build, audit: audit, replan: replan, buildGoal: buildGoal, goalCheck: goalCheck, GOALS: GOALS, travel: travel, orders: orders,
                        orderingGroups: orderingGroups, lapOptions: lapOptions,
                        stretch: stretch, tidy: tidy, areaOf: areaOf};
}(typeof window !== 'undefined' ? window : global));
