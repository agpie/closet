import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { checkGraphic, layout, newGraphic, PLACES } from '../src/garment/graphics.js';
import { GARMENTS } from '../src/garment/specs.js';
import { clearBackground } from '../src/images.js';

test('clearing a background keeps the same colour inside the design', () => {
  const [w, h] = [20, 20];
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const paint = (x, y, c) => data.set([...c, 255], (y * w + x) * 4);
  // A black ring with a white middle on a white background.
  for (let y = 4; y < 16; y++) for (let x = 4; x < 16; x++) if (x < 6 || x > 13 || y < 6 || y > 13) paint(x, y, [0, 0, 0]);
  clearBackground({ width: w, height: h, data }, 0.2);
  const alpha = (x, y) => data[(y * w + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(4, 4), 255);
  assert.equal(alpha(10, 10), 255);
});

test('saved graphics are checked before use', () => {
  assert.equal(checkGraphic('tee', { img: 'a', place: 'Moon' }), null);
  assert.equal(checkGraphic('tee', { place: 'Chest' }), null);
  const g = checkGraphic('tee', { img: 'a', place: 'Back', size: 900, turn: 'x', finish: 'Knit' });
  assert.deepEqual([g.size, g.turn, g.finish], [50, 0, 'Knit']);
});

test('every place lands on its garment, at the size asked for', () => {
  for (const g of Object.keys(PLACES)) {
    const { garments } = generate(PRESETS.Masculine, 'fine', { [g]: GARMENTS[g].start });
    const s = garments[g];
    for (const place of Object.keys(PLACES[g])) {
      const l = layout(g, newGraphic(g, 'x', place), 1, s.anchor);
      const [u, v, half] = l.rect;
      let [near, lo, hi] = [0, Infinity, -Infinity];
      for (const i of new Set(s.index)) {
        const tube = s.edge[i * 4 + 3] > 0;
        const lr = s.trim[i * 4];
        let p = null;
        if (l.side === 0 || l.side === 4) p = tube ? null : [s.flat[i * 2], s.flat[i * 2 + 1]];
        else if (l.side === 1) p = tube ? null : [s.flat[i * 2] - (Math.sign(s.flat[i * 2]) * s.anchor.girth) / 2, s.flat[i * 2 + 1]];
        else if (l.side < 4) p = tube && l.side === 2 === lr > 0 ? [-s.tube[i * 2], s.tube[i * 2 + 1]] : null;
        else p = tube ? [-s.tube[i * 2], s.tube[i * 2 + 1]] : null;
        if (!p || Math.abs(p[0] - u) > half || Math.abs(p[1] - v) > half) continue;
        near++;
        if (l.side < 2 && Math.abs(p[1] - v) < 1) [lo, hi] = [Math.min(lo, s.positions[i * 3]), Math.max(hi, s.positions[i * 3])];
      }
      assert.ok(near > 60, `${g} ${place}: only ${near} points`);
      // A 24 cm chest print should span close to 24 cm on the body.
      if (place === 'Chest') assert.ok(hi - lo > 19 && hi - lo < 25, `${g} ${place} spans ${(hi - lo).toFixed(1)} cm`);
    }
  }
});
