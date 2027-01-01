// Choosing an outfit. Pure rules, so they can be tested.
// Every piece has the same chance of being the one an outfit is built around;
// how often something has been worn is never looked at.
import { nameColour, oklab } from './colours.js';
import { kindOf } from './garment/order.js';

// What suits each mood: types by where they go. The first list that your closet
// can fill is used, so a mood still works before you own everything for it.
const EASY = ['tshirt', 'longsleeve', 'polo', 'shirt', 'shortshirt', 'vest', 'othertop', 'otherlong', 'othershirt'];
export const MOODS = {
  Everyday: {
    base: [EASY.concat('sweatshirt', 'hoodie', 'knitwear', 'thermal')],
    mid: [['sweatshirt', 'hoodie', 'knitwear']],
    outer: [['overshirt', 'jacket', 'bomber', 'ziphoodie', 'leather', 'coat', 'otherouter']],
    bottom: [['jeans', 'trousers', 'cargos', 'sweatpants', 'shorts', 'otherlegs']],
    odds: { mid: 0.3, outer: 0.45 },
    tuck: 0.15,
  },
  Smart: {
    base: [['dressshirt', 'shirt', 'polo', 'tshirt', 'longsleeve', 'knitwear']],
    mid: [['knitwear']],
    outer: [['blazer', 'suitjacket'], ['coat', 'overshirt', 'leather']],
    bottom: [['suittrousers', 'trousers'], ['jeans', 'otherlegs']],
    odds: { mid: 0.2, outer: 0.85 },
    tuck: 0.7,
  },
  Gym: {
    base: [['gymtop', 'gymvest'], ['tshirt', 'vest', 'thermal']],
    mid: [['sweatshirt', 'hoodie']],
    outer: [['ziphoodie']],
    bottom: [['gymshorts', 'sweatpants'], ['shorts'], ['otherlegs']],
    odds: { mid: 0.2, outer: 0.2 },
    tuck: 0,
  },
  Lounge: {
    base: [['pyjamatop', 'hoodie', 'sweatshirt', 'longsleeve', 'thermal'], ['tshirt', 'knitwear']],
    mid: [['sweatshirt', 'hoodie', 'knitwear']],
    outer: [['ziphoodie']],
    bottom: [['pyjamabottoms', 'sweatpants', 'shorts', 'otherlegs'], ['jeans', 'trousers']],
    odds: { mid: 0.2, outer: 0.2 },
    tuck: 0,
  },
};
const WARM = new Set(['coat', 'thermal', 'knitwear']);
const BARE = ['shorts', 'gymshorts', 'swimshorts'];
const COLLARED = new Set(['dressshirt', 'shirt', 'othershirt']);

// ---- Colour ----
const look = new Map();
const colourOf = (hex) => {
  if (!look.has(hex)) {
    const [l, a, b] = oklab(hex);
    look.set(hex, { l, a, b, group: nameColour(hex).group, c: Math.hypot(a, b), h: Math.atan2(b, a) });
  }
  return look.get(hex);
};
// Greys, black, white, and the quiet colours people wear as if they were.
const quiet = (q) => q.c < 0.035 || (q.c < 0.07 && (q.l < 0.45 || q.l > 0.82)) || (q.c < 0.06 && Math.cos(q.h - 1.35) > 0.8);
const hueGap = (p, q) => Math.abs(Math.atan2(Math.sin(p.h - q.h), Math.cos(p.h - q.h)));

// How well a colour belongs to one in a palette, 0..1. A navy or a pale blue
// both count as blue, so lightness matters less than hue.
export function closeness(hex, wanted) {
  const [p, q] = [colourOf(hex), colourOf(wanted)];
  const grey = Math.min(p.c, q.c) < 0.035;
  if (grey) {
    // White, grey and black only differ in lightness.
    const tint = Math.abs(p.c - q.c);
    return Math.exp(-(((p.l - q.l) / 0.17) ** 2) - (tint / 0.05) ** 2);
  }
  // Brown is a dark orange by the numbers, but nobody calls it one.
  return Math.exp(-((hueGap(p, q) / 0.5) ** 2) - ((p.l - q.l) / 0.36) ** 2 - ((p.c - q.c) / 0.17) ** 2) * (p.group === q.group ? 1 : 0.65);
}
export const fitsPalette = (hex, colours) => Math.max(0, ...colours.map((c) => closeness(hex, c)));

