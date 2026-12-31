import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ORIG = new URLSearchParams(location.search).get('orig') !== '0';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function limb(parent, a, b, r1, mat, r2 = r1, seg = 8) {
  const av = V(...a), bv = V(...b), dir = bv.clone().sub(av), len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, seg), mat);
  m.position.copy(av).add(bv).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  m.castShadow = true; parent.add(m); return m;
}
function part(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = false; parent.add(m); return m;
}

function makeWheel(matRubber, matChrome) {
  const pivot = new THREE.Group();
  const tire = part(pivot, new THREE.TorusGeometry(0.335, 0.078, 10, 26), matRubber, 0, 0, 0, 0, Math.PI / 2, 0);
  part(pivot, new THREE.TorusGeometry(0.262, 0.026, 8, 24), matChrome, 0, 0, 0, 0, Math.PI / 2, 0);
  part(pivot, new THREE.CylinderGeometry(0.072, 0.072, 0.18, 12), matChrome, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < 5; k++) part(pivot, new THREE.BoxGeometry(0.022, 0.5, 0.022), matChrome, 0, 0, 0, k * Math.PI / 5, 0, 0);
  // tread blocks around the tyre for a chunky Bullet look
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    part(pivot, new THREE.BoxGeometry(0.09, 0.045, 0.085), matRubber, 0, Math.cos(a) * 0.39, Math.sin(a) * 0.39, a + Math.PI / 2, 0, 0);
  }
  tire.receiveShadow = true;
  return pivot;
}

function makeRider() {
  const g = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({ color: 0x444a36, roughness: 0.92 });
  const jacketDark = new THREE.MeshStandardMaterial({ color: 0x333828, roughness: 0.92 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x242833, roughness: 0.95 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.86 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a6a45, roughness: 0.85 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: 0.38, metalness: 0.12 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0x1b1c21, roughness: 0.55 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0x9e2826, roughness: 0.92 });
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xf2e8d5, roughness: 0.9 });

  // torso leaning towards the handlebars
  const torso = part(g, new THREE.CapsuleGeometry(0.235, 0.36, 5, 10), jacket, 0, 1.4, 0.34, -0.2, 0, 0);
  torso.scale.set(1.08, 1.0, 0.7);
  const collar = part(g, new THREE.CylinderGeometry(0.16, 0.19, 0.14, 10), jacketDark, 0, 1.73, 0.22, -0.15, 0, 0);
  // shoulders and arms reaching to the grips
  for (const s of [-1, 1]) {
    part(g, new THREE.SphereGeometry(0.145, 10, 8), jacket, s * 0.28, 1.64, 0.32);
    limb(g, [s * 0.3, 1.62, 0.31], [s * 0.39, 1.38, 0.08], 0.12, jacket, 0.1);
    part(g, new THREE.SphereGeometry(0.105, 8, 7), jacketDark, s * 0.39, 1.38, 0.08);
    limb(g, [s * 0.39, 1.37, 0.07], [s * 0.34, 1.14, -0.55], 0.095, jacket, 0.078);
    part(g, new THREE.SphereGeometry(0.088, 8, 7), skin, s * 0.34, 1.12, -0.58);
  }
  // legs bent around the tank and engine
  for (const s of [-1, 1]) {
    limb(g, [s * 0.17, 1.02, 0.34], [s * 0.27, 0.77, -0.02], 0.115, pants, 0.095);
    part(g, new THREE.SphereGeometry(0.1, 8, 7), pants, s * 0.27, 0.76, -0.02);
    limb(g, [s * 0.27, 0.75, -0.01], [s * 0.27, 0.37, 0.12], 0.085, pants, 0.075);
    part(g, new THREE.BoxGeometry(0.14, 0.12, 0.3), boots, s * 0.27, 0.29, 0.02, 0.15, 0, 0);
  }
  // riding boots pegs
  for (const s of [-1, 1]) part(g, new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), stripe, s * 0.33, 0.3, 0.12, 0, 0, Math.PI / 2);

  // head and helmet
  const head = new THREE.Group(); head.position.set(0, 1.84, 0.16); g.add(head);
  part(head, new THREE.SphereGeometry(0.175, 14, 10), skin, 0, 0, -0.01);
  const helm = part(head, new THREE.SphereGeometry(0.265, 20, 14), helmetMat, 0, 0.055, 0.01);
  helm.scale.set(1.0, 1.02, 1.05);
  // black diagonal stripe over the helmet and a small peak
  part(head, new THREE.TorusGeometry(0.263, 0.043, 8, 20, Math.PI), stripe, 0, 0.055, 0.01, 0, 0.35, 0.15);
  part(head, new THREE.TorusGeometry(0.245, 0.03, 6, 20, Math.PI), stripe, 0, -0.045, 0.01, 0, 0.35, 0.15);
  part(head, new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.86 }), 0, 0.01, -0.1, 0.06, 0, 0);
  part(head, new THREE.BoxGeometry(0.27, 0.035, 0.14), stripe, 0, 0.135, -0.235, -0.16, 0, 0);
  // chin strap
  part(head, new THREE.TorusGeometry(0.18, 0.022, 6, 14, Math.PI), stripe, 0, -0.07, -0.02, Math.PI, 0.1, 0);

  // red patterned scarf: a ring around the neck plus two trailing pieces
  part(g, new THREE.TorusGeometry(0.19, 0.075, 8, 16), scarfMat, 0, 1.73, 0.23, Math.PI / 2 - 0.18, 0, 0);
  const scarfA = new THREE.Group(); scarfA.position.set(-0.055, 1.72, 0.36); g.add(scarfA);
  const stripA = part(scarfA, new THREE.BoxGeometry(0.125, 0.035, 0.76), scarfMat, 0, -0.22, 0.35, 0.43, 0.06, 0);
  for (let k = 0; k < 8; k++) part(scarfA, new THREE.BoxGeometry(0.034, 0.012, 0.034), dotMat, (k % 2 ? 0.03 : -0.03), -0.22 + 0.118 + k * 0.021, 0.08 + k * 0.076, 0.43, 0.06, 0);
  const scarfB = new THREE.Group(); scarfB.position.set(0.065, 1.73, 0.36); g.add(scarfB);
  part(scarfB, new THREE.BoxGeometry(0.11, 0.032, 0.6), scarfMat, 0, -0.17, 0.27, 0.38, -0.1, 0);
  for (let k = 0; k < 6; k++) part(scarfB, new THREE.BoxGeometry(0.03, 0.011, 0.03), dotMat, (k % 2 ? 0.025 : -0.025), -0.17 + 0.102 + k * 0.021, 0.075 + k * 0.078, 0.38, -0.1, 0);
  return { group: g, head, helm, scarfA, scarfB, sleeveMat: jacket };
}

