import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/body/body.js';
import { generate } from '../src/body/generate.js';
import { strike } from '../src/body/pose.js';
import { freshGarment, readGarment } from '../src/garment/item.js';
import { layerOrder } from '../src/garment/order.js';
import { TYPES } from '../src/garment/types.js';

const of = (type, more) => ({ ...freshGarment(type).spec, ...more });
const sew = (clothes, who = 'Masculine') => generate(PRESETS[who], 'quick', clothes).garments;
const sound = (g, why) => {
  const n = g.positions.length / 3;
  for (const k of ['positions', 'normals', 'flat', 'tube', 'edge', 'trim']) assert.ok(g[k].every(Number.isFinite), `${why}: ${k}`);
  for (const [k, size] of [['normals', 3], ['flat', 2], ['tube', 2], ['edge', 4], ['trim', 4]]) assert.equal(g[k].length, n * size, `${why}: ${k}`);
  assert.ok(g.index.length > 1000 && g.index.every((i) => i < n), `${why}: index`);
};
const highest = (g, keep = () => true) => {
  let top = -Infinity;
  for (let i = 0; i < g.positions.length; i += 3) if (keep(g.positions[i], g.positions[i + 1], g.positions[i + 2])) top = Math.max(top, g.positions[i + 1]);
  return top;
};

test('every type can be made, on two bodies, and posed', () => {
  for (const type of Object.keys(TYPES))
    for (const who of ['Masculine', 'Feminine']) {
      const shape = generate(PRESETS[who], 'quick', { [TYPES[type].kind]: of(type) });
      const g = shape.garments[TYPES[type].kind];
      sound(g, `${type} ${who}`);
      assert.ok(strike(shape, 'Walking').garments[TYPES[type].kind].positions.every(Number.isFinite), type);
    }
});

test('a front that is done up has no gap below where it parts', () => {
  const across = (g, y) => {
    let near = Infinity;
    for (let i = 0; i < g.positions.length; i += 3) if (g.positions[i + 2] > 0 && Math.abs(g.positions[i + 1] - y) < 1.5) near = Math.min(near, Math.abs(g.positions[i]));
    return near;
  };
  for (const [kind, type, y] of [['shirt', 'shirt', 100], ['jacket', 'ziphoodie', 100], ['jacket', 'coat', 75], ['jacket', 'jacket', 100]]) {
    assert.ok(across(sew({ [kind]: of(type, { done: 'Closed' }) })[kind], y) < 0.8, `${type} closed`);
    assert.ok(across(sew({ [kind]: of(type, { done: 'Open' }) })[kind], y) > 1.2, `${type} open`);
  }
});

test('shirts button up the middle, polos only at the top', () => {
  const shirt = sew({ shirt: of('shirt') }).shirt.buttons;
  const polo = sew({ shirt: of('polo') }).shirt.buttons;
  assert.ok(shirt.length >= 5 && polo.length === 2);
  for (const b of [...shirt, ...polo]) assert.ok(Math.abs(b.at[0]) < 1.2);
  assert.ok(Math.min(...polo.map((b) => b.at[1])) > Math.min(...shirt.map((b) => b.at[1])) + 20);
});

test('a shirt goes under a jumper with its collar showing', () => {
  assert.deepEqual(layerOrder({ jumper: of('knitwear'), shirt: of('shirt'), tee: of('tshirt') }).order, ['tee', 'shirt', 'jumper']);
  const g = sew({ shirt: of('shirt'), jumper: of('knitwear') });
  const front = (x, y, z) => z > 0;
  assert.ok(highest(g.shirt, front) > highest(g.jumper, front) + 1.5);
});

test('sleeveless tops leave the arms bare', () => {
  const wide = (g) => g.positions.reduce((m, v, i) => (i % 3 ? m : Math.max(m, Math.abs(v))), 0);
  assert.ok(wide(sew({ tee: of('vest') }).tee) < wide(sew({ tee: of('tshirt') }).tee) - 6);
});

test('a hood lies outside a jacket worn over it', () => {
  const g = sew({ jumper: of('hoodie'), jacket: of('jacket') });
  const back = (m) => {
    let far = 0;
    for (let i = 0; i < m.positions.length; i += 3) if (Math.abs(m.positions[i]) < 4 && Math.abs(m.positions[i + 1] - 138) < 4) far = Math.min(far, m.positions[i + 2]);
    return far;
  };
  assert.ok(back(g.jumper) < back(g.jacket) - 0.2, `${back(g.jumper)} ${back(g.jacket)}`);
});

test('elastic waists have no belt loops or button, and ribbed ankles draw in', () => {
  const g = sew({ trousers: of('sweatpants') }).trousers;
  assert.ok(!g.buttons?.length);
  assert.ok(g.rib > 0);
});

test('clothes saved before these details read as they were', () => {
  const old = (kind, drop) => {
    const s = { ...readGarment(kind, null) };
    drop.forEach((k) => delete s[k]);
    return readGarment(kind, s);
  };
  assert.equal(old('tee', ['arms', 'pockets', 'armhole']).arms, 'Short');
  assert.equal(old('jacket', ['done']).done, 'Open');
  assert.equal(old('trousers', ['band', 'cuffRib']).band, 'Loops');
});
