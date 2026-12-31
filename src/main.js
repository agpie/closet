import { DEFAULTS, MEASURES, PRESETS } from './body/body.js';
import { checkGraphic, FINISHES, GRAPHIC, MOST, newGraphic, PLACES } from './garment/graphics.js';
import { layerOrder } from './garment/order.js';
import { FABRICS } from './garment/fabrics.js';
import { GARMENTS } from './garment/specs.js';
import { createGarment } from './garment/view.js';
import { addImage, getImage, preparedImage, tidyImages } from './images.js';
import { createMannequin } from './mannequin.js';
import { createPhotoMode } from './photo.js';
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
  heather: { label: FABRICS[fabric].denim ? 'Fading' : 'Marl', min: 0, max: 1, step: 0.01 },
});
const NAMES = Object.keys(GARMENTS);
const state = {
  body: { ...DEFAULTS },
  tone: TONES[saved.tone] ? saved.tone : 'Plaster',
  drop: DROPS[saved.drop] ? saved.drop : 'Slate',
};
for (const k of Object.keys(DEFAULTS)) state.body[k] = inRange(saved.body?.[k], k === 'type' ? { min: 0, max: 1 } : MEASURES[k], state.body[k]);
const usual = (fabric) => ({ density: FABRICS[fabric].density[2], thickness: FABRICS[fabric].thickness, fuzz: FABRICS[fabric].fuzz, heather: FABRICS[fabric].denim ? 0.3 : 0 });
const fits = {};
for (const g of NAMES) {
  const spec = GARMENTS[g];
  const item = (state[g] = { ...spec.start, worn: true, art: [], photo: null });
  const old = saved[g];
  // The tee's fit used to be saved on its own.
  const fit = saved.fits?.[g] ?? (g === 'tee' ? saved.fit : null);
  fits[g] = Object.hasOwn(spec.fits, fit ?? '') ? fit : spec.usualFit ?? 'Regular';
  if (!old || typeof old !== 'object') continue;
  if (spec.fabrics.includes(old.fabric)) Object.assign(item, { fabric: old.fabric }, usual(old.fabric));
  for (const [k, q] of Object.entries({ ...spec.measures, ...surfaceRange(item.fabric) })) item[k] = inRange(old[k], q, item[k]);
  for (const [k, c] of Object.entries(spec.choices ?? {})) if (Object.hasOwn(c.options, old[k] ?? '')) item[k] = old[k];
  item.tucked = old.tucked === true;
  if (Array.isArray(old.art)) item.art = old.art.map((a) => checkGraphic(g, a)).filter(Boolean).slice(0, MOST);
  if (typeof old.photo === 'string') item.photo = old.photo;
  if (/^#[0-9a-f]{6}$/i.test(old.colour)) item.colour = old.colour;
  item.worn = old.worn !== false;
}
// "Reset" returns a measurement to the last starting point chosen.
let base = PRESETS[saved.base] ? saved.base : 'Masculine';
const TABS = [...NAMES, 'body'];
let tab = TABS.includes(saved.tab) ? saved.tab : NAMES[NAMES.length - 1];
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...state, base, fits, tab, folded }));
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
const views = Object.fromEntries(NAMES.map((g) => [g, createGarment(studio, g, preparedImage)]));
mannequin.setTone(TONES[state.tone]);
studio.setBackdrop(DROPS[state.drop]);
studio.look(0.42, state.body.height, true);
const dress = (g) => {
  views[g].dress(state[g]);
  views[g].decorate(state[g].art);
};
NAMES.forEach(dress);

let shown = false;
const shaper = createShaper(
  (r, settled) => {
    mannequin.set(r);
    NAMES.forEach((g) => views[g].set(r.garments[g]));
    shown = true;
    if (settled) notes(r);
  },
  (busy) => {
    status.textContent = !busy ? '' : !shown ? 'Getting dressed' : NAMES.some((g) => state[g].worn) ? 'Settling the fabric' : '';
  }
);
const reshape = (now) =>
  shaper.request(state.body, Object.fromEntries(NAMES.filter((g) => state[g].worn).map((g) => [g, state[g]])), now);

