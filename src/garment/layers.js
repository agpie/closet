// How garments share space: pressing inner layers flat, hiding what is covered.
import { clamp, lerp } from '../body/field.js';
import { makeCollar, makeHood } from './hood.js';
import { clip, edges, finish, normals } from './meshops.js';

// Give a finished surface its thickness and pack it for drawing.
// `around` says how far everything worn stands off the skin, for a hood.
export function pack(g, around = null) {
  const W = g.attrs[2].data;
  // You can only see the inside of cloth near an opening.
  const done = finish(g.p, g.t, g.attrs.slice(0, 4), g.thickness, (v) => (g.jacket && g.shut === null && W[v * 4 + 3] < 0) || (g.sleeveless && g.attrs[3].data[v * 4 + 3] < 12) || Math.min(W[v * 4], W[v * 4 + 1], W[v * 4 + 2]) < 12);
  let out = shape(done);
  if (g.attrs[4]) out = joined(out, flap(g));
  for (const q of g.patches ?? []) {
    const sewn = patch(g, q);
    if (sewn) out = joined(out, sewn);
  }
  if (g.collared && around) {
    const c = makeCollar(g, { covered: around.covered, columns: around.columns * 2 - 5 });
    if (c) out = joined(out, shape(finish(c.p, c.t, c.attrs, g.thickness)));
  }
  if (g.hood && around) {
    const h = makeHood(g, around);
    if (h) out = joined(out, shape(finish(h.p, h.t, h.attrs, g.thickness)));
    for (const s of [1, -1]) out = joined(out, cord(g, (y) => s * (2.6 + (g.jacket && g.shut === null ? g.gapeAt(y) * 0.9 : 0)), 1.4, 21));
  }
  out = { ...out, kind: g.kind, collar: g.collar, rib: g.rib, cuffRib: g.cuffRib, fit: g.fit, anchor: g.anchor, jacket: g.front, hemY: g.hemY, sleeveEnd: g.kind === 'top' ? g.under.sleeveEnd : 0 };
  if (g.kind === 'bottom') {
    out = { ...out, ring: g.ring, turnup: g.turnup, style: g.style, band: g.band };
    if (g.band === 'Loops') return withFittings(out, g);
    if (g.band === 'Cord') for (const s of [1, -1]) out = { ...out, ...joined(only(out), cord(g, (y, t) => s * (0.7 + 1.1 * t), 2.2, s > 0 ? 13 : 11.5)) };
    return out;
  }
  if (g.sleeveless) out.sleeveless = true;
  if (g.jacket) out.buttons = jacketButtons(g);
  return out;
}

const shape = (d) => ({ positions: d.positions, normals: d.normals, index: d.index, flat: d.attrs[0], tube: d.attrs[1], edge: d.attrs[2], trim: d.attrs[3] });
const SHAPE = ['positions', 'normals', 'index', 'flat', 'tube', 'edge', 'trim'];
const only = (d) => Object.fromEntries(SHAPE.map((k) => [k, d[k]]));
function joined(a, b) {
  if (!b) return a;
  const out = {};
  for (const k of Object.keys(a)) {
    out[k] = new a[k].constructor(a[k].length + b[k].length);
    out[k].set(a[k]);
    out[k].set(k === 'index' ? b[k].map((i) => i + a.positions.length / 3) : b[k], a[k].length);
  }
  return out;
}

