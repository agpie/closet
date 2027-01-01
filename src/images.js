// Pictures the user adds: kept in this browser, and prepared for printing.
import { db, newId } from './db.js';

const memory = new Map();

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
  const id = newId();
  memory.set(id, c);
  const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
  await db.put('images', id, blob);
  return id;
}

export async function getImage(id) {
  if (memory.has(id)) return memory.get(id);
  const blob = await db.get('images', id);
  if (!(blob instanceof Blob)) return null;
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return null;
  const c = canvasOf(bitmap.width, bitmap.height);
  c.getContext('2d').drawImage(bitmap, 0, 0);
  memory.set(id, c);
  return c;
}

// Finished photographs are only ever shown, so they stay compressed.
const urls = new Map();
export async function addPhoto(canvas) {
  const id = newId();
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  urls.set(id, URL.createObjectURL(blob));
  await db.put('images', id, blob);
  return id;
}
export async function photoUrl(id) {
  if (!urls.has(id)) {
    const blob = await db.get('images', id);
    if (!(blob instanceof Blob)) return null;
    urls.set(id, URL.createObjectURL(blob));
  }
  return urls.get(id);
}

// Backups carry pictures as text.
export async function imageToText(id) {
  const blob = await db.get('images', id);
  if (!(blob instanceof Blob)) return memory.get(id)?.toDataURL('image/png') ?? null;
  return new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(r.result);
    r.onerror = () => done(null);
    r.readAsDataURL(blob);
  });
}
export async function imageFromText(id, text) {
  const [, type, body] = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(text) ?? [];
  if (!body) return false;
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type });
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return false;
  if (type === 'image/jpeg') urls.set(id, URL.createObjectURL(blob));
  else {
    const c = canvasOf(bitmap.width, bitmap.height);
    c.getContext('2d').drawImage(bitmap, 0, 0);
    memory.set(id, c);
  }
  await db.put('images', id, blob);
  return true;
}

// Drop stored pictures nothing refers to any more.
export async function tidyImages(keep) {
  for (const id of await db.keys('images')) if (!keep.has(id)) await db.drop('images', id);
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