function createProcBikeRig() {
  const root = new THREE.Group(); root.name = 'bullet';
  root.rotation.order = 'YXZ';
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.7, metalness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121213, roughness: 0.95 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd2d4, roughness: 0.2, metalness: 0.92 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.42, metalness: 0.78 });
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x3b3f43, roughness: 0.48, metalness: 0.7 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x8d1e1a, roughness: 0.28, metalness: 0.5 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8a644, roughness: 0.3, metalness: 0.8 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x2b1c15, roughness: 0.85 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xece1c9, roughness: 0.68 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffd27a, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.2 });
  const redLight = new THREE.MeshStandardMaterial({ color: 0xb31914, emissive: 0xa5120d, emissiveIntensity: 0.7, roughness: 0.35 });
  const amberLight = new THREE.MeshStandardMaterial({ color: 0xe6a225, emissive: 0xc77a12, emissiveIntensity: 0.5, roughness: 0.4 });

  // Wheels
  const rearPivot = makeWheel(rubber, chrome); rearPivot.position.set(0, 0.35, 0.73); root.add(rearPivot);
  const frontPivot = makeWheel(rubber, chrome); frontPivot.position.set(0, 0.35, -0.79); root.add(frontPivot);
  // front and rear mudguards
  part(root, new THREE.TorusGeometry(0.43, 0.052, 8, 20, Math.PI * 0.95), tankMat, 0, 0.35, 0.73, 0, Math.PI / 2, 0).rotation.z = -0.08;
  part(root, new THREE.TorusGeometry(0.42, 0.05, 8, 20, Math.PI * 0.82), tankMat, 0, 0.35, -0.79, 0, Math.PI / 2, 0).rotation.z = 0.08;

  // Engine, gearbox, exhaust
  part(root, new THREE.BoxGeometry(0.36, 0.38, 0.5), engineMat, 0, 0.58, 0.06);
  part(root, new THREE.CylinderGeometry(0.2, 0.2, 0.075, 14), chrome, 0, 0.82, -0.08, 0, 0, 0);
  for (let k = 0; k < 4; k++) part(root, new THREE.BoxGeometry(0.43, 0.022, 0.29), steel, 0, 0.76 + k * 0.05, -0.1, 0.25, 0, 0);
  part(root, new THREE.CylinderGeometry(0.13, 0.13, 0.27, 14), engineMat, 0, 0.46, 0.18, 0, 0, Math.PI / 2);
  part(root, new THREE.CylinderGeometry(0.1, 0.115, 0.3, 12), steel, -0.13, 0.55, 0.22, 0.15, 0, 0.35);
  // exhaust pipe sweeping back along the right side
  const pipePath = [[0.12, 0.66, 0.02], [0.23, 0.52, 0.14], [0.27, 0.38, 0.34], [0.28, 0.34, 0.58], [0.285, 0.35, 0.92]];
  for (let i = 0; i < pipePath.length - 1; i++) limb(root, pipePath[i], pipePath[i + 1], 0.046, chrome, 0.046, 10);
  const muff = part(root, new THREE.CylinderGeometry(0.068, 0.06, 0.56, 12), chrome, 0.3, 0.37, 0.74, Math.PI / 2 - 0.05, 0, 0);
  part(root, new THREE.CylinderGeometry(0.05, 0.065, 0.08, 10), black, 0.31, 0.39, 1.04, Math.PI / 2 - 0.05, 0, 0);
  for (let k = 0; k < 4; k++) part(root, new THREE.TorusGeometry(0.071, 0.012, 5, 12), chrome, 0.3, 0.37 + (k - 1.5) * 0.09, 0.74 + (k - 1.5) * 0.012, Math.PI / 2 - 0.05, 0, 0);

  // Frame tubes
  limb(root, [0, 0.82, 0.2], [0, 0.95, -0.42], 0.032, black, 0.032, 8);
  limb(root, [0, 0.62, 0.25], [0, 0.9, -0.5], 0.028, black, 0.028, 8);
  limb(root, [0, 0.36, 0.2], [0, 0.82, 0.42], 0.03, black, 0.03, 8);
  for (const s of [-1, 1]) {
    limb(root, [s * 0.09, 0.35, 0.73], [s * 0.1, 0.76, 0.35], 0.028, black, 0.028, 7);
    limb(root, [s * 0.1, 0.76, 0.35], [s * 0.08, 0.86, -0.1], 0.026, black, 0.026, 7);
  }

  // Fuel tank with gold stripe and badge
  const tank = part(root, new THREE.SphereGeometry(1, 20, 12), tankMat, 0, 0.93, -0.15);
  tank.scale.set(0.265, 0.235, 0.52);
  part(root, new THREE.SphereGeometry(1, 16, 8), goldMat, 0, 1.145, -0.15).scale.set(0.035, 0.03, 0.44);
  for (const s of [-1, 1]) {
    part(root, new THREE.SphereGeometry(0.052, 10, 7), goldMat, s * 0.252, 0.965, -0.17).scale.set(0.3, 1, 1.25);
    part(root, new THREE.BoxGeometry(0.02, 0.035, 0.36), cream, s * 0.258, 0.9, -0.15);
  }
  part(root, new THREE.CylinderGeometry(0.055, 0.06, 0.05, 12), chrome, 0, 1.165, -0.28, 0.05, 0, 0);

  // Seat and rear carrier
  const seat = part(root, new THREE.SphereGeometry(1, 16, 10), leather, 0, 0.9, 0.44); seat.scale.set(0.245, 0.07, 0.43);
  part(root, new THREE.BoxGeometry(0.2, 0.04, 0.36), leather, 0, 0.89, 0.86);
  for (const s of [-1, 1]) limb(root, [s * 0.14, 0.82, 0.5], [s * 0.16, 0.88, 0.92], 0.022, chrome, 0.022, 7);
  // chrome rear carrier rail
  for (const s of [-1, 1]) limb(root, [s * 0.16, 0.95, 0.64], [s * 0.16, 0.95, 1.08], 0.018, chrome, 0.018, 7);
  limb(root, [-0.16, 0.95, 1.08], [0.16, 0.95, 1.08], 0.018, chrome, 0.018, 7);
  limb(root, [-0.16, 0.95, 0.78], [0.16, 0.95, 0.78], 0.018, chrome, 0.018, 7);
  // tail light and indicators
  part(root, new THREE.BoxGeometry(0.15, 0.09, 0.07), redLight, 0, 0.83, 1.1);
  for (const s of [-1, 1]) {
    part(root, new THREE.SphereGeometry(0.045, 8, 6), amberLight, s * 0.23, 0.78, 1.0);
    limb(root, [s * 0.16, 0.82, 0.95], [s * 0.23, 0.78, 1.0], 0.018, chrome, 0.018, 6);
  }
  // number plate
  part(root, new THREE.BoxGeometry(0.24, 0.12, 0.025), cream, 0, 0.66, 1.13, -0.12, 0, 0);
  part(root, new THREE.BoxGeometry(0.2, 0.035, 0.03), black, 0, 0.67, 1.145, -0.12, 0, 0);

  // Front fork, handlebars, headlamp and gauges
  const forkGroup = new THREE.Group(); forkGroup.position.set(0, 0.92, -0.62); forkGroup.rotation.x = 0.24; root.add(forkGroup);
  for (const s of [-1, 1]) {
    limb(forkGroup, [s * 0.115, 0.18, 0], [s * 0.115, -0.5, 0], 0.038, chrome, 0.034, 9);
    limb(forkGroup, [s * 0.115, -0.28, 0], [s * 0.115, -0.6, 0], 0.048, black, 0.04, 9);
  }
  part(forkGroup, new THREE.BoxGeometry(0.34, 0.07, 0.14), black, 0, 0.17, 0.0);
  part(forkGroup, new THREE.BoxGeometry(0.32, 0.055, 0.13), black, 0, 0.0, 0.02);
  // headlamp nacelle with chrome ring and warm glass
  part(forkGroup, new THREE.CylinderGeometry(0.155, 0.14, 0.2, 18), black, 0, 0.06, -0.17, Math.PI / 2, 0, 0);
  part(forkGroup, new THREE.TorusGeometry(0.148, 0.028, 8, 20), chrome, 0, 0.06, -0.28, 0, 0, 0);
  const lamp = part(forkGroup, new THREE.CylinderGeometry(0.13, 0.13, 0.035, 20), glassMat, 0, 0.06, -0.278, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) part(forkGroup, new THREE.SphereGeometry(0.042, 8, 6), amberLight, s * 0.24, -0.08, -0.12);
  // handlebars
  limb(forkGroup, [-0.45, 0.25, 0.04], [0.45, 0.25, 0.04], 0.024, chrome, 0.024, 8);
  // mirrors sit right in front of the rider's eyes, so the first-person view hides them
  const mirrorGroup = new THREE.Group(); forkGroup.add(mirrorGroup);
  for (const s of [-1, 1]) {
    limb(forkGroup, [s * 0.32, 0.25, 0.04], [s * 0.46, 0.26, 0.1], 0.022, chrome, 0.022, 8);
    part(forkGroup, new THREE.CylinderGeometry(0.035, 0.035, 0.15, 10), black, s * 0.43, 0.255, 0.09, Math.PI / 2, 0, 0.3 * s);
    limb(mirrorGroup, [s * 0.35, 0.25, 0.04], [s * 0.44, 0.45, 0.02], 0.012, chrome, 0.012, 6);
    part(mirrorGroup, new THREE.CylinderGeometry(0.07, 0.07, 0.025, 14), chrome, s * 0.47, 0.5, 0.02, Math.PI / 2, 0, 0);
    part(mirrorGroup, new THREE.CylinderGeometry(0.058, 0.058, 0.03, 14), steel, s * 0.47, 0.5, 0.008, Math.PI / 2, 0, 0);
  }
  // speedometer and pilot lamps in the rider's line of sight
  const gauge = part(forkGroup, new THREE.CylinderGeometry(0.092, 0.092, 0.07, 16), chrome, 0.0, 0.4, 0.02, Math.PI / 2, 0, 0);
  part(forkGroup, new THREE.CylinderGeometry(0.075, 0.075, 0.075, 16), cream, 0.0, 0.4, 0.015, Math.PI / 2, 0, 0);
  const needle = part(forkGroup, new THREE.BoxGeometry(0.012, 0.064, 0.012), redLight, 0.0, 0.418, -0.025, 0, 0, 0.5);
  for (const s of [-1, 1]) part(forkGroup, new THREE.SphereGeometry(0.022, 7, 5), s < 0 ? new THREE.MeshStandardMaterial({ color: 0x2c7a48, emissive: 0x1b6b36, emissiveIntensity: 0.8 }) : amberLight, s * 0.11, 0.4, -0.02);
  // front number plate
  part(forkGroup, new THREE.BoxGeometry(0.26, 0.11, 0.025), cream, 0, -0.06, -0.31, -0.08, 0, 0);

  // Kick stand on the left
  limb(root, [-0.2, 0.34, 0.12], [-0.36, 0.02, 0.25], 0.024, steel, 0.024, 7);
  part(root, new THREE.BoxGeometry(0.07, 0.025, 0.16), steel, -0.37, 0.015, 0.26);

  // Rider
  const rider = makeRider();
  root.add(rider.group);

  // Headlight beam
  const headlight = new THREE.SpotLight(0xffe2a8, 0, 56, 0.52, 0.55, 1.25);
  headlight.position.set(0, 1.05, -1.05);
  const hlTarget = new THREE.Object3D(); hlTarget.position.set(0, 0.0, -16);
  root.add(hlTarget); headlight.target = hlTarget; root.add(headlight);
  // Soft warm glow in front of the lamp
  const glow = new THREE.PointLight(0xffcc88, 0, 10, 2); glow.position.set(0, 1.05, -1.15); root.add(glow);

  let lastView = 'chase';
  const rig = {
    root, riderGroup: rider.group, mirrorGroup, frontPivot, rearPivot, headlight, glow, lampMat: glassMat, tailMat: redLight,
    needle, rider,
    setView(view) {
      lastView = view;
      rider.group.visible = view !== 'first';
      mirrorGroup.visible = view !== 'first';
    },
    park(on) {
      root.rotation.z = on ? -0.11 : root.rotation.z;
      if (on) { root.rotation.x = 0; root.rotation.z = -0.11; }
    },
    update({ dt, time, speed, steer, wheelie = 0, stoppie = 0, brake = 0, parked = false, fall = 0, riding = true, headlightOn = 0.4, isFirst = false, selfie = false }) {
      // wheel spin
      const spin = (speed * dt) / 0.34;
      frontPivot.rotation.x -= spin; rearPivot.rotation.x -= spin;
      // rider / bike pose
      if (!parked && riding) {
        rig.root.rotation.x = wheelie * 0.5 - stoppie * 0.24 + (speed > 0 ? 0.008 : 0);
        rig.root.rotation.z = steer * Math.min(1, Math.abs(speed) / 9) * -0.42;
        rider.group.rotation.z = -rig.root.rotation.z * 0.35;
        rider.group.rotation.x = wheelie * 0.08;
        rider.head.rotation.y = steer * 0.35;
        rig.needle.rotation.z = 0.9 - Math.max(0, speed) * 0.105;
      } else if (parked) {
        rig.root.rotation.x = 0; rig.root.rotation.z = -0.095 + Math.sin(time * 1.1) * 0.005;
        rig.needle.rotation.z = 0.9;
      }
      if (fall > 0) {
        const t = Math.min(1, fall);
        rig.root.rotation.z = -0.1 - Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) * 1.2;
        rig.root.rotation.x = Math.sin(t * Math.PI) * 0.2;
        rider.group.rotation.z = -0.35 * Math.sin(t * Math.PI);
      } else if (!riding) {
        rider.group.rotation.x = 0; rider.group.rotation.z = 0; rider.head.rotation.y = 0;
      }
      // scarf flutter
      const flutter = 0.08 + Math.min(1, Math.abs(speed) / 16) * 0.36;
      rider.scarfA.rotation.x = -0.08 - Math.max(0, speed) * 0.02 + Math.sin(time * 9.5) * flutter * 0.3;
      rider.scarfA.rotation.z = Math.sin(time * 7.3) * flutter * 0.25;
      rider.scarfB.rotation.x = -0.03 - Math.max(0, speed) * 0.015 + Math.sin(time * 11.2 + 1.3) * flutter * 0.35;
      rider.scarfB.rotation.z = Math.sin(time * 8.1 + 0.6) * flutter * 0.22;
      // lamp
      headlight.intensity = headlightOn * 240;
      glow.intensity = headlightOn * 14;
      glassMat.emissiveIntensity = 0.15 + headlightOn * 1.6;
      redLight.emissiveIntensity = 0.5 + brake * 2.2;
      rig.riderGroup.visible = riding && lastView !== 'first';
      rig.mirrorGroup.visible = lastView !== 'first' || selfie;
    },
  };
  rig.setView('chase');
  return rig;
}

