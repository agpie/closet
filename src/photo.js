// Photo mode: frame a shot, choose the blur, and save a large clean picture.
import { saveFile } from './files.js';

const $ = (id) => document.getElementById(id);

export function createPhotoMode({ studio, say, rail, rooms }) {
  const canvas = $('view');
  const frame = $('crop');
  const shapes = [...document.querySelectorAll('[data-shape]')];
  let aspect = 0.8;
  let on = false;
  let busy = false;
  let goBack = 'home';

  const outline = () => {
    if (!on) return;
    const f = studio.frameFor(aspect);
    Object.assign(frame.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
    shapes.forEach((b) => b.setAttribute('aria-checked', +b.dataset.shape === aspect));
  };
  const show = (next) => {
    on = next;
    frame.hidden = $('photobar').hidden = !on;
    if (on) {
      goBack = rooms.now;
      $('withrail').checked = rail.group.visible;
      studio.footer = $('photobar').offsetHeight + 36;
      rooms.photo(aspect);
    }
    rooms.go(on ? 'photo' : goBack);
    studio.setLens(on ? { blur: +$('blur').value } : { blur: 0, focus: null });
    rail.group.visible = on ? $('withrail').checked : true;
    studio.invalidate();
    if (on) $('photodone').focus({ preventScroll: true });
    outline();
  };
  $('withrail').addEventListener('change', () => {
    rail.group.visible = $('withrail').checked;
    studio.invalidate();
  });
  const watch = new ResizeObserver(() => {
    if (on) studio.footer = $('photobar').offsetHeight + 36;
    outline();
  });
  watch.observe(canvas.parentElement);

  $('photo').addEventListener('click', () => show(true));
  $('photodone').addEventListener('click', () => show(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && on && !busy && !$('result').open) show(false); });
  shapes.forEach((b) => b.addEventListener('click', () => { aspect = +b.dataset.shape; rooms.photo(aspect); outline(); }));
  $('blur').addEventListener('input', () => studio.setLens({ blur: +$('blur').value }));

  // A click (not a drag) sets what is in focus.
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!on || !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 4) return;
    const b = canvas.getBoundingClientRect();
    const point = studio.pick((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height)?.point;
    if (point) studio.setLens({ focus: point });
  });

  const fallback = (blob) => {
    const img = $('result').querySelector('img');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    $('result').showModal();
  };
  $('shoot').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    $('shoot').disabled = true;
    try {
      const blob = await studio.shoot({ aspect, cutout: $('cutout').checked, hide: $('cutout').checked ? [rail.group] : [], progress: (f) => say(`Developing ${Math.round(f * 100)}%`) });
      say('');
      if (!(await saveFile(blob, 'outfit.png'))) fallback(blob);
    } catch {
      say('The picture could not be made. Try again, or close other tabs to free memory.');
    } finally {
      busy = false;
      $('shoot').disabled = false;
    }
  });
}
