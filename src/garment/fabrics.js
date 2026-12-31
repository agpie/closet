// Fabric settings, plus the small repeating tiles that give each its surface.
export const FABRICS = {
  Jersey: { tile: 'jersey', unit: 'stitches', density: [6, 20, 13], thickness: 0.09, fuzz: 0.35, cling: 0.45, bend: 0.22, weight: 1, relief: 0.9 },
  Rib: { tile: 'rib', unit: 'stitches', density: [4, 16, 9], thickness: 0.12, fuzz: 0.35, cling: 0.85, bend: 0.25, weight: 1.1, relief: 1.2 },
  Waffle: { tile: 'waffle', unit: 'cells', density: [1.5, 5, 2.6], thickness: 0.18, fuzz: 0.45, cling: 0.4, bend: 0.4, weight: 1.1, relief: 1.3 },
  Linen: { tile: 'plain', unit: 'threads', density: [8, 30, 16], thickness: 0.08, fuzz: 0.1, cling: 0.2, bend: 0.4, weight: 0.9, relief: 0.8 },
  Twill: { tile: 'twill', unit: 'threads', density: [12, 40, 24], thickness: 0.12, fuzz: 0.12, cling: 0.15, bend: 0.6, weight: 1.2, relief: 0.8 },
};

// Physical behaviour for the shape and the simulation. Thicker cloth is stiffer.
export function clothOf(tee) {
  const f = FABRICS[tee.fabric];
  const k = tee.thickness / f.thickness;
  return { thickness: tee.thickness, cling: f.cling, bend: Math.min(0.95, f.bend * k), stretch: 0.92, weight: f.weight * Math.sqrt(k), slack: 1.002 };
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
  waffle(x, y) {
    const ridge = (v) => Math.pow(1 - 2 * Math.abs(wrap(v)) * 0.98, 0.5) * 0 + Math.exp(-((wrap(v) / 0.17) ** 2));
    const fine = 0.1 * Math.abs(Math.sin(y * 6 * Math.PI)) * Math.abs(Math.sin(x * 6 * Math.PI));
    return [Math.max(ridge(x), ridge(y) * 0.92) * 2 + fine, Math.floor(y * 6)];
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
