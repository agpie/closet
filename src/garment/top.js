// A pull-on top (tee or jumper) from the measurements you would take of one
// laid flat on a table.
import { clamp, combine, lerp, loft, smin, smoothstep } from '../body/field.js';
import { mesh } from '../body/mesher.js';
import { ANGLES, bulkAt, lookup as read, ringAt, TAU } from './rings.js';
import { settle } from './cloth.js';
import { edges, largest, relax, subdivide, trim } from './meshops.js';

// Part of a loose garment's extra width stands off the body; the rest folds.
const STAND = 0.38;

// How far the arms must stand out for a top to hang freely between them.
export function armClearance(top, p) {
  const ease = (Math.max(0, top.chest * 2 - p.chest) / (2 * Math.PI)) * STAND + 0.8;
  const u = p.height / 178;
  const length = top.arms === 'None' ? 0 : top.sleeve;
  const side = 17.3 * u * Math.pow(p.chest / 98, 0.85) + ease + 2.2 + (length > 40 ? 1.2 : 0) + (top.open === undefined ? 0 : top.front ? 0.5 : 1.6);
  const reach = clamp(length + (top.shoulder - p.shoulder) / 2, 12, 26);
  return clamp(Math.asin(clamp((side + 4.9 * u - (p.shoulder / 2 - 3.4 * u)) / reach, 0, 0.43)), 0, 0.44);
}

