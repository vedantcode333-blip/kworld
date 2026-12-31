// Real Kathmandu map data, decoded from the original game's city data
// (OpenStreetMap-derived): roads, rivers/ponds, green areas, place names.
// Coordinates are metres, +x east, +z south, origin at Basantapur.

export const OD = { ready: false, world: null, roads: [], water: [], green: [], names: [], places: [] };

const Q = new URLSearchParams(location.search);
const BASE = (Q.get('orig') === '0') ? '' : 'orig/';

export async function loadGeo() {
  if (OD.ready) return OD;
  const res = await fetch(`${BASE}data/world.json`);
  if (!res.ok) throw new Error(`map data ${res.status}`);
  const w = await res.json();
  OD.world = w; OD.names = w.names || [];
  OD.roads = decodeRoads(w.roads, OD.names);
  OD.water = decodeShapes(w.water);
  OD.green = decodeShapes(w.green);
  OD.places = w.places || [];
  OD.landmarks = w.landmarks || [];
  OD.colliders = w.colliders || [];
  try {
    const r2 = await fetch(`${BASE}data/places39.json`);
    if (r2.ok) OD.places39 = await r2.json();
  } catch (e) { /* optional */ }
  OD.ready = true;
  return OD;
}

// Water / green: header 0, absolute pair at 0-1, delta pairs from index 2. Decimetres.
function decodeShapes(list) {
  const out = [];
  for (const raw of list || []) {
    const a = raw.slice();
    for (let i = 2; i < a.length; i++) a[i] += a[i - 2];
    const pts = [];
    for (let i = 0; i + 1 < a.length; i += 2) pts.push([a[i] / 10, a[i + 1] / 10]);
    if (pts.length >= 2) out.push(pts);
  }
  return out;
}

// Roads: [class, flags(bit0 = oneway), nameIndex (-1 none), halfWidth_dm, x0, z0, dx, dz, ...] in decimetres.
function decodeRoads(list, names) {
  const out = [];
  for (const raw of list || []) {
    const a = raw.slice();
    const c = a[0], one = (a[1] & 1) === 1, ni = a[2], hw = a[3];
    for (let i = 6; i < a.length; i++) a[i] += a[i - 2];
    const pts = [];
    for (let i = 4; i + 1 < a.length; i += 2) pts.push([a[i] / 10, a[i + 1] / 10]);
    if (pts.length < 2) continue;
    const width = Math.max(2.2, hw / 5);
    const type = c <= 3 ? (hw >= 43 ? 'ring' : 'main') : c === 4 ? (hw >= 31 ? 'main' : 'lane') : c <= 8 ? 'lane' : 'path';
    const name = ni >= 0 && names[ni] ? names[ni][0] : null;
    out.push({ c, one, hw, name, type, width, pts });
  }
  return out;
}
