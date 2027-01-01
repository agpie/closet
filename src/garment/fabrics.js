// Fabric settings, plus the small repeating tiles that give each its surface.
// density: [least, most, usual]. relax: how many small creases to iron out.
export const FABRICS = {
  Jersey: { tile: 'jersey', unit: 'stitches', density: [6, 20, 13], thickness: 0.09, fuzz: 0.35, cling: 0.45, bend: 0.3, weight: 1, relief: 0.9, relax: 5 },
  Rib: { tile: 'rib', unit: 'stitches', density: [4, 16, 9], thickness: 0.12, fuzz: 0.35, cling: 0.85, bend: 0.35, weight: 1.1, relief: 1.2, relax: 6 },
  Waffle: { tile: 'waffle', unit: 'cells', density: [1.5, 5, 2.6], thickness: 0.18, fuzz: 0.45, cling: 0.4, bend: 0.45, weight: 1.1, relief: 1.3, relax: 7 },
  Cotton: { tile: 'plain', unit: 'threads', density: [16, 50, 32], thickness: 0.07, fuzz: 0.08, cling: 0.2, bend: 0.5, weight: 0.9, relief: 0.5, relax: 4 },
  Oxford: { tile: 'plain', unit: 'threads', density: [10, 30, 17], thickness: 0.1, fuzz: 0.1, cling: 0.2, bend: 0.6, weight: 1.1, relief: 0.9, relax: 5 },
  Flannel: { tile: 'twill', unit: 'threads', density: [10, 30, 18], thickness: 0.13, fuzz: 0.75, cling: 0.2, bend: 0.5, weight: 1.1, relief: 0.5, relax: 5 },
  'Piqué': { tile: 'waffle', unit: 'cells', density: [5, 14, 8], thickness: 0.11, fuzz: 0.25, cling: 0.35, bend: 0.4, weight: 1.1, relief: 0.8, relax: 6 },
  Linen: { tile: 'plain', unit: 'threads', density: [8, 30, 16], thickness: 0.08, fuzz: 0.1, cling: 0.2, bend: 0.5, weight: 0.9, relief: 0.8, relax: 3, slub: 0.2 },
  Twill: { tile: 'twill', unit: 'threads', density: [12, 40, 24], thickness: 0.12, fuzz: 0.12, cling: 0.15, bend: 0.7, weight: 1.2, relief: 0.8, relax: 4 },
  'Fine knit': { tile: 'jersey', unit: 'stitches', density: [4, 10, 6.5], thickness: 0.18, fuzz: 0.6, cling: 0.45, bend: 0.5, weight: 1.2, relief: 1, relax: 8 },
  'Chunky knit': { tile: 'jersey', unit: 'stitches', density: [1.4, 4, 2.2], thickness: 0.42, fuzz: 0.75, cling: 0.3, bend: 0.8, weight: 1.6, relief: 1.35, relax: 14 },
  Cable: { tile: 'cable', unit: 'stitches', density: [1.6, 4.5, 2.6], thickness: 0.4, fuzz: 0.65, cling: 0.3, bend: 0.8, weight: 1.6, relief: 1.25, relax: 14 },
  'Chunky rib': { tile: 'rib', unit: 'stitches', density: [1.6, 6, 3.2], thickness: 0.36, fuzz: 0.65, cling: 0.6, bend: 0.7, weight: 1.5, relief: 1.2, relax: 12 },
  Denim: { tile: 'twill', unit: 'threads', density: [10, 34, 18], thickness: 0.14, fuzz: 0.05, cling: 0.15, bend: 0.8, weight: 1.5, relief: 0.9, relax: 5, denim: true },
  Chino: { tile: 'twill', unit: 'threads', density: [16, 44, 28], thickness: 0.1, fuzz: 0.12, cling: 0.15, bend: 0.6, weight: 1.2, relief: 0.7, relax: 5 },
  Corduroy: { tile: 'cord', unit: 'ridges', density: [2, 8, 3.2], thickness: 0.18, fuzz: 0.7, cling: 0.15, bend: 0.8, weight: 1.4, relief: 1.7, relax: 7 },
  Wool: { tile: 'plain', unit: 'threads', density: [14, 36, 24], thickness: 0.11, fuzz: 0.45, cling: 0.15, bend: 0.5, weight: 1.3, relief: 0.6, relax: 8 },
  Canvas: { tile: 'plain', unit: 'threads', density: [8, 24, 13], thickness: 0.15, fuzz: 0.08, cling: 0.1, bend: 0.9, weight: 1.4, relief: 0.9, relax: 8 },
  Leather: { tile: 'leather', unit: 'grains', density: [3, 14, 7], thickness: 0.16, fuzz: 0, cling: 0.1, bend: 0.95, weight: 1.6, relief: 0.75, relax: 9, roughness: 0.46, shine: 0.75 },
  Nylon: { tile: 'plain', unit: 'threads', density: [20, 60, 40], thickness: 0.1, fuzz: 0, cling: 0.15, bend: 0.5, weight: 0.9, relief: 0.35, relax: 3, roughness: 0.4, shine: 0.6 },
  Sweatshirt: { tile: 'jersey', unit: 'stitches', density: [8, 18, 12], thickness: 0.24, fuzz: 0.45, cling: 0.25, bend: 0.75, weight: 1.4, relief: 0.8, relax: 8 },
};