// `under` describes the layer beneath: how far it stands off the skin, and
// how far down the arm it reaches. The rule for layering is simple: cloth sits
// at its own size, or just outside whatever is under it, whichever is larger.
export function makeTop(tee, b, cloth, quality, under = null, tuck = null, ready = null) {
  const { u, mark, frame, arm } = b;
  const fine = quality === 'fine';
  const C = tee.chest * 2;
  // Tucked in, only the part above the waistband matters: it draws in there and
  // blouses over, just as cloth does above a ribbed hem.
  const baseAt = (y) => bulkAt(under, y);
  const base = baseAt(999);
  const baseOnArm = (ly) => (under && under.sleeveEnd < 0 ? base * smoothstep(under.sleeveEnd - 4, under.sleeveEnd + 1, ly) : 0);
  const rib = tuck ? 3.5 : tee.rib ?? 0;
  const hemW = tuck ? Math.min(tee.hem, tuck.width / 2) : tee.hem;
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
  const jacket = tee.open !== undefined; // has a front that opens
  const shirt = tee.front !== undefined;
  const polo = tee.front === 'Polo';
  const closed = jacket && (polo || tee.done === 'Closed');
  const hooded = tee.neck === 'Hood';
  const turned = jacket && tee.neck === 'Shirt'; // a collar folded over a band
  const stands = jacket && !hooded && !shirt && !turned; // a collar that stands up round the neck
  const sleeveless = tee.arms === 'None';
  const ribbedNeck = hooded || shirt || turned || (stands && tee.neck !== 'Stand') ? 0 : tee.collar;
  const halfNeck = stands ? 8.6 * u : shirt || turned ? (shirt ? 7.5 : 8.2) * u : Math.max(tee.neckWidth / 2 - ribbedNeck * 0.75, 5);
  const neckY = surfaceY((x, y, z) => torsoBody(x, y, z) - 0.4 - base, halfNeck, ridge);
  const hemY = tuck ? tuck.y - 5 : Math.max(neckY - tee.length, 12);

  // Rings: the body outline at each height, then the cloth around it.
  const y0 = hemY - 5;
  const y1 = mark.shoulder + 5 * u;
  const levels = 46;
  const yAt = (i) => y0 + ((y1 - y0) * i) / (levels - 1);
  const bodyR = [];
  const around = [];
  for (let i = 0; i < levels; i++) {
    const ring = ringAt(torsoBody, yAt(i), cz);
    around.push(TAU * baseAt(yAt(i)) + ring.length);
    bodyR.push(ring.row);
  }
  const chestLevel = Math.round(((mark.chest - y0) / (y1 - y0)) * (levels - 1));
  const near = 0.35 + cloth.thickness;
  // A jacket's collar stands clear of the neck.
  const gapAt = (y) => baseAt(y) + near + (stands ? 0.3 * smoothstep(mark.shoulder - 2, mark.shoulder + 4, y) : 0);
  const waistY = Math.max(mark.waist, hemY + 6);
  const width = (y) => {
    if (y > waistY) return 2 * lerp(waistW, tee.chest, smoothstep(waistY, mark.chest, y));
    // A ribbed hem draws in sharply; a plain one tapers all the way down.
    return 2 * lerp(hemW, waistW, rib ? smoothstep(hemY + rib - 1, hemY + rib + 5, y) : smoothstep(hemY, waistY, y));
  };
  // Stand-off for a given amount of spare cloth. Tight cloth hugs the body.
  // Above a ribbed hem, the wider body of the garment bulges over slightly.
  const blouse = (y) => (rib ? clamp((waistW - hemW) / 9, 0, 1.3) * 1.5 * smoothstep(hemY + rib - 0.5, hemY + rib + 4, y) * smoothstep(hemY + rib + 20, hemY + rib + 6, y) : 0);
  const standOff = (y, i) => Math.max(((width(y) - around[i]) / TAU) * (tee.stand ?? STAND), 0) + gapAt(y) + blouse(y);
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
      const r = y < mark.chest ? hang : row[j] + lerp(chestEase, gapAt(y), up);
      out[j] = Math.max(r, row[j] + gapAt(y));
    }
    return out;
  });
  // Cloth bridges hollows between chest and shoulder instead of dipping into them.
  for (let j = 0; j <= ANGLES; j++)
    for (let pass = 0; pass < 40; pass++)
      for (let i = Math.max(1, chestLevel - 5); i < levels - 3; i++) R[i][j] = Math.max(R[i][j], (R[i - 1][j] + R[i + 1][j]) / 2);
  for (let pass = 0; pass < 12; pass++)
    for (let i = 1; i < levels - 1; i++) for (let j = 0; j <= ANGLES; j++) R[i][j] = Math.max((R[i - 1][j] + 2 * R[i][j] + R[i + 1][j]) / 4, bodyR[i][j] + gapAt(yAt(i)));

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
  // Even out round the body, mirrored at front and back, so nothing kinks there.
  for (const row of S)
    for (let pass = 0; pass < 60; pass++) {
      const was = row.slice();
      for (let j = 0; j <= ANGLES; j++) row[j] = (was[Math.abs(j - 1)] + 2 * was[j] + was[j === ANGLES ? ANGLES - 1 : j + 1]) / 4;
    }
  // Width across the pattern: true distance round the cloth at each height,
  // measured from the middle of the front and of the back, so panels stay
  // square instead of tapering towards the neck. The two meet at the sides.
  const arcs = R.map((q) => {
    const arc = new Float64Array(ANGLES + 1);
    for (let j = 1; j <= ANGLES; j++) {
      const [a0, a1] = [((j - 1) / ANGLES) * Math.PI, (j / ANGLES) * Math.PI];
      arc[j] = arc[j - 1] + Math.hypot(q[j] * Math.sin(a1) - q[j - 1] * Math.sin(a0), q[j] * Math.cos(a1) - q[j - 1] * Math.cos(a0));
    }
    return arc;
  });
  const fullness = C / 2 / arcs[chestLevel][ANGLES];
  const wales = arcs.map((arc) => arc.map((v, j) => {
    const back = smoothstep(1.15, 2, (j / ANGLES) * Math.PI);
    return lerp(v * fullness, C / 2 - (arc[ANGLES] - v) * fullness, back);
  }));
  const acrossAt = (a, y) => Math.sign(a) * lookup(wales, Math.abs(a), y);
  const lookup = (T, a, y) => read(T, a, (y - y0) / (y1 - y0));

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
    return lerp(cuffR, lerp(topR, Math.min(topR, cuffR * 1.45), t), smoothstep(end + cuffRib - 0.5, end + cuffRib + 3.5, ly));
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
  const torso = (x, y, z) => smin(tube(x, y, z), torsoBody(x, y, z) - 0.4 - baseAt(y) - (stands ? 0.4 * smoothstep(mark.shoulder, mark.shoulder + 5, y) : 0), 3);
  const sleeved = (x, y, z) => smin(sleeve(x, y, z), armBody(x, y, z) - 0.35 - baseOnArm(frame.toLocal(x, y, z)[1]), 1.5);
  const solid = (x, y, z) => {
    x = Math.abs(x);
    if (sleeveless) return torso(x, y, z);
    return smin(torso(x, y, z), sleeved(x, y, z), lerp(0.25, 4.5, smoothstep(armpit - 7, armpit + 1, y)));
  };

  // Edges
  const local = (x, y, z) => frame.toLocal(Math.abs(x), y, z);
  // An armhole scoops from the strap down to the side.
  const holeTop = surfaceY((x, y, z) => torsoBody(x, y, z) - 0.4 - base, Math.min(seamX, b.params.shoulder / 2 - 2.5 * u), ridge);
  const hole = { y: holeTop, h: clamp(tee.armhole ?? 22, 12, holeTop - hemY - 8) };
  hole.x = radius(Math.PI / 2, hole.y - hole.h) + 1;
  hole.w = Math.max(hole.x - seamX, 2);
  const armCut = (x, y, z) => {
    if (!sleeveless) return 99;
    // Cut a little further in at the front.
    const w = hole.w + 1.2 * smoothstep(-2, 5, z - ridge);
    const p = Math.max(0, hole.x - Math.abs(x)) / w;
    const q = Math.max(0, hole.y - y) / hole.h;
    const r = Math.hypot(p, q) || 1e-3;
    return (r - 1) / Math.max(Math.hypot(p / (w * r), q / (hole.h * r)), 0.02);
  };
  const onSleeve = (x, y, z) => sleeveless ? -20 : torso(Math.abs(x), y, z) - sleeved(Math.abs(x), y, z);
  const cuffCut = (x, y, z) => {
    const s = local(x, y, z)[1] - end;
    return Math.max(s, -onSleeve(x, y, z) * 0.8);
  };
  // A roll neck simply ends partway up the neck, lower at the front.
  const rollTop = mark.shoulder + 3.6 * u + tee.collar * 0.72;
  const hemCut = (x, y, z) => Math.max(y - hemY, onSleeve(x, y, z) * 0.8);
  const neckDepth = shirt || turned ? 7.2 * u : tee.neckDrop ?? 9;
  const neckCut = (x, y, z) => {
    if (stands) return mark.shoulder + 7.2 * u - y - (z - ridge) * 0.5;
    if (tee.neck === 'Roll') return rollTop - y - (z - ridge) * 0.22;
    x = Math.abs(x);
    const front = smoothstep(-2.5, 2.5, z - ridge);
    const depth = lerp(shirt || turned ? 1.4 : 2.2, neckDepth, front);
    const below = Math.max(neckY - y, 0) / depth;
    const round = Math.hypot(x / halfNeck, below);
    // A V is the same opening with straight sides at the front.
    const vee = tee.neck === 'V' ? Math.hypot(x / halfNeck, 0.05) + below : round;
    return (lerp(round, vee, front) - 1) * Math.min(halfNeck, depth + 3) * 0.9;
  };
  // Open front: half the gap at each height. Lapels open wide above the break.
  const breakY = lerp(hemY, mark.shoulder, 0.42);
  // Done up, the two sides meet: `shut` is where they part below the neck.
  const throat = hooded || shirt || turned ? neckY - neckDepth : mark.shoulder + 1.6 * u;
  const shut = !closed ? null : tee.neck === 'Lapel' ? breakY : throat - (tee.undone ?? (tee.neck === 'Shirt' ? 8 : 3));
  const placketEnd = polo ? Math.min(throat - 15, shut - 2) - hemY : 0;
  const gapeAt = (y) => {
    const hem = tee.open / 2;
    if (closed) {
      if (tee.neck === 'Lapel' && y > breakY) return lerp(0, 7.2 * u, clamp((y - breakY) / (mark.shoulder + 1 - breakY), 0, 1));
      return Math.min((y - shut) * 0.34, 3.6 * u);
    }
    if (tee.neck !== 'Lapel') return lerp(hem, 3.4 * u, Math.pow(clamp((y - hemY) / (mark.shoulder - hemY), 0, 1), 0.7));
    const mid = Math.max(hem * 0.4, 1.2);
    return y < breakY ? lerp(hem, mid, clamp((y - hemY) / (breakY - hemY), 0, 1)) : lerp(mid, 7.2 * u, clamp((y - breakY) / (mark.shoulder + 1 - breakY), 0, 1));
  };
  const frontCut = (x, y, z) => (jacket && z > ridge - 1 ? Math.abs(x) - gapeAt(y) : 99);
  // Distance from the front edge, or from the middle where the front is shut.
  const edgeOf = (x, y, z) => (!jacket ? armCut(x, y, z) : closed ? (z > ridge - 1 ? Math.abs(x) - Math.max(gapeAt(y), 0) : 99) : frontCut(x, y, z));
  const armSeam = (x, y, z) => {
    if (sleeveless) return -20;
    x = Math.abs(x);
    const t = clamp((mark.shoulder - y) / Math.max(mark.shoulder - armpit, 1), 0, 1);
    const flatLine = x - (seamX - Math.sin(t * Math.PI) * 1.6 + t * Math.max(0, radius(Math.PI / 2, armpit) - seamX) * 0.7);
    // A dropped seam circles the arm, then runs down the side of the body.
    const sideOf = x - (b.params.shoulder / 2 - 3.2 * u);
    const line = lerp(flatLine, smin(seamTop - local(x, y, z)[1], sideOf, 3), Math.min(dropped / 3, 1));
    return lerp(onSleeve(x, y, z), line, smoothstep(armpit - 1, armpit + 6, y));
  };

  const skin = 0.16 + cloth.thickness;
  const touch = b.touch;
  // The slow part: cut the shape, let it settle and lay out the pattern.
  const build = () => {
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
    if (jacket) m = trim(m, frontCut, h, project);
    if (sleeveless) m = trim(m, armCut, h, project);
    m = largest(m);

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
        gaps[i] = skin + 0.1 + lerp(baseAt(y), baseOnArm(l[1]), s);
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
        const collar = smoothstep((stands ? tee.collar ?? 5 : ribbedNeck) + 7, (stands ? tee.collar ?? 5 : ribbedNeck) * 0.5, neckCut(x, y, z));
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
      flat.push(acrossAt(Math.atan2(x, z - cz), y), lookup(S, Math.abs(Math.atan2(x, z - cz)), y) + Math.max(0, y - y1));
      tubeUv.push(Math.atan2(l[2] - bend(l[1]), l[0]) * sr * side, l[1]);
      const s = armSeam(x, y, z);
      edge.push(y - hemY, s > -4 ? l[1] - end : 99, neckCut(x, y, z), s);
      trimUv.push(Math.atan2(x, z - ridge) * halfNeck, y > armpit && Math.abs(x) < seamX + 3 && y > neckY - 11 * u && tee.neck !== 'Roll' ? z - ridge : 99, y < armpit + 2 ? (Math.abs(Math.atan2(Math.abs(x), z - cz)) - Math.PI / 2) * ring : 99, s > 0 ? 99 : edgeOf(x, y, z));
    }
    const attrs = [
      { size: 2, data: flat, period: C },
      { size: 2, data: tubeUv, period: 2 * Math.PI * sr },
      { size: 4, data: edge },
      { size: 4, data: trimUv, period: 2 * Math.PI * halfNeck },
    ];

    if (tee.neck === 'Lapel') attrs.push({ size: 2, data: flaps(rest, tee, { neckCut, frontCut, gapeAt, breakY, ridge, gorge: mark.shoulder - 5.5 * u }) });


    // Smoothing can pull cloth inwards: make sure nothing touches the skin.
    const dir = [0, 0, 0];
    for (let i = 0; i < m.p.length; i += 3) {
      const d = touch(m.p[i], m.p[i + 1], m.p[i + 2], dir);
      // Edge data says whether this point is on the sleeve, and how far along.
      const at = (i / 3) * 4;
      const lift = skin + (under ? (attrs[2].data[at + 3] > 0 ? baseOnArm(attrs[2].data[at + 1] + end) : baseAt(m.p[i + 1])) : 0);
      if (d < lift) for (let c = 0; c < 3; c++) m.p[i + c] += dir[c] * (lift - d);
    }
    return { p: m.p, t: m.t, attrs };
  };
  const { p, t: faces, attrs } = ready === 'plan' ? {} : ready ?? build();
  return {
    p,
    t: faces,
    attrs,
    thickness: cloth.thickness,
    collar: ribbedNeck,
    jacket,
    gapeAt,
    shut,
    sleeveless,
    ridge,
    hood: hooded ? { size: 1 } : null,
    collared: shirt || turned ? { leaf: tee.neck === 'Shirt' ? tee.collar : 0, stand: 3.4, base: skin + base + 0.1 } : null,
    
    front: jacket ? { closure: tee.closure, pockets: tee.pockets, lapel: tee.neck === 'Lapel', shirt, closed, polo, breakY, length: neckY - hemY, shut: closed ? shut - hemY : 0, placketEnd, throat } : null,
    patches: pockets(tee, { chest: ready === 'plan' ? 0 : lookup(S, 0, mark.chest), rib: tuck ? 0 : rib, closed }),
    kind: 'top',
    rib: tuck ? 0 : rib,
    cuffRib,
    hemY,
    chestY: mark.chest,
    cz,
    touch,
    anchor: { girth: C, chest: lookup(S, 0, mark.chest), back: lookup(S, Math.PI, mark.chest), sleeve: Math.max(seamTop - 11 * u, end + 5) },
    // What the next layer out needs to know.
    under: { stack: [...(under?.stack ?? []), [999, skin + base + 0.12 + clamp(spare, 0, 60) * 0.008]], sleeveEnd: sleeveless ? under?.sleeveEnd ?? 0 : end },
    fit: [
      ['chest', C - b.params.chest - TAU * baseAt(mark.chest)],
      ['waist', width(mark.waist) - b.params.waist - TAU * baseAt(mark.waist)],
      ...(!tuck && hemY + rib < mark.hip ? [['hips', width(mark.hip) - b.params.hip - TAU * baseAt(mark.hip)]] : []),
    ],
  };
}

