// Original house kit of the real game: models/kit.glb holds carved Newari windows,
// doors, shop fronts, railings, water tanks and more; the kit atlas
// (tex/kit_2k_col/nor/orm.webp) holds their textures. Plain wall swatches are cut from
// the same atlas, so city houses use the original game's building models and textures.
import * as THREE from 'three';
import { ORIG_ON, gltfLoader } from './origlandmarks.js';

const BASE = 'orig/';
const texLoader = new THREE.TextureLoader();

function loadTex(url, srgb) {
  return new Promise((res, rej) => texLoader.load(url, t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
    res(t);
  }, undefined, e => rej(e)));
}

// Plain wall swatches inside the 2048 px kit atlas: [x, y, w, h], how many times the strip
// repeats down, and the real size in metres of one texture repeat.
const SWATCH = {
  brick: { rect: [1292, 1836, 256, 34], tileY: 8, size: [2.2, 2.34], rough: 0.96 },
  concrete: { rect: [540, 1235, 150, 115], tileY: 1, size: [1.7, 1.3], rough: 0.97 },
  plaster: { rect: [890, 1250, 170, 150], tileY: 1, size: [1.9, 1.7], rough: 0.93 },
  cream: { rect: [10, 60, 95, 240], tileY: 1, size: [1.2, 2.5], rough: 0.9 },
};

