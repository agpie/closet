// Trousers, from the measurements you would take of a pair laid flat.
import { clamp, combine, lerp, loft, smax, smin, smoothstep } from '../body/field.js';
import { outline } from '../body/body.js';
import { mesh } from '../body/mesher.js';
import { settle } from './cloth.js';
import { largest, relax, subdivide, trim } from './meshops.js';
import { ANGLES, bulkAt, lookup, ringAt, TAU } from './rings.js';

const STAND = 0.4;
export const BAND = 4;

// Where the waistband sits. Tops need this before the trousers are built.
export function waistbandOf(t, b) {
  const loose = clamp((t.hip * 2 - b.params.hip) / 14, 0, 1.6);
  const crotch = b.inseam - 0.8 - loose;
  return { crotch, y: Math.min(crotch + t.rise * 0.92, b.mark.chest - 5), width: t.waist * 2 };
}

export function makeBottom(t, b, cloth, quality, under = null, ready = null) {
  const { u, mark } = b;
  const fine = quality === 'fine';
  const cz = -1.2 * u;
  const { crotch, y: top } = waistbandOf(t, b);
  const topAt = (z) => top + (cz - z) * 0.07; // the back sits a little higher
  const baseAt = (y) => bulkAt(under, y);
  const near = 0.28 + cloth.thickness;
  const torsoBody = combine(b.underTorso);
  const legBody = combine(b.underLeg);
  const wanted = crotch - t.inseam;
  const hemY = Math.max(wanted, 2);
  const stack = Math.max(0, hemY - wanted); // extra length bunches at the ankle

  // Hips: rings round the body from below the crotch to above the band.
  const y0 = crotch - 5;
  const y1 = top + 5;
  const levels = 28;
  const yAt = (i) => y0 + ((y1 - y0) * i) / (levels - 1);
  const hipY = Math.min(Math.max(mark.hip, crotch + 6), top - 7);
  const width = (y) => 2 * (y > hipY ? lerp(t.hip, t.waist, smoothstep(hipY, top - 1, y)) : t.hip);
  const around = [];
  const R = [];
  for (let i = 0; i < levels; i++) {
    const y = yAt(i);
    const ring = ringAt(torsoBody, y, cz);
    const len = ring.length + TAU * baseAt(y);
    around.push(len);
    const off = baseAt(y) + near + Math.max(0, (width(y) - len) / TAU) * STAND;
    R.push(ring.row.map((q) => q + off));
  }
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < levels - 1; i++) for (let j = 0; j <= ANGLES; j++) R[i][j] = (R[i - 1][j] + 2 * R[i][j] + R[i + 1][j]) / 4;
  const up = (y) => (y - y0) / (y1 - y0);
  const tube = (x, y, z) => Math.max((Math.hypot(x, z - cz) - lookup(R, Math.atan2(Math.abs(x), z - cz), up(y))) * 0.94, (y - y1) * 0.9);

  // Legs: tubes that start slim and take their true width when they settle.
  const kneeY = lerp(crotch, 0, 0.39);
  // A ribbed ankle draws in sharply, and the leg spills over it.
  const ankle = t.cuffRib ? Math.min(t.hem * 1.55, t.knee) : t.hem;
  const legR = (y) => t.cuffRib && y < hemY + t.cuffRib + 4 ? lerp(t.hem, legW(y), smoothstep(hemY + t.cuffRib - 0.5, hemY + t.cuffRib + 3.5, y)) / Math.PI : legW(y) / Math.PI;
  const legW = (y) => (y > kneeY ? lerp(t.knee, t.thigh, smoothstep(kneeY, crotch - 3, y)) : lerp(ankle, t.knee, clamp((y - hemY) / Math.max(kneeY - hemY, 1), 0, 1)));
  const rows = [];
  const legs = [];
  const count = 18;
  for (let i = 0; i <= count; i++) {
    const y = lerp(crotch - 1, hemY - 4, i / count);
    const pts = outline(legBody, Math.max(y, 7), b.stance + b.spread * 0.5, -0.5, false, 28);
    const xs = pts.map((q) => q[0]);
    const zs = pts.map((q) => q[1]);
    const girth = pts.reduce((s, a, k) => s + Math.hypot(a[0] - pts[(k + 1) % pts.length][0], a[1] - pts[(k + 1) % pts.length][1]), 0) / TAU;
    legs.push({ y, cx: (Math.min(...xs) + Math.max(...xs)) / 2, cz: (Math.min(...zs) + Math.max(...zs)) / 2, girth });
  }
  // Below the knee cloth hangs from the thigh, not from the shin.
  const thigh = legs[2];
  const legAt = (y) => {
    const v = clamp((legs[0].y - y) / (legs[0].y - legs[count].y), 0, 0.9999) * count;
    const i = Math.floor(v);
    const f = v - i;
    const g = (k) => lerp(legs[i][k], legs[i + 1][k], f);
    const hang = smoothstep(kneeY + 10, kneeY - 20, y) * 0.55;
    return { cx: lerp(g('cx'), thigh.cx, hang), cz: lerp(g('cz'), thigh.cz - 0.6, hang), girth: g('girth') };
  };
  const startR = (y) => {
    const { girth } = legAt(y);
    return girth + near + Math.max(0, legR(y) - girth) * 0.55;
  };
  const row = (y, k) => {
    const l = legAt(Math.min(y, crotch - 1));
    const rr = startR(Math.min(y, crotch - 1)) * k;
    const inn = Math.min(rr, l.cx - 0.85);
    const deep = rr + (rr - inn) * 0.4;
    return [y, l.cx + (rr - inn) * 0.15, l.cz, rr, inn, deep, deep, 2];
  };
  rows.push(row(crotch + 11, 0.25), row(crotch + 7, 0.58), row(crotch + 3, 0.86));
  for (let i = 0; i <= count; i++) rows.push(row(lerp(crotch - 1, hemY - 4, i / count), 1));
  const leg = loft(rows);

  const solid = (x, y, z) => {
    x = Math.abs(x);
    const pelvis = smax(tube(x, y, z), crotch - y, 4);
    const body = Math.min(torsoBody(x, y, z) - near * 0.9 - baseAt(y), y < crotch + 2 ? legBody(x, y, z) - near * 0.9 : 99);
    return smin(smin(pelvis, leg(x, y, z), lerp(0.3, 3.2, smoothstep(crotch - 4, crotch + 2, y))), body, 1);
  };

  const skin = 0.14 + cloth.thickness;
  const touch = b.touch;
  const ring = width(hipY) / TAU;
  // The slow part: cut the shape, let it settle and lay out the pattern.
  const build = () => {
    const h = fine ? 1.2 : 1.8;
    const reach = Math.max(...R.map((q) => Math.max(...q)), thigh.cx + t.thigh / 2, thigh.cx + t.hem / 2) + 5;
    const raw = mesh([{ d: solid, k: 1 }], { min: [0, hemY - 4, cz - reach], max: [reach, top + 4, cz + reach] }, h, true);
    const project = (x, y, z) => {
      const e = 0.1;
      const d = solid(x, y, z);
      const g = [solid(x + e, y, z) - solid(x - e, y, z), solid(x, y + e, z) - solid(x, y - e, z), solid(x, y, z + e) - solid(x, y, z - e)];
      const l = Math.hypot(...g) || 1;
      return [x - (g[0] / l) * d, y - (g[1] / l) * d, z - (g[2] / l) * d];
    };
    let m = { p: Array.from(raw.positions), t: Array.from(raw.index) };
    m = trim(m, (x, y) => y - hemY, h, project);
    m = trim(m, (x, y, z) => topAt(z) - y, h, project);
    m = largest(m);

    let rest = m;
    {
      const start = R.map((q) => q.reduce((sum, v, k) => {
        if (!k) return 0;
        const [a0, a1] = [((k - 1) / ANGLES) * Math.PI, (k / ANGLES) * Math.PI];
        return sum + 2 * Math.hypot(v * Math.sin(a1) - q[k - 1] * Math.sin(a0), v * Math.cos(a1) - q[k - 1] * Math.cos(a0));
      }, 0));
      const n = m.p.length / 3;
      const wide = new Float64Array(n);
      const tall = new Float64Array(n);
      const hold = new Float64Array(n);
      const gaps = new Float64Array(n);
      const sides = new Int8Array(n);
      const p = m.p.slice();
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
        const s = smoothstep(crotch + 5, crotch - 5, y);
        const at = start[Math.round(clamp(up(y), 0, 1) * (levels - 1))];
        const hips = Math.max(0, width(y) / at - 1) * smoothstep(top - BAND, top - BAND - 6, y);
        const legsW = Math.max(0, legR(Math.min(y, crotch - 1)) / startR(Math.min(y, crotch - 1)) - 1);
        wide[i] = lerp(hips, legsW, s);
        // A little spare length where trousers crease: crotch, back of knee, ankle.
        tall[i] = 0.035 * Math.exp(-(((y - crotch + 3) / 7) ** 2)) + 0.03 * Math.exp(-(((y - kneeY) / 8) ** 2)) + (stack / 22) * smoothstep(hemY + 26, hemY + 4, y) + (t.cuffRib ? 0.1 * smoothstep(hemY + t.cuffRib + 16, hemY + t.cuffRib + 3, y) * smoothstep(hemY + t.cuffRib - 1, hemY + t.cuffRib + 2, y) : 0);
        sides[i] = y < crotch - 5 ? Math.sign(x) : 0;
        hold[i] = smoothstep(top - BAND - 3, top - BAND + 1, y) * 0.35;
        gaps[i] = skin + 0.08 + baseAt(y);
        const l = legAt(y);
        const a = lerp(Math.atan2(x, z - cz), Math.atan2(Math.abs(x) - l.cx, z - l.cz), s);
        const wave = Math.sin(a * 3 + y * 0.1 + (x < 0 ? 1.7 : 0)) + 0.6 * Math.sin(a * 5 - y * 0.16 + 2);
        const push = wave * Math.min(1, wide[i] * 4) * 0.45;
        p[i * 3] += Math.sin(a) * push * (s > 0.5 && x < 0 ? -1 : 1);
        p[i * 3 + 2] += Math.cos(a) * push;
        p[i * 3 + 2] += Math.sin(y * 1.1) * tall[i] * 2.5;
      }
      const length = (a, c, d) => {
        const w = (wide[a] + wide[c]) / 2;
        const v = (tall[a] + tall[c]) / 2;
        const dy = m.p[c * 3 + 1] - m.p[a * 3 + 1];
        const flat = Math.hypot(m.p[c * 3] - m.p[a * 3], m.p[c * 3 + 2] - m.p[a * 3 + 2]);
        return w + v < 1e-3 ? d : Math.hypot(flat * (1 + w), dy * (1 + v));
      };
      m = { t: m.t, p: settle({ p, t: m.t }, touch, { steps: fine ? 100 : 34, passes: fine ? 9 : 6, gap: gaps, bend: cloth.bend, stretch: cloth.stretch, weight: cloth.weight, slack: cloth.slack, hold, top, give: 0.012, length, side: sides }) };
      m.p = relax(m, cloth.relax, hold);
    }
    ({ mesh: rest } = subdivide(rest, []));
    ({ mesh: m } = subdivide(m, []));

    // The pattern: a front and a back panel for each leg, meeting at the seams.
    const lr = t.thigh / Math.PI;
    const front = [];
    const back = [];
    const edge = [];
    const trims = [];
    for (let i = 0; i < rest.p.length; i += 3) {
      const [x, y, z] = [rest.p[i], rest.p[i + 1], rest.p[i + 2]];
      const side = x < 0 ? -1 : 1;
      const ax = Math.abs(x);
      const l = legAt(Math.min(y, crotch - 1));
      const hip = smoothstep(crotch - 2, crotch + 12, y);
      front.push(side * lerp(l.cx + lr * Math.atan2(ax - l.cx, z - l.cz), ring * Math.atan2(ax, z - cz), hip), y);
      back.push(side * lerp(l.cx + lr * Math.atan2(ax - l.cx, l.cz - z), ring * Math.atan2(ax, cz - z), hip), y);
      edge.push(y - hemY, y - hemY, topAt(z) - y, lerp(l.cz, cz, hip) - z);
      trims.push(Math.atan2(x, z - cz) * ring, y > crotch - 2 ? x : 99, 99, 99);
    }
    const attrs = [{ size: 2, data: front }, { size: 2, data: back }, { size: 4, data: edge }, { size: 4, data: trims, period: TAU * ring }];

    const dir = [0, 0, 0];
    const E = attrs[2].data;
    for (let i = 0; i < m.p.length; i += 3) {
      const d = touch(m.p[i], m.p[i + 1], m.p[i + 2], dir);
      // Turn-ups are a folded second layer standing just proud of the leg.
      const fold = t.turnup > 0.4 ? smoothstep(t.turnup + 0.12, t.turnup - 0.12, E[(i / 3) * 4]) * (cloth.thickness * 1.6 + 0.12) : 0;
      const lift = skin + baseAt(m.p[i + 1]);
      const need = Math.max(0, lift - d);
      if (need > 0 && d < 90) for (let c = 0; c < 3; c++) m.p[i + c] += dir[c] * need;
      if (fold) {
        const l = legAt(m.p[i + 1]);
        const dx = Math.abs(m.p[i]) - l.cx;
        const dz = m.p[i + 2] - l.cz;
        const q = Math.hypot(dx, dz) || 1;
        m.p[i] += ((dx / q) * fold) * (m.p[i] < 0 ? -1 : 1);
        m.p[i + 2] += (dz / q) * fold;
      }
    }
    for (let i = 0; i < m.p.length; i += 3) {
      // The floor, and the gap between the legs.
      m.p[i + 1] = Math.max(m.p[i + 1], 0.85);
      if (attrs[0].data[(i / 3) * 2 + 1] < crotch - 7) {
        const s = attrs[3].data[(i / 3) * 4] < 0 ? -1 : 1;
        if (m.p[i] * s < 0.2) m.p[i] = 0.2 * s;
      }
    }
    return { p: m.p, t: m.t, attrs };
  };
  const { p, t: faces, attrs } = ready === 'plan' ? {} : ready ?? build();
  const spare = (y) => width(y) - around[Math.round(clamp(up(y), 0, 1) * (levels - 1))];
  return {
    kind: 'bottom',
    p,
    t: faces,
    attrs,
    thickness: cloth.thickness,
    collar: BAND,
    rib: t.cuffRib ?? 0,
    cuffRib: t.cuffRib ?? 0,
    hemY,
    cz,
    ring,
    topAt,
    touch,
    anchor: { girth: TAU * ring, ring, thigh: crotch - 12, pocket: top - BAND - 14 },
    turnup: t.turnup,
    style: t.style,
    band: t.band ?? 'Loops',
    patches: t.style === 'Cargo' ? cargo(crotch, t, thigh.cx) : [],
    under: { stack: [...(under?.stack ?? []), [top, skin + baseAt(top - 5) + 0.12 + clamp(spare(hipY), 0, 30) * 0.012]], sleeveEnd: under?.sleeveEnd ?? 0 },
    fit: [['waist', spare(top - 2)], ['hips', spare(hipY)], ['thigh', t.thigh * 2 - b.params.thigh]],
  };
}

// Cargo pockets: a bellows pocket and its flap on the outside of each thigh.
function cargo(crotch, t, cx) {
  const top = crotch - Math.min(13, t.inseam * 0.25);
  const h = Math.min(19, t.inseam * 0.4);
  const side = cx + t.thigh / 2; // the side seam, across the pattern
  const box = (w, from, to) => (a, up, _, __, v, g) => (Math.abs(g.p[v * 3]) < cx + 1 ? -9 : Math.min(w - Math.abs(Math.abs(a) - side), from - up, up - to));
  return [
    { at: box(8.4, top, top - h), puff: 0.7 },
    { at: box(8.8, top + 1.2, top - 4.6), puff: 0.35, lift: 0.5 },
  ];
}
