// One piece of clothing as plain settings: reading, checking and naming it.
import { nameColour } from '../colours.js';
import { FABRICS } from './fabrics.js';
import { checkGraphic, MOST } from './graphics.js';
import { GARMENTS } from './specs.js';

export const inRange = (v, r, def) => (Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : def);
export const surfaceRange = (fabric) => ({
  density: { label: `${FABRICS[fabric].unit[0].toUpperCase()}${FABRICS[fabric].unit.slice(1)} per cm`, min: FABRICS[fabric].density[0], max: FABRICS[fabric].density[1], step: 0.1 },
  thickness: { label: 'Thickness', min: 0.05, max: 0.35, step: 0.01 },
  fuzz: { label: 'Softness', min: 0, max: 1, step: 0.01 },
  heather: { label: FABRICS[fabric].denim ? 'Fading' : 'Marl', min: 0, max: 1, step: 0.01 },
});
// The settings a fabric starts with.
export const usual = (fabric) => ({ density: FABRICS[fabric].density[2], thickness: FABRICS[fabric].thickness, fuzz: FABRICS[fabric].fuzz, heather: FABRICS[fabric].denim ? 0.3 : 0 });
export const usualFit = (g, fit) => (Object.hasOwn(GARMENTS[g].fits, fit ?? '') ? fit : GARMENTS[g].usualFit ?? 'Regular');

// Read settings from anywhere (this browser, a backup file), keeping only what
// makes sense. The same item always comes out the same, so two can be compared.
export function readGarment(g, old) {
  const spec = GARMENTS[g];
  const item = { ...spec.start, name: '', art: [], photo: null };
  if (!old || typeof old !== 'object' || Array.isArray(old)) return item;
  if (spec.fabrics.includes(old.fabric)) Object.assign(item, { fabric: old.fabric }, usual(old.fabric));
  for (const [k, q] of Object.entries({ ...spec.measures, ...surfaceRange(item.fabric) })) item[k] = inRange(old[k], q, item[k]);
  for (const [k, c] of Object.entries(spec.choices ?? {})) if (Object.hasOwn(c.options, old[k] ?? '')) item[k] = old[k];
  if (Array.isArray(old.art)) item.art = old.art.map((a) => checkGraphic(g, a)).filter(Boolean).slice(0, MOST);
  if (typeof old.photo === 'string') item.photo = old.photo;
  if (typeof old.name === 'string') item.name = old.name.slice(0, 60);
  if (/^#[0-9a-f]{6}$/i.test(old.colour)) item.colour = old.colour.toLowerCase();
  return item;
}
export const sameItem = (g, a, b) => JSON.stringify(readGarment(g, a)) === JSON.stringify(readGarment(g, b));

// "Navy cable jumper", "Indigo jeans", "White tee"
export function describe(g, item) {
  const colour = nameColour(item.colour).name;
  if (g === 'trousers' && item.fabric === 'Denim') return `${colour} jeans`;
  const plain = { tee: 'Jersey' }[g] === item.fabric;
  return `${colour} ${plain ? '' : `${item.fabric.toLowerCase()} `}${GARMENTS[g].label.toLowerCase()}`;
}
