// Turns a distance field into a triangle mesh (surface nets), working only in
// the blocks that contain surface, then snapping every vertex onto the field.
import { combine, localParts } from './field.js';

const B = 4; // cells per block side

// Fill a grid with distances: exact near the surface, approximate elsewhere.
// box: { min:[x,y,z], max:[x,y,z] }. With mirror=true only x >= 0 is computed.
function sample(parts, box, h, mirror) {
  const ox = mirror ? -h / 2 : box.min[0];
  const [oy, oz] = [box.min[1], box.min[2]];
  const blocks = [box.max[0] - ox, box.max[1] - oy, box.max[2] - oz].map((v) => Math.ceil(v / h / B) + 1);
  const [bx, by, bz] = blocks;
  const nx = bx * B + 1;
  const ny = by * B + 1;
  const nz = bz * B + 1;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const all = combine(parts);
  const radius = (B * h * Math.sqrt(3)) / 2;
  const active = [];

  for (let k = 0; k < bz; k++)
    for (let j = 0; j < by; j++)
      for (let i = 0; i < bx; i++) {
        const cx = ox + (i + 0.5) * B * h;
        const cy = oy + (j + 0.5) * B * h;
        const cz = oz + (k + 0.5) * B * h;
        const d = all(cx, cy, cz);
        const near = Math.abs(d) < radius * 1.7 + h * 2;
        const local = near ? localParts(parts, cx, cy, cz, radius + h) : null;
        const f = near ? combine(local) : null;
        if (near) active.push([i, j, k, f]);
        for (let c = 0; c < B; c++)
          for (let b = 0; b < B; b++) {
            let o = i * B + (j * B + b) * sy + (k * B + c) * sz;
            for (let a = 0; a < B; a++, o++) {
              grid[o] = near ? f(ox + (i * B + a) * h, oy + (j * B + b) * h, oz + (k * B + c) * h) : d;
            }
          }
      }

  return { grid, active, ox, oy, oz, nx, ny, nz, sx, sy, sz };
}

// A fast distance lookup for collisions, symmetrical in x.
// Returns the distance and writes the outward direction into `out`.
export function distanceLookup(parts, box, h) {
  const { grid, ox, oy, oz, nx, ny, nz, sy, sz } = sample(parts, box, h, true);
  return (x, y, z, out) => {
    const flip = x < 0 ? -1 : 1;
    const gx = (x * flip - ox) / h;
    const gy = (y - oy) / h;
    const gz = (z - oz) / h;
    if (gx < 0 || gy < 0 || gz < 0 || gx >= nx - 2 || gy >= ny - 2 || gz >= nz - 2) return 99;
    const i = gx | 0;
    const j = gy | 0;
    const k = gz | 0;
    const u = gx - i;
    const v = gy - j;
    const w = gz - k;
    const o = i + j * sy + k * sz;
    const a = grid[o], b = grid[o + 1], c = grid[o + sy], d = grid[o + sy + 1];
    const e = grid[o + sz], f = grid[o + sz + 1], g = grid[o + sz + sy], q = grid[o + sz + sy + 1];
    const ab = a + (b - a) * u, cd = c + (d - c) * u, ef = e + (f - e) * u, gq = g + (q - g) * u;
    const lo = ab + (cd - ab) * v;
    const hi = ef + (gq - ef) * v;
    if (out) {
      const dx = ((b - a) * (1 - v) + (d - c) * v) * (1 - w) + ((f - e) * (1 - v) + (q - g) * v) * w;
      const dy = (cd - ab) * (1 - w) + (gq - ef) * w;
      const dz = hi - lo;
      const l = Math.hypot(dx, dy, dz) || 1;
      out[0] = (dx / l) * flip;
      out[1] = dy / l;
      out[2] = dz / l;
    }
    return lo + (hi - lo) * w;
  };
}

