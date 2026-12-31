import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { GARMENTS } from '../src/garment/specs.js';

const make = (g, fit, more) => ({ ...GARMENTS[g].start, ...GARMENTS[g].fits[fit], ...more });

// Largest radius of the inner layer against the smallest of the outer one,
// in small patches round the body, well inside the jumper's edges.
function poking({ tee, jumper }, hem) {
  const patch = (x, y, z) => `${Math.floor(((Math.atan2(x, z + 1.2) + Math.PI) / (2 * Math.PI)) * 60)},${Math.floor(y)}`;
  const outer = new Map();
  for (let i = 0; i < jumper.positions.length / 3; i++) {
    if (jumper.edge[i * 4 + 3] > -1) continue;
    const [x, y, z] = jumper.positions.subarray(i * 3, i * 3 + 3);
    const k = patch(x, y, z);
    outer.set(k, Math.max(outer.get(k) ?? 0, Math.hypot(x, z + 1.2)));
  }
  let worst = -9;
  const used = new Set(tee.index);
  for (const i of used) {
    const [x, y, z] = tee.positions.subarray(i * 3, i * 3 + 3);
    if (tee.edge[i * 4 + 3] > -1 || y < hem + 0.5 || y > 118) continue;
    const r = outer.get(patch(x, y, z));
    if (r) worst = Math.max(worst, Math.hypot(x, z + 1.2) - r);
  }
  return worst;
}

for (const [name, t, j] of [
  ['regular over regular', make('tee', 'Regular'), make('jumper', 'Regular')],
  ['slim jumper over an oversized tee', make('tee', 'Oversized'), make('jumper', 'Slim')],
  ['chunky oversized jumper', make('tee', 'Regular'), make('jumper', 'Oversized', { fabric: 'Chunky knit', thickness: 0.42 })],
])
  test(`${name}: the tee stays underneath`, () => {
    const { garments } = generate(PRESETS.Masculine, 'fine', { tee: t, jumper: j });
    let hem = Infinity;
    const p = garments.jumper;
    for (let i = 0; i < p.positions.length / 3; i++) if (p.edge[i * 4 + 3] < 0) hem = Math.min(hem, p.positions[i * 3 + 1]);
    const out = poking(garments, hem);
    assert.ok(out < 0.05, `tee pokes out by ${out.toFixed(2)} cm`);
  });

test('a tee underneath makes a slim jumper sit further out', () => {
  const chestWidth = (r) => {
    let w = 0;
    const p = r.garments.jumper;
    for (let i = 0; i < p.positions.length / 3; i++) if (p.edge[i * 4 + 3] < -1 && Math.abs(p.positions[i * 3 + 1] - 126) < 1) w = Math.max(w, p.positions[i * 3 + 2]);
    return w;
  };
  const j = make('jumper', 'Slim');
  const alone = chestWidth(generate(PRESETS.Masculine, 'fine', { jumper: j }));
  const over = chestWidth(generate(PRESETS.Masculine, 'fine', { tee: make('tee', 'Regular'), jumper: j }));
  assert.ok(over > alone + 0.1, `${alone.toFixed(2)} alone, ${over.toFixed(2)} over a tee`);
});

test('every jumper limit and neckline builds', () => {
  const { measures, choices: { neck: { options: necks } } } = GARMENTS.jumper;
  for (const body of Object.values(PRESETS)) {
    for (const [k, m] of Object.entries(measures))
      for (const v of [m.min, m.max]) {
        const { garments: g } = generate(body, 'coarse', { jumper: make('jumper', 'Regular', { [k]: v }) });
        assert.ok(g.jumper.positions.length > 9000 && g.jumper.positions.every(Number.isFinite), `${k} = ${v}`);
      }
    for (const neck of Object.keys(necks)) assert.ok(generate(body, 'coarse', { jumper: make('jumper', 'Regular', { neck, collar: 7 }) }).garments.jumper.index.length);
  }
});
