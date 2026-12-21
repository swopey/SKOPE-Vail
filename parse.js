/* SKOPE parse R9 - an expert asking for blacks gets the doubles too; R8 - reads "starting at" and "finishing at"; R7 - named colours ("blues and blacks") become what the day is made of; "no catwalks"; plus R6 breaks - 2026-12-18 */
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
    /* written the way people write it: "Lions Head", "LionsHead", "Golden Peak" */
    [/\blion'?s[- ]?head\b/i, 'Lionshead'],
    [/\bgolden\s*peak\b/i, 'Golden Peak'],
    [/\bcascade\b/i, 'Cascade Village']
  ];

  var FRONT = ['Vail Village / Mid-Vail', 'Lionshead', 'Avanti', 'Golden Peak',
               'Game Creek Bowl', 'Northeast Bowl'];
  var BACK = ['Sun Up & Sun Down', 'China / Tea Cup / Mongolia'];
  var BLUE_SKY = ['Blue Sky Basin'];
  // BOWLS FIRST CAN NEVER BE LITERAL. You cannot reach the back bowls without
  // riding up the front side, so a bowls day carries the access areas with it.
  var ACCESS = ['Vail Village / Mid-Vail', 'Northeast Bowl'];

  /* THE WAY PEOPLE SAY THE PLACE, not the way the data spells it. His call,
     2026-12-16: "include the bases, that's huge - Lionshead base, Golden
     Peak base, Vail Village base, or just lunch in Golden Peak." Two words
     or one, apostrophe or not, with or without the word base. */
  var VENUE_SAID = [
    [/\blion'?s[- ]?head\b/, 'Lionshead'],
    [/\bmid[- ]?vail\b/, 'Mid-Vail'],
    [/\beagle'?s?[- ]?nest\b/, "Eagle's Nest"],
    [/\btwo[- ]?elk\b/, 'Two Elk Lodge'],
    [/\bwildwood\b/, 'Wildwood Smokehouse'],
    [/\bbuffalo'?s?\b/, "Buffalo's"],
    [/\bbelle'?s?[- ]?camp\b/, "Belle's Camp"],
    [/\bdawg[- ]?haus\b|\bdog[- ]?house\b/, 'The Dawg Haus'],
    [/\bthe\s+coop\b|\bchicken\s+coop\b/, 'The Coop'],
    [/\bgame\s*creek\s*club\b/, 'Game Creek Club'],
    [/\bthe\s+(?:10th|tenth)\b|\b10th\b/, 'The 10th'],
    [/\bcascade(?:\s+village)?\b/, 'Cascade Village'],
    [/\bgolden\s*peak\b/, 'Golden Peak'],
    [/\bvail\s+village\b|\bthe\s+village\b/, 'Vail Village']
  ];
  function venueSaid(str) {
    if (!str) return null;
    var hit = null;
    VENUE_SAID.forEach(function (p) { if (!hit && p[0].test(str)) hit = p[1]; });
    return hit;
  }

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
    var req = {band: null, areas: null, start: null, finish: null, noLunch: false,
               startTime: null, finishBy: null, lunch: null,
               powder: /\bpowder\b|\bpow\b|\bfresh\b|\bsnowed\b/.test(t),
               season: opt.season || 'late', asked: []};
    /* THE GROOM REPORT. "Ski the groom report" builds the day out of what
       was groomed last night. Varied by default, as many different groomers
       as fit; "lap", "stick to", "mostly" or "favourites" concentrates on a
       few instead. */
    if (/\bgroom(?:ing)? report\b|\bgroomed (?:runs?|day|only|today)\b|\bcorduroy\b|\bgroomers? only\b|\b(?:just|only) groomers\b|\bgroomer day\b|\bwhat(?:'s| is| was| got)? groomed\b/.test(t))
      req.groomFocus = /\b(lap|laps|lapping|concentrate|stick (?:to|with)|mostly|a few|favou?rites?|same ones)\b/.test(t) ? 'focus' : 'varied';
    req.powder = req.powder || /\bpowder day\b|\bfresh snow\b|\bnew snow\b|\bdump(?:ed)?\b|\bstorm day\b/.test(t);
    if (/\bno (?:powder|pow)\b|\bnot a powder\b/.test(t)) req.powder = false;

    // ability, as the top difficulty they want to see
    /* The words people actually use. "intermediate" is the commonest word
       on the mountain and carried no ability at all, so the screen fell back
       to its own default without saying so. */
    if (/\bdouble black|\bexpert\b|\bextreme\b|\bchutes?\b|\brip it\b|\btear up\b|\bski(?:s)? (?:everything|anything)\b|\ball[- ]mountain\b|\ball[- ]abilit(?:y|ies)\b|\bany terrain\b|\bexpert skier\b/.test(t)) req.band = 4;
    else if (/\b(?:strong|solid|confident|good) skier\b|\badvanced intermediate\b/.test(t)) req.band = 3;
    else if (/\bblacks?\b|\bmoguls?\b|\bbumps?\b|\btrees?\b|\badvanced\b/.test(t)) req.band = 3;
    else if (/\bblues?\b|\bgroomers?\b|\bcruis|\bintermediate\b/.test(t)) req.band = 2;
    else if (/\bgreens?\b|\bbeginner\b|\bfirst[- ]tim|\bnever (skied|been)\b|\blesson\b/.test(t)) req.band = 1;
    // "blues to blacks that are still fun" is a black day, not a blue one
    /* ...but it never lowers a skier who already said they ski everything */
    if (/blues?\s*(to|and|through|up to|into)\s*blacks?/.test(t) && !(req.band >= 4)) req.band = 3;

    /* THE COLOURS HE ASKED FOR ARE THE DAY. "A day of blues and blacks" only
       set how hard the day could get, so the planner still filled it with
       greens and miles of cat track between areas. Named colours now become
       what the day is made of: anything else costs extra, green-only lifts
       drop out, and a named day of colours keeps off cat tracks too. */
    var tc = t.replace(/\bblue sky\b/g, '').replace(/\bblack forest\b/g, '');
    if (!/\b(?:no|not|avoid|skip|without)\s+(?:any\s+)?(?:blues?|blacks?|greens?)\b/.test(tc)) {
      var wd = [];
      if (/\bgreens?\b|\beasy runs?\b/.test(tc)) wd.push('easiest');
      if (/\bblues?\b|\bgroomers?\b|\bintermediate runs?\b/.test(tc)) wd.push('more');
      if (/\bblacks?\b|\bmoguls?\b|\bbumps?\b/.test(tc)) wd.push('most');
      if (/\bdouble blacks?\b|\bdoubles?\b|\bchutes?\b/.test(tc)) wd.push('extreme');
      /* only a day that NAMES colours (not "a strong skier") gets the filter,
         and greens on their own are a beginner day, not a filter */
      /* AN EXPERT WHO SAYS "BLACKS" MEANS THE DOUBLES TOO. His call: set up
         as an all-ability skier, asking for blacks should still let a double
         black in (Pronto is only reached over Upper Prima). Anyone below
         expert keeps blacks as single blacks. */
      if (req.band >= 4 && wd.indexOf('most') >= 0 && wd.indexOf('extreme') < 0) wd.push('extreme');
      /* blues are never the problem on a blacks day: the flats are */
      if ((wd.indexOf('most') >= 0 || wd.indexOf('extreme') >= 0) && wd.indexOf('more') < 0) wd.push('more');
      if (wd.length && !(wd.length === 1 && wd[0] === 'easiest')) req.wantDiff = wd;
    }
    if (/\b(?:no|avoid|skip|without|hate|minimal|less|fewer)\s+(?:the\s+)?(?:cat ?tracks?|catwalks?|roads?|traverses?|flats?)\b/.test(t))
      req.noRoads = true;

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
    /* WHEN, NOT ONLY WHERE. His call (2026-12-20): "I want to ski
       Northwoods first thing" and "Northwoods and Game Creek in the morning,
       then whatever after" are ORDERS, not the whole day. A place or run
       named next to first thing / morning / afternoon decides when it is
       skied, and the rest of the day stays open. */
    /* in the order he SAID them: "Northwoods and Game Creek" is Northwoods
       first, then Game Creek */
    function areasIn(s) {
      var hits = [];
      function at(re, list) { var m = re.exec(s); if (m) hits.push({i: m.index, a: list}); }
      at(/\bfront side\b|\bfrontside\b/, FRONT);
      at(/\bback bowls?\b|\bsun up\b|\bsun down\b|\bchina\b|\btea ?cup\b|\bmongolia\b|\bsiberia\b/, BACK);
      at(/\bblue sky\b/, BLUE_SKY);
      at(/\bgame creek\b/, ['Game Creek Bowl']);
      at(/\bnortheast\b|\bnorthwoods\b|\bhighline\b|\bsourdough\b/, ['Northeast Bowl']);
      hits.sort(function (x, y) { return x.i - y.i; });
      var a = [];
      hits.forEach(function (h) { h.a.forEach(function (x) { if (a.indexOf(x) < 0) a.push(x); }); });
      return a;
    }
    var FIRSTW = /\bfirst thing\b|\bfirst (?:run|lap|up|off)\b|\bto start(?: (?:with|off|the day))?\b|\bstart(?:ing)? (?:with|off|the day)\b|\bright away\b|\bfirst chair\b|\bopen (?:with|the day)\b/;
    var AMW = /\bmorning\b|\bbefore lunch\b|\bin the am\b/;
    var PMW = /\bafternoon\b|\bafter lunch\b|\bin the pm\b|\bend (?:the day )?(?:with|on)\b|\bto finish\b|\blast run\b/;
    var half0 = /\bhalf[- ]?day\b|\b(?:morning|afternoon)\s+only\b|\b(?:only|just)\s+(?:have|got)?\s*(?:the\s+)?(?:morning|afternoon)\b/.test(t);
    var rest = t, order = {};
    var clauses = t.split(/[,.;!?]|\band then\b|\bthen\b|\bafter that\b/);
    /* "FIRST GAME CREEK LAP DEALER'S CHOICE" is about one lap, not the start
       of the day: those clauses are kept for the planner as firstLaps */
    var FL = [[/\bgame creek\b/, 'p7'], [/\bwildwood\b/, 'p3'], [/\bnorthwoods\b/, 'p11'], [/\bsourdough\b/, 'p14'],
              [/\bmountain ?top\b/, 'p4'], [/\bavanti\b/, 'p2'], [/\bhighline\b/, 'p10'], [/\bborn free\b/, 'p8'],
              [/\borient\b/, 'p21'], [/\bpride\b/, 'p26'], [/\btea ?cup\b/, 'p36'], [/\bsun ?up\b/, 'p9'], [/\bsun ?down\b/, 'p17']];
    var flClause = function (c) { return /\bfirst\b/.test(c) && /\blaps?\b/.test(c) && FL.some(function (f) { return f[0].test(c); }); };
    req.firstLaps = [];
    clauses = clauses.filter(function (c) {
      if (!flClause(c)) return true;
      var hit = FL.filter(function (f) { return f[0].test(c); });
      var m0 = hit.map(function (f) { var m = f[0].exec(c); return {i: m.index, p: f[1]}; }).sort(function (a, b) { return b.i - a.i; })[0];
      var nW = {one: 1, two: 2, three: 3, four: 4, couple: 2}, nm = /\b(\d|one|two|three|four|couple)\b/.exec(c);
      req.firstLaps.push({pid: m0.p, clause: c, n: nm ? (nW[nm[1]] || +nm[1] || 1) : (/\bback[- ]to[- ]back\b/.test(c) ? 2 : 1)});
      rest = rest.replace(c, ' ');
      return false;
    });
    clauses.forEach(function (c) {
      var k = FIRSTW.test(c) ? 'first' : (!half0 && AMW.test(c)) ? 'am' : (!half0 && PMW.test(c)) ? 'pm' : null;
      if (!k) return;
      var o = order[k] = order[k] || {areas: [], runs: [], groom: false};
      areasIn(c).forEach(function (a) { if (o.areas.indexOf(a) < 0) o.areas.push(a); });
      if (/\bgroom/.test(c)) o.groom = true;
      /* a pod named by its chair: Northwoods is #11, Sourdough #14, Highline #10.
         Its chair goes first in that area, in the order he said them */
      var PODW = [[/\bnorthwoods\b/, 'p11'], [/\bsourdough\b/, 'p14'], [/\bhighline\b/, 'p10']];
      o.lifts = o.lifts || [];
      PODW.map(function (pw) { var m = pw[0].exec(c); return m ? {i: m.index, p: pw[1]} : null; })
          .filter(Boolean).sort(function (x, y) { return x.i - y.i; })
          .forEach(function (h) { if (o.lifts.indexOf(h.p) < 0) o.lifts.push(h.p); });
      o.clause = (o.clause || '') + c;
      rest = rest.replace(c, ' ');
    });
    /* "LAP NORTHWOODS". His call (2026-12-20): asking to lap a chair, a
       pod or a bowl means laps there, as many as the time allows, and the
       three-in-a-row rule steps aside for it. "All day" keeps the whole day
       there; a morning or afternoon word keeps it to that part; on its own
       it takes the morning, then the day opens up. */
    var LIFTW = [[/\bnorthwoods\b/, 'p11'], [/\bsourdough\b/, 'p14'], [/\bhighline\b/, 'p10'], [/\bgame creek\b/, 'p7'],
                 [/\bwildwood\b/, 'p3'], [/\bmountain ?top\b/, 'p4'], [/\bavanti\b/, 'p2'], [/\bborn free\b/, 'p8'],
                 [/\bsun ?up\b/, 'p9'], [/\bsun ?down\b/, 'p17'], [/\bhigh ?noon\b/, 'p5'], [/\borient\b/, 'p21'],
                 [/\btea ?cup\b/, 'p36'], [/\bskyline\b/, 'p37'], [/\bearl'?s\b/, 'p38'], [/\bpete'?s\b/, 'p39'],
                 [/\bpride\b/, 'p26'], [/\briva bahn\b/, 'p6'], [/\bmongolia\b/, 'p22'], [/\bwapiti\b/, 'p24'], [/\bcascade\b/, 'p20']];
    var lapClause = t.split(/[,.;!?]|\band then\b|\bthen\b/).filter(function (c) { return /\blap(?:s|ping)?\b/.test(c); })[0];
    if (lapClause) {
      var lapL = [];
      LIFTW.map(function (lw) { var m = lw[0].exec(lapClause); return m ? {i: m.index, p: lw[1]} : null; })
           .filter(Boolean).sort(function (x, y) { return x.i - y.i; })
           .forEach(function (h) { if (lapL.indexOf(h.p) < 0) lapL.push(h.p); });
      var cn = /\b(?:chair|lift)\s*#?\s*(\d{1,2})\b|#(\d{1,2})\b/g, mm;
      while ((mm = cn.exec(lapClause))) { var pc = 'p' + (mm[1] || mm[2]); if (lapL.indexOf(pc) < 0) lapL.push(pc); }
      if (lapL.length) {
        req.lapLifts = lapL;
        var lapAreas = [];
        var dL = root.SKOPE_PLANNER_CORE && root.SKOPE_PLANNER_CORE.data();
        var AR = (dL && dL.ops && dL.ops.areas) ? dL.ops.areas : null;
        if (AR) lapL.forEach(function (p) { Object.keys(AR).forEach(function (a) { if (AR[a].indexOf(p) >= 0 && lapAreas.indexOf(a) < 0) lapAreas.push(a); }); });
        if (/\ball day\b|\bthe whole day\b|\ball the time\b|\bonly\b|\bnothing else\b/.test(lapClause)) {
          if (lapAreas.length) areas = areas.concat(lapAreas);
          req.lapAllDay = true;
        } else {
          var kL = PMW.test(lapClause) && !AMW.test(lapClause) ? 'pm' : 'am';
          var oL = order[kL] = order[kL] || {areas: [], runs: [], groom: false, lifts: [], clause: ''};
          oL.lifts = oL.lifts || [];
          lapAreas.forEach(function (a) { if (oL.areas.indexOf(a) < 0) oL.areas.push(a); });
          lapL.forEach(function (p) { if (oL.lifts.indexOf(p) < 0) oL.lifts.push(p); });
        }
      }
    }
    if (Object.keys(order).length) {
      req.order = order;
      /* areas named only in an ordered clause do not shrink the day */
      var restAreas = areas.length ? (function () {
        var a2 = [];
        if (/\bfront side\b|\bfrontside\b|\bfront\b/.test(rest)) a2 = a2.concat(FRONT);
        if (/\bback bowls?\b|\bbowls?\b|\bsun up\b|\bsun down\b|\bchina\b|\btea ?cup\b|\bmongolia\b|\bsiberia\b/.test(rest)) a2 = a2.concat(ACCESS, BACK);
        if (/\bblue sky\b/.test(rest)) a2 = a2.concat(ACCESS, BACK.slice(1), BLUE_SKY);
        if (/\bgame creek\b/.test(rest)) a2.push('Game Creek Bowl');
        if (/\bnortheast\b|\bnorthwoods\b|\bhighline\b|\bsourdough\b/.test(rest)) a2.push('Northeast Bowl');
        return a2;
      }()) : [];
      areas = restAreas;
      /* a grooming report named only for the morning is a morning thing */
      if (req.groomFocus && !(order.first || {}).groom && !(order.am || {}).groom && !(order.pm || {}).groom) {}
      else if (req.groomFocus) req.groomOrder = (order.am && order.am.groom) ? 'am' : (order.first && order.first.groom) ? 'first' : 'pm';
    }
    /* VARIETY MEANS VARIETY: as many different lines as the day holds */
    if (/\bvariety\b|\bvaried\b|\bmix (?:it|things) up\b|\bswitch (?:it|things) up\b|\bdifferent (?:runs|lines|stuff|terrain)\b|\bno repeats?\b|\bdon'?t repeat\b|\bnever the same\b|\ba (?:bit|little) of everything\b|\ball over the mountain\b/.test(t))
      req.variety = true;
    if (areas && areas.length) {
      req.areas = areas.filter(function (a, i) { return areas.indexOf(a) === i; });
    }

    // start and finish bases
    var found = [];
    BASES.forEach(function (b) {
      var re = new RegExp(b[0].source, 'gi'), mm;
      while ((mm = re.exec(t))) found.push({name: b[1], at: mm.index, end: mm.index + mm[0].length});
    });
    found.sort(function (a, b) { return a.at - b.at; });
    /* "LIONSHEAD TO VAIL VILLAGE" IS A START AND A FINISH.
       Only "end at", "finish at", "done at" and "back at" were read as the
       finish, so a plain "Lionshead to Vail Village" planned the day back to
       Lionshead and the card said so. Two bases joined by "to" (or "into",
       "over to", a dash or an arrow) are where you start and where you end. */
    for (var fi = 0; fi + 1 < found.length; fi++) {
      var mid = t.slice(found[fi].end, found[fi + 1].at);
      if (/^\s*(?:base\s+)?(?:to|into|over to|across to|and (?:end|finish)(?:ing)? (?:at|in)|-+>?|\u2192|\u2013|\u2014)\s*(?:the\s+)?$/.test(mid) &&
          found[fi].name !== found[fi + 1].name) {
        req.start = req.start || found[fi].name;
        req.finish = found[fi + 1].name;
        break;
      }
    }
    /* the place is the LAST group; this read group 4 (an empty one), so a
       start written as "starting at golden peak" only worked by luck */
    var fromM = t.match(/\b(?:from|start(?:ing|s)?(?:\s+(?:at|from|in|out at|off at))?|first chair(?:\s+(?:at|from|in))?)\s+([a-z' ]{3,20})/);
    if (fromM) {
      BASES.forEach(function (b) { if (b[0].test(fromM[1])) req.start = b[1]; });
    }
    if (!req.start && found.length) req.start = found[0].name;
    /* "finishing at vail village", "ending in Lionshead": the -ing forms were
       never read, so his day planned itself back to where it started */
    var endM = t.match(/\b(end(?:ing|s)?|finish(?:ing|es)?|done|back|wrap(?:ping)? up)\s+(at|in|up (at|in))?\s*([a-z' ]{3,20})/);
    if (endM) BASES.forEach(function (b) { if (b[0].test(endM[4])) req.finish = b[1]; });

    // the clock
    var st = t.match(/\b(first chair|start(?:ing)?|from|begin(?:ning)?|(?:go|going|gonna go|head|heading|get|getting|be) up|on the hill|get there|hit the (?:hill|lifts?))\b[^.]{0,20}?\b(\d{1,2}[:.]?\d{0,2}\s*(am|pm)?|noon)/);
    if (st) st = [st[0], st[1], null, st[2]];
    if (st) req.startTime = clock(st[3]);
    if (/\bfirst chair\b/.test(t) && !req.startTime)
      req.startTime = opt.season === 'early' ? '09:00' : '08:30';
    var FIN = /\b(?:be\s+)?(?:done|finish(?:ed)?|end|wrap(?:ped)? up|off the hill)\b[^,.;]{0,12}?\b(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon)\b/;
    var fin = t.match(FIN);
    if (fin) req.finishBy = clock(fin[1]);
    var by = t.match(/\bby\s+(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|noon)\b/);
    if (!req.finishBy && by) req.finishBy = clock(by[1]);

    /* A PLAIN RANGE IS HOW PEOPLE ACTUALLY WRITE IT.
       "9am to 3:30pm" carried no finish time at all, because the only shapes
       read were "done by three" and "by three". He wrote the range, the
       parser returned nothing, and the screen quietly used its own default
       finish without saying so. One side must carry an am/pm or a colon, so
       that a bare "12 to 1" cannot be mistaken for a day. */
    var RANGE = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|til|till|until|through|thru|-|\u2013|\u2014)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/;
    var rng = t.match(RANGE);
    /* "from 12 to 4" and "between 9 and 12" are times too, with no am/pm,
       as long as it is not the run called 12 to 1 Connector */
    var rng2 = t.match(/\b(?:from|between|ski(?:ing)?)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|til|till|until|and|-|\u2013)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b(?!\s*connector)/);
    if (rng && /am|pm|:/.test(rng[0]) && !/connector/.test(t.slice(t.indexOf(rng[0]) + rng[0].length, t.indexOf(rng[0]) + rng[0].length + 12))) {
      if (!req.startTime) req.startTime = clock(rng[1]);
      if (!req.finishBy) req.finishBy = clock(rng[2]);
    } else if (!rng2 && rng && !/connector/.test(t.slice(t.indexOf(rng[0]), t.indexOf(rng[0]) + rng[0].length + 12)) &&
               +rng[1] >= 7 && +rng[1] <= 12 && ((+rng[2] >= 1 && +rng[2] <= 5) || +rng[2] === 12 || (+rng[2] > +rng[1] && +rng[2] <= 12))) {
      /* a bare "9 to 1" reads as ski hours too */
      if (!req.startTime) req.startTime = clock(rng[1]);
      if (!req.finishBy) req.finishBy = clock(rng[2]);
    } else if (rng2) {
      if (!req.startTime) req.startTime = clock(rng2[1]);
      if (!req.finishBy) req.finishBy = clock(rng2[2]);
    }
    /* "to close", "until last chair": the lifts' closing time */
    if (!req.finishBy && /\b(?:to|til|till|until|through)\s+(?:close|closing|last chair|the end of the day)\b/.test(t))
      req.finishBy = '15:30';

    /* HALF DAY MEANS HALF A DAY. "Half day" was not read at all, so every
       half day came back as a full one. Morning unless he says afternoon
       (or starts after 11:30), three and a half hours, and any time he did
       give wins: a start sets the end, an end sets the start. */
    var half = /\bhalf[- ]?day\b|\b(?:only|just)\s+(?:have|got)?\s*(?:the\s+)?(?:morning|afternoon)\b|\b(?:morning|afternoon)\s+only\b/.test(t);
    if (half) {
      req.halfDay = true;
      var H = 210;
      function m2c(m) { m = Math.max(0, Math.min(23 * 60, Math.round(m))); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
      function c2m(c) { var a = c.split(':'); return +a[0] * 60 + (+a[1]); }
      var pmHalf = /\bafternoon\b|\bpm\b half/.test(t) || (req.startTime && c2m(req.startTime) >= 690);
      if (req.startTime && !req.finishBy) req.finishBy = m2c(Math.min(c2m(req.startTime) + H, 930));
      else if (req.finishBy && !req.startTime) req.startTime = m2c(c2m(req.finishBy) - H);
      else if (!req.startTime && !req.finishBy) {
        if (pmHalf) { req.startTime = '12:00'; req.finishBy = '15:30'; }
        else { req.startTime = opt.season === 'early' ? '09:00' : '08:30'; req.finishBy = '12:30'; }
      }
      /* HIS CALL: lunch and breaks are always asked about, half day or not */
    }

    // lunch: the venue, then the time nearest the word
    // Read the lunch clause ONLY as far as the next clause. Letting it run 60
    // characters swallowed "done at 3:15" and booked lunch for quarter past
    // three, which the planner then dutifully tried to satisfy.
    /* SAYING NO IS AN ANSWER. Without this the screen would ask about lunch
       again every time he said he did not want one. */
    if (/\bno lunch\b|\bskip(?:ping)? lunch\b|\bwithout lunch\b|\bdon'?t want lunch\b|\bno stop\b|\bnot stopping\b|\bski through\b/.test(t)) req.noLunch = true;
    /* A BREAK IS NOT LUNCH, AND IT IS NOT INSTEAD OF LUNCH. "No lunch but I
       want a break at Two Elk at 11:30" threw the break away with the lunch.
       Every break he names is its own stop: the place, the time, and how
       long he sits (20 minutes unless he says, "30 minute break"). A day
       can have lunch and breaks both. */
    function howLong(x) {
      /* "an hour and 15 minutes", "1 hour 15", "hour and a half", "1h15" */
      var hm = x.match(/\b(?:an|one|1)\s*(?:hour|hr|h)\s*(?:and\s*)?(?:a\s+)?(half|\d{1,2})\s*(?:min|mins|minute|minutes)?\b/);
      if (hm) return Math.min(180, 60 + (hm[1] === 'half' ? 30 : +hm[1]));
      var h2 = x.match(/\b(two|2)\s*hours?\b/);
      if (h2) return 120;
      var m = x.match(/\b(\d{1,3})\s*(?:-|\s)?\s*(?:min|mins|minute|minutes)\b/);
      if (m) return Math.max(5, Math.min(120, +m[1]));
      if (/\bhalf (?:an )?hour\b/.test(x)) return 30;
      if (/\b(?:an|one|1) hour\b|\bhour[- ]long\b/.test(x)) return 60;
      return null;
    }
    var BRK = /\b(break|rest|warm(?:ing)? up|coffee|hot chocolate|pit stop|stop)\b/g, bm;
    req.breaks = [];
    while ((bm = BRK.exec(t))) {
      var cs1 = Math.max(t.lastIndexOf(',', bm.index), t.lastIndexOf('.', bm.index), t.lastIndexOf(';', bm.index)) + 1;
      if (/\bno (?:stops?|breaks?|rests?)\b|\bnot stopping\b|\blunch (?:stop|break)\b/.test(t.slice(Math.max(0, bm.index - 6), bm.index + 10))) continue;
      var bTail = t.slice(bm.index, bm.index + 52).split(/[,.;]/)[0];
      var bHead = t.slice(cs1, bm.index);
      var bVenue = null;
      VENUES.forEach(function (v) {
        var re = new RegExp('\\b' + v.toLowerCase().replace(/[^a-z ]/g, '.?'));
        if (re.test(bTail) && (!bVenue || v.length > bVenue.length)) bVenue = v;
      });
      bVenue = venueSaid(bTail) || bVenue;
      if (/\btwo ?elk\b/.test(bTail)) bVenue = 'Two Elk Lodge';
      if (!bVenue) continue;
      var bt2 = bTail.match(/\b(?:at|around|by|about)\s+(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|noon)\b/) ||
                bTail.match(/\b(\d{1,2}:\d{2}\s*(?:am|pm)?|\d{1,2}\s*(?:am|pm))\b/);
      req.breaks.push([bVenue, bt2 ? clock(bt2[1]) : null, howLong(bHead + ' ' + bTail) || 20]);
    }
    var lunchM = t.match(/\b(lunch|eat|food)\b([^,.;]{0,48})/);
    if (lunchM) {
      /* THE VENUE IS THE ONE BESIDE THE WORD LUNCH.
         This searched the whole sentence and then kept the longest name it
         found anywhere, so "from Vail Village ... lunch at Mid-Vail" booked
         lunch in Vail Village: the start location won for being the longer
         word. What follows the word lunch decides it; the rest of the
         sentence is only a fallback. */
      var tail = lunchM[2].replace(FIN, ' '), venue = null, vTail = null, vAny = null;
      VENUES.forEach(function (v) {
        var re = new RegExp('\\b' + v.toLowerCase().replace(/[^a-z ]/g, '.?'));
        if (re.test(tail)) { if (!vTail || v.length > vTail.length) vTail = v; }
        else if (re.test(t)) { if (!vAny || v.length > vAny.length) vAny = v; }
      });
      /* what he SAID beside the word lunch beats anything spelled exactly
         elsewhere in the sentence: "have lunch in Lions Head" was landing
         in Vail Village, because Lions Head matched nothing and the start
         location did. */
      venue = venueSaid(tail) || vTail || venueSaid(t) || vAny;
      /* Two Elk beside the word lunch, or anywhere when nothing else was named */
      if (/\btwo ?elk\b/.test(tail) || (!venue && /\btwo ?elk\b/.test(t))) venue = 'Two Elk Lodge';
      if (/\bbase of (vail )?village\b|\bvillage base\b|\bbase\b.{0,12}\bvillage\b/.test(t)) venue = 'Vail Village';
      var lt = tail.match(/\b(\d{1,2}[:.]?\d{0,2}\s*(?:am|pm)?|noon)\b/);
      var when = lt ? clock(lt[1]) : '12:30';
      if (venue && !req.noLunch) {
        req.lunch = [venue, when];
        var lm = howLong(lunchM[0]);
        if (lm) req.lunchMin = lm;
      }
    }
    /* a break with no time sits halfway between the start and lunch (or
       the end of the day when there is no lunch) */
    req.breaks.forEach(function (b) {
      if (b[1]) return;
      function c2m(c) { var q = c.split(':'); return +q[0] * 60 + (+q[1]); }
      var from = c2m(req.startTime || (opt.season === 'early' ? '09:00' : '08:30'));
      var to = req.lunch ? c2m(req.lunch[1]) : c2m(req.finishBy || '15:30');
      var mid = Math.round((from + to) / 2);
      b[1] = ('0' + Math.floor(mid / 60)).slice(-2) + ':' + ('0' + (mid % 60)).slice(-2);
    });
    /* SAYING NO TO BREAKS IS AN ANSWER TOO */
    if (/\bno breaks?\b|\bwithout (?:a )?breaks?\b|\bno stops\b|\bnot stopping\b|\bski through\b|\bno rests?\b/.test(t)) req.noBreaks = true;
    if (!req.breaks.length) delete req.breaks;

    /* DOWNLOADING IS HIS CALL, NOT THE PLANNER'S. People do not ride a lift
       down for the sake of it, so SKOPE only plans one when the day says so:
       "download at the end", "download for lunch", or just "download". */
    /* and the other answer: he would rather ski it */
    if (/\b(no download|don'?t download|do not download|ski it( all the way)?( down)?|ski (all the way )?down)\b/.test(t)) {
      req.download = {none: true};
    }
    /* "ride down where it helps": the answer to the beginner question, the
       day exactly as it was offered, downloads only where the way out is a
       long flat slog */
    if (!req.download && /\bride down where it helps\b/.test(t)) req.download = {ok: true};
    var dlm = req.download ? null : t.match(/\b(down ?load(?:ing)?|ride (?:it |the [a-z#0-9 ]{2,20} )?down|take (?:the )?(?:gondola|lift) down)\b/);
    if (dlm) {
      /* only the clause the word is in: "lunch at Mid-Vail at noon, download
         at the end" is a download at the end, not one for lunch */
      var cs = Math.max(t.lastIndexOf(',', dlm.index), t.lastIndexOf('.', dlm.index), t.lastIndexOf(';', dlm.index)) + 1;
      var ceA = [',', '.', ';'].map(function (ch) { var i = t.indexOf(ch, dlm.index); return i < 0 ? t.length : i; });
      var around = t.slice(cs, Math.min.apply(null, ceA));
      var dl = {any: false, end: /\b(end|finish|home|last|done|back down|close)\b/.test(around),
                lunch: /\blunch\b/.test(around)};
      /* just "download": ride down where it helps, not everywhere */
      if (!dl.end && !dl.lunch) dl.ok = true;
      req.download = dl;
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
      (req.firstLaps || []).forEach(function (fl) {
        var c = ' ' + fl.clause + ' ';
        fl.runs = req.asked.filter(function (r) {
          return new RegExp('\\b' + r.toLowerCase().replace(/[^a-z0-9 ]/g, '.?') + '\\b').test(c);
        });
      });
      if (req.order) Object.keys(req.order).forEach(function (k) {
        var o = req.order[k], c = ' ' + o.clause + ' ';
        req.asked.forEach(function (r) {
          if (new RegExp('\\b' + r.toLowerCase().replace(/[^a-z0-9 ]/g, '.?') + '\\b').test(c) && o.runs.indexOf(r) < 0) o.runs.push(r);
        });
        /* the run only opens the day when it is the first thing he named */
        var runAt = Math.min.apply(null, o.runs.map(function (r) { var m = new RegExp('\\b' + r.toLowerCase().replace(/[^a-z0-9 ]/g, '.?') + '\\b').exec(c); return m ? m.index : 1e9; }).concat([1e9]));
        var placeAt = 1e9;
        [/\bgame creek\b/, /\bsourdough\b/, /\bhighline\b/, /\bnortheast\b/, /\bback bowls?\b/, /\bblue sky\b/, /\bsun (?:up|down)\b/, /\bfront ?side\b/, /\bchina\b/, /\btea ?cup\b/].forEach(function (re) {
          var m = re.exec(c); if (m && m.index < placeAt) placeAt = m.index;
        });
        o.runFirst = runAt <= placeAt;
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
    if (!req.lunch && !req.noLunch) gaps.push('LUNCH');
    /* HIS CALL: "ask about lunch/breaks no matter what with a day" */
    if (!(req.breaks && req.breaks.length) && !req.noBreaks) gaps.push('BREAKS');
    return gaps;
  }

  root.SKOPE_PARSE = {parse: parse, missing: missing, clock: clock, FRONT: FRONT};
}(typeof window !== 'undefined' ? window : global));
