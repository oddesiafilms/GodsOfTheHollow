// The architecture kit modelled in Blender (assets/kit/kit.glb) and the shared materials every piece is drawn with.
// Pieces carry only geometry, baked ambient occlusion and a per-stone tint (in vertex colour) and a material slot name.
// The surface itself comes from one texture library, projected in world space, so the whole world shares one look.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const KIT = {};   // name -> [{ geo, slot }]

export async function loadKit(url = 'assets/kit/kit.glb') {
  try {
    const draco = new DRACOLoader(); draco.setDecoderPath('vendor/three/addons/libs/draco/gltf/');
    const gl = new GLTFLoader(); gl.setDRACOLoader(draco);
    const g = await gl.loadAsync(url);
    g.scene.updateMatrixWorld(true);
    for (const node of g.scene.children) {
      const parts = [];
      node.traverse(o => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone();
        if (o !== node) geo.applyMatrix4(o.matrix);
        parts.push({ geo, slot: o.material.name || 'stone' });
      });
      KIT[node.name] = parts;
    }
    draco.dispose();
  } catch (e) { console.warn('kit failed to load', e); }
}

const loader = new THREE.TextureLoader();
const texCache = {};
function tex(name, srgb) {
  const k = name + srgb;
  if (!texCache[k]) {
    const t = loader.load('assets/tex/' + name + '.jpg');
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texCache[k] = t;
  }
  return texCache[k];
}

// World-space triplanar material: colour and normal map projected along the three axes and blended by the surface normal.
export function triMaterial(texName, { color = 0xffffff, scale = 3, rough = 0.92, metal = 0, normal = 0.8, vertexColors = true, contrast = 1, gain = 1, sat = 0.7, local = false, puddles = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors });
  if (puddles) m.defines = { PUDDLES: '' };
  const U = { tC: { value: tex(texName + '_c', true) }, tN: { value: tex(texName + '_n', false) }, uS: { value: scale }, uNS: { value: normal }, uK: { value: contrast }, uG: { value: gain }, uSat: { value: sat } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTP; varying vec3 vTN;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 tp = vec4(transformed, 1.0); vec3 tn = objectNormal;
        ${local ? 'vTP = transformed; vTN = normalize(objectNormal);' : ''}
        #ifdef USE_INSTANCING
          tp = instanceMatrix * tp; tn = mat3(instanceMatrix) * tn;
        #endif
        ${local ? '' : 'vTP = (modelMatrix * tp).xyz; vTN = normalize(mat3(modelMatrix) * tn);'}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTP; varying vec3 vTN; uniform sampler2D tC, tN; uniform float uS, uNS, uK, uG, uSat; float vPm = 0.; ${local ? 'uniform mat3 normalMatrix;' : ''}`)
      .replace('#include <map_fragment>', `
        vec3 tw = pow(abs(vTN), vec3(4.)); tw /= (tw.x + tw.y + tw.z);
        vec3 tcol = texture2D(tC, vTP.zy / uS).rgb * tw.x + texture2D(tC, vTP.xz / uS).rgb * tw.y + texture2D(tC, vTP.xy / uS).rgb * tw.z;
        tcol = mix(vec3(dot(tcol, vec3(.299, .587, .114))), tcol, uSat); tcol = mix(vec3(dot(tcol, vec3(.333))), tcol, 1.) * mix(1., 1., uK);
        #if defined( USE_COLOR_ALPHA )
          diffuseColor.rgb *= pow(max(vColor.rgb, vec3(0.02)), vec3(0.5)) / max(vColor.rgb, vec3(0.02));   // baked AO was stored linear; lift it back
        #elif defined( USE_COLOR )
          diffuseColor.rgb *= pow(max(vColor, vec3(0.02)), vec3(0.5)) / max(vColor, vec3(0.02));
        #endif
        diffuseColor.rgb *= tcol * uG;
        // weathering: soot-dark, mossy damp where stone meets the ground, and rain staining down the faces
        float foot = 1. - smoothstep(0., 1.1, vTP.y) ; foot *= step(-.3, vTP.y);
        float stain = smoothstep(.55, .8, texture2D(tC, vec2(vTP.x * .13 + vTP.z * .11, vTP.y * .02)).g) * (1. - tw.y);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.55, .6, .47), foot * .8) * (1. - stain * .25);
        #ifdef PUDDLES
          float macro = texture2D(tC, vTP.xz / 61.).g * .6 + texture2D(tN, vTP.xz / 29.).g * .4;
          diffuseColor.rgb *= mix(.78, 1.12, smoothstep(.3, .7, macro));
          float lane = 1. - smoothstep(1.2, 3.2, abs(vTP.x)), edgeD = smoothstep(4.4, 6.2, abs(vTP.x));
          diffuseColor.rgb *= (1. + lane * .1) * (1. - edgeD * .3);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.85, .9, .78), edgeD * .5);
          float pm = smoothstep(.5, .53, texture2D(tC, vTP.xz / 17.).g * .5 + texture2D(tN, vTP.xz / 7.).r * .5 + .07) * smoothstep(.9, .99, tw.y) * step(vTP.y, .05);
          diffuseColor.rgb *= mix(1., .55, pm); vPm = pm;
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        { vec3 nx = texture2D(tN, vTP.zy / uS).xyz * 2. - 1., ny = texture2D(tN, vTP.xz / uS).xyz * 2. - 1., nz = texture2D(tN, vTP.xy / uS).xyz * 2. - 1.;
          vec3 wn = normalize(vTN);
          vec3 p = wn + uNS * (vec3(0., nx.y, nx.x) * tw.x + vec3(ny.x, 0., ny.y) * tw.y + vec3(nz.x, nz.y, 0.) * tw.z);
          normal = ${local ? 'normalize(normalMatrix * normalize(p))' : 'normalize((viewMatrix * vec4(normalize(mix(p, vec3(0., 1., 0.), vPm)), 0.)).xyz)'};
          roughnessFactor = max(roughnessFactor, min(1., length(fwidth(normal)) * 3.)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(roughnessFactor, .34, vPm);');
  };
  return m;
}