// The collar and lapels: a second layer of the jacket's own surface, rolling
// out from the fold and lying just above the cloth beneath.
function flap(g) {
  const F = g.attrs[4].data;
  const cut = clip(g.p, g.t, g.attrs, (v) => F[v * 2]);
  const nor = normals(cut.p, cut.t);
  const [, , edge, trims, own] = cut.attrs;
  const p = cut.p.map((v, q) => {
    const i = (q / 3) | 0;
    const fold = own.data[i * 2 + 1];
    const lift = g.pressed?.[cut.from[i]] ? 0.02 : (0.16 + g.thickness * 2.1) * Math.sqrt(clamp(fold / 0.9, 0, 1)) + 0.12 * clamp(fold / 4, 0, 1);
    return v + nor[q] * lift;
  });
  for (let i = 0; i < p.length / 3; i++) {
    // Relabel the edges so the flap gets its own line of topstitching.
    edge.data[i * 4] = 900;
    edge.data[i * 4 + 1] = 50;
    edge.data[i * 4 + 2] = Math.max(own.data[i * 2], 0) + 0.02;
    trims.data[i * 4 + 1] = trims.data[i * 4 + 2] = trims.data[i * 4 + 3] = 99;
  }
  return shape(finish(p, cut.t, cut.attrs.slice(0, 4), g.thickness));
}

// A piece sewn on top of the garment, such as a pocket.
function patch(g, { at, puff = 0.1, lift = 0 }) {
  const [F, , E, T] = g.attrs.map((a) => a.data);
  const inside = new Float64Array(g.p.length / 3);
  for (let v = 0; v < inside.length; v++) inside[v] = Math.min(at(F[v * 2], F[v * 2 + 1], E[v * 4], T[v * 4 + 3], v, g), g.kind === 'top' ? -E[v * 4 + 3] : 99);
  const cut = clip(g.p, g.t, [...g.attrs.slice(0, 4), { size: 1, data: inside }], (v) => inside[v]);
  if (cut.t.length < 30) return null;
  const nor = normals(cut.p, cut.t);
  const deep = cut.attrs[4].data;
  const p = cut.p.map((v, q) => {
    const i = (q / 3) | 0;
    return v + nor[q] * (g.pressed?.[cut.from[i]] ? 0.03 : g.thickness + 0.05 + lift + puff * (1 - Math.exp(-Math.max(deep[i], 0) / 2)));
  });
  for (let i = 0; i < deep.length; i++) {
    cut.attrs[2].data[i * 4] = 900;
    cut.attrs[2].data[i * 4 + 1] = 999; // marks a patch for the shader
    cut.attrs[2].data[i * 4 + 2] = g.collar + Math.max(deep[i], 0) + 0.02;
    for (const c of [1, 2, 3]) cut.attrs[3].data[i * 4 + c] = 99;
  }
  return shape(finish(p, cut.t, cut.attrs.slice(0, 4), g.thickness, () => false));
}

// A drawstring hanging down the front, resting on the cloth.
function cord(g, across, from, length) {
  const E = g.attrs[2].data;
  const path = [];
  const find = (x, y) => {
    let best = Infinity;
    let at = -1;
    for (let i = 0; i < g.p.length / 3; i++) {
      if (g.p[i * 3 + 2] < (g.kind === 'bottom' ? g.cz : 0) || g.hidden?.[i]) continue;
      const d = (g.p[i * 3] - x) ** 2 + (g.p[i * 3 + 1] - y) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    return best < 3 ? at : -1;
  };
  // Where the front edge of the cloth is, in the middle.
  let top = -Infinity;
  for (let i = 0; i < g.p.length / 3; i++) if (g.p[i * 3 + 2] > 0 && Math.abs(g.p[i * 3]) < 3.5 && E[i * 4 + 2] < 0.5) top = Math.max(top, g.p[i * 3 + 1]);
  for (let k = 0; k <= 14; k++) {
    const t = k / 14;
    const y = top - from - length * t;
    const i = find(across(y, t), y);
    if (i < 0) break;
    path.push([across(y, t), y, g.p[i * 3 + 2] + 0.32]);
  }
  if (path.length < 8) return null;
  // Hang straight rather than following every fold.
  for (let pass = 0; pass < 6; pass++) for (let i = 1; i < path.length - 1; i++) path[i][2] = Math.max(path[i][2], (path[i - 1][2] + path[i + 1][2]) / 2);
  const SIDES = 7;
  const d = { positions: [], normals: [], index: [], flat: [], tube: [], edge: [], trim: [] };
  path.forEach(([x, y, z], i) => {
    const r = i === path.length - 1 ? 0.12 : i === path.length - 2 ? 0.34 : 0.24;
    for (let q = 0; q <= SIDES; q++) {
      const a = (q / SIDES) * 2 * Math.PI;
      d.positions.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      d.normals.push(Math.cos(a), 0, Math.sin(a));
      d.flat.push(700 + (q / SIDES) * 1.5, y);
      d.tube.push(0, 0);
      d.edge.push(900, 50, 50, -50);
      d.trim.push(99, 99, 99, 99);
      if (i && q < SIDES) {
        const k = i * (SIDES + 1) + q;
        d.index.push(k, k - SIDES - 1, k - SIDES, k, k - SIDES, k + 1);
      }
    }
  });
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === 'index' ? new Uint32Array(v) : new Float32Array(v)]));
}

