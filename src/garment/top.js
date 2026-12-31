// A pull-on top (tee or jumper) from the measurements you would take of one
// laid flat on a table.
import { clamp, combine, lerp, loft, smin, smoothstep } from '../body/field.js';
import { outline } from '../body/body.js';
import { distanceLookup, mesh } from '../body/mesher.js';
import { settle } from './cloth.js';
import { edges, finish, largest, relax, subdivide, trim } from './meshops.js';

// Part of a loose garment's extra width stands off the body; the rest folds.
const STAND = 0.38;

// How far the arms must stand out for a top to hang freely between them.
export function armClearance(top, p) {
  const ease = (Math.max(0, top.chest * 2 - p.chest) / (2 * Math.PI)) * STAND + 0.8;
  const u = p.height / 178;
  const side = 17.3 * u * Math.pow(p.chest / 98, 0.85) + ease + 2.2 + (top.sleeve > 40 ? 1.2 : 0);
  const reach = clamp(top.sleeve + (top.shoulder - p.shoulder) / 2, 12, 26);
  return clamp(Math.asin(clamp((side + 4.9 * u - (p.shoulder / 2 - 3.4 * u)) / reach, 0, 0.43)), 0, 0.44);
}

const ANGLES = 48;

// `under` describes the layer beneath: how far it stands off the skin, and
// how far down the arm it reaches. The rule for layering is simple: cloth sits
// at its own size, or just outside whatever is under it, whichever is larger.
export function makeTop(tee, b, cloth, quality, under = null) {
  const { u, mark, frame, arm } = b;
  const fine = quality === 'fine';
  const C = tee.chest * 2;
  const TAU = 2 * Math.PI;
  const base = under ? under.bulk : 0;
  const baseOnArm = (ly) => (under ? base * smoothstep(under.sleeveEnd - 4, under.sleeveEnd + 1, ly) : 0);
  const rib = tee.rib ?? 0;
  const cuffRib = tee.cuffRib ?? 0;
  const waistW = tee.waist ?? tee.chest;
  const cz = -1.2 * u;
  const ridge = -2.4 * u; // front-to-back position of the shoulder line
  const torsoBody = combine(b.underTorso);
  const armBody = combine(b.underArm);

  // Rough shoulder height at the neck edge, to hang the length from.
  const surfaceY = (f, x, z) => {
    let y = mark.shoulder + 9 * u;
    for (let i = 0; i < 80; i++) {
      const d = f(x, y, z);
      if (d < 0.02) break;
      y -= Math.max(d * 0.7, 0.02);
    }
    return y;
  };
  // Width is measured between the collar seams; the ribbing fills in from there.
  const halfNeck = Math.max(tee.neckWidth / 2 - tee.collar * 0.75, 5);
  const neckY = surfaceY((x, y, z) => torsoBody(x, y, z) - 0.4 - base, halfNeck, ridge);
  const hemY = Math.max(neckY - tee.length, 12);

  // Rings: the body outline at each height, then the cloth around it.
  const y0 = hemY - 5;
  const y1 = mark.shoulder + 5 * u;
  const levels = 46;
  const yAt = (i) => y0 + ((y1 - y0) * i) / (levels - 1);
  const bodyR = [];
  const around = [];
  for (let i = 0; i < levels; i++) {
    const pts = outline(torsoBody, yAt(i), 0, cz, true, 36);
    around.push(TAU * base + pts.reduce((s, a, k) => s + Math.hypot(a[0] - pts[(k + 1) % pts.length][0], a[1] - pts[(k + 1) % pts.length][1]), 0));
    const row = new Float64Array(ANGLES + 1);
    for (let j = 0; j <= ANGLES; j++) {
      const a = (j / ANGLES) * Math.PI;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      let best = 0;
      for (let k = 0; k < pts.length; k++) {
        const [ax, az] = pts[k];
        const [bx, bz] = pts[(k + 1) % pts.length];
        const ex = bx - ax;
        const ez = bz - az;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const t = (ax * ez - (az - cz) * ex) / det;
        const s = (ax * dz - (az - cz) * dx) / det;
        if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) best = Math.max(best, t);
      }
      row[j] = best;
    }
    bodyR.push(row);
  }
  const chestLevel = Math.round(((mark.chest - y0) / (y1 - y0)) * (levels - 1));
  const gap = base + 0.35 + cloth.thickness;
  const waistY = Math.max(mark.waist, hemY + 6);
  const width = (y) => {
    if (y > waistY) return 2 * lerp(waistW, tee.chest, smoothstep(waistY, mark.chest, y));
    // A ribbed hem draws in sharply; a plain one tapers all the way down.
    return 2 * lerp(tee.hem, waistW, rib ? smoothstep(hemY + rib - 1, hemY + rib + 5, y) : smoothstep(hemY, waistY, y));
  };
  // Stand-off for a given amount of spare cloth. Tight cloth hugs the body.
  // Above a ribbed hem, the wider body of the garment bulges over slightly.
  const blouse = (y) => (rib ? clamp((waistW - tee.hem) / 9, 0, 1.3) * 1.5 * smoothstep(hemY + rib - 0.5, hemY + rib + 4, y) * smoothstep(hemY + rib + 20, hemY + rib + 6, y) : 0);
  const standOff = (y, i) => Math.max(((width(y) - around[i]) / TAU) * STAND, 0) + gap + blouse(y);
  const chestEase = standOff(mark.chest, chestLevel);
  const spare = C - around[chestLevel];
  const cling = lerp(1, cloth.cling, smoothstep(2, 16, spare));
  const R = bodyR.map((row, i) => {
    const y = yAt(i);
    const out = new Float64Array(ANGLES + 1);
    const own = standOff(y, i);
    const up = smoothstep(mark.chest, mark.shoulder - 1 * u, y);
    for (let j = 0; j <= ANGLES; j++) {
      // Below the chest, cloth hangs from it and only partly follows the body in.
      const hang = lerp(bodyR[chestLevel][j] + chestEase, row[j] + own, Math.max(cling, rib ? smoothstep(hemY + rib + 14, hemY + rib, y) : 0));
      const r = y < mark.chest ? hang : row[j] + lerp(chestEase, gap, up);
      out[j] = Math.max(r, row[j] + gap);
    }
    return out;
  });
  // Cloth bridges hollows between chest and shoulder instead of dipping into them.
  for (let j = 0; j <= ANGLES; j++)
    for (let pass = 0; pass < 40; pass++)
      for (let i = Math.max(1, chestLevel - 5); i < levels - 3; i++) R[i][j] = Math.max(R[i][j], (R[i - 1][j] + R[i + 1][j]) / 2);
  for (let pass = 0; pass < 12; pass++)
    for (let i = 1; i < levels - 1; i++) for (let j = 0; j <= ANGLES; j++) R[i][j] = Math.max((R[i - 1][j] + 2 * R[i][j] + R[i + 1][j]) / 4, bodyR[i][j] + gap);

  const radius = (a, y) => lookup(R, a, y);
  const tube = (x, y, z) => {
    const rho = Math.hypot(x, z - cz);
    const a = Math.atan2(Math.abs(x), z - cz);
    return Math.max((rho - radius(a, y)) * 0.92, (y - y1) * 0.9);
  };

  // Distance along the cloth rather than straight up, so a knit isn't stretched
  // where the surface slopes over the chest and shoulders.
  const S = R.map(() => new Float64Array(ANGLES + 1));
  for (let j = 0; j <= ANGLES; j++) {
    S[0][j] = y0;
    for (let i = 1; i < levels; i++) S[i][j] = S[i - 1][j] + Math.hypot((y1 - y0) / (levels - 1), R[i][j] - R[i - 1][j]);
  }
  const lookup = (T, a, y) => {
    const v = clamp((y - y0) / (y1 - y0), 0, 0.99999) * (levels - 1);
    const w = clamp(a / Math.PI, 0, 0.99999) * ANGLES;
    const i = Math.floor(v);
    const j = Math.floor(w);
    return lerp(lerp(T[i][j], T[i][j + 1], w - j), lerp(T[i + 1][j], T[i + 1][j + 1], w - j), v - i);
  };

  // Sleeve, in the arm's own space.
  // A shoulder wider than the body's drops its seam down the arm.
  const seamX = Math.min(tee.shoulder, b.params.shoulder) / 2;
  const dropped = Math.max(0, tee.shoulder - b.params.shoulder) / 2;
  const both = (x, y, z) => smin(torsoBody(x, y, z), armBody(x, y, z), 4 * u) - 0.4 - base;
  const seamTop = frame.toLocal(seamX, surfaceY(both, seamX, ridge), ridge)[1] - dropped;
  const end = Math.max(seamTop - tee.sleeve, -arm.length * 0.985);
  const ar = arm.radius;
  const armR = (ly) => (ly > -10 * u ? ar : arm.radiusAt(ly));
  const cuffR = tee.cuff / Math.PI;
  const topR = (tee.bicep ?? tee.cuff * 1.08) / Math.PI;
  const drop = Math.min(-9 * u, end * 0.6 > -14 * u ? end * 0.6 : -14 * u);
  // The sleeve's true radius down its length, then the slimmer one it starts at.
  const sleeveR = (ly) => {
    const t = clamp((drop - ly) / Math.max(drop - end - cuffRib, 1), 0, 1);
    if (!cuffRib) return lerp(topR, cuffR, t);
    return lerp(cuffR, lerp(topR, cuffR * 1.45, t), smoothstep(end + cuffRib - 0.5, end + cuffRib + 3.5, ly));
  };
  const startR = (ly) => {
    const a = armR(ly);
    const g = baseOnArm(ly) + 0.35 + cloth.thickness;
    return sleeveR(ly) < a ? Math.max(sleeveR(ly), a * 0.85) + g : a * 1.02 + g + (sleeveR(ly) - a) * 0.45;
  };
  const bend = (ly) => b.bend(clamp(-ly / arm.length, 0, 1)) * u;
  const sleeveRow = (y, r) => {
    const a = armR(y);
    const cx = -(r - a) * 0.4;
    let inn = r;
    if (r > a && y < -10 * u) {
      const c = frame.toWorld(cx, y, 0);
      inn = clamp(c[0] - radius(Math.PI / 2, c[1]) - 1.7, a * 0.9 + baseOnArm(y), r);
    }
    const deep = r + (r - inn) * 0.5;
    return [y, cx, bend(y), r, inn, deep, deep, 2];
  };
  const rows = [sleeveRow(3 * u, ar * 0.45), sleeveRow(-1.5 * u, ar + 0.05 + base)];
  const count = tee.sleeve > 40 ? 16 : 3;
  for (let i = 0; i <= count; i++) {
    const y = lerp(drop, end, i / count);
    rows.push(sleeveRow(y, startR(y)));
  }
  rows.push(sleeveRow(end - 5, startR(end)));
  const sleeve = loft(rows, frame);
  const open = startR(end);

  const armpit = frame.toWorld(-ar, -11 * u, 0)[1] - Math.max(0, spare / TAU) * 0.7 - dropped * 0.35;
  const torso = (x, y, z) => smin(tube(x, y, z), torsoBody(x, y, z) - 0.4 - base, 3);
  const sleeved = (x, y, z) => smin(sleeve(x, y, z), armBody(x, y, z) - 0.35 - baseOnArm(frame.toLocal(x, y, z)[1]), 1.5);
  const solid = (x, y, z) => {
    x = Math.abs(x);
    return smin(torso(x, y, z), sleeved(x, y, z), lerp(0.25, 4.5, smoothstep(armpit - 7, armpit + 1, y)));
  };

  // Edges
  const local = (x, y, z) => frame.toLocal(Math.abs(x), y, z);
  const onSleeve = (x, y, z) => torso(Math.abs(x), y, z) - sleeved(Math.abs(x), y, z);
  const cuffCut = (x, y, z) => {
    const s = local(x, y, z)[1] - end;
    return Math.max(s, -onSleeve(x, y, z) * 0.8);
  };
  // A roll neck simply ends partway up the neck, lower at the front.
  const rollTop = mark.shoulder + 3.6 * u + tee.collar * 0.72;
  const hemCut = (x, y, z) => Math.max(y - hemY, onSleeve(x, y, z) * 0.8);
  const neckCut = (x, y, z) => {
    if (tee.neck === 'Roll') return rollTop - y - (z - ridge) * 0.22;
    x = Math.abs(x);
    const front = smoothstep(-2.5, 2.5, z - ridge);
    const depth = lerp(2.2, tee.neckDrop, front);
    const below = Math.max(neckY - y, 0) / depth;
    const round = Math.hypot(x / halfNeck, below);
    // A V is the same opening with straight sides at the front.
    const vee = tee.neck === 'V' ? Math.hypot(x / halfNeck, 0.05) + below : round;
    return (lerp(round, vee, front) - 1) * Math.min(halfNeck, depth + 3) * 0.9;
  };
  const armSeam = (x, y, z) => {
    x = Math.abs(x);
    const t = clamp((mark.shoulder - y) / Math.max(mark.shoulder - armpit, 1), 0, 1);
    const flatLine = x - (seamX - Math.sin(t * Math.PI) * 1.6 + t * Math.max(0, radius(Math.PI / 2, armpit) - seamX) * 0.7);
    // A dropped seam circles the arm, then runs down the side of the body.
    const sideOf = x - (b.params.shoulder / 2 - 3.2 * u);
    const line = lerp(flatLine, smin(seamTop - local(x, y, z)[1], sideOf, 3), Math.min(dropped / 3, 1));
    return lerp(onSleeve(x, y, z), line, smoothstep(armpit - 1, armpit + 6, y));
  };

  const h = fine ? 1.15 : 1.7;
  const field = [{ d: solid, k: 1 }];
  const floorY = Math.min(hemY - 4, frame.toWorld(0, end, 0)[1] - 6);
  const raw = mesh(field, { min: [0, floorY, -34 * u - chestEase], max: [arm.length * 0.62 + 26, y1 + 8 * u, 40 * u + chestEase] }, h, true);
  let m = { p: Array.from(raw.positions), t: Array.from(raw.index) };
  const project = (x, y, z) => {
    const e = 0.1;
    const d = solid(x, y, z);
    const g = [solid(x + e, y, z) - solid(x - e, y, z), solid(x, y + e, z) - solid(x, y - e, z), solid(x, y, z + e) - solid(x, y, z - e)];
    const l = Math.hypot(...g) || 1;
    return [x - (g[0] / l) * d, y - (g[1] / l) * d, z - (g[2] / l) * d];
  };
  m = trim(m, hemCut, h, project);
  m = trim(m, cuffCut, h, project);
  m = trim(m, neckCut, h, project);
  m = largest(m);

  const skin = 0.16 + cloth.thickness;
  const touch = distanceLookup(b.parts, { min: [0, floorY - 10, -34 * u], max: [arm.length * 0.62 + 24, y1 + 12 * u, 38 * u] }, fine ? 1 : 1.5);
  let rest = m;
  {
    // How much wider the real cloth is than this slim starting shape.
    const levelsAt = (y) => {
      const v = clamp((y - y0) / (y1 - y0), 0, 1) * (levels - 1);
      return Math.min(Math.round(v), levels - 1);
    };
    const start = R.map((row) => row.reduce((sum, q, k) => {
      if (!k) return 0;
      const a0 = ((k - 1) / ANGLES) * Math.PI;
      const a1 = (k / ANGLES) * Math.PI;
      return sum + 2 * Math.hypot(q * Math.sin(a1) - row[k - 1] * Math.sin(a0), q * Math.cos(a1) - row[k - 1] * Math.cos(a0));
    }, 0));
    const n = m.p.length / 3;
    const grow = new Float64Array(n);
    const onArm = new Float64Array(n);
    const hold = new Float64Array(n);
    const gaps = new Float64Array(n);
    const p = m.p.slice();
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const s = clamp(onSleeve(x, y, z) / 3 + 0.5, 0, 1);
      onArm[i] = s;
      const free = smoothstep(mark.shoulder - 3 * u, mark.chest - 2 * u, y);
      const across = Math.sin(Math.atan2(Math.abs(x), z - cz)) ** 2;
      // More of the spare cloth collects at the sides than front and back.
      const body = Math.max(0, width(y) / start[levelsAt(y)] - 1) * free * (0.6 + 0.8 * across);
      const l = local(x, y, z);
      const arms = Math.max(0, sleeveR(l[1]) / startR(l[1]) - 1) * smoothstep(seamTop + 1, seamTop - 6, l[1]);
      grow[i] = lerp(body, arms, s);
      gaps[i] = skin + 0.1 + lerp(base, baseOnArm(l[1]), s);
      // Broad, uneven ripples decide where folds form.
      const a = Math.atan2(x, z - cz);
      const phase = lerp(a, Math.atan2(l[2], l[0]), s);
      // Few, wide and slanting: narrow upright pleats look like curtains.
      const wave = Math.sin(phase * lerp(4, 3, s) + 1.3 + y * 0.09) + 0.6 * Math.sin(phase * lerp(6, 4, s) + 4.1 - y * 0.13) + 0.5 * Math.sin(phase * 2 + 2.2 + y * 0.21);
      const push = wave * Math.min(1, grow[i] * 4) * 0.7;
      const out = s > 0.5 ? null : [Math.sin(a), Math.cos(a)];
      if (out) {
        p[i * 3] += out[0] * push;
        p[i * 3 + 2] += out[1] * push;
      }
      const top = smoothstep(5 * u, 1.5 * u, Math.abs(z - ridge)) * smoothstep(seamX + 3, seamX - 2, Math.abs(x)) * (y > mark.shoulder - 8 * u ? 1 : 0);
      const collar = smoothstep(tee.collar + 7, tee.collar * 0.5, neckCut(x, y, z));
      hold[i] = Math.max(top * 0.5, collar * 0.35);
    }
    const axis = [Math.sin(arm.angle), -Math.cos(arm.angle), 0];
    const length = (a, b2, d) => {
      const k = (grow[a] + grow[b2]) / 2;
      if (k < 1e-3) return d;
      const e = [0, 1, 2].map((c) => m.p[b2 * 3 + c] - m.p[a * 3 + c]);
      const flat = Math.hypot(...e);
      const s = (onArm[a] + onArm[b2]) / 2;
      const side = m.p[a * 3] < 0 ? -1 : 1;
      const along = lerp(Math.abs(e[1]), Math.abs(e[0] * axis[0] * side + e[1] * axis[1]), s);
      const round = Math.sqrt(Math.max(flat * flat - along * along, 0)) * (1 + k);
      return Math.hypot(along, round);
    };
    m = { t: m.t, p: settle({ p, t: m.t }, touch, { steps: fine ? 110 : 36, passes: fine ? 9 : 6, gap: gaps, bend: cloth.bend, stretch: cloth.stretch, weight: cloth.weight, slack: cloth.slack, hold, top: neckY, length }) };
    m.p = relax(m, cloth.relax, hold);
  }
  // Refine the settled cloth and its unsettled twin together, so the pattern
  // below is measured on smooth, undistorted cloth.
  ({ mesh: rest } = subdivide(rest, []));
  ({ mesh: m } = subdivide(m, []));

  // Where each point sits on the pattern: used to lay out knit, seams and ribs.
  const ring = C / (2 * Math.PI);
  const sr = Math.max(topR, open);
  const flat = [];
  const tubeUv = [];
  const edge = [];
  const trimUv = [];
  for (let i = 0; i < rest.p.length; i += 3) {
    const [x, y, z] = [rest.p[i], rest.p[i + 1], rest.p[i + 2]];
    const l = local(x, y, z);
    const side = x < 0 ? -1 : 1;
    flat.push(Math.atan2(x, z - cz) * ring, lookup(S, Math.abs(Math.atan2(x, z - cz)), y) + Math.max(0, y - y1));
    tubeUv.push(Math.atan2(l[2] - bend(l[1]), l[0]) * sr * side, l[1]);
    const s = armSeam(x, y, z);
    edge.push(y - hemY, s > -4 ? l[1] - end : 99, neckCut(x, y, z), s);
    trimUv.push(Math.atan2(x, z - ridge) * halfNeck, y > armpit && Math.abs(x) < seamX + 3 && y > neckY - 11 * u && tee.neck !== 'Roll' ? z - ridge : 99, y < armpit + 2 ? (Math.abs(Math.atan2(Math.abs(x), z - cz)) - Math.PI / 2) * ring : 99);
  }
  let attrs = [
    { size: 2, data: flat, period: C },
    { size: 2, data: tubeUv, period: 2 * Math.PI * sr },
    { size: 4, data: edge },
    { size: 3, data: trimUv, period: 2 * Math.PI * halfNeck },
  ];

  if (fine) ({ mesh: m, attrs } = subdivide(m, attrs));

  // Smoothing can pull cloth inwards: make sure nothing touches the skin.
  const dir = [0, 0, 0];
  for (let i = 0; i < m.p.length; i += 3) {
    const d = touch(m.p[i], m.p[i + 1], m.p[i + 2], dir);
    // Edge data says whether this point is on the sleeve, and how far along.
    const at = (i / 3) * 4;
    const lift = skin + (base ? (attrs[2].data[at + 3] > 0 ? baseOnArm(attrs[2].data[at + 1] + end) : base) : 0);
    if (d < lift) for (let c = 0; c < 3; c++) m.p[i + c] += dir[c] * (lift - d);
  }
  return {
    p: m.p,
    t: m.t,
    attrs,
    thickness: cloth.thickness,
    collar: tee.collar,
    rib,
    cuffRib,
    hemY,
    chestY: mark.chest,
    cz,
    touch,
    // What the next layer out needs to know.
    under: { bulk: skin + base + 0.12 + clamp(spare, 0, 60) * 0.008, sleeveEnd: end },
    fit: [
      ['chest', C - b.params.chest - TAU * base],
      ['waist', width(mark.waist) - b.params.waist - TAU * base],
      ...(hemY + rib < mark.hip ? [['hips', width(mark.hip) - b.params.hip - TAU * base]] : []),
    ],
  };
}

