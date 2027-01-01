// Small mesh tools shared by every garment.
// A mesh here is { p: [x,y,z,...], t: [a,b,c,...], a: { name: [size, values] } }.

// Remove everything where f(x, y, z) < 0, leaving a clean edge.
// Vertices close to the edge are slid onto it first, which avoids slivers.
export function trim(m, f, h, project) {
  const n = m.p.length / 3;
  const v = new Float64Array(n);
  const e = h * 0.1;
  for (let i = 0; i < n; i++) {
    let [x, y, z] = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]];
    v[i] = f(x, y, z);
    if (Math.abs(v[i]) < h * 0.42) {
      for (let pass = 0; pass < 3; pass++) {
        const d = f(x, y, z);
        const g = [(f(x + e, y, z) - f(x - e, y, z)) / (2 * e), (f(x, y + e, z) - f(x, y - e, z)) / (2 * e), (f(x, y, z + e) - f(x, y, z - e)) / (2 * e)];
        const l2 = g[0] ** 2 + g[1] ** 2 + g[2] ** 2;
        if (l2 < 0.05) break;
        const s = Math.max(-h, Math.min(h, d / l2));
        [x, y, z] = project(x - g[0] * s, y - g[1] * s, z - g[2] * s);
      }
      if (Math.abs(f(x, y, z)) < h * 0.15) {
        m.p[i * 3] = x;
        m.p[i * 3 + 1] = y;
        m.p[i * 3 + 2] = z;
        v[i] = 0;
      }
    }
  }
  const p = Array.from(m.p);
  const t = [];
  const cuts = new Map();
  const cross = (a, b) => {
    const key = a < b ? a * 1e7 + b : b * 1e7 + a;
    if (cuts.has(key)) return cuts.get(key);
    const s = v[a] / (v[a] - v[b]);
    const id = p.length / 3;
    for (let c = 0; c < 3; c++) p.push(p[a * 3 + c] + (p[b * 3 + c] - p[a * 3 + c]) * s);
    cuts.set(key, id);
    return id;
  };
  for (let i = 0; i < m.t.length; i += 3) {
    const tri = [m.t[i], m.t[i + 1], m.t[i + 2]];
    if (tri.every((q) => v[q] <= 0)) continue;
    if (tri.every((q) => v[q] >= 0)) {
      t.push(...tri);
      continue;
    }
    const poly = [];
    for (let c = 0; c < 3; c++) {
      const a = tri[c];
      const b = tri[(c + 1) % 3];
      if (v[a] >= 0) poly.push(a);
      if ((v[a] > 0 && v[b] < 0) || (v[a] < 0 && v[b] > 0)) poly.push(cross(a, b));
    }
    for (let c = 1; c + 1 < poly.length; c++) t.push(poly[0], poly[c], poly[c + 1]);
  }
  return compact({ p, t });
}

function compact({ p, t }) {
  const map = new Map();
  const q = [];
  const idx = t.map((i) => {
    if (!map.has(i)) {
      map.set(i, q.length / 3);
      q.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    return map.get(i);
  });
  return { p: q, t: idx };
}

// Keep only the largest connected piece.
export function largest(m) {
  const n = m.p.length / 3;
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let i = 0; i < m.t.length; i += 3) {
    up[find(m.t[i])] = find(m.t[i + 1]);
    up[find(m.t[i + 1])] = find(m.t[i + 2]);
  }
  const size = new Map();
  for (const i of m.t) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  const best = [...size].sort((a, b) => b[1] - a[1])[0]?.[0];
  const t = [];
  for (let i = 0; i < m.t.length; i += 3) if (find(m.t[i]) === best) t.push(m.t[i], m.t[i + 1], m.t[i + 2]);
  return compact({ p: m.p, t });
}

// Unique edges, each with the one or two corners facing it.
const known = new WeakMap();
export function edges(t, n) {
  // Several steps ask about the same triangles, so remember the answer.
  if (known.has(t)) return known.get(t);
  const map = new Map();
  known.set(t, map);
  for (let i = 0; i < t.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const a = t[i + c];
      const b = t[i + ((c + 1) % 3)];
      const o = t[i + ((c + 2) % 3)];
      const key = Math.min(a, b) * n + Math.max(a, b);
      const e = map.get(key);
      if (e) e.o2 = o;
      else map.set(key, { a, b, o1: o, o2: -1 });
    }
  return map;
}

