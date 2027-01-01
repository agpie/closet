import { DEFAULTS, MEASURES, PRESETS } from './body/body.js';
import { POSES, strike } from './body/pose.js';
import { createCloset } from './closet.js';
import { button, cm, createControls } from './controls.js';
import { createEditor } from './editor.js';
import { inRange, readGarment, usualFit } from './garment/item.js';
import { kindOf, layerOrder, SLOTS } from './garment/order.js';
import { TYPES } from './garment/types.js';
import { createGarment } from './garment/view.js';
import { preparedImage } from './images.js';
import { createMannequin } from './mannequin.js';
import { createPhotoMode } from './photo.js';
import { createRail } from './rail.js';
import { createReference } from './reference.js';
import { createRooms } from './rooms.js';
import { createMaker, createShaper } from './shaper.js';
import { createStudio, VIEWS } from './studio.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const STORE = 'closet.mannequin.v1';
const TONES = { Plaster: '#d9d0c4', Sand: '#b98d68', Umber: '#6b4836', Graphite: '#3a3b3d' };
const DROPS = { Slate: '#8b9298', Paper: '#d3d2cd', Clay: '#a8644b', Ink: '#24282d' };

// ---- State: everything undo should restore lives in `state.body` and `state.tee` and so on ----
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) ?? {};
  } catch {
    return {};
  }
};
const saved = read();
const state = {
  body: { ...DEFAULTS },
  tone: TONES[saved.tone] ? saved.tone : 'Plaster',
  drop: DROPS[saved.drop] ? saved.drop : 'Slate',
  pose: Object.hasOwn(POSES, saved.pose ?? '') ? saved.pose : 'Relaxed',
};
for (const k of Object.keys(DEFAULTS)) state.body[k] = inRange(saved.body?.[k], k === 'type' ? { min: 0, max: 1 } : MEASURES[k], state.body[k]);
const fits = {};
for (const g of SLOTS) {
  const old = saved[g];
  // On a first visit the mannequin wears one of each.
  const worn = old ? old.worn === true : !saved.body && ['tee', 'jumper', 'trousers', 'jacket'].includes(g);
  state[g] = { ...readGarment(kindOf(g), old), worn, tucked: old?.tucked === true, item: typeof old?.item === 'string' ? old.item : null };
  if (Number.isFinite(old?.layer)) state[g].layer = old.layer;
  fits[g] = usualFit(kindOf(g), saved.fits?.[g]);
}
// "Reset" returns a measurement to the last starting point chosen.
let base = PRESETS[saved.base] ? saved.base : 'Masculine';
// While a piece is being made, what was worn before is what gets remembered.
let stash = null;
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...state, fits, ...(stash && { ...stash.state, fits: stash.fits }), base }));
  } catch { /* private browsing: carry on without saving */ }
};
let complain = 0;
const say = (text) => {
  status.textContent = text;
  clearTimeout(complain);
  complain = setTimeout(() => { if (status.textContent === text) status.textContent = ''; }, 6000);
};

// ---- Scene ----
let studio;
try {
  studio = createStudio($('view'));
} catch (e) {
  status.textContent = 'This browser could not start 3D graphics. Try turning on hardware acceleration.';
  throw e;
}
const mannequin = createMannequin(studio);
// Each place clothes can go is made the first time something is worn there.
const views = {};
const viewOf = (g) => (views[g] ??= createGarment(studio, kindOf(g), preparedImage));
mannequin.setTone(TONES[state.tone]);
studio.setBackdrop(DROPS[state.drop]);
const dress = (g) => {
  if (!state[g].worn && !views[g]) return;
  viewOf(g).dress(state[g]);
  viewOf(g).decorate(state[g].art);
};
const rail = createRail(studio);

