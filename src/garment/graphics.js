// Logos and prints: where they can go, and how they are laid out for drawing.
export const MOST = 4;
export const FINISHES = { Print: 'Print', Embroidery: 'Embroidered', Knit: 'Knitted in' };

const TOP = {
  Chest: { side: 0, size: 24, at: (a) => [0, a.chest + 2] },
  'Left chest': { side: 0, size: 8, at: (a) => [9.5, a.chest + 6] },
  Back: { side: 1, size: 28, at: (a) => [0, a.back + 6] },
  'Left sleeve': { side: 2, size: 7, at: (a) => [0, a.sleeve] },
  'Right sleeve': { side: 3, size: 7, at: (a) => [0, a.sleeve] },
};
export const PLACES = {
  tee: TOP,
  shirt: { 'Left chest': TOP['Left chest'], 'Right chest': { side: 0, size: 8, at: (a) => [-9.5, a.chest + 6] }, Back: TOP.Back, 'Left sleeve': TOP['Left sleeve'], 'Right sleeve': TOP['Right sleeve'] },
  jumper: TOP,
  jacket: { 'Left chest': { ...TOP['Left chest'], at: (a) => [12, a.chest + 5] }, 'Right chest': { side: 0, size: 8, at: (a) => [-12, a.chest + 5] }, Back: TOP.Back, 'Left sleeve': TOP['Left sleeve'], 'Right sleeve': TOP['Right sleeve'] },
  trousers: {
    'Left thigh': { side: 4, size: 9, at: (a) => [a.ring * 0.74, a.thigh] },
    'Right thigh': { side: 4, size: 9, at: (a) => [-a.ring * 0.74, a.thigh] },
    'Back pocket': { side: 5, size: 6, at: (a) => [a.ring * 0.785, a.pocket] },
  },
};
export const GRAPHIC = {
  size: { label: 'Width', min: 1.5, max: 50, step: 0.5, unit: 'cm' },
  x: { label: 'Across', min: -25, max: 25, step: 0.5, unit: 'cm' },
  y: { label: 'Up and down', min: -35, max: 25, step: 0.5, unit: 'cm' },
  turn: { label: 'Turn', min: -180, max: 180, step: 1, unit: '°' },
  cut: { label: 'Remove plain background', min: 0, max: 1, step: 0.01, unit: '' },
};

export const newGraphic = (garment, img, place = Object.keys(PLACES[garment])[0], more = {}) => ({ img, place, finish: 'Print', size: PLACES[garment][place].size, x: 0, y: 0, turn: 0, cut: 0, ...more });

// Read a saved graphic, or return null if it makes no sense here.
export function checkGraphic(garment, g) {
  if (!g || typeof g.img !== 'string' || !Object.hasOwn(PLACES[garment], g.place ?? '')) return null;
  const out = newGraphic(garment, g.img, g.place);
  if (Object.hasOwn(FINISHES, g.finish ?? '')) out.finish = g.finish;
  for (const [k, r] of Object.entries(GRAPHIC)) if (Number.isFinite(g[k])) out[k] = Math.min(r.max, Math.max(r.min, g[k]));
  return out;
}

// Numbers the shader needs for one graphic of a given shape.
export function layout(garment, g, aspect, anchor) {
  const p = PLACES[garment][g.place];
  const [u, v] = p.at(anchor);
  const a = (g.turn / 180) * Math.PI;
  return { rect: [u + g.x, v + g.y, g.size / 2, g.size / 2 / aspect], spin: [Math.cos(a), Math.sin(a)], side: p.side, kind: Object.keys(FINISHES).indexOf(g.finish) };
}
