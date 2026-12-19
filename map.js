/* SKOPE map B123 */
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
    if (!tok) {
      /* B119: get the key back from Cloudflare before asking for it */
      fetch('/token', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; })
        .catch(function () { return ''; })
        .then(function (t) {
          t = (t || '').trim();
          if (/^pk\./.test(t)) {
            try { localStorage.setItem('skope-mapbox-token', t); } catch (e) {}
            document.getElementById('skm-tok').style.display = 'none';
            boot(t);
          } else document.getElementById('skm-tok').style.display = 'grid';
        });
      return;
    }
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
        addLapPicker();
        /* the drawn mountain, so the day can be laid on top of it */
        fetch('vail-lines.geojson').then(function (r) { return r.json(); })
          .then(function (j) {
            LINES = j;
            fetch('skope-cuts.json').then(function (r) { return r.json(); })
              .then(function (d) { CUTS = (d && d.cuts) || {}; drawRoute(); })
              .catch(function () {});
            fetch('skope-runout.json').then(function (r) { return r.json(); })
              .then(function (d) { RUNOUT = (d && d.runouts) || {}; drawRoute(); })
              .catch(function () {});
            fetch('skope-liftends.json').then(function (r) { return r.json(); })
              .then(function (d) { LIFTEND = (d && d.ends) || {}; drawRoute(); })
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
  var BUILD = "B123";          /* kept in step with line 1 by the build check */
  var CUTS = null;            /* the locked cut point for each transition */
  var RUNOUT = null;          /* the shared bottom line into a lift base */
  var LIFTEND = null;         /* which end of each lift is the base */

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
  /* ONE LAP AT A TIME.
     Stacked side by side, he could not tell a missing piece from a covered
     one: "I can't tell if there's a huge missing piece or if it's just
     getting covered." So a row of lap chips along the bottom. ALL is the
     normal view; tapping a number shows that lap on its own, with nothing
     else drawn over it. Nothing is deleted, the other laps are just hidden,
     so this is also how you check a day before you ski it. */
  var LAPSEL = 0;             /* 0 = all of them */
  var LAST = null;            /* what was last drawn, for the chips to read */

  function lapFilter(base) {
    if (!LAPSEL) return base || null;
    var f = ['==', ['get', 'lap'], LAPSEL];
    return base ? ['all', base, f] : f;
  }

  function applyLapFilter() {
    if (!map) return;
    try {
      map.setFilter('route-case', lapFilter(null));
      map.setFilter('route-run', lapFilter(['==', ['get', 'kind'], 'run']));
      map.setFilter('route-lift', lapFilter(['==', ['get', 'kind'], 'lift']));
      map.setFilter('route-label', lapFilter(['!=', ['get', 'label'], '']));
    } catch (e) {}
  }

  function addLapPicker() {
    var host = document.getElementById('skmap');
    if (!host || document.getElementById('sklaps')) return;
    var bar = document.createElement('div');
    bar.id = 'sklaps';
    /* B120: SIT ABOVE THE BUTTONS, NOT ON THEM. The row was pinned 62px up,
       but on an iPhone the Re-centre / Close bar is taller than that (it
       adds the home-bar space), so the numbers sat on top of the buttons.
       Now the row is placed by measuring the button bar itself. */
    bar.style.cssText = 'position:absolute;left:0;right:0;bottom:calc(86px + env(safe-area-inset-bottom));z-index:5;' +
      'display:flex;gap:6px;overflow-x:auto;padding:0 12px 2px;' +
      '-webkit-overflow-scrolling:touch;scrollbar-width:none';
    host.appendChild(bar);
    function seat() {
      var bot = document.querySelector('#skopemap .skm-bot');
      if (bot && bot.offsetHeight) bar.style.bottom = (bot.offsetHeight + 6) + 'px';
    }
    seat();
    setTimeout(seat, 300);
    window.addEventListener('resize', seat);
    buildLapChips();
  }

  function buildLapChips() {
    var bar = document.getElementById('sklaps');
    if (!bar) return;
    var fc = LAST;
    var top = 0;
    if (fc && fc.features) {
      fc.features.forEach(function (f) {
        var l = f.properties && f.properties.lap;
        if (l > top) top = l;
      });
    }
    bar.innerHTML = '';
    if (top < 2) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    var i;
    for (i = 0; i <= top; i++) {
      (function (n) {
        var c = document.createElement('button');
        c.textContent = n === 0 ? 'ALL' : String(n);
        c.style.cssText = 'flex:0 0 auto;border:0;border-radius:9px;cursor:pointer;' +
          'padding:6px 11px;font:700 11px/1 Montserrat,system-ui,sans-serif;' +
          'letter-spacing:.1em;background:' + (LAPSEL === n ? '#F2F0FA' : '#20242E') +
          ';color:' + (LAPSEL === n ? '#20242E' : '#F2F0FA') + ';opacity:.95';
        c.onclick = function () { LAPSEL = n; applyLapFilter(); buildLapChips(); };
        bar.appendChild(c);
      })(i);
    }
  }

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
       one again. If this does not read B20, the browser is serving an old
       map.js and no amount of fixing here will show up. */
    if (host && !document.getElementById('skbuild')) {
      var v = document.createElement('div');
      v.id = 'skbuild';
      v.textContent = (BUILD || '?');
      /* It sat bottom left, under the Mapbox logo and the RE-CENTRE row,
         where he could not read it. It now sits under the SATELLITE button. */
      v.style.cssText = 'position:absolute;right:16px;top:50px;z-index:6;' +
        'font:700 11px/1 Montserrat,system-ui,sans-serif;letter-spacing:.14em;' +
        'color:#fff;background:rgba(32,36,46,.78);padding:5px 9px;border-radius:9px;pointer-events:none';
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
  /* B122: does point p meet this walk in its second half, the stretch into
     the chair, rather than its first half, the walk away from the lift it
     starts at? (Swingsville comes in on the last stretch of Bottom of #3 and
     keeps it; Mid-Vail Express is nearest its start, at the Gondola One
     unload, and does not.) */
  function latePart(line, fromPod, p) {
    var top = null;
    (LINES && LINES.features || []).forEach(function (f) {
      var pr = f.properties || {}, g = f.geometry;
      if (pr.k === 'lift' && pr.pod === fromPod && g && g.coordinates && g.coordinates.length > 1) top = g.coordinates[g.coordinates.length - 1];
    });
    if (!top) return true;
    var L = line.slice();
    if (d2(L[L.length - 1], top) < d2(L[0], top)) L.reverse();
    var at = nearOn(L, p), tot = 0, upto = 0, i;
    for (i = 0; i < L.length - 1; i++) {
      var seg = Math.sqrt(d2(L[i], L[i + 1]));
      if (i < at.i) upto += seg; else if (i === at.i) upto += seg * at.t;
      tot += seg;
    }
    return tot > 0 && upto / tot >= 0.5;
  }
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
        /* B121: A PIECE THAT BRANCHES OFF THE MIDDLE OF ANOTHER TOUCHES IT.
           Hunky Dory's lower piece starts halfway down its main piece, and
           only end-to-end meetings counted, so the main piece could never be
           reached and the run was drawn with a 460 m hole in it. A piece whose
           end lies on the other line (within 12 m) joins it there. */
        if (!touch) {
          for (var a2 = 0; a2 < 2 && !touch; a2++) {
            if (nearOn(geo[i], le[a2]).dist < 12 * 12) touch = true;
            else if (nearOn(geo[last], ie[a2]).dist < 12 * 12) touch = true;
          }
        }
        if (!touch) continue;
        var next = path.concat([i]);
        if (i === to) return next;
        seen[i] = 1; q.push(next);
      }
    }
    return null;                      /* the pieces do not actually join up */
  }

  /* B121: where two pieces of one run meet: end to end, or one's end on the
     other's middle. Returned as a point, so each piece can be cut there. */
  function joinPt(A, B) {
    var ea = endsOf(A), eb = endsOf(B), best = null, bd = Infinity;
    for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) {
      var dd = d2(ea[a], eb[b]); if (dd < bd) { bd = dd; best = eb[b]; }
    }
    for (var c = 0; c < 2; c++) {
      var n1 = nearOn(A, eb[c]); if (n1.dist < bd) { bd = n1.dist; best = eb[c]; }
      var n2 = nearOn(B, ea[c]); if (n2.dist < bd) { bd = n2.dist; best = n2.pt; }
    }
    return best;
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
    /* lap now counts from 1, so the ramp is shifted to match and the day
       still runs violet to red from first ride to last */
    var h = 272 - (laps > 1 ? ((lap - 1) / (laps - 1)) : 0) * 272;  /* violet to red */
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
    var runsBy = {}, liftsBy = {}, ZBY = {}, LOCKEDBY = {};
    LINES.features.forEach(function (f) {
      var p = f.properties || {}, g = f.geometry;
      if (!g || g.type !== 'LineString' || g.coordinates.length < 2) return;
      if (p.k === 'lift' && p.pod) { (liftsBy[p.pod] = liftsBy[p.pod] || []).push(g.coordinates); }
      /* nr: on the mountain but never highlighted. Some runs carry a strand
         that is really a way back round rather than the run itself: the Fall
         Line traverse through the trees to the bottom of the Golden Peak
         T-bar is one. His ruling: "keep it for legality but don't highlight
         it." It stays in this file and keeps drawing faint underneath; it
         just never becomes part of a route. */
      else if (p.n && !p.nr) {
        (runsBy[p.n] = runsBy[p.n] || []).push(g.coordinates);
        /* B93: A RUN WITH TWO NAMES IS STILL ONE LINE. The planner routes
           through "The Divide Ridge" and the map had no line under that name,
           so eight legs a day were bridged across instead of drawn -- even
           though the alias table has said for months that it IS The Divide.
           The second name is carried on the line itself, so the data stays in
           one place rather than being mirrored into the drawing code. */
        if (p.alt) (runsBy[p.alt] = runsBy[p.alt] || []).push(g.coordinates);
        if (p.locked) { LOCKEDBY[p.n] = LOCKEDBY[p.n] || {}; LOCKEDBY[p.n][runsBy[p.n].length - 1] = 1; }
        /* B57: the height of each end, baked in from the terrain data, so
           the drawing can tell which way a piece runs. */
        if (p.z0 != null && p.z1 != null) {
          ZBY[p.n] = ZBY[p.n] || [];
          ZBY[p.n][runsBy[p.n].length - 1] = [p.z0, p.z1];
        }
      }
    });

    /* the day as a flat list of steps, each with the lines it could be on */
    var steps = [];
    plan.rows.forEach(function (r) {
      if (r.kind === 'lift') {
        /* B83: A MID-STATION IS STILL THE SAME CABLE. Riva Bahn's mid
           station rides as p6m and nothing on the map is filed under that
           name, so the ride was dropped from the drawing and the run before
           it sat straight against the run after it. That is what made Gopher
           Hill look as though it joined the Golden Peak Terrain Park, which
           he marked with an X: "it's not a connection." It never was one.
           There is a lift in between, and now it gets drawn. */
        var pidGeo = liftsBy[r.pid];
        if (!pidGeo) {
          /* B85: RIDING TO THE MID STATION COLOURS THE RIDE TO THE MID
             STATION. B83 lent the mid-station ride the parent chair's cable
             so it would be drawn at all, but it lent the WHOLE cable, so a
             lap that got off halfway up lit Riva Bahn end to end. His words:
             "if you're only going to the mid station, you only need to colour
             the lift to the mid station part, period." The sub-ride has its
             own two ends on file, so the cable is cut to them. */
          var pg = liftsBy[String(r.pid).replace(/[a-z]+$/, '')];
          var en = LIFTEND && LIFTEND[r.pid];
          if (pg && en && en.base && en.top) {
            pidGeo = pg.map(function (l) {
              var cut = sliceLine(l, nearOn(l, en.base), nearOn(l, en.top));
              return (cut && cut.length > 1) ? cut : l;
            });
          } else pidGeo = pg;
        }
        if (pidGeo) steps.push({kind: 'lift', key: r.pid, geo: pidGeo});
      } else if (r.kind === 'ski' && r.runs) {
        r.runs.forEach(function (run) {
          if (runsBy[run]) steps.push({kind: 'run', key: run, geo: runsBy[run], z: ZBY[run] || null, lk: LOCKEDBY[run] || null});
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
      /* settled once, in the file, from his own cut points */
      var fixed = LIFTEND && LIFTEND[st.key];
      if (fixed && fixed.base && fixed.top) { st.base = fixed.base; st.top = fixed.top; return; }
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
          if (best <= 18 * 18) hits.push({piece: ai, idx: i, pt: la[i], d: best});
        }
      });
      /* runs of consecutive points are one crossing, not many */
      var out = [];
      hits.forEach(function (h) {
        var last = out[out.length - 1];
        /* B100: THE CROSSING IS WHERE THEY MEET, NOT WHERE THEY FIRST COME
           WITHIN 18 m. Every point inside 18 m is one crossing, and the point
           kept for it was the FIRST of them, so a run that ends exactly on the
           next one stopped 13 m short of it: The Meadows into Upper Lion's Way
           at Mid-Vail, the little stub he put red through on the last lap. Of
           the points that make one crossing, keep the closest. */
        if (last && last.piece === h.piece && h.idx - last.idx <= 4) {
          last.idx = h.idx;
          if (h.d < last.d) { last.pt = h.pt; last.d = h.d; last.at = h.idx; }
          return;
        }
        out.push({piece: h.piece, idx: h.idx, pt: h.pt, d: h.d, at: h.idx});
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

    /* B104: is a "<from> > <to>" piece his line OFF the thing this step
       leaves from? "p4 > Ramshorn" belongs to lift p4, "Top of #19 > ..." to
       lift 19, "Bottom of #3" ends at lift 3, "Lost Boy > Dealer's Choice" to
       Lost Boy. */
    var NUMOF = {};
    LINES.features.forEach(function (f) {
      var p = f.properties || {};
      if (p.k === 'lift' && p.pod && p.num) NUMOF[p.pod] = p.num;
    });
    function ownPiece(name, sA, sB) {
      var parts = String(name).split(' > '), from = parts[0];
      var to = (parts[1] || '').split('|');
      if (from === sA.key) return true;
      /* or a piece INTO the run this step goes onto, which is how his
         Columbine > Lodgepole Gulch line also carries Cub's Way's merge */
      if (sB && to.indexOf(sB.key) >= 0) return true;
      if (sA.kind === 'lift' && NUMOF[sA.key] && from === 'Top of ' + NUMOF[sA.key]) return true;
      if (sB && sB.kind === 'lift' && NUMOF[sB.key] && from === 'Bottom of ' + NUMOF[sB.key]) return true;
      /* B116 removed: his line from Trans Montane to the Riva Bahn top is a
         plain connector both ways (Trans Montane onto the download, and off
         #6 onto Northface Catwalk (top)), so it is named as one now. */
      return false;
    }

    /* B103: his general connectors - locked lines that are not tied to one
       pair of runs (no ">" in the name) and are not a lift's own piece. */
    var CONN = [];
    LINES.features.forEach(function (f) {
      var p = f.properties || {}, g = f.geometry;
      if (!p.locked || p.k === 'lift' || !p.n || !g || g.type !== 'LineString') return;
      if (/\s>\s/.test(p.n) || /^(Top|Bottom) of #/.test(p.n)) return;
      CONN.push(g.coordinates);
    });
    function connExit(st, nx, entryPt) {
      var best = null, bs = Infinity;
      CONN.forEach(function (cl) {
        var toNx = Infinity;
        nx.geo.forEach(function (l) {
          [cl[0], cl[cl.length - 1]].forEach(function (q) { toNx = Math.min(toNx, Math.sqrt(nearOn(l, q).dist)); });
        });
        if (toNx > 15) return;
        st.geo.forEach(function (l) {
          l.forEach(function (q) {
            if (entryPt && Math.sqrt(d2(q, entryPt)) < 60) return;
            var dq = Math.sqrt(nearOn(cl, q).dist);
            if (dq > 15) return;
            if (dq + toNx < bs) { bs = dq + toNx; best = q; }
          });
        });
      });
      return best;
    }

    /* B107: the shortest stretch of another RUN's own line that leaves the
       run you are on (downhill of where you joined it) and reaches the next
       run. Lift lines, his one-step pieces and lift Top/Bottom pieces are
       not runs and are not used. */
    function runVia(st, nx, entryPt, downDir) {
      var best = null, bl = 250;
      var sameName = {}; sameName[st.key] = 1; sameName[nx.key] = 1;
      LINES.features.forEach(function (f) {
        var p = f.properties || {}, g = f.geometry;
        if (!g || g.type !== 'LineString' || p.k === 'lift' || p.nr) return;
        var nm = p.n || p.nm || '';
        if (sameName[nm] || /\s>\s/.test(nm) || /^(Top|Bottom) of #/.test(nm)) return;
        var L = g.coordinates, jN = -1, dN = 30;
        for (var j = 0; j < L.length; j++) {
          nx.geo.forEach(function (l) { var dd = Math.sqrt(nearOn(l, L[j]).dist); if (dd < dN) { dN = dd; jN = j; } });
        }
        if (jN < 0) return;
        for (var k = 0; k < L.length; k++) {
          var hit = null;
          st.geo.forEach(function (l, pc) {
            var nn = nearOn(l, L[k]);
            if (Math.sqrt(nn.dist) > 12) return;
            if (entryPt) {
              var dd = downDir(pc);
              if (dd) {
                var e = nearOn(l, entryPt);
                if (Math.sqrt(e.dist) <= 30 && (dd > 0 ? nn.i < e.i - 1 : nn.i > e.i + 1)) return;
              }
            }
            hit = nn.pt;
          });
          if (!hit) continue;
          var len = 0, a = Math.min(k, jN), b = Math.max(k, jN);
          for (var z = a + 1; z <= b; z++) len += Math.sqrt(d2(L[z - 1], L[z]));
          if (len < 20) continue;
          if (len < bl) {
            var arr = null, ad = Infinity;
            nx.geo.forEach(function (l) { var nn = nearOn(l, L[jN]); if (nn.dist < ad) { ad = nn.dist; arr = nn.pt; } });
            var path = (k <= jN ? L.slice(k, jN + 1) : L.slice(jN, k + 1).reverse());
            path = [hit].concat(path, [arr]);
            bl = len; best = {exit: hit, arrive: arr, len: len, name: nm, path: path};
          }
        }
      });
      return best;
    }

    function ownConnExit(st, nx) {
      if (st.kind !== 'run' || nx.kind !== 'run' || !st.geo || !st.geo.length) return null;
      var want = st.key + ' > ' + nx.key, best = null, bd = 25;
      LINES.features.forEach(function (f) {
        var p = f.properties || {}, g = f.geometry;
        if (!p.locked || (p.n !== want && p.nm !== want) || !g || g.type !== 'LineString') return;
        var c = g.coordinates;
        [c[0], c[c.length - 1]].forEach(function (e) {
          st.geo.forEach(function (l) {
            var nn = nearOn(l, e), dd = Math.sqrt(nn.dist);
            if (dd < bd) { bd = dd; best = nn.pt; }
          });
        });
      });
      return best;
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
      /* the cut that says where this run is JOINED, if he has set one */
      var entryKey = (steps[i - 1]
        ? (steps[i - 1].kind === 'lift' ? '@' + steps[i - 1].key : steps[i - 1].key)
        : '') + '\u0001' + (st.kind === 'lift' ? '@' + st.key : st.key);

      /* A LOCKED CUT WINS. Once a transition's point is settled it is read
         from the file, so no later change to the rules below can move it. */
      var ckey = (st.kind === 'lift' ? '@' + st.key : st.key) + '\u0001' +
                 (nx ? (nx.kind === 'lift' ? '@' + nx.key : nx.key) : '');
      if (nx && CUTS && CUTS[ckey]) {
        exitPt = CUTS[ckey];
        /* B79: A CUT HAS TO SIT WHERE THE TWO RUNS ACTUALLY MEET.
           The cut for Cub's Way onto Lodgepole Gulch was 101 m off Lodgepole
           Gulch, so the run was entered 242 m down from its top and the
           merge he drew twice came out as a gap. A cut that misses the run
           it names is not a decision about where to leave, it is a wrong
           number, and the two lines themselves say where they touch. Only a
           run-to-run cut is moved, only when it misses by more than 40 m,
           and only onto a junction the two lines genuinely share. */
        /* B94: UNLESS A DRAWN CONNECTOR CARRIES THIS TRANSITION.
           B79 below treats a cut that misses the run it names as a wrong
           number. That is right when nothing joins the two. It is wrong when
           the join is a connector: the cut for Lost Boy onto Dealer's Choice
           sits 185 m from Dealer's Choice because it sits at the top of the
           connector, which is the whole point. B79 was throwing it away and
           using the far end of the run instead, which is why Lost Boy kept
           running west past the turn. A locked "<from> > <to>" piece means
           the transition is already decided, so the cut stands. */
        var hasConn = false;
        if (nx && LINES && LINES.features) {
          var cname = st.key + ' > ' + nx.key;
          for (var cz = 0; cz < LINES.features.length; cz++) {
            var cpr = LINES.features[cz].properties || {};
            if (cpr.n === cname && cpr.locked) { hasConn = true; break; }
          }
        }
        if (!hasConn && nx.kind === 'run' && st.kind === 'run' && nx.geo && nx.geo.length) {
          var offBy = Infinity;
          nx.geo.forEach(function (l) { offBy = Math.min(offBy, Math.sqrt(nearOn(l, exitPt).dist)); });
          if (offBy > 40) {
            var jn = junction(st.geo, nx.geo);
            if (jn && jn.dist <= 25) exitPt = jn.a.pos.pt;
          }
        }
        /* B101: AND IT HAS TO SIT ON THE RUN YOU ARE LEAVING.
           B79 only asked whether the cut lands on the run you are joining.
           The cut for Upper Lion's Way onto Lodgepole Gulch sits on Lodgepole
           Gulch but 125 m off Upper Lion's Way, so Upper Lion's Way was drawn
           up its own line to the very top and Lodgepole Gulch only picked up
           near the chair. He drew it red and green on the line beside it:
           Lodgepole Gulch leaves Upper Lion's Way where the two lines meet,
           and you ski its whole line from there. Same test the other way
           round: a cut that misses the run you are on, with no connector of
           his carrying the step, goes to where the two runs really touch. */
        if (!hasConn && nx.kind === 'run' && st.kind === 'run' && st.geo && st.geo.length && nx.geo && nx.geo.length) {
          var offFrom = Infinity;
          st.geo.forEach(function (l) { offFrom = Math.min(offFrom, Math.sqrt(nearOn(l, exitPt).dist)); });
          /* only where the next run actually BEGINS on this one: an end of
             its own line sitting on the run you are leaving. Where nothing
             like that exists (Cub's Way into Lodgepole Gulch, which goes by
             his connector) the cut stands exactly as it was. */
          if (offFrom > 40) {
            var bestF = null, bdF = 25;
            nx.geo.forEach(function (l, pc) {
              /* its START: the high end, read off the heights on the line */
              var zz = nx.z && nx.z[pc];
              if (!zz || zz[0] == null || zz[1] == null || zz[0] === zz[1]) return;
              [zz[0] > zz[1] ? l[0] : l[l.length - 1]].forEach(function (e) {
                st.geo.forEach(function (h) {
                  var nn = nearOn(h, e), dd = Math.sqrt(nn.dist);
                  if (dd <= bdF) { bdF = dd; bestF = nn.pt; }
                });
              });
            });
            if (bestF) exitPt = bestF;
            /* B109: A CUT AT THE FAR END OF ONE OF HIS LINES MEANS LEAVE
               WHERE THAT LINE STARTS. The cut for Cub's Way onto Lodgepole
               Gulch sits at the top of Lodgepole Gulch, which is the far end
               of his Columbine > Lodgepole Gulch line. Cub's Way was cut at
               the point of its own line nearest that spot, which is round
               the far side of its hairpin, so the map skied the whole loop
               before crossing over: the red loop on lap 10. His green takes
               the line where it leaves Cub's Way at the junction. So when a
               cut misses the run you are on, and a line of his runs from that
               cut back to this run, you leave the run where his line meets
               it. */
            else {
              var bestC = null, bdC = 15, pathC = null, nmC = null;
              LINES.features.forEach(function (f) {
                var pr = f.properties || {}, g = f.geometry;
                if (!pr.locked || pr.k === 'lift' || !g || g.type !== 'LineString') return;
                var c = g.coordinates, a0 = Math.sqrt(d2(c[0], exitPt)), a1 = Math.sqrt(d2(c[c.length - 1], exitPt));
                if (Math.min(a0, a1) > 15) return;
                var other = a0 <= a1 ? c[c.length - 1] : c[0];
                st.geo.forEach(function (h) {
                  var nn = nearOn(h, other), dd = Math.sqrt(nn.dist);
                  if (dd < bdC) { bdC = dd; bestC = nn.pt; pathC = a0 <= a1 ? c.slice().reverse() : c.slice(); nmC = pr.n || pr.nm; }
                });
              });
              if (bestC) {
                /* B110: HIS LINE SAYS WHICH RUN IT LEAVES FROM. "Columbine >
                   Lodgepole Gulch" starts on Columbine. Cub's Way crosses
                   Columbine at the bottom of its bend, so that is where you
                   step onto Columbine, ride its own line to where his line
                   starts, and go. Without this the route rode Cub's Way on
                   round the bend first: the corner he drew green. */
                var fromRun = String(nmC || '').split(' > ')[0];
                if (fromRun && fromRun !== st.key) {
                  var start = pathC[0], bestX = null, bdX = -1;
                  LINES.features.forEach(function (f) {
                    var pr = f.properties || {}, g = f.geometry;
                    if ((pr.n || pr.nm) !== fromRun || !g || g.type !== 'LineString') return;
                    var X = g.coordinates, js = nearOn(X, start);
                    if (Math.sqrt(js.dist) > 5) return;
                    /* where the two lines actually CROSS: segment against
                       segment, so the step onto Columbine sits exactly on
                       both lines and the rest is Columbine's own points */
                    var xs = function (a, b, c, d) {
                      var r1 = b[0] - a[0], r2 = b[1] - a[1], s1 = d[0] - c[0], s2 = d[1] - c[1];
                      var den = r1 * s2 - r2 * s1;
                      if (Math.abs(den) < 1e-16) return null;
                      var t = ((c[0] - a[0]) * s2 - (c[1] - a[1]) * s1) / den;
                      var u = ((c[0] - a[0]) * r2 - (c[1] - a[1]) * r1) / den;
                      if (t < 0 || t > 1 || u < 0 || u > 1) return null;
                      return [a[0] + t * r1, a[1] + t * r2];
                    };
                    for (var k = 0; k + 1 < X.length; k++) {
                      var on = null;
                      st.geo.forEach(function (h) {
                        for (var q = 0; q + 1 < h.length && !on; q++) on = xs(X[k], X[k + 1], h[q], h[q + 1]);
                      });
                      if (!on) continue;
                      /* along Columbine from the crossing to where his line starts */
                      var seg = k + 1 <= js.i + 1 ? [on].concat(X.slice(k + 1, js.i + 2)) : [on].concat(X.slice(js.i + 1, k + 1).reverse());
                      var len = 0;
                      for (var z = 1; z < seg.length; z++) len += Math.sqrt(d2(seg[z - 1], seg[z]));
                      if (len > bdX && len < 150) { bdX = len; bestX = {on: on, seg: seg}; }
                    }
                  });
                  if (bestX && bdX > 10) { bestC = bestX.on; pathC = bestX.seg.slice(1).concat(pathC); }
                }
                /* the next run still starts at the cut, and his line, on its
                   own points, is the way across */
                st._arrive = exitPt;
                st._viaPath = [bestC].concat(pathC);
                exitPt = bestC;
              }
            }
          }
        }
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
        /* YOU SKI DOWN TO THE BASE. Gitalong Road runs the length of the
           gondola, so its TOP end sat 115m from the gondola's top while its
           bottom end sat 368m from the base. Taking the end furthest from
           where you joined picked the top, and drew 2,687m of Gitalong Road
           back up the mountain. Now that the base is settled in the file,
           only ends at the BASE are in the running. Where the file has no
           answer for that lift, nothing changes. */
        if (nx.base) {
          var atBase = reach.filter(function (e) {
            return Math.sqrt(d2(e.pt, nx.base)) < 400;
          });
          if (atBase.length) reach = atBase;
        }
        reach.sort(function (a, b) { return b.fromEntry - a.fromEntry; });
        exitPt = reach[0] ? reach[0].pt : (nx.base || null);
        /* B60: YOU STOP AT THE CHAIR, NOT AT THE END OF THE RUN.
           The leaving point was one of the run's own ENDS. Ramshorn's end is
           183 m beyond the bottom of Wildwood, so the line swept past the
           chair and carried on down the hill: the tails he kept circling.
           Where the run passes nearer the base than its end does, you leave
           it there. Only points already well past where you joined count, so
           a run that shadows its own lift the whole way still ends at the
           bottom rather than collapsing at the top. */
        if (nx.base && exitPt) {
          var dEnd = Math.sqrt(d2(exitPt, nx.base));
          if (dEnd > 25) {
            var fromE = entryPt ? Math.sqrt(d2(exitPt, entryPt)) : Infinity;
            var bq = dEnd, bestQ = null;
            st.geo.forEach(function (h) {
              h.forEach(function (q) {
                if (entryPt && Math.sqrt(d2(q, entryPt)) < fromE * 0.5) return;
                var dd = Math.sqrt(d2(q, nx.base));
                if (dd < bq) { bq = dd; bestQ = q; }
              });
            });
            if (bestQ) exitPt = bestQ;
          }
        }
      } else if (false && nx && ownConnExit(st, nx)) {
        /* B108: HIS "<run> > <next run>" LINE SAYS WHERE YOU LEAVE.
           With no cut stored, the exit came from where the two runs cross,
           so Lodgepole ran on 60 m north past the start of his Lodgepole >
           Columbine line and forked. Where he drew a line for exactly this
           step, you leave the run where his line leaves it. */
        exitPt = ownConnExit(st, nx);
      } else if (nx) {
        var cl = crossings(st.geo, nx.geo);
        /* B102: YOU NEVER LEAVE A RUN UPHILL OF WHERE YOU JOINED IT.
           Ledges (top) and Lodgepole both start up on Eagle's Nest Ridge, so
           the only place the two lines touch is up there. Coming onto Ledges
           (top) off Practice Parkway, half way down, the map aimed at that
           touch and drew Ledges (top) 230 m back UP the hill. He put red
           straight through it. Where the height of the piece is known, a
           crossing behind you uphill is not a way off the run; with none in
           front of you, you ski the run on down to its bottom end. */
        var downDir = function (pc) {
          var z = st.z && st.z[pc];
          if (!z || z[0] == null || z[1] == null) return 0;
          return z[0] > z[1] + 10 ? 1 : (z[1] > z[0] + 10 ? -1 : 0);
        };
        var behind = function (cc) {
          if (!entryPt) return false;
          var dd = downDir(cc.piece);
          if (!dd) return false;
          var e = nearOn(st.geo[cc.piece], entryPt);
          if (Math.sqrt(e.dist) > 30) return false;
          var ci = cc.at != null ? cc.at : cc.idx;
          return dd > 0 ? ci < e.i - 1 : ci > e.i + 1;
        };
        var clDown = cl.filter(function (cc) { return !behind(cc); });
        var allBehind = cl.length && !clDown.length;
        var c = pickCrossing(st.geo, clDown, entryPt), via = null;
        if (c) exitPt = c.pt;
        else if (connExit(st, nx, entryPt)) {
          exitPt = connExit(st, nx, entryPt);
        }
        else if ((via = runVia(st, nx, entryPt, downDir))) {
          /* B107: WHERE THE TWO RUNS DO NOT MEET BELOW YOU, THE RUN THAT
             JOINS THEM DOES. Ledges (top) and Lodgepole only touch up on
             Eagle's Nest Ridge. Off Practice Parkway the way across is
             Practice Parkway's own loop, east from where it leaves Ledges
             (top) to where it meets Lodgepole: his green on step 12. So leave
             the run where the shortest real line to the next one leaves it,
             and start the next run where that line arrives. The B99c answer
             (Ledges drawn back up the hill) and the B100 one (Ledges run on
             north to Columbine, then back across) were both red. */
          exitPt = via.exit;
          st._arrive = via.arrive;
          st._viaPath = via.path;
        }
        else if (allBehind) {
          var pe = cl[0].piece, lpe = st.geo[pe];
          exitPt = downDir(pe) > 0 ? lpe[lpe.length - 1] : lpe[0];
        }
        else if (false) {
          /* B103: TWO RUNS THAT NEVER TOUCH, JOINED BY A LINE HE DREW.
             Ramshorn and Upper Lion's Way do not meet. His Cady's Cafe Cut
             Over joins them, and it is the line every run from that side
             uses to reach Upper Lion's Way. The map ran Ramshorn on past the
             cut over to its own end at the foot of Mountaintop, then turned
             back across to Upper Lion's Way: the L he put red over. You
             leave the run where it meets the connector, and the connector
             carries you the rest of the way. */
          exitPt = connExit(st, nx, entryPt);
        }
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
          /* BUT ONLY IF YOU CAN ACTUALLY GET THERE FROM THIS RUN.
             Post Road ends 131m from Bear Tree's start but passes within
             74m of Bear Tree further up. Handing Bear Tree's own START back
             as the leaving point made it the entry too, so Bear Tree began
             at its bottom end and the line dropped and came back: his second
             V. When the next run's end is not actually ON this run, leave at
             the point where the two come closest instead, which is the
             straight line across that he drew. */
          if (bst && Math.sqrt(bd3) > 25) {
            var ca = null, cd = Infinity;
            st.geo.forEach(function (h) {
              h.forEach(function (q) {
                nx.geo.forEach(function (l) {
                  var n = nearOn(l, q);
                  if (n.dist < cd) { cd = n.dist; ca = q; }
                });
              });
            });
            if (ca) bst = ca;
          }
          exitPt = bst;
        }
      }

      /* B102b: AND THE SAME FOR EVERY OTHER WAY THE EXIT GETS CHOSEN.
         Ledges (top) and Lodgepole never quite touch, so the exit came from
         the "nearest point" rule instead of a crossing, and the nearest point
         is up at the top. Whatever chose it, an exit uphill of where you
         joined a run is not where you leave it: ski on to its bottom end. A
         cut he set is left exactly where he set it. */
      if (exitPt && entryPt && nx && nx.kind === 'run' && st.z && !(CUTS && CUTS[ckey])) {
        var pj = -1, pjd = 30;
        st.geo.forEach(function (l, pc) {
          var dd = Math.sqrt(nearOn(l, entryPt).dist);
          if (dd <= pjd) { pjd = dd; pj = pc; }
        });
        var zj = pj >= 0 ? st.z[pj] : null;
        if (zj && zj[0] != null && zj[1] != null && Math.abs(zj[0] - zj[1]) > 10) {
          var lj = st.geo[pj], ej = nearOn(lj, entryPt), xj = nearOn(lj, exitPt);
          if (Math.sqrt(xj.dist) <= 30) {
            var dn = zj[0] > zj[1];
            var back = dn ? (xj.i < ej.i - 1) : (xj.i > ej.i + 1);
            if (back) exitPt = dn ? lj[lj.length - 1] : lj[0];
          }
        }
      }

      /* ONE PIECE THAT REACHES BOTH ENDS BEATS TWO THAT HAVE TO BE CHAINED.
         Off the top of Avanti, Eagle's Nest Ridge has a piece starting right
         at the unload that only gets within 93m of where he peels off, and a
         longer one passing 53m from the unload and 1m from the exit. Picking
         the entry piece on "nearest the unload" alone took the first, then
         chained to the second, so the line ran 164m down the hill and came
         straight back: the thin V he drew a red line through. Judged on how
         well ONE piece serves both ends, the second wins and it is a single
         clean line. Only used when one piece really does serve both; where
         none does, the old nearest-end choice stands and chaining is still
         available. */
      var ePos = null, eP = null, xPos = null, xP = null;
      if (entryPt && exitPt) {
        var both = Infinity;
        st.geo.forEach(function (l, p) {
          var ne = nearOn(l, entryPt), nx2 = nearOn(l, exitPt);
          /* nearOn returns the SQUARED distance, so these need rooting
             before they can be compared with a distance in metres. Three
             earlier attempts at this fix silently did nothing for want of
             that. */
          var sc = Math.sqrt(ne.dist) + Math.sqrt(nx2.dist);
          if (sc < both) { both = sc; ePos = ne; eP = p; xPos = nx2; xP = p; }
        });
        if (both > 200) { ePos = null; eP = null; xPos = null; xP = null; }
      }
      /* B58: A PIECE THAT ACTUALLY REACHES WHERE YOU JOIN WINS.
         The score above adds the entry distance to the exit distance, so one
         long piece that passes near both ends beats a short piece that starts
         exactly where you are standing: coming off Lodgepole Gulch it took
         the long strand of Gitalong Road 42 m away and left a hole, instead
         of the line he drew that starts on the junction. If some piece meets
         the entry within 8 m and the chosen one is more than 20 m off, that
         piece is where you get on, and the two get chained. */
      if (entryPt && eP !== null && st.geo.length > 1) {
        var cur = Math.sqrt(nearOn(st.geo[eP], entryPt).dist);
        if (cur > 20) {
          /* B63: but not if it costs the other end. This rule was added to
             stop a long strand beating the short line he drew at Lodgepole.
             Off the top of Avanti it then did the opposite: it jumped onto
             the piece of Eagle's Nest Ridge that touches the unload exactly
             and runs SOUTH, away from Pickeroon, and the drawing covered the
             difference with a 386 m arm back up the hill. That is the arm he
             circled. A piece only takes over when it serves BOTH ends better
             than the one already chosen. */
          var curExit = exitPt ? Math.sqrt(nearOn(st.geo[eP], exitPt).dist) : 0;
          var curScore = cur + curExit;
          var bp = null, bd3 = Infinity;
          st.geo.forEach(function (l, p) {
            if (p === eP) return;
            if (typeof climbs === 'function' && climbs(p)) return;
            var dd = Math.sqrt(nearOn(l, entryPt).dist);
            if (dd > 8) return;
            var mine = st.lk && st.lk[p];
            var ex = exitPt ? Math.sqrt(nearOn(l, exitPt).dist) : 0;
            /* a line he drew himself is a deliberate answer for this join,
               so it wins on reaching the join alone; anything else has to
               serve both ends better than what is already chosen. */
            if (!mine && dd + ex >= curScore) return;
            if (dd < bd3) { bd3 = dd; bp = p; }
          });
          if (bp !== null) { eP = bp; ePos = nearOn(st.geo[bp], entryPt); }
        }
      }

      if (entryPt && eP === null) {
        var bd = Infinity;
        st.geo.forEach(function (l, p) {
          var n = nearOn(l, entryPt);
          if (n.dist < bd) { bd = n.dist; ePos = n; eP = p; }
        });
      }
      if (exitPt && xP === null) {
        var bd2 = Infinity;
        st.geo.forEach(function (l, p) {
          var n = nearOn(l, exitPt);
          if (n.dist < bd2) { bd2 = n.dist; xPos = n; xP = p; }
        });
      }

      /* B56: THE LAST RUN OF THE DAY HAS NOTHING AFTER IT TO AIM AT.
         With no exit point, a run stored as several pieces that all meet at
         the spot you join picks whichever happens to sit first in the file.
         Vail Village Catwalk (bottom) is two pieces leaving the same point:
         one runs east and finishes 71m from Gondola One, which is the
         village, the other runs west. The day drew the west one and ended
         949m from where he was trying to get to, and he put a red X through
         it: "that piece is coming from Lionshead to Vail Village. That
         piece shouldn't be highlighted if you're going to Vail Village."
         You finish a run at a lift, so among the pieces that start where you
         join, take the one whose far end lands nearest a lift base. */
      /* B57: YOU CANNOT SKI UPHILL. His rule, in his words: "that upper
         piece that keeps getting lit up is coming from Lionshead to Vail
         Village, and you can't access it once you get below it." Where the
         terrain height of both ends is known, a piece whose far end is
         ABOVE the end you join is a climb, so it is never drawn. The last
         stretch of Vail Village Catwalk back to Gondola One is the case he
         named: you arrive at 2548 m, the right piece drops to 2510 m, the
         wrong one rises to 2591 m. This is a rule, not a preference. */
      function climbs(p) {
        if (!st.z || !st.z[p] || !entryPt) return false;
        var l = st.geo[p], z = st.z[p];
        var dS = d2(entryPt, l[0]), dE = d2(entryPt, l[l.length - 1]);
        var zNear = dS <= dE ? z[0] : z[1], zFar = dS <= dE ? z[1] : z[0];
        return zFar > zNear + 10;
      }
      if (entryPt && st.geo.length > 1) {
        var legal = [];
        st.geo.forEach(function (l, p) { if (!climbs(p)) legal.push(p); });
        if (legal.length && legal.length < st.geo.length) {
          if (eP !== null && legal.indexOf(eP) < 0) {
            var bz = Infinity, pz = null;
            legal.forEach(function (p) {
              var dd = nearOn(st.geo[p], entryPt).dist;
              if (dd < bz) { bz = dd; pz = p; }
            });
            if (pz !== null) { eP = pz; ePos = nearOn(st.geo[pz], entryPt); }
          }
          if (xP !== null && legal.indexOf(xP) < 0 && exitPt) {
            var bz2 = Infinity, pz2 = null;
            legal.forEach(function (p) {
              var dd = nearOn(st.geo[p], exitPt).dist;
              if (dd < bz2) { bz2 = dd; pz2 = p; }
            });
            if (pz2 !== null) { xP = pz2; xPos = nearOn(st.geo[pz2], exitPt); }
          }
        }
      }

      if (!exitPt && entryPt && eP !== null && st.geo.length > 1 && LIFTEND) {
        var tie = [];
        st.geo.forEach(function (l, p) {
          if (Math.sqrt(nearOn(l, entryPt).dist) <= 30 && !climbs(p)) tie.push(p);
        });
        if (tie.length > 1) {
          var pickP = null, pickB = Infinity;
          tie.forEach(function (p) {
            var l = st.geo[p], n0 = nearOn(l, entryPt), fe = farEnd(l, n0);
            var fp = fe && fe.pt ? fe.pt : l[l.length - 1];
            var near2 = Infinity;
            Object.keys(LIFTEND).forEach(function (k) {
              var bse = LIFTEND[k] && LIFTEND[k].base;
              if (!bse) return;
              var dd = Math.sqrt(d2(fp, bse));
              if (dd < near2) near2 = dd;
            });
            if (near2 < pickB) { pickB = near2; pickP = p; }
          });
          if (pickP !== null) { eP = pickP; ePos = nearOn(st.geo[pickP], entryPt); }
        }
      }

      /* B75: A RUN DRAWN AS A SLIVER OF ITSELF IS BEING JOINED IN THE WRONG
         PLACE. Where a run carries an exit cut but no entry cut, the start
         was simply wherever the last step left off, and that often sits a
         few metres above the exit - so a 706 m Dealer's Choice drew 17 m, a
         678 m Columbine drew 12 m, and the route detoured around a Gopher
         Hill that drew 37 m of 304 m. His words, over and over: "the bottom
         of the runs are not getting lit up."
         When the slice would be a scrap of the piece it is cut from, you did
         not join it there: you skied it. So come in at the far end. A real
         mid-run join is untouched, because that still leaves a proper slice. */
      /* B91: a cut normally wins, but 12 m drawn out of a 677 m run is not
         a decision anyone made. Where the slice a cut produces is under 5%
         of the run and under 40 m, the cut is wrong and the run is entered
         at its far end instead. */
      var absurd = false;
      if (eP !== null && xP !== null && eP === xP && CUTS && CUTS[entryKey]) {
        var w9 = st.geo[eP], wl9 = 0, q9;
        for (q9 = 0; q9 < w9.length - 1; q9++) wl9 += Math.sqrt(d2(w9[q9], w9[q9 + 1]));
        var t9 = sliceLine(w9, ePos, xPos), tl9 = 0;
        if (t9) for (q9 = 0; q9 < t9.length - 1; q9++) tl9 += Math.sqrt(d2(t9[q9], t9[q9 + 1]));
        if (wl9 > 250 && tl9 < wl9 * 0.05 && tl9 < 40) absurd = true;
      }
      if (eP !== null && xP !== null && eP === xP && (absurd || !(CUTS && CUTS[entryKey]))) {
        var whole = st.geo[eP], wholeLen = 0, q;
        for (q = 0; q < whole.length - 1; q++) wholeLen += Math.sqrt(d2(whole[q], whole[q + 1]));
        var trial = sliceLine(whole, ePos, xPos), trialLen = 0;
        if (trial) for (q = 0; q < trial.length - 1; q++) trialLen += Math.sqrt(d2(trial[q], trial[q + 1]));
        /* TUNED NARROW, on his word. Gopher Hill drew 26 m of its 304 and he
           said that step was already right, so a short link really can be a
           short link. What is never right is a few metres of a run that is
           hundreds long: Dealer's Choice 4 m of 706, Columbine 12 m of 678,
           Ruder's Run 15 m of 1300. Under a thirteenth of the line, and under
           60 m, is the line of sight between the two. */
        if (wholeLen > 200 && trialLen < wholeLen * 0.075 && trialLen < 60 && !st._arrive && !(steps[i - 1] && steps[i - 1]._arrive)) {
          /* B106: BUT NOT FROM THE TOP WHEN YOU JOINED IT AT THE BOTTOM.
             Coming in at the far end means you skied the run from there.
             Off Practice Parkway you join Ledges (top) near its BOTTOM, on
             the cut he set, so entering at the far end drew it 230 m back up
             to Eagle's Nest Ridge: the red at step 12. Where the heights say
             the far end is the top and you joined on the line itself, the
             sliver means the exit was wrong, not the entry: ski on down to
             the bottom end, which is where his green went. */
          var zE = st.z && st.z[eP], fe = farEnd(whole, xPos);
          var onLine = entryPt && Math.sqrt(nearOn(whole, entryPt).dist) <= 30;
          if (zE && zE[0] != null && zE[1] != null && Math.abs(zE[0] - zE[1]) > 10 && onLine) {
            var hiStart = zE[0] > zE[1];
            var feIsTop = hiStart ? (fe.i === 0 && fe.t === 0) : (fe.i === whole.length - 2);
            if (feIsTop) {
              xPos = hiStart ? {i: whole.length - 2, t: 1, pt: whole[whole.length - 1]} : {i: 0, t: 0, pt: whole[0]};
              exitPt = xPos.pt;
            } else ePos = fe;
          } else ePos = fe;
        }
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
            var cu = sliceLine(ln, ePos, nearOn(ln, joinPt(ln, st.geo[ch[1]])));
            if (cu) st.lines.push(cu);
          } else if (k === ch.length - 1) {
            var cu2 = sliceLine(ln, nearOn(ln, joinPt(ln, st.geo[ch[k - 1]])), xPos);
            if (cu2) st.lines.push(cu2);
          } else {
            /* a middle piece is cut at both meeting points too, so a branch
               off its middle does not drag the whole piece along */
            var cu3 = sliceLine(ln, nearOn(ln, joinPt(ln, st.geo[ch[k - 1]])),
                                    nearOn(ln, joinPt(ln, st.geo[ch[k + 1]])));
            st.lines.push(cu3 || ln);
          }
        });
      } else if (xP !== null) {
        st.lines.push(sliceLine(st.geo[xP], farEnd(st.geo[xP], xPos), xPos) || st.geo[xP]);
      } else if (eP !== null) {
        st.lines.push(sliceLine(st.geo[eP], ePos, farEnd(st.geo[eP], ePos)) || st.geo[eP]);
      } else st.lines.push(st.geo[0]);

      /* B59: ONE RUN, ONE LINE. When a run is drawn from several of its
         stored pieces, they were left as separate strokes, so the seam
         between them showed as a corner and, where a short stub doubled
         back, as a spike. He circled it: "I told you to get rid of this
         zigzag." Pieces that meet end to end are joined into a single line,
         anything that turns back on itself at the seam is dropped, and the
         result goes through the same kink remover as everything else. */
      (function () {
        var ls = st.lines.filter(function (l) { return l && l.length > 1; });
        if (ls.length < 2) return;
        function bearOf(a, b) {
          return Math.atan2((b[0] - a[0]) * 85600, (b[1] - a[1]) * 111000);
        }
        var out = [ls[0]], used = {0: 1}, moved = true;
        while (moved) {
          moved = false;
          var tail = out[out.length - 1], te = tail[tail.length - 1];
          for (var q = 0; q < ls.length; q++) {
            if (used[q]) continue;
            var cand = ls[q], s0 = cand[0], s1 = cand[cand.length - 1];
            var d0 = Math.sqrt(d2(te, s0)), d1 = Math.sqrt(d2(te, s1));
            var g = Math.min(d0, d1);
            if (g > 4) continue;
            var piece = d0 <= d1 ? cand.slice() : cand.slice().reverse();
            /* a stub that turns straight back on itself is not part of the run */
            var t1 = bearOf(tail[Math.max(0, tail.length - 5)], te);
            var t2 = bearOf(piece[0], piece[Math.min(4, piece.length - 1)]);
            var turn = Math.abs(((t2 - t1) * 180 / Math.PI + 540) % 360 - 180);
            used[q] = 1; moved = true;
            if (turn > 140) break;
            out[out.length - 1] = tail.concat(piece.slice(1));
            break;
          }
        }
        for (var q2 = 0; q2 < ls.length; q2++) if (!used[q2]) out.push(ls[q2]);
        function ease(line) {
          if (line.length < 5) return line;
          var pts = line.map(function (p) { return [p[0], p[1]]; }), r, i;
          for (r = 0; r < 8; r++) {
            var nxt = pts.map(function (p) { return [p[0], p[1]]; });
            for (i = 1; i < pts.length - 1; i++) {
              var a0 = pts[i - 1], b0 = pts[i], c0 = pts[i + 1];
              var ax = (b0[0] - a0[0]) * 85600, ay = (b0[1] - a0[1]) * 111000;
              var bx = (c0[0] - b0[0]) * 85600, by = (c0[1] - b0[1]) * 111000;
              var na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
              if (!na || !nb) continue;
              if ((ax * bx + ay * by) / (na * nb) > 0.985) continue;
              nxt[i] = [b0[0] + ((a0[0] + c0[0]) / 2 - b0[0]) * 0.34,
                        b0[1] + ((a0[1] + c0[1]) / 2 - b0[1]) * 0.34];
            }
            pts = nxt;
          }
          return pts;
        }
        st.lines = out.map(function (l) { return l.length > 4 ? ease(l) : l; });
      })();

      st.lines = st.lines.filter(function (l) { return l && l.length > 1; });
      if (!st.lines.length) st.lines = [st.geo[eP !== null ? eP : 0]];
      carry = st._arrive || exitPt || carry;
    });

    /* THE PIECES HE NAMED HIMSELF: "Bottom of #11", "Top of #6".
       These are the real ramps and approaches, pulled back out of the OSM
       data he had thrown away and named in his own tagger. They belong to
       the lift, so the run before a lift runs out along its Bottom piece and
       the run after a lift starts from its Top piece. Nothing here is drawn
       by me: it is his geometry with his name on it. */
    var tipBy = {};
    LINES.features.forEach(function (f) {
      var p = f.properties || {}, g = f.geometry;
      /* B49: A TIP CAN NAME WHERE IT GOES. Off one lift top he skis more than
         one run, and he drew a line for each: off 15 there is one to Game
         Trail and another to Cub's Way and Simba, and the same off 19 and off
         26. Six lines, not three, and not two versions of three. So a piece
         may be named "Top of #15 > Game Trail", and the run names after the
         ">" say which steps it belongs to, separated by "|". A piece with no
         ">" still works the old way and serves any run off that lift. */
      var m = /^(Bottom|Top) of (#\d+)\s*(?:>\s*(.*\S))?$/.exec(p.n || '');
      if (!m || !g || g.type !== 'LineString' || g.coordinates.length < 2) return;
      var pod = null;
      LINES.features.forEach(function (q) {
        var qp = q.properties || {};
        if (qp.k === 'lift' && qp.num === m[2]) pod = qp.pod;
      });
      if (!pod) return;
      tipBy[pod] = tipBy[pod] || {Bottom: [], Top: []};
      tipBy[pod][m[1]].push({line: g.coordinates, to: m[3] ? m[3].split('|') : null});
    });

    function nearestEnd(lines, pt) {
      var best = null, bd = Infinity;
      lines.forEach(function (l) {
        [l[0], l[l.length - 1]].forEach(function (q) {
          var d = Math.sqrt(d2(q, pt)); if (d < bd) { bd = d; best = q; }
        });
      });
      return {pt: best, d: bd};
    }

    /* bridged[i] = the join after step i is already carried by a named piece */
    var bridged = {};
    steps.forEach(function (st, i) {
      var prev = steps[i - 1], nx = steps[i + 1];
      if (st.kind === 'lift' || !st.lines || !st.lines.length) return;
      /* B44: A NAMED TIP IS ONLY USED IF IT ACTUALLY MEETS THIS RUN.
         Every "Top of #N" piece was being hung on whatever run happened to
         follow that lift, whether or not the piece ended anywhere near
         where the run starts. That is where all three of the wrong shapes
         came from: the jagged tangle at the Eagle's Nest junction, the
         stub off the top of 26 that ran out into nothing, and the top of
         15 going up to the junction and straight back down for Game Trail.
         A tip that does not reach this run is left out, and the join is
         drawn normally instead. */
      /* B45: a bottom piece can leave the run part way down, not only at
         its very end. Golden Peak Terrain Park and Flap Jack both do that,
         so comparing the tip against the run's two END points alone threw
         them away and the straight line came back. Measure against the
         whole run instead. */
      function tipNear(l, own) {
        if (!own || own.length < 2) return 0;
        var near = Infinity;
        [l[0], l[l.length - 1]].forEach(function (q) {
          var n = nearOn(own, q);
          var dd = Math.sqrt(n.dist);
          if (dd < near) near = dd;
        });
        return near;
      }
      function tipFits(l, own) { return tipNear(l, own) <= 130; }
      /* B48: ONE PIECE PER LIFT PER STEP, THE ONE THAT GOES WHERE THIS STEP
         GOES. He drew a separate line off each lift top for each run he
         skis off it: off the top of 15 there is one to Game Trail and
         another to Cub's Way, and the same off 19 and off 26. They are not
         two versions of one line, they are different lines for different
         runs. Every piece that merely FIT was being drawn, so a step down
         Game Trail also got the Cub's Way line hung on it, and the three
         lift tops at the Eagle's Nest junction came out as a knot of six
         lines. Keep the single piece that comes closest to the run this
         step actually skis, and leave the others for the steps they
         belong to. */
      /* the lift whose TOP one end of this piece sits at, other than the
         chair it leads to (his walks off one chair to the next) */
      function walkOffTop(line, toPod) {
        var hit = null;
        LINES.features.forEach(function (f) {
          var pr = f.properties || {}, g = f.geometry;
          if (hit || pr.k !== 'lift' || !pr.pod || pr.pod === toPod || !g || !g.coordinates || g.coordinates.length < 2) return;
          var top = g.coordinates[g.coordinates.length - 1];
          if (Math.sqrt(d2(line[0], top)) <= 45 || Math.sqrt(d2(line[line.length - 1], top)) <= 45) hit = pr.pod;
        });
        return hit;
      }
      function bestTip(list, own, runName) {
        var named = [], loose = [];
        list.forEach(function (t) {
          if (!t.to) { loose.push(t); return; }
          if (t.to.indexOf(runName) >= 0) named.push(t);
        });
        /* a piece that names this run wins outright; one that names other
           runs is not for this step and is never drawn on it. */
        var use = named.length ? named : loose;
        var best = null, bd = Infinity;
        use.forEach(function (t) {
          var d = tipNear(t.line, own);
          if (d <= 130 && d < bd) { bd = d; best = t.line; }
        });
        if (!best) return [];
        /* B50: DO NOT TRIM A PIECE HE DREW FOR THIS EXACT RUN. Trimming is
           for a piece that was hung on a run it was not drawn for and so
           doubles it. A piece whose name says this run is already the line
           he drew to ski it, and the stretch of it that lies along the run
           is part of what he drew. Cutting that off left his top of 15 to
           Cub's Way as a stump. His own words: do not smooth, trim, snap,
           re-trace or move. */
        if (named.length) return [best];
        best = trimTip(best, own);
        return best ? [best] : [];
      }
      /* AND STOP IT WHERE IT MEETS THE RUN. Off the top of 26 his piece runs
         down Eagle's Nest Ridge, and Eagle's Nest Ridge is also the run of
         that step, so the stretch they share was drawn twice: two lines side
         by side closing back together, the lens shape in the middle of the
         junction. The tip's job is to get from the chair to the run. Once it
         is on the run, the run takes over. So the parts of it that already
         lie on the run are cut off both ends, and a piece that lies on the
         run end to end is dropped: it adds nothing. */
      function trimTip(l, own) {
        if (!own || own.length < 2 || l.length < 2) return l;
        var ON = 12, i, first = -1, last = -1;
        for (i = 0; i < l.length; i++) {
          if (Math.sqrt(nearOn(own, l[i]).dist) > ON) {
            if (first < 0) first = i;
            last = i;
          }
        }
        if (first < 0) return null;
        var a = Math.max(0, first - 1), b = Math.min(l.length - 1, last + 1);
        return b - a >= 1 ? l.slice(a, b + 1) : null;
      }
      /* B51: ONE SMOOTH LINE WHERE HIS PIECE MEETS THE RUN.
         His piece and the run were drawn as two separate lines, so wherever
         they met you got the run carrying on past the meeting point as a
         little tail, and a gap between the two. He has circled that three
         times. Now the run is cut back to the point his line reaches, and
         his line's end is put at the front of it, so the two read as one
         line with nothing hanging off and nothing missing. */
      function stitch(own, tip, tipFirst) {
        if (!own || own.length < 2 || !tip || tip.length < 2) return own;
        var e0 = nearOn(own, tip[0]), e1 = nearOn(own, tip[tip.length - 1]);
        var join = e0.dist <= e1.dist ? tip[0] : tip[tip.length - 1];
        var n = e0.dist <= e1.dist ? e0 : e1;
        if (Math.sqrt(n.dist) > 90) return own;
        var cut, kept;
        if (tipFirst) {
          cut = own.slice(n.i + 1);
          cut.unshift(n.pt);
          kept = cut;
        } else {
          kept = own.slice(0, n.i + 1);
          kept.push(n.pt);
        }
        var L = 0, z;
        for (z = 1; z < kept.length; z++) L += Math.sqrt(d2(kept[z - 1], kept[z]));
        var L0 = 0;
        for (z = 1; z < own.length; z++) L0 += Math.sqrt(d2(own[z - 1], own[z]));
        /* never eat the run: if clipping would take more than a third of it,
           leave the run alone and just close the gap. */
        if (L < L0 * 0.66) kept = own.slice();
        /* B53: FILL THE GAP WITH A REAL LINE, NEVER A STRAIGHT RULE.
           His top of 15 to Game Trail ends at the junction, and Game Trail
           itself starts 124m further down, so welding the two end to end
           ruled a straight line across that and left a kink where it set
           off. There is a surveyed line over those 124m, the tail of
           Eagle's Nest Ridge, so the stretch of it between the two is
           dropped in and the whole thing reads as one line. */
        var end = tipFirst ? kept[0] : kept[kept.length - 1];
        var gapM = Math.sqrt(d2(end, join));
        if (gapM > 15) {
          var fill = null, fbest = Infinity;
          LINES.features.forEach(function (f) {
            var pr2 = f.properties || {}, g2 = f.geometry;
            if (!g2 || g2.type !== 'LineString' || g2.coordinates.length < 2) return;
            if (pr2.k === 'lift' || pr2.nr) return;
            if ((pr2.n || '').indexOf('Top of #') === 0) return;
            var l2 = g2.coordinates;
            var na = nearOn(l2, join), nb = nearOn(l2, end);
            var da = Math.sqrt(na.dist), db = Math.sqrt(nb.dist);
            if (da > 25 || db > 25) return;
            var cut2 = sliceLine(l2, na, nb);
            if (!cut2 || cut2.length < 2) return;
            var cl = 0, y;
            for (y = 1; y < cut2.length; y++) cl += Math.sqrt(d2(cut2[y - 1], cut2[y]));
            if (cl > gapM * 1.6 + 25) return;
            if (da + db < fbest) { fbest = da + db; fill = cut2; }
          });
          if (fill) {
            if (Math.sqrt(d2(fill[0], join)) > Math.sqrt(d2(fill[fill.length - 1], join))) fill.reverse();
            if (tipFirst) kept = fill.concat(kept);
            else kept = kept.concat(fill);
          }
        }
        if (tipFirst) {
          if (Math.sqrt(d2(kept[0], join)) > 1) kept.unshift(join);
        } else {
          if (Math.sqrt(d2(kept[kept.length - 1], join)) > 1) kept.push(join);
        }
        return kept;
      }
      /* B52: AND ROUND THE SEAM. Joining his piece to the run end to end
         still left a visible notch where the two changed direction, which is
         the kink he circled on 1, 2 and 5. So the two are merged into ONE
         line rather than drawn as two strokes, and the handful of points
         around the seam get a couple of Chaikin passes, which is the same
         rounding every other corner on his lines has had. */
      /* B54: TAKE THE KINKS OUT, LEAVE THE LINE WHERE IT IS.
         Rounding a window around the join kept either doing nothing or
         putting a new wobble in. This does the one thing he asked for: it
         looks at every point on the finished line, and only where the line
         turns more than ten degrees does it ease that point a third of the
         way towards the middle of its two neighbours. Eight passes. A point
         on a straight or gently curving stretch is never touched, the line
         stays where he drew it, and a zigzag cannot survive it. */
      function unkink(line) {
        if (line.length < 5) return line;
        var pts = line.map(function (p) { return [p[0], p[1]]; }), r, i;
        for (r = 0; r < 8; r++) {
          var next = pts.map(function (p) { return [p[0], p[1]]; });
          for (i = 1; i < pts.length - 1; i++) {
            var a0 = pts[i - 1], b0 = pts[i], c0 = pts[i + 1];
            var ax = (b0[0] - a0[0]) * 85600, ay = (b0[1] - a0[1]) * 111000;
            var bx = (c0[0] - b0[0]) * 85600, by = (c0[1] - b0[1]) * 111000;
            var na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
            if (!na || !nb) continue;
            var cs = (ax * bx + ay * by) / (na * nb);
            if (cs > 0.985) continue;                 /* already under ~10 deg */
            next[i] = [b0[0] + ((a0[0] + c0[0]) / 2 - b0[0]) * 0.34,
                       b0[1] + ((a0[1] + c0[1]) / 2 - b0[1]) * 0.34];
          }
          pts = next;
        }
        return pts;
      }
      function weld(own, tip, tipFirst) {
        var t = tip.slice();
        var endNear = Math.sqrt(nearOn(own, t[0]).dist) <= Math.sqrt(nearOn(own, t[t.length - 1]).dist);
        /* the end of his piece that meets the run has to be the one that
           touches it in the merged line */
        if (tipFirst ? endNear : !endNear) t.reverse();
        var out = tipFirst ? t.concat(own) : own.concat(t);
        var seam = tipFirst ? t.length - 1 : own.length - 1;
        var clean = [out[0]], z;
        for (z = 1; z < out.length; z++) {
          if (d2(out[z], clean[clean.length - 1]) > 1) clean.push(out[z]);
          else if (z <= seam) seam--;
        }
        /* and take out any backtrack the join made: where his line's end and
           the point it meets on the run sit a few metres apart sideways, the
           merged line jinks left then right again. That little Z is the step
           he circled. Drop the points that double back before rounding. */
        var pass, z2;
        for (pass = 0; pass < 4; pass++) {
          var cut = false;
          for (z2 = Math.max(1, seam - 6); z2 < Math.min(clean.length - 1, seam + 7); z2++) {
            var ax = clean[z2][0] - clean[z2 - 1][0], ay = clean[z2][1] - clean[z2 - 1][1];
            var bx = clean[z2 + 1][0] - clean[z2][0], by = clean[z2 + 1][1] - clean[z2][1];
            var na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
            if (!na || !nb) continue;
            if ((ax * bx + ay * by) / (na * nb) < -0.17) {   /* turns more than 100 deg */
              clean.splice(z2, 1);
              if (z2 <= seam) seam--;
              cut = true;
              break;
            }
          }
          if (!cut) break;
        }
        return unkink(clean);
      }
      /* running out to the chair */
      if (nx && nx.kind === 'lift' && tipBy[nx.key] && tipBy[nx.key].Bottom.length) {
        /* B122: A WALK OFF ANOTHER CHAIR IS ONLY FOR COMING OFF THAT CHAIR.
           His Bottom of #3 starts at the Gondola One unload: it is the walk
           from Gondola One across to Wildwood, and it is the only one of his
           Bottom-of pieces that sets off from another lift's top. Coming in
           on Mid-Vail Express it was still welded on, so the step jumped
           north onto that walk and bent round: the red he drew on step 7.
           Such a piece is now used only when the step before was that lift;
           off a run, the run carries on along Overeasy, his green. Every
           other Bottom-of piece is untouched. */
        var prevPid = prev && prev.kind === 'lift' ? prev.key : null;
        var ownL = st.lines[0], endPt = ownL && ownL.length ? ownL[ownL.length - 1] : null;
        var bottoms = tipBy[nx.key].Bottom.filter(function (t) {
          var from = walkOffTop(t.line, nx.key);
          /* a run that comes down onto his walk and ends on it (Swingsville
             into Wildwood) still takes its last stretch in */
          return !from || from === prevPid || (endPt && latePart(t.line, from, endPt));
        });
        var fitB = bottoms.length ? bestTip(bottoms, st.lines[0], st.key) : [];
        if (fitB.length) {
          st.lines[0] = weld(stitch(st.lines[0], fitB[0], false), fitB[0], false);
          bridged[i] = 1;
        }
      }
      /* starting off the top of the chair */
      if (prev && prev.kind === 'lift' && tipBy[prev.key] && tipBy[prev.key].Top.length) {
        var own = st.lines[0];
        var fitT = bestTip(tipBy[prev.key].Top, own, st.key);
        if (fitT.length) {
          st.lines[0] = weld(stitch(st.lines[0], fitT[0], true), fitT[0], true);
          own = st.lines[0];
          bridged[i - 1] = 1;
          /* CLOSE THE LAST FEW METRES ONTO THE RUN ITSELF.
             His named Top of #2 pieces sit 18m from where Eagle's Nest Ridge
             starts, and nothing was drawn across that, because joins only ever
             ran between one step and the next, never inside a step. That 18m
             is the mini piece he says is missing. */
          if (own && own.length > 1) {
            var ga = null, gb = null, gd2 = Infinity;
            fitT.forEach(function (l) {
              [l[0], l[l.length - 1]].forEach(function (q) {
                [own[0], own[own.length - 1]].forEach(function (r) {
                  var dd = d2(q, r);
                  if (dd < gd2) { gd2 = dd; ga = q; gb = r; }
                });
              });
            });
            var gm = Math.sqrt(gd2);
            if (ga && gm > 6 && gm < 60) st.lines.push([ga, gb]);
          }
        }
      }
    });

    /* GETTING OFF ONE LIFT AND STRAIGHT ONTO THE NEXT.
       Both times Day 1 rides Gondola One it steps straight onto another
       chair, with no run in between, so his "Top of #1" never got drawn: the
       code only hung these pieces off runs. The walk across the top is still
       part of the day, so it is drawn here, solid and in the lap's colour,
       never as a lift dash. */
    var tipExtra = [];
    steps.forEach(function (st, i) {
      var nx = steps[i + 1];
      if (st.kind !== 'lift' || !nx || nx.kind !== 'lift') return;
      var t1 = tipBy[st.key], t2 = tipBy[nx.key];
      /* B118: ONLY IF THE NEXT CHAIR IS RIGHT THERE. Off the top of #6
         straight onto a chair that boards somewhere else, the whole Top of #6
         piece was drawn anyway and hung off onto Flap Jack as a tail. With
         nothing joining it to the next chair it shows nothing, so it is only
         drawn when the next chair loads within 200 m of where this one
         unloads. */
      var aL = st.lines && st.lines[0], bL = nx.lines && nx.lines[0];
      var nearNext = !(aL && aL.length && bL && bL.length) ||
        Math.sqrt(d2(aL[aL.length - 1], bL[0])) <= 200;
      if (t1 && t1.Top.length && nearNext) {
        t1.Top.forEach(function (t) { tipExtra.push({line: t.line.slice(), st: st}); });
        bridged[i] = 1;
      }
      /* B105: THE NEXT CHAIR'S BOTTOM PIECE ONLY IF IT STARTS WHERE YOU ARE.
         Every "Bottom of #N" piece was hung on any lift-to-lift change onto N.
         His Bottom of #4 is Ramshorn's way into Mountaintop, so stepping off
         Gondola One onto #4 drew Ramshorn coming up from below: the red at
         step 13. A bottom piece is used here only when one of its ends is at
         the top of the lift you just got off. */
      var off = st.top || null, usedB = false;
      /* where you are standing: the top you got off, or the far end of his
         Top-of piece if he drew one for this lift (off #6 that piece walks
         you most of the way to #11 and his Bottom of #11 picks up from it) */
      var here = off ? [off] : [];
      if (t1 && t1.Top.length) t1.Top.forEach(function (t) { here.push(t.line[0], t.line[t.line.length - 1]); });
      if (t2 && t2.Bottom.length) {
        t2.Bottom.forEach(function (t) {
          var l = t.line;
          var fromHere = !here.length || here.some(function (h) {
            return Math.min(Math.sqrt(d2(l[0], h)), Math.sqrt(d2(l[l.length - 1], h))) <= 40;
          });
          if (!fromHere) return;
          tipExtra.push({line: l.slice(), st: st}); usedB = true;
        });
        if (usedB) bridged[i] = 1;
      }
      /* B105b: OTHERWISE WALK ACROSS ON THE LINES THAT ARE THERE.
         Off Gondola One to Mountaintop he drew the walk on lines already in
         the map: his own Bottom of #3 from the unload, then Overeasy to the
         chair. So find one line, or two that touch, running from the top
         you got off to the base you get on, no longer than the gap needs.
         Where there is none, nothing is borrowed and B92 still holds. */
      if (!usedB && !(t1 && t1.Top.length) && off && nx.base) {
        var gap = Math.sqrt(d2(off, nx.base)), cap = gap * 1.6 + 40;
        var A = [], B = [];
        LINES.features.forEach(function (f) {
          var pr = f.properties || {}, g = f.geometry;
          if (!g || g.type !== 'LineString' || g.coordinates.length < 2 || pr.k === 'lift' || pr.nr) return;
          if (/\s>\s/.test(pr.n || '')) return;
          /* a lift's own Top-of / Bottom-of piece only if it sets off from
             where you are: Bottom of #3 starts at the Gondola One unload and
             is his walk from there; Bottom of #4 is Ramshorn's way in and is
             not, so the last stretch is Overeasy, as he drew it */
          if (/^(Top|Bottom) of #/.test(pr.n || '')) {
            var cg = g.coordinates;
            if (Math.min(Math.sqrt(d2(cg[0], off)), Math.sqrt(d2(cg[cg.length - 1], off))) > 40) return;
          }
          var l = g.coordinates, na = nearOn(l, off), nb = nearOn(l, nx.base);
          if (Math.sqrt(na.dist) <= 30) A.push({l: l, pos: na, lk: !!pr.locked, d: Math.sqrt(na.dist)});
          if (Math.sqrt(nb.dist) <= 30) B.push({l: l, pos: nb, lk: !!pr.locked, d: Math.sqrt(nb.dist)});
        });
        var walk = null, wbest = Infinity;
        A.forEach(function (X) {
          B.forEach(function (Y) {
            var path = null;
            if (X.l === Y.l) path = sliceLine(X.l, X.pos, Y.pos);
            else {
              var md = Infinity, mi = -1, k;
              for (k = 0; k < X.l.length; k++) { var nn = nearOn(Y.l, X.l[k]); if (nn.dist < md) { md = nn.dist; mi = k; } }
              if (mi < 0 || Math.sqrt(md) > 20) return;
              var onY = nearOn(Y.l, X.l[mi]), onX = nearOn(X.l, onY.pt);
              var c1 = sliceLine(X.l, X.pos, onX), c2 = sliceLine(Y.l, onY, Y.pos);
              if (!c1 || !c2) return;
              path = c1.concat(c2.slice(1));
            }
            if (!path || path.length < 2) return;
            var L = 0, z;
            for (z = 1; z < path.length; z++) L += Math.sqrt(d2(path[z - 1], path[z]));
            if (L > cap) return;
            var sc = X.d + Y.d + L * 0.05 - (X.lk ? 5 : 0) - (Y.lk ? 5 : 0);
            if (sc < wbest) { wbest = sc; walk = path; }
          });
        });
        if (walk) {
          if (Math.sqrt(d2(walk[0], off)) > 1) walk.unshift(off);
          if (Math.sqrt(d2(walk[walk.length - 1], nx.base)) > 1) walk.push(nx.base);
          tipExtra.push({line: walk, st: st});
          bridged[i] = 1;
        }
      }
    });

    /* THE SHARED BOTTOM PIECE OF RUN above a lift.
       This is a PIECE OF A RUN, not part of the lift, and he was right to
       pull me up on calling it one. Above Game Creek Express nine runs
       funnel into one point and from there everybody skis the same stretch
       in. That stretch carries Game Trail's name, so only Game Trail ran all
       the way to the chair and Showboat, Wildcard, Ouzo and the rest stopped
       short. His ruling: "every run that converges to that point... they all
       need to use that bottom line." It is filed under the lift it leads to
       only so the map knows when to reach for it. It is real surveyed
       geometry off his own map, not a line I invented. */
    steps.forEach(function (st, i) {
      var nx = steps[i + 1];
      if (st.kind === 'lift' || !nx || nx.kind !== 'lift') return;
      var ro = RUNOUT && RUNOUT[nx.key];
      if (!ro || !ro.line || ro.line.length < 2 || !st.lines || !st.lines.length) return;
      var foot = ro.line[ro.line.length - 1];
      /* JOIN IT WHERE YOU ACTUALLY MEET IT, not at its top end. Sending
         Showboat up to the head of the bottom line first drew a 208m spur
         north and then doubled back down it. His two marked pictures: Game
         Trail keeps the whole thing, everything else picks the bottom line
         up at the point it reaches it and runs west from there. Each of
         these runs ends within about two metres of the line, so there is
         nothing to invent. */
      /* B70: PICK THE SHARED LINE UP WHERE YOU FIRST REACH IT.
         This took whichever endpoint of whichever piece came NEAREST the
         shared line, so when a second piece of the step already touched it
         further down, the carry started there and the stretch above was
         left undrawn. Off Showboat that was the 90 m hole: the run ended,
         nothing, then the line carried on into Game Creek Express. Every
         endpoint that reaches the line is a real way on; the one you
         actually ski is the FIRST, so take the earliest point along it. */
      var near = null, nd = Infinity, at = ro.line.length;
      st.lines.forEach(function (l) {
        [l[0], l[l.length - 1]].forEach(function (p) {
          var bk = -1, bd2 = Infinity, k;
          for (k = 0; k < ro.line.length; k++) {
            var dh = d2(p, ro.line[k]);
            if (dh < bd2) { bd2 = dh; bk = k; }
          }
          if (bk < 0 || Math.sqrt(bd2) > 40) return;
          if (bk < at) { at = bk; nd = Math.sqrt(bd2); near = p; }
        });
      });
      if (near === null) { at = 0; nd = Infinity; }
      /* already runs in under its own name (Game Trail): leave it alone */
      var done = false;
      st.lines.forEach(function (l) {
        [l[0], l[l.length - 1]].forEach(function (p) {
          if (Math.sqrt(d2(p, foot)) < 40) done = true;
        });
      });
      if (done || near === null || nd > (ro.reach || 400)) return;
      var tail = ro.line.slice(at);
      if (tail.length < 2) return;
      /* close the last few metres so the step reads as one line, not two */
      if (nd > 6) st.lines.push([near, tail[0]]);
      st.lines.push(tail);
    });

    /* SMOOTH THE LAST STRETCH INTO A LIFT.
       Flap Jack ran on to its closest point to the Sourdough base and then
       turned a hard right angle to reach it, which looked like a mistake.
       His ruling: "smooth out the line if you're going to Sourdough. Same
       for all routes into Sourdough. Just smooth them into the entrance."
       So leave the run a little earlier, at whichever point makes the line
       into the chair straightest, and run in from there. Nothing new is
       drawn: the approach was already a straight line, it just started at
       a worse place. */
    steps.forEach(function (st, i) {
      var nx = steps[i + 1];
      if (st.kind === 'lift' || !nx || nx.kind !== 'lift') return;
      if (!nx.base || !st.lines || !st.lines.length) return;
      var base = nx.base, li = -1, pi = -1, bd = Infinity;
      st.lines.forEach(function (l, k) {
        for (var j = 0; j < l.length; j++) {
          var d = Math.sqrt(d2(l[j], base));
          if (d < bd) { bd = d; li = k; pi = j; }
        }
      });
      /* B78: SHAVE A FEW METRES, DO NOT EAT THE RUN.
         This pass straightens the last stretch into a chair. With the chair
         400 m away and 300 m of walking back allowed, it took 284 m off the
         bottom of Columbine to straighten an approach that is not an
         approach at all: from there you ski Lodgepole Gulch and his own
         Bottom of #2 piece into Avanti. That is what left Columbine drawn as
         its top half with 582 m of nothing after it, the worst gap on the
         mountain. It only earns a shave when the run genuinely arrives at
         the chair, and then only a short one. */
      if (li < 0 || bd < 12 || bd > 120) return;
      var line = st.lines[li];
      /* only a tail end is worth trimming; a point mid-line is a crossing */
      if (pi < line.length - 1 && pi > 0) {
        var fwd = 0;
        for (var q = pi; q < line.length - 1; q++) fwd += Math.sqrt(d2(line[q], line[q + 1]));
        if (fwd > 40) return;
      }
      function ang(a, b, c) {
        var v1x = b[0] - a[0], v1y = b[1] - a[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
        var n1 = Math.hypot(v1x, v1y), n2 = Math.hypot(v2x, v2y);
        if (!n1 || !n2) return Math.PI;
        var d = (v1x * v2x + v1y * v2y) / (n1 * n2);
        return Math.acos(Math.max(-1, Math.min(1, d)));
      }
      var lineLen = 0, w;
      for (w = 0; w < line.length - 1; w++) lineLen += Math.sqrt(d2(line[w], line[w + 1]));
      var giveUp = Math.min(60, lineLen * 0.15);
      var bestJ = pi, bestA = ang(line[Math.max(0, pi - 1)], line[pi], base), back = 0;
      for (var j = pi - 1; j > 0 && back < giveUp; j--) {
        back += Math.sqrt(d2(line[j], line[j + 1]));
        var a = ang(line[j - 1], line[j], base);
        if (a < bestA - 0.12) { bestA = a; bestJ = j; }
      }
      if (bestJ === pi) return;
      st.lines[li] = line.slice(0, bestJ + 1);
    });

    /* HOW MANY TIMES the day takes each thing, so repeats can split */
    var passes = {};
    steps.forEach(function (st, i) {
      var id = st.kind + '|' + st.key;
      (passes[id] = passes[id] || []).push(i);
    });

    /* NUMBER THE LAPS FROM ONE, BECAUSE ZERO MEANS "ALL".
       A lap starts at each ride up, and they were counted from zero, so the
       very first ride of the day - Gondola One out of the village, and the
       piece from the top of it across to the foot of chair 3 - came out as
       lap 0. The chip bar spends 0 on the word ALL, so that first ride had
       no chip of its own and tapping 1 showed the SECOND ride up. He said
       it straight: "it doesn't even show how you get up to the mountain.
       The first lap should be gondola 1." */
    var lap = 0, within = 0;
    steps.forEach(function (st) {
      if (st.kind === 'lift') { lap++; within = 0; }
      else within++;
      st.lap = lap < 1 ? 1 : lap;
      st.within = st.kind === 'lift' ? 0 : within;
    });
    var laps = Math.max(1, lap);

    var out = [];

    /* JOIN THE STEPS UP.
       Where one step's drawn end does not reach the next step's start, the
       day shows a hole. Both ends are now LOCKED CUT POINTS he confirmed, so
       a short straight join between them cannot wander off the way my earlier
       gap-fillers did. Two rules keep it honest: it is always drawn SOLID and
       never as a lift dash, which is what branched off the Gondola One cable
       and made a Y; and the cap sits at 700m, which is above the widest real
       transition in his whole graph (682m, lift 17 to Chair 3 Line), so every
       step of every day connects. He said it plainly: "those need to all
       connect." A straight two-point line cannot wander onto other runs the
       way the old gap-fillers did, so this is safe to do everywhere. */
    for (var g = 0; g < steps.length - 1; g++) {
      var sA = steps[g], sB = steps[g + 1];
      if (!sA.lines || !sB.lines || !sA.lines.length || !sB.lines.length) continue;
      /* A NAMED PIECE ALREADY CARRIES THIS ONE, SO DO NOT RULE A LINE ACROSS IT.
         His "Top of #1" and "Bottom of #1" were drawing correctly and the old
         straight join was still being drawn beside them, so the right answer
         and the wrong answer appeared at the same time. */
      if (bridged[g]) continue;
      /* B107: the run that joins the two (found when the exit was chosen)
         is the join, on its own points. */
      if (sA._viaPath && sA._viaPath.length > 1) {
        out.push({type: 'Feature',
          geometry: {type: 'LineString', coordinates: sA._viaPath.slice()},
          properties: {kind: 'run', col: stepColour(sA.lap, laps, sA.within),
                       off: 0, w: passWidth(), lap: sA.lap, step: g + 1, nm: sA.key, origin: 'bridge', label: ''}});
        continue;
      }
      /* YOU GET OFF A LIFT AT THE TOP AND GET ON AT THE BOTTOM.
         Picking the closest pair of ends was hooking the Golden Peak laps
         onto the BOTTOM of the T-bar, because a run finishing at the base
         sits 6m from the cable's base end and 600m from its top. So the run
         after a lift looked like it began halfway down. His ruling: "make
         sure they start from the top." When one side of a join is a lift,
         that side is pinned: the top when you are getting off, the base
         when you are getting on. */
      var anchorA = sA.kind === 'lift' ? sA.top : null;
      var anchorB = sB.kind === 'lift' ? sB.base : null;
      var pA = null, pB = null, gd = Infinity;
      sA.lines.forEach(function (la) {
        [la[0], la[la.length - 1]].forEach(function (p) {
          if (anchorA && Math.sqrt(d2(p, anchorA)) > 60) return;
          sB.lines.forEach(function (lb) {
            [lb[0], lb[lb.length - 1]].forEach(function (q) {
              if (anchorB && Math.sqrt(d2(q, anchorB)) > 60) return;
              var dd = d2(p, q);
              if (dd < gd) { gd = dd; pA = p; pB = q; }
            });
          });
        });
      });
      /* a lift whose drawn line somehow misses its own anchor: use the
         anchor itself and take the nearest end on the other side */
      if (pA === null || pB === null) {
        pA = anchorA || pA; pB = anchorB || pB; gd = Infinity;
        if (pA === null || pB === null) {
          var fixed = pA || pB, which = pA ? 'B' : 'A';
          var pool = which === 'B' ? sB.lines : sA.lines;
          pool.forEach(function (l) {
            [l[0], l[l.length - 1]].forEach(function (q) {
              var dd = d2(fixed, q);
              if (dd < gd) { gd = dd; if (which === 'B') pB = q; else pA = q; }
            });
          });
        } else { gd = d2(pA, pB); }
      }
      var m = Math.sqrt(gd);
      /* B71: INTO A CHAIR, AIM AT THE TERMINAL. pB was the nearest point on
         the cable, which can be anywhere along the span, so the join stopped
         beside the lift instead of at it. */
      if (sB && sB.kind === 'lift' && sB.base) {
        var toTerm = Math.sqrt(d2(pA, sB.base));
        if (toTerm < 700) { pB = sB.base; m = toTerm; }
      }
      if (!pA || m < 6 || m > 700) continue;
      /* FOLLOW A REAL LINE ACROSS IF THERE IS ONE.
         Post Road and Bear Tree are 74m apart, and the line he drew between
         them is not a straight one: it is Gitalong Road, which is already on
         the map and passes within 7m of both. Ruling a straight line across
         when a surveyed line goes the same way is drawing something nobody
         skis. So before drawing the straight one, look for a line that comes
         close to BOTH ends and take the stretch of it in between. */
      /* B92: YOU DO NOT SKI BETWEEN TWO LIFT TERMINALS.
         Getting off #6 and onto #11 is 126 m of walking across a flat. The
         line search was answering that with roughly 300 m borrowed off Flap
         Jack, swinging out and back, plus a dangling stub beside it. His rule
         is explicit: nothing gets borrowed or invented to close a gap, and a
         line nobody skis is worse than the gap itself. So when BOTH sides of
         a join are lifts, the join is the direct line between the two
         terminals or it is nothing at all. */
      var liftToLift = (sA.kind === 'lift' && sB.kind === 'lift');
      function walkOff(line) {
        var own = null, hit = null;
        LINES.features.forEach(function (f) {
          var pr = f.properties || {}, g = f.geometry;
          if (pr.k !== 'lift' || !pr.pod || !g || !g.coordinates || g.coordinates.length < 2) return;
          var c = g.coordinates, base = c[0], top = c[c.length - 1];
          if (Math.sqrt(d2(line[line.length - 1], base)) <= 45 || Math.sqrt(d2(line[0], base)) <= 45) own = pr.pod;
        });
        LINES.features.forEach(function (f) {
          var pr = f.properties || {}, g = f.geometry;
          if (hit || pr.k !== 'lift' || !pr.pod || pr.pod === own || !g || !g.coordinates || g.coordinates.length < 2) return;
          var top = g.coordinates[g.coordinates.length - 1];
          if (Math.sqrt(d2(line[0], top)) <= 45 || Math.sqrt(d2(line[line.length - 1], top)) <= 45) hit = pr.pod;
        });
        return hit;
      }
      var bridge = null, bbest = Infinity, bEnds = null;
      if (!liftToLift) LINES.features.forEach(function (f) {
        var pr = f.properties || {}, g2 = f.geometry;
        if (!g2 || g2.type !== 'LineString' || g2.coordinates.length < 2) return;
        if (pr.k === 'lift' || pr.nr) return;
        var l = g2.coordinates;
        var na = nearOn(l, pA), nb = nearOn(l, pB);
        var da = Math.sqrt(na.dist), db = Math.sqrt(nb.dist);
        /* HOW FAR IT MAY WANDER MATTERS, NOT HOW NEAR IT STARTS.
           At the top of Eagle's Nest the line running across is Eagle's Nest
           Ridge, and it passes 49m from one end of that join and 0m from the
           other, so an 18m rule missed it and the route cut straight across.
           Opening the nearness to 55m alone let joins snap onto lines
           heading somewhere else entirely, which invented routes he does not
           ski. So the nearness is loose and the WANDER is tight: the traced
           stretch has to be close to the length of the gap itself, which
           means it genuinely goes the same way. */
        /* B81: AT A CHAIR YOU WALK THE LAST FEW METRES. 55 m from a lift
           terminal missed the walk across Mid-Vail from Gondola One to
           Mountaintop by two metres, and the line that carries it, Overeasy,
           was right there. A terminal gets 80 m; mid-run still gets 55. */
        /* B82: A PIECE HE DREW FOR THIS EXACT STEP WINS OUTRIGHT.
           He marked up sixteen joins one by one, and each stroke is for the
           one transition it was drawn on. A piece named "<from> > <to>" says
           so, and his hand-drawn ends sit where he put them, not within a
           tolerance I chose, so it is matched by NAME and the nearness and
           the length rules do not apply to it. */
        var want = sA.key + ' > ' + sB.key;
        var mine = (pr.n === want || pr.nm === want);
        /* B104: A LINE HE DREW FOR ONE STEP IS NOT A LINE FOR ANOTHER.
           "p7 > Hunky Dory" is his line from the top of Game Creek onto Hunky
           Dory. Being locked, it scored a thousand points better than any
           real run, so getting off Wildwood onto Showboat borrowed it and ran
           off south: the red he drew at step 15. Each of those lines belongs
           to the lift or run it leaves from, so off anything else it is not
           a candidate at all. Off the SAME lift it can still carry the
           stretch it shares with this step, which is what starts Swingsville
           (upper) right at the top of #4. His connectors without a ">" are
           untouched. */
        if (!mine && /\s>\s/.test(pr.n || '') && !ownPiece(pr.n, sA, sB)) return;
        /* B111: A LINE HE DREW FOR ANOTHER STEP HAS TO ARRIVE.
           His "p4 > Ramshorn" was carrying getting off #11 onto Ramshorn and
           off #4 onto Yeti's Face, and "p7 > Hunky Dory" off Game Creek onto
           Showboat. Being his lines they outscored every real line, but each
           one stopped 32 to 44 m short of the run it was standing in for:
           the stub at the top of #11 (lap 8), the wrong turn off #4 (lap 18)
           and the missing piece into Showboat (lap 12). Where his lines are
           rightly shared, off #3 or #17 onto Hunky Dory or off #7 onto Lost
           Boy, they land within 5 m. So one of his lines drawn for another
           step only counts if it actually reaches the run, within 25 m. */
        if (!mine && /\s>\s/.test(pr.n || '') && db > 25) return;
        /* B122: a line under a chair is a run of its own and never filler
           between two other steps (it was carrying the end of Poppyfields
           into Orient once Chair 21 Line was drawn) */
        if (/^(Chair|Carpet) \d+ Line/.test(pr.n || '') && pr.n !== sA.key && pr.n !== sB.key) return;
        /* B122: his walk off one chair (Bottom of #3, from the Gondola One
           unload) joins only a step that is coming off that chair */
        if (/^Bottom of #/.test(pr.n || '') && walkOff(l) && !(sA.kind === 'lift' && sA.key === walkOff(l)) &&
            !latePart(l, walkOff(l), pA)) return;
        var lim = mine ? 220 : ((sA.kind === 'lift' || sB.kind === 'lift') ? 80 : 55);
        if (da > lim || db > lim) return;
        var cut = sliceLine(l, na, nb);
        if (!cut || cut.length < 2) return;
        var len = 0, z;
        for (z = 0; z < cut.length - 1; z++) len += Math.sqrt(d2(cut[z], cut[z + 1]));
        /* a sensible way round, not three times the distance.
           B47: unless it is one of HIS pieces. Getting from the bottom of
           GS Alley onto Ruder's Run means skating up the Golden Peak
           Terrain Park cat track and coming back out of it, which is 223m
           across a 112m gap. He drew that himself. A piece carrying
           locked=1 is his line, so the length rule does not apply to it. */
        /* B86: A JOIN HAS TO BE ABOUT AS LONG AS THE GAP IT SPANS.
           A locked piece used to skip the length check completely, so a 12 m
           step from Blue Ox to Highline pulled in 375 m of line and drew a
           loop out and back. He crossed that shape out in red on six of his
           own laps. A piece he drew FOR THIS STEP, matched by name, still
           wins outright. Any other locked piece gets a generous cap, not no
           cap at all. */
        if (!mine && len > (pr.locked ? m * 2.5 + 60 : m * 1.4 + 30)) return;
        /* and when one of his own lines reaches both ends, it wins. */
        /* B90: YOU DO NOT SKI THE CABLE. On one lap he put red over a line
           running beside the run, sitting exactly on the Avanti cable. A
           join that lies along a lift line is the drawing following the
           wrong thing, so it is not a candidate. */
        var onCable = 0, cq;
        for (cq = 0; cq < cut.length; cq++) {
          var near2 = Infinity;
          LINES.features.forEach(function (lf) {
            if ((lf.properties || {}).k !== 'lift') return;
            var lg = lf.geometry && lf.geometry.coordinates;
            if (!lg || lg.length < 2) return;
            var nn2 = Math.sqrt(nearOn(lg, cut[cq]).dist);
            if (nn2 < near2) near2 = nn2;
          });
          if (near2 <= 15) onCable++;
        }
        /* B117: unless it is a piece he drew for THIS step. His Avanti
           onto Overeasy line runs down beside the cable because that is
           where you ski off the top, and the cable rule threw it out. */
        if (!mine && cut.length > 3 && onCable / cut.length >= 0.88) return;
        var score = da + db - (pr.locked ? 1000 : 0) - (mine ? 100000 : 0);
        if (score < bbest) { bbest = score; bridge = cut; bEnds = {da: da, db: db, mine: mine}; }
      });
      /* B77: TWO LINES WHEN ONE WILL NOT DO.
         Off Columbine the way down is a short stretch of Upper Lion's Way
         and then Lodgepole Gulch, and NO single surveyed line comes near
         both ends of that gap, so the map ruled 302 m of nothing across it.
         He wrote the rule three times: "merge right onto Lodgepole Gulch,
         and then keep straight onto Gitalong Road." So when one line cannot
         carry a join, try two that touch each other. The junction is the
         safety: both halves are surveyed lines that genuinely meet, so no
         route is invented, and the length cap still has to pass. */
      /* B114: A JOIN STARTS WHERE YOU ARE. Off Christmas the map took his
         Cady's Cafe Cut Over from its nearest point, 30 m from where
         Christmas ends, so the line jumped a gap and then ran the cut over's
         long way round: the red he drew on lap 23. The short Swingsville
         line starts exactly at the end of Christmas and meets the cut over,
         which is his green. So when one line can only be picked up well
         away from either end, two touching lines that start and finish
         where you actually are win. */
      var farEnds = bridge && bEnds && !bEnds.mine && sA.kind === 'run' && sB.kind === 'run' && (bEnds.da > 15 || bEnds.db > 15);
      if ((!bridge || farEnds) && !liftToLift) {
        var nearA = [], nearB = [];
        LINES.features.forEach(function (f) {
          var pr = f.properties || {}, g2 = f.geometry;
          if (!g2 || g2.type !== 'LineString' || g2.coordinates.length < 2) return;
          if (pr.k === 'lift' || pr.nr) return;
          var l = g2.coordinates;
          var na2 = nearOn(l, pA), nb2 = nearOn(l, pB);
          var dA = Math.sqrt(na2.dist), dB = Math.sqrt(nb2.dist);
          /* at a chair you walk the last few metres, so a terminal is allowed
             to be further from the nearest line than a point mid-run is */
          if (/\s>\s/.test(pr.n || '') && !ownPiece(pr.n, sA, sB)) return;   /* B104 */
          if (dA <= (sA.kind === 'lift' ? 80 : 30)) nearA.push({l: l, pos: na2, pr: pr, d: dA});
          if (dB <= 80) nearB.push({l: l, pos: nb2, pr: pr, d: dB});
        });
        /* a thinned copy of each line, so finding where two lines touch
           stays cheap enough to do on every gap in the browser */
        function thin(l, n) {
          var st = Math.max(1, Math.floor(l.length / n)), o = [], z;
          for (z = 0; z < l.length; z += st) o.push(l[z]);
          if (o[o.length - 1] !== l[l.length - 1]) o.push(l[l.length - 1]);
          return o;
        }
        var b2 = null, b2best = Infinity, b2Ends = null;
        nearA.forEach(function (X) {
          var tx = thin(X.l, 25);
          nearB.forEach(function (Y) {
            if (X.l === Y.l) return;
            var ty = thin(Y.l, 80), md = Infinity, mp = null, i2, j2;
            for (i2 = 0; i2 < tx.length; i2++)
              for (j2 = 0; j2 < ty.length; j2++) {
                var dd2 = d2(tx[i2], ty[j2]);
                if (dd2 < md) { md = dd2; mp = tx[i2]; }
              }
            if (mp === null) return;
            var onY = nearOn(Y.l, mp), onX = nearOn(X.l, onY.pt);
            if (Math.sqrt(d2(onX.pt, onY.pt)) > 20) return;
            var c1 = sliceLine(X.l, X.pos, onX);
            var c2 = sliceLine(Y.l, onY, Y.pos);
            if (!c1 || !c2 || c1.length < 2 || c2.length < 2) return;
            var tot = 0, q2;
            for (q2 = 0; q2 < c1.length - 1; q2++) tot += Math.sqrt(d2(c1[q2], c1[q2 + 1]));
            for (q2 = 0; q2 < c2.length - 1; q2++) tot += Math.sqrt(d2(c2[q2], c2[q2 + 1]));
            /* B89: a two-line join was allowed 2.2 times the gap, which let
               a 101 m step from Sourdough onto Tin Pants draw 435 m and swing
               out and back. Tightened to 1.6. */
            if (tot > m * 1.6 + 40) return;
            var sc = X.d + Y.d + tot * 0.05 - ((X.pr.locked || Y.pr.locked) ? 1000 : 0);
            if (sc < b2best) { b2best = sc; b2 = c1.concat(c2.slice(1)); b2Ends = {a: X.d, b: Y.d}; }
          });
        });
        if (b2 && (!bridge || (b2Ends && b2Ends.a <= 15 && b2Ends.b <= 15))) bridge = b2;
      }
      if (bridge) {
        /* THE NEXT STEP STARTS WHERE THE JOIN ARRIVES.
           Bear Tree's drawn line began 7m BELOW the point the join reaches,
           and Bear Tree runs uphill from there, so those 7m hung below the
           junction as a little tail. He has circled it twice. Trimming the
           next step back to the arrival point removes it at the source. */
        var arrive = bridge[bridge.length - 1];
        /* B71: NEVER CUT A LIFT SHORT. The trim below exists for a RUN whose
           stored line starts a few metres below the junction. Applied to a
           lift it chopped 38 m off the top of Game Creek Express, so the
           cable stopped short of its own terminal and the last stretch into
           the chair was drawn in the lift's colour instead of the run's.
           He marked both: the cable carries on to the terminal, and that
           stretch belongs to Showboat. */
        if (sB.kind === 'lift') { sB.__noTrim = 1; }
        for (var bi2 = 0; !sB.__noTrim && bi2 < sB.lines.length; bi2++) {
          var bl = sB.lines[bi2];
          if (bl.length < 3) continue;
          var hd = Math.sqrt(d2(bl[0], pB)), tl2 = Math.sqrt(d2(bl[bl.length - 1], pB));
          if (Math.min(hd, tl2) > 3) continue;
          var na2 = nearOn(bl, arrive);
          if (Math.sqrt(na2.dist) > 25) continue;
          /* keep the arrival point itself, or the trim leaves a gap where
             the tail used to be. Cutting at na2.i + 1 and dropping it was
             removing a few metres too much. */
          var trimmed = (hd <= tl2)
            ? [arrive].concat(bl.slice(na2.i + 1))
            : bl.slice(0, na2.i + 1).concat([arrive]);
          sB.lines[bi2] = trimmed.length >= 2 ? trimmed : bl;
          break;
        }
        /* B115: A JOIN THAT IS NO LONGER NEEDED IS NOT DRAWN. Boomer into
           Flap Jack: the trim above moved Flap Jack's start onto the very
           point Boomer ends, and the 10 m join built before that was still
           drawn, sticking out north of the junction and back: the red tick
           he put there on lap 4. If the next step now starts where you are,
           there is nothing left to join. */
        if (sB.kind !== 'lift' && sB.lines.some(function (l) {
              return l.length > 1 && (Math.sqrt(d2(l[0], pA)) <= 3 || Math.sqrt(d2(l[l.length - 1], pA)) <= 3);
            })) continue;
        /* B62: THE RUN WAS FACING THE WRONG WAY.
           Off the top of Avanti, Eagle's Nest Ridge is drawn 164 m SOUTH
           while Pickeroon is north, so this join set off from the very point
           the run starts and ran 386 m back up past the lift. That is the
           second arm he circled: not a join across a gap, but a stand-in for
           a run drawn backwards. When the join leaves from where the run
           BEGINS rather than where it ends, the run is the wrong piece and
           the join takes its place. */
        if (sA.kind === 'run' && sA.lines && sA.lines.length === 1) {
          var only = sA.lines[0];
          if (only.length > 1) {
            var rS = only[0], rE = only[only.length - 1];
            var b0 = bridge[0], b1 = bridge[bridge.length - 1];
            /* the join is not handed back in a fixed direction, so test both
               of its ends against where the run begins */
            var near0 = Math.sqrt(d2(b0, rS)), near1 = Math.sqrt(d2(b1, rS));
            var bs = near0 <= near1 ? b0 : b1;
            var dS = Math.min(near0, near1);
            var dE = Math.sqrt(d2(bs, rE));
            if (dS < 30 && dE > dS + 60) {
              var rep = bridge.slice();
              if (near1 < near0) rep.reverse();
              sA.lines = [rep];
              continue;
            }
          }
        }
        var full = bridge.slice();
        /* B69: the same rule as the one below, reached by the other route.
           Where the join it found starts well away from the step's own point,
           prepending that point drew a straight leader across whatever lay
           between. Off the top of chair 8 that leader was 64 m, because Born
           Free (top) is stored starting 67 m below the unload and nothing in
           the data covers the gap. A stride is fine; a leader is an invented
           line, and the gap is the honest picture. */
        var lead0 = Math.sqrt(d2(full[0], pA));
        if (lead0 > 12 && lead0 <= 25) full.unshift(pA);
        if (full.length < 2) continue;
        if (full.length === 2 && Math.sqrt(d2(full[0], full[1])) > 25) continue;
        /* B72: A JOIN INTO A CHAIR MUST GET NEARER THE CHAIR.
           At the bottom of chair 16 the run already arrived 7 m from the
           base, and then the join set off from that very point and ran 16 m
           back down the hill. A join that ends further from the terminal
           than it starts is not taking you to the lift. This is tested on
           the finished join, after its starting point has been put back on
           the front: on the two points it had before, both ends sat the
           same distance out and the rule could not see it. */
        if (sB && sB.kind === 'lift' && sB.base && full.length > 1) {
          var jS = Math.sqrt(d2(full[0], sB.base));
          var jE = Math.sqrt(d2(full[full.length - 1], sB.base));
          if (jS < 40 && jE > jS + 4) continue;
        }
        (function (bl2) { var t2 = 0, z2;
          for (z2 = 0; z2 < bl2.length - 1; z2++) t2 += Math.sqrt(d2(bl2[z2], bl2[z2 + 1]));
          sA.__joinLen = (sA.__joinLen || 0) + t2; })(full);
        out.push({type: 'Feature',
          geometry: {type: 'LineString', coordinates: full},
          properties: {kind: 'run', col: stepColour(sA.lap, laps, sA.within),
                       off: 0, w: passWidth(), lap: sA.lap, step: g + 1, nm: sA.key, origin: 'bridge', label: ''}});
        continue;
      }
      /* B68: NEVER RULE A STRAIGHT LINE ACROSS THE MOUNTAIN.
         When no real line could be found to bridge a gap, the map drew a
         dead-straight two-point line instead. One of them ran 581 m beside
         Columbine, and there were 18 in a single day. He circled two of them
         and asked what they were: "It's these fucking pieces. What the fuck
         are these pieces?" They are not runs and they are not his lines.
         Only a short one survives, closing a seam you could step across;
         anything longer is a gap in the map data, and a gap should look like
         a gap rather than be papered over with an invented line. */
      var ruleLen = Math.sqrt(d2(pA, pB));
      if (ruleLen > 25) continue;
      /* B72: and the same for a ruled one. */
      if (sB && sB.kind === 'lift' && sB.base) {
        var rS = Math.sqrt(d2(pA, sB.base)), rE = Math.sqrt(d2(pB, sB.base));
        if (rS < 40 && rE > rS) continue;
      }
      sA.__joinLen = (sA.__joinLen || 0) + Math.sqrt(d2(pA, pB));
      out.push({type: 'Feature',
        geometry: {type: 'LineString', coordinates: [pA, pB]},
        properties: {kind: 'run', col: stepColour(sA.lap, laps, sA.within),
                     off: 0, w: passWidth(), lap: sA.lap, step: g + 1, nm: sA.key, origin: 'bridge', label: ''}});
    }

    /* NOTHING ELSE GETS DRAWN.
       Every gap-filler tried here put lines on the map that nobody skis: a
       walk to the lift base borrowed 3,737m of other runs, and the little
       join-up connectors were tagged as lifts, so they branched off the
       Gondola One cable and drew it as a Y. What is left is only this: the
       stretch of each run the route actually uses, and the lifts whole.
       Where the map data genuinely does not join, the gap stays visible,
       because showing it is honest and filling it is not. */

    /* SPREAD ANYTHING THAT LIES ON TOP OF SOMETHING ELSE.
       Offsets used to be worked out per step, so two passes of the SAME run
       fanned out but two DIFFERENT steps sitting on the same stretch did
       not: the later one painted straight over the earlier one and the
       earlier colour vanished. His words: "the lines overlap on top of each
       other so I can't tell what's right and wrong." So the count that
       decides the fan is now how many pieces occupy that stretch of ground,
       whatever step each belongs to. Same rule he set at the start: the more
       lines share a stretch, the thinner each one, so they all fit. */
    /* B98: AND A RUN STOPS WHERE THE NEXT RUN STARTS.
       Coming off Gitalong Road into Bear Tree the road ran 11 m PAST the
       point where Bear Tree begins, so the join then doubled straight back
       on itself: the road arriving on a heading of 336, the join leaving on
       158, and Bear Tree setting off on 29. On the map that is a needle at
       the handover, and he drew a line through it three times and said to
       smooth where the two colours come together. Same rule as the one
       below, which already stops a run overshooting a chair: a run stops
       where the next one starts. Only a short overshoot is trimmed, never
       the body of the run. */
    var TRIMMED98 = {};
    steps.forEach(function (st, i) {
      var nx3 = steps[i + 1];
      if (st.kind !== 'run' || !nx3 || nx3.kind !== 'run') return;
      if (!st.lines || !st.lines.length || !nx3.lines || !nx3.lines.length) return;
      if (!nx3.geo || !nx3.geo.length) return;
      var li3 = st.lines.length - 1, l3 = st.lines[li3];
      if (!l3 || l3.length < 3) return;
      /* B99: THE HANDOVER GOES WHERE THE TWO LINES ACTUALLY TOUCH.
         This looked for the point where THIS run comes closest to where the
         next one was already drawn from, and the next one had itself been
         started a few points in. Off Gitalong Road into Bear Tree that put
         the handover 32 m past the place the two lines genuinely meet, so
         the road ran on, stopped, and the next run set off back across it.
         He drew his line down that corner over and over. The road and Bear
         Tree pass within 0.4 m of each other; that is the handover. So the
         closest point is measured against the next run's OWN line, and the
         next run then starts from there rather than wherever it had been
         cut to. */
      var bi3 = -1, bj3 = -1, bp3 = -1, bd3 = Infinity, q3, pz, lz;
      for (q3 = 0; q3 < l3.length; q3++) {
        for (pz = 0; pz < nx3.geo.length; pz++) {
          lz = nx3.geo[pz];
          var nn3 = nearOn(lz, l3[q3]);
          if (nn3.dist < bd3) { bd3 = nn3.dist; bi3 = q3; bp3 = pz; bj3 = nn3.i; }
        }
      }
      if (bi3 < 0 || Math.sqrt(bd3) > 15) return;
      if (bi3 >= l3.length - 1) return;           /* already ends there */
      var over = 0;
      for (q3 = bi3; q3 < l3.length - 1; q3++) over += Math.sqrt(d2(l3[q3], l3[q3 + 1]));
      if (over > 60) return;                      /* not an overshoot, a real stretch */
      st.lines[li3] = l3.slice(0, bi3 + 1);
      TRIMMED98[st.lap + ':' + (i + 1)] = 1;
      /* and bring the next run back to meet it, along its own points */
      var nl3 = nx3.lines[0], src3 = nx3.geo[bp3];
      if (nl3 && nl3.length > 1 && src3) {
        var s0 = nearOn(src3, nl3[0]);
        if (s0 && s0.i > bj3) {
          var add3 = src3.slice(bj3, s0.i + 1);
          if (add3.length && Math.sqrt(d2(add3[add3.length - 1], nl3[0])) < 25) {
            nx3.lines[0] = add3.concat(nl3);
          }
        }
      }
    });

    /* B60: A RUN STOPS AT THE CHAIR, NOT PAST IT.
       Ramshorn's own line carries on 183 m beyond the bottom of Wildwood and
       the drawing followed it the whole way, so the route swept past the
       chair and trailed off down the hill. He circled these over and over:
       "I keep seeing the tails where there's not supposed to be tails." This
       runs last, after his Bottom-of pieces have been welded on, because the
       weld deliberately refuses to eat a run and was putting the overshoot
       back. Only a trailing overshoot is cut, never the body of the run. */
    steps.forEach(function (st, i) {
      var nx2 = steps[i + 1];
      if (st.kind !== 'run' || !nx2 || nx2.kind !== 'lift' || !nx2.base) return;
      st.lines = st.lines.map(function (l) {
        if (!l || l.length < 3) return l;
        var bi = 0, bd = Infinity, j;
        for (j = 0; j < l.length; j++) {
          var dd = d2(l[j], nx2.base);
          if (dd < bd) { bd = dd; bi = j; }
        }
        if (bi >= l.length - 1) return l;
        var after = 0, before = 0;
        for (j = bi; j < l.length - 1; j++) after += Math.sqrt(d2(l[j], l[j + 1]));
        for (j = 0; j < bi; j++) before += Math.sqrt(d2(l[j], l[j + 1]));
        /* B64: trim it however long the overshoot is. The first version
           refused to cut when the overshoot was longer than the run before
           it, which is precisely the case that looks worst: Swingsville runs
           522 m past the bottom of Wildwood. Skiing TO a lift, the point the
           line comes closest to that lift is where you stop, whatever the
           proportions. The only guard left is that something is left to
           draw. */
        /* B65: ONLY WHEN THE CHAIR IS AT THE END OF THE RUN.
           B64 dropped this guard, on the strength of a tail count that later
           turned out to be a bug in the checker, and that is what cut
           Showboat from 1052 m to 92 m: Showboat's nearest point to the
           bottom of Game Creek is 92 m in, near its START, because the run
           loops away and comes back. Cutting there threw the whole run away.
           A tail is a run that sweeps PAST the chair near its end, so the
           cut only happens when most of the run is already behind you. */
        /* B71: the guard above protects a run whose near-approach is a false
           one, like Showboat, which touches the Game Creek base 92 m in and
           then loops away for another 960 m. But it also let Dealer's Choice
           run 71 m past the same chair, because 71 is more than the 56 m
           before it. A real overshoot is SHORT in its own right, whatever
           the proportions, so only a long carry-on is treated as the run
           genuinely going somewhere. */
        if (after < 12 || before < 25 || (after > before && after > 150)) return l;
        return l.slice(0, bi + 1);
      });

    /* B87: A RUN DRAWN SHORTER THAN THE LINE LEAVING IT WAS ENTERED IN THE
       WRONG PLACE. Cub's Way came out as a 69 m scrap with a 477 m join
       hanging off it, which is the little stub he crossed out in red. The
       sliver rule earlier in the draw cannot see this, because the join does
       not exist yet when it runs. Here it does, so the test is simple: if
       the join off a run is longer than the run itself and the run is a
       fraction of its true length, it was entered at the wrong end. Enter it
       at the far end instead. A short piece with no long join, like getting
       off the chair at Gopher Hill, is left exactly as it is. */
    steps.forEach(function (st, si) {
      if (st.kind !== 'run' || !st.lines || !st.lines.length || !st.geo || !st.geo.length) return;
      /* B107: a run reached along another run's own line was entered where
         that line arrives, which is the right end. Do not run it back. */
      if (steps[si - 1] && steps[si - 1]._arrive) return;
      var drawn = 0, q, w;
      st.lines.forEach(function (l) {
        for (q = 0; l && q < l.length - 1; q++) drawn += Math.sqrt(d2(l[q], l[q + 1]));
      });
      var join = 0;
      join = st.__joinLen || 0;
      if (join < 60 || drawn >= join) return;
      var whole = null, wl = 0;
      st.geo.forEach(function (g2) {
        var t = 0;
        for (q = 0; q < g2.length - 1; q++) t += Math.sqrt(d2(g2[q], g2[q + 1]));
        if (t > wl) { wl = t; whole = g2; }
      });
      if (!whole || wl < 200 || drawn > wl * 0.35) return;
      /* keep the end it already reaches, and run back to the far end */
      var tail = st.lines[st.lines.length - 1];
      var keep = tail[tail.length - 1];
      var onIt = nearOn(whole, keep);
      var far = farEnd(whole, onIt);
      var cut = sliceLine(whole, far, onIt);
      if (cut && cut.length > 1) st.lines = [cut];
    });

    /* B88: ONE STEP, ONE WAY DOWN. He drew the same red V twice, on two
       different laps: Gitalong Road leaves the junction and ALSO throws a
       second arm off the very same point, swinging away west and ending
       nowhere near the next step. Two pieces that CHAIN, end of one into the
       start of the next, are one run drawn in parts and stay. Two pieces
       that share the same END are a fork, and only the one that heads for
       the next step is skied. */
    steps.forEach(function (st, si) {
      if (st.kind !== 'run' || !st.lines || st.lines.length < 2) return;
      var nx = steps[si + 1];
      var aim = nx && nx.lines && nx.lines.length ? nx.lines[0][0]
              : (nx && nx.base ? nx.base : null);
      if (!aim) return;
      var keep = st.lines.slice(), dropped = true;
      while (dropped && keep.length > 1) {
        dropped = false;
        for (var a = 0; a < keep.length && !dropped; a++) {
          for (var b = a + 1; b < keep.length && !dropped; b++) {
            var A = keep[a], B = keep[b];
            if (!A || !B || A.length < 2 || B.length < 2) continue;
            var ea = [A[0], A[A.length - 1]], eb = [B[0], B[B.length - 1]];
            var sh = Infinity, si2 = 0, sj2 = 0, i2, j2;
            for (i2 = 0; i2 < 2; i2++) for (j2 = 0; j2 < 2; j2++) {
              var dd3 = Math.sqrt(d2(ea[i2], eb[j2]));
              if (dd3 < sh) { sh = dd3; si2 = i2; sj2 = j2; }
            }
            if (sh > 30) continue;
            /* do they chain on rather than fork? a chain meets head to tail */
            if ((si2 === 1 && sj2 === 0) || (si2 === 0 && sj2 === 1)) {
              var farApart = Math.sqrt(d2(ea[1 - si2], eb[1 - sj2]));
              var la = 0, lb = 0, q2;
              for (q2 = 0; q2 < A.length - 1; q2++) la += Math.sqrt(d2(A[q2], A[q2 + 1]));
              for (q2 = 0; q2 < B.length - 1; q2++) lb += Math.sqrt(d2(B[q2], B[q2 + 1]));
              /* B95: A CHAIN IS ALLOWED TO BEND.
                 This compared the straight line between the two far ends
                 against the two lengths added up, with 40 m of slack. Any
                 chain that curves by more than 40 m therefore read as a
                 fork. Off Showboat the run and the shared bottom line into
                 Game Creek bend round by 58 m, so the real Showboat was
                 thrown away and the step fell back to the whole run,
                 drawing 644 m of it running the wrong way east. What a
                 fork actually looks like is a piece that doubles back:
                 then the pair reaches no further than its longer arm. So
                 that is the test. A chain reaches further than either
                 piece on its own, and covers at least half of their
                 combined length as the crow flies. */
              if (farApart > Math.max(la, lb) &&
                  farApart > (la + lb) * 0.5) continue;   /* a genuine chain */
            }
            /* a fork: keep whichever arm gets nearer the next step */
            var da = Math.sqrt(d2(ea[1 - si2], aim)), db = Math.sqrt(d2(eb[1 - sj2], aim));
            keep.splice(da <= db ? b : a, 1);
            dropped = true;
          }
        }
      }
      if (keep.length) st.lines = keep;
    });

    /* B84: A RUN'S LINE HAS TO LIE ON THAT RUN.
       Two laps drew Lower Lion's Way as a 157 m stub heading the wrong way
       out of the junction, because a piece of Cub's Way, which starts at the
       same point, got welded onto it. He crossed it out in red: "why is that
       even here, it shouldn't be in there." He was right. This runs last,
       after every weld and trim, so whatever put it there, the test is the
       same: a line drawn for a run has to sit on that run's own surveyed
       geometry. Anything that wanders off it is not that run. */
    steps.forEach(function (st) {
      if (st.kind !== 'run' || !st.lines || !st.lines.length || !st.geo || !st.geo.length) return;
      var ROL = [];
      (function () {
        var k, nn2;
        for (k = 0; k < steps.length; k++) if (steps[k] === st) break;
        nn2 = steps[k + 1];
        if (nn2 && nn2.kind === 'lift' && RUNOUT && RUNOUT[nn2.key] && RUNOUT[nn2.key].line)
          ROL.push(RUNOUT[nn2.key].line);
        /* B112: HIS BOTTOM-OF AND TOP-OF LINES ARE PART OF THE STEP.
           Off S. Look Ma the way to Mountaintop is his own Bottom of #4. It
           was welded on, then this test measured it against S. Look Ma's own
           survey, found it was not S. Look Ma, and threw the whole weld away:
           the 216 m gap he drew in green on lap 20. A piece he drew into the
           next chair, or off the chair before, counts as on the run. */
        if (nn2 && nn2.kind === 'lift' && tipBy[nn2.key])
          tipBy[nn2.key].Bottom.forEach(function (t) { ROL.push(t.line); });
        var pv2 = steps[k - 1];
        if (pv2 && pv2.kind === 'lift' && tipBy[pv2.key])
          tipBy[pv2.key].Top.forEach(function (t) { ROL.push(t.line); });
      })();
      var kept = st.lines.filter(function (l) {
        if (!l || l.length < 2) return false;
        var on = 0, tot = 0, q, w;
        for (q = 0; q < l.length; q++) {
          var bd2 = Infinity;
          for (w = 0; w < st.geo.length; w++) {
            var nn = Math.sqrt(nearOn(st.geo[w], l[q]).dist);
            if (nn < bd2) bd2 = nn;
          }
          /* B96: THE SHARED BOTTOM PIECE IS NOT THE RUN'S OWN LINE.
             Above Game Creek Express nine runs funnel into one point and
             everyone skis the same stretch in, which carries Game Trail's
             name. That stretch is deliberately borrowed, so measured
             against Showboat's own geometry it fails this test every time
             and was being deleted on every run that uses it. Then nothing
             was left and the step fell back to the whole run. A point that
             sits on the shared line into the next lift counts as on the
             run, because he ruled that stretch part of the run. */
          if (bd2 > 30 && ROL && ROL.length) {
            for (w = 0; w < ROL.length; w++) {
              var rr = Math.sqrt(nearOn(ROL[w], l[q]).dist);
              if (rr < bd2) bd2 = rr;
            }
          }
          tot++; if (bd2 <= 30) on++;
        }
        return on / tot >= 0.6;
      });
      /* and if NOTHING it drew sits on the run, fall back to the run's own
         line rather than leaving the wrong one on the map */
      st.lines = kept.length ? kept : [st.geo[0]];
    });

    });

    /* B61: NO FORKS. Off the top of Avanti, Eagle's Nest Ridge was drawn as
       two lines leaving the same spot and heading different ways, so the
       route showed a Y with one arm trailing off to nowhere: the piece he
       circled by the lift. Where two lines of one step start together and
       split, only the arm that leads on to the next step is kept. */
    steps.forEach(function (st, i) {
      if (st.kind !== 'run' || !st.lines || st.lines.length < 2) return;
      var nx2 = steps[i + 1];
      var aim = nx2 ? (nx2.kind === 'lift' ? (nx2.base ? [nx2.base] : null)
                                           : nx2.geo) : null;
      if (!aim) return;
      function endsClose(a, b) {
        return Math.sqrt(Math.min(d2(a[0], b[0]), d2(a[0], b[b.length - 1]),
                                  d2(a[a.length - 1], b[0]),
                                  d2(a[a.length - 1], b[b.length - 1])));
      }
      function toAim(l) {
        var best = Infinity;
        l.forEach(function (q) {
          aim.forEach(function (g) {
            if (typeof g[0] === 'number') { var dd = d2(q, g); if (dd < best) best = dd; }
            else { var n = nearOn(g, q); if (n.dist < best) best = n.dist; }
          });
        });
        return Math.sqrt(best);
      }
      function awayAt(l, P) {
        var h = Math.sqrt(d2(l[0], P)) <= Math.sqrt(d2(l[l.length - 1], P));
        var a = h ? l[0] : l[l.length - 1], b = h ? l[1] : l[l.length - 2];
        var mx = Math.cos(a[1] * Math.PI / 180);
        var vx = (b[0] - a[0]) * mx, vy = b[1] - a[1], n = Math.hypot(vx, vy);
        return n ? [vx / n, vy / n] : null;
      }
      function carriesOn(a, b) {
        var pairs = [[a[0], b[0]], [a[0], b[b.length - 1]],
                     [a[a.length - 1], b[0]], [a[a.length - 1], b[b.length - 1]]];
        var P = null, bd = Infinity;
        pairs.forEach(function (p) { var d = d2(p[0], p[1]); if (d < bd) { bd = d; P = p[0]; } });
        if (!P) return false;
        var u = awayAt(a, P), v = awayAt(b, P);
        if (!u || !v) return false;
        /* opposite directions out of the shared point: one arrives, one leaves */
        return (u[0] * v[0] + u[1] * v[1]) < -0.34;   /* more than 110 deg apart */
      }
      var keep = [], dropped = 0;
      st.lines.forEach(function (l) {
        if (!l || l.length < 2) return;
        var forked = -1;
        for (var k = 0; k < keep.length; k++) {
          if (endsClose(l, keep[k]) <= 15) { forked = k; break; }
        }
        if (forked < 0) { keep.push(l); return; }
        /* B70: A PIECE THAT CARRIES ON IS NOT A FORKED ARM.
           Two lines touching at a point was taken as a fork, but the last
           90 m of Showboat touches the rest of Showboat the way any run
           touches its own next piece: end to start, carrying on the same
           way. The fork rule then threw it out for being the shorter arm,
           and the map drew the run, then nothing, then the join into Game
           Creek Express. That hole is what he kept pointing at.
           At the point they share, a fork has both pieces setting off the
           same way; a carry-on has them pointing opposite ways. */
        if (carriesOn(l, keep[forked])) { keep.push(l); return; }
        /* B65: both leave the same spot, so one of them is a stub - but the
           one to keep is never the SHORTER one. Judging on aim alone threw
           away the whole of Showboat, 1045 m of it, because a 92 m scrap by
           the bottom of Game Creek sat nearer the chair than the run that
           loops away and comes back. That is what cut Showboat to 92 m. */
        function lenOf(x) { var L = 0, j; for (j = 1; j < x.length; j++) L += Math.sqrt(d2(x[j - 1], x[j])); return L; }
        var lenNew = lenOf(l), lenOld = lenOf(keep[forked]);
        if (toAim(l) < toAim(keep[forked]) && lenNew >= lenOld * 0.9) keep[forked] = l;
        dropped++;
      });
      if (dropped) st.lines = keep;
    });

    /* B66: EVERY DRAWN RUN GETS THE SAME SMOOTHING AS HIS OWN LINES.
       Corner easing only ran where pieces were welded together, so a run
       drawn from a single piece kept whatever hard corners the survey data
       had: Pika turns 90 degrees below the Avanti unload and Practice
       Parkway 104. He has asked for this all night: "Smooth out the
       unnecessary angles. Just smooth it out, just like how every other line
       is drawn in this entire map." Points are eased a third of the way
       towards their neighbours only where the line turns more than about ten
       degrees, so the line stays where it is and only the corners soften.
       Lift lines are left alone: a terminal really does turn. */
    steps.forEach(function (st) {
      if (st.kind !== 'run' || !st.lines) return;
      st.lines = st.lines.map(function (l) {
        if (!l || l.length < 5) return l;
        var pts = l.map(function (p) { return [p[0], p[1]]; }), r, i;
        for (r = 0; r < 8; r++) {
          var nxt = pts.map(function (p) { return [p[0], p[1]]; });
          for (i = 1; i < pts.length - 1; i++) {
            var a0 = pts[i - 1], b0 = pts[i], c0 = pts[i + 1];
            var ax = (b0[0] - a0[0]) * 85600, ay = (b0[1] - a0[1]) * 111000;
            var bx = (c0[0] - b0[0]) * 85600, by = (c0[1] - b0[1]) * 111000;
            var na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
            if (!na || !nb) continue;
            if ((ax * bx + ay * by) / (na * nb) > 0.985) continue;
            nxt[i] = [b0[0] + ((a0[0] + c0[0]) / 2 - b0[0]) * 0.34,
                      b0[1] + ((a0[1] + c0[1]) / 2 - b0[1]) * 0.34];
          }
          pts = nxt;
        }
        return pts;
      });
    });

    /* WHICH PIECES SHARE GROUND.
       The old test keyed on a piece's two ends plus its middle point,
       rounded. Two passes of the SAME run that get clipped a few metres
       differently then produced different keys, each a group of one, so both
       drew in lane 0 and sat exactly on top of each other: Northface Catwalk
       (top) is skied twice in a day and showed up once, while the bottom
       catwalk and Riva Ridge next to it, clipped identically both times,
       fanned out properly. He caught it: "North Face Catwalk and Riva Ridge
       lower are highlighted twice. But not North Face Catwalk upper."
       So sharing ground is now measured as ground: the cells each piece
       passes through, grouped when they overlap. */
    var CELL = 0.00022; /* about 19 m */
    function cellsOf(line) {
      var s = {}, i, t;
      function add(x, y) { s[Math.round(x / CELL) + ',' + Math.round(y / CELL)] = 1; }
      for (i = 0; i < line.length; i++) {
        add(line[i][0], line[i][1]);
        if (i) {
          var a = line[i - 1], b = line[i];
          var n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / (CELL * 0.5));
          for (t = 1; t < n; t++) add(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n);
        }
      }
      return s;
    }
    var items = [];
    steps.forEach(function (st, i) {
      st.lines.forEach(function (line, j) {
        var m = cellsOf(line);
        items.push({i: i, j: j, cells: m, keys: Object.keys(m)});
      });
    });
    function shares(a, b) {
      var hit = 0, x;
      for (x = 0; x < a.keys.length; x++) if (b.cells[a.keys[x]]) hit++;
      return hit / Math.max(1, Math.min(a.keys.length, b.keys.length));
    }
    var par = items.map(function (_, i) { return i; });
    function find(x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }
    for (var ia = 0; ia < items.length; ia++) {
      for (var ib = ia + 1; ib < items.length; ib++) {
        if (shares(items[ia], items[ib]) >= 0.6) {
          var ra = find(ia), rb = find(ib);
          if (ra !== rb) par[ra] = rb;
        }
      }
    }
    var groups = {};
    items.forEach(function (it, idx) { var r = find(idx); (groups[r] = groups[r] || []).push(idx); });
    var lane = {};
    Object.keys(groups).forEach(function (r) {
      groups[r].forEach(function (idx, p) {
        lane[items[idx].i + ':' + items[idx].j] = {k: groups[r].length, pass: p};
      });
    });

    steps.forEach(function (st, i) {
      var nm = st.kind === 'lift' ? (M_liftName(st.key) || '').toUpperCase() : st.key;
      var tag = (i + 1) + '  ' + nm;
      st.lines.forEach(function (line, j) {
        var ln = lane[i + ':' + j] || {k: 1, pass: 0};
        var k = ln.k, pass = ln.pass;
        var w = passWidth(k);
        /* tighter lanes: he wants them stacked narrowly but still apart */
        var off = k > 1 ? (pass - (k - 1) / 2) * (w * 0.62) : 0;
        out.push({type: 'Feature',
          geometry: {type: 'LineString', coordinates: line},
          properties: {kind: st.kind, col: stepColour(st.lap, laps, st.within),
                       off: off, w: w, lap: st.lap, step: i + 1, nm: st.key, origin: st.kind === 'lift' ? 'lift' : 'mainline',
                       label: j === 0 ? tag : ''}});
      });
    });
    tipExtra.forEach(function (e) {
      out.push({type: 'Feature',
        geometry: {type: 'LineString', coordinates: e.line},
        properties: {kind: 'run', col: stepColour(e.st.lap, laps, e.st.within),
                     off: 0, w: passWidth(), lap: e.st.lap, step: 0, nm: e.st.key, origin: 'tip', label: ''}});
    });
    /* B98b: AND THE JOIN THAT THE TRIM LEFT BEHIND GOES WITH IT.
       Trimming the overshoot above moves where the run ends, but the join
       piece had already been worked out from the old end, so an 11 m stub
       was left floating at the handover, pointing back the way the road
       came. A join whose start no longer sits on its own step's line is a
       leftover, and it goes. */
    (function () {
      var ownPts = {};
      out.forEach(function (f) {
        var p = f.properties;
        if (!p || p.origin !== 'mainline' || p.step === undefined) return;
        (ownPts[p.lap + ':' + p.step] = ownPts[p.lap + ':' + p.step] || [])
          .push.apply(ownPts[p.lap + ':' + p.step], f.geometry.coordinates);
      });
      out = out.filter(function (f) {
        var p = f.properties;
        if (!p || p.origin !== 'bridge') return true;
        if (!TRIMMED98[p.lap + ':' + p.step]) return true;   /* only where the trim moved the end */
        var mine = ownPts[p.lap + ':' + p.step];
        if (!mine || !mine.length) return true;
        var a = f.geometry.coordinates[0], best = Infinity, q;
        for (q = 0; q < mine.length; q++) {
          var dd = d2(a, mine[q]);
          if (dd < best) best = dd;
        }
        return Math.sqrt(best) <= 4;
      });
    })();

    /* B99c: A RUN SITS ON ITS OWN LINE.
       He painted green straight down the thin grey line under the route and
       said use that one. That grey line IS Bear Tree; the route was drawn a
       few metres to the west of it, because the stretch added at the
       handover got eased and smoothed along with everything else and drifted
       off. Smoothing is for corners the data does not have, not for moving a
       run off the line it is. So after all the smoothing, the opening of
       each run is put back on its own points wherever it has wandered only a
       few metres - close enough that it is the same line, not a different
       one. */
    (function () {
      out.forEach(function (f) {
        var p = f.properties;
        if (!p || p.kind !== 'run' || p.origin !== 'mainline' || !p.nm) return;
        var geo = runsBy[p.nm];
        if (!geo || !geo.length) return;
        var l = f.geometry.coordinates, run = 0, q;
        for (q = 0; q < l.length && run <= 90; q++) {
          if (q) run += Math.sqrt(d2(l[q - 1], l[q]));
          var bestOn = null, gz;
          for (gz = 0; gz < geo.length; gz++) {
            var on = nearOn(geo[gz], l[q]);
            if (on && (!bestOn || on.dist < bestOn.dist)) bestOn = on;
          }
          if (bestOn && Math.sqrt(bestOn.dist) <= 8 && bestOn.pt) l[q] = bestOn.pt;
        }
      });
    })();

    /* B67: AND THE JOINS GET SMOOTHED TOO.
       The easing ran on the runs themselves but not on the join lines the
       map draws between one step and the next, and those are where the hard
       corners were: the two right angles he circled below the Avanti unload
       are joins, not runs. His words: "It isn't reaching two lines." Every
       drawn piece of a route now gets the same treatment. Lift lines are
       left alone, because a terminal really does turn. */
    /* B76: OFF A LIFT YOU SET OFF DOWN THE RUN, NOT BACKWARDS.
       Getting off chair 12 onto Gopher Hill, the first 26 m were drawn
       heading one way and the next 25 m came straight back over them, so the
       line left the unload, stopped, and doubled back. He drew over it twice
       asking for the top of that run tidied. A piece that short, pointing
       the opposite way to the piece that follows it out of the same step,
       is the drawing changing its mind, and it goes. */
    (function () {
      var byStep = {};
      out.forEach(function (f) {
        var p = f.properties;
        if (!p || p.kind !== 'run' || p.step === undefined) return;
        (byStep[p.step] = byStep[p.step] || []).push(f);
      });
      var drop = [];
      function elbow(A, B) {
        var a = A.geometry.coordinates, b = B.geometry.coordinates;
        if (a.length < 2 || b.length < 2) return false;
        var alen = 0, q;
        for (q = 0; q < a.length - 1; q++) alen += Math.sqrt(d2(a[q], a[q + 1]));
        if (alen > 70) return false;
        if (Math.sqrt(d2(a[a.length - 1], b[0])) > 15) return false;
        var mx = Math.cos(a[0][1] * Math.PI / 180);
        var ux = (a[a.length - 1][0] - a[0][0]) * mx, uy = a[a.length - 1][1] - a[0][1];
        var vx = (b[b.length - 1][0] - b[0][0]) * mx, vy = b[b.length - 1][1] - b[0][1];
        var nu = Math.hypot(ux, uy), nv = Math.hypot(vx, vy);
        if (!nu || !nv) return false;
        /* anything past a right angle is the line changing its mind, not a turn */
        return (ux * vx + uy * vy) / (nu * nv) < -0.08;
      }
      Object.keys(byStep).forEach(function (k) {
        var fs2 = byStep[k];
        if (fs2.length < 2) return;
        var pair = elbow(fs2[0], fs2[1]) ? [fs2[0], fs2[1]]
                 : elbow(fs2[1], fs2[0]) ? [fs2[1], fs2[0]] : null;
        if (!pair) return;
        /* keep the start where it was: the surviving piece picks up the
           dropped piece's first point, so the run still leaves the unload */
        var head = pair[0].geometry.coordinates[0];
        var keep = pair[1].geometry.coordinates;
        if (Math.sqrt(d2(head, keep[0])) > 4) keep.unshift(head);
        drop.push(pair[0]);
      });
      if (drop.length) out = out.filter(function (f) { return drop.indexOf(f) < 0; });
    })();

    out.forEach(function (f) {
      if (!f.properties || f.properties.kind !== 'run') return;
      var l = f.geometry && f.geometry.coordinates;
      /* B67: a join is often only three or four points long, and the skip at
         five points is exactly why the two he circled never got eased. */
      if (!l || l.length < 3) return;
      /* B73: DROP THE SUB-METRE ZIGZAGS.
         The Meadows turned 125 deg between two legs a metre long. Nobody
         sees a metre, but the easing below barely moves a point whose
         neighbours are that close, so the kink survived every pass and sat
         in the data. A hard turn over two very short legs is noise in the
         survey, not a corner of the run, and the point goes. */
      var zz = true, zp;
      while (zz && l.length > 3) {
        zz = false;
        for (zp = 1; zp < l.length - 1; zp++) {
          var e1 = Math.sqrt(d2(l[zp - 1], l[zp])), e2 = Math.sqrt(d2(l[zp], l[zp + 1]));
          if (e1 > 4 || e2 > 4) continue;
          var z1x = l[zp][0] - l[zp - 1][0], z1y = l[zp][1] - l[zp - 1][1];
          var z2x = l[zp + 1][0] - l[zp][0], z2y = l[zp + 1][1] - l[zp][1];
          var zn1 = Math.hypot(z1x, z1y), zn2 = Math.hypot(z2x, z2y);
          if (!zn1 || !zn2) continue;
          if ((z1x * z2x + z1y * z2y) / (zn1 * zn2) < 0.5) { l.splice(zp, 1); zz = true; break; }
        }
      }
      if (l.length < 3) return;
      var pts = l.map(function (p) { return [p[0], p[1]]; }), r, i;
      for (r = 0; r < 8; r++) {
        var nxt = pts.map(function (p) { return [p[0], p[1]]; });
        for (i = 1; i < pts.length - 1; i++) {
          var a0 = pts[i - 1], b0 = pts[i], c0 = pts[i + 1];
          var ax = (b0[0] - a0[0]) * 85600, ay = (b0[1] - a0[1]) * 111000;
          var bx = (c0[0] - b0[0]) * 85600, by = (c0[1] - b0[1]) * 111000;
          var na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
          if (!na || !nb) continue;
          if ((ax * bx + ay * by) / (na * nb) > 0.985) continue;
          nxt[i] = [b0[0] + ((a0[0] + c0[0]) / 2 - b0[0]) * 0.34,
                    b0[1] + ((a0[1] + c0[1]) / 2 - b0[1]) * 0.34];
        }
        pts = nxt;
      }
      f.geometry.coordinates = pts;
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
    var fc = routeFeatures();
    map.getSource('route').setData(fc);
    LAST = fc;
    buildLapChips();
    applyLapFilter();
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