// ---------------------------------------------------------------------------
// Original motorcycle and rider (bike.glb, rider.glb from the original game).
// Same rig API as the procedural Bullet, so the game code does not change.
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _axY = new THREE.Vector3(0, 1, 0);

function buildOrigBikeRig() {
  const root = new THREE.Group(); root.name = 'bullet'; root.rotation.order = 'YXZ';
  const tilt = new THREE.Group(); root.add(tilt);
  const inner = new THREE.Group(); tilt.add(inner);
  const rig = {
    root, riderGroup: new THREE.Group(), mirrorGroup: new THREE.Object3D(),
    frontPivot: new THREE.Object3D(), rearPivot: new THREE.Object3D(),
    lampMat: new THREE.MeshStandardMaterial(), tailMat: new THREE.MeshStandardMaterial(),
    needle: new THREE.Object3D(), ready: false, useOrig: true, parked: false,
  };
  rig.riderGroup.visible = false;
  const headlight = new THREE.SpotLight(0xffe2a8, 0, 56, 0.52, 0.55, 1.25);
  headlight.position.set(0, 0.95, -0.85);
  const hlTarget = new THREE.Object3D(); hlTarget.position.set(0, -0.3, -16);
  root.add(hlTarget); headlight.target = hlTarget; root.add(headlight);
  const glow = new THREE.PointLight(0xffcc88, 0, 10, 2); glow.position.set(0, 0.95, -0.95); root.add(glow);
  rig.headlight = headlight; rig.glow = glow;
  let lastView = 'chase', steerNode = null, steerQ0 = null, frontWheel = null, rearWheel = null, mixer = null, actRide = null, actIdle = null, curIdle = false;
  const BASE = 'orig/';
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  (async () => {
    try {
      const [bg, rg] = await Promise.all([
        new Promise((res, rej) => loader.load(BASE + 'models/bike.glb', res, undefined, rej)),
        new Promise((res, rej) => loader.load(BASE + 'models/rider.glb', res, undefined, rej)),
      ]);
      const bike = bg.scene;
      bike.traverse(o => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
        if (/wheel.*rear|rear.*wheel/i.test(o.name)) rearWheel = o;
        else if (/wheel/i.test(o.name) && !frontWheel) frontWheel = o;
        if (/steer/i.test(o.name) && !steerNode) steerNode = o;
      });
      if (!steerNode) steerNode = bike.getObjectByName('bike_steer');
      if (steerNode) steerQ0 = steerNode.quaternion.clone();
      const seen = new Set();
      bike.traverse(o => {
        if (!o.isMesh) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (!m || seen.has(m)) continue; seen.add(m);
          if (/lamp|glass|head/i.test(m.name)) rig.lampMat = m;
          else if (/tail|brake|red/i.test(m.name)) rig.tailMat = m;
        }
      });
      inner.add(bike);
      // Rider (skinned, animated): ride / idle clips
      const rider = rg.scene;
      rider.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
      inner.add(rider);
      rig.riderGroup = rider;
      // The rider clips carry root/hip travel from the recording ride; keep only the
      // body motion so the rider stays on the saddle.
      for (const clip of rg.animations) {
        clip.tracks = clip.tracks.filter(tr => !(/\.position$/.test(tr.name) && /(hips|root)$/.test(tr.name)));
      }
      mixer = new THREE.AnimationMixer(rider);
      for (const clip of rg.animations) {
        const a = mixer.clipAction(clip);
        if (clip.name === 'ride') actRide = a; else if (clip.name === 'idle') actIdle = a;
      }
      if (!actRide && rg.animations.length) actRide = mixer.clipAction(rg.animations[0]);
      if (actRide) { actRide.play(); actRide.setEffectiveWeight(1); }
      if (actIdle) { actIdle.play(); actIdle.setEffectiveWeight(0); }
      // Seat the rider: measure where the hips of the ride pose are, then place the rider
      // so the hips sit on the saddle of the Bullet.
      const SEAT_Y = 0.80, SEAT_Z = 0.34;
      rider.position.set(0, 0, 0);
      mixer.update(0);
      inner.updateMatrixWorld(true);
      const hips = rider.getObjectByName('hips');
      if (hips) {
        const hp = hips.getWorldPosition(new THREE.Vector3());
        inner.worldToLocal(hp);
        rider.position.set(-hp.x, SEAT_Y - hp.y, SEAT_Z - hp.z);
      } else rider.position.set(0, 0, 0.5);
      rig._dbg = { mixer, rider, actRide, actIdle, clips: rg.animations.map(a => [a.name, +a.duration.toFixed(2)]) };
      rig.ready = true;
      rig.setView(lastView);
    } catch (e) { console.warn('[orig] bike models failed', e && e.message); }
  })();
  rig.setView = (view) => { lastView = view; if (rig.riderGroup) rig.riderGroup.visible = view !== 'first'; };
  rig.park = (on) => { rig.parked = on; };
  rig.update = ({ dt, time, speed, steer = 0, wheelie = 0, stoppie = 0, brake = 0, parked = false, fall = 0, riding = true, headlightOn = 0.4, isFirst = false, selfie = false }) => {
    const spin = (speed * dt) / 0.318;
    if (frontWheel) frontWheel.rotation.x -= spin;
    if (rearWheel) rearWheel.rotation.x -= spin;
    if (steerNode && steerQ0) steerNode.quaternion.copy(steerQ0).multiply(_q.setFromAxisAngle(_axY, -steer * 0.5));
    if (fall > 0) {
      const t = Math.min(1, fall);
      tilt.rotation.z = -0.1 - Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) * 1.2;
      tilt.rotation.x = Math.sin(t * Math.PI) * 0.2;
    } else if (parked) {
      tilt.rotation.x = 0; tilt.rotation.z = -0.1 + Math.sin(time * 1.1) * 0.004;
    } else if (riding) {
      tilt.rotation.x = wheelie * 0.45 - stoppie * 0.2 + (speed > 0.2 ? 0.006 : 0);
      tilt.rotation.z = steer * Math.min(1, Math.abs(speed) / 9) * -0.5;
    }
    if (mixer) {
      const wantIdle = parked || !riding;
      if (wantIdle !== curIdle) {
        curIdle = wantIdle;
        if (actIdle) actIdle.setEffectiveWeight(wantIdle ? 1 : 0);
        if (actRide) actRide.setEffectiveWeight(wantIdle ? 0 : 1);
      }
      if (dt > 0) mixer.update(dt);
    }
    headlight.intensity = headlightOn * 240; glow.intensity = headlightOn * 14;
    rig.lampMat.emissiveIntensity = 0.15 + headlightOn * 1.6;
    rig.tailMat.emissiveIntensity = 0.5 + brake * 2.2;
    rig.riderGroup.visible = riding && lastView !== 'first';
    if (selfie) rig.riderGroup.visible = true;
  };
  rig.setView('chase');
  return rig;
}

