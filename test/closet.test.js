import test from 'node:test';
import assert from 'node:assert/strict';
import { nameColour } from '../src/colours.js';
import { describe, readGarment, sameItem, usualFit } from '../src/garment/item.js';
import { GARMENTS } from '../src/garment/specs.js';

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
  assert.equal(describe('tee', { ...readGarment('tee', null), fabric: 'Jersey', colour: '#ffffff' }), 'White tee');
  assert.match(describe('trousers', { ...readGarment('trousers', null), fabric: 'Denim', colour: '#2b3d5c' }), /^Indigo jeans$/);
});