// How well these colours go together. `worn` runs from inside to outside, the
// trousers among them; near neighbours matter most.
export function harmony(hexes) {
  const q = hexes.map(colourOf);
  let score = 0;
  const loud = q.filter((v) => !quiet(v));
  // One strong colour is easy, two need to be related, more is a lot.
  if (loud.length === 1) score += 0.5;
  for (let i = 0; i < loud.length; i++)
    for (let j = i + 1; j < loud.length; j++) {
      const gap = hueGap(loud[i], loud[j]);
      if (gap < 0.5) score += 0.3; // the same family
      else if (gap > 2.6) score += 0.25; // opposites
      else score -= 0.9 * Math.min(1, (loud[i].c + loud[j].c) / 0.2);
    }
  if (loud.length > 2) score -= 0.6 * (loud.length - 2);
  for (let i = 0; i < q.length; i++)
    for (let j = i + 1; j < q.length; j++) {
      const d = Math.hypot(q[i].l - q[j].l, 2 * (q[i].a - q[j].a), 2 * (q[i].b - q[j].b));
      // Nearly matching looks like a mistake; matching exactly looks meant.
      if (d > 0.015 && d < 0.09) score -= 0.7;
    }
  // Something light and something dark.
  const ls = q.map((v) => v.l);
  score += Math.min(0.5, Math.max(...ls) - Math.min(...ls));
  return score;
}

// How well an outfit follows a palette: stay inside it, and use all of it.
export function follows(hexes, colours) {
  const inside = hexes.reduce((s, h) => s + fitsPalette(h, colours), 0) / hexes.length;
  const n = Math.min(4, colours.length);
  const used = colours.map((c) => Math.max(...hexes.map((h) => closeness(h, c)))).sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0) / n;
  return inside * 0.55 + used * 0.45;
}

// ---- Putting it together ----
const PARTS = ['base', 'mid', 'outer', 'bottom'];
// clothes: closet records. locked: records that stay. recent: earlier outfits
// as joined ids, to avoid repeating one. Returns { picks, tuck } or { missing }.
export function shuffle({ clothes, locked = [], mood = 'Everyday', palette = null, recent = [], rand = Math.random }) {
  const rules = MOODS[mood];
  const typeOf = (r) => r.spec.type;
  const held = new Set(locked.map((r) => r.id));
  const pools = Object.fromEntries(PARTS.map((part) => {
    const lists = rules[part].map((types) => clothes.filter((r) => types.includes(typeOf(r)) && !held.has(r.id)));
    return [part, lists.find((l) => l.length) ?? []];
  }));
  const has = {
    top: locked.some((r) => ['tee', 'shirt', 'jumper'].includes(r.kind)),
    jumper: locked.some((r) => r.kind === 'jumper'),
    outer: locked.some((r) => r.kind === 'jacket'),
    bottom: locked.some((r) => r.kind === 'trousers'),
  };
  if (!has.bottom && !pools.bottom.length) return { missing: 'bottoms' };
  if (!has.top && !pools.base.length) return { missing: 'tops' };

  const any = (list) => list[Math.floor(rand() * list.length)];
  // The piece to build around: everything that could be worn, evenly.
  const open = [...new Map([...(has.top ? [] : pools.base), ...(has.jumper ? [] : pools.mid), ...(has.outer ? [] : pools.outer), ...(has.bottom ? [] : pools.bottom)].map((r) => [r.id, r])).values()];
  if (!open.length) return { missing: 'choices' };

  const build = (star) => {
    const is = (part) => pools[part].includes(star);
    const pick = {};
    if (!has.bottom) pick.bottom = is('bottom') ? star : any(pools.bottom);
    if (!has.top) {
      // A jumper can be the only top or go over another.
      if (is('base') && !(is('mid') && rand() < 0.5)) pick.base = star;
      else pick.base = any(pools.base);
    }
    if (is('mid') && star !== pick.base) pick.mid = star;
    else if (!has.jumper && pools.mid.length && rand() < rules.odds.mid) pick.mid = any(pools.mid);
    if (is('outer')) pick.outer = star;
    else if (!has.outer && pools.outer.length && rand() < rules.odds.outer) pick.outer = any(pools.outer);
    // Two jumpers, or a jumper under itself, is too much.
    if (pick.mid && pick.base?.kind === 'jumper') {
      const thin = pools.base.filter((r) => r.kind !== 'jumper');
      if (pick.base === star || !thin.length) {
        if (pick.mid === star) pick.base = thin[0] ?? pick.mid;
        delete pick.mid;
      } else pick.base = any(thin);
    }
    if (pick.mid === pick.base) delete pick.mid;
    return Object.values(pick);
  };

  let best = null;
  const tried = [];
  for (let s = 0; s < 6; s++) {
    // With a palette, start from a piece that belongs to it.
    const pool = palette ? open.filter((r) => fitsPalette(r.spec.colour, palette) > 0.45) : open;
    const star = any(pool.length ? pool : open);
    for (let k = 0; k < 40; k++) {
      const picks = build(star);
      const all = [...locked, ...picks];
      const hexes = all.map((r) => r.spec.colour);
      let score = palette ? follows(hexes, palette) * 3 + harmony(hexes) * 0.15 : harmony(hexes);
      const types = all.map(typeOf);
      // Dressed for one kind of weather.
      if (types.some((t) => BARE.includes(t))) score -= types.filter((t) => WARM.has(t)).length * 0.8;
      // Something with a collar under a blazer or suit.
      if (types.some((t) => ['blazer', 'suitjacket'].includes(t)) && types.some((t) => COLLARED.has(t))) score += 0.3;
      // A suit belongs together.
      const suit = all.filter((r) => ['suitjacket', 'suittrousers'].includes(typeOf(r)));
      if (suit.length === 2) score += closeness(suit[0].spec.colour, suit[1].spec.colour) > 0.9 ? 0.8 : -0.4;
      else if (suit.length === 1 && typeOf(suit[0]) === 'suitjacket') score -= 0.3;
      const key = all.map((r) => r.id).sort().join();
      if (recent.includes(key)) score -= 2;
      tried.push({ picks, score: score + rand() * 0.35, key });
    }
    // Without a palette one starting piece is enough: it keeps things fair.
    if (!palette) break;
  }
  for (const t of tried) if (!best || t.score > best.score) best = t;
  const tuck = mood !== 'Gym' && rand() < rules.tuck;
  const colours = [...locked, ...best.picks].map((r) => r.spec.colour);
  const absent = palette ? palette.filter((c) => !colours.some((h) => closeness(h, c) > 0.4)) : [];
  return { picks: best.picks, tuck, key: best.key, absent };
}

