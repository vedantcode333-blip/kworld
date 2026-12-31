import * as THREE from 'three';
import { CROWD_LINES, SORRY_REPLIES } from './data.js';

const TAU = Math.PI * 2;
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const v3 = new THREE.Vector3(), v3b = new THREE.Vector3(), mat4 = new THREE.Matrix4(), sc = new THREE.Vector3(1, 1, 1);
const yAxis = new THREE.Vector3(0, 1, 0);

function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export class Crowd {
  constructor(scene, world, count = 70) {
    this.world = world;
    this.rand = rng(424242);
    this.people = [];
    this.walkCount = count;
    this.edges = world.graph.edges.filter(e => e.type !== 'path' && e.len > 7);
    this.density = 1;
    this.nextShout = 0;
    this.introDone = false;
    this.hubs = [
      { x: 2, z: 18, rMin: 3, rMax: 25, n: 15, y: 0 },
      { x: -26, z: 8, rMin: 2, rMax: 13, n: 4 },
      { x: 503, z: -365, rMin: 4, rMax: 15, n: 7 },
      { x: 26, z: -214, rMin: 3, rMax: 12, n: 4 },
      { x: 556, z: -1235, rMin: 3, rMax: 42, n: 11 },
      { x: 5418, z: -1913, rMin: 31, rMax: 74, n: 15, ring: true },
      { x: 1775, z: 3418, rMin: 6, rMax: 31, n: 11 },
      { x: 4062, z: -684, rMin: 5, rMax: 28, n: 8 },
      { x: -1636, z: -1189, rMin: 17, rMax: 33, n: 5 },
      { x: -1371, z: -1128, rMin: 3, rMax: 9, n: 2 },
      { x: 790, z: -1132, rMin: 3, rMax: 17, n: 4 },
      { x: 713, z: -278, rMin: 3, rMax: 13, n: 3 },
      { x: 3890, z: -1374, rMin: 5, rMax: 20, n: 5 },
      { x: 4582, z: -792, rMin: 3, rMax: 12, n: 3 },
      { x: -2900, z: 2822, rMin: 6, rMax: 44, n: 6 },
      { x: 587, z: 424, rMin: 8, rMax: 22, n: 3 },
      { x: 1142, z: 2520, rMin: 3, rMax: 12, n: 3 },
      { x: 1578, z: 3730, rMin: 3, rMax: 14, n: 3 },
      { x: 1318, z: 1077, rMin: 4, rMax: 11, n: 3 },
      { x: 980, z: -350, rMin: 4, rMax: 14, n: 3 },
      { x: 600, z: 115, rMin: 3, rMax: 13, n: 3 },
      { x: -2283, z: -1332, rMin: 6, rMax: 19, n: 3 },
      { x: 2150, z: -922, rMin: 3, rMax: 11, n: 2 },
      { x: 1157, z: 3118, rMin: 4, rMax: 16, n: 3 },
    ];
    this._makeMeshes(scene);
  }

  _makeMeshes(scene) {
    const totalBase = this.walkCount + this.hubs.reduce((a, h) => a + h.n, 0);
    this.max = Math.ceil(totalBase * 1.15) + 8;
    const bodyGeo = new THREE.CapsuleGeometry(0.205, 0.48, 3, 7);
    const headGeo = new THREE.SphereGeometry(0.158, 8, 6);
    const legGeo = new THREE.BoxGeometry(0.145, 0.62, 0.16);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xb9805a, roughness: 0.88 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2b2b33, roughness: 0.95 });
    this.bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, this.max);
    this.headMesh = new THREE.InstancedMesh(headGeo, headMat, this.max);
    this.legMesh = new THREE.InstancedMesh(legGeo, legMat, this.max * 2);
    for (const m of [this.bodyMesh, this.headMesh, this.legMesh]) { m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false; scene.add(m); }
    this.bodyMesh.count = 0; this.headMesh.count = 0; this.legMesh.count = 0;

    // create walkers and idlers up to max
    for (let i = 0; i < this.walkCount; i++) {
      const p = this._newPerson('walk', i);
      this.people.push(p);
    }
    for (const h of this.hubs) {
      for (let k = 0; k < h.n; k++) {
        const p = this._newPerson('idle', this.people.length);
        const a = this.rand() * TAU, rr = h.rMin + Math.sqrt(this.rand()) * (h.rMax - h.rMin);
        let x = h.x + Math.cos(a) * rr, z = h.z + Math.sin(a) * rr;
        if (this.world.heightAt) { /* terrain applied later per frame */ }
        p.home = { x, z };
        p.hub = h;
        p.yaw = this.rand() * TAU; p.yawTarget = p.yaw;
        p.hubAngle = a; p.hubRadius = rr; p.hubSpeed = (0.06 + this.rand() * 0.05) * (this.rand() < 0.5 ? 1 : -1);
        p.idleBob = this.rand() * TAU;
        p.x = x; p.z = z;
        this.people.push(p);
      }
    }
    // remove accidental extras beyond max from list
    this.people.length = Math.min(this.people.length, this.max);
    // colours and starting positions
    const clothing = [0xb33a34, 0x2f6f7a, 0xd08a2e, 0x5c7b46, 0x7a4e8c, 0xd7cbb8, 0x32527b, 0xb26047, 0x2e7a62, 0xe0b84f, 0x8a3038, 0xc76c8e, 0x6f8798, 0x394d36, 0xe6dfd2];
    const skins = [0xb9805a, 0xa16c48, 0xc7956f, 0x8f5f3e, 0xd1a07a];
    const col = new THREE.Color();
    this.people.forEach((p, i) => {
      p.idx = i;
      p.active = false; p.inView = true;
      p.baseColor = clothing[Math.floor(this.rand() * clothing.length)];
      p.skin = skins[Math.floor(this.rand() * skins.length)];
      p.scale = 0.9 + this.rand() * 0.17;
      if (p.mode === 'walk') this._respawn(p, 8, 47, true);
    });
    this._syncColors();
    this._refreshCount();
  }

  _newPerson(mode) {
    return {
      mode, edge: null, t: 0, dir: 1, side: 1, speed: 1.2, phase: this.rand() * TAU, x: 0, z: 0, y: 0,
      yaw: 0, yawTarget: 0, active: false, angry: false, angryT: 0, happyT: 0, line: 0, cooldown: 0, baseColor: 0xffffff, skin: 0xb9805a, scale: 1,
      idx: 0, hub: null, home: null, hubAngle: 0, hubRadius: 10, hubSpeed: 0, idleBob: 0, isSitting: false,
    };
  }

  _syncColors() {
    const col = new THREE.Color();
    this.people.forEach((p, i) => { col.setHex(p.baseColor); this.bodyMesh.setColorAt(i, col); col.setHex(p.skin); this.headMesh.setColorAt(i, col); });
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
    if (this.headMesh.instanceColor) this.headMesh.instanceColor.needsUpdate = true;
  }

  _refreshCount() {
    const n = this.people.length;
    this.bodyMesh.count = n; this.headMesh.count = n; this.legMesh.count = n * 2;
  }

  _respawn(p, px, pz, initial = false) {
    const edges = this.edges;
    let best = null;
    for (let tries = 0; tries < 18; tries++) {
      const e = edges[Math.floor(this.rand() * edges.length)];
      if (!e) break;
      const A = this.world.graph.nodes[e.a], B = this.world.graph.nodes[e.b];
      const t = 0.06 + this.rand() * 0.88;
      const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      const d = Math.hypot(x - px, z - pz);
      if (initial) { if (d < 160) { best = { e, t, d }; if (d > 12) break; } }
      else if (d > 32 && d < 125) { best = { e, t, d }; break; }
      if (!best && d > 18 && d < 170) best = { e, t, d };
    }
    if (!best) best = { e: edges[0], t: 0.5 };
    p.edge = best.e; p.t = best.t; p.dir = this.rand() < 0.5 ? 1 : -1;
    p.side = (this.rand() < 0.5 ? -1 : 1) * Math.min(best.e.width * 0.31 + 0.55, best.e.width / 2 - 0.3);
    p.speed = 0.95 + this.rand() * 0.75;
    p.phase = this.rand() * TAU;
    p.cooldown = 0; p.angry = false; p.angryT = 0;
    p.auto = false;
  }

  _setPos(p, x, z, y) { p.x = x; p.z = z; p.y = y; }

  setDensity(level) {
    // level: 0 empty, 1 calm, 2 normal, 3 rush
    this.density = level;
    const activeWalk = [0, Math.round(this.walkCount * 0.42), this.walkCount, Math.round(this.walkCount * 1.22)];
    const activeIdle = [0, 0.45, 1, 1.28];
    let shown = 0;
    const list = this.people;
    for (const p of list) {
      if (p.mode === 'walk') { p.active = false; }
      else { p.active = false; }
    }
    // walkers active first N
    let wc = 0;
    for (const p of list) if (p.mode === 'walk') { p.active = wc < activeWalk[Math.min(3, level)]; wc++; }
    const idleFrac = activeIdle[Math.min(3, level)];
    let ic = 0, itotal = list.length - wc;
    for (const p of list) if (p.mode === 'idle') { p.active = ic < Math.round(itotal * idleFrac); ic++; }
    // Compact active people to the front so count stays small
    const active = list.filter(p => p.active);
    this.activeCount = active.length;
    for (const m of [this.bodyMesh, this.headMesh]) m.count = active.length;
    this.legMesh.count = active.length * 2;
    // keep instance colours matched to the compacted active list
    const col = new THREE.Color();
    active.forEach((p, i) => { col.setHex(p.baseColor); this.bodyMesh.setColorAt(i, col); col.setHex(p.skin); this.headMesh.setColorAt(i, col); });
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
    if (this.headMesh.instanceColor) this.headMesh.instanceColor.needsUpdate = true;
    this._active = active;
  }

  update(dt, time, player) {
    const active = this._active || this.people;
    const W = this.world;
    let wcount = 0;
    for (let ai = 0; ai < active.length; ai++) {
      const p = active[ai];
      const dPlayer = Math.hypot(p.x - player.x, p.z - player.z);
      if (p.mode === 'walk') {
        if (!p.edge || dPlayer > 165) { this._respawn(p, player.x, player.z, false); }
        const e = p.edge, A = W.graph.nodes[e.a], B = W.graph.nodes[e.b];
        const dx = B.x - A.x, dz = B.z - A.z, len = e.len || Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
        // keep away from the player on foot: pause when directly ahead
        const nearPlayer = dPlayer < 1.15;
        const stepSpeed = p.speed * (p.angry ? 1.35 : 1) * (nearPlayer ? 0.0 : 1);
        p.t += (p.dir * stepSpeed * dt) / len;
        if (p.t > 0.97) { p.t = 0.97; p.dir = -1; }
        else if (p.t < 0.03) { p.t = 0.03; p.dir = 1; }
        // occasionally turn into a side street
        if (p.t > 0.4 && p.t < 0.6 && this.rand() < dt * 0.24) {
          const nodeId = p.dir > 0 ? e.b : e.a;
          const opts = W.graph.adj[nodeId].filter(a => a.ei !== e.ei);
          if (opts.length) {
            const pick = opts[Math.floor(this.rand() * opts.length)];
            const ne = W.graph.edges[pick.ei];
            p.edge = ne; p.dir = ne.a === nodeId ? 1 : -1; p.t = ne.a === nodeId ? 0.02 : 0.98;
            p.side = (this.rand() < 0.5 ? -1 : 1) * Math.min(ne.width * 0.31 + 0.55, ne.width / 2 - 0.3);
          }
        }
        const e2 = p.edge, A2 = W.graph.nodes[e2.a], B2 = W.graph.nodes[e2.b];
        const dx2 = B2.x - A2.x, dz2 = B2.z - A2.z, l2 = e2.len || 1, ux2 = dx2 / l2, uz2 = dz2 / l2;
        const nx = -uz2, nz = ux2;
        const px = A2.x + dx2 * p.t + nx * p.side, pz = A2.z + dz2 * p.t + nz * p.side;
        p.yawTarget = Math.atan2(-(ux2 * p.dir), -(uz2 * p.dir));
        p.x = px; p.z = pz;
        // stride
        const moving = !nearPlayer;
        if (moving) p.phase += dt * (6.4 + p.speed * 1.8) * (p.angry ? 1.3 : 1);
        p.walkAmp = (moving ? 0.44 : 0.05) * (p.angry ? 1.15 : 1);
        p.y = W.heightAt(px, pz) + 0.035 + (moving ? Math.abs(Math.sin(p.phase)) * 0.018 : 0);
        p.x += Math.sin(p.phase * 0.5) * 0.02;
      } else {
        // idlers: small hub circles for groups, fixed for parked ones
        const h = p.hub;
        if (h.ring) {
          p.hubAngle += p.hubSpeed * dt;
          p.x = h.x + Math.cos(p.hubAngle) * p.hubRadius; p.z = h.z + Math.sin(p.hubAngle) * p.hubRadius;
          p.yawTarget = Math.atan2(Math.cos(p.hubAngle), -Math.sin(p.hubAngle)) * (p.hubSpeed > 0 ? 1 : -1) + Math.PI;
          p.phase += dt * 1.9; p.walkAmp = 0.08;
        } else {
          p.wander = (p.wander || 0) - dt;
          p.yawTarget = p.yaw + Math.sin(time * 0.17 + p.idleBob) * 0.55;
          p.phase += dt * 0.7; p.walkAmp = 0.025;
        }
        p.y = W.heightAt(p.x, p.z) + 0.035;
      }
      // yaw interpolation and timers
      let dy = p.yawTarget - p.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
      p.yaw += dy * Math.min(1, dt * 5);
      if (p.angryT > 0) { p.angryT -= dt; if (p.angryT <= 0) p.angry = false; }
      p.yawDraw = p.yaw;
      this._writePerson(ai, p, time);
    }
  }

  _writePerson(ai, p, time) {
    const s = p.scale || 1;
    // body at y + 1.06*s
    const bob = p.mode === 'idle' ? Math.sin(time * 1.4 + p.idleBob) * 0.008 : 0;
    q.setFromAxisAngle(yAxis, p.yawDraw || p.yaw || 0);
    v3.set(p.x, p.y + 1.06 * s + bob, p.z); sc.set(s, s, s);
    mat4.compose(v3, q, sc); this.bodyMesh.setMatrixAt(ai, mat4);
    v3.set(p.x, p.y + 1.64 * s + bob + (p.mode === 'idle' ? Math.sin(time * 0.8 + p.idleBob) * 0.012 : 0), p.z);
    mat4.compose(v3, q, sc); this.headMesh.setMatrixAt(ai, mat4);
    const swing = Math.sin(p.phase) * (p.walkAmp || 0.05);
    for (let k = 0; k < 2; k++) {
      const lq = q2.setFromAxisAngle(yAxis, p.yawDraw || p.yaw || 0);
      // tilt around local X for stride
      q2.setFromAxisAngle(yAxis, (p.yawDraw || p.yaw || 0));
      const sx = k === 0 ? -0.11 : 0.11, ang = k === 0 ? swing : -swing;
      v3b.set(sx * s, 0.13 * s + Math.sin(ang) * 0.29 * s, -Math.sin(ang) * 0.29 * s);
      v3b.applyQuaternion(q2);
      v3.set(p.x + v3b.x, p.y + 0.5 * s + Math.sin(ang) * 0.29 * s * 0 + 0.0, p.z + v3b.z);
      // Simpler: centre the leg at hip minus rotated half length, using yaw+stride rotation
      const combined = new THREE.Quaternion().setFromAxisAngle(yAxis, p.yawDraw || p.yaw || 0)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang));
      const lx = sx, ly = -0.31;
      const off = new THREE.Vector3(lx * s, ly * s, 0).applyQuaternion(q2);
      v3.set(p.x + off.x, p.y + 0.86 * s + off.y + bob, p.z + off.z);
      sc.set(s, s, s);
      mat4.compose(v3, combined, sc);
      this.legMesh.setMatrixAt(ai * 2 + k, mat4);
    }
    this.bodyMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.legMesh.instanceMatrix.needsUpdate = true;
  }

  // Called by the game when the bike passes too close at speed. Returns a person to shout, if due.
  tryShout(x, z, speed, time) {
    if (this.density === 0 || speed < 4.2 || time < this.nextShout) return null;
    if (Math.random() > 0.7) return null;
    const active = this._active || [];
    let best = null, bd = 5.6;
    for (const p of active) {
      if (p.angry || p.angryT > 0) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return null;
    best.angry = true; best.angryT = 8.5; best.line = Math.floor(Math.random() * CROWD_LINES.length);
    this.nextShout = time + 3.2;
    v3.set(best.x, best.y + 1.95, best.z);
    return { person: best, line: CROWD_LINES[best.line], kind: 'angry' };
  }

  // N key: apologise to an angry person, or greet someone nearby.
  interact(x, z, time, radius = 8.5) {
    const active = this._active || [];
    let angryBest = null, ad = 15, nearBest = null, nd = radius;
    for (const p of active) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (p.angry && d < ad) { ad = d; angryBest = p; }
      if (d < nd) { nd = d; nearBest = p; }
    }
    if (angryBest) {
      angryBest.angry = false; angryBest.angryT = 0; angryBest.happyT = 4;
      const reply = SORRY_REPLIES[Math.floor(Math.random() * SORRY_REPLIES.length)];
      return { person: angryBest, line: reply, kind: 'sorry' };
    }
    if (nearBest) {
      nearBest.happyT = 3;
      return { person: nearBest, line: ['नमस्ते!', 'Namaste!'], kind: 'namaste' };
    }
    return null;
  }

  anyAngryNear(x, z, radius = 16) {
    for (const p of this._active || []) if (p.angry && Math.hypot(p.x - x, p.z - z) < radius) return true;
    return false;
  }
}

