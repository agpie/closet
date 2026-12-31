// The tee, described the way you would measure one laid flat on a table.
import { clamp, combine, lerp, loft, smin, smoothstep } from '../body/field.js';
import { outline } from '../body/body.js';
import { distanceLookup, mesh } from '../body/mesher.js';
import { settle } from './cloth.js';
import { FABRICS } from './fabrics.js';
import { finish, largest, subdivide, trim } from './meshops.js';

export const TEE_MEASURES = {
  chest: { group: 'Body', label: 'Chest, pit to pit', min: 38, max: 76 },
  waist: { group: 'Body', label: 'Waist width', min: 34, max: 76 },
  hem: { group: 'Body', label: 'Hem width', min: 36, max: 78 },
  length: { group: 'Body', label: 'Length', min: 42, max: 92 },
  shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 32, max: 66 },
  sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 10, max: 36 },
  cuff: { group: 'Shoulders and sleeves', label: 'Sleeve opening', min: 13, max: 28 },
  neckWidth: { group: 'Neckline', label: 'Neck width', min: 14, max: 26 },
  neckDrop: { group: 'Neckline', label: 'Neck depth', min: 6, max: 24 },
  collar: { group: 'Neckline', label: 'Collar height', min: 0.8, max: 4 },
};
const size = (chest, waist, hem, length, shoulder, sleeve, cuff, neckWidth, neckDrop, collar) => ({ chest, waist, hem, length, shoulder, sleeve, cuff, neckWidth, neckDrop, collar });
export const TEE_FITS = {
  Slim: size(48, 41.5, 47.5, 67, 43, 19, 15.5, 17, 9, 1.6),
  Regular: size(53, 51, 53, 69, 46, 21, 18, 17.5, 9.5, 2),
  Boxy: size(60, 60, 59, 66, 53, 22, 21, 18, 9, 2.4),
  Oversized: size(65, 65, 65, 75, 58, 24, 23, 18.5, 9.5, 2.6),
};

// Part of a loose tee's extra width stands off the body; the rest becomes folds.
const STAND = 0.2;

// How far the arms must stand out for this tee to hang freely between them.
export function armClearance(tee, p) {
  const ease = (Math.max(0, tee.chest * 2 - p.chest) / (2 * Math.PI)) * STAND + 0.8;
  const u = p.height / 178;
  const side = 17.3 * u * Math.pow(p.chest / 98, 0.85) + ease + 2.2;
  const reach = Math.max(tee.sleeve + (tee.shoulder - p.shoulder) / 2, 12);
  return clamp(Math.asin(clamp((side + 4.9 * u - (p.shoulder / 2 - 3.4 * u)) / reach, 0, 0.43)), 0, 0.44);
}

const surface = (fabric) => ({ fabric, density: FABRICS[fabric].density[2], thickness: FABRICS[fabric].thickness, fuzz: FABRICS[fabric].fuzz });
export const TEE_DEFAULT = { ...TEE_FITS.Regular, neck: 'Crew', ...surface('Jersey'), heather: 0, colour: '#5c5f3e' };

const ANGLES = 48;

