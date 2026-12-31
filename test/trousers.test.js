import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { layerOrder } from '../src/garment/order.js';
import { GARMENTS } from '../src/garment/specs.js';

const make = (g, more = {}) => ({ ...GARMENTS[g].start, ...more });
const bounds = (g, keep = () => true) => {
  let [lo, hi] = [Infinity, -Infinity];
  for (const i of new Set(g.index)) {
    if (!keep(i)) continue;
    lo = Math.min(lo, g.positions[i * 3 + 1]);
    hi = Math.max(hi, g.positions[i * 3 + 1]);
  }
  return [lo, hi];
};

test('tucking decides what goes under what', () => {
  const [tee, jumper, trousers] = ['tee', 'jumper', 'trousers'].map((g) => make(g));
  assert.deepEqual(layerOrder({ tee, jumper, trousers }).order, ['trousers', 'tee', 'jumper']);
  assert.deepEqual(layerOrder({ tee: { ...tee, tucked: true }, jumper, trousers }).order, ['tee', 'trousers', 'jumper']);
  assert.deepEqual(layerOrder({ tee, jumper: { ...jumper, tucked: true }, trousers }).order, ['tee', 'jumper', 'trousers']);
  assert.deepEqual(layerOrder({ tee: { ...tee, tucked: true }, jumper }).order, ['tee', 'jumper']);
});

for (const [name, fit] of Object.entries(GARMENTS.trousers.fits))
  test(`${name} trousers reach from waist to ankle in two separate legs`, () => {
    const { garments: { trousers: g } } = generate(PRESETS.Masculine, 'fine', { trousers: make('trousers', fit) });
    assert.ok(g.positions.every(Number.isFinite));
    const [lo, hi] = bounds(g);
    assert.ok(lo > 0.5 && lo < 12, `hem at ${lo.toFixed(1)}`);
    assert.ok(hi > 95 && hi < 115, `waist at ${hi.toFixed(1)}`);
    // No cloth may bridge the gap between the legs below the knee.
    for (let i = 0; i < g.index.length; i += 3) {
      const t = [0, 1, 2].map((c) => g.index[i + c]);
      if (t.some((v) => g.positions[v * 3 + 1] > 45)) continue;
      const xs = t.map((v) => Math.sign(g.positions[v * 3]));
      assert.ok(xs[0] === xs[1] && xs[1] === xs[2], 'the legs are joined');
    }
  });

test('a tucked tee ends at the waistband and an untucked one covers it', () => {
  const trousers = make('trousers');
  const waist = (r) => bounds(r.garments.trousers)[1];
  const tucked = generate(PRESETS.Masculine, 'fine', { trousers, tee: make('tee', { tucked: true }) });
  const loose = generate(PRESETS.Masculine, 'fine', { trousers, tee: make('tee') });
  const body = (r) => bounds(r.garments.tee, (i) => r.garments.tee.edge[i * 4 + 3] < 0)[0];
  assert.ok(body(tucked) > waist(tucked) - 7, 'tucked tee shows below the waistband');
  assert.ok(body(loose) < waist(tucked) - 15, 'untucked tee stops too high');
  assert.ok(!loose.garments.trousers.buttons, 'the button should be hidden under a loose tee');
  assert.ok(tucked.garments.trousers.buttons, 'the button should show with a tucked tee');
});

test('every trouser limit builds on both bodies', () => {
  for (const body of Object.values(PRESETS))
    for (const [k, m] of Object.entries(GARMENTS.trousers.measures))
      for (const v of [m.min, m.max]) {
        const { garments: { trousers: g } } = generate(body, 'coarse', { trousers: make('trousers', { [k]: v }) });
        assert.ok(g.positions.length > 9000 && g.positions.every(Number.isFinite), `${k} = ${v}`);
      }
});