export function createBikeRig() {
  return ORIG ? buildOrigBikeRig() : createProcBikeRig();
}

export function createWalker() {
  const root = new THREE.Group(); root.name = 'walker';
  const jacket = new THREE.MeshStandardMaterial({ color: 0x444a36, roughness: 0.92 });
  const jacketDark = new THREE.MeshStandardMaterial({ color: 0x333828, roughness: 0.92 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x242833, roughness: 0.95 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.86 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a6a45, roughness: 0.85 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: 0.38, metalness: 0.12 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0x1b1c21, roughness: 0.55 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0x9e2826, roughness: 0.92 });
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xf2e8d5, roughness: 0.9 });

  // A neutral standing body whose limbs pivot at the hips and shoulders.
  const body = new THREE.Group(); root.add(body);
  const torso = part(body, new THREE.CapsuleGeometry(0.22, 0.38, 5, 10), jacket, 0, 1.17, 0);
  torso.scale.set(1.06, 1.0, 0.68);
  part(body, new THREE.CylinderGeometry(0.15, 0.18, 0.13, 10), jacketDark, 0, 1.5, 0);
  const head = new THREE.Group(); head.position.set(0, 1.63, 0); body.add(head);
  part(head, new THREE.SphereGeometry(0.17, 14, 10), skin, 0, 0, 0);
  const helm = part(head, new THREE.SphereGeometry(0.255, 20, 14), helmetMat, 0, 0.055, 0.015); helm.scale.set(1, 1.02, 1.05);
  part(head, new THREE.TorusGeometry(0.252, 0.042, 8, 20, Math.PI), stripe, 0, 0.055, 0.015, 0, 0.35, 0.15);
  part(head, new THREE.SphereGeometry(0.195, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.86 }), 0, 0.01, -0.095, 0.06, 0, 0);
  part(head, new THREE.BoxGeometry(0.26, 0.033, 0.14), stripe, 0, 0.13, -0.23, -0.16, 0, 0);
  part(body, new THREE.TorusGeometry(0.18, 0.07, 8, 16), scarfMat, 0, 1.5, 0.03, Math.PI / 2, 0, 0);
  const scarfA = new THREE.Group(); scarfA.position.set(-0.055, 1.49, 0.14); body.add(scarfA);
  part(scarfA, new THREE.BoxGeometry(0.12, 0.032, 0.7), scarfMat, 0, -0.13, 0.37, 0.38, 0.06, 0);
  for (let k = 0; k < 7; k++) part(scarfA, new THREE.BoxGeometry(0.033, 0.011, 0.033), dotMat, (k % 2 ? 0.03 : -0.03), -0.13 + 0.104 + k * 0.021, 0.1 + k * 0.08, 0.38, 0.06, 0);
  const scarfB = new THREE.Group(); scarfB.position.set(0.065, 1.5, 0.14); body.add(scarfB);
  part(scarfB, new THREE.BoxGeometry(0.105, 0.03, 0.56), scarfMat, 0, -0.1, 0.3, 0.34, -0.1, 0);
  for (let k = 0; k < 6; k++) part(scarfB, new THREE.BoxGeometry(0.03, 0.01, 0.03), dotMat, (k % 2 ? 0.03 : -0.03), -0.1 + 0.088 + k * 0.021, 0.09 + k * 0.075, 0.34, -0.1, 0);

  // Arms
  const armL = new THREE.Group(); armL.position.set(-0.28, 1.4, 0); body.add(armL);
  part(armL, new THREE.SphereGeometry(0.125, 10, 8), jacket, 0, 0, 0);
  limb(armL, [0, -0.02, 0], [-0.03, -0.33, 0.02], 0.105, jacket, 0.09);
  limb(armL, [-0.03, -0.33, 0.02], [-0.02, -0.63, -0.04], 0.085, jacket, 0.07);
  part(armL, new THREE.SphereGeometry(0.078, 8, 7), skin, -0.02, -0.66, -0.04);
  const armR = new THREE.Group(); armR.position.set(0.28, 1.4, 0); body.add(armR);
  part(armR, new THREE.SphereGeometry(0.125, 10, 8), jacket, 0, 0, 0);
  limb(armR, [0, -0.02, 0], [0.03, -0.33, 0.02], 0.105, jacket, 0.09);
  limb(armR, [0.03, -0.33, 0.02], [0.02, -0.63, -0.04], 0.085, jacket, 0.07);
  part(armR, new THREE.SphereGeometry(0.078, 8, 7), skin, 0.02, -0.66, -0.04);

  // Legs
  const legL = new THREE.Group(); legL.position.set(-0.13, 0.86, 0); root.add(legL);
  limb(legL, [0, 0, 0], [0, -0.43, 0.015], 0.115, pants, 0.095);
  limb(legL, [0, -0.43, 0.015], [0, -0.81, 0], 0.085, pants, 0.075);
  part(legL, new THREE.BoxGeometry(0.15, 0.12, 0.31), boots, 0, -0.84, -0.055);
  const legR = new THREE.Group(); legR.position.set(0.13, 0.86, 0); root.add(legR);
  limb(legR, [0, 0, 0], [0, -0.43, 0.015], 0.115, pants, 0.095);
  limb(legR, [0, -0.43, 0.015], [0, -0.81, 0], 0.085, pants, 0.075);
  part(legR, new THREE.BoxGeometry(0.15, 0.12, 0.31), boots, 0, -0.84, -0.055);

  let phase = 0;
  return {
    root, body, legL, legR, armL, armR, scarfA, scarfB, head,
    update(dt, time, moving, running, speedAbs = 0) {
      const freq = running ? 11.5 : 8.2;
      if (moving) phase += dt * freq * (0.75 + Math.min(1, speedAbs / 5) * 0.25);
      else phase += dt * 1.0;
      const amp = moving ? (running ? 0.72 : 0.5) : 0.02;
      const sw = Math.sin(phase);
      legL.rotation.x = sw * amp; legR.rotation.x = -sw * amp;
      armL.rotation.x = -sw * amp * 0.85; armR.rotation.x = sw * amp * 0.85;
      armL.rotation.z = -0.07; armR.rotation.z = 0.07;
      body.position.y = moving ? Math.abs(Math.cos(phase)) * (running ? 0.055 : 0.03) : Math.sin(time * 1.6) * 0.006;
      body.rotation.x = moving ? (running ? 0.1 : 0.045) : 0;
      body.rotation.z = moving ? sw * 0.022 : 0;
      scarfA.rotation.x = -0.05 - Math.min(1, speedAbs / 6) * 0.35 + Math.sin(time * 8.2) * 0.1;
      scarfB.rotation.x = -0.02 - Math.min(1, speedAbs / 6) * 0.28 + Math.sin(time * 9.6 + 1.2) * 0.12;
      scarfA.rotation.z = Math.sin(time * 6.8) * 0.08; scarfB.rotation.z = Math.sin(time * 7.5 + 0.5) * 0.08;
    },
  };
}
