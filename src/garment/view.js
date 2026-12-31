// Draws a garment: fabric surface, seams, stitching and ribbed trims.
import * as THREE from 'three';
import { FABRICS, REPEAT, tilePixels } from './fabrics.js';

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
attribute vec2 flatUv; attribute vec2 tubeUv; attribute vec4 edges; attribute vec3 trims;
varying vec2 vFlat; varying vec2 vTube; varying vec4 vEdges; varying vec3 vTrims;
`;
const FRAGMENT = `
varying vec2 vFlat; varying vec2 vTube; varying vec4 vEdges; varying vec3 vTrims;
uniform sampler2D fabric; uniform sampler2D ribbing;
uniform float ribCm, ribHem, ribCuff, tileCm, relief, slub, collar, heather, deep;
vec4 fab; float seam; float shade;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// A pressed line at distance d = 0, never thinner than a pixel.
float line(float d, float w){ float px = fwidth(d); if (px > 3.) return 0.; float s = max(w, px * .7); return exp(-d * d / (s * s)) * w / s; }
float dashes(float along){ float px = fwidth(along); return mix(smoothstep(.15, .3, abs(fract(along / .32) - .5) * 1.4), .55, clamp(px * 6., 0., 1.)); }
vec3 bend(vec3 n, vec2 uv, vec2 dx, vec2 dy, vec2 slope){
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 a = cross(py, n), b = cross(n, px);
  vec3 T = a * dx.x + b * dy.x, B = a * dx.y + b * dy.y;
  float m = max(dot(T, T), dot(B, B));
  if (m <= 0.) return n;
  return normalize(n * sqrt(max(1. - dot(slope, slope), .05)) + (T * slope.x + B * slope.y) * inversesqrt(m));
}
`;

export function createGarment(studio) {
  const u = {
    fabric: { value: tile('jersey') },
    ribbing: { value: tile('rib') },
    tileCm: { value: 1 },
    relief: { value: 1 },
    collar: { value: 2 },
    ribCm: { value: 0.6 },
    ribHem: { value: 0 },
    ribCuff: { value: 0 },
    heather: { value: 0 },
    deep: { value: 0.3 },
    slub: { value: 0 },
  };
  const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.88, sheen: 0.4, sheenRoughness: 0.55, specularIntensity: 0.35 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERTEX + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = flatUv; vTube = tubeUv; vEdges = edges; vTrims = trims;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        bool onSleeve = vEdges.w > 0.;
        bool onNeck = vEdges.z < collar;
        bool onHem = !onNeck && !onSleeve && vEdges.x < ribHem;
        bool onCuff = !onNeck && onSleeve && vEdges.y < ribCuff;
        bool onCollar = onNeck || onHem || onCuff;
        vec2 fx = dFdx(vFlat), fy = dFdy(vFlat), sx = dFdx(vTube), sy = dFdy(vTube);
        fx *= 1.3; fy *= 1.3; sx *= 1.3; sy *= 1.3;
        vec2 cuv = vec2(vTrims.x, vEdges.z), cx = dFdx(cuv), cy = dFdy(cuv);
        if (onHem) { cuv = vFlat; cx = fx; cy = fy; }
        if (onCuff) { cuv = vTube; cx = sx; cy = sy; }
        vec2 uvC = onCollar ? cuv : onSleeve ? vTube : vFlat;
        vec2 ux = onCollar ? cx : onSleeve ? sx : fx, uy = onCollar ? cy : onSleeve ? sy : fy;
        float ts = onCollar ? ribCm : tileCm;
        fab = onCollar ? textureGrad(ribbing, uvC / ts, ux / ts, uy / ts) : textureGrad(fabric, uvC / ts, ux / ts, uy / ts);
        float hemRows = line(vEdges.x - 2.1, .035) + line(vEdges.x - 2.6, .035);
        float cuffRows = line(vEdges.y - 2.1, .035) + line(vEdges.y - 2.6, .035);
        float stitched = (onSleeve || ribHem > 0. ? 0. : hemRows * dashes(vFlat.x)) + (onSleeve && ribCuff == 0. ? cuffRows * dashes(vTube.x) : 0.) + (ribHem > 0. ? 0. : line(vEdges.z - collar - .45, .03) * dashes(vTrims.x));
        float joins = line(vEdges.z - collar, .07) + line(vEdges.w, .07) + (ribHem > 0. && !onSleeve ? line(vEdges.x - ribHem, .07) : 0.) + (ribCuff > 0. && onSleeve ? line(vEdges.y - ribCuff, .07) : 0.) + (onCollar ? 0. : line(vTrims.y, .06)) + (onSleeve ? 0. : line(vTrims.z, .05));
        // Heights in centimetres: turned hems and the collar stand slightly proud.
        seam = -joins * .055 - stitched * .03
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
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * .62, mix(diffuseColor.rgb, vec3(.86), .42), smoothstep(.25, .75, flecks)), heather);
        diffuseColor.rgb *= shade * 1.13 * (.975 + .05 * mottled) * (1. + slub * slubs);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = bend(normal, uvC, ux, uy, (fab.rg * 255. / 127. - 1.004) * relief * faceDirection);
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

  return {
    set(data) {
      mesh.visible = !!data;
      if (data) {
        const g = new THREE.BufferGeometry();
        const add = (name, v, n) => g.setAttribute(name, new THREE.BufferAttribute(v, n));
        add('position', data.positions, 3);
        add('normal', data.normals, 3);
        add('flatUv', data.flat, 2);
        add('tubeUv', data.tube, 2);
        add('edges', data.edge, 4);
        add('trims', data.trim, 3);
        g.setIndex(new THREE.BufferAttribute(data.index, 1));
        mesh.geometry.dispose();
        mesh.geometry = g;
        u.collar.value = data.collar;
        u.ribHem.value = data.rib;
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
      u.deep.value = f.tile === 'waffle' ? 0.4 : 0.3;
      u.slub.value = f.tile === 'plain' ? 0.2 : 0;
      u.heather.value = tee.heather;
      material.color.set(tee.colour);
      material.sheen = tee.fuzz;
      material.sheenRoughness = 0.65 - tee.fuzz * 0.25;
      material.sheenColor.set(tee.colour).lerp(new THREE.Color('#ffffff'), 0.35);
      studio.invalidate();
    },
  };
}
