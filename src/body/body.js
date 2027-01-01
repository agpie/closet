// The mannequin: a human body described by measurements in centimetres.
// Axes: x to the mannequin's left, y up from the floor, z forward.
// Only the x >= 0 half is described; the body is symmetrical.
import { capsule, clamp, combine, ellipsoid, lerp, loft, pchip, smoothstep } from './field.js';

export const MEASURES = {
  height: { group: 'Overall', label: 'Height', min: 145, max: 205 },
  neck: { group: 'Neck and shoulders', label: 'Neck', min: 28, max: 48 },
  shoulder: { group: 'Neck and shoulders', label: 'Shoulder width', min: 34, max: 56 },
  slope: { group: 'Neck and shoulders', label: 'Shoulder slope', min: 0, max: 8 },
  chest: { group: 'Chest and waist', label: 'Chest', min: 74, max: 135 },
  chestDrop: { group: 'Chest and waist', label: 'Chest position, shoulder to fullest point', min: 14, max: 26 },
  chestDepth: { group: 'Chest and waist', label: 'Chest projection', min: 0, max: 7 },
  waist: { group: 'Chest and waist', label: 'Waist', min: 56, max: 130 },
  arm: { group: 'Arms', label: 'Arm length', min: 48, max: 74 },
  hip: { group: 'Hips and legs', label: 'Hips', min: 78, max: 135 },
  thigh: { group: 'Hips and legs', label: 'Thigh', min: 42, max: 80 },
  inseam: { group: 'Hips and legs', label: 'Inseam', min: 60, max: 98 },
};

export const PRESETS = {
  Masculine: { type: 0, height: 178, shoulder: 45, slope: 3.5, neck: 38, chest: 98, chestDrop: 20, chestDepth: 1.5, waist: 82, hip: 97, arm: 61, inseam: 81, thigh: 56 },
  Feminine: { type: 1, height: 165, shoulder: 38, slope: 3.5, neck: 32, chest: 90, chestDrop: 20, chestDepth: 2.5, waist: 71, hip: 97, arm: 56, inseam: 75, thigh: 56 },
};
export const DEFAULTS = { ...PRESETS.Masculine };

// Perimeter of the convex hull: what a tape pulled round the body would read.
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
const perimeter = (h) => h.reduce((s, a, i) => s + Math.hypot(a[0] - h[(i + 1) % h.length][0], a[1] - h[(i + 1) % h.length][1]), 0);

// Horizontal outline of a field at height y, found by marching out from (cx, cz).
export function outline(f, y, cx, cz, whole, n = 40) {
  const pts = [];
  const span = whole ? Math.PI : 2 * Math.PI;
  for (let i = 0; i < n + (whole ? 1 : 0); i++) {
    const a = -Math.PI / 2 + (i / n) * span;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // March inwards so concave dips (between the legs, spine) don't stop us early.
    let r = 45;
    for (let s = 0; s < 60; s++) {
      const d = f(cx + dx * r, y, cz + dz * r);
      if (d < 0.01) break;
      r -= Math.max(d * 0.8, 0.02);
      if (r < 0) break;
    }
    const x = cx + dx * Math.max(r, 0);
    const z = cz + dz * Math.max(r, 0);
    pts.push([x, z]);
    if (whole) pts.push([-x, z]);
  }
  return hull(pts);
}

