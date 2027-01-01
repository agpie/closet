// Plain names for colours, for naming and finding clothes.
const NAMED = [
  ['White', 'White', '#f4f2ec'], ['Cream', 'White', '#e3dccb'], ['Black', 'Black', '#1a1a1c'], ['Charcoal', 'Grey', '#3d4045'], ['Grey', 'Grey', '#8d8f92'], ['Pale grey', 'Grey', '#c3c5c7'],
  ['Navy', 'Blue', '#26324a'], ['Indigo', 'Blue', '#2b3d5c'], ['Blue', 'Blue', '#2f62b0'], ['Sky blue', 'Blue', '#8fb8dc'], ['Teal', 'Green', '#2d6f70'], ['Bottle green', 'Green', '#24493a'], ['Green', 'Green', '#3f8a4c'], ['Sage', 'Green', '#98a888'],
  ['Olive', 'Green', '#5c5f3e'], ['Mustard', 'Yellow', '#c9952b'], ['Yellow', 'Yellow', '#edd04a'], ['Orange', 'Orange', '#dd7a2c'], ['Rust', 'Orange', '#9c4a2f'], ['Red', 'Red', '#bf2f2f'], ['Burgundy', 'Red', '#5e2230'], ['Pink', 'Pink', '#e2a2b0'],
  ['Bright pink', 'Pink', '#d4478a'], ['Lilac', 'Purple', '#b5a3d1'], ['Purple', 'Purple', '#5f3d84'], ['Tan', 'Brown', '#b9a27c'], ['Camel', 'Brown', '#a87f4f'], ['Brown', 'Brown', '#6b4836'], ['Khaki', 'Brown', '#8a7350'],
];
export const GROUPS = { White: '#f1efe9', Black: '#1d1d1f', Grey: '#8d8f92', Blue: '#2f4d80', Green: '#5a7350', Yellow: '#dcb23c', Orange: '#c0622f', Red: '#a92f34', Pink: '#dc8ba2', Purple: '#76579c', Brown: '#8a6846' };

// Compare in Oklab, where equal distances look equally different.
export const oklab = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const known = NAMED.map(([name, group, hex]) => ({ name, group, at: oklab(hex) }));
export function nameColour(hex) {
  const [l, a, b] = oklab(hex);
  let best = known[0];
  let near = Infinity;
  for (const k of known) {
    const d = (k.at[0] - l) ** 2 + 2.5 * ((k.at[1] - a) ** 2 + (k.at[2] - b) ** 2);
    if (d < near) [near, best] = [d, k];
  }
  return best;
}
