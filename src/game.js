import * as THREE from 'three';
import {
  START, PLACES, BONUS_PLACES, ALL_PLACES, KIND_META, RIVER, EXTRA_SPOTS, TIME_LABELS,
} from './data.js';
import { segDist } from './routing.js';
import { terrainHeight } from './world.js';
import { audio } from './audio.js';
import { createBikeRig, createWalker } from './bike.js';
import { Crowd, Traffic, Pigeons } from './agents.js';

const TAU = Math.PI * 2;
const FOUND_KEY = 'yatra_clone_found_v1';
const SETTINGS_KEY = 'yatra_clone_settings_v1';
const BOUNDS = { xmin: -4950, xmax: 6900, zmin: -3550, zmax: 5450 };
const VIEW_TEXT = {
  'Golden Buddhas': 'Three gilded Buddhas look out over the ring road. The noise of the city seems to stop at their feet.',
  'Bagmati ghats': 'Below the temple roofs, the Bagmati slips past the ghats and the cremation fires.',
  'Kirtipur viewpoint': 'From the ridge the whole valley opens up: brick roofs, green hills and the white line of the Himalaya.',
};
const HOTSPOT_PROMPT = {
  wheels: 'Turn a prayer wheel',
  lamp: 'Light a butter lamp',
  bell: 'Ring the bell',
  view: 'Take in the view',
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDelta = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
const fmtDist = m => (m < 1000 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

export class Game {
  constructor({ scene, camera, renderer, world }) {
    this.scene = scene; this.camera = camera; this.renderer = renderer; this.world = world;
    this.audio = audio;
    this.places = PLACES; this.bonus = BONUS_PLACES; this.allPlaces = ALL_PLACES; this.river = RIVER;
    this.found = new Set();
    this.settings = { view: 'chase', time: 'gold', traffic: 2, people: 2, falling: true, festive: true, muted: false };
    this._loadSave();

    this.state = 'title';
    this.selfie = false; this.transitioning = false;
    this.time = 0; this.shakeT = 0; this.fallCooldown = 0; this.bumpT = 0; this.stairsHintT = 0;
    this.discoverT = 0; this.shoutCheckT = 0; this.walkStepT = 0; this.walkPhase = 0; this.camYaw = START.yaw;
    this.route = null; this.ribbon = null; this.turnedWheels = new Set(); this.viewSeen = new Set();
    this.lampsLit = 0; this._wheelsDone = false; this._bellOnce = false; this.lampFx = [];
    this.keys = new Set(); this._in = { throttle: 0, brake: 0, steer: 0, boost: false, hard: false, f: false };

    this.player = {
      x: START.x, z: START.z, y: terrainHeight(START.x, START.z), yaw: START.yaw, speed: 0, steer: 0,
      onFoot: false, running: false, falling: false, fallT: 0, fallDur: 1.55, wheelie: 0, stoppie: 0,
      boosting: false, braking: 0, headlightOn: 0.4,
      gear: 1, nextGear: 1, rpm: 620, thr: 0, brk: 0, shift: 0, rev: 0, main: false,
    };
    this.bikePos = { x: START.x, z: START.z, yaw: START.yaw };
    this._colRes = {}; this._trafRes = {};
    this.tmpVec = new THREE.Vector3();
    this.camPos = new THREE.Vector3(); this.lookPos = new THREE.Vector3();
    this._snapCam = true;

    // visuals
    this.bike = createBikeRig(); scene.add(this.bike.root);
    this.walker = createWalker(); scene.add(this.walker.root); this.walker.root.visible = false;
    this.crowd = new Crowd(scene, world);
    this.traffic = new Traffic(scene, world);
    this.pigeons = new Pigeons(scene, world.ctx.pigeonHomes, world);
    this._makeBeacon();

    // apply saved settings
    const s = this.settings;
    if (!['chase', 'first'].includes(s.view)) s.view = 'chase';
    if (!TIME_LABELS[s.time]) s.time = 'gold';
    s.traffic = clamp(+s.traffic || 0, 0, 3); s.people = clamp(+s.people || 0, 0, 3);
    audio.muted = !!s.muted;
    world.setTime(s.time); world.setFestive(!!s.festive);
    this.bike.setView(s.view);
    this.traffic.setDensity(s.traffic); this.crowd.setDensity(s.people);
    this._bindInput();
  }

  attachUI(ui) {
    this.ui = ui;
    ui.syncSettings();
    ui.setRouteHud(null);
    ui.updateHeading(this.player.yaw);
    this._syncVisuals(0);
    this._updateCamera(0.016, true);
  }

  /* ---------- save ---------- */
  _loadSave() {
    try {
      const f = JSON.parse(localStorage.getItem(FOUND_KEY) || '[]');
      if (Array.isArray(f)) for (const id of f) if (ALL_PLACES.some(p => p.id === id)) this.found.add(id);
    } catch (e) { /* ignore */ }
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (s && typeof s === 'object') Object.assign(this.settings, s);
    } catch (e) { /* ignore */ }
  }
  _saveFound() {
    try { localStorage.setItem(FOUND_KEY, JSON.stringify([...this.found])); } catch (e) { /* ignore */ }
  }
  _saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
  }

  /* ---------- input ---------- */
  _bindInput() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const code = e.code;
      const aboutEl = document.getElementById('aboutOverlay');
      const aboutOpen = aboutEl && !aboutEl.classList.contains('hidden');
      if (aboutOpen) {
        if (code === 'Escape' || code === 'Enter') { e.preventDefault(); if (!e.repeat) this.ui.closeAbout(); }
        return;
      }
      if (this.state === 'title') {
        if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) this.startRide(); }
        return;
      }
      if (this.state === 'map') {
        if (code === 'Escape' || code === 'KeyM') { e.preventDefault(); if (!e.repeat) this.closeMap(); }
        return;
      }
      if (this.state === 'paused') {
        if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); if (!e.repeat) this.closePause(); }
        return;
      }
      if (this.state !== 'playing') return;
      if (code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) { if (this.selfie) this.toggleSelfie(false); else this.openPause(); }
        return;
      }
      if (e.repeat) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
        return;
      }
      switch (code) {
        case 'KeyM': e.preventDefault(); if (!this.selfie) this.openMap(); return;
        case 'KeyV': this.cycleView(); return;
        case 'KeyH': this.horn(); return;
        case 'KeyN': this.namaste(); return;
        case 'KeyE': if (!this.selfie) this.toggleFoot(); return;
        case 'KeyR': this.resetToStart(); return;
        case 'KeyG': case 'KeyP': this.toggleSelfie(); return;
        default: break;
      }
      this.keys.add(code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.keys.clear(); if (this.state === 'playing' && !this.selfie && !this.transitioning) this.openPause(); }
    });
    const canvas = document.getElementById('scene');
    if (canvas) canvas.addEventListener('pointerdown', () => { if (this.ui) this.ui.enableTouch && this.ui.enableTouch(); });
  }

  /* ---------- state changes ---------- */
  startRide() {
    if (this.state !== 'title') return;
    audio.init();
    audio.engineStart();
    audio.setAmbient(true);
    this.state = 'playing'; this.selfie = false; this.transitioning = false;
    this.keys.clear();
    if (this.ui) {
      this.ui.setSelfie(false); this.ui.openPauseOverlay && this.ui.closePauseOverlay();
      this.ui.hideTitle(); this.ui.showHud(); this.ui.clearBubbles();
      if (this.ui.map) this.ui.map.hide();
    }
    this._snapCam = true; this.discoverT = 0.08; this.shoutCheckT = 0.2;
    for (const v of this.traffic.vehicles) {
      if (!v.active) continue;
      if (!v.edge || Math.hypot(v.x - this.player.x, v.z - this.player.z) < 26) this.traffic._spawn(v, this.player.x, this.player.z, false);
      if (v.edge) v.g.visible = true;
    }
    document.getElementById('fade').classList.remove('on');
    document.getElementById('pauseOverlay').classList.add('hidden');
  }

  returnToTitle() {
    if (this.ui) this.ui.closePauseOverlay();
    if (this.state === 'map' && this.ui) this.ui.map.hide();
    this.cancelRoute(true);
    this.keys.clear();
    const p = this.player;
    if (p.onFoot) { this.bikePos = { x: p.x, z: p.z, yaw: p.yaw }; p.onFoot = false; }
    p.falling = false; p.fallT = 0; p.speed = 0; p.steer = 0; p.wheelie = 0; p.stoppie = 0; p.boosting = false;
    this.selfie = false; this.transitioning = false;
    document.getElementById('fade').classList.remove('on');
    this.state = 'title';
    if (this.ui) {
      this.ui.setSelfie(false); this.ui.hideHud(); this.ui.showTitle(); this.ui.clearBubbles(); this.ui.setRouteHud(null); this.ui.syncSettings();
    }
    audio.setEngine(0, 0, false, false); audio.setAmbient(false);
    this._snapCam = true;
  }

  openPause() {
    if (this.state !== 'playing' || this.transitioning) return;
    if (this.selfie) this.toggleSelfie(false);
    this.state = 'paused'; this.keys.clear();
    audio.setEngine(0, 0, false, false);
    if (this.ui) this.ui.openPauseOverlay();
  }
  closePause() {
    if (this.state !== 'paused') return;
    this.state = 'playing'; this.keys.clear();
    if (this.ui) this.ui.closePauseOverlay();
    this._snapCam = true;
  }

  openMap() {
    if (this.state !== 'playing' || this.transitioning) return;
    if (this.selfie) this.toggleSelfie(false);
    this.state = 'map'; this.keys.clear();
    audio.setEngine(0, 0, false, false);
    if (this.ui) this.ui.map.show();
  }
  closeMap() {
    if (this.state !== 'map') return;
    this.state = 'playing'; this.keys.clear();
    if (this.ui) { this.ui.map.hide(); this.ui.setPrompt('', ''); }
    this._snapCam = true;
  }

  toggleSelfie(force) {
    if (this.state !== 'playing' || this.transitioning) return;
    const on = typeof force === 'boolean' ? force : !this.selfie;
    if (this.player.falling && on) return;
    this.selfie = on; this.keys.clear();
    if (this.ui) this.ui.setSelfie(on);
    if (on) audio.click();
  }

  /* ---------- settings ---------- */
  setView(v) {
    if (!['chase', 'first'].includes(v)) return;
    this.settings.view = v; this.bike.setView(v);
    this._saveSettings();
    if (this.ui) { this.ui.syncSettings(); if (this.state === 'playing') this.ui.clearBubbles(); }
    this._snapCam = true;
  }
  cycleView() {
    const order = ['chase', 'first'];
    this.setView(order[(order.indexOf(this.settings.view) + 1) % order.length]);
    if (this.ui && this.state === 'playing') this.ui.toast({ eyebrow: 'View', title: this.settings.view === 'first' ? 'Rider’s eyes' : 'Behind the bike', dur: 1.6 });
  }
  setTime(id) {
    if (!TIME_LABELS[id]) return;
    this.settings.time = id; this.world.setTime(id);
    this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  setTraffic(level) {
    level = clamp(+level || 0, 0, 3);
    this.settings.traffic = level; this.traffic.setDensity(level);
    this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  setPeople(level) {
    level = clamp(+level || 0, 0, 3);
    this.settings.people = level; this.crowd.setDensity(level);
    this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  setFalling(on) {
    this.settings.falling = !!on; this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  setFestive(on) {
    this.settings.festive = !!on; this.world.setFestive(!!on); this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  toggleMute() {
    if (!audio.ctx) audio.init();
    const m = audio.toggleMute();
    this.settings.muted = m; this._saveSettings();
    if (this.ui) this.ui.syncSettings();
  }
  _headlightLevel() {
    const lp = this.world.preset ? this.world.preset.lamp : 0.6;
    return lp > 0.85 ? 1.0 : lp > 0.45 ? 0.4 : 0.12;
  }

  /* ---------- teleport / reset / fast travel ---------- */
  _teleport(x, z, yaw, { onFoot = false } = {}) {
    const p = this.player;
    // keep the spawn point free of props
    const res = this.world.colliders.resolveCircle(x, z, onFoot ? 0.42 : 0.62, {});
    if (Math.hypot(res.x - x, res.z - z) < 9) { x = res.x; z = res.z; }
    p.x = x; p.z = z; p.yaw = yaw; p.speed = 0; p.steer = 0; p.wheelie = 0; p.stoppie = 0; p.falling = false; p.fallT = 0;
    p.boosting = false; p.braking = 0; p.onFoot = onFoot; p.y = terrainHeight(x, z);
    p.gear = 1; p.nextGear = 1; p.rpm = 620; p.thr = 0; p.brk = 0; p.shift = 0; p.rev = 0; p.main = false;
    this.bikePos = { x, z, yaw };
    this.camYaw = yaw; this._snapCam = true; this.shakeT = 0;
    this.discoverT = 0.15;
    if (this.ui) { this.ui.clearBubbles(); this.ui.setSelfie(false); }
    this.keys.clear();
  }
  _fadeTeleport(cb) {
    this.transitioning = true;
    const el = document.getElementById('fade');
    el.classList.add('on');
    audio.click();
    setTimeout(() => {
      try { cb(); } catch (e) { console.error(e); }
      setTimeout(() => {
        el.classList.remove('on'); this.transitioning = false; this._snapCam = true; this.discoverT = 0.05;
      }, 130);
    }, 380);
  }
  resetToStart() {
    if (this.state === 'map' || this.state === 'title' || this.transitioning) return;
    this.cancelRoute(true);
    this._teleport(START.x, START.z, START.yaw, { onFoot: false });
    this._fadeTeleport(() => {
      if (this.ui) this.ui.toast({ eyebrow: 'Basantapur Durbar Square', title: 'A fresh start', sub: 'The Bullet is idling where the ride began.', dur: 2.6 });
    });
  }
  _destPoint(item) {
    const fast = item.fastAt || null;
    const net = this.world.graph.nearestOnNetwork(fast ? fast.x : item.x, fast ? fast.z : item.z);
    return { x: net.x, z: net.z, net };
  }
  _yawToward(x, z, item) {
    const dx = item.x - x, dz = item.z - z, d = Math.hypot(dx, dz);
    if (d > 4) return Math.atan2(dx, -dz);
    const s = this.world.graph.nearestSegment(x, z);
    if (s) {
      const dx2 = s.bx - s.ax, dz2 = s.bz - s.az, l = Math.hypot(dx2, dz2) || 1;
      const y1 = Math.atan2(dx2 / l, -(-dz2 / l));
      const dot = Math.sin(y1) * dx + (-Math.cos(y1)) * dz;
      return dot >= 0 ? y1 : y1 + Math.PI;
    }
    return 0;
  }
  fastTravelToSelected(item) {
    if (!item || this.state !== 'map') return;
    const dest = this._destPoint(item);
    const yaw = this._yawToward(dest.x, dest.z, item);
    this.closeMap();
    this.cancelRoute(true);
    this._fadeTeleport(() => {
      this._teleport(dest.x, dest.z, yaw, { onFoot: false });
      if (this.ui) this.ui.map.select(item, { pan: true, silent: true });
      if (item.poi) {
        if (this.ui) this.ui.toast({ eyebrow: 'Fast travel', title: item.en, sub: `${item.kindLabel} · a map spot, not one of the 39.`, dur: 3.2 });
        audio.chime(false);
        return;
      }
      const pl = this.places.find(p => p.id === item.id);
      if (!pl) return;
      if (pl.id === 'swayambhu') {
        if (this.ui) this.ui.toast({ eyebrow: 'Swayambhu Stairs', title: 'Park and climb on foot', sub: 'Press E to leave the Bullet. The summit only counts when you walk it.', dur: 4.8 });
        audio.chime(false);
        return;
      }
      if (!this.found.has(pl.id)) this._discover(pl, true);
      if (this.ui) {
        if (pl.id === 'boudha') this.ui.toast({ eyebrow: 'Boudhanath', title: 'Walk the kora clockwise', sub: 'Press N at the prayer wheels and light a butter lamp.', dur: 4.2 });
        else if (pl.bonus) this.ui.toast({ eyebrow: 'Bonus spot', title: pl.en, sub: `${pl.np} · a bonus place outside the 39.`, gold: true, dur: 3.6 });
      }
      this.discoverT = 0.35;
    });
  }

  /* ---------- golden route ---------- */
  rideToSelected(item) {
    if (!item || this.state !== 'map') return;
    this.closeMap();
    this._makeRoute(item);
  }
  _makeRoute(item) {
    const p = this.player, G = this.world.graph;
    const dest = this._destPoint(item);
    // Start from the nearer end of the road we are on, picking the end that
    // gives the shorter ride to the destination (no backtracking).
    const seg = G.nearestSegment(p.x, p.z);
    const ends = seg && seg.a !== seg.b ? [seg.a, seg.b] : [G.nearestNode(p.x, p.z)];
    let raw = [], bestCost = Infinity;
    for (const nid of ends) {
      const nd = G.nodes[nid];
      const cand = G.shortestPath(nd.x, nd.z, dest.x, dest.z) || [];
      if (!cand.length) continue;
      let cost = Math.hypot(nd.x - p.x, nd.z - p.z);
      for (let i = 0; i < cand.length - 1; i++) cost += Math.hypot(cand[i + 1][0] - cand[i][0], cand[i + 1][1] - cand[i][1]);
      cost += Math.hypot(dest.x - cand[cand.length - 1][0], dest.z - cand[cand.length - 1][1]);
      if (cost < bestCost) { bestCost = cost; raw = cand; }
    }
    const pts = [[p.x, p.z]];
    for (const q of raw) {
      const qx = Array.isArray(q) ? q[0] : q.x, qz = Array.isArray(q) ? q[1] : q.z;
      if (!Number.isFinite(qx) || !Number.isFinite(qz)) continue;
      const last = pts[pts.length - 1];
      if (Math.hypot(qx - last[0], qz - last[1]) > 0.5) pts.push([qx, qz]);
    }
    const last = pts[pts.length - 1];
    if (Math.hypot(dest.x - last[0], dest.z - last[1]) > 0.5) pts.push([dest.x, dest.z]);
    let length = 0; for (let i = 0; i < pts.length - 1; i++) length += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    const sway = item.id === 'swayambhu';
    this._clearRouteVisuals();
    this.route = {
      points: pts, dest: item, tx: dest.x, tz: dest.z, label: sway ? 'Swayambhu Stairs' : item.en,
      length, remaining: length, off: 0, isSway: sway, hudText: '', checkT: 0,
    };
    this._setRouteVisuals();
    if (this.ui) {
      this.ui.updateRouteHudNow && this.ui.updateRouteHudNow();
      this.ui.toast({ eyebrow: 'Golden route', title: sway ? 'To Swayambhu Stairs' : `To ${item.en}`, sub: `${fmtDist(length)} · follow the gold line on the road`, gold: true, dur: 3.0 });
    }
    audio.click();
  }
  cancelRoute(silent = false) {
    if (!this.route) return;
    this.route = null; this._clearRouteVisuals();
    if (this.ui) { this.ui.setRouteHud(null); if (!silent) this.ui.toast({ eyebrow: 'Route', title: 'Route cleared', dur: 1.7 }); }
  }
  _setRouteVisuals() {
    const r = this.route; if (!r) return;
    this.ribbon = this._buildRibbon(r.points);
    if (this.ribbon) this.scene.add(this.ribbon);
    this.beacon.visible = true;
    this.beacon.position.set(r.tx, terrainHeight(r.tx, r.tz), r.tz);
  }
  _clearRouteVisuals() {
    if (this.ribbon) { this.scene.remove(this.ribbon); this.ribbon.geometry.dispose(); this.ribbon.material.dispose(); this.ribbon = null; }
    if (this.beacon) this.beacon.visible = false;
  }
  _buildRibbon(points) {
    const pts = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(len / 8));
      for (let j = 0; j < n; j++) { const t = j / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    pts.push(points[points.length - 1]);
    if (pts.length < 2) return null;
    const w = 0.78, pos = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      let dx = next[0] - prev[0], dz = next[1] - prev[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const px = -dz * w, pz = dx * w;
      const ax = pts[i][0] + px, az = pts[i][1] + pz, bx = pts[i][0] - px, bz = pts[i][1] - pz;
      pos.push(ax, terrainHeight(ax, az) + 0.26, az, bx, terrainHeight(bx, bz) + 0.26, bz);
      if (i < pts.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc14a, transparent: true, opacity: 0.74, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 3;
    return mesh;
  }
  _routeRemaining(points, x, z) {
    let bestD = Infinity, bestRem = 0, total = 0;
    const n = points.length - 1, lens = new Array(n);
    for (let i = 0; i < n; i++) { lens[i] = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]); total += lens[i]; }
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const a = points[i], b = points[i + 1];
      const r = segDist(x, z, a[0], a[1], b[0], b[1]);
      if (r.dist < bestD) { bestD = r.dist; bestRem = (1 - r.t) * lens[i] + (total - acc - lens[i]); }
      acc += lens[i];
    }
    return { dist: bestD, rem: Math.max(0, bestRem) };
  }
  _updateRoute(dt) {
    const r = this.route; if (!r) return;
    const p = this.player;
    const rr = this._routeRemaining(r.points, p.x, p.z);
    r.remaining = rr.rem; r.off = rr.dist;
    const txt = `Route · ${r.label} · ${fmtDist(rr.rem)}`;
    if (txt !== r.hudText) { r.hudText = txt; if (this.ui) this.ui.setRouteHud(txt); }
    // arrival check: at the target road point (or on foot at the summit for Swayambhu)
    let arrived = false;
    if (r.isSway) arrived = Math.hypot(p.x - r.tx, p.z - r.tz) < 20 && rr.rem < 20;
    else arrived = rr.rem < 15 || Math.hypot(p.x - r.tx, p.z - r.tz) < 14;
    if (arrived) this._arriveRoute();
  }
  _arriveRoute() {
    const r = this.route; if (!r) return;
    const item = r.dest;
    this.cancelRoute(true);
    if (r.isSway) {
      if (this.ui) this.ui.toast({ eyebrow: 'Swayambhu Stairs', title: 'Now climb on foot', sub: 'Park the Bullet with E and walk up the steps to the white stupa.', dur: 4.4 });
      audio.chime(false);
      return;
    }
    let sub = 'Take a look around.';
    if (item.id === 'boudha') sub = 'Walk the kora clockwise. Press N at the prayer wheels and the butter lamps.';
    else if (item.bonus) sub = 'A bonus spot, outside the 39. Enjoy the view.';
    else if (item.poi) sub = `${item.kindLabel} · a map spot.`;
    if (this.ui) this.ui.toast({ eyebrow: 'You have arrived', title: item.en, sub, gold: true, dur: 3.4 });
    audio.chime(false);
  }
  _updateBeacon(dt) {
    if (!this.beacon || !this.beacon.visible) return;
    this.beacon.userData.gem.rotation.y += dt * 1.3;
    this.beacon.userData.gem.position.y = 5.6 + Math.sin(this.time * 2.1) * 0.45;
    this.beacon.userData.ring.rotation.z += dt * 0.55;
    this.beacon.userData.ring.scale.setScalar(1 + Math.sin(this.time * 3.0) * 0.08);
    this.beacon.userData.beam.material.opacity = 0.15 + Math.sin(this.time * 2.6) * 0.04;
  }
  _makeBeacon() {
    const g = new THREE.Group(); g.visible = false;
    const gold = new THREE.MeshBasicMaterial({ color: 0xffc24d, toneMapped: false });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), gold); gem.position.y = 5.6; g.add(gem);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, toneMapped: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.09, 6, 28), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.45; g.add(ring);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb43a, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 30, 10, 1, true), beamMat); beam.position.y = 15; g.add(beam);
    g.userData = { gem, ring, beam };
    this.scene.add(g); this.beacon = g;
  }

  /* ---------- discovery ---------- */
  _discover(pl, viaFast = false) {
    if (this.found.has(pl.id)) return;
    this.found.add(pl.id); this._saveFound();
    const count = [...this.found].filter(id => this.places.some(p => p.id === id)).length;
    const total = this.places.length;
    if (pl.bonus) {
      audio.chime(false);
      if (this.ui) this.ui.toast({ eyebrow: 'Bonus spot found', title: pl.en, sub: `${pl.np} — ${pl.t}`, gold: true, dur: 4.2 });
    } else {
      const big = !!pl.big;
      audio.chime(big);
      if (this.ui) this.ui.toast({ eyebrow: `${viaFast ? 'Found · fast travel' : 'Discovered'} · ${count} of ${total}`, title: pl.en, sub: `${pl.np} — ${pl.t}`, big, dur: big ? 5.4 : 4.6 });
    }
    if (this.ui) this.ui.syncFound();
    if (count === total && !this._completeShown) {
      this._completeShown = true;
      setTimeout(() => {
        audio.chime(true);
        if (this.ui) this.ui.toast({ eyebrow: 'Yatra complete', title: 'All 39 places found', sub: 'You have ridden the whole valley. Take the long way home.', big: true, dur: 7.0 });
      }, 1300);
    }
  }
  _updateDiscovery(dt) {
    this.discoverT -= dt; if (this.discoverT > 0) return; this.discoverT = 0.18;
    const p = this.player;
    for (const pl of ALL_PLACES) {
      if (this.found.has(pl.id)) continue;
      const d = Math.hypot(p.x - pl.x, p.z - pl.z);
      if (pl.id === 'swayambhu') { if (p.onFoot && d < 74) this._discover(pl); }
      else if (d < pl.r) this._discover(pl);
    }
    // HUD area label
    if (this.ui && this.state === 'playing') {
      let near = null, best = Infinity;
      for (const pl of ALL_PLACES) {
        const d = Math.hypot(p.x - pl.x, p.z - pl.z);
        if (d < Math.max(pl.r * 1.18, pl.r + 30)) { const s = d / pl.r; if (s < best) { best = s; near = pl; } }
      }
      if (near) {
        const meta = KIND_META[near.kind] || { label: 'Place' };
        this.ui.setPlace(near.en, near.bonus ? `Bonus · ${meta.label}` : meta.label);
      } else {
        const info = this.world.graph.nearestRoadInfo(p.x, p.z);
        const on = info.dist <= info.width / 2 + 7;
        const kind = !on ? 'Off the road' : info.type === 'ring' ? 'Ring road' : info.type === 'path' ? 'Steps' : info.type === 'main' ? 'Main road' : info.type === 'lane' ? 'Lane' : 'Street';
        this.ui.setPlace(on ? info.name : 'Open ground', kind);
      }
    }
  }

  /* ---------- interactions ---------- */
  _angryNear() {
    const p = this.player;
    for (const q of this.crowd._active || []) if (q.angry && Math.hypot(q.x - p.x, q.z - p.z) < 16) return q;
    return null;
  }
  _nearHotspot() {
    const p = this.player; let best = null, bd = Infinity;
    for (const h of this.world.hotspots) {
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < (h.r || 4) + 1.4 && d < bd) { bd = d; best = h; }
    }
    return best;
  }
  _hotspotText(h) {
    if (h.type === 'wheels') return 'Turn a prayer wheel';
    if (h.type === 'lamp') return 'Light a butter lamp';
    if (h.type === 'bell') return 'Ring the bell';
    if (h.type === 'view') return h.label ? `Take in ${h.label}` : 'Take in the view';
    return h.label || 'Look closer';
  }
  _updatePrompt() {
    if (!this.ui) return;
    const p = this.player;
    if (this.state !== 'playing' || this.transitioning) { this.ui.setPrompt('', ''); return; }
    if (this.selfie) { this.ui.setPrompt('G', 'Selfie — press G or Esc to put the phone away'); return; }
    if (this._angryNear()) { this.ui.setPrompt('N', 'Say sorry'); return; }
    const h = this._nearHotspot();
    if (h && !p.falling) { this.ui.setPrompt('N', this._hotspotText(h)); return; }
    if (p.onFoot) {
      const d = Math.hypot(p.x - this.bikePos.x, p.z - this.bikePos.z);
      if (d <= 5.5) this.ui.setPrompt('E', 'Get back on the Bullet');
      else this.ui.setPrompt('E', `Back to the Bullet · ${Math.round(d)} m`);
      return;
    }
    if (!p.falling && Math.abs(p.speed) < 1.4) { this.ui.setPrompt('E', 'Get off and walk'); return; }
    this.ui.setPrompt('', '');
  }
  _speakCrowd(res) {
    if (!this.ui || !res || !res.person) return;
    const person = res.person;
    this.ui.say(() => ({ x: person.x, y: person.y + 1.98, z: person.z }), res.line, res.kind === 'angry' ? 'angry' : res.kind === 'sorry' ? 'sorry' : 'namaste', res.kind === 'angry' ? 4.4 : 3.6);
  }
  _sayAt(textNp, textEn, kind = 'namaste', dur = 2.4) {
    const p = this.player;
    if (this.ui) this.ui.say(() => ({ x: p.x, y: terrainHeight(p.x, p.z) + (p.onFoot ? 1.95 : 2.05), z: p.z }), [textNp, textEn], kind, dur);
  }
  namaste() {
    if (this.state !== 'playing' || this.transitioning || this.player.falling) return;
    const p = this.player;
    if (this._angryNear()) {
      const res = this.crowd.interact(p.x, p.z, this.time, 9);
      if (res) { this._speakCrowd(res); audio.namaste(); return; }
    }
    const h = this._nearHotspot();
    if (h) { this._doHotspot(h); return; }
    const res = this.crowd.interact(p.x, p.z, this.time, 9);
    if (res) { this._speakCrowd(res); audio.namaste(); return; }
    audio.namaste();
    this._sayAt('नमस्ते!', 'Namaste!', 'namaste', 2.2);
  }
  _doHotspot(h) {
    if (!h) return;
    if (h.type === 'wheels') {
      audio.wheelwhir(); audio.bell(false);
      const key = `${h.x.toFixed(1)}|${h.z.toFixed(1)}`;
      const isNew = !this.turnedWheels.has(key);
      this.turnedWheels.add(key);
      if (isNew && this.ui) this.ui.toast({ eyebrow: `Prayer wheels · ${this.turnedWheels.size} of 4`, title: 'The wheel spins', sub: 'Om mani padme hum. Walk clockwise around the stupa.', dur: 2.5 });
      if (this.turnedWheels.size >= 4 && !this._wheelsDone) {
        this._wheelsDone = true;
        audio.chime(true);
        if (this.ui) this.ui.toast({ eyebrow: 'Boudha kora', title: 'All four wheels turned', sub: 'Now light a butter lamp on the south side, or simply walk on.', gold: true, dur: 4.4 });
      }
      // a little flutter of pigeons around the stupa
      h._whirT = this.time;
    } else if (h.type === 'lamp') {
      if (!h._lit) {
        h._lit = true; this.lampsLit++;
        audio.whoop(); audio.chime(false);
        this._lightLampAt(h);
        if (this.ui) this.ui.toast({ eyebrow: 'Butter lamp', title: 'A lamp for the valley', sub: 'A small warm light joins the many others on the kora.', big: true, dur: 4.2 });
      } else { audio.whoop(); this._sayAt('शुभ!', 'May it be bright.', 'namaste', 2.2); }
    } else if (h.type === 'bell') {
      if (this.time - (this.lastBellT || -9) < 1.1) return;
      this.lastBellT = this.time;
      audio.bell(true);
      if (!this._bellOnce) {
        this._bellOnce = true;
        if (this.ui) this.ui.toast({ eyebrow: 'Bell', title: 'A deep ring', sub: 'The sound rolls across the square and up into the hills.', dur: 2.4 });
      }
    } else if (h.type === 'view') {
      audio.namaste();
      if (!this.viewSeen.has(h.label)) {
        this.viewSeen.add(h.label);
        if (this.ui) this.ui.toast({ eyebrow: 'A moment', title: h.label, sub: VIEW_TEXT[h.label] || 'Take it in. The valley is in no hurry.', dur: 3.6 });
      } else this._sayAt('सुन्दर!', 'Beautiful, isn’t it?', 'namaste', 2.2);
    } else {
      audio.click();
      if (this.ui) this.ui.toast({ eyebrow: 'Yatra', title: h.label || 'A quiet corner', sub: 'Take a breath.', dur: 2.2 });
    }
  }
  _lightLampAt(h) {
    const tex = this.world.ctx.glowTex;
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffbf66, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const sp = new THREE.Sprite(mat); sp.position.set(h.x, terrainHeight(h.x, h.z) + 1.25, h.z); sp.scale.setScalar(2.4); this.scene.add(sp);
    const light = new THREE.PointLight(0xffb45c, 22, 16, 1.8); light.position.set(h.x, terrainHeight(h.x, h.z) + 1.5, h.z); this.scene.add(light);
    this.lampFx.push({ sp, light, phase: this.lampsLit });
  }
  horn() {
    if (this.state !== 'playing' || this.transitioning) return;
    audio.horn();
    this.shakeT = Math.max(this.shakeT, 0.06);
  }
  toggleFoot() {
    if (this.state !== 'playing' || this.transitioning || this.selfie) return;
    const p = this.player;
    if (p.falling) return;
    if (!p.onFoot) {
      if (Math.abs(p.speed) > 2.4) {
        if (this.ui) this.ui.toast({ eyebrow: 'Hold on', title: 'Slow down to get off', sub: 'Ease off the throttle or brake, then press E again.', dur: 2.2 });
        return;
      }
      // step off to the left of the bike
      const rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
      let wx = p.x - rx * 1.05, wz = p.z - rz * 1.05;
      const res = this.world.colliders.resolveCircle(wx, wz, 0.42, {});
      if (Math.hypot(res.x - wx, res.z - wz) < 2.5) { wx = res.x; wz = res.z; } else { wx = p.x; wz = p.z; }
      this.bikePos = { x: p.x, z: p.z, yaw: p.yaw };
      p.onFoot = true; p.speed = 0; p.wheelie = 0; p.stoppie = 0; p.steer = 0; p.boosting = false;
      p.x = wx; p.z = wz; p.y = terrainHeight(wx, wz);
      this.walkPhase = 0; audio.thud();
      this._snapCam = true; this.discoverT = 0.05;
      if (this.ui) this.ui.syncSettings();
    } else {
      const d = Math.hypot(p.x - this.bikePos.x, p.z - this.bikePos.z);
      if (d <= 5.5) {
        p.x = this.bikePos.x; p.z = this.bikePos.z; p.yaw = this.bikePos.yaw; p.y = terrainHeight(p.x, p.z);
        p.onFoot = false; p.speed = 0; p.steer = 0; p.running = false;
        audio.click(); this._snapCam = true; this.discoverT = 0.05;
      } else if (this.ui) {
        this.ui.toast({ eyebrow: 'Your Bullet is waiting', title: `${Math.round(d)} m away`, sub: 'Walk back to it, or press R to reset to Basantapur.', dur: 2.5 });
      }
    }
  }
  _crash(src) {
    const p = this.player;
    if (p.falling) return;
    p.falling = true; p.fallT = 0; p.fallDur = 1.55; p.speed = 0; p.boosting = false; p.wheelie = 0; p.stoppie = 0; p.steer = 0; p.braking = 0;
    p.shift = 0; p.rev = 0; p.rpm = 620; p.gear = 1; p.nextGear = 1; p.thr = 0; p.brk = 0;
    this.shakeT = 0.8; this.keys.clear();
    audio.crash();
    const el = document.getElementById('flash');
    if (el) { el.classList.add('red'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 90); }
  }

  /* ---------- physics ---------- */
  _readInput() {
    const k = this.keys, ts = this.ui ? this.ui.touchState : null, p = this.player;
    let throttle = 0, brake = 0, steer = 0, boost = false, hard = false, f = false;
    if (!this.selfie) {
      if (k.has('KeyW') || k.has('ArrowUp')) throttle = 1;
      if (k.has('KeyS') || k.has('ArrowDown')) brake = 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) steer -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) steer += 1;
      boost = k.has('ShiftLeft') || k.has('ShiftRight'); hard = k.has('Space'); f = k.has('KeyF');
      if (ts) {
        throttle = Math.max(throttle, Math.max(0, -ts.dy));
        brake = Math.max(brake, Math.max(0, ts.dy));
        steer = clamp(steer + ts.dx, -1, 1);
        boost = boost || ts.boost;
      }
    }
    this._in = { throttle, brake, steer, boost, hard, f };
    if (this.selfie) return;
    if (p.onFoot) this._physicsFoot(); else this._physicsBike();
  }
  _physicsFoot() {
    const p = this.player, W = this.world, inp = this._in, dt = this._dt;
    p.falling = false; p.boosting = false; p.wheelie += (0 - p.wheelie) * Math.min(1, dt * 8); p.stoppie += (0 - p.stoppie) * Math.min(1, dt * 8);
    p.running = !!inp.boost && inp.throttle > 0.2;
    const maxF = p.running ? 6.4 : 3.7;
    let target = 0;
    if (inp.throttle > 0) target = maxF * inp.throttle;
    else if (inp.brake > 0) target = -1.8 * inp.brake;
    p.speed += (target - p.speed) * Math.min(1, dt * (target !== 0 ? 9 : 13));
    if (inp.hard) p.speed *= Math.max(0, 1 - dt * 12);
    if (Math.abs(p.speed) < 0.02 && target === 0) p.speed = 0;
    const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    // gentle slope penalty uphill
    const slope = (terrainHeight(p.x + fx * 1.2, p.z + fz * 1.2) - terrainHeight(p.x - fx * 1.2, p.z - fz * 1.2)) / 2.4;
    if (slope > 0.05 && p.speed > 0) p.speed *= Math.max(0.6, 1 - slope * dt * 1.1);
    const turn = inp.steer * (p.speed < -0.05 ? -1 : 1) * 2.2 * Math.min(1, Math.abs(p.speed) / 1.6 + (Math.abs(inp.steer) > 0 ? 0.3 : 0));
    if (Math.abs(p.speed) > 0.02 || Math.abs(inp.steer) > 0) p.yaw += turn * dt;
    p.steer += (inp.steer - p.steer) * Math.min(1, dt * 10);
    let nx = p.x + fx * p.speed * dt, nz = p.z + fz * p.speed * dt;
    nx = clamp(nx, BOUNDS.xmin, BOUNDS.xmax); nz = clamp(nz, BOUNDS.zmin, BOUNDS.zmax);
    const res = W.colliders.resolveCircle(nx, nz, 0.42, this._colRes);
    if (res.hit) { nx = res.x; nz = res.z; p.speed *= 0.9; }
    p.x = nx; p.z = nz; p.y = terrainHeight(nx, nz);
    p.yaw = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
    // footsteps and walk cycle phase
    const sp = Math.abs(p.speed);
    if (sp > 0.3) this.walkPhase += dt * (p.running ? 11.5 : 8.2) * (0.7 + Math.min(1, sp / 6) * 0.3);
    this.walkStepT -= dt;
    if (sp > 0.6 && this.walkStepT <= 0) { this.walkStepT = p.running ? 0.29 : 0.47; audio.step(p.running); }
  }
  _physicsBike() {
    const p = this.player, W = this.world, inp = this._in, dt = this._dt;
    if (p.falling) {
      p.fallT += dt; p.speed = 0; p.boosting = false; p.braking = 0;
      p.wheelie += (0 - p.wheelie) * Math.min(1, dt * 6); p.stoppie += (0 - p.stoppie) * Math.min(1, dt * 6);
      p.steer += (0 - p.steer) * Math.min(1, dt * 8);
      if (p.fallT >= p.fallDur) {
        p.falling = false; p.fallT = 0; p.speed = 0;
        const res = W.colliders.resolveCircle(p.x, p.z, 0.62, this._colRes);
        if (res.hit) { p.x = res.x; p.z = res.z; p.y = terrainHeight(p.x, p.z); }
        if (this.ui) this.ui.toast({ eyebrow: 'Dust yourself off', title: 'Back on the Bullet', sub: 'Take it slowly this time.', dur: 2.3 });
      }
      return;
    }
    const info = W.graph.nearestRoadInfo(p.x, p.z);
    this.roadInfo = info;
    const onPath = info.type === 'path' && info.dist <= info.width / 2 + 0.5;
    const onRoad = info.dist <= info.width / 2 + 0.7;
    const hHere = terrainHeight(p.x, p.z);
    const throttle = inp.throttle, brake = inp.brake, hard = !!inp.hard;
    // Speed caps by surface (m/s).
    const typeMax = info.type === 'ring' ? 26 : info.type === 'main' ? 23 : info.type === 'lane' ? 14.5 : 16;
    const capBase = onPath ? 2.0 : onRoad ? typeMax : 9.5;
    const boosting = !!inp.boost && throttle > 0 && p.speed > 1.5 && !onPath && !hard;
    const cap = boosting ? capBase * 1.16 : capBase;
    const dtc = Math.min(dt, 0.05);
    // ---- Original drive model: throttle map, 5-speed gearbox, rpm, torque curve, resistances ----
    const GEAR = [0, 16.5, 10.2, 7.2, 5.6, 4.6], RR = 0.33;
    const v = p.speed;
    // throttle eases off as the speed limit of the road approaches
    const thrT = (throttle > 0 && !hard) ? throttle * clamp((cap - v) / 1.6 + 0.12, 0, 1) : 0;
    p.thr += (thrT - p.thr) * Math.min(1, dtc * (thrT > p.thr ? 3.4 : 11));
    p.brk += ((brake > 0 || hard ? (hard ? 1.4 : brake) : 0) - p.brk) * Math.min(1, dtc * 12);
    if (p.shift > 0) { p.shift -= dtc; if (p.shift <= 0) { p.gear = p.nextGear || p.gear; p.shift = 0; } }
    const gr = GEAR[p.gear] || GEAR[1];
    const rpmWh = Math.abs(v) / (RR * 2 * Math.PI) * 60 * gr;
    if (p.shift <= 0 && p.brk < 0.2 && throttle > 0 && v > -0.2) {
      if (rpmWh > 2700 + p.thr * 1500 && p.gear < 5) { p.nextGear = p.gear + 1; p.shift = 0.34; }
      else if (rpmWh < 1350 + p.thr * 500 && p.gear > 1) { p.nextGear = p.gear - 1; p.shift = 0.24; }
    }
    const launch = p.gear === 1 && Math.abs(v) < 2.2;
    const rpmT = launch ? 1250 + p.thr * 1700 + Math.max(0, rpmWh - 1250) * (Math.abs(v) / 2.2) : Math.max(rpmWh, 620 + p.thr * 1500);
    p.rpm += (Math.max(620, Math.min(7200, rpmT)) - p.rpm) * Math.min(1, dtc * (p.thr > 0.05 ? 9 : 3));
    const tq = clamp(p.rpm / 5200, 0, 1);
    const ty = Math.max(0, 0.72 + 1.2 * tq - 1.25 * tq * tq) * p.thr;
    const boostingNow = boosting && p.shift <= 0;
    const drive = (p.shift <= 0 && p.rev <= 0 && v > -0.3) ? ty * (3.4 + gr * 0.27) * 0.52 * (boostingNow ? 1.34 : 1) : 0;
    p.main = boostingNow;
    // rolling resistance + brake + engine braking + aero drag
    const resist = 0.22 + p.brk * (Math.abs(v) > 0.3 ? 7.4 : 0) + (p.thr < 0.05 ? 0.35 + 0.04 * gr : 0.12);
    let acc = drive - Math.sign(v) * resist - v * Math.abs(v) * 0.0021;
    // slope (only matters on the two hills)
    const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if (hHere > 0.6) {
      const slope = (terrainHeight(p.x + fx * 2, p.z + fz * 2) - terrainHeight(p.x - fx * 2, p.z - fz * 2)) / 4;
      const uphill = slope > 0 && v < 3 && v > -0.5;
      acc -= clamp(slope, -0.4, 0.4) * 8.2 * (uphill ? 1 - 0.5 * p.thr * clamp(1.5 - v * 0.5, 0, 1) : 1);
    }
    if (!onRoad && !onPath) acc -= v * 0.1;                      // off-road drag
    // walk-speed reverse: keep the brake held at a standstill
    if (brake > 0 && !hard && throttle <= 0 && v < 0.45) {
      p.rev += dtc;
      if (p.rev > 0.3) acc = clamp((-2.0 - v) * 2.4, -3, 2);
    } else p.rev = 0;
    if (hard) acc = v > 0.35 ? Math.min(acc, -13) : 0;
    p.speed += acc * dtc;
    if (p.speed > cap) p.speed += (cap - p.speed) * Math.min(1, dt * 3.0);
    if (p.speed < -2.2) p.speed = -2.2;
    if (hard && Math.abs(p.speed) < 0.35) p.speed = 0;
    if (Math.abs(p.speed) < 0.03 && throttle <= 0 && brake <= 0) p.speed = 0;
    p.boosting = boosting; p.braking = (brake > 0 || hard) && p.speed > 0.2;

    // F + W wheelie, F + S stoppie, F + W + S burnout
    const tricks = !!inp.f && Math.abs(p.speed) > 3.2 && !hard;
    const wT = tricks && throttle > 0 && brake <= 0 ? 1 : 0;
    const sT = tricks && brake > 0 ? 1 : 0;
    p.wheelie += (wT - p.wheelie) * Math.min(1, dt * (wT ? 4.5 : 6.5));
    p.stoppie += (sT - p.stoppie) * Math.min(1, dt * (sT ? 5.0 : 7.5));
    if (tricks && throttle > 0 && brake > 0) p.speed += 5.5 * dt; // burnout revving

    // steering
    const spdAbs = Math.abs(p.speed);
    if (!hard && spdAbs > 0.15) {
      const dirSign = p.speed >= 0 ? 1 : -1;
      const rate = inp.steer * (1.28 - Math.min(0.5, spdAbs * 0.014)) * Math.min(1, 0.32 + spdAbs / 3.2) * dirSign;
      p.yaw += rate * dt;
      p.steer += (inp.steer - p.steer) * Math.min(1, dt * 9);
    } else {
      p.steer += ((hard ? 0 : inp.steer * 0.2) - p.steer) * Math.min(1, dt * 8);
    }
    p.yaw = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
    const fx2 = Math.sin(p.yaw), fz2 = -Math.cos(p.yaw);
    let nx = p.x + fx2 * p.speed * dt, nz = p.z + fz2 * p.speed * dt;
    if (nx < BOUNDS.xmin || nx > BOUNDS.xmax || nz < BOUNDS.zmin || nz > BOUNDS.zmax) {
      nx = clamp(nx, BOUNDS.xmin, BOUNDS.xmax); nz = clamp(nz, BOUNDS.zmin, BOUNDS.zmax); p.speed *= -0.1;
    }
    const impact = Math.abs(p.speed);
    // The Swayambhu steps cannot be ridden. Park at the foot and walk.
    if (info.type === 'path' || onPath) {
      const ci = W.graph.nearestRoadInfo(nx, nz);
      if (ci.type === 'path' && ci.dist < ci.width / 2 + 0.7 && nx < -1404) {
        if (this.time > this.stairsHintT) {
          this.stairsHintT = this.time + 4;
          audio.thud(); this.shakeT = 0.2;
          if (this.ui) this.ui.toast({ eyebrow: 'Swayambhu Stairs', title: 'Park and climb on foot', sub: 'Press E to get off the Bullet. The steps are for walking.', dur: 3.0 });
        }
        nx = p.x; nz = p.z; p.speed = Math.min(p.speed, 0.4);
      }
    }
    // solid obstacles
    const res = W.colliders.resolveCircle(nx, nz, 0.62, this._colRes);
    if (res.hit) {
      nx = res.x; nz = res.z;
      if (impact > 1.6) {
        const vx = fx2 * p.speed, vz = fz2 * p.speed, dotn = vx * res.nx + vz * res.nz;
        if (dotn < 0) p.speed *= Math.max(0, 1 + (dotn / Math.max(0.001, impact)) * 0.85);
        if (!res.col || (res.col.tag !== 'building' && res.col.tag !== 'house')) p.speed *= 0.55;
        if (impact > 6.6 && this.settings.falling) { this._crash(res); nx = res.x; nz = res.z; p.x = nx; p.z = nz; p.y = terrainHeight(nx, nz); return; }
        if (this.time > this.bumpT) { this.bumpT = this.time + 0.45; audio.thud(); this.shakeT = Math.min(0.55, 0.12 + impact * 0.035); }
      }
    }
    // moving traffic
    const tr = this.traffic.collide(nx, nz, 0.5, this._trafRes);
    if (tr.hit) {
      nx = tr.x; nz = tr.z;
      if (impact > 7.2 && this.settings.falling) { this._crash(tr); p.x = nx; p.z = nz; p.y = terrainHeight(nx, nz); return; }
      p.speed *= 0.3;
      if (this.time > this.bumpT) { this.bumpT = this.time + 0.65; audio.thud(); this.shakeT = 0.4; }
    }
    p.x = nx; p.z = nz; p.y = terrainHeight(nx, nz);
  }

  /* ---------- speakers / pigeons while riding ---------- */
  _updateShouts() {
    if (this.player.onFoot || this.player.falling) return;
    const p = this.player, sp = Math.abs(p.speed);
    if (sp < 4.2) return;
    if (this.time < this.shoutCheckT) return;
    this.shoutCheckT = this.time + 0.3;
    const res = this.crowd.tryShout(p.x, p.z, sp, this.time);
    if (res) {
      this._speakCrowd(res);
      audio.noiseBurst(0.22, { freq: 640, gain: 0.14, type: 'bandpass', q: 1.1 });
      audio.tone(190, 0.22, { type: 'sawtooth', gain: 0.08, slideTo: 120 });
    }
  }

  /* ---------- actors + camera ---------- */
  _syncVisuals(dt) {
    const p = this.player;
    const hl = this._headlightLevel();
    const frozen = this.state === 'paused' || this.state === 'map';
    const parked = this.state === 'title' || frozen;
    if (p.onFoot) {
      const by = terrainHeight(this.bikePos.x, this.bikePos.z);
      this.bike.root.position.set(this.bikePos.x, by, this.bikePos.z);
      this.bike.root.rotation.y = -this.bikePos.yaw;
      this.bike.update({ dt: frozen ? 0 : dt, time: this.time, speed: 0, steer: 0, parked: true, riding: false, fall: 0, headlightOn: hl, selfie: this.selfie });
      this.walker.root.visible = this.state !== 'title';
      this.walker.root.position.set(p.x, terrainHeight(p.x, p.z), p.z);
      this.walker.root.rotation.y = -p.yaw;
      this.walker.update(frozen ? 0 : dt, this.time, Math.abs(p.speed) > 0.22, p.running, Math.abs(p.speed));
    } else {
      this.walker.root.visible = false;
      this.bike.root.position.set(p.x, terrainHeight(p.x, p.z), p.z);
      this.bike.root.rotation.y = -p.yaw;
      this.bike.update({
        dt: frozen ? 0 : dt, time: this.time, speed: frozen ? 0 : p.speed, steer: p.steer, wheelie: p.wheelie, stoppie: p.stoppie,
        brake: p.braking ? 1 : 0, parked, riding: true, rpm: p.rpm, throttle: p.thr, gear: p.gear,
        fall: p.falling ? Math.min(1, p.fallT / 0.45) : 0, headlightOn: hl, selfie: this.selfie,
      });
      if (parked) this.bike.riderGroup.visible = this.state === 'title' || this.settings.view !== 'first' || this.selfie;
      if (this.selfie) this.bike.riderGroup.visible = true;
    }
  }

  _updateCamera(dt, force = false) {
    const p = this.player, cam = this.camera;
    let fovT = 58, direct = false;
    if (this.state === 'title') {
      const by = terrainHeight(this.bikePos.x, this.bikePos.z);
      const t = this.time;
      const a = 0.46 + Math.sin(t * 0.075) * 0.13;
      const R = 8.4;
      const bx = this.bikePos.x, bz = this.bikePos.z;
      cam.position.set(bx + Math.sin(a) * R, by + 2.35 + Math.sin(t * 0.11) * 0.14, bz + Math.cos(a) * R);
      const ty = by + 1.65 + Math.cos(t * 0.09) * 0.12;
      cam.lookAt(bx - 0.55 + Math.sin(t * 0.05) * 0.4, ty, bz - 1.4);
      fovT = 52; direct = true;
      this.camYaw = this.bikePos.yaw; this.camPos.copy(cam.position);
    } else if (this.selfie) {
      const h = terrainHeight(p.x, p.z);
      const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
      const dx = fx * 3.4 + rx * 0.75, dz = fz * 3.4 + rz * 0.75;
      const cxp = p.x + dx, czp = p.z + dz;
      const cy = Math.max(terrainHeight(cxp, czp) + 1.55, h + 1.6);
      cam.position.set(cxp, cy, czp);
      cam.lookAt(p.x + rx * 0.2, h + (p.onFoot ? 1.3 : 1.35), p.z + rz * 0.2);
      fovT = 46; direct = true;
    } else if (this.settings.view === 'first' && !p.falling) {
      const h = terrainHeight(p.x, p.z);
      const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      let eye = h + (p.onFoot ? 1.68 + Math.abs(Math.sin(this.walkPhase)) * 0.028 : 1.78);
      if (!p.onFoot && !this.transitioning) eye += Math.sin(this.time * 23) * Math.min(0.012, Math.abs(p.speed) * 0.0007);
      const px = p.x + fx * (p.onFoot ? 0 : 0.14), pz = p.z + fz * (p.onFoot ? 0 : 0.14);
      cam.position.set(px, eye, pz);
      const lookY = eye - (p.onFoot ? 0.56 : 0.4) + p.wheelie * 1.8 - p.stoppie * 0.7;
      cam.lookAt(px + fx * 16, lookY, pz + fz * 16);
      fovT = 74 + (p.boosting ? 4 : 0); direct = true;
    } else {
      if (this._snapCam || force) { this.camYaw = p.yaw; }
      else this.camYaw += angleDelta(p.yaw, this.camYaw) * Math.min(1, dt * 6.5);
      const cfx = Math.sin(this.camYaw), cfz = -Math.cos(this.camYaw);
      const rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
      const h = terrainHeight(p.x, p.z);
      let dist, height, lookAhead, lookUp;
      if (p.onFoot) { dist = 4.7; height = 2.45; lookAhead = 1.6; lookUp = 1.28; fovT = 58; }
      else {
        const sp = Math.abs(p.speed);
        dist = 5.0 + Math.min(1, sp / 28) * 2.2 + (p.falling ? 2.2 : 0);
        height = 2.4 + Math.min(1, sp / 30) * 0.5 + (p.falling ? 0.9 : 0);
        lookAhead = 3.0 + sp * 0.085; lookUp = 1.2 + p.wheelie * 0.55;
        fovT = 57 + (p.boosting ? 6 : 0) + Math.min(1, sp / 34) * 3;
      }
      const desX = p.x - cfx * dist + rx * p.steer * (p.onFoot ? 0.15 : 0.55);
      const desZ = p.z - cfz * dist + rz * p.steer * (p.onFoot ? 0.15 : 0.55);
      const desY = h + height;
      const lx = p.x + cfx * lookAhead, lz = p.z + cfz * lookAhead, ly = h + lookUp;
      if (this._snapCam || force) {
        this.camPos.set(desX, desY, desZ); this.lookPos.set(lx, ly, lz); this._snapCam = false;
      } else {
        const a = 1 - Math.exp(-dt * 8.5), b = 1 - Math.exp(-dt * 12);
        this.camPos.x += (desX - this.camPos.x) * a; this.camPos.y += (desY - this.camPos.y) * a; this.camPos.z += (desZ - this.camPos.z) * a;
        this.lookPos.x += (lx - this.lookPos.x) * b; this.lookPos.y += (ly - this.lookPos.y) * b; this.lookPos.z += (lz - this.lookPos.z) * b;
      }
      // keep the camera above the terrain
      const minY = terrainHeight(this.camPos.x, this.camPos.z) + 0.7;
      if (this.camPos.y < minY) this.camPos.y = minY;
      if (this.shakeT > 0.001) {
        const s = this.shakeT * 0.45;
        cam.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s, this.camPos.z + (Math.random() - 0.5) * s);
      } else cam.position.copy(this.camPos);
      cam.lookAt(this.lookPos);
    }
    const targetFov = direct || this._snapCam || force ? fovT : fovT;
    if (force || this.state === 'title' || this.selfie) cam.fov = fovT;
    else cam.fov += (fovT - cam.fov) * Math.min(1, dt * 5);
    if (Math.abs(cam.fov - (this._lastFov || 0)) > 0.01) { cam.updateProjectionMatrix(); this._lastFov = cam.fov; }
  }

  /* ---------- main update ---------- */
  update(dt) {
    dt = Math.min(dt, 0.05);
    this._dt = dt; this.time += dt;
    const p = this.player;
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.state === 'title') {
      p.speed += (0 - p.speed) * Math.min(1, dt * 6); p.steer += (0 - p.steer) * Math.min(1, dt * 8);
      p.wheelie += (0 - p.wheelie) * Math.min(1, dt * 6); p.stoppie += (0 - p.stoppie) * Math.min(1, dt * 6);
      // keep the title hero shot clear of nearby traffic
      for (const v of this.traffic.vehicles) if (v.active && v.edge) v.g.visible = Math.hypot(v.x - this.bikePos.x, v.z - this.bikePos.z) > 36;
    } else if (this.state === 'playing') {
      if (!this.transitioning) {
        this._readInput();
        this._updateRoute(dt);
        this._updateDiscovery(dt);
        this._updateShouts();
      } else this._in = { throttle: 0, brake: 0, steer: 0, boost: false, hard: false, f: false };
    } else {
      // paused / map: freeze the simulation, let input settle
      p.steer += (0 - p.steer) * Math.min(1, dt * 8);
    }
    p.headlightOn = this._headlightLevel();

    this._syncVisuals(dt);
    this._updateCamera(dt);
    this.world.update(dt, this.time, { x: p.x, y: p.y, z: p.z });

    const simulate = this.state === 'playing' || this.state === 'title';
    if (simulate) {
      this.crowd.update(dt, this.time, p);
      this.traffic.update(dt, this.time, p, (v) => {
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (this.state === 'playing') audio.trafficHorn(clamp(1 - d / 26, 0.15, 0.8));
      });
      this.pigeons.update(dt, this.time, p, Math.abs(p.speed));
    }
    this._updateBeacon(dt);
    // lamp glows flicker
    for (const fx of this.lampFx) { const s = 2.3 + Math.sin(this.time * 9 + fx.phase) * 0.25; fx.sp.scale.setScalar(s); fx.light.intensity = 20 + Math.sin(this.time * 11 + fx.phase) * 4; }

    // audio engine follows the bike
    const engineOn = this.state === 'playing' && !this.transitioning && !p.falling && !p.onFoot;
    audio.setEngine(engineOn ? p.speed : 0, engineOn ? this._in.throttle : 0, engineOn && p.boosting, engineOn, engineOn ? p.rpm : 0);

    this._updatePrompt();
    if (this.ui) this.ui.frame(dt);
  }
}