// Where each pick goes, leaving locked places alone.
export function places(picks, taken = []) {
  const used = new Set(taken);
  const out = {};
  const slots = { tee: ['tee', 'tee2'], shirt: ['shirt', 'shirt2'], jumper: ['jumper', 'jumper2'], trousers: ['trousers'], jacket: ['jacket', 'jacket2'] };
  for (const r of picks) {
    const slot = slots[r.kind].find((s) => !used.has(s));
    if (!slot || kindOf(slot) !== r.kind) continue;
    used.add(slot);
    out[slot] = r;
  }
  return out;
}

// Another colour that would sit well with these: turned round the wheel from
// the strongest, or a quiet one if there are already two strong ones.
export function suggestColour(colours, rand = Math.random) {
  const qs = colours.map(colourOf);
  const loud = qs.filter((q) => !quiet(q)).sort((a, b) => b.c - a.c);
  const quietOnes = ['#f1efe9', '#1d1d1f', '#8d8f92', '#26324a', '#b9a27c'].filter((c) => !colours.some((h) => closeness(h, c) > 0.5));
  if (loud.length !== 1 && quietOnes.length && (loud.length > 1 || rand() < 0.3)) return quietOnes[Math.floor(rand() * quietOnes.length)];
  const from = loud[0] ?? { h: rand() * 6.28, c: 0.1, l: 0.5 };
  const turn = [Math.PI, Math.PI - 0.5, Math.PI + 0.5, 0.45, -0.45][Math.floor(rand() * 5)];
  const [l, c, h] = [Math.min(0.78, Math.max(0.34, 0.95 - from.l + (rand() - 0.5) * 0.2)), Math.min(0.14, from.c * 0.9), from.h + turn];
  const [a, b] = [c * Math.cos(h), c * Math.sin(h)];
  const [x, y, z] = [l + 0.3963 * a + 0.2158 * b, l - 0.1056 * a - 0.0639 * b, l - 0.0895 * a - 1.2915 * b].map((v) => v ** 3);
  const rgb = [4.0767 * x - 3.3077 * y + 0.231 * z, -1.2684 * x + 2.6098 * y - 0.3413 * z, -0.0042 * x - 0.7034 * y + 1.7076 * z];
  return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)) * 255).toString(16).padStart(2, '0')).join('')}`;
}
