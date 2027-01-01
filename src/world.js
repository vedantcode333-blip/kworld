import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  START, ROADS, PLACES, ALL_PLACES, RIVER, AVOID_RECTS, AVOID_CIRCLES, TIME_PRESETS, EXTRA_SPOTS,
} from './data.js';
import { RoadGraph, distToPolyline, segDist, pointInRect } from './routing.js';
import { Colliders } from './spatial.js';
import {
  makeFacadeMaterials, makePavingTexture, makePlainPavingTexture, makeRoofTexture, makeGroundTexture,
  makeGrassTexture, makeGlowTexture, makeSignTexture, canvasTexture,
} from './textures.js';
import { OD } from './geodata.js';
import { buildOrigLandmarks, ORIG_ON } from './origlandmarks.js';
import { buildOrigDress } from './origdress.js';
import { loadOrigTerrain, origHeight, origMapAvailable, inOrigCell, buildOrigMap, syncOrigMap } from './origmap.js';
import { loadOrigSky, loadCityMap, loadHimal, makeSkyDome, makeHimalDome, setHimalTime, ORIG_TIME, GROUND_RECT } from './origsky.js';

export function rng(seed = 1234567) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const SwayambhuHill = { x: -1636, z: -1189, h: 48, R: 285, topR: 48 };
export const KirtipurHill = { x: -2900, z: 2825, h: 36, R: 370, topR: 125 };

function bump(x, z, c) {
  const d = Math.hypot(x - c.x, z - c.z);
  if (d >= c.R) return 0;
  if (d <= c.topR) return c.h;
  const t = (d - c.topR) / (c.R - c.topR);
  return c.h * Math.pow(1 - t * t, 1.55);
}
let origTerrainFn = null;
export function terrainHeight(x, z) {
  if (origTerrainFn) return origTerrainFn(x, z);
  return bump(x, z, SwayambhuHill) + bump(x, z, KirtipurHill);
}

const CLOUD_TIME = { value: 0 };

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x48627f) }, horizonColor: { value: new THREE.Color(0xffc47f) },
      sunColor: { value: new THREE.Color(0xffd18c) }, cloudLight: { value: new THREE.Color(0xffe6c0) },
      cloudDark: { value: new THREE.Color(0x9a8794) }, sunDir: { value: new THREE.Vector3(-0.76, 0.22, -0.44).normalize() },
      cloudAmount: { value: 0.85 }, starAmount: { value: 0 }, uTime: CLOUD_TIME,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 topColor, horizonColor, sunColor, cloudLight, cloudDark, sunDir;
      uniform float cloudAmount, starAmount, uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        float t = pow(1.0 - h, 2.5);
        vec3 col = mix(topColor, horizonColor, t);
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(sd, 22.0) * 0.50 + sunColor * pow(sd, 4.0) * 0.16;
        float cloud = 0.0;
        if (d.y > 0.01) {
          vec2 uv = d.xz / (d.y + 0.24) * 1.35 + vec2(uTime * 0.004, 0.0);
          float c1 = fbm(uv * 1.07 + vec2(2.3, 1.1));
          float c2 = fbm(uv * 2.35 + vec2(11.0, 4.0));
          float c3 = fbm(uv * 1.07 + vec2(2.42, 1.1));
          float m = smoothstep(0.49, 0.79, c1 * 0.74 + c2 * 0.33) * smoothstep(0.01, 0.15, d.y) * cloudAmount;
          float lit = smoothstep(0.34, 0.86, c2 + 0.22 * (1.0 - t));
          float rim = clamp((c1 - c3) * 9.0, 0.0, 1.0);
          vec3 cc = mix(cloudDark, cloudLight, clamp(lit + rim * 0.65 + pow(sd, 3.0) * 0.22, 0.0, 1.0));
          cloud = m;
          col = mix(col, cc, m * 0.9);
        }
        if (starAmount > 0.001 && d.y > 0.06) {
          vec2 sp = d.xz / (d.y + 0.5) * 95.0;
          vec2 cell = floor(sp);
          float rnd = hash(cell);
          float star = step(0.986, rnd) * smoothstep(0.06, 0.32, d.y);
          float tw = 0.72 + 0.28 * sin(uTime * 1.4 + rnd * 90.0);
          col += vec3(0.9, 0.93, 1.0) * star * tw * starAmount * (1.0 - clamp(cloud * 2.2, 0.0, 1.0));
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function buildRidge(radius, heights, rockColor, snowColor, seed, snowline = 0.55) {
  const group = new THREE.Group();
  const n = heights.length - 1;
  const rockPos = [], rockIdx = [], snowPos = [], snowIdx = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    const h = heights[i];
    // two rows for the mountain wall: bottom and the ridge-top. A middle row adds a ridge shoulder.
    rockPos.push(x, -80, z, x * 0.995, h * 0.5, z * 0.995, x * 0.99, h, z * 0.99);
    if (i < n) {
      const k = i * 3;
      rockIdx.push(k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4);
    }
    const sy = h * snowline;
    const sx = x * 0.984, sz = z * 0.984;
    snowPos.push(sx, sy, sz, sx * 0.998, h * 0.73, sz * 0.998, sx * 0.996, h * 1.012, sz * 0.996);
    if (i < n) {
      const k = i * 3;
      snowIdx.push(k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4);
    }
  }
  const mk = (pos, idx, color, order) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return m;
  };
  group.userData.rockMat = mk(rockPos, rockIdx, rockColor, -7);
  group.userData.snowMat = mk(snowPos, snowIdx, snowColor, -6);
  return group;
}

function ridgeHeights(n, base, amp, seed) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const north = Math.max(0, -Math.sin(a)) * 0.62 + Math.max(0, -Math.cos(a)) * 0.18 + 0.45;
    const wave =
      0.34 + 0.24 * Math.sin(a * 3 + seed * 0.7) + 0.20 * Math.sin(a * 7 + seed * 1.9) +
      0.12 * Math.abs(Math.sin(a * 13 + seed * 2.3)) +
      0.42 * Math.pow(Math.max(0, Math.sin(a * 11 + seed * 4.1)), 5) +
      0.20 * Math.pow(Math.max(0, Math.sin(a * 23 + seed * 1.3)), 7);
    out.push(base + amp * north * wave);
  }
  return out;
}

function mountainColors(raw) {
  // Mostly white snowcaps with blue shadow faces drawn into vertex colours.
  const n = raw.length / 3;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = raw[i * 3 + 1];
    const c = Math.max(0.72, Math.min(1, 0.82 + y * 0.00012));
    col[i * 3] = c; col[i * 3 + 1] = c; col[i * 3 + 2] = c;
  }
  return col;
}