function describe(p, s) {
  const H = p.height;
  const u = H / 178; // overall size for parts with no measurement of their own
  const g = p.type;
  const m = 1 - g;
  const L = clamp(p.inseam, H * 0.4, H * 0.51) + s.drop;
  const headH = lerp(23, 22.4, g) * Math.pow(u, 0.7);
  const shoulderY = H * 0.822;
  const chinY = H - headH;
  const T = (t) => L + (shoulderY - L) * t;
  const mark = { crotch: L, hip: T(0.13), waist: T(lerp(0.43, 0.47, g)), chest: shoulderY - p.chestDrop, shoulder: shoulderY, neck: lerp(shoulderY, chinY, 0.72), thigh: L - 4 * u };

  // Torso. Widths and depths grow at different rates so extra girth goes forward.
  const wAt = pchip([mark.crotch, mark.hip, mark.waist, mark.chest, T(0.88), T(1)], [s.hip, s.hip, s.waist, s.chest, s.chest, Math.sqrt(s.chest)]);
  const sh = p.shoulder / 45;
  const row = (t, a, f, b, cz, n) => {
    const y = T(t);
    const k = wAt(y);
    const upper = smoothstep(0.74, 1, t);
    const wide = lerp(Math.pow(k, 0.85), sh, upper);
    return [y, 0, cz * u, a * wide, a * wide, f * Math.pow(k, 1.25), b * Math.pow(k, 0.95), n];
  };
  const G = (a, b) => lerp(a, b, g);
  const torsoRows = [
    row(-0.11, 5, 2.6, 3, -0.4, 2),
    row(-0.07, 10.5, 5, 5.6, -0.4, 2),
    row(-0.02, 14.8, 7.6, 8.2, -0.4, 2),
    row(0.05, 16.8, 9.2, 9.7, -0.6, 2.1),
    row(0.13, G(17.2, 18), 9.8, 10.4, -0.8, 2.2),
    row(0.22, G(16.8, 17.6), 10.3, 9.8, -0.6, 2.25),
    row(0.32, G(15.6, 15.4), 10.4, 8.4, -0.2, 2.25),
    row(G(0.43, 0.47), G(14.5, 13.3), G(10, 9.4), 7.8, 0, 2.25),
    row(0.57, G(15.9, 13.9), G(10.2, 10.4), 8.6, 0, 2.25),
    row(0.71, G(17.8, 15), G(10.4, 10), 10, -0.5, 2.3),
    row(0.82, G(18.2, 16.4), 9.6, 10.4, -1.1, 2.3),
    row(0.91, 16.2, 7.8, 9.6, -1.7, 2.2),
    row(0.98, 12.6, 5.6, 7.8, -2.2, 2.1),
    row(1.04, 8.2, 4.4, 6, -2.4, 2),
    row(1.09, 5, 2.8, 4, -2.4, 2),
    row(1.15, 1.6, 1, 1.4, -2.4, 2),
  ];
  const depthF = pchip(torsoRows.map((r) => r[0]), torsoRows.map((r) => r[5] + r[2]));
  const depthB = pchip(torsoRows.map((r) => r[0]), torsoRows.map((r) => r[6] - r[2]));
  const widthA = pchip(torsoRows.map((r) => r[0]), torsoRows.map((r) => r[3]));

  // Neck leans forward from the spine to the skull.
  const neckBase = shoulderY - 1 * u;
  const nr = 5.9 * s.neck * Math.pow(u, 0.5);
  const neckRow = (t, a, b, z) => [lerp(neckBase, chinY + 6 * u, t), 0, z * u, a * nr, a * nr, b * nr, b * nr, 2];
  const neck = loft([neckRow(0, 1.2, 1.15, -2.6), neckRow(0.35, 1.02, 1.04, -1.8), neckRow(0.65, 0.96, 1.03, -1), neckRow(1, 0.96, 1.05, 0), neckRow(1.25, 0.8, 0.9, 0.6), neckRow(1.45, 0.3, 0.4, 0.8)]);

  // Arm: a tilted tube with a slight forward bend at the elbow.
  const sw = p.shoulder / 2;
  const joint = [sw - 3.4 * u, shoulderY - (2.2 + p.slope * 0.85) * u, -2 * u];
  const angle = Math.max(p.armOut ?? 0, lerp(0.27, 0.28, g) + 0.2 * Math.max(0, p.chest / 98 - 1, p.waist / 82 - 1.1, p.hip / 97 - 1)); // clear a fuller body
  const arm = { origin: joint, angle, radius: 4.8 * u * Math.pow(s.chest, 0.6) * lerp(1, 0.86, g), length: clamp(p.arm, H * 0.29, H * 0.4) + 1.5 };
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const frame = {
    toLocal: (x, y, z) => {
      const dx = x - joint[0];
      const dy = y - joint[1];
      return [ca * dx + sa * dy, -(sa * dx - ca * dy), z - joint[2]];
    },
    toWorld: (x, y, z) => [joint[0] + ca * x - sa * y, joint[1] + sa * x + ca * y, joint[2] + z],
  };
  const A = arm.length;
  const as = u * Math.pow(s.chest, 0.6) * lerp(1, 0.86, g);
  const aw = Math.pow(u, 0.6) * lerp(1, 0.86, g);
  const bend = (t) => (t < 0.54 ? -0.6 * Math.sin((t / 0.54) * Math.PI) : 0) + 5.4 * Math.pow(Math.max(t - 0.48, 0) / 0.52, 1.35);
  const armRow = (t, out, inn, f, b, k) => [-A * t, 0, bend(t) * u, out * k, inn * k, f * k, b * k, 2.05];
  const armTube = loft(
    [
      armRow(-0.055, 1.6, 1.8, 1.9, 1.9, as),
      armRow(-0.035, 3.1, 3.2, 3.6, 3.6, as),
      armRow(0.01, 4.5, 4.1, 5, 4.9, as),
      armRow(0.08, 5.1, 4.4, 5.8, 5.6, as),
      armRow(0.18, 5.1, 4.4, 5.7, 5.5, as),
      armRow(0.32, 4.4, 4.3, 5.2, 5.1, as),
      armRow(0.43, 4.1, 4.1, 4.7, 4.6, as),
      armRow(0.54, 3.9, 3.9, 4, 4.2, as),
      armRow(0.63, 4.1, 3.9, 4.6, 4.2, as),
      armRow(0.72, 3.7, 3.5, 4.4, 3.9, as),
      armRow(0.86, 2.6, 2.5, 3.3, 3.1, lerp(as, aw, 0.6)),
      armRow(0.96, 2.05, 2, 2.85, 2.75, aw),
      armRow(1.02, 2, 1.95, 2.8, 2.7, aw),
    ],
    frame
  );

  // Average arm radius a distance down from the shoulder (y is negative).
  const armRadii = [[0.18, 5.2, as], [0.32, 4.75, as], [0.43, 4.4, as], [0.54, 4, as], [0.63, 4.2, as], [0.72, 3.9, as], [0.86, 2.9, lerp(as, aw, 0.6)], [0.96, 2.45, aw], [1.02, 2.4, aw]];
  const armRadius = pchip(armRadii.map((q) => q[0]), armRadii.map((q) => q[1] * q[2]));
  arm.radiusAt = (y) => armRadius(-y / A);

  // Leg, as a vertical tube with a gently curved centre line.
  const stance = lerp(9, 8.7, g) * lerp(u, Math.pow(s.hip, 0.7) * u, 0.6);
  // Fuller thighs sit further apart so they never merge.
  const spread = Math.max(0, 8.2 * u * s.thigh + 0.5 - stance);
  const legRow = (t, cx, cz, out, inn, f, b, share) => {
    const k = u * lerp(1, s.thigh, share);
    return [L * t, stance + cx * u + spread * share, cz * u, out * k, inn * k, f * k, b * k, 2.05];
  };
  const legTube = loft([
    legRow(1.24, -1.6, -0.6, 2.4, 2.4, 2.6, 2.6, 0.6),
    legRow(1.17, -1.1, -0.6, 5.2, 5, 5.6, 5.6, 0.7),
    legRow(1.09, -0.5, -0.6, 7.6, 7, 8, 8, 0.8),
    legRow(1.01, -0.1, -0.4, 8.7, 7.9, 9, 9, 0.95),
    legRow(0.95, 0, -0.2, 8.9, 8.2, 9.1, 9, 1),
    legRow(0.84, 0, 0.2, 8.4, 7.8, 8.9, 8.2, 1),
    legRow(0.74, -0.1, 0.3, 7.3, 6.9, 8.1, 7.3, 0.85),
    legRow(0.66, -0.2, 0.3, 5.9, 6, 6.5, 6.2, 0.6),
    legRow(0.61, -0.2, 0.2, 5.4, 5.6, 5.9, 5.7, 0.45),
    legRow(0.55, -0.1, -0.2, 5.3, 5.2, 5.3, 5.6, 0.45),
    legRow(0.45, 0.1, -0.8, 5.6, 5.3, 5, 6.2, 0.5),
    legRow(0.34, 0.1, -1.2, 4.7, 4.5, 4.5, 5.2, 0.45),
    legRow(0.22, 0, -1.6, 3.6, 3.5, 3.8, 4, 0.25),
    legRow(0.13, 0, -1.9, 3.2, 3.2, 3.6, 3.8, 0.1),
    legRow(0.08, 0, -1.9, 3, 3, 3.8, 3.8, 0),
    legRow(0.045, 0, -1.9, 2.4, 2.4, 3, 3, 0),
    legRow(0.02, 0, -1.9, 1.2, 1.2, 1.6, 1.6, 0),
  ]);

  // Foot, turned out slightly.
  const fs = u * lerp(1, 0.93, g);
  const toe = 0.13;
  const F = (x, y, z) => {
    const px = x * fs;
    const pz = z * fs;
    return [stance + px * Math.cos(toe) + pz * Math.sin(toe), y * fs, -1.9 * u - px * Math.sin(toe) + pz * Math.cos(toe)];
  };
  const footBlob = (x, y, z, rx, ry, rz) => {
    const c = F(x, y, z);
    const e = ellipsoid(0, 0, 0, rx * fs, ry * fs, rz * fs);
    const ct = Math.cos(toe);
    const st = Math.sin(toe);
    return (X, Y, Z) => {
      const dx = X - c[0];
      const dz = Z - c[2];
      return e(ct * dx - st * dz, Y - c[1], st * dx + ct * dz);
    };
  };
  const toes = [
    [-2.7, 14.2, 18.3, 1.3, 1.15],
    [-0.5, 14.4, 18.2, 0.95, 0.8],
    [1.05, 13.8, 17.1, 0.9, 0.76],
    [2.4, 12.8, 15.8, 0.85, 0.72],
    [3.6, 11.5, 14.2, 0.85, 0.75],
  ];

  const by = mark.chest;
  const cw = widthA(by);
  const add = (d, k) => ({ d, k: k * u });
  const cut = (d, k) => ({ d, k: k * u, cut: true });
  const fz = (y) => depthF(y);
  const bz = (y) => -depthB(y);
  const trunk = [
    add(loft(torsoRows), 1),
    add(legTube, 5),
    // Seat
    add(ellipsoid(6.7 * Math.pow(s.hip, 0.8) * u, mark.hip - 2.6 * u, bz(mark.hip) + lerp(5.6, 5.2, g) * u, 7.2 * u * s.hip, 8.8 * u, 6.6 * u * s.hip, 0.12), 3.4),
    // Chest: a broad, shallow muscle that rounds into a bust with body type.
    add(ellipsoid(0.44 * cw, by + 2.2 * u, fz(by) + (p.chestDepth - lerp(6.6, 7.4, g)) * u, 0.45 * cw, 7.4 * u, lerp(4.3, 4, g) * u, 0.12, 0.1), 5.5),
    ...(g > 0.05
      ? [add(ellipsoid(0.52 * cw, by, fz(by) + (p.chestDepth - lerp(8.5, 6.7, g)) * u, 0.41 * cw, 6.6 * u, 5.6 * u), 4)]
      : []),
    // Upper back and shoulder blades
    add(ellipsoid(0.47 * cw, T(0.8), bz(T(0.79)) + 3.1 * u, 6.2 * u, 9.5 * u, 3.6 * u, 0.2), 5),
    cut(ellipsoid(0, mark.waist + 2 * u, bz(mark.waist) - 1.1 * u, 2.2 * u, 12.5 * u, 2 * u), 4),
    cut(ellipsoid(0, T(0.76), bz(T(0.76)) - 2 * u, 2.4 * u, 15 * u, 2 * u, 0, -0.05), 4.5),
    // Sternum and midline
    cut(ellipsoid(0, by + 1 * u, fz(by) + (1.9 + p.chestDepth * 0.25) * u, 2.4 * u, 10 * u, 1.9 * u, 0, -0.1), 3.4),
    cut(ellipsoid(0, lerp(mark.waist, by, 0.35), fz(lerp(mark.waist, by, 0.35)) + 1.6 * u, 1.9 * u, 12 * u, 1.9 * u), 3),
    // Neck, trapezius, collarbones
    add(neck, 5),
    add(capsule([2.4 * u, shoulderY + 3.1 * u, -2.6 * u], [sw - 4.6 * u, shoulderY - (1.2 + p.slope * 0.85) * u, -2.2 * u], 3.4 * u, 3.2 * u), 7),
    add(capsule([1.9 * u, shoulderY - 0.8 * u, 3 * u], [sw - 6 * u, shoulderY - (0.4 + p.slope * 0.3) * u, 0 * u], 0.6 * u, 0.5 * u), 3),
  ];
  const limbs = [
    add(armTube, 6),
    add(ellipsoid(joint[0] + 0.5 * u, joint[1] - 3.6 * u, joint[2] + 0.1 * u, 5.1 * as, 7.4 * u, 5.8 * as, angle), 3),
    // Knee, calf, shin and ankle
    add(ellipsoid(stance + spread * 0.45 - 0.2 * u, L * 0.615, 3.8 * u, 2.7 * u, 3.6 * u, 2.1 * u), 3),
    add(ellipsoid(stance + spread * 0.45 - 2.1 * u, L * 0.465, -3.3 * u, 3.3 * u, 8.2 * u, 3.5 * u, -0.05), 2.6),
    add(ellipsoid(stance + spread * 0.45 + 2.2 * u, L * 0.485, -3 * u, 3.2 * u, 7.6 * u, 3.3 * u, 0.05), 2.6),
    add(ellipsoid(stance - 2.3 * u, 8 * u, -1.6 * u, 0.9 * u, 2.2 * u, 1.4 * u), 1.6),
    add(ellipsoid(stance + 2.3 * u, 7.2 * u, -2.2 * u, 0.9 * u, 2.2 * u, 1.4 * u), 1.6),
    add(footBlob(0, 2.6, -2.7, 2.7, 3.6, 3.9), 1.8),
    add(capsule(F(-0.2, 5.2, 1.4), F(-0.6, 2.7, 11), 2.4 * fs, 2 * fs), 2.2),
    add(footBlob(1.6, 1.6, 6, 2.7, 1.9, 7), 2),
    add(footBlob(0.2, 1.7, 11.4, 4.6, 1.9, 4), 1.8),
    ...toes.map(([x, z0, z1, r0, r1], i) => add(capsule(F(x * 0.94, 1.35, z0 - 1.5), F(x, i ? 0.85 : 1.05, z1), r0 * fs, r1 * fs), i ? 0.45 : 0.7)),
  ];
  // What clothes rest on: the same body without its fine hollows and ridges.
  const underTorso = trunk.filter((q) => !q.cut).slice(0, -1);
  const underArm = limbs.slice(0, 2);
  const underLeg = [add(legTube, 3), ...limbs.slice(2, 7)];
  const headParts = head(H, headH, g, u, add);
  const floor = cut((x, y) => y, 0.6);

  return { parts: [...trunk, ...headParts, ...limbs, floor], trunk, neck, underTorso, underArm, underLeg, headParts, limbs, mark, arm, frame, stance, spread, u, g, headH, handScale: aw * Math.pow(u, 0.4), bend, widthA, legLength: L, neckBase, chinY, legParts: [add(legTube, 3)] };
}

