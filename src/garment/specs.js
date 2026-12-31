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
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 32, max: 66 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 10, max: 36 },
      cuff: { group: 'Shoulders and sleeves', label: 'Sleeve opening', min: 13, max: 28 },
      ...NECKLINE,
      collar: { group: 'Neckline', label: 'Collar height', min: 0.8, max: 4 },
    },
    fits: TEE_FITS,
    necks: { Crew: 'Crew neck', V: 'V-neck' },
    fabrics: ['Jersey', 'Rib', 'Waffle', 'Linen', 'Twill'],
    start: { ...TEE_FITS.Regular, neck: 'Crew', ...surface('Jersey'), heather: 0, colour: '#5c5f3e' },
  },
  jumper: {
    label: 'Jumper',
    measures: {
      chest: { group: 'Body', label: 'Chest, pit to pit', min: 42, max: 82 },
      hem: { group: 'Body', label: 'Hem width, ribbing relaxed', min: 34, max: 76 },
      length: { group: 'Body', label: 'Length', min: 44, max: 90 },
      rib: { group: 'Body', label: 'Hem ribbing', min: 2, max: 14 },
      shoulder: { group: 'Shoulders and sleeves', label: 'Shoulder, seam to seam', min: 34, max: 70 },
      sleeve: { group: 'Shoulders and sleeves', label: 'Sleeve length', min: 42, max: 72 },
      bicep: { group: 'Shoulders and sleeves', label: 'Upper sleeve width', min: 14, max: 30 },
      cuff: { group: 'Shoulders and sleeves', label: 'Cuff width', min: 7, max: 15 },
      cuffRib: { group: 'Shoulders and sleeves', label: 'Cuff ribbing', min: 2, max: 14 },
      ...NECKLINE,
      collar: { group: 'Neckline', label: 'Collar height', min: 1, max: 9 },
    },
    fits: JUMPER_FITS,
    necks: { Crew: 'Crew neck', V: 'V-neck', Roll: 'Roll neck' },
    fabrics: ['Fine knit', 'Chunky knit', 'Cable', 'Chunky rib', 'Sweatshirt'],
    start: { ...JUMPER_FITS.Regular, neck: 'Crew', ...surface('Fine knit'), heather: 0, colour: '#26324a' },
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
      inseam: { group: 'Legs', label: 'Inside leg', min: 20, max: 96 },
      turnup: { group: 'Legs', label: 'Turn-ups', min: 0, max: 7 },
    },
    fits: TROUSER_FITS,
    usualFit: 'Straight',
    fabrics: ['Denim', 'Chino', 'Corduroy', 'Wool', 'Linen'],
    start: { ...TROUSER_FITS.Straight, ...surface('Denim'), heather: 0.3, colour: '#2b3d5c' },
  },
};
