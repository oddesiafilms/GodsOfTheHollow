// Stand-in characters built from simple shapes, plus a keyframe animator.
// In Stage 2 these get replaced by rigged Tripo models; the combat code does not care which.
import * as THREE from 'three';
import { CHAR, charMaterials, addPart } from './chars.js';

const matCache = new Map();
export function mat(color, { metal = 0.2, rough = 0.7, emissive = 0x000000, ei = 1 } = {}) {
  const key = [color, metal, rough, emissive, ei].join('|');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive, emissiveIntensity: ei }));
  return matCache.get(key);
}

function mesh(geo, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
function joint(name, parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, s = 8) => new THREE.CylinderGeometry(r1, r2, h, s);

// ---------- Weapons ----------
function buildSword(kind, materials) {
  const w = new THREE.Group(); w.rotation.x = Math.PI / 2;   // blade along +Z when the arm hangs
  const steel = materials.steel, dark = materials.dark, trim = materials.trim;
  const modeled = { sword: ['w_sword', 1.16, false], rusty: ['w_rusty', 0.84, true], greatsword: ['w_great', 2.05, true] }[kind];
  if (modeled && CHAR[modeled[0]]) {   // Blender-made blades with scanned steel
    const M2 = charMaterials({ armor: 0x8a8682, trim: kind === 'sword' ? 0xb08a48 : 0x6a5a40, under: 0x3a2618, cloth: 0x3a3028, rusty: modeled[2] });
    addPart(w, modeled[0], M2);
    const steel = modeled[2] ? M2.armor : new THREE.MeshStandardMaterial({ color: 0xcfcdca, metalness: 0.92, roughness: 0.26, envMapIntensity: 1.4 });
    const guard = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, metalness: 0.85, roughness: 0.4 });
    w.children.forEach(m => { if (!modeled[2] && m.material === M2.trim) m.material = guard; });
    w.children.forEach(m => { if (m.material === M2.armor || m.material === M2.dark) { m.material = steel; m.userData.isBlade = true; } });
    w.userData.len = modeled[1];
  }
  else if (kind === 'none') { w.userData.len = 0.3; }
  else if (kind === 'sword') {
    mesh(cyl(0.022, 0.026, 0.2), dark, 0, 0.0, 0, w);              // grip
    mesh(new THREE.SphereGeometry(0.035, 8, 6), trim, 0, -0.11, 0, w); // pommel
    mesh(box(0.26, 0.035, 0.05), trim, 0, 0.11, 0, w);              // crossguard
    const blade = mesh(box(0.055, 0.95, 0.014), steel, 0, 0.6, 0, w);
    mesh(new THREE.ConeGeometry(0.039, 0.12, 4), steel, 0, 1.13, 0, w).rotation.y = Math.PI / 4;
    blade.userData.isBlade = true;
    w.userData.len = 1.16;
  } else if (kind === 'rusty') {
    mesh(cyl(0.022, 0.026, 0.18), dark, 0, 0, 0, w);
    mesh(box(0.2, 0.03, 0.04), dark, 0, 0.1, 0, w);
    mesh(box(0.06, 0.62, 0.016), steel, 0, 0.42, 0, w);
    mesh(box(0.045, 0.12, 0.014), steel, 0.008, 0.78, 0, w).rotation.z = 0.25;   // broken tip
    w.userData.len = 0.84;
  } else if (kind === 'greatsword') {
    mesh(cyl(0.03, 0.035, 0.42), dark, 0, 0.05, 0, w);
    mesh(box(0.08, 0.08, 0.08), trim, 0, -0.2, 0, w);
    mesh(box(0.5, 0.07, 0.09), trim, 0, 0.28, 0, w);
    mesh(box(0.15, 1.55, 0.03), steel, 0, 1.08, 0, w);
    mesh(box(0.05, 1.3, 0.035), dark, 0.055, 1.0, 0, w);            // fuller / notch
    mesh(new THREE.ConeGeometry(0.106, 0.22, 4), steel, 0, 1.96, 0, w).rotation.y = Math.PI / 4;
    w.userData.len = 2.05;
  }
  // markers for trails and hit fx
  const base = new THREE.Object3D(); base.position.y = w.userData.len * 0.55; w.add(base);
  const tip = new THREE.Object3D(); tip.position.y = w.userData.len; w.add(tip);
  w.userData.base = base; w.userData.tip = tip;
  return w;
}