let MATS = null;
export function kitMaterials() {
  if (MATS) return MATS;
  // every surface is a real photographed material (Poly Haven, CC0), projected in world space
  MATS = {
    stone: triMaterial('ph_stone', { color: 0x9c958c, scale: 2.4, normal: 0.9 }),
    stoneDark: triMaterial('ph_stone', { color: 0x6e6861, scale: 2.8, normal: 0.9 }),
    flag: triMaterial('ph_mono', { color: 0xc4bdb4, scale: 6.5, normal: 0.55, rough: 0.95, vertexColors: false, puddles: true }),
    cliff: triMaterial('ph_cliff', { color: 0xc8c0b6, scale: 5, normal: 1.0 }),
    wood: triMaterial('ph_wood', { color: 0xb8a898, scale: 1.8, normal: 0.8 }),
    iron: triMaterial('ph_iron', { color: 0x8a8580, scale: 1.4, rough: 0.7, metal: 0.4, normal: 0.6 }),
    roof: triMaterial('ph_roof', { color: 0x948a82, scale: 2.2, normal: 1.0 }),
    plaster: triMaterial('ph_plaster', { color: 0xb8ae9e, scale: 2.6, normal: 0.6 }),
  };
  return MATS;
}

// Split items into 48 m cells so the renderer can skip whole groups that are off-screen or far away.
export const CHUNKS = [];
// no two copies the same: each gets its own weathering tone from where it stands
const _c = new THREE.Color();
export function varyColor(it) {
  if (it.tint) return _c.setRGB(it.tint, it.tint, it.tint);
  const h = Math.sin(it.x * 12.9898 + it.z * 78.233) * 43758.5453, f = h - Math.floor(h), g = (Math.sin(it.x * 3.1 + it.z * 7.7) * 0.5 + 0.5);
  const v = 0.8 + f * 0.3; return _c.setRGB(v * (0.97 + g * 0.06), v, v * (1.03 - g * 0.08));
}
export function chunked(items, cell = 48) {
  const g = new Map();
  for (const it of items) { const key = Math.floor(it.x / cell) + ',' + Math.floor(it.z / cell); if (!g.has(key)) g.set(key, []); g.get(key).push(it); }
  return [...g.values()];
}
// Hide small things beyond their draw distance (called once per frame by the world).
export function cullChunks(cam) {
  for (const m of CHUNKS) { const s = m.boundingSphere; if (!s) continue; m.visible = cam.distanceTo(s.center) - s.radius < m.userData.far; }
}

// Place many copies of a kit piece as instanced meshes. Each item: { x, y, z, ry, rx, rz, s, sx, sy, sz }.
export function placeKit(scene, name, items, { shadow = true, receive = true, slot = null, far = 1e9 } = {}) {
  const parts = KIT[name]; if (!parts || !items.length) return [];
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const mats = kitMaterials(), out = [];
  for (const group of chunked(items, far < 1e9 ? 96 : 400)) for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geo, mats[slot || part.slot] || mats.stone, group.length);
    group.forEach((it, i) => {
      e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
      const k2 = it.s ?? 1;
      M.compose(p.set(it.x, it.y, it.z), q, s.set(k2 * (it.sx ?? 1), k2 * (it.sy ?? 1), k2 * (it.sz ?? 1)));
      im.setMatrixAt(i, M);
      im.setColorAt(i, varyColor(it));
    });
    im.name = 'kit:' + name; im.castShadow = shadow; im.receiveShadow = receive;
    im.computeBoundingSphere(); im.boundingSphere && (im.userData.far = far); if (far < 1e9) CHUNKS.push(im);
    scene.add(im); out.push(im);
  }
  return out;
}
// A single, movable copy of a kit piece (for things that animate, like the ferry).
export function kitGroup(name, { shadow = true } = {}) {
  const g = new THREE.Group(), mats = kitMaterials();
  for (const part of KIT[name] || []) { const m = new THREE.Mesh(part.geo, mats[part.slot] || mats.stone); m.castShadow = shadow; m.receiveShadow = true; g.add(m); }
  return g;
}