// ---------- Traffic ----------
function makeVehicle(type, color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x263746, roughness: 0.18, metalness: 0.5 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.8 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe8ddc6, roughness: 0.7 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2c9, emissive: 0xffe3a0, emissiveIntensity: 0.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xc2251c, emissive: 0xa51510, emissiveIntensity: 0.6 });
  const wheels = [];
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  const wheel = (x, y, z, r = 0.34, w = 0.24) => { const wm = add(new THREE.CylinderGeometry(r, r, w, 14), dark, x, y, z, 0, 0, Math.PI / 2); add(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.02, 10), chrome, x, y, z, 0, 0, Math.PI / 2); wheels.push(wm); };
  if (type === 'bus') {
    const c = new THREE.Color(color);
    add(new THREE.BoxGeometry(2.55, 2.55, 8.8), bodyMat, 0, 1.75, 0);
    add(new THREE.BoxGeometry(2.6, 0.65, 8.85), new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.65 }), 0, 2.25, 0);
    add(new THREE.BoxGeometry(2.6, 0.5, 8.85), new THREE.MeshStandardMaterial({ color: c.clone().offsetHSL(0, 0, -0.1), roughness: 0.6 }), 0, 0.3, 0);
    add(new THREE.BoxGeometry(2.62, 0.75, 7.5), glassMat, 0, 2.02, -0.1);
    add(new THREE.BoxGeometry(2.1, 1.15, 0.08), glassMat, 0, 1.98, -4.43);
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(2.67, 0.96, 0.16), new THREE.MeshStandardMaterial({ color: 0xe8e2d5, roughness: 0.6 }), 0, 2.02, -3.1 + k * 1.24);
    add(new THREE.BoxGeometry(1.8, 0.3, 2.4), dark, 0, 3.18, 1.2);
    wheel(-1.15, 0.48, -2.8, 0.48, 0.3); wheel(1.15, 0.48, -2.8, 0.48, 0.3); wheel(-1.15, 0.48, 2.8, 0.48, 0.3); wheel(1.15, 0.48, 2.8, 0.48, 0.3);
    for (const sx of [-0.82, 0.82]) { add(new THREE.BoxGeometry(0.38, 0.24, 0.07), headMat, sx, 0.9, -4.44); add(new THREE.BoxGeometry(0.34, 0.22, 0.07), tailMat, sx, 0.95, 4.44); }
    add(new THREE.BoxGeometry(2.3, 0.24, 0.2), dark, 0, 0.55, -4.44); add(new THREE.BoxGeometry(2.3, 0.24, 0.2), dark, 0, 0.55, 4.44);
  } else if (type === 'truck') {
    add(new THREE.BoxGeometry(2.35, 1.75, 1.9), bodyMat, 0, 1.45, -2.75);
    add(new THREE.BoxGeometry(2.1, 0.7, 0.08), glassMat, 0, 1.95, -3.71);
    add(new THREE.BoxGeometry(2.5, 2.25, 4.8), new THREE.MeshStandardMaterial({ color: 0xb9582d, roughness: 0.75 }), 0, 1.95, 0.65);
    add(new THREE.BoxGeometry(2.56, 0.16, 4.86), new THREE.MeshStandardMaterial({ color: 0x3b6a8f, roughness: 0.65 }), 0, 3.12, 0.65);
    for (const sx of [-1.0, 1.0]) { add(new THREE.BoxGeometry(0.18, 0.22, 4.5), chrome, sx, 0.72, 0.65); }
    wheel(-1.05, 0.48, -2.6, 0.5, 0.3); wheel(1.05, 0.48, -2.6, 0.5, 0.3); wheel(-1.05, 0.48, 1.3, 0.5, 0.3); wheel(1.05, 0.48, 1.3, 0.5, 0.3); wheel(-1.05, 0.48, 2.5, 0.5, 0.3); wheel(1.05, 0.48, 2.5, 0.5, 0.3);
    for (const sx of [-0.82, 0.82]) { add(new THREE.BoxGeometry(0.36, 0.22, 0.07), headMat, sx, 0.9, -3.72); add(new THREE.BoxGeometry(0.3, 0.2, 0.07), tailMat, sx, 0.85, 3.08); }
    add(new THREE.BoxGeometry(2.1, 0.3, 0.24), chrome, 0, 0.66, -3.76); add(new THREE.BoxGeometry(0.7, 0.55, 0.9), dark, 0, 3.45, 2.3);
  } else if (type === 'taxi') {
    add(new THREE.BoxGeometry(1.7, 0.58, 3.65), bodyMat, 0, 0.72, 0);
    add(new THREE.BoxGeometry(1.5, 0.62, 1.85), bodyMat, 0, 1.25, 0.08);
    add(new THREE.BoxGeometry(1.54, 0.42, 1.35), glassMat, 0, 1.28, 0.08);
    add(new THREE.BoxGeometry(1.35, 0.38, 0.06), glassMat, 0, 1.27, -0.86);
    add(new THREE.BoxGeometry(1.35, 0.36, 0.06), glassMat, 0, 1.27, 1.02);
    add(new THREE.BoxGeometry(0.78, 0.24, 0.32), new THREE.MeshStandardMaterial({ color: 0xe7bb35, roughness: 0.5 }), 0, 1.68, 0.05);
    add(new THREE.BoxGeometry(1.72, 0.16, 3.72), dark, 0, 0.42, 0);
    wheel(-0.82, 0.32, -1.14, 0.31, 0.2); wheel(0.82, 0.32, -1.14, 0.31, 0.2); wheel(-0.82, 0.32, 1.16, 0.31, 0.2); wheel(0.82, 0.32, 1.16, 0.31, 0.2);
    for (const sx of [-0.55, 0.55]) { add(new THREE.BoxGeometry(0.32, 0.18, 0.07), headMat, sx, 0.75, -1.84); add(new THREE.BoxGeometry(0.3, 0.16, 0.07), tailMat, sx, 0.78, 1.84); }
    add(new THREE.BoxGeometry(1.5, 0.18, 0.18), chrome, 0, 0.46, -1.86); add(new THREE.BoxGeometry(1.5, 0.18, 0.18), dark, 0, 0.46, 1.86);
  } else if (type === 'tempo') {
    add(new THREE.BoxGeometry(1.5, 1.35, 2.5), bodyMat, 0, 1.1, 0.1);
    add(new THREE.BoxGeometry(1.3, 0.68, 0.08), glassMat, 0, 1.42, -1.16);
    add(new THREE.BoxGeometry(1.42, 0.52, 1.4), glassMat, 0, 1.43, -0.2);
    add(new THREE.BoxGeometry(1.6, 0.2, 2.7), dark, 0, 0.44, 0.05);
    add(new THREE.BoxGeometry(0.95, 0.28, 0.06), new THREE.MeshStandardMaterial({ color: 0xe2b643, roughness: 0.6 }), 0, 1.82, -1.2);
    wheel(0, 0.32, -1.08, 0.32, 0.3); wheel(-0.7, 0.3, 0.9, 0.28, 0.22); wheel(0.7, 0.3, 0.9, 0.28, 0.22);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 12), headMat, 0, 1.02, -1.22, Math.PI / 2, 0, 0);
    for (const sx of [-0.55, 0.55]) add(new THREE.BoxGeometry(0.2, 0.16, 0.07), tailMat, sx, 0.9, 1.37);
  } else { // car / jeep / micro
    const long = type === 'jeep' ? 1.0 : 0.95;
    add(new THREE.BoxGeometry(1.82, 0.68, 4.0 * long), bodyMat, 0, 0.78, 0);
    add(new THREE.BoxGeometry(1.6, 0.68, 2.1 * long), bodyMat, 0, 1.36, 0.12);
    add(new THREE.BoxGeometry(1.64, 0.45, 1.62 * long), glassMat, 0, 1.38, 0.12);
    add(new THREE.BoxGeometry(1.44, 0.42, 0.07), glassMat, 0, 1.38, -0.93 * long);
    add(new THREE.BoxGeometry(1.44, 0.4, 0.07), glassMat, 0, 1.38, 1.18 * long);
    add(new THREE.BoxGeometry(1.84, 0.18, 4.06 * long), dark, 0, 0.44, 0);
    if (type === 'jeep') { add(new THREE.BoxGeometry(1.86, 0.14, 3.8 * long), chrome, 0, 1.76, 0); for (const sz of [-1.2, 1.2]) add(new THREE.BoxGeometry(1.9, 0.12, 0.12), dark, 0, 1.82, sz); }
    wheel(-0.88, 0.34, -1.25 * long, 0.34, 0.22); wheel(0.88, 0.34, -1.25 * long, 0.34, 0.22); wheel(-0.88, 0.34, 1.28 * long, 0.34, 0.22); wheel(0.88, 0.34, 1.28 * long, 0.34, 0.22);
    for (const sx of [-0.6, 0.6]) { add(new THREE.BoxGeometry(0.34, 0.2, 0.07), headMat, sx, 0.8, -2.04 * long); add(new THREE.BoxGeometry(0.32, 0.18, 0.07), tailMat, sx, 0.82, 2.04 * long); }
    add(new THREE.BoxGeometry(1.6, 0.2, 0.18), chrome, 0, 0.5, -2.06 * long); add(new THREE.BoxGeometry(1.6, 0.2, 0.18), dark, 0, 0.5, 2.06 * long);
  }
  g.userData.wheels = wheels;
  g.userData.headMats = [];
  g.traverse(o => { if (o.isMesh && o.material) g.userData.headMats.push(o.material); });
  return g;
}