export function makeTee(tee, b, cloth, quality) {
  const { u, mark, frame, arm } = b;
  const fine = quality === 'fine';
  const C = tee.chest * 2;
  const TAU = 2 * Math.PI;
  const cz = -1.2 * u;
  const ridge = -2.4 * u; // front-to-back position of the shoulder line
  const torsoBody = combine(b.underTorso);
  const armBody = combine(b.underArm);

  // Rough shoulder height at the neck edge, to hang the length from.
  const surfaceY = (f, x, z) => {
    let y = b.params.height;
    for (let i = 0; i < 80; i++) {
      const d = f(x, y, z);
      if (d < 0.02) break;
      y -= Math.max(d * 0.7, 0.02);
    }
    return y;
  };
  // Width is measured between the collar seams; the ribbing fills in from there.
  const halfNeck = Math.max(tee.neckWidth / 2 - tee.collar * 0.75, 5);
  const neckY = surfaceY((x, y, z) => torsoBody(x, y, z) - 0.4, halfNeck, ridge);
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
    around.push(pts.reduce((s, a, k) => s + Math.hypot(a[0] - pts[(k + 1) % pts.length][0], a[1] - pts[(k + 1) % pts.length][1]), 0));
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
  const gap = 0.35 + cloth.thickness;
  const waistY = Math.max(mark.waist, hemY + 6);
  const width = (y) => 2 * (y > waistY ? lerp(tee.waist, tee.chest, smoothstep(waistY, mark.chest, y)) : lerp(tee.hem, tee.waist, smoothstep(hemY, waistY, y)));
  // Stand-off for a given amount of spare cloth. Tight cloth hugs the body.
  const standOff = (y, i) => Math.max(((width(y) - around[i]) / TAU) * STAND, 0) + gap;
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
      const hang = lerp(bodyR[chestLevel][j] + chestEase, row[j] + own, cling);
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

  const radius = (a, y) => {
    const v = clamp((y - y0) / (y1 - y0), 0, 0.99999) * (levels - 1);
    const w = clamp(a / Math.PI, 0, 0.99999) * ANGLES;
    const i = Math.floor(v);
    const j = Math.floor(w);
    const fv = v - i;
    const fw = w - j;
    return (R[i][j] * (1 - fw) + R[i][j + 1] * fw) * (1 - fv) + (R[i + 1][j] * (1 - fw) + R[i + 1][j + 1] * fw) * fv;
  };
  const tube = (x, y, z) => {
    const rho = Math.hypot(x, z - cz);
    const a = Math.atan2(Math.abs(x), z - cz);
    return Math.max((rho - radius(a, y)) * 0.92, (y - y1) * 0.9);
  };

  // Sleeve, in the arm's own space.
  // A shoulder wider than the body's drops its seam down the arm.
  const seamX = Math.min(tee.shoulder, b.params.shoulder) / 2;
  const dropped = Math.max(0, tee.shoulder - b.params.shoulder) / 2;
  const both = (x, y, z) => smin(torsoBody(x, y, z), armBody(x, y, z), 4 * u) - 0.4;
  const seamTop = frame.toLocal(seamX, surfaceY(both, seamX, ridge), ridge)[1] - dropped;
  const end = Math.max(seamTop - tee.sleeve, -arm.length * 0.97);
  const ar = arm.radius;
  const cuffR = tee.cuff / Math.PI;
  const slim = (rr) => ar * 1.02 + gap + Math.max(0, rr - ar) * 0.45;
  const open = cuffR < ar ? Math.max(cuffR, ar * 0.7) + gap : slim(cuffR);
  const wide = Math.max(slim(cuffR * 1.08), open);
  const sleeveRow = (y, r) => {
    const cx = -(r - ar) * 0.4;
    let inn = r;
    if (r > ar && y < -10 * u) {
      const c = frame.toWorld(cx, y, 0);
      inn = clamp(c[0] - radius(Math.PI / 2, c[1]) - 1.7, ar * 0.9, r);
    }
    const deep = r + (r - inn) * 0.5;
    return [y, cx, 0, r, inn, deep, deep, 2];
  };
  const drop = Math.min(-9 * u, end * 0.6);
  const sleeve = loft([sleeveRow(3 * u, ar * 0.45), sleeveRow(-1.5 * u, ar + 0.05), sleeveRow(drop, wide), sleeveRow(end, open), sleeveRow(end - 5, open)], frame);

  const armpit = frame.toWorld(-ar, -11 * u, 0)[1] - Math.max(0, spare / TAU) * 0.7 - dropped * 0.35;
  const torso = (x, y, z) => smin(tube(x, y, z), torsoBody(x, y, z) - 0.4, 3);
  const sleeved = (x, y, z) => smin(sleeve(x, y, z), armBody(x, y, z) - 0.35, 1.5);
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
  const neckCut = (x, y, z) => {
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
  const raw = mesh(field, { min: [0, hemY - 4, -34 * u - chestEase], max: [arm.length * 0.62 + 26, y1 + 8 * u, 40 * u + chestEase] }, h, true);
  let m = { p: Array.from(raw.positions), t: Array.from(raw.index) };
  const project = (x, y, z) => {
    const e = 0.1;
    const d = solid(x, y, z);
    const g = [solid(x + e, y, z) - solid(x - e, y, z), solid(x, y + e, z) - solid(x, y - e, z), solid(x, y, z + e) - solid(x, y, z - e)];
    const l = Math.hypot(...g) || 1;
    return [x - (g[0] / l) * d, y - (g[1] / l) * d, z - (g[2] / l) * d];
  };
  m = trim(m, (x, y) => y - hemY, h, project);
  m = trim(m, cuffCut, h, project);
  m = trim(m, neckCut, h, project);
  m = largest(m);

  const lift = 0.16 + cloth.thickness;
  const touch = distanceLookup(b.parts, { min: [0, hemY - 14, -34 * u], max: [arm.length * 0.62 + 24, y1 + 12 * u, 38 * u] }, fine ? 1 : 1.5);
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
    const p = m.p.slice();
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const s = clamp(onSleeve(x, y, z) / 3 + 0.5, 0, 1);
      onArm[i] = s;
      const free = smoothstep(mark.shoulder - 3 * u, mark.chest - 2 * u, y);
      const across = Math.sin(Math.atan2(Math.abs(x), z - cz)) ** 2;
      // More of the spare cloth collects at the sides than front and back.
      const body = Math.max(0, width(y) / start[levelsAt(y)] - 1) * free * (0.7 + 0.6 * across);
      const arms = Math.max(0, cuffR / open - 1) * smoothstep(seamTop + 1, seamTop - 6, local(x, y, z)[1]);
      grow[i] = lerp(body, arms, s);
      // Broad, uneven ripples decide where folds form.
      const a = Math.atan2(x, z - cz);
      const l = local(x, y, z);
      const phase = lerp(a, Math.atan2(l[2], l[0]), s);
      const wave = Math.sin(phase * lerp(9, 4, s) + 1.3 + y * 0.02) + 0.7 * Math.sin(phase * lerp(14, 6, s) + 4.1 - y * 0.03) + 0.5 * Math.sin(phase * lerp(5, 3, s) + 2.2 + y * 0.05);
      const push = wave * Math.min(1, grow[i] * 4) * 0.8;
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
    m = { t: m.t, p: settle({ p, t: m.t }, touch, { steps: fine ? 110 : 36, passes: fine ? 9 : 6, gap: lift + 0.1, bend: cloth.bend, stretch: cloth.stretch, weight: cloth.weight, slack: cloth.slack, hold, top: neckY, length }) };
  }
  // Refine the settled cloth and its unsettled twin together, so the pattern
  // below is measured on smooth, undistorted cloth.
  ({ mesh: rest } = subdivide(rest, []));
  ({ mesh: m } = subdivide(m, []));

  // Where each point sits on the pattern: used to lay out knit, seams and ribs.
  const ring = C / (2 * Math.PI);
  const sr = open;
  const flat = [];
  const tubeUv = [];
  const edge = [];
  const trimUv = [];
  for (let i = 0; i < rest.p.length; i += 3) {
    const [x, y, z] = [rest.p[i], rest.p[i + 1], rest.p[i + 2]];
    const l = local(x, y, z);
    const side = x < 0 ? -1 : 1;
    flat.push(Math.atan2(x, z - cz) * ring, y);
    tubeUv.push(Math.atan2(l[2], l[0]) * sr * side, l[1]);
    const s = armSeam(x, y, z);
    edge.push(y - hemY, s > -4 ? l[1] - end : 99, neckCut(x, y, z), s);
    trimUv.push(Math.atan2(x, z - ridge) * halfNeck, y > armpit && Math.abs(x) < seamX + 3 && y > neckY - 11 * u ? z - ridge : 99, y < armpit + 2 ? (Math.abs(Math.atan2(Math.abs(x), z - cz)) - Math.PI / 2) * ring : 99);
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
    if (d < lift) for (let c = 0; c < 3; c++) m.p[i + c] += dir[c] * (lift - d);
  }
  const done = finish(m.p, m.t, attrs, cloth.thickness);
  return {
    positions: done.positions,
    normals: done.normals,
    index: done.index,
    flat: done.attrs[0],
    tube: done.attrs[1],
    edge: done.attrs[2],
    trim: done.attrs[3],
    collar: tee.collar,
    fit: [
      ['chest', C - b.params.chest],
      ['waist', width(mark.waist) - b.params.waist],
      ...(hemY < mark.hip ? [['hips', width(mark.hip) - b.params.hip]] : []),
    ],
  };
}