// Buttons sit down one front edge, on the wearer's right.
function jacketButtons(g) {
  if (g.front.closure !== 'Buttons') return [];
  const [E, T] = [g.attrs[2].data, g.attrs[3].data];
  const { breakY, lapel, length, shirt, closed, polo, placketEnd, throat } = g.front;
  // Down the middle when done up, along one edge when open.
  const line = closed ? 0 : 1.7;
  const top = lapel ? breakY - 1.5 : shirt ? (closed ? Math.min(g.shut - 0.6, throat - 1) : throat - 6) : closed ? g.shut - 2 : g.hemY + length - 14;
  const low = polo ? g.hemY + placketEnd + 2.5 : g.hemY + (shirt ? 10 : 7);
  const count = lapel ? 2 : polo ? 2 : Math.max(3, Math.round((top - low) / (shirt ? 8.8 : 11)) + 1);
  const gap = lapel ? 11 : (top - low) / (count - 1);
  const nor = normals(g.p, g.t);
  const out = [];
  for (let k = 0; k < count; k++) {
    const y = top - gap * k;
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < g.p.length / 3; i++) {
      if ((!closed && g.p[i * 3] > 0) || T[i * 4 + 3] > 6 || g.hidden?.[i]) continue;
      const d = (E[i * 4] + g.hemY - y) ** 2 + (T[i * 4 + 3] - line) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    if (best < 4) out.push({ at: g.p.slice(at * 3, at * 3 + 3), facing: Array.from(nor.slice(at * 3, at * 3 + 3)), size: shirt ? 0.55 : lapel ? 1.15 : 0.95, pearl: shirt });
  }
  return out;
}

