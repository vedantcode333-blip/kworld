// Spatial hash and circle-vs-box collision helpers.

export class Colliders {
  constructor(cell = 30) {
    this.cell = cell;
    this.grid = new Map();
    this.list = [];
  }
  key(cx, cz) { return cx * 100003 + cz; }
  insert(c) {
    const id = this.list.length;
    this.list.push(c);
    const minx = Math.floor((c.x - c.bx) / this.cell), maxx = Math.floor((c.x + c.bx) / this.cell);
    const minz = Math.floor((c.z - c.bz) / this.cell), maxz = Math.floor((c.z + c.bz) / this.cell);
    for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
      const k = this.key(ix, iz);
      let b = this.grid.get(k);
      if (!b) { b = []; this.grid.set(k, b); }
      b.push(id);
    }
    return id;
  }
  addBox(x, z, hw, hd, yaw = 0, extra = {}) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const bx = Math.abs(hw * c) + Math.abs(hd * s);
    const bz = Math.abs(hw * s) + Math.abs(hd * c);
    return this.insert({ kind: 'box', x, z, hw, hd, yaw, cos: c, sin: s, bx, bz, ...extra });
  }
  addCircle(x, z, r, extra = {}) {
    return this.insert({ kind: 'circle', x, z, r, bx: r, bz: r, ...extra });
  }
  query(x, z, r, out = new Set()) {
    const c = this.cell;
    const minx = Math.floor((x - r) / c), maxx = Math.floor((x + r) / c);
    const minz = Math.floor((z - r) / c), maxz = Math.floor((z + r) / c);
    for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
      const b = this.grid.get(this.key(ix, iz));
      if (b) for (const id of b) {
        const col = this.list[id];
        if (col && Math.abs(col.x - x) <= col.bx + r && Math.abs(col.z - z) <= col.bz + r) out.add(col);
      }
    }
    return out;
  }
  overlapsBox(x, z, hw, hd, yaw = 0, margin = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const bx = Math.abs(hw * c) + Math.abs(hd * s) + margin;
    const bz = Math.abs(hw * s) + Math.abs(hd * c) + margin;
    const set = this.query(x, z, Math.max(bx, bz));
    for (const col of set) {
      if (Math.abs(col.x - x) < col.bx + bx && Math.abs(col.z - z) < col.bz + bz) return true;
    }
    return false;
  }
  overlapsCircle(x, z, r, margin = 0) {
    const set = this.query(x, z, r + margin);
    for (const col of set) {
      if (col.kind === 'circle') { if (Math.hypot(col.x - x, col.z - z) < col.r + r + margin) return true; }
      else if (Math.abs(col.x - x) < col.bx + r + margin && Math.abs(col.z - z) < col.bz + r + margin) return true;
    }
    return false;
  }
  // Pushes a circle out of nearby solid shapes. Mutates result object {x,z,nx,nz,hit,kind}.
  resolveCircle(x, z, r, res = {}) {
    res.hit = false; res.nx = 0; res.nz = 0; res.kind = null; res.col = null;
    const set = this.query(x, z, r + 0.5);
    let px = x, pz = z;
    for (const col of set) {
      if (col.kind === 'circle') {
        let dx = px - col.x, dz = pz - col.z;
        let d = Math.hypot(dx, dz);
        const min = r + col.r;
        if (d < min) {
          if (d < 1e-5) { dx = 1; dz = 0; d = 1; }
          const nx = dx / d, nz = dz / d;
          px = col.x + nx * min; pz = col.z + nz * min;
          res.hit = true; res.nx = nx; res.nz = nz; res.kind = col.kind; res.col = col;
        }
      } else {
        const dx = px - col.x, dz = pz - col.z;
        let lx = dx * col.cos - dz * col.sin;
        let lz = dx * col.sin + dz * col.cos;
        const qx = Math.max(-col.hw, Math.min(col.hw, lx));
        const qz = Math.max(-col.hd, Math.min(col.hd, lz));
        let ex = lx - qx, ez = lz - qz;
        let d = Math.hypot(ex, ez);
        if (d < r - 1e-5) {
          if (d > 1e-5) {
            const push = r - d;
            lx += (ex / d) * push; lz += (ez / d) * push;
            res.nx = (ex / d) * col.cos + (ez / d) * col.sin;
            res.nz = -(ex / d) * col.sin + (ez / d) * col.cos;
          } else {
            // Centre is inside the rectangle: leave through the nearest face.
            const pxl = col.hw - lx, pxr = col.hw + lx, pzl = col.hd - lz, pzr = col.hd + lz;
            const m = Math.min(pxl, pxr, pzl, pzr);
            let nx = 0, nz = 0;
            if (m === pxl) { lx = col.hw + r; nx = 1; }
            else if (m === pxr) { lx = -col.hw - r; nx = -1; }
            else if (m === pzl) { lz = col.hd + r; nz = 1; }
            else { lz = -col.hd - r; nz = -1; }
            res.nx = nx * col.cos + nz * col.sin;
            res.nz = -nx * col.sin + nz * col.cos;
          }
          px = col.x + lx * col.cos + lz * col.sin;
          pz = col.z - lx * col.sin + lz * col.cos;
          res.hit = true; res.kind = col.kind; res.col = col;
        }
      }
    }
    res.x = px; res.z = pz;
    return res;
  }
}
