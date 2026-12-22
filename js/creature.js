// Four-legged creatures from Tripo, posed live by the game's Animator.
// The Animator writes rotation offsets into stand-in joints; afterPose turns each offset into a turn of the real bone,
// measured in the creature's own body axes: x = roll, y = turn left, z = rear up / swing a limb forward.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export const CREATURES = {};
export async function loadCreatures(list = { hound: 'assets/chars/ash_hound.glb' }) {
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(list).map(async ([k, url]) => {
    try { CREATURES[k] = await gl.loadAsync(url); } catch (e) { console.warn('creature failed', k, e); }
  }));
}

// pose joint -> Tripo bone
const GORGE_MAP = {
  hips: 'Root', spine: 'Spine_0', mid: 'Spine_1', chest: 'Spine_2', neck: 'bone_4', head: 'Head_0', snout: 'Head_1',
  frS: 'Spine_3', fr: '0_Right_Limb_0', frE: '0_Right_Limb_1', frW: '0_Right_Limb_2',
  flS: 'bone_14', fl: '0_Left_Limb_0', flE: '0_Left_Limb_1', flW: '0_Left_Limb_2',
  br: '1_Right_Limb_0', brK: '1_Right_Limb_1', brA: '1_Right_Limb_2', brF: '1_Right_Limb_3',
  bl: '1_Left_Limb_0', blK: '1_Left_Limb_1', blA: '1_Left_Limb_2', blF: '1_Left_Limb_3',
  t0: 'bone_30', t1: 'Tail_0', t2: 'Tail_1', t3: 'Tail_2', t4: 'Tail_3',
};

const HOUND_MAP = {
  hips: 'Root', spine: 'Spine_0', mid: 'Spine_1', chest: 'Spine_2', neck: 'Spine_4', head: 'Head_0', snout: 'Head_2', earR: 'bone_10', earL: 'bone_11',
  frS: 'bone_12', fr: '0_Right_Limb_0', frE: '0_Right_Limb_1', frW: '0_Right_Limb_2',
  flS: 'bone_17', fl: '0_Left_Limb_0', flE: '0_Left_Limb_1', flW: '0_Left_Limb_2',
  br: '1_Right_Limb_0', brK: '1_Right_Limb_4', brA: '1_Right_Limb_8',
  bl: '1_Left_Limb_0', blK: '1_Left_Limb_3', blA: '1_Left_Limb_5',
  t0: 'bone_24', t1: 'Tail_0', t2: 'Tail_2', t3: 'Tail_4',
};
// each model's own forward and right in its file, and how to turn it to face the game's forward (+Z)
const SPEC = {
  gorgemaw: { map: GORGE_MAP, fwd: [1, 0, 0], right: [0, 0, 1], yaw: -Math.PI / 2, chest: true },
  hound: { map: HOUND_MAP, fwd: [0, 0, -1], right: [1, 0, 0], yaw: Math.PI, chest: false },
};
export function buildGorgemawRig(scale = 6) { return buildCreatureRig('gorgemaw', scale); }