// a weapon on its own (dropped in the world)
export function buildDropped(kind) { const M = { steel: mat(0x8a8682, { metal: 0.6, rough: 0.6 }), dark: mat(0x1d1714), trim: mat(0x6a5a40, { metal: 0.6 }) }; const w = buildSword(kind, M); w.rotation.set(0, 0, 0); w.traverse(o => { o.castShadow = true; }); return w; }

// ---------- Humanoid ----------
export function buildHumanoid(o = {}) {
  const {
    scale = 1, bulk = 1, armor = 0x5d5a57, cloth = 0x3b2c22, under = 0x2a2420, trim = 0x9c7a3c,
    helm = 'knight', weapon = 'sword', shield = false, eyes = null, cape = true, capeColor = 0x4a1f19,
  } = o;
  const M = {
    armor: mat(armor, { metal: 0.65, rough: 0.45 }), cloth: mat(cloth, { rough: 0.95 }), under: mat(under, { rough: 0.9 }),
    trim: mat(trim, { metal: 0.8, rough: 0.35 }), steel: mat(0xb9bcc2, { metal: 0.9, rough: 0.25 }), dark: mat(0x1d1714, { rough: 0.8 }),
    cape: new THREE.MeshStandardMaterial({ color: capeColor, roughness: 0.95, side: THREE.DoubleSide }),
  };
  const root = new THREE.Group();
  const body = new THREE.Group(); body.scale.setScalar(scale); root.add(body);
  const J = {};
  const look = o.look || (helm === 'warden' ? 'warden' : helm === 'hood' ? (eyes ? 'pilgrim' : 'wenna') : eyes ? 'undead' : 'knight');
  if (CHAR.p_cuirass && look !== 'wenna') buildArmoured(body, J, look, bulk, { armor, trim, cloth, under });
  else {
  J.hips = joint('hips', body, 0, 0.95, 0);
    mesh(box(0.34 * bulk, 0.2, 0.22), M.under, 0, 0, 0, J.hips);
    mesh(box(0.38 * bulk, 0.26, 0.26), M.cloth, 0, -0.12, 0, J.hips);               // tasset skirt
    J.spine = joint('spine', J.hips, 0, 0.08, 0);
    mesh(box(0.3 * bulk, 0.22, 0.2), M.under, 0, 0.1, 0, J.spine);
    J.chest = joint('chest', J.spine, 0, 0.22, 0);
    mesh(box(0.44 * bulk, 0.36, 0.26), M.armor, 0, 0.14, 0, J.chest);
    mesh(box(0.3 * bulk, 0.22, 0.06), M.armor, 0, 0.16, 0.13, J.chest);              // breastplate ridge
    mesh(box(0.46 * bulk, 0.05, 0.28), M.trim, 0, -0.03, 0, J.chest);                // belt
    J.neck = joint('neck', J.chest, 0, 0.33, 0);
    J.head = joint('head', J.neck, 0, 0.05, 0);
    if (helm === 'knight') {
      mesh(cyl(0.12, 0.13, 0.26, 10), M.armor, 0, 0.12, 0, J.head);
      mesh(new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.armor, 0, 0.25, 0, J.head);
      mesh(box(0.2, 0.025, 0.02), M.dark, 0, 0.15, 0.125, J.head);                  // visor slit
      mesh(box(0.025, 0.14, 0.24), M.trim, 0, 0.3, -0.01, J.head);                   // crest
    } else if (helm === 'hood') {
      mesh(new THREE.SphereGeometry(0.13, 10, 8), M.cloth, 0, 0.13, -0.01, J.head);
      mesh(new THREE.ConeGeometry(0.13, 0.2, 10), M.cloth, 0, 0.27, -0.04, J.head).rotation.x = -0.35;
      mesh(box(0.17, 0.12, 0.05), M.dark, 0, 0.11, 0.1, J.head);
    } else if (helm === 'warden') {
      mesh(cyl(0.14, 0.15, 0.3, 6), M.armor, 0, 0.14, 0, J.head);
      mesh(new THREE.ConeGeometry(0.16, 0.18, 6), M.armor, 0, 0.38, 0, J.head);
      for (const s of [-1, 1]) {   // antler-like crown horns
        const h = mesh(new THREE.ConeGeometry(0.03, 0.34, 5), M.trim, 0.12 * s, 0.4, 0, J.head);
        h.rotation.z = -0.6 * s;
      }
      mesh(box(0.22, 0.03, 0.02), M.dark, 0, 0.16, 0.145, J.head);
    }
    if (eyes) {
      const em = new THREE.MeshBasicMaterial({ color: eyes });
      for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.018, 6, 4), em, 0.045 * s, 0.155, 0.13, J.head).castShadow = false;
    }
    // arms
    for (const side of ['r', 'l']) {
      const sx = side === 'r' ? -1 : 1;
      const sh = J[side + 'Sh'] = joint(side + 'Sh', J.chest, 0.27 * bulk * sx, 0.27, 0);
      mesh(new THREE.SphereGeometry(0.1 * bulk, 8, 6), M.armor, 0.02 * sx, 0.02, 0, sh).scale.set(1.15, 0.8, 1.1);  // pauldron
      mesh(cyl(0.055 * bulk, 0.05 * bulk, 0.3), M.under, 0, -0.15, 0, sh);
      const el = J[side + 'El'] = joint(side + 'El', sh, 0, -0.3, 0);
      mesh(cyl(0.055 * bulk, 0.045 * bulk, 0.27), M.armor, 0, -0.13, 0, el);
      const hand = J[side + 'Hand'] = joint(side + 'Hand', el, 0, -0.28, 0);
      mesh(box(0.08, 0.09, 0.08), M.dark, 0, -0.02, 0, hand);
    }
    // legs
    for (const side of ['r', 'l']) {
      const sx = side === 'r' ? -1 : 1;
      const hp = J[side + 'Hip'] = joint(side + 'Hip', J.hips, 0.11 * bulk * sx, -0.05, 0);
      mesh(cyl(0.075 * bulk, 0.06 * bulk, 0.44), M.under, 0, -0.22, 0, hp);
      const kn = J[side + 'Knee'] = joint(side + 'Knee', hp, 0, -0.44, 0);
      mesh(cyl(0.065 * bulk, 0.05 * bulk, 0.42), M.armor, 0, -0.21, 0, kn);
      mesh(box(0.1 * bulk, 0.07, 0.22), M.dark, 0, -0.42, 0.04, kn);
    }
  }
  if (cape) {
    J.cape = joint('cape', J.chest, 0, 0.3, -0.14);
    const cg = new THREE.PlaneGeometry(0.46 * bulk, 0.95, 1, 4); cg.translate(0, -0.475, 0);
    mesh(cg, M.cape, 0, 0, 0, J.cape).castShadow = true;
  }
  const w = buildSword(weapon, M);
  J.rHand.add(w);
  if (shield) {
    const s = new THREE.Group(); s.position.set(0.07, -0.08, 0.02); s.rotation.set(0, Math.PI / 2, 0);
    mesh(cyl(0.26, 0.26, 0.04, 14), M.cloth, 0, 0, 0, s).rotation.x = Math.PI / 2;
    mesh(cyl(0.07, 0.07, 0.06, 10), M.trim, 0, 0, 0.03, s).rotation.x = Math.PI / 2;
    J.lHand.add(s);
  }
  // base rotation snapshot of every joint so poses are offsets from neutral
  for (const k in J) J[k].userData.base = J[k].rotation.clone();
  return { root, body, J, weapon: w, scale, height: 1.85 * scale };
}

