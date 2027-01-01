// A hood, worn down: a soft bag that lies round the neck and hangs at the back.
import { clamp, lerp, smoothstep } from '../body/field.js';
import { settle } from './cloth.js';
import { edges, normals } from './meshops.js';

// The neckline of a garment, by angle from the front.
function neckline(g) {
  const edge = g.attrs[2].data;
  const rim = [];
  for (const { a, b, o2 } of edges(g.t, g.p.length / 3).values()) {
    if (o2 >= 0) continue;
    for (const v of [a, b]) if (Math.abs(edge[v * 4 + 2]) < 0.4) rim.push([Math.atan2(g.p[v * 3], g.p[v * 3 + 2] - g.ridge), g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2]]);
  }
  if (rim.length < 12) return null;
  rim.forEach((q) => q[0] < 0 && (q[0] += 2 * Math.PI));
  rim.sort((a, b) => a[0] - b[0]);
  const first = g.jacket ? Math.max(rim[0][0], 0.02) : 0;
  const around = (angle) => {
    const a = clamp(angle, rim[0][0], rim.at(-1)[0]);
    const hi = Math.max(1, rim.findIndex((q) => q[0] >= a));
    const [p, q] = [rim[hi - 1], rim[hi]];
    const f = clamp((a - p[0]) / (q[0] - p[0] || 1), 0, 1);
    return [1, 2, 3].map((c) => lerp(p[c], q[c], f));
  };
  return { rim, first, around };
}

const ROWS = 26;

// How far what is already worn stands off the skin, by place on the skin.
export function clearance(touch, meshes, low) {
  const cell = 2.5;
  const key = (q) => q.map((v) => Math.floor(v / cell) + 99).reduce((a, v) => a * 999 + v, 0);
  const far = new Map();
  const dir = [0, 0, 0];
  const foot = (x, y, z) => {
    const d = touch(x, y, z, dir);
    return [d, [x - dir[0] * d, y - dir[1] * d, z - dir[2] * d]];
  };
  for (const { positions: p } of meshes)
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1] < low) continue;
      const [d, at] = foot(p[i], p[i + 1], p[i + 2]);
      const k = key(at);
      if (d < 14 && d > (far.get(k) ?? 0)) far.set(k, d);
    }
  return (x, y, z) => {
    const [, at] = foot(x, y, z);
    let most = 0;
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) most = Math.max(most, far.get(key([at[0] + a * cell, at[1] + b * cell, at[2] + c * cell])) ?? 0);
    return most;
  };
}

