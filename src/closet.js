// The closet: saved clothes and outfits, their thumbnails, and backups.
import { GROUPS, nameColour } from './colours.js';
import { button, el } from './controls.js';
import { db, newId } from './db.js';
import { saveFile } from './files.js';
import { costPerWear, describe, infoForCopy, readGarment, readInfo, sameItem, setWears, usualFit, wears, wornOnDay } from './garment/item.js';
import { layerOrder } from './garment/order.js';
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

export function createCloset({ names, state, fits, studio, painters, say, figure, ghost, make, wear, touch, setBody, edit, visit, onItems }) {
  const items = new Map();
  const outfits = new Map();
  let ready = false;
  let kind = 'all';
  let colour = null;
  const $ = (id) => document.getElementById(id);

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
    const canvas = await studio.snap(view.parts, { width: 440, height: 440, box: boundsOf(garments[g]) });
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
  const saveItem = async (g, { id = null, info = null } = {}) => {
    const old = items.get(id);
    const spec = readGarment(g, state[g]);
    const looks = !old || !sameItem(g, { ...old.spec, name: '' }, { ...spec, name: '' });
    const record = { id: old?.id ?? newId(), kind: g, fit: fits[g], spec, info: readInfo(info ?? old?.info), thumb: old?.thumb ?? null, made: old?.made ?? Date.now() };
    await keep('items', record);
    onItems({ put: record });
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

  // ---- Shelves ----
  const shelf = $('shelf');
  const looksList = $('looks');
  const isWorn = (r) => state[r.kind].worn && state[r.kind].item === r.id;
  const putOn = (r) => {
    const g = r.kind;
    if (isWorn(r)) return wear({ [g]: null });
    wear({ [g]: { fit: r.fit, item: { ...readGarment(g, r.spec), worn: true, tucked: state[g].tucked, item: r.id } } });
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
    on.append(el('small', { textContent: 'Wearing' }));
    on.addEventListener('click', () => openPage(r.id));
    const card = el('li', {}, on, el('div', { className: 'acts' }, button('', () => putOn(items.get(r.id)), { className: 'wearit' }), button('Edit', () => edit(r.id, 'closet'))));
    cards.set(r.id, on);
    return card;
  };

  const copyItem = async (r) => {
    const { stamp, ...rest } = r;
    const copy = { ...rest, id: newId(), made: Date.now(), info: infoForCopy(r.info), spec: { ...r.spec, name: `${nameOf(r)} copy`.slice(0, 60) } };
    await keep('items', copy);
    onItems({ put: copy });
    if (!copy.thumb) photograph(copy);
    draw();
    return copy;
  };
  const deleteItem = async (r) => {
    const used = outfitsWith(r.id).length;
    const sure = await ask(`Delete ${nameOf(r)}?${used ? ` It will also come out of ${used} ${used === 1 ? 'outfit' : 'outfits'}.` : ''} This can't be undone.`, ['Delete']);
    if (!sure) return;
    if (isWorn(r)) wear({ [r.kind]: null });
    await forget('items', r.id);
    onItems({ drop: r.id });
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
  // Price, date, brand and size, shared with the editor. `read` and `write` get
  // and change the details; call `update` when they change elsewhere.
  function infoFields(read, write, prefix) {
    const each = el('p', { className: 'each' });
    const update = () => {
      const cost = costPerWear(read());
      each.textContent = cost === null ? 'Add a price and a wear to see the cost per wear.' : `${cash.format(cost)} per wear`;
    };
    const field = (label, key, more, take = (v) => v.trim()) => {
      const i = el('input', { type: 'text', id: `${prefix}-${key}`, maxLength: 60, value: (key === 'wears' ? wears(read()) : read()[key]) ?? '', ...more });
      i.addEventListener('change', async () => {
        await write((info) => (key === 'wears' ? setWears(info, i.valueAsNumber) : readInfo({ ...info, [key]: take(i.value) })));
        i.value = (key === 'wears' ? wears(read()) : read()[key]) ?? '';
        update();
      });
      return el('div', { className: 'field' }, el('label', { htmlFor: i.id, textContent: label }), i);
    };
    update();
    return {
      each,
      update,
      fields: el('div', { className: 'fields' },
        field('Price paid, £', 'price', { type: 'number', min: 0, step: 0.01, inputMode: 'decimal' }, (v) => (v === '' ? null : +v)),
        field('Bought on', 'bought', { type: 'date', max: today() }),
        field('Brand', 'brand'),
        field('Label size', 'size'),
        ...(prefix === 'new' ? [field('Times worn so far', 'wears', { type: 'number', min: 0, step: 1 })] : [])),
    };
  }
  function openPage(id) {
    const r = items.get(id);
    if (!r) return;
    const g = r.kind;
    const spec = GARMENTS[g];
    const setInfo = async (change) => {
      const now = items.get(id);
      await keep('items', { ...now, info: change(readInfo(now.info)) });
      page?.update();
    };
    const row = (label, ...value) => el('div', {}, el('dt', { textContent: label }), el('dd', {}, ...value));
    const title = el('h2', {});
    const photo = el('div', { className: 'portrait' });
    const count = el('input', { type: 'number', id: 'info-wears', min: 0, step: 1 });
    count.setAttribute('aria-label', 'Times worn');
    count.addEventListener('change', () => setInfo((info) => setWears(info, count.valueAsNumber)));
    const unit = el('span', {});
    const last = el('p', { className: 'note' });
    const wore = button('Wore it today', () => setInfo((info) => wornOnDay(info, today(), !info.wornOn.includes(today()))));
    const { fields, each, update: money } = infoFields(() => readInfo(items.get(id).info), setInfo, 'info');
    const on = button('', () => putOn(items.get(id)));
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
      money();
      on.textContent = isWorn(now) ? 'Take off' : 'Put on';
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
      pageTabs('details', null, () => edit(id, 'closet')),
      el('div', { className: 'spread' },
        el('div', { className: 'side' }, photo, el('div', { className: 'row' }, on,
          button('Make a copy', async () => {
            const copy = await copyItem(items.get(id));
            openPage(copy.id);
            say(`This is the copy: ${nameOf(copy)}.`);
          }),
          button('Delete', () => deleteItem(items.get(id))))),
        el('div', {}, title,
          el('div', { className: 'wears' }, count, unit, wore), last,
          fields, each,
          el('h3', { textContent: 'Outfits' }), used),
        el('div', {},
          el('h3', { textContent: 'Look' }), looks,
          el('h3', { textContent: 'Dimensions, laid flat' }), sizes))
    );
    page = { id, update };
    update();
    home.hidden = true;
    sheet.hidden = false;
    $('panel-closet').scrollTop = 0;
    back.focus({ preventScroll: true });
  }
  painters.add(() => page?.update());

  // ---- Outfits ----
  const matches = (o) => names.every((g) => (o.items[g] ? state[g].worn && state[g].item === o.items[g].id && !!state[g].tucked === !!o.items[g].tucked : !state[g].worn));
  let onSettled = [];
  let still = true;
  const whenSettled = () => (still ? Promise.resolve() : new Promise((done) => onSettled.push(done)));
  const wornNow = () => names.filter((g) => state[g].worn);
  const same = () => [...outfits.values()].find(matches);
  const outfitName = $('outfitname');
  const nextName = () => {
    let n = outfits.size + 1;
    while ([...outfits.values()].some((o) => o.name === `Outfit ${n}`)) n++;
    return `Outfit ${n}`;
  };
  const saveOutfit = async () => {
    const worn = wornNow();
    if (!worn.length) return;
    const o = { id: newId(), name: outfitName.value.trim() || nextName(), items: Object.fromEntries(worn.map((g) => [g, { id: state[g].item, tucked: !!state[g].tucked }])), thumb: null, made: Date.now() };
    await keep('outfits', o);
    draw();
    say(`${o.name} is saved. Find it under Outfits in your closet.`);
    await whenSettled();
    if (!matches(o)) return; // changed before the picture could be taken
    const h = state.body.height;
    const canvas = await studio.snap(figure(), { width: 400, height: 600, box: { min: [-h * 0.24, 0, -20], max: [h * 0.24, h, 20] } });
    if (outfits.has(o.id)) await keep('outfits', { ...outfits.get(o.id), thumb: await addImage(canvas) });
    draw();
  };
  outfitName.addEventListener('change', async () => {
    const o = same();
    if (!o) return;
    await keep('outfits', { ...o, name: outfitName.value.trim() || o.name });
    draw();
  });
  const logWear = async (list) => {
    for (const r of list) await keep('items', { ...items.get(r.id), info: wornOnDay(readInfo(items.get(r.id).info), today()) });
    say(`Added today's wear to ${list.length === 1 ? nameOf(list[0]) : `all ${list.length} pieces`}.`);
    page?.update();
  };

  // ---- What the mannequin has on ----
  const wornList = $('worn');
  let rackKind = null;
  let rackKey = '';
  const drawRack = () => {
    const kinds = names.filter((g) => [...items.values()].some((r) => r.kind === g));
    // Start with something that isn't on yet.
    if (!kinds.includes(rackKind)) rackKind = kinds.find((g) => !state[g].worn) ?? kinds[0] ?? null;
    $('racks').replaceChildren(...kinds.map((g) => {
      const b = button(PLURAL[g], () => { rackKind = g; drawRack(); });
      b.setAttribute('aria-pressed', g === rackKind);
      return b;
    }));
    $('rack').replaceChildren(
      ...[...items.values()].filter((r) => r.kind === rackKind).sort((a, b) => b.made - a.made).map((r) => {
        const on = el('button', { type: 'button', className: 'pick' }, thumb(r.thumb, ''), el('span', { textContent: nameOf(r) }));
        if (!r.thumb) on.classList.add('waiting');
        on.style.setProperty('--dye', r.spec.colour);
        on.setAttribute('aria-pressed', isWorn(r));
        on.addEventListener('click', () => putOn(items.get(r.id)));
        return el('li', {}, on);
      }),
      el('li', {}, button('Make something new', () => edit(null, 'outfit'), { className: 'pick new' }))
    );
  };
  const drawOutfit = () => {
    const worn = wornNow();
    const key = JSON.stringify([worn.map((g) => [state[g].item, !!state[g].tucked, recordOf(g)?.thumb, recordOf(g) && nameOf(recordOf(g))]), [...outfits.values()].map((o) => [o.id, o.name]), [...items.values()].map((r) => [r.id, r.thumb]), ready]);
    if (key === rackKey) return;
    rackKey = key;
    // Outermost first, the way you would take them off.
    const { order } = layerOrder(Object.fromEntries(worn.map((g) => [g, state[g]])));
    const seen = [...order].reverse().filter((g) => recordOf(g));
    wornList.replaceChildren(...seen.map((g) => {
      const r = recordOf(g);
      const acts = el('div', { className: 'acts' });
      if (!GARMENTS[g].bottom && !GARMENTS[g].outer && names.some((k) => GARMENTS[k].bottom && state[k].worn)) {
        const t = button('Tuck in', () => {
          const tuck = !state[g].tucked;
          // Whatever is underneath goes in too, and untucking frees what is on top.
          const tops = names.filter((k) => !GARMENTS[k].bottom && !GARMENTS[k].outer);
          tops.forEach((k, i) => { if (tuck ? i <= tops.indexOf(g) : i >= tops.indexOf(g)) state[k].tucked = tuck; });
          wear({});
        });
        t.setAttribute('aria-pressed', !!state[g].tucked);
        acts.append(t);
      }
      acts.append(button('Edit', () => edit(r.id, 'outfit')), button('Take off', () => wear({ [g]: null })));
      return el('li', { id: `worn-${g}` }, thumb(r.thumb, ''), el('div', {}, el('b', { textContent: nameOf(r) }), el('small', { textContent: `${r.spec.fabric}, ${r.fit.toLowerCase()}` }), acts));
    }));
    $('bare').hidden = worn.length > 0;
    $('keepoutfit').hidden = !worn.length;
    const o = same();
    outfitName.placeholder = nextName();
    if (document.activeElement !== outfitName || o) outfitName.value = o?.name ?? '';
    $('saveoutfit').textContent = o ? 'Saved' : 'Save outfit';
    $('saveoutfit').disabled = !!o;
    drawRack();
  };
  painters.add(drawOutfit);
  $('woreoutfit').addEventListener('click', () => logWear(wornNow().map(recordOf).filter(Boolean)));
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
      visit('outfit');
    });
    const name = el('input', { type: 'text', value: o.name, maxLength: 60, id: `outfit-${o.id}` });
    name.setAttribute('aria-label', 'Outfit name');
    name.addEventListener('change', () => keep('outfits', { ...outfits.get(o.id), name: name.value.trim() || o.name }));
    outfitCards.set(o.id, on);
    const wore = button('Wore today', () => logWear(Object.values(outfits.get(o.id).items).map((v) => items.get(v.id)).filter(Boolean)));
    return el('li', {}, on, name, el('div', { className: 'acts' }, wore, button('Delete', async () => {
      if (!(await ask(`Delete ${outfits.get(o.id).name}? The clothes in it stay in your closet.`, ['Delete']))) return;
      await forget('outfits', o.id);
      draw();
    })));
  };

  // ---- Drawing ----
  const mark = () => {
    for (const [id, b] of cards) {
      if (!items.has(id)) continue;
      const on = isWorn(items.get(id));
      b.classList.toggle('worn', on);
      b.parentElement.querySelector('.wearit').textContent = on ? 'Take off' : 'Wear';
    }
    for (const [id, b] of outfitCards) if (outfits.has(id)) b.classList.toggle('worn', matches(outfits.get(id)));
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
    looksList.replaceChildren(...[...outfits.values()].sort((a, b) => b.made - a.made).map(outfitCard));
    $('empty').hidden = !ready || all.length > 0;
    $('filters').hidden = all.length < 2 || !$('outfits').hidden;
    $('noneleft').hidden = !all.length || some.length > 0;
    $('nooutfits').hidden = !ready || outfits.size > 0;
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
    drawOutfit();
    page?.update();
  }

  const section = (name) => {
    for (const k of ['clothes', 'outfits']) {
      $(k).hidden = k !== name;
      $(`show-${k}`).setAttribute('aria-pressed', k === name);
    }
    draw();
  };
  $('show-clothes').addEventListener('click', () => section('clothes'));
  $('show-outfits').addEventListener('click', () => section('outfits'));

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
    onItems({ all: [...items.values()] });
    draw();
    say(`Restored ${its.length} ${its.length === 1 ? 'item' : 'items'} and ${outs.length} ${outs.length === 1 ? 'outfit' : 'outfits'}.`);
  };

  $('saveoutfit').addEventListener('click', saveOutfit);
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
    // Everything worn belongs in the closet, including what you first arrive to.
    for (const g of names) if (state[g].worn && changed(g)) {
      const record = recordOf(g);
      const r = await saveItem(g, { info: record && infoForCopy(record.info) });
      state[g].item = r.id;
    }
    touch();
    onItems({ all: [...items.values()] });
    draw();
    for (const r of items.values()) if (!r.thumb) photograph(r);
    // Forget pictures nothing uses. Undo starts afresh on each visit.
    const live = names.flatMap((g) => [state[g].photo, ...state[g].art.map((a) => a.img)]);
    tidyImages(new Set([...picturesIn([...items.values()], [...outfits.values()]), ...live.filter(Boolean)]));
  })();

  return {
    item: (id) => items.get(id),
    nameOf,
    saveItem,
    ask,
    infoFields,
    pageTabs,
    openPage,
    closePage,
    putOn,
    get paged() { return page?.id ?? null; },
    settled(done) {
      still = done;
      if (!done) return;
      const waiting = onSettled;
      onSettled = [];
      waiting.forEach((f) => f());
    },
  };
}
