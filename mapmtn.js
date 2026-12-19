/*
  THE MOUNTAIN MAP.

  Honest limits, stated here rather than hidden:
  1. Map tiles come from api.mapbox.com. A published artifact frame blocks
     that, so the real map only draws from his own site. Off-site, the
     placeholder grid he already had stays exactly as it was.
  2. The token is pasted once on the phone and lives in localStorage under
     'skope-mapbox-token'. It is never written into any file in this build.
*/
(function (root) {
  'use strict';
  var KEY = 'skope-mapbox-token';
  var map = null, me = null, ready = false, marks = null, building = false;
  var lightFn = function () {};
  var showFn = function () {};
  var fromMap = false;

  function token() {
    try {
      var q = new URLSearchParams(location.search).get('token');
      if (q) { localStorage.setItem(KEY, q); return q; }
      return localStorage.getItem(KEY) || '';
    } catch (e) { return ''; }
  }

  /* Vail, framed so the front side and the back bowls both sit in view. */
  /* Framed on the SKI AREA, not the valley. The first framing sat so far
     back that the interstate and the town took half the screen and the
     runs were a thumbnail. This fills the view with the mountain:
     Vail Village and Lionshead along the bottom, the Back Bowls over the
     ridge, tilted enough to read the terrain without losing the map. */
  var HOME = { center: [-106.3560, 39.6085], zoom: 12.45, pitch: 40, bearing: 6 };

  function loadGL(cb) {
    if (root.mapboxgl) return cb();
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://api.mapbox.com/mapbox-gl-js/v3.6.0/mapbox-gl.css';
    document.head.appendChild(css);
    var s = document.createElement('script');
    s.src = 'https://api.mapbox.com/mapbox-gl-js/v3.6.0/mapbox-gl.js';
    s.onload = cb;
    s.onerror = function () { cb(new Error('mapbox-gl did not load')); };
    document.head.appendChild(s);
  }

  function host() { return document.querySelector('.mtsc .mtmap'); }

  /* the pin card, in the app's own shapes rather than Mapbox's default */
  function popCss() {
    if (document.getElementById('mtn-pop-css')) return;
    var st = document.createElement('style');
    st.id = 'mtn-pop-css';
    st.textContent =
      '.mtn-pop .mapboxgl-popup-content{border-radius:15px;padding:12px 14px;' +
      'box-shadow:0 1px 2px rgba(45,42,69,.07),0 6px 18px rgba(45,42,69,.12);' +
      'background:#fff}' +
      '.mtn-pop .mapboxgl-popup-content b{display:block;font-size:12px;' +
      'font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#2E2A44}' +
      '.mtn-pop .mapboxgl-popup-content span{display:block;margin-top:5px;' +
      'font-size:12px;font-weight:600;line-height:1.4;color:rgba(46,42,68,.62)}' +
      '.mtn-pop .mapboxgl-popup-tip{border-top-color:#fff;border-bottom-color:#fff}' +
      /* HIS PINS ARE NOT LIFTS. They were wearing the same orange dot the
         chairlifts wear, which made a lunch stop read like a chair. The dot
         goes; the name pill is the pin. */
      '.mtsc .mtmap .mtn-pin s{display:none !important}' +
      '.mtsc .mtmap .mtn-pin b{color:#2E2A44;background:#fff}' +
      /* and they stay out of the way until you are actually zoomed in */
      '.mtsc .mtmap.mtn-far .mtn-pin{display:none}';
    document.head.appendChild(st);
  }

  /* The placeholder is his. It is not deleted, only hidden while a real map
     is showing, so every failure path falls back to what he already had. */
  function hidePlaceholder(on) {
    var h = host(); if (!h) return;
    [].forEach.call(h.children, function (c) {
      if (c.id === 'mtn-gl') return;
      c.style.visibility = on ? 'hidden' : '';
    });
  }

  function fetchMarks(cb) {
    if (marks) return cb(marks);
    fetch('skope-marks.json').then(function (r) { return r.json(); })
      .then(function (j) { marks = j; cb(j); })
      .catch(function () { cb(null); });
  }

  /* WHEN THE MAP CANNOT START, SAY SO ON THE SCREEN. Every failure used to
     be silent: the placeholder grid stayed up and there was no way to tell
     a missing key from a missing file. */
  function say(msg) {
    var h = host(); if (!h) return;
    var el = document.getElementById('mtn-say');
    if (!msg) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'mtn-say';
      /* It sat at the bottom, behind the sheet and the tab bar, where he
         only saw a dark edge and could never read what it said. Now it sits
         at the top of the map, under VAIL. */
      el.style.cssText = 'position:absolute;left:12px;right:12px;top:64px;' +
        'z-index:9;background:rgba(46,42,68,.93);color:#fff;border-radius:13px;' +
        'padding:11px 14px;font:700 11.5px/1.4 -apple-system,system-ui,sans-serif;' +
        'letter-spacing:.01em';
      h.appendChild(el);
    }
    el.textContent = msg;
  }

  /* THE KEY BOX. Safari keeps the saved map key per browser, and it can
     lose it (a new tab group, private browsing, or Safari clearing site
     data). The planner map already asked for it again; this tab only said
     "no key" and stopped. Now it asks right here, same as the planner, and
     the key is saved on the phone only, never in a file. */
  function askKey(h) {
    say(null);
    if (document.getElementById('mtn-key')) return;
    var box = document.createElement('div');
    box.id = 'mtn-key';
    box.style.cssText = 'position:absolute;left:12px;right:12px;top:64px;z-index:9;' +
      'background:rgba(46,42,68,.95);color:#fff;border-radius:13px;padding:14px;' +
      'font:600 12px/1.45 -apple-system,system-ui,sans-serif';
    box.innerHTML = '<div style="margin-bottom:8px">Paste your Mapbox key to show the mountain. It stays on this phone.</div>' +
      '<input id="mtn-key-in" autocomplete="off" autocapitalize="off" spellcheck="false" ' +
      'style="width:100%;box-sizing:border-box;padding:11px;border-radius:9px;border:1px solid rgba(255,255,255,.25);' +
      'background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:16px">' +
      '<button id="mtn-key-go" style="margin-top:9px;width:100%;padding:11px;border:0;border-radius:9px;' +
      'background:#fff;color:#2E2A44;font:800 11px -apple-system,system-ui,sans-serif;letter-spacing:.12em">SAVE</button>';
    h.appendChild(box);
    document.getElementById('mtn-key-go').onclick = function () {
      var v = document.getElementById('mtn-key-in').value.trim();
      if (!v) return;
      try { localStorage.setItem(KEY, v); } catch (e) {}
      box.remove();
      build();
    };
  }

  function build() {
    /* ONE MAP, NOT TWO. Opening the tab called this twice before the first
       map had finished loading, so two maps were made on top of each other.
       The one on top never got his lines or the lavender, and the second
       tried to add the lines twice ("already a source with ID vail"). */
    var h = host(); if (!h || ready || building) return;
    var tk = token();
    if (!tk) {
      /* FIRST ASK CLOUDFLARE. The key is kept in the site's settings there,
         so a phone that lost it gets it back on its own. The box below is
         only the fallback if that is not set up. */
      if (!build._asked) {
        build._asked = true;
        building = true;
        fetch('/token', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; })
          .catch(function () { return ''; })
          .then(function (t) {
            building = false;
            t = (t || '').trim();
            if (/^pk\./.test(t)) { try { localStorage.setItem(KEY, t); } catch (e) {} build(); }
            else askKey(h);
          });
        return;
      }
      askKey(h); return;
    }
    var ask = document.getElementById('mtn-key'); if (ask) ask.remove();
    building = true;
    loadGL(function (err) {
      if (err || !root.mapboxgl) { building = false; say('Could not load the map library from api.mapbox.com.'); return; }
      var old = document.getElementById('mtn-gl'); if (old) old.remove();
      var el = document.createElement('div');
      el.id = 'mtn-gl';
      /* touch-action:none so a drag on the map pans the map instead of
         scrolling the sheet behind it, which made the map feel frozen. */
      el.style.cssText = 'position:absolute;inset:0;z-index:0;touch-action:none';
      h.insertBefore(el, h.firstChild);
      root.mapboxgl.accessToken = tk;
      try {
        map = new root.mapboxgl.Map({
          container: el,
          style: 'mapbox://styles/mapbox/light-v11',
          center: HOME.center, zoom: HOME.zoom,
          pitch: HOME.pitch, bearing: HOME.bearing,
          attributionControl: true,
          /* only when a test harness asks: WebGL throws its back buffer away
             after each frame, so a screenshot tool grabs a stale or empty
             frame unless it is kept. Off in his build, where it costs
             memory for nothing. */
          preserveDrawingBuffer: !!root.__skdbg
        });
      } catch (e) { el.remove(); building = false; say('The map would not start: ' + (e && e.message || e)); return; }

      root.__skmap = map;
      map.on('error', function (e) { if (root.__skdbg) (root.__skerr = root.__skerr || []).push(String(e && e.error && e.error.message || e)); });

      var thisMap = map;
      map.on('load', function () {
        if (map !== thisMap) return;
        ready = true;
        hidePlaceholder(true);

        /* the terrain, because a ski map without relief is a street map */
        try {
          map.addSource('dem', {
            type: 'raster-dem',
            url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
            tileSize: 512, maxzoom: 14
          });
          map.setTerrain({ source: 'dem', exaggeration: 1.35 });
          /* RELIEF IN HIS COLOURS. Shading the snow the way late light does
             on the hill: cool violet in the shadows, white on the lit side.
             It sits under his run lines, never over them. */
          map.addLayer({ id: 'relief', type: 'hillshade', source: 'dem',
            paint: { 'hillshade-exaggeration': 0.18,
                     'hillshade-shadow-color': '#A7A2C8',
                     'hillshade-highlight-color': '#FFFFFF',
                     'hillshade-accent-color': '#C0BCD9' } }, 'waterway');
          /* NO FOG. With terrain on and the camera pitched, Mapbox's default
             fog range treats most of the mountain as distant and fades it to
             the fog colour, which washed every run line out to near-white.
             Mapbox was reporting 490 runs and 44 lifts drawn while the screen
             looked empty. The sky stays, the ground does not get faded. */
          map.setFog({ 'horizon-blend': 0.06, color: '#EDEBF4',
                       'high-color': '#CBD8EC', 'space-color': '#E3E0F0',
                       range: [12, 20] });
        } catch (e) {}

        /* THE BASE MAP'S OWN GHOST TRAILS, TURNED OFF. Mapbox draws every
           piste, path and trail it knows about as a faint hairline, so the
           same runs appeared twice: his coloured line, and a pale ghost of
           it underneath. Only his lines belong on this map. */
        try {
          ['road-path-trail', 'road-path-cycleway-piste', 'road-path',
           'road-steps', 'road-pedestrian',
           'bridge-path-trail', 'bridge-path-cycleway-piste', 'bridge-path',
           'bridge-steps', 'bridge-pedestrian',
           'tunnel-path-trail', 'tunnel-path-cycleway-piste', 'tunnel-path',
           'tunnel-steps', 'tunnel-pedestrian',
           /* and the rest of the base map's clutter on the hill: service
              roads, cat tracks, creeks and railways all drew as pale lines
              that read like runs and were not runs. */
           'road-simple', 'bridge-simple', 'tunnel-simple', 'road-rail',
           'bridge-rail', 'bridge-case-simple', 'waterway',
           'land-structure-line', 'aeroway-line'].forEach(function (id) {
            if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
          });
        } catch (e) {}

        /* LAVENDER, THE WAY THE SNOW ACTUALLY LOOKS LATE IN THE DAY.
           Mapbox ships this style near-white, which read as washed out
           against the rest of the app. These are the colours off his own
           dusk photo: violet-blue snow, slate water, nothing pure white. */
        try {
          var SKIN = [
            ['land',                   'background-color', '#EEECF7'],
            ['landuse',                'fill-color',       '#EEECF7'],
            ['national-park',          'fill-color',       '#EEECF7'],
            ['land-structure-polygon', 'fill-color',       '#EAE7F3'],
            ['water',                  'fill-color',       '#C6CBE0'],
            ['building',               'fill-color',       '#E3E0EF']
          ];
          SKIN.forEach(function (s) {
            if (map.getLayer(s[0])) map.setPaintProperty(s[0], s[1], s[2]);
          });
          map.setFog({ 'horizon-blend': 0.06, color: '#EEECF7',
                       'high-color': '#D3DAEA', 'space-color': '#E4E1F0',
                       range: [12, 20] });
        } catch (e) {}

        /* ===== THE MOUNTAIN ITSELF =================================
           327 runs and 30 lift lines, pulled from OpenStreetMap and
           matched against his own lift numbers. Runs are coloured in
           his own language: green, blue, black, double black. */
        say('Loading the mountain…');
        fetch('vail-lines.geojson').then(function (r) {
            if (!r.ok) throw new Error('the site returned ' + r.status);
            return r.json();
          })
          .then(function (gj) {
            say(null);
            var had = map.getSource('vail'); if (had && typeof had.setData === 'function') { had.setData(gj); return; }
            map.addSource('vail', { type: 'geojson', data: gj });

            /* FRAME TO HIS ACTUAL DATA rather than a guessed centre, so the
               front side and the Back Bowls are both on screen whatever the
               phone's shape. */
            try {
              /* Bounds from the LIFTS ONLY. Taking them from every feature
                 let one stray run way out past the resort inflate the box,
                 so the whole ski area sat in the middle third of the screen.
                 The lifts define where the ski area actually is. */
              var bb = [180, 90, -180, -90];
              gj.features.filter(function (f) { return f.properties.k === 'lift'; })
                .forEach(function (f) {
                f.geometry.coordinates.forEach(function (c) {
                  if (c[0] < bb[0]) bb[0] = c[0];
                  if (c[1] < bb[1]) bb[1] = c[1];
                  if (c[0] > bb[2]) bb[2] = c[0];
                  if (c[1] > bb[3]) bb[3] = c[1];
                });
              });
              HOME.bounds = bb; root.__skbb = bb;

              /* A SKIER'S VIEW, fitted. Looking SOUTH from over the village
                 puts Vail Village and Lionshead near the bottom, the summit
                 through the middle and the Back Bowls over the ridge beyond,
                 which is how he thinks about the mountain. fitBounds does the
                 framing with the pitch and bearing applied, so the resort
                 fills the screen instead of sitting in a band. */
              frame(false);
              /* THIS IS A MAP OF VAIL, NOT A MAP OF THE WORLD. Mapbox lets
                 you pinch out to the whole globe and drag off to Kansas,
                 which is useless on a ski day and makes the screen feel
                 broken. The camera is penned into the resort with a small
                 margin, and the zoom is held between "whole mountain" and
                 "one run". */
              try {
                map.setMaxBounds([[bb[0] - 0.016, bb[1] - 0.012],
                                  [bb[2] + 0.016, bb[3] + 0.012]]);
                map.setMinZoom(map.getZoom() - 0.2);
                map.setMaxZoom(17.5);
              } catch (e) {}

            } catch (e) {}

            map.addLayer({ id: 'runs-case', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'run'],
              layout: { 'line-cap': 'round', 'line-join': 'round', 'line-round-limit': 1 },
              paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.45,
                       'line-blur': 0.5,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.2, 16, 7] } });

            map.addLayer({ id: 'runs', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'run'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': ['match', ['get', 'd'],
                  'green', '#3F9E62', 'blue', '#3C7CD6',
                  'black', '#343047', 'dblack', '#343047', '#9A96A8'],
                /* FADED ON PURPOSE. 367 runs at full strength is an assault.
                   The map is a calm field you read, and the thing you tap, or
                   the day you are skiing, is what lights up on top of it. */
                'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.34, 15.5, 0.58],
                'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.1, 16, 3.2]
              } });

            /* DOUBLE BLACKS GET THE DASH, as their own layer. line-dasharray
               is not a data-driven property in Mapbox GL, so asking for it
               with a case expression silently kills the whole layer, which
               is why nothing drew the first time. */
            map.addLayer({ id: 'runs-dbl', type: 'line', source: 'vail',
              filter: ['all', ['==', ['get', 'k'], 'run'], ['==', ['get', 'd'], 'dblack']],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#343047', 'line-dasharray': [1.6, 1.3],
                       'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.34, 15.5, 0.58],
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 16, 3.4] } });

            /* the lifts sit on top, because a lift is how you get anywhere */
            map.addLayer({ id: 'lifts-case', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'lift'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.6, 'line-blur': 0.4,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.2, 16, 8] } });

            map.addLayer({ id: 'lifts', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'lift'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              /* THE SAME ORANGE AS THE REST OF THE APP, not a darker cousin
                 of it. Lifts stay the strongest thing on the map because a
                 lift is how you get anywhere. */
              paint: { 'line-color': '#CE8B71', 'line-opacity': 0.82,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 3.2 ] } });

            /* ===== WHAT IS LIT ========================================
               Two layers that draw nothing until something is chosen: the
               run or lift he taps, or every leg of the SKOPE he is skiing.
               They sit above the faded field at full strength. */
            map.addLayer({ id: 'lit-case', type: 'line', source: 'vail',
              filter: ['in', ['get', 'n'], ['literal', []]],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.95,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 13] } });

            map.addLayer({ id: 'lit', type: 'line', source: 'vail',
              filter: ['in', ['get', 'n'], ['literal', []]],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': ['case', ['==', ['get', 'k'], 'lift'], '#CE8B71',
                  ['match', ['get', 'd'],
                    'green', '#3F9E62', 'blue', '#3C7CD6',
                    'black', '#343047', 'dblack', '#343047', '#6B6786']],
                'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 16, 6]
              } });

            /* his lift NUMBERS, which is how he talks about the mountain */
            map.addLayer({ id: 'liftnum', type: 'symbol', source: 'vail',
              filter: ['all', ['==', ['get', 'k'], 'lift'], ['!=', ['get', 'num'], '']],
              layout: { 'symbol-placement': 'line-center',
                        /* ZOOMED OUT it is just "#9", because that is how he
                           talks about lifts and anything longer is clutter at
                           that size. ZOOMED IN it becomes "Sun Up Express #9",
                           because by then there is room and a stranger needs
                           the name. */
                        'text-field': ['step', ['zoom'],
                                       ['get', 'num'], 14.2,
                                       ['case', ['has', 'n'],
                                        ['concat', ['get', 'n'], '  ', ['get', 'num']],
                                        ['get', 'num']]],
                        'text-size': 11.5, 'text-allow-overlap': false, 'text-padding': 6,
                        /* the app's own typeface, not Mapbox's */
                        'text-font': ['Montserrat ExtraBold', 'Arial Unicode MS Bold'] },
              paint: { 'text-color': '#2E2A44', 'text-halo-color': '#FFFFFF',
                       'text-halo-width': 1.8 } });

            /* run names appear once you are zoomed in enough to care */
            map.addLayer({ id: 'runname', type: 'symbol', source: 'vail',
              minzoom: 14.2,
              filter: ['all', ['==', ['get', 'k'], 'run'], ['!=', ['get', 'n'], '']],
              layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'],
                        'text-size': 10, 'text-max-angle': 32,
                        'text-font': ['Montserrat SemiBold', 'Arial Unicode MS Regular'] },
              /* The halo is blurred on purpose. A crisp halo paints the SPACE
                 between two words as a visible dot, so every run read as
                 "Deuces-Wild". Softening the halo kills the dot and still
                 keeps the name legible where it crosses a line. */
              paint: { 'text-color': '#2E2A44', 'text-halo-color': '#FFFFFF',
                       'text-halo-width': 1.5, 'text-halo-blur': 1.6 } });

            /* A 2px LINE IS NOT A TAP TARGET. Each line gets an invisible
               fat twin so a thumb can land anywhere near it. */
            ['runs', 'lifts'].forEach(function (id) {
              map.addLayer({ id: id + '-hit', type: 'line', source: 'vail',
                filter: ['==', ['get', 'k'], id === 'runs' ? 'run' : 'lift'],
                layout: { 'line-cap': 'round', 'line-join': 'round' },
                paint: { 'line-color': '#000000', 'line-opacity': 0,
                         'line-width': 20 } });
            });

            /* THE RUN NAMES IN THE MAP DATA CAME FROM OPENSTREETMAP and his
               own run list spells some of them differently ("Deuces Wild" /
               "Deuce's Wild"), so the two are matched on letters alone. */
            function flat(x) {
              x = String(x || '').toLowerCase()
                   .replace(/\(.*?\)/g, '')          /* "(top)", "(bottom)" */
                   .split(/\s[-\u2013]\s/)[0]         /* "Cloud 9 - Lower"   */
                   .replace(/\b(south|s\.)\b/g, 's')
                   .replace(/\b(north|n\.)\b/g, 'n')
                   .replace(/\b(east|e\.)\b/g, 'e')
                   .replace(/\b(west|w\.)\b/g, 'w')
                   .replace(/\b(the|and|a)\b/g, '')
                   .replace(/glades\b/g, 'glade');
              return x.replace(/[^a-z0-9]/g, '');
            }
            var RUNKEY = {};
            try {
              Object.keys(root.MT_RUNKEY || {}).forEach(function (nm) {
                if (!RUNKEY[flat(nm)]) RUNKEY[flat(nm)] = root.MT_RUNKEY[nm];
              });
            } catch (e) {}

            map.on('click', function (e) {
              var f = map.queryRenderedFeatures(e.point, { layers: ['runs-hit', 'lifts-hit'] });
              if (!f.length) lightFn(null);
            });

            /* light(names) is what the rest of the app calls: one name to
               light what he tapped, the whole list to light the day he is
               skiing, nothing to put the map back to calm. */
            lightFn = function (names) {
              var list = names == null ? [] : (names.push ? names : [names]);
              try {
                ['lit', 'lit-case'].forEach(function (id) {
                  if (map.getLayer(id)) {
                    map.setFilter(id, ['in', ['get', 'n'], ['literal', list]]);
                  }
                });
              } catch (x) {}
            };

            /* ===== THE LIST AND THE MAP ARE ONE THING ==================
               Tapping GONDOLA ONE in his Search Vail list should move the
               map to Gondola One and light it, and the same for a trail.
               He already has one function that opens a card, mtSheet, so
               rather than ask every list in the app to learn about the map,
               the map wraps that one function. Nothing else has to change. */
            var BYPOD = {}, BYNAME = {};
            (gj.features || []).forEach(function (f) {
              var p = f.properties || {};
              if (p.pod) (BYPOD[p.pod] = BYPOD[p.pod] || []).push(f);
              if (p.n) (BYNAME[flat(p.n)] = BYNAME[flat(p.n)] || []).push(f);
            });
            var NAMEOF = {};
            try {
              Object.keys(root.MT_RUNKEY || {}).forEach(function (nm) {
                NAMEOF[root.MT_RUNKEY[nm]] = nm;
              });
            } catch (e) {}

            showFn = function (kind) {
              if (!kind) return;
              var feats = BYPOD[kind];
              if (!feats && /^r\d+$/.test(kind) && NAMEOF[kind]) {
                feats = BYNAME[flat(NAMEOF[kind])];
              }
              if (!feats || !feats.length) return;
              var bb = [999, 999, -999, -999], names = [];
              feats.forEach(function (f) {
                if (f.properties.n) names.push(f.properties.n);
                f.geometry.coordinates.forEach(function (c) {
                  if (c[0] < bb[0]) bb[0] = c[0];
                  if (c[1] < bb[1]) bb[1] = c[1];
                  if (c[0] > bb[2]) bb[2] = c[0];
                  if (c[1] > bb[3]) bb[3] = c[1];
                });
              });
              lightFn(names);
              if (fromMap) return;          /* already looking at it */
              try {
                map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]],
                  { padding: { top: 90, bottom: 320, left: 50, right: 50 },
                    maxZoom: 15.6, duration: 700 });
              } catch (e) {}
            };

            /* wrap his own card opener, once */
            try {
              if (!root.__skHook && typeof root.mtSheet === 'function') {
                var orig = root.mtSheet;
                root.mtSheet = function (kind) {
                  try { showFn(kind); } catch (e) {}
                  return orig.apply(this, arguments);
                };
                root.__skHook = true;
              }
            } catch (e) {}

            /* tapping a run or a lift opens his own sheet for it */
            ['runs-hit', 'lifts-hit'].forEach(function (id) {
              map.on('click', id, function (e) {
                var p = e.features[0].properties;
                lightFn(p.n || []);
                if (!root.mtSheet) return;
                fromMap = true;             /* do not fly to what he just tapped */
                try {
                  if (p.pod) root.mtSheet(p.pod);
                  else if (p.n && RUNKEY[flat(p.n)]) root.mtSheet(RUNKEY[flat(p.n)]);
                } catch (x) {}
                fromMap = false;
              });
              map.on('mouseenter', id, function () { map.getCanvas().style.cursor = 'pointer'; });
              map.on('mouseleave', id, function () { map.getCanvas().style.cursor = ''; });
            });
          }).catch(function (e) {
            say('The lift and run lines did not load. vail-lines.geojson is ' +
                'missing from the site, or came back broken. (' +
                (e && e.message || e) + ')');
          });

        /* his own pins: lodges, overlooks, the places he named himself */
        popCss();
        fetchMarks(function (list) {
          if (!list) return;
          list.forEach(function (m) {
            var d = document.createElement('div');
            d.className = 'mtn-pin mtn-' + (m.c || 'other');
            d.innerHTML = '<s></s><b>' + m.n + '</b>';
            d.title = m.note || '';
            /* tapping a pin says what the place is, in his own words */
            var pop = new root.mapboxgl.Popup({ offset: 16, closeButton: false,
              maxWidth: '240px', className: 'mtn-pop' })
              .setHTML('<b>' + m.n + '</b>' + (m.note ? '<span>' + m.note + '</span>' : ''));
            new root.mapboxgl.Marker({ element: d, anchor: 'bottom' })
              .setLngLat([m.lon, m.lat]).setPopup(pop).addTo(map);
          });
        });

        /* pins hold off until you are in close, the way the run names do */
        try {
          var hostEl = host();
          var far = function () {
            if (hostEl) hostEl.classList.toggle('mtn-far', map.getZoom() < 13.6);
          };
          map.on('zoom', far); far();
        } catch (e) {}

        /* the live dot with the heading arrow */
        var dot = document.createElement('div');
        dot.className = 'mtn-me';
        dot.innerHTML = '<i></i><u></u>';
        me = new root.mapboxgl.Marker({ element: dot }).setLngLat(HOME.center);
      });
    });
  }

  /* HOW FAR OFF THE MOUNTAIN COUNTS AS AWAY. A plan made at home is still
     worth looking at, so the map has to survive being opened from Arkansas.
     40 km clears the whole resort and the valley without reaching anywhere
     else he might plausibly be skiing. */
  var AWAY_KM = 40, away = false, framedAway = false;
  function kmFrom(lon, lat, c) {
    var dx = (lon - c[0]) * 85, dy = (lat - c[1]) * 111;   /* km, close enough */
    return Math.sqrt(dx * dx + dy * dy);
  }
  function nearMountain(lon, lat) {
    return kmFrom(lon, lat, HOME.center) <= AWAY_KM;
  }

  /* the blue dot, the arrow and the map turning with him */
  function follow(lon, lat, heading) {
    if (!ready || !map || !me) return;
    /* OFF THE MOUNTAIN, THE MOUNTAIN WINS. Centring on his real position from
       home flew the camera a thousand miles and left a black screen with one
       dot on it. When he is not there, the dot comes off and the map stays
       framed on Vail so the plan is still readable. */
    if (!nearMountain(lon, lat)) {
      away = true;
      try { me.remove(); } catch (e) {}
      if (!framedAway) { frame(false); framedAway = true; }
      return;
    }
    away = false; framedAway = false;
    me.setLngLat([lon, lat]).addTo(map);
    var el = me.getElement();
    if (typeof heading === 'number' && !isNaN(heading)) {
      el.style.setProperty('--hd', heading + 'deg');
      map.easeTo({ center: [lon, lat], bearing: heading, duration: 600 });
    } else {
      map.easeTo({ center: [lon, lat], duration: 600 });
    }
  }

  /* THE OPENING SHOT. Fitting the bounds WITH a pitch has to zoom out
     far enough that the tilted, receding ground still covers the
     corners, so the whole resort ended up small in an empty frame. The
     opening view is flat and square-on, which is what fills the screen
     and keeps every lift number readable. South is up, so the village
     is at the bottom and the Back Bowls and Blue Sky are over the
     ridge above it, the way he looks at the mountain. Terrain is still
     loaded, so two fingers tilt it into 3D. */
  function frame(animate) {
    if (!map) return;
    var b = HOME.bounds;
    if (!b) { map.easeTo(HOME); return; }
    var cam = map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]],
      { bearing: 182, padding: { top: 64, bottom: 104, left: 14, right: 14 } });
    if (!cam) { map.easeTo(HOME); return; }
    var shot = { center: cam.center, zoom: cam.zoom + 0.08,
                 bearing: 182, pitch: 0 };
    if (animate) map.easeTo(shot); else map.jumpTo(shot);
  }

  function home() { frame(true); }

  /* THE MAP STARTS ITSELF. Hooking a named open-function was brittle,
     because more than one path shows this screen. Watching for the
     screen to actually become visible works no matter how he got there,
     and it stops watching the moment the map is up. */
  function watch() {
    var el = document.querySelector('.mtsc');
    if (el && el.classList.contains('on')) build();
    if (!ready) setTimeout(watch, 400);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(watch, 300); });
  } else { setTimeout(watch, 300); }

  root.MTNMAP = { build: build, follow: follow, home: home,
    away: function () { return away; },
    light: function (names) { lightFn(names); },
    show: function (kind) { showFn(kind); },
                  live: function () { return ready; } };
})(window);
