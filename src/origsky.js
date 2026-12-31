// Original sky panoramas, Himalaya panorama, environment maps and the valley ground map
// of the real game. The shaders follow the formulas of the original sky code.
import * as THREE from 'three';
import { ORIG_ON } from './origlandmarks.js';

const BASE = 'orig/tex/';
const DEG = Math.PI / 180;

// Sun position (azimuth, elevation) and light balance for each time of day, as in the original.
export const ORIG_TIME = {
  day: {
    az: 128, el: 46, envI: 0.9, skyK: 1,
    sunC: [1.25, 1.15, 0.9], amb: [0.8, 0.93, 1.35], haze: [0.56, 0.68, 0.84], hazeS: [0.95, 0.88, 0.74],
    night: 0, hazeD: 1 / 8200, eve: 0,
  },
  gold: {
    az: 252, el: 15, envI: 0.85, skyK: 2.1,
    sunC: [4.3, 2.6, 1.1], amb: [0.9, 1.12, 1.45], haze: [0.9, 0.78, 0.66], hazeS: [1.9, 1.15, 0.6],
    night: 0.25, hazeD: 1 / 6500, eve: 1,
  },
  dusk: {
    az: 262, el: 11, envI: 0.5, skyK: 1.5,
    sunC: [0.4, 0.2, 0.14], amb: [0.5, 0.48, 0.68], haze: [0.19, 0.2, 0.32], hazeS: [0.75, 0.36, 0.22],
    night: 1, hazeD: 1 / 6000, eve: 1,
  },
};
// Sun azimuth inside the original panorama files (from the original sky.json).
const PANO = { gold: { az: 218.45 }, dusk: { az: 212.48 } };
// Layout of the original Himalaya panorama (tex/himal.json).
const HIMAL = { az0: 280, span: 205, low: -0.6, high: [8.0083984375, 4.605078125], rows: [344, 208] };
// World size of the original ground map (city.webp).
export const GROUND_RECT = { x0: -3584, z0: -5120, size: 11264 };

function loadTex(url, opts = {}) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const t = new THREE.Texture(img);
      t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.flipY = opts.flipY !== false;
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true; res(t);
    };
    img.onerror = () => rej(new Error('cannot load ' + url));
    img.src = url;
  });
}

async function loadEnv(renderer, id) {
  const r = await fetch(BASE + `env_${id}.bin`);
  if (!r.ok) throw new Error('env missing ' + id);
  const u16 = new Uint16Array(await r.arrayBuffer());
  const tex = new THREE.DataTexture(u16, 256, 128, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  pmrem.dispose(); tex.dispose();
  return rt.texture;
}

let cityMapP = null;
// The real landcover map of the valley (fields, rivers, green, roads) used as the ground texture.
export function loadCityMap() {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!cityMapP) {
    cityMapP = loadTex(BASE + 'city.webp').then(t => {
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    }).catch(e => { console.warn('[orig] ground map failed', e && e.message); return null; });
  }
  return cityMapP;
}