export class Traffic {
  constructor(scene, world) {
    this.world = world; this.scene = scene; this.rand = rng(778899);
    this.max = 18; this.density = 2; this.nextCollision = 0;
    this.colors = { taxi: [0xf1eee7, 0xf1eee7, 0xe8e4dd], car: [0xd8d5ce, 0x8f2d2a, 0x315b80, 0xbfc2c6, 0x4f5d4e, 0xe6dfcf], jeep: [0x2b3847, 0x9c2b25, 0xdedbd2], tempo: [0x2d7a55, 0x1d1f22, 0x2d7a55], bus: [0xbc3a2e, 0x2c7a55, 0x2f6b9e], truck: [0x3d6d92, 0xb5442c, 0x3f7d5a] };
    this.types = [['taxi', 0.2, 6.2, 0.9], ['car', 0.24, 6.4, 1], ['jeep', 0.1, 5.8, 1.1], ['tempo', 0.12, 5.4, 0.8], ['bus', 0.14, 4.6, 2.6], ['truck', 0.08, 4.5, 2.6], ['car', 0.12, 6.6, 1]];
    this.dims = { bus: [1.38, 4.5], truck: [1.32, 3.85], tempo: [0.86, 1.45], taxi: [0.94, 1.95], car: [0.98, 2.08], jeep: [1.02, 2.08], moto: [0.45, 1.0] };
    this.vehicles = [];
    for (let i = 0; i < this.max; i++) {
      const [type, , speed, len] = this.types[Math.floor(this.rand() * this.types.length)];
      const col = this.colors[type][Math.floor(this.rand() * this.colors[type].length)];
      const g = makeVehicle(type, col);
      g.visible = false; scene.add(g);
      const dm = this.dims[type] || [1, 2];
      this.vehicles.push({ i, type, g, speed, baseSpeed: speed, len, halfW: dm[0], halfL: dm[1], edge: null, t: 0, dir: 1, x: 0, z: 0, yaw: 0, lane: 2.1, active: false, stuck: 0, wheels: g.userData.wheels, headMats: g.userData.headMats });
    }
    // Prefer wider, more drivable edges
    this.edges = world.graph.edges.filter(e => e.type !== 'path' && e.len > 14 && e.type !== 'lane' ? e.width >= 8 : e.width >= 6);
    this.setDensity(2);
  }