// The Blender-built bodies: the same joints as the stand-ins, dressed in modelled armour or bare bone.
function buildArmoured(body, J, look, bulk, cols) {
  const undead = look === 'undead' || look === 'pilgrim';
  const M = charMaterials({ ...cols, rusty: undead });
  const rnd = Math.random, B = { sx: bulk, sz: bulk };
  J.hips = joint('hips', body, 0, 0.95, 0);
  addPart(J.hips, 'p_tasset', M, B);
  if (undead) addPart(J.hips, 'p_tabard', M, B);
  J.spine = joint('spine', J.hips, 0, 0.08, 0);
  addPart(J.spine, 'p_waist', M, B);
  J.chest = joint('chest', J.spine, 0, 0.22, 0);
  addPart(J.chest, look === 'undead' ? 'p_cuirass_broken' : look === 'pilgrim' ? 'p_waist' : 'p_cuirass', M, look === 'pilgrim' ? { ...B, y: 0.08, sy: 1.1 } : B);
  if (look === 'pilgrim') addPart(J.chest, 'p_tabard', M, { ...B, y: 0.3 });
  J.neck = joint('neck', J.chest, 0, 0.33, 0);
  J.head = joint('head', J.neck, 0, 0.05, 0);
  if (look === 'knight') addPart(J.head, 'p_helm', M);
  else if (look === 'warden') addPart(J.head, 'p_helm_warden', M);
  else {
    addPart(J.head, 'p_skull', M);
    addPart(J.head, look === 'pilgrim' ? 'p_hood' : 'p_helm_open', M, look === 'pilgrim' ? { sx: 1.05, sz: 1.05 } : {});
    const em = new THREE.MeshBasicMaterial({ color: 0xff7a2a });   // embers burning in the sockets
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), em); e.position.set(0.036 * s, 0.15, 0.08); J.head.add(e); }
  }
  for (const side of ['r', 'l']) {
    const sx = side === 'r' ? -1 : 1;
    const bony = look === 'pilgrim' || (look === 'undead' && rnd() < 0.4);
    const sh = J[side + 'Sh'] = joint(side + 'Sh', J.chest, 0.27 * bulk * sx, 0.27, 0);
    if (look !== 'pilgrim') addPart(sh, 'p_pauldron', M, { x: 0.02 * sx, y: 0.02, sx: bulk * 1.05, sz: bulk });
    addPart(sh, bony ? 'p_bonearm' : 'p_upperarm', M, { sx: bulk, sz: bulk, sy: bony ? 1.15 : 1 });
    const el = J[side + 'El'] = joint(side + 'El', sh, 0, -0.3, 0);
    addPart(el, bony ? 'p_bonearm' : 'p_vambrace', M, { sx: bulk, sz: bulk });
    const hand = J[side + 'Hand'] = joint(side + 'Hand', el, 0, -0.28, 0);
    addPart(hand, bony ? 'p_bonehand' : 'p_gauntlet', M);
  }
  for (const side of ['r', 'l']) {
    const sx = side === 'r' ? -1 : 1;
    const hp = J[side + 'Hip'] = joint(side + 'Hip', J.hips, 0.11 * bulk * sx, -0.05, 0);
    addPart(hp, 'p_cuisse', M, { sx: bulk, sz: bulk });
    const kn = J[side + 'Knee'] = joint(side + 'Knee', hp, 0, -0.44, 0);
    addPart(kn, look === 'pilgrim' ? 'p_boneleg' : 'p_greave', M, { sx: bulk, sz: bulk });
  }
}

