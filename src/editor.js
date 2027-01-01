// Making and changing clothes, one step at a time. The mannequin wears only the
// piece being made; whatever it had on comes back afterwards.
import { button, cm, el, same } from './controls.js';
import { FABRICS } from './garment/fabrics.js';
import { FINISHES, GRAPHIC, MOST, newGraphic, PLACES } from './garment/graphics.js';
import { describe, freshGarment, infoForCopy, readGarment, readInfo, sameItem, surfaceRange, usual } from './garment/item.js';
import { kindOf, SLOTS } from './garment/order.js';
import { GARMENTS } from './garment/specs.js';
import { CATEGORIES, sizesOf, TYPES, typesIn } from './garment/types.js';
import { addImage, preparedImage } from './images.js';

const $ = (id) => document.getElementById(id);
// Whether a setting means anything for this piece.
const applies = (only, item) => Object.entries(only).every(([k, v]) => [v].flat().includes(item[k]));
const COLOURS = { White: '#f1efe9', Black: '#1d1d1f', Grey: '#8d8f92', Navy: '#26324a', Olive: '#5c5f3e', Rust: '#9c4a2f' };
const STEPS = { type: 'Type', shape: 'Shape', fabric: 'Fabric', measure: 'Measure', logos: 'Logos', about: 'About' };
const DRAWN = {
  tee: 'M17 8l-12 6 5 10 5-2v20h18V22l5 2 5-10-12-6c-2 4-12 4-14 0z',
  jumper: 'M17 8L8 13 4 38l6 1 5-17v20h18V22l5 17 6-1-4-25-9-5c-2 4-12 4-14 0zM15 38h18',
  trousers: 'M15 6h18l3 37h-8l-4-25-4 25h-8zM15 11h18',
  shorts: 'M13 10h22l4 24H27l-3-14-3 14H9zM13 15h22',
  coat: 'M18 5l-9 4-4 24 6 1 4-14v25h18V20l4 14 6-1-4-24-9-4-6 9zM24 14v31M18 27h3M27 27h3',
  lapel: 'M18 7L8 12 4 38l6 1 5-17v21h18V22l5 17 6-1-4-25-10-5-6 14zM18 7l-3 8 3 1 6 6 6-6 3-1-3-8M24 22v21',
  jacket: 'M18 7L8 12 4 38l6 1 5-17v21h18V22l5 17 6-1-4-25-10-5-6 8zM24 15v28M18 29h3M27 29h3',
};
Object.assign(DRAWN, {
  vest: 'M16 6c1 8-1 12-6 15v21h28V21c-5-3-7-7-6-15h-4c0 9-8 9-8 0z',
  shirt: 'M18 8L8 13 4 38l6 1 5-17v21h18V22l5 17 6-1-4-25-10-5M18 8l6 6 6-6M18 8l-2 6 5 2 3-2 3 2 5-2-2-6M24 14v29',
  shortshirt: 'M18 8l-13 6 5 10 5-2v20h18V22l5 2 5-10-13-6M18 8l6 6 6-6M18 8l-2 6 5 2 3-2 3 2 5-2-2-6M24 14v28',
  polo: 'M18 8l-13 6 5 10 5-2v20h18V22l5 2 5-10-13-6M18 8l6 6 6-6M18 8l-2 6 5 2 3-2 3 2 5-2-2-6M24 14v11',
  hoodie: 'M17 10L8 14 4 38l6 1 5-16v19h18V23l5 16 6-1-4-24-9-4M17 10c-1-5 3-6 7-6s8 1 7 6c-2 4-5 6-7 7-2-1-5-3-7-7zM19 41l2-10h6l2 10',
  ziphoodie: 'M17 10L8 14 4 38l6 1 5-16v19h18V23l5 16 6-1-4-24-9-4M17 10c-1-5 3-6 7-6s8 1 7 6c-2 4-5 6-7 7-2-1-5-3-7-7zM24 17v25',
  cargos: 'M15 6h18l3 37h-8l-4-25-4 25h-8zM15 11h18M12 23h6v8h-6M36 23h-6v8h6',
  joggers: 'M15 6h18l2 32-1 5h-5l-5-25-5 25h-5l-1-5zM15 11h18M14 38h6M34 38h-6M23 11v5M25 11v6',
});
const DRAWING = { vest: 'vest', gymvest: 'vest', shortshirt: 'shortshirt', polo: 'polo', hoodie: 'hoodie', ziphoodie: 'ziphoodie', cargos: 'cargos', sweatpants: 'joggers', gymshorts: 'shorts', swimshorts: 'shorts', shorts: 'shorts', coat: 'coat', blazer: 'lapel', suitjacket: 'lapel', leather: 'lapel' };

