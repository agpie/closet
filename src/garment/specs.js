// What each garment can be: its measurements, ready-made fits and fabrics.
// Every size is in centimetres, taken flat.
import { FABRICS } from './fabrics.js';

const rows = (keys, table) => Object.fromEntries(Object.entries(table).map(([name, v]) => [name, Object.fromEntries(keys.map((k, i) => [k, v[i]]))]));
const surface = (fabric) => ({ fabric, density: FABRICS[fabric].density[2], thickness: FABRICS[fabric].thickness, fuzz: FABRICS[fabric].fuzz });

const NECKLINE = {
  neckWidth: { group: 'Neckline', label: 'Neck width', min: 14, max: 26 },
  neckDrop: { group: 'Neckline', label: 'Neck depth', min: 6, max: 24 },
};

const TEE_FITS = rows(['chest', 'waist', 'hem', 'length', 'shoulder', 'sleeve', 'cuff', 'neckWidth', 'neckDrop', 'collar'], {
  Slim: [48, 41.5, 47.5, 67, 43, 19, 15.5, 17, 9, 1.6],
  Regular: [53, 51, 53, 69, 46, 21, 18, 17.5, 9.5, 2],
  Boxy: [60, 60, 59, 66, 53, 22, 21, 18, 9, 2.4],
  Oversized: [65, 65, 65, 75, 58, 24, 23, 18.5, 9.5, 2.6],
});
const JUMPER_FITS = rows(['chest', 'hem', 'length', 'shoulder', 'sleeve', 'bicep', 'cuff', 'neckWidth', 'neckDrop', 'collar', 'rib', 'cuffRib'], {
  Slim: [51, 46, 65, 44, 61, 17, 8.5, 17.5, 9, 2, 5, 5],
  Regular: [56, 49, 67, 47, 61, 19.5, 9, 18, 9.5, 2.5, 6, 6],
  Boxy: [63, 55, 63, 55, 58, 22, 10, 18.5, 9.5, 2.5, 6, 6],
  Oversized: [69, 58, 72, 61, 57, 24, 10.5, 19, 10, 3, 7, 7],
});

const SHIRT_FITS = rows(['chest', 'waist', 'hem', 'length', 'shoulder', 'sleeve', 'bicep', 'cuff', 'open'], {
  Slim: [51, 47, 50, 73, 44, 63, 17.5, 11, 8],
  Regular: [56, 54, 55, 76, 46.5, 63, 19.5, 12, 10],
  Boxy: [62, 62, 61, 70, 54, 59, 22, 13, 14],
  Oversized: [68, 68, 67, 78, 59, 58, 24, 14, 16],
});
const DONE = { group: 'Front', label: 'Worn', options: { Closed: 'Done up', Open: 'Open' } };
const JACKET_FITS = rows(['chest', 'waist', 'hem', 'length', 'open', 'shoulder', 'sleeve', 'bicep', 'cuff'], {
  Slim: [53, 50, 52, 68, 10, 45, 62, 18, 12],
  Regular: [58, 56, 57, 70, 12, 47, 62, 20.5, 13],
  Boxy: [64, 64, 63, 64, 14, 54, 59, 23, 15],
  Oversized: [70, 70, 69, 76, 16, 60, 58, 25, 16],
});
const TROUSER_FITS = rows(['waist', 'hip', 'rise', 'thigh', 'knee', 'hem', 'inseam', 'turnup'], {
  Slim: [45, 51, 26, 30, 20.5, 17, 78, 0],
  Straight: [46, 53, 28, 32, 23.5, 21, 78, 0],
  Relaxed: [47, 56, 29, 35, 27, 24, 77, 0],
  Wide: [44, 57, 31, 37, 34, 33, 78, 0],
});

