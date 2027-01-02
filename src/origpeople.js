// Original people of the real game: the skinned bodies (models/folk.bin), the
// heads and hair (models/heads.bin + models/heads/*.webp) and the walk / stand
// animations (models/people_anims.glb). The clone drew people as capsule
// placeholders; this module uses the original models instead.
import * as THREE from 'three';
import { gltfLoader, ORIG_ON } from './origlandmarks.js';

const BASE = 'orig/';

// Joint order used by the original skin data (folk.bin / heads.bin).
export const JOINTS = [
  'root', 'hips', 'spine1', 'spine2', 'chest', 'neck', 'head',
  'shoulder_L', 'upperarm_L', 'forearm_L', 'foretwist_L', 'hand_L', 'fingers_L',
  'thigh_L', 'shin_L', 'foot_L', 'toe_L',
  'shoulder_R', 'upperarm_R', 'forearm_R', 'foretwist_R', 'hand_R', 'fingers_R',
  'thigh_R', 'shin_R', 'foot_R', 'toe_R',
  'skirtFL1', 'skirtFL2', 'skirtFR1', 'skirtFR2', 'skirtBL1', 'skirtBL2', 'skirtBR1', 'skirtBR2',
  'phone',
  'fing2_L', 'index1_L', 'index2_L', 'thumb1_L', 'thumb2_L',
  'fing2_R', 'index1_R', 'index2_R', 'thumb1_R', 'thumb2_R',
];
const HEAD_BONE = 6;

// Wear types we use and their share of the crowd (from the original wardrobe).
export const WEARS = [
  ['man_casual', 2.2], ['man_topi', 1.4], ['monk', 0.7], ['porter', 0.5],
  ['student_m', 1.5], ['student_f', 1.4], ['trekker', 0.8],
  ['woman_casual', 1.6], ['woman_kurta', 1.5], ['woman_sari', 1.7],
];

// Head + hair pairs from the original game's wardrobe table.
const HEADS = {
  man_topi: [['m_old_a', 'thin'], ['m_old_b', 'crop'], ['m_mid_a', 'short04'], ['m_mid_c', 'short04']],
  monk: [['m_monk', 'shaved'], ['m_old_b', 'shaved'], ['m_mid_b', 'shaved'], ['m_young_a', 'shaved']],
  porter: [['m_mid_b', 'crop'], ['m_mid_c', 'short04'], ['m_old_b', 'crop']],
  trekker: [['m_west', 'short02'], ['m_west', 'short04'], ['m_young_b', 'crop']],
  student_m: [['m_young_a', 'short01'], ['m_young_b', 'crop'], ['m_young_a', 'short02'], ['m_young_b', 'short02']],
  man_casual: [['m_young_b', 'short01'], ['m_young_a', 'short02'], ['m_mid_b', 'crop']],
  student_f: [['w_young_b', 'twin'], ['w_young_c', 'twin'], ['w_young_b', 'ponytail01'], ['w_young_a', 'ponytail01'], ['w_young_c', 'plait']],
  woman_sari: [['w_mid_a', 'bun'], ['w_mid_b', 'bun'], ['w_old_a', 'bun'], ['w_mid_b', 'plait'], ['w_old_a', 'plait']],
  woman_kurta: [['w_young_c', 'plait'], ['w_mid_b', 'bun'], ['w_young_a', 'long01'], ['w_mid_a', 'plait']],
  woman_casual: [['w_young_a', 'long01'], ['w_young_b', 'ponytail01'], ['w_west', 'ponytail01'], ['w_young_b', 'lob'], ['w_mid_b', 'bun']],
};