// `g` is a finished garment, `over` how far its surroundings stand off the skin.
// `outside` holds finished meshes worn over it, which the hood has to clear.
export function makeHood(g, { over, outside, columns = 73 }) {
  const ring = neckline(g);
  if (!ring) return null;
  const { rim, first, around } = ring;

  const open = g.jacket;
  const N = columns;
  const P = [];
  const gap = [];
  const hold = [];
  const flat = [];
  const trims = [];
  const E = [];
  const size = g.hood.size;
  const turns = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    const a = first + (2 * Math.PI - 2 * first) * f;
    const seam = around(a);
    const back = (1 - Math.cos(a)) / 2;
    const side = Math.abs(Math.sin(a));
    const down = lerp(0.15, 20 * size, smoothstep(0.42, 1, back) ** 1.15);
    const rise = (lerp(3, 3.4, smoothstep(0, 0.5, back)) - 0.6 * side * side + (outside.length ? 2 * smoothstep(0, 0.3, back) : 0)) * size;
    const length = down * 2 + rise;
    // Where along the cloth the bag folds back up.
    const TURN = clamp(down / length, 0.04, 0.45);
    turns.push(TURN);
    for (let j = 0; j < ROWS; j++) {
      const t = j / (ROWS - 1);
      const inner = t < TURN;
      const q = inner ? t / TURN : (t - TURN) / (1 - TURN);
      const y = inner ? -down * q : lerp(-down, rise, q);
      const depth = clamp(-y / 20, 0, 1);
      // Full where it folds, and leaning away from the neck at its open edge.
      const puff = (inner ? 0.5 + 0.8 * q : 1.5 + (1.4 + 2.2 * back) * Math.sin(Math.PI * Math.min(1, 0.25 + q * 0.75))) ;
      // The sides of the bag come in towards its rounded foot.
      const narrow = 1 + back * (0.55 * Math.sin(Math.PI * Math.min(1, 0.15 + depth * 0.95)) - 0.05);
      const wave = 0.35 * Math.sin(a * 5 + y * 0.5) * back;
      P.push((seam[0] + Math.sin(a) * puff) * narrow, seam[1] + y, seam[2] + Math.cos(a) * (puff + wave));
      const free = smoothstep(0, 0.14, t);
      gap.push(lerp(g.thickness + 0.1, over + (inner ? 0.12 : 0.3 + g.thickness * 1.4), free));
      hold.push(j === 0 ? 1 : j === 1 ? 0.5 : j === ROWS - 1 ? 0.05 : 0.02);
      // Its own piece of pattern, far from any print.
      flat.push(500 + (a - Math.PI) * 13, 500 + t * length);
      E.push(900, 50, g.collar + (1 - t) * (down * (1 - TURN) + rise) + 0.02, -50);
      trims.push((a - Math.PI) * 13, side < 0.9 && back > 0.5 ? P.at(-3) : 99, 99, 99);
    }
  }
  const T = [];
  for (let i = 0; i + 1 < N; i++)
    for (let j = 0; j + 1 < ROWS; j++) {
      const k = i * ROWS + j;
      // A pullover's hood closes at the front.
      const next = !open && i === N - 2 ? j : k + ROWS;
      T.push(k, next, k + 1, k + 1, next, next + 1);
    }
  const clear = outside.length ? clearance(g.touch, outside, Math.min(...rim.map((q) => q[2])) - 26) : null;
  if (clear) {
    let room = gap.map((_, k) => clear(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]));
    for (let pass = 0; pass < 10; pass++)
      room = room.map((v, k) => {
        const [i, j] = [Math.floor(k / ROWS), k % ROWS];
        const near = [room[Math.max(0, i - 1) * ROWS + j], room[Math.min(N - 1, i + 1) * ROWS + j], room[i * ROWS + Math.max(0, j - 1)], room[i * ROWS + Math.min(ROWS - 1, j + 1)]];
        return Math.max(v * 0.98, near.reduce((a, b) => a + b) / 4);
      });
    room.forEach((v, k) => { if (k % ROWS > 1) gap[k] = Math.max(gap[k], v + (k % ROWS < ROWS * turns[Math.floor(k / ROWS)] ? 0.25 : 0.5 + g.thickness)); });
  }
  // Lift it clear of the shoulders first, so it settles on top of them.
  const dir = [0, 0, 0];
  for (let pass = 0; pass < 4; pass++)
    for (let k = 0; k < gap.length; k++) {
      const d = g.touch(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], dir);
      if (d < gap[k]) for (let c = 0; c < 3; c++) P[k * 3 + c] += dir[c] * (gap[k] - d);
    }
  const p = settle({ p: P, t: T }, g.touch, { steps: 46, passes: 6, gap, bend: 0.55, stretch: 0.9, weight: 0.8, slack: 1.01, hold, top: Math.max(...rim.map((q) => q[2])) + 6, give: 0.05 });
  // Ease out pinches, leaving the seam where it is.
  const last = (N - 1) * ROWS;
  for (let pass = 0; pass < 14; pass++) {
    const was = p.slice();
    for (let i = open ? 1 : 0; i < N - 1; i++)
      for (let j = 1; j < ROWS; j++) {
        const k = i * ROWS + j;
        const near = [i ? k - ROWS : last - ROWS + j, open || i < N - 2 ? k + ROWS : j, k - 1, j + 1 < ROWS ? k + 1 : k];
        for (let c = 0; c < 3; c++) p[k * 3 + c] += 0.5 * (near.reduce((q, v) => q + was[v * 3 + c], 0) / 4 - was[k * 3 + c]);
      }
  }
  for (let k = 0; k < gap.length; k++) {
    const d = g.touch(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], dir);
    if (k % ROWS && d < gap[k]) for (let c = 0; c < 3; c++) p[k * 3 + c] += dir[c] * (gap[k] - d);
  }
  // The outside of the cloth faces away from the neck once it has folded over.
  const nor = normals(p, T);
  const mid = (Math.floor(N / 2) * ROWS + ROWS - 6) * 3;
  if (nor[mid + 2] > 0) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
  const period = open ? 0 : 2 * Math.PI * 13;
  return { p, t: T, attrs: [{ size: 2, data: flat, period }, { size: 2, data: flat.map(() => 0) }, { size: 4, data: E }, { size: 4, data: trims, period }] };
}

