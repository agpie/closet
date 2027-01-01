import test from 'node:test';
import assert from 'node:assert/strict';
import { hang, HANGER } from '../src/garment/hang.js';
import { GARMENTS } from '../src/garment/specs.js';

function check(kind, spec, why) {
  const g = hang(kind, spec, why);
  const count = g.positions.length / 3;
  assert.equal(g.normals.length, count * 3, why);
  assert.equal(g.uvs.length, count * 2, why);
  assert.equal(g.shade.length, count, why);
  for (const list of [g.positions, g.normals, g.uvs, g.shade]) assert.ok(list.every(Number.isFinite), `${why}: not a number`);
  for (let i = 0; i < count; i++) {
    const n = Math.hypot(g.normals[i * 3], g.normals[i * 3 + 1], g.normals[i * 3 + 2]);
    assert.ok(Math.abs(n - 1) < 1e-4, `${why}: normal length ${n}`);
  }
  assert.equal(g.index.length % 3, 0);
  assert.ok(g.index.every((i) => i < count), `${why}: index out of range`);
  assert.ok(g.index.length / 3 <= 4000, `${why}: ${g.index.length / 3} triangles`);
  // Hangs below the bar, about as far as the garment is long.
  // Long sleeves on a short body reach lower than the hem does.
  const long = kind === 'jumper' || kind === 'jacket';
  const expected = kind === 'trousers' ? -HANGER.trouserBar + (spec.rise + spec.inseam) / 2 : -HANGER.wood + Math.max(spec.length, long ? spec.sleeve + 10 : 0);
  assert.ok(Math.abs(g.drop - expected) < (kind === 'trousers' ? 8 : 12), `${why}: drop ${g.drop}, expected about ${expected}`);
  assert.ok(g.max[1] < 1, `${why}: above the bar`);
  assert.ok(g.width > 8 && g.width < 130, `${why}: width ${g.width}`);
  assert.ok(g.thick > 1 && g.thick < 16, `${why}: thickness ${g.thick}`);
  for (const b of g.buttons) assert.ok([...b.at, b.size].every(Number.isFinite), why);
  for (const line of g.zip) assert.ok(line.flat().every(Number.isFinite), why);
}

// Every combination of the choices a kind offers.
const choices = (g) => Object.entries(g.choices ?? {}).reduce((list, [k, c]) => list.flatMap((o) => Object.keys(c.options).map((v) => ({ ...o, [k]: v }))), [{}]);

for (const [kind, g] of Object.entries(GARMENTS)) {
  test(`${kind} hangs in every fit, option and fabric`, () => {
    for (const [fit, sizes] of Object.entries(g.fits))
      for (const choice of choices(g)) check(kind, { ...g.start, ...sizes, ...choice }, `${kind} ${fit} ${Object.values(choice)}`);
    for (const fabric of g.fabrics) check(kind, { ...g.start, fabric, thickness: 0.35 }, `${kind} ${fabric}`);
  });

  test(`${kind} survives the least and most of every measure`, () => {
    for (const choice of choices(g)) {
      for (const [k, m] of Object.entries(g.measures)) for (const v of [m.min, m.max]) check(kind, { ...g.start, ...choice, [k]: v }, `${kind} ${k}=${v}`);
      for (const end of ['min', 'max']) check(kind, { ...g.start, ...choice, ...Object.fromEntries(Object.entries(g.measures).map(([k, m]) => [k, m[end]])) }, `${kind} all ${end}`);
    }
  });
}

test('the same item always hangs the same way, and neighbours differ', () => {
  const a = hang('tee', GARMENTS.tee.start, 'a');
  assert.deepEqual(hang('tee', GARMENTS.tee.start, 'a').positions, a.positions);
  assert.notDeepEqual(hang('tee', GARMENTS.tee.start, 'b').positions, a.positions);
});
