// What a piece of clothing is called and where it is filed. Each type is made
// from one of the blanks in specs.js, starting with its own fabric and shape.
import { GARMENTS } from './specs.js';

export const CATEGORIES = ['Tops', 'Bottoms', 'Outerwear', 'Formal', 'Activewear', 'Loungewear', 'Seasonal', 'Miscellaneous'];

// `sizes` are measurements the type always uses, whichever fit is chosen.
// `plain` fabrics go without saying in a name.
const plainHem = (f) => ({ rib: 0, cuffRib: 0, hem: f.chest - 1, collar: 2, cuff: f.cuff + 1 });
const SHORT = (f) => ({ sleeve: 24, cuff: f.bicep - 0.5 });
const soft = (f) => ({ waist: f.waist - 4, rise: f.rise + 1 });
const T = (category, kind, label, more = {}) => ({ category, kind, label, word: label.toLowerCase(), ...more });
export const TYPES = {
  tshirt: T('Tops', 'tee', 'T-shirt', { word: 'T-shirt', fabric: 'Jersey', plain: true }),
  longsleeve: T('Tops', 'jumper', 'Long-sleeve top', { fabric: 'Jersey', plain: true, sizes: plainHem, colour: '#f1efe9' }),
  vest: T('Tops', 'tee', 'Vest', { fabric: 'Rib', plain: true, fit: 'Slim', choices: { arms: 'None' }, sizes: (f) => ({ shoulder: 31, neckWidth: 21, neckDrop: 13, collar: 1.2, waist: f.chest - 3, armhole: 24 }), colour: '#f1efe9' }),
  shirt: T('Tops', 'shirt', 'Shirt', { fabric: 'Oxford', colour: '#9db4cc' }),
  shortshirt: T('Tops', 'shirt', 'Short-sleeved shirt', { fabric: 'Linen', fit: 'Boxy', sizes: SHORT, colour: '#e3dccb' }),
  polo: T('Tops', 'shirt', 'Polo shirt', { word: 'polo', fabric: 'Piqué', plain: true, choices: { front: 'Polo' }, sizes: (f) => ({ ...SHORT(f), length: f.length - 6, cuffRib: 2.5, cuff: f.bicep - 2, collar: 3.6 }), colour: '#26324a' }),
  hoodie: T('Tops', 'jumper', 'Hoodie', { fabric: 'Sweatshirt', plain: true, fit: 'Boxy', choices: { neck: 'Hood', pockets: 'Pouch' }, colour: '#8d8f92' }),
  ziphoodie: T('Tops', 'jacket', 'Zip hoodie', { fabric: 'Sweatshirt', plain: true, choices: { neck: 'Hood', closure: 'Zip', pockets: 'Pouch' }, sizes: (f) => ({ rib: 6, cuffRib: 6, hem: f.hem - 5, cuff: 9.5, open: 12 }), colour: '#1d1d1f' }),
  sweatshirt: T('Tops', 'jumper', 'Sweatshirt', { fabric: 'Sweatshirt', plain: true, colour: '#8d8f92' }),
  knitwear: T('Tops', 'jumper', 'Jumper', { fabric: 'Fine knit' }),
  overshirt: T('Tops', 'jacket', 'Overshirt', { fabric: 'Canvas', fit: 'Boxy', sizes: (f) => ({ length: f.length + 8 }), choices: { neck: 'Shirt', closure: 'Buttons', pockets: 'Patch' }, colour: '#5c5f3e' }),
  jeans: T('Bottoms', 'trousers', 'Jeans', { word: 'jeans', fabric: 'Denim', plain: true, choices: { style: 'Jeans' } }),
  trousers: T('Bottoms', 'trousers', 'Trousers', { fabric: 'Chino', choices: { style: 'Tailored' }, colour: '#b9a27c' }),
  cargos: T('Bottoms', 'trousers', 'Cargo trousers', { word: 'cargos', fabric: 'Chino', plain: true, fit: 'Relaxed', choices: { style: 'Cargo' }, colour: '#5c5f3e' }),
  sweatpants: T('Bottoms', 'trousers', 'Sweatpants', { word: 'sweatpants', fabric: 'Sweatshirt', plain: true, fit: 'Relaxed', choices: { style: 'Plain', band: 'Cord' }, sizes: (f) => ({ ...soft(f), hem: 13, knee: f.knee - 2, cuffRib: 6, inseam: 74 }), colour: '#8d8f92' }),
  shorts: T('Bottoms', 'trousers', 'Shorts', { fabric: 'Chino', choices: { style: 'Tailored' }, sizes: (f) => ({ inseam: 18, knee: f.thigh - 1.5, hem: f.thigh - 3 }), colour: '#26324a' }),
  jacket: T('Outerwear', 'jacket', 'Jacket', { fabric: 'Canvas' }),
  bomber: T('Outerwear', 'jacket', 'Bomber', { fabric: 'Nylon', choices: { neck: 'Stand', closure: 'Zip', pockets: 'Welt' }, sizes: () => ({ rib: 6, cuffRib: 6, collar: 4, cuff: 9.5 }), colour: '#26324a' }),
  leather: T('Outerwear', 'jacket', 'Leather jacket', { fabric: 'Leather', plain: true, choices: { neck: 'Lapel', closure: 'Zip', pockets: 'Welt' }, sizes: () => ({ collar: 4.5 }), colour: '#1d1d1f' }),
  coat: T('Outerwear', 'jacket', 'Coat', { fabric: 'Wool', choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: (f) => ({ length: 104, hem: f.chest + 2, open: 20, collar: 5.5, lapel: 10 }), colour: '#a87f4f' }),
  blazer: T('Formal', 'jacket', 'Blazer', { fabric: 'Wool', fit: 'Slim', choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: () => ({ length: 74, collar: 4.5 }), colour: '#26324a' }),
  suitjacket: T('Formal', 'jacket', 'Suit jacket', { fabric: 'Wool', fit: 'Slim', plain: true, choices: { neck: 'Lapel', closure: 'Buttons', pockets: 'Welt' }, sizes: () => ({ length: 74, collar: 4.5 }), colour: '#3d4045' }),
  suittrousers: T('Formal', 'trousers', 'Suit trousers', { fabric: 'Wool', plain: true, choices: { style: 'Tailored' }, colour: '#3d4045' }),
  dressshirt: T('Formal', 'shirt', 'Dress shirt', { fabric: 'Cotton', plain: true, fit: 'Slim', sizes: () => ({ undone: 0, collar: 4.6 }), colour: '#f1efe9' }),
  gymtop: T('Activewear', 'tee', 'Gym top', { fabric: 'Jersey', plain: true, fit: 'Slim', colour: '#1d1d1f' }),
  gymvest: T('Activewear', 'tee', 'Gym vest', { fabric: 'Jersey', plain: true, choices: { arms: 'None' }, sizes: (f) => ({ shoulder: 32, neckWidth: 21, neckDrop: 13, collar: 1.2, armhole: 30 }), colour: '#8d8f92' }),
  gymshorts: T('Activewear', 'trousers', 'Gym shorts', { word: 'gym shorts', fabric: 'Nylon', plain: true, fit: 'Relaxed', choices: { style: 'Plain', band: 'Cord' }, sizes: (f) => ({ ...soft(f), inseam: 15, knee: f.thigh - 0.5, hem: f.thigh - 1 }), colour: '#1d1d1f' }),
  pyjamatop: T('Loungewear', 'jumper', 'Pyjama top', { fabric: 'Jersey', plain: true, sizes: plainHem, colour: '#8fa6bd' }),
  pyjamabottoms: T('Loungewear', 'trousers', 'Pyjama bottoms', { word: 'pyjama bottoms', fabric: 'Cotton', plain: true, fit: 'Relaxed', choices: { style: 'Plain', band: 'Cord' }, sizes: soft, colour: '#8fa6bd' }),
  thermal: T('Seasonal', 'jumper', 'Thermal top', { fabric: 'Waffle', plain: true, fit: 'Slim', sizes: plainHem, colour: '#e3dccb' }),
  swimshorts: T('Seasonal', 'trousers', 'Swim shorts', { word: 'swim shorts', fabric: 'Nylon', plain: true, fit: 'Relaxed', choices: { style: 'Plain', band: 'Cord' }, sizes: (f) => ({ ...soft(f), inseam: 10, thigh: f.thigh - 1, knee: f.thigh - 1.5, hem: f.thigh - 2 }), colour: '#2f6f8f' }),
  othertop: T('Miscellaneous', 'tee', 'Short-sleeve top', { word: 'top' }),
  otherlong: T('Miscellaneous', 'jumper', 'Long-sleeve top', { word: 'top' }),
  othershirt: T('Miscellaneous', 'shirt', 'Shirt'),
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
  if (kind === 'tee') return s.arms === 'None' ? 'vest' : 'tshirt';
  if (kind === 'shirt') return s.front === 'Polo' ? 'polo' : s.sleeve < 40 ? 'shortshirt' : 'shirt';
  if (kind === 'jumper') return s.neck === 'Hood' ? 'hoodie' : s.fabric === 'Sweatshirt' ? 'sweatshirt' : 'knitwear';
  if (kind === 'trousers') return s.inseam < 40 ? 'shorts' : s.style === 'Cargo' ? 'cargos' : s.band !== 'Loops' ? 'sweatpants' : s.fabric === 'Denim' ? 'jeans' : 'trousers';
  if (s.neck === 'Hood') return 'ziphoodie';
  if (s.neck === 'Lapel') return s.fabric === 'Leather' ? 'leather' : s.length > 92 ? 'coat' : 'blazer';
  return s.fabric === 'Leather' ? 'leather' : s.neck === 'Stand' ? 'bomber' : 'jacket';
}
