// Measurements in, meshes out. Used by the worker and by the tests.
import { buildBody, handParts } from './body.js';
import { distanceLookup, mesh } from './mesher.js';
import { clothOf } from '../garment/fabrics.js';
import { makeBottom, waistbandOf } from '../garment/bottom.js';
import { pack, tuckInto, tuckUnder } from '../garment/layers.js';
import { layerOrder } from '../garment/order.js';
import { armClearance, makeTop } from '../garment/top.js';

const hands = {};
const handMesh = (h) => (hands[h] ??= mesh(handParts(), { min: [-6, -20, -6], max: [5, 5, 8] }, h));

let last = { key: '' };
const built = {};

// How far out the arms must stand for these clothes.
const poseFor = (params, clothes, order) => ({ ...params, armOut: Math.max(0, ...order.filter((k) => k !== 'trousers').map((k) => armClearance(clothes[k], params))) });
const sew = (k, spec, b, quality, under, tuck, ready) => (k === 'trousers' ? makeBottom(spec, b, clothOf(spec), quality, under, ready) : makeTop(spec, b, clothOf(spec), quality, under, tuck, ready));

// clothes: { tee, tee2, jumper, trousers, jacket ... }; leave one out to go
// without it. `pieces` are garments already settled by sewOne.
export function generate(params, quality = 'fine', clothes = {}, pieces = null) {
  const { order, tucked } = layerOrder(clothes);
  warm(params, quality, clothes);
  const { key } = last;
  const band = clothes?.trousers ? waistbandOf(clothes.trousers, last.b) : null;
  const made = [];
  let under = null;
  for (const k of order) {
    const tuck = tucked.includes(k) ? band : null;
    let g = null;
    if (pieces?.[k]) g = sew(k, clothes[k], last.b, quality, under, tuck, pieces[k]);
    else {
      // Rebuild only the layers that changed, or that sit on one that did.
      const id = key + JSON.stringify([clothes[k], under, tuck]);
      if (built[k]?.id !== id) built[k] = { id, g: sew(k, clothes[k], last.b, quality, under, tuck) };
      g = built[k].g;
    }
    made.push(g);
    under = g.under;
  }
  // Outside in: each layer is pressed under everything that covers it.
  for (let i = made.length - 2; i >= 0; i--)
    for (let j = i + 1; j < made.length; j++) made[i] = made[j].kind === 'bottom' ? tuckInto(made[i], made[j]) : tuckUnder(made[i], made[j]);
  // Outermost first, as a hood lies over whatever covers the rest of its garment.
  const done = {};
  const tops = made.filter((g) => g.kind === 'top');
  const over = tops.length ? Math.max(...tops.map((g) => g.under.stack.at(-1)[1])) : 0;
  const outside = [];
  for (let i = made.length - 1; i >= 0; i--) {
    done[order[i]] = pack(made[i], { over, outside, covered: outside.length > 0, columns: quality === 'fine' ? 73 : 41 });
    if (made[i].kind === 'top') outside.push(done[order[i]]);
  }
  return { ...last.out, garments: Object.fromEntries(order.map((k) => [k, done[k]])) };
}

// Shape the body early, while something else settles the clothes.
export function warm(params, quality, clothes) {
  const pose = poseFor(params, clothes, layerOrder(clothes).order);
  const key = quality + JSON.stringify(pose);
  if (last.key !== key) last = { key, ...bodyOnly(pose, quality) };
}

// Settle one garment of an outfit by itself. What lies beneath only needs
// planning, which is quick, so a whole outfit can settle side by side.
let fitted = { key: '' };
export function sewOne(params, quality, clothes, slot) {
  const { order, tucked } = layerOrder(clothes);
  const pose = poseFor(params, clothes, order);
  const key = quality + JSON.stringify(pose);
  if (fitted.key !== key) fitted = { key, b: feel(buildBody(pose), quality) };
  const { b } = fitted;
  const band = clothes.trousers ? waistbandOf(clothes.trousers, b) : null;
  let under = null;
  for (const k of order) {
    const g = sew(k, clothes[k], b, quality, under, tucked.includes(k) ? band : null, k === slot ? null : 'plan');
    if (k === slot) return { p: Float32Array.from(g.p), t: Uint32Array.from(g.t), attrs: g.attrs.map((a) => ({ ...a, data: Float32Array.from(a.data) })) };
    under = g.under;
  }
  return null;
}

// What each settled garment depends on. Equal keys mean equal shapes.
const LOOKS = new Set(['colour', 'art', 'photo', 'name', 'type', 'worn', 'item', 'tucked', 'layer', 'fuzz', 'heather', 'density']);
const cutOf = (spec) => Object.entries(spec).filter(([k]) => !LOOKS.has(k));
export function pieceKeys(params, clothes) {
  const { order, tucked } = layerOrder(clothes);
  const pose = JSON.stringify(poseFor(params, clothes, order));
  return order.map((k, i) => ({
    slot: k,
    key: JSON.stringify([pose, k === 'trousers', order.slice(0, i + 1).map((q) => [cutOf(clothes[q]), tucked.includes(q)]), tucked.length && clothes.trousers ? cutOf(clothes.trousers) : 0]),
  }));
}

// Shared by every garment: how far any point is from the skin.
function feel(b, quality) {
  const H = b.params.height;
  b.touch = distanceLookup(b.parts, { min: [0, -4, -40], max: [H * 0.32 + 16, H, 44] }, quality === 'fine' ? 1 : 1.5);
  return b;
}

// The joints, and how wide everything is, for posing.
function rigOf(b) {
  const { u, mark, arm, stance, spread, legLength: L } = b;
  const H = b.params.height;
  const count = (n, f) => Array.from({ length: Math.ceil(n) }, (_, i) => f(i));
  return {
    u, height: H, joint: arm.origin, angle: arm.angle, length: arm.length, elbow: arm.length * 0.54,
    hip: mark.hip, waist: mark.waist, chest: mark.chest, neck: b.neckBase, chin: b.chinY, armpit: b.frame.toWorld(-arm.radius, -11 * u, 0)[1],
    crotch: b.inseam, knee: L * 0.56, ankle: 7.5 * u, stance, legX: stance + spread * 0.8,
    // Every centimetre: the trunk's half width by height, the arm's radius by distance down it.
    widths: count(H + 2, (y) => b.widthA(Math.max(y, mark.hip * 0.9))),
    radii: count(arm.length + 20, (t) => (t < arm.length * 0.18 ? arm.radius : arm.radiusAt(-Math.min(t, arm.length)))),
  };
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
    rig: rigOf(b),
    limits: { inseam: [H * 0.4, H * 0.51], arm: [H * 0.29, H * 0.4] },
  };
  feel(b, quality);
  return { b, out };
}
