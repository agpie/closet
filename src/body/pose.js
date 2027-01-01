// Poses. Clothes settle on a body standing straight with its arms held out.
// Afterwards body and clothes are bent together around the joints, by one rule
// that depends only on where a point is, so layers keep their order.
import { clamp, lerp, smoothstep } from './field.js';

// Angles in radians, distances in centimetres for a 178 cm body. The left side
// is x > 0. `sway` shifts the hips, `roll` drops one of them, and the spine
// answers the other way. Feet move from where they stand.
const arm = (out, swing, elbow, twist = 0) => ({ out, swing, elbow, twist });
const foot = (dx = 0, dz = 0, turn = 0, heel = 0) => ({ dx, dz, turn, heel });
const STRAIGHT = { sway: 0, roll: 0, turn: 0, spine: 0, chest: 0, twist: 0, lean: 0, head: [0, 0, 0], arms: null, feet: [foot(), foot()] };
export const POSES = {
  Straight: STRAIGHT,
  Relaxed: { ...STRAIGHT, sway: 1.5, roll: 0.03, spine: -0.035, chest: -0.012, lean: 0.012, head: [0.03, 0.1, 0.012], arms: [arm(0.07, 0, 0.26, 0.75), arm(0.08, 0.04, 0.34, 0.8)], feet: [foot(-0.6, -0.8, 0.05), foot(-1.8, 3, 0.16)] },
  Casual: { ...STRAIGHT, sway: 4, roll: 0.085, turn: 0.07, spine: -0.1, chest: -0.035, twist: -0.1, lean: 0.01, head: [0.03, 0.22, 0.05], arms: [arm(0.06, -0.08, 0.24, 0.7), arm(0.09, 0.08, 0.5, 0.8)], feet: [foot(-2, -2, 0.1), foot(-5, 8, 0.34)] },
  Walking: { ...STRAIGHT, sway: 0.6, roll: 0.02, turn: -0.09, spine: -0.02, twist: 0.17, lean: 0.03, head: [0.01, -0.06, 0], arms: [arm(0.08, -0.23, 0.22, 0.4), arm(0.08, 0.23, 0.52, 0.5)], feet: [foot(-3.5, 20, 0), foot(-3.5, -17, 0.06, 0.42)] },
};

// ---- Small rigid transforms: 3 rows of rotation, then a shift ----
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const mul = (a, b) => {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    o[9 + r] = a[r * 3] * b[9] + a[r * 3 + 1] * b[10] + a[r * 3 + 2] * b[11] + a[9 + r];
  }
  return o;
};
const at = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r * 3] * x + m[r * 3 + 1] * y + m[r * 3 + 2] * z + m[9 + r]);
const shift = (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
const rx = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0];
const ry = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a), 0, 0, 0];
const rz = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1, 0, 0, 0];
const about = (p, m) => mul(mul(shift(...p), m), shift(-p[0], -p[1], -p[2]));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
// The turn that takes one direction (and roughly one facing) to another.
const aim = (d0, f0, d1, f1) => {
  const axes = (d, f) => {
    const x = unit(d);
    const y = unit(sub(f, x.map((v) => v * dot(f, x))));
    return [x, y, cross(x, y)];
  };
  const [a, b] = [axes(d0, f0), axes(d1, f1)];
  const o = new Array(12).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += b[k][r] * a[k][c];
  return o;
};

