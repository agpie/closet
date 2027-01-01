import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { POSES, strike } from '../src/body/pose.js';
import { freshGarment } from '../src/garment/item.js';

const outfit = { tee: freshGarment('tshirt').spec, jumper: freshGarment('knitwear').spec, trousers: freshGarment('jeans').spec, jacket: freshGarment('coat').spec };
const bodies = { ...PRESETS, Broad: { ...PRESETS.Masculine, chest: 125, waist: 115, hip: 118, thigh: 68 }, Small: { ...PRESETS.Feminine, height: 150 } };

for (const [who, body] of Object.entries(bodies))
  test(`${who}: every pose is sound, bare and dressed`, () => {
    for (const clothes of [{}, outfit, { tee: freshGarment('gymtop').spec, trousers: freshGarment('shorts').spec }]) {
      const shape = generate(body, 'coarse', clothes);
      for (const pose of Object.keys(POSES)) {
        const r = strike(shape, pose);
        const meshes = [r.body, ...Object.values(r.garments)];
        let [low, high] = [Infinity, -Infinity];
        for (const m of meshes) {
          assert.ok(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite), `${pose} finite`);
          for (let i = 1; i < m.positions.length; i += 3) {
            low = Math.min(low, m.positions[i]);
            high = Math.max(high, m.positions[i]);
          }
        }
        assert.ok(low > -1.2 && low < 1, `${pose} stands on the floor: ${low.toFixed(2)}`);
        assert.ok(high > body.height - 5 && high < body.height + 2, `${pose} height ${high.toFixed(1)}`);
        // No part may stretch far beyond its settled size.
        for (const [k, g] of Object.entries(r.garments)) {
          const was = shape.garments[k];
          let worst = 0;
          for (let i = 0; i < g.index.length; i += 30) {
            const [a, b] = [g.index[i] * 3, g.index[i + 1] * 3];
            const len = (p) => Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]);
            worst = Math.max(worst, len(g.positions) - len(was.positions));
          }
          assert.ok(worst < 3, `${pose} ${k} stretches by ${worst.toFixed(1)} cm`);
        }
        if (r.outs) assert.ok(r.outs.every((o) => o > 0 && o <= shape.rig.angle + 1e-9));
      }
    }
  });

test('arms come down, and standing straight changes nothing', () => {
  const shape = generate(PRESETS.Masculine, 'coarse', {});
  assert.equal(strike(shape, 'Straight'), shape);
  assert.equal(strike(shape, 'nonsense'), shape);
  const r = strike(shape, 'Relaxed');
  assert.ok(r.outs.every((o) => o < shape.rig.angle - 0.05), r.outs.join());
});
