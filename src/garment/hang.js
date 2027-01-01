// A garment as it hangs on a shop rail: a simple shape cut from its own
// measurements, made once, with no cloth simulation. No three.js here.
//
// The origin is where the hanger hook rests on the bar. The garment hangs down
// -y, its flat face looks along +x (the way the bar runs), so its left-right
// width runs along z. Centimetres throughout.
import { FABRICS } from './fabrics.js';
import { GARMENTS } from './specs.js';

// Where the hanger is, shared with whoever draws it.
export const HANGER = {
  barRadius: 1.3, // of the rail's bar, whose top is at y = 0
  wood: -8.1, // top of the wooden shoulders at the middle
  slope: 0.414, // how fast they fall away, per cm: 135 degrees between the arms
  half: 21.5, // half the width of a full-size hanger
  trouserBar: -21.5, // centre of the lower bar trousers fold over
  trouserRadius: 0.85,
};
const SHOULDER_TOP = HANGER.wood + 1.35; // cloth lies just over the wood

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
// Through [at, value] points, easing between them.
const through = (points, t) => {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, va] = points[i - 1];
    const [b, vb] = points[i];
    if (t <= b) return lerp(va, vb, lerp((t - a) / (b - a || 1e-6), smooth(a, b, t), 0.5));
  }
  return points[points.length - 1][1];
};
export function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Putting surfaces together ----
function mesh() {
  const pos = [];
  const uv = [];
  const shade = [];
  const index = [];
  const parts = []; // [first vertex, first index]
  const vert = (p, u, v, s = 1) => {
    pos.push(p[0], p[1], p[2]);
    uv.push(u, v);
    shade.push(s);
    return shade.length - 1;
  };
  const tri = (a, b, c) => {
    if (a !== b && b !== c && c !== a) index.push(a, b, c);
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const begin = () => parts.push([shade.length, index.length]);
  // Rings of points, each joined to the next. rings[j][i] = { p, u, v, s }.
  const loft = (rings, { closed = true } = {}) => {
    const ids = rings.map((r) => {
      const row = r.map((q) => vert(q.p, q.u, q.v, q.s));
      if (closed) row.push(vert(r[0].p, r[0].u + r.round, r[0].v, r[0].s));
      return row;
    });
    for (let j = 0; j + 1 < ids.length; j++) for (let i = 0; i + 1 < ids[j].length; i++) quad(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1], ids[j][i + 1]);
    return ids;
  };
  // Close a ring with a point.
  const cap = (row, p, s, flip) => {
    const c = vert(p, 0, 0, s);
    for (let i = 0; i + 1 < row.length; i++) flip ? tri(row[i], row[i + 1], c) : tri(row[i + 1], row[i], c);
  };
  // A thin piece lying on the cloth: `at(a, b)` gives a point for a, b in 0..1.
  const slab = (at, na, nb, depth, s = 1) => {
    begin();
    const face = (d, k) => {
      const ids = [];
      for (let j = 0; j <= nb; j++) {
        ids.push([]);
        for (let i = 0; i <= na; i++) {
          const p = at(i / na, j / nb);
          ids[j].push(vert([p[0] + d, p[1], p[2]], p[2], p[1], s * k));
        }
      }
      return ids;
    };
    const top = face(depth, 1);
    const under = face(0, 0.75);
    for (let j = 0; j < nb; j++)
      for (let i = 0; i < na; i++) {
        quad(top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]);
        quad(under[j][i], under[j + 1][i], under[j + 1][i + 1], under[j][i + 1]);
      }
    const rim = (g) => [...g[0], ...g.slice(1).map((r) => r[na]), ...g[nb].slice(0, na).reverse(), ...g.slice(1, nb).reverse().map((r) => r[0])];
    // The edge has its own corners, so it stays crisp.
    const a = rim(top);
    const b = rim(under);
    const copy = (i) => vert([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], uv[i * 2], uv[i * 2 + 1], s * 0.62);
    const ea = a.map(copy);
    const eb = b.map(copy);
    for (let k = 0; k < ea.length; k++) {
      const m = (k + 1) % ea.length;
      quad(ea[k], eb[k], eb[m], ea[m]);
    }
  };
  const finish = () => {
    const positions = new Float32Array(pos);
    const normals = new Float32Array(positions.length);
    const ix = new Uint32Array(index);
    parts.push([shade.length, ix.length]);
    for (let part = 0; part + 1 < parts.length; part++) {
      const [v0, i0] = parts[part];
      const [v1, i1] = parts[part + 1];
      // Turn the part inside out if it was wound that way.
      let volume = 0;
      const o = [pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]];
      for (let i = i0; i < i1; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => positions[ix[i + k] * 3 + q] - o[q]));
        volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      }
      if (volume < 0) for (let i = i0; i < i1; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
      // Smooth normals, shared by points in the same place.
      const sums = new Map();
      const keys = [];
      for (let v = v0; v < v1; v++) {
        const key = `${Math.round(positions[v * 3] * 500)},${Math.round(positions[v * 3 + 1] * 500)},${Math.round(positions[v * 3 + 2] * 500)}`;
        if (!sums.has(key)) sums.set(key, [0, 0, 0]);
        keys.push(sums.get(key));
      }
      for (let i = i0; i < i1; i += 3) {
        const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]];
        const e = [0, 1, 2].map((q) => positions[b * 3 + q] - positions[a * 3 + q]);
        const f = [0, 1, 2].map((q) => positions[c * 3 + q] - positions[a * 3 + q]);
        const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        for (const v of [a, b, c]) for (let q = 0; q < 3; q++) keys[v - v0][q] += n[q];
      }
      for (let v = v0; v < v1; v++) {
        const n = keys[v - v0];
        const l = Math.hypot(...n);
        if (l > 1e-9) normals.set([n[0] / l, n[1] / l, n[2] / l], v * 3);
        else normals.set([1, 0, 0], v * 3);
      }
    }
    return { positions, normals, uvs: new Float32Array(uv), shade: new Float32Array(shade), index: ix };
  };
  return { vert, tri, quad, begin, loft, cap, slab, finish };
}