// Where each bone ends up. `outs` are the arm angles, left and right.
function bones(rig, pose, outs) {
  const { u } = rig;
  const k = u; // distances grow with the body
  const mid = [0, rig.hip, -1 * u];
  let drop = 0;
  const pelvisAt = () => mul(shift(pose.sway * k, -drop, 0), about(mid, mul(ry(pose.turn), rz(pose.roll))));
  const ankle = (s) => [s * rig.stance, rig.ankle, -1.9 * u];
  const toes = [];
  const feet = pose.feet.map((f, i) => {
    const s = i ? -1 : 1;
    const ball = [s * rig.stance, 0.5, 9 * u];
    const flat = mul(shift(s * f.dx * k, 0, f.dz * k), about(ankle(s), ry(s * f.turn)));
    toes.push(flat); // the toes stay down when the heel lifts
    return mul(flat, about(ball, rx(f.heel)));
  });
  const legs = (pelvis) => [0, 1].map((i) => {
    const s = i ? -1 : 1;
    const H = [s * rig.legX, rig.crotch + 6 * u, -0.5 * u];
    const K = [s * rig.legX, rig.knee, 0.4 * u];
    const A = ankle(s);
    const [l1, l2] = [Math.hypot(...sub(K, H)), Math.hypot(...sub(A, K))];
    const h = at(pelvis, H);
    const a = at(feet[i], A);
    const far = Math.hypot(...sub(a, h));
    const d = Math.min(far, (l1 + l2) * 0.9995);
    const n = unit(sub(a, h));
    // Knees point where the foot does, more or less.
    const face = [Math.sin(s * pose.feet[i].turn * 0.7), 0, Math.cos(pose.feet[i].turn * 0.7)];
    const fwd = unit(sub(face, n.map((v) => v * dot(face, n))));
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const knee = [0, 1, 2].map((c) => h[c] + n[c] * along + fwd[c] * off);
    const place = (m, from, to) => mul(mul(shift(...to), m), shift(-from[0], -from[1], -from[2]));
    const thigh = place(aim(sub(K, H), [0, 0, 1], sub(knee, h), face), H, h);
    const shin = place(aim(sub(A, K), [0, 0, 1], sub(a, knee), face), K, knee);
    return { thigh, shin, foot: feet[i], toe: toes[i], over: far - (l1 + l2) * 0.9985 };
  });
  // Sink until the longer reach is a straight leg.
  let pelvis = pelvisAt();
  let leg = legs(pelvis);
  for (let i = 0; i < 40 && Math.max(leg[0].over, leg[1].over) > 0; i++) {
    drop += Math.max(0.05, Math.max(leg[0].over, leg[1].over) * 0.8);
    pelvis = pelvisAt();
    leg = legs(pelvis);
  }
  const spine = mul(pelvis, about([0, rig.waist, -1 * u], mul(mul(ry(pose.twist * 0.5), rx(pose.lean)), rz(pose.spine))));
  const chest = mul(spine, about([0, rig.chest - 8 * u, -1 * u], mul(ry(pose.twist * 0.5), rz(pose.chest))));
  const neck = mul(chest, about([0, rig.neck, -2.4 * u], mul(mul(ry(pose.head[1] * 0.35), rx(pose.head[0] * 0.4)), rz(pose.head[2] * 0.4))));
  const head = mul(neck, about([0, rig.chin, 0], mul(mul(ry(pose.head[1] * 0.65), rx(pose.head[0] * 0.6)), rz(pose.head[2] * 0.6))));
  const arms = [0, 1].map((i) => {
    const s = i ? -1 : 1;
    const q = pose.arms?.[i];
    if (!q) return { upper: chest, fore: chest };
    const J = [s * rig.joint[0], rig.joint[1], rig.joint[2]];
    const axis = [s * Math.sin(rig.angle), -Math.cos(rig.angle), 0];
    const E = J.map((v, c) => v + axis[c] * rig.elbow);
    // First bring the arm in, then swing it; the elbow bends in the arm's own
    // space, turned inward a little so the hand comes round to the front.
    const upper = mul(chest, about(J, mul(rx(-q.swing), rz(s * (outs[i] - rig.angle)))));
    const level = rz(s * rig.angle);
    const back = rz(-s * rig.angle);
    const inward = ry(-s * q.twist);
    const unturn = ry(s * q.twist);
    const bend = mul(mul(level, mul(mul(inward, rx(-q.elbow)), unturn)), back);
    return { upper, fore: mul(upper, about(E, bend)) };
  });
  return { pelvis, spine, chest, neck, head, leg, arms };
}

// Blend of two transforms, written into `o`.
const mix = (o, a, b, t) => {
  for (let i = 0; i < 12; i++) o[i] = a[i] + (b[i] - a[i]) * t;
  return o;
};