// Belt loops and a button, placed on the settled waistband.
function withFittings(out, g) {
  const E = g.attrs[2].data;
  const n = g.p.length / 3;
  const angle = (i) => Math.atan2(g.p[i * 3], g.p[i * 3 + 2] - g.cz);
  const find = (a, depth) => {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < n; i++) {
      if (E[i * 4 + 2] > 7) continue;
      const da = Math.abs(Math.atan2(Math.sin(angle(i) - a), Math.cos(angle(i) - a))) * g.ring;
      const d = da * da * 8 + (E[i * 4 + 2] - depth) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    return at;
  };
  if (g.hidden?.[find(0, 2)]) return out;
  const pos = [];
  const nor = [];
  const idx = [];
  for (const a of [0.42, -0.42, 1.35, -1.35, 2.35, -2.35, Math.PI]) {
    const [hi, lo] = [find(a, 0.1), find(a, g.collar + 0.35)].map((i) => g.p.slice(i * 3, i * 3 + 3));
    const N = [Math.sin(a), 0, Math.cos(a)];
    const T = [Math.cos(a), 0, -Math.sin(a)];
    const rows = 7;
    const first = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const f = r / rows;
      // Bowed out in the middle, stitched flat at both ends.
      const out2 = 0.1 + 0.26 * Math.sin(Math.PI * f) ** 0.5;
      for (const [side, lift] of [[-0.55, 0], [-0.5, out2], [0.5, out2], [0.55, 0]]) {
        for (let c = 0; c < 3; c++) {
          pos.push(hi[c] + (lo[c] - hi[c]) * f + T[c] * side + N[c] * (lift + 0.02));
          nor.push(lift ? N[c] : T[c] * Math.sign(side));
        }
      }
      if (r) for (let c = 0; c < 3; c++) {
        const q = first + (r - 1) * 4 + c;
        idx.push(q, q + 4, q + 1, q + 1, q + 4, q + 5);
      }
    }
  }
  const k = pos.length / 3;
  const base = out.positions.length / 3;
  const join = (a, b) => {
    const c = new Float32Array(a.length + b.length);
    c.set(a);
    c.set(b, a.length);
    return c;
  };
  const fill = (size, f) => Float32Array.from({ length: k * size }, (_, i) => f(Math.floor(i / size), i % size));
  const index = new Uint32Array(out.index.length + idx.length);
  index.set(out.index);
  index.set(idx.map((i) => i + base), out.index.length);
  const button = find(0, 1.9);
  return {
    ...out,
    index,
    positions: join(out.positions, pos),
    normals: join(out.normals, nor),
    flat: join(out.flat, fill(2, (i, c) => (c ? pos[i * 3 + 1] : (i % 4) * 0.33))),
    tube: join(out.tube, fill(2, () => 0)),
    // Far from every edge, so no seams are drawn on them.
    edge: join(out.edge, fill(4, (i, c) => (c === 3 ? -50 : 50))),
    trim: join(out.trim, fill(4, () => 99)),
    buttons: [{ at: g.p.slice(button * 3, button * 3 + 3), facing: [0, 0, 1], size: 0.86, metal: g.style !== 'Tailored' }],
  };
}

// Press an inner layer flat beneath an outer one, and drop the parts that can't
// be seen, so nothing pokes through.
export function tuckUnder(inner, outer) {
  const cell = 2;
  const grid = new Map();
  const P = outer.p;
  const E = outer.attrs[2].data;
  const T = outer.attrs[3].data;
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
  // Anything already out of sight under a closer layer can be skipped.
  const hidden = inner.hidden ? inner.hidden.slice() : new Uint8Array(n);
  const fixed = new Uint8Array(n);
  const shift = new Float64Array(n * 3);
  const dir = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    if (hidden[i]) continue;
    const up = y - outer.hemY;
    // Through an open front you see the layer beneath, so leave it alone there.
    const gape = outer.jacket && z > cz ? outer.gapeAt(y) : -99;
    if (Math.abs(x) < gape - 0.3) continue;
    if ((inner.kind === 'bottom' || IE[i * 4 + 3] < 0) && y < outer.chestY - 1) {
      const rho = Math.hypot(x, z - cz);
      const at = ((Math.atan2(x, z - cz) + Math.PI) / (2 * Math.PI)) * SPOKES - 0.5;
      const c0 = Math.floor(at);
      const row = smooth[clamp(Math.floor(up + 0.5), 0, rowsUp - 1)];
      const edge = lerp(row[(c0 + SPOKES) % SPOKES], row[(c0 + 1) % SPOKES], at - c0);
      // Nothing covers this spot: it shows through an open front.
      if (!(edge < 1e6)) continue;
      const covered = Math.abs(x) > gape + 4;
      // Below the outer hem the inner layer opens out again, but gradually.
      // Stay pressed just past the hem, so nothing shows through its edge.
      const limit = edge - outer.thickness - 0.16 + Math.max(0, -up - 1) * (inner.kind === 'bottom' ? 0.4 : 0.22);
      if (rho > limit) {
        shift[i * 3] = (x / rho) * (limit - rho);
        shift[i * 3 + 2] = ((z - cz) / rho) * (limit - rho);
      }
      if (up > -1.3) fixed[i] = 1;
      if (up > 4 && covered) hidden[i] = 1;
      continue;
    }
    let near = -1;
    let best = 36;
    for (let q = 0; q <= 3 && (near < 0 || (q - 1) * cell < Math.sqrt(best)); q++)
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
    // A front that is done up only has an edge above where it parts.
    const slit = sleeve ? 99 : outer.shut != null ? Math.hypot(T[e + 3], Math.max(0, outer.shut - P[near * 3 + 1])) : T[e + 3];
    const depth = Math.min(sleeve ? E[e + 1] : E[e], E[e + 2], slit);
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
    for (let i = 0; i < n; i++) if (!fixed[i]) for (let c = 0; c < 3; c++) shift[i * 3 + c] = (sum[i * 3 + c] / (count[i] || 1)) * 0.995;
  }
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) p[i * 3 + c] += shift[i * 3 + c];
    const d = outer.touch(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], dir);
    const least = inner.thickness + 0.06;
    if (d < least) for (let c = 0; c < 3; c++) p[i * 3 + c] += dir[c] * (least - d);
  }
  const t = [];
  for (let i = 0; i < inner.t.length; i += 3) if (!(hidden[inner.t[i]] && hidden[inner.t[i + 1]] && hidden[inner.t[i + 2]])) t.push(inner.t[i], inner.t[i + 1], inner.t[i + 2]);
  const pressed = inner.pressed ? inner.pressed.map((v, i) => v || fixed[i]) : fixed;
  return { ...inner, p, t, hidden, pressed };
}

