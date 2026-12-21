// Armour and undead body parts modelled in Blender (assets/kit/chars.glb), one mesh per rig joint.
// Surfaces are real scanned steel, rust, linen, leather and bone grain, projected in each part's own space so they move with it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { triMaterial } from './kit.js';

export const CHAR = {};
export async function loadChars() {
  try {
    const gl = new GLTFLoader(); const d = new DRACOLoader(); d.setDecoderPath('vendor/three/addons/libs/draco/gltf/'); gl.setDRACOLoader(d);
    const g = await gl.loadAsync('assets/kit/chars.glb'); g.scene.updateMatrixWorld(true);
    for (const node of g.scene.children) {
      const parts = [];
      node.traverse(o => { if (o.isMesh) { const geo = o.geometry.clone(); if (o !== node) geo.applyMatrix4(o.matrix); parts.push({ geo, slot: o.material.name }); } });
      CHAR[node.name] = parts;
    }
  } catch (e) { console.warn('character parts failed to load', e); }
}

const cache = new Map();
export function charMaterials({ armor = 0x6f6c68, trim = 0xb08a48, cloth = 0x2f2620, under = 0x2a2420, rusty = false } = {}) {
  const key = [armor, trim, cloth, under, rusty].join('|');
  if (cache.has(key)) return cache.get(key);
  const lift = c => new THREE.Color(c).multiplyScalar(1.5);
  const M = {
    armor: triMaterial(rusty ? 'ph_rust' : 'ph_steel', { color: lift(armor), scale: rusty ? 0.35 : 0.3, rough: rusty ? 0.8 : 0.5, metal: rusty ? 0.2 : 0.4, normal: 0.6, local: true, sat: rusty ? 0.22 : 0.15 }),
    trim: triMaterial('ph_steel', { color: lift(trim), scale: 0.2, rough: 0.45, metal: 0.55, normal: 0.4, local: true, sat: 0.2 }),
    cloth: triMaterial('ph_linen', { color: lift(cloth).multiplyScalar(1.3), scale: 0.35, rough: 1, normal: 0.7, local: true, sat: 0.6 }),
    leather: triMaterial('ph_leather', { color: lift(under).multiplyScalar(1.4), scale: 0.3, rough: 0.7, normal: 0.7, local: true, sat: 0.6 }),
    mail: triMaterial('ph_rust', { color: lift(armor).multiplyScalar(0.8), scale: 0.09, rough: 0.65, metal: 0.3, normal: 1.0, local: true, sat: 0.25 }),
    bone: triMaterial('ph_stone', { color: 0xc9bca6, scale: 0.25, rough: 0.8, normal: 0.8, local: true, sat: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0c0a09, roughness: 0.9 }),
  };
  cache.set(key, M); return M;
}

// Add a part to a joint; sx/sz widen it for bulkier bodies.
export function addPart(joint, name, mats, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, shadow = true } = {}) {
  for (const p of CHAR[name] || []) {
    const m = new THREE.Mesh(p.geo, mats[p.slot] || mats.armor);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.castShadow = shadow; m.receiveShadow = true;
    joint.add(m);
  }
}
