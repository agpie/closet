import { DEFAULTS, MEASURES, PRESETS } from './body/body.js';
import { FABRICS } from './garment/fabrics.js';
import { TEE_DEFAULT, TEE_FITS, TEE_MEASURES } from './garment/tee.js';
import { createGarment } from './garment/view.js';
import { createMannequin } from './mannequin.js';
import { createShaper } from './shaper.js';
import { createStudio, VIEWS } from './studio.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const STORE = 'closet.mannequin.v1';
const TONES = { Plaster: '#d9d0c4', Sand: '#b98d68', Umber: '#6b4836', Graphite: '#3a3b3d' };
const DROPS = { Slate: '#8b9298', Paper: '#d3d2cd', Clay: '#a8644b', Ink: '#24282d' };
const COLOURS = { White: '#f1efe9', Black: '#1d1d1f', Grey: '#8d8f92', Navy: '#26324a', Olive: '#5c5f3e', Rust: '#9c4a2f' };

// ---- State: everything undo should restore lives in `state.body` and `state.tee` ----
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) ?? {};
  } catch {
    return {};
  }
};
const saved = read();
const inRange = (v, r, def) => (Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : def);
const surfaceRange = (fabric) => ({
  density: { label: `${FABRICS[fabric].unit[0].toUpperCase()}${FABRICS[fabric].unit.slice(1)} per cm`, min: FABRICS[fabric].density[0], max: FABRICS[fabric].density[1], step: 0.1 },
  thickness: { label: 'Thickness', min: 0.05, max: 0.35, step: 0.01 },
  fuzz: { label: 'Softness', min: 0, max: 1, step: 0.01 },
  heather: { label: 'Marl', min: 0, max: 1, step: 0.01 },
});
const state = {
  body: { ...DEFAULTS },
  tee: { ...TEE_DEFAULT, worn: true },
  tone: TONES[saved.tone] ? saved.tone : 'Plaster',
  drop: DROPS[saved.drop] ? saved.drop : 'Slate',
};
for (const k of Object.keys(DEFAULTS)) state.body[k] = inRange(saved.body?.[k], k === 'type' ? { min: 0, max: 1 } : MEASURES[k], state.body[k]);
if (saved.tee && typeof saved.tee === 'object') {
  const t = saved.tee;
  if (FABRICS[t.fabric]) Object.assign(state.tee, { fabric: t.fabric, density: FABRICS[t.fabric].density[2], thickness: FABRICS[t.fabric].thickness, fuzz: FABRICS[t.fabric].fuzz });
  for (const [k, r] of Object.entries({ ...TEE_MEASURES, ...surfaceRange(state.tee.fabric) })) state.tee[k] = inRange(t[k], r, state.tee[k]);
  if (t.neck === 'V') state.tee.neck = 'V';
  if (/^#[0-9a-f]{6}$/i.test(t.colour)) state.tee.colour = t.colour;
  state.tee.worn = t.worn !== false;
}
// "Reset" returns a measurement to the last starting point chosen.
let base = PRESETS[saved.base] ? saved.base : 'Masculine';
let fit = TEE_FITS[saved.fit] ? saved.fit : 'Regular';
let tab = saved.tab === 'body' ? 'body' : 'tee';
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...state, base, fit, tab, folded }));
  } catch { /* private browsing: carry on without saving */ }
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
const garment = createGarment(studio);
mannequin.setTone(TONES[state.tone]);
studio.setBackdrop(DROPS[state.drop]);
studio.look(0.42, state.body.height, true);
garment.dress(state.tee);

let shown = false;
const shaper = createShaper(
  (r, settled) => {
    mannequin.set(r);
    garment.set(r.garment);
    shown = true;
    if (settled) notes(r);
  },
  (busy) => {
    status.textContent = !busy ? '' : !shown ? 'Getting dressed' : state.tee.worn ? 'Settling the fabric' : '';
  }
);
const reshape = (now) => shaper.request(state.body, state.tee.worn ? state.tee : null, now);

// ---- Undo ----
const past = [];
const future = [];
const snapshot = () => JSON.stringify({ body: state.body, tee: state.tee, base, fit });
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
const travel = (from, to) => {
  if (!from.length) return;
  to.push(before);
  before = from.pop();
  const s = JSON.parse(before);
  Object.assign(state, { body: s.body, tee: s.tee });
  [base, fit] = [s.base, s.fit];
  garment.dress(state.tee);
  buildSurface();
  paint();
  save();
  reshape();
};
$('undo').addEventListener('click', () => travel(past, future));
$('redo').addEventListener('click', () => travel(future, past));
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.target.type === 'number') return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) travel(future, past);
  else travel(past, future);
});

