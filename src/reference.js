// A photo of the real thing beside the model: pick its colour, or cut out a logo.
import { addImage, getImage } from './images.js';

const $ = (id) => document.getElementById(id);

// `subject()` names the garment being edited, if any.
export function createReference({ state, painters, subject, dress, commit, paint, addLogo }) {
  const ref = $('ref');
  const refCanvas = $('refphoto');
  let refId = null;
  let refMode = null;
  const setRefMode = (mode) => {
    refMode = refMode === mode ? null : mode;
    ref.classList.toggle('big', !!refMode);
    $('refpick').setAttribute('aria-pressed', refMode === 'pick');
    $('refcrop').setAttribute('aria-pressed', refMode === 'crop');
    $('refhint').textContent = { pick: 'Click the cloth, away from shadows and shine.', crop: 'Drag a box round the logo.' }[refMode] ?? '';
  };
  const showRef = async () => {
    const g = subject();
    const id = g ? state[g].photo : null;
    if (id === refId && !ref.hidden === !!id) return;
    refId = id;
    if (refMode) setRefMode(refMode);
    const pic = id && (await getImage(id));
    if (id !== refId) return;
    ref.hidden = !pic;
    if (!pic) return;
    [refCanvas.width, refCanvas.height] = [pic.width, pic.height];
    refCanvas.getContext('2d', { willReadFrequently: true }).drawImage(pic, 0, 0);
  };
  painters.add(showRef);
  $('refpick').addEventListener('click', () => setRefMode('pick'));
  $('refcrop').addEventListener('click', () => setRefMode('crop'));
  const refPoint = (e) => {
    const b = refCanvas.getBoundingClientRect();
    return [((e.clientX - b.left) / b.width) * refCanvas.width, ((e.clientY - b.top) / b.height) * refCanvas.height].map((v, i) => Math.min(i ? refCanvas.height : refCanvas.width, Math.max(0, v)));
  };
  let boxFrom = null;
  const cropBox = $('refbox');
  refCanvas.addEventListener('pointerdown', (e) => {
    if (!refMode) return;
    e.preventDefault();
    const [x, y] = refPoint(e);
    if (refMode === 'pick') {
      // Average a small patch, so weave and noise don't decide the colour.
      const r = Math.max(3, Math.round(refCanvas.width / 110));
      const px = refCanvas.getContext('2d').getImageData(Math.max(0, x - r), Math.max(0, y - r), r * 2, r * 2).data;
      const sum = [0, 0, 0];
      let count = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        for (let c = 0; c < 3; c++) sum[c] += px[i + c];
        count++;
      }
      if (!count) return;
      const g = subject();
      state[g].colour = `#${sum.map((v) => Math.round(v / count).toString(16).padStart(2, '0')).join('')}`;
      dress(g);
      commit();
      paint();
      return;
    }
    boxFrom = [x, y];
    refCanvas.setPointerCapture(e.pointerId);
  });
  const boxNow = (e) => {
    const [x, y] = refPoint(e);
    return [Math.min(x, boxFrom[0]), Math.min(y, boxFrom[1]), Math.abs(x - boxFrom[0]), Math.abs(y - boxFrom[1])];
  };
  refCanvas.addEventListener('pointermove', (e) => {
    if (!boxFrom) return;
    const [x, y, w, h] = boxNow(e);
    const pc = (v, of) => `${(v / of) * 100}%`;
    Object.assign(cropBox.style, { left: pc(x, refCanvas.width), top: pc(y, refCanvas.height), width: pc(w, refCanvas.width), height: pc(h, refCanvas.height) });
    cropBox.hidden = false;
  });
  refCanvas.addEventListener('pointerup', async (e) => {
    if (!boxFrom) return;
    const [x, y, w, h] = boxNow(e).map(Math.round);
    boxFrom = null;
    cropBox.hidden = true;
    if (w < 8 || h < 8) return;
    const cut = Object.assign(document.createElement('canvas'), { width: w, height: h });
    cut.getContext('2d').drawImage(refCanvas, x, y, w, h, 0, 0, w, h);
    const g = subject();
    addLogo(g, await addImage(cut));
    setRefMode('crop');
  });
  return showRef;
}
