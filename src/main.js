import { DEFAULTS, MEASURES, PRESETS } from './body/body.js';
import { createMannequin } from './mannequin.js';
import { createStudio, VIEWS } from './studio.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const STORE = 'closet.mannequin.v1';
const TONES = { Plaster: '#d9d0c4', Sand: '#b98d68', Umber: '#6b4836', Graphite: '#3a3b3d' };
const DROPS = { Slate: '#8b9298', Paper: '#d3d2cd', Clay: '#a8644b', Ink: '#24282d' };

// ---- State ----
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) ?? {};
  } catch {
    return {};
  }
};
const saved = read();
const state = { body: { ...DEFAULTS }, tone: TONES[saved.tone] ? saved.tone : 'Plaster', drop: DROPS[saved.drop] ? saved.drop : 'Slate' };
for (const k of Object.keys(DEFAULTS)) {
  const r = k === 'type' ? { min: 0, max: 1 } : MEASURES[k];
  if (Number.isFinite(saved.body?.[k])) state.body[k] = Math.min(r.max, Math.max(r.min, saved.body[k]));
}
// "Reset" returns a measurement to the last preset chosen.
let base = PRESETS[saved.base] ? saved.base : 'Masculine';
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...state, base }));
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
mannequin.setTone(TONES[state.tone]);
studio.setBackdrop(DROPS[state.drop]);
studio.look(0.42, state.body.height, true);

// ---- Shape requests: quick while dragging, detailed once settled ----
let worker = null;
const local = async (job) => {
  const { generate } = await import('./body/generate.js');
  received({ data: { quality: job.quality, result: generate(job.params, job.quality) } });
};
const startWorker = () => {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = received;
    worker.onerror = () => {
      // Workers can be blocked in embedded pages: build on the main thread instead.
      worker = null;
      busy = false;
      build('fine');
    };
  } catch {
    worker = null;
  }
};
let busy = false;
let wanted = null;
let settle = 0;
let first = true;
const send = () => {
  if (busy || !wanted) return;
  busy = true;
  const job = wanted;
  wanted = null;
  if (worker) worker.postMessage(job);
  else local(job);
};
const build = (quality) => {
  wanted = { params: { ...state.body }, quality };
  send();
};
function received({ data }) {
  busy = false;
  mannequin.set(data.result);
  if (!wanted) showLimits(data.result.limits, data.result.measured);
  if (first) {
    first = false;
    status.textContent = '';
  }
  send();
}
const reshape = () => {
  build('coarse');
  clearTimeout(settle);
  settle = setTimeout(() => build('fine'), 180);
};

// ---- Controls ----
const form = $('measures');
const rows = {};
for (const [key, m] of Object.entries(MEASURES)) {
  const row = document.createElement('div');
  row.className = 'm';
  row.innerHTML = `<label for="m-${key}">${m.label}</label>
    <button type="button" class="reset" aria-label="Reset ${m.label.toLowerCase()}">Reset</button>
    <span class="num"><input id="n-${key}" type="number" min="${m.min}" max="${m.max}" step="0.5" aria-label="${m.label} in centimetres">cm</span>
    <input id="m-${key}" type="range" min="${m.min}" max="${m.max}" step="0.5">`;
  form.append(row);
  rows[key] = { row, range: row.querySelector('[type=range]'), num: row.querySelector('[type=number]'), reset: row.querySelector('.reset') };
}
const type = $('m-type');

const past = [];
const future = [];
let before = JSON.stringify(state.body);
const commit = () => {
  const now = JSON.stringify(state.body);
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
  state.body = JSON.parse(before);
  paint();
  save();
  reshape();
};

const showLimits = (l, measured) => {
  const out = Object.entries(l).filter(([k, [lo, hi]]) => state.body[k] < lo - 0.25 || state.body[k] > hi + 0.25);
  const notes = out.map(([k, [lo, hi]]) => `${MEASURES[k].label} is shown at ${Math.round(state.body[k] < lo ? lo : hi)} cm, the limit for this height.`);
  for (const [k, v] of Object.entries(measured))
    if (Math.abs(v - state.body[k]) > 1) notes.push(`${MEASURES[k].label} comes out at ${Math.round(v)} cm with these other measurements.`);
  $('note').textContent = notes.join(' ') || 'Drag a tape to reshape the body. Point at one to see where it is measured.';
};
function paint() {
  for (const [k, r] of Object.entries(rows)) {
    r.range.value = state.body[k];
    if (document.activeElement !== r.num) r.num.value = state.body[k];
    r.reset.hidden = state.body[k] === PRESETS[base][k];
  }
  type.value = state.body.type;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    const p = PRESETS[b.dataset.preset];
    b.setAttribute('aria-pressed', Object.keys(p).every((k) => p[k] === state.body[k]));
  });
}

let hovered = null;
let focused = null;
const point = () => mannequin.measure(focused ?? hovered);
for (const [k, r] of Object.entries(rows)) {
  r.range.addEventListener('input', () => {
    state.body[k] = +r.range.value;
    paint();
    reshape();
  });
  r.range.addEventListener('change', commit);
  r.num.addEventListener('change', () => {
    const v = parseFloat(r.num.value);
    if (Number.isFinite(v)) state.body[k] = Math.min(MEASURES[k].max, Math.max(MEASURES[k].min, v));
    r.num.value = state.body[k];
    commit();
    reshape();
  });
  r.reset.addEventListener('click', () => {
    state.body[k] = PRESETS[base][k];
    commit();
    reshape();
  });
  r.row.addEventListener('pointerenter', () => { hovered = k; point(); });
  r.row.addEventListener('pointerleave', () => { hovered = null; point(); });
  r.row.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) { focused = k; point(); } });
  r.row.addEventListener('focusout', () => { focused = null; point(); });
}
form.addEventListener('submit', (e) => e.preventDefault());
type.addEventListener('input', () => { state.body.type = +type.value; paint(); reshape(); });
type.addEventListener('change', commit);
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
document.querySelectorAll('[data-preset]').forEach((b) =>
  b.addEventListener('click', () => {
    base = b.dataset.preset;
    state.body = { ...PRESETS[base] };
    commit();
    paint();
    save();
    reshape();
  })
);
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => studio.look(VIEWS[b.dataset.view], state.body.height)));

const swatches = (id, set, name, apply) => {
  for (const [label, colour] of Object.entries(set)) {
    const l = document.createElement('label');
    l.title = label;
    l.innerHTML = `<input type="radio" id="${id}-${label}" name="${id}" aria-label="${label}"><span style="background:${colour}"></span>`;
    const i = l.firstChild;
    i.checked = state[name] === label;
    i.addEventListener('change', () => {
      state[name] = label;
      apply(colour);
      save();
    });
    $(id).append(l);
  }
};
swatches('tones', TONES, 'tone', mannequin.setTone);
swatches('drops', DROPS, 'drop', studio.setBackdrop);

paint();
startWorker();
build('fine');
