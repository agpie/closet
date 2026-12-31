// Innermost first. Anything tucked in goes under the trousers, the rest over,
// and whatever is beneath a tucked layer has to be tucked in with it.
const TOPS = ['tee', 'jumper'];
export function layerOrder(clothes) {
  const tops = TOPS.filter((k) => clothes?.[k]);
  const outer = clothes?.jacket ? ['jacket'] : [];
  if (!clothes?.trousers) return { order: [...tops, ...outer], tucked: [] };
  const last = tops.findLastIndex((k) => clothes[k].tucked);
  const tucked = tops.slice(0, last + 1);
  return { order: [...tucked, 'trousers', ...tops.slice(last + 1), ...outer], tucked };
}