// Give a finished surface its thickness and pack it for drawing.
export function pack(g) {
  const done = finish(g.p, g.t, g.attrs, g.thickness);
  const [flat, tube, edge, trims] = done.attrs;
  return { positions: done.positions, normals: done.normals, index: done.index, flat, tube, edge, trim: trims, collar: g.collar, rib: g.rib, cuffRib: g.cuffRib, fit: g.fit };
}

// Press an inner layer flat beneath an outer one, and drop the parts that can't
// be seen, so nothing pokes through.
export function tuckUnder(inner, outer) {
  const cell = 2;
  const grid = new Map();
  const P = outer.p;
  const E = outer.attrs[2].data;
  const key = (x, y, z) => (Math.floor(x / cell) + 200) * 1e6 + (Math.floor(y / cell) + 200) * 1e3 + Math.floor(z / cell) + 200;
  for (let i = 0; i < P.length / 3; i++) {
    const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    if (grid.has(k)) grid.get(k).push(i);
    else grid.set(k, [i]);
  }
  // Below the chest the outer layer is a tube: note its inner radius all round.
  const cz = outer.cz;
  const SPOKES = 72;
  const spoke = (x, z) => Math.floor(((Math.atan2(x, z - cz) + Math.PI) / (2 * Math.PI)) * SPOKES) % SPOKES;
  const rowsUp = Math.ceil(outer.chestY - outer.hemY);
  const reach = Array.from({ length: rowsUp }, () => new Float64Array(SPOKES).fill(Infinity));
  for (let i = 0; i < P.length / 3; i++) {
    if (E[i * 4 + 3] > 0) continue;
    const row = Math.floor(P[i * 3 + 1] - outer.hemY + 0.5);
    if (row < 0 || row >= rowsUp) continue;
    const c = spoke(P[i * 3], P[i * 3 + 2]);
    reach[row][c] = Math.min(reach[row][c], Math.hypot(P[i * 3], P[i * 3 + 2] - cz));
  }
  // Average neighbouring readings so folds in the outer layer don't print through.
  const smooth = reach.map((row, i) =>
    row.map((_, c) => {
      let sum = 0;
      let count = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const v = reach[clamp(i + a, 0, rowsUp - 1)][(c + b + SPOKES) % SPOKES];
          if (v < 1e6) {
            sum += v;
            count++;
          }
        }
      return count ? Math.min(sum / count, row[c]) : Infinity;
    })
  );
  const IE = inner.attrs[2].data;
  const p = inner.p.slice();
  const n = p.length / 3;
  const hidden = new Uint8Array(n);
  const fixed = new Uint8Array(n);
  const shift = new Float64Array(n * 3);
  const dir = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const up = y - outer.hemY;
    if (IE[i * 4 + 3] < 0 && y < outer.chestY - 1) {
      const rho = Math.hypot(x, z - cz);
      const at = ((Math.atan2(x, z - cz) + Math.PI) / (2 * Math.PI)) * SPOKES - 0.5;
      const c0 = Math.floor(at);
      const row = smooth[clamp(Math.floor(up + 0.5), 0, rowsUp - 1)];
      const edge = lerp(row[(c0 + SPOKES) % SPOKES], row[(c0 + 1) % SPOKES], at - c0);
      // Below the outer hem the inner layer opens out again, but gradually.
      const limit = edge - outer.thickness - 0.16 + Math.max(0, -up) * 0.22;
      if (rho > limit) {
        shift[i * 3] = (x / rho) * (limit - rho);
        shift[i * 3 + 2] = ((z - cz) / rho) * (limit - rho);
      }
      fixed[i] = 1;
      if (up > 4) hidden[i] = 1;
      continue;
    }
    let near = -1;
    let best = 100;
    for (let q = 0; q <= 5 && (near < 0 || (q - 1) * cell < Math.sqrt(best)); q++)
      for (let a = -q; a <= q; a++)
        for (let b = -q; b <= q; b++)
          for (let c = -q; c <= q; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== q) continue;
            for (const j of grid.get(key(x + a * cell, y + b * cell, z + c * cell)) ?? []) {
              const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2;
              if (d < best) [best, near] = [d, j];
            }
          }
    if (near < 0) continue;
    const e = near * 4;
    const sleeve = E[e + 3] > 0;
    const depth = Math.min(sleeve ? E[e + 1] : E[e], E[e + 2]);
    // Past the outer layer's edge the inner one is free.
    if (depth < 0.15) continue;
    fixed[i] = 1;
    if (depth > 4) hidden[i] = 1;
    const over = outer.touch(P[near * 3], P[near * 3 + 1], P[near * 3 + 2]);
    const d = outer.touch(x, y, z, dir);
    const limit = Math.max(over - outer.thickness - 0.14, inner.thickness + 0.06);
    if (d > limit && d < 90) for (let c = 0; c < 3; c++) shift[i * 3 + c] = -dir[c] * (d - limit);
  }
  // Let the pressed shape ease out over the part that shows, so an exposed hem
  // flares gently instead of tearing away.
  const list = [...edges(inner.t, n).values()];
  const count = new Uint16Array(n);
  for (const { a, b } of list) {
    count[a]++;
    count[b]++;
  }
  for (let k = 0; k < 24; k++) {
    const sum = new Float64Array(n * 3);
    for (const { a, b } of list) {
      if (hidden[a] && hidden[b]) continue;
      for (let c = 0; c < 3; c++) {
        sum[a * 3 + c] += shift[b * 3 + c];
        sum[b * 3 + c] += shift[a * 3 + c];
      }
    }
    for (let i = 0; i < n; i++) if (!fixed[i]) for (let c = 0; c < 3; c++) shift[i * 3 + c] = (sum[i * 3 + c] / count[i]) * 0.995;
  }
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) p[i * 3 + c] += shift[i * 3 + c];
    const d = outer.touch(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], dir);
    const least = inner.thickness + 0.06;
    if (d < least) for (let c = 0; c < 3; c++) p[i * 3 + c] += dir[c] * (least - d);
  }
  const t = [];
  for (let i = 0; i < inner.t.length; i += 3) if (!(hidden[inner.t[i]] && hidden[inner.t[i + 1]] && hidden[inner.t[i + 2]])) t.push(inner.t[i], inner.t[i + 1], inner.t[i + 2]);
  return { ...inner, p, t };
}