// ---- Undo ----
const past = [];
const future = [];
const snapshot = () => JSON.stringify({ body: state.body, ...Object.fromEntries(NAMES.map((g) => [g, state[g]])), base, fits });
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
  state.body = s.body;
  base = s.base;
  Object.assign(fits, s.fits);
  for (const g of NAMES) {
    state[g] = s[g];
    dress(g);
    buildSurface[g]();
    buildArt[g]();
  }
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

// ---- Garment panels, one per tab, built from the garment's description ----
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const chips = (names, pick, active, radio) => {
  const box = el('div', { className: 'chips' });
  if (radio) box.setAttribute('role', 'radiogroup');
  for (const [name, label] of Object.entries(names)) {
    const b = el('button', { type: 'button', textContent: label });
    if (radio) b.setAttribute('role', 'radio');
    b.addEventListener('click', () => pick(name));
    painters.add(() => b.setAttribute(radio ? 'aria-checked' : 'aria-pressed', active(name)));
    box.append(b);
  }
  return box;
};
const same = (names) => Object.fromEntries(names.map((n) => [n, n]));
const buildSurface = {};
const buildArt = {};
let complain = 0;
const say = (text) => {
  status.textContent = text;
  clearTimeout(complain);
  complain = setTimeout(() => { if (status.textContent === text) status.textContent = ''; }, 6000);
};
const fileButton = (label, use) => {
  const input = el('input', { type: 'file', accept: 'image/*' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try {
      await use(file);
    } catch (e) {
      say(e.message);
    }
  });
  return el('label', { className: 'file' }, input, label);
};
const fitNotes = {};
const addTo = {};

