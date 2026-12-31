// Original landmark models (GLB with meshopt + WebP) placed at the real positions
// from the original game's city data.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const Q = new URLSearchParams(location.search);
export const ORIG_ON = Q.get('orig') !== '0';
const BASE = 'orig/';
const DEG = Math.PI / 180;

let _loader = null;
export function gltfLoader() {
  if (!_loader) { _loader = new GLTFLoader(); _loader.setMeshoptDecoder(MeshoptDecoder); }
  return _loader;
}
export function loadGLB(url) {
  return new Promise((res, rej) => gltfLoader().load(url, res, undefined, rej));
}

const cache = new Map();
export function getOrigModel(name) {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!cache.has(name)) {
    cache.set(name, loadGLB(`${BASE}models/${name}.glb`).then(g => g.scene).catch(e => {
      console.warn('[orig] model failed', name, e && e.message);
      return null;
    }));
  }
  return cache.get(name);
}

// Clone a loaded model for scene use, keeping one LOD level: small shrines keep LOD1
// (much lighter), the big monuments keep LOD0. Lower levels are removed so merged scene
// meshes do not include hidden copies. Shadows are enabled.
export function prepOrigClone(src, small = false) {
  const obj = src.clone(true);
  const kill = [];
  obj.traverse(o => {
    const m = /^(.*)_LOD([012])$/.exec(o.name || '');
    if (!m) { /* keep */ }
    else if (small && m[2] === '0' && src.getObjectByName(m[1] + '_LOD1')) kill.push(o);
    else if (m[2] !== '0' && src.getObjectByName(m[1] + '_LOD0')) kill.push(o);
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mt of mats) {
        if (!mt) continue;
        if (mt.transparent && mt.opacity >= 1) mt.transparent = false;
      }
      o.frustumCulled = true;
    }
  });
  for (const o of kill) if (o.parent) o.parent.remove(o);
  return obj;
}

export async function buildOrigLandmarks(ctx, OD) {
  const { world, landmarkRoot, colliders, hotspots, terrainHeight, addTree, addPigeons } = ctx;
  if (!ORIG_ON) return;
  const entries = (OD.landmarks || []).filter(l => l && l.m);
  const names = [...new Set(entries.map(l => l.m))];
  const loaded = new Map();
  let fails = 0;
  for (let i = 0; i < names.length; i += 6) {
    const batch = names.slice(i, i + 6);
    const res = await Promise.all(batch.map(n => getOrigModel(n)));
    batch.forEach((n, k) => { if (res[k]) loaded.set(n, res[k]); else fails++; });
  }
  let placed = 0;
  for (const l of entries) {
    const src = loaded.get(l.m);
    if (!src) continue;
    const obj = prepOrigClone(src, (l.r || 3) < 10);
    const y = terrainHeight(l.x, l.z);
    const rot = -(l.hd || 0) * DEG;
    obj.position.set(l.x, y, l.z); obj.rotation.y = rot;
    landmarkRoot.add(obj);
    placed++;
  }
  // Real collision shapes of the original models (world space, built from each model's
  // authored boxes and circles).
  for (const c of (OD.colliders || [])) {
    if (c.length === 4) { if (c[2] > 0) colliders.addCircle(c[0], c[1], c[2], { tag: 'landmark' }); }
    else colliders.addBox(c[0], c[1], c[2], c[3], c[4], { tag: 'landmark', h: 6 });
  }
  world.origLandmarks = placed;
  world.origModelsFailed = fails;

  const hs = (type, x, z, r, label, opts = {}) => hotspots.push({ type, x, z, r, label, y: opts.y ?? terrainHeight(x, z), ...opts });
  const rOf = (m, d) => { const e = entries.find(q => q.m === m); return e && e.r ? e.r : d; };

  // Boudhanath: prayer wheels on the kora, butter lamp, viewpoint
  {
    const bx = 5418, bz = -1913, rW = rOf('boudha', 26) + 4.5;
    for (let k = 0; k < 4; k++) {
      const a = 0.7 + k * 1.57;
      hs('wheels', bx + Math.cos(a) * rW, bz + Math.sin(a) * rW, 7.5, 'Turn the wheels', { y: terrainHeight(bx, bz) + 2.6, wheel: k * 5 });
    }
    hs('lamp', bx - rW - 12, bz + rW + 6, 6.5, 'Light a lamp', { y: 0.7 });
    hs('view', bx + rW + 46, bz - 30, 8, 'Boudhanath', { y: 2 });
    addPigeons(bx, bz, 14, 44);
    const rT = rOf('boudha', 26) + 34;
    for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2 + 0.3; addTree(bx + Math.cos(a) * rT, bz + Math.sin(a) * rT, 0.9 + (k % 3) * 0.12); }
  }
  // Swayambhu: view from the summit
  {
    const e = entries.find(q => q.m === 'swayambhu');
    if (e) hs('view', e.x, e.z + (e.r || 14) + 7, 10, 'the valley from Swayambhu', { y: terrainHeight(e.x, e.z) + 1.5 });
  }
  // Durbar Square and Patan: bells, pigeons
  hs('bell', -70, 12, 5.5, 'Ring the bell', { y: 2.4 });
  hs('bell', 1822, 3414, 5.5, 'Ring the bell', { y: 3.2 });
  addPigeons(-20, 5, 26, 24);
  addPigeons(1790, 3410, 16, 22);
  // Views
  hs('view', -2283, -1318, 7, 'Golden Buddhas');
  hs('view', 4100, -678, 9, 'Bagmati ghats', { y: 1 });
  hs('view', -2928, 2768, 8, 'Kirtipur viewpoint', { y: terrainHeight(-2928, 2768) + 0.2 });
}

// The playable motorcycle and rider (original models).
export function makeRiderRig() {
  return { group: new THREE.Group() };
}
