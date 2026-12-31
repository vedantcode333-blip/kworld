import * as THREE from 'three';

let seed = 1;
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

export function canvasTexture(c, rx = 1, ry = 1, opts = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function grime(g, w, h, n = 400, dark = 0.08) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, s = 1 + rnd() * 5;
    g.fillStyle = rnd() > 0.5 ? `rgba(0,0,0,${dark * rnd()})` : `rgba(255,245,225,${dark * 0.65 * rnd()})`;
    g.fillRect(x, y, s, s * (0.4 + rnd()));
  }
}

function bricks(g, w, h, base = '#92503b', mortar = '#d8bfa1') {
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const bh = 14, bw = 34;
  for (let y = 0, row = 0; y < h; y += bh, row++) {
    for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
      const c = 0.86 + rnd() * 0.25;
      g.fillStyle = shade(base, c);
      g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  }
}

function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
}

function carvedWindow(g, x, y, w, h, style = 'wood') {
  // frame
  g.fillStyle = style === 'green' ? '#3d563e' : '#3a2418';
  g.fillRect(x - 6, y - 6, w + 12, h + 12);
  g.fillStyle = style === 'metal' ? '#8a8d91' : '#22140e';
  g.fillRect(x, y, w, h);
  // glass
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, style === 'metal' ? '#40657d' : '#151b27');
  grad.addColorStop(0.55, style === 'metal' ? '#7ba3b9' : '#2c3a4a');
  grad.addColorStop(1, style === 'metal' ? '#2d4659' : '#10141b');
  g.fillStyle = grad; g.fillRect(x + 4, y + 4, w - 8, h - 8);
  if (style === 'wood') {
    // Newari lattice
    g.fillStyle = '#54301d';
    for (let i = 1; i < 4; i++) { g.fillRect(x + (w * i) / 4 - 2, y + 3, 4, h - 6); g.fillRect(x + 3, y + (h * i) / 4 - 2, w - 6, 4); }
    g.fillStyle = '#d6a14b';
    g.fillRect(x + w / 2 - 3, y + h / 2 - 3, 6, 6);
    g.fillRect(x, y + h * 0.48, w, 5);
  } else if (style === 'green') {
    // open shutters either side
    g.fillStyle = '#436a47';
    g.fillRect(x - 12, y + 2, 11, h - 4);
    g.fillRect(x + w + 1, y + 2, 11, h - 4);
    g.fillStyle = '#2e4d33';
    for (let i = 1; i < 5; i++) { g.fillRect(x - 11, y + (h * i) / 5, 9, 2); g.fillRect(x + w + 2, y + (h * i) / 5, 9, 2); }
    g.fillStyle = '#c7b797'; g.fillRect(x + w / 2 - 2, y + 4, 4, h - 8);
  } else if (style === 'metal') {
    g.fillStyle = '#737980';
    g.fillRect(x + w / 2 - 3, y + 4, 6, h - 8);
    g.fillRect(x + 4, y + h * 0.36, w - 8, 5);
    g.fillStyle = 'rgba(225,240,250,0.25)';
    g.beginPath(); g.moveTo(x + 6, y + h - 8); g.lineTo(x + w * 0.55, y + 6); g.lineTo(x + w * 0.78, y + 6); g.lineTo(x + w * 0.3, y + h - 8); g.fill();
  }
  // sill
  g.fillStyle = style === 'wood' ? '#b07b42' : '#d5c5aa';
  g.fillRect(x - 9, y + h + 5, w + 18, 6);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 9, y + h + 11, w + 18, 3);
}

function makeFacadeRaw(kind) {
  const [c, g] = canvas(256, 256);
  let style = 'wood';
  if (kind === 0) {
    bricks(g, 256, 256, '#97543d', '#d5b899');
    grime(g, 256, 256, 350, 0.09);
    style = 'wood';
  } else if (kind === 1) {
    g.fillStyle = '#c99a5e'; g.fillRect(0, 0, 256, 256);
    grime(g, 256, 256, 700, 0.08);
    g.fillStyle = '#e2c18d'; g.fillRect(0, 0, 256, 12); g.fillRect(0, 122, 256, 9); g.fillRect(0, 248, 256, 8);
    style = 'green';
  } else if (kind === 2) {
    g.fillStyle = '#dcd3c2'; g.fillRect(0, 0, 256, 256);
    grime(g, 256, 256, 500, 0.06);
    g.fillStyle = '#c3b9a7'; g.fillRect(0, 122, 256, 10); g.fillRect(0, 246, 256, 10);
    style = 'metal';
  } else if (kind === 3) {
    g.fillStyle = '#96918a'; g.fillRect(0, 0, 256, 256);
    grime(g, 256, 256, 800, 0.12);
    g.fillStyle = '#7d7872'; g.fillRect(0, 120, 256, 10); g.fillRect(0, 244, 256, 12);
    g.fillStyle = '#aaa49b'; g.fillRect(122, 0, 10, 256);
    style = 'metal';
  } else {
    g.fillStyle = '#e8dfd0'; g.fillRect(0, 0, 256, 256);
    bricks(g, 256, 22, '#a8644c', '#d7bf9f');
    grime(g, 256, 256, 300, 0.06);
    style = 'wood';
  }
  // two storeys, two bays
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const w = kind === 0 || kind === 4 ? 64 : 76, h = row === 0 ? 56 : 60;
      const x = 34 + col * 108 + (kind === 0 || kind === 4 ? 10 : 0);
      const y = 30 + row * 120;
      carvedWindow(g, x, y, w, h, style);
      if (kind === 0 || kind === 4) {
        // little carved balcony rail under upper windows
        g.fillStyle = '#4b2b1a'; g.fillRect(x - 22, y + h + 14, w + 44, 5);
        for (let k = 0; k < 9; k++) g.fillRect(x - 20 + k * ((w + 36) / 8), y + h + 18, 3, 12);
      }
    }
  }
  if (kind === 2 || kind === 3) {
    // air conditioner boxes
    g.fillStyle = '#b8bcc0'; g.fillRect(206, 102, 26, 17);
    g.fillStyle = '#82868a'; g.fillRect(208, 104, 22, 13);
    g.fillStyle = '#5d6064'; g.fillRect(12, 224, 24, 16);
  }
  if (kind === 1) {
    // painted band under the roof
    g.fillStyle = '#8b3d32'; g.fillRect(0, 4, 256, 6);
  }
  return c;
}

