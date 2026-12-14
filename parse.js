/*
  WHAT HE TYPED, TURNED INTO A REQUEST.

  Deliberately dumb and deliberately honest: it reads the things a skier
  actually says and leaves everything it did not find EMPTY, so the day chips
  can show a dashed slot rather than the planner quietly inventing an answer.
  His rule on that is explicit: a chip SKOPE still needs gets a dashed border,
  because the dash reads as an empty slot inviting an edit.

  STYLE IS INFERRED, NOT PICKED FROM A MENU. Most skiers know general areas, not
  every run and lift, so this reads the shape off how they talk. A user naming
  something specific overrides the inferred style and becomes a hard pin.
*/
(function (root) {
  'use strict';

  var BASES = [
    [/\bvail village\b|\bthe village\b/i, 'Vail Village'],
    [/\blionshead\b/i, 'Lionshead'],
    [/\bgolden peak\b/i, 'Golden Peak'],
    [/\bcascade\b/i, 'Cascade Village']
  ];

  var FRONT = ['Vail Village / Mid-Vail', 'Lionshead', 'Avanti', 'Golden Peak',
               'Game Creek Bowl', 'Northeast Bowl'];
  var BACK = ['Sun Up & Sun Down', 'China / Tea Cup / Mongolia'];
  var BLUE_SKY = ['Blue Sky Basin'];
  // BOWLS FIRST CAN NEVER BE LITERAL. You cannot reach the back bowls without
  // riding up the front side, so a bowls day carries the access areas with it.
  var ACCESS = ['Vail Village / Mid-Vail', 'Northeast Bowl'];

  var VENUES = ['Two Elk Lodge', "Buffalo's", "Eagle's Nest", 'Wildwood Smokehouse',
                'Mid-Vail', 'The 10th', "Belle's Camp", 'The Dawg Haus', 'The Coop',
                'Game Creek Club', 'Vail Village', 'Lionshead', 'Golden Peak'];

  var WORDNUM = {one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8,
                 nine:9, ten:10, eleven:11, twelve:12, noon:12};

  function clock(s) {
    // "3:15", "315", "4", "four", "noon", with am/pm worked out from ski hours
    if (/noon/i.test(s)) return '12:00';
    var w = String(s).trim().toLowerCase().match(/^([a-z]+)/);
    if (w && WORDNUM[w[1]]) {
      var hh = WORDNUM[w[1]];
      if (hh <= 7) hh += 12;                 // "done at four" is 4pm on a ski hill
      return (hh < 10 ? '0' : '') + hh + ':00';
    }
    var m = String(s).match(/(\d{1,2})[:.]?(\d{2})?\s*(am|pm)?/i);
    if (!m) return null;
    var h = +m[1], mi = m[2] ? +m[2] : 0, ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (!ap && h <= 7) h += 12;              // "done at 4" means 4pm on a ski hill
    if (h > 23 || mi > 59) return null;
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }

  function parse(text, opt) {
    opt = opt || {};
    var t = ' ' + text.toLowerCase() + ' ';
    var req = {band: null, areas: null, start: null, finish: null,
               startTime: null, finishBy: null, lunch: null,
               powder: /\bpowder\b|\bpow\b|\bfresh\b|\bsnowed\b/.test(t),
               season: opt.season || 'late', asked: []};

    // ability, as the top difficulty they want to see
    if (/\bdouble black|\bexpert\b|\bextreme\b|\bchutes?\b|\brip it\b|\btear up\b/.test(t)) req.band = 4;
    else if (/\bblacks?\b|\bmoguls?\b|\bbumps?\b|\btrees?\b|\badvanced\b/.test(t)) req.band = 3;
    else if (/\bblues?\b|\bgroomers?\b|\bcruis/.test(t)) req.band = 2;
    else if (/\bgreens?\b|\bbeginner\b|\bfirst[- ]tim|\bnever (skied|been)\b|\blesson\b/.test(t)) req.band = 1;
    // "blues to blacks that are still fun" is a black day, not a blue one
    if (/blues?\s*(to|and|through|up to|into)\s*blacks?/.test(t)) req.band = 3;

    // where on the mountain
    var wantsBack = /\bback bowls?\b|\bbowls?\b|\bsun up\b|\bsun down\b|\bchina\b|\btea ?cup\b|\bmongolia\b|\bsiberia\b/.test(t);
    var wantsBS = /\bblue sky\b/.test(t);
    var wantsFront = /\bfront side\b|\bfrontside\b|\bfront\b/.test(t);
    var areas = [];
    if (wantsFront) areas = areas.concat(FRONT);
    if (wantsBack) areas = areas.concat(ACCESS, BACK);
    if (wantsBS) areas = areas.concat(ACCESS, BACK.slice(1), BLUE_SKY);
    if (/\bgame creek\b/.test(t)) areas.push('Game Creek Bowl');
    if (/\bnortheast\b|\bnorthwoods\b|\bhighline\b|\bsourdough\b/.test(t)) areas.push('Northeast Bowl');
    if (/\bevery (single )?(lift|chair)\b|\ball (the )?lifts\b|\bchairlift challenge\b/.test(t)) areas = null;
    if (areas && areas.length) {
      req.areas = areas.filter(function (a, i) { return areas.indexOf(a) === i; });
    }

    // start and finish bases
    var found = [];
    BASES.forEach(function (b) {
      var m = t.match(new RegExp(b[0].source, 'gi'));
      if (m) found.push({name: b[1], at: t.search(new RegExp(b[0].source, 'i'))});
    });
    found.sort(function (a, b) { return a.at - b.at; });
    var fromM = t.match(/\b(from|start(ing)? (at|from|in)?|first chair (at|from|in)?)\s+([a-z' ]{3,20})/);
    if (fromM) {
      BASES.forEach(function (b) { if (b[0].test(fromM[4])) req.start = b[1]; });
    }
    if (!req.start && found.length) req.start = found[0].name;
    var endM = t.match(/\b(end|finish|done|back)\s+(at|in|up (at|in))?\s*([a-z' ]{3,20})/);
    if (endM) BASES.forEach(function (b) { if (b[0].test(endM[4])) req.finish = b[1]; });

    // the clock
    var st = t.match(/\b(first chair|start(ing)?|from)\b[^.]{0,20}?\b(\d{1,2}[:.]?\d{0,2}\s*(am|pm)?)/);
    if (st) req.startTime = clock(st[3]);
    if (/\bfirst chair\b/.test(t) && !req.startTime)
      req.startTime = opt.season === 'early' ? '09:00' : '08:30';
    var FIN = /\b(?:be\s+)?(?:done|finish(?:ed)?|end|wrap(?:ped)? up|off the hill)\b[^,.;]{0,12}?\b(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon)\b/;
    var fin = t.match(FIN);
    if (fin) req.finishBy = clock(fin[1]);
    var by = t.match(/\bby\s+(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|noon)\b/);
    if (!req.finishBy && by) req.finishBy = clock(by[1]);

    // lunch: the venue, then the time nearest the word
    // Read the lunch clause ONLY as far as the next clause. Letting it run 60
    // characters swallowed "done at 3:15" and booked lunch for quarter past
    // three, which the planner then dutifully tried to satisfy.
    var lunchM = t.match(/\b(lunch|eat|food)\b([^,.;]{0,48})/);
    if (lunchM) {
      var tail = lunchM[2].replace(FIN, ' '), venue = null;
      VENUES.forEach(function (v) {
        var pat = v.toLowerCase().replace(/[^a-z ]/g, '.?');
        if (new RegExp('\\b' + pat).test(tail) || new RegExp('\\b' + pat).test(t)) {
          if (!venue || v.length > venue.length) venue = v;
        }
      });
      if (/\btwo ?elk\b/.test(t)) venue = 'Two Elk Lodge';
      if (/\bbase of (vail )?village\b|\bvillage base\b|\bbase\b.{0,12}\bvillage\b/.test(t)) venue = 'Vail Village';
      var lt = tail.match(/\b(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|noon)\b/);
      var when = lt ? clock(lt[1]) : '12:30';
      if (venue) req.lunch = [venue, when];
    }

    // a run or lift named outright is a PIN and outranks the inferred style
    var data = root.SKOPE_PLANNER_CORE && root.SKOPE_PLANNER_CORE.data();
    if (data) {
      // Vail really does have runs called Never, Forever, Lost Boy and 38, so a
      // bare word match turned "never skied before" into a pin on Never.
      var STOP = {never: 1, forever: 1, out: 1, wow: 1, zot: 1, lost: 1, boy: 1,
                  the: 1, slot: 1, first: 1, last: 1, show: 1, time: 1};
      Object.keys(data.runs).forEach(function (r) {
        if (r.length < 4) return;
        if (STOP[r.toLowerCase()]) return;
        if (new RegExp('\\b' + r.toLowerCase().replace(/[^a-z0-9 ]/g, '.?') + '\\b').test(t))
          req.asked.push(r);
      });
    }
    return req;
  }

  // What the planner needs before it can run, in the order the chips show it.
  function missing(req) {
    var gaps = [];
    if (!req.start) gaps.push('START');
    if (!req.finishBy) gaps.push('FINISH');
    if (!req.band) gaps.push('ABILITY');
    if (!req.lunch) gaps.push('LUNCH');
    return gaps;
  }

  root.SKOPE_PARSE = {parse: parse, missing: missing, clock: clock, FRONT: FRONT};
}(typeof window !== 'undefined' ? window : global));
