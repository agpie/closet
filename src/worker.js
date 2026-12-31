import { generate } from './body/generate.js';

self.onmessage = ({ data: { params, quality } }) => {
  self.postMessage({ quality, result: generate(params, quality) });
};
