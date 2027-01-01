import test from 'node:test';
import assert from 'node:assert/strict';
import { freshGarment } from '../src/garment/item.js';
import { TYPES } from '../src/garment/types.js';
import { closeness, fitsPalette, harmony, MOODS, places, shuffle, suggestColour } from '../src/shuffle.js';

// The same numbers every time.
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const C = { white: '#f1efe9', black: '#1d1d1f', grey: '#8d8f92', navy: '#26324a', blue: '#2f62b0', orange: '#dd7a2c', rust: '#9c4a2f', olive: '#5c5f3e', pink: '#d4478a', green: '#3f8a4c', tan: '#b9a27c', brown: '#6b4836' };
let n = 0;
const piece = (type, colour) => ({ id: `${type}-${colour}-${n++}`, kind: TYPES[type].kind, spec: { ...freshGarment(type).spec, colour: C[colour] } });
const closet = () => {
  n = 0;
  return [
    ...['white', 'black', 'orange', 'blue', 'pink', 'green'].map((c) => piece('tshirt', c)),
    ...['navy', 'grey', 'rust', 'white'].map((c) => piece('knitwear', c)),
    ...['navy', 'blue', 'black'].map((c) => piece('jeans', c)),
    piece('trousers', 'tan'), piece('shorts', 'navy'), piece('jacket', 'olive'), piece('coat', 'tan'), piece('bomber', 'orange'),
    piece('blazer', 'navy'), piece('suitjacket', 'grey'), piece('suittrousers', 'grey'), piece('gymtop', 'black'), piece('pyjamatop', 'blue'), piece('shirt', 'blue'), piece('dressshirt', 'white'), piece('hoodie', 'grey'), piece('ziphoodie', 'black'), piece('sweatpants', 'grey'), piece('gymshorts', 'black'),
  ];
};

test('colours belong to the palette people would say they do', () => {
  for (const [a, b] of [['navy', 'blue'], ['rust', 'orange'], ['white', 'white']]) assert.ok(closeness(C[a], C[b]) > 0.4, `${a} is ${b}: ${closeness(C[a], C[b]).toFixed(2)}`);
  for (const [a, b] of [['brown', 'orange'], ['orange', 'blue'], ['green', 'orange'], ['black', 'white'], ['grey', 'white'], ['pink', 'orange'], ['white', 'blue'], ['black', 'blue'], ['olive', 'blue']]) assert.ok(closeness(C[a], C[b]) < 0.35, `${a} is not ${b}: ${closeness(C[a], C[b]).toFixed(2)}`);
});

test('harmony prefers what people would', () => {
  const h = (...c) => harmony(c.map((k) => C[k]));
  assert.ok(h('white', 'navy', 'rust') > h('pink', 'green', 'orange'));
  assert.ok(h('white', 'black') > h('pink', 'green'));
});

test('every shuffle is a whole outfit that suits its mood', () => {
  const clothes = closet();
  for (const mood of Object.keys(MOODS))
    for (let s = 1; s <= 80; s++) {
      const { picks } = shuffle({ clothes, mood, rand: dice(s * 97) });
      const kinds = picks.map((r) => r.kind);
      assert.equal(kinds.filter((k) => k === 'trousers').length, 1, mood);
      assert.ok(kinds.some((k) => ['tee', 'shirt', 'jumper'].includes(k)), mood);
      assert.equal(new Set(picks).size, picks.length);
      assert.equal(Object.keys(places(picks)).length, picks.length, 'everything has a place');
      const types = picks.map((r) => r.spec.type);
      if (mood === 'Gym') assert.ok(types.every((t) => ['gymtop', 'hoodie', 'ziphoodie', 'sweatpants', 'gymshorts'].includes(t)), types.join());
      if (mood !== 'Smart') assert.ok(!types.includes('suitjacket'));
      assert.ok(!(types.includes('shorts') && types.includes('coat')), 'no coat with shorts');
    }
});

test('locked pieces stay and are not picked twice', () => {
  const clothes = closet();
  const locked = [clothes.find((r) => r.spec.type === 'jacket'), clothes.find((r) => r.spec.type === 'jeans')];
  for (let s = 1; s <= 60; s++) {
    const { picks } = shuffle({ clothes, locked, rand: dice(s * 31) });
    assert.ok(picks.every((r) => !locked.includes(r) && r.kind !== 'trousers' && r.kind !== 'jacket'));
  }
  const top = clothes[0];
  for (let s = 1; s <= 40; s++) assert.ok(shuffle({ clothes, locked: [top], rand: dice(s) }).picks.every((r) => r.kind !== 'tee'));
});

test('a palette is followed, and what is missing is named', () => {
  const clothes = closet();
  const palette = [C.orange, C.blue, C.white];
  let inside = 0;
  let full = 0;
  let all = 0;
  for (let s = 1; s <= 80; s++) {
    const { picks, absent } = shuffle({ clothes, palette, rand: dice(s * 13) });
    if (!absent.length) full++;
    for (const r of picks) {
      all++;
      if (fitsPalette(r.spec.colour, palette) > 0.35) inside++;
    }
  }
  assert.ok(inside / all > 0.93, `${inside} of ${all} inside`);
  assert.ok(full > 70, `${full} of 80 use every colour`);
  assert.deepEqual(shuffle({ clothes, palette: ['#76579c', C.white], rand: dice(3) }).absent, ['#76579c']);
});

test('wears never matter, and every piece gets its turn', () => {
  const clothes = closet().map((r, i) => ({ ...r, info: { earlier: i * 50, wornOn: [] } }));
  const seen = new Map();
  const rand = dice(5);
  const recent = [];
  for (let s = 0; s < 1500; s++) {
    const { picks, key } = shuffle({ clothes, rand, recent });
    recent.push(key);
    if (recent.length > 12) recent.shift();
    picks.forEach((r) => seen.set(r.id, (seen.get(r.id) ?? 0) + 1));
  }
  const bare = clothes.map(({ info, ...r }) => r);
  assert.deepEqual(shuffle({ clothes, rand: dice(9) }).picks.map((r) => r.id), shuffle({ clothes: bare, rand: dice(9) }).picks.map((r) => r.id));
  const everyday = clothes.filter((r) => Object.values(MOODS.Everyday).some((v) => Array.isArray(v) && v.flat().includes(r.spec.type)));
  const counts = everyday.map((r) => [r.id, seen.get(r.id) ?? 0]);
  assert.ok(counts.every(([, c]) => c >= 40), JSON.stringify(counts));
});

test('an empty or partial closet says what it needs', () => {
  assert.equal(shuffle({ clothes: [] }).missing, 'bottoms');
  assert.equal(shuffle({ clothes: [piece('jeans', 'navy')] }).missing, 'tops');
  const few = [piece('jeans', 'navy'), piece('tshirt', 'white')];
  assert.equal(shuffle({ clothes: few }).picks.length, 2);
  assert.equal(shuffle({ clothes: few, locked: few }).missing, 'choices');
});

test('suggested colours are real colours', () => {
  for (let s = 1; s < 60; s++) assert.match(suggestColour([C.orange, C.blue].slice(0, 1 + (s % 2)), dice(s)), /^#[0-9a-f]{6}$/);
  assert.match(suggestColour([], dice(4)), /^#[0-9a-f]{6}$/);
});