// Walk / stand clips that fit each dress, taken from the original table.
const WALK_CLIPS = {
  man_topi: ['walk_old', 'walk_behind', 'walk_easy', 'walk_slip', 'walk_bag'],
  woman_sari: ['walk_sari', 'walk_bag', 'walk_w', 'walk_sway', 'walk_shawl'],
  monk: ['walk_monk', 'walk_beads', 'walk_behind', 'walk_easy'],
  porter: ['walk_load', 'walk_load1'],
  trekker: ['walk_strap', 'walk_strap1', 'walk_easy', 'walk_d', 'walk_brisk'],
  woman_kurta: ['walk_bag', 'walk_sari', 'walk_w', 'walk_sway', 'walk_c', 'walk_shawl', 'walk_folded'],
  student_m: ['walk_strap', 'walk_strap1', 'walk_teen', 'walk_b', 'walk_easy'],
  student_f: ['walk_strap', 'walk_strap1', 'walk_w', 'walk_c'],
  man_casual: ['walk', 'walk_b', 'walk_d', 'walk_pockets', 'walk_easy', 'walk_easy2', 'walk_bag', 'walk_hurry'],
  woman_casual: ['walk_w', 'walk_c', 'walk_bag', 'walk_bags', 'walk_pockets', 'walk_brisk'],
};
const STAND_CLIPS = ['stand', 'stand_lean', 'stand_look', 'stand_hip', 'stand_proud', 'stand_folded', 'stand_pockets', 'stand_behind'];

const TYPES = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, u4: Uint32Array };

// Unpack one compressed column of a .bin file: [type, components, offset, count].
function col(buf, base, [t, s, off, n]) {
  const T = TYPES[t], es = +t[1];
  if (!s) return new T(buf.slice(base + off, base + off + n * es));
  const o = new T(n), r = n / s, h = es, l = new Uint8Array(buf, base + off, n * h);
  for (let c = 0; c < s; c++) {
    let f = 0;
    for (let d = 0; d < r; d++) {
      const u = c * r + d;
      let p = l[u];
      if (h > 1) p |= l[u + n] << 8;
      if (h > 2) p |= (l[u + n * 2] << 16) | (l[u + n * 3] << 24);
      if (s === 1 && h > 1) p = (p & 1) ? -(p + 1 >>> 1) : p >>> 1;
      f += p;
      o[d * s + c] = f;
    }
  }
  return o;
}

function parseBin(s) {
  const hlen = new DataView(s).getUint32(0, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(s, 4, hlen)));
  const o = 4 + hlen;
  // folk.bin columns are [type, components, offset, count]; heads.bin columns are [type, offset, count]
  return { J, bufOff: o, get: spec => spec.length === 3 ? new TYPES[spec[0]](s, o + spec[1], spec[2]) : col(s, o, spec) };
}

function texFromBitmap(bmp, srgb) {
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

async function texFromBlob(blob, srgb) {
  let bmp;
  try {
    bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch (e) {
    bmp = await createImageBitmap(blob);
  }
  return texFromBitmap(bmp, srgb);
}

async function loadImageTex(url, srgb, maxW, maxH) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const bmp = await createImageBitmap(await r.blob());
  if (!maxW) return texFromBitmap(bmp, srgb);
  const w = Math.min(maxW, bmp.width), h = Math.min(maxH, bmp.height);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const t = texFromBitmap(c, srgb);
  return t;
}

// Recolor the original hair strand texture for one head tone. The original
// shader tints the gray strands with the person's tone and grey hair factor.
function makeHairTexture(srcCanvas, tone, grey) {
  const w = 256, h = 192;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(srcCanvas, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const gr = Math.max(0, Math.min(1, grey || 0));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i] / 255;
    const k = 0.30 + 1.45 * r * r + 0.35 * r;
    let R = tone[0] * k, G = tone[1] * k, B = tone[2] * k;
    // a little lift so hair reads as brown rather than near black
    R = Math.min(1, R * 1.35); G = Math.min(1, G * 1.35); B = Math.min(1, B * 1.35);
    if (gr > 0) { R = R * (1 - gr) + 0.62 * gr; G = G * (1 - gr) + 0.61 * gr; B = B * (1 - gr) + 0.58 * gr; }
    d[i] = R * 255; d[i + 1] = G * 255; d[i + 2] = B * 255;
  }
  g.putImageData(img, 0, 0);
  const t = texFromBitmap(c, true);
  t.needsUpdate = true;
  return t;
}

const SHARED = {
  eyeMat: null, teethMat: null, metalMat: null,
};

function sharedMats() {
  if (!SHARED.eyeMat) {
    SHARED.eyeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0, side: THREE.DoubleSide });
    SHARED.teethMat = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
    SHARED.metalMat = new THREE.MeshStandardMaterial({ color: 0x53483c, roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide });
  }
  return SHARED;
}