// A closed ring with its uv going round it.
const ring = (n, at, v) => {
  const r = [];
  let along = 0;
  let last = null;
  for (let i = 0; i < n; i++) {
    const q = at((i / n) * Math.PI * 2, i);
    if (last) along += Math.hypot(q.p[0] - last[0], q.p[1] - last[1], q.p[2] - last[2]);
    last = q.p;
    r.push({ p: q.p, u: along, v, s: q.s ?? 1 });
  }
  r.round = along + Math.hypot(r[0].p[0] - last[0], r[0].p[1] - last[1], r[0].p[2] - last[2]);
  return r;
};
// The larger of two numbers, blended where they are close.
const softMax = (a, b, r = 1.2) => (a + b + Math.hypot(a - b, r)) / 2;
const power = (v, p) => Math.sign(v) * Math.abs(v) ** p;

// How thick the hung garment is: two layers of cloth and the air between.
export function bulk(kind, spec) {
  const t = spec.thickness ?? FABRICS[spec.fabric]?.thickness ?? 0.12;
  const [base, k] = { tee: [2.1, 4], jumper: [3.2, 6], shirt: [2.2, 4], jacket: [3.8, 6], trousers: [1.6, 4] }[kind];
  return clamp(base + t * k, 2.4, 6);
}

// ---- Tee, jumper, jacket ----
function top(kind, spec, rand, out) {
  const m = mesh();
  const jacket = spec.open !== undefined; // anything with a front that opens
  const shirt = kind === 'shirt';
  const polo = spec.front === 'Polo';
  const closed = jacket && (polo || spec.done === 'Closed');
  const jumper = kind === 'jumper';
  const hooded = spec.neck === 'Hood';
  const sleeveless = spec.arms === 'None';
  const L = spec.length;
  const S = spec.shoulder / 2;
  const C = spec.chest / 2;
  const H = spec.hem / 2;
  const waist = spec.waist !== undefined ? spec.waist / 2 : lerp(C, H, 0.5) + 0.3;
  const nh = clamp((spec.neckWidth ?? (shirt ? 16 : 18)) / 2, 5, S - 3);
  const drop = clamp(spec.neckDrop ?? (shirt ? 7.5 : 9), 3, L * 0.45);
  const T = bulk(kind, spec);
  const hz = Math.min(HANGER.half, S);
  const ynp = SHOULDER_TOP - HANGER.slope * nh; // where neck meets shoulder
  const hem = ynp - L;
  const rib = jacket || jumper ? (spec.rib > 0 ? Math.min(spec.rib, L * 0.2) : 0) : 0;
  const armhole = sleeveless ? spec.armhole : jumper || jacket ? spec.bicep + (jacket ? 6 : 5) : spec.cuff + 5.5;
  const arm = clamp(armhole, 16, L * 0.5);
  const phase = Array.from({ length: 10 }, () => rand() * Math.PI * 2);
  const lean = (rand() - 0.5) * 2;

  const shoulderY = (a) => SHOULDER_TOP - HANGER.slope * Math.min(a, hz) - 0.66 * Math.max(0, a - hz) - 1.7 * smooth(S - 5, S, a) ** 2;
  const tipY = shoulderY(S);
  const armY = Math.min(SHOULDER_TOP - arm - 3, tipY - arm * 0.62);
  const waistY = Math.min(armY - 2, ynp - L * 0.66);
  const width = (y) =>
    through(
      [
        [-tipY, S - 0.8],
        [-tipY + (sleeveless ? (tipY - armY) * 0.55 : 5), S],
        [-armY, C],
        [-waistY, waist],
        [-hem, H],
      ],
      -y
    );
  const neckline = (a, front) => {
    const r = a / nh;
    if (!front) return ynp - 1.8 * (1 - r * r);
    if (spec.neck === 'V') return ynp - drop * (1 - r);
    return ynp - (jacket ? Math.min(drop, 11) : drop) * (1 - r * r) ** 0.6;
  };
  const topY = (z, front) => {
    const a = Math.abs(z);
    return a < nh ? neckline(a, front) : shoulderY(a);
  };

  // How far down the garment, 0 at the shoulders, 1 at the hem.
  const depth = (y) => clamp((SHOULDER_TOP - y) / (SHOULDER_TOP - hem), 0, 1);
  const stiff = /Leather|Canvas|Denim/.test(spec.fabric) ? 0.75 : jumper ? 0.8 : 1;
  // Soft upright folds, falling from the shoulders and opening toward the hem.
  const fold = (z, y) => {
    const d = depth(y);
    const amp = (0.25 + 1.35 * smooth(0.08, 0.95, d)) * stiff * (1 - (rib ? 0.55 * smooth(hem + rib * 2, hem + rib, y) : 0));
    let f = amp * (0.72 * Math.sin(z * 0.34 + phase[0] + d * 1.4) + 0.4 * Math.sin(z * 0.61 + phase[1] - d * 2.2));
    // Pulls running down and inward from the ends of the hanger.
    for (const s of [-1, 1]) {
      const line = s * (hz - 2 - (SHOULDER_TOP - y) * 0.22);
      f += 0.75 * stiff * Math.exp(-(((z - line) / 2.6) ** 2)) * smooth(0.02, 0.18, d) * (1 - smooth(0.3, 0.65, d));
    }
    // Nothing shifts where the wood is, or it would show through.
    return (f + lean * d * d) * smooth(0.13, 0.36, d);
  };
  const thickAt = (z, y) => {
    const d = depth(y);
    const t = T * (0.72 + 0.28 * smooth(0, 0.25, d)) * (1 - 0.3 * smooth(0.6, 1, d)) * (1 + 0.14 * Math.sin(z * 0.29 + phase[2] + d * 3) * d);
    // The wooden shoulders must stay inside.
    return Math.max(t, 2.1 * (1 - smooth(0.04, 0.2, d)) + 1);
  };
  const edge = (u) => Math.max(0, 1 - Math.abs(u) ** 2.6) ** (1 / 2.6);
  const surface = (z, y, front = true) => fold(z, y) + ((front ? 1 : -1) * thickAt(z, y) * edge(z / Math.max(1, width(y)))) / 2;

  // The front opening of a jacket: half its width at each height.
  const openHem = clamp(spec.open ?? 0, 0, 44) * 0.24 + 0.5;
  const breakY = ynp - L * 0.43;
  const opening = (y) => {
    if (closed) {
      const from = spec.neck === 'Lapel' ? breakY : ynp - drop - (spec.undone ?? 4);
      return y <= from ? 0 : Math.min(nh * 0.92, ((y - from) / (ynp - from)) * nh * 0.92);
    }
    const limit = Math.max(1.2, width(y) * 0.6);
    const points =
      spec.neck === 'Lapel'
        ? [[-ynp, nh * 0.9], [-breakY, 0.7], [-hem, openHem]]
        : spec.neck === 'Stand'
          ? [[-ynp, nh * 0.5], [-(ynp - drop - 2), 0.8], [-hem, openHem]]
          : [[-ynp, nh * 0.92], [-(ynp - drop - 5), Math.min(3, nh * 0.4)], [-breakY, openHem * 0.55 + 0.5], [-hem, openHem]];
    return Math.min(limit, through(points, -y));
  };

  // Columns across the garment. Each knows where it is at any height.
  const cols = [];
  if (jacket) {
    const side = [1, 0.965, 0.87, 0.72, 0.55, 0.38, 0.22, 0.09, 0];
    const at = (s, t) => (y) => s * lerp(opening(y), Math.max(opening(y) + 1, width(y)), t);
    for (const t of side) cols.push({ z: at(-1, t) });
    for (const t of [-1, -0.5, 0, 0.5, 1]) cols.push({ z: (y) => t * opening(y), inside: true });
    for (const t of [...side].reverse()) cols.push({ z: at(1, t) });
  } else {
    const u = [];
    const out_ = [1, 0.955, 0.8, 0.55, 0.3];
    for (const t of out_) u.push(-lerp(nh / S, 1, t));
    for (let i = 0; i <= 10; i++) u.push(((i - 5) / 5) * (nh / S));
    for (const t of [...out_].reverse()) u.push(lerp(nh / S, 1, t));
    for (const k of u) cols.push({ z: (y) => k * width(y), edgeAt: Math.abs(k) === 1 });
  }
  const n = cols.length;

  // Points down each column, then round the front and back.
  const ROWS = [0, 0.018, 0.04, 0.07, 0.11, 0.16, 0.22, 0.29, 0.37, 0.45, 0.53, 0.61, 0.69, 0.77, 0.85, 0.93, 1];
  const band = rib || (jumper ? 3 : 2.4);
  const grid = (front) =>
    cols.map((c, i) => {
      const z0 = c.z(SHOULDER_TOP - 2);
      const y0 = topY(z0, front);
      const wave = 0.5 * Math.sin(z0 * 0.27 + phase[3]);
      const y1 = hem + wave;
      const ys = [...ROWS.map((t) => lerp(y0, y1 + band, t)), y1 + band - 0.45, y1 + band * 0.5, y1];
      return ys.map((y, j) => {
        const z = c.z(y);
        const outer = i === 0 || i === n - 1;
        let x = outer ? fold(z, y) : surface(z, y, front);
        let s = 1;
        const d = depth(y);
        if (c.inside && front && opening(y) > 0.02) {
          x = surface(z, y, false) + Math.min(1, thickAt(z, y) * 0.3);
          s = 0.42;
        }
        // Folds catch the light on their ridges and hold shadow in their valleys.
        s *= 1 + 0.15 * clamp(fold(z, y), -1, 1) * (front ? 1 : -1) * smooth(0, 0.4, d);
        // The sleeves hang against the sides and shade them.
        if (y < armY + 4) s *= 1 - 0.22 * smooth(0.5, 0.85, Math.abs(z) / Math.max(1, width(y)));
        if (j >= ROWS.length) s *= rib ? 0.86 : 0.97;
        if (j === ROWS.length || (j === ROWS.length - 1 && rib)) s *= 0.82;
        if (rib && j > ROWS.length - 1) x = lerp(x, fold(z, y), 0.2);
        return { p: [x, y, z], u: front ? z : z + 200, v: y, s };
      });
    });
  const front = grid(true);
  const back = grid(false);
  m.begin();
  const put = (g) => g.map((col) => col.map((q) => m.vert(q.p, q.u, q.v, q.s)));
  const F = put(front);
  const B = put(back);
  const rows = F[0].length;
  // The two layers share their side edges.
  for (const i of [0, n - 1]) B[i] = F[i];
  for (let i = 0; i + 1 < n; i++) {
    for (let j = 0; j + 1 < rows; j++) {
      m.quad(F[i][j], F[i][j + 1], F[i + 1][j + 1], F[i + 1][j]);
      m.quad(B[i][j], B[i + 1][j], B[i + 1][j + 1], B[i][j + 1]);
    }
  }
  // Shoulders, neck opening and hem are closed by strips from front to back.
  const strip = (j, s, lift) => {
    const row = (G, g) => G.map((col, i) => (i === 0 || i === n - 1 ? col[j] : m.vert(g[i][j].p, g[i][j].u, g[i][j].v, s(g[i][j]))));
    const a = row(F, front);
    const b = row(B, back);
    const mid = front.map((col, i) => {
      if (i === 0 || i === n - 1) return a[i];
      const [p, q] = [col[j].p, back[i][j].p];
      return m.vert([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + lift(col[j].p, q), p[2]], p[2], p[1], s(col[j]) * (j ? 0.8 : 1));
    });
    for (let i = 0; i + 1 < n; i++) {
      j ? m.quad(a[i], mid[i], mid[i + 1], a[i + 1]) : m.quad(a[i], a[i + 1], mid[i + 1], mid[i]);
      j ? m.quad(mid[i], b[i], b[i + 1], mid[i + 1]) : m.quad(mid[i], mid[i + 1], b[i + 1], b[i]);
    }
  };
  strip(0, (q) => (Math.abs(q.p[2]) < nh * 0.99 ? 0.5 : 1), (p, q) => (Math.abs(p[2]) < nh * 0.99 ? -0.5 : 0.35));
  strip(rows - 1, () => 0.55, () => 1.1);

  // ---- Sleeves ----
  const sl = clamp(spec.sleeve, 8, 80);
  const long = jumper || jacket;
  const cuffRib = long && spec.cuffRib > 0 ? Math.min(spec.cuffRib, sl * 0.25) : 0;
  const w0 = (long ? spec.bicep : spec.cuff * 1.12 + 1) / 2;
  const w1 = spec.cuff / 2;
  const ht = clamp(T * (jacket ? 0.42 : 0.36), 0.75, 2.4);
  for (const side of sleeveless ? [] : [-1, 1]) {
    const ph = rand() * 6.28;
    const fwd = 0.35 + rand() * 0.5;
    // The outer edge leaves the shoulder, rounds over it and falls, short
    // sleeves standing further out than long ones. The inner edge follows the
    // armhole seam until the sleeve is at its full width.
    const out = long ? 0.13 + 0.05 * (S < C ? 1 : 0) : 0.42;
    const [dz, dy] = [Math.sin(out), -Math.cos(out)];
    const tip = S - 1.6;
    const y0 = shoulderY(tip) - 0.1;
    const marks = Array.from({ length: long ? 16 : 13 }, (_, i) => (i / (long ? 15 : 12)) ** 1.5 * sl);
    const stops = cuffRib ? [...marks.filter((s) => s < sl - cuffRib - 1.9), sl - cuffRib - 1.4, sl - cuffRib, sl - cuffRib * 0.5, sl] : [...marks.filter((s) => s < sl - 2.9), sl - 2.4, sl - 2, sl];
    const section = (s) => {
      const t = s / sl;
      const bend = long ? Math.exp(-(((t - 0.5) / 0.2) ** 2)) : 0;
      const over = 1.9 * (1 - Math.exp(-s / 2.6)) + bend * 0.35 * Math.sin(s * 0.3 + ph);
      const oz = tip + dz * s - dy * over;
      const oy = y0 + dy * s + dz * over;
      // Hanging loose, a long sleeve closes up and looks narrower than laid flat.
      const flat = long ? 2 * 0.66 * (cuffRib && s >= sl - cuffRib ? w1 * 1.1 : lerp(w0, w1 * (cuffRib ? 1.45 : 1.2), smooth(0.15, 1, t))) : 2 * lerp(w0, w1, t);
      const seam = S - 2.4 - (long ? 7 * smooth(0, 11, s) : 1.2 * Math.sin(Math.min(1, t * 1.3) * Math.PI));
      const wide = Math.max(1.2, -softMax(-flat, -(oz - seam) / -dy));
      const z = oz + (dy * wide) / 2;
      const y = oy - (dz * wide) / 2;
      const x = fold(z, y) + fwd * smooth(0, 0.3, t) + (long ? 0.9 * smooth(0.45, 1, t) : 0) + bend * 0.45 * Math.sin(s * 0.5 + ph);
      // Flush with the shoulder at the top, then a little proud of the body.
      const proud = y > hem ? thickAt(z, y) * 0.5 + (jacket ? 0.55 : 0.4) : ht;
      const th = lerp(thickAt(tip - 1, y) * 0.34, Math.max(ht, proud), smooth(0, long ? 16 : 9, s)) * (1 + bend * 0.16 * Math.sin(s * 0.6 + ph + 2));
      return { x, y, z: side * z, hw: wide / 2, th, bend };
    };
    const around = (c, k, lift, s, v) =>
      ring(
        12,
        (a) => {
          const across = power(Math.cos(a), 0.85) * c.hw * k;
          return { p: [c.x + power(Math.sin(a), 0.75) * c.th * k, c.y + lift + across * side * dz, c.z - across * dy], s: s * (1 + 0.09 * c.bend * Math.sin(v * 0.6 + ph) * Math.sin(a)) };
        },
        v
      );
    const rings = stops.map((s, i) => {
      const inBand = cuffRib ? s >= sl - cuffRib : s >= sl - 2.2;
      return around(section(s), 1, 0, (1 + 0.06 * smooth(0, sl * 0.3, s)) * (inBand ? (cuffRib ? 0.86 : 0.96) : 1) * (i === stops.length - (cuffRib ? 3 : 2) ? 0.82 : 1), s);
    });
    const end = section(sl);
    // The mouth of the sleeve, turned inward and dark.
    rings.push(around(end, 0.72, 0.1, 0.6, sl + 1), around(end, 0.5, 1.6, 0.35, sl + 2.5));
    m.begin();
    const ids = m.loft(rings);
    const first = section(0);
    m.cap(ids[0], [first.x, first.y + 0.1, first.z], 1, false);
    m.cap(ids[ids.length - 1], [end.x, end.y + 1.8, end.z], 0.3, true);
  }

  // ---- Collars ----
  const neckRadiusX = (z) => {
    const y = neckline(Math.min(Math.abs(z), nh), true);
    return Math.max(0.8, thickAt(z, y) / 2);
  };
  // A loop round the neck: 0..PI across the front, PI..2PI across the back.
  const neck = (a) => {
    const z = -Math.cos(a) * nh;
    const frontSide = Math.sin(a) >= 0;
    const y = neckline(Math.abs(z), frontSide);
    const x = fold(z, y) + power(Math.sin(a), 0.4) * neckRadiusX(z) * 0.92;
    return [x, y, z];
  };
  // A soft band round a closed path.
  const bandRound = (path, count, rx, ry, s, inset) => {
    const rings = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const p = path(a);
      const [q, r] = [path(a + 0.05), path(a - 0.05)];
      const t = [q[0] - r[0], q[1] - r[1], q[2] - r[2]];
      const l = Math.hypot(...t) || 1;
      // "out" points away from the opening, down the cloth.
      const e1 = [1, 0, 0];
      let e2 = [0, -t[2] / l, t[1] / l];
      const el = Math.hypot(...e2) || 1;
      e2 = e2.map((v) => v / el);
      if (e2[1] > 0) e2 = e2.map((v) => -v);
      const c = [p[0] + e2[0] * inset, p[1] + e2[1] * inset, p[2] + e2[2] * inset];
      rings.push(ring(6, (b) => ({ p: [c[0] + e1[0] * Math.cos(b) * rx + e2[0] * Math.sin(b) * ry, c[1] + e1[1] * Math.cos(b) * rx + e2[1] * Math.sin(b) * ry, c[2] + e1[2] * Math.cos(b) * rx + e2[2] * Math.sin(b) * ry], s }), i * 2));
      rings[i].round = rings[i].round || 1;
    }
    rings.push(rings[0]);
    m.begin();
    m.loft(rings);
  };
  // A wall standing up from the neckline, rounded over at the top.
  const standing = (height, thickness, flare, from, s) => {
    const N = 28;
    const edgeY = ynp + height;
    const level = (k, wall, lift = 0) => {
      return ring(
        N,
        (a, i) => {
          const p = neck(a);
          const grow = 1 + flare * Math.sin(Math.PI * Math.min(1, k)) - wall;
          const y = lerp(p[1] - from, Math.max(edgeY, p[1] + height * 0.6), k) + lift;
          const x = fold(0, ynp) + (p[0] - fold(0, ynp)) * grow * lerp(1, 1.15, k);
          return { p: [x, y, p[2] * grow], s: s * (wall ? 0.55 : i % 2 ? 0.93 : 1) };
        },
        k * height
      );
    };
    const t = thickness / nh;
    m.begin();
    m.loft([level(0, 0), level(0.35, -t * 0.5), level(0.72, -t * 0.4), level(0.95, 0), level(1, t, 0.35), level(0.9, t * 2.2), level(0.3, t * 2.2), level(0, t * 1.5)]);
  };
  const collar = clamp(spec.collar ?? 2, 0.8, 9);
  if (hooded) {
    // A hood hangs behind in a rounded bag, its edge rolled round the neck.
    standing(3.4, 1.9, 0.16, 0.7, 0.97);
    const half = nh + 3.2;
    m.slab((a, b) => {
      const k = a * 2 - 1;
      const foot = ynp - 19 * Math.sqrt(Math.max(0, 1 - Math.abs(k) ** 2.4)) - 1;
      const z = k * half * (1 - 0.12 * b);
      const y = lerp(ynp + 1.6 - 1.4 * k * k, foot, b);
      const dome = Math.sqrt(Math.max(0, 1 - k * k)) * Math.sin(Math.PI * Math.min(1, 0.22 + b * 0.78));
      return [surface(z, Math.min(y, ynp - 1), false) - 0.5 - 2.6 * dome, y, z];
    }, 12, 9, 0.45, 0.97);
  } else if (!jacket) {
    if (spec.neck === 'Roll') standing(clamp(collar * 1.15, 2.5, 6.5), 1.1 + Math.max(0, collar - 5) * 0.12, 0.13, 0.6, 0.96);
    else {
      const w = jumper ? clamp(collar, 1, 6) : collar;
      bandRound(neck, 30, jumper ? 0.55 : 0.35, w / 2, jumper ? 0.9 : 0.88, w * 0.3);
    }
  }

  const buttons = [];
  const zip = [];
  if (jacket) {
    const onFront = (z, y, lift) => [surface(z, y) + lift, y, z];
    // Bands down both front edges.
    const wide = spec.closure === 'Zip' ? 1.6 : 2.8;
    const topEdge = neckline(Math.min(nh, opening(ynp - drop)), true);
    const placketTop = closed ? (spec.neck === 'Lapel' ? breakY : ynp - drop - (spec.undone ?? 4)) - 0.3 : spec.neck === 'Lapel' ? breakY : topEdge - 0.5;
    const placketEnd = polo ? Math.min(ynp - drop - 15, placketTop - 3) : hem + 0.2;
    const edgeZ = (y) => Math.min(width(y) - 1, opening(y));
    if (closed) m.slab((a, b) => onFront((a - 0.5) * wide * 1.15, lerp(placketEnd, placketTop, b), -0.02), 2, 14, 0.3, 0.95);
    else for (const s of [-1, 1]) {
      m.slab((a, b) => {
        const y = lerp(hem + 0.2, placketTop, b);
        const z = s * (edgeZ(y) + a * wide);
        return onFront(z, y, -0.08);
      }, 1, 14, 0.38, 0.94);
    }
    if (spec.closure === 'Zip') {
      for (const s of [-1, 1]) {
        const line = [];
        for (let j = 0; j <= 16; j++) {
          const y = lerp(hem + 1, placketTop - 0.5, j / 16);
          line.push(onFront(s * (edgeZ(y) + 0.25), y, 0.4));
        }
        zip.push(line);
      }
    } else {
      const from = polo ? placketEnd + 2.5 : hem + Math.max(rib * 0.5, shirt ? 9 : 4);
      const to = placketTop - (shirt ? 1.2 : 2.5);
      const count = polo ? 2 : shirt ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const y = lerp(from, to, i / (count - 1));
        buttons.push({ at: onFront(closed ? 0 : edgeZ(y) + wide * 0.5, y, 0.35), facing: [1, 0, 0], size: shirt ? 1.1 : 1.9, pearl: shirt, metal: /Denim|Canvas/.test(spec.fabric) });
      }
    }
    // A collar or lapel, folded back over the front.
    const flap = (corners, lift, depth, s) => {
      m.slab((a, b) => {
        const [p, q, r, t] = corners;
        const z = lerp(lerp(p[0], q[0], a), lerp(t[0], r[0], a), b);
        const y = lerp(lerp(p[1], q[1], a), lerp(t[1], r[1], a), b);
        return onFront(z, y, lift + (1 - b) * 0.15);
      }, 4, 3, depth, s);
    };
    const W = clamp(spec.collar ?? 5, 3, 9);
    if (spec.neck === 'Shirt') {
      standing(2.4, 0.5, 0.02, 0.3, 0.9);
      for (const s of [-1, 1]) {
        const inner = Math.max(1, nh * 0.42);
        const yIn = neckline(inner, true);
        flap(
          [
            [s * inner, yIn + 0.6],
            [s * nh, ynp + 0.3],
            [s * Math.min(S - 2, nh + W * 0.9), ynp - W * 0.65 - 1],
            [s * (inner + W * 0.55), yIn - W * 0.95],
          ],
          0.35,
          0.5,
          1.03
        );
      }
    } else if (spec.neck === 'Lapel') {
      standing(1.8, 0.5, 0.02, 0.3, 0.9);
      const lp = clamp(spec.lapel ?? 8, 4, 13);
      for (const s of [-1, 1]) {
        const notchY = Math.max(breakY + 5, ynp - Math.min(drop, 11) - 1);
        const o = opening(notchY);
        flap(
          [
            [s * (opening(breakY) + 0.1), breakY],
            [s * (opening(breakY) + 0.6), breakY + 0.2],
            [s * Math.min(S - 2, o + lp), notchY - 1],
            [s * o, notchY + 2],
          ],
          0.4,
          0.45,
          1.04
        );
        flap(
          [
            [s * opening(notchY + 2.4), notchY + 2.4],
            [s * Math.min(S - 2, o + lp * 0.85), notchY + 0.6],
            [s * Math.min(S - 2, nh + W * 0.7), ynp - 1.5],
            [s * nh * 0.9, ynp + 0.4],
          ],
          0.45,
          0.45,
          0.98
        );
      }
    } else if (!hooded) standing(shirt ? 3.2 : clamp(W * 0.75, 2.5, 6), shirt ? 0.5 : 0.8, 0.04, 0.5, shirt ? 0.94 : 0.84);
    // Pockets.
    if (spec.pockets === 'Patch' || spec.pockets === 'Welt') {
      const base = hem + Math.max(rib, 2.5) + 2;
      const welt = spec.pockets === 'Welt';
      const pw = clamp(H * 0.52, 7, 15);
      const ph = clamp(L * 0.23, 9, 18);
      for (const s of [-1, 1]) {
        const z0 = opening(base + 6) + wide + 1.5;
        const z1 = Math.max(z0 + 4, Math.min(z0 + pw, width(base + 6) - 2));
        if (welt) m.slab((a, b) => onFront(s * lerp(z0 + 1, z1 - 2, a), base + 4 + (1 - a) * ph * 0.55 + b * 1.6 - a * 1, 0), 3, 1, 0.4, 0.8);
        else {
          m.slab((a, b) => onFront(s * lerp(z0, z1, a), base + b * ph, 0.02), 4, 4, 0.34, 0.97);
          m.slab((a, b) => onFront(s * lerp(z0 - 0.2, z1 + 0.2, a), base + ph - 2.8 + b * 3.4, 0.36), 4, 1, 0.28, 0.91);
          buttons.push({ at: onFront(s * (z0 + z1) * 0.5, base + ph - 1.4, 0.8), facing: [1, 0, 0], size: 1.5, metal: /Denim|Canvas/.test(spec.fabric) });
        }
      }
    }
  }
  const flat = (at, na, nb, d, s) => m.slab((a, b) => { const [z, y] = at(a, b); return [surface(z, y) + 0.03, y, z]; }, na, nb, d, s);
  for (const s of spec.pockets === 'Two' ? [-1, 1] : spec.pockets === 'Chest' ? [1] : []) {
    const top_ = armY + 4;
    const mid = s * C * 0.52;
    flat((a, b) => [mid + (a - 0.5) * 11, lerp(top_ - 12 - 1.2 * (1 - Math.abs(a - 0.5) * 2), top_, b)], 4, 3, 0.26, 0.97);
    if (spec.pockets === 'Two') flat((a, b) => [mid + (a - 0.5) * 11.6, lerp(top_ - 3.6 - 1.2 * (1 - Math.abs(a - 0.5) * 2), top_ + 0.6, b)], 4, 2, 0.5, 0.93);
  }
  if (spec.pockets === 'Pouch') {
    const w = Math.min(15, C * 0.56);
    const at = (from, to) => (a, b) => [lerp(from, to, a) * (1 - 0.34 * smooth(0.25, 1, b)) * w, lerp(hem + rib + 0.5, hem + rib + 19, b)];
    if (!jacket) flat(at(-1, 1), 8, 6, 0.4, 0.96);
    else for (const s of [-1, 1]) flat((a, b) => { const y = lerp(hem + rib + 0.5, hem + rib + 19, b); const z0 = (closed ? 0 : opening(y)) + 1.4; return [s * lerp(z0, z0 + w * 0.9 * (1 - 0.34 * smooth(0.25, 1, b)), a), y]; }, 5, 6, 0.4, 0.96);
  }
  Object.assign(out, m.finish(), { buttons, zip, hanger: { half: clamp(S - 4.6, 12, HANGER.half), trouser: false } });
}