export function mesh(parts, box, h, mirror = false) {
  const { grid, active, ox, oy, oz, nx, ny, nz, sx, sy, sz } = sample(parts, box, h, mirror);
  const cellVertex = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const nor = [];
  const idx = [];
  const e = h * 0.15;

  for (const [bi, bj, bk, f] of active)
    for (let k = bk * B; k < bk * B + B; k++)
      for (let j = bj * B; j < bj * B + B; j++)
        for (let i = bi * B; i < bi * B + B; i++) {
          const o = i + j * sy + k * sz;
          let mask = 0;
          for (let c = 0; c < 8; c++) if (grid[o + (c & 1) + (c & 2 ? sy : 0) + (c & 4 ? sz : 0)] < 0) mask |= 1 << c;
          if (mask === 0 || mask === 255) continue;
          let x = 0;
          let y = 0;
          let z = 0;
          let n = 0;
          for (let c = 0; c < 8; c++)
            for (let ax = 0; ax < 3; ax++) {
              const bit = 1 << ax;
              if (c & bit) continue;
              const c2 = c | bit;
              if (((mask >> c) & 1) === ((mask >> c2) & 1)) continue;
              const v0 = grid[o + (c & 1) + (c & 2 ? sy : 0) + (c & 4 ? sz : 0)];
              const v1 = grid[o + (c2 & 1) + (c2 & 2 ? sy : 0) + (c2 & 4 ? sz : 0)];
              const t = v0 / (v0 - v1);
              x += (c & 1) + (ax === 0 ? t : 0);
              y += ((c >> 1) & 1) + (ax === 1 ? t : 0);
              z += ((c >> 2) & 1) + (ax === 2 ? t : 0);
              n++;
            }
          x = ox + (i + x / n) * h;
          y = oy + (j + y / n) * h;
          z = oz + (k + z / n) * h;
          const onSeam = mirror && i === 0;
          if (onSeam) x = 0;
          let gx, gy, gz;
          for (let pass = 0; pass < 2; pass++) {
            const a = f(x + e, y - e, z - e);
            const b = f(x - e, y - e, z + e);
            const c = f(x - e, y + e, z - e);
            const d = f(x + e, y + e, z + e);
            gx = onSeam ? 0 : a - b - c + d;
            gy = -a - b + c + d;
            gz = -a + b - c + d;
            const len = Math.hypot(gx, gy, gz) || 1;
            if (pass === 0) {
              // One Newton step along the gradient, limited to half a cell.
              const slope = len / (4 * e);
              const step = Math.max(-h / 2, Math.min(h / 2, (a + b + c + d) / 4 / Math.max(slope, 0.3)));
              x -= (gx / len) * step;
              y -= (gy / len) * step;
              z -= (gz / len) * step;
            }
            gx /= len;
            gy /= len;
            gz /= len;
          }
          cellVertex[o] = pos.length / 3;
          pos.push(x, y, z);
          nor.push(gx, gy, gz);
        }

  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  const strides = [sx, sy, sz];
  for (const [bi, bj, bk] of active)
    for (let k = bk * B; k < bk * B + B; k++)
      for (let j = bj * B; j < bj * B + B; j++)
        for (let i = bi * B; i < bi * B + B; i++) {
          const o = i + j * sy + k * sz;
          const inside = grid[o] < 0;
          for (let ax = 0; ax < 3; ax++) {
            if (inside === grid[o + strides[ax]] < 0) continue;
            const u = (ax + 1) % 3;
            const v = (ax + 2) % 3;
            const ijk = [i, j, k];
            if (ijk[u] === 0 || ijk[v] === 0) continue;
            const su = strides[u];
            const sv = strides[v];
            quad(cellVertex[o - su - sv], cellVertex[o - sv], cellVertex[o], cellVertex[o - su], !inside);
          }
        }

  return mirror ? mirrored(pos, nor, idx) : pack(pos, nor, idx);
}

function mirrored(pos, nor, idx) {
  const count = pos.length / 3;
  const twin = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    if (pos[i * 3] === 0) twin[i] = i;
    else {
      twin[i] = pos.length / 3;
      pos.push(-pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      nor.push(-nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
    }
  }
  const n = idx.length;
  for (let i = 0; i < n; i += 3) idx.push(twin[idx[i]], twin[idx[i + 2]], twin[idx[i + 1]]);
  return pack(pos, nor, idx);
}

const pack = (pos, nor, idx) => ({
  positions: new Float32Array(pos),
  normals: new Float32Array(nor),
  index: new Uint32Array(idx),
});