for (const g of NAMES) {
  const spec = GARMENTS[g];
  const item = () => state[g];
  const button = el('button', { type: 'button', id: `tab-${g}`, textContent: spec.label });
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-controls', `panel-${g}`);
  $('tab-body').before(button);
  const panel = el('section', { id: `panel-${g}` });
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', `tab-${g}`);
  const worn = el('input', { type: 'checkbox', id: `worn-${g}` });
  const box = el('div', { id: `sections-${g}` });
  const tuck = el('input', { type: 'checkbox', id: `tuck-${g}` });
  const tuckRow = el('label', { className: 'switch' }, tuck, ' Tuck it in');
  if (!spec.bottom && !spec.outer) {
    tuck.addEventListener('change', () => {
      item().tucked = tuck.checked;
      // Whatever is underneath goes in too, and untucking frees what is on top.
      const tops = NAMES.filter((k) => !GARMENTS[k].bottom && !GARMENTS[k].outer);
      const at = tops.indexOf(g);
      tops.forEach((k, i) => {
        if (tuck.checked ? i < at : i > at) state[k].tucked = tuck.checked;
      });
      commit();
      paint();
      reshape();
    });
    painters.add(() => {
      tuck.checked = !!item().tucked;
      tuckRow.hidden = !NAMES.some((k) => GARMENTS[k].bottom && state[k].worn) || !item().worn;
    });
  }
  panel.append(el('label', { className: 'switch' }, worn, ` Wear the ${spec.label.toLowerCase()}`), ...(spec.bottom || spec.outer ? [] : [tuckRow]), box);
  $('panel-body').before(panel);
  painters.add(() => { worn.checked = item().worn; });
  worn.addEventListener('change', () => {
    item().worn = worn.checked;
    if (!worn.checked) views[g].set(null);
    commit();
    paint();
    reshape();
  });
  const part = (name, open, hint) => section(box.id, name, open, hint);
  const redress = () => dress(g);

  // Fabric
  const colour = el('input', { type: 'color', id: `colour-${g}` });
  colour.addEventListener('input', () => { item().colour = colour.value; redress(); });
  colour.addEventListener('change', commit);
  painters.add(() => { colour.value = item().colour; });
  const dots = el('div', { className: 'dots' });
  for (const [name, c] of Object.entries(COLOURS)) {
    const b = el('button', { type: 'button', title: name });
    b.setAttribute('aria-label', name);
    b.style.background = c;
    b.addEventListener('click', () => { item().colour = c; redress(); commit(); paint(); });
    painters.add(() => b.setAttribute('aria-pressed', item().colour === c));
    dots.append(b);
  }
  const surface = el('div');
  part('Fabric', true, () => item().fabric).append(
    chips(same(spec.fabrics), (name) => {
      Object.assign(item(), { fabric: name }, usual(name));
      buildSurface[g]();
      redress();
      commit();
      paint();
      reshape();
    }, (name) => item().fabric === name, true),
    el('div', { className: 'colour' }, el('label', { htmlFor: colour.id, textContent: 'Colour' }), dots, colour),
    surface
  );
  let rows = [];
  buildSurface[g] = () => {
    rows.forEach((q) => painters.delete(q.draw));
    const start = usual(item().fabric);
    rows = Object.entries(surfaceRange(item().fabric)).map(([k, m]) =>
      slider({
        key: `${g}.${k}`,
        ...m,
        unit: k === 'thickness' ? 'cm' : '',
        get: () => item()[k],
        set: (v) => (item()[k] = v),
        original: () => start[k],
        change: () => {
          redress();
          if (k === 'thickness') reshape();
        },
      })
    );
    surface.replaceChildren(...rows.map((q) => q.row));
  };

  // Fit
  const matches = (name) => Object.entries(spec.fits[name]).every(([k, v]) => item()[k] === v);
  fitNotes[g] = el('p', { className: 'note' });
  part('Fit', true, () => Object.keys(spec.fits).find(matches) ?? 'Custom').append(
    chips(same(Object.keys(spec.fits)), (name) => {
      fits[g] = name;
      Object.assign(item(), spec.fits[name]);
      if (spec.measures.neckDrop && item().neck !== 'Crew') neckDefaults();
      commit();
      paint();
      reshape();
    }, matches),
    fitNotes[g]
  );

  // Some choices only read as themselves with the right proportions.
  const neckDefaults = () => {
    if (spec.outer) {
      const ribbed = item().neck === 'Stand';
      Object.assign(item(), { rib: ribbed ? 6 : 0, cuffRib: ribbed ? 6 : 0, collar: { Shirt: 5, Lapel: 4.5, Stand: 4 }[item().neck] });
      item().cuff = ribbed ? 9.5 : spec.fits[fits[g]].cuff;
      return;
    }
    const f = spec.fits[fits[g]];
    item().neckDrop = item().neck === 'V' ? Math.max(f.neckDrop, 15) : f.neckDrop;
    item().collar = item().neck === 'Roll' ? 7 : f.collar;
  };
  for (const [k, c] of Object.entries(spec.choices ?? {})) {
    const box2 = chips(c.options, (name) => {
      if (item()[k] === name) return;
      item()[k] = name;
      if (k === 'neck') neckDefaults();
      commit();
      paint();
      reshape();
    }, (name) => item()[k] === name, true);
    const first = Object.values(spec.choices).find((q) => q.group === c.group);
    part(c.group, false, () => first.options[item()[Object.keys(spec.choices).find((q) => spec.choices[q] === first)]]).append(...(c.label ? [el('p', { className: 'sub', textContent: c.label })] : []), box2);
  }

  // Graphics
  const list = el('div');
  const addGraphic = (img, more) => {
    if (item().art.length >= MOST) return say(`Each garment can carry ${MOST} graphics. Remove one first.`);
    // Start somewhere free, if there is anywhere.
    const place = Object.keys(PLACES[g]).find((p) => !item().art.some((a) => a.place === p));
    item().art.push(newGraphic(g, img, place, more));
    buildArt[g]();
    redress();
    commit();
    paint();
  };
  addTo[g] = addGraphic;
  let artDraws = [];
  buildArt[g] = () => {
    artDraws.forEach((d) => painters.delete(d));
    artDraws = [];
    const keep = (fn) => {
      const known = new Set(painters);
      const made = fn();
      for (const d of painters) if (!known.has(d)) artDraws.push(d);
      return made;
    };
    list.replaceChildren(
      ...item().art.map((_, i) =>
        keep(() => {
          const art = () => item().art[i] ?? {};
          const preview = el('canvas', { width: 88, height: 88 });
          const drawPreview = async () => {
            const pic = await preparedImage(art().img, art().cut ?? 0);
            const c = preview.getContext('2d');
            c.clearRect(0, 0, 88, 88);
            if (!pic) return;
            const k = Math.min(88 / pic.width, 88 / pic.height);
            c.drawImage(pic, (88 - pic.width * k) / 2, (88 - pic.height * k) / 2, pic.width * k, pic.height * k);
          };
          drawPreview();
          const remove = el('button', { type: 'button', className: 'plain', textContent: 'Remove' });
          remove.addEventListener('click', () => {
            item().art.splice(i, 1);
            buildArt[g]();
            redress();
            commit();
            paint();
          });
          const pick = (key) => (name) => {
            art()[key] = name;
            if (key === 'place') Object.assign(art(), { x: 0, y: 0, size: PLACES[g][name].size });
            redress();
            commit();
            paint();
          };
          return el('div', { className: 'art' },
            el('div', { className: 'arthead' }, preview, remove),
            chips(same(Object.keys(PLACES[g])), pick('place'), (n) => art().place === n, true),
            chips(FINISHES, pick('finish'), (n) => art().finish === n, true),
            ...Object.entries(GRAPHIC).map(([k, m]) =>
              slider({
                key: `${g}.art${i}.${k}`,
                ...m,
                get: () => art()[k] ?? 0,
                set: (v) => (art()[k] = v),
                original: () => (k === 'size' ? PLACES[g][art().place]?.size ?? 10 : 0),
                change: () => {
                  redress();
                  if (k === 'cut') drawPreview();
                },
              }).row
            )
          );
        })
      )
    );
  };
  part('Graphics', false, () => (item().art.length ? `${item().art.length} added` : 'None')).append(
    fileButton('Add a logo or print', async (file) => addGraphic(await addImage(file))),
    list
  );

  // Reference photo
  const photoTools = el('div', { className: 'row' });
  part('Reference photo', false, () => (item().photo ? 'Added' : 'None')).append(
    el('p', { className: 'note', textContent: 'Keep a photo of the real thing beside the model. You can pick its colour, or cut a logo out of it.' }),
    photoTools
  );
  const drop = el('button', { type: 'button', className: 'plain', textContent: 'Remove photo' });
  drop.addEventListener('click', () => { item().photo = null; commit(); paint(); });
  photoTools.append(fileButton('Choose a photo', async (file) => {
    item().photo = await addImage(file, 1600);
    commit();
    paint();
  }), drop);
  painters.add(() => { drop.hidden = !item().photo; });

  const hints = {
    Body: () => `${cm(item().chest)} wide, ${cm(item().length)} long`,
    'Shoulders and sleeves': () => `${cm(item().shoulder)}, ${cm(item().sleeve)}`,
    'Waist and hips': () => `${cm(item().waist)}, ${cm(item().hip)}`,
    Legs: () => `${cm(item().inseam)} long, ${cm(item().hem)} hem`,
  };
  for (const [k, m] of Object.entries(spec.measures))
  {
    const { row } = slider({ key: `${g}.${k}`, ...m, unit: 'cm', get: () => item()[k], set: (v) => (item()[k] = v), original: () => spec.fits[fits[g]][k] ?? spec.start[k], change: () => reshape() });
    // Lapel width, for one, means nothing without lapels.
    if (m.only) painters.add(() => { row.hidden = Object.entries(m.only).some(([q, v]) => item()[q] !== v); });
    part(m.group, false, hints[m.group]).append(row);
  }
}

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

