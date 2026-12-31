// Original Kathmandu street dressing: the prop kits (shops, sacred objects, street
// furniture, trees, plants) placed with the real positions from the original game's
// models/furnish.json, places.json and real_*.json zone data.
import * as THREE from 'three';
import { ORIG_ON, gltfLoader } from './origlandmarks.js';
import { OD } from './geodata.js';

const BASE = 'orig/';
const DEG = Math.PI / 180;
const TEX = new THREE.TextureLoader();

// Placement files of the Kathmandu map, in the order the original game merges them.
const PLACE_FILES = ['places', 'furnish', 'real_a', 'real_b', 'real_c', 'real_s', 'real_p'];
// Kit GLBs of the Kathmandu map (full quality models, not the lite duplicates).
const KIT_FILES = [
  'places_kit', 'sacred_kit', 'sacred_big', 'real_s_home', 'real_a_kit', 'real_b_sacred',
  'real_b_town', 'real_b_boudha', 'real_b_signs', 'real_c_pot',
  'street_static', 'street_sacred', 'things_kit', 'sund_kit', 'animals', 'trees', 'plants',
];
// Kits without their own entry in the JSON kit table.
const SUPPLEMENT = {
  shrub_a: 'plants', shrub_b: 'plants', potted_a: 'plants', potted_b: 'plants',
  camphor_a: 'trees', street_a: 'trees', street_b: 'trees', pipal_a: 'trees', pine: 'trees',
  lion: 'street_sacred', garuda: 'street_sacred', ganesh: 'street_sacred',
  prayer_wheels: 'street_sacred', kal_bhairav: 'street_sacred',
  umbrella_big: 'street_static', stool_plastic: 'street_static', momo_cart: 'street_static', bench: 'street_static',
};
// Kits that are a whole single-model GLB.
const SINGLE = {
  moto_a: 'moto_a', scooter_a: 'scooter_a', scooter_b: 'scooter_b', rickshaw: 'rickshaw',
  hatch: 'hatch', taxi: 'taxi', chaitya_a: 'chaitya_a',
};
// Kit GLBs whose materials only carry names: the textures live in tex/.
const MAT_TEX = {
  temple_trim: 'temple_trim',
  temple_orn: 'temple_orn',
};

function loadTex(url, srgb) {
  return new Promise((res, rej) => TEX.load(url, t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
    res(t);
  }, undefined, e => rej(e)));
}

// Kit GLBs use KHR_mesh_quantization: positions and normals are normalized
// integers. Convert them to float before baking the node matrix, otherwise the
// matrix result is truncated back into the integer buffer and every shape breaks.
function dequant(geo) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const conv = (attr, key) => {
    if (!attr || !attr.normalized) return;
    const arr = attr.array;
    if (!arr || !(arr instanceof Int8Array || arr instanceof Int16Array || arr instanceof Uint8Array || arr instanceof Uint16Array)) return;
    const n = attr.count * attr.itemSize;
    const out = new Float32Array(n);
    // getX/getY/getZ already denormalize integer attributes to float.
    for (let i = 0; i < attr.count; i++) {
      out[i * attr.itemSize] = attr.getX(i);
      if (attr.itemSize > 1) out[i * attr.itemSize + 1] = attr.getY(i);
      if (attr.itemSize > 2) out[i * attr.itemSize + 2] = attr.getZ(i);
    }
    geo.setAttribute(key, new THREE.Float32BufferAttribute(out, attr.itemSize));
  };
  conv(pos, 'position');
  conv(nrm, 'normal');
}

