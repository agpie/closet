// A real clothes rail standing in the studio, with the closet hanging on it.
// Local frame: the bar runs along x, centred on x = 0, and the feet stand at
// y = 0. The clothes show their faces along x; you walk up to it from -z, the
// side the hooks come off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FABRICS, REPEAT, tilePixels } from './garment/fabrics.js';
import { hang, HANGER, seeded } from './garment/hang.js';
import { GARMENTS } from './garment/specs.js';

const MOST = 30;
const END = 72; // where the uprights stand
const HIGH = 165; // top of the bar
const BAR = HIGH - HANGER.barRadius;
const USABLE = 127; // length of bar the hangers may use
const DEEP = 27; // half the depth of the base
const AWAY = 620; // how far it rolls to leave the picture
const ROLL = 1.3; // seconds to get there

const ease = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---- Cloth surface: two small textures per weave, shared by everything ----
const tiles = {};
function tile(kind) {
  if (tiles[kind]) return tiles[kind];
  const size = 256;
  const px = tilePixels(kind, size);
  const deep = kind === 'waffle' ? 0.4 : kind === 'cord' ? 0.5 : 0.3;
  const colour = new Uint8Array(px.length);
  const bumps = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i += 4) {
    // Shade from depth in red to blue, thread tone in alpha.
    const v = Math.min(255, (1 - deep + (deep + 0.04) * (px[i + 2] / 255)) * 245);
    colour.set([v, v, v, px[i + 3]], i);
    const x = px[i] / 127 - 1.004;
    const y = px[i + 1] / 127 - 1.004;
    bumps.set([px[i], px[i + 1], Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 127 + 128, 255], i);
  }
  const make = (data) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return (tiles[kind] = { map: make(colour), normalMap: make(bumps) });
}

// One program for every garment; only values differ.
function clothMaterial(spec) {
  const f = FABRICS[spec.fabric];
  const t = tile(f.tile);
  const m = new THREE.MeshPhysicalMaterial({
    color: spec.colour,
    map: t.map,
    normalMap: t.normalMap,
    vertexColors: true,
    roughness: f.roughness ?? 0.88,
    specularIntensity: f.shine ?? 0.35,
    sheen: Math.max(0.01, spec.fuzz),
    sheenRoughness: 0.65 - spec.fuzz * 0.25,
    shadowSide: THREE.DoubleSide,
  });
  m.sheenColor.set(spec.colour).lerp(new THREE.Color('#ffffff'), 0.3).multiplyScalar(0.75);
  m.normalScale.setScalar(f.relief * 0.75);
  const pale = f.denim ? new THREE.Color(0.66, 0.74, 0.8).lerp(m.color, 0.25) : m.color.clone().lerp(new THREE.Color(0.86, 0.86, 0.86), 0.42);
  const dark = f.denim ? m.color.clone() : m.color.clone().multiplyScalar(0.62);
  const marl = { marl: { value: spec.heather * (f.denim ? 0.5 : 1) }, pale: { value: pale }, dark: { value: dark } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, marl);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float marl; uniform vec3 pale, dark;')
      .replace(
        '#include <map_fragment>',
        `vec4 cloth = texture2D(map, vMapUv);
        vec2 fleck = vMapUv * vec2(3.1, 1.3);
        float speck = fract(sin(dot(floor(fleck * 8.), vec2(12.99, 78.23))) * 43758.55);
        float fine = clamp(1. - length(fwidth(fleck)) * 5., 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(dark, pale, mix(.5, smoothstep(.2, .8, mix(cloth.a, speck, .5)), .3 + .7 * fine)), marl);
        diffuseColor.rgb *= cloth.r * 1.13;`
      );
  };
  m.customProgramCacheKey = () => 'rail-cloth';
  return m;
}