// One round of Loop subdivision. `attrs` are arrays of per-vertex values, split linearly.
export function subdivide(m, attrs) {
  const n = m.p.length / 3;
  const map = edges(m.t, n);
  const p = m.p;
  const out = new Array((n + map.size) * 3);
  const near = Array.from({ length: n }, () => []);
  const rim = Array.from({ length: n }, () => []);
  let next = n;
  for (const e of map.values()) {
    e.id = next++;
    if (e.o2 < 0) {
      rim[e.a].push(e.b);
      rim[e.b].push(e.a);
    } else {
      near[e.a].push(e.b);
      near[e.b].push(e.a);
    }
    for (let c = 0; c < 3; c++) {
      const mid = p[e.a * 3 + c] + p[e.b * 3 + c];
      out[e.id * 3 + c] = e.o2 < 0 ? mid / 2 : mid * 0.375 + (p[e.o1 * 3 + c] + p[e.o2 * 3 + c]) * 0.125;
    }
  }
  for (let i = 0; i < n; i++) {
    const r = rim[i];
    const q = near[i];
    for (let c = 0; c < 3; c++) {
      const v = p[i * 3 + c];
      if (r.length === 2) out[i * 3 + c] = v * 0.75 + (p[r[0] * 3 + c] + p[r[1] * 3 + c]) * 0.125;
      else if (r.length || !q.length) out[i * 3 + c] = v;
      else {
        const b = q.length === 3 ? 0.1875 : 0.375 / q.length;
        let sum = 0;
        for (const j of q) sum += p[j * 3 + c];
        out[i * 3 + c] = v * (1 - b * q.length) + sum * b;
      }
    }
  }
  const t = [];
  const id = (a, b) => map.get(Math.min(a, b) * n + Math.max(a, b)).id;
  for (let i = 0; i < m.t.length; i += 3) {
    const [a, b, c] = [m.t[i], m.t[i + 1], m.t[i + 2]];
    const [ab, bc, ca] = [id(a, b), id(b, c), id(c, a)];
    t.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const split = attrs.map(({ size, data, period }) => {
    const d = new Array((n + map.size) * size);
    for (let i = 0; i < n * size; i++) d[i] = data[i];
    for (const e of map.values())
      for (let c = 0; c < size; c++) {
        const x = data[e.a * size + c];
        let y = data[e.b * size + c];
        // Angles wrap round: take the short way.
        if (c === 0 && period) y -= Math.round((y - x) / period) * period;
        d[e.id * size + c] = (x + y) / 2;
      }
    return { size, data: d, period };
  });
  return { mesh: { p: out, t }, attrs: split };
}

// Even out small creases while keeping large folds. Edges are smoothed only
// along themselves, and `still` (0..1 per point) protects areas like the collar.
export function relax(m, passes, still) {
  const n = m.p.length / 3;
  const list = [...edges(m.t, n).values()];
  const rim = new Uint8Array(n);
  for (const e of list) if (e.o2 < 0) rim[e.a] = rim[e.b] = 1;
  const use = list.filter((e) => e.o2 < 0 || !(rim[e.a] && rim[e.b]));
  let p = m.p;
  for (let k = 0; k < passes; k++) {
    const sum = new Float64Array(n * 3);
    const count = new Uint16Array(n);
    const pull = (a, b) => {
      count[a]++;
      for (let c = 0; c < 3; c++) sum[a * 3 + c] += p[b * 3 + c];
    };
    for (const { a, b, o2 } of use) {
      if (!rim[a] || o2 < 0) pull(a, b);
      if (!rim[b] || o2 < 0) pull(b, a);
    }
    // Move straight in or out only, so seams and stitches stay where they were.
    const nor = normals(p, m.t);
    const next = p.slice();
    for (let i = 0; i < n; i++) {
      if (!count[i]) continue;
      const k2 = 0.5 * (1 - Math.min(1, still[i] * 2.86));
      const d = [0, 1, 2].map((c) => (sum[i * 3 + c] / count[i] - p[i * 3 + c]) * k2);
      const along = d[0] * nor[i * 3] + d[1] * nor[i * 3 + 1] + d[2] * nor[i * 3 + 2];
      for (let c = 0; c < 3; c++) next[i * 3 + c] += rim[i] ? d[c] : nor[i * 3 + c] * along;
    }
    p = next;
  }
  return p;
}

// Keep the part of a surface where `inside` is positive, cutting through
// triangles and carrying every attribute along.
export function clip(p, t, attrs, inside) {
  const out = { p: [], t: [], from: [], attrs: attrs.map((a) => ({ ...a, data: [] })) };
  const ids = new Map();
  const put = (key, from) => {
    if (!ids.has(key)) {
      ids.set(key, out.p.length / 3);
      const [a, b, f] = from;
      out.from.push(a); // a point it came from
      for (let c = 0; c < 3; c++) out.p.push(p[a * 3 + c] + (p[b * 3 + c] - p[a * 3 + c]) * f);
      attrs.forEach(({ size, data, period }, k) => {
        for (let c = 0; c < size; c++) {
          const x = data[a * size + c];
          let y = data[b * size + c];
          if (c === 0 && period) y -= Math.round((y - x) / period) * period;
          out.attrs[k].data.push(x + (y - x) * f);
        }
      });
    }
    return ids.get(key);
  };
  for (let i = 0; i < t.length; i += 3) {
    const poly = [];
    for (let c = 0; c < 3; c++) {
      const a = t[i + c];
      const b = t[i + ((c + 1) % 3)];
      if (inside(a) >= 0) poly.push(put(a, [a, a, 0]));
      if (inside(a) >= 0 !== inside(b) >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        poly.push(put(`${lo}-${hi}`, [lo, hi, inside(lo) / (inside(lo) - inside(hi))]));
      }
    }
    for (let c = 1; c + 1 < poly.length; c++) out.t.push(poly[0], poly[c], poly[c + 1]);
  }
  return out;
}

export function normals(p, t) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      n[o] += x;
      n[o + 1] += y;
      n[o + 2] += z;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}