  setDensity(level) {
    this.density = level;
    const want = [0, 4, 9, 15][Math.max(0, Math.min(3, level))];
    this.want = want;
    this.vehicles.forEach((v, i) => {
      v.active = i < want;
      if (!v.active) { v.g.visible = false; v.edge = null; }
      else if (!v.edge) this._spawn(v, 8, 47, true);
    });
    this.playerSpeed = [0, 0.8, 1, 0.86][Math.max(0, Math.min(3, level))];
  }

  _spawn(v, px, pz, initial = false) {
    let best = null;
    for (let tries = 0; tries < 24; tries++) {
      const e = this.edges[Math.floor(this.rand() * this.edges.length)];
      if (!e) break;
      const A = this.world.graph.nodes[e.a], B = this.world.graph.nodes[e.b];
      const t = 0.05 + this.rand() * 0.9, x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      const d = Math.hypot(x - px, z - pz);
      const ok = initial ? (d > 20 && d < 180) : (d > 52 && d < 185);
      if (ok) { best = { e, t }; break; }
      if (!best && d > 28 && d < 230) best = { e, t };
    }
    if (!best) return;
    v.edge = best.e; v.t = best.t; v.dir = this.rand() < 0.5 ? 1 : -1; v.stuck = 0;
    v.g.visible = true;
    const lane = best.e.width >= 14 ? 3.4 : best.e.width >= 9 ? 2.45 : best.e.width >= 7 ? 2.05 : 1.78;
    v.lane = lane * (0.96 + this.rand() * 0.16);
  }