// ---- Sliders ----
const painters = new Set();
function slider({ key, label, min, max, step = 0.5, unit = '', get, set, original, change, hover }) {
  const id = key.replace('.', '-');
  const row = document.createElement('div');
  row.className = 'm';
  row.innerHTML = `<label for="m-${id}">${label}</label>
    <button type="button" class="reset" aria-label="Reset ${label.toLowerCase()}">Reset</button>
    <span class="num"><input id="n-${id}" type="number" min="${min}" max="${max}" step="${step}" aria-label="${label}${unit ? ' in centimetres' : ''}">${unit}</span>
    <input id="m-${id}" type="range" min="${min}" max="${max}" step="${step}">`;
  const range = row.querySelector('[type=range]');
  const num = row.querySelector('[type=number]');
  const reset = row.querySelector('.reset');
  const draw = () => {
    range.value = get();
    if (document.activeElement !== num) num.value = +(+get()).toFixed(2);
    reset.hidden = Math.abs(get() - original()) < 1e-6;
  };
  range.addEventListener('input', () => { set(+range.value); paint(); change(); });
  range.addEventListener('change', commit);
  num.addEventListener('change', () => {
    set(inRange(parseFloat(num.value), { min, max }, get()));
    num.value = +(+get()).toFixed(2);
    commit();
    change();
  });
  reset.addEventListener('click', () => { set(original()); commit(); draw(); change(); });
  if (hover) {
    row.addEventListener('pointerenter', () => mannequin.measure(hover));
    row.addEventListener('pointerleave', () => mannequin.measure(null));
    row.addEventListener('focusin', (e) => e.target.matches(':focus-visible') && mannequin.measure(hover));
    row.addEventListener('focusout', () => mannequin.measure(null));
  }
  painters.add(draw);
  return { row, draw };
}

// ---- Collapsible sections, each remembering whether it was open ----
const folded = saved.folded && typeof saved.folded === 'object' ? saved.folded : {};
const sections = {};
function section(box, name, open, hint) {
  const key = `${box}/${name}`;
  if (sections[key]) return sections[key];
  const d = document.createElement('details');
  d.open = typeof folded[key] === 'boolean' ? folded[key] : open;
  const top = document.createElement('summary');
  const title = document.createElement('span');
  title.textContent = name;
  const value = document.createElement('small');
  top.append(title, value);
  d.append(top);
  d.addEventListener('toggle', () => { folded[key] = d.open; save(); });
  if (hint) painters.add(() => { value.textContent = hint(); });
  $(box).append(d);
  return (sections[key] = d);
}
const cm = (v) => +(+v).toFixed(1);
const BODY_HINTS = {
  Overall: () => `${cm(state.body.height)} cm tall`,
  'Neck and shoulders': () => `${cm(state.body.neck)}, ${cm(state.body.shoulder)}`,
  'Chest and waist': () => `${cm(state.body.chest)}, ${cm(state.body.waist)}`,
  Arms: () => `${cm(state.body.arm)}`,
  'Hips and legs': () => `${cm(state.body.hip)}, ${cm(state.body.inseam)}`,
};
section('measures', 'Overall', true, BODY_HINTS.Overall).append(document.querySelector('.type'));
for (const [k, m] of Object.entries(MEASURES))
  section('measures', m.group, m.group === 'Chest and waist', BODY_HINTS[m.group]).append(slider({ key: k, ...m, unit: 'cm', get: () => state.body[k], set: (v) => (state.body[k] = v), original: () => PRESETS[base][k], change: reshape.bind(null, false), hover: k }).row);

section('teesections', 'Fabric', true, () => state.tee.fabric).append($('fabricbox'));
section('teesections', 'Fit', true, () => Object.keys(TEE_FITS).find((n) => Object.entries(TEE_FITS[n]).every(([k, v]) => state.tee[k] === v)) ?? 'Custom').append($('fitbox'));
section('teesections', 'Neckline', false, () => (state.tee.neck === 'V' ? 'V-neck' : 'Crew neck')).append($('necks'));
const TEE_HINTS = {
  Body: () => `${cm(state.tee.chest)} wide, ${cm(state.tee.length)} long`,
  'Shoulders and sleeves': () => `${cm(state.tee.shoulder)}, ${cm(state.tee.sleeve)}`,
};
for (const [k, m] of Object.entries(TEE_MEASURES))
  section('teesections', m.group, false, TEE_HINTS[m.group]).append(slider({ key: `tee.${k}`, ...m, unit: 'cm', get: () => state.tee[k], set: (v) => (state.tee[k] = v), original: () => TEE_FITS[fit][k], change: reshape.bind(null, false) }).row);

let surfaceRows = [];
function buildSurface() {
  surfaceRows.forEach((r) => painters.delete(r.draw));
  const f = FABRICS[state.tee.fabric];
  const start = { density: f.density[2], thickness: f.thickness, fuzz: f.fuzz, heather: 0 };
  surfaceRows = Object.entries(surfaceRange(state.tee.fabric)).map(([k, m]) =>
    slider({
      key: `tee.${k}`,
      ...m,
      unit: k === 'thickness' ? 'cm' : '',
      get: () => state.tee[k],
      set: (v) => (state.tee[k] = v),
      original: () => start[k],
      change: () => {
        garment.dress(state.tee);
        if (k === 'thickness') reshape();
      },
    })
  );
  $('surface').replaceChildren(...surfaceRows.map((r) => r.row));
}

