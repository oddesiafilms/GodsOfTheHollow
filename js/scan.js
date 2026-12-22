// Real photo-scanned models (Poly Haven, CC0), reduced in Blender for the game. They keep their own scanned textures.
import * as THREE from 'three';
import { chunked, CHUNKS, varyColor } from './kit.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const SCAN = {};
export const SCAN_NAMES = ['gothic_statue', 'namaqualand_cliff_01', 'namaqualand_cliff_02', 'namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05',
  'rock_07', 'rock_09', 'dead_tree_trunk_02', 'tree_stump_01', 'tree_stump_02', 'dead_quiver_trunk', 'large_castle_door', 'kite_shield', 'wooden_barrels_01',
  'wooden_crate_01', 'dry_branches_medium_01', 'root_cluster_01', 'fern_02', 'pine_roots', 'single_root', 'brazier'];
// generated models come at their own size: stand them on the ground at this height (m)
const HEIGHT = { brazier: 1.42 };

// one shared colour grade so scans from different shoots sit in the same ashen world
const GRADE = { sat: 0.7, tint: new THREE.Color(0xd9d0c4) };
const TINT = { brazier: 0xc8bcb0, dead_quiver_trunk: 0x3c332c, dead_tree_trunk_02: 0x6a5e54, tree_stump_01: 0x6a5e54, tree_stump_02: 0x6a5e54, root_cluster_01: 0x5a5048, dry_branches_medium_01: 0x5a5048,
  fern_02: 0xb8c0a0, moss_01: 0xc8d0a8, pine_roots: 0x5a5048, single_root: 0x5a5048,
  namaqualand_cliff_01: 0x9a948e, namaqualand_cliff_02: 0x9a948e, namaqualand_boulder_02: 0x8c8782, namaqualand_boulder_03: 0x8c8782, namaqualand_boulder_05: 0x8c8782, gothic_statue: 0xb0aaa2 };
const ROCKY = new Set(['namaqualand_cliff_01', 'namaqualand_cliff_02', 'namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05', 'gothic_statue']);
const FLOWERS = new Set(['pink_bush']);   // the one splash of colour left in the ash: keep it
function grade(m, name) {
  m = m.clone(); m.color.multiply(GRADE.tint); if (TINT[name]) m.color.multiply(new THREE.Color(TINT[name]));
  const sat = ROCKY.has(name) ? 0.35 : name === 'fern_02' || name === 'moss_01' ? 0.85 : FLOWERS.has(name) ? 1.0 : GRADE.sat;
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.299, .587, .114))), diffuseColor.rgb, ${sat.toFixed(2)});`);
  };
  if (m.normalMap) m.normalScale.set(1, 1);
  return m;
}

export async function loadScans() {
  const draco = new DRACOLoader(); draco.setDecoderPath('vendor/three/addons/libs/draco/gltf/');
  const gl = new GLTFLoader(); gl.setDRACOLoader(draco); gl.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(SCAN_NAMES.map(async n => {
    try {
      const g = await gl.loadAsync(`assets/scan/${n}.glb`);
      g.scene.updateMatrixWorld(true);
      const parts = [];
      g.scene.traverse(o => { if (o.isMesh) { const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); parts.push({ geo, mat: grade(o.material, n) }); } });
      if (HEIGHT[n]) {   // centre on x/z, feet on the ground, scaled to height
        const b = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); }
        const k = HEIGHT[n] / (b.max.y - b.min.y), c = b.getCenter(new THREE.Vector3());
        for (const p of parts) { p.geo.translate(-c.x, -b.min.y, -c.z); p.geo.scale(k, k, k); }
      }
      SCAN[n] = parts;
    } catch (e) { console.warn('scan failed', n, e); }
  }));
}

export function placeScan(scene, name, items, { shadow = true, receive = true, far = 1e9 } = {}) {
  const parts = SCAN[name]; if (!parts || !items.length) return [];
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), out = [];
  for (const group of chunked(items, far < 1e9 ? 96 : 400)) for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geo, part.mat, group.length);
    group.forEach((it, i) => {
      e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'); q.setFromEuler(e);
      const k = it.s ?? 1;
      M.compose(p.set(it.x, it.y, it.z), q, s.set(k * (it.sx ?? 1), k * (it.sy ?? 1), k * (it.sz ?? 1))); im.setMatrixAt(i, M); im.setColorAt(i, varyColor(it));
    });
    im.name = 'scan:' + name; im.castShadow = shadow; im.receiveShadow = receive; im.computeBoundingSphere(); im.userData.far = far; if (far < 1e9) CHUNKS.push(im);
    scene.add(im); out.push(im);
  }
  return out;
}