// Pockets sewn on top. Each gives how far a point is inside the pocket, from
// its place on the pattern: across from the middle, up, up from the hem, and
// away from the front edge.
function pockets(tee, { chest, rib }) {
  const out = [];
  const patch = (side, flap) => {
    const shape = (a, up) => {
      const [dx, dy] = [Math.abs(a - side * 9.2), up - chest + 1];
      return Math.min(5.6 - dx, 6.3 - dy, dy + 6.3 - dx * 0.16);
    };
    out.push({ at: shape, puff: 0.06 });
    if (flap) out.push({ at: (a, up) => Math.min(6 - Math.abs(a - side * 9.2), 6.9 - (up - chest + 1), up - chest - 1.6 + (6 - Math.abs(a - side * 9.2)) * 0.18), puff: 0.12, lift: 0.14 });
  };
  if (tee.pockets === 'Chest') patch(1, false);
  if (tee.pockets === 'Two') [1, -1].forEach((s) => patch(s, true));
  if (tee.pockets === 'Pouch') {
    const w = Math.min(15, tee.chest * 0.27);
    const split = tee.open !== undefined;
    out.push({ at: (a, _, up, edge) => {
      const h = up - rib - 0.4;
      // Straight at the sides, then slanting in to the top: the hand openings.
      const side = Math.min(w - Math.abs(a), (w - Math.abs(a) + (w * 0.42) * (1 - (h - 5) / 14) - w * 0.42 + 0) * 0.86);
      return Math.min(side, h, 19 - h, split ? edge - 1 : 99);
    }, puff: 0.35 });
  }
  return out;
}

