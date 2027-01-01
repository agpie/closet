import test from 'node:test';
import assert from 'node:assert/strict';
import { nameColour } from '../src/colours.js';
import { costPerWear, describe, freshGarment, infoForCopy, readGarment, readInfo, sameItem, setWears, usualFit, wears, wornOnDay } from '../src/garment/item.js';
import { layerOrder } from '../src/garment/order.js';
import { GARMENTS } from '../src/garment/specs.js';
import { CATEGORIES, TYPES } from '../src/garment/types.js';
import { generate, pieceKeys, sewOne } from '../src/body/generate.js';
import { PRESETS } from '../src/body/body.js';

test('reading a garment twice gives the same garment', () => {
  for (const g of Object.keys(GARMENTS)) {
    const once = readGarment(g, { ...GARMENTS[g].start, worn: true, tucked: true, item: 'x' });
    assert.deepEqual(readGarment(g, once), once);
    assert.deepEqual(readGarment(g, JSON.parse(JSON.stringify(once))), once);
    assert.ok(!('worn' in once) && !('item' in once));
  }
});

test('damaged settings fall back to something wearable', () => {
  for (const g of Object.keys(GARMENTS)) {
    const start = readGarment(g, null);
    for (const bad of [undefined, 7, 'x', [], { fabric: 'constructor', colour: 'red', art: 'no', name: 4 }]) assert.deepEqual(readGarment(g, bad), start);
    const k = Object.keys(GARMENTS[g].measures)[0];
    assert.equal(readGarment(g, { ...start, [k]: 1e9 })[k], GARMENTS[g].measures[k].max);
    assert.equal(usualFit(g, 'toString'), usualFit(g));
  }
});

test('only real changes count as changes', () => {
  const a = readGarment('tee', null);
  assert.ok(sameItem('tee', a, { ...a, worn: false, tucked: true, item: 'id' }));
  assert.ok(!sameItem('tee', a, { ...a, colour: '#123456' }));
  assert.ok(!sameItem('tee', a, { ...a, name: 'Favourite' }));
});

test('colours and clothes get sensible names', () => {
  for (const [hex, group] of [['#ffffff', 'White'], ['#000000', 'Black'], ['#808080', 'Grey'], ['#1f2a44', 'Blue'], ['#cc2222', 'Red'], ['#6b4a2f', 'Brown'], ['#f2d23c', 'Yellow'], ['#2f7a3f', 'Green']]) assert.equal(nameColour(hex).group, group, hex);
  assert.equal(describe({ ...readGarment('tee', null), colour: '#ffffff' }), 'White T-shirt');
  assert.match(describe({ ...readGarment('trousers', null), colour: '#2b3d5c' }), /^Indigo jeans$/);
  assert.equal(describe({ ...readGarment('jumper', null), fabric: 'Cable' }), 'Navy cable jumper');
});

test('wears can be logged by day or typed in', () => {
  let info = readInfo({ price: 40, wornOn: ['2026-12-30', 'junk', '2026-12-30'], earlier: 3 });
  assert.equal(wears(info), 4);
  assert.equal(costPerWear(info), 10);
  info = wornOnDay(wornOnDay(info, '2026-12-31'), '2026-12-31');
  assert.equal(wears(info), 5);
  assert.equal(wears(wornOnDay(info, '2026-12-31', false)), 4);
  for (const n of [0, 1, 2, 9]) assert.equal(wears(setWears(info, n)), n);
  assert.deepEqual(setWears(info, 1).wornOn, ['2026-12-31']);
  assert.equal(wears(setWears(info, NaN)), 0);
  assert.equal(costPerWear(readInfo({ price: 40 })), null);
});

test('details survive a backup, and a copy starts unworn', () => {
  const info = readInfo({ price: 19.99, bought: '2026-02-01', brand: 'Shop', size: 'M', earlier: 2, wornOn: ['2026-12-31'] });
  assert.deepEqual(readInfo(JSON.parse(JSON.stringify(info))), info);
  assert.equal(wears(infoForCopy(info)), 0);
  assert.equal(infoForCopy(info).price, 19.99);
  assert.deepEqual(readInfo({ price: -1, bought: 'soon', brand: 5, wornOn: 'x' }), readInfo(null));
});

test('every type starts as a valid piece and keeps its type', () => {
  for (const [type, t] of Object.entries(TYPES)) {
    assert.ok(CATEGORIES.includes(t.category) && GARMENTS[t.kind], type);
    const { spec } = freshGarment(type);
    assert.equal(spec.type, type);
    assert.deepEqual(readGarment(t.kind, spec), spec, type);
    for (const [k, v] of Object.entries(t.choices ?? {})) assert.equal(spec[k], v, `${type} ${k}`);
  }
  // Clothes from before there were types still get one, and never one from another blank.
  assert.equal(readGarment('trousers', { fabric: 'Denim' }).type, 'jeans');
  assert.equal(readGarment('tee', { type: 'jeans' }).type, 'tshirt');
});

test('two of a kind can be worn, in any order within tops', () => {
  const on = { tee: {}, tee2: {}, jumper: {}, trousers: {}, jacket: {}, jacket2: {} };
  assert.deepEqual(layerOrder(on).order, ['trousers', 'tee', 'tee2', 'jumper', 'jacket', 'jacket2']);
  assert.deepEqual(layerOrder({ ...on, tee: { layer: 25, tucked: true } }), { order: ['tee2', 'jumper', 'tee', 'trousers', 'jacket', 'jacket2'], tucked: ['tee2', 'jumper', 'tee'] });
});

test('garments settled side by side match a whole outfit', () => {
  const clothes = { tee: { ...freshGarment('tshirt').spec, tucked: true }, tee2: freshGarment('gymtop').spec, trousers: freshGarment('shorts').spec };
  const P = PRESETS.Feminine;
  const whole = generate(P, 'coarse', clothes);
  const pieces = Object.fromEntries(pieceKeys(P, clothes).map(({ slot }) => [slot, sewOne(P, 'coarse', clothes, slot)]));
  const again = generate(P, 'coarse', clothes, pieces);
  for (const k of Object.keys(clothes)) {
    const [a, b] = [whole.garments[k], again.garments[k]];
    assert.equal(a.index.length, b.index.length);
    for (let i = 0; i < a.index.length; i += 37) assert.ok(Math.abs(a.positions[a.index[i] * 3] - b.positions[b.index[i] * 3]) < 1e-3, k);
  }
  const key = (c) => pieceKeys(P, c).find((q) => q.slot === 'tee2').key;
  assert.equal(key(clothes), key({ ...clothes, tee2: { ...clothes.tee2, colour: '#ff0000' } }), 'colour changes no shape');
  assert.notEqual(key(clothes), key({ ...clothes, tee: { ...clothes.tee, chest: 60 } }), 'what is beneath does');
});