// ---------- Hound (quadruped) ----------
export function buildHound(o = {}) {
  const { scale = 1 } = o;
  const fur = mat(0x2c2622, { rough: 1 }), bone = mat(0x8c8273, { rough: 0.8 }), ember = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
  const root = new THREE.Group(); const body = new THREE.Group(); body.scale.setScalar(scale); root.add(body);
  const J = {};
  J.torso = joint('torso', body, 0, 0.62, 0);
  mesh(box(0.36, 0.34, 0.95), fur, 0, 0, 0, J.torso);
  mesh(box(0.3, 0.1, 0.8), bone, 0, 0.2, -0.02, J.torso);   // exposed spine ridge
  for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(0.03, 0.14, 4), bone, 0, 0.3, -0.35 + i * 0.17, J.torso);
  J.neck = joint('neck', J.torso, 0, 0.1, 0.45);
  mesh(box(0.22, 0.22, 0.3), fur, 0, 0.02, 0.1, J.neck);
  J.head = joint('head', J.neck, 0, 0.04, 0.26);
  mesh(box(0.24, 0.2, 0.3), bone, 0, 0.03, 0.08, J.head);    // skull
  mesh(box(0.14, 0.1, 0.22), bone, 0, -0.01, 0.3, J.head);   // snout
  J.jaw = joint('jaw', J.head, 0, -0.06, 0.12);
  mesh(box(0.13, 0.05, 0.28), bone, 0, -0.02, 0.12, J.jaw);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.025, 6, 4), ember, 0.08 * s, 0.07, 0.2, J.head);
  for (const s of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(0.04, 0.14, 4), fur, 0.08 * s, 0.17, 0.0, J.head); e.rotation.x = -0.4; }
  for (const [n, x, z] of [['fl', 0.15, 0.36], ['fr', -0.15, 0.36], ['bl', 0.15, -0.36], ['br', -0.15, -0.36]]) {
    const up = J[n] = joint(n, J.torso, x, -0.1, z);
    mesh(cyl(0.06, 0.045, 0.3), fur, 0, -0.15, 0, up);
    const lo = J[n + 'K'] = joint(n + 'K', up, 0, -0.3, 0);
    mesh(cyl(0.04, 0.03, 0.26), bone, 0, -0.12, 0, lo);
    mesh(box(0.08, 0.04, 0.12), fur, 0, -0.25, 0.03, lo);
  }
  J.tail = joint('tail', J.torso, 0, 0.08, -0.48);
  const tg = cyl(0.04, 0.01, 0.5, 5); tg.translate(0, -0.25, 0);
  mesh(tg, fur, 0, 0, 0, J.tail).rotation.x = 0;
  J.tail.rotation.x = 2.3;
  for (const k in J) J[k].userData.base = J[k].rotation.clone();
  return { root, body, J, weapon: null, scale, height: 0.9 * scale };
}