// An abstract shop-mannequin head: a single egg, tipped forward at the chin.
function head(H, headH, g, u, add) {
  const k = headH / 23;
  const [rx, rz] = [7.5 * k * lerp(1, 0.95, g), 9.2 * k];
  const mid = H - 9 * k;
  const up = 9 * k;
  const down = 14 * k;
  return [
    add((x, y, z) => {
      const dy = y - mid;
      const ry = dy > 0 ? up : down;
      const t = Math.min(dy / ry, 0);
      const a = x / rx;
      const b = dy / ry;
      const c = (z - 0.7 * u - 2.6 * k * t * t) / rz;
      const q = Math.sqrt(a * a + b * b + c * c);
      if (q < 1e-4) return -rx;
      return (q * (q - 1)) / Math.hypot(a / rx, b / ry, c / rz);
    }, 3),
  ];
}

// Lowest point of the body between the legs: where an inseam starts.
function crotchHeight(b) {
  const f = combine(b.trunk);
  const inside = (y) => {
    for (let z = -7; z <= 5; z += 1.5) if (f(0, y, z) < 0) return true;
    return false;
  };
  // Start above the crotch and walk down until there is a gap between the legs.
  let hi = b.mark.hip;
  let lo = hi;
  while (lo > b.mark.crotch * 0.6 && inside(lo)) lo -= 1;
  hi = lo + 1;
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (inside(m)) hi = m;
    else lo = m;
  }
  return hi;
}

