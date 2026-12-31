// A short cloth simulation: let the garment drop onto the body and settle.
// Position-based dynamics. Edges resist stretching, facing corners resist
// folding, and a distance lookup keeps every point outside the body.
import { edges } from './meshops.js';

// `length(a, b, d)` gives the true cloth length between two points that start
// d apart, so a big garment can start slim and buckle into folds.
// `side` (-1, 0, 1 per point) keeps each leg on its own side of the middle.
// `gap` is how far each point must stay from the skin.
// `hold` (0..1 per point) keeps the parts that rest on the shoulders in place.
export function settle(m, touch, { steps = 90, passes = 8, stretch = 0.9, bend = 0.1, gap, slack = 1.01, weight = 1, hold = null, top = 150, give = 0.02, length = null, side = null } = {}) {
  const n = m.p.length / 3;
  const x = Float64Array.from(m.p);
  const prev = Float64Array.from(m.p);
  const list = [...edges(m.t, n).values()];
  const dist = (a, b) => Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]);
  const rest = (a, b) => (length ? length(a, b, dist(a, b)) : dist(a, b)) * slack;
  const folds = list.filter((e) => e.o2 >= 0);
  const count = list.length + folds.length;
  const A = new Int32Array(count);
  const B = new Int32Array(count);
  const L = new Float64Array(count);
  const K = new Float64Array(count);
  list.forEach((e, i) => {
    A[i] = e.a;
    B[i] = e.b;
    L[i] = rest(e.a, e.b);
    K[i] = stretch * 0.5;
  });
  folds.forEach((e, j) => {
    const i = list.length + j;
    A[i] = e.o1;
    B[i] = e.o2;
    L[i] = rest(e.o1, e.o2);
    K[i] = bend * 0.5;
  });
  // Tiny irregularities, so folds form as they do in real cloth.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < n * 3; i++) prev[i] += rand() * 0.02;

  const dir = [0, 0, 0];
  const g = -0.03 * weight;
  const start = Float64Array.from(m.p);
  for (let s = 0; s < steps; s++) {
    const damp = s < steps * 0.6 ? 0.985 : 0.93;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      for (let c = 0; c < 3; c++) {
        const v = Math.max(-0.8, Math.min(0.8, (x[o + c] - prev[o + c]) * damp));
        prev[o + c] = x[o + c];
        x[o + c] += v + (c === 1 ? g : 0);
      }
    }
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (hold && hold[i] > 0) for (let c = 0; c < 3; c++) x[o + c] += (start[o + c] - x[o + c]) * hold[i];
      // Woven or knitted cloth barely lengthens, however heavy it is.
      const low = start[o + 1] - 0.3 - Math.max(0, top - start[o + 1]) * give;
      if (x[o + 1] < low) x[o + 1] = low;
    }
    for (let k = 0; k < passes; k++) {
      for (let q = 0; q < count; q++) {
        // Alternate direction so corrections do not drift one way.
        const i = k & 1 ? count - 1 - q : q;
        const a = A[i] * 3;
        const b = B[i] * 3;
        const dx = x[b] - x[a];
        const dy = x[b + 1] - x[a + 1];
        const dz = x[b + 2] - x[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const f = ((d - L[i]) / d) * K[i];
        x[a] += dx * f;
        x[a + 1] += dy * f;
        x[a + 2] += dz * f;
        x[b] -= dx * f;
        x[b + 1] -= dy * f;
        x[b + 2] -= dz * f;
      }
      if (k % 4 === 3 || k === passes - 1)
        for (let i = 0; i < n; i++) {
          const o = i * 3;
          if (side && side[i] && x[o] * side[i] < 0.25) x[o] = 0.25 * side[i];
          if (x[o + 1] < 1) x[o + 1] = 1;
          const d = touch(x[o], x[o + 1], x[o + 2], dir);
          const room = gap[i];
          if (d >= room) continue;
          const push = Math.min(room - d, 1.5);
          x[o] += dir[0] * push;
          x[o + 1] += dir[1] * push;
          x[o + 2] += dir[2] * push;
          // Friction: cloth resting on the body hardly slides.
          for (let c = 0; c < 3; c++) prev[o + c] += (x[o + c] - prev[o + c]) * 0.75;
        }
    }
  }
  return Array.from(x);
}
