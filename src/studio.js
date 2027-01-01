// The photo studio: camera, lights, floor and progressive rendering.
// While anything moves you see quick frames: fixed lights whose shadows are kept
// from frame to frame, drawn at a modest size. Once still, dozens of frames
// with slightly different light and camera positions are averaged, which gives
// true soft shadows, contact shading and clean edges.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const SAMPLES = 72;
const DOME = 5;
const PAUSE = 110; // ms of stillness before the slow, fine frames begin
const QUICK = 1.7e6; // most pixels in a quick frame
const FADE = 12; // fine frames over which the quick picture gives way
// Shadows cover the mannequin and the rail beside it.
const LIT = 215;
const LIT_X = 60;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const halton = (i, b) => {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

export const VIEWS = { front: 0.0, side: Math.PI / 2, back: Math.PI };

export function createStudio(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping; // the output pass below rolls off highlights only

  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8b9298');
  const camera = new THREE.PerspectiveCamera(22, 1, 6, 3000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 24;
  controls.zoomToCursor = true;
  controls.maxDistance = 1100;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.zoomSpeed = 0.8;

  // Softboxes reflected in the surface; also the low fill light.
  const env = new THREE.Scene();
  env.background = new THREE.Color(0.32, 0.33, 0.35);
  const panel = (x, y, z, w, h, v) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(-6, 4, 5, 4, 7, 7);
  panel(7, 2, 1, 2, 8, 4);
  panel(0, 8, 0, 8, 6, 3);
  panel(4, 3, -7, 3, 7, 5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.03).texture;
  scene.environmentIntensity = 0.3;

  const makeLight = (intensity, color) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.castShadow = true;
    l.shadow.autoUpdate = false;
    Object.assign(l.shadow.camera, { left: -LIT, right: LIT, top: LIT, bottom: -LIT, near: 10, far: 1000 });
    l.shadow.normalBias = 0.25;
    l.shadow.bias = -0.0002;
    l.shadow.radius = 5;
    l.target.position.set(LIT_X, 90, 0);
    scene.add(l, l.target);
    return l;
  };
  const key = makeLight(2.5, '#fff4e6');
  const dome = Array.from({ length: DOME }, () => makeLight(1.35 / DOME, '#eaf1ff'));

  const placeLights = (n) => {
    // Key: a large softbox, front left and above.
    const r = n === 0 ? 0 : Math.sqrt(halton(n, 2)) * 95;
    const a = n * GOLDEN;
    key.position.set(LIT_X - 230 + r * Math.cos(a), 330 + r * Math.sin(a) * 0.8, 290 + r * Math.cos(a) * 0.8);
    dome.forEach((l, i) => {
      const j = n * DOME + i;
      const up = n === 0 ? 0.35 + 0.13 * i : Math.sqrt(1 - halton(j + 1, 3) * 0.94);
      const t = n === 0 ? i * 2.4 : j * GOLDEN;
      const s = Math.sqrt(1 - up * up);
      l.position.set(LIT_X + Math.cos(t) * s * 400, 90 + up * 400, Math.sin(t) * s * 400);
    });
  };

  // Two sets of shadow maps. Turning the camera changes no shadows, so the quick
  // set is redrawn only when something in the scene has moved.
  const lights = [key, ...dome];
  const mapSet = (...sizes) => lights.map((l, i) => ({ map: null, matrix: new THREE.Matrix4(), size: sizes[Math.min(i, 1)] }));
  const quickMaps = mapSet(2048, 1024);
  const fineMaps = mapSet(4096, 1536);
  const stale = new Set(lights.keys()); // quick maps that need drawing again
  let inUse = null;
  const useMaps = (set) => {
    if (inUse === set) return;
    lights.forEach((l, i) => {
      if (inUse) {
        inUse[i].map = l.shadow.map;
        inUse[i].matrix.copy(l.shadow.matrix);
      }
      l.shadow.map = set[i].map;
      l.shadow.matrix.copy(set[i].matrix);
      l.shadow.mapSize.setScalar(set[i].size);
    });
    inUse = set;
  };
  const castShadows = (which) => {
    for (const i of which) lights[i].shadow.needsUpdate = true;
    if (which.length) renderer.shadowMap.needsUpdate = true;
  };
  const fineLight = (k) => {
    useMaps(fineMaps);
    placeLights(k);
    castShadows([...lights.keys()]);
  };

  // Floor that fades into the backdrop.
  const floorGeo = new THREE.RingGeometry(0.01, 560, 96, 24);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  const col = new Float32Array(fp.count * 4);
  for (let i = 0; i < fp.count; i++) {
    const t = Math.min(1, Math.max(0, (Math.hypot(fp.getX(i), fp.getZ(i)) - 60) / 440));
    col.set([1, 1, 1, Math.pow(1 - t, 2)], i * 4);
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const floorMat = new THREE.MeshStandardMaterial({ color: '#8b9298', roughness: 0.92, vertexColors: true, transparent: true, envMapIntensity: 0.6 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0.7; // soles sit just into the floor, so no light leaks under them
  floor.receiveShadow = true;
  scene.add(floor);

  // Averaging buffers
  const opts = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
  const shot = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const fast = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  let sumA = new THREE.WebGLRenderTarget(4, 4, opts);
  let sumB = new THREE.WebGLRenderTarget(4, 4, opts);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const mixMat = new THREE.ShaderMaterial({
    uniforms: { a: { value: null }, b: { value: null }, w: { value: 1 } },
    vertexShader,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b; uniform float w; void main(){ gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), w); }',
    depthTest: false,
    depthWrite: false,
  });
  const outMat = new THREE.ShaderMaterial({
    uniforms: { a: { value: null }, b: { value: fast.texture }, fade: { value: 1 }, cut: { value: 0 } },
    vertexShader,
    fragmentShader: `varying vec2 vUv; uniform sampler2D a, b; uniform float cut, fade;
      float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 c = vUv - .5;
        // Colours pass through unchanged so clothes match what was picked;
        // only bright highlights are compressed.
        vec4 s = fade <= 0. ? texture2D(b, vUv) : texture2D(a, vUv);
        if (fade > 0. && fade < 1.) s = mix(texture2D(b, vUv), s, fade);
        // Cut-outs have see-through edges: work on the true colour underneath.
        float cover = clamp(s.a, 0., 1.);
        vec3 v = cover > .001 ? s.rgb / cover * (1.12 - (cut > .5 ? .02 : dot(c, c) * .34)) : vec3(0.);
        float peak = max(v.r, max(v.g, v.b));
        if (peak > .72) { float soft = 1. - .28 * .28 / (peak - .44); v *= soft / peak; }
        gl_FragColor = vec4(v, 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (n(gl_FragCoord.xy) - .5) / 255.;
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mixMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const pass = (mat, target) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  };

  let shooting = false;
  let n = 0;
  let w = 0;
  let h = 0;
  let glide = null;
  const frames = new Set();
  // Something only the camera did, and something that moved in the scene.
  let movedAt = 0;
  const moved = () => {
    n = 0;
    movedAt = performance.now();
  };
  const invalidate = () => {
    moved();
    for (const i of lights.keys()) stale.add(i);
  };
  controls.addEventListener('change', moved);

  // Quick frames shrink if this computer struggles to keep up.
  let scale = 1;
  let late = 0;
  const sizeFast = () => {
    const fit = Math.min(1, Math.sqrt(QUICK / (w * h))) * scale;
    fast.setSize(Math.max(2, Math.round(w * fit)), Math.max(2, Math.round(h * fit)));
  };
  const keepUp = (gap) => {
    late = gap > 24 && gap < 400 ? late + 1 : Math.max(0, late - 1);
    if (late < 8 || scale < 0.6) return;
    scale *= 0.84;
    late = 0;
    sizeFast();
  };

  const resize = () => {
    const box = canvas.parentElement.getBoundingClientRect();
    if (!box.width || !box.height || shooting) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(box.width, box.height, false);
    [w, h] = [canvas.width, canvas.height];
    [shot, sumA, sumB].forEach((t) => t.setSize(w, h));
    sizeFast();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    moved();
  };
  const watch = new ResizeObserver(resize);
  watch.observe(canvas.parentElement);
  resize();

  // Aim at a spot so that `w` by `h` centimetres round it fill the part of the
  // view that panels leave free: [left, right, top, bottom] as fractions. The
  // picture slides sideways rather than the camera, so dragging still turns
  // round the thing you are looking at.
  const shift = { x: 0, y: 0 };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const aim = ({ at, w: wide, h: tall, azimuth, free = [0, 1, 0, 1] }, instant) => {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const [x0, x1, y0, y1] = free;
    const target = new THREE.Vector3(...at);
    const d = Math.min(controls.maxDistance, Math.max(tall / 2 / (half * (y1 - y0)), wide / 2 / (half * camera.aspect * (x1 - x0))));
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const turn = azimuth === undefined ? 0 : Math.atan2(Math.sin(azimuth - s.theta), Math.cos(azimuth - s.theta));
    const from = { r: s.radius, phi: s.phi, theta: s.theta, target: controls.target.clone(), x: shift.x, y: shift.y };
    glide = { t: instant || calm.matches ? 1 : 0, from, to: { r: d, phi: Math.PI * 0.485, theta: s.theta + turn, target, x: (x0 + x1) / 2 - 0.5, y: (y0 + y1) / 2 - 0.5 } };
  };
  const view = (fw = w, fh = h, x = 0, y = 0, ow = fw, oh = fh) => camera.setViewOffset(fw, fh, x - shift.x * fw, y - shift.y * fh, ow, oh);
  controls.addEventListener('start', () => { glide = null; });

  // The lens. Blur comes from looking at the focus point from many places
  // across an open aperture and averaging, which is what a real lens does.
  const lens = { blur: 0, focus: null };
  const home = new THREE.Vector3();
  const facing = new THREE.Quaternion();
  const [ahead, across, upward] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  // Take sample n of a view: a window (x, y, ow, oh) of a full image fw by fh.
  const expose = (fw, fh, x, y, ow, oh) => {
    fineLight(n);
    const [jx, jy] = [halton(n, 2) - 0.5, halton(n, 3) - 0.5];
    view(fw, fh, x + jx, y + jy, ow, oh);
    home.copy(camera.position);
    facing.copy(camera.quaternion);
    if (lens.blur) {
      camera.getWorldDirection(ahead);
      across.setFromMatrixColumn(camera.matrixWorld, 0);
      upward.setFromMatrixColumn(camera.matrixWorld, 1);
      const depth = lens.focus ? lens.focus.clone().sub(home).dot(ahead) : home.distanceTo(controls.target) - 8;
      const point = home.clone().addScaledVector(ahead, depth);
      const r = lens.blur * depth * 0.022 * Math.sqrt((n * 0.618034) % 1);
      const a = n * GOLDEN;
      camera.position.addScaledVector(across, r * Math.cos(a)).addScaledVector(upward, r * Math.sin(a));
      camera.up.copy(upward);
      camera.lookAt(point);
      camera.up.set(0, 1, 0);
    }
    renderer.setRenderTarget(shot);
    renderer.render(scene, camera);
    camera.position.copy(home);
    camera.quaternion.copy(facing);
    camera.updateMatrixWorld();
    mixMat.uniforms.a.value = sumA.texture;
    mixMat.uniforms.b.value = shot.texture;
    mixMat.uniforms.w.value = 1 / n;
    pass(mixMat, sumB);
    [sumA, sumB] = [sumB, sumA];
    n++;
  };

  // One frame to keep up with movement.
  const quick = () => {
    const fresh = !quickMaps[0].map && inUse !== quickMaps;
    useMaps(quickMaps);
    placeLights(0);
    // The main light keeps pace; the soft fill lights take turns.
    const due = fresh ? [...stale] : [...stale].filter((i, k, all) => i === 0 || i === all.find((j) => j > 0));
    castShadows(due);
    due.forEach((i) => stale.delete(i));
    view();
    renderer.setRenderTarget(fast);
    renderer.render(scene, camera);
    n = 1;
  };
  const present = (fade) => {
    outMat.uniforms.fade.value = fade;
    outMat.uniforms.a.value = sumA.texture;
    pass(outMat, null);
  };

  let footer = 92;
  // The largest centred frame of a given shape inside the view, in view units.
  const frameFor = (aspect) => {
    const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
    // Leave room for the controls along the bottom.
    const [top, foot] = [16, footer];
    const fw = Math.min(cw - 32, (ch - top - foot) * aspect);
    return { x: (cw - fw) / 2, y: top + (ch - top - foot - fw / aspect) / 2, w: fw, h: fw / aspect };
  };
  // Render a finished picture to a PNG, larger and cleaner than the live view.
  const shoot = async ({ aspect, longest = 2700, samples = 160, cutout = false, hide = [], progress }) => {
    const f = frameFor(aspect);
    const k = Math.min(longest, renderer.capabilities.maxTextureSize) / Math.max(f.w, f.h);
    const [ow, oh] = [Math.round(f.w * k), Math.round(f.h * k)];
    const backdrop = scene.background;
    hide = hide.filter((o) => o.visible);
    shooting = true;
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(ow, oh, false);
      [shot, sumA, sumB].forEach((t) => t.setSize(ow, oh));
      if (cutout) {
        scene.background = null;
        floor.visible = false;
      }
      hide.forEach((o) => { o.visible = false; });
      outMat.uniforms.cut.value = cutout ? 1 : 0;
      n = 1;
      let breath = performance.now();
      while (n < samples) {
        expose(canvas.parentElement.clientWidth * k, canvas.parentElement.clientHeight * k, f.x * k, f.y * k, ow, oh);
        if (performance.now() - breath > 60) {
          progress?.(n / samples);
          await new Promise(requestAnimationFrame);
          breath = performance.now();
        }
      }
      present(1);
      return await new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be made.'))), 'image/png'));
    } finally {
      scene.background = backdrop;
      floor.visible = true;
      hide.forEach((o) => { o.visible = true; });
      outMat.uniforms.cut.value = 0;
      shooting = false;
      resize();
    }
  };

  // A small picture of chosen parts, cut out or with the studio behind them, made between live frames without
  // disturbing them. `box` is { min, max } in centimetres.
  let snapping = Promise.resolve();
  const snapNow = async (parts, { width, height, box, azimuth = 0.32, samples = 48, backdrop: behind = false }) => {
    while (shooting) await new Promise((done) => setTimeout(done, 200));
    const cam = new THREE.PerspectiveCamera(16, width / height, 6, 4000);
    const [hx, hy, hz] = [0, 1, 2].map((i) => (box.max[i] - box.min[i]) / 2);
    const mid = new THREE.Vector3(...[0, 1, 2].map((i) => (box.max[i] + box.min[i]) / 2));
    const half = Math.tan(THREE.MathUtils.degToRad(8));
    const across2 = hx * Math.cos(azimuth) + hz * Math.sin(azimuth);
    const d = Math.max(hy / half, across2 / (half * cam.aspect)) * 1.06 + hz;
    cam.position.setFromSphericalCoords(d, Math.PI * 0.485, azimuth).add(mid);
    cam.lookAt(mid);
    const own = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    let [a, b] = [new THREE.WebGLRenderTarget(width, height, opts), new THREE.WebGLRenderTarget(width, height, opts)];
    const wanted = new Set(parts);
    for (let k = 1; k <= samples; ) {
      // Show only these parts, for a few samples, then put everything back.
      const others = scene.children.filter((o) => (o.isMesh || o.isGroup) && !wanted.has(o) && !(behind && o === floor)).map((o) => [o, o.visible]);
      const mine = parts.map((o) => [o, o.visible]);
      const backdrop = scene.background;
      others.forEach(([o]) => { o.visible = false; });
      mine.forEach(([o]) => { o.visible = true; });
      if (!behind) scene.background = null;
      const stop = performance.now() + 14;
      do {
        fineLight(k);
        cam.setViewOffset(width, height, halton(k, 2) - 0.5, halton(k, 3) - 0.5, width, height);
        renderer.setRenderTarget(own);
        renderer.render(scene, cam);
        mixMat.uniforms.a.value = a.texture;
        mixMat.uniforms.b.value = own.texture;
        mixMat.uniforms.w.value = 1 / k;
        pass(mixMat, b);
        [a, b] = [b, a];
        k++;
      } while (k <= samples && performance.now() < stop);
      scene.background = backdrop;
      [...others, ...mine].forEach(([o, v]) => { o.visible = v; });
      renderer.setRenderTarget(null);
      if (k <= samples) await new Promise((done) => setTimeout(done, 0));
    }
    const px = new Float32Array(width * height * 4);
    renderer.readRenderTargetPixels(a, 0, 0, width, height, px);
    [own, a, b].forEach((t) => t.dispose());
    const c = Object.assign(document.createElement('canvas'), { width, height });
    const image = c.getContext('2d').createImageData(width, height);
    const toScreen = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = ((height - 1 - y) * width + x) * 4;
        const o = (y * width + x) * 4;
        const cover = Math.min(1, px[i + 3]);
        if (cover < 0.004) continue;
        const v = [0, 1, 2].map((q) => (px[i + q] / cover) * 1.1);
        const peak = Math.max(...v);
        const soft = peak > 0.72 ? (1 - 0.0784 / (peak - 0.44)) / peak : 1;
        for (let q = 0; q < 3; q++) image.data[o + q] = toScreen(Math.max(0, v[q] * soft)) * 255;
        image.data[o + 3] = cover * 255;
      }
    c.getContext('2d').putImageData(image, 0, 0);
    return c;
  };
  const snap = (parts, options) => (snapping = snapping.catch(() => {}).then(() => snapNow(parts, options)));

  // A ray through a point of the view (0..1 across and down).
  const caster = new THREE.Raycaster();
  const rayAt = (fx, fy) => {
    camera.updateMatrixWorld();
    view();
    caster.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), camera);
    return caster;
  };
  const shownAll = (o) => !o || (o.visible && shownAll(o.parent));
  const pick = (fx, fy) => rayAt(fx, fy).intersectObjects(scene.children, true).find((q) => q.object !== floor && shownAll(q.object)) ?? null;

  let last = performance.now();
  let flowing = false;
  const frame = (now = performance.now()) => {
    const gap = now - last;
    const dt = Math.min(0.05, gap / 1000);
    last = now;
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / 0.75);
      const e = glide.t < 0.5 ? 4 * glide.t ** 3 : 1 - (2 - 2 * glide.t) ** 3 / 2;
      const { from: a, to: b } = glide;
      const mix = (p, q) => p + (q - p) * e;
      controls.target.lerpVectors(a.target, b.target, e);
      shift.x = mix(a.x, b.x);
      shift.y = mix(a.y, b.y);
      camera.position.setFromSphericalCoords(mix(a.r, b.r), mix(a.phi, b.phi), mix(a.theta, b.theta)).add(controls.target);
      moved();
      if (glide.t === 1) glide = null;
    }
    controls.update();
    frames.forEach((f) => f(camera, dt));
    if (!w || shooting) return;
    if (!n) {
      if (flowing) keepUp(gap);
      flowing = true;
      quick();
      return present(0);
    }
    flowing = false;
    const all = lens.blur ? SAMPLES * 2 : SAMPLES;
    // A short wait, so a pause in a drag doesn't set off the slow frames.
    if (n > all || now - movedAt < PAUSE) return;
    expose(w, h, 0, 0, w, h);
    const t = Math.min(1, (n - 1) / FADE);
    present(t * t * (3 - 2 * t));
  };
  renderer.setAnimationLoop(frame);

  return {
    scene,
    camera,
    controls,
    invalidate,
    aim,
    rayAt,
    step: frame,
    shoot,
    snap,
    pick,
    frameFor,
    set footer(px) { footer = px; },
    setLens(next) {
      Object.assign(lens, next);
      moved();
    },
    get samples() { return n; },
    onFrame(f) { frames.add(f); },
    setBackdrop(c) {
      scene.background.set(c);
      floorMat.color.set(c);
      moved();
    },
  };
}
