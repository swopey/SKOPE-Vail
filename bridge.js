/* SKOPE bridge A25 - group days that split and meet, getting there and home; A24 - his challenges built into a day; A23 - running late, tired legs, take me home, closures rebuild the rest of the day; A22 - learns from changes, why-this and thumbs on each lap; A21 - swapping a run changes only that lap; A20 - "get rid of X", "skip Lionshead", "no Gondola One" take things out; A19 - a follow-up changes the last day; named runs are wanted; A18 - passes the colours asked for to the planner; asks lunch and breaks; shows breaks - 2026-12-18 */
/*
  THE BRIDGE. His built screen on the outside, the real planner underneath.

  Nothing here redesigns anything. It fills the markup that is already in
  skope-three-tabs: the slate clears, the thread opens, #dayans gets the
  sentence, #daycard gets the title, the summary and the four stats, and
  #dayladder gets the ladder of .lap blocks with .plate lift rows and .step
  run rows, in his classes, with his trail symbols.

  THE DIRECTIONS ARE HIS, NOT INVENTED. "Off the lift, veer left onto
  Northwoods" comes out of the 834 turn labels he spent the autumn writing:
  L<liftnum>|<run> coming off a chair, R<run>|<run> between two runs. Where a
  pair has no label the line falls back to "Continue onto", which is honest
  rather than guessing a direction nobody recorded.
*/
(function () {
  'use strict';
  var C, P, PR, READY = false, LAST = null, LIVE = null, DATA = null, TRAILS = null, PENDING = null, ASKED = false, LUNCHMISS = null, PENDDL = null, DLASKED = false;
  var FEEDT0 = Date.now(), LIVEIN = false, TRAILSIN = false, TRAILRAW = null, TRAILWHY = null;
  var BUILDTAG = 'A25';
  function FEEDSIN() { return LIVEIN && TRAILSIN; }

  var SYM = {e: '●', m: '■', b: '◆', x: '◆◆'};
  var CLS = {easiest: 'e', more: 'm', park: 'm', most: 'b', extreme: 'x',
             road_green: 'e', road_blue: 'm', road_black: 'b'};
  var ROADS = {road_green: 1, road_blue: 1, road_black: 1};

  // His own wordset. Coming off a lift you are standing still, so it is veer;
  // between two runs under way it is merge.
  var WORD = {
    left: 'turn left onto', right: 'turn right onto',
    merge_left: 'merge left onto', merge_right: 'merge right onto',
    veer_left: 'veer left onto', veer_right: 'veer right onto',
    uturn_left: 'u-turn left onto', uturn_right: 'u-turn right onto',
    straight: 'continue onto'
  };

  // HIS OWN LADDER ARROWS, lifted verbatim out of the app's markup so the
  // generated rows match the ones he drew by hand. Seven shapes across nine
  // labels: merge and veer share a glyph, which is his call, not a gap.
  var ARROW = {
    straight: "<svg viewBox='8.30 0 11.40 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 9.80'/><polygon points='14.00,3.80 10.30,9.90 17.70,9.90' fill='currentColor' stroke='none'/></svg>",
    veer_left: "<svg viewBox='5.53 0 11.29 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 9.40 11.53 6.93'/><polygon points='7.78,3.18 9.33,9.97 14.57,4.73' fill='currentColor' stroke='none'/></svg>",
    veer_right: "<svg viewBox='11.18 0 11.29 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 9.40 16.47 6.93'/><polygon points='20.22,3.18 13.43,4.73 18.67,9.97' fill='currentColor' stroke='none'/></svg>",
    left: "<svg viewBox='-1.45 0 17.70 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 10.35 12.75 10.35 L 6.10 10.35'/><polygon points='0.80,10.35 6.70,14.05 6.70,6.65' fill='currentColor' stroke='none'/></svg>",
    right: "<svg viewBox='11.75 0 17.70 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 10.35 15.25 10.35 L 21.90 10.35'/><polygon points='27.20,10.35 21.30,6.65 21.30,14.05' fill='currentColor' stroke='none'/></svg>",
    merge_left: "<svg viewBox='5.53 0 11.29 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 9.40 11.53 6.93'/><polygon points='7.78,3.18 9.33,9.97 14.57,4.73' fill='currentColor' stroke='none'/></svg>",
    merge_right: "<svg viewBox='11.18 0 11.29 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 14.00 20.20 L 14.00 11.60 Q 14.00 9.40 16.47 6.93'/><polygon points='20.22,3.18 13.43,4.73 18.67,9.97' fill='currentColor' stroke='none'/></svg>",
    uturn_left: "<svg viewBox='6.30 0 15.40 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 17.00 20.20 L 17.00 11.20 Q 17.00 7.20 13.50 7.20 Q 10.00 7.20 10.00 11.20 L 10.00 13.40'/><polygon points='10.00,19.40 6.30,13.30 13.70,13.30' fill='currentColor' stroke='none'/></svg>",
    uturn_right: "<svg viewBox='7.30 0 15.40 24' fill='none' stroke='currentColor' stroke-width='2.7' stroke-linecap='round' stroke-linejoin='round'><path d='M 11.00 20.20 L 11.00 11.20 Q 11.00 7.20 14.50 7.20 Q 18.00 7.20 18.00 11.20 L 18.00 13.40'/><polygon points='18.00,19.40 14.30,13.30 21.70,13.30' fill='currentColor' stroke='none'/></svg>"
  };
  function arrowFor(label) {
    return ARROW[label] || ARROW.straight;
  }

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c];
    });
  }

  function turnOffLift(num, run) {
    var D = C.data(), ks = C.keysFor(run);
    for (var i = 0; i < ks.length; i++) {
      var v = D.turns['L' + num + '|' + ks[i]];
      if (v) return v;
    }
    return null;
  }
  function turnRunToRun(a, b) {
    var D = C.data(), ka = C.keysFor(a), kb = C.keysFor(b);
    for (var i = 0; i < ka.length; i++)
      for (var j = 0; j < kb.length; j++) {
        var v = D.turns['R' + ka[i] + '|' + kb[j]];
        if (v) return v;
      }
    return null;
  }

  function stepHTML(run, label, lead) {
    var d = C.diffOf(run), cls = CLS[d] || 'm';
    var rd = ROADS[d] ? ' rd' : '';
    var words = lead || (label ? WORD[label] : null) || 'continue onto';
    // "Off the lift" only in front of the first run after a chair, which is how
    // his own rows read.
    return '<div class="step ' + cls + rd + '">' +
      "<i class='ta'>" + arrowFor(label) + '</i>' + esc(words) +
      '<span class="sy">' + SYM[cls] + '</span><b>' + esc(C.display(run)) + '</b></div>';
  }

  // Build the ladder: one .lap per lift, its runs underneath, and the lunch
  // band as its own block the way he has it.
  function ladder(plan) {
    var M = plan.M, out = [], lastLiftNum = null, first = true;
    var start = plan.rows.length ? null : null;
    out.push('<div class="lap start"><div class="step base">' +
      "<i class='ta'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.6'><circle cx='12' cy='12' r='7.4'/><circle cx='12' cy='12' r='2.9' fill='currentColor' stroke='none'/></svg></i>" +
      '<b>' + esc(startName(plan)) + '</b></div></div>');
    plan.rows.forEach(function (r, ri) {
      if (r.kind === 'lift') {
        lastLiftNum = (M.pod(r.pid).num || '').toString();
        out.push('<div class="lap"><div class="plate">' +
          esc(M.liftName(r.pid).toUpperCase() + ' ' + M.num(r.pid)) +
          ' <span>' + C.hhmm(r.at) + '</span></div>');
        out.push('</div>');
      } else if (r.kind === 'ski') {
        var rows = [];
        r.runs.forEach(function (run, i) {
          var label, lead = null;
          if (i === 0) {
            label = lastLiftNum ? turnOffLift(lastLiftNum, run) : null;
            lead = 'Off the lift, ' + ((label && WORD[label]) || 'continue onto');
          } else {
            label = turnRunToRun(r.runs[i - 1], run);
          }
          rows.push(stepHTML(run, label, lead));
        });
        // hang the runs off the lift row above, which is how he reads it: the
        // path belongs to the lift it delivers you to
        var prev = out.length - 1;
        out[prev] = '<div class="skg" data-ri="' + ri + '">' + rows.join('') + '</div>' + out[prev];
      } else if (r.kind === 'lunch') {
        out.push('<div class="lap"><div class="plate lunch">' +
          (r.stop === 'break' ? 'BREAK AT ' : '') + esc(r.venue.toUpperCase()) + ' <span>' + C.hhmm(r.at) + '</span></div></div>');
      }
    });
    return out.join('');
  }

  function startName(plan) {
    var req = LAST && LAST.req;
    return (req && req.start) || 'Vail Village';
  }

  function title(req, plan) {
    var a = req.areas || [];
    if (req.goalName) return req.goalName;
    if (req.groomFocus) return 'The Groom Report';
    if (req.powder) return 'Fresh Tracks';
    if (a.indexOf('Blue Sky Basin') >= 0) return 'Every Bowl, One Day';
    if (a.indexOf('Sun Up & Sun Down') >= 0) return 'Over The Back';
    if (req.band <= 1) return 'First Turns';
    if (req.band === 2) return 'Chase The Corduroy';
    if (a.indexOf('Game Creek Bowl') >= 0) return 'Front To Back';
    return 'Your Day At Vail';
  }

  function sentence(plan, req) {
    var M = plan.M, lifts = plan.rows.filter(function (r) { return r.kind === 'lift'; });
    var bits = [lifts.length + ' lift rides'];
    bits.push(Math.round(plan.rise).toLocaleString() + ' vertical feet');
    if (plan.lunchAt) bits.push('lunch at ' + C.hhmm(plan.lunchAt));
    plan.rows.forEach(function (r) {
      if (r.kind === 'lunch' && r.stop === 'break') bits.push('a break at ' + r.venue + ' at ' + C.hhmm(r.at));
    });
    /* A13: WHERE THE DAY ENDS IS WHERE HE ASKED IT TO END.
       This always named the START, so "end at Lionshead" came back as
       "you are back at Golden Peak at 3:21" while the run-by-run finished at
       Born Free. It names the finish he asked for now, and only says "back
       at" when the day really does end where it began. */
    var fin = (LAST && LAST.req && LAST.req.finish) || (req && req.finish) || startName(plan);
    var same = String(fin).toLowerCase() === String(startName(plan)).toLowerCase();
    return bits.join(', ') + ', and you ' + (same ? 'are back at ' : 'finish at ') + fin +
           ' at ' + C.hhmm(plan.finish) + '.';
  }

  function areasIn(plan) {
    var n = 0;
    plan.rows.forEach(function (r) { if (r.kind === 'area') n++; });
    return n;
  }

  // One plain sentence saying whether this day was built on live lift status
  // or on the static model, so a plan is never silently out of date.
  /* WHICH OF THE AREAS HE ASKED FOR ARE SHUT. Quietly handing back a front
     side day when he asked for the Back Bowls is the worst possible answer:
     it looks like a real plan and it is not the day he asked for. */
  function shutAreas(req) {
    if (!LIVE || !LIVE.count || !DATA || !DATA.ops || !DATA.ops.areas) return [];
    var want = req && req.areas;
    if (!want || !want.length) return [];
    var shut = [];
    want.forEach(function (a) {
      var pods = DATA.ops.areas[a];
      if (!pods || !pods.length) return;
      var anyOpen = pods.some(function (p) { return LIVE.closedToday.indexOf(p) < 0; });
      if (!anyOpen) shut.push(a);
    });
    return shut;
  }

  function liveLine(req) {
    if (!LIVE || !LIVE.count) return 'Built on the usual operating pattern, not a live reading.';
    var shut = LIVE.closedToday.length;
    var s = 'Built on live lift status';
    if (typeof LIVE.ageMinutes === 'number') {
      s += LIVE.ageMinutes < 2 ? ' from just now' : ' from ' + LIVE.ageMinutes + ' minutes ago';
    }
    s += shut ? ', with ' + shut + ' lift' + (shut === 1 ? '' : 's') + ' shut today and planned around.'
              : ', everything turning.';
    var gone = shutAreas(req);
    if (gone.length) {
      s += ' You asked for ' + gone.join(' and ') + ', and ' +
           (gone.length === 1 ? 'it is' : 'they are') +
           ' shut today, so this day does not go there.';
    }
    if (TRAILS && !TRAILS.stale && TRAILS.closedRuns.length) {
      var ruleShut = 0;
      try {
        if (window.SkopeTrails && window.SkopeTrails.closedByRule && LIVE && LIVE.count) {
          ruleShut = window.SkopeTrails.closedByRule(TRAILS, function (pid) {
            return LIVE.closedToday.indexOf(pid) < 0;
          }).filter(function (n) { return TRAILS.closedRuns.indexOf(n) < 0; }).length;
        }
      } catch (e) {}
      s += ' ' + (TRAILS.closedRuns.length + ruleShut) + ' runs are closed and are kept out of it';
      s += TRAILS.groomed.length ? ', and ' + TRAILS.groomed.length + ' were groomed overnight.' : '.';
    } else {
      /* SAY WHEN THE RUNS WERE NOT CHECKED.
         A day built without a trail reading looked exactly like one built
         with it, so a day carrying Simba, Born Free upper and Mill Creek
         Road - all shut - read as though it had been checked. Silence was
         the bug. */
      s += ' NO LIVE TRAIL READING [' + BUILDTAG + ': ' + (TRAILWHY || 'unknown') +
           '], so which runs are open has NOT been checked.';
    }
    if (LIVE.stale) s += ' That reading is old, so treat the lines as a guess.';
    return s;
  }

  /* ------------------------------------------------------- why this lap
     Tap a descent and it says why it is there, in plain words, from the same
     facts the planner used: what was asked for, what was learned, what was
     groomed, the line at that chair at that hour, and where the day is
     headed next. */
  var THUP = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M7 10v11H4V10h3zM7 10l4-7c1.6 0 2.6 1.3 2.2 2.8L12.5 10H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 21H7'/></svg>";
  var THDN = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M7 14V3H4v11h3zM7 14l4 7c1.6 0 2.6-1.3 2.2-2.8L12.5 14H19a2 2 0 0 0 2-2.3l-1.2-7A2 2 0 0 0 17.8 3H7'/></svg>";
  var DIFFWORD = {easiest: 'a green', more: 'a blue', most: 'a black', extreme: 'a double black', park: 'a park run'};
  function whyRow(i) {
    var plan = LAST.plan, req = LAST.req || {}, rows = plan.rows, r = rows[i], M = plan.M;
    if (!r || !r.runs) return '';
    var prev = rows[i - 1], next = null, nextStop = null, out = [], mr = mainRun(r.runs);
    for (var j = i + 1; j < rows.length; j++) {
      if (!next && rows[j].kind === 'lift') next = rows[j];
      if (!nextStop && rows[j].kind === 'lunch') nextStop = rows[j];
    }
    var lap = prev && prev.kind === 'lift' && next && M.topOf(prev.pid) && M.boardOf[next.pid] === M.boardOf[prev.pid];
    var fav = (req.favRuns || []).filter(function (x) { return r.runs.indexOf(x) >= 0; });
    var liked = Object.keys(req.likeRuns || {}).filter(function (x) { return r.runs.indexOf(x) >= 0; });
    var groomed = (req.groomedRuns || []).filter(function (x) { return r.runs.indexOf(x) >= 0 && String(DATA.runs[x] || '').indexOf('road') !== 0; });
    if (fav.length) out.push('You asked for ' + baseOf(fav[0]) + '.');
    else if (liked.length) out.push('You have kept ' + baseOf(liked[0]) + ' in your days before.');
    var d = String(DATA.runs[mr] || ''), dw = DIFFWORD[d];
    if (dw) {
      var asked = req.wantDiff && req.wantDiff.indexOf(d) >= 0;
      out.push(baseOf(mr) + ' is ' + dw + (asked ? ', one of the colours you asked for.' : '.'));
    }
    if (groomed.length) out.push((groomed.indexOf(mr) >= 0 ? baseOf(mr) : baseOf(groomed[0])) + ' was groomed last night.');
    if (req.powder && !groomed.length && (d === 'most' || d === 'extreme')) out.push('Ungroomed, so it holds the fresh snow.');
    if (lap && prev.queue != null) {
      var q = Math.round(prev.queue);
      out.push(q <= 2 ? M.liftName(prev.pid) + ' usually has almost no line at ' + C.hhmm(prev.at) + '.'
                      : 'The line at ' + M.liftName(prev.pid) + ' runs about ' + q + ' minutes at ' + C.hhmm(prev.at) + ', shorter than most nearby.');
    }
    if (!lap && next) out.push('This is the way across to ' + M.liftName(next.pid) + '.');
    else if (!next) out.push('This is the way home to ' + ((req.finish) || 'the base') + '.');
    if (nextStop && nextStop.at - r.at < 40) out.push('It keeps you close to ' + nextStop.venue + ' for ' + (nextStop.stop === 'break' ? 'your break' : 'lunch') + ' at ' + C.hhmm(nextStop.at) + '.');
    var k = r.runs.join('>'), n = 0, tot = 0;
    rows.forEach(function (x, xi) { if (x.kind === 'ski' && x.runs && x.runs.join('>') === k) { tot++; if (xi <= i) n++; } });
    if (tot > 1) out.push('Run ' + n + ' of ' + tot + ' on this line today.');
    return out.slice(0, 4).join(' ');
  }
  function openWhy(g) {
    var old = document.querySelector('.skwhy');
    var same = old && old.previousElementSibling === g;
    if (old) old.remove();
    if (same) return;
    var i = +g.getAttribute('data-ri');
    var box = document.createElement('div');
    box.className = 'skwhy';
    box.innerHTML = esc(whyRow(i)) +
      '<div class="tb"><button data-v="1">' + THUP + 'More like this</button>' +
      '<button data-v="-1">' + THDN + 'Not for me</button></div>';
    g.parentNode.insertBefore(box, g.nextSibling);
    box.addEventListener('click', function (e) {
      e.stopPropagation();
      if (box.getAttribute('data-done')) return;
      var b = e.target.closest('button');
      if (!b) return;
      box.setAttribute('data-done', '1');
      var v = +b.getAttribute('data-v'), r = LAST.plan.rows[i], mr = baseOf(mainRun(r.runs));
      learn('runs', mr, v);
      var msg;
      if (v > 0) {
        b.classList.add('on');
        msg = 'Got it. ' + mr + ' gets more laps on days like this.';
      } else {
        var bad = runsOfBase(mr);
        var done = swapAt(i, function (L) { return !L.runs.some(function (x) { return bad.indexOf(x) >= 0; }); });
        msg = done ? swapWords(done) + ' Pass on ' + mr + ' once more and I will leave it out of your days.'
                   : 'Noted. There is no other way down this chair to the same spot, so it stays today. Pass on it once more and I will leave it out.';
        var ans = document.getElementById('dayans');
        if (ans && done) { ans.textContent = msg; reveal('dayans'); }
      }
      /* a swap redraws the list, so open the panel again on the new run */
      if (!box.isConnected) {
        var ng = document.querySelector('.skg[data-ri="' + i + '"]');
        if (ng) { openWhy(ng); box = document.querySelector('.skwhy') || box; }
      }
      var ok = box.querySelector('.ok') || box.appendChild(document.createElement('div'));
      ok.className = 'ok'; ok.textContent = msg;
    });
  }
  function wireWhy() {
    var lad = document.getElementById('dayladder');
    if (!lad || lad.getAttribute('data-why')) return;
    lad.setAttribute('data-why', '1');
    lad.addEventListener('click', function (e) {
      var g = e.target.closest('.skg');
      if (g && LAST && LAST.plan) openWhy(g);
    });
  }

  function fill(plan, req, audit) {
    var M = plan.M;
    var lifts = plan.rows.filter(function (r) { return r.kind === 'lift'; }).length;
    var ans = document.getElementById('dayans');
    if (ans) ans.textContent = sentence(plan, req);
    var card = document.getElementById('daycard');
    if (card) {
      var h = card.querySelector('.skht h2');
      if (h) h.textContent = title(req, plan);
      var sum = card.querySelector('.sum b');
      if (sum) sum.textContent = sentence(plan, req);
      var rest = card.querySelector('.sum');
      if (rest) {
        var tail = rest.childNodes[rest.childNodes.length - 1];
        var nA = areasIn(plan);
        var extra = nA > 1 ? nA + ' areas, cleared one at a time rather than criss-crossed.' : '';
        extra += ' ' + liveLine(req);
        if (audit.note.length) extra += ' ' + audit.note.join(' ');
        if (audit.bad.length) extra += ' Check: ' + audit.bad.join('; ');
        if (tail && tail.nodeType === 3) tail.textContent = ' ' + extra;
      }
      var g = card.querySelectorAll('.g4 div');
      if (g.length >= 4) {
        g[0].querySelector('b').textContent = Math.round(plan.rise).toLocaleString();
        g[1].querySelector('b').textContent = lifts;
        g[2].querySelector('b').textContent = C.hhmm(plan.finish);
        g[3].querySelector('b').textContent = areasIn(plan);
        g[3].querySelector('span').textContent = 'AREAS';
      }
    }
    var lad = document.getElementById('dayladder');
    if (lad) {
      var maprow = lad.querySelector('.maprow');
      lad.innerHTML = (maprow ? maprow.outerHTML : '') + ladder(plan);
      wireWhy();
    }
  }

  // ── take over the composer ────────────────────────────────────────────
  // His field was a demo that typed one canned sentence. Same field, same look,
  // now a real one you can type anything into.
  /* THE PROMPT HAS TO BEHAVE LIKE A PROMPT. His rotating line was written into
     the field as real text, so tapping in left it there to be deleted by hand,
     and anything not deleted got sent as the request. It now lives on the
     element as data-ph and is drawn by CSS, which means there is nothing to
     delete and nothing to send. */
  function isPrompt(t, f) {
    t = (t || '').trim();
    if (!t || t === 'Reply to SKOPE') return true;
    /* the line we are currently showing as the placeholder is never input */
    if (f && t === (f.getAttribute('data-ph') || '').trim()) return true;
    try {
      return (window.PROMPTS || []).indexOf(t) >= 0;
    } catch (e) { return false; }
  }
  function phCss() {
    if (document.getElementById('skope-ph-css')) return;
    var st = document.createElement('style');
    st.id = 'skope-ph-css';
    st.textContent = '#fld:empty:before{content:attr(data-ph);opacity:.42;pointer-events:none}' +
      /* the runs of one descent sit in one tappable group; tapping it opens
         a small panel under it with the reason and two thumbs. Nothing new
         shows until he taps, and it uses the plate's own quiet look. */
      '.skg{display:block;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.skg>.step+.step{margin-top:7px}' +
      '.skwhy{margin-top:7px;padding:11px 12px;border-radius:12px;background:#F6F5FB;border:1px solid rgba(46,42,68,.05);' +
        'font-size:12.5px;line-height:1.4;color:#2E2A44}' +
      '.skwhy .tb{display:flex;gap:8px;margin-top:9px}' +
      '.skwhy button{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:32px;border-radius:9px;' +
        'border:1px solid rgba(46,42,68,.12);background:#fff;color:#2E2A44;font:inherit;font-size:12px;font-weight:700}' +
      '.skwhy button svg{width:15px;height:15px}' +
      '.skwhy button.on{background:#2E2A44;color:#fff;border-color:#2E2A44}' +
      '.skwhy .ok{margin-top:8px;font-size:11.5px;opacity:.7}';
    document.head.appendChild(st);
  }
  function toPlaceholder(f) {
    var t = (f.textContent || '').trim();
    if (!isPrompt(t, f)) return;
    if (t) f.setAttribute('data-ph', t);
    else if (!f.getAttribute('data-ph')) f.setAttribute('data-ph', 'Type to SKOPE your day');
    if (f.textContent !== '') f.textContent = '';
  }

  function wire() {
    var f = document.getElementById('fld');
    if (!f) return;
    f.setAttribute('contenteditable', 'true');
    f.removeAttribute('onclick');
    phCss();
    toPlaceholder(f);
    /* if anything else on the page writes a prompt back in, catch it the
       moment he taps rather than making him clear it */
    f.addEventListener('focus', function () { toPlaceholder(f); });
    f.addEventListener('blur', function () { toPlaceholder(f); });
    f.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); }
    });
    var snd = document.querySelector('.comp .snd');
    if (snd) { snd.removeAttribute('onclick'); snd.addEventListener('click', go); }
    document.querySelectorAll('.mapb, .maprow button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (window.SKOPE_MAP) window.SKOPE_MAP.open(LAST && LAST.plan);
      });
    });
  }

  function go() {
    var f = document.getElementById('fld');
    var text = (f.textContent || '').trim();
    if (!text || !READY || isPrompt(text, f)) return;
    f.textContent = '';
    f.className = '';
    f.setAttribute('data-ph', 'Reply to SKOPE');

    var slate = document.getElementById('slate');
    if (slate) slate.style.display = 'none';
    var thread = document.getElementById('daythread');
    if (thread) thread.classList.add('on');
    var bub = thread && thread.querySelector('.bub');
    if (bub) bub.textContent = text;

    ['dayans', 'daycard', 'dayacts'].forEach(function (id) {
      var e = document.getElementById(id);
      if (e) e.style.display = 'none';
    });
    var wait = document.createElement('div');
    wait.className = 'ans wait'; wait.id = 'daywait';
    wait.innerHTML = '<i>&bull;</i><i>&bull;</i><i>&bull;</i>';
    var ans = document.getElementById('dayans');
    if (ans) ans.insertAdjacentElement('beforebegin', wait);

    setTimeout(function () { build(text); }, 40);
  }

  function reveal(id) {
    var e = document.getElementById(id);
    if (!e) return;
    // REMOVE the inline display rather than setting one. Forcing block flattened
    // the START SKOPE / SAVE FOR LATER row, which is a flex row in his CSS, and
    // the elements only need their inline display:none taken off to lay out the
    // way he built them.
    e.style.removeProperty('display');
    // AND DO NOT TOUCH THE CARD'S ANIMATION. The living wash on SKOPE SPECIAL
    // is a CSS animation on that element, so putting a rise on it replaced the
    // wash and the header came out flat grey instead of alpenglow. The rise
    // belongs to the plain answer line only.
    if (id === 'dayans') e.style.animation = 'rise .34s cubic-bezier(.3,.9,.3,1) both';
  }

  /* WHICH LUNCH PLACES YOU CAN ACTUALLY GET TO TODAY.
     No point offering Two Elk when Sourdough is not turning. */
  function openVenues() {
    var names = [], v = DATA && DATA.ops && DATA.ops.venues;
    if (!v) return names;
    Object.keys(v).forEach(function (n) {
      var ride = v[n].ride || [];
      /* THE BASES COUNT. They carry no lift because you ski to them, and
         skipping them meant the question never offered Vail Village,
         Lionshead or Golden Peak - which is where he eats. */
      if (!ride.length) { names.push(n); return; }
      var ok = ride.some(function (p) {
        return !(LIVE && LIVE.count) || LIVE.closedToday.indexOf(p) < 0;
      });
      if (ok) names.push(n);
    });
    return names;
  }

  function req0Venue(parsed) {
    return (parsed && parsed.lunch && parsed.lunch[0]) ? parsed.lunch[0] : 'that lunch stop';
  }

  /* HIS CALL, 2026-12-18: lunch and breaks are an important piece of the
     day, so whichever he did not mention gets asked about, every day,
     once, in one question. */
  var PENDWHAT = null;
  /* RUNS HE NAMES ARE RUNS HE WANTS. "More Northstar runs", "ski Wildcard":
     nothing read a run's name out of a message, so naming one did nothing.
     Each run on the mountain is matched by its plain name (Northstar finds
     Northstar top and bottom). A name that is also a lift, a base or a
     restaurant (Northwoods, Sourdough, Avanti) only counts as a run when it
     is followed by "run" or "runs". */
  /* ------------------------------------------------------------ learning
     SKOPE LEARNS FROM WHAT HE CHANGES, SO IT STOPS HAVING TO ASK. Every
     "get rid of", "more", swap, "no catwalks" and thumb is written down on
     this phone, at most once per item per day. Twice on two different days
     and it becomes the default: a run he keeps taking out stays out, a run
     he keeps asking for gets laps, a chair he keeps dropping is dropped, and
     "no catwalks" is assumed. Anything he says in the message itself always
     wins over what was learned, and "forget X" takes it back. */
  var LKEY = 'skope-learn', DAYID = String(Date.now());
  function learnGet() { try { return JSON.parse(localStorage.getItem(LKEY) || '{}') || {}; } catch (e) { return {}; } }
  function learnSet(o) { try { localStorage.setItem(LKEY, JSON.stringify(o)); } catch (e) {} }
  function baseOf(run) { return String(run || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); }
  function learn(kind, name, delta) {
    if (!name) return;
    var L = learnGet(); L[kind] = L[kind] || {};
    var e = L[kind][name] || {s: 0, d: []}, tag = DAYID + (delta > 0 ? '+' : '-');
    if (e.d.indexOf(tag) >= 0) return;
    e.d.push(tag); if (e.d.length > 16) e.d = e.d.slice(-16);
    e.s = Math.max(-4, Math.min(4, e.s + delta));
    L[kind][name] = e; learnSet(L);
  }
  function learnFrom(text) {
    try {
      var seen = {};
      namedRuns(dropPart(text), true).forEach(function (r) { var b = baseOf(r); if (!seen[b]) { seen[b] = 1; learn('runs', b, -1); } });
      namedRuns(keepPart(text)).forEach(function (r) { var b = baseOf(r); if (!seen[b]) { seen[b] = 1; learn('runs', b, 1); } });
      namedLifts(dropPart(text)).forEach(function (p) { learn('lifts', p, -1); });
      if (PR.parse(text, {season: 'early'}).noRoads) learn('roads', 'no', 1);
    } catch (e) {}
  }
  function runsOfBase(b) {
    var out = [];
    Object.keys((DATA && DATA.runs) || {}).forEach(function (r) { if (baseOf(r) === b) out.push(r); });
    return out;
  }
  /* what was learned, turned into the request. Returns the plain words for
     the card, so he can always see why a day looks the way it does. */
  function applyLearned(req, text) {
    var L = learnGet(), said = {}, note = [];
    (req.favRuns || []).concat(req.avoidRuns || []).forEach(function (r) { said[baseOf(r)] = 1; });
    var like = {}, skip = [], fav = [];
    Object.keys(L.runs || {}).forEach(function (b) {
      var e = L.runs[b];
      if (said[b] || !e) return;
      if (e.s <= -2) { req.avoidRuns = (req.avoidRuns || []).concat(runsOfBase(b)); skip.push(b); }
      else if (e.s >= 2) { runsOfBase(b).forEach(function (r) { like[r] = Math.min(2.5, e.s * 0.75); }); fav.push(b); }
    });
    if (fav.length) req.likeRuns = like;
    var named = namedLifts(text);
    Object.keys(L.lifts || {}).forEach(function (p) {
      var e = L.lifts[p];
      if (!e || e.s > -2 || named.indexOf(p) >= 0) return;
      req.dropLifts = (req.dropLifts || []).concat([p]);
      skip.push(M0liftName(p));
    });
    if (L.roads && L.roads.no && L.roads.no.s >= 2 && (req.band || 4) >= 2 && !req.noRoads &&
        !/\b(cat ?tracks?|catwalks?|roads?)\b/i.test(keepPart(text))) {
      req.noRoads = true; note.push('keeping you off the long cat tracks');
    }
    if (skip.length) note.unshift('leaving out ' + list(skip));
    if (fav.length) note.unshift('working in ' + list(fav));
    return note.length ? 'From your past changes, I am ' + list(note) + '. Say "forget" and the name to undo any of it.' : '';
  }
  function list(a) {
    if (a.length <= 1) return a.join('');
    if (a.length === 2) return a[0] + ' and ' + a[1];
    return a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1];
  }
  function M0liftName(p) { return ((DATA && DATA.pods && DATA.pods[p]) || {}).name || p; }
  /* "forget Ruder's Run", "forget what you learned" */
  function forget(text) {
    var t = String(text || '');
    if (!/^\s*(please\s+)?(forget|unlearn|reset)\b/i.test(t)) return false;
    var L = learnGet(), gone = [];
    if (/\b(everything|all|what you(?:'ve)? learned|my (?:changes|edits|preferences))\b/i.test(t)) {
      learnSet({}); gone.push('everything I had learned from your changes');
    } else {
      namedRuns(t, true).forEach(function (r) { var b = baseOf(r); if (L.runs && L.runs[b]) { delete L.runs[b]; if (gone.indexOf(b) < 0) gone.push(b); } });
      namedLifts(t).forEach(function (p) { if (L.lifts && L.lifts[p]) { delete L.lifts[p]; gone.push(M0liftName(p)); } });
      if (/\b(cat ?tracks?|catwalks?|roads?)\b/i.test(t) && L.roads) { delete L.roads; gone.push('the no cat tracks default'); }
      learnSet(L);
    }
    var ans = document.getElementById('dayans');
    if (ans) {
      ans.textContent = gone.length ? 'Done. I forgot ' + list(gone) + '.' : 'I had nothing learned under that name.';
      reveal('dayans');
    }
    return true;
  }

  function namedRuns(text, roadsToo) {
    var out = [], t = ' ' + String(text || '').toLowerCase().replace(/[\u2019']/g, "'") + ' ';
    if (!DATA || !DATA.runs) return out;
    var other = {};
    Object.keys(DATA.pods || {}).forEach(function (p) {
      var n = String((DATA.pods[p] || {}).name || '').toLowerCase();
      n.split(/\s+(?:express|gondola|bahn|#)/)[0].split(' ').length && (other[n.replace(/ express$| gondola$/, '').trim()] = 1);
    });
    ['vail village', 'lionshead', 'golden peak', 'cascade', 'mid-vail', 'two elk', "eagle's nest", 'blue sky'].forEach(function (b) { other[b] = 1; });
    var bases = {};
    Object.keys(DATA.runs).forEach(function (r) {
      var b = r.toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/[\u2019']/g, "'").trim();
      if (b.length < 4 || (!roadsToo && /road|catwalk|connector|line$|access/.test(b))) return;
      (bases[b] = bases[b] || []).push(r);
    });
    Object.keys(bases).sort(function (a, b) { return b.length - a.length; }).forEach(function (b) {
      var esc = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var need = other[b] ? '\\s+runs?\\b' : '';
      if (new RegExp("[^a-z']" + esc + need + "(?![a-z])").test(t)) out = out.concat(bases[b]);
    });
    return out;
  }

  /* "GET RID OF THIS, GET RID OF THAT." The pieces of a message that take
     something out, and the rest. A run or chair named after "no", "skip",
     "get rid of", "less", "without", "avoid" or "don't" is taken out of the
     day; everything else named is wanted. */
  var DROPRE = /\b(?:instead of|rather than|no more|no|not|skip|get rid of|remove|drop|less|fewer|without|avoid|don'?t (?:do|want|ski|ride)|cut|lose|take out)\b((?:\b[a-z]\.|[^,.;!?])*)/gi;
  function dropPart(text) {
    var out = [], m;
    DROPRE.lastIndex = 0;
    while ((m = DROPRE.exec(String(text || '')))) {
      var c = m[1];
      /* "no lunch", "no breaks", "no catwalks", "no greens" are not runs */
      if (/^\s*(?:the\s+)?(?:lunch|breaks?|stops?|download(?:ing)?)\b/i.test(c)) continue;
      if (/^\s*(?:the\s+)?(?:cat ?tracks?|catwalks?|roads?|greens?|blues?|blacks?|flats?)(?:\s+runs?)?\s*(?:please|today)?\s*$/i.test(c)) continue;
      out.push(c);
    }
    return out.join(' , ');
  }
  function keepPart(text) {
    DROPRE.lastIndex = 0;
    return String(text || '').replace(DROPRE, ' ');
  }
  function namedLifts(text) {
    var out = [], t = ' ' + String(text || '').toLowerCase() + ' ';
    if (!DATA || !DATA.pods) return out;
    Object.keys(DATA.pods).forEach(function (p) {
      if (/d$|dm$|md$/.test(p) && p !== 'p6m') return;
      var n = String((DATA.pods[p] || {}).name || '').toLowerCase().replace(/\s+express$|\s+lift$/, '').trim();
      var num = String((DATA.pods[p] || {}).num || '');
      if (n.length >= 4 && t.indexOf(' ' + n) >= 0) out.push(p);
      else if (num && new RegExp('(?:#|chair\\s*|lift\\s*)' + num + '\\b').test(t)) out.push(p);
    });
    /* a whole area: "skip Lionshead", "no Blue Sky" */
    var A = (DATA.ops && DATA.ops.areas) || {};
    Object.keys(A).forEach(function (a) {
      a.toLowerCase().split(/\s*(?:&|\/)\s*/).forEach(function (w) {
        w = w.replace(/\s+bowl$|\s+basin$/, '').trim();
        if (w.length >= 4 && t.indexOf(' ' + w) >= 0) out = out.concat(A[a]);
      });
    });
    return out;
  }

  /* Swap the run on one lap for another way down the same chair to the same
     bottom. want(L) says which lines are acceptable; the closest in time wins
     among them. The rest of the day only shifts by the minutes the new run
     takes. */
  function swapAt(i, want) {
    var plan = LAST.plan, M = plan.M, rows = plan.rows, r = rows[i];
    if (!r || r.kind !== 'ski' || !r.runs) return null;
    var prev = rows[i - 1], next = null;
    for (var j = i + 1; j < rows.length; j++) if (rows[j].kind === 'lift') { next = rows[j]; break; }
    if (!prev || prev.kind !== 'lift' || !next) return null;
    var top = M.topOf(prev.pid), end = M.boardOf[next.pid];
    if (!top || !end) return null;
    var lines = M.lapLines(top, end, 25), oldL = null, pickL = null, cnt = {};
    rows.forEach(function (x) { if (x.kind === 'ski' && x.runs) { var k = x.runs.join('>'); cnt[k] = (cnt[k] || 0) + 1; } });
    lines.forEach(function (L) { if (L.runs.join('>') === r.runs.join('>')) oldL = L; });
    lines.forEach(function (L) {
      if (L.runs.join('>') === r.runs.join('>') || (cnt[L.runs.join('>')] || 0) >= 3 || !want(L)) return;
      var d = oldL ? Math.abs(L.minutes - oldL.minutes) : 0;
      if (!pickL || d < pickL.d) pickL = {L: L, d: d};
    });
    if (!pickL) return null;
    var line = pickL.L, delta = oldL ? Math.round(line.minutes - oldL.minutes) : 0, was = r.runs.slice();
    rows[i] = {kind: 'ski', runs: line.runs.slice(), at: r.at};
    if (delta) {
      for (var k = i + 1; k < rows.length; k++) if (typeof rows[k].at === 'number') rows[k].at += delta;
      plan.finish += delta;
      if (plan.lunchAt != null && plan.lunchAt > r.at) plan.lunchAt += delta;
    }
    try { fill(plan, LAST.req, P.audit(plan, LAST.req)); } catch (e) {}
    return {line: line, delta: delta, was: was, lift: prev.pid};
  }
  function swapWords(done) {
    var nm = (DATA.pods[done.lift] || {}).name || 'that lift';
    return 'Swapped on the ' + nm + ' lap: ' + done.line.runs.join(' > ') +
      ' instead of ' + done.was.join(' > ') + '. Everything else stays' +
      (done.delta ? ', and the rest of the day moves ' + Math.abs(done.delta) + ' minute' +
       (Math.abs(done.delta) === 1 ? '' : 's') + (done.delta > 0 ? ' later.' : ' earlier.') : '.');
  }
  function swapLap(text) {
    var t = String(text || '');
    if (!/\b(swap|instead|switch|replace|rather than|change .* to|how about|what about|can we do|let'?s do|could we do)\b/i.test(t)) return false;
    var plan = LAST.plan, rows = plan.rows;
    if (!plan.M || !plan.M.lapLines) return false;
    var outTxt = '', inTxt = t;
    var m1 = t.match(/instead of ([^,.;!?]+?)(?:,|\s+(?:do|ski|take|go|run|i'?ll)\b|$)/i) ||
             t.match(/(?:swap|switch|replace)\s+(?:out\s+)?([^,.;!?]+?)\s+(?:for|with|to)\b/i) ||
             t.match(/rather than ([^,.;!?]+)/i);
    if (m1) { outTxt = m1[1]; inTxt = t.replace(m1[0], ' '); }
    var Y = namedRuns(inTxt, true), X = outTxt ? namedRuns(outTxt, true) : [];
    if (!Y.length) return false;
    var lapNo = (t.match(/\blap\s*(\d+)/i) || [])[1];
    var liftIdx = 0, done = null;
    for (var i = 0; i < rows.length && !done; i++) {
      if (rows[i].kind === 'lift') liftIdx++;
      var r = rows[i];
      if (r.kind !== 'ski' || !r.runs || !r.runs.length) continue;
      if (lapNo && liftIdx !== +lapNo) continue;
      if (X.length && !r.runs.some(function (x) { return X.indexOf(x) >= 0; })) continue;
      if (r.runs.some(function (x) { return Y.indexOf(x) >= 0; })) continue;
      done = swapAt(i, function (L) {
        return L.runs.some(function (x) { return Y.indexOf(x) >= 0; }) &&
               !(X.length && L.runs.some(function (x) { return X.indexOf(x) >= 0; }));
      });
    }
    if (!done) return false;
    /* a swap is a small vote: what went in is wanted, what came out less so */
    learn('runs', baseOf(mainRun(done.line.runs)), 1);
    learn('runs', baseOf(mainRun(done.was)), -0.5);
    var ans = document.getElementById('dayans');
    if (ans) ans.textContent = swapWords(done);
    reveal('dayans'); reveal('daycard'); reveal('dayacts');
    return true;
  }
  /* the run a lap is named for: the longest one that is not a cat track */
  function mainRun(runs) {
    var best = null, bl = -1, LEN = (DATA && DATA.len_mi) || {};
    (runs || []).forEach(function (r) {
      var d = String((DATA.runs || {})[r] || '');
      if (d.indexOf('road') === 0) return;
      var l = typeof LEN[r] === 'number' ? LEN[r] : ((LEN[r] && LEN[r][0]) || 0.3);
      if (l > bl) { bl = l; best = r; }
    });
    return best || (runs || [])[0];
  }

  /* ---------------------------------------------------------------- live
     "Running 20 minutes late", "my legs are done", "take me home", "is
     anything closed?" What he has skied stays; the rest is rebuilt from the
     next chair he is heading for. "It's 1:15" tells it where he is on the
     plan; without it, the phone's clock does. */
  function nowMin(text) {
    var m = String(text || '').toLowerCase().match(/\b(?:it'?s|its|now|currently|it is)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (m) {
      var h = +m[1], mi = +(m[2] || 0);
      if (m[3] === 'pm' && h < 12) h += 12;
      if (!m[3] && h < 8) h += 12;
      return h * 60 + mi;
    }
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
  function useLive(res, words) {
    LAST.cut = res.from.at;
    LAST.plan = {rows: res.rows, rise: res.rise, finish: res.finish, lunchAt: res.lunchAt, M: res.M};
    try { window.SKOPE_BRIDGE_LAST = LAST; } catch (e) {}
    try { fill(LAST.plan, LAST.req, P.audit(LAST.plan, LAST.req)); } catch (e) {}
    var ans = document.getElementById('dayans');
    if (ans) ans.textContent = words;
    reveal('dayans'); reveal('daycard'); reveal('dayacts');
  }
  function liveCmd(text) {
    if (!LAST || !LAST.plan || !P.replan) return false;
    var t = ' ' + String(text || '').toLowerCase().replace(/[\u2019]/g, "'") + ' ';
    var mN = t.match(/(\d+)\s*(?:min(?:ute)?s?)\s*(?:late|behind)/);
    var late = mN ? +mN[1] : /half an hour (?:late|behind)/.test(t) ? 30 : /an hour (?:late|behind)/.test(t) ? 60 :
               /running late|behind schedule|slept in|late start|running behind|we'?re late|i'?m late/.test(t) ? 15 : 0;
    var tired = /legs (?:are )?(?:done|dead|shot|cooked|gone|toast|tired)|i'?m (?:tired|wiped|exhausted|cooked|beat|gassed|spent)|we'?re (?:tired|wiped|cooked)|take it easy|need (?:something )?easier/.test(t);
    var home = /(?:head(?:ing)?|go(?:ing)?|take (?:me|us)|get (?:me|us)) (?:home|down|in|back) now\b|take (?:me|us) home\W*$|done for the day|call(?:ing)? it(?: a day)?|i'?m done\b|we'?re done\b|end (?:the day )?(?:now|here)\b/.test(t);
    var check = /anything (?:closed|shut|down)|what'?s (?:closed|shut)|is (?:anything|something|a lift|a chair) (?:closed|shut|on hold|down)|check (?:the )?(?:lifts|closures)/.test(t);
    if (!late && !tired && !home && !check) return false;
    if (/\bnew day\b|\bstart over\b|\bfrom scratch\b/.test(t)) return false;
    try { if (PR.parse(text, {season: 'early'}).start) return false; } catch (e) {}
    var rows = LAST.plan.rows, first = rows.length ? rows[0].at : 0;
    /* WHERE IS HE ON THE PLAN. A time in the message says it. Otherwise the
       phone's clock, if the day is happening now; otherwise the last time he
       gave; otherwise ask, rather than guess and rebuild from the wrong spot. */
    var said = /\b(?:it'?s|its|now|currently|it is)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i.test(text);
    var cut = nowMin(text);
    if (!said && (cut < first || cut >= LAST.plan.finish || (LAST.req && LAST.req.date !== todayISO()))) {
      if (LAST.cut != null) cut = LAST.cut;
      else if (late && !tired && !home) cut = first;   /* late before the day starts: a late start */
      else {
        var aq = document.getElementById('dayans');
        if (aq) { aq.textContent = 'Where are you on the plan? Tell me the time, like "it\'s 1:15, take me home", and I will go from there.'; reveal('dayans'); }
        return true;
      }
    }
    cut = Math.max(cut, first);
    LAST.cut = cut;
    var opts = {cut: cut, late: late}, req = LAST.req, M = LAST.plan.M, words;
    var place = function (res) { return M.liftName(res.from.pid) + ' at ' + C.hhmm(res.from.at); };
    var fin = req.finish || req.start;
    if (LIVE && LIVE.count) {
      opts.closedLifts = LIVE.closedToday.filter(function (p) { return (req.closedLifts || []).indexOf(p) < 0; });
      opts.liveWaits = LIVE.waits;
    }
    if (TRAILS && !TRAILS.stale) opts.closedRuns = TRAILS.closedRuns.filter(function (r) { return (req.closedRuns || []).indexOf(r) < 0; });
    var newly = (opts.closedLifts || []).filter(function (p) {
      return rows.some(function (r) { return r.kind === 'lift' && r.pid === p && r.at >= cut; });
    });
    if (check && !late && !tired && !home && !newly.length) {
      var a0 = document.getElementById('dayans');
      if (a0) { a0.textContent = 'Nothing on the rest of your day has closed. Every chair still to come is turning.'; reveal('dayans'); }
      return true;
    }
    if (home) opts.home = true;
    else if (tired) {
      opts.easier = true;
      var fb = C.mins(req.finishBy || '15:30');
      opts.finishBy = (function (m) { m = Math.round(m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); })(Math.max(cut + 60, fb - 45));
    }
    var res = P.replan(LAST.plan, req, opts);
    if (!res) {
      var a1 = document.getElementById('dayans');
      if (a1) { a1.textContent = 'You are already on the way down to ' + fin + ', so there is nothing left to change.'; reveal('dayans'); }
      return true;
    }
    var shut = newly.length ? newly.map(function (p) { return M.liftName(p); }) : [];
    var lead = shut.length ? list(shut) + (shut.length > 1 ? ' are' : ' is') + ' closed now, so ' : '';
    if (home) {
      words = lead + 'Straight home from ' + place(res) + '. You are at ' + fin + ' by ' + C.hhmm(res.finish) + '.';
    } else if (tired) {
      words = lead + 'Easier from here, starting at ' + place(res) + ': ' +
        (res.req2.wantDiff && res.req2.wantDiff.length ? 'blues' + (res.req2.wantDiff.indexOf('most') >= 0 ? ' and a few blacks' : '') : 'easier runs') +
        ' and no long cat tracks. You are down at ' + fin + ' by ' + C.hhmm(res.finish) + '. Say "take me home" to go straight down instead.';
    } else {
      words = lead + 'Rebuilt from ' + place(res) + (late ? ', ' + late + ' minutes behind the plan' : '') + '.' +
        (res.lunchAt && req.lunch && !rows.slice(0, res.from.index).some(function (r) { return r.kind === 'lunch'; }) ?
          ' Lunch at ' + req.lunch[0] + ' is at ' + C.hhmm(res.lunchAt) + '.' : '') +
        (res.lunchDropped ? ' Lunch at ' + req.lunch[0] + ' no longer fits, so it is off.' : '') +
        ' You still finish at ' + fin + ' at ' + C.hhmm(res.finish) + '.';
    }
    useLive(res, words);
    return true;
  }
  /* A CHAIR THAT STOPS DURING THE DAY. The lift feed is read every five
     minutes; if a chair still to come on today's plan has closed since it
     was built, the rest of the day is rebuilt around it and he is told. */
  function watchClosures() {
    setInterval(function () {
      try {
        if (!LAST || !LAST.plan || !LIVE || !LIVE.count || !LAST.req || LAST.req.date !== todayISO()) return;
        var now = nowMin(''), rows = LAST.plan.rows;
        if (!rows.length || now < rows[0].at || now >= LAST.plan.finish) return;
        var gone = LIVE.closedToday.filter(function (p) {
          return (LAST.req.closedLifts || []).indexOf(p) < 0 &&
                 rows.some(function (r) { return r.kind === 'lift' && r.pid === p && r.at >= now; });
        });
        if (gone.length) liveCmd('anything closed?');
        LAST.req.closedLifts = (LAST.req.closedLifts || []).concat(gone);
      } catch (e) {}
    }, 5 * 60 * 1000);
  }

  /* ------------------------------------------------------------- groups
     "My wife is a beginner", "the kids are on greens", "my buddy rips":
     who else is coming and at what level. Their clause comes out of the
     message before his own level is read, so a beginner in the group does
     not make him one. */
  var GROUPNOTE = '';
  var WHO = "wife|husband|girlfriend|boyfriend|partner|fianc[eé]e?|kids?|son|daughter|friends?|buddy|buddies|dad|father|mom|mother|brother|sister|cousin|parents|family|group";
  function bandWords(c) {
    if (/\b(never skied|first[- ]tim|beginner|learning|greens?|lessons?|new to skiing)\b/.test(c)) return 1;
    if (/\b(intermediate|blues?|cruis|groomers?)\b/.test(c)) return 2;
    if (/\b(advanced|blacks?|strong|bumps|moguls)\b/.test(c)) return 3;
    if (/\b(expert|rips?|double blacks?|anything|everything)\b/.test(c)) return 4;
    return null;
  }
  function groupOf(text) {
    var t = String(text || ''), others = [], rest = t;
    var re = new RegExp("\\b(?:with )?(?:my|our)\\s+(" + WHO + ")\\b([^,.;!?]*)", 'gi'), m;
    while ((m = re.exec(t))) {
      var b = bandWords(m[2].toLowerCase());
      if (!b) continue;
      var lab = m[1].toLowerCase();
      if (!others.some(function (o) { return o.label === lab; })) others.push({label: lab, band: b});
      rest = rest.replace(m[0], ' ');
    }
    return {others: others, rest: rest};
  }
  var LEVEL = {1: 'greens', 2: 'blues', 3: 'blues and blacks', 4: 'the whole mountain'};
  function groupLine(o, p3, plan, req) {
    var who = o.label.charAt(0).toUpperCase() + o.label.slice(1);
    var pos = /^(wife|girlfriend|fianc[eé]e|mom|mother|sister|daughter)$/.test(o.label) ? 'her' :
              /^(husband|boyfriend|fianc[eé]|dad|father|brother|son|buddy)$/.test(o.label) ? 'his' : 'their';
    if (!p3) return who + ': I could not build a day on ' + LEVEL[o.band] + ' that meets yours, so plan theirs on its own.';
    var lifts = p3.rows.filter(function (r) { return r.kind === 'lift'; }).length;
    var meet = (req.lunch && p3.lunchAt != null && plan.lunchAt != null) ?
      ' You meet at ' + req.lunch[0] + ' at ' + C.hhmm(Math.max(p3.lunchAt, plan.lunchAt)) +
      (Math.abs(p3.lunchAt - plan.lunchAt) > 10 ? ' (one of you gets there ' + Math.round(Math.abs(p3.lunchAt - plan.lunchAt)) + ' minutes first)' : '') + '.' : '';
    return who + ' gets ' + pos + ' own day on ' + LEVEL[o.band] + ': ' + lifts + ' rides, done at ' + C.hhmm(p3.finish) + '.' + meet;
  }
  function showGroup(text) {
    var t = String(text || '').toLowerCase();
    if (!LAST || !LAST.group || LAST.group.length < 2) return false;
    var m = t.match(/\bshow (?:me )?(?:my |the |our )?([a-z]+?)(?:'?s)? (?:day|plan|runs)\b/);
    if (!m) return false;
    var who = m[1], pick = null;
    if (/^(my|me|mine|you)$/.test(who)) pick = LAST.group[0];
    LAST.group.forEach(function (g) { if (!pick && (g.label === who || g.label.replace(/s$/, '') === who.replace(/s$/, '') || /^(her|his|their)$/.test(who) && g !== LAST.group[0])) pick = g; });
    if (!pick) return false;
    LAST.plan = pick.plan;
    try { window.SKOPE_BRIDGE_LAST = LAST; } catch (e) {}
    try { fill(pick.plan, pick.req, P.audit(pick.plan, pick.req)); } catch (e) {}
    var ans = document.getElementById('dayans');
    if (ans) ans.textContent = (pick === LAST.group[0] ? 'Your day. ' : pick.label.charAt(0).toUpperCase() + pick.label.slice(1) + '\'s day. ') + sentence(pick.plan, pick.req);
    reveal('dayans'); reveal('daycard'); reveal('dayacts');
    return true;
  }

  /* -------------------------------------------------- getting there and home
     The Town of Vail's own facts: the free In-Town bus links Golden Peak,
     Vail Village and Lionshead, and the two big structures are the Vail
     Village one (for Vail Village and Golden Peak) and the Lionshead one. */
  var PARK = {
    'vail village': 'the Vail Village Parking Structure on the South Frontage Road, a short walk to Gondola One',
    'golden peak': 'the Vail Village Parking Structure and a short walk or free In-Town bus to Golden Peak (the Ford Park lot is the other option close by)',
    'lionshead': 'the Lionshead Parking Structure on the South Frontage Road, a short walk to Eagle Bahn',
    'cascade village': 'the Lionshead Parking Structure, then the free bus out to Cascade Village'
  };
  function homeWords(req) {
    if (!req) return '';
    var a = String(req.start || '').toLowerCase(), b = String(req.finish || req.start || '').toLowerCase();
    if (!a || !b || a === b || !PARK[a] || !PARK[b]) return '';
    return 'You start at ' + req.start + ' and finish at ' + req.finish + ', so take the free In-Town bus back to ' + req.start + ' at the end.';
  }
  function parkAsk(text) {
    var t = String(text || '').toLowerCase();
    if (!/\b(where (?:do|should|can) (?:i|we) park|parking|get there|getting there|bus)\b/.test(t) || /\blunch\b/.test(t)) return false;
    var base = (LAST && LAST.req && LAST.req.start) || 'Vail Village', k = String(base).toLowerCase();
    var ans = document.getElementById('dayans');
    if (!ans) return true;
    ans.textContent = 'For ' + base + ', park at ' + (PARK[k] || PARK['vail village']) + '. The free In-Town bus links Golden Peak, Vail Village and Lionshead all day, so you can leave the car where it is if you finish somewhere else.';
    reveal('dayans');
    return true;
  }

  /* ------------------------------------------------------------- goals */
  var GOALNOTE = '';
  var GOALWORDS = [
    ['woods', /\bin the woods\b/],
    ['suns', /\bsunrise to sunset\b/],
    ['riva', /\briva round ?trip\b/],
    ['bakers', /\bbaker'?s dozen\b/],
    ['bonus', /\bbonus base\b/],
    ['legacy', /\blegacy (?:laps|stops|runs)\b/],
    ['pplh', /\bpplh\b/],
    ['chairlift', /\bchair ?lift challenge\b|\bevery (?:single )?(?:lift|chair)\b|\ball (?:24|26|the) (?:lifts|chairs)\b/]
  ];
  function goalOf(text) {
    var t = ' ' + String(text || '').toLowerCase().replace(/[\u2019]/g, "'") + ' ';
    for (var i = 0; i < GOALWORDS.length; i++) if (GOALWORDS[i][1].test(t)) return GOALWORDS[i][0];
    return null;
  }
  function goalWords(GR, plan) {
    var g = GR.goal, ck = GR.check || {}, M = plan.M;
    if (!ck.met) {
      if (g.count) return 'This day gets ' + (ck.n || 0) + ' of the ' + g.count.n + ' rides ' + g.name + ' needs; that is all that fits today.';
      var miss = (ck.missingRuns || []).concat((ck.missingLifts || []).map(M0liftName));
      return 'This day gets close to ' + g.name + ' but could not fit ' + list(miss) + ' in, so it does not close the challenge.';
    }
    var when = '';
    var lifts = plan.rows.filter(function (r) { return r.kind === 'lift'; });
    if (g.pair) {
      for (var i = 0; i + 1 < lifts.length; i++) {
        var a = lifts[i].pid, b = lifts[i + 1].pid;
        if ((a === g.pair[0] && b === g.pair[1]) || (a === g.pair[1] && b === g.pair[0])) {
          when = ' (' + M.liftName(a) + ' at ' + C.hhmm(lifts[i].at) + ', then ' + M.liftName(b) + ')'; break;
        }
      }
    }
    var part = g.partOf ? ' The ' + (g.partOf - g.runs.length) + ' black' + (g.partOf - g.runs.length > 1 ? 's' : '') +
      ' (' + list(g.skipped || []) + ') are left out at your level.' : '';
    return 'This day closes ' + g.name + ': ' + g.says + when + '.' + part +
      ' You built it, so it is a SKOPE Special too, and you can rename it.';
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function askLunch(text, what) {
    PENDING = text;
    PENDWHAT = what || 'lunch';
    ASKED = false;
    var w = document.getElementById('daywait');
    if (w) w.remove();
    var ans = document.getElementById('dayans');
    if (!ans) return;
    var v = openVenues();
    var spots = v.length ? 'Open today: ' + v.slice(0, 6).join(', ') + '. ' : '';
    if (PENDWHAT === 'both')
      ans.textContent = 'Where do you want lunch, and roughly when? And any breaks, where, when, and for how long? ' +
        spots + 'Or tell me no lunch or no breaks.';
    else if (PENDWHAT === 'breaks')
      ans.textContent = 'Any breaks today? Tell me where, when, and for how long (20 minutes if you do not say). ' +
        spots + 'Or tell me no breaks.';
    else
      ans.textContent = 'Where do you want lunch, and roughly when? ' + spots +
        'Or tell me no lunch and I will ski you through.';
    reveal('dayans');
  }

  function build(text) {
    /* WAIT FOR THE MOUNTAIN TO ANSWER BEFORE PLANNING A DAY ON IT.
       Both feeds were fired off and never waited on, and the trail feed goes
       last, after the graph loads, and is a hundred kilobytes. Plan in the
       first seconds and it has not landed, so the day was built as though
       every run were open: one came back carrying Simba top, mid and bottom,
       Born Free upper, Mill Creek Road, Post Road, Windisch Way and the
       Golden Peak park, every one of them shut, and said nothing about it.
       The dots keep turning while we wait. After six seconds it builds
       anyway and says so, because a day with a caveat beats no day. */
    if (!FEEDSIN() && Date.now() - FEEDT0 < 15000) {
      setTimeout(function () { build(text); }, 150);
      return;
    }
    var req, plan, err = null, ISEDIT = false, LEARNNOTE = '', MISSNOTE = '';
    /* HIS CALL, 2026-12-16: "Ask me, because that depends on everything -
       where you are going to be, what time you are going to do it, it
       matters to the plan." The parser has always known lunch was missing;
       nothing ever asked. One question, once, then the day. */
    /* THE ANSWER TO "WHERE DO YOU WANT LUNCH" DOES NOT SAY "LUNCH".
       He answered "Vail Village at noon." Pasted onto the end of his first
       message that reads as a sentence with no lunch clause in it at all,
       so the parser found lunch still missing and asked the same question
       again. The reply IS the lunch clause, so say so when joining it on.
       And whatever happens, the question is asked once: if the answer still
       cannot be read, the day gets built without a lunch stop rather than
       asking a third time. */
    /* the answer to "ride down or ski it?" */
    if (PENDDL) {
      var skiIt = /\bski\b/i.test(text) && !/\b(down ?load|ride)\b/i.test(text);
      text = PENDDL + (skiIt ? ', ski it all the way down' : ', download at the end');
      PENDDL = null;
      DLASKED = true;
    } else if (!PENDING) {
      DLASKED = false;   /* a brand new day gets asked again */
    }
    if (PENDING) {
      var reply = text, low = ' ' + text.toLowerCase() + ' ';
      var saidNo = /^\s*(no|nope|none|nah|neither|no thanks)\W*$/i.test(text);
      var hasBreak = /\b(break|rest|warm(?:ing)? up|coffee|hot chocolate|pit stop|stop)\b/.test(low);
      var hasLunch = /\b(lunch|eat|food)\b/.test(low);
      if (PENDWHAT === 'breaks') {
        if (saidNo) reply = 'no breaks';
        else if (!hasBreak && !/\bno\b/.test(low)) reply = 'break ' + reply;
      } else if (PENDWHAT === 'both') {
        if (saidNo) reply = 'no lunch, no breaks';
        else {
          if (!hasLunch && !hasBreak) reply = 'lunch ' + reply;
          else if (!hasLunch && hasBreak && !/\bno lunch\b/.test(low)) {
            /* "Mid-Vail at noon, break at Two Elk at 2": the part before the
               break is the lunch */
            var cut = reply.search(/\b(break|rest|warm|coffee|hot chocolate|pit stop|stop)\b/i);
            var head = reply.slice(0, cut).replace(/[,\s]+(and)?\s*$/i, '');
            if (head.trim()) reply = 'lunch ' + head + ', ' + reply.slice(cut);
          }
          /* a lunch answer with no break in it means no breaks */
          if (!hasBreak) reply += ', no breaks';
        }
      } else {
        if (!hasLunch) reply = 'lunch ' + reply;
      }
      text = PENDING + ', ' + reply;
      PENDING = null;
      PENDWHAT = null;
      ASKED = true;
    }
    /* A SWAP IS ONE LAP, NOT A NEW DAY. "Do Whistle Pig instead of
       Swingsville" on a Mountain Top lap still ends at the bottom of Mountain
       Top, so only that lap changes; every other run, the lunch and the times
       stay as they were (later times move by the minute or two the new run
       takes). The day is only rebuilt when no lap can take the swap. */
    try { if (!PENDING && forget(text)) return; } catch (e) {}
    try { if (!PENDING && !PENDDL && liveCmd(text)) return; } catch (e) {}
    try { if (!PENDING && !PENDDL && (showGroup(text) || parkAsk(text))) return; } catch (e) {}
    try {
      if (!PENDING && LAST && LAST.plan && swapLap(text)) return;
    } catch (e) {}
    /* A FOLLOW-UP CHANGES THE LAST DAY, IT DOES NOT START OVER. "Can we
       add more Northstar runs?" was planned as a brand new day with nothing
       else in it, so the start, the times and the lunch at Two Elk all
       vanished. A message that names no start and reads as a change to the
       day is added onto the last request instead. */
    try {
      if (!PENDING && LAST && LAST.text && !/\bnew day\b|\bstart over\b|\bfrom scratch\b/i.test(text)) {
        var pf = PR.parse(text, {season: 'early'});
        if (!pf.start && !pf.startTime && !pf.finishBy &&
            /\b(add|more|less|fewer|swap|instead|also|can we|could we|change|replace|another|again|extra|throw in|include|skip|drop|without|lots of|a few|get rid of|remove|no more|take out|don'?t|cut)\b/i.test(text)) {
          learnFrom(text);
          text = LAST.text + ', ' + text;
          ASKED = true;   /* lunch and breaks were already settled for that day */
          ISEDIT = true;
        }
      }
    } catch (e) {}
    try {
      var parsed0 = PR.parse(groupOf(text).rest, {season: 'early'});
      var gaps0 = PR.missing(parsed0);
      var needL = gaps0.indexOf('LUNCH') >= 0, needB = gaps0.indexOf('BREAKS') >= 0;
      if (!ASKED && (needL || needB)) { askLunch(text, needL && needB ? 'both' : (needL ? 'lunch' : 'breaks')); return; }
      /* A BEGINNER IS ASKED ABOUT THE END OF THE DAY FIRST. His rules,
         2026-12-18: a ride down is only ever the last move of the day (Riva
         Bahn to its mid station aside), and a beginner has to be asked and
         told the trade-off. Asking before anything is built keeps it
         instant, and the day is then built once, the way he answered. */
      if (!DLASKED && (parsed0.band || 4) <= 1 && !parsed0.download) {
        var fin0 = String(parsed0.finish || parsed0.start || 'Vail Village');
        var gon = /lionshead/i.test(fin0) ? 'Eagle Bahn' : /golden/i.test(fin0) ? 'Riva Bahn' :
                  /cascade/i.test(fin0) ? 'Cascade Village #20' : 'Gondola One';
        PENDDL = text;
        var w6 = document.getElementById('daywait');
        if (w6) w6.remove();
        var ans6 = document.getElementById('dayans');
        if (ans6) {
          ans6.textContent = 'One thing first. At the end of the day, the way back to ' + fin0 +
            ' on skis is long, flat cat tracks that are often crowded and icy by then. ' +
            'Riding ' + gon + ' down instead is quicker and easier on tired legs, but it means finishing the last run up top a bit earlier. ' +
            'Do you want to ride down at the end, or ski it out?';
          reveal('dayans');
        }
        return;
      }
    } catch (e) { /* if the ask itself breaks, fall through and plan anyway */ }
    try {
      var GRP = groupOf(text);
      var parsed = PR.parse(GRP.rest, {season: 'early'});
      req = {start: parsed.start || 'Vail Village',
             finish: parsed.finish || parsed.start || 'Vail Village',
             startTime: parsed.startTime || '09:00',
             finishBy: parsed.finishBy || '15:30',
             band: parsed.band || 4, areas: parsed.areas,
             powder: parsed.powder, season: 'early', lunch: parsed.lunch,
             lunchMin: parsed.lunchMin || undefined, breaks: parsed.breaks || undefined,
             wantDiff: parsed.wantDiff || null, noRoads: !!parsed.noRoads,
             download: parsed.download || null,
             favRuns: namedRuns(keepPart(text)),
             avoidRuns: namedRuns(dropPart(text), true),
             dropLifts: namedLifts(dropPart(text)),
             beam: parsed.areas && parsed.areas.length > 5 ? 40 : 24,
             date: todayISO(),
             groomedRuns: (TRAILS && !TRAILS.stale && TRAILS.groomed) ? TRAILS.groomed.slice() : [],
             groomFocus: parsed.groomFocus || null,
             repeatCap: parsed.variety ? 1 : parsed.groomFocus === 'varied' ? 2 : undefined,
             order: parsed.order || null, lapLifts: parsed.lapLifts || [], firstLaps: parsed.firstLaps || [], lapAllDay: !!parsed.lapAllDay, groomOrder: parsed.groomOrder || null, variety: !!parsed.variety};
      if (!ISEDIT && !PENDING) { DAYID = String(Date.now()); learnFrom(text); }
      LEARNNOTE = applyLearned(req, text);
      // What is actually turning on the hill, if the feed answered in time.
      if (LIVE && LIVE.count) {
        req.closedLifts = (req.closedLifts || []).concat(LIVE.closedToday);
        req.liveWaits = LIVE.waits;
        req.liveHours = LIVE.hours;
        req.liveAt = LIVE.asOfMin;
      }
      /* and which runs are shut, which the lift feed knows nothing about */
      if (TRAILS && !TRAILS.stale && TRAILS.closedRuns.length) {
        req.closedRuns = (req.closedRuns || []).concat(TRAILS.closedRuns);
        /* HIS RULES FOR THE RUNS VAIL DOES NOT PUBLISH. The feed has no line
           for Jake's Ride, GS Alley, the China to Blue Sky bridge and the
           rest, so they were assumed open. He said what actually decides
           them, and those conditions are read here against the lifts that
           are turning. */
        if (window.SkopeTrails && window.SkopeTrails.closedByRule) {
          try {
            var byRule = window.SkopeTrails.closedByRule(TRAILS, function (pid) {
              if (!LIVE || !LIVE.count) return true;   /* no reading: do not shut anything on a guess */
              return LIVE.closedToday.indexOf(pid) < 0;
            });
            if (byRule.length) req.closedRuns = req.closedRuns.concat(byRule);
          } catch (e) {}
        }
      }
      /* A LIFT LINE IS OPEN WHEN ITS LIFT TURNS. The trail feed carries no
         entry for "Chair 11 Line", so it takes its answer from lift 11. */
      if (LIVE && LIVE.count && DATA && DATA.liftnum && window.SkopeTrails) {
        var byNum = {};
        Object.keys(DATA.liftnum).forEach(function (pod) {
          byNum[String(DATA.liftnum[pod])] = pod;
        });
        var shutLines = [];
        Object.keys(DATA.len_mi || {}).forEach(function (run) {
          var n = window.SkopeTrails.liftLineNum(run);
          if (!n) return;
          var pod = byNum[String(n)];
          if (pod && LIVE.closedToday.indexOf(pod) >= 0) shutLines.push(run);
        });
        if (shutLines.length) req.closedRuns = (req.closedRuns || []).concat(shutLines);
      }
      /* HIS CHALLENGES, ASKED FOR IN YOUR DAY. Built to close the goal and
         checked against his rule; the card says so only if the rows prove
         it. Built here, so by his provenance rule it is a SKOPE Special too. */
      var gid = goalOf(text);
      GOALNOTE = '';
      var dlm = String(text).match(/\b(?:last chair (?:on|at|of|up)|before (.+?) closes|make (.+?) before (?:it|they) clos)/i);
      var dpid = null;
      if (dlm) {
        var after = String(text).slice(dlm.index);
        dpid = (namedLifts(after.replace(/^last chair (?:on|at|of|up)/i, '')) || [])[0] || null;
      }
      if (dpid && P.buildDeadline) {
        var DR = P.buildDeadline(req, dpid);
        if (DR && DR.plan) {
          plan = DR.plan;
          req.goalName = 'Last Chair';
          var nm = M0liftName(dpid);
          GOALNOTE = DR.at == null ? 'I could not get you onto ' + nm + ' before it closes at ' + C.hhmm(DR.close) + '.' :
            'You load ' + nm + ' at ' + C.hhmm(DR.at) + ', ' + Math.round(DR.close - DR.at) + ' minutes before it closes at ' + C.hhmm(DR.close) + '.';
        } else plan = P.build(req);
      } else if (gid && P.buildGoal) {
        var GR = P.buildGoal(req, gid);
        req.goalName = GR.goal.name;
        if (GR.blocked) {
          var bl = GR.blocked.lifts.map(function (p) { return M0liftName(p); }).concat(GR.blocked.runs);
          GOALNOTE = GR.goal.name + ' can not be done today: ' + list(bl) + (bl.length > 1 ? ' are' : ' is') +
            ' closed. Here is a normal day instead.';
          req.goalName = null;
          plan = P.build(req);
        } else if (GR.plan) {
          plan = GR.plan;
          GOALNOTE = goalWords(GR, plan);
        } else {
          GOALNOTE = 'I could not build a day that closes ' + GR.goal.name + ', so here is a normal day.';
          req.goalName = null;
          plan = P.build(req);
        }
      } else plan = P.build(req);
      /* A RUN HE NAMED IS IN THE DAY, OR HE IS TOLD WHY NOT. If the day came
         back without it, a ride on a chair that has it is added where it
         costs least; if even that will not fit, the card says so. */
      MISSNOTE = '';
      if (plan && (req.favRuns || []).length && P.fillRuns) {
        var bases = [];
        req.favRuns.forEach(function (r) { var b0 = baseOf(r); if (bases.indexOf(b0) < 0) bases.push(b0); });
        var inDay = function (pl, b0) { return pl.rows.some(function (r) { return r.runs && r.runs.some(function (x) { return baseOf(x) === b0; }); }); };
        var lack = bases.filter(function (b0) { return !inDay(plan, b0); });
        if (lack.length) {
          try { var pf = P.fillRuns(plan, req, lack); if (pf) plan = pf; } catch (e) {}
          var still = lack.filter(function (b0) { return !inDay(plan, b0); });
          if (still.length) MISSNOTE = 'I could not fit ' + list(still) + ' into this day; the chairs that reach ' +
            (still.length > 1 ? 'them' : 'it') + ' do not fit around your lunch and finish time.';
        }
      }
      /* A LUNCH THAT WILL NOT FIT IS NOT A DEAD DAY.
         Answer "Mid-Vail around 12:30" and the one chair that reaches it
         cannot put you there inside the window, so the whole day came back
         empty and the screen said no legal day fits. Build it without the
         stop and say which part could not be honoured. */
      /* THE PLACE HE ASKED FOR, EVEN IF NOT THE MINUTE.
         His rule, 2026-12-16: every restaurant and landmark needs a clear way
         in and a clear way out, by lift or skied to, and it must not dead
         end. Mid-Vail at half twelve returned no day at all - not because
         Mid-Vail is unreachable, it sits at the top of Gondola One and the
         foot of 3 and 4, but because that one minute could not be hit and the
         whole day collapsed. So the TIME gives before the PLACE does: try
         either side of what he asked, in ten minute steps, and only drop the
         stop altogether when the place itself cannot be worked in. */
      if (!plan && req.lunch) {
        var hhmm = function (m) {
          m = ((Math.round(m) % 1440) + 1440) % 1440;
          return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
        };
        var asked = PR.clock ? req.lunch[1] : req.lunch[1];
        var hm0 = String(asked).match(/^(\d{1,2}):(\d{2})/);
        var base0 = hm0 ? (+hm0[1]) * 60 + (+hm0[2]) : null;
        var nudges = [10, -10, 20, -20, 30, -30, 45, -45];
        if (base0 !== null) {
          for (var ni = 0; ni < nudges.length && !plan; ni++) {
            var alt = {}; for (var k2 in req) alt[k2] = req[k2];
            alt.lunch = [req.lunch[0], hhmm(base0 + nudges[ni])];
            try { plan = P.build(alt); } catch (e2) { plan = null; }
            if (plan) {
              req = alt;
              LUNCHMISS = 'I could not seat you at ' + alt.lunch[0] + ' at ' + asked +
                ', so this day has you there at ' + alt.lunch[1] + ' instead.';
            }
          }
        }
        if (!plan) {
          var noPin = {}; for (var kk in req) noPin[kk] = req[kk];
          noPin.lunch = null;
          try { plan = P.build(noPin); } catch (e3) { plan = null; }
          if (plan) {
            req = noPin;
            LUNCHMISS = 'I could not work ' + req0Venue(parsed) + ' into this day at all, ' +
              'so it has no lunch stop. Name another place and I will try again.';
          }
        }
      }
      LAST = {req: req, parsed: parsed, plan: plan, text: text};
      /* A GROUP SPLITS UP AND MEETS AGAIN. Each person gets their own day
         from the same start, to the same lunch at the same time, and the
         same finish. "Show her day" puts theirs on the card. */
      GROUPNOTE = '';
      if (plan && GRP.others.length) {
        LAST.group = [{label: 'you', plan: plan, req: req}];
        GRP.others.forEach(function (o) {
          var r3 = {};
          for (var k3 in req) r3[k3] = req[k3];
          r3.band = o.band; r3.wantDiff = null; r3.favRuns = []; r3.likeRuns = null; r3.goalName = null;
          r3.avoidRuns = []; r3.dropLifts = []; r3.noRoads = o.band >= 2;
          if (o.band <= 1) r3.download = {end: true};
          var p3 = null;
          try { p3 = P.build(r3); } catch (e) { p3 = null; }
          if (p3) LAST.group.push({label: o.label, plan: p3, req: r3});
          GROUPNOTE += ' ' + groupLine(o, p3, plan, req);
        });
        if (LAST.group.length > 1) GROUPNOTE += ' Say "show ' + LAST.group[1].label + '\'s day" to see it, and "show my day" to come back.';
      }
      /* the last day built, so a check can look at what the screen actually
         made rather than reading it back off the card */
      try { window.SKOPE_BRIDGE_LAST = LAST; } catch (e) {}
    } catch (e) { err = e.message; }

    /* the planner moved lunch to make the day fit: say so, never silently */
    if (!err && plan && req && req.lunch && !LUNCHMISS && plan.lunchAt != null) {
      var wq = String(req.lunch[1]).split(':'), wantL = (+wq[0]) * 60 + (+wq[1] || 0);
      if (Math.abs(plan.lunchAt - wantL) > 10)
        LUNCHMISS = 'Lunch at ' + req.lunch[0] + ' at ' + C.hhmm(wantL) +
          ' would not fit with everything else in this day, so it is at ' + C.hhmm(plan.lunchAt) + ' instead.';
    }
    var w = document.getElementById('daywait');
    if (w) w.remove();
    var ans = document.getElementById('dayans');
    /* the note used to be written here and then overwritten a moment later
       by the day's sentence, so he never saw it. It is kept and added after. */
    var NOTE = null;
    if (!err && plan && LUNCHMISS) { NOTE = LUNCHMISS; LUNCHMISS = null; }
    if (err) {
      if (ans) { ans.textContent = 'That broke the planner: ' + err; reveal('dayans'); }
      return;
    }
    if (!plan) {
      if (ans) {
        ans.textContent = 'No legal day fits that. It is usually the clock: ' +
          'the lifts that close earliest are the ones that make a day impossible.';
        reveal('dayans');
      }
      return;
    }
    try {
      fill(plan, req, P.audit(plan, req));
    } catch (e) {
      // Filling his card touches a lot of his markup. If any one selector moves
      // in a later version, say so out loud instead of leaving a blank screen.
      document.body.setAttribute('data-skope-err', (e && e.message) || 'fill failed');
    }
    // REVEAL ALL THREE AT ONCE, and set display outright rather than clearing
    // it. The staggered rise is his demo's flourish, and it was costing the
    // card: a timed reveal that lands while the page is still busy with the
    // search can be missed entirely, and an empty gap where the plan should be
    // is a much worse trade than losing a 400ms fade.
    if (NOTE && ans) ans.textContent = (ans.textContent ? ans.textContent + ' ' : '') + NOTE;
    if (LEARNNOTE && ans) ans.textContent = (ans.textContent ? ans.textContent + ' ' : '') + LEARNNOTE;
    if (GOALNOTE && ans) ans.textContent = GOALNOTE + ' ' + (ans.textContent || '');
    if (GROUPNOTE && ans) ans.textContent = (ans.textContent || '') + GROUPNOTE;
    if (MISSNOTE && ans) ans.textContent = (ans.textContent || '') + ' ' + MISSNOTE;
    var HOMEW = homeWords(req);
    if (HOMEW && ans) ans.textContent = (ans.textContent || '') + ' ' + HOMEW;
    reveal('dayans'); reveal('daycard'); reveal('dayacts');
  }

  // DEEP LINK TO A TAB. The review board shows three screens at once, each one
  // the real app opened on a different tab, so it needs a way to say which.
  function openTab() {
    var h = (location.hash || '').replace('#', '');
    var map = {skope: 'tab-skope', planner: 'tab-skope', mountain: 'tab-mtn',
               mtn: 'tab-mtn', stats: 'tab-stats', statistics: 'tab-stats',
               home: 'tab-home'};
    var id = map[h];
    if (!id) return;
    var b = document.getElementById(id);
    if (b) setTimeout(function () { b.click(); }, 60);
  }

  function start() {
    openTab();
    window.addEventListener('hashchange', openTab);
    C = window.SKOPE_PLANNER_CORE; P = window.SKOPE_PLANNER; PR = window.SKOPE_PARSE;
    // LIVE LIFT STATUS. Fired off alongside the mountain data, never waited on.
    // If it fails, LIVE stays null and every plan is built the old way.
    /* START THE TRAIL DOWNLOAD NOW, NOT AFTER THE GRAPH.
       It was fired only once skope-plan-data.json had landed, and it is a
       hundred kilobytes, so on a phone the two waits ran back to back and
       the day was built before it arrived - the card said NO LIVE TRAIL
       READING and put Simba and Born Free upper in anyway. The fetch needs
       nothing from the graph; only reading it does. So pull it immediately,
       alongside the lift feed, and read it when the graph is ready. */
    /* FETCH THE TRAIL READER ITSELF IF THE PAGE NEVER ASKED FOR IT.
       The page served at the root is an older copy that predates the line
       that pulls in skope-trails.js, so the browser never requested the
       file and the whole run check quietly did not exist - every day came
       back saying NO LIVE TRAIL READING however many times the feed was
       fixed. Rather than reship a megabyte of HTML, ask for the one file
       here when it is missing. On a page that already has it, nothing
       changes. */
    TRAILRAW = (function () {
      if (window.SkopeTrails && window.SkopeTrails.FEED) return Promise.resolve(true);
      TRAILWHY = 'fetching skope-trails.js';
      return new Promise(function (res) {
        try {
          var sc = document.createElement('script');
          sc.src = 'skope-trails.js';
          sc.onload = function () {
            if (window.SkopeTrails && window.SkopeTrails.FEED) res(true);
            else { TRAILWHY = 'skope-trails.js loaded but gave nothing'; res(false); }
          };
          sc.onerror = function () { TRAILWHY = 'skope-trails.js is not on the server'; res(false); };
          document.head.appendChild(sc);
        } catch (e) { TRAILWHY = 'could not ask for skope-trails.js'; res(false); }
      });
    })().then(function (okTrails) {
      if (!okTrails) return null;
      TRAILWHY = 'still downloading';
      return fetch(window.SkopeTrails.FEED + '?t=' + Math.floor(Date.now() / 300000))
        .then(function (r) {
          if (!r.ok) { TRAILWHY = 'feed answered ' + r.status; return null; }
          return r.json();
        })
        .catch(function (e) { TRAILWHY = 'fetch blocked: ' + (e && e.message ? e.message : 'no reason'); return null; });
    });
    if (window.SkopeLive && window.SkopeLive.load) {
      try {
        window.SkopeLive.load().then(function (s) { LIVE = s; LIVEIN = true; },
                                     function () { LIVEIN = true; });
        setInterval(function () {
          window.SkopeLive.load().then(function (s) { if (s) LIVE = s; });
        }, 5 * 60 * 1000);
      } catch (e) { LIVE = null; LIVEIN = true; }
    } else { LIVEIN = true; }
    fetch('skope-plan-data.json').then(function (r) { return r.json(); })
      .then(function (d) {
        DATA = d; C.load(d); READY = true; wire(); watchClosures();
        /* WHICH RUNS ARE ACTUALLY OPEN. Needs the graph first, because it asks
           the feed about the runs this planner can actually route through. */
        if (TRAILRAW) {
          var names = {};
          d.legs.forEach(function (L) { L.r.forEach(function (r) { names[r] = 1; }); });
          var list = Object.keys(names);
          try {
            (TRAILRAW || Promise.resolve(null)).then(function (j) {
              if (!j) { TRAILS = null; TRAILSIN = true; return; }
              if (!window.SkopeTrails || !window.SkopeTrails.read) {
                TRAILWHY = 'no reader'; TRAILS = null; TRAILSIN = true; return;
              }
              TRAILS = window.SkopeTrails.read(j, list);
              if (!TRAILS) TRAILWHY = 'feed arrived but could not be read';
              else if (TRAILS.stale) TRAILWHY = 'feed is from another day (' + (j.Date || '?') + ')';
              else if (!TRAILS.closedRuns.length) TRAILWHY = 'feed read, nothing closed';
              TRAILSIN = true;
            }, function () { TRAILWHY = 'read threw'; TRAILSIN = true; });
            setInterval(function () {
              window.SkopeTrails.load(list).then(function (t) { if (t) TRAILS = t; });
            }, 30 * 60 * 1000);
          } catch (e) { TRAILS = null; TRAILSIN = true; }
        } else { TRAILSIN = true; }
      })
      .catch(function () {
        TRAILSIN = true;
        var f = document.getElementById('fld');
        if (f) f.textContent = 'Mountain data did not load';
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());
