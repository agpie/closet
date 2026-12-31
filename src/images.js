// Pictures the user adds: kept in this browser, and prepared for printing.
const DB = 'closet-images';
const memory = new Map();
let opening = null;

const open = () =>
  (opening ??= new Promise((done) => {
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore('images');
      q.onsuccess = () => done(q.result);
      q.onerror = () => done(null);
    } catch {
      done(null); // private windows: pictures last until the page closes
    }
  }));

const run = async (mode, act) => {
  const db = await open();
  if (!db) return undefined;
  return new Promise((done) => {
    try {
      const q = act(db.transaction('images', mode).objectStore('images'));
      q.onsuccess = () => done(q.result);
      q.onerror = () => done(undefined);
    } catch {
      done(undefined);
    }
  });
};

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// Accept a file or a canvas, keep a copy no larger than `most` pixels a side.
export async function addImage(source, most = 1024) {
  let bitmap = source;
  if (source instanceof Blob) {
    const url = URL.createObjectURL(source);
    try {
      bitmap = await new Promise((done, fail) => {
        const img = new Image();
        img.onload = () => done(img);
        img.onerror = () => fail(new Error('That file could not be read as a picture. Try a PNG or JPEG.'));
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const [w, h] = [bitmap.naturalWidth || bitmap.width || 512, bitmap.naturalHeight || bitmap.height || 512];
  const k = Math.min(1, most / Math.max(w, h));
  const c = canvasOf(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  memory.set(id, c);
  const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
  await run('readwrite', (s) => s.put(blob, id));
  return id;
}

export async function getImage(id) {
  if (memory.has(id)) return memory.get(id);
  const blob = await run('readonly', (s) => s.get(id));
  if (!(blob instanceof Blob)) return null;
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return null;
  const c = canvasOf(bitmap.width, bitmap.height);
  c.getContext('2d').drawImage(bitmap, 0, 0);
  memory.set(id, c);
  return c;
}

// Drop stored pictures nothing refers to any more.
export async function tidyImages(keep) {
  const ids = (await run('readonly', (s) => s.getAllKeys())) ?? [];
  for (const id of ids) if (!keep.has(id)) await run('readwrite', (s) => s.delete(id));
}

// Clear a plain background: start from the edges and spread through similar
// colours, so matching areas inside the design are left alone.
export function clearBackground({ width: w, height: h, data }, strength) {
  if (strength <= 0) return data;
  const limit = strength * 190;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]]);
  const solid = corners.filter((c) => c[3] > 200);
  if (!solid.length) return data;
  const far = (i) => Math.min(...solid.map((c) => Math.hypot(data[i * 4] - c[0], data[i * 4 + 1] - c[1], data[i * 4 + 2] - c[2])));
  const seen = new Uint8Array(w * h);
  const queue = [];
  const visit = (i) => {
    if (seen[i]) return;
    const d = far(i);
    if (d > limit) return;
    seen[i] = 1;
    // Fade out near the limit so edges stay soft.
    data[i * 4 + 3] = Math.min(data[i * 4 + 3], Math.max(0, (d / limit - 0.7) / 0.3) * 255);
    queue.push(i);
  };
  for (let x = 0; x < w; x++) {
    visit(x);
    visit((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    visit(y * w);
    visit(y * w + w - 1);
  }
  while (queue.length) {
    const i = queue.pop();
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < (h - 1) * w) visit(i + w);
  }
  return data;
}

const ready = new Map();
export async function preparedImage(id, strength) {
  const key = `${id}:${strength}`;
  if (ready.has(key)) return ready.get(key);
  const src = await getImage(id);
  if (!src) return null;
  if (strength <= 0) return src;
  const c = canvasOf(src.width, src.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height);
  clearBackground(px, strength);
  g.putImageData(px, 0, 0);
  if (ready.size > 24) ready.delete(ready.keys().next().value);
  ready.set(key, c);
  return c;
}
