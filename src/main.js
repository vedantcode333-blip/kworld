import '@fontsource/marcellus/400.css';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/500.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import '@fontsource/tiro-devanagari-sanskrit/400.css';
import './style.css';
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { loadGeo } from './geodata.js';
import { applyGeoData } from './data.js';

const $ = id => document.getElementById(id);
const loadFill = $('loadFill'), loadStep = $('loadStep'), loading = $('loading');
function setLoad(step, pct) {
  if (loadStep) loadStep.textContent = step;
  if (loadFill) loadFill.style.width = `${pct}%`;
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => {
  let done = false;
  const fin = () => { if (done) return; done = true; r(); };
  requestAnimationFrame(() => setTimeout(fin, 0));
  setTimeout(fin, 220);
});

async function boot() {
  if (!window.WebGLRenderingContext) throw new Error('This browser does not support WebGL.');
  const canvas = $('scene');
  // "?view=small" draws the game into a fixed 480x360 buffer and lets CSS stretch
  // it to the window. It is a light test view for checking frame cost on slow GPUs.
  const smallView = new URLSearchParams(location.search).get('view') === 'small';
  const viewSize = () => smallView ? [480, 360] : [window.innerWidth, window.innerHeight];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && window.matchMedia('(hover: none)').matches);
  const [initW, initH] = viewSize();
  renderer.setPixelRatio(smallView ? 1 : Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.setSize(initW, initH, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x1b1410, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, initW / initH, 0.12, 28000);

  setLoad('Unrolling the map of the valley', 16);
  await nextFrame();
  await wait(30);

  setLoad('Unrolling the map of the valley', 22);
  try {
    await loadGeo();
    applyGeoData();
  } catch (e) { console.warn('real map data unavailable, using built-in data', e); }
  await nextFrame();

  setLoad('Raising temples, stupas and the old town', 34);
  await nextFrame();
  await wait(30);
  const world = await buildWorld(scene, renderer);

  setLoad('Waking the riders and the pigeons', 68);
  await nextFrame();
  await wait(20);
  const game = new Game({ scene, camera, renderer, world });
  try { await game.crowd.ready; } catch (e) { console.warn('people not ready', e); }
  const ui = new UI(game);
  game.attachUI(ui);

  setLoad('Ready to ride', 94);
  await nextFrame();
  await wait(40);

  // camera and canvas respond to the window size
  const basePR = () => Math.min(window.devicePixelRatio || 1, game.ui.isTouch ? 1.5 : 2);
  let qualityLevel = 0;
  const prFor = (level) => smallView ? 1 : [basePR(), Math.min(basePR(), 1.0), 0.8, 0.62, 0.5][Math.max(0, Math.min(4, level))];
  const applyQuality = (level) => {
    if (level >= 3 && renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = false;
      if (world.sun) world.sun.castShadow = false;
      scene.traverse(o => {
        if (!o.material) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; });
      });
    }
    renderer.setPixelRatio(prFor(level));
    const [w, h] = viewSize();
    renderer.setSize(w, h, false);
  };
  const onResize = () => {
    const [w, h] = viewSize();
    renderer.setPixelRatio(prFor(qualityLevel));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  camera.aspect = initW / initH;
  camera.updateProjectionMatrix();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

  // A "?manual=1" URL steps the simulation on demand. It is used by automated
  // tests and keeps working in a background tab where rAF is throttled.
  const manual = new URLSearchParams(location.search).has('manual');
  window.__yatra = {
    game, ui, world, scene, camera, renderer, THREE, getQuality: () => qualityLevel,
    step: (frames = 1, dt = 1 / 60) => {
      for (let i = 0; i < frames; i++) game.update(dt);
      renderer.render(scene, camera);
    },
  };

  // first frame, then reveal the title
  game.update(0.016);
  renderer.render(scene, camera);
  ui.syncSettings();
  ui.hideLoading();
  ui.showTitle();
  if (manual) return;

  let last = performance.now();
  let perfT = 0, perfFrames = 0, perfWarm = 0;
  const tick = (now) => {
    const real = Math.max(0.001, (now - last) / 1000);
    const dt = Math.min(0.05, real);
    last = now;
    try {
      game.update(dt);
      renderer.render(scene, camera);
      // Only sample when the page is genuinely on screen. Background tabs throttle
      // requestAnimationFrame to a few frames a second, which says nothing about
      // how fast the game can draw.
      if (document.visibilityState === 'visible' && real < 0.45) {
        if (perfWarm < 1.5) perfWarm += real;
        else {
          perfT += real * 1000; perfFrames++;
          if (perfT >= 1500) {
            const fps = perfFrames * 1000 / perfT;
            perfT = 0; perfFrames = 0;
            // Step down resolution and, at the lowest tiers, shadows, on slow devices.
            if (fps < 24 && qualityLevel < 4) { qualityLevel++; applyQuality(qualityLevel); }
          }
        }
      }
    } catch (err) {
      console.error('frame error', err);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

boot().catch((err) => {
  console.error(err);
  window.__bootError = err && err.stack ? err.stack : String(err);
  if (loading) {
    loading.classList.remove('done', 'hidden');
    loadStep.textContent = `Could not start: ${err && err.message ? err.message : err}`;
    loadStep.style.color = '#ffb9a6';
    loadFill.style.width = '100%';
    loadFill.style.background = '#b5442c';
  }
});
