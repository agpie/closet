import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { GARMENTS } from '../src/garment/specs.js';

const make = (g, more = {}) => ({ ...GARMENTS[g].start, ...more });

for (const neck of Object.keys(GARMENTS.jacket.choices.neck.options))
  test(`${neck} jacket hangs open down the whole front`, () => {
    const { garments: { jacket: g } } = generate(PRESETS.Masculine, 'fine', { jacket: make('jacket', { neck, open: 14 }) });
    assert.ok(g.positions.every(Number.isFinite));
    // Nothing may bridge the middle at the front.
    for (let i = 0; i < g.index.length; i += 3) {
      const t = [0, 1, 2].map((c) => g.index[i + c]);
      if (t.some((v) => g.positions[v * 3 + 2] < 3)) continue;
      const s = t.map((v) => Math.sign(g.positions[v * 3]));
      assert.ok(s[0] === s[1] && s[1] === s[2], 'the front is joined');
    }
    assert.equal(g.buttons.length, { Lapel: 2 }[neck] ?? g.buttons.length);
    assert.ok(g.buttons.length >= 2);
  });

test('what is worn beneath shows through the open front, all the way down', () => {
  const { garments: g } = generate(PRESETS.Masculine, 'fine', { tee: make('tee'), jumper: make('jumper'), trousers: make('trousers'), jacket: make('jacket', { neck: 'Lapel', open: 14 }) });
  const p = g.jumper;
  const seen = new Set();
  for (const v of new Set(p.index)) if (Math.abs(p.positions[v * 3]) < 1 && p.positions[v * 3 + 2] > 5) seen.add(Math.floor(p.positions[v * 3 + 1]));
  for (let y = 86; y < 134; y++) assert.ok(seen.has(y), `nothing at ${y} cm`);
});

test('a zip has no buttons, and every limit builds', () => {
  assert.equal(generate(PRESETS.Masculine, 'coarse', { jacket: make('jacket', { closure: 'Zip' }) }).garments.jacket.buttons.length, 0);
  for (const body of Object.values(PRESETS))
    for (const [k, m] of Object.entries(GARMENTS.jacket.measures))
      for (const v of [m.min, m.max])
        for (const neck of k === 'collar' || k === 'open' ? ['Shirt', 'Lapel', 'Stand'] : ['Lapel']) {
          const { garments: { jacket: g } } = generate(body, 'coarse', { jacket: make('jacket', { [k]: v, neck }) });
          assert.ok(g.positions.length > 9000 && g.positions.every(Number.isFinite), `${neck}: ${k} = ${v}`);
        }
});