// How a point is shared between the bones. `seam` is how far out along a
// sleeve it is (negative on the body of a garment); undefined for skin.
function binder(rig, B, kind, cover, crease = 1e6) {
  const { u } = rig;
  const [ca, sa] = [Math.cos(rig.angle), Math.sin(rig.angle)];
  const read = (table, v) => {
    const i = clamp(v, 0, table.length - 1.001);
    const k = Math.floor(i);
    return lerp(table[k], table[k + 1], i - k);
  };
  const a = new Array(12);
  const b = new Array(12);
  const out = new Array(12);
  const crotch = rig.crotch;
  const mine = { arm: 0 };
  // Cloth hanging over both legs bridges them; trousers and skin do not, except
  // where they are under such cloth and have to move with it.
  const bridgeAt = (y) => (kind === 'top' ? 11 : cover === undefined ? 0 : 11 * smoothstep(cover - 7, cover - 1, y));
  const trunk = (x, y, z) => {
    if (y > rig.neck - 2 * u) {
      const n = smoothstep(rig.neck - 2 * u, rig.neck + 5 * u, y) * smoothstep(13 * u, 7 * u, Math.abs(x));
      mix(a, B.chest, B.neck, n);
      return y > rig.chin - 3 * u ? mix(a, a, B.head, smoothstep(rig.chin - 3 * u, rig.chin + 5 * u, y)) : a;
    }
    if (y > rig.waist - 9 * u) {
      const low = smoothstep(rig.waist - 9 * u, rig.waist + 7 * u, y);
      mix(a, B.pelvis, B.spine, low);
      return mix(a, a, B.chest, smoothstep(rig.chest - 16 * u, rig.chest - 1 * u, y));
    }
    const legs = smoothstep(crotch + 11 * u, crotch - 6 * u, y);
    if (!legs) return mix(a, B.pelvis, B.pelvis, 0);
    const wide = Math.max(bridgeAt(y), 0.35 + 7 * smoothstep(rig.fork - 2 * u, rig.fork + 4 * u, y));
    const left = smoothstep(-wide, wide, x);
    const one = (q) => {
      if (y > rig.knee + 7 * u) return q.thigh;
      if (y > rig.ankle + 5 * u) return mix(new Array(12), q.thigh, q.shin, smoothstep(rig.knee + 7 * u, rig.knee - 7 * u, y));
      const sole = q.foot === q.toe ? q.foot : mix(new Array(12), q.foot, q.toe, smoothstep(6.5 * u, 11.5 * u, z));
      return mix(new Array(12), q.shin, sole, smoothstep(rig.ankle + 5 * u, rig.ankle - 2 * u, y));
    };
    if (left === 1) mix(b, one(B.leg[0]), I, 0);
    else if (left === 0) mix(b, one(B.leg[1]), I, 0);
    else mix(b, one(B.leg[1]), one(B.leg[0]), left);
    return mix(a, B.pelvis, b, legs);
  };
  const bind = (x, y, z, seam) => {
    const m = trunk(x, y, z);
    mine.arm = 0;
    if (kind === 'bottom' || y > rig.joint[1] + 7 * u) return m;
    const ax = Math.abs(x);
    const dx = ax - rig.joint[0];
    const dy = y - rig.joint[1];
    const lx = ca * dx + sa * dy;
    const ly = ca * dy - sa * dx;
    if (ly > 3 * u) return m;
    // Nearer the arm or nearer the trunk?
    let s = ax - read(rig.widths, y) - (Math.hypot(lx, z - rig.joint[2]) - read(rig.radii, -ly));
    if (seam !== undefined) s = lerp(seam, s, smoothstep(rig.armpit - 1 * u, rig.armpit + 5 * u, y));
    // Where a sleeve joins the side, the bend is shared out more widely.
    const soft = 4.5 * smoothstep(crease - 3, crease + 4, y) * smoothstep(rig.armpit + 12 * u, rig.armpit + 4 * u, y);
    const w = smoothstep(-1.2 - soft, 3 + soft, s) * smoothstep(3 * u, -8 * u, ly);
    if (!w) return m;
    mine.arm = w;
    const q = B.arms[x < 0 ? 1 : 0];
    const fore = smoothstep(-rig.elbow + 5 * u, -rig.elbow - 5 * u, ly);
    return mix(out, m, fore ? mix(b, q.upper, q.fore, fore) : q.upper, w);
  };
  return { bind, mine };
}

function bendMesh(rig, B, mesh, kind, sides, cover) {
  const { bind, mine } = binder(rig, B, kind, cover, kind === 'top' ? creaseOf(mesh, rig) : undefined);
  const P = mesh.positions;
  const N = mesh.normals;
  const E = kind === 'top' ? mesh.edge : null;
  const p = new Float32Array(P.length);
  const nn = new Float32Array(N.length);
  const armed = sides ? new Float32Array(P.length / 3) : null;
  for (let i = 0, v = 0; i < P.length; i += 3, v++) {
    const [x, y, z] = [P[i], P[i + 1], P[i + 2]];
    const m = bind(x, y, z, E ? E[v * 4 + 3] : undefined);
    if (armed) armed[v] = mine.arm;
    p[i] = m[0] * x + m[1] * y + m[2] * z + m[9];
    p[i + 1] = m[3] * x + m[4] * y + m[5] * z + m[10];
    p[i + 2] = m[6] * x + m[7] * y + m[8] * z + m[11];
    const [a, b, c] = [N[i], N[i + 1], N[i + 2]];
    const q = m[0] * a + m[1] * b + m[2] * c;
    const r = m[3] * a + m[4] * b + m[5] * c;
    const s = m[6] * a + m[7] * b + m[8] * c;
    const l = Math.hypot(q, r, s) || 1;
    nn[i] = q / l;
    nn[i + 1] = r / l;
    nn[i + 2] = s / l;
  }
  return { positions: p, normals: nn, armed, edge: E };
}

