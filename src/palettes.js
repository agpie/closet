// Palettes you design, for shuffling by colour.
import { button, el } from './controls.js';
import { db, newId } from './db.js';
import { nameColour } from './colours.js';
import { closeness, fitsPalette, suggestColour } from './shuffle.js';

const MOST = 6;
const HEX = /^#[0-9a-f]{6}$/;
export function readPalette(p) {
  if (!p || typeof p.id !== 'string' || !p.id || p.id.length > 80 || !Array.isArray(p.colours)) return null;
  const colours = [...new Set(p.colours.map((c) => String(c).toLowerCase()).filter((c) => HEX.test(c)))].slice(0, MOST);
  return colours.length ? { id: p.id, name: String(p.name ?? '').slice(0, 60), colours, made: Number.isFinite(p.made) ? p.made : Date.now() } : null;
}
export const nameOfPalette = (p) => p.name || p.colours.map((c) => nameColour(c).name).filter((n, i, all) => all.indexOf(n) === i).slice(0, 3).join(', ').replace(/^(.)(.*)$/, (_, a, b) => a + b.toLowerCase());

export function createPalettes({ items, thumb, wornColours, onChange, onUse, ask, openItem }) {
  const list = new Map();
  const box = document.getElementById('palettes');
  const keep = async (p) => {
    list.set(p.id, p);
    await db.put('palettes', p.id, p);
    onChange();
  };

  const add = async (colours) => {
    const p = { id: newId(), name: '', colours, made: Date.now() };
    await keep(p);
    draw();
    return p;
  };

  // One palette: a strip of cloth-like bands, each of which opens a colour picker.
  const card = (id) => {
    const now = () => list.get(id);
    const strip = el('div', { className: 'strip' });
    const note = el('p', { className: 'note' });
    const match = el('ul', { className: 'matches' });
    const name = el('input', { type: 'text', maxLength: 60, value: now().name });
    name.setAttribute('aria-label', 'Palette name');
    name.addEventListener('change', () => keep({ ...now(), name: name.value.trim() }));
    const set = async (colours) => {
      await keep({ ...now(), colours });
      fill();
    };
    const found = () => {
      const p = now();
      name.placeholder = nameOfPalette({ ...p, name: '' });
      const fit = [...items().values()].filter((r) => fitsPalette(r.spec.colour, p.colours) > 0.45);
      const none = p.colours.filter((c) => !fit.some((r) => closeness(r.spec.colour, c) > 0.45));
      note.textContent = !items().size ? '' : `${fit.length} ${fit.length === 1 ? 'piece fits' : 'pieces fit'}.${none.length && fit.length ? ` Nothing in ${none.map((c) => nameColour(c).name.toLowerCase()).join(' or ')} yet.` : ''}`;
      match.replaceChildren(...fit.slice(0, 12).map((r) => {
        const b = button('', () => openItem(r.id));
        b.setAttribute('aria-label', `Details of ${r.name}`);
        b.style.setProperty('--dye', r.spec.colour);
        b.append(thumb(r.thumb, ''));
        return el('li', {}, b);
      }));
    };
    const fill = () => {
      const p = now();
      strip.replaceChildren(
        ...p.colours.map((c, i) => {
          const pick = el('input', { type: 'color', value: c });
          pick.setAttribute('aria-label', `Colour ${i + 1}, ${nameColour(c).name}`);
          const band = el('label', { className: 'band' }, pick);
          band.style.background = c;
          pick.addEventListener('input', () => { band.style.background = pick.value; });
          pick.addEventListener('change', () => set(now().colours.map((v, k) => (k === i ? pick.value : v)).filter((v, k, all) => all.indexOf(v) === k)));
          const off = button('×', () => set(now().colours.filter((_, k) => k !== i)), { className: 'off', hidden: p.colours.length < 2 });
          off.setAttribute('aria-label', `Remove ${nameColour(c).name}`);
          return el('div', { className: 'bandbox' }, band, off);
        })
      );
      more.hidden = p.colours.length >= MOST;
      found();
    };
    const more = button('Add a colour that goes', () => set([...now().colours, suggestColour(now().colours)]));
    const li = el('li', {}, strip, el('div', { className: 'palname' }, name), note, match,
      el('div', { className: 'row' },
        button('Shuffle with this', () => onUse(id), { className: 'go' }), more,
        button('Delete', async () => {
          if (!(await ask(`Delete ${nameOfPalette(now())}?`, ['Delete']))) return;
          list.delete(id);
          await db.drop('palettes', id);
          onChange();
          draw();
        })));
    fill();
    return li;
  };
  function draw() {
    box.replaceChildren(...[...list.values()].sort((a, b) => b.made - a.made).map((p) => card(p.id)));
    document.getElementById('nopalettes').hidden = list.size > 0;
  }
  document.getElementById('newpalette').addEventListener('click', () => add(['#dd7a2c', '#2f62b0', '#f1efe9']));
  const fromOutfit = document.getElementById('outfitpalette');
  fromOutfit.addEventListener('click', () => {
    const colours = [...new Set(wornColours())].slice(0, MOST);
    if (colours.length) add(colours);
  });

  return {
    draw: () => { fromOutfit.disabled = !wornColours().length; draw(); },
    get: (id) => list.get(id),
    all: () => [...list.values()].sort((a, b) => b.made - a.made),
    add,
    async load() {
      for (const p of (await db.all('palettes')).map(readPalette)) if (p) list.set(p.id, p);
      onChange();
    },
    // From a backup.
    async merge(others) {
      for (const p of (Array.isArray(others) ? others : []).map(readPalette)) if (p) await keep(p);
      draw();
    },
  };
}
