// Skinned characters from Tripo (rigged to the Mixamo skeleton), driven live by the game's own joint animation.
// Every frame each Mixamo bone copies the rotation its matching game joint has made since rest, so all existing
// moves (combos, parries, flips, finishers) play on the real model with no new animation data.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export const SKINS = {};
export async function loadSkins(list = { knight: 'assets/chars/ashborn_knight.glb', undead_footman: 'assets/chars/undead_footman.glb', undead_pilgrim: 'assets/chars/undead_pilgrim.glb', undead_sergeant: 'assets/chars/undead_sergeant.glb', wenna: 'assets/chars/wenna.glb' }) {
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(list).map(async ([k, url]) => {
    try { SKINS[k] = await gl.loadAsync(url); } catch (e) { console.warn('skin failed', k, e); }
  }));
}

// game joint -> [mixamo bone, child used to find the bone's direction]
const MAP = [
  ['hips', 'Hips', 'Spine'], ['spine', 'Spine', 'Spine1'], ['chest', 'Spine2', 'Neck'], ['neck', 'Neck', 'Head'], ['head', 'Head', 'HeadTop_End'],
  ['rSh', 'RightArm', 'RightForeArm'], ['rEl', 'RightForeArm', 'RightHand'], ['rHand', 'RightHand', 'RightHandMiddle1'],
  ['lSh', 'LeftArm', 'LeftForeArm'], ['lEl', 'LeftForeArm', 'LeftHand'], ['lHand', 'LeftHand', 'LeftHandMiddle1'],
  ['rHip', 'RightUpLeg', 'RightLeg'], ['rKnee', 'RightLeg', 'RightFoot'], ['lHip', 'LeftUpLeg', 'LeftLeg'], ['lKnee', 'LeftLeg', 'LeftFoot'],
];
// the game's own segment direction at rest, for each joint (in the body's space)
const CHILD = { hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head', rSh: 'rEl', rEl: 'rHand', lSh: 'lEl', lEl: 'lHand', rHip: 'rKnee', lHip: 'lKnee' };

export function dressRig(rig, key, { height = 1.85, yaw = 0 } = {}) {
  const g = SKINS[key]; if (!g) return false;
  // the first user takes the loaded scene; later ones (a squad of soldiers) get their own copy with its own skeleton
  const model = g._used ? cloneSkinned(g.scene) : g.scene; g._used = true;
  // fit the model to the rig's height, feet on the ground, facing the rig's forward
  const box = new THREE.Box3().setFromObject(model), h = box.max.y - box.min.y;
  model.scale.setScalar(height / h); model.rotation.y = yaw; model.position.y = -box.min.y * height / h;
  rig.body.add(model);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.8; } });
  // hide the stand-in shapes but keep their joints (and the sword) working
  rig.body.traverse(o => { if (o.isMesh && !isUnder(o, model) && !isUnder(o, rig.weapon)) o.visible = false; });
  rig.root.updateMatrixWorld(true);
  const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name.replace('mixamorig:', '').replace('mixamorig', '')] = o; });
  const q = new THREE.Quaternion(), links = [];
  for (const [j, b, c] of MAP) {
    const J = rig.J[j], B = bones[b], C = bones[c]; if (!J || !B) continue;
    const jRest = J.getWorldQuaternion(new THREE.Quaternion());
    let bRest = B.getWorldQuaternion(new THREE.Quaternion());
    // line the bone up with the game's segment so the rest poses match (A-pose arms come down to the sides)
    if (C && (CHILD[j] || j === 'head' || j.endsWith('Hand') || j.endsWith('Knee'))) {
      const bd = C.getWorldPosition(new THREE.Vector3()).sub(B.getWorldPosition(new THREE.Vector3())).normalize();
      let jd;
      if (CHILD[j]) jd = rig.J[CHILD[j]].getWorldPosition(new THREE.Vector3()).sub(J.getWorldPosition(new THREE.Vector3())).normalize();
      else jd = new THREE.Vector3(0, j === 'head' ? 1 : -1, 0).applyQuaternion(jRest);
      if (!j.startsWith('hips') && bd.lengthSq() > 0 && jd.lengthSq() > 0) bRest = new THREE.Quaternion().setFromUnitVectors(bd, jd).multiply(bRest);
    }
    links.push({ J, B, jRestInv: jRest.clone().invert(), bRest });
  }
  const hipsB = bones.Hips, hipsJ = rig.J.hips;
  const hipOff = hipsB.getWorldPosition(new THREE.Vector3()).sub(hipsJ.getWorldPosition(new THREE.Vector3()));
  const grip = bones.RightHandMiddle1 || bones.RightHand;
  const tmp = new THREE.Quaternion(), pw = new THREE.Quaternion(), v = new THREE.Vector3();
  rig.skin = { model, bones };
  // run after the animator has posed the game joints
  rig.afterPose = () => {
    rig.root.updateMatrixWorld(true);
    // hips follow the game hips (lifts, rolls, flips)
    v.copy(hipsJ.getWorldPosition(v)).add(hipOff);
    hipsB.parent.worldToLocal(v); hipsB.position.copy(v);
    for (const L of links) {
      // rotation the game joint made since rest, applied on top of the bone's (aligned) rest
      L.J.getWorldQuaternion(tmp).multiply(L.jRestInv);
      tmp.multiply(L.bRest);
      L.B.parent.getWorldQuaternion(pw).invert();
      L.B.quaternion.copy(pw.multiply(tmp));
      L.B.updateMatrixWorld(true);
    }
    // the sword sits in the real hand
    if (rig.weapon && grip && !rig.weaponDropped) {
      const p = grip.getWorldPosition(v);
      rig.weapon.position.copy(rig.weapon.parent.worldToLocal(p));
    }
  };
  return true;
}
function isUnder(o, root) { if (!root) return false; for (let p = o; p; p = p.parent) if (p === root) return true; return false; }
