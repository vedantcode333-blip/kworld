import { KIND_META, EXTRA_SPOTS, ALL_PLACES, RIVER } from './data.js';
import { OD } from './geodata.js';
import POIS from './pois.json';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const POI_KINDS = ['Bus stop / chowk', 'School / college', 'Clinic / hospital', 'Shop', 'Cafe / food', 'Landmark', 'Local spot'];
const BOUNDS = { xmin: -4300, xmax: 6200, zmin: -3200, zmax: 4800 };
const MAP_W = 1280, MAP_H = 1100;

function fmtDist(m) { return m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`; }

export class MapUI {
  constructor(ui, game) {
    this.ui = ui; this.game = game;
    this.selected = null;
    this.results = [];
    this.hits = [];
    this.open = false;
    this.pointers = new Map();
    this.drag = null; this.moved = false; this.pinch = null;
    this.view = { cx: 950, cz: 820, zoom: 0.97 };
    this._hasOpened = false;
    this.baseScale = Math.min(MAP_W / (BOUNDS.xmax - BOUNDS.xmin), MAP_H / (BOUNDS.zmax - BOUNDS.zmin));
    this.minZoom = 0.9; this.maxZoom = 9;
    this.pois = [];
    POIS.forEach((p, i) => {
      const [k, en, np, x, z] = p;
      if (x < BOUNDS.xmin || x > BOUNDS.xmax || z < BOUNDS.zmin || z > BOUNDS.zmax) return;
      if (!en && !np) return;
      this.pois.push({ poi: true, pi: i, id: `poi${i}`, kind: 'poi', k, kindLabel: POI_KINDS[k] || 'Local spot', en: en || np, np: en ? (np || '') : '', x, z, r: 30, t: '' });
    });
    // index POIs by pi for quick lookup
    this.poiByPi = new Map();
    for (const q of this.pois) this.poiByPi.set(q.pi, q);
    this.canvas = $('mapCanvas'); this.ctx = this.canvas.getContext('2d');
    this.wrap = $('mapWrap');
    this._cacheEls();
    this._buildRoadLabels();
  }
  _cacheEls() {
    this.overlay = $('mapOverlay'); this.search = $('mapSearch'); this.searchBox = this.search.parentElement;
    this.resultsEl = $('searchResults'); this.listEl = $('mapList'); this.listSub = $('mapListSub');
    this.card = $('placeCard');
  }
  _buildRoadLabels() {
    // one label position (midpoint of the longest segment) for each named main road / ring
    const best = new Map();
    for (const s of this.game.world.graph.segments) {
      if (s.type !== 'ring' && s.type !== 'main' || !s.name) continue;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      if (len < 90) continue;
      const prev = best.get(s.name);
      if (!prev || len > prev.len) best.set(s.name, { len, x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2, a: Math.atan2(s.bz - s.az, s.bx - s.ax) });
    }
    this.roadLabels = [...best.entries()].map(([name, o]) => ({ name, ...o }));
  }

  /* ---------- open / close ---------- */
  show() {
    this.open = true;
    this.overlay.classList.remove('hidden');
    this.search.value = ''; this.searchBox.classList.remove('hasText');
    this.resultsEl.classList.add('hidden'); this.resultsEl.innerHTML = ''; this.results = [];
    if (!this._hasOpened) {
      this._hasOpened = true;
      this.view = { cx: 950, cz: 820, zoom: 0.97 };
      this.clampView();
    }
    this.onFound();
    if (!this.selected) {
      const near = this._nearestPlace(this.game.player.x, this.game.player.z);
      this.select(near, { pan: false, silent: true });
    } else {
      this.updateCard();
    }
    this.render();
  }
  hide() {
    this.open = false;
    this.overlay.classList.add('hidden');
    this.search.blur();
    this.resultsEl.classList.add('hidden');
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) document.activeElement && document.activeElement.blur && document.activeElement.blur();
  }
  onFound() {
    if (this.selected && !this.selected.poi && this.selected.id && this.selected.en) {
      const fresh = ALL_PLACES.find(p => p.id === this.selected.id);
      if (fresh) this.selected = fresh;
    }
    if (!this.open) return;
    this.refreshList();
    this.updateCard();
    this.render();
  }

  /* ---------- selection / card / list ---------- */
  _nearestPlace(x, z) {
    let best = ALL_PLACES[0], bd = Infinity;
    for (const p of ALL_PLACES) { const d = Math.hypot(p.x - x, p.z - z) - p.r; if (d < bd) { bd = d; best = p; } }
    return best;
  }
  _placeByKey(id) { return ALL_PLACES.find(p => p.id === id) || null; }

  select(item, { pan = false, silent = false } = {}) {
    if (!item) return;
    this.selected = item;
    if (pan) {
      this.view.cx = item.x; this.view.cz = item.z; this.view.zoom = Math.max(this.view.zoom, 3.3);
      this.clampView();
    }
    this.updateCard();
    if (this.open) {
      this.refreshList();
      this.render();
      if (!silent) this.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  updateCard() {
    const g = this.game, it = this.selected, found = $('pcFound'), btnR = $('rideThereBtn'), btnS = $('startHereBtn');
    if (!it) { return; }
    const meta = KIND_META[it.kind];
    $('pcKind').textContent = meta ? meta.label : (it.poi ? it.kindLabel : 'Place');
    $('pcName').textContent = it.en;
    $('pcNp').textContent = it.np || '';
    $('pcNp').style.display = it.np ? '' : 'none';
    const dist = Math.hypot(it.x - g.player.x, it.z - g.player.z);
    const road = g.world.graph.nearestRoadInfo(it.x, it.z);
    let text = it.t;
    if (it.poi) text = `${it.kindLabel}. A real spot from the OpenStreetMap map of the valley. Set a golden route if you would like to take a look.`;
    $('pcText').textContent = text || '';
    // found badge
    let foundTxt = 'Not found yet', cls = '';
    if (it.poi) { foundTxt = 'Map spot'; }
    else if (it.bonus) { foundTxt = g.found.has(it.id) ? 'Bonus found ✓' : 'Bonus spot'; cls = g.found.has(it.id) ? 'found bonus' : 'bonus'; }
    else if (g.found.has(it.id)) { foundTxt = 'Found ✓'; cls = 'found'; }
    found.textContent = foundTxt; found.className = `pcFound ${cls}`;
    // meta row
    const bits = [];
    bits.push(`${fmtDist(dist)} from you`);
    bits.push(road.dist < 3 ? `on ${road.name}` : `off ${road.name} by ${fmtDist(road.dist)}`);
    if (it.poi) bits.push('Map spot');
    else if (it.bonus) bits.push('Bonus · not in the 39');
    else bits.push('Counts toward the 39');
    $('pcMeta').innerHTML = bits.map(b => `<span>${b.replace(/</g, '&lt;')}</span>`).join('');
    // hints
    let hint = '';
    if (it.id === 'swayambhu') hint = 'Ride or fast-travel to the stairs at the foot of the hill, park the Bullet, press E and climb on foot. The summit only counts on foot.';
    else if (it.id === 'boudha') hint = 'Arriving marks it found. For the full ritual, walk the kora clockwise and press N at the prayer wheels and the butter lamps.';
    else if (it.bonus && !g.found.has(it.id)) hint = 'A bonus spot, outside the 39. Fast travel is allowed — the ridge view is worth it.';
    else if (!it.poi && g.found.has(it.id)) hint = 'Already in your notebook. Ride there again for the view, or start from here.';
    else if (it.poi) hint = 'Map spots do not count toward the 39. Ride there to see what is around.';
    else hint = `Get within ${it.r} m of ${it.en} to mark it found. Fast travel marks it found too.`;
    $('pcHint').textContent = hint;
    $('pcHint').style.display = hint ? '' : 'none';
    // buttons
    const here = dist < 22;
    btnR.disabled = here;
    btnS.disabled = here && !g.player.onFoot;
    btnR.querySelector('span').textContent = here ? 'you are here' : '→ golden route';
    btnS.querySelector('span').textContent = it.id === 'swayambhu' ? '→ stairs base' : (it.poi ? '→ nearest road' : '→ fast travel');
    $('startHereBtn').style.display = it.poi ? 'none' : '';
  }
  refreshList() {
    const g = this.game;
    const html = ALL_PLACES.map((p, i) => {
      const f = g.found.has(p.id);
      const sel = this.selected && this.selected.id === p.id;
      return `<button class="mlItem${f ? ' found' : ''}${sel ? ' on' : ''}" data-id="${p.id}">
        <span class="num">${String(i + 1).padStart(2, '0')}</span>
        <span class="dot ${p.bonus ? 'bonus' : f ? 'found' : ''}"></span>
        <span class="nm">${p.en.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>
        <span class="np">${p.np || ''}</span>
      </button>`;
    }).join('');
    this.listEl.innerHTML = html;
    const pf = g.places.filter((p) => g.found.has(p.id)).length, bf = g.bonus.filter((p) => g.found.has(p.id)).length;
    this.listSub.textContent = `${pf} of ${g.places.length} found · ${bf} / ${g.bonus.length} bonus`;
  }

  /* ---------- search ---------- */
  _onSearchInput() {
    const q = this.search.value.trim().toLowerCase();
    this.searchBox.classList.toggle('hasText', q.length > 0);
    if (!q) { this.results = []; this.resultsEl.classList.add('hidden'); this.resultsEl.innerHTML = ''; return; }
    const norm = s => (s || '').toLowerCase();
    const out = [];
    // places first
    for (const p of ALL_PLACES) {
      const hay = `${norm(p.en)} ${norm(p.np)} ${norm(p.id)} ${norm(KIND_META[p.kind]?.label)} ${p.bonus ? 'bonus' : ''}`;
      if (hay.includes(q)) out.push(p);
    }
    // then POIs
    let poiCount = 0;
    for (const q2 of this.pois) {
      if (poiCount >= 8) break;
      if (norm(q2.en).includes(q) || norm(q2.np).includes(q) || norm(q2.kindLabel).includes(q)) { out.push(q2); poiCount++; }
    }
    // de-dupe by id
    const seen = new Set(); const list = [];
    for (const it of out) { const key = it.poi ? it.id : it.id; if (seen.has(key)) continue; seen.add(key); list.push(it); if (list.length >= 10) break; }
    this.results = list;
    if (!list.length) {
      this.resultsEl.innerHTML = '<div class="srEmpty">Nothing by that name. Try “Boudha”, “Thamel”, “tea” or “bus”.</div>';
    } else {
      this.resultsEl.innerHTML = list.map((it, i) => {
        const g = this.game;
        let sub;
        if (it.poi) sub = `${it.kindLabel}${it.np ? ' · ' + it.np : ''} · map spot`;
        else {
          const f = g.found.has(it.id);
          sub = `${KIND_META[it.kind]?.label || 'Place'}${it.np ? ' · ' + it.np : ''} · ${it.bonus ? 'bonus spot' : f ? 'found ✓' : 'not found yet'}`;
        }
        return `<button class="srItem" data-r="${i}"><b>${(it.en || it.np).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b><small>${sub.replace(/</g, '&lt;')}</small></button>`;
      }).join('');
    }
    this.resultsEl.classList.remove('hidden');
  }
  _resultsClick(e) {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const it = this.results[+b.dataset.r]; if (!it) return;
    this.resultsEl.classList.add('hidden');
    this.select(it, { pan: true, silent: true });
  }

  /* ---------- view transform ---------- */
  get k() { return this.baseScale * this.view.zoom; }
  clampView() {
    const k = this.k, halfW = MAP_W / (2 * k), halfH = MAP_H / (2 * k);
    const hw = Math.min(halfW, (BOUNDS.xmax - BOUNDS.xmin) / 2), hh = Math.min(halfH, (BOUNDS.zmax - BOUNDS.zmin) / 2);
    this.view.cx = Math.max(BOUNDS.xmin + hw, Math.min(BOUNDS.xmax - hw, this.view.cx));
    this.view.cz = Math.max(BOUNDS.zmin + hh, Math.min(BOUNDS.zmax - hh, this.view.cz));
    this.view.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.view.zoom));
  }
  sx(x) { return (x - this.view.cx) * this.k + MAP_W / 2; }
  sy(z) { return (z - this.view.cz) * this.k + MAP_H / 2; }
  zoomAt(factor, px, py) {
    const wx = this.view.cx + (px - MAP_W / 2) / this.k, wz = this.view.cz + (py - MAP_H / 2) / this.k;
    this.view.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.view.zoom * factor));
    const k = this.k;
    this.view.cx = wx - (px - MAP_W / 2) / k; this.view.cz = wz - (py - MAP_H / 2) / k;
    this.clampView(); this.render();
  }
  _evtPx(e) { const r = this.canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (MAP_W / r.width), y: (e.clientY - r.top) * (MAP_H / r.height) }; }

  /* ---------- render ---------- */
  render() {
    if (!this.open) return;
    const c = this.ctx, g = this.game, k = this.k;
    // U converts one CSS pixel into canvas pixels so markers, labels and strokes keep
    // the same on-screen size at every viewport width.
    const U = this.U = MAP_W / Math.max(1, this.canvas.clientWidth || MAP_W);
    // paper background
    c.setTransform(1, 0, 0, 1, 0, 0);
    const bg = c.createLinearGradient(0, 0, MAP_W, MAP_H);
    bg.addColorStop(0, '#efe5d1'); bg.addColorStop(0.5, '#eadfc9'); bg.addColorStop(1, '#e4d6bc');
    c.fillStyle = bg; c.fillRect(0, 0, MAP_W, MAP_H);
    // faint grid / paper texture
    c.save();
    c.globalAlpha = 0.16; c.strokeStyle = '#a38c6b'; c.lineWidth = 1;
    for (let x = 40; x < MAP_W; x += 80) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, MAP_H); c.stroke(); }
    for (let y = 30; y < MAP_H; y += 80) { c.beginPath(); c.moveTo(0, y); c.lineTo(MAP_W, y); c.stroke(); }
    c.restore();
    // soft vignette for depth
    const vg = c.createRadialGradient(MAP_W / 2, MAP_H / 2, 300, MAP_W / 2, MAP_H / 2, 820);
    vg.addColorStop(0, 'rgba(255,248,232,0)'); vg.addColorStop(0.72, 'rgba(120,90,55,0.08)'); vg.addColorStop(1, 'rgba(84,60,36,0.3)');
    c.fillStyle = vg; c.fillRect(0, 0, MAP_W, MAP_H);

    // open green spaces
    const drawGreen = (x, z, w, h, r = 8) => {
      const X = this.sx(x), Y = this.sy(z), W = w * k, H = h * k;
      if (X + W < 0 || X > MAP_W || Y + H < 0 || Y > MAP_H) return;
      c.fillStyle = 'rgba(124,156,100,0.3)'; c.strokeStyle = 'rgba(84,114,70,0.45)'; c.lineWidth = 1 * U;
      c.beginPath(); c.roundRect(X, Y, W, H, r); c.fill(); c.stroke();
    };
    // green wash over the hilltops
    for (const h of [{ x: -1636, z: -1189, R: 285, label: 'Swayambhu Hill' }, { x: -2900, z: 2825, R: 370, label: 'Kirtipur Ridge' }]) {
      const X = this.sx(h.x), Y = this.sy(h.z), R = h.R * k;
      if (X + R < 0 || X - R > MAP_W || Y + R < 0 || Y - R > MAP_H) continue;
      const gr = c.createRadialGradient(X, Y, R * 0.05, X, Y, R);
      gr.addColorStop(0, 'rgba(120,148,92,0.42)'); gr.addColorStop(0.55, 'rgba(130,152,98,0.26)'); gr.addColorStop(1, 'rgba(130,152,98,0)');
      c.fillStyle = gr; c.beginPath(); c.arc(X, Y, R, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(96,118,76,0.35)'; c.lineWidth = 1.2 * U;
      for (const f of [0.45, 0.72, 1.0]) { c.beginPath(); c.arc(X, Y, R * f, 0, TAU); c.stroke(); }
      if (this.view.zoom > 1.25) {
        c.font = `600 ${15 * U}px Mukta, sans-serif`; c.textAlign = 'center'; c.fillStyle = 'rgba(72,94,58,0.7)';
        c.fillText(h.label, X, Y - R * 0.55);
      }
    }
    // Real water, green areas and roads from the OpenStreetMap-derived city data.
    // Drawn in world metres under one canvas transform; road paths are cached Path2D objects.
    if (OD.ready) {
      c.save();
      c.translate(MAP_W / 2 - this.view.cx * k, MAP_H / 2 - this.view.cz * k);
      c.scale(k, k);
      const visible = (minx, maxx, minz, maxz) => !((maxx - this.view.cx) * k < -MAP_W / 2 - 60 || (minx - this.view.cx) * k > MAP_W / 2 + 60 || (maxz - this.view.cz) * k < -MAP_H / 2 - 60 || (minz - this.view.cz) * k > MAP_H / 2 + 60);
      const fillPolys = (polys, fill, stroke, lw) => {
        c.beginPath();
        for (const poly of polys) {
          let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
          for (const [x, z] of poly) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z; }
          if (!visible(minx, maxx, minz, maxz)) continue;
          poly.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z));
          c.closePath();
        }
        c.fillStyle = fill; c.fill('evenodd');
        if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
      };
      fillPolys(OD.green, 'rgba(124,156,100,0.34)', 'rgba(84,114,70,0.4)', 1.2 / k);
      const ponds = [], streams = [];
      for (const poly of OD.water) {
        const closed = Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 1.5;
        (closed && poly.length >= 4 ? ponds : streams).push(poly);
      }
      fillPolys(ponds, 'rgba(104,150,176,0.85)', 'rgba(70,110,136,0.9)', 1.4 / k);
      c.lineJoin = 'round'; c.lineCap = 'round';
      for (const [lw, col] of [[Math.max(5, 16 * k) + 2.4 * U, 'rgba(70,110,136,0.9)'], [Math.max(3.4, 12 * k), 'rgba(118,164,190,0.92)'], [Math.max(1, 3 * k), 'rgba(226,238,236,0.35)']]) {
        c.strokeStyle = col; c.lineWidth = lw / k;
        c.beginPath();
        for (const poly of streams) {
          let off = false;
          for (const [x, z] of poly) {
            const X = (x - this.view.cx) * k, Y = (z - this.view.cz) * k;
            if (X < -MAP_W / 2 - 100 || X > MAP_W / 2 + 100 || Y < -MAP_H / 2 - 100 || Y > MAP_H / 2 + 100) { off = false; continue; }
            if (off) c.lineTo(x, z); else { c.moveTo(x, z); off = true; }
          }
        }
        c.stroke();
      }
      if (!this._roadPaths) {
        this._roadPaths = {};
        for (const type of ['path', 'lane', 'main', 'ring']) {
          const p2 = new Path2D();
          for (const flat of (g.world.graph.polysByType[type] || [])) {
            p2.moveTo(flat[0], flat[1]);
            for (let i = 2; i < flat.length; i += 2) p2.lineTo(flat[i], flat[i + 1]);
          }
          this._roadPaths[type] = p2;
        }
      }
      const style = {
        path: { w: 1.8, edge: 'rgba(105,80,48,0.4)', fill: '#d9bd92', minCss: 1.8, dash: true },
        lane: { w: 5.2, edge: 'rgba(66,48,28,0.6)', fill: '#f3e9d5', minCss: 2.8 },
        main: { w: 8.4, edge: 'rgba(66,48,28,0.62)', fill: '#f7eedb', minCss: 3.8 },
        ring: { w: 12.5, edge: 'rgba(66,48,28,0.66)', fill: '#eac584', minCss: 5.4 },
      };
      c.lineJoin = 'round'; c.lineCap = 'round';
      for (const type of ['path', 'lane', 'main', 'ring']) {
        const st = style[type], path = this._roadPaths[type]; if (!path) continue;
        const w = Math.max(st.w, st.minCss * U / k);
        const dash = [Math.max(2, 4.2 * U / k), Math.max(1.4, 3.2 * U / k)];
        if (type === 'path') c.setLineDash(dash);
        c.strokeStyle = st.edge; c.lineWidth = w + (type === 'ring' ? 3.0 : 2.2) * U / k; c.stroke(path);
        c.strokeStyle = st.fill; c.lineWidth = w; c.stroke(path);
        if (type === 'path') c.setLineDash([]);
      }
      c.restore();
    }
    // road names at closer zooms
    if (this.view.zoom >= 1.9) {
      c.font = `700 ${10.5 * U}px Mukta, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const rl of this.roadLabels) {
        const X = this.sx(rl.x), Y = this.sy(rl.z);
        if (X < 20 * U || X > MAP_W - 20 * U || Y < 20 * U || Y > MAP_H - 20 * U) continue;
        c.save(); c.translate(X, Y); c.rotate(Math.cos(rl.a) < 0 ? rl.a + Math.PI : rl.a);
        const txt = rl.name.toUpperCase();
        c.lineWidth = 3.5 * U; c.strokeStyle = 'rgba(240,231,213,0.9)'; c.strokeText(txt, 0, 0);
        c.fillStyle = 'rgba(92,68,42,0.82)'; c.fillText(txt, 0, 0); c.restore();
      }
      c.font = `600 ${10.5 * U}px Mukta, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const sp of EXTRA_SPOTS) {
        if (sp.name === 'Naya Baneshwar' || sp.name === 'Chabahil') continue;
        const X = this.sx(sp.x), Y = this.sy(sp.z);
        if (X < -20 * U || X > MAP_W + 20 * U || Y < -20 * U || Y > MAP_H + 20 * U) continue;
        c.beginPath(); c.arc(X, Y, 2.2 * U, 0, TAU); c.fillStyle = 'rgba(70,52,36,0.6)'; c.fill();
        c.lineWidth = 3 * U; c.strokeStyle = 'rgba(238,229,211,0.92)'; c.strokeText(sp.name, X, Y + 12 * U);
        c.fillStyle = 'rgba(64,48,32,0.78)'; c.fillText(sp.name, X, Y + 12 * U);
      }
    }
    // POI dots at close zooms
    if (this.view.zoom >= 2.6) {
      const halfW = MAP_W / (2 * k), halfH = MAP_H / (2 * k), cx = this.view.cx, cz = this.view.cz;
      c.fillStyle = 'rgba(84,62,40,0.42)';
      for (const q of this.pois) {
        if (Math.abs(q.x - cx) > halfW + 10 || Math.abs(q.z - cz) > halfH + 10) continue;
        c.beginPath(); c.arc(this.sx(q.x), this.sy(q.z), 2.0 * U, 0, TAU); c.fill();
      }
      // selected / searched POI gets a marker too
      const it = this.selected;
      if (it && it.poi) {
        const X = this.sx(it.x), Y = this.sy(it.z);
        c.beginPath(); c.arc(X, Y, 7 * U, 0, TAU); c.fillStyle = '#2f7d5a'; c.fill();
        c.lineWidth = 2.2 * U; c.strokeStyle = '#f6efdf'; c.stroke();
        this._drawLabel(it.en, X + 12 * U, Y + 1, true);
      }
    }
    // golden route
    this.hits = [];
    const route = g.route;
    if (route && route.points && route.points.length > 1) {
      c.lineJoin = 'round'; c.lineCap = 'round';
      const path = () => { c.beginPath(); route.points.forEach(([x, z], i) => i ? c.lineTo(this.sx(x), this.sy(z)) : c.moveTo(this.sx(x), this.sy(z))); };
      const rw = Math.min(7 * U, Math.max(3.4 * U, 6.5 * k));
      c.strokeStyle = 'rgba(70,44,18,0.55)'; c.lineWidth = rw + 4.5 * U; path(); c.stroke();
      c.strokeStyle = 'rgba(255,196,92,0.5)'; c.lineWidth = rw + 8 * U; path(); c.stroke();
      c.strokeStyle = '#e08a12'; c.lineWidth = rw; path(); c.stroke();
      c.setLineDash([]);
      // destination ring
      const [ex, ez] = route.points[route.points.length - 1];
      const EX = this.sx(ex), EY = this.sy(ez);
      c.beginPath(); c.arc(EX, EY, 15 * U, 0, TAU); c.strokeStyle = 'rgba(224,138,18,0.9)'; c.lineWidth = 3 * U; c.stroke();
      c.beginPath(); c.arc(EX, EY, 24 * U, 0, TAU); c.strokeStyle = 'rgba(224,138,18,0.35)'; c.lineWidth = 2 * U; c.stroke();
    }
    // place markers
    const showAllLabels = this.view.zoom >= 2.05;
    const labels = [];
    for (const it of ALL_PLACES) {
      const X = this.sx(it.x), Y = this.sy(it.z);
      if (X < -30 || X > MAP_W + 30 || Y < -30 || Y > MAP_H + 30) continue;
      const found = g.found.has(it.id);
      const sel = this.selected && this.selected.id === it.id;
      const isR = route && route.dest && route.dest.id === it.id;
      const meta = KIND_META[it.kind] || { color: '#e9a13b' };
      if (it.bonus) {
        const s = (sel ? 8.5 : 6.5) * U;
        c.save(); c.translate(X, Y); c.rotate(Math.PI / 4);
        c.fillStyle = found ? '#2f7d5a' : '#f6efdf'; c.strokeStyle = found ? '#173e2c' : '#4f6f5f'; c.lineWidth = 2.2 * U;
        c.fillRect(-s, -s, s * 2, s * 2); c.strokeRect(-s, -s, s * 2, s * 2); c.restore();
      } else {
        const R = (sel ? 9.5 : it.big ? 8 : 6.2) * U * (this.view.zoom < 1.3 ? 0.9 : 1);
        c.beginPath(); c.arc(X, Y, R + 2.2 * U, 0, TAU); c.fillStyle = 'rgba(250,244,232,0.95)'; c.fill();
        c.beginPath(); c.arc(X, Y, R, 0, TAU);
        c.fillStyle = found ? meta.color : '#fbf5e8'; c.fill();
        c.lineWidth = (sel ? 2.6 : 2.0) * U; c.strokeStyle = sel ? '#1f1710' : found ? '#3c2a18' : '#5f4b34'; c.stroke();
        if (found) { c.beginPath(); c.arc(X, Y, R * 0.34, 0, TAU); c.fillStyle = '#3c2a18'; c.fill(); }
      }
      if (sel || isR) {
        const rr = (sel ? 17 : 14) * U + Math.sin(performance.now() / 280) * 1.4 * U;
        c.beginPath(); c.arc(X, Y, rr, 0, TAU); c.strokeStyle = sel ? '#d98a12' : 'rgba(224,138,18,0.8)'; c.lineWidth = 2.2 * U; c.stroke();
      }
      this.hits.push({ x: X, y: Y, item: it });
      if (showAllLabels || sel || isR || it.big || it.most) labels.push({ it, X, Y, sel, found });
    }
    // labels (draw non-selected first, selected last on top)
    labels.sort((a, b) => (a.sel ? 1 : 0) - (b.sel ? 1 : 0));
    for (const L of labels) {
      this._drawLabel(L.it.en, L.X + (L.sel ? 15 : 11) * U, L.Y + 1.5 * U, L.sel || L.it.big, L.found, L.sel);
    }
    // parked bike while on foot
    const p = g.player;
    if (p.onFoot) {
      const BX = this.sx(g.bikePos.x), BY = this.sy(g.bikePos.z);
      c.beginPath(); c.arc(BX, BY, 7 * U, 0, TAU); c.fillStyle = '#1f1710'; c.fill(); c.lineWidth = 2.2 * U; c.strokeStyle = '#f4b64a'; c.stroke();
      c.fillStyle = '#f4d08a'; c.font = `700 ${10 * U}px Mukta, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('B', BX, BY + 0.5);
    }
    // player arrow
    const PX = this.sx(p.x), PY = this.sy(p.z);
    c.save(); c.translate(PX, PY);
    c.beginPath(); c.arc(0, 0, 14 * U, 0, TAU); c.fillStyle = 'rgba(24,43,76,0.16)'; c.fill();
    c.rotate(p.yaw);
    c.beginPath(); c.moveTo(0, -13 * U); c.lineTo(8.5 * U, 9.5 * U); c.lineTo(0, 4.5 * U); c.lineTo(-8.5 * U, 9.5 * U); c.closePath();
    c.fillStyle = '#1c3d6b'; c.fill(); c.lineWidth = 2.4 * U; c.strokeStyle = '#fbf5e8'; c.stroke();
    c.restore();
    // north indicator and scale bar
    this._drawNorth(U);
    this._drawScale(k, U);
  }
  _drawLabel(text, X, Y, bold = false, found = true, isSel = false) {
    const c = this.ctx, U = this.U || 1;
    c.save();
    c.font = `${isSel ? `700 ${14.5 * U}px` : bold ? `700 ${12 * U}px` : `600 ${11 * U}px`} Mukta, sans-serif`;
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = (isSel ? 4.5 : 3.5) * U; c.strokeStyle = 'rgba(247,239,224,0.95)'; c.strokeText(text, X, Y);
    c.fillStyle = isSel ? '#1a120c' : bold ? '#2c2118' : found ? '#3a2c1d' : 'rgba(72,58,44,0.88)';
    c.fillText(text, X, Y);
    c.restore();
  }
  _drawNorth(U) {
    const c = this.ctx;
    c.save();
    c.translate(34 * U, 34 * U);
    c.beginPath(); c.arc(0, 0, 20 * U, 0, TAU); c.fillStyle = 'rgba(250,244,233,0.9)'; c.fill(); c.lineWidth = 1.4 * U; c.strokeStyle = 'rgba(66,48,28,0.35)'; c.stroke();
    c.beginPath(); c.moveTo(0, -11 * U); c.lineTo(5.2 * U, 2 * U); c.lineTo(0, -1.5 * U); c.lineTo(-5.2 * U, 2 * U); c.closePath(); c.fillStyle = '#9a4a1d'; c.fill();
    c.font = `700 ${9.5 * U}px Mukta, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#33261a'; c.fillText('N', 0, 9 * U);
    c.restore();
  }
  _drawScale(k, U) {
    const c = this.ctx;
    const narrow = window.innerWidth <= 860;
    const canW = (narrow ? 62 : 104) * U;
    const meters = canW / k;
    const nice = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    let n = nice[0]; for (const v of nice) if (v <= meters) n = v;
    const px = n * k;
    const x = (narrow ? 12 : 18) * U, y = MAP_H - 54 * U;
    c.save();
    c.fillStyle = 'rgba(250,244,233,0.86)'; c.fillRect(x - 7 * U, y - 20 * U, px + 14 * U, 31 * U);
    c.strokeStyle = '#33261a'; c.lineWidth = 2.2 * U; c.beginPath(); c.moveTo(x, y); c.lineTo(x + px, y); c.moveTo(x, y - 4.5 * U); c.lineTo(x, y + 4.5 * U); c.moveTo(x + px, y - 4.5 * U); c.lineTo(x + px, y + 4.5 * U); c.stroke();
    c.font = `700 ${9.5 * U}px Mukta, sans-serif`; c.fillStyle = '#33261a'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.fillText(`${n >= 1000 ? (n / 1000) + ' km' : n + ' m'}`, x + px / 2, y - 5 * U);
    c.restore();
  }

  /* ---------- binding ---------- */
  bind() {
    const g = this.game;
    $('mapClose').addEventListener('click', () => g.closeMap());
    this.overlay.addEventListener('pointerdown', (e) => { if (e.target === this.overlay) g.closeMap(); });
    $('rideThereBtn').addEventListener('click', () => { if (this.selected) g.rideToSelected(this.selected); });
    $('startHereBtn').addEventListener('click', () => { if (this.selected) g.fastTravelToSelected(this.selected); });
    this.search.addEventListener('input', () => this._onSearchInput());
    $('searchClear').addEventListener('click', () => { this.search.value = ''; this._onSearchInput(); this.search.focus(); });
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (this.results.length) { this.resultsEl.classList.add('hidden'); this.select(this.results[0], { pan: true, silent: true }); this.search.blur(); } }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); g.closeMap(); }
      if (e.key === 'm' || e.key === 'M') e.stopPropagation();
    });
    this.resultsEl.addEventListener('click', (e) => this._resultsClick(e));
    this.listEl.addEventListener('click', (e) => {
      const b = e.target.closest('.mlItem'); if (!b) return;
      const it = this._placeByKey(b.dataset.id); if (it) this.select(it, { pan: true, silent: false });
    });
    $('mapZoomIn').addEventListener('click', () => this.zoomAt(1.35, MAP_W / 2, MAP_H / 2));
    $('mapZoomOut').addEventListener('click', () => this.zoomAt(1 / 1.35, MAP_W / 2, MAP_H / 2));
    $('mapCenter').addEventListener('click', () => {
      const p = this.game.player; this.view.cx = p.x; this.view.cz = p.z; this.view.zoom = Math.max(this.view.zoom, 3.0); this.clampView(); this.render();
    });
    // canvas pointer pan / pinch / click
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      const p = this._evtPx(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) { this.drag = { x: p.x, y: p.y, cx: this.view.cx, cz: this.view.cz }; this.moved = false; this.wrap.classList.add('dragging'); }
      else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), zoom: this.view.zoom, cx: this.view.cx, cz: this.view.cz, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
        this.drag = null;
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const p = this._evtPx(e); this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 2 && this.pinch) {
        const pts = [...this.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const factor = this.pinch.d > 1 ? d / this.pinch.d : 1;
        const wx = this.pinch.cx + (this.pinch.mx - MAP_W / 2) / (this.baseScale * this.pinch.zoom);
        const wz = this.pinch.cz + (this.pinch.my - MAP_H / 2) / (this.baseScale * this.pinch.zoom);
        this.view.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.pinch.zoom * factor));
        const k = this.k, mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        this.view.cx = wx - (mx - MAP_W / 2) / k; this.view.cz = wz - (my - MAP_H / 2) / k;
        this.clampView(); this.moved = true; this.render();
        return;
      }
      if (!this.drag) return;
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.moved = true;
      if (this.moved) {
        this.view.cx = this.drag.cx - dx / this.k; this.view.cz = this.drag.cz - dy / this.k;
        this.clampView(); this.render();
      }
    });
    const up = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const p = this._evtPx(e);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        this.wrap.classList.remove('dragging');
        if (!this.moved && this.drag) {
          // click: find nearest marker
          let best = null, bd = 22 * (this.U || 1);
          for (const h of this.hits) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; best = h; } }
          if (best) this.select(best.item, { pan: false, silent: true });
        }
        this.drag = null;
      } else if (this.pointers.size === 1) {
        const [pp] = [...this.pointers.values()];
        this.drag = { x: pp.x, y: pp.y, cx: this.view.cx, cz: this.view.cz };
      }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); if (!this.pointers.size) { this.drag = null; this.pinch = null; this.wrap.classList.remove('dragging'); } });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = this._evtPx(e); this.zoomAt(Math.exp(-e.deltaY * 0.0013), p.x, p.y); }, { passive: false });
    // keyboard navigation on map canvas: arrow keys pan
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (document.activeElement === this.search) return;
      const step = 70 / this.k;
      if (e.key === 'ArrowLeft') { this.view.cx -= step; this.clampView(); this.render(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { this.view.cx += step; this.clampView(); this.render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { this.view.cz -= step; this.clampView(); this.render(); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { this.view.cz += step; this.clampView(); this.render(); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { this.zoomAt(1.3, MAP_W / 2, MAP_H / 2); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { this.zoomAt(1 / 1.3, MAP_W / 2, MAP_H / 2); e.preventDefault(); }
    });
  }
}