export const GARMENTS = {
  tee: {
    label: 'Tee',
    measures: {
      chest: { group: 'Body', label: 'Chest, pit to pit', min: 38, max: 76 },
      waist: { group: 'Body', label: 'Waist width', min: 34, max: 76 },
      hem: { group: 'Body', label: 'Hem width', min: 36, max: 78 },
      length: { group: 'Body', label: 'Length', min: 42, max: 92 },
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 24, max: 66 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 10, max: 36, only: { arms: 'Short' } },
      cuff: { group: 'Shoulders and sleeves', label: 'Sleeve opening', min: 13, max: 28, only: { arms: 'Short' } },
      armhole: { group: 'Shoulders and sleeves', label: 'Armhole depth', min: 18, max: 38, only: { arms: 'None' } },
      ...NECKLINE,
      collar: { group: 'Neckline', label: 'Collar height', min: 0.8, max: 4 },
    },
    fits: TEE_FITS,
    choices: {
      neck: { group: 'Neckline', options: { Crew: 'Crew neck', V: 'V-neck' } },
      arms: { group: 'Shoulders and sleeves', label: 'Sleeves', options: { Short: 'Short', None: 'Sleeveless' } },
      pockets: { group: 'Body', label: 'Pocket', options: { None: 'None', Chest: 'Chest' } },
    },
    fabrics: ['Jersey', 'Rib', 'Waffle', 'Piqué', 'Linen', 'Twill'],
    start: { ...TEE_FITS.Regular, neck: 'Crew', arms: 'Short', pockets: 'None', armhole: 23, ...surface('Jersey'), heather: 0, colour: '#5c5f3e' },
  },
  jumper: {
    label: 'Jumper',
    measures: {
      chest: { group: 'Body', label: 'Chest, pit to pit', min: 42, max: 82 },
      hem: { group: 'Body', label: 'Hem width, ribbing relaxed', min: 34, max: 76 },
      length: { group: 'Body', label: 'Length', min: 44, max: 90 },
      rib: { group: 'Body', label: 'Hem ribbing', min: 0, max: 14 },
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 34, max: 70 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 42, max: 72 },
      bicep: { group: 'Shoulders and sleeves', label: 'Upper sleeve width', min: 14, max: 30 },
      cuff: { group: 'Shoulders and sleeves', label: 'Cuff width', min: 7, max: 15 },
      cuffRib: { group: 'Shoulders and sleeves', label: 'Cuff ribbing', min: 0, max: 14 },
      ...NECKLINE,
      collar: { group: 'Neckline', label: 'Collar height', min: 1, max: 9, only: { neck: ['Crew', 'V', 'Roll'] } },
    },
    fits: JUMPER_FITS,
    choices: {
      neck: { group: 'Neckline', options: { Crew: 'Crew neck', V: 'V-neck', Roll: 'Roll neck', Hood: 'Hood' } },
      pockets: { group: 'Body', label: 'Pocket', options: { None: 'None', Pouch: 'Front pouch' } },
    },
    fabrics: ['Fine knit', 'Chunky knit', 'Cable', 'Chunky rib', 'Sweatshirt', 'Jersey', 'Rib', 'Waffle'],
    start: { ...JUMPER_FITS.Regular, neck: 'Crew', pockets: 'None', ...surface('Fine knit'), heather: 0, colour: '#26324a' },
  },
  trousers: {
    label: 'Trousers',
    bottom: true,
    measures: {
      waist: { group: 'Waist and hips', label: 'Waist width', min: 30, max: 66 },
      hip: { group: 'Waist and hips', label: 'Hip width', min: 40, max: 74 },
      rise: { group: 'Waist and hips', label: 'Rise, crotch to waistband', min: 20, max: 38 },
      thigh: { group: 'Legs', label: 'Thigh width', min: 22, max: 46 },
      knee: { group: 'Legs', label: 'Knee width', min: 15, max: 42 },
      hem: { group: 'Legs', label: 'Hem width', min: 12, max: 42 },
      inseam: { group: 'Legs', label: 'Inside leg', min: 8, max: 96 },
      turnup: { group: 'Legs', label: 'Turn-ups', min: 0, max: 7 },
      cuffRib: { group: 'Legs', label: 'Ankle ribbing', min: 0, max: 10 },
    },
    fits: TROUSER_FITS,
    usualFit: 'Straight',
    choices: {
      style: { group: 'Details', options: { Jeans: 'Jeans', Tailored: 'Tailored', Cargo: 'Cargo', Plain: 'Plain' } },
      band: { group: 'Waist and hips', label: 'Waistband', options: { Loops: 'Belt loops', Elastic: 'Elastic', Cord: 'Elastic with cord' } },
    },
    fabrics: ['Denim', 'Chino', 'Corduroy', 'Wool', 'Linen', 'Sweatshirt', 'Jersey', 'Cotton', 'Flannel', 'Nylon'],
    start: { ...TROUSER_FITS.Straight, style: 'Jeans', band: 'Loops', cuffRib: 0, ...surface('Denim'), heather: 0.3, colour: '#2b3d5c' },
  },
  shirt: {
    label: 'Shirt',
    measures: {
      chest: { group: 'Body', label: 'Chest, pit to pit', min: 42, max: 82 },
      waist: { group: 'Body', label: 'Waist width', min: 38, max: 82 },
      hem: { group: 'Body', label: 'Hem width', min: 38, max: 84 },
      length: { group: 'Body', label: 'Length', min: 48, max: 96 },
      rib: { group: 'Body', label: 'Hem ribbing', min: 0, max: 8 },
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 34, max: 70 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 12, max: 72 },
      bicep: { group: 'Shoulders and sleeves', label: 'Upper sleeve width', min: 14, max: 30 },
      cuff: { group: 'Shoulders and sleeves', label: 'Sleeve opening', min: 9, max: 28 },
      cuffRib: { group: 'Shoulders and sleeves', label: 'Cuff ribbing', min: 0, max: 8 },
      collar: { group: 'Collar', label: 'Collar width', min: 2.5, max: 8, only: { neck: 'Shirt' } },
      undone: { group: 'Collar', label: 'Undone at the neck', min: 0, max: 24, only: { done: 'Closed' } },
      open: { group: 'Front', label: 'Opening at the hem', min: 4, max: 44, only: { done: 'Open' } },
    },
    fits: SHIRT_FITS,
    choices: {
      neck: { group: 'Collar', options: { Shirt: 'Collar', Band: 'Band collar' } },
      front: { group: 'Front', label: 'Buttons', options: { Full: 'All the way down', Polo: 'Polo, to the chest' } },
      done: { ...DONE, only: { front: 'Full' } },
      pockets: { group: 'Front', label: 'Chest pockets', options: { None: 'None', Chest: 'One', Two: 'Two' } },
    },
    fabrics: ['Cotton', 'Oxford', 'Linen', 'Flannel', 'Denim', 'Corduroy', 'Piqué', 'Jersey', 'Fine knit'],
    start: { ...SHIRT_FITS.Regular, neck: 'Shirt', front: 'Full', done: 'Closed', pockets: 'None', collar: 4.2, undone: 7, rib: 0, cuffRib: 0, stand: 0.42, closure: 'Buttons', ...surface('Cotton'), heather: 0, colour: '#f1efe9' },
  },
  jacket: {
    label: 'Jacket',
    outer: true,
    measures: {
      chest: { group: 'Body', label: 'Chest, pit to pit', min: 46, max: 86 },
      waist: { group: 'Body', label: 'Waist width', min: 42, max: 86 },
      hem: { group: 'Body', label: 'Hem width', min: 40, max: 88 },
      length: { group: 'Body', label: 'Length', min: 48, max: 112 },
      rib: { group: 'Body', label: 'Hem ribbing', min: 0, max: 10 },
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 36, max: 72 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 44, max: 74 },
      bicep: { group: 'Shoulders and sleeves', label: 'Upper sleeve width', min: 15, max: 32 },
      cuff: { group: 'Shoulders and sleeves', label: 'Cuff width', min: 8, max: 20 },
      cuffRib: { group: 'Shoulders and sleeves', label: 'Cuff ribbing', min: 0, max: 10 },
      collar: { group: 'Collar', label: 'Collar width', min: 3, max: 9, only: { neck: ['Shirt', 'Lapel', 'Stand'] } },
      lapel: { group: 'Collar', label: 'Lapel width', min: 4, max: 13, only: { neck: 'Lapel' } },
      open: { group: 'Front', label: 'Opening at the hem', min: 4, max: 44, only: { done: 'Open' } },
    },
    fits: JACKET_FITS,
    choices: {
      neck: { group: 'Collar', options: { Shirt: 'Shirt collar', Lapel: 'Lapels', Stand: 'Ribbed', Hood: 'Hood' } },
      done: DONE,
      closure: { group: 'Front', label: 'Fastening', options: { Buttons: 'Buttons', Zip: 'Zip' } },
      pockets: { group: 'Front', label: 'Pockets', options: { Patch: 'Patch', Welt: 'Welt', Pouch: 'Front pouch', None: 'None' } },
    },
    fabrics: ['Denim', 'Wool', 'Canvas', 'Corduroy', 'Leather', 'Nylon', 'Sweatshirt', 'Flannel'],
    start: { ...JACKET_FITS.Regular, neck: 'Shirt', done: 'Open', collar: 5, lapel: 8, rib: 0, cuffRib: 0, closure: 'Buttons', pockets: 'Patch', neckWidth: 18, neckDrop: 9, stand: 0.55, ...surface('Canvas'), heather: 0, colour: '#8a7350' },
  },
};