const REF = { neck: 1, chest: 1, waist: 1, hip: 1, thigh: 1 };

// Adjust the shape until a tape round it reads the requested numbers.
export function buildBody(input) {
  const p = { ...DEFAULTS, ...input };
  const s = { ...REF, drop: 0 };
  s.chest = p.chest / 98;
  s.waist = p.waist / 82;
  s.hip = p.hip / 97;
  s.neck = p.neck / 38;
  s.thigh = p.thigh / 56;
  let body;
  let tape;
  for (let i = 0; i < 9; i++) {
    body = describe(p, s);
    tape = tapes(body);
    s.drop = clamp(s.drop + clamp(p.inseam, p.height * 0.4, p.height * 0.51) - crotchHeight(body), -12, 12);
    for (const key of Object.keys(REF)) s[key] *= Math.pow(p[key] / tape[key].length, key === 'hip' || key === 'chest' ? 0.85 : 0.95);
  }
  body = describe(p, s);
  return { ...body, params: p, tape: tapes(body), inseam: crotchHeight(body) };
}

export function tapes(b) {
  const noArms = combine([...b.trunk]);
  const leg = combine(b.legParts);
  const neck = combine([b.trunk[0], { d: b.neck, k: 4 * b.u }, ...b.headParts]);
  const ring = (f, y, cx, cz, whole) => {
    const h = outline(f, y, cx, cz, whole);
    return { y, points: h, length: perimeter(h) };
  };
  return {
    neck: ring(neck, b.mark.neck, 0, -1, true),
    chest: ring(noArms, b.mark.chest, 0, 0, true),
    waist: ring(noArms, b.mark.waist, 0, 0, true),
    hip: ring(noArms, b.mark.hip, 0, 0, true),
    thigh: ring(leg, b.mark.thigh, b.stance + b.spread, 0, false),
  };
}

