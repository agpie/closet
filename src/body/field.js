// Building blocks for describing a body as a signed distance field.
// All lengths are centimetres. Negative values are inside the surface.

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export const smax = (a, b, k) => -smin(-a, -b, k);

// Monotone cubic interpolation, so profiles never overshoot between rows.
export function pchip(xs, ys) {
  const n = xs.length;
  const d = [];
  const m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] > 0) {
      const h0 = xs[i] - xs[i - 1];
      const h1 = xs[i + 1] - xs[i];
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      ys[i] * (2 * t3 - 3 * t2 + 1) +
      m[i] * h * (t3 - 2 * t2 + t) +
      ys[i + 1] * (3 * t2 - 2 * t3) +
      m[i + 1] * h * (t3 - t2)
    );
  };
}

// A tube described by cross-sections, each with its own centre and separate
// left, right, front and back radii. Rows: [y, cx, cz, right, left, front, back, squareness]
// (right = +x). `frame` optionally maps world space into the tube's own space.
const LUT = 160;
export function loft(rows, frame) {
  rows = [...rows].sort((a, b) => a[0] - b[0]);
  const ys = rows.map((r) => r[0]);
  const y0 = ys[0];
  const y1 = ys[ys.length - 1];
  const table = new Float64Array((LUT + 2) * 7);
  for (let c = 0; c < 7; c++) {
    const curve = pchip(ys, rows.map((r) => r[c + 1]));
    for (let i = 0; i <= LUT + 1; i++) {
      table[i * 7 + c] = curve(y0 + ((y1 - y0) * Math.min(i, LUT)) / LUT);
    }
  }
  // Relax the curves so no faint rings show where rows meet.
  for (let pass = 0; pass < 24; pass++) {
    const prev = table.slice(0, 7);
    for (let i = 1; i < LUT; i++)
      for (let c = 0; c < 7; c++) {
        const o = i * 7 + c;
        const was = table[o];
        table[o] = (prev[c] + 2 * was + table[o + 7]) / 4;
        prev[c] = was;
      }
  }
  const scale = LUT / (y1 - y0);
  const local = (x, y, z) => {
    const u = clamp((y - y0) * scale, 0, LUT);
    const i = Math.floor(u);
    const t = u - i;
    const o = i * 7;
    const v = (c) => table[o + c] + (table[o + 7 + c] - table[o + c]) * t;
    const dx = x - v(0);
    const dz = z - v(1);
    const ex = Math.abs(dx) / (dx > 0 ? v(2) : v(3));
    const ez = Math.abs(dz) / (dz > 0 ? v(4) : v(5));
    const n = v(6);
    const q = n < 2.01 ? Math.sqrt(ex * ex + ez * ez) : Math.pow(Math.pow(ex, n) + Math.pow(ez, n), 1 / n);
    const rho = Math.sqrt(dx * dx + dz * dz);
    const side = q < 0.02 ? -Math.min(v(2), v(3), v(4), v(5)) : rho - rho / q;
    const end = Math.max(y0 - y, y - y1);
    return end <= 0 || side <= 0 ? Math.max(side, end) : Math.hypot(side, end);
  };
  if (!frame) return local;
  return (x, y, z) => {
    const p = frame.toLocal(x, y, z);
    return local(p[0], p[1], p[2]);
  };
}

export function ellipsoid(cx, cy, cz, rx, ry, rz, rotZ = 0, rotX = 0) {
  const c = Math.cos(rotZ);
  const s = Math.sin(rotZ);
  const cX = Math.cos(rotX);
  const sX = Math.sin(rotX);
  return (px, py, pz) => {
    let x = px - cx;
    let y = py - cy;
    let z = pz - cz;
    if (rotZ) [x, y] = [c * x + s * y, -s * x + c * y];
    if (rotX) [y, z] = [cX * y + sX * z, -sX * y + cX * z];
    const a = x / rx;
    const b = y / ry;
    const d = z / rz;
    const k0 = Math.sqrt(a * a + b * b + d * d);
    if (k0 < 1e-4) return -Math.min(rx, ry, rz);
    const e = a / rx;
    const f = b / ry;
    const g = d / rz;
    return (k0 * (k0 - 1)) / Math.sqrt(e * e + f * f + g * g);
  };
}

// Capsule whose radius changes along its length.
export function capsule(a, b, r0, r1 = r0) {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const len2 = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = clamp((px * bx + py * by + pz * bz) / len2, 0, 1);
    const qx = px - bx * t;
    const qy = py - by * t;
    const qz = pz - bz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - (r0 + (r1 - r0) * t);
  };
}

// Combine parts in order. Each part: { d, k, cut } where k is the blend width.
export function combine(parts) {
  return (x, y, z) => {
    let v = 1e3;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const d = p.d(x, y, z);
      v = p.cut ? smax(v, -d, p.k) : v > 999 ? d : smin(v, d, p.k);
    }
    return v;
  };
}

// Drop parts that cannot affect the surface within radius r of a point.
export function localParts(parts, x, y, z, r) {
  const ds = parts.map((p) => p.d(x, y, z));
  let best = 1e3;
  parts.forEach((p, i) => {
    if (!p.cut) best = Math.min(best, ds[i]);
  });
  return parts.filter((p, i) => (p.cut ? ds[i] < r * 1.6 + p.k : ds[i] < Math.max(best, 0) + r * 3 + p.k));
}