// Load one kit GLB and return Map(baseName -> array of {geometry, material}) for LOD0.
async function loadKit(file, singleName = null, preferLod = 0) {
  const gltf = await gltfLoader().loadAsync(`${BASE}models/${file}.glb`);
  gltf.scene.updateMatrixWorld(true);
  const levels = new Map(); // base -> Map(level -> parts[])
  gltf.scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    let base, level = 0;
    const m = /^(.*)_LOD(\d)$/.exec(o.name || '');
    if (singleName) {
      // single-model files also hold body parts and every LOD: take only the LOD0 mesh
      if (!m || m[1] !== singleName) return;
      base = singleName; level = +m[2];
    } else {
      base = m ? m[1] : (o.name || '');
      level = m ? +m[2] : 0;
    }
    if (!base) return;
    const geo = o.geometry.clone();
    dequant(geo);
    geo.applyMatrix4(o.matrixWorld);
    if (geo.attributes.normal) geo.normalizeNormals();
    if (!levels.has(base)) levels.set(base, new Map());
    const lv = levels.get(base);
    if (!lv.has(level)) lv.set(level, []);
    lv.get(level).push({ geometry: geo, material: o.material });
  });
  const out = new Map();
  for (const [base, lv] of levels) {
    const levelsX = [...lv.keys()];
    const best = lv.has(preferLod) ? preferLod : Math.min(...levelsX);
    out.set(base, lv.get(best));
  }
  return { parts: out, scene: gltf.scene };
}