  _nextEdge(v, forward) {
    const e = v.edge, node = forward ? e.b : e.a;
    const adj = this.world.graph.adj[node];
    const opts = adj.filter(a => a.ei !== e.ei && this.world.graph.edges[a.ei].type !== 'path');
    if (!opts.length) return null;
    // prefer wider roads and going straight-ish
    let total = 0; const weights = [];
    const A = this.world.graph.nodes[e.a], B = this.world.graph.nodes[e.b];
    const fx = (B.x - A.x) * v.dir, fz = (B.z - A.z) * v.dir, fl = Math.hypot(fx, fz) || 1;
    for (const o of opts) {
      const ne = this.world.graph.edges[o.ei];
      const n2 = o.to; const nx = this.world.graph.nodes[n2].x - this.world.graph.nodes[node].x, nz = this.world.graph.nodes[n2].z - this.world.graph.nodes[node].z, nl = Math.hypot(nx, nz) || 1;
      const straight = (fx * nx + fz * nz) / (fl * nl);
      let w = Math.max(0.1, straight + 0.7) * (ne.width >= 9 ? 2.1 : ne.width >= 7 ? 1.4 : 0.8);
      if (ne.len < 8) w *= 0.05;
      total += w; weights.push(w);
    }
    let r = this.rand() * total;
    for (let i = 0; i < opts.length; i++) { r -= weights[i]; if (r <= 0) return { ei: opts[i].ei, fromNode: node, to: opts[i].to }; }
    const o = opts[opts.length - 1]; return { ei: o.ei, fromNode: node, to: o.to };
  }

