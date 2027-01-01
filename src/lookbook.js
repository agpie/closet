// The lookbook: outfits you like, each with a studio picture. Nothing else is
// recorded; an outfit is either in it or not.
import { button, el } from './controls.js';
import { nameColour } from './colours.js';
import { photoUrl } from './images.js';

const SHOT = 2; // raise this to have every picture taken again
export const titleOf = (o) => (/^Outfit \d+$/.test(o.name ?? '') ? '' : o.name ?? '');

export function createLookbook({ outfits, items, nameOf, thumb, orderOf, matches, keep, forget, takePicture, wearLook, openItem, ask, say, newId, current, onChange }) {
  const $ = (id) => document.getElementById(id);
  const grid = $('looks');
  const spread = $('spread');
  const all = () => [...outfits.values()].sort((a, b) => b.made - a.made);
  const liked = () => [...outfits.values()].find(matches);
  const pieces = (o) => orderOf(o).map((v) => items.get(v.id)).filter(Boolean);
  const describe = (o) => titleOf(o) || pieces(o).reverse().map(nameOf).join(', ');
  let open = null;

  // ---- Pictures ----
  const pending = new Set();
  const photograph = async (id) => {
    if (pending.has(id) || !outfits.has(id)) return;
    pending.add(id);
    const made = JSON.stringify(outfits.get(id).items);
    try {
      const thumb = await takePicture(outfits.get(id));
      const now = outfits.get(id);
      // Something in it may have changed while the picture was taken.
      if (thumb && now) await keep({ ...now, thumb, shot: JSON.stringify(now.items) === made && !now.again ? SHOT : 0, again: false });
    } finally {
      pending.delete(id);
    }
    draw();
  };
  const picture = (o) => {
    const img = el('img', { alt: describe(o), width: 600, height: 900, decoding: 'async' });
    const box = el('span', { className: o.thumb ? 'photo' : 'photo waiting' }, img);
    // Until there is a picture, show its colours.
    box.style.background = o.thumb ? '' : `linear-gradient(${pieces(o).reverse().map((r, i, a) => `${r.spec.colour} ${(i / a.length) * 100}% ${((i + 1) / a.length) * 100}%`).join(',') || '#ccc, #ccc'})`;
    if (o.thumb) photoUrl(o.thumb).then((u) => { if (u) img.src = u; });
    return box;
  };

  // ---- Liking ----
  const toggle = async () => {
    const o = liked();
    if (o) {
      await forget(o.id);
      say('Taken out of your lookbook.');
    } else {
      const now = current();
      if (!now) return;
      const fresh = { id: newId(), name: '', items: now, thumb: null, shot: 0, made: Date.now() };
      await keep(fresh);
      say('Added to your lookbook.');
      photograph(fresh.id);
    }
    onChange();
  };
  $('like').addEventListener('click', toggle);

  // ---- The book ----
  const cards = new Map();
  function draw() {
    const list = all();
    cards.clear();
    grid.replaceChildren(...list.map((o) => {
      const b = button('', () => show(o.id), { className: 'look' });
      b.append(picture(o));
      cards.set(o.id, b);
      return el('li', {}, b, button('Wear', () => wearLook(outfits.get(o.id)), { className: 'wearlook' }));
    }));
    if (open && !outfits.has(open)) close();
    else if (open) show(open, true);
    mark();
  }
  function mark() {
    for (const [id, b] of cards) if (outfits.has(id)) b.classList.toggle('on', matches(outfits.get(id)));
    const o = liked();
    $('like').setAttribute('aria-pressed', !!o);
    $('like').setAttribute('aria-label', o ? 'In your lookbook. Take it out' : 'Like this outfit');
    $('like').title = o ? 'Take out of your lookbook (L)' : 'Add to your lookbook (L)';
    $('like').disabled = !current();
  }
  const turn = (by) => {
    const list = all();
    const i = list.findIndex((o) => o.id === open);
    show(list[(i + by + list.length) % list.length].id);
  };
  // One look, large, with everything in it.
  function show(id, quiet = false) {
    const o = outfits.get(id);
    if (!o) return;
    open = id;
    const back = button('Back to lookbook', () => { close(); cards.get(id)?.focus(); }, { className: 'back' });
    const arrow = (text, by, label) => {
      const b = button(text, () => turn(by), { className: 'turn' });
      b.setAttribute('aria-label', label);
      return b;
    };
    const many = outfits.size > 1;
    const name = el('input', { type: 'text', maxLength: 60, value: titleOf(o), placeholder: 'Give it a name', id: 'lookname' });
    name.setAttribute('aria-label', 'Name of this look');
    name.addEventListener('change', () => keep({ ...outfits.get(id), name: name.value.trim() }));
    const colours = el('div', { className: 'lookcolours' }, ...pieces(o).reverse().map((r) => el('i', { title: nameColour(r.spec.colour).name, style: `background:${r.spec.colour}` })));
    spread.replaceChildren(back, el('div', { className: 'spreadbody' },
      el('div', { className: 'plate' }, picture(o), ...(many ? [arrow('←', -1, 'Previous look'), arrow('→', 1, 'Next look')] : [])),
      el('div', {}, name, colours,
        el('ul', { className: 'lookpieces' }, ...pieces(o).reverse().map((r) => {
          const b = button('', () => openItem(r.id));
          b.append(thumb(r.thumb, ''), el('span', { textContent: nameOf(r) }));
          return el('li', {}, b);
        })),
        el('div', { className: 'row' },
          button('Wear this', () => wearLook(outfits.get(id)), { className: 'go' }),
          button('Take out', async () => {
            if (!(await ask('Take this look out of your lookbook? The clothes stay in your closet.', ['Take out']))) return;
            const next = all()[all().findIndex((q) => q.id === id) + 1]?.id;
            await forget(id);
            open = null;
            onChange();
            if (next) show(next);
            else close();
          })))));
    grid.hidden = true;
    spread.hidden = false;
    if (!quiet) {
      $('panel-closet').scrollTop = 0;
      back.focus({ preventScroll: true });
    }
  }
  function close() {
    open = null;
    spread.hidden = true;
    grid.hidden = false;
    spread.replaceChildren();
  }
  addEventListener('keydown', (e) => {
    if (!open || spread.closest('[hidden]') || e.target.tagName === 'INPUT' || document.querySelector('dialog[open]') || outfits.size < 2) return;
    if (e.key === 'ArrowLeft') turn(-1);
    else if (e.key === 'ArrowRight') turn(1);
  });

  return {
    draw,
    mark,
    close,
    toggle,
    show,
    get open() { return open; },
    // Small pictures of every look a piece is in.
    within(itemId, go) {
      return all().filter((o) => Object.values(o.items).some((v) => v.id === itemId)).map((o) => {
        const b = button('', () => go(o.id), { className: 'look mini' });
        b.append(picture(o));
        return b;
      });
    },
    // A piece was changed or deleted, so pictures with it are out of date.
    async outdate(itemId) {
      for (const o of all()) if (Object.values(o.items).some((v) => v.id === itemId)) await keep({ ...o, shot: 0, again: pending.has(o.id) });
    },
    // Take any missing or outdated pictures, one after another.
    async catchUp() {
      for (const o of all()) if (o.shot !== SHOT) await photograph(o.id);
    },
  };
}