let dressP = null;
export function loadOrigDress() {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!dressP) {
    dressP = (async () => {
      // 1. placement data
      const jsons = await Promise.all(PLACE_FILES.map(n =>
        fetch(`${BASE}models/${n}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}))));
      const kitMap = {}; // kit name -> kit file
      const zones = []; // {items}
      const fixed = {}; // landmark name -> {items: []}
      for (const j of jsons) {
        if (!j) continue;
        for (const [k, v] of Object.entries(j.kit || {})) {
          if (v && v.file) kitMap[k] = v.file;
        }
        for (const z of Object.values(j.zones || {})) {
          if (z && Array.isArray(z.items)) zones.push(z.items);
        }
        for (const [name, f] of Object.entries(j.fixed || {})) {
          if (!f || !Array.isArray(f.items)) continue;
          if (!fixed[name]) fixed[name] = [];
          fixed[name].push(...f.items);
        }
      }
      // 2. kits
      const kits = new Map(); // file -> {parts, scene}
      const jobs = KIT_FILES.map(async f => {
        try {
          // the home stalls and vegetation number in the thousands: use their lighter LOD
          const lod = (f === 'real_s_home' || f === 'trees' || f === 'plants') ? 1 : 0;
          kits.set(f, await loadKit(f, null, lod));
        } catch (e) { console.warn('[orig] dress kit failed', f, e && e.message); }
      });
      for (const [name, file] of Object.entries(SINGLE)) {
        jobs.push((async () => {
          try { kits.set(file, await loadKit(file, name)); } catch (e) { console.warn('[orig] dress model failed', file, e && e.message); }
        })());
      }
      await Promise.all(jobs);

      // 3. named materials that need their original texture files
      const matFix = new Map();
      for (const [file, kit] of kits) {
        kit.scene.traverse(o => {
          if (!o.isMesh) return;
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
            const key = m && MAT_TEX[m.name];
            if (key && !m.map && !matFix.has(m)) {
              matFix.set(m, key);
            }
          }
        });
      }
      await Promise.all([...matFix].map(async ([m, key]) => {
        try {
          const [c, n, orm] = await Promise.all([
            loadTex(`${BASE}tex/${key}_c.webp`, true),
            loadTex(`${BASE}tex/${key}_n.webp`, false).catch(() => null),
            loadTex(`${BASE}tex/${key}_orm.webp`, false).catch(() => null),
          ]);
          m.map = c;
          if (n) m.normalMap = n;
          if (orm) m.roughnessMap = orm;
          m.roughness = 1; m.metalness = 0;
          m.needsUpdate = true;
        } catch (e) { /* keep the plain material */ }
      }));

      return { kits, kitMap, zones, fixed };
    })().catch(e => { console.warn('[orig] dress failed', e && e.message); return null; });
  }
  return dressP;
}

// Place every zone item and fixed item of the Kathmandu map as instanced kit parts.
export async function buildOrigDress(ctx) {
  const { staticRoot, terrainHeight } = ctx;
  const data = await loadOrigDress();
  if (!data) return;
  const { kits, kitMap, zones } = data;
  const lists = new Map(); // "file|part" -> {kit, part, mats: []}
  const dummy = new THREE.Object3D();
  // Split instances into 240 m map cells so the renderer can cull far parts.
  const CELL = 240;
  const push = (name, x, y, z, rotY, scale) => {
    let file = kitMap[name] || SUPPLEMENT[name] || (SINGLE[name] ? SINGLE[name] : null);
    if (!file) file = name;
    const kit = kits.get(file);
    if (!kit || !kit.parts.has(name)) return false;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale || 1);
    dummy.updateMatrix();
    const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL) + '|' + file + '|' + name;
    let l = lists.get(key);
    if (!l) { l = { kit, parts: kit.parts.get(name), mats: [], count: 0 }; lists.set(key, l); }
    l.count++;
    l.mats.push(dummy.matrix.clone());
    return true;
  };

  let placedItems = 0, missedItems = 0;
  for (const items of zones) {
    for (const it of items) {
      if (!it || it.length < 3) continue;
      const x = +it[1], z = +it[2];
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const rot = -(+(it[3] || 0)) * DEG;
      const scale = +(it[4] || 1);
      const dy = +(it[5] || 0);
      if (push(it[0], x, terrainHeight(x, z) + dy, z, rot, scale)) placedItems++; else missedItems++;
    }
  }

  // Fixed items sit in the local frame of a landmark model.
  let placedFixed = 0;
  for (const [mname, items] of Object.entries(data.fixed)) {
    const anchors = (OD.landmarks || []).filter(l => l && l.m === mname && !l.filler);
    if (!anchors.length) continue;
    for (const l of anchors) {
      const ay = terrainHeight(l.x, l.z);
      const yaw = -(l.hd || 0) * DEG;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const sc = l.s || 1;
      for (const it of items) {
        if (!it || it.length < 4) continue;
        const lx = +it[1], ly = +it[2], lz = +it[3];
        const x = l.x + (lx * c + lz * s) * sc;
        const z = l.z + (-lx * s + lz * c) * sc;
        const rot = yaw - (+(it[4] || 0)) * DEG;
        const scale = (+(it[5] || 1)) * sc;
        if (push(it[0], x, ay + ly * sc, z, rot, scale)) placedFixed++;
      }
    }
  }

  // Build one InstancedMesh per part mesh, grouped in cells.
  let meshes = 0, instances = 0;
  const cells = new Map();
  for (const [key, l] of lists) {
    const n = l.mats.length;
    const cellKey = key.slice(0, key.indexOf('|'));
    let cell = cells.get(cellKey);
    if (!cell) {
      const [gx, gz] = cellKey.split(',').map(Number);
      const group = new THREE.Group();
      group.name = 'orig-dress-cell-' + cellKey;
      staticRoot.add(group);
      cell = { group, x: (gx + 0.5) * CELL, z: (gz + 0.5) * CELL };
      cells.set(cellKey, cell);
    }
    for (const part of l.parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, n);
      for (let i = 0; i < n; i++) im.setMatrixAt(i, l.mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = true;
      im.frustumCulled = true;
      im.name = 'orig-dress-' + key;
      im.computeBoundingSphere();
      cell.group.add(im);
      meshes++; instances += n;
    }
  }
  // Only keep cells close to the camera visible (the original game streams zones too).
  const cellList = [...cells.values()];
  const R2 = 430 * 430;
  let lastX = 1e9, lastZ = 1e9;
  const updateCells = (camera) => {
    const cx = camera.position.x, cz = camera.position.z;
    if (Math.abs(cx - lastX) < 1 && Math.abs(cz - lastZ) < 1) return;
    lastX = cx; lastZ = cz;
    for (const c of cellList) {
      const dx = c.x - cx, dz = c.z - cz;
      c.group.visible = dx * dx + dz * dz < R2;
    }
  };
  const prevBefore = ctx.scene.onBeforeRender;
  ctx.scene.onBeforeRender = function (renderer, scene, camera) {
    if (prevBefore) prevBefore.apply(this, arguments);
    if (camera && camera.isPerspectiveCamera) updateCells(camera);
  };
  if (ctx.camera) updateCells(ctx.camera);
  if (ctx.world) {
    ctx.world.origDressCells = cellList.length;
    ctx.world.origDressItems = placedItems;
    ctx.world.origDressFixed = placedFixed;
    ctx.world.origDressMissed = missedItems;
    ctx.world.origDressMeshes = meshes;
    ctx.world.origDressInstances = instances;
  }
}