  update(dt, time, player, onHorn) {
    const W = this.world;
    for (const v of this.vehicles) {
      if (!v.active || !v.edge) continue;
      if (Math.hypot(v.x - player.x, v.z - player.z) > 245 || (v.x === 0 && v.z === 0)) { this._spawn(v, player.x, player.z, false); if (!v.edge) continue; }
      let e = v.edge, A = W.graph.nodes[e.a], B = W.graph.nodes[e.b];
      let dx = B.x - A.x, dz = B.z - A.z, len = e.len || Math.hypot(dx, dz) || 1;
      // slow down near the player or road bends
      const dPlayer = Math.hypot(v.x - player.x, v.z - player.z);
      const target = v.baseSpeed * (this.playerSpeed || 1) * (v.type === 'bus' || v.type === 'truck' ? 0.85 : 1);
      // honk if close to a stationary player
      if (dPlayer < 9 && time > (v.nextHonk || 0) && Math.abs(player.speed || 0) < 2 && onHorn) { v.nextHonk = time + 9 + this.rand() * 10; onHorn(v); }
      v.speed += (target - v.speed) * Math.min(1, dt * 1.4);
      v.t += (v.dir * v.speed * dt) / len;
      if (v.t >= 1 || v.t <= 0) {
        const forward = v.t >= 1;
        const next = this._nextEdge(v, forward);
        if (!next) { v.dir *= -1; v.t = Math.max(0.05, Math.min(0.95, v.t)); }
        else {
          const nA = W.graph.nodes[next.fromNode], nB = W.graph.nodes[next.to];
          v.edge = W.graph.edges[next.ei];
          v.dir = v.edge.a === next.fromNode ? 1 : -1;
          // preserve overshoot distance
          const over = Math.abs(v.t - (forward ? 1 : 0)) * len;
          const nlen = v.edge.len || 1;
          v.t = Math.max(0.01, Math.min(0.99, (v.dir > 0 ? over : nlen - over) / nlen));
          e = v.edge; A = W.graph.nodes[e.a]; B = W.graph.nodes[e.b]; dx = B.x - A.x; dz = B.z - A.z; len = e.len || Math.hypot(dx, dz) || 1;
        }
      }
      const ux = dx / len, uz = dz / len;
      const fx = ux * v.dir, fz = uz * v.dir;
      const lane = v.lane || 2;
      const x = A.x + dx * v.t + v.dir * uz * lane;
      const z = A.z + dz * v.t - v.dir * ux * lane;
      v.x = x; v.z = z;
      const yawTarget = Math.atan2(-fx, -fz);
      let dy = yawTarget - v.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
      v.yaw += dy * Math.min(1, dt * 6);
      if (Math.abs(dy) > 1.2) v.yaw += dy * Math.min(1, dt * 2);
      const y = W.heightAt(x, z) + 0.035;
      v.g.position.set(x, y, z); v.g.rotation.y = v.yaw;
      v.g.rotation.x = Math.sin(time * 6 + v.i) * 0.006;
      const spin = (v.speed * dt) / 0.34;
      for (const w of v.wheels) w.rotation.x -= spin;
    }
  }

