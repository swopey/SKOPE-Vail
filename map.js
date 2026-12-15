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
        style: {version: 8, sources: {}, layers: [
          {id: 'bg', type: 'background', paint: {'background-color': '#0E1117'}}]},
        center: [-106.3742, 39.6061], zoom: 15.2, pitch: 62, bearing: 0
      });
      map.on('load', function () {
        map.addSource('sat', {type: 'raster', tileSize: 256, tiles: [
          'https://api.mapbox.com/styles/v1/mapbox/satellite-v9/tiles/256/{z}/{x}/{y}@2x?access_token=' + token]});
        map.addLayer({id: 'sat', type: 'raster', source: 'sat'});
        map.addSource('route', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
        map.addLayer({id: 'route-case', type: 'line', source: 'route',
          layout: {'line-cap': 'round', 'line-join': 'round'},
          paint: {'line-color': '#0E1117', 'line-width': 9, 'line-opacity': .55}});
        map.addLayer({id: 'route-line', type: 'line', source: 'route',
          layout: {'line-cap': 'round', 'line-join': 'round'},
          paint: {'line-color': '#CE8B71', 'line-width': 5}});
        /* the drawn mountain, so the day can be laid on top of it */
        fetch('vail-lines.geojson').then(function (r) { return r.json(); })
          .then(function (j) { LINES = j; drawRoute(); if (away || !dot) frameRoute(false); })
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
  function routeFeatures() {
    if (!plan || !LINES) return {type: 'FeatureCollection', features: []};
    var byName = {};
    LINES.features.forEach(function (f) {
      var n = f.properties && f.properties.n;
      if (!n) return;
      (byName[n] = byName[n] || []).push(f);
    });
    var out = [];
    plan.rows.forEach(function (r) {
      if (r.kind !== 'ski' || !r.runs) return;
      r.runs.forEach(function (run) {
        (byName[run] || []).forEach(function (f) { out.push(f); });
      });
    });
    return {type: 'FeatureCollection', features: out};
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