// ---- Reference photo beside the model ----
const ref = $('ref');
const refCanvas = $('refphoto');
let refId = null;
let refMode = null;
const setRefMode = (mode) => {
  refMode = refMode === mode ? null : mode;
  ref.classList.toggle('big', !!refMode);
  $('refpick').setAttribute('aria-pressed', refMode === 'pick');
  $('refcrop').setAttribute('aria-pressed', refMode === 'crop');
  $('refhint').textContent = { pick: 'Click the cloth, away from shadows and shine.', crop: 'Drag a box round the logo.' }[refMode] ?? '';
};
const showRef = async () => {
  const id = tab === 'body' ? null : state[tab].photo;
  if (id === refId && !ref.hidden === !!id) return;
  refId = id;
  if (refMode) setRefMode(refMode);
  const pic = id && (await getImage(id));
  if (id !== refId) return;
  ref.hidden = !pic;
  if (!pic) return;
  [refCanvas.width, refCanvas.height] = [pic.width, pic.height];
  refCanvas.getContext('2d', { willReadFrequently: true }).drawImage(pic, 0, 0);
};
painters.add(showRef);
$('refpick').addEventListener('click', () => setRefMode('pick'));
$('refcrop').addEventListener('click', () => setRefMode('crop'));
const refPoint = (e) => {
  const b = refCanvas.getBoundingClientRect();
  return [((e.clientX - b.left) / b.width) * refCanvas.width, ((e.clientY - b.top) / b.height) * refCanvas.height].map((v, i) => Math.min(i ? refCanvas.height : refCanvas.width, Math.max(0, v)));
};
let boxFrom = null;
const cropBox = $('refbox');
refCanvas.addEventListener('pointerdown', (e) => {
  if (!refMode) return;
  e.preventDefault();
  const [x, y] = refPoint(e);
  if (refMode === 'pick') {
    // Average a small patch, so weave and noise don't decide the colour.
    const r = Math.max(3, Math.round(refCanvas.width / 110));
    const px = refCanvas.getContext('2d').getImageData(Math.max(0, x - r), Math.max(0, y - r), r * 2, r * 2).data;
    const sum = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      for (let c = 0; c < 3; c++) sum[c] += px[i + c];
      count++;
    }
    if (!count) return;
    state[tab].colour = `#${sum.map((v) => Math.round(v / count).toString(16).padStart(2, '0')).join('')}`;
    dress(tab);
    commit();
    paint();
    return;
  }
  boxFrom = [x, y];
  refCanvas.setPointerCapture(e.pointerId);
});
const boxNow = (e) => {
  const [x, y] = refPoint(e);
  return [Math.min(x, boxFrom[0]), Math.min(y, boxFrom[1]), Math.abs(x - boxFrom[0]), Math.abs(y - boxFrom[1])];
};
refCanvas.addEventListener('pointermove', (e) => {
  if (!boxFrom) return;
  const [x, y, w, h] = boxNow(e);
  const pc = (v, of) => `${(v / of) * 100}%`;
  Object.assign(cropBox.style, { left: pc(x, refCanvas.width), top: pc(y, refCanvas.height), width: pc(w, refCanvas.width), height: pc(h, refCanvas.height) });
  cropBox.hidden = false;
});
refCanvas.addEventListener('pointerup', async (e) => {
  if (!boxFrom) return;
  const [x, y, w, h] = boxNow(e).map(Math.round);
  boxFrom = null;
  cropBox.hidden = true;
  if (w < 8 || h < 8) return;
  const cut = Object.assign(document.createElement('canvas'), { width: w, height: h });
  cut.getContext('2d').drawImage(refCanvas, x, y, w, h, 0, 0, w, h);
  const g = tab;
  addTo[g](await addImage(cut), { cut: 0.2 });
  sections[`sections-${g}/Graphics`].open = true;
  setRefMode('crop');
});

