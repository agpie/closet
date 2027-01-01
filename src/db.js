// A small store in this browser. Without one (private windows, blocked
// storage) everything still works, but lasts only until the page closes.
const STORES = ['images', 'items', 'outfits', 'palettes'];
let opening = null;
const open = () =>
  (opening ??= new Promise((done) => {
    try {
      const q = indexedDB.open('closet-images', 3);
      q.onupgradeneeded = () => {
        for (const s of STORES) if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s);
      };
      q.onsuccess = () => {
        // Let a newer version of the page, open elsewhere, upgrade the store.
        q.result.onversionchange = () => q.result.close();
        done(q.result);
      };
      q.onerror = () => done(null);
      q.onblocked = () => done(null);
    } catch {
      done(null);
    }
  }));

const run = async (store, mode, act) => {
  const db = await open();
  if (!db) return { ok: false };
  return new Promise((done) => {
    try {
      const t = db.transaction(store, mode);
      const q = act(t.objectStore(store));
      t.oncomplete = () => done({ ok: true, value: q.result });
      t.onerror = t.onabort = () => done({ ok: false });
    } catch {
      done({ ok: false });
    }
  });
};

export const db = {
  get: async (store, id) => (await run(store, 'readonly', (s) => s.get(id))).value,
  all: async (store) => (await run(store, 'readonly', (s) => s.getAll())).value ?? [],
  keys: async (store) => (await run(store, 'readonly', (s) => s.getAllKeys())).value ?? [],
  // Resolves to whether it was really kept.
  put: async (store, id, value) => (await run(store, 'readwrite', (s) => s.put(value, id))).ok,
  drop: async (store, id) => (await run(store, 'readwrite', (s) => s.delete(id))).ok,
};
export const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