// Photo sky dome for the original sky panorama (gold and dusk).
export function makeSkyDome(tex, rot, k) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
    uniforms: { uSky: { value: tex }, uRot: { value: rot }, uK: { value: k } },
    vertexShader: `
      varying vec3 vD;
      void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D uSky; uniform float uRot, uK;
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float a = atan(d.z, d.x), el = asin(clamp(d.y, -1.0, 1.0));
        float e2 = max(el, 0.0);
        vec2 uv = vec2((a + uRot) / 6.2831853 + 0.5, (0.5 - e2 / 3.14159265) / 0.54);
        vec3 k = texture2D(uSky, vec2(fract(uv.x), 1.0 - clamp(uv.y, 0.002, 0.996))).rgb;
        k = k * k * 4.0 * uK;
        gl_FragColor = vec4(k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Himalaya panorama dome: real snow peaks and green hills painted on the northern horizon.
export function makeHimalDome(hc, hs) {
  const H = HIMAL.rows[0] + HIMAL.rows[1], HA = HIMAL.rows[0];
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, transparent: true, toneMapped: true,
    uniforms: {
      uC: { value: hc }, uS: { value: hs },
      uSunD: { value: new THREE.Vector3(0, 0.3, 1).normalize() }, uSunC: { value: new THREE.Color(1, 1, 1) },
      uHaze: { value: new THREE.Color(1, 1, 1) }, uHazeS: { value: new THREE.Color(1, 1, 1) },
      uAmb: { value: new THREE.Color(0.5, 0.5, 0.5) }, uNight: { value: 0 }, uHazeD: { value: 1 / 7000 }, uEve: { value: 1 },
    },
    vertexShader: `
      varying vec3 vD;
      void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D uC, uS;
      uniform vec3 uSunD, uSunC, uHaze, uHazeS, uAmb;
      uniform float uNight, uHazeD, uEve;
      varying vec3 vD;
      void main() {
        const float H = ${H.toFixed(1)}, HA = ${HA.toFixed(1)}, PX = 8192.0 / ${HIMAL.span.toFixed(1)};
        float az = mod(atan(vD.x, -vD.z) * 57.29578 - ${HIMAL.az0.toFixed(1)} + 720.0, 360.0), el = atan(vD.y, length(vD.xz)) * 57.29578;
        bool nor = az < ${HIMAL.span.toFixed(1)};
        if (!nor && el > ${HIMAL.high[1].toFixed(4)} - 0.05) discard;
        vec2 px = nor ? vec2(az * PX, (${HIMAL.high[0].toFixed(4)} - el) * PX) : vec2((az - ${HIMAL.span.toFixed(1)}) * PX, HA + (${HIMAL.high[1].toFixed(4)} - el) * PX);
        vec2 uv = vec2(clamp(px.x, 1.0, 8191.0) / 8192.0, clamp(px.y, nor ? 0.5 : HA + 1.0, nor ? HA - 1.0 : H - 0.5) / H);
        vec4 c = texture2D(uC, uv);
        if (c.a < 0.02) discard;
        float sh = texture2D(uS, vec2(uv.x, (uv.y + uEve) / 3.0)).r;
        float far = texture2D(uS, vec2(uv.x, (uv.y + 2.0) / 3.0)).r * 32000.0;
        sh *= sh;
        vec3 o = c.rgb * 0.31830989 * (uSunC * sh * (1.12 + 3.2 * uNight) + uAmb * 0.86);
        vec3 d = normalize(vD);
        float s = pow(max(dot(d, uSunD), 0.0), 6.0);
        vec3 f = 1.0 - exp(-far * uHazeD * 0.74 * vec3(0.86, 1.0, 1.20));
        vec3 col = mix(o, mix(uHaze, uHazeS, s * 0.6) * mix(vec3(0.82, 0.92, 1.0), vec3(1.0), f.g), f);
        gl_FragColor = vec4(col, smoothstep(0.2, 0.8, c.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function setHimalTime(mat, id, sunDir) {
  const t = ORIG_TIME[id] || ORIG_TIME.gold, u = mat.uniforms;
  u.uSunD.value.copy(sunDir);
  u.uSunC.value.setRGB(t.sunC[0], t.sunC[1], t.sunC[2]);
  u.uSunC.value.multiplyScalar(0.72);
  u.uAmb.value.setRGB(t.amb[0] * 0.55, t.amb[1] * 0.55, t.amb[2] * 0.55);
  u.uHaze.value.setRGB(t.haze[0], t.haze[1], t.haze[2]).multiplyScalar(1.0);
  u.uHazeS.value.setRGB(t.hazeS[0], t.hazeS[1], t.hazeS[2]).multiplyScalar(0.9);
  u.uNight.value = t.night; u.uHazeD.value = t.hazeD; u.uEve.value = t.eve;
}

let himalP = null;
export function loadHimal() {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!himalP) {
    himalP = Promise.all([
      loadTex(BASE + 'himal_c.webp', { flipY: false }),
      loadTex(BASE + 'himal_s.webp', { srgb: false, flipY: false }),
    ]).then(([c, s]) => ({ c, s })).catch(e => { console.warn('[orig] Himalaya panorama failed', e && e.message); return null; });
  }
  return himalP;
}

const cache = {};
export function loadOrigSky(renderer, id) {
  if (!ORIG_ON) return Promise.resolve(null);
  if (!cache[id]) {
    cache[id] = (async () => {
      const out = { bg: null, env: null, rotY: 0 };
      const envP = loadEnv(renderer, id).catch(e => { console.warn('[orig] env map failed', id, e && e.message); return null; });
      if (PANO[id]) {
        try {
          out.bg = await loadTex(BASE + `sky_${id}.webp`);
          const n = (ORIG_TIME[id].az - 90) * DEG;
          // Rotation that puts the pano's own sun at the world sun azimuth (as in the original shader).
          out.rotY = (PANO[id].az / 360 - 0.5) * Math.PI * 2 - n;
        } catch (e) { console.warn('[orig] sky panorama failed', id, e && e.message); }
      }
      out.env = await envP;
      return (out.bg || out.env) ? out : null;
    })();
  }
  return cache[id];
}