// ---------- Animator ----------
const ease = t => t * t * (3 - 2 * t);
function evalClip(clip, t) {
  const keys = clip.keys;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, p0] = keys[i], [t1, p1] = keys[i + 1];
    if (t <= t1) {
      const u = clip.linear ? (t - t0) / (t1 - t0) : ease((t - t0) / (t1 - t0));
      const out = {};
      const names = new Set([...Object.keys(p0), ...Object.keys(p1)]);
      for (const n of names) {
        const a = p0[n] || p1[n], b = p1[n] || p0[n];
        out[n] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      }
      return out;
    }
  }
  return keys[keys.length - 1][1];
}

export class Animator {
  constructor(rig) {
    this.rig = rig; this.J = rig.J;
    this.clip = null; this.t = 0; this.speed = 1;
    this.blendFrom = null; this.blendT = 0; this.blendDur = 0;
    this.current = {};   // last applied pose (offsets)
    this.lift = 0;
  }
  play(clip, { blend = 0.08, speed = 1, at = 0 } = {}) {
    this.blendFrom = { ...this.current }; this.blendT = 0; this.blendDur = blend;
    this.clip = clip; this.t = at; this.speed = speed;
  }
  stop(blend = 0.15) { this.blendFrom = { ...this.current }; this.blendT = 0; this.blendDur = blend; this.clip = null; }
  // base: procedural pose (locomotion / stance) used for joints the clip does not set
  update(dt, base) {
    if (this.clip && !this.clip.loop && !this.clip.hold && this.t >= this.clip.dur) this.stop(0.15);
    let pose = base;
    if (this.clip) {
      this.t += dt * this.speed;
      const ct = this.clip.loop ? this.t % this.clip.dur : Math.min(this.t, this.clip.dur);
      const cp = evalClip(this.clip, ct);
      pose = this.clip.full ? { ...cp } : { ...base, ...cp };
      if (this.clip.legs === 'base') for (const n of ['rHip', 'lHip', 'rKnee', 'lKnee']) if (base[n]) pose[n] = base[n];
    }
    if (this.blendFrom && this.blendT < this.blendDur) {
      this.blendT += dt;
      const u = ease(Math.min(1, this.blendT / this.blendDur));
      const mixed = {};
      const names = new Set([...Object.keys(pose), ...Object.keys(this.blendFrom)]);
      for (const n of names) {
        const a = this.blendFrom[n] || [0, 0, 0], b = pose[n] || [0, 0, 0];
        mixed[n] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      }
      pose = mixed;
    }
    this.apply(pose);
  }
  get done() { return !this.clip || (!this.clip.loop && this.t >= this.clip.dur); }
  apply(pose) {
    // reset joints the pose does not mention back to neutral
    for (const n in this.J) {
      if (n === 'cape') continue;
      const j = this.J[n], b = j.userData.base, p = pose[n];
      if (p) j.rotation.set(b.x + p[0], b.y + p[1], b.z + p[2]);
      else j.rotation.copy(b);
    }
    const lift = pose.lift ? pose.lift[1] : 0;
    const fwd = pose.lift ? pose.lift[2] : 0;
    const h = this.J.hips || this.J.torso;
    h.position.y = h.userData.baseY ?? (h.userData.baseY = h.position.y);
    h.position.y = h.userData.baseY + lift; h.position.z = fwd;
    this.current = pose;
    if (this.rig.afterPose) this.rig.afterPose();
  }
}
