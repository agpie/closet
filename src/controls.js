// The pieces every panel is built from: sliders, chips, buttons and folds.
import { inRange } from './garment/item.js';

export const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

export const button = (text, act, more = {}) => {
  const b = el('button', { type: 'button', textContent: text, ...more });
  b.addEventListener('click', act);
  return b;
};
export const same = (names) => Object.fromEntries(names.map((n) => [n, n]));
export const cm = (v) => +(+v).toFixed(1);

// `painters` redraw controls after any change; `measure` shows the tape.
export function createControls({ painters, commit, paint, say, measure }) {
  const slider = function({ key, label, min, max, step = 0.5, unit = '', get, set, original, change, hover }) {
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

  // A section that folds away, with a summary of what is inside.
  const fold = (box, name, { open = false, hint, group } = {}) => {
    const d = el('details', { open });
    if (group) d.name = group;
    const value = el('small');
    d.append(el('summary', {}, el('span', { textContent: name }), value));
    if (hint) painters.add(() => { value.textContent = hint(); });
    box.append(d);
    return d;
  };
  return { slider, chips, fileButton, fold };
}