export function createEditor({ state, fits, ui, painters, closet, dress, swapIn, commit, clearHistory, paint, reshape, say, infoFields, ask, look, go, onStash }) {
  const { slider, chips, fileButton, fold } = ui;
  const kinds = Object.keys(GARMENTS);
  // Which worn piece each form is editing.
  const slots = Object.fromEntries(kinds.map((g) => [g, g]));
  const buildSurface = {};
  const buildArt = {};
  const fitNotes = {};
  const addTo = {};
  const forms = {};
  let draft = null; // { kind, type, id, info, was, finish }
  let at = 'type';
  let stash = null;

  const makeForm = (g) => {
    const spec = GARMENTS[g];
    const item = () => state[slots[g]];
    const redress = () => dress(slots[g]);
    const step = Object.fromEntries(['shape', 'fabric', 'measure', 'logos'].map((s) => [s, el('div', { id: `${s}-${g}`, hidden: true })]));
    forms[g] = step;
    $('forms').append(...Object.values(step));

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
    step.fabric.append(
      el('h2', { textContent: 'Fabric' }),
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
    const matches = (name) => Object.entries(sizesOf(item().type, name)).every(([k, v]) => item()[k] === v);
    fitNotes[g] = el('p', { className: 'note' });
    step.shape.append(
      el('h2', { textContent: 'Fit' }),
      chips(same(Object.keys(spec.fits)), (name) => {
        fits[slots[g]] = name;
        Object.assign(item(), sizesOf(item().type, name));
        if (spec.measures.neckDrop && item().neck !== 'Crew') neckDefaults();
        commit();
        paint();
        reshape();
      }, matches),
      fitNotes[g]
    );

    // Some choices only read as themselves with the right proportions.
    const neckDefaults = () => {
      if (g === 'shirt') return;
      if (spec.outer) {
        const ribbed = ['Stand', 'Hood'].includes(item().neck);
        Object.assign(item(), { rib: ribbed ? 6 : 0, cuffRib: ribbed ? 6 : 0, collar: { Shirt: 5, Lapel: 4.5, Stand: 4, Hood: 4 }[item().neck] });
        item().cuff = ribbed ? 9.5 : spec.fits[fits[slots[g]]].cuff;
        return;
      }
      const f = spec.fits[fits[slots[g]]];
      item().neckDrop = item().neck === 'V' ? Math.max(f.neckDrop, 15) : f.neckDrop;
      item().collar = item().neck === 'Roll' ? 7 : f.collar;
    };
    for (const [k, c] of Object.entries(spec.choices ?? {})) {
      const box2 = chips(c.options, (name) => {
        if (item()[k] === name) return;
        item()[k] = name;
        if (k === 'neck') neckDefaults();
        // Straps are narrower than a shoulder with a sleeve on it.
        if (k === 'arms') Object.assign(item(), { shoulder: name === 'None' ? 32 : spec.fits[fits[slots[g]]].shoulder });
        commit();
        paint();
        reshape();
      }, (name) => item()[k] === name, true);
      const head = el('h2', { textContent: c.label ?? (k === 'style' ? 'Style' : c.group) });
      step.shape.append(head, box2);
      if (c.only) painters.add(() => { head.hidden = box2.hidden = !applies(c.only, item()); });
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
              if (key === 'place') look(g, name);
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
    step.logos.append(
      el('p', { className: 'note', textContent: `Add up to ${MOST} logos or prints. Skip this if it has none.` }),
      fileButton('Add a logo or print', async (file) => addGraphic(await addImage(file))),
      list
    );

    // Reference photo
    const photoTools = el('div', { className: 'row' });
    step.fabric.append(
      el('h2', { textContent: 'Reference photo' }),
      el('p', { className: 'note', textContent: 'Keep a photo of the real thing in view. You can pick its colour, or cut a logo out of it.' }),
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
    const folds = {};
    for (const [k, m] of Object.entries(spec.measures)) {
      const { row } = slider({ key: `${g}.${k}`, ...m, unit: 'cm', get: () => item()[k], set: (v) => (item()[k] = v), original: () => sizesOf(item().type, fits[slots[g]])[k] ?? spec.start[k], change: () => reshape() });
      // Lapel width, for one, means nothing without lapels.
      if (m.only) painters.add(() => { row.hidden = !applies(m.only, item()); });
      if (!folds[m.group]) {
        const d = (folds[m.group] = fold(step.measure, m.group, { open: !Object.keys(folds).length, hint: hints[m.group], group: `measure-${g}` }));
        d.addEventListener('toggle', () => { if (d.open && draft?.kind === g && at === 'measure') look(g, m.group); });
      }
      folds[m.group].append(row);
    }
  };
  kinds.forEach(makeForm);
  kinds.forEach((g) => { buildSurface[g](); buildArt[g](); });

  // ---- Steps ----
  const list = () => Object.keys(STEPS).filter((s) => s !== 'type' || !draft?.id);
  const foot = $('foot');
  const back = button('Back', () => show(list()[list().indexOf(at) - 1]));
  const next = button('Next', () => show(list()[list().indexOf(at) + 1]), { className: 'go' });
  const store = button('Save to closet', () => save(false), { className: 'go' });
  const extra = button('Save as new', () => save(true));
  foot.append(back, el('span', { className: 'gap' }), extra, next, store);

  const choose = (type) => {
    const g = TYPES[type].kind;
    if (draft.type !== type) {
      if (draft.kind && draft.kind !== g) state[draft.kind] = { ...state[draft.kind], worn: false };
      Object.assign(draft, { kind: g, type });
      slots[g] = g;
      const { fit, spec } = freshGarment(type);
      fits[g] = fit;
      swapIn(g, { ...spec, worn: true, tucked: false, item: null });
      commit();
      clearHistory();
      reshape();
    }
    show('shape');
  };
  for (const c of CATEGORIES) {
    const row = el('div', { className: 'typerow' });
    for (const type of typesIn(c)) {
      const t = TYPES[type];
      const b = button('', () => choose(type));
      b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${DRAWN[DRAWING[type] ?? t.kind]}"/></svg>`;
      b.append(el('span', { textContent: t.label }));
      painters.add(() => b.setAttribute('aria-pressed', draft?.type === type && !draft?.id));
      row.append(b);
    }
    $('step-type').append(el('h2', { textContent: c }), row);
  }

  // About: the name, and what you know about the real thing.
  const name = el('input', { type: 'text', id: 'piece-name', maxLength: 60 });
  name.addEventListener('input', () => { state[slots[draft.kind]].name = name.value; paint(); });
  name.addEventListener('change', commit);
  const about = $('step-about');
  const drawAbout = () => {
    const { fields, each } = infoFields(() => draft.info, (change) => { draft.info = change(draft.info); paint(); }, 'new');
    // A piece can be filed as anything made from the same blank.
    const filed = el('select', { id: 'piece-type' });
    for (const c of CATEGORIES) {
      const same = typesIn(c).filter((t) => TYPES[t].kind === draft.kind);
      if (same.length) filed.append(el('optgroup', { label: c }, ...same.map((t) => el('option', { value: t, textContent: TYPES[t].label }))));
    }
    filed.value = state[slots[draft.kind]].type;
    filed.addEventListener('change', () => { state[slots[draft.kind]].type = filed.value; commit(); paint(); });
    about.replaceChildren(
      el('div', { className: 'field' }, el('label', { htmlFor: name.id, textContent: 'Name' }), name),
      el('div', { className: 'field' }, el('label', { htmlFor: filed.id, textContent: 'File under' }), filed),
      fields, each
    );
  };

  const dirty = () => {
    if (!draft?.kind) return false;
    if (!draft.id) return true;
    const r = closet.item(draft.id);
    return !r || !sameItem(draft.kind, r.spec, state[slots[draft.kind]]) || r.fit !== fits[slots[draft.kind]] || JSON.stringify(readInfo(r.info)) !== JSON.stringify(draft.info);
  };
  const steps = $('steps');
  for (const [s, label] of Object.entries(STEPS)) {
    const b = button(label, () => show(s));
    painters.add(() => {
      if (!draft) return;
      b.hidden = !list().includes(s);
      b.disabled = !draft.kind && s !== 'type';
      if (at === s) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    steps.append(b);
  }
  painters.add(() => {
    if (!draft) return;
    const all = list();
    back.hidden = at === all[0];
    next.hidden = at === 'about' || !draft.kind;
    store.hidden = !draft.id && at !== 'about';
    store.textContent = draft.id ? 'Save changes' : 'Save to closet';
    store.disabled = !dirty();
    extra.hidden = !draft.id || !dirty();
    next.className = draft.id ? '' : 'go';
    if (draft.kind) {
      const now = state[slots[draft.kind]];
      name.placeholder = describe(now);
      if (document.activeElement !== name) name.value = now.name;
    }
  });
  function show(s) {
    at = s;
    const g = draft.kind;
    $('step-type').hidden = s !== 'type';
    about.hidden = s !== 'about';
    for (const [k, parts] of Object.entries(forms)) for (const [q, box] of Object.entries(parts)) box.hidden = k !== g || q !== s;
    if (s === 'about') drawAbout();
    const open = s === 'measure' && forms[g].measure.querySelector('details[open] span')?.textContent;
    look(g, open || (s === 'logos' && state[slots[g]].art.at(-1)?.place) || null);
    $('panel-editor').scrollTop = 0;
    paint();
  }

  // ---- Coming and going ----
  // `finish(record)` decides where to go next; record is null if nothing was saved.
  const open = ({ id = null, finish }) => {
    stash = { state: Object.fromEntries(SLOTS.map((g) => [g, state[g]])), fits: { ...fits } };
    onStash(stash);
    const r = id && closet.item(id);
    const at = r && SLOTS.find((g) => state[g].worn && state[g].item === id);
    draft = { kind: r?.kind ?? null, type: r?.spec.type ?? null, id: r ? id : null, info: readInfo(r?.info), finish };
    // Changing something you're wearing keeps the rest of the outfit in view.
    if (!at) for (const g of SLOTS) state[g] = { ...state[g], worn: false };
    if (r) {
      const g = (slots[r.kind] = at ?? r.kind);
      const { tucked, layer } = state[g];
      fits[g] = r.fit;
      swapIn(g, { ...readGarment(r.kind, r.spec), worn: true, item: id, tucked: !!at && tucked, ...(at && layer !== undefined && { layer }) });
    }
    clearHistory();
    $('piecetabs').replaceChildren(...(r ? [closet.pageTabs('edit', async () => {
      if (!(await leave())) return;
      go('closet');
      closet.openPage(id);
    })] : []));
    go('editor');
    show(list()[0]);
    reshape();
  };
  const close = (record, asNew) => {
    const { finish, id } = draft;
    for (const g of SLOTS) {
      const was = stash.state[g];
      fits[g] = stash.fits[g];
      // The outfit picks up changes to a piece it includes.
      if (record && !asNew && was.item === id && was.item) {
        fits[g] = record.fit;
        swapIn(g, { ...was, ...readGarment(record.kind, record.spec) });
      } else swapIn(g, was);
    }
    draft = null;
    stash = null;
    onStash(null);
    clearHistory();
    paint();
    reshape();
    finish?.(record);
  };
  const save = async (asNew) => {
    store.disabled = true;
    const g = draft.kind;
    const info = asNew ? infoForCopy(draft.info) : draft.info;
    const record = await closet.saveItem(slots[g], { id: asNew ? null : draft.id, info });
    close(record, asNew);
    say(`${closet.nameOf(record)} is in your closet.`);
  };
  // Resolves to whether it is fine to go.
  const leave = async () => {
    if (!draft) return true;
    if (dirty() && !(await ask(draft.id ? 'Leave without saving your changes?' : 'Leave without saving this piece?', ['Leave without saving']))) return false;
    close(null);
    return true;
  };
  addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });

  return {
    open,
    leave,
    buildAll(slot) {
      const g = kindOf(slot);
      if (slots[g] !== slot) return;
      buildSurface[g]();
      buildArt[g]();
    },
    fitNotes,
    get slot() { return draft?.kind ? slots[draft.kind] : null; },
    get id() { return draft?.id ?? null; },
    get step() { return at; },
    addLogo(slot, img) {
      addTo[kindOf(slot)](img, { cut: 0.2 });
      show('logos');
    },
  };
}
