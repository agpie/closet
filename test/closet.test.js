import test from 'node:test';
import assert from 'node:assert/strict';
import { nameColour } from '../src/colours.js';
import { costPerWear, describe, infoForCopy, readGarment, readInfo, sameItem, setWears, usualFit, wears, wornOnDay } from '../src/garment/item.js';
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