// Press a tucked-in top against the inside of a waistband.
export function tuckInto(top, bottom) {
  const SPOKES = 72;
  const cz = bottom.cz;
  const at = (x, z) => ((Math.atan2(x, z - cz) + Math.PI) / (2 * Math.PI)) * SPOKES;
  const ring = new Float64Array(SPOKES).fill(Infinity);
  const E = bottom.attrs[2].data;
  for (let i = 0; i < bottom.p.length / 3; i++) {
    if (E[i * 4 + 2] > 1.2) continue;
    const [x, z] = [bottom.p[i * 3], bottom.p[i * 3 + 2]];
    const c = Math.floor(at(x, z)) % SPOKES;
    ring[c] = Math.min(ring[c], Math.hypot(x, z - cz));
  }
  for (let c = 0; c < SPOKES; c++) if (ring[c] > 1e6) ring[c] = ring[(c + SPOKES - 1) % SPOKES];
  const p = top.p.slice();
  const hidden = top.hidden ? top.hidden.slice() : new Uint8Array(p.length / 3);
  const W = top.attrs[2].data;
  for (let i = 0; i < p.length / 3; i++) {
    if (W[i * 4 + 3] > 0) continue;
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const above = y - bottom.topAt(z);
    if (above > 6) continue;
    if (above < -2) hidden[i] = 1;
    const q = at(x, z) - 0.5;
    const c = Math.floor(q);
    const inside = lerp(ring[(c + SPOKES) % SPOKES], ring[(c + 1) % SPOKES], q - c) - bottom.thickness - 0.12;
    // Free cloth folds over the band within a few centimetres.
    const limit = inside + (above > 0 ? 1.7 * Math.sqrt(above) : 0);
    const rho = Math.hypot(x, z - cz);
    if (rho > limit) {
      p[i * 3] *= limit / rho;
      p[i * 3 + 2] = cz + ((z - cz) * limit) / rho;
    }
  }
  const t = [];
  for (let i = 0; i < top.t.length; i += 3) if (!(hidden[top.t[i]] && hidden[top.t[i + 1]] && hidden[top.t[i + 2]])) t.push(top.t[i], top.t[i + 1], top.t[i + 2]);
  return { ...top, p, t, hidden };
}