export function makeFacadeMaterials() {
  const textures = [0, 1, 2, 3, 4].map(k => canvasTexture(makeFacadeRaw(k), 1, 1, { clamp: true }));
  return textures.map((map, i) => new THREE.MeshStandardMaterial({
    map, roughness: i === 2 ? 0.82 : 0.93, metalness: 0.02,
  }));
}

export function makePavingTexture(rx = 1, ry = 1) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#8d6a58'; g.fillRect(0, 0, 256, 256);
  const s = 32;
  for (let y = 0; y < 256; y += s) {
    for (let x = 0; x < 256; x += s) {
      const f = 0.84 + rnd() * 0.3;
      g.fillStyle = shade('#b98265', f);
      g.fillRect(x + 1.5, y + 1.5, s - 3, s - 3);
      g.fillStyle = 'rgba(255,220,180,0.10)'; g.fillRect(x + 3, y + 3, s - 6, 2);
    }
  }
  grime(g, 256, 256, 500, 0.12);
  return canvasTexture(c, rx, ry);
}

export function makePlainPavingTexture(rx = 1, ry = 1) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#8d8174'; g.fillRect(0, 0, 256, 256);
  const s = 64;
  for (let y = 0; y < 256; y += s) for (let x = 0; x < 256; x += s) {
    g.fillStyle = shade('#b1a28e', 0.9 + rnd() * 0.2);
    g.fillRect(x + 2, y + 2, s - 4, s - 4);
  }
  grime(g, 256, 256, 400, 0.1);
  return canvasTexture(c, rx, ry);
}

export function makeRoofTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#7e3926'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    g.fillStyle = shade('#b45432', 0.85 + rnd() * 0.25);
    g.fillRect(0, y + 1, 128, 14);
    g.fillStyle = 'rgba(40,15,8,0.35)'; g.fillRect(0, y + 14, 128, 3);
    for (let x = (y / 16) % 2 ? 8 : 0; x < 128; x += 16) {
      g.fillStyle = 'rgba(45,18,10,0.28)'; g.fillRect(x, y + 1, 2, 13);
    }
  }
  return canvasTexture(c, 3, 2);
}

export function makeWoodTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#3d2416'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#7e5631'; g.lineWidth = 4;
  for (let i = 0; i <= 128; i += 21) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  g.strokeStyle = '#a9763c'; g.lineWidth = 1.5;
  for (let i = 10; i < 128; i += 21) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  return canvasTexture(c, 2, 2);
}

export function makeEyesTexture() {
  const [c, g] = canvas(512, 512);
  g.clearRect(0, 0, 512, 512);
  // brows
  g.lineCap = 'round';
  const brow = (x1, x2, xm, y) => {
    g.strokeStyle = '#8d2e20'; g.lineWidth = 22;
    g.beginPath(); g.moveTo(x1, y + 6); g.quadraticCurveTo(xm, y - 54, x2, y + 6); g.stroke();
    g.strokeStyle = '#d59c2f'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x1 + 8, y + 4); g.quadraticCurveTo(xm, y - 42, x2 - 8, y + 4); g.stroke();
  };
  brow(42, 226, 130, 135);
  brow(286, 470, 382, 135);
  // almond eye white
  const eye = (cx, cy, w, h) => {
    g.fillStyle = '#f6f3ea'; g.strokeStyle = '#1c1817'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(cx - w, cy); g.quadraticCurveTo(cx, cy - h * 1.25, cx + w, cy); g.quadraticCurveTo(cx, cy + h * 0.95, cx - w, cy); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#1e3349'; g.beginPath(); g.arc(cx, cy - 4, h * 0.57, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0b0d11'; g.beginPath(); g.arc(cx, cy - 4, h * 0.28, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(cx - h * 0.13, cy - h * 0.2, h * 0.085, 0, Math.PI * 2); g.fill();
  };
  eye(134, 252, 86, 70);
  eye(378, 252, 86, 70);
  // the curled nose of wisdom
  g.strokeStyle = '#b23824'; g.lineWidth = 20;
  g.beginPath(); g.moveTo(256, 280); g.quadraticCurveTo(278, 350, 250, 402); g.quadraticCurveTo(230, 432, 262, 456); g.stroke();
  g.strokeStyle = '#e0ae42'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(254, 292); g.quadraticCurveTo(272, 350, 246, 400); g.quadraticCurveTo(226, 434, 258, 452); g.stroke();
  return canvasTexture(c, 1, 1, { clamp: true });
}

