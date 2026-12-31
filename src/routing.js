// Road graph, nearest-point lookup and route finding on the real Kathmandu road data.
// Graph building follows the original game: nodes at shared polyline points, edges split at
// junctions, one-way streets respected, A* weighted by road class.

export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + dx * t, z = az + dz * t;
  return { dist: Math.hypot(px - x, pz - z), x, z, t };
}

export function distToPolyline(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]).dist;
    if (d < best) best = d;
  }
  return best;
}

export function pointInRect(x, z, r) { return x >= r[0] && z >= r[1] && x <= r[2] && z <= r[3]; }

const GKEY = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
const nkey = (x, z) => `${Math.round(x * 2)},${Math.round(z * 2)}`;

export class RoadGraph {
  constructor(roads) {
    this.roads = roads;
    this.nodes = [];
    this.nodeIds = new Map();
    this.edges = [];
    this.adj = [];
    this.segments = [];
    this.segByType = { path: [], lane: [], main: [], ring: [] };
    this.polysByType = { path: [], lane: [], main: [], ring: [] };
    this.grid = new Map();
    this.nodeGrid = new Map();
    this.GS = 64;

    // Pass 1: count how many roads touch each point (junctions are shared points).
    const visits = [];
    for (const road of roads) {
      const seen = new Set();
      for (const [x, z] of road.pts) {
        const k = nkey(x, z);
        let id = this.nodeIds.get(k);
        if (id === undefined) {
          id = this.nodes.length; this.nodeIds.set(k, id);
          this.nodes.push({ id, x, z }); this.adj.push([]); visits.push(0);
        }
        if (!seen.has(k)) { seen.add(k); visits[id]++; }
      }
    }
    // Pass 2: split each road into edges at junction nodes and road ends.
    for (const road of roads) {
      const pts = road.pts;
      let a = -1, aIdx = 0;
      for (let i = 0; i < pts.length; i++) {
        const id = this.nodeIds.get(nkey(pts[i][0], pts[i][1]));
        const last = i === pts.length - 1;
        if (a < 0) { a = id; aIdx = i; }
        if ((visits[id] > 1 && i > aIdx) || last) {
          if (id !== a) this._addEdge(a, id, road, pts.slice(aIdx, i + 1));
          a = id; aIdx = i;
        }
      }
      const bucket = this.polysByType[road.type] || (this.polysByType[road.type] = []);
      const flat = new Float32Array(pts.length * 2);
      for (let i = 0; i < pts.length; i++) { flat[i * 2] = pts[i][0]; flat[i * 2 + 1] = pts[i][1]; }
      bucket.push(flat);
    }
    for (let ei = 0; ei < this.edges.length; ei++) this._indexEdge(ei);
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i], k = GKEY(Math.floor(n.x / this.GS), Math.floor(n.z / this.GS));
      let b = this.nodeGrid.get(k); if (!b) { b = []; this.nodeGrid.set(k, b); } b.push(i);
    }
    // A* scratch buffers (reused between calls).
    const n = this.nodes.length;
    this._g = new Float64Array(n); this._f = new Float64Array(n);
    this._prevN = new Int32Array(n); this._prevE = new Int32Array(n);
    this._closed = new Uint8Array(n);
  }

  _addEdge(a, b, road, pts) {
    const cum = new Float64Array(pts.length);
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      cum[i] = len;
    }
    if (len < 0.01) return;
    const ei = this.edges.length;
    const e = { a, b, ei, pts, cum, len, c: road.c ?? 5, one: !!road.one, width: road.width, type: road.type, name: road.name };
    this.edges.push(e);
    this.adj[a].push({ ei, to: b, dir: 1 });
    this.adj[b].push({ ei, to: a, dir: -1 });
    const A = this.nodes[a], B = this.nodes[b];
    const s = { a, b, ax: A.x, az: A.z, bx: B.x, bz: B.z, width: e.width, type: e.type, name: e.name, ei };
    this.segments.push(s);
    (this.segByType[e.type] || (this.segByType[e.type] = [])).push(s);
    return ei;
  }

  // Link a hand-added footpath point (for example the Swayambhu stairway foot) to the
  // nearest street node, so routes can reach it.
  connectToStreet(x, z, maxD = 200) {
    const id = this.nodeIds.get(nkey(x, z));
    if (id === undefined) return false;
    const n = this.nodes[id], GS = this.GS, R = Math.ceil(maxD / GS);
    const cx = Math.floor(x / GS), cz = Math.floor(z / GS);
    const seen = new Set();
    let best = null, bd = maxD;
    for (let i = cx - R; i <= cx + R; i++) for (let j = cz - R; j <= cz + R; j++) {
      const b = this.grid.get(GKEY(i, j)); if (!b) continue;
      for (const ei of b) {
        if (seen.has(ei)) continue; seen.add(ei);
        const e = this.edges[ei]; if (e.type === 'path') continue;
        if (e.a === id || e.b === id) return false;
        const r = this._edgeNearest(ei, x, z);
        const score = r.dist - Math.min(2.5, e.width * 0.1);
        if (score < bd) { bd = score; best = { ei, r }; }
      }
    }
    if (!best) return false;
    const e = this.edges[best.ei];
    const da = Math.hypot(this.nodes[e.a].x - best.r.px, this.nodes[e.a].z - best.r.pz);
    const db = Math.hypot(this.nodes[e.b].x - best.r.px, this.nodes[e.b].z - best.r.pz);
    const to = da <= db ? e.a : e.b, T = this.nodes[to];
    const ei = this._addEdge(id, to, { c: 8, one: false, width: 3.6, type: 'lane', name: 'Swayambhu Steps' }, [[n.x, n.z], [T.x, T.z]]);
    if (ei !== undefined) this._indexEdge(ei);
    return true;
  }

  _indexEdge(ei) {
    const pts = this.edges[ei].pts, GS = this.GS;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const [x, z] of pts) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z; }
    const x0 = Math.floor((minx - 1) / GS), x1 = Math.floor((maxx + 1) / GS), z0 = Math.floor((minz - 1) / GS), z1 = Math.floor((maxz + 1) / GS);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = GKEY(cx, cz); let b = this.grid.get(k); if (!b) { b = []; this.grid.set(k, b); } b.push(ei);
    }
  }

  _edgeNearest(ei, x, z) {
    const e = this.edges[ei], pts = e.pts;
    let bd = Infinity, bx = 0, bz = 0, bi = 0, bt = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const r = segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (r.dist < bd) { bd = r.dist; bx = r.x; bz = r.z; bi = i; bt = r.t; }
    }
    return { dist: bd, px: bx, pz: bz, t: (e.cum[bi] + bt * (e.cum[bi + 1] - e.cum[bi])) / (e.len || 1) };
  }

  nearestSegment(x, z) {
    const GS = this.GS, cx = Math.floor(x / GS), cz = Math.floor(z / GS);
    let best = null, bd = Infinity;
    const seen = new Set();
    const scan = (r0, r1) => {
      for (let i = cx - r0; i <= cx + r0; i++) for (let j = cz - r0; j <= cz + r0; j++) {
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== r0) continue;
        const b = this.grid.get(GKEY(i, j)); if (!b) continue;
        for (const ei of b) {
          if (seen.has(ei)) continue; seen.add(ei);
          const e = this.edges[ei];
          const r = this._edgeNearest(ei, x, z);
          const score = r.dist - Math.min(2.5, e.width * 0.08);
          if (score < bd) {
            bd = score;
            const A = this.nodes[e.a], B = this.nodes[e.b];
            best = { a: e.a, b: e.b, ax: A.x, az: A.z, bx: B.x, bz: B.z, width: e.width, type: e.type, name: e.name, ei, px: r.px, pz: r.pz, t: r.t, dist: r.dist };
          }
        }
      }
    };
    scan(1, 1);
    if (!best || best.dist > GS) { scan(4, 4); }
    if (!best || best.dist > GS * 4) {
      for (let ei = 0; ei < this.edges.length; ei++) {
        const e = this.edges[ei];
        const r = this._edgeNearest(ei, x, z);
        const score = r.dist - Math.min(2.5, e.width * 0.08);
        if (score < bd) {
          bd = score;
          const A = this.nodes[e.a], B = this.nodes[e.b];
          best = { a: e.a, b: e.b, ax: A.x, az: A.z, bx: B.x, bz: B.z, width: e.width, type: e.type, name: e.name, ei, px: r.px, pz: r.pz, t: r.t, dist: r.dist };
        }
      }
    }
    return best;
  }

  nearestRoadInfo(x, z) {
    const s = this.nearestSegment(x, z);
    return { dist: s.dist, width: s.width, type: s.type, name: s.name, px: s.px, pz: s.pz, si: 0, ri: s.ei };
  }

  nearestNode(x, z) {
    const GS = this.GS, cx = Math.floor(x / GS), cz = Math.floor(z / GS);
    let best = -1, bd = Infinity;
    const scan = (r0) => {
      for (let i = cx - r0; i <= cx + r0; i++) for (let j = cz - r0; j <= cz + r0; j++) {
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== r0) continue;
        const b = this.nodeGrid.get(GKEY(i, j)); if (!b) continue;
        for (const id of b) {
          const n = this.nodes[id]; const d = (n.x - x) ** 2 + (n.z - z) ** 2;
          if (d < bd) { bd = d; best = id; }
        }
      }
    };
    for (let r = 0; r <= 3 && best < 0; r++) scan(r);
    if (best < 0 || bd > (GS * 3) ** 2) {
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i]; const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }

  nearestOnNetwork(x, z) {
    const s = this.nearestSegment(x, z);
    const da = Math.hypot(s.px - s.ax, s.pz - s.az);
    const db = Math.hypot(s.px - s.bx, s.pz - s.bz);
    const node = da <= db ? s.a : s.b;
    return { x: s.px, z: s.pz, node, info: s };
  }

  // A* from (fromX, fromZ) to (toX, toZ) over the real road edges. Starts and ends at the
  // nearest road edge (not just a node), respects one-way streets and returns the road
  // polyline of the route as [x, z] points.
  shortestPath(fromX, fromZ, toX, toZ) {
    const sA = this.nearestSegment(fromX, fromZ), sB = this.nearestSegment(toX, toZ);
    if (!sA || !sB) return [];
    const nodes = this.nodes, adj = this.adj, edges = this.edges;
    const g = this._g, f = this._f, prevN = this._prevN, prevE = this._prevE, closed = this._closed;
    g.fill(Infinity); prevN.fill(-1); prevE.fill(-1); closed.fill(0);
    const tA = nodes[sB.a], tB = nodes[sB.b];
    const starts = [sA.a, sA.b], targets = new Set(starts.includes(sB.a) || starts.includes(sB.b) ? starts.filter(n => n === sB.a || n === sB.b) : [sB.a, sB.b]);
    const heap = [];
    const push = (node, score) => {
      heap.push([score, node]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let l = i * 2 + 1, r = l + 1, m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m;
        }
      }
      return top;
    };
    const h = i => {
      const n = nodes[i];
      const d1 = Math.hypot(n.x - tA.x, n.z - tA.z), d2 = Math.hypot(n.x - tB.x, n.z - tB.z);
      return Math.min(d1, d2) * 0.8;
    };
    for (const sn of starts) {
      const n = nodes[sn];
      const d0 = Math.hypot(n.x - fromX, n.z - fromZ);
      if (d0 < g[sn]) { g[sn] = d0; f[sn] = d0 + h(sn); prevN[sn] = -2; push(sn, f[sn]); }
    }
    let end = -1;
    while (heap.length) {
      const top = pop(), u = top[1];
      if (closed[u]) continue;
      closed[u] = 1;
      if (targets.has(u)) { end = u; break; }
      for (const e of adj[u]) {
        if (e.dir < 0 && edges[e.ei].one) continue;
        const v = e.to;
        if (closed[v]) continue;
        const ed = edges[e.ei];
        const w = ed.len * (ed.c <= 3 ? 0.8 : ed.c <= 5 ? 1.2 : 1.8);
        const ng = g[u] + w;
        if (ng < g[v]) { g[v] = ng; f[v] = ng + h(v); prevN[v] = u; prevE[v] = e.ei; push(v, f[v]); }
      }
    }
    if (end < 0) return [[fromX, fromZ], [toX, toZ]];
    const chain = [];
    for (let c = end; c >= 0 && c !== -2; c = prevN[c]) chain.push(c);
    chain.reverse();
    const pts = [];
    const add = (x, z) => {
      const l = pts[pts.length - 1];
      if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.05) pts.push([x, z]);
    };
    for (let i = 0; i < chain.length - 1; i++) {
      const u = chain[i], v = chain[i + 1], e = edges[prevE[v]];
      if (e.a === u) { for (let k = (i === 0 ? 0 : 1); k < e.pts.length; k++) add(e.pts[k][0], e.pts[k][1]); }
      else { for (let k = (i === 0 ? e.pts.length - 1 : e.pts.length - 2); k >= 0; k--) add(e.pts[k][0], e.pts[k][1]); }
    }
    if (!pts.length) pts.push([nodes[end].x, nodes[end].z]);
    return pts;
  }
}
