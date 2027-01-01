// Asks for shapes in the background. Dragging gets a quick, unsettled shape;
// once you stop, every garment settles at the same time in a worker of its own,
// and one more worker presses the layers together.
import { pieceKeys } from './body/generate.js';

const HANDS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
const REMEMBER = 24; // settled garments kept for next time
const FINISHED = 8; // whole outfits kept, so undo is immediate
const newWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

export function createShaper(onShape, onBusy) {
  let latest = null; // the newest request
  let turn = 0;
  let settledTurn = 0;
  let timer = 0;
  let blocked = false;

  // Workers can be blocked in embedded pages: build on the main thread instead.
  const giveUp = () => {
    if (blocked) return;
    blocked = true;
    hands.forEach((h) => h.worker.terminate());
    hands.length = 0;
    quickBusy = false;
    if (latest) settle(latest);
  };
  const inline = async (job, quality, done) => {
    const { generate } = await import('./body/generate.js');
    setTimeout(() => done({ turn: job.turn, result: generate(job.params, quality, job.clothes) }), 20);
  };
  const spawn = (done) => {
    const w = newWorker();
    w.onmessage = ({ data }) => done(data);
    w.onerror = giveUp;
    return w;
  };

  // ---- The quick shape ----
  let quick = null;
  let quickBusy = false;
  let wanted = null;
  const quickDone = (d) => {
    quickBusy = false;
    if (d.turn > settledTurn) onShape(d.result, false);
    sendQuick();
  };
  const sendQuick = () => {
    if (quickBusy || !wanted) return;
    quickBusy = true;
    const job = wanted;
    wanted = null;
    if (blocked) return inline(job, 'coarse', quickDone);
    try {
      (quick ??= spawn(quickDone)).postMessage({ ...job, quality: 'coarse' });
    } catch {
      giveUp();
    }
  };

  // ---- Settled garments ----
  const pieces = new Map(); // key -> piece, oldest first
  const wholes = new Map(); // outfit key -> finished result
  const keep = (map, most, key, value) => {
    map.delete(key);
    map.set(key, value);
    for (const old of map.keys()) {
      if (map.size <= most) break;
      map.delete(old);
    }
  };
  const remember = (key, piece) => keep(pieces, REMEMBER, key, piece);
  const hands = []; // { worker, key }
  let needs = []; // { slot, key } for the newest request
  let queue = [];
  const assign = () => {
    while (queue.length) {
      let h = hands.find((q) => !q.key);
      if (!h) {
        if (hands.length >= HANDS) return;
        h = { key: null };
        h.worker = spawn(({ key, piece }) => {
          h.key = null;
          remember(key, piece);
          assign();
          finish();
        });
        hands.push(h);
      }
      const { slot, key } = queue.shift();
      h.key = key;
      h.worker.postMessage({ job: 'piece', key, slot, params: latest.params, clothes: latest.clothes, quality: 'fine' });
    }
  };

  // ---- Pressing them together ----
  let presser = null;
  let pressing = false;
  let pressed = 0;
  const finish = () => {
    const job = latest;
    if (!job || job.turn === pressed || job.turn !== begun || !needs.every((q) => pieces.has(q.key))) return;
    pressed = job.turn;
    pressing = true;
    const ready = Object.fromEntries(needs.map(({ slot, key }) => {
      const piece = pieces.get(key);
      remember(key, piece); // used just now, so kept longest
      return [slot, piece];
    }));
    presser.postMessage({ ...job, quality: 'fine', pieces: ready });
  };
  const done = (d) => {
    pressing = false;
    if (d.turn !== turn) return;
    settledTurn = d.turn;
    if (whole) keep(wholes, FINISHED, whole, d.result);
    onBusy(false);
    onShape(d.result, true);
  };

  let begun = 0;
  let whole = ''; // what the newest outfit is remembered as
  function settle(job) {
    onBusy(true);
    begun = job.turn;
    if (blocked) return inline(job, 'fine', done);
    try {
      needs = pieceKeys(job.params, job.clothes);
      whole = JSON.stringify([job.params, needs]);
      const keys = new Set(needs.map((q) => q.key));
      // Stop anything that is already out of date.
      for (let i = hands.length - 1; i >= 0; i--) {
        if (!hands[i].key || keys.has(hands[i].key)) continue;
        hands[i].worker.terminate();
        hands.splice(i, 1);
      }
      if (pressing) {
        presser.terminate();
        presser = null;
        pressing = false;
      }
      if (wholes.has(whole)) {
        queue = [];
        pressed = job.turn;
        return done({ turn: job.turn, result: wholes.get(whole) });
      }
      const busy = new Set(hands.map((h) => h.key));
      // Outer layers take longest, so they start first.
      queue = needs.filter((q) => !pieces.has(q.key) && !busy.has(q.key)).reverse();
      presser ??= spawn(done);
      // Shape the body while the clothes are settling.
      if (queue.length) presser.postMessage({ job: 'warm', params: job.params, clothes: job.clothes, quality: 'fine' });
      assign();
      finish();
    } catch {
      giveUp();
    }
  }

  return {
    request(params, clothes, now = false) {
      latest = { params: { ...params }, clothes: structuredClone(clothes), turn: ++turn };
      clearTimeout(timer);
      // Seen lately: show it at once.
      const known = blocked ? null : wholes.has(JSON.stringify([latest.params, pieceKeys(params, clothes)]));
      if (now || known) {
        wanted = null;
        return settle(latest);
      }
      wanted = latest;
      sendQuick();
      timer = setTimeout(() => settle(latest), 260);
    },
  };
}

// One-off detailed shapes, made one at a time: used for thumbnails.
export function createMaker() {
  let worker = null;
  let blocked = false;
  let line = Promise.resolve();
  const inline = async (params, clothes) => (await import('./body/generate.js')).generate(params, 'fine', clothes);
  const once = (params, clothes) =>
    new Promise((done) => {
      if (blocked) return done(inline(params, clothes));
      const give = () => {
        blocked = true;
        done(inline(params, clothes));
      };
      try {
        worker ??= newWorker();
        worker.onmessage = ({ data }) => done(data.result);
        worker.onerror = give;
        worker.postMessage({ params, clothes, quality: 'fine', turn: 0 });
      } catch {
        give();
      }
    });
  return (params, clothes) => (line = line.catch(() => {}).then(() => once(params, clothes)));
}