// ---- Choices ----
const chips = (box, names, pick, active, role) => {
  for (const name of names) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    if (role) b.setAttribute('role', role);
    b.addEventListener('click', () => pick(name));
    $(box).append(b);
    painters.add(() => b.setAttribute(role === 'radio' ? 'aria-checked' : 'aria-pressed', active(name)));
  }
};
chips('fabrics', Object.keys(FABRICS), (name) => {
  const f = FABRICS[name];
  Object.assign(state.tee, { fabric: name, density: f.density[2], thickness: f.thickness, fuzz: f.fuzz });
  buildSurface();
  garment.dress(state.tee);
  commit();
  paint();
  reshape();
}, (name) => state.tee.fabric === name, 'radio');
chips('fits', Object.keys(TEE_FITS), (name) => {
  fit = name;
  Object.assign(state.tee, TEE_FITS[name]);
  commit();
  paint();
  reshape();
}, (name) => Object.entries(TEE_FITS[name]).every(([k, v]) => state.tee[k] === v));
chips('necks', ['Crew', 'V'], (name) => {
  if (state.tee.neck === name) return;
  state.tee.neck = name;
  // A V needs more depth than a crew to read as one.
  if (name === 'V') state.tee.neckDrop = Math.max(state.tee.neckDrop, 15);
  else state.tee.neckDrop = Math.min(state.tee.neckDrop, TEE_FITS[fit].neckDrop);
  commit();
  paint();
  reshape();
}, (name) => state.tee.neck === name, 'radio');
$('necks').firstChild.textContent = 'Crew neck';
$('necks').lastChild.textContent = 'V-neck';

const colour = $('colour');
colour.addEventListener('input', () => { state.tee.colour = colour.value; garment.dress(state.tee); });
colour.addEventListener('change', commit);
for (const [name, c] of Object.entries(COLOURS)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = name;
  b.setAttribute('aria-label', name);
  b.style.background = c;
  b.addEventListener('click', () => { state.tee.colour = c; garment.dress(state.tee); commit(); paint(); });
  $('colours').append(b);
  painters.add(() => b.setAttribute('aria-pressed', state.tee.colour === c));
}
$('worn').addEventListener('change', () => {
  state.tee.worn = $('worn').checked;
  if (!state.tee.worn) garment.set(null);
  commit();
  reshape();
});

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
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => studio.look(VIEWS[b.dataset.view], state.body.height)));

const showTab = (name, focus) => {
  tab = name;
  for (const t of ['tee', 'body']) {
    $(`tab-${t}`).setAttribute('aria-selected', t === name);
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
    $(`panel-${t}`).hidden = t !== name;
  }
  mannequin.measure(null);
  if (focus) $(`tab-${name}`).focus();
  save();
};
for (const t of ['tee', 'body']) {
  $(`tab-${t}`).addEventListener('click', () => showTab(t));
  $(`tab-${t}`).addEventListener('keydown', (e) => ['ArrowLeft', 'ArrowRight'].includes(e.key) && showTab(t === 'tee' ? 'body' : 'tee', true));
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
function notes({ limits, measured, garment: g }) {
  const out = [];
  for (const [k, [lo, hi]] of Object.entries(limits)) {
    const v = state.body[k];
    if (v < lo - 0.25 || v > hi + 0.25) out.push(`${MEASURES[k].label} is shown at ${Math.round(v < lo ? lo : hi)} cm, the limit for this height.`);
  }
  for (const [k, v] of Object.entries(measured))
    if (Math.abs(v - state.body[k]) > 1) out.push(`${MEASURES[k].label} comes out at ${Math.round(v)} cm with these other measurements.`);
  $('note').textContent = out.join(' ') || 'Drag a tape to reshape the body. Point at one to see where it is measured.';
  if (!g) return;
  const [where, spare] = g.fit.reduce((a, q) => (q[1] < a[1] ? q : a));
  const need = Math.round(-spare);
  $('fitnote').textContent =
    need > 8 ? `Too small: it would have to stretch ${need} cm at the ${where}.`
    : need > 0 ? `Stretches ${need} cm at the ${where}.`
    : `Room to spare: ${g.fit.map(([n, v]) => `${n} ${Math.round(v)} cm`).join(', ')}.`;
}

function paint() {
  painters.forEach((f) => f());
  type.value = state.body.type;
  colour.value = state.tee.colour;
  $('worn').checked = state.tee.worn;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    const p = PRESETS[b.dataset.preset];
    b.setAttribute('aria-pressed', Object.keys(p).every((k) => p[k] === state.body[k]));
  });
}

buildSurface();
paint();
showTab(tab);
reshape(true);
