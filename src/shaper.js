// Asks for shapes in the background. Dragging gets a quick, unsettled shape;
// once you stop, the detailed body and settled cloth replace it.
export function createShaper(onShape, onBusy) {
  let quick = null;
  let slow = null;
  let quickBusy = false;
  let slowBusy = false;
  let wanted = null;
  let turn = 0;
  let timer = 0;
  let blocked = false;

  const spawn = (done) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => done(data);
    w.onerror = () => {
      // Workers can be blocked in embedded pages: build on the main thread instead.
      if (blocked) return;
      blocked = true;
      quickBusy = slowBusy = false;
      if (latest) detail(latest);
    };
    return w;
  };
  const inline = async (job, done) => {
    const { generate } = await import('./body/generate.js');
    setTimeout(() => done({ turn: job.turn, quality: job.quality, result: generate(job.params, job.quality, job.clothes) }), 20);
  };
  const post = (which, job, done) => {
    if (blocked) return inline(job, done);
    try {
      if (which === 'quick') (quick ??= spawn(done)).postMessage(job);
      else (slow ??= spawn(done)).postMessage(job);
    } catch {
      blocked = true;
      inline(job, done);
    }
  };

  let latest = null;
  const quickDone = (d) => {
    quickBusy = false;
    if (!settledTurn || d.turn > settledTurn) onShape(d.result, false);
    if (wanted) sendQuick();
  };
  const sendQuick = () => {
    if (quickBusy || !wanted) return;
    quickBusy = true;
    const job = { ...wanted, quality: 'coarse' };
    wanted = null;
    post('quick', job, quickDone);
  };
  let settledTurn = 0;
  const detail = (job) => {
    // Drop any detailed shape that is already out of date.
    if (slowBusy && !blocked) {
      slow?.terminate();
      slow = null;
    }
    slowBusy = true;
    onBusy(true);
    post('slow', { ...job, quality: 'fine' }, (d) => {
      if (d.turn !== turn) return;
      slowBusy = false;
      settledTurn = d.turn;
      onBusy(false);
      onShape(d.result, true);
    });
  };
  return {
    request(params, clothes, now = false) {
      latest = { params: { ...params }, clothes: structuredClone(clothes), turn: ++turn };
      clearTimeout(timer);
      if (now) return detail(latest);
      wanted = latest;
      sendQuick();
      timer = setTimeout(() => detail(latest), 260);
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
        worker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => done(data.result);
        worker.onerror = give;
        worker.postMessage({ params, clothes, quality: 'fine', turn: 0 });
      } catch {
        give();
      }
    });
  return (params, clothes) => (line = line.catch(() => {}).then(() => once(params, clothes)));
}