export function makeClockTexture() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#f4eedf'; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2c2622'; g.lineWidth = 12; g.stroke();
  g.fillStyle = '#2c2622';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 88 : 98;
    g.save(); g.translate(128, 128); g.rotate(a);
    g.fillRect(-4, -r1, 8, 22);
    g.restore();
  }
  g.lineCap = 'round';
  const hand = (angle, len, width, color) => {
    g.strokeStyle = color; g.lineWidth = width;
    g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(angle) * len, 128 + Math.sin(angle) * len); g.stroke();
  };
  hand(-Math.PI / 2 + Math.PI * 0.08, 56, 12, '#2c2622');
  hand(-Math.PI / 2 + Math.PI * 1.25, 82, 8, '#2c2622');
  hand(-Math.PI / 2 + Math.PI * 2.14, 92, 3, '#9c2c22');
  g.fillStyle = '#a7772c'; g.beginPath(); g.arc(128, 128, 10, 0, Math.PI * 2); g.fill();
  return canvasTexture(c, 1, 1, { clamp: true });
}

export function makeGlowTexture() {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return canvasTexture(c, 1, 1, { clamp: true });
}

export function makeFlagTexture() {
  const [c, g] = canvas(256, 320);
  g.clearRect(0, 0, 256, 320);
  const draw = (scale, fill) => {
    g.save(); g.translate(128, 160); g.scale(scale, scale); g.translate(-128, -160);
    g.beginPath();
    g.moveTo(22, 18); g.lineTo(232, 122); g.lineTo(108, 148); g.lineTo(226, 274); g.lineTo(22, 298); g.closePath();
    g.fillStyle = fill; g.fill();
    g.restore();
  };
  draw(0.95, '#1857a4');
  draw(0.84, '#dc1f3c');
  // moon
  g.fillStyle = '#fff'; g.beginPath(); g.arc(98, 92, 25, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#dc1f3c'; g.beginPath(); g.arc(105, 86, 22, 0, Math.PI * 2); g.fill();
  // sun
  g.fillStyle = '#fff'; g.beginPath(); g.arc(98, 228, 25, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath(); g.moveTo(98 + Math.cos(a) * 29, 228 + Math.sin(a) * 29); g.lineTo(98 + Math.cos(a) * 37, 228 + Math.sin(a) * 37); g.stroke();
  }
  return canvasTexture(c, 1, 1, { clamp: true });
}

export function makeGroundTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#b9ad98'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * 256, y = rnd() * 256, s = 1 + rnd() * 4;
    const v = rnd();
    g.fillStyle = v > 0.55 ? `rgba(70,60,40,${0.04 + rnd() * 0.09})` : v > 0.2 ? `rgba(235,224,195,${0.04 + rnd() * 0.09})` : `rgba(85,100,55,${0.04 + rnd() * 0.08})`;
    g.beginPath(); g.ellipse(x, y, s, s * (0.4 + rnd()), rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  return canvasTexture(c, 70, 70);
}

const signCache = new Map();
export function makeSignTexture(text, bg = '#2b1a12', fg = '#f5e6c8', border = '#d6a34a', vertical = false) {
  const key = [text, bg, fg, border, vertical].join('|');
  if (signCache.has(key)) return signCache.get(key);
  const w = vertical ? 128 : 512, h = vertical ? 512 : 128;
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (vertical) {
    g.font = '700 66px Georgia, serif';
    const chars = [...text.slice(0, 9)];
    const step = (h - 44) / chars.length;
    chars.forEach((ch, i) => g.fillText(ch, w / 2, 22 + step * (i + 0.5)));
  } else {
    let fs = 68;
    g.font = `700 ${fs}px Georgia, serif`;
    while (g.measureText(text).width > w - 56 && fs > 24) { fs -= 4; g.font = `700 ${fs}px Georgia, serif`; }
    g.fillText(text, w / 2, h / 2 + 3);
  }
  const t = canvasTexture(c, 1, 1, { clamp: true });
  signCache.set(key, t);
  return t;
}

export function makeRadialShadowTexture() {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.6, 'rgba(0,0,0,0.24)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return canvasTexture(c, 1, 1, { clamp: true });
}

export function makeGrassTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#6f9b54'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(40,85,30,0.18)' : 'rgba(185,210,110,0.15)';
    g.fillRect(rnd() * 128, rnd() * 128, 2 + rnd() * 5, 2 + rnd() * 3);
  }
  return canvasTexture(c, 4, 4);
}