let shown = false;
// The latest shape, and how it stands. Measuring is done standing straight.
let shape = null;
let standing = '';
const posedAlready = new WeakMap();
const poseNow = () => (['body', 'editor'].includes(document.body.dataset.view) ? 'Straight' : state.pose);
const inPose = (r, name) => {
  const known = posedAlready.get(r) ?? {};
  posedAlready.set(r, known);
  return (known[name] ??= strike(r, name));
};
const display = () => {
  standing = poseNow();
  const r = inPose(shape, standing);
  mannequin.set(r);
  for (const g of SLOTS) if (r.garments[g] || views[g]) viewOf(g).set(r.garments[g]);
};
const shaper = createShaper(
  (r, settled) => {
    shape = r;
    display();
    shown = true;
    if (settled) notes(r);
    closet.settled(settled);
  },
  (busy) => {
    if (busy) status.textContent = !shown ? 'Getting dressed' : wornNow().length ? 'Settling the fabric' : '';
    else if (['Getting dressed', 'Settling the fabric'].includes(status.textContent)) status.textContent = '';
  }
);
// A turn on the spot while the clothes change.
const turntable = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let t = 1;
  const waiting = [];
  const set = (a) => {
    for (const p of [...mannequin.parts, ...Object.values(views).flatMap((v) => v.parts)]) p.rotation.y = a;
    studio.invalidate();
  };
  studio.onFrame((_, dt) => {
    if (t >= 1) return;
    t = Math.min(1, t + dt / 1.1);
    const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    set(t === 1 ? 0 : e * Math.PI * 2);
    if (t === 1) waiting.splice(0).forEach((f) => f());
  });
  return {
    start() { if (!calm.matches && t >= 1) t = 0; },
    done: () => (t >= 1 ? Promise.resolve() : new Promise((f) => waiting.push(f))),
  };
})();
const wornNow = () => SLOTS.filter((g) => state[g].worn);
const reshape = (now) => {
  closet.settled(false);
  shaper.request(state.body, Object.fromEntries(wornNow().map((g) => [g, state[g]])), now);
};

// ---- Undo ----
const past = [];
const future = [];
const snapshot = () => JSON.stringify({ body: state.body, ...Object.fromEntries(SLOTS.map((g) => [g, state[g]])), base, fits });
let before = snapshot();
const commit = () => {
  const now = snapshot();
  if (now === before) return;
  past.push(before);
  if (past.length > 100) past.shift();
  future.length = 0;
  before = now;
  paint();
  save();
};
const clearHistory = () => {
  past.length = future.length = 0;
  before = snapshot();
};
// Replace a whole garment and refresh everything that shows it.
const swapIn = (g, item) => {
  state[g] = item;
  dress(g);
  editor.buildAll(g);
};
const travel = (from, to) => {
  if (!from.length) return;
  to.push(before);
  before = from.pop();
  const s = JSON.parse(before);
  state.body = s.body;
  base = s.base;
  Object.assign(fits, s.fits);
  for (const g of SLOTS) swapIn(g, s[g]);
  paint();
  save();
  reshape();
};
$('undo').addEventListener('click', () => travel(past, future));
$('redo').addEventListener('click', () => travel(future, past));
addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (!['s', 'l'].includes(key) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range') return;
  if (!['home', 'outfit'].includes(rooms.now) || document.querySelector('dialog[open]')) return;
  if (key === 's') closet.deal();
  else closet.like();
});
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || ['number', 'text'].includes(e.target.type)) return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) travel(future, past);
  else travel(past, future);
});

// ---- Panels ----
let standIn = null;
const painters = new Set();
const ui = createControls({ painters, commit, paint, say, measure: mannequin.measure });

