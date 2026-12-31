// Measurements in, meshes out. Used by the worker and by the tests.
import { buildBody, handParts } from './body.js';
import { mesh } from './mesher.js';
import { clothOf } from '../garment/fabrics.js';
import { armClearance, makeTop, pack, tuckUnder } from '../garment/top.js';

const hands = {};
const handMesh = (h) => (hands[h] ??= mesh(handParts(), { min: [-6, -20, -6], max: [5, 5, 8] }, h));

let last = { key: '' };
const built = {};

// clothes: { tee, jumper }, innermost first; leave one out to go without it.
export const LAYERS = ['tee', 'jumper'];
export function generate(params, quality = 'fine', clothes = {}) {
  const worn = LAYERS.filter((k) => clothes?.[k]);
  const pose = { ...params, armOut: Math.max(0, ...worn.map((k) => armClearance(clothes[k], params))) };
  const key = quality + JSON.stringify(pose);
  if (last.key !== key) last = { key, ...bodyOnly(pose, quality) };
  const made = [];
  let under = null;
  for (const k of worn) {
    // Rebuild only the layers that changed, or that sit on one that did.
    const id = key + JSON.stringify([clothes[k], under]);
    if (built[k]?.id !== id) built[k] = { id, g: makeTop(clothes[k], last.b, clothOf(clothes[k]), quality, under) };
    made.push(built[k].g);
    under = built[k].g.under;
  }
  // Outside in: each layer is pressed under the one that covers it.
  for (let i = made.length - 2; i >= 0; i--) made[i] = tuckUnder(made[i], made[i + 1]);
  return { ...last.out, garments: Object.fromEntries(worn.map((k, i) => [k, pack(made[i])])) };
}

function bodyOnly(params, quality) {
  const fine = quality === 'fine';
  const b = buildBody(params);
  const H = b.params.height;
  const body = mesh(b.parts, { min: [0, -1, -26], max: [H * 0.32 + 12, H + 2, 34] }, fine ? 0.55 : 1.15, true);
  const wrist = b.frame.toWorld(0, -b.arm.length, 0);
  const hand = {
    ...handMesh(fine ? 0.22 : 0.4),
    position: [wrist[0], wrist[1], wrist[2] + b.bend(1) * b.u],
    tilt: b.arm.angle,
    swing: 0.16,
    scale: b.handScale,
  };
  const { height, shoulder } = b.params;
  const elbow = b.frame.toWorld(0, -b.arm.length * 0.54, 0);
  const top = b.frame.toWorld(1.5, 2, 0);
  const out = {
    body,
    hand,
    measured: Object.fromEntries(Object.entries(b.tape).map(([k, t]) => [k, t.length])),
    // Where each measurement is taken, for drawing the tape.
    guides: {
      ...Object.fromEntries(Object.entries(b.tape).map(([k, t]) => [k, { loop: t.points.map(([x, z]) => [x, t.y, z]) }])),
      height: { line: [[-H * 0.27, 0, 0], [-H * 0.27, height, 0]] },
      inseam: { line: [[0, 0, 4], [0, b.inseam, 4]] },
      shoulder: { line: [[-shoulder / 2, b.mark.shoulder + 1, -11 * b.u], [shoulder / 2, b.mark.shoulder + 1, -11 * b.u]] },
      arm: { line: [[top[0] + 5, top[1], 0], [elbow[0] + 6, elbow[1], 0], [wrist[0] + 4, wrist[1], 3]] },
    },
    limits: { inseam: [H * 0.4, H * 0.51], arm: [H * 0.29, H * 0.4] },
  };
  return { b, out };
}
