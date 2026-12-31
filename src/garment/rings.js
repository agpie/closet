// Reading a body as a stack of rings, shared by every garment.
import { clamp, lerp, smoothstep } from '../body/field.js';
import { outline } from '../body/body.js';

export const ANGLES = 48;
export const TAU = 2 * Math.PI;

// The taut outline of a field at height y: its radius at each angle from the
// front (0) round to the back (pi), and its length.
export function ringAt(field, y, cz) {
  const pts = outline(field, y, 0, cz, true, 36);
  const row = new Float64Array(ANGLES + 1);
  let length = 0;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    length += Math.hypot(ax - bx, az - bz);
    const ex = bx - ax;
    const ez = bz - az;
    for (let j = 0; j <= ANGLES; j++) {
      const a = (j / ANGLES) * Math.PI;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = (ax * ez - (az - cz) * ex) / det;
      const s = (ax * dz - (az - cz) * dx) / det;
      if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) row[j] = Math.max(row[j], t);
    }
  }
  return { row, length };
}

// Smooth reading from a table of rings: angle 0..pi, height 0..1.
export function lookup(table, a, up) {
  const levels = table.length;
  const v = clamp(up, 0, 0.99999) * (levels - 1);
  const w = clamp(a / Math.PI, 0, 0.99999) * ANGLES;
  const i = Math.floor(v);
  const j = Math.floor(w);
  return lerp(lerp(table[i][j], table[i][j + 1], w - j), lerp(table[i + 1][j], table[i + 1][j + 1], w - j), v - i);
}

// How far the layers underneath stand off the skin at height y. Each entry in
// the stack is [top edge, bulk]; trousers stop at the waist, tops never do.
export function bulkAt(under, y) {
  let most = 0;
  for (const [top, bulk] of under?.stack ?? []) most = Math.max(most, top > 900 ? bulk : bulk * smoothstep(top + 1.5, top - 1.5, y));
  return most;
}