// Folded collars and lapels. For every point of the jacket: how far it lies
// inside the flap, and how far it is from the fold.
function flaps(m, tee, { neckCut, frontCut, gapeAt, breakY, ridge, gorge }) {
  const n = m.p.length / 3;
  // Distance from the neck edge. Over a collar's width the cloth is nearly
  // flat, so the straight-line distance is as good and much smoother.
  const rim = [];
  const low = gorge - 14;
  for (const { a, b, o2 } of edges(m.t, n).values()) {
    if (o2 >= 0 || Math.abs(neckCut(m.p[a * 3], m.p[a * 3 + 1], m.p[a * 3 + 2])) > 0.3 || Math.abs(neckCut(m.p[b * 3], m.p[b * 3 + 1], m.p[b * 3 + 2])) > 0.3) continue;
    rim.push([m.p.slice(a * 3, a * 3 + 3), m.p.slice(b * 3, b * 3 + 3)]);
  }
  const away = new Float64Array(n).fill(60);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]];
    if (y < low) continue;
    let best = 3600;
    for (const [a, b] of rim) {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const f = clamp(((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1), 0, 1);
      best = Math.min(best, (x - a[0] - e[0] * f) ** 2 + (y - a[1] - e[1] * f) ** 2 + (z - a[2] - e[2] * f) ** 2);
    }
    away[i] = Math.sqrt(best);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [Math.abs(m.p[i * 3]), m.p[i * 3 + 1], m.p[i * 3 + 2]];
    const front = frontCut(x, y, z);
    if (tee.neck === 'Lapel') {
      const g = gorge + 0.3 * (x - gapeAt(gorge));
      const up = clamp((y - breakY) / (gorge - breakY), 0, 1);
      const lapel = Math.min(tee.lapel * Math.pow(up, 0.8) * (1 + 0.12 * Math.sin(up * Math.PI)) - front, (g - y) * 0.95, y - breakY);
      const notch = z > ridge + 2 ? y - g - 0.12 - 0.3 * Math.max(0, front - tee.lapel * 0.45) : 99;
      out.push(Math.max(lapel, Math.min(tee.collar - away[i], notch)), Math.min(away[i], front));
    } else {
      // A shirt collar lengthens into points at the front.
      out.push(tee.collar + 2.4 * smoothstep(7, 0, front) - away[i], away[i]);
    }
  }
  return out;
}
