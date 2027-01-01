// Draws the generated body, hands and the measuring tape.
import * as THREE from 'three';

const TAPE = '#f5c518';

function tapeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = TAPE;
  g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#16140c';
  for (let i = 0; i < 20; i++) g.fillRect(i * 25.6, 0, 3, i % 10 === 0 ? 64 : i % 2 ? 16 : 30);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createMannequin(studio) {
  const material = new THREE.MeshPhysicalMaterial({ color: '#d9d0c4', roughness: 0.58, sheen: 0.25, sheenRoughness: 0.6, sheenColor: '#fff6ea', specularIntensity: 0.7 });
  const group = new THREE.Group();
  const shell = () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const body = shell();
  const left = shell();
  const right = shell();
  studio.scene.add(group);

  const fill = (mesh, data) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    g.setIndex(new THREE.BufferAttribute(data.index, 1));
    mesh.geometry.dispose();
    mesh.geometry = g;
  };
  const flipX = (h) => {
    const p = h.positions.slice();
    const nn = h.normals.slice();
    const ix = h.index.slice();
    for (let i = 0; i < p.length; i += 3) {
      p[i] *= -1;
      nn[i] *= -1;
    }
    for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    return { positions: p, normals: nn, index: ix };
  };

  // Measuring tape: a ribbon that always shows its face to the camera on straight runs.
  const tapeMat = new THREE.MeshStandardMaterial({ map: tapeTexture(), roughness: 0.55, side: THREE.DoubleSide, emissive: TAPE, emissiveIntensity: 0.12 });
  // Sort the tape as if it were a little closer, so clothes don't cover it.
  tapeMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 nearer = projectionMatrix * (mvPosition + vec4(0., 0., 7., 0.));
      gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
  };
  const tape = new THREE.Mesh(new THREE.BufferGeometry(), tapeMat);
  tape.castShadow = true;
  tape.frustumCulled = false;
  tape.visible = false;
  studio.scene.add(tape);
  let guides = null;
  let current = null;
  let facing = 9;

  const ribbon = (points, closed, wide) => {
    const n = points.length;
    const pos = [];
    const uv = [];
    const idx = [];
    let run = 0;
    for (let i = 0; i < n + (closed ? 1 : 0); i++) {
      const p = points[i % n];
      if (i) run += p.distanceTo(points[(i - 1) % n]);
      const o = wide(i % n);
      pos.push(p.x + o.x, p.y + o.y, p.z + o.z, p.x - o.x, p.y - o.y, p.z - o.z);
      uv.push(run / 20, 1, run / 20, 0);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    tape.geometry.dispose();
    tape.geometry = g;
  };

  const drawTape = (camera) => {
    const g = current && guides?.[current];
    tape.visible = !!g;
    if (!g) return;
    if (g.loop) {
      const c = g.loop.reduce((s, p) => [s[0] + p[0] / g.loop.length, s[1] + p[2] / g.loop.length], [0, 0]);
      const pts = g.loop.map(([x, y, z]) => {
        const l = Math.hypot(x - c[0], z - c[1]);
        const k = (l + 0.45) / l;
        return new THREE.Vector3(c[0] + (x - c[0]) * k, y, c[1] + (z - c[1]) * k);
      });
      const smooth = new THREE.CatmullRomCurve3(pts, true, 'centripetal').getPoints(160).slice(0, -1);
      const up = new THREE.Vector3(0, 0.95, 0);
      ribbon(smooth, true, () => up);
    } else {
      const pts = g.line.map((p) => new THREE.Vector3(...p));
      const dir = pts[pts.length - 1].clone().sub(pts[0]).normalize();
      const side = dir.cross(camera.position.clone().sub(pts[0]).normalize()).normalize().multiplyScalar(0.95);
      ribbon(pts, false, () => side);
    }
  };
  studio.onFrame((camera) => {
    const a = Math.atan2(camera.position.x, camera.position.z);
    if (current && guides?.[current]?.line && Math.abs(a - facing) > 0.02) {
      facing = a;
      drawTape(camera);
      studio.invalidate();
    }
  });

  return {
    material,
    parts: [group],
    set(data) {
      fill(body, data.body);
      fill(left, data.hand);
      fill(right, flipX(data.hand));
      const { position: p, tilt, swing, scale } = data.hand;
      left.position.set(...p);
      left.rotation.set(-swing, 0, tilt);
      left.scale.setScalar(scale);
      right.position.set(-p[0], p[1], p[2]);
      right.rotation.set(-swing, 0, -tilt);
      right.scale.setScalar(scale);
      // In a pose the hands go where the forearms went.
      if (data.hands) [left, right].forEach((h, i) => {
        const [a, b, c, d, e, f, g, j, k, x, y, z] = data.hands[i];
        h.updateMatrix();
        h.applyMatrix4(new THREE.Matrix4().set(a, b, c, x, d, e, f, y, g, j, k, z, 0, 0, 0, 1));
      });
      guides = data.guides;
      drawTape(studio.camera);
      studio.invalidate();
    },
    measure(key) {
      if (key === current) return;
      current = key;
      drawTape(studio.camera);
      studio.invalidate();
    },
    setTone(c) {
      material.color.set(c);
      studio.invalidate();
    },
  };
}
