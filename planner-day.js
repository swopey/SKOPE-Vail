/* SKOPE planner-day D14 - every level gets sensible colour defaults; the day score rewards the skiing asked for; named runs get laps; beginner lifts not used past beginner; D13 - routes wait for a lift to open; laps ranked by the colours asked for, blacks first; Gondola One not lapped on a colour day; D12 - Little Eagle, Gopher Hill and the carpets are beginner only; a blues-and-blacks day stays on blues and blacks; was D10 - lunch and any number of breaks, each its own stop; was D9 - a ride down is only ever the last move home (except #6 to its mid station) - 2026-12-18 */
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
    if (tk0 in tc) {
      var hit = tc[tk0];
      M._forced = hit.f;
      return hit.r ? JSON.parse(hit.r) : hit.r;
    }
    var res = travel0(M, from, to, t, avoid, prefer, preferAt);
    tc[tk0] = {f: M._forced, r: res ? JSON.stringify(res) : res};
    return res;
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
        if (!ceil(M, L.runs)) return;
        var pc = M.pace(L.runs, L.minutes);
        var pm = pc.minutes + Math.max(0, L.runs.length - 1) * D().ops.buffer.stop * M.stopScale();
        var nc = cur.c + pm;
        var nw = cur.w + pm + (lean ? pm * 2.5 * (1 - M.wantedShare(L.runs)) : 0);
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
            var __NL = [];
            try { __NL = (typeof window !== 'undefined' && window.SKOPE_NOLINK) ||
                         (typeof global !== 'undefined' && global.SKOPE_NOLINK) || []; } catch (e) { __NL = []; }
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
  function seenPaths(rows) {
    var out = {};
    rows.forEach(function (r) {
      if (r.kind === 'ski') { var k = r.runs.join('>'); out[k] = (out[k] || 0) + 1; }
    });
    return out;
  }

  function lapOptions(M, node, t, used, cap, relax) {
    var L1 = D().ops.lap_tier['1'], L2 = D().ops.lap_tier['2'], out = [];
    (M.board[node] || []).forEach(function (pid) {
      var tier = L1.indexOf(pid) >= 0 ? 1 : (L2.indexOf(pid) >= 0 ? 2 : 0);
      if (!tier) return;
      if (t < M.opens(pid) || t > M.closes(pid)) return;
      var top = M.topOf(pid);
      M.lapLines(top, node).forEach(function (back) {
        if (!relax && (used[back.sig] || 0) >= 3) return;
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
      if (M._hasFav) {
        var fa = a.runs.some(function (x) { return M._fav[x]; }) ? 1 : 0;
        var fb = b.runs.some(function (x) { return M._fav[x]; }) ? 1 : 0;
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
    if (M.lapLifts && M.lapLifts[pid]) cap = Math.max(cap, 8);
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
  function pickable(M, here, clock, used, runsOf, liftCap, btb) {
    return lapOptions(M, here, clock, used).filter(function (L) {
      return !(btb.n >= 2 && L.runs.join('>') === btb.sig) &&
             (runsOf[L.pid] || 0) < liftCap &&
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
      var avail = pickable(M, here, clock, used, runsOf, liftCap, btb);
      if (!avail.length) {
        // IF THERE IS NOTHING TO LAP WHERE YOU STAND, GO WHERE THERE IS. Two
        // Elk sits on top of Sourdough and no lift boards there, so a fill that
        // can only lap its own spot gives up at lunch.
        var best = null;
        for (var nd in M.board) {
          if (nd === here) continue;
          var tr = travel(M, here, nd, clock);
          if (!tr || !tr.moves.length) continue;
          if (!pickable(M, nd, clock + tr.minutes, used, runsOf, liftCap, btb).length) continue;
          var back = 0;
          if (returnTo) {
            var rb = M.hop(nd, returnTo);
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
      if (node !== bn) {
        var cnt = seenPaths((state.allRows || []).concat(rows)), spent = {};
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
          var cnt2 = seenPaths((state.allRows || []).concat(rows));
          // A PIN OUTRANKS LAP VARIETY (ORDER-06). The three-per-PATH cap still
          // holds, so six laps means six different lines.
          var st = stretch(M, bn, clock, want, cnt2, rows, 0, bn, 6, true);
          clock = st.clock;
          state.riseExtra = (state.riseExtra || 0) + st.rise;
        }
      }
      if (clock > M.closes(pid)) return null;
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
      var st = stretch(M, node, c, want - rideIn, seenPaths(state.allRows || []),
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
    M._hasFav = (req.favRuns || []).length > 0;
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
      D().ops.bonus_lifts.forEach(function (p) { delete liftSet[p]; });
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
    if (req.allowSkip !== false && (M.wantDiff || M.noRoads)) names.forEach(function (a) { perms[a] = perms[a].concat([SKIPAREA]); });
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
            perms[a].forEach(function (seq) {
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
                w.rows.forEach(function (rr) {
                  if (rr.kind === 'ski' && rr.runs && rr.runs.some(function (x) { return M._fav[x]; })) pen -= 12;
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
    for (var k in seen) if (seen[k] > 3) bad.push(seen[k] + ' repeats of ' + k.split('>').join(' / '));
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
  function build(req) {
    var first = buildOnce(req);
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

  root.SKOPE_PLANNER = {build: build, audit: audit, travel: travel, orders: orders,
                        orderingGroups: orderingGroups, lapOptions: lapOptions,
                        stretch: stretch, tidy: tidy, areaOf: areaOf};
}(typeof window !== 'undefined' ? window : global));
