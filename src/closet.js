// The closet: saved clothes and outfits, their thumbnails, and backups.
import { GROUPS, nameColour } from './colours.js';
import { db, newId } from './db.js';
import { saveFile } from './files.js';
import { costPerWear, describe, infoForCopy, readGarment, readInfo, sameItem, setWears, usualFit, wears, wornOnDay } from './garment/item.js';
import { GARMENTS } from './garment/specs.js';
import { addImage, getImage, imageFromText, imageToText, tidyImages } from './images.js';

const cash = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const dayOf = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
const today = () => dayOf(new Date());
const longDay = (day) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const cm = (v) => `${Math.round(v * 10) / 10} cm`;
const PLURAL = { tee: 'Tees', jumper: 'Jumpers', trousers: 'Trousers', jacket: 'Jackets' };
// Every thumbnail is taken on the same mannequin, so the shelf looks consistent.
const FORM = { type: 0, height: 178, shoulder: 45, slope: 3.5, neck: 38, chest: 98, chestDrop: 20, chestDepth: 1.5, waist: 82, hip: 97, arm: 61, inseam: 81, thigh: 56 };

export function createCloset({ names, state, fits, studio, bars, painters, say, el, figure, ghost, make, show, wear, touch, setBody }) {
  const items = new Map();
  const outfits = new Map();
  let ready = false;
  let kind = 'all';
  let colour = null;
  const $ = (id) => document.getElementById(id);
  const button = (text, act, more = {}) => {
    const b = el('button', { type: 'button', textContent: text, ...more });
    b.addEventListener('click', act);
    return b;
  };

  // ---- Keeping things ----
  let warned = false;
  const keep = async (store, record) => {
    (store === 'items' ? items : outfits).set(record.id, record);
    if (!(await db.put(store, record.id, record)) && !warned) {
      warned = true;
      say('This browser is not keeping saved data. Use Back up before you close the page.');
    }
  };
  const forget = async (store, id) => {
    (store === 'items' ? items : outfits).delete(id);
    await db.drop(store, id);
  };
  const recordOf = (g) => items.get(state[g].item);
  const changed = (g) => {
    const r = recordOf(g);
    return !r || !sameItem(g, r.spec, state[g]) || r.fit !== fits[g];
  };

  // ---- Thumbnails ----
  const ghosts = {};
  const boundsOf = (data) => {
    const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const i of data.index) for (let c = 0; c < 3; c++) {
      const v = data.positions[i * 3 + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
    return { min, max };
  };
  const picture = async (record) => {
    const { kind: g, spec } = record;
    const stamp = (record.stamp = newId());
    const { garments } = await make(FORM, { [g]: spec });
    if (items.get(record.id)?.stamp !== stamp) return; // changed again meanwhile
    const view = (ghosts[g] ??= ghost(g));
    view.set(garments[g]);
    view.parts.forEach((p) => { p.visible = false; });
    view.dress(spec);
    await view.decorate(spec.art);
    const canvas = await studio.snap(view.parts, { width: 320, height: 320, box: boundsOf(garments[g]) });
    view.set(null);
    const now = items.get(record.id);
    if (now?.stamp !== stamp) return;
    await keep('items', { ...now, thumb: await addImage(canvas) });
    draw();
  };
  // One at a time: they share a mannequin and a camera.
  let queue = Promise.resolve();
  const photograph = (record) => { queue = queue.catch(() => {}).then(() => picture(record)); };

  // ---- Saving clothes ----
  const saveItem = async (g, asNew = false) => {
    const old = asNew ? null : recordOf(g);
    const spec = readGarment(g, state[g]);
    const looks = !old || !sameItem(g, { ...old.spec, name: '' }, { ...spec, name: '' });
    const record = { id: old?.id ?? newId(), kind: g, fit: fits[g], spec, info: old ? readInfo(old.info) : infoForCopy(recordOf(g)?.info), thumb: old?.thumb ?? null, made: old?.made ?? Date.now() };
    await keep('items', record);
    state[g].item = record.id;
    touch();
    draw();
    if (looks || !record.thumb) photograph(record);
    return record;
  };
  const nameOf = (r) => r.spec.name || describe(r.kind, r.spec);

  // Ask a question with a few answers; resolves to the one chosen, or null.
  const ask = (text, answers) =>
    new Promise((done) => {
      const box = $('ask');
      box.querySelector('p').textContent = text;
      box.querySelector('div').replaceChildren(...answers.map((a, i) => button(a, () => { box.close(); done(a); }, { className: i ? '' : 'go' })), button('Cancel', () => { box.close(); done(null); }));
      box.addEventListener('close', () => done(null), { once: true });
      box.showModal();
    });

  // Each piece has two pages: its details, and the editor.
  const pageTabs = (now, details, editor) => {
    const [a, b] = [button('Details', () => details?.()), button('Edit', () => editor?.())];
    (now === 'edit' ? b : a).setAttribute('aria-current', 'page');
    const nav = el('nav', { className: 'pages' }, a, b);
    nav.setAttribute('aria-label', 'This piece');
    return nav;
  };

  // The strip at the top of each garment's tab.
  for (const g of names) {
    const name = el('input', { type: 'text', id: `name-${g}`, maxLength: 60 });
    name.setAttribute('aria-label', `Name of this ${GARMENTS[g].label.toLowerCase()}`);
    name.addEventListener('input', () => { state[g].name = name.value; refresh(); });
    name.addEventListener('change', touch);
    const main = button('Save to closet', () => saveItem(g), { className: 'go' });
    const extra = button('Save as new', () => saveItem(g, true));
    const fresh = button('Start new', () => {
      wear({ [g]: { fit: usualFit(g), item: { ...readGarment(g, null), worn: true, tucked: state[g].tucked, item: null } } });
    });
    const refresh = () => {
      const r = recordOf(g);
      const dirty = changed(g);
      name.placeholder = describe(g, state[g]);
      if (document.activeElement !== name) name.value = state[g].name;
      main.textContent = !r ? 'Save to closet' : dirty ? 'Save changes' : 'Saved';
      main.disabled = !ready || !dirty;
      extra.hidden = !r || !dirty;
      fresh.hidden = !r;
    };
    painters.add(refresh);
    const pages = pageTabs('edit', () => { openPage(state[g].item); show('closet'); }, null);
    painters.add(() => { pages.hidden = !recordOf(g); });
    bars[g].append(pages, name, el('div', { className: 'row' }, main, extra, fresh));
  }

  // ---- Shelves ----
  const shelf = $('shelf');
  const rail = $('rail');
  const isWorn = (r) => state[r.kind].worn && state[r.kind].item === r.id;
  const putOn = async (r) => {
    const g = r.kind;
    if (isWorn(r)) return wear({ [g]: null });
    // Already on the workbench: put it back on with any edits still in place.
    if (state[g].item === r.id) return wear({ [g]: { fit: fits[g], item: { ...state[g], worn: true } } });
    const loses = changed(g) && recordOf(g);
    wear({ [g]: { fit: r.fit, item: { ...readGarment(g, r.spec), worn: true, tucked: state[g].tucked, item: r.id } } });
    if (loses) say(`Your unsaved changes to ${nameOf(loses)} were put aside. Undo brings them back.`);
  };
  const thumb = (id, alt) => {
    const c = el('canvas', { width: 8, height: 8 });
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', alt);
    if (id)
      getImage(id).then((pic) => {
        if (!pic) return;
        [c.width, c.height] = [pic.width, pic.height];
        c.getContext('2d').drawImage(pic, 0, 0);
      });
    return c;
  };
  const cards = new Map();
  const itemCard = (r) => {
    const on = el('button', { type: 'button', className: 'pick' });
    on.append(thumb(r.thumb, ''), el('span', { textContent: nameOf(r) }));
    if (!r.thumb) on.classList.add('waiting');
    on.style.setProperty('--dye', r.spec.colour);
    on.addEventListener('click', () => putOn(items.get(r.id)));
    const card = el('li', {}, on, el('div', { className: 'acts' }, button('Details', () => openPage(r.id)), button('Edit', () => openEditor(r.id))));
    cards.set(r.id, on);
    return card;
  };

  const openEditor = (id) => {
    const r = items.get(id);
    if (!isWorn(r)) putOn(r);
    show(r.kind);
  };
  const copyItem = async (r) => {
    const { stamp, ...rest } = r;
    const copy = { ...rest, id: newId(), made: Date.now(), info: infoForCopy(r.info), spec: { ...r.spec, name: `${nameOf(r)} copy`.slice(0, 60) } };
    await keep('items', copy);
    if (!copy.thumb) photograph(copy);
    draw();
    return copy;
  };
  const deleteItem = async (r) => {
    const used = outfitsWith(r.id).length;
    const sure = await ask(`Delete ${nameOf(r)}?${used ? ` It will also come out of ${used} ${used === 1 ? 'outfit' : 'outfits'}.` : ''} This can't be undone.`, ['Delete']);
    if (!sure) return;
    await forget('items', r.id);
    for (const o of outfits.values()) {
      const left = Object.fromEntries(Object.entries(o.items).filter(([, v]) => v.id !== r.id));
      if (Object.keys(left).length === Object.keys(o.items).length) continue;
      if (Object.keys(left).length) await keep('outfits', { ...o, items: left });
      else await forget('outfits', o.id);
    }
    closePage();
    draw();
    touch();
  };
  const outfitsWith = (id) => [...outfits.values()].filter((o) => Object.values(o.items).some((v) => v.id === id));

  // ---- One item's details ----
  let page = null;
  const home = $('home');
  const sheet = $('sheet');
  const closePage = () => {
    page = null;
    sheet.hidden = true;
    home.hidden = false;
    sheet.replaceChildren();
  };
  $('tab-closet').addEventListener('click', closePage);
  function openPage(id) {
    const r = items.get(id);
    if (!r) return;
    const g = r.kind;
    const spec = GARMENTS[g];
    const setInfo = async (change) => {
      const now = items.get(id);
      await keep('items', { ...now, info: change(readInfo(now.info)) });
      page?.update();
      mark();
    };
    const row = (label, ...value) => el('div', {}, el('dt', { textContent: label }), el('dd', {}, ...value));
    const field = (label, key, more, read = (v) => v.trim()) => {
      const i = el('input', { type: 'text', id: `info-${key}`, maxLength: 60, value: readInfo(r.info)[key] ?? '', ...more });
      i.addEventListener('change', async () => {
        await setInfo((info) => readInfo({ ...info, [key]: read(i.value) }));
        i.value = readInfo(items.get(id).info)[key] ?? '';
      });
      return el('div', { className: 'field' }, el('label', { htmlFor: i.id, textContent: label }), i);
    };

    const title = el('h2', {});
    const photo = el('div', { className: 'portrait' });
    const count = el('input', { type: 'number', id: 'info-wears', min: 0, step: 1 });
    count.setAttribute('aria-label', 'Times worn');
    count.addEventListener('change', () => setInfo((info) => setWears(info, count.valueAsNumber)));
    const unit = el('span', {});
    const last = el('p', { className: 'note' });
    const wore = button('Wore it today', () => setInfo((info) => wornOnDay(info, today(), !info.wornOn.includes(today()))));
    const each = el('p', { className: 'each' });
    const on = button('', () => putOn(items.get(id)));
    const unsaved = el('p', { className: 'note', textContent: 'You have unsaved changes to this in the editor. These are the saved details.' });
    const looks = el('dl', {});
    const sizes = el('dl', {});
    const used = el('p', {});
    let pictured = null;
    const update = () => {
      const now = items.get(id);
      if (!now) return;
      const info = readInfo(now.info);
      const n = wears(info);
      title.textContent = nameOf(now);
      if (pictured !== now.thumb || !photo.firstChild) photo.replaceChildren(thumb((pictured = now.thumb), nameOf(now)));
      count.value = n;
      unit.textContent = n === 1 ? 'wear' : 'wears';
      last.textContent = info.wornOn.length ? `Last worn ${info.wornOn.at(-1) === today() ? 'today' : longDay(info.wornOn.at(-1))}` : 'No wears logged by date yet';
      wore.setAttribute('aria-pressed', info.wornOn.includes(today()));
      wore.textContent = info.wornOn.includes(today()) ? 'Worn today' : 'Wore it today';
      const cost = costPerWear(info);
      each.textContent = cost === null ? 'Add a price and a wear to see the cost per wear.' : `${cash.format(cost)} per wear`;
      on.textContent = isWorn(now) ? 'Take off' : 'Put on';
      unsaved.hidden = !(state[g].item === id && changed(g));
      looks.replaceChildren(
        row('Fabric', now.spec.fabric),
        row('Colour', el('i', { style: `background:${now.spec.colour}` }), nameColour(now.spec.colour).name),
        row('Fit', now.fit),
        ...Object.entries(spec.choices ?? {}).map(([k, c]) => row(c.label ?? (k === 'style' ? 'Style' : c.group), c.options[now.spec[k]])),
        ...(now.spec.art.length ? [row('Graphics', String(now.spec.art.length))] : [])
      );
      sizes.replaceChildren(...Object.entries(spec.measures)
        .filter(([k, m]) => now.spec[k] > 0 && Object.entries(m.only ?? {}).every(([q, v]) => now.spec[q] === v))
        .map(([k, m]) => row(m.label, cm(now.spec[k]))));
      const names = outfitsWith(id).map((o) => o.name);
      used.textContent = names.length ? names.join(', ') : 'Not in any outfits yet.';
    };
    const back = button('Back to closet', () => {
      closePage();
      cards.get(id)?.focus();
    }, { className: 'back' });
    sheet.replaceChildren(
      back,
      pageTabs('details', null, () => openEditor(id)),
      el('div', { className: 'top' }, photo, el('div', {}, title, el('p', { className: 'wears' }, count, unit), last, wore)),
      unsaved,
      el('div', { className: 'fields' },
        field('Price paid, £', 'price', { type: 'number', min: 0, step: 0.01, inputMode: 'decimal' }, (v) => (v === '' ? null : +v)),
        field('Bought on', 'bought', { type: 'date', max: today() }),
        field('Brand', 'brand'),
        field('Label size', 'size')),
      each,
      el('h3', { textContent: 'Look' }), looks,
      el('h3', { textContent: 'Dimensions, laid flat' }), sizes,
      el('h3', { textContent: 'Outfits' }), used,
      el('div', { className: 'row' }, on,
        button('Make a copy', async () => {
          const copy = await copyItem(items.get(id));
          openPage(copy.id);
          say(`This is the copy: ${nameOf(copy)}.`);
        }),
        button('Delete', () => deleteItem(items.get(id))))
    );
    page = { id, update };
    update();
    home.hidden = true;
    sheet.hidden = false;
    $('panel-closet').closest('aside').scrollTop = 0;
    back.focus({ preventScroll: true });
  }
  painters.add(() => page?.update());

  // ---- Outfits ----
  const matches = (o) => names.every((g) => (o.items[g] ? state[g].worn && state[g].item === o.items[g].id && !!state[g].tucked === !!o.items[g].tucked : !state[g].worn));
  let onSettled = [];
  let still = true;
  const whenSettled = () => (still ? Promise.resolve() : new Promise((done) => onSettled.push(done)));
  const saveOutfit = async () => {
    const worn = names.filter((g) => state[g].worn);
    if (!worn.length) return say('Put something on first.');
    const edited = worn.filter((g) => recordOf(g) && changed(g));
    let asNew = false;
    if (edited.length) {
      const which = edited.map((g) => nameOf(recordOf(g))).join(' and ');
      const answer = await ask(`You've changed ${which} since saving.`, ['Save the changes', 'Keep both versions']);
      if (!answer) return;
      asNew = answer === 'Keep both versions';
    }
    for (const g of worn) if (changed(g)) await saveItem(g, asNew && edited.includes(g));
    const o = { id: newId(), name: `Outfit ${outfits.size + 1}`, items: Object.fromEntries(worn.map((g) => [g, { id: state[g].item, tucked: !!state[g].tucked }])), thumb: null, made: Date.now() };
    await keep('outfits', o);
    draw();
    await whenSettled();
    if (!matches(o)) return; // changed before the picture could be taken
    const h = state.body.height;
    const canvas = await studio.snap(figure(), { width: 300, height: 450, box: { min: [-h * 0.24, 0, -20], max: [h * 0.24, h, 20] } });
    if (outfits.has(o.id)) await keep('outfits', { ...outfits.get(o.id), thumb: await addImage(canvas) });
    draw();
  };
  const outfitCards = new Map();
  const outfitCard = (o) => {
    const on = el('button', { type: 'button', className: 'pick tall' });
    on.append(thumb(o.thumb, `Wear ${o.name}`));
    if (!o.thumb) on.classList.add('waiting');
    on.addEventListener('click', () => {
      const now = outfits.get(o.id);
      wear(Object.fromEntries(names.map((g) => {
        const r = items.get(now.items[g]?.id);
        return [g, r ? { fit: r.fit, item: { ...readGarment(g, r.spec), worn: true, tucked: now.items[g].tucked, item: r.id } } : null];
      })));
    });
    const name = el('input', { type: 'text', value: o.name, maxLength: 60, id: `outfit-${o.id}` });
    name.setAttribute('aria-label', 'Outfit name');
    name.addEventListener('change', () => keep('outfits', { ...outfits.get(o.id), name: name.value.trim() || o.name }));
    outfitCards.set(o.id, on);
    const wore = button('Wore today', async () => {
      const pieces = Object.values(outfits.get(o.id).items).map((v) => items.get(v.id)).filter(Boolean);
      for (const r of pieces) await keep('items', { ...items.get(r.id), info: wornOnDay(readInfo(r.info), today()) });
      say(`Added today's wear to ${pieces.length === 1 ? nameOf(pieces[0]) : `all ${pieces.length} pieces`}.`);
    });
    return el('li', {}, on, name, el('div', { className: 'acts' }, wore, button('Delete', async () => {
      if (!(await ask(`Delete ${outfits.get(o.id).name}? The clothes in it stay in your closet.`, ['Delete']))) return;
      await forget('outfits', o.id);
      draw();
    })));
  };

  // ---- Drawing ----
  const mark = () => {
    for (const [id, b] of cards) if (items.has(id)) b.setAttribute('aria-pressed', isWorn(items.get(id)));
    for (const [id, b] of outfitCards) if (outfits.has(id)) b.setAttribute('aria-pressed', matches(outfits.get(id)));
  };
  painters.add(mark);
  function draw() {
    const all = [...items.values()].sort((a, b) => b.made - a.made);
    const tints = [...new Set(all.map((r) => nameColour(r.spec.colour).group))];
    if (colour && !tints.includes(colour)) colour = null;
    if (kind !== 'all' && !all.some((r) => r.kind === kind)) kind = 'all';
    const some = all.filter((r) => (kind === 'all' || r.kind === kind) && (!colour || nameColour(r.spec.colour).group === colour));
    cards.clear();
    outfitCards.clear();
    shelf.replaceChildren(...some.map(itemCard));
    rail.replaceChildren(...[...outfits.values()].sort((a, b) => b.made - a.made).map(outfitCard));
    $('empty').hidden = !ready || all.length > 0;
    $('filters').hidden = all.length < 2;
    $('noneleft').hidden = !all.length || some.length > 0;
    $('nooutfits').hidden = !all.length || outfits.size > 0;
    $('itemcount').textContent = all.length ? `${some.length === all.length ? all.length : `${some.length} of ${all.length}`}` : '';
    $('kinds').replaceChildren(...['all', ...names.filter((g) => all.some((r) => r.kind === g))].map((k) => {
      const b = button(k === 'all' ? 'All' : PLURAL[k], () => { kind = k; draw(); });
      b.setAttribute('aria-pressed', kind === k);
      return b;
    }));
    $('tints').replaceChildren(...Object.keys(GROUPS).filter((t) => tints.includes(t)).map((t) => {
      const b = button('', () => { colour = colour === t ? null : t; draw(); }, { title: t });
      b.style.background = GROUPS[t];
      b.setAttribute('aria-label', `Only ${t.toLowerCase()}`);
      b.setAttribute('aria-pressed', colour === t);
      return b;
    }));
    mark();
    // A redraw also means save buttons may need to change.
    painters.forEach((f) => f !== mark && f.length === 0 && f());
  }

  // ---- Backups ----
  const picturesIn = (its, outs) => new Set([...its.flatMap((r) => [r.thumb, r.spec.photo, ...r.spec.art.map((a) => a.img)]), ...outs.map((o) => o.thumb)].filter(Boolean));
  const backUp = async () => {
    const its = [...items.values()].map(({ stamp, ...r }) => r);
    const outs = [...outfits.values()];
    const images = {};
    for (const id of picturesIn(its, outs)) {
      const text = await imageToText(id);
      if (text) images[id] = text;
    }
    const blob = new Blob([JSON.stringify({ app: 'closet', version: 1, body: state.body, items: its, outfits: outs, images })], { type: 'application/json' });
    if (!(await saveFile(blob, `closet-${today()}.json`))) say('Files cannot be saved from this view. Open the live site to back up.');
  };
  const restore = async (file) => {
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch { /* handled below */ }
    if (data?.app !== 'closet' || !Array.isArray(data.items)) return say("That file isn't a closet backup.");
    const text = (v) => typeof v === 'string' && v.length > 0 && v.length < 80;
    const its = data.items.filter((r) => text(r?.id) && names.includes(r.kind)).map((r) => ({ id: r.id, kind: r.kind, fit: usualFit(r.kind, r.fit), spec: readGarment(r.kind, r.spec), info: readInfo(r.info), thumb: text(r.thumb) ? r.thumb : null, made: Number.isFinite(r.made) ? r.made : Date.now() }));
    const have = new Set([...items.keys(), ...its.map((r) => r.id)]);
    const outs = (Array.isArray(data.outfits) ? data.outfits : []).filter((o) => text(o?.id) && o.items && typeof o.items === 'object').map((o) => ({
      id: o.id,
      name: String(o.name ?? 'Outfit').slice(0, 60),
      items: Object.fromEntries(names.filter((g) => have.has(o.items[g]?.id)).map((g) => [g, { id: o.items[g].id, tucked: o.items[g].tucked === true }])),
      thumb: text(o.thumb) ? o.thumb : null,
      made: Number.isFinite(o.made) ? o.made : Date.now(),
    })).filter((o) => Object.keys(o.items).length);
    const differs = (r, mine) => !sameItem(r.kind, r.spec, mine.spec) || JSON.stringify(r.info) !== JSON.stringify(readInfo(mine.info));
    const clash = its.filter((r) => items.has(r.id) && differs(r, items.get(r.id))).length;
    if (clash && !(await ask(`${clash} ${clash === 1 ? 'item is' : 'items are'} different in the backup. Replace yours with the backup's?`, ['Replace']))) return;
    for (const id of picturesIn(its, outs)) if (typeof data.images?.[id] === 'string') await imageFromText(id, data.images[id]);
    for (const r of its) {
      if (r.thumb && !(await getImage(r.thumb))) r.thumb = null;
      await keep('items', r);
      if (!r.thumb) photograph(r);
    }
    for (const o of outs) await keep('outfits', o);
    if (data.body && JSON.stringify(data.body) !== JSON.stringify(state.body) && (await ask("Use the backup's body measurements too?", ['Use them']))) setBody(data.body);
    draw();
    say(`Restored ${its.length} ${its.length === 1 ? 'item' : 'items'} and ${outs.length} ${outs.length === 1 ? 'outfit' : 'outfits'}.`);
  };

  $('saveoutfit').addEventListener('click', saveOutfit);
  $('saveworn').addEventListener('click', async () => {
    for (const g of names) if (state[g].worn && changed(g)) await saveItem(g);
  });
  $('backup').addEventListener('click', backUp);
  $('restore').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await restore(file);
  });

  (async () => {
    for (const r of await db.all('items')) if (names.includes(r?.kind)) items.set(r.id, { ...r, spec: readGarment(r.kind, r.spec), info: readInfo(r.info) });
    for (const o of await db.all('outfits')) if (o?.items) outfits.set(o.id, o);
    ready = true;
    draw();
    for (const r of items.values()) if (!r.thumb) photograph(r);
    // Forget pictures nothing uses. Undo starts afresh on each visit.
    const live = names.flatMap((g) => [state[g].photo, ...state[g].art.map((a) => a.img)]);
    tidyImages(new Set([...picturesIn([...items.values()], [...outfits.values()]), ...live.filter(Boolean)]));
  })();

  return {
    settled(done) {
      still = done;
      if (!done) return;
      const waiting = onSettled;
      onSettled = [];
      waiting.forEach((f) => f());
    },
  };
}