const closet = createCloset({
  state,
  fits,
  studio,
  painters,
  say,
  figure: () => [...mannequin.parts, ...wornNow().flatMap((g) => viewOf(g).parts)],
  ghost: (g) => createGarment(studio, g, preparedImage),
  // A stand-in for pictures of outfits the mannequin isn't wearing.
  ghostBody() {
    standIn ??= createMannequin(studio);
    standIn.setTone(TONES[state.tone]);
    return standIn;
  },
  make: createMaker(),
  posed: (r) => strike(r, state.pose),
  edit,
  visit: (view) => rooms.visit(view),
  // Put on a set of garments: { tee: { item, fit }, jumper2: null, ... }
  wear(next) {
    for (const [g, v] of Object.entries(next)) {
      if (v) {
        fits[g] = usualFit(kindOf(g), v.fit);
        swapIn(g, v.item);
      } else {
        state[g].worn = false;
        views[g]?.set(null);
      }
    }
    commit();
    paint();
    reshape();
  },
  touch() {
    commit();
    paint();
    save();
  },
  spin: () => turntable.start(),
  turned: () => turntable.done(),
  setBody(body) {
    for (const k of Object.keys(DEFAULTS)) state.body[k] = inRange(body?.[k], k === 'type' ? { min: 0, max: 1 } : MEASURES[k], state.body[k]);
    commit();
    paint();
    reshape();
  },
  onItems({ all, put, drop }) {
    // The rail holds thirty: a different handful each visit.
    if (all) {
      const pool = [...all];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      rail.show(pool.slice(0, 30).map(({ id, kind, spec }) => ({ id, kind, spec })));
    }
    if (put) rail.put({ id: put.id, kind: put.kind, spec: put.spec });
    if (drop) rail.remove(drop);
    // Undo never brings back a piece that is no longer in the closet.
    if (all || drop) {
      clearHistory();
      paint();
    }
    onMannequin = null;
    hangUp();
  },
});
// Whatever the mannequin is wearing leaves its hanger empty.
let onMannequin = null;
const hangUp = () => {
  const ids = wornNow().map((g) => state[g].item).filter(Boolean);
  if (ids.join() === onMannequin) return;
  onMannequin = ids.join();
  rail.setWorn(new Set(ids));
};
painters.add(hangUp);

const rooms = createRooms({
  studio,
  rail,
  height: () => state.body.height,
  leave: () => editor.leave(),
  title: (view) => (view === 'editor' && editor.id ? closet.nameOf(closet.item(editor.id)) : null),
  onEnter(view) {
    mannequin.measure(null);
    if (shape && poseNow() !== standing) display();
    if (view !== 'closet') closet.closePage();
    showRef();
  },
  onPiece(from, what) {
    if (from === 'rail') return closet.openPage(what);
    const g = wornNow().find((k) => viewOf(k).parts.some((p) => p === what || p === what.parent));
    const row = g && $(`worn-${g}`);
    row?.scrollIntoView({ block: 'nearest' });
    row?.animate([{ background: '#f5c518' }, { background: 'transparent' }], 900);
  },
});
const editor = createEditor({
  state, fits, ui, painters, closet, dress, swapIn, commit, clearHistory, paint, reshape, say,
  infoFields: closet.infoFields,
  ask: closet.ask,
  look: rooms.look,
  go: rooms.go,
  onStash(s) {
    stash = s;
    if (!s) save();
  },
});
// Make something new (no id) or change a piece, then go back to where you were.
function edit(id, from) {
  editor.open({
    id,
    finish(record) {
      rooms.go(from);
      if (from === 'closet' && record) closet.openPage(record.id);
      // Made for this outfit, so put it on.
      if (from === 'outfit' && record && !id) closet.putOn(record);
    },
  });
}
$('add').addEventListener('click', () => edit(null, 'closet'));
const showRef = createReference({ state, painters, subject: () => editor.slot, dress, commit, paint, addLogo: editor.addLogo });

const BODY_HINTS = {
  Overall: () => `${cm(state.body.height)} cm tall`,
  'Neck and shoulders': () => `${cm(state.body.neck)}, ${cm(state.body.shoulder)}`,
  'Chest and waist': () => `${cm(state.body.chest)}, ${cm(state.body.waist)}`,
  Arms: () => `${cm(state.body.arm)}`,
  'Hips and legs': () => `${cm(state.body.hip)}, ${cm(state.body.inseam)}`,
};
const measures = $('measures');
const groups = {};
for (const [k, m] of Object.entries(MEASURES)) 
  (groups[m.group] ??= ui.fold(measures, m.group, { hint: BODY_HINTS[m.group] })).append(ui.slider({ key: k, ...m, unit: 'cm', get: () => state.body[k], set: (v) => (state.body[k] = v), original: () => PRESETS[base][k], change: reshape.bind(null, false), hover: k }).row);