// Give the cloth an inside and a rounded edge, and split vertices where a
// wrapping coordinate jumps, so patterns never smear across the join.
// `seen(v)` says whether the inside is visible at a vertex; elsewhere it is left out.
export function finish(p, t, attrs, thickness, seen = () => true) {
  const nor = normals(p, t);
  const pos = [];
  const nn = [];
  const idx = [];
  const out = attrs.map(() => []);
  const ids = new Map();
  const n = p.length / 3;
  const put = (v, wraps, side) => {
    let key = v * 2 + side;
    for (const w of wraps) key = key * 5 + w + 2;
    if (ids.has(key)) return ids.get(key);
    const id = pos.length / 3;
    ids.set(key, id);
    const s = side ? -1 : 1;
    for (let c = 0; c < 3; c++) {
      pos.push(p[v * 3 + c] - (side ? nor[v * 3 + c] * thickness : 0));
      nn.push(nor[v * 3 + c] * s);
    }
    attrs.forEach(({ size, data, period }, k) => {
      for (let c = 0; c < size; c++) out[k].push(data[v * size + c] + (c === 0 && period ? wraps[k] * period : 0));
    });
    return id;
  };
  for (let i = 0; i < t.length; i += 3) {
    const tri = [t[i], t[i + 1], t[i + 2]];
    const wraps = tri.map((v) => attrs.map(({ size, data, period }) => (period ? -Math.round((data[v * size] - data[tri[0] * size]) / period) : 0)));
    const o = tri.map((v, c) => put(v, wraps[c], 0));
    idx.push(o[0], o[1], o[2]);
    if (!tri.some(seen)) continue;
    const q = tri.map((v, c) => put(v, wraps[c], 1));
    idx.push(q[0], q[2], q[1]);
  }
  const none = attrs.map(() => 0);
  for (const e of edges(t, n).values()) {
    if (e.o2 >= 0) continue;
    const [a, b, c, d] = [put(e.a, none, 0), put(e.b, none, 0), put(e.a, none, 1), put(e.b, none, 1)];
    idx.push(a, c, b, b, c, d);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nn), index: new Uint32Array(idx), attrs: out.map((d) => new Float32Array(d)) };
}