function cutWall(img, sw) {
  const [x, y, w, h] = sw.rect;
  const c = document.createElement('canvas');
  c.width = w; c.height = h * sw.tileY;
  const g = c.getContext('2d');
  for (let i = 0; i < sw.tileY; i++) g.drawImage(img, x, y, w, h, 0, i * h, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Wall materials cut from the original atlas (brick, concrete, plaster, cream).
export function makeOrigWallMaterials(kit) {
  const out = {};
  for (const key of Object.keys(SWATCH)) {
    const sw = SWATCH[key];
    const m = new THREE.MeshStandardMaterial({
      map: cutWall(kit.col.image, sw), roughness: sw.rough, metalness: 0, vertexColors: true,
    });
    m.name = 'wall-' + key;
    m.userData.tile = sw.size;
    out[key] = m;
  }
  return out;
}

let kitP = null;
export function loadOrigKit() {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!kitP) {
    kitP = (async () => {
      const [gltf, info, col, nor, orm] = await Promise.all([
        gltfLoader().loadAsync(BASE + 'models/kit.glb'),
        fetch(BASE + 'models/kit.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
        loadTex(BASE + 'tex/kit_2k_col.webp', true),
        loadTex(BASE + 'tex/kit_2k_nor.webp', false),
        loadTex(BASE + 'tex/kit_2k_orm.webp', false),
      ]);
      for (const t of [col, nor, orm]) { t.flipY = false; t.needsUpdate = true; }
      const material = new THREE.MeshStandardMaterial({
        map: col, normalMap: nor, roughnessMap: orm, aoMap: orm, metalnessMap: orm,
        vertexColors: true, alphaTest: 0.5, roughness: 1, metalness: 0, side: THREE.DoubleSide,
      });
      material.name = 'kit-atlas';
      const parts = new Map();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(o => {
        if (!o.isMesh || !o.name || !(o.name in info)) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
        const meta = info[o.name] || {};
        parts.set(o.name, {
          name: o.name, geometry: g,
          w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y, d: bb.max.z - bb.min.z,
          opening: meta.opening || null,
        });
      });
      return { parts, material, col, nor, orm };
    })().catch(e => { console.warn('[orig] kit failed', e && e.message); return null; });
  }
  return kitP;
}

const _Y = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();

// Collects kit part instances and turns them into one InstancedMesh per part type.
export class KitBatch {
  constructor(kit) { this.kit = kit; this.lists = new Map(); this.count = 0; }
  add(name, matrix) {
    let l = this.lists.get(name);
    if (!l) { l = { part: this.kit.parts.get(name), mats: [] }; this.lists.set(name, l); }
    l.mats.push(matrix.clone());
    this.count++;
  }
  build(parent) {
    for (const [name, l] of this.lists) {
      const inst = new THREE.InstancedMesh(l.part.geometry, this.kit.material, l.mats.length);
      for (let i = 0; i < l.mats.length; i++) {
        inst.setMatrixAt(i, l.mats[i]);
        const b = 0.9 + ((i * 37) % 17) / 100;
        inst.setColorAt(i, _c.setRGB(b, b, b));
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = true; inst.receiveShadow = true;
      inst.computeBoundingSphere();
      inst.name = 'kit-' + name;
      parent.add(inst);
    }
  }
}

const FLOOR = 3.05;
const SHOPS = ['shop_kirana', 'shop_momo', 'shop_cloth', 'shop_thanka', 'shop_trek', 'shop_brass', 'shop_mobile', 'shop_pharm'];
const SHUTTERS = ['shut_a', 'shut_b', 'shut_c'];
const NEWARI_WINS = ['nw_win_l', 'nw_win_m', 'nw_win_s'];
const MODERN_WINS = ['win_alu', 'win_alu3', 'win_wood', 'win_wood3', 'acp_win'];

// Dress one simple box house with parts of the original kit. Returns the wall openings
// ([along0, along1, y0, y1] for the front, back, right and left wall) so the wall builder
// can cut real holes behind doors, windows and shop fronts.
export function dressHouse(kit, batch, b, rand, maxParts) {
  const { w, h, d, yaw, x, z, style } = b;
  const openings = [[], [], [], []];
  const base = 0.06;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const walls = [
    { rot: 0, W: w, half: d / 2 },
    { rot: Math.PI, W: w, half: d / 2 },
    { rot: Math.PI / 2, W: d, half: w / 2 },
    { rot: -Math.PI / 2, W: d, half: w / 2 },
  ];
  const room = (n = 1) => batch.count + n <= maxParts;
  // Place a part on wall wi. along = position along the wall, y = bottom of the part,
  // gap = distance in front of the wall plane (negative puts it inside the roof area),
  // stretchY = vertical stretch for tall things such as pipes.
  const put = (wi, name, along, y, gap = 0.02, stretchY = 1) => {
    const part = kit.parts.get(name);
    if (!part || !room()) return false;
    const wall = walls[wi], go = wall.half + gap;
    let lx, lz;
    if (wi === 0) { lx = along; lz = go; }
    else if (wi === 1) { lx = -along; lz = -go; }
    else if (wi === 2) { lx = go; lz = -along; }
    else { lx = -go; lz = along; }
    _p.set(x + lx * cy + lz * sy, base + y, z - lx * sy + lz * cy);
    _q.setFromAxisAngle(_Y, yaw + wall.rot);
    _s.set(1, stretchY, 1);
    _m.compose(_p, _q, _s);
    batch.add(name, _m);
    if (part.opening) {
      const [ow, oh] = part.opening;
      if (ow < wall.W - 0.2) openings[wi].push([along - ow / 2, along + ow / 2, y, y + oh]);
    }
    return true;
  };
  // Fill one wall of an upper floor with windows that fit the bays.
  const fillWindows = (wi, levelY, names, margin, spacing, yOff = 0.9) => {
    const W = walls[wi].W, inner = W - margin * 2;
    if (inner < 1.3) return;
    const n = Math.max(1, Math.floor(inner / spacing));
    const bay = inner / n;
    const pool = names.filter(nm => { const p = kit.parts.get(nm); return p && Math.max(p.w, p.opening ? p.opening[0] : 0) <= bay + 0.55; });
    if (!pool.length) return;
    for (let i = 0; i < n; i++) {
      if (!room(1)) break;
      const s = -inner / 2 + (i + 0.5) * bay;
      put(wi, pool[(rand() * pool.length) | 0], s, levelY + yOff, 0.02);
    }
  };

  const W0 = walls[0].W;
  const upper = Math.max(0, Math.floor((h - 2.9) / FLOOR));
  const newari = style === 'newari' || style === 'boudha';

  // ---------- ground floor, street wall ----------
  if (style === 'modern') {
    if (W0 >= 3.4 && rand() < 0.74) put(0, SHUTTERS[(rand() * 3) | 0], 0, 0, 0.02);
    else if (W0 >= 3.2 && rand() < 0.45) put(0, 'gate', 0, 0, 0.02);
    else {
      const sx = (rand() - 0.5) * Math.max(0, W0 - 2.2);
      put(0, rand() < 0.5 ? 'door_steel' : 'door_balc', sx, 0, 0.02);
      if (W0 >= 4.2 && rand() < 0.6) put(0, 'win_alu', sx + (sx > 0 ? -1.7 : 1.7), 1.15, 0.02);
    }
    if (rand() < 0.45) put(0, 'meter', W0 / 2 - 0.45, 1.5, 0.02);
    if (rand() < 0.55 && h > 4) put(0, 'pipe', -W0 / 2 + 0.3, 0, 0.03, (h - 0.4) / 1.0);
    if (rand() < 0.3 && W0 > 3.6) put(0, 'ac_unit', W0 / 2 - 0.9, 2.55, 0.02);
    if (rand() < 0.22 && W0 > 3.2) put(0, 'laundry', 0, 2.65, 0.03);
  } else if (newari) {
    if (W0 >= 3.5 && rand() < 0.66) {
      const big = W0 >= 3.95;
      if (big && rand() < 0.5) put(0, SHOPS[(rand() * SHOPS.length) | 0], 0, 0, 0.02);
      else put(0, 'nw_shop', 0, 0, 0.02);
      if (rand() < 0.28 && W0 >= 4.0) put(0, 'awning', (rand() < 0.5 ? -1 : 1) * 0.4, 2.72, 0.02);
    } else {
      const sx = (rand() - 0.5) * Math.max(0, W0 - 2.6);
      put(0, 'nw_door', sx, 0, 0.02);
      if (W0 >= 4.6 && rand() < 0.6) put(0, 'nw_win_s', sx + (sx > 0 ? -1.5 : 1.5), 1.25, 0.02);
      if (rand() < 0.35) put(0, 'lamp_wall', sx, 2.3, 0.02);
    }
    if (rand() < 0.45) put(0, 'meter', W0 / 2 - 0.45, 1.5, 0.02);
    if (rand() < 0.4 && h > 4) put(0, 'pipe', -W0 / 2 + 0.3, 0, 0.03, (h - 0.4) / 1.0);
    if (rand() < 0.3) put(0, 'pots', (rand() - 0.5) * Math.max(0, W0 - 1.4), 0, 0.03);
  } else {
    // mixed street: shops, shutters and doors in no fixed order
    const r = rand();
    if (W0 >= 3.5 && r < 0.45) put(0, SHOPS[(rand() * SHOPS.length) | 0], 0, 0, 0.02);
    else if (W0 >= 3.4 && r < 0.7) put(0, SHUTTERS[(rand() * 3) | 0], 0, 0, 0.02);
    else if (W0 >= 3.0 && r < 0.82) put(0, 'nw_shop', 0, 0, 0.02);
    else {
      const sx = (rand() - 0.5) * Math.max(0, W0 - 2.4);
      put(0, rand() < 0.5 ? 'nw_door' : 'door_steel', sx, 0, 0.02);
      if (W0 >= 4.4 && rand() < 0.5) put(0, 'nw_win_s', sx + (sx > 0 ? -1.5 : 1.5), 1.25, 0.02);
    }
    if (rand() < 0.4) put(0, 'meter', W0 / 2 - 0.45, 1.5, 0.02);
    if (rand() < 0.4 && h > 4) put(0, 'pipe', -W0 / 2 + 0.3, 0, 0.03, (h - 0.4) / 1.0);
  }

  // ---------- upper floors ----------
  for (let lv = 1; lv <= upper; lv++) {
    const y = lv * FLOOR;
    if (newari) {
      fillWindows(0, y, ['nw_win_l', 'nw_win_m', 'nw_win_s', 'nw_win_l'], 0.5, 2.9);
      fillWindows(1, y, ['nw_win_m', 'nw_win_s'], 0.7, 3.1);
      fillWindows(2, y, ['nw_win_m', 'nw_win_s'], 0.7, 3.4);
      fillWindows(3, y, ['nw_win_m', 'nw_win_s'], 0.7, 3.4);
      // carved cornice band under the floor line of the street wall
      const n = Math.floor(W0 - 0.3);
      if (n > 0 && room(n)) for (let i = 0; i < n; i++) put(0, 'nw_cornice', -n / 2 + 0.5 + i, y - 0.15, 0.02);
      if (rand() < 0.3 && room(1)) put(0, 'lamp_wall', (rand() - 0.5) * Math.max(0, W0 - 1), y + 0.5, 0.02);
    } else if (style === 'modern') {
      fillWindows(0, y, MODERN_WINS, 0.5, 2.8);
      fillWindows(1, y, ['win_alu', 'win_wood', 'win_small'], 0.7, 3.2);
      fillWindows(2, y, ['win_alu', 'win_wood'], 0.7, 3.4);
      fillWindows(3, y, ['win_alu', 'win_wood'], 0.7, 3.4);
      if (rand() < 0.4 && W0 > 3.2) put(0, 'ac_unit', (rand() - 0.5) * Math.max(0, W0 - 2.0), y + 0.65, 0.02);
      if (rand() < 0.22 && W0 > 3.2) put(0, 'laundry', (rand() - 0.5) * Math.max(0, W0 - 2.9), y + 0.75, 0.03);
    } else {
      fillWindows(0, y, ['nw_win_m', 'win_alu', 'win_wood', 'nw_win_s', 'win_alu3'], 0.5, 2.9);
      fillWindows(1, y, ['win_alu', 'nw_win_s', 'win_wood'], 0.7, 3.2);
      fillWindows(2, y, ['win_alu', 'win_wood', 'nw_win_s'], 0.7, 3.4);
      fillWindows(3, y, ['win_alu', 'win_wood', 'nw_win_s'], 0.7, 3.4);
      if (rand() < 0.25 && W0 > 3.2) put(0, 'laundry', (rand() - 0.5) * Math.max(0, W0 - 2.9), y + 0.75, 0.03);
    }
  }
  // plants and wires that hang on the street wall of the old town
  if (newari && W0 > 3.0 && rand() < 0.3) put(0, 'bougain', (rand() < 0.5 ? -1 : 1) * Math.max(0, W0 / 2 - 1.15), h - 2.5, 0.05);
  if (style === 'modern' && rand() < 0.5) {
    const n = Math.floor(W0 - 0.2);
    if (n > 0 && room(n)) for (let i = 0; i < n; i++) put(0, 'rana_cornice', -n / 2 + 0.5 + i, h - 0.62, 0.02);
  }

  // ---------- roof top: tanks, solar, dish, rebar (flat roofs) ----------
  if (!b.pitched) {
    const dIn = -Math.min(d * 0.32, 2.6);
    if (rand() < 0.55) put(0, rand() < 0.5 ? 'tank_black' : 'tank_steel', (rand() - 0.5) * Math.max(0, w * 0.5), h, dIn);
    if (rand() < 0.25) put(0, 'solar', (rand() - 0.5) * Math.max(0, w * 0.4), h, dIn - 0.6);
    if (rand() < 0.22) put(0, 'dish', (rand() - 0.5) * Math.max(0, w * 0.4), h, dIn);
    if (rand() < 0.2) put(0, 'rebar', w / 2 - 0.45, h, -0.3);
    if (rand() < 0.15) put(0, 'rebar', -w / 2 + 0.45, h, -0.3);
  }
  return openings;
}
