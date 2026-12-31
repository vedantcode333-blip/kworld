import { MapUI } from './mapui.js';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const DIRECTIONS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const ROAD_COLORS = { ring: '#d8b57a', main: '#c7a268', lane: '#9d8768', path: '#e4d1a8' };

export class UI {
  constructor(game) {
    this.game = game;
    this.titleShown = false;
    this.selfie = false;
    this.bubbles = [];
    this.touchState = { dx: 0, dy: 0, boost: false };
    this._toastCount = 0;
    this._miniT = 0;
    this._lastHeading = null;
    this._lastKmh = -1;
    this._lastPlace = null;
    this._lastModePill = null;
    this._lastPromptKey = '';
    this._lastActionLabel = '';
    this._titleTimer = 0;
    this._oldest = [];
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.gauge = $('speedoGauge'); this.gaugeCtx = this.gauge.getContext('2d');
    this.gauge.width = 240 * this.dpr; this.gauge.height = 150 * this.dpr;
    this.mini = $('minimap'); this.mini.width = 360; this.mini.height = 360; this.miniCtx = this.mini.getContext('2d');
    this.compTape = $('compassTape');

    this.isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && window.matchMedia('(hover: none)').matches);
    if (this.isTouch) document.body.classList.add('touch');

    this._buildCompass();
    this.map = new MapUI(this, game);
    this._bind();
    this._drawSpeedo(0, false);
    this._drawMinimap();
  }

  enableTouch() {
    if (this.isTouch) return;
    this.isTouch = true; document.body.classList.add('touch');
  }

  /* ---------- title / hud visibility ---------- */
  showTitle() {
    clearTimeout(this._titleTimer);
    const t = $('title'); t.classList.remove('hidden', 'leaving');
    this.titleShown = true; $('hud').classList.add('hidden');
    document.body.classList.remove('selfie');
    this.clearToasts();
  }
  clearToasts() { const box = $('toasts'); if (box) for (const c of [...box.children]) c.remove(); }
  hideTitle() {
    const t = $('title'); if (t.classList.contains('hidden')) return;
    t.classList.add('leaving');
    clearTimeout(this._titleTimer);
    this._titleTimer = setTimeout(() => { t.classList.add('hidden'); t.classList.remove('leaving'); }, 560);
    this.titleShown = false;
  }
  showHud() { $('hud').classList.remove('hidden'); }
  hideHud() { $('hud').classList.add('hidden'); }
  setSelfie(on) {
    this.selfie = on; document.body.classList.toggle('selfie', on);
    if (on) { $('hud').classList.remove('hidden'); }
  }
  showLoading(step, pct) {
    const l = $('loading'); if (!l) return;
    $('loadStep').textContent = step;
    $('loadFill').style.width = `${Math.max(4, Math.min(100, pct))}%`;
  }
  hideLoading() {
    const l = $('loading'); if (!l) return;
    l.classList.add('done');
    setTimeout(() => l.classList.add('hidden'), 800);
  }

  /* ---------- settings & found sync ---------- */
  syncSettings() {
    const g = this.game, s = g.settings, muted = g.audio.muted;
    $(document) && [...document.querySelectorAll('#pauseView .choice')].forEach(b => b.classList.toggle('on', b.dataset.view === s.view));
    [...document.querySelectorAll('#pauseTime .choice')].forEach(b => b.classList.toggle('on', b.dataset.time === s.time));
    [...document.querySelectorAll('#pauseTraffic .choice')].forEach(b => b.classList.toggle('on', +b.dataset.traffic === s.traffic));
    [...document.querySelectorAll('#pausePeople .choice')].forEach(b => b.classList.toggle('on', +b.dataset.people === s.people));
    $('toggleFestive').classList.toggle('on', !!s.festive);
    $('toggleFestive').setAttribute('aria-checked', s.festive ? 'true' : 'false');
    $('toggleFalling').classList.toggle('on', !!s.falling);
    $('toggleFalling').setAttribute('aria-checked', s.falling ? 'true' : 'false');
    $('toggleSound').classList.toggle('on', !muted);
    $('toggleSound').setAttribute('aria-checked', !muted ? 'true' : 'false');
    [...document.querySelectorAll('#title .card[data-view]')].forEach(b => b.classList.toggle('on', b.dataset.view === s.view));
    [...document.querySelectorAll('#title .card[data-time]')].forEach(b => b.classList.toggle('on', b.dataset.time === s.time));
    const bt = $('soundBtnTitle'), bh = $('soundBtnHud');
    if (bt) { bt.classList.toggle('off', muted); bt.querySelector('span').textContent = muted ? 'Sound off' : 'Sound on'; }
    if (bh) { bh.classList.toggle('off', muted); bh.querySelector('.ico').textContent = muted ? '∅' : '♪'; bh.querySelector('.lbl').textContent = muted ? 'Muted' : 'Sound'; }
    const found = g.places.reduce((n, pl) => n + (g.found.has(pl.id) ? 1 : 0), 0);
    $('foundCount').textContent = `${found} / ${g.places.length} found`;
    $('mapFound').textContent = `${found} / ${g.places.length} found`;
    const tell = $('titleTell');
    if (tell) tell.textContent = found === 0 ? 'Ready to ride' : found >= g.places.length ? 'All 39 places found' : `${found} of ${g.places.length} found — the valley is still calling`;
    if ($('titleFootProgress')) $('titleFootProgress').textContent = `${found} / ${g.places.length} found`;
  }

  syncFound() { this.syncSettings(); this._miniDirty = true; if (this.map) this.map.onFound(); }

  /* ---------- prompts / toasts / bubbles ---------- */
  setPrompt(key, text) {
    const k = `${key}|${text}`;
    if (k === this._lastPromptKey) return;
    this._lastPromptKey = k;
    const el = $('prompt');
    if (!text) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('promptKey').textContent = key || '';
    $('promptKey').style.display = key ? '' : 'none';
    $('promptText').textContent = text;
  }
  setPlace(name, kindLabel) {
    const k = `${name}|${kindLabel}`;
    if (k === this._lastPlace) return;
    this._lastPlace = k;
    $('placeName').textContent = name;
    $('placeKind').textContent = kindLabel;
  }
  updateHeading(yaw) {
    const deg = ((yaw * 180 / Math.PI) % 360 + 360) % 360;
    if (this._lastHeading !== null && Math.abs(deg - this._lastHeading) < 0.6) return;
    this._lastHeading = deg;
    const idx = ((Math.round(deg / 45) % 8) + 8) % 8;
    $('headingText').textContent = `${DIRECTIONS[idx]} · ${Math.round(deg) % 360}°`;
    if (this.compTape) this.compTape.style.transform = `translateX(${(-deg * 1.35).toFixed(1)}px)`;
  }
  _buildCompass() {
    if (!this.compTape) return;
    const spd = 1.35;
    let html = '';
    for (let c = -1; c <= 1; c++) {
      for (let i = 0; i < 24; i++) {
        const d = (i * 15 + c * 360) * spd;
        if (i % 3 === 0) html += `<span class="${i % 6 === 0 ? 'card' : ''}" style="left:${d}px">${CARDINALS[i / 3]}</span>`;
        html += `<i style="left:${d + (i % 3 === 0 ? 55 : 0)}px"></i>`;
      }
    }
    this.compTape.innerHTML = html;
  }
  setRouteHud(text) {
    const el = $('miniRoute');
    if (!text) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('routeText').textContent = text;
  }
  toast({ eyebrow = '', title = '', sub = '', big = false, gold = false, dur = 3.8 } = {}) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast${big ? ' big' : ''}${gold ? ' gold' : ''}`;
    if (eyebrow) { const e = document.createElement('span'); e.className = 'tEyebrow'; e.textContent = eyebrow; el.appendChild(e); }
    if (title) { const t = document.createElement('span'); t.className = 'tTitle'; t.textContent = title; el.appendChild(t); }
    if (sub) { const s = document.createElement('span'); s.className = 'tSub'; s.textContent = sub; el.appendChild(s); }
    box.appendChild(el);
    const live = [...box.children].filter(c => !c.classList.contains('out'));
    while (live.length > 2) { const old = live.shift(); old.classList.add('out'); setTimeout(() => old.remove(), 430); }
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 430); }, dur * 1000);
    // keep game.time-independent; dpr etc not involved
  }
  say(anchor, line, kind = 'talk', dur = 3.6) {
    const layer = $('bubbleLayer');
    let np = '', en = '';
    if (Array.isArray(line)) { [np, en] = line; } else { np = String(line || ''); }
    const el = document.createElement('div');
    el.className = `bubble ${kind}`;
    if (np) { const b = document.createElement('b'); b.textContent = np; el.appendChild(b); }
    if (en) { const s = document.createElement('span'); s.textContent = en; el.appendChild(s); }
    layer.appendChild(el);
    const b = { el, anchor, until: performance.now() / 1000 + dur };
    this.bubbles.push(b);
    while (this.bubbles.length > 4) { const old = this.bubbles.shift(); old.el.remove(); }
    requestAnimationFrame(() => el.classList.add('show'));
    return b;
  }
  _updateBubbles() {
    if (!this.bubbles.length) return;
    const cam = this.game.camera, W = window.innerWidth, H = window.innerHeight, now = performance.now() / 1000;
    const v = this._bv || (this._bv = { x: 0, y: 0, z: 0 });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (now > b.until) { b.el.remove(); this.bubbles.splice(i, 1); continue; }
      let a; try { a = typeof b.anchor === 'function' ? b.anchor() : b.anchor; } catch (e) { a = null; }
      if (!a) { b.el.style.display = 'none'; continue; }
      // project a world point with Three's camera (reuse its Vector3 through a tiny proxy)
      const V = this.game.tmpVec;
      V.set(a.x, a.y, a.z).project(cam);
      if (V.z > 1 || V.z < -1) { b.el.style.display = 'none'; continue; }
      const sx = (V.x * 0.5 + 0.5) * W, sy = (-V.y * 0.5 + 0.5) * H;
      if (sx < -80 || sx > W + 80 || sy < -40 || sy > H + 80) { b.el.style.display = 'none'; continue; }
      b.el.style.display = '';
      b.el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(Math.min(sy, H - 70))}px) translate(-50%, -100%)`;
      b.el.style.zIndex = String(10 + i);
    }
  }
  clearBubbles() { for (const b of this.bubbles) b.el.remove(); this.bubbles.length = 0; }

  /* ---------- frame update ---------- */
  frame(dt) {
    const g = this.game, p = g.player;
    this._updateBubbles();
    // speedometer
    const kmh = Math.round(Math.abs(p.speed) * 3.6);
    const boost = !!p.boosting && !p.onFoot;
    if (kmh !== this._lastKmh || boost !== this._lastBoost) {
      this._lastKmh = kmh; this._lastBoost = boost;
      $('speedVal').textContent = String(kmh);
      $('boostTag').classList.toggle('hidden', !boost);
      this._drawSpeedo(kmh, boost);
    }
    this.updateHeading(p.yaw);
    // mode pill
    const mode = this.selfie ? 'SELFIE' : p.onFoot ? 'ON FOOT' : p.falling ? 'DOWN' : 'RIDING';
    if (mode !== this._lastModePill) { this._lastModePill = mode; $('modePill').textContent = mode; }
    // minimap at ~11 fps
    this._miniT -= dt;
    if (this._miniT <= 0) { this._miniT = 0.085; this._drawMinimap(); }
    // touch walk/ride button label
    if (this.isTouch) {
      const lbl = p.onFoot ? '🏍<small>Ride</small>' : '🚶<small>Walk</small>';
      if (lbl !== this._lastActionLabel) { this._lastActionLabel = lbl; const b = $('touchAction'); if (b) b.innerHTML = lbl; }
    }
  }

  _drawSpeedo(kmh, boost) {
    const c = this.gaugeCtx, d = this.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, 240, 150);
    const cx = 120, cy = 122, r = 88;
    const a0 = Math.PI * 1.02, a1 = Math.PI * 1.98, span = a1 - a0;
    // backdrop glow wedge
    const grad = c.createRadialGradient(cx, cy, 20, cx, cy, 120);
    grad.addColorStop(0, 'rgba(13,11,9,0.62)'); grad.addColorStop(0.72, 'rgba(13,11,9,0.5)'); grad.addColorStop(1, 'rgba(13,11,9,0)');
    c.fillStyle = grad; c.beginPath(); c.arc(cx, cy, 122, 0, TAU); c.fill();
    // base arc
    c.lineCap = 'round';
    c.lineWidth = 9; c.strokeStyle = 'rgba(245,240,230,0.17)';
    c.beginPath(); c.arc(cx, cy, r, a0, a1); c.stroke();
    // ticks
    for (let i = 0; i <= 14; i++) {
      const a = a0 + span * (i / 14), major = i % 2 === 0;
      const r1 = r + 9, r2 = r + (major ? 18 : 13);
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      c.lineWidth = major ? 1.8 : 1.1; c.strokeStyle = major ? 'rgba(245,240,230,0.62)' : 'rgba(245,240,230,0.3)'; c.stroke();
    }
    // value arc
    const frac = Math.max(0, Math.min(1, kmh / 140));
    if (frac > 0.004) {
      const g2 = c.createLinearGradient(cx - r, 0, cx + r, 0);
      g2.addColorStop(0, '#c9a66b'); g2.addColorStop(0.55, '#f2a32b'); g2.addColorStop(1, boost ? '#fff1c9' : '#ffcf7a');
      c.lineWidth = boost ? 9.5 : 8; c.strokeStyle = g2; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy, r, a0, a0 + span * frac); c.stroke();
      // glow bead at the end
      const ea = a0 + span * frac;
      c.beginPath(); c.arc(cx + Math.cos(ea) * r, cy + Math.sin(ea) * r, 5.5, 0, TAU); c.fillStyle = '#fff3d6'; c.fill();
    }
    // labels 0 and 140 tiny
    c.font = '600 9px Mukta, sans-serif'; c.fillStyle = 'rgba(245,240,230,0.5)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('0', cx + Math.cos(a0) * (r - 19), cy + Math.sin(a0) * (r - 19) + 2);
    c.fillText('140', cx + Math.cos(a1) * (r - 22), cy + Math.sin(a1) * (r - 22) + 2);
  }

  _drawMinimap() {
    const c = this.miniCtx, W = 360, H = 360, cx = W / 2, cy = H / 2, R = 178;
    const g = this.game, p = g.player, k = 0.5;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
    c.fillStyle = '#241d17'; c.fillRect(0, 0, W, H);
    // subtle paper grain blocks
    c.fillStyle = 'rgba(201,166,107,0.05)';
    c.beginPath(); c.arc(cx, cy, 120, 0, TAU); c.fill();
    const px = x => cx + (x - p.x) * k, py = z => cy + (z - p.z) * k;
    // river (only if near)
    c.strokeStyle = 'rgba(104,150,172,0.55)'; c.lineWidth = 7; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); let started = false;
    for (const [x, z] of g.river) { if (Math.abs(x - p.x) > 900 || Math.abs(z - p.z) > 900) { started = false; continue; } if (!started) { c.moveTo(px(x), py(z)); started = true; } else c.lineTo(px(x), py(z)); }
    c.stroke();
    // roads
    for (const s of g.world.graph.segments) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      if (Math.abs(mx - p.x) > 480 || Math.abs(mz - p.z) > 480) continue;
      const w = Math.max(3.5, Math.min(18, s.width * k));
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(10,8,6,0.55)'; c.lineWidth = w + 3; c.beginPath(); c.moveTo(px(s.ax), py(s.az)); c.lineTo(px(s.bx), py(s.bz)); c.stroke();
      c.strokeStyle = ROAD_COLORS[s.type] || ROAD_COLORS.lane; c.lineWidth = w;
      c.setLineDash(s.type === 'path' ? [6, 6] : []);
      c.beginPath(); c.moveTo(px(s.ax), py(s.az)); c.lineTo(px(s.bx), py(s.bz)); c.stroke();
    }
    c.setLineDash([]);
    // golden route
    if (g.route && g.route.points && g.route.points.length > 1) {
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.strokeStyle = 'rgba(242,163,43,0.28)'; c.lineWidth = 15;
      c.beginPath(); g.route.points.forEach(([x, z], i) => i ? c.lineTo(px(x), py(z)) : c.moveTo(px(x), py(z))); c.stroke();
      c.strokeStyle = '#ffb43a'; c.lineWidth = 6;
      c.beginPath(); g.route.points.forEach(([x, z], i) => i ? c.lineTo(px(x), py(z)) : c.moveTo(px(x), py(z))); c.stroke();
    }
    // markers
    for (const item of g.allPlaces) {
      if (Math.abs(item.x - p.x) > 380 || Math.abs(item.z - p.z) > 380) continue;
      const x = px(item.x), y = py(item.z), found = g.found.has(item.id);
      const sel = this.map && this.map.selected && this.map.selected.id === item.id;
      if (item.bonus) {
        c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
        c.fillStyle = found ? '#57c08c' : '#241d17'; c.strokeStyle = found ? '#123a27' : '#c9a66b'; c.lineWidth = 2.5;
        c.fillRect(-6, -6, 12, 12); c.strokeRect(-6, -6, 12, 12); c.restore();
      } else {
        const rad = item.big ? 7 : 5.5;
        c.beginPath(); c.arc(x, y, rad, 0, TAU);
        if (found) { c.fillStyle = '#f2a32b'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#1c140d'; c.stroke(); }
        else { c.fillStyle = 'rgba(36,29,23,0.85)'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = 'rgba(245,240,230,0.82)'; c.stroke(); }
      }
      if (sel) { c.beginPath(); c.arc(x, y, 13 + Math.sin(performance.now() / 260) * 1.5, 0, TAU); c.strokeStyle = '#ffe2a6'; c.lineWidth = 2.5; c.stroke(); }
    }
    // parked bike while on foot
    if (p.onFoot) {
      const bx = px(g.bikePos.x), by = py(g.bikePos.z);
      c.beginPath(); c.arc(bx, by, 7, 0, TAU); c.fillStyle = '#f2a32b'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#1c140d'; c.stroke();
      c.fillStyle = '#1c140d'; c.font = '700 10px Mukta, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('B', bx, by + 0.5);
    }
    // player arrow
    c.save(); c.translate(cx, cy); c.rotate(p.yaw);
    c.beginPath(); c.moveTo(0, -15); c.lineTo(10, 11); c.lineTo(0, 6); c.lineTo(-10, 11); c.closePath();
    c.fillStyle = '#fff8ea'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#182b4c'; c.stroke();
    c.restore();
    // soft vignette
    const vg = c.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    c.restore();
  }

  /* ---------- binding ---------- */
  _bind() {
    const g = this.game;
    const click = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', (e) => { e.preventDefault(); fn(e); }); };
    click('go', () => g.startRide());
    click('aboutBtnTitle', () => this.openAbout());
    click('aboutClose', () => this.closeAbout());
    click('soundBtnTitle', () => g.toggleMute());
    click('soundBtnHud', () => g.toggleMute());
    click('viewBtn', () => g.cycleView());
    click('pauseBtn', () => g.openPause());
    click('whereBtn', () => g.openMap());
    click('mapDiscBtn', () => g.openMap());
    click('routeCancel', () => g.cancelRoute());
    document.querySelectorAll('#title .card[data-view]').forEach(b => b.addEventListener('click', () => g.setView(b.dataset.view)));
    document.querySelectorAll('#title .card[data-time]').forEach(b => b.addEventListener('click', () => g.setTime(b.dataset.time)));
    // about overlay backdrop
    $('aboutOverlay').addEventListener('pointerdown', (e) => { if (e.target === $('aboutOverlay')) this.closeAbout(); });
    this.map.bind();

    // touch joystick
    const joy = $('joy'), knob = $('joyKnob');
    let joyId = null;
    const setJoy = (e) => {
      const r = joy.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
      let dx = e.clientX - mx, dy = e.clientY - my;
      const max = r.width * 0.33, len = Math.hypot(dx, dy);
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / max, ny = dy / max, dead = 0.14;
      this.touchState.dx = Math.abs(nx) < dead ? 0 : Math.max(-1, Math.min(1, (nx - Math.sign(nx) * dead) / (1 - dead)));
      this.touchState.dy = Math.abs(ny) < dead ? 0 : Math.max(-1, Math.min(1, (ny - Math.sign(ny) * dead) / (1 - dead)));
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); joyId = e.pointerId; try { joy.setPointerCapture(joyId); } catch (err) {} this.enableTouch(); setJoy(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId !== joyId) return; e.preventDefault(); setJoy(e); });
    const endJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; knob.style.transform = 'translate(0px, 0px)'; this.touchState.dx = 0; this.touchState.dy = 0; };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy); joy.addEventListener('lostpointercapture', endJoy);

    document.querySelectorAll('.tbtn').forEach(btn => {
      const act = btn.dataset.touch;
      if (act === 'boost') {
        const on = (e) => { e.preventDefault(); this.touchState.boost = true; btn.classList.add('down'); try { btn.setPointerCapture(e.pointerId); } catch (err) {} };
        const off = () => { this.touchState.boost = false; btn.classList.remove('down'); };
        btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off); btn.addEventListener('pointercancel', off); btn.addEventListener('lostpointercapture', off);
        return;
      }
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); btn.classList.add('down');
        if (act === 'horn') g.horn();
        else if (act === 'namaste') g.namaste();
        else if (act === 'action') g.toggleFoot();
        else if (act === 'view') g.cycleView();
        else if (act === 'map') g.openMap();
      });
      const up = () => btn.classList.remove('down');
      btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
    });
    // pause controls
    click('pauseResume', () => g.closePause());
    click('pauseResumeX', () => g.closePause());
    click('pauseReset', () => { g.closePause(); g.resetToStart(); });
    click('pauseTitle', () => { g.closePause(); g.returnToTitle(); });
    document.querySelectorAll('#pauseView .choice').forEach(b => b.addEventListener('click', () => g.setView(b.dataset.view)));
    document.querySelectorAll('#pauseTime .choice').forEach(b => b.addEventListener('click', () => g.setTime(b.dataset.time)));
    document.querySelectorAll('#pauseTraffic .choice').forEach(b => b.addEventListener('click', () => g.setTraffic(+b.dataset.traffic)));
    document.querySelectorAll('#pausePeople .choice').forEach(b => b.addEventListener('click', () => g.setPeople(+b.dataset.people)));
    click('toggleFestive', () => g.setFestive(!g.settings.festive));
    click('toggleFalling', () => g.setFalling(!g.settings.falling));
    click('toggleSound', () => g.toggleMute());
    // first touch anywhere turns on touch controls
    window.addEventListener('touchstart', () => this.enableTouch(), { passive: true, once: true });
  }

  openAbout() {
    $('aboutOverlay').classList.remove('hidden');
    $('aboutOverlay').scrollTop = 0;
  }
  closeAbout() { $('aboutOverlay').classList.add('hidden'); }
  openPauseOverlay() {
    this.syncSettings();
    $('pauseOverlay').classList.remove('hidden');
    $('pauseOverlay').scrollTop = 0;
  }
  closePauseOverlay() { $('pauseOverlay').classList.add('hidden'); }
}
