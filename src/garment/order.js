// Places a garment can be worn. The same kind can be worn twice.
export const SLOTS = ['tee', 'tee2', 'shirt', 'shirt2', 'jumper', 'jumper2', 'trousers', 'jacket', 'jacket2'];
export const kindOf = (slot) => slot.replace(/\d+$/, '');
const RANK = { tee: 10, tee2: 11, shirt: 15, shirt2: 16, jumper: 20, jumper2: 21, jacket: 30, jacket2: 31 };
export const layerOf = (slot, item) => item?.layer ?? RANK[slot];
export const groupOf = (slot) => ({ trousers: 'bottom', jacket: 'outer' })[kindOf(slot)] ?? 'top';

// Innermost first. Anything tucked in goes under the trousers, the rest over,
// and whatever is beneath a tucked layer has to be tucked in with it.
export function layerOrder(clothes) {
  const stack = (group) => SLOTS.filter((k) => clothes?.[k] && groupOf(k) === group).sort((a, b) => layerOf(a, clothes[a]) - layerOf(b, clothes[b]) || RANK[a] - RANK[b]);
  const tops = stack('top');
  const outer = stack('outer');
  if (!clothes?.trousers) return { order: [...tops, ...outer], tucked: [] };
  const last = tops.findLastIndex((k) => clothes[k].tucked);
  const tucked = tops.slice(0, last + 1);
  return { order: [...tucked, 'trousers', ...tops.slice(last + 1), ...outer], tucked };
}