// ---- Fixed parts ----
const tube = (points, radius, segments = 16, sides = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25), segments, radius, sides);
const rod = (from, to, radius, sides = 16) => {
  const a = new THREE.Vector3(...from);
  const d = new THREE.Vector3(...to).sub(a);
  const g = new THREE.CylinderGeometry(radius, radius, d.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate(...a.addScaledVector(d, 0.5).toArray());
};
const ball = (at, r) => new THREE.SphereGeometry(r, 16, 12).translate(...at);

function frame(metal, wood, rubber) {
  const group = new THREE.Group();
  const add = (geometries, material) => {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    geometries.forEach((g) => g.dispose());
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  // Uprights and bar in one bent tube.
  const bend = 6;
  const path = new THREE.CurvePath();
  const v = (x, y) => new THREE.Vector3(x, y, 0);
  path.add(new THREE.LineCurve3(v(-END, 5.6), v(-END, BAR - bend)));
  path.add(new THREE.QuadraticBezierCurve3(v(-END, BAR - bend), v(-END, BAR), v(-END + bend, BAR)));
  path.add(new THREE.LineCurve3(v(-END + bend, BAR), v(END - bend, BAR)));
  path.add(new THREE.QuadraticBezierCurve3(v(END - bend, BAR), v(END, BAR), v(END, BAR - bend)));
  path.add(new THREE.LineCurve3(v(END, BAR - bend), v(END, 5.6)));
  const main = new THREE.TubeGeometry(path, 320, HANGER.barRadius, 16);
  const metals = [main];
  const feet = [];
  for (const x of [-END, END]) {
    metals.push(rod([x, 5.6, -DEEP], [x, 5.6, DEEP], 1.35), rod([x, 18, -15], [x, 18, 15], 0.8, 12));
    for (const z of [-DEEP, DEEP]) {
      metals.push(ball([x, 5.6, z], 1.35));
      // Castors, trailing a little, as if it has just been wheeled in.
      const at = z * 0.9;
      metals.push(rod([x, 3, at], [x, 5.2, at], 0.55, 10), rod([x, 2.7, at - 1.15], [x + 1.1, 1.9, at - 1.15], 0.3, 8), rod([x, 2.7, at + 1.15], [x + 1.1, 1.9, at + 1.15], 0.3, 8), rod([x, 2.9, at - 1.3], [x, 2.9, at + 1.3], 0.45, 8));
      feet.push(new THREE.CylinderGeometry(1.9, 1.9, 1.5, 24).rotateX(Math.PI / 2).translate(x + 1.1, 1.9, at));
    }
    // A collar where each upright meets its foot.
    metals.push(new THREE.CylinderGeometry(1.9, 2.1, 3, 20).translate(x, 7.2, 0));
  }
  for (const z of [-15, 15]) {
    metals.push(rod([-END, 18, z], [END, 18, z], 0.8, 12), ball([-END, 18, z], 0.8), ball([END, 18, z], 0.8));
  }
  add(metals, metal);
  add(feet, rubber);
  // A low slatted shelf.
  add(
    [-10.5, -3.5, 3.5, 10.5].map((z) => {
      const s = new THREE.Shape();
      s.moveTo(-2.6, 0).lineTo(2.6, 0).lineTo(2.6, 1).quadraticCurveTo(2.6, 1.5, 2.1, 1.5).lineTo(-2.1, 1.5).quadraticCurveTo(-2.6, 1.5, -2.6, 1);
      return new THREE.ExtrudeGeometry(s, { depth: END * 2 - 3, bevelEnabled: false, curveSegments: 4 }).rotateY(Math.PI / 2).translate(-END + 1.5, 18.8, z);
    }),
    wood
  );
  return group;
}

// Wooden shoulders, drawn full size; narrower ones are squeezed along z.
function shoulders() {
  const h = HANGER.half;
  const y = (z) => HANGER.wood - HANGER.slope * Math.abs(z);
  const s = new THREE.Shape();
  s.moveTo(-h, y(h));
  s.quadraticCurveTo(-h * 0.5, y(h * 0.5) + 0.5, -1.4, y(0));
  s.lineTo(1.4, y(0));
  s.quadraticCurveTo(h * 0.5, y(h * 0.5) + 0.5, h, y(h));
  s.quadraticCurveTo(h + 0.9, y(h) - 1.6, h - 0.5, y(h) - 2.1);
  s.quadraticCurveTo(h * 0.5, y(h * 0.5) - 2.1, 0, y(0) - 3.2);
  s.quadraticCurveTo(-h * 0.5, y(h * 0.5) - 2.1, -h + 0.5, y(h) - 2.1);
  s.quadraticCurveTo(-h - 0.9, y(h) - 1.6, -h, y(h));
  return new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: true, bevelSize: 0.28, bevelThickness: 0.28, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.45).rotateY(-Math.PI / 2);
}
function hook() {
  const wire = 0.24;
  const r = HANGER.barRadius + wire;
  const points = [];
  for (let i = 0; i <= 12; i++) {
    const a = -0.5 + (i / 12) * (Math.PI + 0.65); // from the tip, over the bar
    points.push([0, -HANGER.barRadius + Math.sin(a) * r, Math.cos(a) * r]);
  }
  points.push([0, -3.4, -1.1], [0, -4.6, -0.15], [0, -5.8, 0], [0, HANGER.wood - 0.4, 0]);
  const g = [tube(points, wire, 36, 6), new THREE.SphereGeometry(wire * 1.25, 8, 6).translate(...points[0]), new THREE.CylinderGeometry(0.55, 0.7, 0.7, 12).translate(0, HANGER.wood + 0.15, 0)];
  const all = mergeGeometries(g);
  g.forEach((q) => q.dispose());
  return all;
}
function lowerBar() {
  const h = HANGER.half - 1;
  const end = HANGER.wood - HANGER.slope * h - 1.4;
  const y = HANGER.trouserBar;
  const parts = [rod([0, y, -h], [0, y, h], HANGER.trouserRadius, 14), rod([0, end, -h], [0, y, -h], 0.22, 8), rod([0, end, h], [0, y, h], 0.22, 8), ball([0, y, -h], HANGER.trouserRadius), ball([0, y, h], HANGER.trouserRadius)];
  const all = mergeGeometries(parts);
  parts.forEach((q) => q.dispose());
  return all;
}

export function createRail(studio) {
  const group = new THREE.Group();
  group.name = 'rail';
  studio.scene.add(group);

  const env = studio.scene.environment;
  const shiny = (o, k) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: k, ...o });
  const brass = shiny({ color: '#a58d69', metalness: 0.95, roughness: 0.36 }, 1.7);
  const steel = shiny({ color: '#aeb0b3', metalness: 1, roughness: 0.28 }, 1.6);
  const beech = new THREE.MeshStandardMaterial({ color: '#b07d4f', roughness: 0.45 });
  const oak = new THREE.MeshStandardMaterial({ color: '#8f6a45', roughness: 0.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1d1c1b', roughness: 0.7 });
  const horn = new THREE.MeshStandardMaterial({ color: '#2f2620', roughness: 0.35 });
  const pearl = new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.25 });
  const antique = shiny({ color: '#8d7a5c', metalness: 0.85, roughness: 0.42 }, 1.5);
  group.add(frame(brass, oak, rubber));

  const instanced = (geometry, material) => {
    const mesh = new THREE.InstancedMesh(geometry, material, MOST + 8);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // instances move about
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  };
  const woods = instanced(shoulders(), beech);
  const hooks = instanced(hook(), steel);
  const bars = instanced(lowerBar(), beech);

  const buttonShape = new THREE.LatheGeometry([[0.84, 0], [0.86, 0.1], [0.78, 0.2], [0.62, 0.2], [0.5, 0.15], [0.001, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 16).rotateX(Math.PI / 2);

  let items = []; // what hangs, in order from -x
  let slots = []; // items and empty hangers, in order
  const made = new Map(); // id -> holder
  let empties = [];
  let worn = new Set();
  let lifted = null;
  let moving = false;

  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const keyOf = (item) => JSON.stringify([item.kind, item.spec]);

  const holder = (id, node = new THREE.Group()) => ({ id, node, at: null, to: { x: 0, yaw: 0, sx: 1, lift: 0, enter: 0 }, half: HANGER.half, trouser: false, box: new THREE.Box3() });

  function make(item) {
    const spec = { ...GARMENTS[item.kind].start, ...item.spec };
    const shape = hang(item.kind, spec, item.id);
    const h = holder(item.id);
    h.key = keyOf(item);
    h.half = shape.hanger.half;
    h.trouser = shape.hanger.trouser;
    h.shape = { min: shape.min, max: shape.max };

    const g = new THREE.BufferGeometry();
    const scale = spec.density / REPEAT; // cloth centimetres to tile repeats
    g.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(shape.normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(shape.uvs.map((v) => v * scale), 2));
    const shade = new Float32Array(shape.shade.length * 3);
    shape.shade.forEach((s, i) => shade.fill(s, i * 3, i * 3 + 3));
    g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    g.setIndex(new THREE.BufferAttribute(shape.index, 1));
    h.material = clothMaterial(spec);
    const cloth = new THREE.Mesh(g, h.material);
    cloth.name = 'cloth';

    h.clothes = new THREE.Group();
    h.clothes.add(cloth);
    // Buttons and zips, merged by what they are made of.
    const trims = new Map();
    const trim = (material, geometry) => trims.set(material, [...(trims.get(material) ?? []), geometry]);
    for (const { at, facing, size, metal, pearl: shell } of shape.buttons) {
      const b = buttonShape.clone().scale(size / 1.72, size / 1.72, size / 1.72);
      b.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...facing).normalize()));
      trim(shell ? pearl : metal ? antique : horn, b.translate(...at));
    }
    for (const line of shape.zip) trim(steel, tube(line, 0.2, 40, 6));
    for (const [material, list] of trims) {
      h.clothes.add(new THREE.Mesh(mergeGeometries(list), material));
      list.forEach((q) => q.dispose());
    }
    h.clothes.children.forEach((m) => { m.castShadow = m.receiveShadow = true; });
    h.node.add(h.clothes);
    group.add(h.node);
    return h;
  }
  function drop(h) {
    group.remove(h.node);
    h.clothes?.children.forEach((m) => m.geometry.dispose());
    h.material?.dispose();
    made.delete(h.id);
  }

  // Where everything goes. The same list always lays out the same way.
  function arrange() {
    const n = items.length;
    const spare = n >= MOST ? 0 : clamp(Math.round((MOST - n) / 5), 1, 5);
    while (empties.length < spare) empties.push(holder(`empty ${empties.length}`));
    slots = items.map((q) => made.get(q.id));
    for (let i = 0; i < spare; i++) slots.splice(Math.floor(seeded(`gap ${i}`)() * (slots.length + 1)), 0, empties[i]);

    const total = slots.length;
    const gaps = slots.slice(1).map((h) => {
      const r = seeded(`space ${h.id}`);
      return (0.85 + 0.3 * r()) * (total < 16 && r() < 0.3 ? 2.1 : 1);
    });
    const sum = gaps.reduce((a, b) => a + b, 0);
    const pitch = sum ? Math.min(USABLE / sum, 9.5) : 0;
    let x = (-sum * pitch) / 2;
    slots.forEach((h, i) => {
      if (i) x += gaps[i - 1] * pitch;
      const room = Math.min(i ? gaps[i - 1] * pitch : 12, i < total - 1 ? gaps[i] * pitch : 12);
      const r = seeded(`turn ${h.id}`);
      const thick = h.shape ? h.shape.max[0] - h.shape.min[0] : 1.5;
      Object.assign(h.to, {
        x: x + (r() - 0.5) * 0.5,
        // Squeezed when crowded, as real clothes are.
        sx: clamp((room * 1.2) / thick, 0.55, 1),
        yaw: (r() - 0.5) * (room > 6 ? 0.16 : 0.07),
      });
      h.room = room;
    });
    for (const h of slots) h.at ??= { ...h.to };
    measure();
    moving = true;
  }

  // Boxes for pointing at, each kept to its own share of the bar.
  function measure() {
    for (const h of slots) {
      if (!h.shape) continue;
      const bare = worn.has(h.id);
      const deep = Math.max(2, Math.min(h.room, (h.shape.max[0] - h.shape.min[0]) * h.to.sx)) / 2;
      const z0 = bare ? -h.half : h.shape.min[2];
      const z1 = bare ? h.half : h.shape.max[2];
      const low = bare ? (h.trouser ? HANGER.trouserBar - 1 : HANGER.wood - HANGER.slope * h.half - 2) : h.shape.min[1];
      h.box.min.set(h.to.x - deep, HIGH + low, z0);
      h.box.max.set(h.to.x + deep, HIGH + 1, z1);
    }
  }

  const matrix = new THREE.Matrix4();
  const squeeze = new THREE.Vector3();
  // Put every holder and hanger where its current values say.
  function place() {
    let w = 0;
    let t = 0;
    for (const h of slots) {
      const a = h.at;
      // Up first, so the tip of the hook clears the bar, then off toward you.
      const up = Math.max(2.8 * Math.min(1, a.lift * 2.2), 7 * Math.min(1, a.enter * 4));
      h.node.position.set(a.x, HIGH + up, -5.5 * ease(0.4, 1, a.lift) - 22 * ease(0.25, 1, a.enter));
      h.node.rotation.set(0, a.yaw, swing);
      h.node.updateMatrix();
      if (h.clothes) {
        h.clothes.scale.x = a.sx;
        h.clothes.visible = !worn.has(h.id);
      }
      matrix.copy(h.node.matrix).scale(squeeze.set(a.sx, 1, h.half / HANGER.half));
      woods.setMatrixAt(w, matrix);
      hooks.setMatrixAt(w++, h.node.matrix);
      if (h.trouser) bars.setMatrixAt(t++, matrix);
    }
    woods.count = hooks.count = w;
    bars.count = t;
    for (const m of [woods, hooks, bars]) m.instanceMatrix.needsUpdate = true;
    studio.invalidate();
  }

  function show(list) {
    items = list.slice(0, MOST);
    const keep = new Set(items.map((q) => q.id));
    for (const h of [...made.values()]) if (!keep.has(h.id)) drop(h);
    for (const item of items) {
      const old = made.get(item.id);
      if (old?.key === keyOf(item)) continue;
      if (old) drop(old);
      made.set(item.id, make(item));
    }
    for (const h of made.values()) h.at = null;
    for (const h of empties) h.at = null;
    arrange();
    for (const h of slots) {
      h.to.lift = h.id === lifted ? 1 : 0;
      h.to.enter = 0;
      h.at = { ...h.to };
    }
    moving = false;
    place();
  }

  function put(item) {
    const old = made.get(item.id);
    if (old?.key === keyOf(item)) return;
    const h = make(item);
    if (old) {
      const { at, to } = old;
      drop(old);
      Object.assign(h, { at, to });
      items = items.map((q) => (q.id === item.id ? item : q));
      made.set(item.id, h);
    } else {
      made.set(item.id, h);
      items = [item, ...items];
      for (const gone of items.splice(MOST)) drop(made.get(gone.id));
    }
    arrange();
    if (!old) h.at = { ...h.to, enter: calm() ? 0 : 1 };
    if (calm()) for (const s of slots) s.at = { ...s.to };
    place();
  }

  function remove(id) {
    const h = made.get(id);
    if (!h) return;
    drop(h);
    items = items.filter((q) => q.id !== id);
    if (lifted === id) lifted = null;
    arrange();
    if (calm()) for (const s of slots) s.at = { ...s.to };
    place();
  }

  function setWorn(ids) {
    worn = new Set(ids);
    measure();
    place();
  }

  function lift(id) {
    if (id === lifted) return;
    lifted = id;
    for (const h of made.values()) h.to.lift = h.id === id ? 1 : 0;
    moving = true;
  }

  // ---- Rolling out of the picture and back, along its own length ----
  const home = new THREE.Vector3();
  const aside = new THREE.Vector3();
  let away = false;
  let gone = 0; // 0 in place, 1 out of sight
  let speed = 0;
  let swing = 0; // how far the clothes lean, in radians
  let swinging = 0;
  function stand(position, turn) {
    home.copy(position);
    group.rotation.y = turn;
    aside.set(-AWAY, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    group.position.copy(home);
    group.updateMatrixWorld(true);
  }
  function roll(out) {
    away = out;
    if (!calm()) return;
    gone = out ? 1 : 0;
    group.visible = !out;
    group.position.copy(home).addScaledVector(aside, gone);
    studio.invalidate();
  }
  function travel(dt) {
    const to = away ? 1 : 0;
    if (gone === to && !swing && !swinging) return;
    const before = speed;
    if (gone !== to) {
      // Push off, then slow to a stop.
      const left = Math.abs(to - gone);
      const sign = Math.sign(to - gone);
      const fast = 2 / ROLL;
      const limit = Math.min(fast, Math.sqrt(2 * (fast / (ROLL / 2)) * left) + 0.02);
      speed = clamp(speed + sign * (fast / (ROLL / 2)) * dt, -limit, limit);
      gone = clamp(gone + speed * dt, 0, 1);
      if (Math.abs(to - gone) < 0.0015) [gone, speed] = [to, 0];
      group.visible = gone < 1;
      group.position.copy(home).addScaledVector(aside, ease(0, 1, gone) * 0.35 + gone * 0.65);
    }
    // The clothes lag behind and settle, like pendulums.
    if (dt > 0) swinging += ((speed - before) / dt) * -0.28 * dt - swing * 42 * dt - swinging * 5 * dt;
    swing = clamp(swing + swinging * dt, -0.16, 0.16);
    if (gone === to && Math.abs(swing) < 0.0015 && Math.abs(swinging) < 0.01) swing = swinging = 0;
    if (group.visible) place();
    else {
      swing = swinging = 0;
      studio.invalidate();
    }
  }

  function step(dt) {
    travel(dt);
    if (!moving) return false;
    const k = calm() ? 1 : 1 - Math.exp(-Math.max(0, dt) * 11);
    moving = false;
    let changed = false;
    for (const h of slots)
      for (const key in h.to) {
        const d = h.to[key] - h.at[key];
        if (!d) continue;
        changed = true;
        if (k === 1 || Math.abs(d) < 0.004) h.at[key] = h.to[key];
        else {
          h.at[key] += d * k;
          moving = true;
        }
      }
    if (changed) place();
    return changed;
  }

  const frameBox = new THREE.Box3(new THREE.Vector3(-END - 2.5, 0, -DEEP - 2), new THREE.Vector3(END + 2.5, HIGH + 1, DEEP + 2));
  const localBounds = () => {
    const box = frameBox.clone();
    for (const h of made.values()) box.union(h.box);
    return box;
  };
  const ray = new THREE.Ray();
  const inverse = new THREE.Matrix4();
  const point = new THREE.Vector3();
  function hit(raycaster) {
    if (away || gone) return null;
    group.updateWorldMatrix(true, false);
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(group.matrixWorld).invert());
    let best = null;
    let near = Infinity;
    const test = (box, id) => {
      if (!ray.intersectBox(box, point)) return;
      const d = point.distanceToSquared(ray.origin);
      if (d < near) [near, best] = [d, { id, point: point.clone() }];
    };
    for (const h of made.values()) test(h.box, h.id);
    if (!best) test(localBounds(), null);
    if (!best) return null;
    best.point.applyMatrix4(group.matrixWorld);
    best.distance = raycaster.ray.origin.distanceTo(best.point);
    return best;
  }
  function bounds() {
    group.updateWorldMatrix(true, false);
    return localBounds().applyMatrix4(group.matrixWorld);
  }

  arrange();
  moving = false;
  for (const h of slots) h.at = { ...h.to };
  place();

  return { group, show, put, remove, setWorn, lift, hit, bounds, stand, roll, step, size: { length: END * 2 + 3, height: HIGH } };
}
