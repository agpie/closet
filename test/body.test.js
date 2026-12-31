import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBody, MEASURES, PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';

const TAPED = ['neck', 'chest', 'waist', 'hip', 'thigh'];
const bodies = {
  ...PRESETS,
  slim: { ...PRESETS.Masculine, height: 188, chest: 88, waist: 70, hip: 88, thigh: 48, neck: 35, inseam: 90 },
  large: { ...PRESETS.Masculine, chest: 125, waist: 120, hip: 122, thigh: 70, neck: 45 },
  curvy: { ...PRESETS.Feminine, chest: 112, waist: 92, hip: 122, thigh: 70 },
  thighs: { ...PRESETS.Feminine, hip: 106, thigh: 66 },
  petite: { ...PRESETS.Feminine, height: 150, chest: 78, waist: 60, hip: 84, thigh: 47, neck: 29, shoulder: 35, arm: 50, inseam: 66 },
};

for (const [name, p] of Object.entries(bodies)) {
  test(`${name}: a tape round the body reads the requested size`, () => {
    const { tape, inseam } = buildBody(p);
    assert.ok(Math.abs(inseam - p.inseam) < 0.5, `inseam: wanted ${p.inseam}, got ${inseam.toFixed(2)}`);
    for (const k of TAPED) assert.ok(Math.abs(tape[k].length - p[k]) < 0.5, `${k}: wanted ${p[k]}, got ${tape[k].length.toFixed(2)}`);
  });

  test(`${name}: the mesh is closed, the right height and faces outwards`, () => {
    const { body } = generate(p, 'coarse');
    const { positions: v, index: t } = body;
    let top = 0;
    for (let i = 1; i < v.length; i += 3) top = Math.max(top, v[i]);
    assert.ok(Math.abs(top - p.height) < 0.7, `height ${top.toFixed(1)}`);
    const edges = new Map();
    let volume = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) edges.set(`${x},${y}`, (edges.get(`${x},${y}`) ?? 0) + 1);
      const [A, B, C] = [a * 3, b * 3, c * 3];
      volume += (v[A] * (v[B + 1] * v[C + 2] - v[B + 2] * v[C + 1]) + v[A + 1] * (v[B + 2] * v[C] - v[B] * v[C + 2]) + v[A + 2] * (v[B] * v[C + 1] - v[B + 1] * v[C])) / 6;
    }
    const open = [...edges.keys()].filter((e) => !edges.has(e.split(',').reverse().join(','))).length;
    assert.equal(open, 0, `${open} open edges`);
    assert.ok(volume > 25000 && volume < 160000, `volume ${(volume / 1000).toFixed(1)} litres`);
  });
}

test('every slider limit still builds without broken numbers', () => {
  for (const [k, m] of Object.entries(MEASURES))
    for (const v of [m.min, m.max]) {
      const { body } = generate({ ...PRESETS.Masculine, [k]: v }, 'coarse');
      const { inseam, params } = buildBody({ ...PRESETS.Masculine, [k]: v });
      const want = Math.min(params.height * 0.51, Math.max(params.height * 0.4, params.inseam));
      assert.ok(Math.abs(inseam - want) < 0.6, `${k} = ${v}: inseam ${inseam.toFixed(1)}, wanted ${want.toFixed(1)}`);
      assert.ok(body.positions.length > 9000 && body.positions.every(Number.isFinite), `${k} = ${v}`);
    }
});