// How far out the trunk and its clothes reach on each side, by height and depth.
const [ROW, BIN, BINS, FRONT] = [1.5, 3, 16, -24];
function silhouette(list, height) {
  const rows = Math.ceil(height / ROW) + 2;
  const grid = [0, 1].map(() => new Float32Array(rows * BINS).fill(-99));
  for (const { positions: p, armed, edge } of list)
    for (let i = 0, v = 0; i < p.length; i += 3, v++) {
      // Skip the arm itself: cloth knows whether it is sleeve, skin goes by nearness.
      if (edge ? edge[v * 4 + 3] > 0 : armed[v] > 0.05) continue;
      const r = Math.round(p[i + 1] / ROW);
      const b = Math.round((p[i + 2] - FRONT) / BIN);
      if (r < 0 || r >= rows || b < 0 || b >= BINS) continue;
      const g = grid[p[i] < 0 ? 1 : 0];
      const k = r * BINS + b;
      const x = Math.abs(p[i]);
      if (x > g[k]) g[k] = x;
    }
  return (side, y, z) => {
    const g = grid[side];
    const r = clamp(y / ROW, 0, rows - 1.001);
    const b = clamp((z - FRONT) / BIN, 0, BINS - 1.001);
    const [i, j] = [Math.floor(r), Math.floor(b)];
    // Blend the four nearest readings, leaving out any that are empty.
    let [sum, all] = [0, 0];
    for (let a = 0; a < 2; a++)
      for (let c = 0; c < 2; c++) {
        const v = g[(i + a) * BINS + j + c];
        const w = (a ? r - i : 1 - r + i) * (c ? b - j : 1 - b + j) + 1e-4;
        if (v > -90) [sum, all] = [sum + v * w, all + w];
      }
    return all ? sum / all : -40;
  };
}

// How low the underarm of a garment is: the lowest cloth that is half sleeve.
const creases = new WeakMap();
function creaseOf(g, rig) {
  if (creases.has(g)) return creases.get(g);
  const { positions: p, edge: e, index: t } = g;
  let low = rig.armpit;
  for (let i = 0; i < t.length; i += 3) {
    const s = [0, 1, 2].map((k) => e[t[i + k] * 4 + 3]);
    if (Math.min(...s) > 0 || Math.max(...s) < 0 || Math.min(...s) < -20) continue;
    low = Math.min(low, p[t[i] * 3 + 1]);
  }
  creases.set(g, low);
  return low;
}

// Where the two legs part: the lowest cloth that crosses the middle.
function forkOf(trousers, rig) {
  let low = rig.crotch;
  if (!trousers) return low;
  const { positions: p, index: t } = trousers;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    if (Math.min(p[a], p[b], p[c]) > 0.01 || Math.max(p[a], p[b], p[c]) < -0.01) continue;
    const y = Math.min(p[a + 1], p[b + 1], p[c + 1]);
    if (y < low && y > rig.knee + 6 * rig.u) low = y;
  }
  return low;
}