// A shirt's collar: a band standing round the neck and, unless it is a band
// collar, a leaf folded over it that lengthens into points.
export function makeCollar(g, { covered, columns = 141 }) {
  const ring = neckline(g);
  if (!ring) return null;
  const { first, around } = ring;
  const { leaf, stand, base } = g.collared;
  const UP = 6;
  const DOWN = leaf ? 12 : 0;
  const M = UP + 1 + DOWN;
  const N = columns;
  const p = [];
  const flat = [];
  const E = [];
  const trims = [];
  const gap = [];
  const dir = [0, 0, 0];
  const feel = (q) => g.touch(q[0], q[1], q[2], dir);
  for (let i = 0; i < N; i++) {
    // Columns crowd towards the front, where the points are.
    const f = (i / (N - 1)) * 2 - 1;
    const turn = Math.PI - first;
    const a = Math.PI + turn * Math.sign(f) * (1 - (1 - Math.abs(f)) ** 1.35);
    const s = a < Math.PI ? 1 : -1;
    const from = Math.PI - Math.abs(a - Math.PI); // 0 at the front
    const ahead = smoothstep(1.5, first, from);
    const out = [Math.sin(a), 0, Math.cos(a)];
    const q = around(a);
    const high = lerp(stand, stand * 0.72, ahead);
    for (let j = 0; j <= UP; j++) {
      const t = j / UP;
      const c = [q[0], q[1] + high * t, q[2]];
      // Draw in to the neck as it rises, but never tight.
      for (let k = 0; k < 4; k++) {
        const d = feel(c);
        const want = lerp(Math.max(d, base + 0.1), base + 0.55 + 0.5 * ahead, smoothstep(0, 0.9, t));
        for (const v of [0, 2]) c[v] += dir[v] * (want - d) * 0.8;
      }
      // The two ends meet without crossing.
      if (c[0] * s < 0.05) c[0] = 0.05 * s;
      p.push(...c);
      flat.push(500 + (a - Math.PI) * 8, 500 + high * t);
      E.push(900, 50, leaf ? 40 : 0.02 + high * (1 - t), -50);
      trims.push((a - Math.PI) * 8, 99, 99, 99);
      gap.push(0);
    }
    if (!leaf) continue;
    let c = p.slice(-3);
    const long = leaf + 2.9 * ahead ** 3;
    for (let j = 1; j <= DOWN; j++) {
      const t = j / DOWN;
      const step = long / DOWN;
      const d = [out[0] * 0.5 + s * 0.62 * ahead ** 2, -1, out[2] * 0.5];
      const l = Math.hypot(...d);
      c = c.map((v, k) => v + (d[k] / l) * step);
      const room = base + (covered ? 0.16 : 0.3) + g.thickness + 0.25 * Math.sin(Math.PI * t) + lerp(0.55 + 0.5 * ahead, 0, smoothstep(0, 0.5, t));
      for (let k = 0; k < 3; k++) {
        const now = feel(c);
        if (now < room) for (const v of [0, 1, 2]) c[v] += dir[v] * (room - now);
      }
      p.push(...c);
      flat.push(500 + (a - Math.PI) * 11, 520 + long * t);
      E.push(900, 50, Math.min(long * (1 - t), (from - first) * 8) + 0.02, -50);
      trims.push((a - Math.PI) * 11, 99, 99, 99);
      gap.push(room);
    }
  }
  const T = [];
  for (let i = 0; i + 1 < N; i++)
    for (let j = 0; j + 1 < M; j++) {
      const k = i * M + j;
      T.push(k, k + M, k + 1, k + 1, k + M, k + M + 1);
    }
  for (let pass = 0; pass < 9; pass++) {
    const was = p.slice();
    for (let i = 0; i < N; i++)
      for (let j = 1; j < M; j++) {
        const k = i * M + j;
        // Edges smooth along themselves, so points stay sharp.
        const near = i === 0 || i === N - 1 ? (j + 1 < M ? [k - 1, k + 1] : []) : j + 1 < M ? [k - M, k + M, k - 1, k + 1] : [k - M, k + M];
        if (!near.length) continue;
        for (let c = 0; c < 3; c++) p[k * 3 + c] += 0.4 * (near.reduce((q, v) => q + was[v * 3 + c], 0) / near.length - was[k * 3 + c]);
      }
    for (let k = 0; k < gap.length; k++) {
      if (!gap[k]) continue;
      const q = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
      const d = feel(q);
      if (d < gap[k]) for (let c = 0; c < 3; c++) p[k * 3 + c] += dir[c] * (gap[k] - d);
    }
  }
  // The leaf shows the outside of the cloth.
  const nor = normals(p, T);
  const mid = (Math.floor(N / 2) * M + M - 2) * 3;
  if (nor[mid + 2] > 0) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
  return { p, t: T, attrs: [{ size: 2, data: flat }, { size: 2, data: flat.map(() => 0) }, { size: 4, data: E }, { size: 4, data: trims }] };
}
