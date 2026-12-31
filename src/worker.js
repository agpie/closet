import { generate } from './body/generate.js';

self.onmessage = ({ data: { params, tee, quality, turn } }) => {
  self.postMessage({ turn, quality, result: generate(params, quality, tee) });
};
