// The photo studio: camera, lights, floor and progressive rendering.
// While anything moves you see a quick frame. Once still, dozens of frames with
// slightly different light and camera positions are averaged, which gives true
// soft shadows, contact shading and clean edges.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const SAMPLES = 72;
const DOME = 5;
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping; // the output pass below rolls off highlights only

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

  const makeLight = (intensity, color, size) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.castShadow = true;
    l.shadow.mapSize.set(size, size);
    Object.assign(l.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 900 });
    l.shadow.normalBias = 0.25;
    l.shadow.bias = -0.0002;
    l.shadow.radius = 5;
    l.target.position.set(0, 90, 0);
    scene.add(l, l.target);
    return l;
  };
  const key = makeLight(2.5, '#fff4e6', 2048);
  const dome = Array.from({ length: DOME }, () => makeLight(1.35 / DOME, '#eaf1ff', 1024));

  const placeLights = (n) => {
    // Key: a large softbox, front left and above.
    const r = n === 0 ? 0 : Math.sqrt(halton(n, 2)) * 95;
    const a = n * GOLDEN;
    key.position.set(-230 + r * Math.cos(a), 330 + r * Math.sin(a) * 0.8, 290 + r * Math.cos(a) * 0.8);
    dome.forEach((l, i) => {
      const j = n * DOME + i;
      const up = n === 0 ? 0.35 + 0.13 * i : Math.sqrt(1 - halton(j + 1, 3) * 0.94);
      const t = n === 0 ? i * 2.4 : j * GOLDEN;
      const s = Math.sqrt(1 - up * up);
      l.position.set(Math.cos(t) * s * 400, 90 + up * 400, Math.sin(t) * s * 400);
    });
    renderer.shadowMap.needsUpdate = true;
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
  const shot = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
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
    uniforms: { a: { value: null } },
    vertexShader,
    fragmentShader: `varying vec2 vUv; uniform sampler2D a;
      float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 c = vUv - .5;
        // Colours pass through unchanged so clothes match what was picked;
        // only bright highlights are compressed.
        vec3 v = texture2D(a, vUv).rgb * (1.12 - dot(c, c) * .34);
        float peak = max(v.r, max(v.g, v.b));
        if (peak > .72) { float soft = 1. - .28 * .28 / (peak - .44); v *= soft / peak; }
        gl_FragColor = vec4(v, 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (n(gl_FragCoord.xy) - .5) / 255.;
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

  let n = 0;
  let w = 0;
  let h = 0;
  let glide = null;
  let onFrame = null;
  const invalidate = () => { n = 0; };
  controls.addEventListener('change', invalidate);

  const resize = () => {
    const box = canvas.parentElement.getBoundingClientRect();
    if (!box.width || !box.height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(box.width, box.height, false);
    [w, h] = [canvas.width, canvas.height];
    [shot, sumA, sumB].forEach((t) => t.setSize(w, h));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  };
  const watch = new ResizeObserver(resize);
  watch.observe(canvas.parentElement);
  resize();

  // Distance at which the whole figure fits, whatever the window shape.
  const fit = (height) => {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max((height * 0.585) / half, (height * 0.3) / (half * camera.aspect));
  };
  const look = (azimuth, height, instant) => {
    const target = new THREE.Vector3(0, height * 0.5, 0);
    const d = fit(height);
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (instant) {
      controls.target.copy(target);
      camera.position.setFromSphericalCoords(d, Math.PI * 0.485, azimuth).add(target);
      controls.update();
      return;
    }
    const turn = Math.atan2(Math.sin(azimuth - s.theta), Math.cos(azimuth - s.theta));
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    glide = { t: quick ? 1 : 0, from: { r: s.radius, phi: s.phi, theta: s.theta, target: controls.target.clone() }, to: { r: d, phi: Math.PI * 0.485, theta: s.theta + turn, target } };
  };
  controls.addEventListener('start', () => { glide = null; });

  let last = performance.now();
  const frame = (now = performance.now()) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / 0.7);
      const e = 1 - Math.pow(1 - glide.t, 3);
      const { from: a, to: b } = glide;
      const mix = (p, q) => p + (q - p) * e;
      controls.target.lerpVectors(a.target, b.target, e);
      camera.position.setFromSphericalCoords(mix(a.r, b.r), mix(a.phi, b.phi), mix(a.theta, b.theta)).add(controls.target);
      invalidate();
      if (glide.t === 1) glide = null;
    }
    controls.update();
    onFrame?.(camera);
    if (n >= SAMPLES || !w) return;
    placeLights(n);
    if (n > 0) camera.setViewOffset(w, h, halton(n, 2) - 0.5, halton(n, 3) - 0.5, w, h);
    else camera.clearViewOffset();
    renderer.setRenderTarget(shot);
    renderer.render(scene, camera);
    mixMat.uniforms.a.value = sumA.texture;
    mixMat.uniforms.b.value = shot.texture;
    // The first, harsher frame is dropped from the average.
    mixMat.uniforms.w.value = n < 2 ? 1 : 1 / n;
    pass(mixMat, sumB);
    [sumA, sumB] = [sumB, sumA];
    n++;
    outMat.uniforms.a.value = sumA.texture;
    pass(outMat, null);
  };
  renderer.setAnimationLoop(frame);

  return {
    scene,
    camera,
    controls,
    invalidate,
    look,
    step: frame,
    get samples() { return n; },
    set onFrame(f) { onFrame = f; },
    setBackdrop(c) {
      scene.background.set(c);
      floorMat.color.set(c);
      invalidate();
    },
  };
}