// ---------------------------------------------------------------------------
// Asset loading
// ---------------------------------------------------------------------------
export async function loadPeopleAssets(base = BASE) {
  if (!ORIG_ON) return null;
  const [folkBuf, headsBuf, gltf, npcGltf, hairSrc] = await Promise.all([
    fetch(base + 'models/folk.bin').then(r => { if (!r.ok) throw new Error('folk.bin ' + r.status); return r.arrayBuffer(); }),
    fetch(base + 'models/heads.bin').then(r => { if (!r.ok) throw new Error('heads.bin ' + r.status); return r.arrayBuffer(); }),
    gltfLoader().loadAsync(base + 'models/people_anims.glb'),
    gltfLoader().loadAsync(base + 'models/npc_anims.glb').catch(() => null),
    loadImageTex(base + 'models/heads/hair.webp', true).then(t => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 192;
      c.getContext('2d').drawImage(t.image, 0, 0, 256, 192);
      return c;
    }),
  ]);

  const folk = parseBin(folkBuf);
  const heads = parseBin(headsBuf);

  const A = heads.J.A;
  const headBase = {
    uv: heads.get(A.uv), code: heads.get(A.code),
    si: heads.get(A.si), sw: heads.get(A.sw),
    index: A.index.map(s => heads.get(s)),
  };
  const headN = heads.J.n;

  const assets = {
    base, folk, heads, headBase, headN, hairSrc,
    clips: gltf.animations || [],
    clipMap: new Map(),
    rigSource: gltf.scene,
    wears: {}, headsMap: {}, bodyGeo: new Map(), headGeo: new Map(), hairGeo: new Map(),
    parts: {},
  };
  for (const c of assets.clips) assets.clipMap.set(c.name, c);
  // Gesture clips from the original game (angry, yell_a..d, slow, stop_palm, wave ...).
  // They use the same rig names, so they play on the cloned skeleton.
  if (npcGltf) for (const c of npcGltf.animations || []) if (!assets.clipMap.has(c.name)) assets.clipMap.set(c.name, c);

  // Only the wear types and heads this crowd uses.
  const usedHeads = new Set();
  for (const [w] of WEARS) for (const [h] of (HEADS[w] || [])) usedHeads.add(h);

  // Body meshes + textures
  let wi = 0;
  const wearList = WEARS.map(w => w[0]).filter(w => folk.J.wear[w]);
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (wi < wearList.length) {
      const key = wearList[wi++];
      const def = folk.J.wear[key];
      try {
        const geo = decodeBody(assets, folk, def);
        const bmps = await Promise.all(def.pic.map((p, i) => texFromBlob(
          new Blob([new Uint8Array(folkBuf, folk.bufOff + p[1], p[2])], { type: 'image/webp' }), i === 0)));
        const mat = new THREE.MeshStandardMaterial({
          name: 'folk-' + key, map: bmps[0], normalMap: bmps[1] || null,
          roughnessMap: bmps[2] || null, metalnessMap: bmps[2] || null,
          roughness: 1, metalness: 1, side: THREE.DoubleSide,
        });
        if (mat.normalMap) mat.normalScale.set(1, -1);
        assets.wears[key] = { def, geo, mat };
      } catch (e) { console.warn('[people] wear failed', key, e && e.message); }
    }
  }));

  // Head + hair
  let hi = 0;
  const headList = [...usedHeads].filter(h => heads.J.heads[h]);
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (hi < headList.length) {
      const key = headList[hi++];
      const hd = heads.J.heads[key];
      try {
        const geo = decodeHead(assets, heads, key);
        const map = await loadImageTex(base + 'models/heads/' + key + '.webp', true, 512, 1024);
        const mat = new THREE.MeshStandardMaterial({
          name: 'head-' + key, map, roughness: 0.72, metalness: 0, side: THREE.DoubleSide,
        });
        let hairMat = null;
        if (!hairMat) {
          const ht = makeHairTexture(hairSrc, hd.tone || [0.4, 0.2, 0.12], hd.grey || 0);
          hairMat = new THREE.MeshStandardMaterial({
            name: 'hair-' + key, map: ht, alphaTest: 0.16, roughness: 0.82, metalness: 0,
            side: THREE.DoubleSide, transparent: false,
          });
        }
        assets.headsMap[key] = { def: hd, geo, mat, hairMat };
      } catch (e) { console.warn('[people] head failed', key, e && e.message); }
    }
  }));

  return assets;
}

