// What a piece of clothing is called and where it is filed. Each type is made
// from one of the blanks in specs.js, starting with its own fabric and shape.
import { GARMENTS } from './specs.js';

export const CATEGORIES = ['Tops', 'Bottoms', 'Outerwear', 'Formal', 'Activewear', 'Loungewear', 'Seasonal', 'Miscellaneous'];

// `sizes` are measurements the type always uses, whichever fit is chosen.
// `plain` fabrics go without saying in a name.
const plainHem = (f) => ({ rib: 0, cuffRib: 0, hem: f.chest - 1, collar: 2, cuff: f.cuff + 1 });
const T = (category, kind, label, more = {}) => ({ category, kind, label, word: label.toLowerCase(), ...more });
export const TYPES = {
  tshirt: T('Tops', 'tee', 'T-shirt', { word: 'T-shirt', fabric: 'Jersey', plain: true }),
  longsleeve: T('Tops', 'jumper', 'Long-sleeve top', { fabric: 'Jersey', plain: true, sizes: plainHem, colour: '#f1efe9' }),
  sweatshirt: T('Tops', 'jumper', 'Sweatshirt', { fabric: 'Sweatshirt', plain: true, colour: '#8d8f92' }),
  knitwear: T('Tops', 'jumper', 'Jumper', { fabric: 'Fine knit' }),
  overshirt: T('Tops', 'jacket', 'Overshirt', { fabric: 'Canvas', fit: 'Boxy', sizes: (f) => ({ length: f.length + 8 }), choices: { neck: 'Shirt', closure: 'Buttons', pockets: 'Patch' }, colour: '#5c5f3e' }),
  jeans: T('Bottoms', 'trousers', 'Jeans', { word: 'jeans', fabric: 'Denim', plain: true, choices: { style: 'Jeans' } }),
  trousers: T('Bottoms', 'trousers', 'Trousers', { fabric: 'Chino', choices: { style: 'Tailored' }, colour: '#b9a27c' }),
  shorts: T('Bottoms', 'trousers', 'Shorts', { fabric: 'Chino', choices: { style: 'Tailored' }, sizes: (f) => ({ inseam: 18, knee: f.thigh - 1.5, hem: f.thigh - 3 }), colour: '#26324a' }),
  jacket: T('Outerwear', 'jacket', 'Jacket', { fabric: 'Canvas' }),
  bomber: T('Outerwear', 'jacket', 'Bomber', { fabric: 'Nylon', choices: { neck: 'Stand', closure: 'Zip', pockets: 'Welt' }, sizes: () => ({ rib: 6, cuffRib: 6, collar: 4, cuff: 9.5 }), colour: '#26324a' }),
  leather: T('Outerwear', 'jacket', 'Leather jacket', { fabric: 'Leather', plain: true, choices: { neck: 'Lapel', closure: 'Zip', pockets: 'Welt' }, sizes: () => ({ collar: 4.5 }), colour: '#1d1d1f' }),
  coat: T('Outerwear', 'jacket', 'Coat', { fabric: 'Wool', choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: (f) => ({ length: 104, hem: f.chest + 2, open: 20, collar: 5.5, lapel: 10 }), colour: '#a87f4f' }),
  blazer: T('Formal', 'jacket', 'Blazer', { fabric: 'Wool', fit: 'Slim', choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: () => ({ length: 74, collar: 4.5 }), colour: '#26324a' }),
  suitjacket: T('Formal', 'jacket', 'Suit jacket', { fabric: 'Wool', fit: 'Slim', plain: true, choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: () => ({ length: 74, collar: 4.5 }), colour: '#3d4045' }),
  suittrousers: T('Formal', 'trousers', 'Suit trousers', { fabric: 'Wool', plain: true, choices: { style: 'Tailored' }, colour: '#3d4045' }),
  gymtop: T('Activewear', 'tee', 'Gym top', { fabric: 'Jersey', plain: true, fit: 'Slim', colour: '#1d1d1f' }),
  pyjamatop: T('Loungewear', 'jumper', 'Pyjama top', { fabric: 'Jersey', plain: true, sizes: plainHem, colour: '#8fa6bd' }),
  thermal: T('Seasonal', 'jumper', 'Thermal top', { fabric: 'Waffle', plain: true, fit: 'Slim', sizes: plainHem, colour: '#e3dccb' }),
  othertop: T('Miscellaneous', 'tee', 'Short-sleeve top', { word: 'top' }),
  otherlong: T('Miscellaneous', 'jumper', 'Long-sleeve top', { word: 'top' }),
  otherlegs: T('Miscellaneous', 'trousers', 'Trousers'),
  otherouter: T('Miscellaneous', 'jacket', 'Jacket'),
};

// A fit's measurements, as this type wears them.
export const sizesOf = (type, fit) => {
  const t = TYPES[type];
  const f = GARMENTS[t.kind].fits[fit];
  return { ...f, ...t.sizes?.(f) };
};
export const typesIn = (category) => Object.keys(TYPES).filter((k) => TYPES[k].category === category);

// For clothes saved before there were types.
export function guessType(kind, s) {
  if (kind === 'tee') return 'tshirt';
  if (kind === 'jumper') return s.fabric === 'Sweatshirt' ? 'sweatshirt' : 'knitwear';
  if (kind === 'trousers') return s.inseam < 40 ? 'shorts' : s.fabric === 'Denim' ? 'jeans' : 'trousers';
  if (s.neck === 'Lapel') return s.fabric === 'Leather' ? 'leather' : s.length > 92 ? 'coat' : 'blazer';
  return s.fabric === 'Leather' ? 'leather' : s.neck === 'Stand' ? 'bomber' : 'jacket';
}