// A finished shape in a pose. `shape` is what generate() returns.
export function strike(shape, name) {
  const pose = POSES[name] ?? STRAIGHT;
  if (pose === STRAIGHT) return shape;
  const { body, garments } = shape;
  // The legs part where the trousers do, if there are any.
  const rig = { ...shape.rig, fork: forkOf(garments.trousers, shape.rig) };
  const { u } = rig;
  const kinds = Object.entries(garments).map(([k, g]) => [k, g, g.kind === 'bottom' ? 'bottom' : 'top']);
  const still = { ...pose, arms: null };
  const hems = kinds.filter(([, , k]) => k === 'top').map(([, g]) => g.hemY);
  const cover = hems.length ? Math.max(Math.min(...hems), rig.crotch) : undefined;

  // First everything but the arms, to see how much room they have.
  const rest = bones(rig, still, [rig.angle, rig.angle]);
  const trunkOnly = [bendMesh(rig, rest, body, 'body', true, cover), ...kinds.map(([, g, kind]) => bendMesh(rig, rest, g, kind, true, cover))];
  const reach = silhouette(trunkOnly, rig.height);
  const covered = Math.min(0, ...kinds.filter(([, , k]) => k === 'top').map(([, g]) => g.sleeveEnd ?? 0));
  const sleeves = kinds.filter(([, , k]) => k === 'top').length;
  const outs = [0, 1].map((i) => {
    const s = i ? -1 : 1;
    const axis = [s * Math.sin(rig.angle), -Math.cos(rig.angle), 0];
    let out = pose.arms[i].out;
    for (; out < rig.angle; out += 0.01) {
      const B = bones(rig, pose, [out, out]).arms[i];
      let clear = true;
      for (let t = 14 * u; t < rig.length + 13 * u && clear; t += 3) {
        const on = [0, 1, 2].map((c) => (c === 0 ? s * rig.joint[0] : rig.joint[c]) + axis[c] * t);
        const p = at(t < rig.elbow ? B.upper : B.fore, on);
        const dressed = t < -covered;
        const thick = t < rig.length ? rig.radii[Math.min(rig.radii.length - 1, Math.round(t))] + (dressed ? 0.25 * sleeves : 0) : 2.6 * u;
        // Sleeves and sides give a little where they meet.
        if (s * p[0] - thick < reach(i, p[1], p[2]) - (dressed ? 1.2 : 0.3)) clear = false;
      }
      if (clear) break;
    }
    return Math.min(out, rig.angle);
  });

  const B = bones(rig, pose, outs);
  const made = {};
  for (const [k, g, kind] of kinds) {
    const bent = bendMesh(rig, B, g, kind, kind === 'top', cover);
    if (kind === 'top') {
      // Sleeves flatten against the side instead of passing through it.
      const p = bent.positions;
      for (let i = 0, v = 0; i < p.length; i += 3, v++) {
        if (bent.armed[v] < 0.5 || g.edge[v * 4 + 3] < 1.5) continue;
        const side = p[i] < 0 ? 1 : 0;
        const wall = reach(side, p[i + 1], p[i + 2]) + 0.15;
        const x = Math.abs(p[i]);
        if (wall < 0 || x > wall + 3) continue;
        const d = x - wall;
        const t = smoothstep(1.5, 4.5, g.edge[v * 4 + 3]);
        p[i] = (side ? -1 : 1) * (x + ((d + Math.hypot(d, 0.5)) / 2 - d) * t);
      }
    }
    const { bind } = binder(rig, B, kind, cover);
    const buttons = g.buttons?.map((q) => {
      const m = [...bind(...q.at, -50)];
      return { ...q, at: at(m, q.at), facing: sub(at(m, q.facing), [m[9], m[10], m[11]]) };
    });
    made[k] = { ...g, positions: bent.positions, normals: bent.normals, ...(buttons && { buttons }) };
  }
  const skin = bendMesh(rig, B, body, 'body', false, cover);
  // Skin round the armpit is always out of sight under a sleeve, and is the one
  // place it could show through when an arm swings.
  let { index } = body;
  const longest = Math.min(0, ...kinds.filter(([, , k]) => k === 'top').map(([, g]) => g.sleeveEnd ?? 0));
  if (longest < -12 * u) {
    const P = body.positions;
    const gone = new Uint8Array(P.length / 3);
    for (let i = 0, v = 0; i < P.length; i += 3, v++) {
      const dx = Math.abs(P[i]) - rig.joint[0];
      const dy = P[i + 1] - rig.joint[1];
      const down = Math.sin(rig.angle) * dx - Math.cos(rig.angle) * dy;
      if (dx > -5 * u && P[i + 1] > rig.armpit - 9 * u && down > 0 && down < -longest - 5 * u) gone[v] = 1;
    }
    const keep = [];
    for (let i = 0; i < index.length; i += 3) if (!(gone[index[i]] && gone[index[i + 1]] && gone[index[i + 2]])) keep.push(index[i], index[i + 1], index[i + 2]);
    index = new Uint32Array(keep);
  }
  return { ...shape, body: { ...body, index, positions: skin.positions, normals: skin.normals }, garments: made, hands: B.arms.map((q) => q.fore), outs };
}