  // Resolve the player's circle against vehicles; returns hit info and pushes bike position.
  collide(px, pz, radius, res = {}) {
    res.hit = false; res.nx = 0; res.nz = 0; res.vehicle = null;
    let x = px, z = pz;
    for (const v of this.vehicles) {
      if (!v.active || !v.edge) continue;
      // quick broad-phase check
      if (Math.abs(x - v.x) > v.halfL + radius + 1 || Math.abs(z - v.z) > v.halfL + radius + 1) continue;
      const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      const dx = x - v.x, dz = z - v.z;
      // into the vehicle's local frame (local +X is right, <-> +-halfW; local Z is length, +-halfL)
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const qx = Math.max(-v.halfW, Math.min(v.halfW, lx)), qz = Math.max(-v.halfL, Math.min(v.halfL, lz));
      let ex = lx - qx, ez = lz - qz;
      let d = Math.hypot(ex, ez);
      if (d >= radius) continue;
      let nlx, nlz, push;
      if (d > 1e-4) { nlx = ex / d; nlz = ez / d; push = radius - d; }
      else {
        // centre is inside the box: leave through the nearest face
        const pw = v.halfW - Math.abs(lx), pl = v.halfL - Math.abs(lz);
        if (pw < pl) { nlx = lx >= 0 ? 1 : -1; nlz = 0; push = pw + radius; }
        else { nlx = 0; nlz = lz >= 0 ? 1 : -1; push = pl + radius; }
      }
      const nx = nlx * c + nlz * s, nz = -nlx * s + nlz * c;
      x += nx * push; z += nz * push;
      res.hit = true; res.nx = nx; res.nz = nz; res.vehicle = v;
    }
    res.x = x; res.z = z;
    return res;
  }
}