function buildSnowRidge(radius, peaks, seed, snowline) {
  const n = peaks.length - 1;
  const pos = [], idx = [], col = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    const h = peaks[i];
    const sy = h * snowline + Math.sin(i * 4.7 + seed) * h * 0.025;
    // Lower snowline in gullies, higher on rock faces. Three rows make a jagged cap.
    pos.push(x * 0.985, sy, z * 0.985, x * 0.994, sy * 0.5 + h * 0.43, z * 0.994, x * 0.99, h * 1.004, z * 0.99);
    const shade0 = 0.70 + 0.22 * Math.sin(i * 2.9 + seed);
    const shade1 = 0.86 + 0.12 * Math.sin(i * 2.9 + seed + 1);
    col.push(shade0, shade0 * 0.97, shade0 * 1.0, shade1, shade1 * 0.98, shade1 * 1.0, 1.0, 0.98, 0.96);
    if (i < n) {
      const k = i * 3;
      idx.push(k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff0dc, vertexColors: true, fog: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = -6;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

function ribbon(points, width, lift, heightFn, vScale = 4) {
  const pos = [], uv = [], idx = [];
  let dist = 0, v = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len, hw = width / 2;
    const Lx = ax + nx * hw, Lz = az + nz * hw, Rx = ax - nx * hw, Rz = az - nz * hw;
    const L2x = bx + nx * hw, L2z = bz + nz * hw, R2x = bx - nx * hw, R2z = bz - nz * hw;
    const base = pos.length / 3;
    const y = (x, z) => heightFn(x, z) + lift;
    pos.push(Lx, y(Lx, Lz), Lz, Rx, y(Rx, Rz), Rz, L2x, y(L2x, L2z), L2z, R2x, y(R2x, R2z), R2z);
    v = dist / vScale;
    const v2 = (dist + len) / vScale;
    uv.push(0, v, 1, v, 0, v2, 1, v2);
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    dist += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function dashes(points, width, startOffset = 2.5, dashLen = 2.8, gapLen = 5.2, lift = 0.055, heightFn) {
  const pos = [], uv = [], idx = [];
  const addBox = (cx, cz, yaw, len) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = width / 2, hl = len / 2;
    // local X across, local Z along
    const corner = (lx, lz) => {
      const x = cx + lx * c + lz * s, z = cz - lx * s + lz * c;
      return [x, heightFn(x, z) + lift, z];
    };
    const p = [corner(-hw, -hl), corner(hw, -hl), corner(-hw, hl), corner(hw, hl)];
    const b = pos.length / 3;
    for (const q of p) pos.push(...q);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  };
  const period = dashLen + gapLen;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    if (len < period) continue;
    for (let d = startOffset; d + dashLen < len; d += period) {
      const t = (d + dashLen / 2) / len;
      addBox(ax + dx * t, az + dz * t, yaw, dashLen);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

class FlagBuilder {
  constructor() { this.pos = []; this.col = []; this.variants = 0; }
  string(a, b, count, { width = 0.68, height = 0.6, sag = 1.4, offset = 0, jitter = 0 } = {}) {
    const palette = [new THREE.Color(0x2f6fb5), new THREE.Color(0xf6f1e4), new THREE.Color(0xcf3b32), new THREE.Color(0x2f8d58), new THREE.Color(0xf3b83b)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const hl = Math.hypot(dx, dz) || 1;
    const px = -dz / hl, pz = dx / hl; // horizontal across the string
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const cx = a[0] + dx * t, cz = a[2] + dz * t;
      const cy = a[1] + dy * t - sag * 4 * t * (1 - t);
      const hl2 = (Math.hypot(dx, 0, dz) / count) * 0.44;
      const fw = width * (0.9 + 0.2 * Math.sin(i * 2.3 + offset));
      const fh = height * (0.9 + 0.2 * Math.cos(i * 1.7 + offset));
      // Triangle: top-left, top-right, bottom tip. Very slightly longer at the tip.
      const l = [cx - px * fw, cy, cz - pz * fw];
      const r = [cx + px * fw, cy, cz + pz * fw];
      const tipX = cx + px * (Math.sin(i * 1.3 + offset) * 0.16);
      const tipZ = cz + pz * (Math.sin(i * 1.3 + offset) * 0.16);
      const tip = [tipX, cy - fh, tipZ];
      this.pos.push(...l, ...r, ...tip);
      const c = palette[(i + offset) % 5];
      for (let k = 0; k < 3; k++) this.col.push(c.r, c.g, c.b);
    }
    this.variants++;
  }
  build() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }
}

function inAvoid(x, z, margin = 0) {
  for (const r of AVOID_RECTS) if (pointInRect(x, z, [r[0] - margin, r[1] - margin, r[2] + margin, r[3] + margin])) return true;
  for (const c of AVOID_CIRCLES) if (Math.hypot(x - c.x, z - c.z) < c.r + margin) return true;
  return false;
}

export async function buildWorld(scene, renderer) {
  const rand = rng(987654321);
  const world = {
    group: new THREE.Group(), heightAt: terrainHeight, clock: 0, timeId: 'gold',
  };
  world.group.name = 'world';
  scene.add(world.group);
  let origMapOn = false;
  if (ORIG_ON) {
    const tr = await loadOrigTerrain();
    if (tr) origTerrainFn = origHeight;
    origMapOn = await origMapAvailable();
  }
  const graph = new RoadGraph(ROADS);
  world.graph = graph;
  // Join the Swayambhu stairway foot to the nearest real street so routes reach it.
  graph.connectToStreet(-1381, -1132, 260);
  // Start on the real street at the open south-east corner of Basantapur Durbar Square,
  // facing the old palace across the plaza.
  {
    const st = graph.nearestOnNetwork(origMapOn ? 45 : 56.2, origMapOn ? 45 : 55.7);
    if (st) {
      START.x = st.x; START.z = st.z;
      START.yaw = Math.atan2(-40 - st.x, -(10 - st.z));
    }
  }
  const colliders = new Colliders(30);
  world.colliders = colliders;
  const staticRoot = new THREE.Group(); staticRoot.name = 'city'; world.group.add(staticRoot);
  const flags = new FlagBuilder();

  // ---------- Sky, sun, lights, mountains ----------
  const skyMat = skyMaterial();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(15000, 48, 24), skyMat);
  sky.renderOrder = -20; sky.frustumCulled = false;
  scene.add(sky);
  world.sky = sky; world.skyMat = skyMat;

  const glowTex = makeGlowTexture();
  const sunSpriteMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffd18c, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, fog: false, toneMapped: false });
  const sunSprite = new THREE.Sprite(sunSpriteMat);
  sunSprite.renderOrder = -5; scene.add(sunSprite);
  world.sunSprite = sunSprite; world.sunSpriteMat = sunSpriteMat;

  const hemi = new THREE.HemisphereLight(0xffd6a6, 0x6e5a46, 0.78);
  scene.add(hemi); world.hemi = hemi;
  const ambient = new THREE.AmbientLight(0xffffff, 0.13);
  scene.add(ambient); world.ambient = ambient;
  const sun = new THREE.DirectionalLight(0xffc27d, 2.65);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -75; sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 380;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);
  world.sun = sun;
  world.fill = new THREE.DirectionalLight(0x9db6e6, 0.25);
  scene.add(world.fill);

  // Distant ridges and snow-capped Himalaya.
  const ridgeDefs = [
    { r: 11800, base: 900, amp: 2500, rock: 0xbf8e9c, snowline: 0.52, seed: 3.1, snow: 1 },
    { r: 9800, base: 520, amp: 1500, rock: 0x665873, snowline: 0.60, seed: 7.4, snow: 1 },
    { r: 8000, base: 180, amp: 520, rock: 0x3e3c55, snowline: 0.7, seed: 11.2, snow: 0 },
  ];
  const ridges = [];
  for (const d of ridgeDefs) {
    const peaks = ridgeHeights(240, d.base, d.amp, d.seed);
    // Build a simple continuous ridge wall.
    const wall = new THREE.Group();
    const rockMat = new THREE.MeshBasicMaterial({ color: d.rock, fog: false, side: THREE.DoubleSide, toneMapped: false });
    const snowMat = new THREE.MeshBasicMaterial({ color: 0xfff0dc, vertexColors: true, fog: false, side: THREE.DoubleSide, toneMapped: false });
    const rp = [], ri = [];
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * Math.PI * 2, x = Math.cos(a) * d.r, z = Math.sin(a) * d.r, h = peaks[i];
      rp.push(x, -100, z, x * 0.997, h * 0.52, z * 0.997, x * 0.992, h, z * 0.992);
      if (i < 240) { const k = i * 3; ri.push(k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4); }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri);
    const rm = new THREE.Mesh(rg, rockMat); rm.renderOrder = -8; rm.frustumCulled = false; wall.add(rm);
    let snow = null;
    if (d.snow) {
      snow = buildSnowRidge(d.r * 0.994, peaks, d.seed, d.snowline);
      wall.add(snow.mesh);
    }
    ridges.push({ wall, rockMat, snow });
    world.group.add(wall);
  }
  world.ridges = ridges;

  // ---------- Original Himalaya panorama (replaces the drawn ridges when it loads) ----------
  let himalMat = null;
  try {
    const hl = await loadHimal();
    if (hl) {
      himalMat = makeHimalDome(hl.c, hl.s);
      const hm = new THREE.Mesh(new THREE.SphereGeometry(14600, 48, 24), himalMat);
      hm.renderOrder = -18; hm.frustumCulled = false; scene.add(hm);
      world.himal = hm; world.himalMat = himalMat;
      for (const r of ridges) r.wall.visible = false;
    }
  } catch (e) { /* keep the drawn ridges */ }

  // ---------- Ground, water, hills ----------
  const cityMap = await loadCityMap();
  const groundMat = new THREE.MeshStandardMaterial({ map: cityMap || makeGroundTexture(), color: cityMap ? 0xffffff : 0xa48b6d, roughness: 1, metalness: 0, vertexColors: origMapOn });
  const groundGeo = new THREE.CircleGeometry(13800, 64);
  if (cityMap) {
    // Map the real valley landcover picture on the ground (same rectangle as the original game).
    const gp = groundGeo.attributes.position, guv = groundGeo.attributes.uv;
    for (let i = 0; i < gp.count; i++) {
      const wx = gp.getX(i), wz = -gp.getY(i);
      guv.setXY(i, (wx - GROUND_RECT.x0) / GROUND_RECT.size, 1 - (wz - GROUND_RECT.z0) / GROUND_RECT.size);
    }
    guv.needsUpdate = true;
  }
  let ground;
  if (origMapOn) {
    // Real valley terrain: original heightmap (Swayambhu, Kirtipur and the rim hills)
    // with the painted valley landcover map, fading to the valley floor at the edges.
    const N = 321, half = 11520, step = (half * 2) / (N - 1);
    const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), col = new Float32Array(N * N * 3);
    const rx0 = GROUND_RECT.x0, rz0 = GROUND_RECT.z0, rx1 = rx0 + GROUND_RECT.size, rz1 = rz0 + GROUND_RECT.size;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, x = -half + i * step, z = -half + j * step;
      const dx = Math.max(rx0 - x, 0, x - rx1), dz = Math.max(rz0 - z, 0, z - rz1);
      const fade = Math.max(0, 1 - Math.hypot(dx, dz) / 1400);
      const real0 = terrainHeight(x, z);
      let h = real0 * fade;
      const cell = inOrigCell(x, z);
      if (cell) h -= 0.7; // let the detailed original tile ground sit on top
      if (!Number.isFinite(h)) h = 0;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = Math.min(1, Math.max(0, (x - rx0) / GROUND_RECT.size));
      uv[k * 2 + 1] = 1 - Math.min(1, Math.max(0, (z - rz0) / GROUND_RECT.size));
      // Outside the tile map the painted map is muted; tint real hills green-brown.
      let cr = 1, cg = 1, cb = 1;
      if (!cell) {
        const sl = Math.hypot(terrainHeight(x + 24, z) - terrainHeight(x - 24, z), terrainHeight(x, z + 24) - terrainHeight(x, z - 24)) / 48;
        const th = Math.min(1, Math.max(0, (real0 - 8) / 38));
        const ts = Math.min(1, Math.max(0, (sl - 0.06) / 0.28));
        const t = Math.min(1, Math.max(th, ts * 0.9)) * fade;
        cr = 1 + (0.62 - 1) * t; cg = 1 + (0.86 - 1) * t; cb = 1 + (0.48 - 1) * t;
      }
      col[k * 3] = cr; col[k * 3 + 1] = cg; col[k * 3 + 2] = cb;
    }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);
    let p = 0;
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setIndex(new THREE.BufferAttribute(idx, 1));
    tg.computeVertexNormals();
    ground = new THREE.Mesh(tg, groundMat);
    ground.name = 'orig-terrain';
    ground.receiveShadow = true;
    staticRoot.add(ground); world.groundMat = groundMat;
  } else {
    ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.09; ground.receiveShadow = true;
    staticRoot.add(ground); world.groundMat = groundMat;
  }

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x5c6651, roughness: 1, flatShading: true });
  world.hillMat = hillMat;
  function addHill(c, zScale = 1) {
    const radial = 40, rings = 14;
    const pos = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const rr = (r / rings) * c.R;
      for (let a = 0; a <= radial; a++) {
        const ang = (a / radial) * Math.PI * 2;
        const x = Math.cos(ang) * rr, z = Math.sin(ang) * rr * zScale;
        const wx = c.x + x, wz = c.z + z;
        pos.push(x, bump(wx, wz, c) + 0.02, z);
      }
    }
    for (let r = 0; r < rings; r++) for (let a = 0; a < radial; a++) {
      const k = r * (radial + 1) + a;
      idx.push(k, k + 1, k + radial + 1, k + 1, k + radial + 2, k + radial + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, hillMat); m.position.set(c.x, 0, c.z); m.receiveShadow = true; m.castShadow = false;
    staticRoot.add(m);
  }
  if (!origMapOn) { addHill(SwayambhuHill); addHill(KirtipurHill); }

  // Real rivers, ponds and green areas from the OpenStreetMap-derived city data.
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x9a927c, roughness: 1 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x547f8e, roughness: 0.22, metalness: 0.35, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
  world.waterMat = waterMat;
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x5f7a4c, roughness: 1, side: THREE.DoubleSide });
  world.greenMat = greenMat;
  if (OD.ready && !origMapOn) {
    const bankGeos = [], waterGeos = [], pondGeos = [], greenGeos = [];
    const polyGeo = (poly, y) => {
      const contour = [], pos = [];
      for (const [x, z] of poly) { contour.push(new THREE.Vector2(x, z)); pos.push(x, y, z); }
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
      const idx = [];
      for (const t of tris) idx.push(t[0], t[2], t[1]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    for (const poly of OD.water) {
      if (!poly || poly.length < 3) continue;
      let area = 0;
      for (let i = 0; i < poly.length; i++) { const [x, z] = poly[i], [x2, z2] = poly[(i + 1) % poly.length]; area += x * z2 - x2 * z; }
      if (Math.abs(area) < 12) continue;
      waterGeos.push(polyGeo(poly, 0.026));
    }
    for (const poly of OD.green) {
      if (!poly || poly.length < 3) continue;
      let area = 0;
      for (let i = 0; i < poly.length; i++) { const [x, z] = poly[i], [x2, z2] = poly[(i + 1) % poly.length]; area += x * z2 - x2 * z; }
      if (Math.abs(area) < 30) continue;
      greenGeos.push(polyGeo(poly, 0.035));
    }
    const addStatic = (geos, mat, name) => {
      if (!geos.length) return;
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat); m.receiveShadow = true; m.name = name; staticRoot.add(m);
    };
    addStatic(bankGeos, bankMat, 'water-banks');
    addStatic(waterGeos, waterMat, 'water');
    addStatic(pondGeos, waterMat, 'water-ponds');
    addStatic(greenGeos, greenMat, 'green');
  }

  // ---------- Materials for roads and buildings ----------
  const pavingTex = makePavingTexture(1, 1);
  const plainPavingTex = makePlainPavingTexture(1, 1);
  const grassTex = makeGrassTexture();
  const roofTex = makeRoofTexture();
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xbfb299, roughness: 0.96 });
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x48433f, roughness: 0.93, metalness: 0.02 });
  const brickMat = new THREE.MeshStandardMaterial({ map: pavingTex, color: 0xffffff, roughness: 0.95 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xc6aa82, roughness: 1 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.85, side: THREE.DoubleSide });
  world.roadMats = { curbMat, asphaltMat, brickMat, pathMat, lineMat };
  const roadY = terrainHeight;

  const curbGeos = [], asphaltGeos = [], brickGeos = [], pathGeos = [], lineGeos = [];
  if (!origMapOn) for (const road of ROADS) {
    const major = road.type === 'ring' || road.type === 'main';
    if (road.type !== 'path') curbGeos.push(ribbon(road.pts, road.width + (major ? 1.8 : 1.0), 0.016, roadY, 5));
    if (major) {
      asphaltGeos.push(ribbon(road.pts, road.width, 0.038, roadY, 7));
      if (road.c <= 2) {
        const d = dashes(road.pts, 0.16, 3, 2.7, 5.6, 0.052, roadY);
        if (d) lineGeos.push(d);
      }
    } else if (road.type === 'lane') {
      brickGeos.push(ribbon(road.pts, road.width, 0.04, roadY, 4.6));
    } else {
      pathGeos.push(ribbon(road.pts, Math.min(road.width, 3.4), 0.04, roadY, 3));
    }
  }
  // Collars at junctions hide seams between brick lanes and main roads.
  const addMerged = (geos, mat, name) => {
    if (!geos.length) return;
    const g = mergeGeometries(geos, false);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = name; staticRoot.add(m);
  };
  if (!origMapOn) {
    addMerged(curbGeos, curbMat, 'road-curbs');
    addMerged(asphaltGeos, asphaltMat, 'road-asphalt');
    addMerged(brickGeos, brickMat, 'road-brick');
    addMerged(pathGeos, pathMat, 'road-path');
    addMerged(lineGeos, lineMat, 'road-lines');
  }

  // ---------- Plazas, lawns and ponds base ----------
  function planePatch(w, d, x, z, mat, y = 0.045) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; staticRoot.add(m); return m;
  }
  if (!origMapOn) {
    const durbarPave = canvasTexture(makePavingTexture(1, 1).image, 19, 20);
    planePatch(140, 146, 1, -10, new THREE.MeshStandardMaterial({ map: durbarPave, color: 0xb3a798, roughness: 0.95 }), 0.044);
  }
  const patanPave = canvasTexture(makePavingTexture(1, 1).image, 20, 19);
  planePatch(152, 146, 1793, 3417, new THREE.MeshStandardMaterial({ map: patanPave, color: 0xc4b6a4, roughness: 0.95 }), 0.046);
  const boudhaPaveTex = canvasTexture(makePlainPavingTexture(1, 1).image, 16, 16);
  const boudhaPlaza = new THREE.Mesh(new THREE.CircleGeometry(76, 56), new THREE.MeshStandardMaterial({ map: boudhaPaveTex, color: 0xc9bca8, roughness: 0.94 }));
  boudhaPlaza.rotation.x = -Math.PI / 2; boudhaPlaza.position.set(5418, 0.045, -1913); boudhaPlaza.receiveShadow = true; staticRoot.add(boudhaPlaza);

  if (!origMapOn) {
    // Tundikhel green field
    const tundikhelMat = new THREE.MeshStandardMaterial({ map: canvasTexture(makeGrassTexture().image, 8, 15), color: 0xb7c18a, roughness: 1 });
    planePatch(280, 360, 922, 330, tundikhelMat, 0.03);
    // A warm track around it
    planePatch(312, 392, 922, 330, new THREE.MeshStandardMaterial({ color: 0xb07f66, roughness: 1 }), 0.022);

    // Generic small plaza at several junctions
    for (const [x, z, r] of [[503, -360, 19], [24, -215, 15], [-105, 12, 13], [292, -590, 18], [342, -276, 14], [980, -360, 20], [1318, 1077, 18], [2158, -930, 18], [3900, -1370, 22], [-2275, -1325, 24], [4572, -790, 16], [1580, 3722, 19]]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshStandardMaterial({ map: plainPavingTex, color: 0xd8cbb6, roughness: 1 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.035, z); m.receiveShadow = true; staticRoot.add(m);
    }
  }

  // ---------- Landmark context and builder ----------
  const shared = {
    cream: new THREE.MeshStandardMaterial({ color: 0xf0e9da, roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf7f3e8, roughness: 0.86 }),
    plaster: new THREE.MeshStandardMaterial({ color: 0xe2d8c4, roughness: 0.94 }),
    brick: new THREE.MeshStandardMaterial({ color: 0x99513b, roughness: 0.95 }),
    redBrick: new THREE.MeshStandardMaterial({ color: 0x8d3e32, roughness: 0.93 }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x3a2215, roughness: 0.82 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x704123, roughness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0ac42, roughness: 0.3, metalness: 0.75 }),
    brightGold: new THREE.MeshStandardMaterial({ color: 0xffcc58, roughness: 0.22, metalness: 0.65, emissive: 0x3a2400, emissiveIntensity: 0.25 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x6f5a3e, roughness: 0.5, metalness: 0.55 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xa89c8c, roughness: 0.95 }),
    darkStone: new THREE.MeshStandardMaterial({ color: 0x776f65, roughness: 0.95 }),
    terracotta: new THREE.MeshStandardMaterial({ map: roofTex, color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide }),
    darkRoof: new THREE.MeshStandardMaterial({ color: 0x4f4038, roughness: 0.88, side: THREE.DoubleSide }),
    redRoof: new THREE.MeshStandardMaterial({ color: 0x8c3a2d, roughness: 0.8, side: THREE.DoubleSide }),
    goldRoof: new THREE.MeshStandardMaterial({ color: 0xd5a142, roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide }),
    green: new THREE.MeshStandardMaterial({ color: 0x5e8a4a, roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x487c3c, roughness: 0.95 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb63b2f, roughness: 0.8 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.72 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb58a3e, roughness: 0.4, metalness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x3f6a84, roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.86 }),
    flowerRed: new THREE.MeshStandardMaterial({ color: 0xd34545, roughness: 0.9 }),
    flowerYellow: new THREE.MeshStandardMaterial({ color: 0xf0bf3b, roughness: 0.9 }),
    flowerPurple: new THREE.MeshStandardMaterial({ color: 0xa768c0, roughness: 0.9 }),
  };
  const landmarkRoot = new THREE.Group(); landmarkRoot.name = 'landmarks'; staticRoot.add(landmarkRoot);
  const signMats = [];
  const lampSpots = [];
  const hotspots = [];
  const pigeonHomes = [];
  const benchSpots = [];
  const treeSpots = [];
  const animalSpots = [];

  function addMesh(mesh, parent = landmarkRoot) {
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function box(w, h, d, mat, x, y, z, ry = 0, parent = landmarkRoot, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    if (shadow) { m.castShadow = true; m.receiveShadow = true; }
    parent.add(m); return m;
  }
  function cyl(rt, rb, h, mat, x, y, z, seg = 14, parent = landmarkRoot, ry = 0, open = false) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat);
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function cone(r, h, mat, x, y, z, seg = 4, ry = Math.PI / 4, parent = landmarkRoot) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
    m.position.set(x, y + h / 2, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function sphere(r, mat, x, y, z, ws = 14, hs = 10, parent = landmarkRoot, phiStart = 0, phiLen = Math.PI * 2, thetaStart = 0, thetaLen = Math.PI) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs, phiStart, phiLen, thetaStart, thetaLen), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function torus(r, tube, mat, x, y, z, rx = Math.PI / 2, ry = 0, parent = landmarkRoot, seg = 24) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, seg), mat);
    m.position.set(x, y, z); m.rotation.x = rx; m.rotation.y = ry; m.castShadow = true; parent.add(m); return m;
  }
  function addFlags(a, b, count, opts) { flags.string(a, b, count, opts); }
  function addSign(text, x, y, z, ry = 0, { w = 5, h = 1.2, bg, fg, border, vertical = false, bright = 1, parent = landmarkRoot } = {}) {
    const map = makeSignTexture(text, bg || '#2c1a12', fg || '#f4e3c1', border || '#d6a34a', vertical);
    const mat = new THREE.MeshBasicMaterial({ map, transparent: false, side: THREE.DoubleSide, toneMapped: false });
    mat.userData.bright = bright;
    signMats.push(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m;
  }
  function addTree(x, z, scale = 1, opts = {}) { treeSpots.push({ x, z, s: scale, y: terrainHeight(x, z), ...opts }); }
  function addLampAt(x, z) { lampSpots.push({ x, z, y: terrainHeight(x, z) }); }
  function addPigeons(x, z, n = 20, r = 14) { pigeonHomes.push({ x, z, n, r, y: terrainHeight(x, z) }); }
  function addHotspot(type, x, z, r, label, opts = {}) { hotspots.push({ type, x, z, r, label, y: opts.y ?? terrainHeight(x, z), ...opts }); }
  function addBench(x, z, ry = 0) { benchSpots.push({ x, z, ry }); }
  function addAnimal(kind, x, z, ry = 0) { animalSpots.push({ kind, x, z, ry, y: terrainHeight(x, z) }); }

  function addStall(x, z, ry = 0, seed = 0) {
    const y0 = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = ry; landmarkRoot.add(g);
    const clothColors = [0xcf4336, 0xe8a22d, 0x397a62, 0x2f6e9f, 0xb8447c];
    const clothMats = clothColors.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide }));
    const cloth = clothMats[seed % clothMats.length], cloth2 = clothMats[(seed + 2) % clothMats.length];
    box(3.4, 0.12, 1.5, shared.wood, 0, 0.85, 0, 0, g);
    for (const sx of [-1.55, 1.55]) for (const sz of [-0.65, 0.65]) box(0.08, 2.3, 0.08, shared.darkWood, sx, 1.15, sz, 0, g);
    // striped awning: slabs tilted forward
    for (let i = 0; i < 6; i++) {
      const m = box(0.62, 0.05, 2.1, i % 2 ? cloth : cloth2, -1.65 + i * 0.62 + 0.31, 2.48, -0.1, 0, g);
      m.rotation.x = -0.16;
    }
    box(0.06, 0.05, 2.1, shared.darkWood, 0, 2.34, 0.78, 0, g); // front rail
    // goods
    const goods = [0xd94e36, 0xe9b23b, 0x7dab4a, 0xc04b8b, 0xf0d8a3, 0x6a9fce];
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: goods[(i * 3 + seed) % goods.length], roughness: 0.85 });
      const q = i % 3 === 0 ? sphere(0.17, mat, (rand() - 0.5) * 2.8, 1.08, (rand() - 0.5) * 0.75, 8, 6, g) : box(0.35, 0.22 + rand() * 0.15, 0.3, mat, (rand() - 0.5) * 2.8, 1.04, (rand() - 0.5) * 0.75, rand(), g);
      q.castShadow = false;
    }
    box(0.42, 3, 0.42, shared.wood, 2.05, 0.9, 0.2, 0.1, g); // sack / pole
    colliders.addBox(x, z, 1.9, 1.2, ry, { tag: 'stall' });
  }

  function addFlagPole(x, z, h = 8, flagTex = null) {
    const y0 = terrainHeight(x, z);
    cyl(0.07, 0.11, h, shared.darkWood, x, y0 + h / 2, z, 8);
    if (flagTex) {
      const mat = new THREE.MeshBasicMaterial({ map: flagTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.15, toneMapped: false });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.34, h * 0.42), mat);
      f.position.set(x + h * 0.18, y0 + h - h * 0.2, z); f.rotation.y = 0.25; landmarkRoot.add(f);
    }
  }

  const ctx = {
    world, scene, staticRoot, landmarkRoot, shared, colliders, rand, addMesh, box, cyl, cone, sphere, torus,
    addFlags, addSign, addTree, addLampAt, addPigeons, addHotspot, addBench, addAnimal, addStall,
    addFlagPole, signMats, lampSpots, hotspots, pigeonHomes, benchSpots, treeSpots, animalSpots,
    glowTex, terrainHeight, av: { inAvoid }, renderer,
  };
  world.ctx = ctx;

  await buildOrigLandmarks(ctx, OD);
  await buildOrigDress(ctx);
  if (origMapOn) {
    let ok = false;
    try { ok = await buildOrigMap(ctx); } catch (e) { console.warn('[origmap] build failed', e); }
    if (!ok) console.warn('[origmap] original map could not be built');
  }

  // ---------- Generated streetscape buildings (instanced) ----------
  const facadeMats = makeFacadeMaterials();
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, color: 0xffffff, roughness: 0.9 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x8d8c86, roughness: 0.72, metalness: 0.25 });
  const flatCapMat = new THREE.MeshStandardMaterial({ color: 0x9c958b, roughness: 0.95 });
  world.roofMat = roofMat;
  const buildingSpecs = Array.from({ length: 5 }, () => []);
  const roofSpecs = [], tankSpecs = [], capSpecs = [];

  let stripBudget = 9000;
  function canPlaceBuilding(x, z, hw, hd, yaw, margin = 0.5) {
    if (terrainHeight(x, z) > 0.6) return false;
    if (Math.abs(x) > 7200 || z < -3600 || z > 5600) return false;
    // Sample a few points on the footprint against avoid zones.
    for (const [ox, oz] of [[0, 0], [hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd], [hw, 0], [-hw, 0], [0, hd], [0, -hd]]) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const wx = x + ox * c + oz * s, wz = z - ox * s + oz * c;
      if (inAvoid(wx, wz, 1.2)) return false;
      if (distToPolyline(wx, wz, RIVER) < 11.5) return false;
    }
    return !colliders.overlapsBox(x, z, hw, hd, yaw, margin);
  }

  function district(x, z) {
    const dOld = Math.hypot(x - 120, z + 170);
    const dPatan = Math.hypot(x - 1700, z - 3350);
    const dBoudha = Math.hypot(x - 5418, z + 1913);
    const dThamel = Math.hypot(x - 560, z + 1245);
    const dModern = Math.hypot(x - 1320, z - 720);
    const old = dOld < 980 || dPatan < 560 || dThamel < 420;
    const boudha = dBoudha < 360;
    const modern = dModern < 520 || Math.hypot(x - 2200, z - 900) < 500;
    return { old, boudha, modern };
  }

  function makeSpec(x, z, w, h, d, yaw, variant, pitched, roofH, filler = false) {
    return { x, z, w, h, d, yaw, variant, pitched, roofH, filler };
  }

  function placeStripBuildings(road) {
    if (road.type === 'path') return;
    const old = road.type === 'lane';
    for (let seg = 0; seg < road.pts.length - 1; seg++) {
      const [ax, az] = road.pts[seg], [bx, bz] = road.pts[seg + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 7) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      const yaw = Math.atan2(-uz, ux);
      for (const side of [-1, 1]) {
        let cursor = rand() * 3.5;
        let guard = 0;
        while (cursor < len && guard++ < 40) {
          const dist = district(ax + ux * (cursor + 3), az + uz * (cursor + 3));
          const useOld = dist.old || (old && !dist.modern);
          const w = useOld ? 5.4 + rand() * 4.2 : 7.5 + rand() * 6.2;
          const depth = useOld ? 6.5 + rand() * 3.8 : 8 + rand() * 4.8;
          const gap = useOld ? 0.15 + rand() * 1.4 : 1.2 + rand() * 4.2;
          if (cursor + w > len + 2) break;
          const t = (cursor + w / 2) / len;
          const off = road.width / 2 + (useOld ? 1.7 : 2.5) + depth / 2 + rand() * 1.1;
          const x = ax + dx * t + nx * off * side, z = az + dz * t + nz * off * side;
          let h, variant, pitched, roofH = 0;
          if (useOld) {
            h = 7.2 + rand() * 5.6;
            const r = rand();
            variant = r < 0.5 ? 0 : r < 0.72 ? 4 : r < 0.9 ? 1 : 2;
            pitched = rand() < 0.78 || dist.old;
            roofH = 2.1 + rand() * 1.3 + (h > 10 ? 0.5 : 0);
          } else if (dist.modern) {
            h = 9 + rand() * 17;
            const r = rand();
            variant = r < 0.44 ? 2 : r < 0.72 ? 3 : r < 0.9 ? 1 : 4;
            pitched = false;
          } else if (dist.boudha) {
            h = 7 + rand() * 7;
            variant = rand() < 0.5 ? 2 : rand() < 0.65 ? 4 : 1;
            pitched = rand() < 0.35; roofH = 2 + rand();
          } else {
            h = 6.5 + rand() * 10.5;
            const r = rand();
            variant = r < 0.38 ? 2 : r < 0.62 ? 3 : r < 0.8 ? 1 : r < 0.93 ? 4 : 0;
            pitched = rand() < 0.2; roofH = 2 + rand();
          }
          if (road.type === 'ring') h = Math.min(h, 10.5);
          if (stripBudget > 0 && canPlaceBuilding(x, z, w / 2, depth / 2, yaw)) {
            stripBudget--;
            const spec = makeSpec(x, z, w, h, depth, yaw, variant, pitched, roofH);
            buildingSpecs[variant].push(spec);
            colliders.addBox(x, z, w / 2, depth / 2, yaw, { tag: 'building', h });
            if (pitched) roofSpecs.push({ x, z, y: 0.06 + h, w, d: depth, yaw, roofH, h });
            if (!pitched && rand() < 0.45) {
              capSpecs.push({ x, z, y: 0.06 + h + 0.15, w: w + 0.5, d: depth + 0.5, yaw, h: 0.3 });
              if (rand() < 0.6) {
                const tx = x + (rand() - 0.5) * w * 0.45, tz = z + (rand() - 0.5) * depth * 0.45;
                tankSpecs.push({ x: tx, z: tz, y: 0.06 + h + 0.3, w: 1.2 + rand() * 1.1, h: 1.1 + rand() * 1.1, d: 1.2 + rand() * 1.1, yaw });
              }
            }
          }
          cursor += w + gap;
        }
      }
    }
  }
  // Real streets are many; place houses along a sampled subset around the old city core
  // so the scene stays light.
  for (let ri = 0; ri < ROADS.length && stripBudget > 0 && !origMapOn; ri++) {
    if (ri % 2 !== 0) continue;
    const road = ROADS[ri];
    if (road.type === 'path' || road.type === 2) continue;
    const mid = road.pts[road.pts.length >> 1];
    if (mid[0] < -2400 || mid[0] > 6400 || mid[1] < -2500 || mid[1] > 4300) continue;
    placeStripBuildings(road);
  }

  // Filler blocks: dense low skyline between main roads so the city reads from above.
  const fillerLimit = 760;
  const clusters = [
    { x: 250, z: -300, r: 1000, p: 0.7 }, { x: 700, z: -1250, r: 650, p: 0.55 },
    { x: 1600, z: 3200, r: 900, p: 0.7 }, { x: 800, z: 300, r: 850, p: 0.65 },
    { x: 2500, z: 600, r: 1000, p: 0.55 }, { x: 5200, z: -1950, r: 600, p: 0.55 },
    { x: 4100, z: -800, r: 650, p: 0.4 }, { x: 2000, z: -1300, r: 800, p: 0.4 },
    { x: -700, z: 700, r: 700, p: 0.45 }, { x: 3200, z: 2100, r: 850, p: 0.4 },
  ];
  let fillerCount = 0;
  for (let gx = -1300; gx <= 6300 && fillerCount < fillerLimit && !origMapOn; gx += 46) {
    for (let gz = -2850; gz <= 4750 && fillerCount < fillerLimit; gz += 46) {
      const x = gx + (rand() - 0.5) * 28, z = gz + (rand() - 0.5) * 28;
      let prob = 0.1;
      for (const c of clusters) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < c.r) prob = Math.max(prob, c.p * (1 - d / c.r) + 0.08);
      }
      if (rand() > prob) continue;
      const info = graph.nearestRoadInfo(x, z);
      if (info.dist < 27 || info.dist > 520) continue;
      const dist = district(x, z);
      const w = 8 + rand() * 7.5, d = 8 + rand() * 7.5;
      const yaw = Math.round(rand() * 4) * Math.PI / 2 + (rand() - 0.5) * 0.22;
      let h = dist.old ? 6.5 + rand() * 5 : dist.modern ? 9 + rand() * 14 : 7 + rand() * 10;
      if (dist.old && rand() < 0.62) h = 6 + rand() * 4;
      const r = rand();
      const variant = dist.old ? (r < 0.48 ? 0 : r < 0.72 ? 4 : r < 0.9 ? 1 : 2) : (r < 0.38 ? 2 : r < 0.64 ? 3 : r < 0.82 ? 1 : 4);
      const pitched = dist.old ? rand() < 0.68 : rand() < 0.14;
      if (!canPlaceBuilding(x, z, w / 2, d / 2, yaw, 1.5)) continue;
      buildingSpecs[variant].push(makeSpec(x, z, w, h, d, yaw, variant, pitched, pitched ? 2.2 + rand() * 1.1 : 0, true));
      colliders.addBox(x, z, w / 2, d / 2, yaw, { tag: 'building', h });
      if (pitched) roofSpecs.push({ x, z, y: 0.06 + h, w, d, yaw, roofH: 2.1 + rand() * 1.2, h });
      fillerCount++;
    }
  }
  world.fillerCount = fillerCount;

  function buildInstances() {
    const dummy = new THREE.Object3D();
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    let total = 0;
    for (let v = 0; v < 5; v++) {
      const specs = buildingSpecs[v];
      if (!specs.length) continue;
      const inst = new THREE.InstancedMesh(unitBox, facadeMats[v], specs.length);
      const color = new THREE.Color();
      specs.forEach((s, i) => {
        dummy.position.set(s.x, 0.06 + s.h / 2, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(s.w, s.h, s.d); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const b = 0.82 + rand() * 0.26;
        color.setRGB(b, b * (0.96 + rand() * 0.06), b * (0.92 + rand() * 0.08));
        inst.setColorAt(i, color);
      });
      inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      staticRoot.add(inst); total += specs.length;
    }
    // pitched roofs
    if (roofSpecs.length) {
      const roofGeo = new THREE.ConeGeometry(1, 1, 4, 1);
      const inst = new THREE.InstancedMesh(roofGeo, roofMat, roofSpecs.length);
      const color = new THREE.Color();
      roofSpecs.forEach((s, i) => {
        dummy.position.set(s.x, s.y + s.roofH / 2, s.z); dummy.rotation.set(0, s.yaw + Math.PI / 4, 0); dummy.scale.set(s.w * 0.73, s.roofH, s.d * 0.73); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const b = 0.8 + rand() * 0.3; color.setRGB(b, b * 0.95, b * 0.92); inst.setColorAt(i, color);
      });
      inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
      staticRoot.add(inst);
    }
    if (capSpecs.length) {
      const inst = new THREE.InstancedMesh(unitBox, flatCapMat, capSpecs.length);
      capSpecs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(s.w, s.h, s.d); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.castShadow = false; inst.receiveShadow = true; inst.frustumCulled = false; staticRoot.add(inst);
    }
    if (tankSpecs.length) {
      const inst = new THREE.InstancedMesh(unitBox, tankMat, tankSpecs.length);
      tankSpecs.forEach((s, i) => {
        dummy.position.set(s.x, s.y + s.h / 2, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(s.w, s.h, s.d); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.castShadow = true; inst.frustumCulled = false; staticRoot.add(inst);
    }
    return total;
  }
  world.buildingCount = buildInstances();


  // ---------- Trees outside the landmark set ----------
  // Roadside trees: spaced along main and ring roads on alternating sides.
  if (!origMapOn) {
  for (let ri = 0; ri < ROADS.length; ri++) {
    const road = ROADS[ri];
    if (road.type !== 'ring' && road.type !== 'main') continue;
    if (ri % 3 !== 0) continue;
    for (let seg = 0; seg < road.pts.length - 1; seg++) {
      const [ax, az] = road.pts[seg], [bx, bz] = road.pts[seg + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 28) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      for (let d = 18 + rand() * 20; d < len; d += 46 + rand() * 30) {
        const side = rand() < 0.5 ? -1 : 1;
        const off = road.width / 2 + 5.2 + rand() * 3.2;
        const x = ax + ux * d + nx * off * side, z = az + uz * d + nz * off * side;
        if (inAvoid(x, z, 1.5) || terrainHeight(x, z) > 8) continue;
        if (colliders.overlapsCircle(x, z, 1.3, 0.5)) continue;
        addTree(x, z, 0.8 + rand() * 0.55);
      }
    }
  }
  // A few park clusters.
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2, r = 24 + rand() * 48;
    addTree(5418 + Math.cos(a) * r, -1913 + Math.sin(a) * r, 1 + rand() * 0.4);
  }
  for (let i = 0; i < 14; i++) {
    const x = -3320 + rand() * 420, z = -1420 + rand() * 520;
    addTree(x, z, 0.9 + rand() * 0.6);
  }
  for (let i = 0; i < 22; i++) {
    const x = -1700 + rand() * 260, z = -1370 + rand() * 400;
    if (Math.hypot(x + 1636, z + 1189) < 60) continue;
    addTree(x, z, 0.8 + rand() * 0.5);
  }
  // scatter on hill slopes if free
  for (let i = 0; i < 40; i++) {
    const hill = i < 24 ? SwayambhuHill : KirtipurHill;
    const a = rand() * Math.PI * 2, r = hill.topR + 18 + rand() * (hill.R - hill.topR - 30);
    const x = hill.x + Math.cos(a) * r, z = hill.z + Math.sin(a) * r;
    if (colliders.overlapsCircle(x, z, 2)) continue;
    addTree(x, z, 0.75 + rand() * 0.6);
  }

  }

  // Instanced trees
  {
    const specs = treeSpots;
    const trunkGeo = new THREE.CylinderGeometry(0.17, 0.28, 1, 6);
    const crownGeo = new THREE.IcosahedronGeometry(1, 1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x5d8b43, roughness: 0.95, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, specs.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, specs.length);
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    specs.forEach((t, i) => {
      const h = 3.6 * t.s + rand() * 1.6;
      dummy.position.set(t.x, t.y + h / 2, t.z); dummy.rotation.set(0, rand() * 3, 0); dummy.scale.set(t.s, h, t.s); dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, t.y + h + 1.3 * t.s, t.z); dummy.rotation.set(rand(), rand() * 3, rand() * 0.3);
      const cw = (2.1 + rand() * 1.2) * t.s; dummy.scale.set(cw, cw * (0.85 + rand() * 0.3), cw); dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.25 + rand() * 0.08, 0.3 + rand() * 0.22, 0.28 + rand() * 0.12); crowns.setColorAt(i, color);
    });
    trunks.castShadow = true; crowns.castShadow = true; crowns.receiveShadow = true; trunks.frustumCulled = false; crowns.frustumCulled = false;
    staticRoot.add(trunks, crowns);
  }

  // ---------- Street lamps ----------
  if (!origMapOn) for (let ri = 0; ri < ROADS.length; ri++) {
    const road = ROADS[ri];
    if (road.type !== 'main' && road.type !== 'ring') continue;
    if (road.c > 3 || ri % 3 !== 0) continue;
    for (let seg = 0; seg < road.pts.length - 1; seg++) {
      const [ax, az] = road.pts[seg], [bx, bz] = road.pts[seg + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 40) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      let side = 1;
      for (let d = 24; d < len; d += 96) {
        const off = road.width / 2 + 2.0;
        const x = ax + ux * d + nx * off * side, z = az + uz * d + nz * off * side;
        side = -side;
        if (inAvoid(x, z, 0.8) || terrainHeight(x, z) > 6) continue;
        if (colliders.overlapsCircle(x, z, 0.55, 0.2)) continue;
        addLampAt(x, z);
      }
    }
  }
  const lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xffe3ad, emissive: 0xffb55a, emissiveIntensity: 0.8, roughness: 0.4 });
  world.lampBulbMat = lampBulbMat;
  {
    const counts = lampSpots.length;
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 1, 6);
    const armGeo = new THREE.BoxGeometry(1.1, 0.07, 0.07);
    const bulbGeo = new THREE.SphereGeometry(0.26, 10, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x302d2b, roughness: 0.8, metalness: 0.4 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, counts);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, counts);
    const bulbs = new THREE.InstancedMesh(bulbGeo, lampBulbMat, counts);
    const dummy = new THREE.Object3D();
    lampSpots.forEach((l, i) => {
      dummy.position.set(l.x, l.y + 3.1, l.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 6.2, 1); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - 0.45, l.y + 6.18, l.z); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - 0.95, l.y + 6.05, l.z); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix);
    });
    poles.castShadow = true; poles.frustumCulled = false; arms.frustumCulled = false; bulbs.frustumCulled = false;
    staticRoot.add(poles, arms, bulbs);
  }
  world.lampSpots = lampSpots;

  // ---------- Flags mesh ----------
  const flagMesh = flags.build();
  if (flagMesh) { world.group.add(flagMesh); world.flagMat = flagMesh.material; world.flagMesh = flagMesh; }
  world.flagCount = flags.variants;

  // ---------- Trees, benches, animals from landmark builders ----------
  if (benchSpots.length) {
    const benchGeo = new THREE.BoxGeometry(2.4, 0.14, 0.6), legGeo = new THREE.BoxGeometry(0.16, 0.55, 0.5);
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x254c3d, roughness: 0.7 });
    const bInst = new THREE.InstancedMesh(benchGeo, benchMat, benchSpots.length);
    const lInst = new THREE.InstancedMesh(legGeo, benchMat, benchSpots.length * 2);
    const dummy = new THREE.Object3D();
    benchSpots.forEach((b, i) => {
      dummy.position.set(b.x, b.y + 0.55, b.z); dummy.rotation.set(0, b.ry, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bInst.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 2; k++) {
        dummy.position.set(b.x + Math.cos(b.ry) * (k ? 0.9 : -0.9), b.y + 0.28, b.z - Math.sin(b.ry) * (k ? 0.9 : -0.9)); dummy.updateMatrix(); lInst.setMatrixAt(i * 2 + k, dummy.matrix);
      }
    });
    bInst.castShadow = true; lInst.castShadow = true; bInst.frustumCulled = false; lInst.frustumCulled = false; staticRoot.add(bInst, lInst);
  }
  if (animalSpots.length) {
    for (const a of animalSpots) buildAnimal(a, landmarkRoot, shared);
  }

  // ---------- Merge static landmark meshes by material ----------
  // Landmarks are authored as hundreds of small, easy-to-read pieces. Once they are
  // placed they never move, so batching them by material cuts draw calls and shadow
  // passes dramatically on every device.
  mergeStaticMeshes(landmarkRoot);

  // ---------- Hotspot marker beams (added to scene later by game) ----------
  world.hotspots = hotspots;

  // ---------- Original sky panoramas, environment light ----------
  const origSky = {};
  for (const id of ['day', 'gold', 'dusk']) {
    try { const o = await loadOrigSky(renderer, id); if (o) origSky[id] = o; } catch (e) { /* keep the drawn sky */ }
  }
  world.origSky = origSky;
  const photoMats = {};
  const skyPhoto = new THREE.Mesh(new THREE.SphereGeometry(14950, 48, 24), skyMat);
  skyPhoto.renderOrder = -19; skyPhoto.frustumCulled = false; skyPhoto.visible = false;
  scene.add(skyPhoto); world.skyPhoto = skyPhoto;

  // Time of day
  const townLights = [];
  const p1 = new THREE.PointLight(0xffb45c, 0, 42, 1.7); p1.position.set(0, 7, 0); scene.add(p1);
  const p2 = new THREE.PointLight(0xffb45c, 0, 36, 1.7); p2.position.set(0, 6, 0); scene.add(p2);
  townLights.push(p1, p2);

  const tmpColor = new THREE.Color();
  world.setTime = function (id) {
    const p = TIME_PRESETS[id] || TIME_PRESETS.gold;
    world.timeId = id;
    world.preset = p;
    const u = skyMat.uniforms;
    u.topColor.value.setHex(p.skyTop); u.horizonColor.value.setHex(p.skyHorizon);
    u.sunColor.value.setHex(p.sunGlow); u.cloudLight.value.setHex(p.cloud); u.cloudDark.value.setHex(p.cloudShade);
    const os = origSky[id];
    const ot = ORIG_TIME[id];
    let dir;
    if (os) {
      // Sun direction from the original azimuth and elevation.
      const n = (ot.az - 90) * Math.PI / 180, e = ot.el * Math.PI / 180;
      dir = new THREE.Vector3(Math.cos(n) * Math.cos(e), Math.sin(e), Math.sin(n) * Math.cos(e));
      if (os.bg) {
        let pm = photoMats[id];
        if (!pm) pm = photoMats[id] = makeSkyDome(os.bg, os.rotY, ot.skyK || 2.0);
        skyPhoto.material = pm; skyPhoto.visible = true;
        sky.visible = false; sunSprite.visible = false;
      } else { skyPhoto.visible = false; sky.visible = true; sunSprite.visible = true; }
      scene.background = null;
      scene.environment = os.env || null;
      scene.environmentRotation.set(0, -os.rotY, 0);
      scene.environmentIntensity = ot.envI;
    } else {
      dir = new THREE.Vector3(...p.sunPos).normalize();
      scene.background = null; scene.environment = null; scene.environmentIntensity = 0;
      skyPhoto.visible = false; sky.visible = true; sunSprite.visible = true;
    }
    if (himalMat) setHimalTime(himalMat, id, dir);
    world.sunDir = dir; u.sunDir.value.copy(dir);
    u.cloudAmount.value = id === 'dusk' ? 0.62 : 0.86;
    u.starAmount.value = p.stars;
    sunSpriteMat.color.setHex(p.sunGlow);
    sunSprite.scale.setScalar(p.sunSize);
    sun.color.setHex(p.sunColor);
    sun.intensity = os ? (id === 'dusk' ? 0.55 : id === 'day' ? 2.6 : 2.5) : p.sunIntensity;
    hemi.color.setHex(p.hemiSky); hemi.groundColor.setHex(p.hemiGround); hemi.intensity = os ? p.hemiIntensity * 0.35 : p.hemiIntensity;
    ambient.intensity = os ? p.ambient * 0.3 : p.ambient;
    world.fill.color.setHex(id === 'dusk' ? 0x5c6ea8 : 0x9db6e6);
    world.fill.intensity = (id === 'dusk' ? 0.22 : 0.3) * (os ? 0.4 : 1);
    scene.fog = new THREE.Fog(p.fogColor, p.fogNear, p.fogFar);
    renderer.toneMappingExposure = p.exposure;
    groundMat.color.setHex(os ? (p.groundTint || p.ground) : p.ground);
    asphaltMat.color.setHex(p.asphalt);
    brickMat.color.setHex(p.brickPave).lerp(tmpColor.setHex(0xe9e2d8), 0.62);
    pathMat.color.setHex(p.brickPave).lerp(tmpColor.setHex(0xe9e2d8), 0.45);
    hillMat.color.setHex(p.hillColor);
    waterMat.color.setHex(id === 'dusk' ? 0x35445f : id === 'day' ? 0x4f7f95 : 0x557b8a);
    curbMat.color.setHex(id === 'dusk' ? 0x7f7884 : id === 'day' ? 0xc7beac : 0xbfb299);
    lampBulbMat.emissiveIntensity = 0.25 + p.lamp * 4.2;
    lampBulbMat.color.setHex(p.lamp > 0.4 ? 0xffdf9e : 0xfff3d5);
    if (world.flagMat) world.flagMat.color.setScalar(0.58 + 0.42 * (1 - p.stars * 0.6));
    signMats.forEach(m => { const b = world.festive === false ? 0.38 : 0.62 + 0.38 * p.shopGlow; m.color.setRGB(b, b, b); });
    // ridges
    ridges[0].rockMat.color.setHex(p.mountainFar);
    ridges[1].rockMat.color.setHex(p.mountainMid);
    ridges[2].rockMat.color.setHex(p.mountainNear);
    ridges[0].snow.mesh.material.color.setHex(p.snow);
    ridges[1].snow.mesh.material.color.setHex(p.snow).lerp(tmpColor.setHex(p.mountainMid), 0.28);
    // update facade brightness slightly at night via emissive handled by lights; shopfronts remain readable through ambient
    facadeMats.forEach(m => { m.emissive.setHex(id === 'dusk' ? 0x2a2220 : 0x000000); m.emissiveIntensity = id === 'dusk' ? 0.32 : 0; });
    world.lampLevel = p.lamp;
    world.sunSprite.position.copy(dir).multiplyScalar(11000);
    if (origMapOn) syncOrigMap(world, scene);
  };

  world.update = function (dt, time, playerPos) {
    CLOUD_TIME.value = time;
    const dir = world.sunDir;
    sky.position.copy(playerPos);
    skyPhoto.position.copy(playerPos);
    if (world.himal) world.himal.position.copy(playerPos);
    world.sunSprite.position.copy(playerPos).addScaledVector(dir, 11000);
    sun.position.set(playerPos.x + dir.x * 180, Math.max(25, playerPos.y + dir.y * 180), playerPos.z + dir.z * 180);
    sun.target.position.set(playerPos.x, playerPos.y, playerPos.z);
    sun.target.updateMatrixWorld();
    // Put two point lights on the nearest street lamps.
    if (lampSpots.length) {
      let a = null, b = null, da = Infinity, db = Infinity;
      for (const l of lampSpots) {
        const d = (l.x - playerPos.x) ** 2 + (l.z - playerPos.z) ** 2;
        if (d < da) { db = da; b = a; da = d; a = l; } else if (d < db) { db = d; b = l; }
      }
      const level = world.lampLevel || 0.6;
      p1.position.set(a.x - 0.9, a.y + 5.9, a.z); p1.intensity = level * 160;
      if (b) { p2.position.set(b.x - 0.9, b.y + 5.9, b.z); p2.intensity = level * 160; }
    }
    if (world.updateOrigMap) world.updateOrigMap(playerPos);
  };
  world.townLights = townLights;
  world.ridges = ridges;
  world.festive = true;
  world.setFestive = function (on) {
    world.festive = !!on;
    const p = TIME_PRESETS[world.timeId] || TIME_PRESETS.gold;
    const b = world.festive ? 0.62 + 0.38 * p.shopGlow : 0.38;
    signMats.forEach(m => m.color.setRGB(b, b, b));
  };
  world.setTime('gold');
  return world;
}

