// Photo mode: frame a shot, choose the blur, and save a large clean picture.
const $ = (id) => document.getElementById(id);

export function createPhotoMode(studio, say) {
  const canvas = $('view');
  const frame = $('crop');
  const shapes = [...document.querySelectorAll('[data-shape]')];
  let aspect = 0.8;
  let on = false;
  let busy = false;
  let goBack = null;
  // Embedded previews hand files over their own way; elsewhere a link will do.
  const viewer = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;

  const outline = () => {
    if (!on) return;
    const f = studio.frameFor(aspect);
    Object.assign(frame.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
    shapes.forEach((b) => b.setAttribute('aria-checked', +b.dataset.shape === aspect));
  };
  const show = (next) => {
    on = next;
    document.body.classList.toggle('photo', on);
    frame.hidden = $('photobar').hidden = !on;
    if (!on) {
      studio.setLens({ blur: 0, focus: null });
      goBack?.();
      goBack = null;
    } else {
      studio.setLens({ blur: +$('blur').value });
      $('photodone').focus({ preventScroll: true });
    }
    // Wait for the wider layout before measuring it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (on) goBack = studio.fitFrame(aspect);
      outline();
    }));
  };
  const watch = new ResizeObserver(outline);
  watch.observe(canvas.parentElement);

  $('photo').addEventListener('click', () => show(true));
  $('photodone').addEventListener('click', () => show(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && on && !busy && !$('result').open) show(false); });
  shapes.forEach((b) => b.addEventListener('click', () => { aspect = +b.dataset.shape; outline(); }));
  $('blur').addEventListener('input', () => studio.setLens({ blur: +$('blur').value }));

  // A click (not a drag) sets what is in focus.
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!on || !from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 4) return;
    const b = canvas.getBoundingClientRect();
    const point = studio.pick((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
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
      const blob = await studio.shoot({ aspect, cutout: $('cutout').checked, progress: (f) => say(`Developing ${Math.round(f * 100)}%`) });
      say('');
      const name = 'outfit.png';
      if (viewer) {
        const downloads = await Promise.race([viewer, new Promise((done) => setTimeout(() => done(null), 1500))]);
        if (!downloads) return fallback(blob);
        try {
          await downloads.save({ filename: name, data: blob });
        } catch {
          fallback(blob);
        }
        return;
      }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch {
      say('The picture could not be made. Try again, or close other tabs to free memory.');
    } finally {
      busy = false;
      $('shoot').disabled = false;
    }
  });
}