const showTab = (name, focus) => {
  tab = name;
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', t === name);
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
    $(`panel-${t}`).hidden = t !== name;
  }
  mannequin.measure(null);
  showRef();
  if (focus) $(`tab-${name}`).focus();
  save();
};
TABS.forEach((t, i) => {
  $(`tab-${t}`).addEventListener('click', () => showTab(t));
  $(`tab-${t}`).addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) showTab(TABS[(i + step + TABS.length) % TABS.length], true);
  });
});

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
    const [where, spare] = shape.fit.reduce((a, q) => (q[1] < a[1] ? q : a));
    const need = Math.round(-spare);
    const { order } = layerOrder(Object.fromEntries(NAMES.filter((k) => state[k].worn).map((k) => [k, state[k]])));
    const over = order.slice(0, order.indexOf(g)).map((k) => GARMENTS[k].label.toLowerCase());
    fitNotes[g].textContent =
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

NAMES.forEach((g) => { buildSurface[g](); buildArt[g](); });
paint();
showTab(tab);
reshape(true);
createPhotoMode(studio, say);

// Forget pictures that no garment uses. Undo starts afresh on each visit.
tidyImages(new Set(NAMES.flatMap((g) => [state[g].photo, ...state[g].art.map((a) => a.img)]).filter(Boolean)));