function mergeStaticMeshes(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const meshes = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    const g = o.geometry, m = o.material;
    if (!g || !m || Array.isArray(m) || m.transparent || m.isShaderMaterial) return;
    if (!g.attributes || !g.attributes.position) return;
    if (o.userData && o.userData.dynamic) return;
    meshes.push(o);
  });
  for (const o of meshes) {
    const g = o.geometry, m = o.material;
    const attrs = Object.keys(g.attributes).sort().map(k => `${k}:${g.attributes[k].itemSize}:${g.attributes[k].normalized ? 1 : 0}`).join(',');
    const key = `${m.uuid}|${attrs}|${g.index ? 'i' : 'n'}`;
    let grp = groups.get(key);
    if (!grp) { grp = []; groups.set(key, grp); }
    grp.push(o);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const clones = [];
    let cast = false, recv = false;
    const mat = list[0].material;
    for (const o of list) {
      const cg = o.geometry.clone();
      cg.applyMatrix4(o.matrixWorld);
      clones.push(cg);
      cast = cast || o.castShadow; recv = recv || o.receiveShadow;
    }
    let merged = null;
    try { merged = mergeGeometries(clones, false); } catch (e) { merged = null; }
    for (const cg of clones) cg.dispose();
    if (!merged) continue;
    const mm = new THREE.Mesh(merged, mat);
    mm.castShadow = cast; mm.receiveShadow = recv; mm.frustumCulled = true;
    mm.name = 'merged-landmark';
    root.add(mm);
    for (const o of list) {
      if (o.parent) o.parent.remove(o);
      o.geometry.dispose();
    }
  }
}

