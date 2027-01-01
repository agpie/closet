// Moving around: one scene, with the camera and a panel following whatever you
// are busy with. Click the rail for the closet, the mannequin for the outfit.
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const TITLES = { closet: 'Closet', outfit: 'Outfit', editor: 'New piece', body: 'Body', scene: 'Scene' };
const HOME = 0.2; // where the camera stands to begin with, in radians
const RAIL_TURN = 0.62; // how far the rail is angled away from square

export function createRooms({ studio, rail, height, leave, title, onEnter, onPiece }) {
  const canvas = $('view');
  const panel = $('panel');
  let now = 'home';
  let focus = null; // the editor's close-up
  let moved = false;

  // The rail stands to the right of the mannequin, its far end further back.
  const right = new THREE.Vector3(Math.cos(HOME), 0, -Math.sin(HOME));
  const toward = new THREE.Vector3(Math.sin(HOME), 0, Math.cos(HOME));
  const along = right.clone().multiplyScalar(-Math.cos(RAIL_TURN)).addScaledVector(toward, Math.sin(RAIL_TURN));
  const spot = right.clone().multiplyScalar(128).addScaledVector(toward, -18);
  rail.stand(spot, Math.atan2(-along.z, along.x));

  // ---- Panels ----
  const wide = () => ({ closet: innerWidth * 0.8, outfit: Math.max(390, Math.min(540, innerWidth * 0.35)), editor: Math.max(420, Math.min(620, innerWidth * 0.4)), body: 400, scene: 340 })[now] ?? 0;
  const narrow = () => innerWidth < 760;
  // The part of the view the panel leaves uncovered.
  const free = () => {
    if (now === 'home' || now === 'photo') return [0, 1, 0, 1];
    if (narrow()) return [0, 1, 0, now === 'closet' ? 0.15 : 0.42];
    return [Math.min(0.85, wide() / innerWidth), 1, 0, 1];
  };
  const shotFor = () => {
    const H = height();
    const whole = { at: [0, H * 0.5, 0], w: H * 0.66, h: H * 1.16 };
    if (now === 'home') return { ...whole, w: innerWidth / innerHeight < 1.15 ? H * 1.1 : 400, azimuth: HOME };
    if (now === 'closet') return { at: [spot.x, 84, spot.z], w: 158, h: 196, azimuth: HOME - 0.5 };
    if (now === 'editor' && focus) return focus;
    if (now === 'photo') {
      const f = studio.frameFor(photoShape);
      const [W, T] = [canvas.clientWidth, canvas.clientHeight];
      return { ...whole, h: H * 1.1, free: [f.x / W, (f.x + f.w) / W, f.y / T, (f.y + f.h) / T] };
    }
    return { ...whole, azimuth: now === 'outfit' ? 0.3 : undefined };
  };
  let photoShape = 0.8;
  const aim = (instant) => {
    moved = false;
    studio.aim({ free: free(), ...shotFor() }, instant);
  };
  studio.controls.addEventListener('start', () => { moved = true; });

  const go = (view) => {
    const was = now;
    now = view;
    if (view !== 'editor') focus = null;
    document.body.dataset.view = view;
    const open = Object.hasOwn(TITLES, view);
    panel.inert = !open;
    panel.style.setProperty('--w', `${Math.round(wide())}px`);
    if (open) {
      panel.dataset.view = view;
      for (const v of Object.keys(TITLES)) $(`panel-${v}`).hidden = v !== view;
      $('title').textContent = title(view) ?? TITLES[view];
      $('title').focus({ preventScroll: true });
    } else if (was !== 'home' && view === 'home') $(was === 'closet' ? 'to-closet' : was === 'body' || was === 'scene' ? `to-${was}` : 'to-outfit').focus({ preventScroll: true });
    onEnter(view, was);
    // It rolls out of the way while the mannequin is the star.
    if (view !== 'photo') rail.roll(view === 'outfit' || view === 'editor');
    aim();
  };
  // Leaving the editor may need an answer first, and it goes back where it came from.
  const visit = (view) => {
    if (now === 'editor') return leave();
    if (now !== view) go(view);
  };
  $('close').addEventListener('click', () => visit('home'));
  for (const v of ['closet', 'outfit', 'body', 'scene']) $(`to-${v}`).addEventListener('click', () => visit(now === v ? 'home' : v));

  const watch = new ResizeObserver(() => {
    panel.style.setProperty('--w', `${Math.round(wide())}px`);
    if (!moved) aim(true);
  });
  watch.observe(canvas.parentElement);

  // ---- Pointing at things ----
  const person = () => {
    const H = height();
    const box = (x, y0, y1, z) => new THREE.Box3(new THREE.Vector3(-x, H * y0, -z), new THREE.Vector3(x, H * y1, z));
    return [box(26, 0, 0.52, 16), box(H * 0.3, 0.42, 0.72, 16), box(28, 0.7, 1, 16)];
  };
  const point = new THREE.Vector3();
  const under = (e) => {
    const b = canvas.getBoundingClientRect();
    const caster = studio.rayAt((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
    const near = Math.min(...person().map((q) => (caster.ray.intersectBox(q, point) ? point.distanceTo(caster.ray.origin) : Infinity)));
    const r = rail.hit(caster);
    if (r && r.distance < near) return { what: 'rail', id: r.id };
    return near < Infinity ? { what: 'mannequin' } : null;
  };
  const tags = { mannequin: $('to-outfit'), rail: $('to-closet') };
  const hover = (hit) => {
    const live = now !== 'editor' && now !== 'photo';
    canvas.classList.toggle('can', live && !!hit);
    rail.lift(live && hit?.what === 'rail' ? hit.id : null);
    for (const [k, t] of Object.entries(tags)) t.classList.toggle('on', live && hit?.what === k && now !== { rail: 'closet', mannequin: 'outfit' }[k]);
  };
  let down = null;
  let waiting = false;
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch' || waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      hover(under(e));
    });
  });
  canvas.addEventListener('pointerleave', (e) => { if (!e.relatedTarget?.classList?.contains('tag')) hover(null); });
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5;
    down = null;
    if (!still || e.button || now === 'editor' || now === 'photo') return;
    const hit = under(e);
    hover(null);
    if (hit?.what === 'rail') {
      if (now !== 'closet') visit('closet');
      else if (hit.id) onPiece('rail', hit.id);
    } else if (hit?.what === 'mannequin') {
      if (now !== 'outfit') visit('outfit');
      const b = canvas.getBoundingClientRect();
      const q = studio.pick((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
      if (q) onPiece('mannequin', q.object);
    } else if (now !== 'home') visit('home');
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || now === 'home' || now === 'photo' || document.querySelector('dialog[open]')) return;
    visit('home');
  });

  // Labels float above what they name.
  const spots = { mannequin: new THREE.Vector3(), rail: new THREE.Vector3() };
  studio.onFrame((camera, dt) => {
    rail.step(dt);
    spots.mannequin.set(0, height() + 7, 0);
    spots.rail.set(spot.x, rail.size.height + 9, spot.z);
    for (const [k, t] of Object.entries(tags)) {
      const p = spots[k].project(camera);
      const place = `translate(${Math.round(((p.x + 1) / 2) * canvas.clientWidth)}px, ${Math.round(Math.max(46, ((1 - p.y) / 2) * canvas.clientHeight))}px) translate(-50%, -100%)`;
      if (t.style.transform !== place) t.style.transform = place;
    }
  });

  document.body.dataset.view = 'home';
  aim(true);
  return {
    go,
    visit,
    get now() { return now; },
    refocus: () => aim(),
    // Close in on part of a garment: a measurement group or a graphic's place.
    look(kind, part) {
      const H = height();
      const band = (from, to, w, azimuth = 0.3) => ({ at: [0, (H * (from + to)) / 2, 0], w: H * w, h: H * (to - from) * 1.2, azimuth });
      const turn = /^Back/.test(part) ? Math.PI : /^Left sleeve/.test(part) ? 1.35 : /^Right sleeve/.test(part) ? -1.35 : 0.3;
      const bands = { Neckline: [0.72, 0.9, 0.3], Collar: [0.7, 0.9, 0.32], Body: [0.42, 0.88, 0.5], Front: [0.4, 0.86, 0.45], 'Shoulders and sleeves': [0.4, 0.88, 0.68], 'Waist and hips': [0.4, 0.66, 0.34], Legs: [0, 0.56, 0.4] };
      focus = !kind ? null : band(...(bands[part] ?? (kind === 'trousers' ? [0, 0.66, 0.42] : [0.38, 0.9, 0.66])), turn);
      if (now === 'editor') aim();
    },
    turn: (azimuth) => studio.aim({ free: free(), ...shotFor(), azimuth }),
    photo(shape) {
      photoShape = shape;
      if (now === 'photo') aim();
    },
  };
}
