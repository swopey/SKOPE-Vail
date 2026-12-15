/* SKOPE map B19 */
/*
  THE LIVE MAP. Faces the way you are going, zoomed in, with the dot and the
  line ahead of you, the way a maps app does.

  Two honest limits, both stated on screen rather than hidden:
  1. A hosted artifact page cannot fetch map tiles, because the frame blocks
     requests to other hosts. So this runs from his own site, which is what
     skope-vail.pages.dev is for.
  2. The Mapbox token is pasted once and kept in this phone's own storage. It
     is never written into any file here.
*/
(function (root) {
  'use strict';
  var map = null, dot = null, plan = null, watchId = null;
  var away = false, framed = false, LINES = null;
  var VAIL = [-106.3560, 39.6085], AWAY_KM = 40;
  function kmFromVail(c) {
    var dx = (c[0] - VAIL[0]) * 85, dy = (c[1] - VAIL[1]) * 111;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function canWork() {
    var h = location.hostname || '';
    return /pages\.dev$|github\.io$|^localhost$|^127\.0\.0\.1$/.test(h) ||
           location.protocol === 'file:';
  }

  function panel() {
    var p = document.getElementById('skopemap');
    if (p) return p;
    p = document.createElement('div');
    p.id = 'skopemap';
    p.innerHTML =
      '<div id="skmap"></div>' +
      '<div class="skm-top"><div class="skm-dir" id="skm-dir">Ready</div>' +
      '<div class="skm-sub" id="skm-sub">SKOPE LIVE &middot; VAIL</div></div>' +
      '<div class="skm-bot"><button class="skm-a" id="skm-re">Re-centre</button>' +
      '<button class="skm-b" id="skm-close">Close</button></div>' +
      '<div class="skm-tok" id="skm-tok" style="display:none"><div>' +
      '<div class="skm-h">MAP KEY NEEDED</div>' +
      '<p>Paste your Mapbox public token once. It stays on this phone and never leaves it.</p>' +
      '<input id="skm-in" placeholder="pk.&hellip;" autocomplete="off" spellcheck="false">' +
      '<button id="skm-save">Save and open the map</button></div></div>';
    var css = document.createElement('style');
    css.textContent =
      '#skopemap{position:fixed;inset:0;z-index:9000;display:none;background:#0E1117}' +
      '#skopemap.on{display:block}#skmap{position:absolute;inset:0}' +
      '.skm-top{position:absolute;top:0;left:0;right:0;padding:54px 16px 14px;z-index:2;' +
      'background:linear-gradient(180deg,rgba(20,20,28,.84),transparent);pointer-events:none}' +
      '.skm-dir{color:#fff;font-size:19px;font-weight:800;line-height:1.2}' +
      '.skm-sub{color:rgba(255,255,255,.72);font-size:10px;font-weight:800;letter-spacing:.12em;' +
      'text-transform:uppercase;margin-top:6px}' +
      '.skm-bot{position:absolute;left:0;right:0;bottom:0;z-index:2;display:flex;gap:9px;' +
      'padding:16px 16px calc(20px + env(safe-area-inset-bottom));' +
      'background:linear-gradient(0deg,rgba(20,20,28,.86),transparent)}' +
      '.skm-bot button{flex:1;border:0;border-radius:12px;padding:13px 0;font:inherit;font-size:10px;' +
      'font-weight:800;letter-spacing:.14em;text-transform:uppercase;padding-left:.14em}' +
      '.skm-a{background:#fff;color:#20242E}.skm-b{background:rgba(255,255,255,.18);color:#fff}' +
      '.skm-tok{position:absolute;inset:0;z-index:3;display:grid;place-items:center;padding:24px;' +
      'background:rgba(14,17,23,.95);color:#fff}.skm-tok>div{max-width:320px}' +
      '.skm-h{font-size:10px;font-weight:800;letter-spacing:.14em}' +
      '.skm-tok p{font-size:13px;line-height:1.5;color:rgba(255,255,255,.8)}' +
      '.skm-tok input{width:100%;padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);' +
      'background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:12px}' +
      '.skm-tok button{margin-top:10px;width:100%;padding:12px;border:0;border-radius:10px;' +
      'background:#fff;color:#20242E;font:inherit;font-size:10px;font-weight:800;letter-spacing:.14em;' +
      'text-transform:uppercase}';
    document.head.appendChild(css);
    document.body.appendChild(p);
    document.getElementById('skm-close').onclick = close;
    document.getElementById('skm-re').onclick = function () {
      if (!map) return;
      /* off the mountain there is nothing to centre on but the plan */
      if (away || !dot) { frameRoute(true); return; }
      map.easeTo({center: dot.getLngLat(), zoom: 15.6});
    };
    document.getElementById('skm-save').onclick = function () {
      var v = document.getElementById('skm-in').value.trim();
      if (!v) return;
      try { localStorage.setItem('skope-mapbox-token', v); } catch (e) {}
      document.getElementById('skm-tok').style.display = 'none';
      boot(v);
    };
    return p;
  }

  function open(p) {
    plan = p || plan;
    panel().classList.add('on');
    var tok = null;
    try { tok = localStorage.getItem('skope-mapbox-token'); } catch (e) {}
    var q = new URLSearchParams(location.search).get('token');
    if (q) tok = q;
    if (!tok) { document.getElementById('skm-tok').style.display = 'grid'; return; }
    document.getElementById('skm-tok').style.display = 'none';
    boot(tok);
  }

  function close() {
    panel().classList.remove('on');
    if (watchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
  }

  function load(url, tag, attr) {
    return new Promise(function (res, rej) {
      var e = document.createElement(tag);
      e[attr] = url;
      if (tag === 'link') e.rel = 'stylesheet';
      e.onload = res; e.onerror = rej;
      document.head.appendChild(e);
    });
  }

  function boot(token) {
    if (map) { map.resize(); return; }
    if (!canWork()) {
      document.getElementById('skm-dir').textContent = 'The map needs this page on your own site';
      document.getElementById('skm-sub').textContent =
        'PUT THESE FILES ON SKOPE-VAIL.PAGES.DEV AND THE MAP WORKS HERE';
      return;
    }
    Promise.all([
      load('https://cdnjs.cloudflare.com/ajax/libs/mapbox-gl/3.17.0/mapbox-gl.css', 'link', 'href'),
      load('https://cdnjs.cloudflare.com/ajax/libs/mapbox-gl/3.17.0/mapbox-gl.js', 'script', 'src')
    ]).then(function () {
      mapboxgl.accessToken = token;
      map = new mapboxgl.Map({
        container: 'skmap',
        style: {version: 8,
                /* symbol layers need glyphs; a raster-only style has none,
                   which is why the step labels would not draw without this */
                glyphs: 'mapbox://fonts/mapbox/{fontstack}/{range}.pbf',
                sources: {}, layers: [
          {id: 'bg', type: 'background', paint: {'background-color': '#EBE9F4'}}]},
        center: [-106.3560, 39.6085], zoom: 12.4, pitch: 0, bearing: 0
      });
      map.on('load', function () {
        /* SATELLITE IS AN OPTION, NOT THE MAP. His call: the lavender ground is
           the default because satellite is ugly, and satellite is a toggle. */
        map.addSource('sat', {type: 'raster', tileSize: 256, tiles: [
          'https://api.mapbox.com/styles/v1/mapbox/satellite-v9/tiles/256/{z}/{x}/{y}@2x?access_token=' + token]});
        map.addLayer({id: 'sat', type: 'raster', source: 'sat',
                      layout: {visibility: 'none'}, paint: {'raster-opacity': .9}});

        /* THE WHOLE MOUNTAIN, FAINT, EVERY RUN IN ITS DIFFICULTY COLOUR, so you
           can see where the day sits against everything you are not skiing. */
        map.addSource('mtn', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
        map.addLayer({id: 'mtn-lift', type: 'line', source: 'mtn',
          filter: ['==', ['get', 'k'], 'lift'],
          layout: {'line-cap': 'butt', 'line-join': 'round'},
          paint: {'line-color': '#8A90A6', 'line-width': 1, 'line-opacity': .5,
                  'line-dasharray': [2.2, 2]}});
        map.addLayer({id: 'mtn-run', type: 'line', source: 'mtn',
          filter: ['!=', ['get', 'k'], 'lift'],
          layout: {'line-cap': 'round', 'line-join': 'round'},
          paint: {'line-color': DIFF_COLOUR,
                  'line-width': 1.6, 'line-opacity': .72}});

        map.addSource('route', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
        /* a casing under every step, so a pale colour still reads on either ground */
        map.addLayer({id: 'route-case', type: 'line', source: 'route',
          layout: {'line-cap': 'round', 'line-join': 'round'},
          paint: {'line-color': '#FFFFFF',
                  'line-width': ['+', ['get', 'w'], 3.2],
                  'line-offset': ['get', 'off'],
                  'line-opacity': .85}});
        /* SKI: solid */
        map.addLayer({id: 'route-run', type: 'line', source: 'route',
          filter: ['==', ['get', 'kind'], 'run'],
          layout: {'line-cap': 'round', 'line-join': 'round'},
          paint: {'line-color': ['get', 'col'],
                  'line-width': ['get', 'w'],
                  'line-offset': ['get', 'off']}});
        /* RIDE: dashed, and deliberately not as fat as a run, so the dash reads */
        map.addLayer({id: 'route-lift', type: 'line', source: 'route',
          filter: ['==', ['get', 'kind'], 'lift'],
          layout: {'line-cap': 'butt', 'line-join': 'round'},
          paint: {'line-color': ['get', 'col'],
                  'line-width': ['*', ['get', 'w'], 0.82],
                  'line-offset': ['get', 'off'],
                  'line-dasharray': [1.6, 1.3]}});
        /* the step number and its name, the way he numbered his own drawing */
        map.addLayer({id: 'route-label', type: 'symbol', source: 'route',
          filter: ['!=', ['get', 'label'], ''],
          layout: {'symbol-placement': 'line-center',
                   'text-field': ['get', 'label'],
                   'text-size': 11.5,
                   'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                   'text-allow-overlap': false,
                   'text-padding': 3},
          paint: {'text-color': '#20242E',
                  'text-halo-color': '#FFFFFF',
                  'text-halo-width': 2}});
        addGroundToggle();
        /* the drawn mountain, so the day can be laid on top of it */
        fetch('vail-lines.geojson').then(function (r) { return r.json(); })
          .then(function (j) {
            LINES = j;
            fetch('skope-cuts.json').then(function (r) { return r.json(); })
              .then(function (d) { CUTS = (d && d.cuts) || {}; drawRoute(); })
              .catch(function () {});
            if (map.getSource('mtn')) map.getSource('mtn').setData(j);
            drawRoute();
            if (away || !dot) frameRoute(false);
          })
          .catch(function () { LINES = null; });
        track();
      });
    }).catch(function () {
      document.getElementById('skm-dir').textContent = 'The map library did not load.';
    });
  }

  /* THE PLAN, DRAWN. The route source was being created and then never given
     anything, so this screen was satellite and a dot and nothing else. The
     day's runs are pulled out of the map file by name and laid down in order. */
  var CUTS = null;            /* the locked cut point for each transition */

  /* HIS DIFFICULTY RAMP, the one the run chips use: green, blue, black, and
     platinum for the doubles. The faint base layer reads from it. */
  var DIFF_COLOUR = ['match', ['get', 'd'],
    'green', '#7FA277',
    'blue', '#6E8FBF',
    'black', '#2F3441',
    'dblack', '#8E95A6',
    '#8A90A6'];

  /* MAP or SATELLITE. Lavender is the default; satellite is there when he
     wants to see the actual terrain. */
  function addGroundToggle() {
    if (document.getElementById('skground')) return;
    var b = document.createElement('button');
    b.id = 'skground';
    b.textContent = 'SATELLITE';
    b.style.cssText = 'position:absolute;right:12px;top:12px;z-index:5;border:0;' +
      'padding:7px 11px;border-radius:10px;background:#20242E;color:#F2F0FA;' +
      'font:700 10px/1 Montserrat,system-ui,sans-serif;letter-spacing:.12em;' +
      'padding-left:calc(11px + .12em);cursor:pointer';
    b.onclick = function () {
      var on = map.getLayoutProperty('sat', 'visibility') === 'visible';
      map.setLayoutProperty('sat', 'visibility', on ? 'none' : 'visible');
      b.textContent = on ? 'SATELLITE' : 'MAP';
      /* the ground changed, so the type and the casing have to flip with it */
      map.setPaintProperty('route-case', 'line-color', on ? '#FFFFFF' : '#0E1117');
      map.setPaintProperty('mtn-run', 'line-opacity', on ? .72 : .55);
      map.setPaintProperty('mtn-run', 'line-color', on ? DIFF_COLOUR : '#FFFFFF');
      map.setPaintProperty('route-label', 'text-color', on ? '#20242E' : '#FFFFFF');
      map.setPaintProperty('route-label', 'text-halo-color', on ? '#FFFFFF' : '#0E1117');
    };
    var host = document.getElementById('skmap');
    /* DO NOT set position:relative here. #skmap is already position:absolute
       with inset:0, so it already anchors children. Forcing relative killed
       the inset and collapsed the map to zero height, which is what made the
       whole thing black. */
    if (host) { host.appendChild(b); }

    /* A BUILD STAMP, so a cached old file can never be mistaken for the new
       one again. If this does not read B19, the browser is serving an old
       map.js and no amount of fixing here will show up. */
    if (host && !document.getElementById('skbuild')) {
      var v = document.createElement('div');
      v.id = 'skbuild';
      v.textContent = 'B19';
      v.style.cssText = 'position:absolute;left:10px;bottom:10px;z-index:5;' +
        'font:700 9px/1 Montserrat,system-ui,sans-serif;letter-spacing:.14em;' +
        'color:#20242E;opacity:.45;pointer-events:none';
      host.appendChild(v);
    }
  }

  /* ------------------------------------------------------------------
     ONLY DRAW WHAT IS ACTUALLY SKIED.
     A run is not skied end to end. You join it where the step before you
     feeds in, and you leave it the moment the next run peels off. Gitalong
     Road is twelve pieces and a lap uses a stretch of one of them, so
     drawing the whole named run paints the mountain instead of the day.
     Each step is therefore CLIPPED between its two junctions: the closest
     approach to the step before it, and the closest approach to the one
     after. ------------------------------------------------------------ */

  function d2(a, b) {                      /* squared metres, flat is fine here */
    var x = (a[0] - b[0]) * 85000, y = (a[1] - b[1]) * 111000;
    return x * x + y * y;
  }
  function segNear(p, a, b) {              /* nearest point on one segment */
    var ax = a[0], ay = a[1], vx = b[0] - ax, vy = b[1] - ay;
    var L = vx * vx + vy * vy;
    var t = L ? (((p[0] - ax) * vx + (p[1] - ay) * vy) / L) : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return {t: t, pt: [ax + vx * t, ay + vy * t]};
  }
  /* where on this line does p sit: which segment, how far along, how far off */
  function nearOn(line, p) {
    var best = {i: 0, t: 0, dist: Infinity, pt: line[0]};
    for (var i = 0; i < line.length - 1; i++) {
      var s = segNear(p, line[i], line[i + 1]);
      var dd = d2(p, s.pt);
      if (dd < best.dist) best = {i: i, t: s.t, dist: dd, pt: s.pt};
    }
    return best;
  }
  /* the piece between two positions on the same line, in line order */
  function sliceLine(line, A, B) {
    var a = A, b = B, flip = false;
    if (a.i > b.i || (a.i === b.i && a.t > b.t)) { a = B; b = A; flip = true; }
    var out = [a.pt];
    for (var i = a.i + 1; i <= b.i; i++) out.push(line[i]);
    out.push(b.pt);
    /* drop points that repeat, which a zero-length clip would produce */
    var clean = [out[0]];
    for (var k = 1; k < out.length; k++) if (d2(out[k], clean[clean.length - 1]) > 1) clean.push(out[k]);
    if (clean.length < 2) return null;
    return flip ? clean.reverse() : clean;
  }
  /* the closest the two step geometries ever come, and where on each */
  function junction(gA, gB) {
    var best = null;
    gA.forEach(function (la, ia) {
      gB.forEach(function (lb, ib) {
        for (var k = 0; k < la.length; k += 1) {
          var n = nearOn(lb, la[k]);
          if (!best || n.dist < best.dist)
            best = {dist: n.dist, ia: ia, a: {i: 0, t: 0, pt: la[k]}, ib: ib, b: n, ak: k};
        }
      });
    });
    if (!best) return null;
    /* refine the A side now that we know the B point */
    var la = gA[best.ia], na = nearOn(la, best.b.pt);
    return {a: {piece: best.ia, pos: na}, b: {piece: best.ib, pos: best.b},
            dist: Math.sqrt(best.dist)};
  }
  /* WHERE YOU ACTUALLY LEAVE A RUN.
     Taking the single closest approach to the next run is wrong on a long
     road: Gitalong Road brushes past the next run in several places, and the
     closest of them is often near where you got on, so the road gets cut to a
     fragment. You leave a road at the LAST place it meets the next run, not
     the first, so of every point that comes close enough, take the one
     furthest along from where you joined. */
  function chooseExit(geoA, geoB, entryPt) {
    var cands = [], minD = Infinity;
    geoA.forEach(function (la, ia) {
      for (var k = 0; k < la.length; k++) {
        var near = Infinity;
        for (var ib = 0; ib < geoB.length; ib++) {
          var n = nearOn(geoB[ib], la[k]);
          if (n.dist < near) near = n.dist;
        }
        near = Math.sqrt(near);
        if (near < minD) minD = near;
        cands.push({piece: ia, k: k, pt: la[k], d: near});
      }
    });
    if (!cands.length) return null;
    var cut = minD + 40, best = null, bestFar = -1;
    for (var i = 0; i < cands.length; i++) {
      if (cands[i].d > cut) continue;
      var far = entryPt ? d2(cands[i].pt, entryPt) : 0;
      if (far > bestFar) { bestFar = far; best = cands[i]; }
    }
    if (!best) return null;
    return {piece: best.piece, pos: nearOn(geoA[best.piece], best.pt)};
  }

  /* WALK THE PIECES OF ONE RUN IN ORDER.
     A named run is often several separate lines (Hunky Dory is five). If you
     join on one piece and leave from another, the stretch you ski is every
     piece in between, in order. Jumping straight from the first to the last
     both loses the middle pieces and draws a line across terrain nobody
     skied, which is what made it look wrong. */
  function lenOf(lines) {
    var t = 0;
    lines.forEach(function (c) {
      for (var i = 0; i < c.length - 1; i++) t += Math.sqrt(d2(c[i], c[i + 1]));
    });
    return t;
  }
  function endsOf(line) { return [line[0], line[line.length - 1]]; }
  function pieceChain(geo, from, to) {
    if (from === to) return [from];
    var seen = {}, q = [[from]];
    seen[from] = 1;
    while (q.length) {
      var path = q.shift(), last = path[path.length - 1];
      if (path.length > 7) continue;
      var le = endsOf(geo[last]);
      for (var i = 0; i < geo.length; i++) {
        if (seen[i]) continue;
        var ie = endsOf(geo[i]), touch = false;
        for (var a = 0; a < 2 && !touch; a++)
          for (var b = 0; b < 2 && !touch; b++)
            if (d2(le[a], ie[b]) < 45 * 45) touch = true;
        if (!touch) continue;
        var next = path.concat([i]);
        if (i === to) return next;
        seen[i] = 1; q.push(next);
      }
    }
    return null;                      /* the pieces do not actually join up */
  }

  /* the end of a line furthest from a given position, for the first/last step */
  function farEnd(line, pos) {
    var s = {i: 0, t: 0, pt: line[0]}, e = {i: line.length - 2, t: 1, pt: line[line.length - 1]};
    return d2(s.pt, pos.pt) > d2(e.pt, pos.pt) ? s : e;
  }

  /* EVERY STEP ITS OWN COLOUR, his design. The day runs through a spectrum in
     order, so you can follow it start to finish by colour alone: runs are
     solid, lift rides are dashed. ANYTHING TAKEN MORE THAN ONCE SPLITS DOWN
     THE MIDDLE, a thinner line per pass sitting side by side, so a run skied
     three times reads as three lines rather than one colour painted over
     another. His rule, and it applies to runs exactly as it does to lifts. */
  /* THE LIFT AND THE RUNS IT FEEDS SHARE A COLOUR. His pairing rule: you ride
     Sun Down Express up and ski Hunky Dory down, and those belong together, so
     a lap carries one hue. Runs inside the lap step slightly in lightness so
     consecutive ones still read apart without breaking the pair. */
  function stepColour(lap, laps, within) {
    var h = 272 - (laps > 1 ? (lap / (laps - 1)) : 0) * 272;  /* violet to red */
    var l = 52 + ((within || 0) % 3) * 7;                     /* 52, 59, 66 */
    return 'hsl(' + Math.round(h) + ',82%,' + l + '%)';
  }
  /* the more passes, the thinner each one, so they all fit in the same corridor */
  /* ONE THICKNESS, ALWAYS. A line that is fat in one place and thin in the
     next reads as a mistake. Repeats still sit side by side, at the same
     weight. Zoom is what gets you a closer look. */
  function passWidth() { return 3.4; }

  function routeFeatures() {
    if (!plan || !LINES) return {type: 'FeatureCollection', features: []};
    var runsBy = {}, liftsBy = {};
    LINES.features.forEach(function (f) {
      var p = f.properties || {}, g = f.geometry;
      if (!g || g.type !== 'LineString' || g.coordinates.length < 2) return;
      if (p.k === 'lift' && p.pod) { (liftsBy[p.pod] = liftsBy[p.pod] || []).push(g.coordinates); }
      else if (p.n) { (runsBy[p.n] = runsBy[p.n] || []).push(g.coordinates); }
    });

    /* the day as a flat list of steps, each with the lines it could be on */
    var steps = [];
    plan.rows.forEach(function (r) {
      if (r.kind === 'lift') {
        if (liftsBy[r.pid]) steps.push({kind: 'lift', key: r.pid, geo: liftsBy[r.pid]});
      } else if (r.kind === 'ski' && r.runs) {
        r.runs.forEach(function (run) {
          if (runsBy[run]) steps.push({kind: 'run', key: run, geo: runsBy[run]});
        });
      }
    });
    var n = steps.length;
    if (!n) return {type: 'FeatureCollection', features: []};

    /* A LIFT HAS A BASE AND A TOP. You ski down to the base to get on, and
       you start skiing from the top when you get off. */
    steps.forEach(function (st, i) {
      if (st.kind !== 'lift') return;
      var ends = [];
      st.geo.forEach(function (l) { ends.push(l[0], l[l.length - 1]); });
      var after = steps[i + 1] && steps[i + 1].kind === 'run' ? steps[i + 1] : null;
      var ref = after || (steps[i - 1] && steps[i - 1].kind === 'run' ? steps[i - 1] : null);
      if (!ref) { st.top = ends[ends.length - 1]; st.base = ends[0]; return; }
      var pick = null, bd = Infinity;
      ends.forEach(function (e) {
        var dd = Infinity;
        ref.geo.forEach(function (l) { var n = nearOn(l, e); if (n.dist < dd) dd = n.dist; });
        if (dd < bd) { bd = dd; pick = e; }
      });
      var far = null, fd = -1;
      ends.forEach(function (e) { var dd = d2(e, pick); if (dd > fd) { fd = dd; far = e; } });
      if (after) { st.top = pick; st.base = far; } else { st.base = pick; st.top = far; }
    });

    /* A RUN ENDS WHERE THE NEXT RUN STARTS.
       His rule, in his words: Ptarmigan Ridge ends where Ricky's Ridge
       begins. So the cut is the place the two lines actually MEET, not the
       place they merely come closest, which is what I had and why long roads
       got chopped at the first point they happened to pass near something.
       Every spot where the two lines come within 18m is a crossing; a run is
       drawn from the crossing behind it to the crossing ahead. */
    function crossings(geoA, geoB) {
      var hits = [];
      geoA.forEach(function (la, ai) {
        for (var i = 0; i < la.length; i++) {
          var best = Infinity;
          for (var bi = 0; bi < geoB.length; bi++) {
            var lb = geoB[bi];
            for (var j = 0; j < lb.length; j++) {
              var dd = d2(la[i], lb[j]);
              if (dd < best) best = dd;
            }
          }
          if (best <= 18 * 18) hits.push({piece: ai, idx: i, pt: la[i]});
        }
      });
      /* runs of consecutive points are one crossing, not many */
      var out = [];
      hits.forEach(function (h) {
        var last = out[out.length - 1];
        if (last && last.piece === h.piece && h.idx - last.idx <= 4) { last.idx = h.idx; return; }
        out.push({piece: h.piece, idx: h.idx, pt: h.pt});
      });
      return out;
    }

    /* the crossing you reach FIRST, travelling on from where you joined */
    function pickCrossing(geo, list, fromPt) {
      if (!list.length) return null;
      if (!fromPt || list.length === 1) return list[0];
      var best = null, bd = Infinity;
      list.forEach(function (c) {
        var dd = d2(c.pt, fromPt);
        /* Tin Pants and Flap Jack both start at the same lift top, so they
           touch immediately; that is where you got ON, not where you leave. */
        if (dd < 60 * 60) return;
        if (dd < bd) { bd = dd; best = c; }
      });
      return best || list[0];
    }

    /* walk the day forward, cutting each run at its two crossings */
    var carry = null;
    steps.forEach(function (st, i) {
      if (st.kind === 'lift') {
        st.lines = st.geo.slice();
        /* WHERE HE SAYS YOU START SKIING OFF THIS LIFT.
           This was using my own guess at the lift top and ignoring the point
           he confirmed, which is why Tin Pants still drew 18 metres after he
           had already answered that exact transition. His answer wins. */
        var lk = '@' + st.key + '\u0001' +
                 (steps[i + 1] ? (steps[i + 1].kind === 'lift' ? '@' + steps[i + 1].key
                                                               : steps[i + 1].key) : '');
        carry = (CUTS && CUTS[lk]) || st.top || carry;
        return;
      }
      var nx = steps[i + 1];
      var entryPt = carry;
      var exitPt = null;

      /* A LOCKED CUT WINS. Once a transition's point is settled it is read
         from the file, so no later change to the rules below can move it. */
      var ckey = (st.kind === 'lift' ? '@' + st.key : st.key) + '\u0001' +
                 (nx ? (nx.kind === 'lift' ? '@' + nx.key : nx.key) : '');
      if (nx && CUTS && CUTS[ckey]) {
        exitPt = CUTS[ckey];
      } else if (nx && nx.kind === 'lift') {
        /* WHISKEY JACK'S Y. Two tops (top of 14, and top of 9 and 36) join
           into one trunk that is just Whiskey Jack. You ski the trunk to its
           BOTTOM END and get on. Aiming at the point where the line passes
           closest to the base landed near the top and drew 9 metres; aiming
           at the bottom end draws the trunk, and because the cut starts where
           the top you came down joins, the OTHER top never gets drawn. */
        /* WHISKEY JACK'S Y, PROPERLY. Two tops join into one trunk. The join
           sits at point 22 of its line: 262m one way (the OTHER top, which
           must never draw) and 725m the other (the trunk, which must). I was
           aiming at whichever lift end I had guessed was the base, guessed
           wrong, and drew the 262m top. You ski to wherever your run MEETS
           the lift, so take the run end closest to the lift line itself and
           let the geometry decide, not my guess about which end is the base. */
        var ends = [];
        st.geo.forEach(function (l) {
          [l[0], l[l.length - 1]].forEach(function (e) {
            var dd = Infinity;
            nx.geo.forEach(function (ll) { var n = nearOn(ll, e); if (n.dist < dd) dd = n.dist; });
            ends.push({pt: e, toLift: Math.sqrt(dd),
                       fromEntry: entryPt ? Math.sqrt(d2(e, entryPt)) : 0});
          });
        });
        /* of the ends that reach the lift, take the one you reach LAST.
           Sourdough and Boomer run alongside their own lift the whole way, so
           the nearest end is the one you started at: picking that collapsed
           them to 5 metres. The end furthest from where you joined is the one
           you actually ski down to. */
        var reach = ends.filter(function (e) { return e.toLift < 150; });
        if (!reach.length) reach = ends;
        reach.sort(function (a, b) { return b.fromEntry - a.fromEntry; });
        exitPt = reach[0] ? reach[0].pt : (nx.base || null);
      } else if (nx) {
        var cl = crossings(st.geo, nx.geo);
        var c = pickCrossing(st.geo, cl, entryPt);
        if (c) exitPt = c.pt;
        else {
          /* THEY NEVER TOUCH. Trans Montane and Choker Cut Off come no closer
             than 134m in the map, and Bwana (top) never reaches Safari (mid),
             so there is no crossing to cut at and the old code fell back to
             whatever was nearest, which picked Trans Montane's little 95m
             piece instead of its 1,205m one. With no crossing, the next run's
             own START is the best honest answer for where you leave. */
          var bst = null, bd3 = Infinity;
          nx.geo.forEach(function (l) {
            [l[0], l[l.length - 1]].forEach(function (e) {
              var dd = Infinity;
              st.geo.forEach(function (h) { var n = nearOn(h, e); if (n.dist < dd) dd = n.dist; });
              if (dd < bd3) { bd3 = dd; bst = e; }
            });
          });
          exitPt = bst;
        }
      }

      var ePos = null, eP = null, xPos = null, xP = null;
      if (entryPt) {
        var bd = Infinity;
        st.geo.forEach(function (l, p) {
          var n = nearOn(l, entryPt);
          if (n.dist < bd) { bd = n.dist; ePos = n; eP = p; }
        });
      }
      if (exitPt) {
        var bd2 = Infinity;
        st.geo.forEach(function (l, p) {
          var n = nearOn(l, exitPt);
          if (n.dist < bd2) { bd2 = n.dist; xPos = n; xP = p; }
        });
      }

      st.lines = [];
      if (eP !== null && xP !== null && eP === xP) {
        var cut = sliceLine(st.geo[eP], ePos, xPos);
        if (cut) st.lines.push(cut);
      } else if (eP !== null && xP !== null) {
        var ch = pieceChain(st.geo, eP, xP) || [eP, xP];
        ch.forEach(function (p, k) {
          var ln = st.geo[p];
          if (k === 0) {
            var n2 = st.geo[ch[1]];
            var e1 = nearOn(ln, n2[0]), e2 = nearOn(ln, n2[n2.length - 1]);
            var cu = sliceLine(ln, ePos, e1.dist <= e2.dist ? e1 : e2);
            if (cu) st.lines.push(cu);
          } else if (k === ch.length - 1) {
            var pv = st.geo[ch[k - 1]];
            var s1 = nearOn(ln, pv[0]), s2 = nearOn(ln, pv[pv.length - 1]);
            var cu2 = sliceLine(ln, s1.dist <= s2.dist ? s1 : s2, xPos);
            if (cu2) st.lines.push(cu2);
          } else st.lines.push(ln);
        });
      } else if (xP !== null) {
        st.lines.push(sliceLine(st.geo[xP], farEnd(st.geo[xP], xPos), xPos) || st.geo[xP]);
      } else if (eP !== null) {
        st.lines.push(sliceLine(st.geo[eP], ePos, farEnd(st.geo[eP], ePos)) || st.geo[eP]);
      } else st.lines.push(st.geo[0]);

      st.lines = st.lines.filter(function (l) { return l && l.length > 1; });
      if (!st.lines.length) st.lines = [st.geo[eP !== null ? eP : 0]];
      carry = exitPt || carry;
    });

    /* HOW MANY TIMES the day takes each thing, so repeats can split */
    var passes = {};
    steps.forEach(function (st, i) {
      var id = st.kind + '|' + st.key;
      (passes[id] = passes[id] || []).push(i);
    });

    /* number the laps: a lap starts at each ride up */
    var lap = -1, within = 0;
    steps.forEach(function (st) {
      if (st.kind === 'lift') { lap++; within = 0; }
      else within++;
      st.lap = lap < 0 ? 0 : lap;
      st.within = st.kind === 'lift' ? 0 : within;
    });
    var laps = Math.max(1, lap + 1);

    var out = [];

    /* NOTHING ELSE GETS DRAWN.
       Every gap-filler tried here put lines on the map that nobody skis: a
       walk to the lift base borrowed 3,737m of other runs, and the little
       join-up connectors were tagged as lifts, so they branched off the
       Gondola One cable and drew it as a Y. What is left is only this: the
       stretch of each run the route actually uses, and the lifts whole.
       Where the map data genuinely does not join, the gap stays visible,
       because showing it is honest and filling it is not. */

    steps.forEach(function (st, i) {
      var id = st.kind + '|' + st.key, idx = passes[id], k = idx.length;
      var pass = idx.indexOf(i), w = passWidth(k);
      var off = k > 1 ? (pass - (k - 1) / 2) * (w + 0.7) : 0;
      var nm = st.kind === 'lift' ? (M_liftName(st.key) || '').toUpperCase() : st.key;
      var tag = (i + 1) + '  ' + nm;
      st.lines.forEach(function (line, j) {
        out.push({type: 'Feature',
          geometry: {type: 'LineString', coordinates: line},
          properties: {kind: st.kind, col: stepColour(st.lap, laps, st.within),
                       off: off, w: w,
                       label: j === 0 ? tag : ''}});
      });
    });
    return {type: 'FeatureCollection', features: out};
  }

  /* the lift's name, from the planner if it is loaded, else the map file */
  function M_liftName(pid) {
    try {
      if (plan && plan.M && plan.M.liftName) return plan.M.liftName(pid);
    } catch (e) {}
    var hit = null;
    (LINES ? LINES.features : []).forEach(function (f) {
      var p = f.properties || {};
      if (!hit && p.k === 'lift' && p.pod === pid) hit = p.n;
    });
    return hit || pid;
  }

  function drawRoute() {
    if (!map || !map.getSource || !map.getSource('route')) return;
    map.getSource('route').setData(routeFeatures());
  }

  /* fit the whole day on screen, which is what he needs when he is at home */
  function frameRoute(animate) {
    if (!map) return;
    var fc = routeFeatures();
    var lo = [180, 90], hi = [-180, -90], any = false;
    fc.features.forEach(function (f) {
      (f.geometry.coordinates || []).forEach(function (c) {
        any = true;
        if (c[0] < lo[0]) lo[0] = c[0];
        if (c[1] < lo[1]) lo[1] = c[1];
        if (c[0] > hi[0]) hi[0] = c[0];
        if (c[1] > hi[1]) hi[1] = c[1];
      });
    });
    if (any) {
      map.fitBounds([lo, hi], {padding: {top: 120, bottom: 150, left: 36, right: 36},
                               pitch: 0, bearing: 0, duration: animate ? 700 : 0});
    } else {
      map.easeTo({center: VAIL, zoom: 12.6, pitch: 0, bearing: 0,
                  duration: animate ? 700 : 0});
    }
  }

  function nextStep() {
    if (!plan) return 'Tracking';
    var C = root.SKOPE_PLANNER_CORE, M = plan.M;
    for (var i = 0; i < plan.rows.length; i++) {
      var r = plan.rows[i];
      if (r.kind === 'lift') return 'Ride ' + M.liftName(r.pid) + ' ' + M.num(r.pid);
      if (r.kind === 'ski') return C.display(r.runs[0]);
    }
    return 'Tracking';
  }

  function track() {
    var dir = document.getElementById('skm-dir'), sub = document.getElementById('skm-sub');
    if (!navigator.geolocation) { dir.textContent = 'This phone will not share its location.'; return; }
    dir.textContent = 'Finding you';
    watchId = navigator.geolocation.watchPosition(function (pos) {
      var c = [pos.coords.longitude, pos.coords.latitude];
      if (!dot) {
        var d = document.createElement('div');
        d.style.cssText = 'width:18px;height:18px;border-radius:50%;background:#2E7BE4;' +
          'border:3px solid #fff;box-shadow:0 0 0 6px rgba(46,123,228,.25)';
        dot = new mapboxgl.Marker({element: d}).setLngLat(c).addTo(map);
      } else dot.setLngLat(c);
      // FACING THE WAY YOU ARE GOING. The phone's heading turns the map, so
      // what is drawn ahead of you is ahead of you.
      /* HE IS NOT ALWAYS ON THE HILL. Centring on his real position from home
         flew the camera to Arkansas and left a black screen, so when he is
         more than 40 km out the map shows the plan instead and says so. */
      if (kmFromVail(c) > AWAY_KM) {
        away = true;
        if (dot) { dot.remove(); dot = null; }
        if (!framed) { frameRoute(false); framed = true; }
        dir.textContent = plan ? 'Your plan, start to finish' : 'Vail';
        sub.textContent = 'NOT AT THE MOUNTAIN · SHOWING THE WHOLE DAY';
        return;
      }
      away = false; framed = false;
      var head = (pos.coords.heading != null && !isNaN(pos.coords.heading))
        ? pos.coords.heading : map.getBearing();
      map.easeTo({center: c, bearing: head, zoom: 15.6, pitch: 62, duration: 700});
      dir.textContent = nextStep();
      sub.textContent = 'SKOPE LIVE · VAIL';
    }, function () {
      dir.textContent = plan ? 'Your plan, start to finish' : 'Vail';
      sub.textContent = 'LOCATION IS OFF · SHOWING THE WHOLE DAY';
      away = true;
      if (!framed) { frameRoute(false); framed = true; }
    }, {enableHighAccuracy: true, maximumAge: 2000, timeout: 12000});
  }

  root.SKOPE_MAP = {open: open, close: close};
}(window));