function buildAnimal(a, parent, shared) {
  const { kind, x, z, ry, y } = a;
  const g = new THREE.Group(); g.position.set(x, y + 0.05, z); g.rotation.y = ry; parent.add(g);
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b312b, roughness: 0.95 });
  const tan = new THREE.MeshStandardMaterial({ color: 0x9a7550, roughness: 0.95 });
  const white = new THREE.MeshStandardMaterial({ color: 0xeee7d8, roughness: 0.95 });
  const mk = (w, h, d, mat, px, py, pz, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(px, py, pz); m.rotation.x = rx; m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
  if (kind === 'cow') {
    mk(0.9, 0.95, 1.9, white, 0, 1.05, 0);
    mk(0.52, 0.52, 0.62, tan, 0, 1.58, -1.12);
    mk(0.2, 0.42, 0.2, tan, 0, 1.86, -1.28, 0.5);
    mk(0.62, 0.18, 0.9, dark, 0, 1.55, 0.25);
    mk(0.12, 0.5, 0.12, white, -0.28, 0.7, -0.68); mk(0.12, 0.5, 0.12, white, 0.28, 0.7, -0.68);
    mk(0.12, 0.5, 0.12, white, -0.28, 0.7, 0.68); mk(0.12, 0.5, 0.12, white, 0.28, 0.7, 0.68);
    mk(0.08, 0.08, 0.7, tan, 0, 1.15, 1.2);
  } else {
    // street dog, curled or standing
    mk(0.34, 0.38, 0.86, tan, 0, 0.48, 0);
    mk(0.34, 0.34, 0.4, tan, 0, 0.68, -0.56);
    mk(0.2, 0.16, 0.24, tan, 0, 0.58, -0.84);
    mk(0.07, 0.16, 0.07, dark, -0.12, 0.8, -0.52); mk(0.07, 0.16, 0.07, dark, 0.12, 0.8, -0.52);
    mk(0.09, 0.34, 0.09, tan, -0.13, 0.18, -0.3); mk(0.09, 0.34, 0.09, tan, 0.13, 0.18, -0.3);
    mk(0.09, 0.34, 0.09, tan, -0.13, 0.18, 0.3); mk(0.09, 0.34, 0.09, tan, 0.13, 0.18, 0.3);
    mk(0.08, 0.08, 0.48, tan, 0, 0.64, 0.56, -0.55);
  }
}
