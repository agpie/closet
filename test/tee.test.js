import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { distanceLookup } from '../src/body/mesher.js';
import { buildBody } from '../src/body/body.js';
import { FABRICS } from '../src/garment/fabrics.js';
import { GARMENTS } from '../src/garment/specs.js';
import { armClearance } from '../src/garment/top.js';

const { start: TEE_DEFAULT, fits: TEE_FITS, measures: TEE_MEASURES } = GARMENTS.tee;

const tee = (more) => ({ ...TEE_DEFAULT, ...more });
const cases = [
  ['regular', PRESETS.Masculine, tee({})],
  ['slim rib', PRESETS.Masculine, tee({ ...TEE_FITS.Slim, fabric: 'Rib', thickness: 0.12 })],
  ['oversized twill', PRESETS.Masculine, tee({ ...TEE_FITS.Oversized, fabric: 'Twill', thickness: 0.12 })],
  ['small V-neck', PRESETS.Feminine, tee({ chest: 46, waist: 39, hem: 48, length: 60, shoulder: 39, sleeve: 17, cuff: 15, neck: 'V', neckDrop: 15 })],
];

for (const [name, body, t] of cases)
  test(`${name}: settled cloth stays outside the body and keeps its length`, () => {
    const { garments: { tee: g } } = generate(body, 'fine', { tee: t });
    assert.ok(g.positions.every(Number.isFinite));
    const b = buildBody({ ...body, armOut: armClearance(t, body) });
    const H = b.params.height;
    const touch = distanceLookup(b.parts, { min: [0, 30, -34], max: [70, H, 38] }, 1);
    let inside = 0;
    let low = Infinity;
    let high = 0;
    for (let i = 0; i < g.positions.length; i += 3) {
      if (touch(g.positions[i], g.positions[i + 1], g.positions[i + 2]) < -0.1) inside++;
      low = Math.min(low, g.positions[i + 1]);
      high = Math.max(high, g.positions[i + 1]);
    }
    assert.ok(inside / (g.positions.length / 3) < 0.001, `${inside} points inside the body`);
    assert.ok(Math.abs(high - low - t.length) < 5, `hangs ${(high - low).toFixed(1)} cm, wanted about ${t.length}`);
  });

test('every tee slider limit builds, on both bodies', () => {
  for (const body of Object.values(PRESETS))
    for (const [k, m] of Object.entries(TEE_MEASURES))
      for (const v of [m.min, m.max]) {
        const { garments: { tee: g } } = generate(body, 'coarse', { tee: tee({ [k]: v }) });
        assert.ok(g.positions.length > 9000 && g.positions.every(Number.isFinite), `${k} = ${v}`);
      }
});

test('spare cloth stays in the garment as folds instead of vanishing', () => {
  const { garments: { tee: g } } = generate(PRESETS.Masculine, 'fine', { tee: tee({ ...TEE_FITS.Oversized }) });
  // Add up the cloth round the hem by walking its outer edge.
  let edge = 0;
  const seen = new Set();
  for (let i = 0; i < g.index.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const [a, b] = [g.index[i + c], g.index[i + ((c + 1) % 3)]];
      const key = Math.min(a, b) + '-' + Math.max(a, b);
      if (seen.has(key) || Math.abs(g.edge[a * 4]) > 0.01 || Math.abs(g.edge[b * 4]) > 0.01) continue;
      seen.add(key);
      const d = [0, 1, 2].map((k) => g.positions[a * 3 + k] - g.positions[b * 3 + k]);
      if (Math.hypot(...d) > 0.15) edge += Math.hypot(...d);
    }
  // Each stretch of hem is counted three times: outside, inside, and the diagonal between.
  assert.ok(edge / 3 > 120 && edge / 3 < 145, `hem measures ${(edge / 3).toFixed(0)} cm of 130`);
});

test('every fabric has a surface and sane limits', () => {
  for (const [name, f] of Object.entries(FABRICS)) assert.ok(f.density[0] < f.density[2] && f.density[2] < f.density[1], name);
});
