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
  var map = null, me = null, ready = false, marks = null;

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
    fetch('skope-marks.json?v=2').then(function (r) { return r.json(); })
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
      el.style.cssText = 'position:absolute;left:12px;right:12px;bottom:12px;' +
        'z-index:9;background:rgba(46,42,68,.93);color:#fff;border-radius:13px;' +
        'padding:11px 14px;font:700 11.5px/1.4 -apple-system,system-ui,sans-serif;' +
        'letter-spacing:.01em';
      h.appendChild(el);
    }
    el.textContent = msg;
  }

  function build() {
    var h = host(); if (!h || ready) return;
    var tk = token();
    if (!tk) { say('No map key saved on this phone yet.'); return; }
    loadGL(function (err) {
      if (err || !root.mapboxgl) { say('Could not load the map library from api.mapbox.com.'); return; }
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
      } catch (e) { el.remove(); say('The map would not start: ' + (e && e.message || e)); return; }

      root.__skmap = map;
      map.on('error', function (e) { if (root.__skdbg) (root.__skerr = root.__skerr || []).push(String(e && e.error && e.error.message || e)); });

      map.on('load', function () {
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
           'tunnel-steps', 'tunnel-pedestrian'].forEach(function (id) {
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
            ['landuse',                'fill-color',       '#F4F3FA'],
            ['national-park',          'fill-color',       '#E9E7F4'],
            ['water',                  'fill-color',       '#C6CBE0'],
            ['waterway',               'line-color',       '#C6CBE0'],
            ['building',               'fill-color',       '#E3E0EF'],
            ['land-structure-polygon', 'fill-color',       '#E7E4F1'],
            ['road-simple',            'line-color',       '#FBFAFE'],
            ['bridge-simple',          'line-color',       '#FBFAFE'],
            ['tunnel-simple',          'line-color',       '#FBFAFE'],
            ['road-rail',              'line-color',       '#D9D5E7']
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
        fetch('vail-lines.geojson?v=2').then(function (r) {
            if (!r.ok) throw new Error('the site returned ' + r.status);
            return r.json();
          })
          .then(function (gj) {
            say(null);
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
            } catch (e) {}

            map.addLayer({ id: 'runs-case', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'run'],
              layout: { 'line-cap': 'round', 'line-join': 'round', 'line-round-limit': 1 },
              paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.9,
                       'line-blur': 0.4,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 16, 8.5] } });

            map.addLayer({ id: 'runs', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'run'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': ['match', ['get', 'd'],
                  'green', '#3F9E62', 'blue', '#3C7CD6',
                  'black', '#343047', 'dblack', '#343047', '#9A96A8'],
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
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 16, 3.4] } });

            /* the lifts sit on top, because a lift is how you get anywhere */
            map.addLayer({ id: 'lifts-case', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'lift'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.95, 'line-blur': 0.4,
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.4, 16, 9] } });

            map.addLayer({ id: 'lifts', type: 'line', source: 'vail',
              filter: ['==', ['get', 'k'], 'lift'],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#C07C60',
                       'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.3, 16, 3 ] } });

            /* his lift NUMBERS, which is how he talks about the mountain */
            map.addLayer({ id: 'liftnum', type: 'symbol', source: 'vail',
              filter: ['all', ['==', ['get', 'k'], 'lift'], ['!=', ['get', 'num'], '']],
              layout: { 'symbol-placement': 'line-center',
                        'text-field': ['get', 'num'],
                        'text-size': 11.5, 'text-allow-overlap': false, 'text-padding': 6,
                        'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'] },
              paint: { 'text-color': '#2E2A44', 'text-halo-color': '#FFFFFF',
                       'text-halo-width': 1.8 } });

            /* run names appear once you are zoomed in enough to care */
            map.addLayer({ id: 'runname', type: 'symbol', source: 'vail',
              minzoom: 13.6,
              filter: ['all', ['==', ['get', 'k'], 'run'], ['!=', ['get', 'n'], '']],
              layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'],
                        'text-size': 10, 'text-max-angle': 32,
                        'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'] },
              /* The halo is blurred on purpose. A crisp halo paints the SPACE
                 between two words as a visible dot, so every run read as
                 "Deuces-Wild". Softening the halo kills the dot and still
                 keeps the name legible where it crosses a line. */
              paint: { 'text-color': '#2E2A44', 'text-halo-color': '#FFFFFF',
                       'text-halo-width': 1.5, 'text-halo-blur': 1.6 } });

            /* tapping a run or a lift opens his own sheet for it */
            ['runs', 'lifts'].forEach(function (id) {
              map.on('click', id, function (e) {
                var p = e.features[0].properties;
                if (p.pod && root.mtSheet) { try { root.mtSheet(p.pod); } catch (x) {} }
                else if (p.n && root.mtRunSheet) { try { root.mtRunSheet(p.n); } catch (x) {} }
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
        fetchMarks(function (list) {
          if (!list) return;
          list.forEach(function (m) {
            var d = document.createElement('div');
            d.className = 'mtn-pin mtn-' + (m.c || 'other');
            d.innerHTML = '<s></s><b>' + m.n + '</b>';
            d.title = m.note || '';
            new root.mapboxgl.Marker({ element: d, anchor: 'bottom' })
              .setLngLat([m.lon, m.lat]).addTo(map);
          });
        });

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
                  live: function () { return ready; } };
})(window);