// ---- Trousers, folded over the lower bar of their hanger ----
function trousers(spec, rand, out) {
  const m = mesh();
  const rise = spec.rise;
  const L = rise + spec.inseam;
  const T = bulk('trousers', spec);
  const jeans = spec.style !== 'Tailored';
  const elastic = spec.band && spec.band !== 'Loops';
  const ankle = Math.min(spec.cuffRib ?? 0, spec.inseam * 0.2);
  const turnup = Math.min(spec.turnup ?? 0, spec.inseam * 0.2);
  const barY = HANGER.trouserBar;
  const fold = L * (0.5 + (rand() - 0.5) * 0.05); // distance from the waist to the bar
  const R = HANGER.trouserRadius;
  const phase = Array.from({ length: 6 }, () => rand() * 6.28);
  const waist = spec.waist * 0.27 + 2.5;
  const seat = spec.hip * 0.28 + 3;
  // Half-widths with one leg laid on the other.
  const half = (s) =>
    through(
      [
        [0, waist],
        [rise * 0.65, Math.max(seat, spec.thigh / 2 + 1)],
        [rise, spec.thigh / 2 + 1.4],
        [rise + spec.inseam * 0.12, spec.thigh / 2],
        [rise + spec.inseam * 0.48, spec.knee / 2],
        ...(ankle ? [[L - ankle - 3, spec.hem * 0.74], [L - ankle, spec.hem / 2]] : []),
        [L, spec.hem / 2],
      ],
      s
    );
  const reach = half(0);
  // The seam side hangs fairly straight; the crotch side takes up the shape.
  const centre = (s) => (reach - half(s)) * 0.4;
  const thickAt = (s) => {
    let t = lerp(T, T * 0.72, smooth(rise, L, s));
    if (s <= 4) t += 0.45;
    if (turnup > 0.4 && s >= L - turnup) t += 0.9;
    return t;
  };
  const rr = R + thickAt(fold) * 0.5;
  const arc = Math.PI * rr;
  // Where the cloth is at distance s along it: front side, over the bar, back.
  const path = (s) => {
    const a = fold - arc / 2;
    let x;
    let y;
    let nx;
    let ny;
    if (s < a) [x, y, nx, ny] = [rr, barY - (a - s), 1, 0];
    else if (s > a + arc) [x, y, nx, ny] = [-rr, barY - (s - a - arc), -1, 0];
    else {
      const t = (s - a) / rr;
      [x, y, nx, ny] = [rr * Math.cos(t), barY + rr * Math.sin(t), Math.cos(t), Math.sin(t)];
    }
    // Below the bar the two sides swing out a touch and ripple.
    const hang = clamp((barY - y) / 40, 0, 1);
    const flare = (nx >= 0 ? 1 : -1) * hang * (0.5 + 0.35 * Math.sin(phase[0] + (nx >= 0 ? 0 : 2)));
    return { x: x + flare + 0.35 * hang * Math.sin(y * 0.12 + phase[1]), y, nx, ny, hang };
  };
  const stops = new Set([0, 0.5, 3.8, 4.15, 4.5, L]);
  const a = fold - arc / 2;
  for (let i = 0; i <= 8; i++) stops.add(a + (arc * i) / 8);
  for (let s = 8; s < L - 2; s += clamp(L / 26, 2.6, 5)) if (s < a - 1.2 || s > a + arc + 1.2) stops.add(s);
  if (turnup > 0.4) [L - turnup - 0.35, L - turnup, L - turnup * 0.5].forEach((s) => stops.add(s));
  else stops.add(L - 2.4).add(L - 2);
  const list = [...stops].sort((p, q) => p - q);
  const N = 24;
  const around = (s, k, shift, dark) => {
    const q = path(clamp(s, 0, L));
    const h = half(s) * k;
    const th = (thickAt(s) / 2) * k;
    const line = (s >= 3.8 && s <= 4.2) || (turnup > 0.4 ? Math.abs(s - (L - turnup - 0.2)) < 0.25 : Math.abs(s - (L - 2.2)) < 0.25);
    return ring(
      N,
      (b) => {
        const c = Math.cos(b);
        const sn = Math.sin(b);
        const across = power(c, 0.82) * h;
        const z = centre(s) + across;
        // Soft upright ripples, and the pressed crease of tailored legs.
        let f = q.hang * 0.55 * (Math.sin(z * 0.42 + phase[2] + s * 0.03) + 0.5 * Math.sin(z * 0.9 + phase[3]));
        const crease = Math.exp(-((c / 0.24) ** 2));
        if (!jeans) f += crease * sn * 0.55 * smooth(rise * 0.7, rise + 6, s);
        const out_ = power(sn, 0.55) * th;
        let tone = 1 + 0.08 * f * q.hang * Math.sign(sn);
        if (line) tone *= 0.72;
        if (s < 4) tone *= 0.93;
        if (!jeans && s > rise) tone *= 1 + 0.12 * crease - 0.08 * Math.exp(-(((Math.abs(c) - 0.3) / 0.15) ** 2));
        // The join between the two legs shows along one edge.
        if (s > rise + 4 && Math.abs(c) > 0.98) tone *= 0.78;
        return { p: [q.x + q.nx * (out_ + shift) + f * (q.nx || 0), q.y + q.ny * (out_ + shift), z], s: tone * dark };
      },
      s
    );
  };
  const rings = list.map((s) => around(s, 1, 0, 1));
  // Both ends are open, dark inside.
  const mouth = (s, dir) => {
    const inner = around(s, 0.86, 0, 0.6);
    const deeper = around(clamp(s + dir * 1.4, 0, L), 0.6, 0, 0.35);
    return [inner, deeper];
  };
  const [i0, d0] = mouth(0, 1);
  const [i1, d1] = mouth(L, -1);
  m.begin();
  const ids = m.loft([d0, i0, ...rings, i1, d1]);
  const closeAt = (row, r, flip) => {
    const c = [0, 1, 2].map((q) => r.reduce((sum, v) => sum + v.p[q], 0) / r.length);
    m.cap(row, c, 0.3, flip);
  };
  closeAt(ids[0], d0, false);
  closeAt(ids[ids.length - 1], d1, true);

  // Details on the side facing along the rail.
  const onFront = (s, z, lift) => {
    const q = path(s);
    const c = clamp((z - centre(s)) / half(s), -0.98, 0.98);
    const round = Math.sqrt(1 - Math.abs(c) ** (2 / 0.82)) ** 0.55;
    const f = q.hang * 0.55 * (Math.sin(z * 0.42 + phase[2] + s * 0.03) + 0.5 * Math.sin(z * 0.9 + phase[3]));
    return [q.x + (thickAt(s) / 2) * round + f + lift, q.y, z];
  };
  const front = Math.max(0, a - 1);
  // Belt loops.
  for (const k of elastic ? [] : [-0.68, 0, 0.68]) m.slab((u, v) => onFront(v * 4.8, centre(0) + k * waist + (u - 0.5) * 1.3, 0.1), 1, 3, 0.35, 0.88);
  const buttons = [];
  const pocketTop = rise * 0.34;
  const pocketBottom = Math.min(front - 1, pocketTop + clamp(rise * 0.52, 9, 16));
  if (pocketBottom > pocketTop + 4 && spec.style !== 'Plain') {
    const pw = clamp(half(rise * 0.6) * 0.55, 5, 9);
    const mid = centre(rise * 0.6) + half(rise * 0.6) * 0.12;
    if (jeans) {
      // A patch pocket with a pointed foot.
      m.slab((u, v) => {
        const s = lerp(pocketTop, pocketBottom - Math.abs(u - 0.5) * 3, v);
        return onFront(s, mid + (u - 0.5) * 2 * pw * (1 - 0.12 * v), 0.04);
      }, 4, 5, 0.3, 0.93);
    } else m.slab((u, v) => onFront(pocketTop + v * 1.4, mid + (u - 0.5) * 2 * pw, 0.02), 6, 1, 0.22, 0.74);
  }
  if (spec.style === 'Cargo') {
    const s0 = Math.min(rise + Math.min(13, spec.inseam * 0.25), front - 6);
    const s1 = Math.min(front - 1, s0 + 19);
    const mid = centre(s0) - half(s0) * 0.35;
    if (s1 > s0 + 5) {
      m.slab((u, v) => onFront(lerp(s0, s1, v), mid + (u - 0.5) * 13, 0.04), 4, 4, 0.6, 0.95);
      m.slab((u, v) => onFront(lerp(s0 - 1, s0 + 4.5, v), mid + (u - 0.5) * 13.8, 0.6), 4, 2, 0.35, 0.9);
    }
  }
  if (jeans && !elastic) buttons.push({ at: onFront(2, centre(2) + half(2) * 0.72, 0.5), facing: [1, 0, 0], size: 1.7, metal: true });
  Object.assign(out, m.finish(), { buttons, zip: [], hanger: { half: clamp(reach + 4, 16, HANGER.half), trouser: true } });
}

export function hang(kind, spec, seed = '') {
  const full = { ...GARMENTS[kind].start, ...spec };
  const rand = seeded(`${kind}:${seed}`);
  const out = {};
  if (kind === 'trousers') trousers(full, rand, out);
  else top(kind, full, rand, out);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < out.positions.length; i++) {
    const q = i % 3;
    lo[q] = Math.min(lo[q], out.positions[i]);
    hi[q] = Math.max(hi[q], out.positions[i]);
  }
  return Object.assign(out, { min: lo, max: hi, width: hi[2] - lo[2], thick: hi[0] - lo[0], drop: -lo[1] });
}