// Physical behaviour for the shape and the simulation. Thicker cloth is stiffer.
export function clothOf(tee) {
  const f = FABRICS[tee.fabric];
  const k = tee.thickness / f.thickness;
  return { thickness: tee.thickness, cling: f.cling, bend: Math.min(0.95, f.bend * k), stretch: 0.92, weight: f.weight * Math.sqrt(k), slack: 1.002, relax: f.relax };
}

const wrap = (v) => v - Math.round(v);
const yarn = (d) => (d < 1 ? Math.sqrt(1 - d * d) : 0);

// Height of one repeat at (x, y), both 0..repeat. Returns [height, thread id].
const HEIGHTS = {
  // Face side of a plain knit: columns of small Vs.
  jersey(x, y) {
    const col = Math.floor(x);
    const fx = x - col;
    const side = fx < 0.5 ? -1 : 1;
    const dx = fx - (side < 0 ? 0.27 : 0.73);
    let best = 0;
    let id = 0;
    for (const o of [-1, 0, 1]) {
      const cy = Math.floor(y) + 0.5 + o;
      const dy = y - cy;
      const a = side * 0.42;
      const u = dx * Math.cos(a) - dy * Math.sin(a);
      const v = dx * Math.sin(a) + dy * Math.cos(a);
      const h = yarn(Math.hypot(u / 0.23, v / 0.74)) * (1 + v * 0.25);
      if (h > best) [best, id] = [h, Math.floor(cy)];
    }
    return [best, id];
  },
  rib(x, y) {
    const [h, id] = HEIGHTS.jersey(x, y);
    const w = Math.cos(((x % 4) / 4) * 2 * Math.PI - Math.PI / 2);
    return [h * 0.45 + Math.max(-0.75, Math.min(0.9, w * 1.5)) * 1.5 + 1, id];
  },
  // Two ropes of stitches crossing each other between sunken columns.
  cable(x, y) {
    const [knit, id] = HEIGHTS.jersey(x, y);
    const turn = (y / 8) * 2 * Math.PI;
    let best = 0;
    for (const s of [-1, 1]) {
      const c = 4 + s * 1.35 * Math.cos(turn);
      const over = 1 + s * 0.35 * Math.sin(turn);
      best = Math.max(best, yarn(Math.abs(x - c) / 1.45) * over);
    }
    const purl = 0.35 * Math.abs(Math.sin(y * 2 * Math.PI));
    return best > 0.05 ? [best * 2.1 + knit * 0.45, id] : [purl, id];
  },
  waffle(x, y) {
    const ridge = (v) => Math.pow(1 - 2 * Math.abs(wrap(v)) * 0.98, 0.5) * 0 + Math.exp(-((wrap(v) / 0.17) ** 2));
    const fine = 0.1 * Math.abs(Math.sin(y * 6 * Math.PI)) * Math.abs(Math.sin(x * 6 * Math.PI));
    return [Math.max(ridge(x), ridge(y) * 0.92) * 2 + fine, Math.floor(y * 6)];
  },
  // Pebbled grain: distance to the nearest of a scatter of points.
  leather(x, y) {
    const spot = (i, j, k) => {
      const v = Math.sin(((i + 8) % 8) * 127.1 + ((j + 8) % 8) * 311.7 + k * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };
    let [a, b, id] = [9, 9, 0];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const [cx, cy] = [Math.floor(x) + i, Math.floor(y) + j];
        const d = Math.hypot(cx + spot(cx, cy, 1) - x, cy + spot(cx, cy, 2) - y);
        if (d < a) [b, a, id] = [a, d, ((cx + 8) % 8) * 8 + ((cy + 8) % 8)];
        else if (d < b) b = d;
      }
    return [Math.min(1, (b - a) * 2.6) * 0.8, id];
  },
  cord(x, y) {
    const pile = 0.08 * Math.sin(y * 9.4 * Math.PI + Math.sin(x * 5) * 2);
    return [yarn(Math.abs(wrap(x - 0.5)) / 0.43) * 1.7 + pile, Math.floor(x)];
  },
  plain(x, y) {
    const up = (Math.floor(x) + Math.floor(y)) & 1;
    const fx = wrap(x - 0.5);
    const fy = wrap(y - 0.5);
    const warp = yarn(Math.abs(fx) / 0.46) * (0.55 + (up ? 0.45 : -0.45) * Math.cos(fy * Math.PI));
    const weft = yarn(Math.abs(fy) / 0.46) * (0.55 + (up ? -0.45 : 0.45) * Math.cos(fx * Math.PI));
    return warp > weft ? [warp, Math.floor(x)] : [weft, 64 + Math.floor(y)];
  },
  twill(x, y) {
    const fx = wrap(x - 0.5);
    const fy = wrap(y - 0.5);
    const c = (((Math.floor(x) - Math.floor(y)) % 4) + 4) % 4;
    const up = c < 2;
    const warp = yarn(Math.abs(fx) / 0.47) * (up ? 1 : 0.35);
    const weft = yarn(Math.abs(fy) / 0.47) * (up ? 0.3 : 0.8);
    return warp > weft ? [warp, Math.floor(x)] : [weft, 64 + Math.floor(y)];
  },
};
export const REPEAT = 8; // stitches, cells or threads along each side of a tile

// RGBA tile: normal x, normal y, depth, thread tone.
export function tilePixels(kind, size = 512) {
  const h = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const threads = Array.from({ length: 160 }, rand);
  const f = HEIGHTS[kind];
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const [v, id] = f(((i + 0.5) / size) * REPEAT, ((j + 0.5) / size) * REPEAT);
      const o = j * size + i;
      h[o] = v;
      tone[o] = threads[((id % 160) + 160) % 160];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  const px = new Uint8Array(size * size * 4);
  const per = size / REPEAT; // pixels per stitch
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const at = (a, b) => h[((b + size) % size) * size + ((a + size) % size)];
      const sx = ((at(i - 1, j) - at(i + 1, j)) / 2) * per * 0.22;
      const sy = ((at(i, j - 1) - at(i, j + 1)) / 2) * per * 0.22;
      const l = Math.hypot(sx, sy, 1);
      const o = (j * size + i) * 4;
      px[o] = (sx / l) * 127 + 128;
      px[o + 1] = (sy / l) * 127 + 128;
      px[o + 2] = ((h[j * size + i] - lo) / (hi - lo)) * 255;
      px[o + 3] = tone[j * size + i] * 255;
    }
  return px;
}
