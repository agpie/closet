// One piece of clothing as plain settings: reading, checking and naming it.
import { nameColour } from '../colours.js';
import { FABRICS } from './fabrics.js';
import { checkGraphic, MOST } from './graphics.js';
import { GARMENTS } from './specs.js';
import { guessType, sizesOf, TYPES } from './types.js';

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
  const item = { ...spec.start, name: '', art: [], photo: null, type: guessType(g, spec.start) };
  if (!old || typeof old !== 'object' || Array.isArray(old)) return item;
  if (spec.fabrics.includes(old.fabric)) Object.assign(item, { fabric: old.fabric }, usual(old.fabric));
  for (const [k, q] of Object.entries({ ...spec.measures, ...surfaceRange(item.fabric) })) item[k] = inRange(old[k], q, item[k]);
  for (const [k, c] of Object.entries(spec.choices ?? {})) if (Object.hasOwn(c.options, old[k] ?? '')) item[k] = old[k];
  if (Array.isArray(old.art)) item.art = old.art.map((a) => checkGraphic(g, a)).filter(Boolean).slice(0, MOST);
  if (typeof old.photo === 'string') item.photo = old.photo;
  if (typeof old.name === 'string') item.name = old.name.slice(0, 60);
  if (/^#[0-9a-f]{6}$/i.test(old.colour)) item.colour = old.colour.toLowerCase();
  item.type = TYPES[old.type]?.kind === g && Object.hasOwn(TYPES, old.type) ? old.type : guessType(g, item);
  return item;
}
// A new piece of a given type, before anything is changed.
export function freshGarment(type) {
  const t = TYPES[type];
  const fabric = t.fabric ?? GARMENTS[t.kind].start.fabric;
  const fit = usualFit(t.kind, t.fit);
  const spec = readGarment(t.kind, { ...GARMENTS[t.kind].start, ...sizesOf(type, fit), fabric, ...usual(fabric), ...t.choices, ...(t.colour && { colour: t.colour }), type });
  return { fit, spec };
}
export const sameItem = (g, a, b) => JSON.stringify(readGarment(g, a)) === JSON.stringify(readGarment(g, b));

// "Navy cable jumper", "Indigo jeans", "White T-shirt"
export function describe(item) {
  const t = TYPES[item.type];
  return [nameColour(item.colour).name, t.plain && item.fabric === t.fabric ? '' : item.fabric.toLowerCase(), t.word].filter(Boolean).join(' ');
}

// ---- What you know about the real thing: price, wears and so on ----
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const text = (v) => (typeof v === 'string' ? v.slice(0, 60) : '');
// `earlier` counts wears from before they were logged by date in `wornOn`.
export function readInfo(old) {
  const o = old && typeof old === 'object' ? old : {};
  return {
    price: Number.isFinite(o.price) && o.price >= 0 ? Math.min(1e6, Math.round(o.price * 100) / 100) : null,
    bought: DAY.test(o.bought) ? o.bought : '',
    brand: text(o.brand),
    size: text(o.size),
    earlier: Number.isFinite(o.earlier) ? Math.min(99999, Math.max(0, Math.round(o.earlier))) : 0,
    wornOn: Array.isArray(o.wornOn) ? [...new Set(o.wornOn.filter((d) => DAY.test(d)))].sort() : [],
  };
}
export const wears = (info) => info.earlier + info.wornOn.length;
export function setWears(info, n) {
  const want = Math.min(99999, Math.max(0, Math.round(n) || 0));
  // Fewer than are logged: forget the oldest dates.
  const wornOn = want ? info.wornOn.slice(-want) : [];
  return { ...info, wornOn, earlier: want - wornOn.length };
}
export const wornOnDay = (info, day, on = true) => ({ ...info, wornOn: on ? [...new Set([...info.wornOn, day])].sort() : info.wornOn.filter((d) => d !== day) });
export const costPerWear = (info) => (info.price === null || !wears(info) ? null : info.price / wears(info));
// Another one like it: same shop and price, none of the history.
export const infoForCopy = (info) => ({ ...readInfo(info), bought: '', earlier: 0, wornOn: [] });
