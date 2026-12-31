import { generate } from './body/generate.js';

self.onmessage = ({ data: { params, clothes, quality, turn } }) => {
  self.postMessage({ turn, quality, result: generate(params, quality, clothes) });
};