// A relaxed hand in its own space: wrist at the origin, fingers towards -y,
// palm facing -x, thumb towards +z.
export function handParts() {
  const add = (d, k) => ({ d, k });
  const parts = [
    add(loft([[1.4, 0, 0, 2.08, 2.02, 2.9, 2.8, 2], [0, 0, 0, 2.08, 2.03, 2.9, 2.81, 2], [-2, 0.1, 0, 1.95, 1.92, 2.95, 2.88, 2], [-4.5, 0.2, 0, 1.5, 1.6, 3, 3, 2], [-6, 0.3, 0, 1, 1, 2.4, 2.4, 2]]), 1),
    add(capsule([0.2, -3.6, -0.9], [0.35, -7.6, -2.4], 1.55, 1.1), 1.4),
    add(capsule([0.2, -3.6, 0.1], [0.35, -8.2, 0.2], 1.6, 1.15), 1.4),
    add(capsule([0.2, -3.6, 1], [0.3, -8, 2.3], 1.55, 1.1), 1.4),
    add(ellipsoid(-1, -4, 2.1, 1.4, 2.8, 1.5, 0, 0.3), 1.3),
    add(ellipsoid(-0.8, -4.8, -1.9, 1.1, 2.8, 1.1), 1.3),
  ];
  const finger = (z, y, lens, r, curl, spread) => {
    let p = [0.45, y, z];
    let a = curl * 0.55;
    lens.forEach((len, i) => {
      const q = [p[0] - Math.sin(a) * len, p[1] - Math.cos(a) * len, p[2] + spread * len];
      parts.push(add(capsule(p, q, r * (1 - i * 0.09), r * (0.91 - i * 0.09)), i ? 0.12 : 0.6));
      p = q;
      a += curl;
    });
  };
  finger(2.55, -8, [4.1, 2.5, 1.9], 0.92, 0.26, 0.03);
  finger(0.75, -8.4, [4.5, 2.8, 2], 0.95, 0.3, 0.005);
  finger(-1.0, -8.1, [4.2, 2.6, 1.9], 0.9, 0.34, -0.015);
  finger(-2.6, -7.3, [3.3, 2, 1.7], 0.78, 0.38, -0.04);
  parts.push(add(capsule([-0.9, -3.2, 2.5], [-1.5, -5.2, 4.2], 1.35, 1.1), 1.2));
  parts.push(add(capsule([-1.5, -5.2, 4.2], [-1.75, -8, 4.9], 1.08, 0.95), 0.5));
  parts.push(add(capsule([-1.75, -8, 4.9], [-2, -10.1, 5], 0.95, 0.75), 0.4));
  return parts;
}