// ---------- Pigeons ----------
export class Pigeons {
  constructor(scene, homes, world) {
    this.world = world; this.rand = rng(515151);
    this.homes = [];
    this.birds = [];
    const homeList = homes.length ? homes : [{ x: 0, z: 10, n: 20, r: 14, y: 0 }];
    for (const h of homeList) {
      const n = Math.max(4, Math.round(h.n * 1.35));
      for (let k = 0; k < n; k++) {
        const a = this.rand() * TAU, rr = Math.sqrt(this.rand()) * h.r;
        const hx = h.x + Math.cos(a) * rr, hz = h.z + Math.sin(a) * rr;
        const bird = { hub: { x: h.x, z: h.z, r: h.r }, hx, hz, x: hx, z: hz, y: world.heightAt(hx, hz) + 0.06, angle: this.rand() * TAU, fly: 0, flyDur: 0, flyFromX: hx, flyFromZ: hz, flyDir: a, flyR: 8 + this.rand() * 12, phase: this.rand() * TAU, speed: 5 + this.rand() * 5, scatterCd: 0, flap: 20 + this.rand() * 12 };
        this.birds.push(bird);
      }
    }
    this.max = this.birds.length;
    const geo = new THREE.BufferGeometry();
    // A tiny two-wing silhouette (two triangles) facing forward along -Z.
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.14, -0.34, 0.04, 0.12, 0, 0, 0.08, 0, 0, -0.14, 0.34, 0.04, 0.12, 0, 0, 0.08], 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x60636a, roughness: 0.9, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this._writeAll(0, { x: 0, z: 0 });
  }

  update(dt, time, player, playerSpeed = 0) {
    for (const b of this.birds) {
      b.scatterCd -= dt;
      if (b.fly > 0) {
        b.fly -= dt;
        const prog = 1 - Math.max(0, b.fly) / b.flyDur;
        const ang = b.angle + prog * 3.0;
        const r = b.flyR * (0.35 + 0.65 * Math.sin(Math.min(1, prog * 1.15) * Math.PI));
        const tx = b.hub.x + Math.cos(ang) * Math.min(b.hub.r * 0.8, 24) + Math.cos(b.flyDir) * r;
        const tz = b.hub.z + Math.sin(ang) * Math.min(b.hub.r * 0.8, 24) + Math.sin(b.flyDir) * r;
        // circle back home towards the end of the flight
        const ease = Math.min(1, Math.max(0, (prog - 0.55) / 0.45));
        b.x = tx * (1 - ease * ease) + b.hx * (ease * ease);
        b.z = tz * (1 - ease * ease) + b.hz * (ease * ease);
        b.y = this.world.heightAt(b.x, b.z) + 0.08 + Math.sin(prog * Math.PI) * (7.5 + (b.phase % 3)) * (0.65 + b.flyR / 40);
        if (b.fly <= 0) { b.x = b.hx; b.z = b.hz; b.y = this.world.heightAt(b.hx, b.hz) + 0.06; }
      } else {
        // pecking and shuffling on the ground
        b.x = b.hx + Math.sin(time * 0.25 + b.phase) * 0.35;
        b.z = b.hz + Math.cos(time * 0.21 + b.phase * 1.7) * 0.35;
        b.y = this.world.heightAt(b.x, b.z) + 0.06 + Math.max(0, Math.sin(time * 2.2 + b.phase)) * 0.025;
        const dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz);
        if (d < 10.5 && b.scatterCd <= 0 && playerSpeed > 1.5) {
          b.flyDir = Math.atan2(dz, dx) + (Math.random() - 0.5) * 1.2;
          b.flyR = 8 + Math.random() * 10;
          b.flyDur = 4.2 + Math.random() * 3.2; b.fly = b.flyDur;
          b.flyFromX = b.x; b.flyFromZ = b.z; b.scatterCd = 7 + Math.random() * 6;
        }
      }
    }
    this._writeAll(dt, player);
  }

  _writeAll(dt, player) {
    const dummy = new THREE.Object3D();
    let i = 0;
    for (const b of this.birds) {
      const flying = b.fly > 0;
      dummy.position.set(b.x, b.y, b.z);
      const dx = b.x - player.x, dz = b.z - player.z;
      dummy.rotation.set(0, flying ? Math.atan2(-dx, -dz) + 1.0 : b.phase, flying ? Math.sin(b.phase) * 0.3 : 0);
      const flap = flying ? 1.0 + Math.sin(b.phase * 0 + performance.now() * 0.016 + b.flap) * 0.42 : 0.62;
      const s = flying ? 1.5 : 0.58;
      dummy.scale.set(s * 1.1, s * (flying ? 1.0 + Math.abs(Math.sin(b.flap * 1.3 + performance.now() * 0.02)) * 0.6 : 0.6), s);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i++, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