export function buildCreatureRig(key, scale = 1) {
  const g = CREATURES[key], S = SPEC[key]; if (!g) return null;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // the first user takes the loaded model; later ones (a pack of hounds) get their own copy with its own skeleton
  const model = g._used ? cloneSkinned(g.scene) : g.scene; g._used = true;
  model.scale.setScalar(scale); model.rotation.y = S.yaw; body.add(model);
  const heat = { value: 0.35 }, heart = { value: 0 };
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material; if (m.userData.heatDone) { heat.value = m.userData.heat.value; return; }
    m.userData.heatDone = true; m.userData.heat = heat; m.envMapIntensity = 0.7;
    // the molten seams baked into the colour map glow for real: hot where the albedo runs orange (and brighter at the chest)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHeat = heat; sh.uniforms.uHeart = heart;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHeat, uHeart; varying vec3 vMP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { vec3 a = diffuseColor.rgb;
            float hot = smoothstep(.05, .32, a.r - a.b) * smoothstep(.12, .4, a.r);
            float chest = ${S.chest ? 'exp(-pow((vMP.x - .2) / .12, 2.) - pow((vMP.y - .2) / .1, 2.) - pow(vMP.z / .14, 2.))' : '0.'};
            totalEmissiveRadiance += a * hot * (uHeat * 3.5 + uHeart * chest * 14.) + vec3(1., .35, .06) * uHeart * chest * hot * 3.; }`);
    };
    m.customProgramCacheKey = () => 'creature-' + key;
    m.needsUpdate = true;
  });
  if (key === 'hound' && !g._cleaned) { g._cleaned = true; cleanHoundWeights(model); }
  // stand-in joints the Animator writes into
  const J = {};
  for (const n of Object.keys(S.map)) { const j = new THREE.Object3D(); j.userData.base = new THREE.Euler(); J[n] = j; }
  J.hips.userData.baseY = 0;
  const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name.replace('tripo::', '').replace('tripo', '')] = o; });
  const armature = bones.Root.parent; armature.updateMatrixWorld(true);
  const order = []; bones.Root.traverse(b => { if (b.isBone) order.push(b); });
  const rest = new Map(), invArm = armature.matrixWorld.clone().invert(), m4 = new THREE.Matrix4();
  for (const b of order) {
    m4.multiplyMatrices(invArm, b.matrixWorld);
    const q = new THREE.Quaternion(); m4.decompose(new THREE.Vector3(), q, new THREE.Vector3());
    rest.set(b, { q, inv: q.clone().invert() });
  }
  const jointOf = new Map(); for (const [n, b] of Object.entries(S.map)) if (bones[b]) jointOf.set(bones[b], J[n]);
  const F = new THREE.Vector3(...S.fwd), R = new THREE.Vector3(...S.right), U = new THREE.Vector3(0, 1, 0);
  const rootRest = bones.Root.position.clone();
  const cur = new Map(), D = new THREE.Quaternion(), qa = new THREE.Quaternion(), P = new THREE.Quaternion();
  const rig = { root, body, J, model, bones, scale, height: 0.42 * scale, heat, heart, isCreature: true };
  if (key === 'hound') rig.height = 0.74 * scale;
  rig.afterPose = () => {
    for (const b of order) {
      const r = rest.get(b), parentQ = cur.get(b.parent), j = jointOf.get(b);
      // the parent's turn since rest carries the child; the joint's own offset is added in body axes
      const q = new THREE.Quaternion();
      if (parentQ) q.copy(parentQ).multiply(rest.get(b.parent).inv);
      if (j) {
        D.setFromAxisAngle(U, j.rotation.y);
        D.multiply(qa.setFromAxisAngle(R, j.rotation.z));
        D.multiply(qa.setFromAxisAngle(F, j.rotation.x));
        q.multiply(D);
      }
      q.multiply(r.q);
      cur.set(b, q);
      b.quaternion.copy(parentQ ? P.copy(parentQ).invert().multiply(q) : q);
    }
    const h = J.hips;   // body lift and surge, in metres
    bones.Root.position.copy(rootRest).addScaledVector(U, h.position.y / scale).addScaledVector(F, h.position.z / scale);
  };
  rig.afterPose();
  return rig;
}

// The rig ties a few points on the hind feet to the front legs (and the other way round), which smears them into spikes
// when the legs move: cut those links and share the weight among the bones that belong to that end of the body.
function cleanHoundWeights(model) {
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const g = o.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const names = o.skeleton.bones.map(b => b.name.replace('tripo', ''));
    const front = names.map(n => /^0_/.test(n) || n === 'bone_12' || n === 'bone_17'), hind = names.map(n => /^1_/.test(n) || n === 'bone_32' || n === 'bone_44' || n === 'bone_45');
    let fixed = 0;
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i), y = P.getY(i); if (y > 0.36) continue;          // only the legs
      const bad = z > 0.02 ? front : z < -0.1 ? hind : null; if (!bad) continue;
      let keep = 0, ws = [];
      for (let k = 0; k < 4; k++) { const b = SI.getComponent(i, k), w = SW.getComponent(i, k); ws.push(bad[b] ? 0 : w); keep += bad[b] ? 0 : w; }
      if (keep <= 0 || keep > 0.9999) continue;
      for (let k = 0; k < 4; k++) SW.setComponent(i, k, ws[k] / keep); fixed++;
    }
    SW.needsUpdate = true; o.userData.weightsFixed = fixed;
  });
}

// gait and breathing for the Gorgemaw: a heavy diagonal walk with the spine and tail swinging side to side
export function gorgeLoco(phase, s, t) {
  s = Math.min(1.4, s);
  const sw = Math.sin(phase), cw = Math.cos(phase), a = 0.42 * Math.min(1, s), br = Math.sin(t * 1.3);
  const up = (x) => Math.max(0, x);
  return {
    fr: [0, 0, sw * a], frE: [0, 0, -up(cw) * 0.5 * s], frW: [0, 0, up(cw) * 0.4 * s],
    bl: [0, 0, sw * a * 0.9], blK: [0, 0, up(cw) * 0.45 * s], blA: [0, 0, -up(cw) * 0.35 * s],
    fl: [0, 0, -sw * a], flE: [0, 0, -up(-cw) * 0.5 * s], flW: [0, 0, up(-cw) * 0.4 * s],
    br: [0, 0, -sw * a * 0.9], brK: [0, 0, up(-cw) * 0.45 * s], brA: [0, 0, -up(-cw) * 0.35 * s],
    spine: [0, sw * 0.06 * s, 0], chest: [sw * 0.04 * s, -sw * 0.1 * s, br * 0.015], neck: [0, sw * 0.12 * s + Math.sin(t * 0.7) * 0.06, -0.04 + br * 0.02],
    head: [0, Math.sin(t * 0.9) * 0.05, 0],
    t0: [0, -sw * 0.16 * s + Math.sin(t * 0.8) * 0.08, 0], t1: [0, -sw * 0.2 * s + Math.sin(t * 0.8 - 0.6) * 0.1, 0],
    t2: [0, -sw * 0.22 * s + Math.sin(t * 0.8 - 1.2) * 0.12, 0], t3: [0, -sw * 0.24 * s + Math.sin(t * 0.8 - 1.8) * 0.14, 0],
    lift: [0, -Math.abs(cw) * 0.05 * s + br * 0.02, 0],
  };
}

// ---------- Ash Hound: gait and moves ----------
const ck = (dur, keys, extra = {}) => ({ dur, keys, full: true, ...extra });
const HP = {
  stalk: { neck: [0, 0, -0.22], head: [0, 0, 0.16], chest: [0, 0, -0.05], fr: [0, 0, 0.12], fl: [0, 0, 0.12], frE: [0, 0, -0.15], flE: [0, 0, -0.15],
    br: [0, 0, -0.08], bl: [0, 0, -0.08], brK: [0, 0, 0.12], blK: [0, 0, 0.12], t0: [0, 0, -0.25], earR: [0, 0, -0.35], earL: [0, 0, -0.35], lift: [0, -0.07, 0] },
  crouch: { hips: [0, 0, -0.07], neck: [0, 0, -0.38], head: [0, 0, 0.26], fr: [0, 0, 0.35], fl: [0, 0, 0.35], frE: [0, 0, -0.45], flE: [0, 0, -0.45], frW: [0, 0, 0.3], flW: [0, 0, 0.3],
    br: [0, 0, 0.32], bl: [0, 0, 0.32], brK: [0, 0, 0.3], blK: [0, 0, 0.3], brA: [0, 0, -0.4], blA: [0, 0, -0.4], t0: [0, 0, 0.1], earR: [0, 0, -0.45], earL: [0, 0, -0.45], lift: [0, -0.24, -0.15] },
  lunge: { hips: [0, 0, 0.1], neck: [0, 0, 0.12], head: [0, 0, -0.12], fr: [0, 0, 0.95], fl: [0, 0, 0.85], frE: [0, 0, 0.15], flE: [0, 0, 0.15],
    br: [0, 0, -0.42], bl: [0, 0, -0.4], brK: [0, 0, -0.05], blK: [0, 0, -0.05], t0: [0, 0, -0.45], earR: [0, 0, -0.5], earL: [0, 0, -0.5], lift: [0, 0.25, 0.3] },
  bite: { neck: [0, 0, -0.04], head: [0, 0, -0.22], snout: [0, 0, -0.1], fr: [0, 0, 0.28], fl: [0, 0, 0.22], frE: [0, 0, -0.1], br: [0, 0, -0.22], bl: [0, 0, -0.22],
    earR: [0, 0, -0.5], earL: [0, 0, -0.5], t0: [0, 0, 0.05], lift: [0, -0.05, 0.3] },
  hurt: { chest: [0.25, 0.22, 0], neck: [0, 0.35, 0.18], head: [0, 0.2, 0.12], fr: [0, 0, -0.2], br: [0, 0, 0.15], t0: [0, 0, 0.4], lift: [0, 0.02, -0.15] },
  down: { hips: [1.35, 0, 0], neck: [0.2, 0.2, -0.1], head: [0, 0.1, 0], fr: [0, 0, 0.35], fl: [0, 0, -0.2], br: [0, 0, 0.35], bl: [0, 0, -0.3], t0: [0, 0.3, 0], lift: [0, -0.32, 0] },
  howl: { hips: [0, 0, 0.08], chest: [0, 0, 0.15], neck: [0, 0, 0.85], head: [0, 0, 0.5], snout: [0, 0, 0.15], br: [0, 0, 0.12], bl: [0, 0, 0.12], t0: [0, 0, -0.1], lift: [0, 0.03, 0] },
};
export const CHOUND_CLIPS = {
  bite: ck(0.9, [[0, HP.stalk], [0.3, HP.crouch], [0.42, HP.bite], [0.9, HP.stalk]]),
  pounce: ck(1.25, [[0, HP.stalk], [0.5, HP.crouch], [0.7, HP.lunge], [0.95, HP.bite], [1.25, HP.stalk]]),
  hurt: ck(0.4, [[0, HP.hurt], [0.4, HP.stalk]]),
  blockHit: ck(0.4, [[0, HP.hurt], [0.4, HP.stalk]]),
  downed: ck(1.0, [[0, HP.down], [0.6, HP.down], [1.0, HP.stalk]]),
  stagger: ck(2.0, [[0, HP.hurt], [0.3, HP.down], [2.0, HP.down]], { hold: true }),
  death: ck(1.0, [[0, HP.hurt], [0.4, HP.down], [1.0, HP.down]], { hold: true }),
  howl: ck(1.2, [[0, HP.stalk], [0.3, HP.howl], [1.0, HP.howl], [1.2, HP.stalk]]),
};
// a trot that turns into a bounding gallop as it speeds up
export function hound2Loco(phase, s, t) {
  s = Math.min(1, s);
  const g = Math.min(1, Math.max(0, (s - 0.55) / 0.3)), A = 0.5 * s + 0.25 * g;
  const ph = { fr: [0, 0.45], fl: [Math.PI, 0], br: [Math.PI, Math.PI], bl: [0, Math.PI + 0.45] };   // [trot, gallop] phase offsets
  const P = {};
  for (const k in ph) {
    const p = phase + ph[k][0] * (1 - g) + ph[k][1] * g, sw = Math.sin(p), up = Math.max(0, Math.cos(p)) * s;
    const front = k[0] === 'f';
    P[k] = [0, 0, front ? sw * A : Math.max(-0.42, sw * A * 0.9)];   // hind legs: the skin smears if they reach too far back
    if (front) { P[k + 'E'] = [0, 0, -up * 0.75]; P[k + 'W'] = [0, 0, up * 0.6]; }
    else { P[k + 'K'] = [0, 0, up * 0.5]; P[k + 'A'] = [0, 0, -up * 0.6]; }
  }
  const br = Math.sin(t * 1.6) * (1 - s);
  Object.assign(P, {
    mid: [0, 0, -Math.sin(phase + 1.6) * 0.14 * g],
    chest: [0, Math.sin(phase) * 0.05 * (1 - g), br * 0.02 - 0.04 * s],
    neck: [0, Math.sin(t * 0.7) * 0.12 * (1 - s), -0.22 * (1 - s) - 0.1 * s + Math.sin(phase) * 0.08 * g],
    head: [0, Math.sin(t * 1.1) * 0.08 * (1 - s), 0.14 * (1 - s) + 0.05 * s],
    earR: [0, 0, -0.3 - 0.2 * s + Math.max(0, Math.sin(t * 2.7)) * 0.15 * (1 - s)], earL: [0, 0, -0.3 - 0.2 * s],
    t0: [0, Math.sin(phase) * 0.25 + Math.sin(t * 1.3) * 0.15 * (1 - s), -0.2 - 0.3 * g]   /* tail: negative lifts it */, t1: [0, Math.sin(phase - 0.8) * 0.3, 0], t2: [0, Math.sin(phase - 1.6) * 0.3, 0],
    lift: [0, -Math.abs(Math.cos(phase)) * 0.05 * (1 - g) + Math.sin(phase * 2) * 0.06 * g - 0.07 * (1 - s) + br * 0.01, 0],
  });
  return P;
}

// ---------- Gorgemaw: poses and moves ----------
const GP = {
  sleep: { hips: [0, 0, -0.05], neck: [0, 0.35, -0.35], head: [0, 0.15, 0.1], fr: [0, 0, 0.55], frE: [0, 0, -0.85], fl: [0, 0, 0.5], flE: [0, 0, -0.85],
    br: [0, 0, 0.35], bl: [0, 0, 0.35], brK: [0, 0, 0.4], blK: [0, 0, 0.4], t0: [0, 0.3, 0], t1: [0, 0.3, 0], t2: [0, 0.3, 0], lift: [0, -0.62, 0] },
  rear: { hips: [0, 0, 0.25], chest: [0, 0, 0.1], neck: [0, 0, 0.3], head: [0, 0, -0.1], fr: [0, 0, 0.9], frE: [0, 0, -0.8], fl: [0, 0, 0.5], flE: [0, 0, -0.6], br: [0, 0, -0.2], bl: [0, 0, -0.2], t0: [0, 0, -0.2], lift: [0, 0.4, -0.3] },
  swipe: { hips: [0, -0.15, 0.05], chest: [0, -0.35, 0], neck: [0, -0.3, -0.1], fr: [0, -0.6, 0.6], frE: [0, 0, 0.2], lift: [0, 0.1, 0.6] },
  draw: { neck: [0, 0, 0.3], head: [0, 0, 0.2], chest: [0, 0, 0.05], fr: [0, 0, -0.1], fl: [0, 0, -0.1], br: [0, 0, 0.2], bl: [0, 0, 0.2], lift: [0, 0.05, -0.45] },
  bite: { neck: [0, 0, -0.3], head: [0, 0, 0.1], snout: [0, 0, -0.3], hips: [0, 0, -0.08], fr: [0, 0, 0.4], fl: [0, 0, 0.4], br: [0, 0, -0.3], bl: [0, 0, -0.3], lift: [0, -0.1, 1.2] },
  spitWind: { neck: [0, 0, 0.45], head: [0, 0, 0.3], chest: [0, 0, 0.1], lift: [0, 0.1, -0.4] },
  spit: { neck: [0, 0, 0.05], head: [0, 0, -0.25], snout: [0, 0, -0.4], chest: [0, 0, -0.05], lift: [0, 0, 0.45] },
  crouch: { hips: [0, 0, -0.12], neck: [0, 0, -0.35], head: [0, 0, 0.25], fr: [0, 0, 0.3], fl: [0, 0, 0.3], frE: [0, 0, -0.4], flE: [0, 0, -0.4], br: [0, 0, 0.3], bl: [0, 0, 0.3], brK: [0, 0, 0.35], blK: [0, 0, 0.35], lift: [0, -0.5, -0.3] },
  charge: { neck: [0, 0, -0.25], head: [0, 0, 0.15], fr: [0, 0, 0.75], fl: [0, 0, 0.55], frE: [0, 0, -0.2], br: [0, 0, -0.5], bl: [0, 0, -0.4], t0: [0, 0, -0.15], lift: [0, -0.05, 0.5] },
  roar: { hips: [0, 0, 0.18], chest: [0, 0, 0.2], neck: [0, 0, 0.7], head: [0, 0, 0.35], snout: [0, 0, -0.4], fr: [0, 0, 0.35], fl: [0, 0, 0.35], lift: [0, 0.25, -0.2] },
  pant: { hips: [0, 0, -0.06], chest: [0, 0, -0.12], neck: [0, 0.2, -0.3], head: [0, 0, 0.1], snout: [0, 0, -0.25], fr: [0, 0, 0.45], frE: [0, 0, -0.6], fl: [0, 0, 0.45], flE: [0, 0, -0.6], lift: [0, -0.35, 0] },
  hurt: { chest: [0.2, 0.2, 0], neck: [0, 0.3, 0.15], head: [0, 0.15, 0], lift: [0, 0, -0.3] },
  down: { hips: [0, 0, -0.1], chest: [0.15, 0, -0.1], neck: [0, 0.3, -0.5], head: [0, 0, 0.2], fr: [0, 0, 0.6], frE: [0, 0, -0.9], fl: [0, 0, 0.6], flE: [0, 0, -0.9], lift: [0, -0.55, 0] },
  dead: { hips: [1.2, 0, 0], neck: [0.3, 0.4, -0.3], fr: [0, 0, 0.3], fl: [0, 0, -0.3], t0: [0, 0.4, 0], t1: [0, 0.3, 0], lift: [0, -1.0, 0] },
};
export const GORGE_POSES = GP;
export const GORGE_CLIPS = {
  claw: ck(1.3, [[0, {}], [0.36, GP.rear], [0.5, GP.swipe], [0.72, GP.swipe], [1.3, {}]]),
  bite: ck(1.4, [[0, {}], [0.38, GP.draw], [0.54, GP.bite], [0.78, GP.bite], [1.4, {}]]),
  charge: ck(1.9, [[0, {}], [0.62, GP.crouch], [0.8, GP.charge], [1.28, GP.charge], [1.9, {}]]),
  spit: ck(1.4, [[0, {}], [0.52, GP.spitWind], [0.66, GP.spit], [0.92, GP.spit], [1.4, {}]]),
  roar: ck(2.2, [[0, {}], [0.5, GP.crouch], [0.7, GP.roar], [1.8, GP.roar], [2.2, {}]]),
  intro: ck(2.8, [[0, GP.sleep], [0.8, GP.crouch], [1.1, GP.roar], [2.3, GP.roar], [2.8, {}]]),
  exposed: ck(4.6, [[0, GP.roar], [0.5, GP.pant], [4.2, GP.pant], [4.6, {}]], { hold: true }),
  hurt: ck(0.5, [[0, GP.hurt], [0.5, {}]]),
  blockHit: ck(0.5, [[0, GP.hurt], [0.5, {}]]),
  stagger: ck(3.2, [[0, GP.hurt], [0.4, GP.down], [3.2, GP.down]], { hold: true }),
  death: ck(2.2, [[0, GP.hurt], [0.5, GP.roar], [1.3, GP.down], [2.2, GP.dead]], { hold: true }),
};
// an Ash Hound left alone: hunched over, tearing at what's on the ground
export function houndFeed(phase, t) {
  const b = hound2Loco(phase, 0, t);
  return Object.assign(b, {
    chest: [0, 0, -0.18], neck: [0, Math.sin(t * 3.1) * 0.18, -1.05], head: [0, 0, -0.12 + Math.sin(t * 7) * 0.12],
    snout: [0, 0, -0.15 - Math.max(0, Math.sin(t * 7)) * 0.2], fr: [0, 0, 0.22], fl: [0, 0, 0.16], frE: [0, 0, -0.35], flE: [0, 0, -0.3],
    br: [0, 0, -0.05], bl: [0, 0, -0.05], t0: [0, 0.2 + Math.sin(t * 1.3) * 0.1, 0.05], earR: [0, 0, -0.5], earL: [0, 0, -0.5], lift: [0, -0.06, 0.04],
  });
}
