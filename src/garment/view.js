// Draws a garment: fabric surface, seams, stitching and ribbed trims.
import * as THREE from 'three';
import { FABRICS, REPEAT, tilePixels } from './fabrics.js';
import { layout, MOST } from './graphics.js';

const tiles = {};
function tile(kind) {
  if (tiles[kind]) return tiles[kind];
  const t = new THREE.DataTexture(tilePixels(kind), 512, 512, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return (tiles[kind] = t);
}

const VERTEX = `
attribute vec2 flatUv; attribute vec2 tubeUv; attribute vec4 edges; attribute vec4 trims;
varying vec2 vFlat; varying vec2 vTube; varying vec4 vEdges; varying vec4 vTrims;
`;
const FRAGMENT = `
varying vec2 vFlat; varying vec2 vTube; varying vec4 vEdges; varying vec4 vTrims;
uniform sampler2D fabric; uniform sampler2D ribbing;
uniform sampler2D art; uniform int artCount; uniform vec4 artRect[4]; uniform vec2 artSpin[4]; uniform vec2 artHow[4]; uniform float girth;
vec4 ink = vec4(0.); float inkKind = 0.; float grip = 1.;
uniform float jacket, zip, pocket, tailored, trousers, ring, denim, turnup, ribCm, ribHem, ribCuff, tileCm, relief, slub, collar, heather, deep, plain, cargo, elastic, closed, polo, binding;
vec4 fab; float seam; float shade;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// A pressed line at distance d = 0, never thinner than a pixel.
float line(float d, float w){ float px = fwidth(d); if (px > 3.) return 0.; float s = max(w, px * .7); return exp(-d * d / (s * s)) * w / s; }
float dashes(float along){ float px = fwidth(along); return mix(smoothstep(.15, .3, abs(fract(along / .32) - .5) * 1.4), .55, clamp(px * 6., 0., 1.)); }
float segment(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
// Fly, front pockets and back pockets, in centimetres across and down from the
// waistband. Returns (cut edge, stitching).
vec2 tailoring(vec2 front, vec2 back, bool isBack, float down){
  float q = ring * 1.5708;
  if (down < collar) return vec2(0.);
  if (plain > 0.) return vec2(isBack ? 0. : line(segment(vec2(abs(front.x), down), vec2(q - .9, collar + 1.5), vec2(q - .7, collar + 17.)), .08), 0.);
  if (tailored > 0.) {
    // Slanted front pockets, one welt at the back, and nothing topstitched.
    if (!isBack) return vec2(line(segment(vec2(abs(front.x), down), vec2(q - 5., collar), vec2(q - .8, collar + 16.)), .08), 0.);
    vec2 w = vec2(abs(back.x) - q * .5, down - collar - 8.);
    return vec2(line(max(abs(w.x) - 6.5, abs(w.y) - .55), .06), 0.);
  }
  if (!isBack) {
    float fly = front.x > 0. ? (down < collar + 9. ? abs(front.x - 3.6) : abs(length(vec2(front.x, max(down - collar - 9., 0.) * .72)) - 3.6)) : 99.;
    vec2 p = vec2(abs(front.x), down);
    vec2 a = vec2(q - mix(8.5, 5., cargo), collar), b = vec2(q - .6, collar + 15.);
    float open = segment(p, a, b);
    float inner = segment(p, a - vec2(.65, 0.), b - vec2(.65, -.4));
    return vec2(line(open, .09), line(fly, .035) * dashes(down + front.x) + line(inner, .035) * dashes(down));
  }
  vec2 p = vec2(abs(back.x) - q * .5, down - collar - 6.5);
  // A patch pocket: straight sides, pointed foot.
  vec2 h = vec2(p.x, p.y - 7.5);
  float foot = h.y - 7.5 + abs(h.x) * .28 - 1.;
  float box = max(max(abs(h.x) - 7.2, -h.y - 7.5), foot);
  return vec2(line(box, .07), (line(box + .35, .03) + line(h.y + 6., .03) * step(box, -.3)) * dashes(p.x + p.y));
}
// A front that is done up: x runs across from the middle, gap from the
// edge where it is open at the neck.
vec2 shutFront(float x, float gap, float up){
  if (up < polo) return vec2(0.);
  vec2 r = vec2(0.);
  float w = polo > 0. ? 1.7 : 1.6;
  float split = step(.03, abs(x) - gap); // above where it parts
  if (zip > .5) r.y += line(gap - 1.5, .035) * dashes(up) + line(gap - .5, .03) * dashes(up);
  else {
    float over = mix(x + w, gap, split);
    r.x += line(over, .07) * (1. - split);
    r.y += line(mix(abs(x) - w + .35, gap - 2.9, split), .03) * dashes(up) + line(gap - .4, .03) * split * dashes(up);
  }
  if (polo > 0. && abs(x) < w) { r.x += line(up - polo, .06); r.y += line(up - polo - .5, .03) * dashes(x) + line(up - polo - 2.2, .03) * dashes(x); }
  return r;
}
// Jacket fronts: across from the middle, and up from the hem.
vec2 fronts(float across, float up, float edge){
  vec2 r = vec2(0.);
  if (closed > .5) r = shutFront(across, edge, up);
  else if (zip < .5) r.y += line(edge - 3.4, .035) * dashes(up);
  else r.y += line(edge - 1.5, .035) * dashes(up);
  if (closed < .5) r.y += line(edge - .5, .03) * dashes(up);
  vec2 p = vec2(abs(across) - 15.5, up - 15.);
  if (pocket > 1.5) {
    p = mat2(.978, .208, -.208, .978) * (p - vec2(0., 3.));
    float box = max(abs(p.x) - 7., abs(p.y) - .9);
    r.x += line(box, .07);
  } else if (pocket > .5) {
    float box = max(abs(p.x) - 7.5, abs(p.y) - 8.);
    if (p.y < 0.) box = max(box, (abs(p.x) - p.y - 14.2) * .707);
    r.x += line(box, .07);
    r.y += (line(box + .4, .03) + line(p.y - 5.6, .03) * step(box, -.3)) * dashes(p.x + p.y);
  }
  return r;
}
// Lay the graphics over the pattern pieces they belong to.
void graphics(vec2 flat2, vec2 tube2, vec2 fx, vec2 fy, vec2 sx, vec2 sy, bool tubeSide, float leftRight, float cell){
  for (int i = 0; i < 4; i++) {
    if (i >= artCount) break;
    float side = artHow[i].x;
    vec2 p, dx, dy;
    if (side < .5) { if (tubeSide) continue; p = flat2; dx = fx; dy = fy; }
    else if (side < 1.5) { if (tubeSide) continue; p = vec2(flat2.x - sign(flat2.x) * girth * .5, flat2.y); dx = fx; dy = fy; }
    else if (side < 3.5) { if (!tubeSide || (side < 2.5) != (leftRight > 0.)) continue; p = vec2(-tube2.x, tube2.y); dx = sx * vec2(-1., 1.); dy = sy * vec2(-1., 1.); }
    else if (side < 4.5) { if (tubeSide) continue; p = flat2; dx = fx; dy = fy; }
    else { if (!tubeSide) continue; p = vec2(-tube2.x, tube2.y); dx = sx * vec2(-1., 1.); dy = sy * vec2(-1., 1.); }
    // Knitted-in designs change colour only from one stitch to the next.
    if (artHow[i].y > 1.5) p = (floor(p / cell) + .5) * cell;
    mat2 spin = mat2(artSpin[i].x, -artSpin[i].y, artSpin[i].y, artSpin[i].x);
    vec2 size = artRect[i].zw * 2.;
    vec2 q = spin * (p - artRect[i].xy) / size + .5;
    if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) continue;
    vec2 slot = vec2(mod(float(i), 2.), floor(float(i) / 2.));
    vec2 at = (slot + .02 + q * .96) * .5;
    vec4 c = textureGrad(art, at, spin * dx / size * .48, spin * dy / size * .48);
    ink = c + ink * (1. - c.a);
    if (c.a > .02) inkKind = artHow[i].y;
  }
}
vec3 bend(vec3 n, vec2 uv, vec2 dx, vec2 dy, vec2 slope){
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 a = cross(py, n), b = cross(n, px);
  vec3 T = a * dx.x + b * dy.x, B = a * dx.y + b * dy.y;
  float m = max(dot(T, T), dot(B, B));
  if (m <= 0.) return n;
  return normalize(n * sqrt(max(1. - dot(slope, slope), .05)) + (T * slope.x + B * slope.y) * inversesqrt(m));
}
`;

const SLOT = 1024;

// `pictureOf(id, cut)` fetches a prepared picture; without it graphics are skipped.
export function createGarment(studio, name, pictureOf) {
  const u = {
    fabric: { value: tile('jersey') },
    ribbing: { value: tile('rib') },
    tileCm: { value: 1 },
    relief: { value: 1 },
    collar: { value: 2 },
    art: { value: null },
    artCount: { value: 0 },
    artRect: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) },
    artSpin: { value: Array.from({ length: MOST }, () => new THREE.Vector2(1, 0)) },
    artHow: { value: Array.from({ length: MOST }, () => new THREE.Vector2()) },
    girth: { value: 100 },
    jacket: { value: 0 },
    zip: { value: 0 },
    ...Object.fromEntries(['plain', 'cargo', 'elastic', 'closed', 'polo', 'binding'].map((k) => [k, { value: 0 }])),
    pocket: { value: 0 },
    tailored: { value: 0 },
    trousers: { value: 0 },
    ring: { value: 15 },
    denim: { value: 0 },
    turnup: { value: 0 },
    ribCm: { value: 0.6 },
    ribHem: { value: 0 },
    ribCuff: { value: 0 },
    heather: { value: 0 },
    deep: { value: 0.3 },
    slub: { value: 0 },
  };
  const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.88, sheen: 0.4, sheenRoughness: 0.55, specularIntensity: 0.35, shadowSide: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERTEX + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = flatUv; vTube = tubeUv; vEdges = edges; vTrims = trims;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        bool onPatch = vEdges.y > 900.;
        bool onSleeve = vEdges.w > 0.;
        bool onNeck = vEdges.z < collar;
        bool onHem = !onNeck && !onSleeve && vEdges.x < ribHem;
        bool onCuff = !onNeck && onSleeve && vEdges.y < ribCuff;
        bool onCollar = onNeck || onHem || onCuff;
        vec2 fx = dFdx(vFlat), fy = dFdy(vFlat), sx = dFdx(vTube), sy = dFdy(vTube);
        fx *= 1.3; fy *= 1.3; sx *= 1.3; sy *= 1.3;
        vec2 cuv = vec2(vTrims.x, vEdges.z), cx = dFdx(cuv), cy = dFdy(cuv);
        bool onBand = onNeck && trousers > 0.;
        if (onBand) { cuv = cuv.yx; cx = cx.yx; cy = cy.yx; }
        if (onHem) { cuv = vFlat; cx = fx; cy = fy; }
        if (onCuff) { cuv = vTube; cx = sx; cy = sy; }
        vec2 uvC = onCollar ? cuv : onSleeve ? vTube : vFlat;
        vec2 ux = onCollar ? cx : onSleeve ? sx : fx, uy = onCollar ? cy : onSleeve ? sy : fy;
        bool ribbed = onCollar && !onBand;
        float ts = ribbed ? ribCm : tileCm;
        fab = ribbed ? textureGrad(ribbing, uvC / ts, ux / ts, uy / ts) : textureGrad(fabric, uvC / ts, ux / ts, uy / ts);
        float hemRows = line(vEdges.x - 2.1, .035) + line(vEdges.x - 2.6, .035);
        float cuffRows = line(vEdges.y - 2.1, .035) + line(vEdges.y - 2.6, .035);
        float stitched = (onSleeve || ribHem > 0. ? 0. : hemRows * dashes(vFlat.x)) + (onSleeve && ribCuff == 0. ? cuffRows * dashes(vTube.x) : 0.) + (ribHem > 0. ? 0. : line(vEdges.z - collar - .45, .03) * dashes(vTrims.x));
        float joins = line(vEdges.z - collar, .07) + line(vEdges.w, .07) + (ribHem > 0. && !onSleeve ? line(vEdges.x - ribHem, .07) : 0.) + (ribCuff > 0. && onSleeve ? line(vEdges.y - ribCuff, .07) : 0.) + (onCollar ? 0. : line(vTrims.y, .06)) + (onSleeve ? 0. : line(vTrims.z, .05));
        if (onPatch) { joins = 0.; stitched = (line(vEdges.z - collar - .35, .03) + line(vEdges.z - collar - 1., .03)) * dashes(vFlat.x + vFlat.y); }
        if (binding > 0. && !onSleeve) { joins += line(vTrims.w - 1.1, .06); }
        float seamExtra = 0.;
        if (trousers > 0. && !onPatch) {
          vec2 cut = tailoring(vFlat, vTube, onSleeve, vEdges.z);
          joins += cut.x;
          stitched += cut.y;
          if (elastic > 0.) {
            // Gathered onto elastic: soft upright puckers, and rows of stitching.
            float fade = smoothstep(collar + 9., collar - .5, vEdges.z);
            float g1 = noise(vec2(vTrims.x * 1.15, 3. + vEdges.z * .05)) + .6 * noise(vec2(vTrims.x * 2.3, 9. + vEdges.z * .1));
            seamExtra += (g1 - .8) * .22 * fade;
            stitched = cut.y + (line(vEdges.z - 1., .03) + line(vEdges.z - 2., .03) + line(vEdges.z - 3., .03)) * dashes(vTrims.x);
          } else stitched += line(vEdges.z - .3, .03) * dashes(vTrims.x) + line(vEdges.z - collar + .3, .03) * dashes(vTrims.x);
          if (tailored > 0.) {
            float mid = abs(abs(onSleeve ? vTube.x : vFlat.x) - ring * .72);
            seamExtra += .05 * exp(-mid * mid / .02) * smoothstep(14., 34., vEdges.z);
          }
          if (turnup > .4) { joins += line(vEdges.x - turnup, .1); stitched *= step(turnup, vEdges.x); }
        }
        float teeth = 0.;
        if (jacket > 0. && !onSleeve && !onPatch && vEdges.x < 800.) {
          vec2 cut = fronts(closed > .5 ? vFlat.x : abs(vFlat.x), vEdges.x, vTrims.w);
          bool isFront = abs(vFlat.x) < ring * 1.5;
          joins += isFront ? cut.x : 0.;
          stitched += isFront ? cut.y : 0.;
          teeth = zip * step(vTrims.w, .42) * step(3., vEdges.z);
        }
        // Heights in centimetres: turned hems and the collar stand slightly proud.
        seam = seamExtra - joins * .055 - stitched * .03
          + .035 * smoothstep(.06, -.06, vEdges.z - collar)
          + (onSleeve || ribHem > 0. ? 0. : .02 * smoothstep(2.75, 2.6, vEdges.x));
        shade = 1. - .42 * clamp(joins, 0., 1.) - .22 * clamp(stitched, 0., 1.);
        float far = clamp(length(ux) / ts * 3., 0., 1.);
        shade *= mix(mix(1. - deep, 1.04, fab.b), 1. - deep * .45, far);
        float mottled = noise(uvC * vec2(9., 2.2)) * .6 + noise(uvC * vec2(27., 7.)) * .4;
        float fibres = noise(uvC * vec2(34., 6.)) * .55 + noise(uvC * vec2(71., 15.) + 9.) * .45;
        float flecks = mix(fibres, fab.a, .2 * (1. - far));
        // Uneven threads running both ways, as in linen.
        float slubs = noise(uvC * vec2(16., .7)) + noise(uvC * vec2(.7, 16.) + 5.) - 1.;
        if (denim > 0.) {
          // Blue warp over a pale weft, worn away on the thighs, knees and seat.
          float q = ring * 1.5708;
          vec2 at = vec2(abs(onSleeve ? vTube.x : vFlat.x) - q * .46, vEdges.z);
          float wear = onSleeve ? exp(-dot(vec2(at.x / 8., (at.y - 21.) / 9.), vec2(at.x / 8., (at.y - 21.) / 9.))) * .7
            : exp(-pow(at.x / 6.5, 2.)) * smoothstep(14., 34., at.y) * smoothstep(82., 44., at.y);
          if (trousers < .5) wear = .12 + .35 * exp(-vEdges.x * vEdges.x / 6.) + .35 * exp(-vEdges.y * vEdges.y / 6.);
          wear = clamp(wear * (.75 + .5 * mottled) + (joins + stitched) * .25 * noise(uvC * 1.7), 0., 1.) * heather;
          float weft = mix(smoothstep(.62, .3, fab.b), .3, far) * .22 + wear * .8 + heather * .06;
          vec3 pale = mix(vec3(.66, .74, .8), diffuseColor.rgb, .12);
          diffuseColor.rgb = mix(diffuseColor.rgb, pale, weft * (.85 + .3 * fab.a));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .3, .1), clamp(stitched, 0., 1.) * .75 * (1. - tailored));
        } else
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * .62, mix(diffuseColor.rgb, vec3(.86), .42), smoothstep(.25, .75, flecks)), heather);
        if (teeth > 0.) diffuseColor.rgb = vec3(.42, .4, .36) * (.45 + .75 * smoothstep(.2, .4, abs(fract(vEdges.x / .3) - .5)));
        if (artCount > 0) {
          graphics(vFlat, vTube, fx, fy, sx, sy, onSleeve, vTrims.x, tileCm / 8.);
          vec3 tint = ink.rgb;
          if (inkKind < .5) grip = 1. - .6 * ink.a;
          else if (inkKind < 1.5) {
            // Satin stitch: slanting threads standing above the cloth.
            float th = dot(uvC, vec2(.82, .57)) / .055;
            float close = clamp(1.4 - fwidth(th) * 2., 0., 1.);
            tint *= 1. + .3 * close * (abs(fract(th) - .5) * 2. - .5);
            seam += ink.a * (.075 + .012 * close * sin(th * 6.2832));
            grip = 1. - ink.a;
          }
          diffuseColor.rgb = diffuseColor.rgb * (1. - ink.a) + tint;
          if (inkKind < 1.5) shade = mix(shade, max(shade, .88), ink.a);
        }
        diffuseColor.rgb *= shade * 1.13 * (.975 + .05 * mottled) * (1. + slub * slubs);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = bend(normal, uvC, ux, uy, (fab.rg * 255. / 127. - 1.004) * relief * grip * faceDirection);
        {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1) * faceDirection;
          vec2 dh = clamp(vec2(dFdx(seam), dFdy(seam)), -.2, .2);
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }`
      );
  };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  studio.scene.add(mesh);
  const buttons = new THREE.Group();
  const buttonShape = new THREE.LatheGeometry([[0.84, 0], [0.86, 0.1], [0.78, 0.2], [0.62, 0.2], [0.5, 0.15], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 40).rotateX(Math.PI / 2);
  const brass = new THREE.MeshStandardMaterial({ color: '#8d7a5c', metalness: 0.85, roughness: 0.42 });
  const horn = new THREE.MeshStandardMaterial({ color: '#2f2620', roughness: 0.35 });
  const pearl = new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.25 });
  studio.scene.add(buttons);

  // All of a garment's graphics share one sheet, so they cost one texture.
  let sheet = null;
  let anchor = null;
  let items = [];
  let drawn = [];
  let turn = 0;
  const place = () => {
    if (!anchor) return;
    u.artCount.value = drawn.length;
    u.girth.value = anchor.girth;
    drawn.forEach(({ item, aspect }, i) => {
      const l = layout(name, item, aspect, anchor);
      u.artRect.value[i].set(...l.rect);
      u.artSpin.value[i].set(...l.spin);
      u.artHow.value[i].set(l.side, l.kind);
    });
    studio.invalidate();
  };
  let sheetKey = '';
  const decorate = async (list = []) => {
    items = list.slice(0, MOST);
    const key = items.map((q) => `${q.img}:${q.cut}`).join();
    if (key === sheetKey) {
      drawn = drawn.map((d, i) => ({ ...d, item: items[i] }));
      return place();
    }
    const mine = ++turn;
    const pictures = await Promise.all(items.map((q) => pictureOf(q.img, q.cut)));
    if (mine !== turn) return;
    sheetKey = key;
    drawn = [];
    if (pictures.some(Boolean)) {
      if (!sheet) {
        const c = Object.assign(document.createElement('canvas'), { width: SLOT * 2, height: SLOT * 2 });
        sheet = new THREE.CanvasTexture(c);
        Object.assign(sheet, { colorSpace: THREE.SRGBColorSpace, premultiplyAlpha: true, anisotropy: 16 });
        u.art.value = sheet;
      }
      const g = sheet.image.getContext('2d');
      g.clearRect(0, 0, SLOT * 2, SLOT * 2);
      pictures.forEach((pic, k) => {
        if (!pic) return;
        const i = drawn.length;
        const pad = SLOT * 0.02;
        g.imageSmoothingQuality = 'high';
        g.drawImage(pic, (i % 2) * SLOT + pad, (1 - Math.floor(i / 2)) * SLOT + pad, SLOT - pad * 2, SLOT - pad * 2);
        drawn.push({ item: items[k], aspect: pic.width / pic.height });
      });
      sheet.needsUpdate = true;
    }
    place();
  };

  return {
    decorate,
    parts: [mesh, buttons],
    set(data) {
      mesh.visible = !!data;
      buttons.visible = !!data;
      if (data) {
        const g = new THREE.BufferGeometry();
        const add = (name, v, n) => g.setAttribute(name, new THREE.BufferAttribute(v, n));
        add('position', data.positions, 3);
        add('normal', data.normals, 3);
        add('flatUv', data.flat, 2);
        add('tubeUv', data.tube, 2);
        add('edges', data.edge, 4);
        add('trims', data.trim, 4);
        g.setIndex(new THREE.BufferAttribute(data.index, 1));
        mesh.geometry.dispose();
        mesh.geometry = g;
        anchor = data.anchor;
        place();
        u.collar.value = data.collar;
        u.trousers.value = data.kind === 'bottom' ? 1 : 0;
        u.ring.value = data.ring ?? 15;
        u.turnup.value = data.turnup ?? 0;
        u.ribHem.value = data.rib;
        u.jacket.value = data.jacket ? 1 : 0;
        u.zip.value = data.jacket?.closure === 'Zip' ? 1 : 0;
        u.pocket.value = { Patch: 1, Welt: 2 }[data.jacket?.pockets] ?? 0;
        u.tailored.value = data.style === 'Tailored' ? 1 : 0;
        u.plain.value = data.style === 'Plain' ? 1 : 0;
        u.cargo.value = data.style === 'Cargo' ? 1 : 0;
        u.elastic.value = data.kind === 'bottom' && data.band !== 'Loops' ? 1 : 0;
        u.closed.value = data.jacket?.closed ? 1 : 0;
        u.polo.value = data.jacket?.placketEnd ?? 0;
        u.binding.value = data.sleeveless ? 1 : 0;
        if (data.jacket) u.ring.value = 18;
        buttons.clear();
        for (const { at, facing, size, metal, pearl: shell } of data.buttons ?? []) {
          const b = new THREE.Mesh(buttonShape, shell ? pearl : metal ? brass : horn);
          b.castShadow = b.receiveShadow = true;
          b.position.set(...at).addScaledVector(new THREE.Vector3(...facing), 0.06);
          b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...facing).normalize());
          b.scale.setScalar(size / 0.86);
          buttons.add(b);
        }

        u.ribCuff.value = data.cuffRib;
      }
      studio.invalidate();
    },
    // Colour and surface changes need no new shape, so they show at once.
    dress(tee) {
      const f = FABRICS[tee.fabric];
      u.fabric.value = tile(f.tile);
      u.tileCm.value = REPEAT / tee.density;
      u.relief.value = f.relief;
      // Trims are knitted finer than the body, but never finer than a tee's.
      u.ribCm.value = Math.max(REPEAT * 0.075, tee.thickness * REPEAT * 0.55);
      u.deep.value = f.tile === 'waffle' ? 0.4 : f.tile === 'cord' ? 0.5 : 0.3;
      u.slub.value = f.slub ?? 0;
      u.denim.value = f.denim ? 1 : 0;
      u.heather.value = tee.heather;
      material.color.set(tee.colour);
      material.roughness = f.roughness ?? 0.88;
      material.specularIntensity = f.shine ?? 0.35;
      material.sheen = tee.fuzz;
      material.sheenRoughness = 0.65 - tee.fuzz * 0.25;
      material.sheenColor.set(tee.colour).lerp(new THREE.Color('#ffffff'), 0.35);
      studio.invalidate();
    },
  };
}