// ---------------------------------------------------------------------------
// Geometry builders
// ---------------------------------------------------------------------------
function decodeBody(assets, folk, def) {
  const Q = folk.J.Q, yOff = folk.J.y;
  const P = folk.get(def.p), N = folk.get(def.n), U = folk.get(def.u);
  const SI = folk.get(def.j), SW = folk.get(def.w);
  const nv = def.p[3] / 3;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv * 3; i++) {
    pos[i] = P[i] / Q + (i % 3 === 1 ? yOff : 0);
    nor[i] = N[i] / 127;
  }
  for (let i = 0; i < nv * 2; i++) uv[i] = U[i] / 65535;
  const idx = def.t.map(s => folk.get(s));
  return { nv, pos, nor, uv, si: SI, sw: SW, idx };
}

function compactGeometry(src, index, extraAttr) {
  const remap = new Int32Array(src.nv).fill(-1);
  const list = [];
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (remap[v] < 0) { remap[v] = list.length; list.push(v); }
  }
  const m = list.length;
  const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2);
  const si = new Uint8Array(m * 4), sw = new Uint8Array(m * 4);
  for (let k = 0; k < m; k++) {
    const v = list[k];
    pos[k * 3] = src.pos[v * 3]; pos[k * 3 + 1] = src.pos[v * 3 + 1]; pos[k * 3 + 2] = src.pos[v * 3 + 2];
    if (src.nor) { nor[k * 3] = src.nor[v * 3]; nor[k * 3 + 1] = src.nor[v * 3 + 1]; nor[k * 3 + 2] = src.nor[v * 3 + 2]; }
    uv[k * 2] = src.uv[v * 2]; uv[k * 2 + 1] = src.uv[v * 2 + 1];
    for (let j = 0; j < 4; j++) { si[k * 4 + j] = src.si[v * 4 + j]; sw[k * 4 + j] = src.sw[v * 4 + j]; }
  }
  const outIndex = new Uint16Array(index.length);
  for (let i = 0; i < index.length; i++) outIndex[i] = remap[index[i]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (src.nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  if (src.nor) { /* normals from file */ }
  g.setIndex(new THREE.BufferAttribute(outIndex, 1));
  if (!src.nor) g.computeVertexNormals();
  if (extraAttr) {
    for (const [name, arr, size, norm] of extraAttr) g.setAttribute(name, new THREE.BufferAttribute(arr, size, !!norm));
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
  return { geo: g, remap, list };
}

function decodeHead(assets, heads, key) {
  const J = heads.J, A = assets.headBase, n = assets.headN;
  const hd = J.heads[key];
  const P = heads.get(hd.pos);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const Q = J.Q;
  for (let i = 0; i < n * 3; i++) pos[i] = P[i] / Q + (i % 3 === 1 ? 1.2 : 0);
  for (let i = 0; i < n * 2; i++) uv[i] = A.uv[i] / 65535;
  const code = A.code, si = A.si, sw = A.sw;
  const eyes = hd.eyes || [];
  // material ids: 0 skin (head texture), 1 eyes, 2 teeth, 3 metal
  const matOf = c => c === 8 ? 1 : c === 12 ? 2 : c === 11 ? 3 : 0;
  const src = { nv: n, pos, nor: null, uv, si, sw };
  const out = [];
  for (let lod = 0; lod < 3; lod++) {
    const raw = A.index[lod];
    // group triangles by material
    const buckets = [[], [], [], []];
    for (let i = 0; i < raw.length; i += 3) {
      const a = raw[i], b = raw[i + 1], c = raw[i + 2];
      const m = Math.max(matOf(code[a]), matOf(code[b]), matOf(code[c]));
      buckets[m].push(a, b, c);
    }
    // compact over the full lod (all material buckets)
    const all = [];
    for (const b of buckets) for (const v of b) all.push(v);
    const cg = compactGeometry(src, all, null);
    // vertex colors for the eye material (iris / pupil / sclera)
    const col = new Float32Array(cg.list.length * 3).fill(1);
    for (let k = 0; k < cg.list.length; k++) {
      const v = cg.list[k];
      if (code[v] !== 8 || !eyes.length) continue;
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      let best = eyes[0], bd = Infinity;
      for (const e of eyes) { const d = Math.hypot(x - e[0], y - e[1], z - e[2]); if (d < bd) { bd = d; best = e; } }
      const r = Math.max(0.004, best[3] || 0.015) * 1.15;
      // direction from the eyeball centre: the iris and pupil sit on the -Z front
      const dx = (x - best[0]) / (bd || 1e-6), dy = (y - best[1]) / (bd || 1e-6), dz = (z - best[2]) / (bd || 1e-6);
      const front = -dz;
      let cr, cg2, cb;
      if (bd < r * 2.2 && front > 0.975) { cr = 0.010; cg2 = 0.008; cb = 0.007; }
      else if (bd < r * 2.2 && front > 0.83) { cr = 0.155; cg2 = 0.082; cb = 0.042; }
      else { cr = 0.36; cg2 = 0.325; cb = 0.285; }
      col[k * 3] = cr; col[k * 3 + 1] = cg2; col[k * 3 + 2] = cb;
    }
    cg.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // rebuild index with contiguous material groups using the compact remap
    const parts = [];
    let start = 0;
    const finalIdx = [];
    const remapped = cg.geo.index.array;
    // cg.list is ordered by first appearance in `all`, so traces in bucket order
    for (let m = 0; m < 4; m++) {
      if (!buckets[m].length) continue;
      const before = finalIdx.length;
      for (const v of buckets[m]) finalIdx.push(cg.remap[v]);
      parts.push([before, finalIdx.length - before, m]);
    }
    cg.geo.setIndex(new THREE.BufferAttribute(new Uint16Array(finalIdx), 1));
    for (const [st, cnt, m] of parts) cg.geo.addGroup(st, cnt, m);
    out.push(cg.geo);
  }
  return out;
}

function decodeHair(assets, heads, headKey, hairKey) {
  const J = heads.J, hd = J.heads[headKey];
  const hv = hd.hair && hd.hair[hairKey];
  if (!hv || !hv.pos) return null;
  const P = heads.get(hv.pos), U = heads.get(hv.uv);
  const nv = P.length / 3, Q = J.Q;
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4);
  for (let i = 0; i < nv * 3; i++) pos[i] = P[i] / Q + (i % 3 === 1 ? 1.2 : 0);
  for (let i = 0; i < nv * 2; i++) uv[i] = U[i] / 65535;
  for (let k = 0; k < nv; k++) { si[k * 4] = HEAD_BONE; sw[k * 4] = 255; }
  const src = { nv, pos, nor: null, uv, si, sw };
  const out = [];
  for (let lod = 0; lod < 3; lod++) {
    const raw = heads.get(hv.index[Math.min(lod, hv.index.length - 1)]);
    const cg = compactGeometry(src, raw, null);
    out.push(cg.geo);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Public geometry getters (cached)
// ---------------------------------------------------------------------------
export function getBodyGeo(assets, wearKey, lod) {
  const w = assets.wears[wearKey]; if (!w) return null;
  const k = wearKey + ':' + lod;
  let g = assets.bodyGeo.get(k);
  if (!g) {
    const idx = w.geo.idx[Math.min(lod, w.geo.idx.length - 1)];
    g = compactGeometry(w.geo, idx, null).geo;
    assets.bodyGeo.set(k, g);
  }
  return g;
}

export function getHeadGeo(assets, headKey, lod) {
  const h = assets.headsMap[headKey]; if (!h) return null;
  const k = 'h:' + headKey + ':' + lod;
  let g = assets.headGeo.get(k);
  if (!g) { g = h.geo[Math.min(lod, 2)]; assets.headGeo.set(k, g); }
  return g;
}

export function getHairGeo(assets, headKey, hairKey, lod) {
  const h = assets.headsMap[headKey]; if (!h || !hairKey) return null;
  const k = 'r:' + headKey + ':' + hairKey + ':' + lod;
  let g = assets.hairGeo.get(k);
  if (!g) {
    const arr = decodeHair(assets, assets.heads, headKey, hairKey);
    if (!arr) { assets.hairGeo.set(k, null); return null; }
    g = arr[Math.min(lod, 2)];
    assets.hairGeo.set(k, g);
  }
  return g;
}

// ---------------------------------------------------------------------------
// One person: cloned skeleton, skinned body + head + hair, animation mixer
// ---------------------------------------------------------------------------
const _rt = new THREE.Group();
const _mats = {};

export class PersonView {
  constructor(assets, wearKey, headKey, hairKey) {
    this.assets = assets;
    this.wearKey = wearKey;
    this.headKey = headKey;
    this.hairKey = hairKey;
    this.lod = -1;
    this.act = null;
    this.clipName = '';
    this.reactAct = null;
    this.reactLeft = 0;
    this.group = new THREE.Group();
    this.group.name = 'person';

    const wear = assets.wears[wearKey];
    const head = assets.headsMap[headKey];
    const scale = (wear && wear.def.scale) || 1;
    this.group.scale.setScalar(scale);

    // Clone the original rig hierarchy (rest pose + bone names for the clips).
    const rig = assets.rigSource.clone(true);
    this.rig = rig;
    this.group.add(rig);
    // finger joints are not present in people_anims.glb; add them as static children
    const fl = rig.getObjectByName('fingers_L'), fr = rig.getObjectByName('fingers_R');
    for (const n of JOINTS) {
      if (rig.getObjectByName(n)) continue;
      const o = new THREE.Object3D(); o.name = n;
      if (/_L$/.test(n) && fl) fl.add(o);
      else if (/_R$/.test(n) && fr) fr.add(o);
      else rig.add(o);
    }
    rig.updateMatrixWorld(true);
    const bones = JOINTS.map(n => rig.getObjectByName(n));
    this.bones = bones;
    this.skeleton = new THREE.Skeleton(bones);

    // Shared materials
    const sm = sharedMats();
    if (!_mats.eye) _mats.eye = sm.eyeMat;

    const bodyMat = wear ? wear.mat : new THREE.MeshStandardMaterial({ color: 0x6b5b4b });
    const headMat = head ? head.mat : null;
    const hairMat = head ? head.hairMat : null;
    const mats = [bodyMat, headMat || bodyMat, _mats.eye, sm.teethMat, sm.metalMat, hairMat || headMat || bodyMat];

    // Meshes share the skeleton and geometry cache
    this.body = new THREE.SkinnedMesh(getBodyGeo(assets, wearKey, 0) || new THREE.BufferGeometry(), bodyMat);
    this.body.name = 'body';
    this.body.bindMode = 'attached';
    this.group.add(this.body);
    if (head) {
      this.head = new THREE.SkinnedMesh(getHeadGeo(assets, headKey, 0), [headMat, _mats.eye, sm.teethMat, sm.metalMat]);
      this.head.name = 'head';
      this.head.bindMode = 'attached';
      this.group.add(this.head);
      if (hairKey && getHairGeo(assets, headKey, hairKey, 0)) {
        this.hair = new THREE.SkinnedMesh(getHairGeo(assets, headKey, hairKey, 0), hairMat);
        this.hair.name = 'hair';
        this.hair.bindMode = 'attached';
        this.group.add(this.hair);
      }
    }
    // Bind at the origin (rest pose = world matrices captured by the skeleton)
    for (const m of [this.body, this.head, this.hair]) {
      if (!m) continue;
      m.bind(this.skeleton);
      m.frustumCulled = true;
      m.castShadow = true;
      m.receiveShadow = false;
    }
    this.setLOD(0);

    // Animation clips
    this.mixer = new THREE.AnimationMixer(rig);
    this.walkClips = (WALK_CLIPS[wearKey] || ['walk']).filter(n => assets.clipMap.has(n));
    if (!this.walkClips.length) this.walkClips = assets.clipMap.has('walk') ? ['walk'] : [...assets.clipMap.keys()].filter(n => /^walk/.test(n)).slice(0, 4);
    this.standClips = STAND_CLIPS.filter(n => assets.clipMap.has(n));
    if (!this.standClips.length) this.standClips = ['stand'];
  }

  _play(name, fade = 0.25) {
    if (this.clipName === name && this.act) return;
    const clip = this.assets.clipMap.get(name) || this.assets.clips[0];
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.enabled = true;
    next.reset();
    if (this.act) this.act.crossFadeTo(next, fade, false);
    next.play();
    if (this.act) this.act.fadeOut(fade);
    this.act = next;
    this.clipName = name;
  }

  playWalk() {
    if (this.reactLeft > 0 || !this.walkClips.length) return;
    if (!this._walkName) this._walkName = this.walkClips[(Math.random() * this.walkClips.length) | 0];
    this._play(this._walkName);
  }

  playStand() {
    if (this.reactLeft > 0 || !this.standClips.length) return;
    if (!this._standName) this._standName = Math.random() < 0.55 ? 'stand' : this.standClips[(Math.random() * this.standClips.length) | 0];
    this._play(this._standName, 0.3);
  }

  // Play a one-off original gesture (angry yell, namaste, calm-down hand).
  // Returns false when none of the given clips exist.
  playReaction(names, dur = 2.4) {
    const list = (Array.isArray(names) ? names : [names]).filter(n => this.assets.clipMap.has(n));
    if (!list.length) return false;
    const clip = this.assets.clipMap.get(list[(Math.random() * list.length) | 0]);
    if (this.act) this.act.fadeOut(0.18);
    if (this.reactAct) this.reactAct.fadeOut(0.12);
    const next = this.mixer.clipAction(clip);
    next.reset();
    const loop = clip.duration > dur + 0.05;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.play();
    this.reactAct = next;
    this.clipName = '';
    this.act = null;
    this.reactLeft = dur;
    return true;
  }

  clearReaction() {
    if (this.reactAct) { this.reactAct.stop(); this.reactAct = null; }
    this.reactLeft = 0;
    this.clipName = '';
    this.act = null;
  }

  setLOD(lod) {
    if (this.lod === lod) return;
    this.lod = lod;
    const a = this.assets;
    const bg = getBodyGeo(a, this.wearKey, lod);
    if (bg && this.body.geometry !== bg) this.body.geometry = bg;
    if (this.head) {
      const hg = getHeadGeo(a, this.headKey, lod);
      if (hg && this.head.geometry !== hg) this.head.geometry = hg;
      if (this.hair) {
        const rg = getHairGeo(a, this.headKey, this.hairKey, lod);
        if (rg && this.hair.geometry !== rg) this.hair.geometry = rg;
      }
    }
    const shadow = lod < 2;
    for (const m of [this.body, this.head, this.hair]) if (m) m.castShadow = shadow;
  }

  update(dt) {
    if (this.reactLeft > 0) {
      this.reactLeft -= dt;
      if (this.reactLeft <= 0) {
        if (this.reactAct) this.reactAct.fadeOut(0.22);
        this.reactAct = null;
        this.reactLeft = 0;
        this.clipName = '';
        this.act = null;
      }
    }
    this.mixer.update(dt);
  }
}

export function pickLook(assets, rand = Math.random) {
  const total = WEARS.reduce((a, w) => a + w[1], 0);
  let r = rand() * total;
  let wear = WEARS[0][0];
  for (const [w, share] of WEARS) { if ((r -= share) <= 0) { wear = w; break; } }
  if (!assets.wears[wear]) wear = Object.keys(assets.wears)[0] || wear;
  const list = (HEADS[wear] || [['m_young_a', 'short01']]).filter(([h]) => assets.headsMap[h]);
  const pick = list.length ? list[(rand() * list.length) | 0] : ['m_young_a', 'short01'];
  let head = pick[0], hair = pick[1];
  // The hair style may not exist on this head; use the first real one.
  const def = assets.headsMap[head] && assets.headsMap[head].def;
  if (def && def.hair) {
    if (!def.hair[hair] || !def.hair[hair].pos) {
      const alt = Object.keys(def.hair).find(k => def.hair[k] && def.hair[k].pos);
      hair = alt || null;
    }
  } else hair = null;
  return { wear, head, hair };
}
