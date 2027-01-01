import { generate, sewOne, warm } from './body/generate.js';

// Jobs: a whole shape, one settled garment ("piece"), or just warming up on a
// body that is about to be needed.
self.onmessage = ({ data: { job = 'shape', params, clothes, quality, turn, slot, key, pieces } }) => {
  if (job === 'piece') {
    const piece = sewOne(params, quality, clothes, slot);
    self.postMessage({ key, piece }, [piece.p.buffer, piece.t.buffer, ...piece.attrs.map((a) => a.data.buffer)]);
    return;
  }
  if (job === 'warm') return warm(params, quality, clothes);
  const result = generate(params, quality, clothes, pieces);
  self.postMessage({ turn, quality, result });
};