const type = $('m-type');
type.addEventListener('input', () => { state.body.type = +type.value; reshape(); });
type.addEventListener('change', commit);
$('measures').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('[data-preset]').forEach((b) =>
  b.addEventListener('click', () => {
    base = b.dataset.preset;
    state.body = { ...PRESETS[base] };
    commit();
    paint();
    reshape();
  })
);
document.querySelectorAll('[data-view]').forEach((b) => b.tagName === 'BUTTON' && b.addEventListener('click', () => rooms.turn(VIEWS[b.dataset.view])));

for (const name of Object.keys(POSES)) {
  const b = button(name, () => {
    state.pose = name;
    if (shape) display();
    paint();
    save();
  });
  painters.add(() => b.setAttribute('aria-pressed', state.pose === name));
  $('poses').append(b);
}

const swatches = (id, set, name, apply) => {
  for (const [label, c] of Object.entries(set)) {
    const l = document.createElement('label');
    l.title = label;
    l.innerHTML = `<input type="radio" id="${id}-${label}" name="${id}" aria-label="${label}"><span style="background:${c}"></span>`;
    const i = l.firstChild;
    i.checked = state[name] === label;
    i.addEventListener('change', () => {
      state[name] = label;
      apply(c);
      save();
    });
    $(id).append(l);
  }
};
swatches('tones', TONES, 'tone', mannequin.setTone);
swatches('drops', DROPS, 'drop', studio.setBackdrop);

// ---- What the shape tells you ----
function notes({ limits, measured, garments }) {
  const out = [];
  for (const [k, [lo, hi]] of Object.entries(limits)) {
    const v = state.body[k];
    if (v < lo - 0.25 || v > hi + 0.25) out.push(`${MEASURES[k].label} is shown at ${Math.round(v < lo ? lo : hi)} cm, the limit for this height.`);
  }
  for (const [k, v] of Object.entries(measured))
    if (Math.abs(v - state.body[k]) > 1) out.push(`${MEASURES[k].label} comes out at ${Math.round(v)} cm with these other measurements.`);
  $('note').textContent = out.join(' ') || 'Drag a tape to reshape the body. Point at one to see where it is measured.';
  for (const [g, shape] of Object.entries(garments)) {
    if (g !== editor.slot) continue;
    const [where, spare] = shape.fit.reduce((a, q) => (q[1] < a[1] ? q : a));
    const need = Math.round(-spare);
    const { order } = layerOrder(Object.fromEntries(SLOTS.filter((k) => state[k].worn).map((k) => [k, state[k]])));
    const over = order.slice(0, order.indexOf(g)).filter((k) => k !== 'trousers' || g !== 'trousers').map((k) => TYPES[state[k].type].word);
    editor.fitNotes[kindOf(g)].textContent =
      (need > 8 ? `Too small: it would have to stretch ${need} cm at the ${where}`
      : need > 0 ? `Stretches ${need} cm at the ${where}`
      : `Room to spare: ${shape.fit.map(([n, v]) => `${n} ${Math.round(v)} cm`).join(', ')}`) + (over.length ? `, over the ${over.join(' and ')}.` : '.');
  }
}

function paint() {
  painters.forEach((f) => f());
  type.value = state.body.type;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    const p = PRESETS[b.dataset.preset];
    b.setAttribute('aria-pressed', Object.keys(p).every((k) => p[k] === state.body[k]));
  });
}


SLOTS.forEach(dress);
paint();
reshape(true);
createPhotoMode({ studio, say, rail, rooms });
