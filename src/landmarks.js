import * as THREE from 'three';
import { ALL_PLACES } from './data.js';
import { makeEyesTexture, makeClockTexture, makeFlagTexture, makeGrassTexture, makeSignTexture, canvasTexture } from './textures.js';

// All landmark models are made from simple original geometry.
export function buildLandmarks(ctx) {
  const S = ctx.shared;
  const { box, cyl, cone, sphere, torus, addFlags, addTree, addPigeons, addHotspot, addBench, addAnimal, addStall, addFlagPole, colliders, rand, landmarkRoot } = ctx;
  const P = id => ALL_PLACES.find(p => p.id === id);
  const eyesTex = makeEyesTexture();
  const eyesMat = new THREE.MeshBasicMaterial({ map: eyesTex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
  const clockTex = makeClockTexture();
  const clockMat = new THREE.MeshBasicMaterial({ map: clockTex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, toneMapped: false });
  const nepalFlagTex = makeFlagTexture();
  const grassMat = new THREE.MeshStandardMaterial({ map: canvasTexture(makeGrassTexture().image, 6, 4), color: 0xb9c58e, roughness: 1 });
  const H = ctx.terrainHeight;
  const TAU = Math.PI * 2;

  // ---------- local primitive builders ----------
  const mesh = (parent, geo, mat) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  const b = (p, w, h, d, mat, x = 0, y = 0, z = 0, ry = 0) => { const m = mesh(p, new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; return m; };
  const cy = (p, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) => { const m = mesh(p, new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); return m; };
  const co = (p, r, h, mat, x = 0, y = 0, z = 0, seg = 4, ry = Math.PI / 4) => { const m = mesh(p, new THREE.ConeGeometry(r, h, seg), mat); m.position.set(x, y + h / 2, z); m.rotation.y = ry; return m; };
  const sp = (p, r, mat, x = 0, y = 0, z = 0, ws = 14, hs = 10, thetaLen = Math.PI) => { const m = mesh(p, new THREE.SphereGeometry(r, ws, hs, 0, TAU, 0, thetaLen), mat); m.position.set(x, y, z); return m; };
  const to = (p, r, tube, mat, x = 0, y = 0, z = 0, rx = Math.PI / 2, ry = 0) => { const m = mesh(p, new THREE.TorusGeometry(r, tube, 8, 24), mat); m.position.set(x, y, z); m.rotation.x = rx; m.rotation.y = ry; return m; };
  const groupAt = (x, y, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; landmarkRoot.add(g); return g; };
  const colliderAt = (x, z, r, tag = 'temple') => colliders.addCircle(x, z, r, { tag });
  const wx = (x, ox, oz, ry) => x + ox * Math.cos(ry) + oz * Math.sin(ry);
  const wz = (z, ox, oz, ry) => z - ox * Math.sin(ry) + oz * Math.cos(ry);

  function signPlane(parent, text, x, y, z, ry, { w = 5, h = 1.2, bg = '#2c1a12', fg = '#f4e3c1', border = '#d6a34a', vertical = false, bright = 1 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ map: makeSignTexture(text, bg, fg, border, vertical), side: THREE.DoubleSide, toneMapped: false });
    mat.userData.bright = bright; ctx.signMats.push(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m;
  }

  function gable(p, w, d, rh, mat, x = 0, y = 0, z = 0) {
    const pos = [-w / 2, 0, d / 2, w / 2, 0, d / 2, w / 2, rh, 0, -w / 2, rh, 0,
      -w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, rh, 0, -w / 2, rh, 0,
      -w / 2, 0, d / 2, -w / 2, rh, 0, -w / 2, 0, -d / 2, w / 2, 0, d / 2, w / 2, 0, -d / 2, w / 2, rh, 0];
    const idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = mesh(p, g, mat); m.position.set(x, y, z); return m;
  }

  function pagoda({ x, z, y = H(x, z), levels = 3, baseW = 7, bodyH = 2.5, roofH = 1.7, roofMat = S.terracotta, wallMat = S.plaster, plinth = 1.1, plinthMat = S.brick, finial = 1, rot = 0, baseW2 = null, bodyH2 = null, roofH2 = null, overhang = null, collider = true, plinthBox = null }) {
    const g = groupAt(x, y, z, rot);
    let cur = 0;
    const pw = plinth;
    b(g, baseW + 4.4, pw * 0.52, baseW + 4.4, plinthMat, 0, pw * 0.26, 0);
    b(g, baseW + 2.4, pw * 0.52, baseW + 2.4, plinthMat, 0, pw * 0.76, 0);
    cur = pw * 1.02;
    let topApex = 0, rH = roofH, bw = baseW;
    for (let i = 0; i < levels; i++) {
      const w = bw * (1 - i * 0.145);
      const bh = bodyH * (1 - i * 0.06);
      b(g, w, bh, w, wallMat, 0, cur + bh / 2, 0);
      const off = w / 2 + 0.02;
      for (const dx of [-off, off]) for (const dz of [-off, off]) b(g, 0.22, bh, 0.22, S.darkWood, dx, cur + bh / 2, dz);
      b(g, w + 0.34, 0.22, w + 0.34, S.darkWood, 0, cur + bh - 0.11, 0);
      b(g, Math.min(1.25, w * 0.24), Math.min(1.85, bh * 0.72), 0.1, S.darkWood, 0, cur + Math.min(1.85, bh * 0.72) / 2, w / 2 + 0.05);
      // gilded lintel and tiny lattice window frames
      b(g, Math.min(0.8, w * 0.17), 0.22, 0.13, S.gold, 0, cur + bh * 0.72, w / 2 + 0.07);
      if (w > 4.2) {
        for (const s of [-1, 1]) {
          b(g, 0.72, Math.min(1.2, bh * 0.45), 0.1, S.darkWood, s * w * 0.3, cur + bh * 0.52, w / 2 + 0.05);
          b(g, 0.46, Math.min(0.86, bh * 0.32), 0.12, S.gold, s * w * 0.3, cur + bh * 0.52, w / 2 + 0.07);
        }
      }
      const oh = overhang ?? Math.max(1.3, w * 0.25);
      const eave = w + oh * 2;
      b(g, eave * 0.86, 0.16, eave * 0.86, S.darkWood, 0, cur + bh + 0.03, 0);
      if (i === 0) b(g, eave * 0.9, 0.12, eave * 0.9, S.gold, 0, cur + bh - 0.06, 0);
      rH = roofH * (1 - i * 0.07);
      co(g, (eave / 2) * 1.414, rH, roofMat, 0, cur + bh, 0, 4, Math.PI / 4);
      // four small upturned tips at the roof corners
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) sp(g, 0.17, S.gold, sx * eave * 0.44, cur + bh + 0.12, sz * eave * 0.44, 6, 5, Math.PI);
      topApex = cur + bh + rH;
      cur += bh + rH * 0.62;
    }
    // golden finial
    const f = finial;
    cy(g, 0.34, 0.44, 0.5, S.gold, 0, topApex + 0.05, 0, 10);
    cy(g, 0.1, 0.2, 1.45 * f, S.gold, 0, topApex + 0.35 + 0.72 * f, 0, 8);
    for (let k = 0; k < 3; k++) to(g, 0.52 - k * 0.11, 0.09, S.gold, 0, topApex + 0.35 + k * 0.38 * f, 0);
    co(g, 0.26, 1.0 * f, S.gold, 0, topApex + 0.32 + 1.3 * f, 0, 8);
    if (collider) colliderAt(x, z, baseW * 0.66 + plinth * 0.45 + 1.25, 'temple');
    return { g, apexY: y + topApex + 0.4 + 1.2 * f };
  }

  function stupaSmall({ x, z, y = H(x, z), s = 1, baseMat = S.cream, domeMat = S.white, spireMat = S.gold, flags = true, collider = true, tag = 'stupa' }) {
    const g = groupAt(x, y, z);
    b(g, 21.5 * s, 0.7 * s, 21.5 * s, baseMat, 0, 0.35 * s, 0);
    cy(g, 9.7 * s, 10.2 * s, 0.65 * s, baseMat, 0, 1.02 * s, 0, 24);
    cy(g, 8.8 * s, 9.2 * s, 0.62 * s, domeMat, 0, 1.65 * s, 0, 24);
    sp(g, 6.7 * s, domeMat, 0, 2.2 * s, 0, 24, 12, Math.PI / 2);
    // red and gold bands on the dome shoulder
    to(g, 6.78 * s, 0.18 * s, S.red, 0, 3.0 * s, 0);
    b(g, 4.0 * s, 2.6 * s, 4.0 * s, spireMat, 0, 9.95 * s, 0);
    b(g, 4.5 * s, 0.3 * s, 4.5 * s, S.darkWood, 0, 11.38 * s, 0);
    for (const [rot, ox, oz] of [[0, 0, 2.06 * s], [Math.PI, 0, -2.06 * s], [Math.PI / 2, 2.06 * s, 0], [-Math.PI / 2, -2.06 * s, 0]]) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(3.7 * s, 3.7 * s), eyesMat);
      e.position.set(ox, 10.02 * s, oz); e.rotation.y = rot; g.add(e);
    }
    // spire with rings and parasol
    cy(g, 0.42 * s, 0.78 * s, 6.6 * s, spireMat, 0, 14.9 * s, 0, 10);
    for (let k = 0; k < 9; k++) to(g, (1.8 - k * 0.15) * s, 0.14 * s, S.gold, 0, 11.9 * s + k * 0.62 * s, 0);
    co(g, 0.5 * s, 1.25 * s, S.gold, 0, 18.0 * s, 0, 8);
    co(g, 1.2 * s, 0.65 * s, S.gold, 0, 19.15 * s, 0, 12);
    if (flags) {
      const apex = [x, y + 19.2 * s, z];
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * Math.PI / 2, px = x + Math.cos(a) * 15.5 * s, pz = z + Math.sin(a) * 15.5 * s;
        const py = H(px, pz);
        cy(g, 0.06, 0.1, 7.5 * s, S.darkWood, px - x, py - y + 3.75 * s, pz - z, 6);
        addFlags(apex, [px, py + 7.4 * s, pz], Math.max(10, Math.round(18 * s)), { sag: 1.2 * s, offset: k * 2, width: 0.68 * s, height: 0.58 * s });
      }
    }
    if (collider) colliderAt(x, z, 9.9 * s, tag);
    return g;
  }

  function ornateBlock({ x, z, y = 0, w, d, h, ry = 0, wall = S.redBrick, rows = 2, cols = 6, trim = S.gold, roof = null, plinth = 0.6, colsFront = 0, windows = true, frontSides = false, collider = true, jharokha = true }) {
    const g = groupAt(x, y, z, ry);
    if (plinth > 0) b(g, w + 1.6, plinth, d + 1.6, S.stone, 0, plinth / 2, 0);
    const baseY = plinth;
    b(g, w, h, d, wall, 0, baseY + h / 2, 0);
    b(g, w + 1.3, 0.42, d + 1.3, trim === S.gold ? S.darkWood : trim, 0, baseY + h + 0.21, 0);
    b(g, w + 0.95, 0.2, d + 0.95, S.gold, 0, baseY + h + 0.46, 0);
    if (roof === 'tile') gable(g, w + 1.8, d + 1.8, Math.min(3.2, d * 0.32), S.terracotta, 0, baseY + h + 0.55, 0);
    else if (roof === 'flat') b(g, w + 1.2, 0.28, d + 1.2, S.darkRoof, 0, baseY + h + 0.64, 0);
    // carved windows on the front (+Z) face
    if (windows) {
      const faces = frontSides ? [1, -1] : [1];
      for (const fz of faces) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const ww = Math.min(1.65, (w / cols) * 0.55);
            const wh = Math.min(2.15, (h / (rows + 0.9)) * 0.52);
            const lx = -w / 2 + (c + 0.5) * (w / cols);
            const ly = baseY + (h / (rows + 0.5)) * (r + 0.78);
            b(g, ww + 0.3, wh + 0.32, 0.15, S.darkWood, lx, ly, fz * (d / 2 + 0.07));
            b(g, ww, wh, 0.18, S.glass, lx, ly, fz * (d / 2 + 0.09));
            b(g, ww + 0.42, 0.12, 0.3, S.gold, lx, ly - wh / 2 - 0.2, fz * (d / 2 + 0.12));
            if (jharokha) {
              b(g, ww * 0.92, 0.07, 0.2, S.wood, lx, ly + wh * 0.1, fz * (d / 2 + 0.13));
              b(g, 0.07, wh * 0.9, 0.2, S.wood, lx, ly, fz * (d / 2 + 0.13));
            }
          }
        }
      }
    }
    if (colsFront > 0) {
      const zf = d / 2 + 2.1;
      for (let c = 0; c < colsFront; c++) {
        const lx = -w / 2 + 1.4 + c * ((w - 2.8) / Math.max(1, colsFront - 1));
        b(g, 0.9, 0.35, 0.9, S.stone, lx, baseY + 0.18, zf);
        cy(g, 0.36, 0.42, h * 0.84, S.cream, lx, baseY + 0.35 + h * 0.42, zf, 10);
        b(g, 1.15, 0.4, 1.15, S.gold, lx, baseY + h * 0.85, zf);
      }
      b(g, w + 1.6, 0.9, 3.2, S.cream, 0, baseY + h * 0.85 + 0.75, d / 2 + 1.2);
      b(g, w + 2.0, 0.3, 3.8, S.gold, 0, baseY + h * 0.85 + 1.34, d / 2 + 1.2);
      if (roof !== 'tile' && roof !== 'flat') {
        // triangular pediment over the central portico
        const pw = Math.min(w * 0.24, 22);
        const ped = new THREE.Mesh(new THREE.ConeGeometry(pw * 0.72, 3.6, 4), S.cream);
        ped.position.set(0, baseY + h * 0.85 + 2.9 + 1.8, d / 2 + 1.3); ped.rotation.y = Math.PI / 4; ped.scale.z = 0.5; ped.castShadow = true; g.add(ped);
      }
    }
    if (collider) colliders.addBox(x, z, w / 2 + (colsFront ? 0.4 : 0), d / 2 + (colsFront ? 2.6 : 0), ry, { tag: 'palace' });
    return g;
  }

  function archGate({ x, z, ry = 0, span = 7, h = 6, text = '', np = '', pillarMat = S.redBrick, beamMat = S.darkWood, tileMat = S.terracotta, sign = true, roof = true, pillarW = 1.35, collider = true, signW = null, bg = '#2b1a12', fg = '#f5e6c8' }) {
    const y = H(x, z);
    const g = groupAt(x, y, z, ry);
    const px = span / 2 + pillarW / 2;
    for (const s of [-1, 1]) {
      b(g, pillarW + 0.5, 0.7, pillarW + 0.5, S.stone, s * px, 0.35, 0);
      b(g, pillarW, h, pillarW, pillarMat, s * px, h / 2, 0);
      b(g, pillarW + 0.35, 0.28, pillarW + 0.35, S.gold, s * px, h - 0.2, 0);
      if (collider) colliders.addBox(wx(x, s * px, 0, ry), wz(z, s * px, 0, ry), pillarW / 2 + 0.15, pillarW / 2 + 0.15, ry, { tag: 'gate' });
    }
    const bw = span + pillarW * 2 + 1.6;
    b(g, bw, 1.35, 1.6, beamMat, 0, h + 0.55, 0);
    b(g, bw + 0.5, 0.26, 2.0, S.gold, 0, h + 1.3, 0);
    if (roof) {
      // a low pagoda roof over the gateway
      co(g, (bw / 2) * 1.2, 2.1, tileMat, 0, h + 1.42, 0, 4, Math.PI / 4).scale.z = 0.42;
      to(g, 0.4, 0.1, S.gold, 0, h + 3.65, 0, 0, 0);
    }
    if (sign && text) {
      const sw = signW ?? bw - 1.4;
      signPlane(g, text, 0, h + 0.55, 0.82, 0, { w: sw, h: 0.98, bg, fg, bright: 0.85 });
      signPlane(g, text, 0, h + 0.55, -0.82, Math.PI, { w: sw, h: 0.98, bg, fg, bright: 0.85 });
      if (np) {
        b(g, sw * 0.6, 0.62, 0.35, S.darkWood, 0, h + 1.72, 0.4);
        if (roof) { co(g, 1.8, 0.9, tileMat, 0, h + 2.02, 0.4, 4, Math.PI / 4).scale.z = 0.38; }
      }
    }
    return g;
  }

  // ---------- 1. Basantapur Durbar Square ----------
  {
    const maju = pagoda({ x: -5, z: -6, levels: 3, baseW: 7.4, bodyH: 2.55, roofH: 1.75, wallMat: S.plaster, roofMat: S.terracotta, plinth: 1.35, finial: 1.15 });
    pagoda({ x: -27, z: -22, levels: 3, baseW: 6.8, bodyH: 2.35, roofH: 1.6, wallMat: S.plaster, roofMat: S.terracotta, plinth: 1.25 });
    const taleju = pagoda({ x: 8, z: -64, levels: 4, baseW: 10.5, bodyH: 3.1, roofH: 2.05, wallMat: S.brick, roofMat: S.darkRoof, plinth: 1.7, finial: 1.35 });
    pagoda({ x: -34, z: 34, levels: 2, baseW: 8.6, bodyH: 3.25, roofH: 1.9, wallMat: S.wood, roofMat: S.terracotta, plinth: 1.35, finial: 1.1, plinthBox: S.stone });
    // Hanuman Dhoka palace wing, facing the square
    ornateBlock({ x: 51, z: -18, w: 78, d: 20, h: 13.5, ry: -Math.PI / 2, wall: S.redBrick, rows: 2, cols: 10, roof: 'flat', plinth: 0.9, trim: S.darkWood });
    // Basantapur Tower rising at the north end
    const tw = groupAt(51, 0, -48, 0);
    b(tw, 14, 2.2, 14, S.stone, 0, 1.1, 0);
    for (let i = 0; i < 9; i++) {
      const w = 11.6 - i * 0.62, h = 2.65, yy = 2.2 + i * 2.62;
      b(tw, w, h, w, S.redBrick, 0, yy + h / 2, 0, 0);
      b(tw, w + 0.9, 0.3, w + 0.9, S.darkWood, 0, yy + h + 0.05, 0);
      b(tw, 0.15, 1.45, 1.45, S.darkWood, w / 2 + 0.08, yy + 1.45, 0);
      b(tw, 1.25, 1.15, 0.16, S.wood, w / 2 + 0.18, yy + 1.47, 0);
      b(tw, w * 0.42, 0.16, 0.18, S.darkWood, 0, yy + 2.08, w / 2 + 0.06);
    }
    b(tw, 8, 0.85, 8, S.terracotta, 0, 2.2 + 9 * 2.62 + 0.2, 0);
    co(tw, 5.6, 2.5, S.terracotta, 0, 2.2 + 9 * 2.62 + 0.62, 0, 4, Math.PI / 4);
    cy(tw, 0.14, 0.28, 2.2, S.gold, 0, 2.2 + 9 * 2.62 + 3.9, 0, 8);
    colliders.addBox(51, -48, 5.9, 5.9, 0, { tag: 'tower' });
    // Kumari Ghar
    ornateBlock({ x: 28, z: 24, w: 16, d: 15, h: 12.8, ry: -Math.PI / 2, wall: S.redBrick, rows: 3, cols: 4, roof: 'flat', plinth: 0.7, trim: S.darkWood });
    // little shrine and orange Hanuman statue by the palace gate
    const han = groupAt(35.5, 0, -27, 0);
    b(han, 2.4, 1.0, 2.4, S.stone, 0, 0.5, 0);
    b(han, 1.05, 2.0, 0.7, new THREE.MeshStandardMaterial({ color: 0xd25725, roughness: 0.83 }), 0, 2.05, 0);
    const hh = mesh(han, new THREE.SphereGeometry(0.48, 10, 8), new THREE.MeshStandardMaterial({ color: 0xdd6e28, roughness: 0.8 })); hh.position.set(0, 3.4, 0);
    b(han, 0.95, 0.3, 0.95, S.gold, 0, 4.0, 0);
    signPlane(han, 'हनुमान', 0, 4.65, 0.32, 0, { w: 1.8, h: 0.55, bg: '#9b2d20', fg: '#ffe7b5', border: '#f1c25a', bright: 0.75 });
    colliderAt(35.5, -27, 1.7, 'shrine');

    // Trees, stalls, flags and street life
    addTree(-58, -56, 1.25); addTree(62, 50, 1.05); addTree(-61, 52, 0.95); addTree(40, -70, 1.0);
    addStall(23.5, 42, -0.18, 0); addStall(-10, 48, 0.2, 1); addStall(34, 34, -0.08, 2); addStall(-48, 10, 1.45, 3);
    addStall(42, -6, -1.5, 4); addBench(-30, 47, 0.05); addBench(44, 16, Math.PI / 2);
    addFlags([-5, maju.apexY, -6], [20, 11, 46], 26, { sag: 1.5, offset: 0 });
    addFlags([-5, maju.apexY, -6], [-58, 9, 38], 20, { sag: 1.6, offset: 2 });
    addFlags([8, taleju.apexY, -64], [38, 12, -32], 16, { sag: 1.2, offset: 4 });
    addFlags([-5, maju.apexY, -6], [-27, 12, -22], 10, { sag: 0.8, offset: 1 });
    // tall prayer poles at the plaza edge
    addFlagPole(-58, 56, 9, nepalFlagTex); addFlagPole(56, 58, 8, nepalFlagTex);
    ctx.addSign('बसन्तपुर दरबार क्षेत्र', 1, 4.2, -95, 0, { w: 6.4, h: 0.95, bg: '#3a2417', fg: '#f2dcae', bright: 0.6 });
    addPigeons(0, 10, 30, 17); addPigeons(-24, 16, 16, 12); addPigeons(24, -34, 14, 10);
    addAnimal('cow', -49, 51, 1.0); addAnimal('dog', 33, 30, 2.0); addAnimal('dog', -12, 68, -0.6);
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.durbar = { apex: [-5, maju.apexY, -6] };
  }

  // ---------- 2. Old city lanes: Maru, Indrachok, Asan, Kathesimbhu, Thamel ----------
  {
    // Ashok Binayak at Maru
    pagoda({ x: -115, z: 4, levels: 2, baseW: 3.7, bodyH: 1.9, roofH: 1.35, wallMat: S.darkWood, roofMat: S.goldRoof, plinth: 1.35, finial: 0.85 });
    signPlane(landmarkRoot, 'अशोक विनयक', -115, 7.5, 7.4, 0, { w: 3.0, h: 0.72, bg: '#7e231b', fg: '#ffe7b1', border: '#e2b34c', bright: 0.7 });
    addFlags([-115, 12.5, 4], [-105, 7.5, 28], 12, { sag: 0.8, offset: 1 });
    addPigeons(-106, 20, 10, 8);

    // Seto Machhindranath courtyard
    const seto = groupAt(353, 0, -289, 0);
    b(seto, 24, 0.45, 20, S.stone, 0, 0.22, 0);
    b(seto, 16, 7.5, 11, S.white, 0, 4.2, -1.5);
    b(seto, 17, 0.5, 12, S.gold, 0, 8.2, -1.5);
    co(seto, 8.8, 4.2, S.goldRoof, 0, 8.4, -1.5, 4, Math.PI / 4).scale.z = 0.7;
    cy(seto, 0.2, 0.34, 2.2, S.gold, 0, 14.1, -1.5, 8);
    for (const sx of [-5.2, -2.6, 0, 2.6, 5.2]) {
      b(seto, 1.15, 3.9, 0.3, S.darkWood, sx, 3.0, 4.1);
      b(seto, 0.85, 3.3, 0.36, S.wood, sx, 3.0, 4.14);
      b(seto, 0.65, 0.16, 0.42, S.gold, sx, 4.2, 4.16);
    }
    b(seto, 5.2, 2.5, 0.4, S.darkWood, 0, 2.1, 4.2);
    b(seto, 4.4, 2.1, 0.46, S.wood, 0, 2.05, 4.24);
    for (const sx of [-10.5, 10.5]) for (const sz of [-9, 9]) b(seto, 1.0, 4.4, 1.0, S.white, sx, 2.2, sz);
    b(seto, 23.5, 0.55, 1.1, S.darkWood, 0, 4.55, -9.2); b(seto, 1.1, 4.4, 19, S.darkWood, -11.2, 4.4, 0); b(seto, 1.1, 4.4, 19, S.darkWood, 11.2, 4.4, 0);
    colliders.addBox(353, -290, 11.5, 9.5, 0, { tag: 'temple' });
    addFlags([353, 15.4, -290.5], [333, 8.5, -262], 8, { sag: 0.8, offset: 1 }); addFlags([353, 15.4, -290.5], [379, 8.5, -264], 9, { sag: 0.8, offset: 3 });
    addTree(379, -303, 1.0); addPigeons(360, -270, 10, 9);
    signPlane(landmarkRoot, 'सेतो मच्छिन्द्रनाथ', 353, 5.8, -261.5, 0, { w: 5.2, h: 0.8, bg: '#2e2924', fg: '#f2e7cd', bright: 0.55 });

    // Indrachok and Akash Bhairav
    const indra = pagoda({ x: 10, z: -224, levels: 2, baseW: 5.2, bodyH: 2.1, roofH: 1.5, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 1.3, finial: 0.9 });
    signPlane(landmarkRoot, 'इन्द्रचोक', 33, 5.0, -191, 0.25, { w: 4.4, h: 0.8, bg: '#3a2418', fg: '#f4dfb0', bright: 0.6 });
    addStall(38, -208, -0.4, 5); addStall(39, -232, 2.0, 1); addStall(8, -245, 0.2, 2);
    addFlags([10, indra.apexY, -224], [44, 8.5, -194], 14, { sag: 1.1, offset: 1 }); addFlags([10, indra.apexY, -224], [44, 8.5, -236], 14, { sag: 1.1, offset: 4 });
    addPigeons(22, -224, 10, 10); addAnimal('dog', 16, -190, 0.6);

    // Asan, the six-way market
    const asan = pagoda({ x: 516, z: -372, levels: 2, baseW: 4.6, bodyH: 2.0, roofH: 1.4, wallMat: S.plaster, roofMat: S.goldRoof, plinth: 1.25, finial: 0.85 });
    addStall(487, -363, 1.5, 0); addStall(486, -399, 1.45, 3); addStall(520, -416, Math.PI, 2); addStall(484, -437, 1.7, 4);
    signPlane(landmarkRoot, 'असन बजार', 495, 4.7, -333, 0.25, { w: 4.0, h: 0.8, bg: '#6e2019', fg: '#ffe5b0', border: '#e3b54d', bright: 0.65 });
    addFlags([516, asan.apexY, -372], [476, 9.2, -350], 13, { sag: 1.2, offset: 0 }); addFlags([516, asan.apexY, -372], [530, 9.2, -420], 12, { sag: 1.1, offset: 2 });
    // hanging marigold dots on a few wires
    for (let i = 0; i < 10; i++) sphere(0.17, i % 2 ? S.flowerYellow : S.flowerRed, 481 + i * 0.45, 5.5 - Math.sin((i / 9) * Math.PI) * 0.7, -350, 7, 6);
    addPigeons(502, -368, 14, 11); addAnimal('cow', 476, -385, 1.3);

    // Kathesimbhu Stupa in its little courtyard
    stupaSmall({ x: 281, z: -604, s: 0.86 });
    for (const [sx, sz] of [[-13, -11], [13, -11], [-13, 11], [13, 11]]) b(landmarkRoot, 1.0, 4.2, 1.0, S.redBrick, 282 + sx, 2.1, -602 + sz);
    addFlags([281, 19, -604], [295, 8.5, -580], 12, { sag: 0.9, offset: 3 });
    addStall(286, -578, 0.1, 6); addTree(268, -616, 0.9);

    // Thamel gate, lanterns and neon lanes
    archGate({ x: 558, z: -1232, ry: Math.atan2(20, -125), span: 8.6, h: 6.4, text: 'THAMEL', np: 'ठमेल', pillarMat: S.redBrick, beamMat: S.darkWood, bg: '#18243e', fg: '#ffe2a6', signW: 7.4 });
    const lane = [[526, -1178], [559, -1240], [568, -1318]];
    const vSigns = ['TREKKING', 'MOMO', 'THAKALI', 'HOTEL', 'RUGS', 'CHIYA', 'BOOKS'];
    const vColors = [['#a52a22', '#ffe9c7'], ['#1e6b56', '#fff0cc'], ['#1e4d88', '#ffe8bf'], ['#6d2d6f', '#ffe6c5'], ['#b27e1f', '#23170f'], ['#8d2e2a', '#ffe9c4'], ['#243c31', '#f7deb0']];
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.4) / 8;
      const [ax, az] = lane[0], [bx, bz] = lane[1];
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
      const side = i % 2 ? 1 : -1;
      const off = i % 3 === 0 ? 4.0 : 4.45;
      const sx = px - uz * off * side, sz = pz + ux * off * side;
      const ry = Math.atan2(uz * side, -ux * side);
      const c = vColors[i % vColors.length];
      signPlane(landmarkRoot, vSigns[i % vSigns.length], sx, 4.6 + (i % 3) * 0.75, sz, ry, { w: 0.95, h: 3.3, vertical: true, bg: c[0], fg: c[1], border: '#e6b85a', bright: 1.45 });
    }
    const hSigns = [['NEPALI KITCHEN', '#3a1c17', '#ffe4b0'], ['TREKKING GEAR', '#173c38', '#ffe7b3'], ['LIVE MUSIC', '#391c3f', '#ffe6be'], ['INTERNET CAFE', '#14365a', '#ffe8c2']];
    for (let i = 0; i < 4; i++) {
      const t = 0.22 + i * 0.21;
      const [ax, az] = lane[1], [bx, bz] = lane[2];
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, side = i % 2 ? 1 : -1;
      const sx = px - uz * 4.25 * side, sz = pz + ux * 4.25 * side;
      const ry = Math.atan2(uz * side, -ux * side);
      signPlane(landmarkRoot, hSigns[i][0], sx, 3.55, sz, ry, { w: 3.0, h: 0.72, bg: hSigns[i][1], fg: hSigns[i][2], bright: 1.25 });
    }
    addFlags([552, 11.5, -1200], [566, 11.5, -1218], 12, { sag: 1.0, offset: 0 });
    addFlags([562, 11.8, -1272], [572, 11.8, -1294], 10, { sag: 0.9, offset: 2 });
    addTree(574, -1160, 0.85); addTree(532, -1290, 0.85);

    // Jaisi Dewal on its high plinth
    pagoda({ x: -239, z: 391, levels: 3, baseW: 5.6, bodyH: 2.15, roofH: 1.65, wallMat: S.plaster, roofMat: S.terracotta, plinth: 3.0, finial: 1.05 });
    addFlags([-239, 19.5, 391], [-224, 8.5, 401], 8, { sag: 0.7, offset: 2 });
    addTree(-255, 383, 1.1); addBench(-223, 383, 0.4);

    // Pachali Bhairav under a pipal tree
    const pach = pagoda({ x: -204, z: 1119, levels: 2, baseW: 4.2, bodyH: 2.0, roofH: 1.45, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 1.15, finial: 0.85 });
    // big pipal tree with a broad crown
    const pg = groupAt(-216, 0, 1114, 0);
    cy(pg, 0.75, 1.2, 6.2, S.darkWood, 0, 3.1, 0, 9);
    b(pg, 0.5, 2.6, 0.5, S.darkWood, 1.2, 5.3, 0.3, 0.5);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x466f39, roughness: 0.95, flatShading: true });
    for (const [cx2, cy2, cz2, cr] of [[0, 8.6, 0, 4.0], [-2.5, 7.8, 1.2, 2.8], [2.7, 7.9, -0.8, 2.7], [0.6, 9.8, 1.0, 2.6]]) { const m = mesh(pg, new THREE.IcosahedronGeometry(cr, 1), crownMat); m.position.set(cx2, cy2, cz2); }
    colliderAt(-216, 1114, 1.5, 'tree');
    // trident and flags
    cy(landmarkRoot, 0.05, 0.08, 7.0, S.gold, -196, 3.5, 1126, 6);
    for (const dx of [-0.34, 0, 0.34]) { const t = co(landmarkRoot, 0.1, 1.1, S.gold, -196 + dx, 6.9 + (dx ? -0.1 : 0.18), 1126, 6); }
    addFlags([-204, pach.apexY, 1119], [-216, 10, 1114], 8, { sag: 0.6, offset: 1 });
    addFlags([-204, pach.apexY, 1119], [-190, 11, 1115], 10, { sag: 0.9, offset: 3 });
    addStall(-180, 1092, 0.7, 2); addAnimal('cow', -228, 1136, 0.3); addBench(-182, 1124, 1.2);

    // New Road Gate arching over the shopping street
    archGate({ x: 593, z: 107.4, ry: Math.atan2(180, 9), span: 12.6, h: 7.2, text: 'NEW ROAD GATE', np: 'न्यूरोड गेट', pillarMat: S.plaster, beamMat: S.plaster, tileMat: S.darkRoof, bg: '#e5d8c0', fg: '#34251a', signW: 9.5, pillarW: 1.5 });
    for (const s of [-1, 1]) {
      // low white wings either side of the gate
      const gx = 593 + s * 10.4 * Math.cos(Math.atan2(180, 9)) + 4 * Math.sin(Math.atan2(180, 9));
      const gz = 107.4 - s * 10.4 * Math.sin(Math.atan2(180, 9));
      b(landmarkRoot, 6.5, 2.8, 0.9, S.plaster, gx, 1.4, gz, 0.05);
    }
    addFlags([593, 12, 107.4], [560, 8, 92], 12, { sag: 1.0, offset: 1 });
    addTree(566, 132, 0.9); addStall(618, 88, -0.3, 4);
  }

  // ---------- 3. Around Tundikhel: Dharahara, Shahid Gate, Rani Pokhari, palaces ----------
  {
    // Dharahara, the white watchtower
    const dh = groupAt(562, 0, 412, 0);
    cy(dh, 12.5, 14, 1.5, S.stone, 0, 0.75, 0, 24);
    cy(dh, 7.2, 8.2, 3.6, S.cream, 0, 3.3, 0, 20);
    cy(dh, 5.5, 6.4, 19, S.white, 0, 14.6, 0, 20);
    to(dh, 6.58, 0.14, S.gold, 0, 6.3, 0);
    to(dh, 5.68, 0.12, S.red, 0, 12.0, 0);
    cy(dh, 8.8, 9.3, 0.95, S.cream, 0, 24.35, 0, 24);
    to(dh, 8.6, 0.14, S.darkWood, 0, 25.7, 0);
    cy(dh, 4.8, 5.5, 18.6, S.white, 0, 34.0, 0, 20);
    to(dh, 5.58, 0.12, S.red, 0, 41.4, 0);
    cy(dh, 7.8, 8.3, 0.85, S.cream, 0, 43.7, 0, 24);
    to(dh, 7.7, 0.14, S.darkWood, 0, 45.0, 0);
    // balcony rail posts
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; cy(dh, 0.07, 0.07, 1.15, S.darkWood, Math.cos(a) * 8.65, 25.1, Math.sin(a) * 8.65, 5); const b2 = (i / 20) * TAU; cy(dh, 0.07, 0.07, 1.05, S.darkWood, Math.cos(b2) * 7.8, 44.4, Math.sin(b2) * 7.8, 5); }
    sp(dh, 4.5, S.white, 0, 44.1, 0, 20, 10, Math.PI / 2);
    cy(dh, 1.0, 1.4, 2.0, S.cream, 0, 50.2, 0, 12);
    cy(dh, 0.34, 0.72, 3.2, S.gold, 0, 52.8, 0, 10);
    for (let k = 0; k < 4; k++) to(dh, 0.8 - k * 0.12, 0.13, S.gold, 0, 50.5 + k * 0.75, 0);
    co(dh, 0.44, 4.6, S.gold, 0, 54.4, 0, 8);
    // small arched entrance
    b(dh, 3.2, 3.8, 2.2, S.cream, 0, 3.1, 8.4); b(dh, 1.7, 2.6, 0.3, S.darkWood, 0, 2.7, 9.45); b(dh, 1.1, 2.0, 0.34, S.wood, 0, 2.6, 9.5);
    colliderAt(562, 412, 10.5, 'tower');
    signPlane(landmarkRoot, 'धरहरा', 579, 2.6, 432, 0.5, { w: 3.2, h: 0.78, bg: '#2e2924', fg: '#f2e7cd', bright: 0.5, vertical: false });
    addBench(541, 440, 0.6); addBench(587, 462, 0.2); addTree(539, 394, 1.0); addTree(590, 470, 0.95);
    addFlags([576, 19, 412], [592, 10, 452], 16, { sag: 1.2, offset: 2 }); addFlags([576, 19, 412], [606, 10, 412], 14, { sag: 1.1, offset: 4 });

    // Shahid Gate, the four-pillared memorial arch
    const sg = groupAt(760, 0, 580, 0);
    b(sg, 24, 0.55, 8.5, S.stone, 0, 0.27, 0);
    for (const ox of [-8.0, -2.8, 2.8, 8.0]) {
      b(sg, 2.1, 0.8, 2.1, S.stone, ox, 0.95, 0);
      b(sg, 1.55, 8.2, 1.55, S.cream, ox, 4.8, 0);
      b(sg, 1.95, 0.38, 1.95, S.plaster, ox, 8.9, 0);
      colliderAt(760 + ox, 580, 1.05, 'gate');
    }
    b(sg, 21, 0.8, 3.1, S.cream, 0, 9.42, 0);
    b(sg, 18.2, 0.55, 2.5, S.plaster, 0, 10.05, 0);
    b(sg, 13.2, 1.5, 2.0, S.cream, 0, 10.85, 0);
    b(sg, 7.6, 1.0, 1.6, S.plaster, 0, 12.05, 0);
    cy(sg, 3.6, 4.2, 1.1, S.cream, 0, 12.8, 0, 18);
    sp(sg, 3.5, S.cream, 0, 13.2, 0, 18, 10, Math.PI / 2);
    cy(sg, 0.25, 0.5, 1.4, S.gold, 0, 17.3, 0, 8); co(sg, 0.3, 2.0, S.gold, 0, 17.9, 0, 8);
    for (const ox of [-6, 6]) { cy(sg, 1.0, 1.2, 0.8, S.cream, ox, 11.0, 0, 10); sp(sg, 1.05, S.cream, ox, 11.3, 0, 12, 8, Math.PI / 2); co(sg, 0.2, 0.9, S.gold, ox, 12.3, 0, 8); }
    signPlane(sg, 'शहीद गेट', 0, 9.95, 1.3, 0, { w: 6.0, h: 0.72, bg: '#9b2d20', fg: '#ffe8b8', border: '#e7b950', bright: 0.75 });
    signPlane(sg, 'SHAHID GATE', 0, 9.95, -1.3, Math.PI, { w: 6.0, h: 0.72, bg: '#9b2d20', fg: '#ffe8b8', border: '#e7b950', bright: 0.75 });
    addFlags([760, 18.5, 580], [738, 9.2, 567], 10, { sag: 0.8, offset: 1 }); addFlags([760, 18.5, 580], [784, 9.2, 567], 10, { sag: 0.8, offset: 3 });
    addAnimal('dog', 776, 594, 0.4); addTree(733, 598, 0.95);

    // Bhadrakali Temple
    pagoda({ x: 1001, z: 572, levels: 3, baseW: 5.8, bodyH: 2.1, roofH: 1.55, wallMat: S.plaster, roofMat: S.goldRoof, plinth: 1.5, finial: 1.0 });
    addFlags([1001, 17.5, 572], [1030, 9, 556], 12, { sag: 1.0, offset: 2 }); addFlags([1001, 17.5, 572], [1030, 9, 588], 12, { sag: 1.0, offset: 4 });
    addTree(1040, 602, 1.0); addTree(966, 592, 0.9); addBench(1024, 566, 1.3); addAnimal('cow', 967, 607, 1.2);

    // Ghantaghar, the clock tower
    const gh = groupAt(962, 0, -340, 0);
    b(gh, 11.5, 1.0, 11.5, S.stone, 0, 0.5, 0);
    b(gh, 8.4, 11.8, 8.4, S.cream, 0, 6.9, 0);
    b(gh, 9.2, 0.5, 9.2, S.plaster, 0, 13.0, 0);
    b(gh, 6.8, 7.2, 6.8, S.cream, 0, 16.85, 0);
    b(gh, 7.6, 0.5, 7.6, S.plaster, 0, 20.65, 0);
    b(gh, 6.0, 1.9, 6.0, S.cream, 0, 21.85, 0);
    b(gh, 7.0, 0.42, 7.0, S.redRoof, 0, 22.95, 0);
    cy(gh, 2.2, 3.1, 1.8, S.cream, 0, 24.0, 0, 16); sp(gh, 2.2, S.cream, 0, 24.2, 0, 16, 8, Math.PI / 2);
    cy(gh, 0.16, 0.3, 1.4, S.gold, 0, 26.8, 0, 8); co(gh, 0.2, 1.5, S.gold, 0, 27.3, 0, 8);
    for (const [rot, ox, oz] of [[0, 0, 3.47], [Math.PI, 0, -3.47], [Math.PI / 2, 3.47, 0], [-Math.PI / 2, -3.47, 0]]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 4.7), clockMat); c.position.set(ox, 17.1, oz); c.rotation.y = rot; gh.add(c);
    }
    for (const [rot, ox, oz] of [[0, 0, 4.27], [Math.PI, 0, -4.27], [Math.PI / 2, 4.27, 0], [-Math.PI / 2, -4.27, 0]]) {
      for (const lx of [-1.8, 0, 1.8]) b(gh, 1.15, 2.6, 0.22, S.darkWood, ox + (rot === 0 || rot === Math.PI ? lx : 0), 7.6 + (lx === 0 ? 0.4 : 0), oz + (rot === Math.PI / 2 || rot === -Math.PI / 2 ? lx : 0), rot);
    }
    b(gh, 2.2, 3.4, 0.4, S.darkWood, 0, 2.7, 4.35); b(gh, 1.55, 2.8, 0.46, S.wood, 0, 2.65, 4.4);
    colliderAt(962, -340, 6.8, 'tower');
    signPlane(landmarkRoot, 'घण्टाघर', 942, 3.4, -309, -0.4, { w: 3.8, h: 0.8, bg: '#2e2924', fg: '#f2e7cd', bright: 0.55 });
    addTree(932, -348, 1.05); addTree(995, -317, 0.95); addStall(926, -320, 0.7, 5); addBench(1000, -365, 1.2);
    addPigeons(965, -310, 18, 14);
    addFlags([962, 29, -340], [929, 10, -327], 15, { sag: 1.2, offset: 1 }); addFlags([962, 29, -340], [1002, 10, -314], 15, { sag: 1.2, offset: 3 });

    // Rani Pokhari: the Queen's Pond
    const rp = groupAt(820, 0, -400, 0);
    const pondMat = new THREE.MeshStandardMaterial({ color: 0x466f80, roughness: 0.16, metalness: 0.38 });
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(112, 78), pondMat); pond.rotation.x = -Math.PI / 2; pond.position.y = 0.07; rp.add(pond);
    // brick banks
    b(rp, 130, 1.9, 3.2, S.redBrick, 0, 0.95, -42.4); b(rp, 130, 1.9, 3.2, S.redBrick, 0, 0.95, 42.4);
    b(rp, 3.2, 1.9, 84, S.redBrick, -63.6, 0.95, 0); b(rp, 3.2, 1.9, 84, S.redBrick, 63.6, 0.95, 0);
    for (const sx of [-64, 64]) for (const sz of [-43, 43]) { b(rp, 4.6, 2.7, 4.6, S.cream, sx, 1.35, sz); co(rp, 3.2, 1.6, S.darkRoof, sx, 2.7, sz, 4, Math.PI / 4); cy(rp, 0.14, 0.25, 0.9, S.gold, sx, 4.8, sz, 8); }
    // central island and white temple
    cy(rp, 15.5, 16.5, 1.1, S.stone, 0, 0.55, 0, 28);
    cy(rp, 12.4, 13.2, 0.8, S.cream, 0, 1.45, 0, 28);
    b(rp, 13.5, 1.0, 13.5, S.white, 0, 2.4, 0); b(rp, 10.5, 1.0, 10.5, S.plaster, 0, 3.3, 0);
    b(rp, 7.6, 5.8, 7.6, S.white, 0, 6.7, 0);
    for (const dx of [-3.4, 3.4]) for (const dz of [-3.4, 3.4]) { cy(rp, 0.34, 0.4, 5.8, S.cream, dx, 6.7, dz, 10); }
    b(rp, 9.0, 0.45, 9.0, S.cream, 0, 9.8, 0);
    b(rp, 6.2, 2.5, 6.2, S.white, 0, 11.2, 0);
    b(rp, 7.0, 0.4, 7.0, S.plaster, 0, 12.65, 0);
    b(rp, 4.4, 2.1, 4.4, S.white, 0, 13.9, 0);
    b(rp, 5.2, 0.35, 5.2, S.plaster, 0, 15.12, 0);
    co(rp, 3.6, 4.2, S.white, 0, 15.3, 0, 4, Math.PI / 4);
    cy(rp, 0.14, 0.26, 1.2, S.gold, 0, 19.9, 0, 8); co(rp, 0.24, 1.4, S.gold, 0, 20.4, 0, 8);
    for (const sx of [-10.5, 10.5]) for (const sz of [-10.5, 10.5]) { b(rp, 1.9, 2.5, 1.9, S.white, sx, 3.3, sz); co(rp, 1.6, 1.6, S.white, sx, 4.55, sz, 4, Math.PI / 4); cy(rp, 0.08, 0.14, 0.7, S.gold, sx, 6.45, sz, 6); }
    // bridge from the west bank to the island
    b(rp, 38, 0.38, 3.6, S.cream, -42, 0.86, 0);
    for (const sz of [-1.75, 1.75]) { b(rp, 38, 0.75, 0.2, S.cream, -42, 1.45, sz); for (let k = 0; k < 8; k++) b(rp, 0.32, 1.2, 0.32, S.plaster, -59 + k * 4.9, 1.25, sz); }
    colliderAt(820, -400, 44.5, 'pond');
    addFlags([820, 20.8, -400], [840, 8.5, -386], 12, { sag: 1.1, offset: 0 }); addFlags([820, 20.8, -400], [800, 8.5, -386], 12, { sag: 1.1, offset: 2 });
    addTree(752, -454, 1.05); addTree(890, -452, 1.05); addBench(746, -360, 1.5); addTree(896, -350, 0.95);
    signPlane(landmarkRoot, 'रानी पोखरी', 735, 3.2, -330, 0.6, { w: 3.8, h: 0.8, bg: '#2e2924', fg: '#f2e7cd', bright: 0.5 });

    // Garden of Dreams
    const gd = groupAt(788, 0, -1130, 0);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(56, 36), grassMat); lawn.rotation.x = -Math.PI / 2; lawn.position.set(0, 0.065, 0); lawn.receiveShadow = true; gd.add(lawn);
    // paths
    b(gd, 4.2, 0.06, 35, S.cream, 0, 0.09, 0); b(gd, 45, 0.06, 3.2, S.cream, 0, 0.09, -4); b(gd, 4.2, 0.06, 34, S.cream, -14, 0.09, 0.5);
    // perimeter wall
    b(gd, 57, 1.25, 0.8, S.brick, 0, 0.62, -18); b(gd, 0.8, 1.25, 36, S.brick, -28, 0.62, 0); b(gd, 0.8, 1.25, 36, S.brick, 28, 0.62, 0);
    b(gd, 25.5, 1.25, 0.8, S.brick, -15.25, 0.62, 18); b(gd, 25.5, 1.25, 0.8, S.brick, 15.25, 0.62, 18);
    for (const sx of [-3.2, 3.2]) { b(gd, 1.3, 3.4, 1.3, S.cream, sx, 1.7, 18.2); b(gd, 1.7, 0.35, 1.7, S.gold, sx, 3.55, 18.2); }
    b(gd, 8.6, 0.7, 0.9, S.darkWood, 0, 3.85, 18.2); b(gd, 8.9, 0.25, 1.2, S.gold, 0, 4.3, 18.2);
    signPlane(gd, 'GARDEN OF DREAMS', 0, 3.9, 18.72, 0, { w: 7.2, h: 0.68, bg: '#2f4a34', fg: '#fff0c9', border: '#e2bb60', bright: 0.9 });
    co(gd, 2.4, 1.25, S.darkRoof, 0, 4.4, 18.2, 4, Math.PI / 4).scale.z = 0.35;
    // white pavilion
    const pav = groupAt(788 + 10, 0, -1130 - 4, 0);
    b(pav, 12.5, 0.5, 9.2, S.stone, 0, 0.3, 0); b(pav, 11, 0.55, 8.0, S.cream, 0, 0.8, 0);
    for (const ox of [-4.2, -1.4, 1.4, 4.2]) for (const oz of [-2.7, 2.7]) { cy(pav, 0.28, 0.34, 4.2, S.white, ox, 3.1, oz, 10); b(pav, 0.9, 0.3, 0.9, S.stone, ox, 1.2, oz); b(pav, 0.8, 0.3, 0.8, S.cream, ox, 5.2, oz); }
    b(pav, 10.4, 0.65, 7.4, S.cream, 0, 5.55, 0); b(pav, 11.2, 0.24, 8.2, S.gold, 0, 5.96, 0);
    co(pav, 5.6, 2.7, S.cream, 0, 6.1, 0, 4, Math.PI / 4).scale.z = 0.72;
    cy(pav, 0.08, 0.16, 0.9, S.gold, 0, 9.2, 0, 8);
    colliders.addBox(798, -1134, 5.9, 4.3, 0, { tag: 'pavilion' });
    // lily pond
    const lily = new THREE.Mesh(new THREE.CircleGeometry(4.6, 28), new THREE.MeshStandardMaterial({ color: 0x3e6f78, roughness: 0.14, metalness: 0.35 })); lily.rotation.x = -Math.PI / 2; lily.position.set(-12, 0.075, -9); gd.add(lily);
    to(gd, 4.85, 0.3, S.stone, -12, 0.18, -9);
    for (let i = 0; i < 8; i++) { const a = i * 2.3; const m = sp(gd, 0.34, S.leaf, -12 + Math.cos(a) * 2.6, 0.13, -9 + Math.sin(a) * 2.2, 8, 4, Math.PI / 2); m.scale.y = 0.12; }
    // flower beds in purple, red and yellow
    for (const [fx, fz, mat] of [[-20, 8, S.flowerRed], [-17, 11, S.flowerYellow], [18, 9, S.flowerPurple], [21, 12, S.flowerRed], [-2, -14, S.flowerYellow], [2, -14.5, S.flowerPurple], [-23, -11, S.flowerRed], [22, -12, S.flowerYellow]]) {
      b(gd, 4.2, 0.32, 2.0, S.leaf, fx, 0.2, fz);
      for (let i = 0; i < 7; i++) sp(gd, 0.2 + (i % 3) * 0.05, mat, fx - 1.6 + i * 0.53, 0.48 + (i % 2) * 0.1, fz + Math.sin(i * 2.1) * 0.6, 7, 5);
    }
    addTree(765, -1146, 1.15); addTree(821, -1144, 1.2); addTree(821, -1122, 1.0); addTree(769, -1122, 0.95); addTree(790, -1146, 0.9);
    addBench(775, -1114, 0.25); addBench(805, -1141, Math.PI + 0.15); addBench(765, -1133, Math.PI / 2);
    addPigeons(791, -1126, 14, 11);

    // Maitighar Mandala, flag and round garden
    const mt = groupAt(1318, 0, 1077, 0);
    cy(mt, 11.6, 11.6, 0.16, S.stone, 0, 0.08, 0, 36);
    cy(mt, 8.4, 8.4, 0.12, S.green, 0, 0.17, 0, 32);
    cy(mt, 0.25, 0.42, 27, S.cream, 0, 13.6, 0, 12);
    sp(mt, 0.45, S.gold, 0, 27.2, 0, 10, 8);
    const flagMat = new THREE.MeshBasicMaterial({ map: nepalFlagTex, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, toneMapped: false });
    const nf = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 11.4), flagMat); nf.position.set(4.7, 21.3, 0.05); nf.rotation.y = 0.18; mt.add(nf);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; sp(mt, 0.26 + (i % 3) * 0.05, i % 3 === 0 ? S.flowerRed : i % 3 === 1 ? S.flowerYellow : S.flowerPurple, Math.cos(a) * 9.6, 0.42, Math.sin(a) * 9.6, 7, 5); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3, px = Math.cos(a) * 12.2, pz = Math.sin(a) * 12.2; cy(mt, 0.06, 0.09, 3.0, S.cream, px, 1.5, pz, 6); addFlags([1318, 26.5, 1077], [1318 + px, 2.9, 1077 + pz], 14, { sag: 1.4, offset: i }); }
    colliderAt(1318, 1077, 1.3, 'pole'); addBench(1318 + 9.5, 1077 + 4, 1.2);
    signPlane(mt, 'माइतीघर मण्डला', 0, 1.3, 11.75, 0, { w: 4.4, h: 0.65, bg: '#2e2924', fg: '#f2e7cd', bright: 0.5 });

    // Narayanhiti Palace and its gate
    ornateBlock({ x: 1142, z: -1162, w: 110, d: 38, h: 17, ry: -Math.PI / 2, wall: S.cream, rows: 2, cols: 13, colsFront: 10, trim: S.plaster, plinth: 1.0, roof: 'flat' });
    // low compound wall with gold railings
    b(landmarkRoot, 1.2, 3.0, 212, S.cream, 1090, 1.5, -1168); b(landmarkRoot, 1.2, 3.0, 110, S.cream, 1158, 1.5, -1040);
    b(landmarkRoot, 112, 0.3, 1.2, S.plaster, 1120, 3.1, -1040);
    archGate({ x: 1056, z: -1014, ry: Math.atan2(-35, -55), span: 9.6, h: 6.0, text: 'NARAYANHITI', np: 'नारायणहिटी', pillarMat: S.cream, beamMat: S.plaster, tileMat: S.goldRoof, bg: '#e8ddc9', fg: '#38271a', signW: 7.4, pillarW: 1.35 });
    b(landmarkRoot, 34, 2.8, 1.0, S.cream, 1090, 1.4, -1040);
    addFlags([1056, 11.5, -1014], [1098, 8.5, -1034], 14, { sag: 1.1, offset: 1 }); addTree(1074, -1004, 1.0); addTree(1030, -1008, 0.9); addTree(1220, -1270, 1.2); addTree(1218, -1055, 1.1);

    // Singha Durbar
    ornateBlock({ x: 1640, z: 726, w: 128, d: 36, h: 17, ry: Math.PI, wall: S.cream, rows: 2, cols: 15, colsFront: 12, trim: S.plaster, plinth: 1.1, roof: 'flat' });
    cy(landmarkRoot, 5.2, 5.6, 2.6, S.cream, 1640, 19.7, 726, 20); sp(landmarkRoot, 6.0, S.cream, 1640, 20.8, 726, 22, 12, Math.PI / 2); cy(landmarkRoot, 0.2, 0.45, 2.2, S.gold, 1640, 26.5, 726, 8); co(landmarkRoot, 0.28, 2.6, S.gold, 1640, 27.4, 726, 8);
    archGate({ x: 1462, z: 644, ry: Math.atan2(165, 30), span: 13.0, h: 7.8, text: 'SINGHA DURBAR', np: 'सिंहदरबार', pillarMat: S.cream, beamMat: S.plaster, tileMat: S.goldRoof, bg: '#e9dec9', fg: '#38271a', signW: 9.6, pillarW: 1.6 });
    addFlags([1462, 14, 644], [1498, 8.5, 668], 16, { sag: 1.2, offset: 2 }); addFlags([1462, 14, 644], [1510, 8.5, 620], 16, { sag: 1.3, offset: 4 });
    addTree(1510, 602, 1.05); addTree(1555, 668, 1.1); addTree(1732, 650, 1.15); addTree(1740, 770, 1.2); addTree(1545, 805, 1.0); addBench(1488, 672, 0.8);

    // Naxal Bhagwati
    pagoda({ x: 2142, z: -913, levels: 3, baseW: 6.2, bodyH: 2.2, roofH: 1.6, wallMat: S.plaster, roofMat: S.terracotta, plinth: 1.55, finial: 1.0 });
    addFlags([2142, 18.3, -913], [2178, 9.5, -904], 14, { sag: 1.0, offset: 1 }); addFlags([2142, 18.3, -913], [2164, 9.5, -947], 13, { sag: 1.0, offset: 3 });
    addTree(2122, -933, 1.15); addTree(2182, -950, 0.95); addStall(2184, -918, 1.4, 2); addAnimal('dog', 2150, -902, 0.6); addBench(2120, -900, 0.5);
  }

  // ---------- 4a. Swayambhu hill, stairs and Golden Buddhas ----------
  {
    const topY = H(-1636, -1189);
    const swTop = groupAt(-1636, topY, -1189, 0);
    const plateau = new THREE.Mesh(new THREE.CircleGeometry(43, 40), new THREE.MeshStandardMaterial({ map: canvasTexture(makeGrassTexture().image, 8, 8), color: 0xe3d6c2, roughness: 0.96 }));
    plateau.rotation.x = -Math.PI / 2; plateau.position.set(-1636, topY + 0.05, -1189); plateau.receiveShadow = true; landmarkRoot.add(plateau);
    // main stupa with gilded spire
    stupaSmall({ x: -1636, z: -1189, y: topY, s: 1.12, baseMat: S.cream, domeMat: S.white, spireMat: S.brightGold });
    // eight grand flag poles and extra strings from the spire
    const swApex = [ -1636, topY + 21.8, -1189 ];
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + k * Math.PI / 4, r = 35 + (k % 2) * 3, px = -1636 + Math.cos(a) * r, pz = -1189 + Math.sin(a) * r;
      const py = H(px, pz);
      cy(swTop, 0.08, 0.14, 10.5, S.darkWood, px + 1636, py - topY + 5.25, pz + 1189, 6);
      addFlags(swApex, [px, py + 10.2, pz], 30, { sag: 2.0, offset: k + 1, width: 0.72, height: 0.62 });
      if (k % 2 === 0) cy(swTop, 0.3, 0.38, 0.5, S.gold, px + 1636, py - topY + 10.6, pz + 1189, 8);
    }
    // small shrines and a gilded Buddha around the terrace
    pagoda({ x: -1662, z: -1212, y: topY, levels: 2, baseW: 3.6, bodyH: 1.8, roofH: 1.3, wallMat: S.plaster, roofMat: S.goldRoof, plinth: 0.9, finial: 0.75 });
    pagoda({ x: -1608, z: -1222, y: topY, levels: 2, baseW: 3.3, bodyH: 1.7, roofH: 1.2, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 0.85, finial: 0.7 });
    const gb = groupAt(-1676, topY, -1162, 0.5);
    b(gb, 0.04, 0.01, 0.04, S.gold, 0, 0, 0);
    cy(gb, 1.15, 1.45, 0.65, S.stone, 0, 0.33, 0, 16); cy(gb, 0.95, 1.1, 0.35, S.brightGold, 0, 0.82, 0, 14);
    const gbb = sp(gb, 0.9, S.brightGold, 0, 1.8, 0, 14, 10); gbb.scale.set(1.0, 1.2, 0.78); const gbh = sp(gb, 0.42, S.brightGold, 0, 2.85, 0, 12, 8);
    colliderAt(-1676, -1162, 1.5, 'shrine');
    addTree(-1684, -1158, 0.85); addTree(-1578, -1170, 0.9); addTree(-1610, -1150 + 0, 0.0);
    addPigeons(-1636, -1189, 20, 20); addBench(-1602, -1158, 1.2); addBench(-1670, -1206, -0.4);
    addFlags(swApex, [-1592, topY + 9, -1184], 16, { sag: 1.0, offset: 2 });

    // The 365-step stairway (modelled as a long sequence of stone steps).
    const path = [[-1381, -1132], [-1450, -1136], [-1510, -1158], [-1565, -1174], [-1605, -1185], [-1636, -1189]];
    const stairGroup = groupAt(0, 0, 0, 0);
    let carry = 0; const stepLen = 3.3;
    const stepAt = [];
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
      const ry = Math.atan2(ux, uz);
      let d = carry;
      while (d < len) {
        const cx = ax + ux * d, cz = az + uz * d, yy = H(cx, cz);
        b(stairGroup, 5.0, 2.0, stepLen + 0.25, i % 2 ? S.cream : S.plaster, cx, yy - 0.83, cz, ry);
        b(stairGroup, 0.5, 1.1, stepLen + 0.25, S.stone, wx(cx, 2.85, 0, ry), yy + 0.55, wz(cz, 2.85, 0, ry), ry);
        b(stairGroup, 0.5, 1.1, stepLen + 0.25, S.stone, wx(cx, -2.85, 0, ry), yy + 0.55, wz(cz, -2.85, 0, ry), ry);
        stepAt.push({ x: cx, z: cz, y: yy, ry });
        d += stepLen;
      }
      carry = d - len;
    }
    // flag poles and strings beside the stairway
    const stairPoles = [];
    for (let i = 0; i < stepAt.length; i += 11) {
      const st = stepAt[i];
      const side = (i / 11) % 2 ? 1 : -1;
      const px = wx(st.x, side * 5.6, 0, st.ry), pz = wz(st.z, side * 5.6, 0, st.ry), py = H(px, pz);
      cy(stairGroup, 0.07, 0.12, 9.0, S.darkWood, px, py + 4.5, pz, 6);
      stairPoles.push([px, py + 8.9, pz]);
    }
    for (let i = 0; i < stairPoles.length - 1; i++) addFlags(stairPoles[i], stairPoles[i + 1], 22, { sag: 2.2, offset: i % 5, width: 0.66, height: 0.56 });
    // gate and signs at the foot of the hill
    archGate({ x: -1355, z: -1166, ry: Math.atan2(-131, 168), span: 11.2, h: 6.6, text: 'SWAYAMBHUNATH', np: 'स्वयम्भू', pillarMat: S.redBrick, beamMat: S.darkWood, tileMat: S.terracotta, bg: '#6e2019', fg: '#ffe8b8', signW: 8.6 });
    signPlane(landmarkRoot, '३६५ सिँढी · 365 STEPS', -1372, 3.4, -1118, 0.5, { w: 4.4, h: 0.72, bg: '#3b2518', fg: '#f2dcae', bright: 0.6 });
    addTree(-1398, -1110, 1.05); addTree(-1336, -1142, 0.95); addStall(-1370, -1147, 0.7, 3);
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.swayambhu = { apex: swApex };

    // Golden Buddhas at the foot of the hill
    const bp = groupAt(-2283, 0, -1340, 0);
    for (const ox of [-19, 0, 19]) {
      b(bp, 7.0, 1.3, 7.0, S.stone, ox, 0.65, 0);
      b(bp, 6.2, 0.35, 6.2, S.redBrick, ox, 1.42, 0);
      cy(bp, 3.5, 3.9, 0.9, S.brightGold, ox, 2.05, 0, 20);
      to(bp, 3.35, 0.2, S.gold, ox, 2.55, 0);
      const body = sp(bp, 1, S.brightGold, ox, 5.15, 0, 20, 14); body.scale.set(3.15, 2.8, 2.05);
      const chest = sp(bp, 1, S.brightGold, ox, 6.65, 0.1, 18, 12); chest.scale.set(2.05, 2.35, 1.45);
      for (const sx of [-1, 1]) { const knee = sp(bp, 1, S.brightGold, ox + sx * 1.75, 3.5, 1.35, 14, 10); knee.scale.set(1.6, 0.95, 1.4); const arm = sp(bp, 0.72, S.brightGold, ox + sx * 1.65, 5.15, 0.95, 12, 8); arm.scale.set(0.8, 1.45, 0.8); }
      sp(bp, 1, S.brightGold, ox, 4.2, 1.85, 14, 10).scale.set(1.75, 0.55, 1.0);
      const head = sp(bp, 1.52, S.brightGold, ox, 8.7, 0.25, 18, 14, Math.PI);
      sp(bp, 0.72, S.brightGold, ox, 10.15, 0.2, 12, 8, Math.PI);
      for (const sx of [-1, 1]) { b(bp, 0.34, 1.55, 0.5, S.brightGold, ox + sx * 1.55, 8.45, 0.1); }
      to(bp, 2.75, 0.22, S.gold, ox, 9.0, -1.25, 0, 0);
      for (let k = 0; k < 9; k++) to(bp, 3.15 - k * 0.05, 0.06, S.gold, ox, 9.0, -1.45, 0, 0).rotation.z = k * 0.5;
      colliderAt(-2283 + ox, -1340, 3.95, 'statue');
    }
    const ap = [-2283, 12.5, -1340];
    for (let k = 0; k < 5; k++) {
      const px = -2318 + k * 17.5, pz = -1318 + (k % 2) * 2;
      cy(bp, 0.07, 0.11, 5.4, S.darkWood, px + 2283, 2.7, pz + 1340, 7);
      addFlags(ap, [px, 5.3, pz], 15 + k, { sag: 1.4, offset: k, width: 0.7, height: 0.6 });
    }
    signPlane(landmarkRoot, 'बुद्ध पार्क · BUDDHA PARK', -2283, 3.3, -1318.5, 0, { w: 6.4, h: 0.76, bg: '#4d2c12', fg: '#ffe4a3', border: '#e2b34c', bright: 0.65 });
    for (const px of [-2306, -2260]) co(landmarkRoot, 0.16, 1.0, S.gold, px, 2.5, -1319, 7);
    addTree(-2318, -1364, 1.1); addTree(-2252, -1362, 1.0); addTree(-2266, -1312, 0.85); addBench(-2308, -1314, 0.15); addBench(-2258, -1314, 0.15);
    addHotspot('view', -2283, -1318, 7, 'Golden Buddhas');
  }

  // ---------- 4b. Patan: Durbar Square, Golden Temple, Kumbheshwar, Mahabouddha ----------
  {
    // Patan Dhoka, the old gate into the city
    archGate({ x: 1138, z: 2532, ry: Math.atan2(160, 180), span: 11.8, h: 7.0, text: 'PATAN DHOKA', np: 'पाटन ढोका', pillarMat: S.redBrick, beamMat: S.darkWood, tileMat: S.terracotta, bg: '#7e231b', fg: '#ffe8b5', signW: 8.6, pillarW: 1.5 });
    addFlags([1138, 12.5, 2532], [1100, 8.5, 2498], 15, { sag: 1.2, offset: 1 }); addFlags([1138, 12.5, 2532], [1102, 8.5, 2560], 15, { sag: 1.2, offset: 3 });
    addTree(1118, 2511, 1.0); addTree(1182, 2532, 0.95); addStall(1162, 2512, -0.4, 2); addAnimal('dog', 1120, 2555, 0.7); addBench(1116, 2575, 1.2);

    // Krishna Mandir, the carved stone shikhara
    const kr = groupAt(1768, 0, 3428, 0);
    b(kr, 15.6, 0.72, 15.6, S.darkStone, 0, 0.36, 0);
    b(kr, 13.6, 0.66, 13.6, S.stone, 0, 1.05, 0);
    b(kr, 11.8, 0.66, 11.8, S.darkStone, 0, 1.71, 0);
    let cur = 2.04;
    const tiers = [[8.9, 3.45], [7.0, 3.05], [5.25, 2.8]];
    for (let ti = 0; ti < tiers.length; ti++) {
      const [w, bh] = tiers[ti];
      b(kr, w + 2.0, 0.34, w + 2.0, S.stone, 0, cur + 0.17, 0);
      cur += 0.34;
      b(kr, w - 1.9, bh - 0.2, w - 1.9, S.darkStone, 0, cur + (bh - 0.2) / 2, 0);
      // carved colonnade: five columns on each face
      const n = ti === 2 ? 3 : 5;
      for (let k = 0; k < n; k++) {
        const p0 = -w / 2 + 0.32 + k * ((w - 0.64) / (n - 1));
        for (const s of [-1, 1]) {
          cy(kr, 0.24, 0.28, bh - 0.25, S.stone, p0, cur + (bh - 0.25) / 2, s * (w / 2 - 0.25), 8);
          cy(kr, 0.24, 0.28, bh - 0.25, S.stone, s * (w / 2 - 0.25), cur + (bh - 0.25) / 2, p0, 8);
        }
      }
      // lintel and carved bands
      b(kr, w + 1.3, 0.42, w + 1.3, S.stone, 0, cur + bh - 0.05, 0);
      b(kr, w + 1.55, 0.18, w + 1.55, S.darkStone, 0, cur + bh - 0.32, 0);
      for (let k = -2; k <= 2; k++) { b(kr, 0.34, 0.55, 0.14, S.gold, k * w * 0.17, cur + bh - 0.9, w / 2 + 0.13); }
      // dark doorway/niche
      b(kr, 1.25, Math.min(1.9, bh * 0.6), 0.14, S.black, 0, cur + Math.min(1.9, bh * 0.6) / 2, w / 2 + 0.08);
      cur += bh + 0.12;
    }
    b(kr, 6.9, 0.35, 6.9, S.stone, 0, cur + 0.17, 0); cur += 0.35;
    co(kr, 4.9, 3.6, S.darkStone, 0, cur, 0, 4, Math.PI / 4);
    b(kr, 1.25, 1.2, 1.25, S.stone, 0, cur + 3.25, 0);
    cy(kr, 0.16, 0.3, 1.15, S.gold, 0, cur + 4.2, 0, 8);
    for (let k = 0; k < 3; k++) to(kr, 0.62 - k * 0.12, 0.11, S.gold, 0, cur + 3.95 + k * 0.38, 0);
    co(kr, 0.26, 1.5, S.gold, 0, cur + 4.7, 0, 8);
    const krishnaApex = cur + 6.3;
    colliderAt(1768, 3428, 8.7, 'temple');

    // Other temples of Patan Durbar Square
    pagoda({ x: 1838, z: 3438, levels: 3, baseW: 6.8, bodyH: 2.35, roofH: 1.65, wallMat: S.stone, roofMat: S.terracotta, plinth: 1.55, finial: 1.05 });
    pagoda({ x: 1740, z: 3410, levels: 3, baseW: 6.0, bodyH: 2.2, roofH: 1.55, wallMat: S.plaster, roofMat: S.terracotta, plinth: 1.4 });
    pagoda({ x: 1826, z: 3398, levels: 3, baseW: 5.8, bodyH: 2.15, roofH: 1.5, wallMat: S.darkWood, roofMat: S.terracotta, plinth: 1.4 });
    pagoda({ x: 1742, z: 3462, levels: 2, baseW: 5.2, bodyH: 2.15, roofH: 1.5, wallMat: S.plaster, roofMat: S.goldRoof, plinth: 1.35, finial: 0.9 });
    // Patan palace wing on the east side
    ornateBlock({ x: 1878, z: 3435, w: 104, d: 18, h: 13, ry: -Math.PI / 2, wall: S.redBrick, rows: 2, cols: 12, roof: 'flat', plinth: 0.8, trim: S.darkWood });
    // Garuda pillar
    const pillar = groupAt(1727, 0, 3444, 0);
    b(pillar, 3.0, 1.2, 3.0, S.stone, 0, 0.6, 0); b(pillar, 2.2, 0.5, 2.2, S.darkStone, 0, 1.45, 0);
    cy(pillar, 0.26, 0.38, 8.4, S.stone, 0, 5.9, 0, 10); b(pillar, 1.2, 0.45, 1.2, S.stone, 0, 10.2, 0);
    const gar = groupAt(1727, 10.4, 3444, 0);
    sp(gar, 0.72, S.brightGold, 0, 0.9, 0, 12, 8).scale.set(0.9, 1.25, 0.75); sp(gar, 0.46, S.brightGold, 0, 1.95, 0.05, 10, 8, Math.PI);
    co(gar, 0.25, 0.85, S.gold, 0, 2.15, 0.05, 6, 0); to(gar, 0.95, 0.11, S.gold, 0, 1.9, -0.45, 0, 0);
    colliderAt(1727, 3444, 1.5, 'pillar');
    // great Taleju bell on its frame
    const bell = groupAt(1822, 0, 3414, 0.2);
    b(bell, 4.2, 0.45, 1.8, S.stone, 0, 0.22, 0);
    for (const sx of [-1.55, 1.55]) { b(bell, 0.34, 4.7, 0.34, S.darkWood, sx, 2.5, 0); co(bell, 0.34, 0.7, S.gold, sx, 4.85, 0, 4, Math.PI / 4); }
    b(bell, 4.5, 0.38, 0.55, S.darkWood, 0, 4.95, 0); b(bell, 4.7, 0.16, 0.7, S.gold, 0, 5.22, 0);
    cy(bell, 0.14, 0.14, 0.8, S.darkWood, 0, 4.45, 0, 8); co(bell, 0.95, 1.65, S.brass, 0, 2.8, 0, 14, 0); sp(bell, 0.34, S.gold, 0, 2.65, 0, 10, 7);
    b(bell, 0.5, 0.65, 0.2, S.darkWood, 0, 4.3, 0);
    colliderAt(1822, 3414, 1.9, 'bell');
    addHotspot('bell', 1822, 3414, 5.5, 'Ring the bell', { y: 3.2 });

    // life in the square
    addStall(1712, 3438, 0.5, 1); addStall(1848, 3366, -0.3, 4); addStall(1746, 3356, 1.3, 0); addStall(1854, 3474, -1.4, 2);
    addFlags([1768, krishnaApex, 3428], [1838, 18.5, 3438], 12, { sag: 1.0, offset: 0 });
    addFlags([1768, krishnaApex, 3428], [1740, 17.5, 3410], 10, { sag: 0.8, offset: 2 });
    addFlags([1768, krishnaApex, 3428], [1712, 10, 3360], 20, { sag: 1.8, offset: 3 });
    addFlags([1838, 20, 3438], [1870, 12, 3488], 18, { sag: 1.4, offset: 4 });
    addTree(1710, 3374, 1.15); addTree(1848, 3498, 1.05); addTree(1700, 3472, 0.95);
    addBench(1722, 3480, 0.2); addBench(1856, 3456, -1.2); addBench(1798, 3360, 0.05);
    addPigeons(1780, 3408, 30, 18); addPigeons(1738, 3432, 14, 10);
    addAnimal('cow', 1852, 3484, 1.8); addAnimal('dog', 1730, 3388, 0.4);
    signPlane(landmarkRoot, 'पाटन दरबार क्षेत्र', 1706, 4.5, 3324, 0.78, { w: 6.0, h: 0.9, bg: '#3a2418', fg: '#f2dcae', bright: 0.6 });
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.patan = { apex: [1768, krishnaApex, 3428] };

    // Golden Temple (Kwa Bahal)
    const gt = groupAt(1718, 0, 3228, 0);
    b(gt, 20, 0.5, 17, S.stone, 0, 0.25, 0); b(gt, 16.5, 0.45, 13.5, S.darkStone, 0, 0.72, 0);
    b(gt, 12.5, 7.0, 8.0, S.redBrick, 0, 4.45, -1.2);
    b(gt, 11.6, 6.0, 0.55, S.brightGold, 0, 4.35, 2.95);
    for (const sx of [-5.2, -2.6, 0, 2.6, 5.2]) { cy(gt, 0.28, 0.32, 5.7, S.brightGold, sx, 4.35, 3.35, 10); cy(gt, 0.42, 0.42, 0.35, S.gold, sx, 1.35, 3.35, 10); cy(gt, 0.32, 0.32, 0.4, S.gold, sx, 7.3, 3.35, 10); }
    b(gt, 11.8, 0.65, 0.7, S.gold, 0, 7.55, 3.3);
    for (const sx of [-3.3, 0, 3.3]) { b(gt, 2.0, 4.2, 0.25, S.darkWood, sx, 3.2, 3.28); b(gt, 1.4, 3.5, 0.3, S.wood, sx, 3.0, 3.32); b(gt, 1.7, 0.32, 0.36, S.gold, sx, 5.5, 3.35); }
    // triple gilded roof
    b(gt, 14.6, 0.45, 10.0, S.gold, 0, 8.15, -1.1);
    co(gt, 8.6, 3.0, S.goldRoof, 0, 8.35, -1.1, 4, Math.PI / 4).scale.z = 0.7;
    b(gt, 5.2, 3.0, 4.8, S.gold, 0, 13.2, -1.1); co(gt, 4.6, 2.4, S.goldRoof, 0, 14.7, -1.1, 4, Math.PI / 4);
    cy(gt, 0.16, 0.3, 1.4, S.gold, 0, 17.7, -1.1, 8); co(gt, 0.24, 1.5, S.gold, 0, 18.3, -1.1, 8);
    for (const [sx, sz] of [[-8.5, -6.5], [8.5, -6.5], [-8.5, 6.2], [8.5, 6.2]]) b(gt, 1.0, 3.4, 1.0, S.redBrick, sx, 1.7, sz);
    colliders.addBox(1718, 3228, 9.0, 8.0, 0, { tag: 'temple' });
    signPlane(gt, 'हिरण्यवर्ण महाविहार', 0, 8.15, 3.95, 0, { w: 7.0, h: 0.72, bg: '#3a2418', fg: '#ffe6ae', border: '#e2b34c', bright: 0.8 });
    addFlags([1718, 19.9, 3227], [1744, 9.5, 3244], 12, { sag: 1.0, offset: 0 }); addFlags([1718, 19.9, 3227], [1694, 9.5, 3240], 12, { sag: 1.0, offset: 2 });
    addTree(1694, 3212, 0.95); addPigeons(1732, 3240, 12, 9); addStall(1748, 3249, 2.6, 3);

    // Kumbheshwar, the five-roofed temple
    const kum = pagoda({ x: 1876, z: 3105, levels: 5, baseW: 7.0, bodyH: 2.15, roofH: 1.5, wallMat: S.plaster, roofMat: S.terracotta, plinth: 1.9, finial: 1.1 });
    for (const sx of [-7, 7]) for (const sz of [-6, 6]) b(landmarkRoot, 0.8, 4.6, 0.8, S.redBrick, 1876 + sx, 2.3, 3105 + sz);
    addFlags([1876, kum.apexY, 3105], [1905, 9.5, 3082], 15, { sag: 1.1, offset: 1 }); addFlags([1876, kum.apexY, 3105], [1896, 9.5, 3128], 15, { sag: 1.1, offset: 3 });
    addFlags([1876, kum.apexY, 3105], [1846, 9.5, 3122], 14, { sag: 1.2, offset: 0 });
    addTree(1898, 3078, 1.1); addTree(1848, 3128, 1.0); addStall(1900, 3114, -1.2, 1); addBench(1852, 3076, 0.6); addPigeons(1872, 3090, 12, 11);
    signPlane(landmarkRoot, 'कुम्भेश्वर', 1860, 4.2, 3084, 0.6, { w: 4.0, h: 0.8, bg: '#3a2418', fg: '#f2dcae', bright: 0.55 });

    // Rato Machhindranath and its festival chariot
    const rato = pagoda({ x: 1558, z: 3736, levels: 3, baseW: 7.2, bodyH: 2.35, roofH: 1.65, wallMat: S.redBrick, roofMat: S.terracotta, plinth: 1.6, finial: 1.05 });
    const cm = groupAt(1592, 0, 3758, 0.25);
    b(cm, 6.2, 0.45, 4.4, S.redBrick, 0, 1.45, 0);
    for (const sx of [-2.2, 2.2]) for (const sz of [-1.9, 1.9]) { const wh = cy(cm, 1.55, 1.55, 0.3, S.wood, sx, 1.55, sz, 18); wh.rotation.x = Math.PI / 2; const rim = to(cm, 1.5, 0.16, S.gold, sx, 1.55, sz, 0); for (let k = 0; k < 4; k++) { const sp1 = b(cm, 0.14, 2.8, 0.14, S.darkWood, sx, 1.55, sz); sp1.rotation.z = k * Math.PI / 4; } }
    for (const sx of [-2.5, 2.5]) for (const sz of [-1.6, 1.6]) { cy(cm, 0.16, 0.2, 4.6, S.darkWood, sx, 3.95, sz, 8); }
    b(cm, 6.0, 0.5, 4.2, S.terracotta, 0, 6.3, 0); co(cm, 4.0, 2.7, S.redRoof, 0, 6.6, 0, 4, Math.PI / 4).scale.z = 0.75;
    b(cm, 3.0, 2.2, 2.6, S.gold, 0, 10.0, 0); co(cm, 2.7, 2.1, S.goldRoof, 0, 11.1, 0, 4, Math.PI / 4);
    cy(cm, 0.14, 0.26, 1.1, S.gold, 0, 13.4, 0, 8); co(cm, 0.22, 1.3, S.gold, 0, 13.95, 0, 8);
    colliders.addBox(1592, 3758, 3.4, 2.6, 0.25, { tag: 'chariot' });
    addStall(1538, 3754, 0.4, 0); addStall(1610, 3718, -0.6, 4);
    addFlags([1558, rato.apexY, 3736], [1592, 14.5, 3758], 10, { sag: 0.8, offset: 1 }); addFlags([1558, rato.apexY, 3736], [1526, 10, 3762], 14, { sag: 1.2, offset: 3 });
    addTree(1530, 3718, 1.0); addTree(1620, 3740, 0.95); addBench(1544, 3772, 0.2); addPigeons(1568, 3724, 14, 12);
    signPlane(landmarkRoot, 'रातो मच्छिन्द्रनाथ', 1560, 4.8, 3745, 0.45, { w: 5.4, h: 0.8, bg: '#3a2418', fg: '#f2dcae', bright: 0.55 });

    // Mahabouddha, the terracotta tower
    const mb = groupAt(1978, 0, 3928, 0);
    b(mb, 11.5, 1.0, 11.5, S.stone, 0, 0.5, 0); b(mb, 9.8, 0.7, 9.8, S.darkStone, 0, 1.35, 0);
    let cyx = 1.7; let w = 8.2;
    for (let t = 0; t < 6; t++) {
      const bh = 3.15 - t * 0.14;
      b(mb, w, bh, w, S.redBrick, 0, cyx + bh / 2, 0);
      b(mb, w + 0.55, 0.28, w + 0.55, S.terracotta, 0, cyx + bh + 0.08, 0);
      // corner mini-shikharas and niches on every face
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const cc = co(mb, 0.55, 1.15, S.terracotta, sx * (w / 2 + 0.05), cyx + bh + 0.22, sz * (w / 2 + 0.05), 4, Math.PI / 4); }
      for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) {
        b(mb, 0.74, Math.min(1.45, bh * 0.5), 0.14, S.darkStone, k * w * 0.27, cyx + bh * 0.52, s * (w / 2 + 0.08));
        b(mb, 0.74, Math.min(1.45, bh * 0.5), 0.14, S.darkStone, s * (w / 2 + 0.08), cyx + bh * 0.52, k * w * 0.27);
        b(mb, 0.26, Math.min(0.55, bh * 0.2), 0.2, S.gold, k * w * 0.27, cyx + bh * 0.52, s * (w / 2 + 0.11));
        b(mb, 0.26, Math.min(0.55, bh * 0.2), 0.2, S.gold, s * (w / 2 + 0.11), cyx + bh * 0.52, k * w * 0.27);
      }
      cyx += bh + 0.26; w -= 0.92;
    }
    b(mb, 3.0, 2.0, 3.0, S.terracotta, 0, cyx + 1.0, 0); co(mb, 2.6, 3.4, S.terracotta, 0, cyx + 1.95, 0, 4, Math.PI / 4); cy(mb, 0.12, 0.22, 1.1, S.gold, 0, cyx + 5.9, 0, 8); co(mb, 0.2, 1.4, S.gold, 0, cyx + 6.45, 0, 8);
    colliderAt(1978, 3928, 5.3, 'temple');
    addTree(1952, 3916, 0.9); addTree(2002, 3946, 0.9); addStall(1962, 3912, 0.8, 5); addBench(1962, 3948, 0.3);
    signPlane(landmarkRoot, 'महाबौद्ध', 1978, 3.0, 3920.2, 0, { w: 3.0, h: 0.7, bg: '#3a2418', fg: '#f2dcae', bright: 0.55 });

    // Ashok Stupa, east Patan
    stupaSmall({ x: 2044, z: 3012, s: 0.95, baseMat: S.cream, domeMat: S.white, spireMat: S.gold });
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; b(landmarkRoot, 0.8, 1.8, 0.8, S.redBrick, 2044 + Math.cos(a) * 13.2, 0.9, 3012 + Math.sin(a) * 13.2); }
    addTree(2064, 3030, 1.0); addTree(2018, 3026, 0.95); addBench(2020, 2998, 0.4); addStall(2062, 2998, -0.8, 2); addStall(2020, 2982, 0.4, 4);
    addFlags([2044, 18.5, 3012], [2068, 9, 2992], 14, { sag: 1.2, offset: 1 }); addFlags([2044, 18.5, 3012], [2020, 9, 2990], 14, { sag: 1.2, offset: 3 });
  }

  // ---------- 4c. Pashupatinath, Guhyeshwari, Chabahil, Boudhanath and Shechen ----------
  {
    // Pashupatinath compound: dark red pagoda with gilded roofs beside the Bagmati
    const mainPash = pagoda({ x: 4045, z: -695, levels: 3, baseW: 16.5, bodyH: 3.45, roofH: 2.35, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 3.2, plinthMat: S.cream, finial: 1.65, overhang: 3.4 });
    // White monastery wings of the compound
    ornateBlock({ x: 4022, z: -738, w: 30, d: 10, h: 8.5, ry: 0, wall: S.cream, rows: 2, cols: 7, roof: 'flat', plinth: 0.6, trim: S.plaster, frontSides: false });
    ornateBlock({ x: 4072, z: -662, w: 14, d: 10, h: 8.5, ry: 0, wall: S.cream, rows: 2, cols: 3, roof: 'flat', plinth: 0.6, trim: S.plaster });
    ornateBlock({ x: 4064, z: -742, w: 12, d: 8.5, h: 6.5, ry: 0, wall: S.plaster, rows: 1, cols: 3, roof: 'flat', plinth: 0.5, trim: S.plaster });
    pagoda({ x: 4018, z: -664, levels: 2, baseW: 5.0, bodyH: 2.2, roofH: 1.55, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 2.1, plinthMat: S.cream, finial: 0.95 });
    // Bagmati stream, stone banks and ghats beside the temple
    const water = new THREE.Mesh(new THREE.PlaneGeometry(20, 100), new THREE.MeshStandardMaterial({ color: 0x466f7d, roughness: 0.18, metalness: 0.35 })); water.rotation.x = -Math.PI / 2; water.position.set(3992, 0.065, -700); landmarkRoot.add(water);
    b(landmarkRoot, 2.2, 1.0, 102, S.stone, 3981, 0.5, -700); b(landmarkRoot, 2.2, 1.0, 102, S.stone, 4003, 0.5, -700);
    for (let k = 0; k < 5; k++) b(landmarkRoot, 2.6, 0.26, 98, S.plaster, 4003.2 + k * 0.45, 0.75 - k * 0.14, -700);
    b(landmarkRoot, 28, 0.42, 4.2, S.stone, 3992, 1.25, -640);
    for (const sz of [-1.95, 1.95]) b(landmarkRoot, 28, 0.75, 0.28, S.cream, 3992, 1.82, -640 + sz);
    // row of small shivalaya shrines
    for (let k = 0; k < 10; k++) {
      const zz = -748 + k * 10.4;
      b(landmarkRoot, 2.5, 0.55, 2.5, S.stone, 4010, 0.28, zz);
      cy(landmarkRoot, 0.62, 0.72, 1.75, S.plaster, 4010, 1.43, zz, 10);
      co(landmarkRoot, 1.15, 1.15, S.goldRoof, 4010, 2.28, zz, 4, Math.PI / 4);
      cy(landmarkRoot, 0.08, 0.17, 0.8, S.gold, 4010, 3.45, zz, 7);
      colliderAt(4010, zz, 1.45, 'shrine');
    }
    // stone steps, trident and flags
    cy(landmarkRoot, 0.12, 0.18, 13.5, S.gold, 4098, 6.75, -678, 8);
    for (const dx of [-0.7, 0, 0.7]) co(landmarkRoot, 0.16, 1.7, S.gold, 4098 + dx, 13.3 + (dx ? -0.15 : 0.25), -678, 7);
    const pApex = [4045, mainPash.apexY, -695];
    for (const [px, pz, ph] of [[3999, -645, 11], [4098, -644, 11], [4096, -754, 10], [3997, -758, 10], [4100, -700, 10]]) {
      cy(landmarkRoot, 0.08, 0.13, ph, S.darkWood, px, ph / 2, pz, 7);
      addFlags(pApex, [px, ph - 0.2, pz], 30, { sag: 2.2, offset: Math.round(px) % 5, width: 0.74, height: 0.64 });
    }
    addFlags([4045, mainPash.apexY, -695], [4098, 12, -720], 16, { sag: 1.4, offset: 2 });
    addHotspot('view', 4100, -678, 9, 'Bagmati ghats', { y: 1 });
    addTree(4102, -630, 1.15); addTree(4104, -764, 1.05); addTree(3988, -612, 0.95);
    addBench(4088, -650, 0.2); addBench(4088, -740, 0.2); addStall(4112, -700, Math.PI / 2, 2); addStall(4112, -728, Math.PI / 2, 4);
    addPigeons(4058, -682, 26, 24); addPigeons(4032, -664, 12, 10); addAnimal('cow', 4110, -662, 2.4); addAnimal('cow', 4084, -760, 0.9);
    signPlane(landmarkRoot, 'पशुपतिनाथ', 4138, 5.6, -704, Math.PI / 2, { w: 6.8, h: 1.0, bg: '#7a1f1a', fg: '#ffe5ad', border: '#e2b34c', bright: 0.65 });
    cy(landmarkRoot, 0.1, 0.14, 5.2, S.darkWood, 4138, 2.6, -710, 8); cy(landmarkRoot, 0.1, 0.14, 5.2, S.darkWood, 4138, 2.6, -698, 8);
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.pashupati = { apex: pApex };

    // Guhyeshwari
    const guh = pagoda({ x: 4584, z: -808, levels: 3, baseW: 5.4, bodyH: 2.1, roofH: 1.5, wallMat: S.redBrick, roofMat: S.goldRoof, plinth: 1.7, finial: 0.95 });
    addFlags([4584, guh.apexY, -808], [4608, 9, -790], 13, { sag: 1.0, offset: 1 }); addFlags([4584, guh.apexY, -808], [4564, 9, -824], 12, { sag: 0.9, offset: 3 });
    addTree(4600, -824, 1.0); addTree(4562, -794, 0.9); addBench(4594, -788, 0.8); addStall(4598, -776, 0.4, 2); addPigeons(4582, -790, 12, 10);
    signPlane(landmarkRoot, 'गुह्येश्वरी', 4596, 3.8, -784, 0.45, { w: 3.6, h: 0.76, bg: '#3a2418', fg: '#f2dcae', bright: 0.55 });

    // Chabahil Stupa
    stupaSmall({ x: 3878, z: -1384, s: 0.98, flags: true });
    // Tibetan prayer wheels along the southern edge
    for (let k = 0; k < 7; k++) {
      const px = 3868 + k * 3.5, pz = -1412 + Math.abs(k - 3) * 0.25;
      b(landmarkRoot, 1.2, 2.0, 1.2, S.redBrick, px, 1.0, pz);
      cy(landmarkRoot, 0.42, 0.42, 1.05, S.brightGold, px, 2.7, pz, 12);
      to(landmarkRoot, 0.44, 0.08, S.darkWood, px, 2.38, pz); to(landmarkRoot, 0.44, 0.08, S.darkWood, px, 3.02, pz);
      b(landmarkRoot, 0.09, 0.09, 1.7, S.gold, px, 2.7, pz);
    }
    pagoda({ x: 3850, z: -1368, levels: 2, baseW: 3.5, bodyH: 1.8, roofH: 1.25, wallMat: S.plaster, roofMat: S.goldRoof, plinth: 1.0, finial: 0.7 });
    addFlags([3878, 21, -1384], [3922, 10, -1412], 20, { sag: 1.6, offset: 1 }); addFlags([3878, 21, -1384], [3930, 10, -1344], 18, { sag: 1.6, offset: 3 });
    addStall(3920, -1396, 0.6, 0); addStall(3944, -1352, -0.4, 4); addTree(3958, -1418, 1.0); addTree(3848, -1414, 0.9); addBench(3856, -1404, 0.2); addPigeons(3898, -1372, 18, 14);
    signPlane(landmarkRoot, 'चाबहिल स्तूप', 3938, 4.8, -1436, -0.7, { w: 4.4, h: 0.8, bg: '#4d2c12', fg: '#ffe4a3', bright: 0.6 });

    // Boudhanath, the great stupa
    const bx = 5418, bz = -1913;
    const bg = groupAt(bx, 0, bz, 0);
    cy(bg, 28.0, 28.0, 0.72, S.cream, 0, 0.36, 0, 44);
    cy(bg, 26.3, 26.3, 0.72, S.white, 0, 1.08, 0, 44);
    cy(bg, 24.6, 24.6, 0.72, S.cream, 0, 1.80, 0, 44);
    cy(bg, 23.2, 23.4, 4.25, S.white, 0, 4.28, 0, 44);
    to(bg, 23.3, 0.28, S.gold, 0, 6.39, 0);
    cy(bg, 26.2, 26.25, 0.16, S.cream, 0, 2.78, 0, 44);
    sp(bg, 20.3, S.white, 0, 6.2, 0, 40, 20, Math.PI / 2);
    to(bg, 20.35, 0.3, S.red, 0, 7.8, 0); to(bg, 19.2, 0.16, S.gold, 0, 10.5, 0);
    // gilded harmika with the eyes of the Buddha
    b(bg, 12.5, 8.3, 12.5, S.gold, 0, 30.55, 0);
    b(bg, 13.5, 0.55, 13.5, S.darkWood, 0, 26.65, 0); b(bg, 13.3, 0.5, 13.3, S.brightGold, 0, 34.6, 0);
    for (const [rot, ox, oz] of [[0, 0, 6.28], [Math.PI, 0, -6.28], [Math.PI / 2, 6.28, 0], [-Math.PI / 2, -6.28, 0]]) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(11.7, 8.1), eyesMat); e.position.set(ox, 30.65, oz); e.rotation.y = rot; bg.add(e);
    }
    // spire with thirteen golden rings
    cy(bg, 0.52, 1.22, 12.6, S.brightGold, 0, 41.1, 0, 12);
    for (let k = 0; k < 13; k++) to(bg, 5.3 - k * 0.345, 0.18, S.brightGold, 0, 35.45 + k * 0.9, 0, Math.PI / 2, 0, 28);
    co(bg, 2.5, 1.3, S.brightGold, 0, 46.55, 0, 20, 0); cy(bg, 0.12, 0.34, 1.9, S.gold, 0, 48.1, 0, 8);
    const bApex = [bx, 49.0, bz];
    // prayer wheels on the ledge, with handles
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * TAU, px = Math.cos(a) * 25.25, pz = Math.sin(a) * 25.25;
      cy(bg, 0.55, 0.55, 1.12, S.brightGold, px, 3.72, pz, 14);
      to(bg, 0.57, 0.085, S.darkWood, px, 3.28, pz); to(bg, 0.57, 0.085, S.darkWood, px, 4.16, pz);
      to(bg, 0.57, 0.07, S.red, px, 3.72, pz);
      b(bg, 0.1, 0.1, 0.85, S.darkWood, Math.cos(a) * 26.25, 3.72, Math.sin(a) * 26.25, -a);
    }
    colliderAt(bx, bz, 27.9, 'stupa');
    // prayer flags from the spire to the kora
    const outerFlags = [];
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + k * Math.PI / 4, r = 43 + (k % 2) * 3, px = bx + Math.cos(a) * r, pz = bz + Math.sin(a) * r;
      cy(bg, 0.1, 0.16, 17.5, S.darkWood, Math.cos(a) * r, 8.75, Math.sin(a) * r, 8);
      addFlags(bApex, [px, 17.2, pz], 40, { sag: 2.3, offset: k, width: 0.78, height: 0.68 });
      cy(bg, 0.34, 0.42, 0.6, S.gold, Math.cos(a) * r, 17.7, Math.sin(a) * r, 8);
      outerFlags.push([px, 17.2, pz]);
    }
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + 0.22, r = 64, px = bx + Math.cos(a) * r, pz = bz + Math.sin(a) * r;
      cy(landmarkRoot, 0.08, 0.13, 10.5, S.darkWood, px, 5.25, pz, 7);
      addFlags(bApex, [px, 10.2, pz], 52, { sag: 3.0, offset: k + 2, width: 0.76, height: 0.64 });
    }
    // interactive prayer wheel hotspots and the butter lamps
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      addHotspot('wheels', bx + Math.cos(a) * 28.7, bz + Math.sin(a) * 28.7, 7.5, 'Turn the wheels', { y: 2.6, wheel: k * 5 });
    }
    // two long rows of brass butter lamps
    for (let row = 0; row < 2; row++) for (let i = 0; i < 13; i++) {
      const lx = bx - 52 + i * 2.15, lz = bz + 44 + row * 4.0;
      cy(landmarkRoot, 0.3, 0.4, 0.35, S.brass, lx, 0.24, lz, 10);
      cy(landmarkRoot, 0.32, 0.18, 0.22, S.brightGold, lx, 0.55, lz, 10);
      sp(landmarkRoot, 0.1, S.flowerYellow, lx, 0.74, lz, 7, 5);
    }
    addHotspot('lamp', bx - 39.5, bz + 46, 6.5, 'Light a lamp', { y: 0.7 });
    colliders.addBox(bx - 39.5, bz + 46, 13.5, 3.2, 0, { tag: 'lamps' });
    // gateway sign, shops, benches and trees around the kora
    signPlane(landmarkRoot, 'BOUDHANATH', 5462, 6.1, -1824, 0, { w: 8.0, h: 1.0, bg: '#4d2c12', fg: '#ffe6ae', border: '#e2b34c', bright: 0.8 });
    for (const sx of [-4.3, 4.3]) cy(landmarkRoot, 0.12, 0.17, 5.9, S.darkWood, 5462 + sx, 2.95, -1824.2, 8);
    b(landmarkRoot, 9.2, 0.34, 0.5, S.darkWood, 5462, 5.62, -1824.2); co(landmarkRoot, 2.2, 1.1, S.terracotta, 5462, 6.7, -1824.2, 4, Math.PI / 4).scale.z = 0.35;
    addStall(5348, -1960, 0.9, 1); addStall(5488, -1958, -0.6, 3); addStall(5340, -1862, 2.3, 5); addStall(5484, -1866, -2.4, 0);
    for (const [tx, tz, ts] of [[5310, -1900, 1.15], [5526, -1900, 1.15], [5312, -1990, 1.05], [5528, -1994, 1.05], [5418, -1802, 0.9], [5425, -2030, 1.1], [5368, -2040, 1.0], [5478, -2044, 1.0]]) addTree(tx, tz, ts);
    addBench(5456, -1950, -0.8); addBench(5378, -1870, 0.8); addBench(5448, -1874, 2.2); addBench(5386, -1954, -2.2);
    addPigeons(bx, bz, 36, 34); addPigeons(bx - 30, bz + 30, 14, 14); addAnimal('dog', 5452, -1842, 1.0);
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.boudha = { apex: bApex, x: bx, z: bz };

    // Shechen Monastery, east of the lane behind Boudha
    const sh = groupAt(5288, 0, -2250, Math.PI / 2);
    b(sh, 32, 0.35, 28, S.stone, 0, 0.18, 0);
    b(sh, 24, 8.4, 12, S.redBrick, 0, 4.35, -4);
    b(sh, 24.6, 0.5, 12.6, S.plaster, 0, 8.75, -4); b(sh, 25.2, 0.28, 13.2, S.gold, 0, 9.12, -4);
    gable(sh, 26.2, 14.2, 3.4, S.goldRoof, 0, 9.3, -4);
    b(sh, 15, 3.0, 8.6, S.redBrick, 0, 10.9, -4); b(sh, 16.0, 0.34, 9.6, S.gold, 0, 12.5, -4);
    gable(sh, 17.4, 11.0, 2.8, S.goldRoof, 0, 12.7, -4);
    cy(sh, 0.22, 0.42, 2.0, S.gold, 0, 16.0, -4, 10); co(sh, 0.32, 2.4, S.gold, 0, 17.0, -4, 8);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 7; c++) {
      const lx = -9.6 + c * 3.2, ly = 4.2 + r * 3.0;
      b(sh, 1.9, 2.0, 0.16, S.darkWood, lx, ly, 2.08); b(sh, 1.5, 1.6, 0.2, S.glass, lx, ly, 2.1);
      for (const dx of [-0.5, 0, 0.5]) b(sh, 0.12, 1.65, 0.24, S.gold, lx + dx, ly, 2.12);
      b(sh, 2.25, 0.2, 0.28, S.gold, lx, ly - 1.05, 2.12); b(sh, 2.25, 0.2, 0.28, S.gold, lx, ly + 1.05, 2.12);
    }
    b(sh, 4.6, 4.0, 0.32, S.darkWood, 0, 2.35, 2.08); b(sh, 3.8, 3.5, 0.38, S.wood, 0, 2.2, 2.12); b(sh, 4.4, 0.38, 0.42, S.gold, 0, 4.45, 2.14);
    for (const sx of [-15, 15]) { b(sh, 0.9, 2.2, 25, S.redBrick, sx, 1.1, -0.5); b(sh, 1.1, 0.25, 25.4, S.gold, sx, 2.3, -0.5); }
    b(sh, 30, 2.2, 0.9, S.redBrick, 0, 1.1, -13.2);
    for (const sx of [-4.2, 4.2]) { b(sh, 1.5, 4.4, 1.5, S.redBrick, sx, 2.2, 13.0); b(sh, 1.8, 0.3, 1.8, S.gold, sx, 4.5, 13.0); }
    b(sh, 11.2, 0.7, 1.2, S.darkWood, 0, 4.9, 13.0); b(sh, 11.8, 0.26, 1.5, S.gold, 0, 5.4, 13.0);
    signPlane(sh, 'SHECHEN MONASTERY', 0, 4.9, 13.64, 0, { w: 9.0, h: 0.72, bg: '#7a211a', fg: '#ffe8b8', border: '#e2b34c', bright: 0.8 });
    co(sh, 3.0, 1.35, S.goldRoof, 0, 5.6, 13.0, 4, Math.PI / 4).scale.z = 0.35;
    colliders.addBox(5284, -2250, 12, 6, Math.PI / 2, { tag: 'monastery' });
    for (const sx of [-4.2, 4.2]) { colliders.addBox(5301, -2250 - sx, 0.8, 0.8, Math.PI / 2, { tag: 'gate' }); }
    const shApex = [5288 + 4 * 1, 19.4, -2250];
    addFlags(shApex, [5288 + 13, 7.0, -2250 - 14], 22, { sag: 1.8, offset: 1, width: 0.72, height: 0.62 });
    addFlags(shApex, [5288 + 13, 7.0, -2250 + 14], 22, { sag: 1.8, offset: 3, width: 0.72, height: 0.62 });
    addFlags(shApex, [5288 - 14, 7.5, -2250 - 10], 22, { sag: 1.8, offset: 0, width: 0.72, height: 0.62 });
    addTree(5270, -2282, 1.0); addTree(5272, -2216, 0.95); addStall(5328, -2246, Math.PI / 2, 2); addBench(5308, -2258, Math.PI / 2); addPigeons(5300, -2232, 12, 10);
  }

  // ---------- 4d. Kirtipur ridge and Ratna Park ----------
  {
    const ky = H(-2900, 2825);
    const kt = groupAt(-2900, ky, 2825, 0);
    const kplateau = new THREE.Mesh(new THREE.CircleGeometry(78, 40), new THREE.MeshStandardMaterial({ map: canvasTexture(makeGrassTexture().image, 10, 10), color: 0xe2d4be, roughness: 0.96 }));
    kplateau.rotation.x = -Math.PI / 2; kplateau.position.set(-2900, ky + 0.06, 2825); kplateau.receiveShadow = true; landmarkRoot.add(kplateau);
    const uma = pagoda({ x: -2912, z: 2798, y: ky, levels: 3, baseW: 7.4, bodyH: 2.35, roofH: 1.7, wallMat: S.redBrick, roofMat: S.terracotta, plinth: 2.0, finial: 1.1 });
    // Newar houses around the hilltop lanes
    const houses = [[-2962, 2852, 0.15, 11, 8.5, 9.5, 10, false], [-2934, 2880, -0.1, 9, 8, 9, 9, false], [-2860, 2868, 0.2, 12, 8.5, 10, 10.5, false], [-2838, 2828, 1.45, 10, 8, 9, 9, false], [-2848, 2786, 1.65, 11, 8.5, 10, 10, false], [-2970, 2782, -0.2, 10, 8.2, 9, 10, false], [-2925, 2748, 0.08, 12, 8.5, 10, 9.5, false], [-2884, 2762, 1.5, 8, 7.5, 8, 8.5, false]];
    for (const [hx, hz, ry, w, d, hh, hgt, _] of houses) {
      const hg = groupAt(hx, ky, hz, ry);
      b(hg, w + 0.8, 0.8, d + 0.8, S.stone, 0, 0.4, 0);
      b(hg, w, hgt - 0.8, d, S.redBrick, 0, 0.8 + (hgt - 0.8) / 2, 0);
      b(hg, w + 0.5, 0.28, d + 0.5, S.darkWood, 0, hgt + 0.1, 0);
      gable(hg, w + 1.4, d + 1.4, 2.5, S.terracotta, 0, hgt + 0.28, 0);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        const lx = -w / 2 + (c + 0.5) * w / 3, ly = 3.3 + r * 3.0;
        b(hg, 1.35, 1.65, 0.14, S.darkWood, lx, ly, d / 2 + 0.06); b(hg, 1.02, 1.35, 0.18, S.wood, lx, ly, d / 2 + 0.08);
      }
      colliders.addBox(hx, hz, w / 2, d / 2, ry, { tag: 'house' });
    }
    addFlags([-2912, uma.apexY, 2798], [-2962, ky + 10, 2830], 20, { sag: 1.8, offset: 1 });
    addFlags([-2912, uma.apexY, 2798], [-2860, ky + 10, 2848], 20, { sag: 1.8, offset: 3 });
    addFlags([-2912, uma.apexY, 2798], [-2842, ky + 10, 2812], 18, { sag: 1.8, offset: 0 });
    for (const [tx, tz, ts] of [[-2950, 2818, 1.1], [-2872, 2810, 1.0], [-2946, 2862, 0.95], [-2876, 2886, 0.95]]) addTree(tx, tz, ts);
    addBench(-2882, 2820, 0.4); addBench(-2944, 2805, 1.8); addStall(-2874, 2838, -0.6, 1); addStall(-2942, 2836, 0.6, 3);
    addAnimal('cow', -2894, 2864, 0.7); addAnimal('dog', -2922, 2822, 2.1); addPigeons(-2888, 2810, 14, 12);
    signPlane(landmarkRoot, 'कीर्तिपुर · उमा महेश्वर', -2900, 4.0, 2743, 0.2, { w: 6.0, h: 0.86, bg: '#6e2019', fg: '#ffe8b5', border: '#e2b34c', bright: 0.65 });
    addHotspot('view', -2928, 2768, 8, 'Kirtipur viewpoint', { y: ky + 0.2 });
    ctx.bigLandmarks = ctx.bigLandmarks || {};
    ctx.bigLandmarks.kirtipur = { apex: [-2912, uma.apexY, 2798] };

    // Ratna Park, a small garden by the bus stop
    const rp = groupAt(713, 0, -278, 0);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(33, 38), grassMat); lawn.rotation.x = -Math.PI / 2; lawn.position.set(0, 0.065, 0); lawn.receiveShadow = true; rp.add(lawn);
    // low red railing around the garden
    for (const [w, d, ox, oz] of [[34, 0.38, 0, -19.3], [34, 0.38, 0, 19.3], [0.38, 38, -16.9, 0], [0.38, 16.5, 16.9, -10.75], [0.38, 16.5, 16.9, 10.75]]) {
      b(rp, w, 0.22, d, S.redBrick, ox, 0.78, oz);
      b(rp, w, 0.16, d, S.cream, ox, 0.42, oz);
      const len = Math.max(w, d), alongX = w > d;
      for (let k = 0; k <= Math.floor(len / 3.2); k++) b(rp, 0.26, 1.0, 0.26, S.redBrick, ox + (alongX ? -w / 2 + k * (w / Math.max(1, Math.floor(w / 3.2))) : 0), 0.55, oz + (alongX ? 0 : -d / 2 + k * (d / Math.max(1, Math.floor(d / 3.2)))), 0);
    }
    // paths and a fountain
    b(rp, 34, 0.06, 3.0, S.cream, 0, 0.085, 0); b(rp, 3.0, 0.06, 38, S.cream, 9.5, 0.085, 0); b(rp, 14, 0.06, 2.5, S.cream, 0, 0.085, 19.8);
    cy(rp, 3.6, 3.9, 0.65, S.plaster, -3, 0.36, -1, 20); cy(rp, 3.0, 3.0, 0.12, new THREE.MeshStandardMaterial({ color: 0x4f7f95, roughness: 0.17, metalness: 0.3 }), -3, 0.72, -1, 20);
    cy(rp, 0.3, 0.46, 2.1, S.cream, -3, 1.55, -1, 10); cy(rp, 0.95, 1.25, 0.34, S.cream, -3, 2.62, -1, 14); sp(rp, 0.38, S.cream, -3, 2.95, -1, 10, 7);
    colliderAt(713 - 3, -278 - 1, 4.1, 'fountain');
    addTree(713 - 10, -278 - 12, 1.15); addTree(713 - 10, -278 + 9, 1.05); addTree(713 + 2, -278 - 14, 1.0); addTree(713 + 1, -278 + 12, 1.15); addTree(713 + 12, -278 + 9, 0.95);
    addBench(713 - 7, -278 + 1, 0.0); addBench(713 + 4, -278 - 5, Math.PI); addBench(713 + 3, -278 + 9, Math.PI / 2);
    addPigeons(716, -272, 14, 10);
    signPlane(landmarkRoot, 'रत्न पार्क', 713 + 15.5, 3.0, -278 + 21, 0.7, { w: 3.6, h: 0.72, bg: '#27452f', fg: '#ffeecb', border: '#e2bb60', bright: 0.6 });
  }
}
