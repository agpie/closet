// The closet: saved clothes and outfits, their thumbnails, and backups.
import { GROUPS, nameColour } from './colours.js';
import { db, newId } from './db.js';
import { saveFile } from './files.js';
import { describe, readGarment, sameItem, usualFit } from './garment/item.js';
import { GARMENTS } from './garment/specs.js';
import { addImage, getImage, imageFromText, imageToText, tidyImages } from './images.js';

const PLURAL = { tee: 'Tees', jumper: 'Jumpers', trousers: 'Trousers', jacket: 'Jackets' };
// Every thumbnail is taken on the same mannequin, so the shelf looks consistent.
const FORM = { type: 0, height: 178, shoulder: 45, slope: 3.5, neck: 38, chest: 98, chestDrop: 20, chestDepth: 1.5, waist: 82, hip: 97, arm: 61, inseam: 81, thigh: 56 };

export function createCloset({ names, state, fits, studio, bars, painters, say, el, figure, ghost, make, edit, wear, touch, setBody }) {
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
    const record = { id: old?.id ?? newId(), kind: g, fit: fits[g], spec, thumb: old?.thumb ?? null, made: old?.made ?? Date.now() };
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
    bars[g].append(name, el('div', { className: 'row' }, main, extra, fresh));
  }

  // ---- Shelves ----
  const shelf = $('shelf');
  const rail = $('rail');
  const isWorn = (r) => state[r.kind].worn && state[r.kind].item === r.id;
  const putOn = async (r) => {
    const g = r.kind;
    if (isWorn(r)) return wear({ [g]: null });
    const loses = state[g].item !== r.id && changed(g) && recordOf(g);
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
    const card = el('li', {}, on, el('div', { className: 'acts' },
      button('Edit', () => { if (!isWorn(r)) putOn(items.get(r.id)); edit(r.kind); }),
      button('Copy', async () => {
        const copy = { ...r, id: newId(), made: Date.now(), spec: { ...r.spec, name: `${nameOf(r)} copy`.slice(0, 60) } };
        await keep('items', copy);
        draw();
      }),
      button('Delete', async () => {
        const used = [...outfits.values()].filter((o) => Object.values(o.items).some((v) => v.id === r.id)).length;
        const sure = await ask(`Delete ${nameOf(r)}?${used ? ` It will also come out of ${used} ${used === 1 ? 'outfit' : 'outfits'}.` : ''} This can't be undone.`, ['Delete']);
        if (!sure) return;
        await forget('items', r.id);
        for (const o of outfits.values()) {
          const left = Object.fromEntries(Object.entries(o.items).filter(([, v]) => v.id !== r.id));
          if (Object.keys(left).length === Object.keys(o.items).length) continue;
          if (Object.keys(left).length) await keep('outfits', { ...o, items: left });
          else await forget('outfits', o.id);
        }
        draw();
        touch();
      })
    ));
    cards.set(r.id, on);
    return card;
  };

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
    return el('li', {}, on, name, el('div', { className: 'acts' }, button('Delete', async () => {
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
    const d = new Date();
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
    if (!(await saveFile(blob, `closet-${day}.json`))) say('Files cannot be saved from this view. Open the live site to back up.');
  };
  const restore = async (file) => {
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch { /* handled below */ }
    if (data?.app !== 'closet' || !Array.isArray(data.items)) return say("That file isn't a closet backup.");
    const text = (v) => typeof v === 'string' && v.length > 0 && v.length < 80;
    const its = data.items.filter((r) => text(r?.id) && names.includes(r.kind)).map((r) => ({ id: r.id, kind: r.kind, fit: usualFit(r.kind, r.fit), spec: readGarment(r.kind, r.spec), thumb: text(r.thumb) ? r.thumb : null, made: Number.isFinite(r.made) ? r.made : Date.now() }));
    const have = new Set([...items.keys(), ...its.map((r) => r.id)]);
    const outs = (Array.isArray(data.outfits) ? data.outfits : []).filter((o) => text(o?.id) && o.items && typeof o.items === 'object').map((o) => ({
      id: o.id,
      name: String(o.name ?? 'Outfit').slice(0, 60),
      items: Object.fromEntries(names.filter((g) => have.has(o.items[g]?.id)).map((g) => [g, { id: o.items[g].id, tucked: o.items[g].tucked === true }])),
      thumb: text(o.thumb) ? o.thumb : null,
      made: Number.isFinite(o.made) ? o.made : Date.now(),
    })).filter((o) => Object.keys(o.items).length);
    const clash = its.filter((r) => items.has(r.id) && !sameItem(r.kind, r.spec, items.get(r.id).spec)).length;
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
    for (const r of await db.all('items')) if (names.includes(r?.kind)) items.set(r.id, { ...r, spec: readGarment(r.kind, r.spec) });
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
