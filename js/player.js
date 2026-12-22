// The player: movement, the sword system, flips, special moves, the Ashen Arts, defense and healing.
import * as THREE from 'three';
import { buildHumanoid, Animator } from './rig.js';
import { dressRig } from './skin.js';
import { enableWounds } from './wounds.js';
import { CLIPS, P, humanoidLoco, gaitRate } from './anims.js';
import { RULES, yawTo, angleDiff, turnToward, flatDist, inArc, facingAttacker } from './combat.js';
import { sfx } from './audio.js';

// Attack table. Times are in clip seconds; `speed` scales the clip.
//  windows: hit windows [[start, end], ...] · combo: when the next chained attack may start · cancel: dodge/guard cancel
export const ATTACKS = {
  light1: { clip: 'light1', speed: 1.2, windows: [[0.15, 0.25]], combo: 0.3, cancel: 0.34, dmg: 22, post: 12, range: 2.5, arc: 120, cost: 12, lunge: 1.6, weight: 1, next: 'light2' },
  light2: { clip: 'light2', speed: 1.2, windows: [[0.14, 0.24]], combo: 0.3, cancel: 0.34, dmg: 22, post: 12, range: 2.5, arc: 120, cost: 12, lunge: 1.4, weight: 1, next: 'light3', pause: 'crescent' },
  light3: { clip: 'light3', speed: 1.15, windows: [[0.22, 0.32]], combo: 0.4, cancel: 0.44, dmg: 28, post: 18, range: 2.6, arc: 70, cost: 14, lunge: 1.6, weight: 1.4, next: 'light4', pause: 'crescent' },
  light4: { clip: 'light4', speed: 1.1, windows: [[0.26, 0.38]], combo: 0.6, cancel: 0.55, dmg: 34, post: 24, range: 3.1, arc: 45, cost: 16, lunge: 2.6, weight: 1.6 },
  heavy:  { clip: 'heavyRelease', speed: 1.0, windows: [[0.07, 0.17]], combo: 0.6, cancel: 0.5, dmg: 46, post: 42, range: 2.9, arc: 70, cost: 0, lunge: 1.4, weight: 2.4, armor: true, heavy: true },
  thrust: { clip: 'thrust', speed: 1.1, windows: [[0.21, 0.32]], combo: 0.5, cancel: 0.45, dmg: 30, post: 20, range: 3.4, arc: 40, cost: 15, lunge: 3.2, weight: 1.5, next: 'light2' },
  sweep:  { clip: 'sweep', speed: 1.1, windows: [[0.24, 0.38]], combo: 0.55, cancel: 0.5, dmg: 24, post: 16, range: 2.9, arc: 230, cost: 18, lunge: 0.6, weight: 1.3, next: 'light3' },
  rise:   { clip: 'rise', speed: 1.1, windows: [[0.16, 0.28]], combo: 0.45, cancel: 0.42, dmg: 26, post: 20, range: 2.6, arc: 90, cost: 14, lunge: -1.2, weight: 1.3, next: 'light3' },
  // ---- special moves ----
  riposte:  { clip: 'riposte', speed: 1.05, windows: [[0.11, 0.18], [0.3, 0.37]], combo: 0.5, cancel: 0.45, dmg: 30, post: 40, range: 2.9, arc: 150, cost: 0, lunge: 2.6, weight: 2, label: 'RIPOSTE', next: 'light3' },
  dashStab: { clip: 'thrust', speed: 1.35, windows: [[0.21, 0.33]], combo: 0.5, cancel: 0.45, dmg: 34, post: 26, range: 3.4, arc: 40, cost: 18, lunge: 7.5, weight: 1.8, iframe: [0, 0.28], label: 'DASH STAB', next: 'light2' },
  launcher: { clip: 'launch', speed: 1.0, windows: [[0.14, 0.26]], combo: 9, cancel: 0.5, dmg: 22, post: 18, range: 2.7, arc: 110, cost: 18, lunge: 0.8, weight: 1.6, launch: 8.2, label: 'LAUNCHER' },
  airSpin:  { clip: 'airSpin', speed: 1.0, windows: [[0.05, 0.22]], combo: 0.24, cancel: 9, dmg: 16, post: 10, range: 2.6, arc: 360, cost: 6, lunge: 0, weight: 1.1, air: true, juggle: 3.4, spinY: true },
  airSlam:  { clip: 'airSlam', speed: 1.0, windows: [], combo: 9, cancel: 0.6, dmg: 38, post: 34, cost: 8, lunge: 0, weight: 2.4, air: true, slam: 3.0 },
  flipSlam: { clip: 'flipSlam', speed: 1.0, windows: [[0.56, 0.66]], combo: 0.8, cancel: 0.75, dmg: 44, post: 40, range: 3.0, arc: 100, cost: 24, lunge: 4.2, weight: 2.4, iframe: [0.04, 0.44], flip: true, shock: 2.6, label: 'FLIP SLAM' },
  spinSlash:{ clip: 'spin', speed: 1.25, windows: [[0.2, 0.34]], combo: 0.42, cancel: 0.4, dmg: 28, post: 22, range: 2.8, arc: 360, cost: 12, lunge: 1.4, weight: 1.6, spinY: true, next: 'light2' },
  rollSlash:{ clip: 'rise', speed: 1.15, windows: [[0.14, 0.27]], combo: 0.42, cancel: 0.4, dmg: 30, post: 24, range: 2.9, arc: 120, cost: 6, lunge: 1.6, weight: 1.6, label: 'ROLLING SLASH', next: 'light2' },
  crescent: { clip: 'crescent', speed: 1.0, windows: [[0.32, 0.5]], combo: 0.75, cancel: 0.65, dmg: 44, post: 40, range: 3.2, arc: 270, cost: 20, lunge: 1.6, weight: 2.3, armor: true, label: 'CRESCENT CLEAVE' },
  emberSlash:{ clip: 'emberSlash', speed: 1.15, windows: [[0.13, 0.23]], combo: 0.4, cancel: 0.4, dmg: 42, post: 48, range: 2.8, arc: 130, cost: 0, lunge: 1.0, weight: 2.2, next: 'light2' },
};
const FINISHERS = [{ clip: 'finisher', hit: 0.48 }, { clip: 'finSpin', hit: 0.45 }, { clip: 'finThrust', hit: 0.42 }];

const RUN = 5.4, WALK_GUARD = 2.3, STRAFE = 3.8, GRAV = 21, PIVOT = 0.95;
const q = new THREE.Quaternion(), e3 = new THREE.Euler(), pv = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.game = game;
    this.rig = buildHumanoid({ armor: 0x6f6c68, trim: 0xb08a48, cloth: 0x2f2620, capeColor: 0x5a1f18, helm: 'knight' });
    dressRig(this.rig, 'knight', { yaw: -Math.PI / 2 });
    this.anim = new Animator(this.rig);
    this.root = this.rig.root; game.scene.add(this.root);
    this.trail = game.fx.trail(0xffe6b8);
    this.bladeBlood = game.blood.coatBlade(this.rig.weapon);
    // blows leave blood on his armour until he rests at a shrine
    if (this.rig.skin) {
      this.wounds = enableWounds(this.rig.skin.model, Object.values(this.rig.skin.bones));
      if (this.wounds && this.rig.afterPose) { const ap = this.rig.afterPose, w = this.wounds; this.rig.afterPose = () => { ap(); w.update(); }; }
    }
    this.radius = 0.42;
    this.maxHp = 200; this.maxSt = 100; this.maxPost = 100;
    this.reset(new THREE.Vector3(0, 0, 0), Math.PI);
  }

  reset(pos, yaw) {
    this.pos = pos.clone(); this.yaw = yaw; this.vel = new THREE.Vector3(); this.y = 0; this.vy = 0;
    this.hp = this.maxHp; this.st = this.maxSt; this.post = 0; this.flame = 0; this.maxFlasks = 3 + (this.bonusFlasks || 0); this.flasks = this.maxFlasks;
    this.state = 'move'; this.t = 0; this.atk = null; this.hitSet = new Set();
    this.lastStUse = -9; this.lastPostHit = -9; this.guardPressT = -9; this.buffer = null; this.bufferT = 0;
    this.charge = 0; this.phase = 0; this.alive = true; this.iframe = false; this.armor = false;
    this.finTarget = null; this.time = 0; this.lastStepPhase = 0; this.riposteT = -9; this.lastDodgePress = -9;
    this.flameHoldT = -1; this.airHits = 0; this.spin = { x: 0, y: 0, z: 0 }; this.root.visible = true;
    this.anim.stop(0);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
  }

  get guarding() { return this.state === 'guard'; }
  get airborne() { return this.y > 0.02 || this.vy > 0; }
  spend(n) {
    this.st -= n; this.lastStUse = this.time;
    // run dry and he gasps for breath (not more than once every few seconds)
    if (this.st < this.maxSt * 0.12 && this.time - (this._gasp ?? -99) > 6) { this._gasp = this.time; sfx.breathless(); }
  }
  canAct() { return this.st > 0; }

  setState(s, clip = null, opts = {}) {
    this.state = s; this.t = 0;
    if (clip) this.anim.play(CLIPS[clip], opts);
    this.trail.active = false; this.iframe = false; this.armor = false; this.spin.x = this.spin.y = this.spin.z = 0;
  }

  // ---------- per frame ----------
  update(dt, inp) {
    this.time += dt; this.t += dt;
    const g = this.game;
    if (this.state !== 'dead') this.regen(dt);
    for (const a of ['attack', 'stab', 'dodge', 'heal', 'swipeUp', 'swipeDown']) if (inp.pressed[a]) { this.buffer = a; this.bufferT = 0.32; this.dodgeDir = null; this.rollStrike = false; }
    // screen swipes are dodges in that direction; swiping forward rolls into a slash
    const SW = { swipeBack: { x: 0, y: -1 }, swipeLeft: { x: -1, y: 0 }, swipeRight: { x: 1, y: 0 }, swipeFwd: { x: 0, y: 1 } };
    for (const k in SW) if (inp.pressed[k]) {
      this.buffer = 'dodge'; this.bufferT = 0.32; this.dodgeDir = SW[k]; this.rollStrike = k === 'swipeFwd';
      if (k === 'swipeBack') { this.doubleDodge = this.time - this.lastDodgePress < 0.35; this.lastDodgePress = this.time; }
    }
    if (inp.pressed.attack && this.state === 'attack') this.pressCt = this.t * this.atk.speed;
    this.bufferT -= dt; if (this.bufferT <= 0) this.buffer = null;
    if (inp.pressed.guard) this.guardPressT = this.time;
    if (inp.pressed.dodge) { this.doubleDodge = this.time - this.lastDodgePress < 0.3; this.lastDodgePress = this.time; }
    this.handleFlameButton(inp, dt);

    const mv = this.moveVector(inp);
    switch (this.state) {
      case 'move': this.stMove(dt, inp, mv); break;
      case 'guard': this.stGuard(dt, inp, mv); break;
      case 'charge': this.stCharge(dt, inp, mv); break;
      case 'attack': this.stAttack(dt, inp, mv); break;
      case 'dodge': this.stDodge(dt, inp, mv); break;
      case 'flip': this.stFlip(dt, inp, mv); break;
      case 'air': this.stAir(dt, inp, mv); break;
      case 'hurt': this.brake(dt, 6); this.animOnly(dt); if (this.t > 0.38) this.setState('move'); break;
      case 'stagger': this.brake(dt, 6); this.animOnly(dt); if (this.t > 1.0) this.setState('move'); break;
      case 'heal': this.stHeal(dt, inp, mv); break;
      case 'ember': this.stEmber(dt); break;
      case 'cyclone': this.stCyclone(dt, inp, mv); break;
      case 'finisher': this.stFinisher(dt); break;
      case 'dead': this.brake(dt, 6); this.animOnly(dt); break;
      case 'cutscene': this.locomote(dt, { x: 0, z: 0, mag: 0 }, 0); break;
    }
    // vertical motion
    if (this.airborne) {
      const hang = this.state === 'air' || (this.state === 'attack' && this.atk?.air && this.atk !== ATTACKS.airSlam) ? 0.55 : 1;
      this.vy -= GRAV * hang * dt; this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; const v = this.vy; this.vy = 0; this.onLand(v); }
    }
    // integrate
    this.pos.addScaledVector(this.vel, dt);
    if (this.state !== 'flip' || this.flipKind !== 'vault') g.world.clamp(this.pos, this.radius);
    else g.world.clamp(this.pos, 0.1);
    if (!this.airborne && this.state !== 'flip') for (const e of g.enemies) if (e.alive && e.solid && (e.y || 0) < 1) {
      const ep = e.near(this.pos), dx = this.pos.x - ep.x, dz = this.pos.z - ep.z, d = Math.hypot(dx, dz), m = this.radius + e.radius;
      if (d < m && d > 0.001) { const push = (m - d); this.pos.x += dx / d * push * 0.7; this.pos.z += dz / d * push * 0.7; e.pos.x -= dx / d * push * 0.3; e.pos.z -= dz / d * push * 0.3; }
    }
    this.root.position.set(this.pos.x, this.y, this.pos.z); this.root.rotation.y = this.yaw;
    // a bloody blade drips now and then (and slowly dries)
    const bb = this.bladeBlood?.uBlood;
    if (bb && bb.value > 0.25 && this.trail._tip && Math.random() < dt * (0.6 + bb.value * 2.2)) this.game.blood.emit(this.trail._tip.clone().lerp(this.trail._base, 0.15), new THREE.Vector3(0, -0.4, 0), 0.025 + Math.random() * 0.015);
    if (bb) bb.value = Math.max(0, bb.value - dt * 0.004);
    this.applySpin();
    this.updateCape(dt);
    this.trail._base = this.rig.weapon.userData.base.getWorldPosition(this.trail._base || new THREE.Vector3());
    // which way the blade is travelling (for hit reactions that follow the cut)
    const tip = this.rig.weapon.userData.tip.getWorldPosition(this._tipNow || (this._tipNow = new THREE.Vector3()));
    (this._sweep ||= new THREE.Vector3()).subVectors(tip, this.trail._tip || tip).setY(0);
    this.trail._tip = (this.trail._tip || new THREE.Vector3()).copy(tip);
  }

  // flips and spins rotate the whole body around the hips, not the feet
  applySpin() {
    const b = this.rig.body, s = this.spin;
    e3.set(s.x, s.y, s.z, 'YXZ'); q.setFromEuler(e3);
    b.quaternion.copy(q);
    pv.set(0, PIVOT, 0).applyQuaternion(q);
    b.position.set(-pv.x, PIVOT - pv.y, -pv.z);
  }

  onLand(vy) {
    if (this.state === 'attack' && this.atk === ATTACKS.airSlam) return this.slamImpact();
    if (this.state === 'air') { this.setState('move'); this.anim.stop(0.12); sfx.step(true); }
  }

  regen(dt) {
    if (this.time - this.lastStUse > RULES.staminaDelay && !['dodge', 'attack', 'flip', 'cyclone'].includes(this.state)) {
      const r = RULES.staminaRegen * (this.state === 'guard' ? 0.45 : 1);
      this.st = Math.min(this.maxSt, this.st + r * dt);
    }
    if (this.time - this.lastPostHit > 1.2) this.post = Math.max(0, this.post - (this.state === 'guard' ? 14 : 24) * dt);
  }

  moveVector(inp) {
    const m = inp.move, cy = this.game.camYaw;
    const fx = -Math.sin(cy), fz = -Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
    const x = fx * m.y - rx * m.x, z = fz * m.y - rz * m.x;
    return { x, z, mag: Math.min(1, Math.hypot(m.x, m.y)), raw: m };
  }

  locomote(dt, mv, speed, { face = true, strafe = false } = {}) {
    const target = this.game.lockTarget;
    const tv = new THREE.Vector3(mv.x, 0, mv.z);
    if (tv.lengthSq() > 0.0001) tv.normalize();
    // keep the stick pushed all the way, away from a fight, and he breaks into a sprint
    const full = this.state === 'move' && mv.mag > 0.9 && !target && speed >= RUN;
    if (full) { if ((this._calmT = (this._calmT || 0) - dt) <= 0) { this._calmT = 0.3; this._calm = !this.game.enemies.some(e => e.alive && e.aggro && flatDist(e.pos, this.pos) < 10); } }
    this.runT = full && this._calm ? (this.runT || 0) + dt : 0;
    const sprint = 1 + 0.32 * THREE.MathUtils.smoothstep(this.runT, 0.9, 1.8);
    tv.multiplyScalar(speed * mv.mag * sprint);
    const k = 1 - Math.exp(-dt * 14);
    this.vel.x += (tv.x - this.vel.x) * k; this.vel.z += (tv.z - this.vel.z) * k;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let strafeDir = null;
    if (strafe && target) {
      this.yaw = turnToward(this.yaw, yawTo(this.pos, target.pos), dt * 12);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      if (sp > 0.1) strafeDir = { z: (this.vel.x * fx + this.vel.z * fz) / sp, x: (this.vel.x * fz - this.vel.z * fx) / sp };
    } else if (face && sp > 0.3) this.yaw = turnToward(this.yaw, Math.atan2(this.vel.x, this.vel.z), dt * 13);
    const s01 = Math.min(1, sp / RUN), sprintLean = Math.max(0, sp - RUN) * 0.06;
    this.phase += dt * gaitRate(sp, RUN);
    if (sp > 1 && Math.floor(this.phase / Math.PI) !== this.lastStepPhase) { this.lastStepPhase = Math.floor(this.phase / Math.PI); sfx.step(false, sp);
      if (sp > 3.6) { const f = this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 0.25, 0.05, Math.cos(this.yaw) * 0.25)); for (let k = 0; k < 3; k++) this.game.fx.dust.emit(f, new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.35, (Math.random() - 0.5) * 0.8), new THREE.Color(0.3, 0.28, 0.26).multiplyScalar(0.8 + Math.random() * 0.4), 0.5 + Math.random() * 0.4, 1.2, 2.5); } }
    const stance = this.state === 'guard' ? P.block : P.ready;
    this.locoPose = humanoidLoco(this.phase, s01, stance, strafeDir, this.time);
    // body language: lean into a start, rock back on a stop, bank into turns
    const acc = (sp - (this._lastSp ?? sp)) / Math.max(dt, 1e-3); this._lastSp = sp;
    let dy = this.yaw - (this._lastYaw ?? this.yaw); dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this._lastYaw = this.yaw;
    const kl = 1 - Math.exp(-dt * 8);
    this._lean = (this._lean || 0) + (THREE.MathUtils.clamp(acc * 0.02, -0.22, 0.18) - (this._lean || 0)) * kl;
    this._bank = (this._bank || 0) + (THREE.MathUtils.clamp(-dy / Math.max(dt, 1e-3) * 0.025 * s01, -0.2, 0.2) - (this._bank || 0)) * kl;
    const L = this.locoPose;
    L.chest = [(L.chest?.[0] || 0) + this._lean + sprintLean, L.chest?.[1] || 0, (L.chest?.[2] || 0) + this._bank * 0.5];
    L.hips = [(L.hips?.[0] || 0) + this._lean * 0.4, L.hips?.[1] || 0, (L.hips?.[2] || 0) + this._bank];
    if (this.state === 'guard') Object.assign(this.locoPose, { rSh: P.block.rSh, rEl: P.block.rEl, rHand: P.block.rHand, lSh: P.block.lSh, lEl: P.block.lEl });
    this.anim.update(dt, this.locoPose);
  }
  animOnly(dt) { this.anim.update(dt, this.locoPose || P.ready); }
  brake(dt, k = 10) { const f = Math.exp(-dt * k); this.vel.x *= f; this.vel.z *= f; }
  target(maxD = 5) { return this.game.lockTarget || this.game.nearestEnemy(this.pos, maxD, this.yaw, 100); }

  // ---------- states ----------
  stMove(dt, inp, mv) {
    const locked = !!this.game.lockTarget;
    this.locomote(dt, mv, locked ? STRAFE + (mv.mag > 0.95 ? 0.8 : 0) : RUN, { strafe: locked });
    if (inp.held.guard) { this.setState('guard', 'block', { blend: 0.08 }); return; }
    this.tryActions(inp, mv);
  }

  tryActions(inp, mv) {
    const b = this.buffer;
    if (!b) { if (inp.held.attack && this.state === 'move') return this.beginCharge(); return false; }
    this.buffer = null;
    if (b === 'dodge' && this.canAct()) return this.beginDodge(mv), true;
    if (b === 'attack' && this.canAct()) return this.beginChargeOrAttack(inp, mv), true;
    if (b === 'stab' && this.canAct()) return this.beginAttack('thrust', mv), true;
    if (b === 'swipeUp' && this.canAct()) return this.swipeUpMove(mv), true;
    if (b === 'swipeDown' && this.canAct()) return this.beginAttack('flipSlam', mv), true;
    if (b === 'heal') { if (this.flasks > 0) return this.beginHeal(), true; this.game.hud.toast('No flasks left'); }
    return false;
  }

  swipeUpMove(mv) {
    // close to an enemy that can be thrown: launcher. Otherwise: dash-stab.
    const t = this.target(9);
    if (t && flatDist(t.pos, this.pos) < 3.2 + t.radius && t.launchable) return this.beginAttack('launcher', mv);
    return this.beginAttack('dashStab', mv);
  }

  beginChargeOrAttack(inp, mv, fromCombo = null) {
    const fin = this.findFinisherTarget();
    if (fin) return this.beginFinisher(fin);
    if (this.time - this.riposteT < 0.7) { this.riposteT = -9; return this.beginAttack('riposte', mv); }
    if (fromCombo) return this.beginAttack(fromCombo, mv);
    this.pendingMv = mv;
    if (inp.held.attack) return this.beginCharge();
    return this.beginAttack(this.pickOpener(mv), mv);
  }
  beginCharge() { this.setState('charge', 'heavyCharge', { blend: 0.08 }); this.charge = 0; this.pendingMv = this.pendingMv || { x: 0, z: 0, mag: 0, raw: { x: 0, y: 0 } }; }

  pickOpener(mv) {
    const target = this.game.lockTarget;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (target && mv.mag > 0.5) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      const fwd = (mv.x * fx + mv.z * fz) / mv.mag, side = (mv.x * fz - mv.z * fx) / mv.mag;
      if (fwd > 0.6) return 'thrust';
      if (fwd < -0.6) return 'rise';
      if (Math.abs(side) > 0.5) return 'sweep';
    }
    if (!target && sp > RUN * 0.8) return 'thrust';
    return 'light1';
  }

  stCharge(dt, inp, mv) {
    this.brake(dt, 12); this.animOnly(dt);
    this.charge += dt;
    if (this.charge > 0.22 && !this._chargeFx) { this._chargeFx = true; sfx.swing(0.5); }
    if (this.charge > 0.25) this.game.fx.emberRise(this.trail._tip, 1);
    if (this.game.lockTarget) this.yaw = turnToward(this.yaw, yawTo(this.pos, this.game.lockTarget.pos), dt * 8);
    else if (mv.mag > 0.3) this.yaw = turnToward(this.yaw, Math.atan2(mv.x, mv.z), dt * 6);
    if (inp.pressed.dodge || this.buffer === 'dodge') { this._chargeFx = false; this.buffer = null; return this.beginDodge(mv); }
    if (this.buffer === 'swipeUp' || this.buffer === 'swipeDown') { this._chargeFx = false; const b = this.buffer; this.buffer = null; return b === 'swipeUp' ? this.swipeUpMove(mv) : this.beginAttack('flipSlam', mv); }
    if (this.time - this.riposteT < 0.7) { this._chargeFx = false; this.riposteT = -9; return this.beginAttack('riposte', mv); }
    if (!inp.held.attack || this.charge >= 1.1) {
      this._chargeFx = false;
      if (this.charge < 0.2) return this.beginAttack(this.pickOpener(this.pendingMv || mv), this.pendingMv || mv);
      const c = Math.min(1, (this.charge - 0.2) / 0.8);
      this.beginAttack('heavy', mv, { dmgMul: 1 + c * 0.7, postMul: 1 + c * 0.5 });
    }
  }

  beginAttack(name, mv, mods = {}) {
    const a = ATTACKS[name];
    this.atk = { ...a, name, dmg: a.dmg * (mods.dmgMul || 1), post: a.post * (mods.postMul || 1) };
    this.atk.windows = a.windows;
    this.spend(a.cost);
    const air = this.airborne;
    this.setState('attack', a.clip, { blend: name === 'heavy' ? 0.02 : 0.06, speed: a.speed });
    this.hitSet.clear(); this.swung = false; this.pendingMv = null; this.pressCt = -1; this.winIdx = -1; this.launched = null; this.flipped = false;
    if (a.label) this.game.hud.moveName(a.label);
    const tgt = this.target(name === 'dashStab' ? 9 : 4.5);
    if (tgt) this.yaw = yawTo(this.pos, tgt.pos);
    else if (mv && mv.mag > 0.3) this.yaw = Math.atan2(mv.x, mv.z);
    this.aimTarget = tgt;
    if (a.air && air) this.vy = Math.max(this.vy, name === 'airSlam' ? -2 : 2.6);
    if (name === 'airSlam') this.vy = -4;
    if (a.flip) { this.vy = 6.8; this.y = 0.01; sfx.dodge(); }
    if (name === 'dashStab') sfx.dodge();
  }

  stAttack(dt, inp, mv) {
    const a = this.atk, ct = this.t * a.speed;
    this.animOnly(dt);
    const lastWin = a.windows.length ? a.windows[a.windows.length - 1] : [0.3, 0.3];
    // lunge toward the target
    if (ct < lastWin[1] && a.lunge) {
      let step = a.lunge / (lastWin[1] / a.speed);
      const tgt = this.aimTarget;
      if (tgt && step > 0) { const d = flatDist(this.pos, tgt.pos) - (tgt.radius + this.radius + 0.5); step = Math.max(0, Math.min(step, d / (lastWin[1] / a.speed))); }
      this.vel.set(Math.sin(this.yaw) * step, 0, Math.cos(this.yaw) * step);
      if (tgt && ct < a.windows[0]?.[0]) this.yaw = turnToward(this.yaw, yawTo(this.pos, tgt.pos), dt * 6);
    } else if (!this.airborne) this.brake(dt, 14); else this.brake(dt, 4);
    this.armor = !!a.armor && ct < lastWin[1] + 0.1;
    this.iframe = !!a.iframe && ct >= a.iframe[0] && ct <= a.iframe[1];
    // whole-body motion for spins and flips
    if (a.spinY) { const w = a.windows[0]; const u = THREE.MathUtils.clamp((ct - (w[0] - 0.12)) / (w[1] - w[0] + 0.12), 0, 1); this.spin.y = -u * Math.PI * 2; }
    if (a.flip) { const u = THREE.MathUtils.clamp((ct - 0.06) / 0.44, 0, 1); this.spin.x = u * Math.PI * 2; }
    if (a.name === 'launcher' && this.launched && !this.flipped && ct > 0.2) { this.flipped = true; this.vy = 8.0; this.y = 0.01; }
    // swings
    const wi = a.windows.findIndex(w => ct >= w[0] - 0.05 && ct <= w[1] + 0.03);
    this.trail.active = wi >= 0;
    if (wi >= 0 && wi !== this.winIdx) { this.winIdx = wi; this.hitSet.clear(); sfx.swing(a.weight); }
    if (wi >= 0) { const w = a.windows[wi]; if (ct >= w[0] && ct <= w[1]) this.checkHits(a); }
    // air: after an aerial move, keep falling in the air state
    if (a.air && a.name !== 'airSlam' && ct >= a.combo) {
      if (this.buffer === 'attack' || this.buffer === 'swipeDown') { const b = this.buffer; this.buffer = null; this.airHits++; return this.beginAttack(this.airHits >= 3 || b === 'swipeDown' ? 'airSlam' : 'airSpin', mv); }
      if (ct >= CLIPS[a.clip].dur) { if (this.airborne) this.setState('air', 'airIdle', { blend: 0.1 }); else { this.setState('move'); this.anim.stop(0.15); } }
      return;
    }
    if (a.name === 'launcher' && this.airborne && ct >= 0.34) {
      if (this.buffer === 'attack') { this.buffer = null; this.airHits = 1; return this.beginAttack('airSpin', mv); }
      if (ct >= CLIPS[a.clip].dur) { this.setState('air', 'airIdle', { blend: 0.1 }); return; }
      return;
    }
    if (a.name === 'airSlam') { if (!this.airborne) this.slamImpact(); return; }   // resolved on landing
    // chains: normal combo, or a pause combo if the player waited before pressing again
    if (ct >= a.combo && this.buffer === 'attack' && this.canAct()) {
      this.buffer = null;
      const paused = a.pause && this.pressCt >= a.combo + 0.16;
      if (paused) return this.beginAttack(a.pause, mv);
      if (a.next) return this.beginChargeOrAttack(inp, mv, a.next);
    }
    if (ct >= a.combo && this.buffer === 'stab' && this.canAct()) { this.buffer = null; return this.beginAttack('thrust', mv); }   // stab anywhere in a combo
    if (ct >= a.cancel && this.buffer === 'dodge' && this.canAct()) { this.buffer = null; return this.beginDodge(mv); }
    if (ct >= a.cancel && (this.buffer === 'swipeUp' || this.buffer === 'swipeDown') && this.canAct()) { const b = this.buffer; this.buffer = null; return b === 'swipeUp' ? this.swipeUpMove(mv) : this.beginAttack('flipSlam', mv); }
    if (ct >= a.cancel && inp.held.guard) { this.setState('guard', 'block', { blend: 0.08 }); return; }
    if (a.flip && ct >= 0.56 && !this.shocked && a.shock) { this.shocked = true; this.groundShock(a, a.shock); }
    // attacks that can branch into a pause combo linger a moment, unless the player starts moving
    const baseEnd = CLIPS[a.clip].dur * 0.92;
    const end = a.pause && !(mv && mv.mag > 0.5) ? Math.max(baseEnd, a.combo + 0.62) : baseEnd;
    if (ct >= end && !this.airborne) { this.shocked = false; this.setState('move'); this.anim.stop(0.18); }
  }

  stAir(dt, inp, mv) {
    this.animOnly(dt); this.brake(dt, 3);
    if (!this.airborne) { this.setState('move'); this.anim.stop(0.12); return; }
    if (mv.mag > 0.2) { this.vel.x += mv.x * dt * 6; this.vel.z += mv.z * dt * 6; }
    if (this.buffer === 'attack' || this.buffer === 'swipeDown') { const b = this.buffer; this.buffer = null; this.airHits++; return this.beginAttack(this.airHits >= 3 || b === 'swipeDown' ? 'airSlam' : 'airSpin', mv); }
    if (this.buffer === 'dodge') { this.buffer = null; this.airHits = 9; this.beginAttack('airSlam', mv); }
  }

  slamImpact() {
    const g = this.game, a = this.atk;
    sfx.slam(); g.fx.ring(this.pos, a.slam + 1, 0.45, 0xffa040); g.fx.ashBurst(this.pos.clone().setY(0.2), 50, undefined, 5); g.fx.addShake(0.7); g.hitstop(0.08);
    for (const e of g.enemies) if (e.alive && e.hittable && flatDist(e.near(this.pos), this.pos) < a.slam + e.radius && (e.y || 0) < 3.5) {
      const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
      const res = e.receive({ from: this, dmg: a.dmg, post: a.post, dir, weight: 2.4, heavy: true, knock: 3, slamDown: true, unblockable: true });
      if (res === 'broken') g.onPostureBreak(e);
      this.flame = Math.min(100, this.flame + 6);
    }
    this.airHits = 0;
    this.setState('attack', null); this.t = 0.3 / a.speed;   // stay in the slam recovery briefly
    this.atk = { ...ATTACKS.heavy, name: 'slamRecover', windows: [], combo: 0.45, cancel: 0.4, lunge: 0, clip: 'airSlam' };
  }

  groundShock(a, r) {
    const g = this.game;
    g.fx.ring(this.pos, r + 1, 0.4, 0xffa040); g.fx.ashBurst(this.pos.clone().setY(0.2), 30, undefined, 4); g.fx.addShake(0.5); sfx.slam();
  }

  checkHits(a) {
    const g = this.game;
    // barrels and crates in the swing splinter
    for (const b of g.world.breakables || []) {
      if (b.broken || Math.abs(b.x - this.pos.x) > 4 || Math.abs(b.z - this.pos.z) > 4) continue;
      if (!inArc(this.pos, this.yaw, new THREE.Vector3(b.x, 0, b.z), a.range + 0.2, a.arc, b.r)) continue;
      g.world.smash(b, new THREE.Vector3(b.x - this.pos.x, 0, b.z - this.pos.z).normalize(), g); sfx.thud(); sfx.block();
    }
    for (const e of g.enemies) {
      if (!e.alive || this.hitSet.has(e) || !e.hittable) continue;
      if (Math.abs((e.y || 0) - this.y) > (a.air ? 2.2 : 1.6)) continue;
      if (!inArc(this.pos, this.yaw, e.near(this.pos), a.range * (e.reachBonus || 1), a.arc, e.radius)) continue;
      this.hitSet.add(e);
      const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
      const back = !facingAttacker(e, this.pos);
      const mul = back ? 1.35 : 1;
      const hit = { from: this, dmg: a.dmg * mul, post: a.post * mul, dir, weight: a.weight, heavy: !!a.heavy || a.name === 'crescent' || a.name === 'flipSlam', juggle: a.juggle, stab: a.clip === 'thrust', spin: !!a.spinY || a.arc >= 230, sweep: this._sweep && this._sweep.lengthSq() > 1e-4 ? this._sweep.clone().normalize() : null };
      if (a.launch) hit.launch = a.launch;
      const res = e.receive(hit);
      const hp = e.hitPoint();
      if (res === 'blocked') {
        g.fx.sparkBurst(hp, dir.clone().negate(), 16); sfx.block(); g.hitstop(0.05); g.fx.addShake(0.25);
        if (!hit.heavy && !a.air) { this.setState('hurt', 'blockHit', { blend: 0.04 }); this.vel.set(-dir.x * 2.5, 0, -dir.z * 2.5); this.spend(8); }
      } else if (res === 'hit' || res === 'broken' || res === 'killed' || res === 'launched') {
        if (res === 'launched') this.launched = e;
        if (back && !this._backToast) { this._backToast = true; g.hud.moveName('BACKSTAB'); setTimeout(() => this._backToast = false, 1500); }
        g.fx.ashBurst(hp, 8 + a.weight * 5); g.fx.sparkBurst(hp, dir, 4, new THREE.Color(1, 0.5, 0.2), 4);
        // blood: thrown along the cut; a stab punches through and sprays out of the far side
        const stab = a.clip === 'thrust';
        const sd = stab ? dir.clone() : new THREE.Vector3(dir.x + Math.cos(this.yaw) * 0.8 * (a.name === 'light2' ? -1 : 1), 0, dir.z - Math.sin(this.yaw) * 0.8 * (a.name === 'light2' ? -1 : 1)).normalize();
        if (e.molten) {   // the slag beast bleeds fire: molten sparks and embers, and the blade only blackens a little
          g.fx.sparkBurst(hp, sd, 22 + a.weight * 8, new THREE.Color(1.4, 0.55, 0.12), 7); g.fx.emberRise(hp, 6); g.fx.flash(hp, 1.4, 0.14, 0xff7a2a);
        } else {
          g.blood.spray(stab ? hp.clone().addScaledVector(dir, 0.25) : hp, sd, a.weight * (stab ? 1.3 : 1));
          if (stab) g.blood.spray(hp.clone().addScaledVector(dir, -0.15), dir.clone().negate(), 0.35);
          this.bladeBlood.uBlood.value = Math.min(1, this.bladeBlood.uBlood.value + 0.09 * a.weight);
        }
        e.wound?.(this.trail._tip ? this.trail._tip.clone().lerp(this.trail._base, 0.35) : hp, dir, a.weight, stab);   // where the blade crossed the body
        sfx.hitFlesh(a.weight);
        g.hitstop(0.045 + a.weight * 0.025); g.fx.addShake(0.18 + a.weight * 0.12);
        this.flame = Math.min(100, this.flame + 5 + a.weight * 2);
        if (res === 'broken') this.game.onPostureBreak(e);
        // the killing blow lands with weight: a longer pause and a breath of slow motion
        if (res === 'killed') { g.hitstop(0.09 + a.weight * 0.02); g.slowmo(0.45, 0.22); g.fx.addShake(0.35); }
      }
    }
  }

  // ---------- guard and parry ----------
  stGuard(dt, inp, mv) {
    const locked = !!this.game.lockTarget;
    this.locomote(dt, mv, WALK_GUARD, { strafe: locked, face: !locked });
    if (!inp.held.guard) { this.setState('move'); this.anim.stop(0.12); return; }
    if (this.buffer === 'attack' && this.canAct()) { this.buffer = null; return this.beginChargeOrAttack(inp, mv); }
    if (this.buffer === 'dodge' && this.canAct()) { this.buffer = null; return this.beginDodge(mv); }
    if (inp.pressed.guard) this.anim.play(CLIPS.parry, { blend: 0.02 });
  }

  // ---------- dodge, flips and the vault ----------
  beginDodge(mv) {
    if (this.dodgeDir) { mv = this.moveVector({ move: this.dodgeDir }); this.dodgeDir = null; }
    this.strikeAfter = this.rollStrike; this.rollStrike = false;
    const t = this.game.lockTarget;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let fwd = 0, side = 0;
    if (mv.mag > 0.2) { fwd = (mv.x * fx + mv.z * fz) / mv.mag; side = (mv.x * fz - mv.z * fx) / mv.mag; }
    if (t && mv.mag > 0.2 && !this.strikeAfter) {
      const d = flatDist(this.pos, t.pos);
      if (fwd > 0.7 && d < 3.4 + t.radius) return this.beginFlip('vault', t);
      if (Math.abs(side) > 0.65) return this.beginFlip('side', null, Math.sign(side));
    }
    this.spend(20);
    const dir = mv.mag > 0.2 ? Math.atan2(mv.x, mv.z) : this.yaw + Math.PI;
    this.dodgeYaw = dir; this.setState('dodge', 'roll', { blend: 0.04 });
    if (this.strikeAfter) this.game.hud.moveName('ROLLING SLASH');
    if (!t) this.yaw = dir;
    sfx.dodge();
  }
  stDodge(dt, inp, mv) {
    const u = this.t / 0.5;
    if (this.doubleDodge && this.t < 0.3) { this.doubleDodge = false; this.st += 20; return this.beginFlip('back'); }
    if (this.strikeAfter && this.t >= 0.36) { this.strikeAfter = false; this.spin.x = this.spin.z = 0; return this.beginAttack('rollSlash', mv); }
    this.iframe = this.t >= RULES.dodgeIFrames[0] && this.t <= RULES.dodgeIFrames[1];
    const sp = u < 0.75 ? 9.2 * (1 - u * 0.6) : 2;
    this.vel.set(Math.sin(this.dodgeYaw) * sp, 0, Math.cos(this.dodgeYaw) * sp);
    this.animOnly(dt);
    // the roll spins forward relative to its own direction
    const rel = angleDiff(this.yaw, this.dodgeYaw), uu = Math.min(1, u);
    this.spin.x = Math.cos(rel) * uu * Math.PI * 2; this.spin.z = -Math.sin(rel) * uu * Math.PI * 2;
    if (this.t > 0.3) this.counterWindow(mv);
    if (this.state !== 'dodge') return;
    if (this.t >= 0.52) { this.setState('move'); this.anim.stop(0.12); }
  }
  counterWindow(mv) {   // attack out of a dodge or flip: spinning slash
    if (this.buffer === 'attack' && this.canAct()) { this.buffer = null; this.spin.x = this.spin.z = 0; this.beginAttack('spinSlash', mv); }
  }

  beginFlip(kind, target = null, sideSign = 1) {
    this.spend(kind === 'vault' ? 16 : 20);
    this.flipKind = kind; this.flipSide = sideSign; this.setState('flip', 'flip', { blend: 0.04 });
    this.flipStart = this.pos.clone(); this.vy = 0; sfx.dodge();
    if (kind === 'vault') {
      const dx = target.pos.x - this.pos.x, dz = target.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      this.flipEnd = new THREE.Vector3(target.pos.x + dx / d * (target.radius + 1.3), 0, target.pos.z + dz / d * (target.radius + 1.3));
      this.flipH = Math.min(4.2, target.rig.height + 0.6); this.flipDur = 0.62; this.flipTarget = target;
      this.yaw = Math.atan2(dx, dz); this.game.hud.moveName('VAULT');
    } else if (kind === 'back') {
      this.flipDur = 0.55; this.flipH = 1.3; this.game.hud.moveName('BACKFLIP');
      const t = this.game.lockTarget; if (t) this.yaw = yawTo(this.pos, t.pos);
    } else { this.flipDur = 0.5; this.flipH = 0.9; }
  }
  stFlip(dt, inp, mv) {
    const u = Math.min(1, this.t / this.flipDur);
    this.animOnly(dt);
    this.iframe = u > 0.04 && u < 0.85;
    this.y = Math.sin(u * Math.PI) * this.flipH;
    if (this.flipKind === 'vault') {
      const p = this.flipStart.clone().lerp(this.flipEnd, THREE.MathUtils.smoothstep(u, 0, 1));
      this.vel.set((p.x - this.pos.x) / Math.max(dt, 1e-4), 0, (p.z - this.pos.z) / Math.max(dt, 1e-4));
      this.spin.x = u * Math.PI * 2;
      if (u > 0.55 && this.flipTarget?.alive) this.yaw = turnToward(this.yaw, yawTo(this.pos, this.flipTarget.pos), dt * 14);
    } else if (this.flipKind === 'back') {
      const sp = 9 * (1 - u * 0.7); this.vel.set(-Math.sin(this.yaw) * sp, 0, -Math.cos(this.yaw) * sp);
      this.spin.x = -u * Math.PI * 2;
    } else {
      const sp = 9 * (1 - u * 0.6), sx = Math.cos(this.yaw) * this.flipSide, sz = -Math.sin(this.yaw) * this.flipSide;
      this.vel.set(sx * sp, 0, sz * sp);
      this.spin.z = -this.flipSide * u * Math.PI * 2;
      const t = this.game.lockTarget; if (t) this.yaw = turnToward(this.yaw, yawTo(this.pos, t.pos), dt * 10);
    }
    if (u > 0.6) this.counterWindow(mv);
    if (this.state !== 'flip') { this.y = 0; return; }
    if (u >= 1) { this.y = 0; this.vel.multiplyScalar(0.2); this.setState('move'); this.anim.stop(0.12); sfx.step(true); }
  }

  // ---------- heal ----------
  beginHeal() { this.flasks--; this.setState('heal', 'drink', { blend: 0.1 }); this.healed = false; }
  stHeal(dt, inp, mv) {
    this.locomote(dt, mv, 1.4, { face: true });
    if (!this.healed && this.t > 0.45) { this.healed = true; this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.45); sfx.heal(); this.game.fx.emberRise(this.pos, 20); }
    if (this.t > 1.0) { this.setState('move'); this.anim.stop(0.15); }
  }

  // ---------- Ashen Arts (FLAME button: tap = Ember Step, hold = Cinder Cyclone) ----------
  handleFlameButton(inp, dt) {
    if (inp.pressed.flame) this.flameHoldT = 0;
    if (this.flameHoldT >= 0 && inp.held.flame) {
      this.flameHoldT += Math.max(dt, 1 / 120);
      if (this.flameHoldT > 0.32) { this.flameHoldT = -1; this.tryArt('cyclone'); }
    }
    if (inp.released.flame && this.flameHoldT >= 0) { this.flameHoldT = -1; this.tryArt('ember'); }
    if (this.pendingArt) { this.pendingArtT -= dt; if (this.pendingArtT <= 0) this.pendingArt = null; else this.tryArt(this.pendingArt); }
  }
  tryArt(kind) {
    const ok = ['move', 'guard', 'attack', 'charge', 'dodge', 'flip'].includes(this.state) && !this.airborne
      && !(this.state === 'attack' && this.t * this.atk.speed < (this.atk.windows[0]?.[1] ?? 0));   // not mid-swing
    if (!ok) { if (this.pendingArt !== kind) { this.pendingArt = kind; this.pendingArtT = 0.5; } return; }
    this.pendingArt = null;
    const need = kind === 'cyclone' ? 100 : 50;
    if (this.flame < need) { this.game.hud.toast(kind === 'cyclone' ? 'Cinder Cyclone needs a full Flame' : 'Ember Step needs half the Flame'); return; }
    this.flame -= need;
    if (kind === 'ember') this.beginEmber(); else this.beginCyclone();
  }
  beginEmber() {
    this.setState('ember'); this.iframe = true; this.emberTarget = this.target(10);
    this.game.fx.ashBurst(this.pos.clone().setY(1), 30, new THREE.Color(1, 0.45, 0.15), 3); sfx.flame();
    this.root.visible = false; this.emberDone = false; this.game.hud.moveName('EMBER STEP');
  }
  stEmber(dt) {
    this.iframe = true; this.brake(dt, 20); this.animOnly(dt);
    for (let i = 0; i < 3; i++) this.game.fx.emberRise(this.pos, 1);
    if (!this.emberDone && this.t > 0.16) {
      this.emberDone = true;
      const t = this.emberTarget;
      const spot = t && t.alive && t.emberSpot ? t.emberSpot(this) : null;
      if (spot) { this.pos.set(spot.x, 0, spot.z); this.yaw = spot.yaw; }
      else if (t && t.alive) {   // reappear behind the target, facing its back
        const bx = -Math.sin(t.yaw), bz = -Math.cos(t.yaw), d = t.radius + 1.0;
        this.pos.set(t.pos.x + bx * d, 0, t.pos.z + bz * d);
        this.yaw = yawTo(this.pos, t.pos);
      } else { this.pos.x += Math.sin(this.yaw) * 6; this.pos.z += Math.cos(this.yaw) * 6; }
      this.game.world.clamp(this.pos, this.radius);
      this.root.visible = true; this.root.position.copy(this.pos);
      this.game.fx.ashBurst(this.pos.clone().setY(1), 40, new THREE.Color(1, 0.5, 0.15), 4);
      this.game.fx.flash(this.pos.clone().setY(1.2), 2.5, 0.2, 0xff8a3a);
      this.beginAttack('emberSlash', null);
    }
  }
  beginCyclone() {
    this.setState('cyclone', 'cyclone', { blend: 0.08 }); this.armor = true; this.cycHits = 0; this.cycBurst = false;
    sfx.flame(); this.game.hud.moveName('CINDER CYCLONE'); this.game.fx.ring(this.pos, 4, 0.5, 0xff7a20);
  }
  stCyclone(dt, inp, mv) {
    const g = this.game; this.armor = true;
    this.anim.update(dt, P.ready);
    const tv = new THREE.Vector3(mv.x, 0, mv.z).multiplyScalar(2.4 * mv.mag);
    this.vel.lerp(tv, Math.min(1, dt * 6));
    this.spin.y = -this.t * Math.PI * 4.5;
    this.trail.active = true;
    if (Math.random() < 0.8) g.fx.glow.emit(this.trail._tip.clone(), new THREE.Vector3((Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2), new THREE.Color(1, 0.5, 0.15), 0.5, -0.5, 2);
    const n = Math.floor(this.t / 0.2);
    if (n > this.cycHits && this.t < 1.4) {
      this.cycHits = n; sfx.swing(1.2);
      for (const e of g.enemies) if (e.alive && e.hittable && flatDist(e.near(this.pos), this.pos) < 3.3 + e.radius) {
        const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
        const res = e.receive({ from: this, dmg: 14, post: 14, dir, weight: 1.2, unblockable: true, knock: 0.6 });
        g.fx.sparkBurst(e.hitPoint(), dir, 8, new THREE.Color(1, 0.55, 0.2), 5); sfx.hitFlesh(1);
        if (res === 'broken') g.onPostureBreak(e);
      }
      g.hitstop(0.02);
    }
    if (!this.cycBurst && this.t >= 1.45) {
      this.cycBurst = true; sfx.flame(); g.fx.ring(this.pos, 7, 0.55, 0xff7a20); g.fx.ring(this.pos, 4.5, 0.4, 0xffd27a);
      g.fx.flash(this.pos.clone().setY(1.2), 5, 0.3, 0xffa040); g.fx.addShake(0.7); g.hitstop(0.1);
      for (const e of g.enemies) if (e.alive && e.hittable && flatDist(e.near(this.pos), this.pos) < 5 + e.radius) {
        const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
        const res = e.receive({ from: this, dmg: 34, post: 55, dir, weight: 2, unblockable: true, knock: 4 });
        if (res === 'broken') g.onPostureBreak(e);
      }
    }
    if (this.t > 1.75) { this.setState('move'); this.anim.stop(0.2); }
  }

  // ---------- finishers ----------
  findFinisherTarget() {
    for (const e of this.game.enemies) {
      if (!e.alive || e.state !== 'broken') continue;
      if (flatDist(this.pos, e.near(this.pos)) < 3.2 + e.radius) return e;
    }
    return null;
  }
  beginFinisher(e) {
    this.fin = FINISHERS[Math.floor(Math.random() * FINISHERS.length)];
    this.finTarget = e; this.setState('finisher', this.fin.clip, { blend: 0.06 }); this.armor = true; this.iframe = true;
    this.yaw = yawTo(this.pos, e.near(this.pos)); e.beginFinished(this);
    this.finDone = false; this.game.cinematicZoom(1.4);
  }
  stFinisher(dt) {
    this.animOnly(dt); this.iframe = true;
    const e = this.finTarget, want = e.radius + this.radius + 0.55, d = flatDist(this.pos, e.near(this.pos));
    if (this.t < 0.35 && d > want) { const s = Math.min((d - want) / 0.1, 8); this.vel.set(Math.sin(this.yaw) * s, 0, Math.cos(this.yaw) * s); }
    else this.brake(dt, 20);
    if (this.fin.clip === 'finSpin') this.spin.y = -THREE.MathUtils.clamp((this.t - 0.15) / 0.3, 0, 1) * Math.PI * 2;
    this.trail.active = this.t > this.fin.hit - 0.12 && this.t < this.fin.hit + 0.05;
    if (!this.finDone && this.t >= this.fin.hit) {
      this.finDone = true; const g = this.game;
      sfx.finisher(); g.fx.ashBurst(e.hitPoint(), 30, undefined, 5); g.fx.sparkBurst(e.hitPoint(), null, 16, new THREE.Color(1, 0.55, 0.2), 6);
      { const fd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        if (e.molten) { g.fx.sparkBurst(e.hitPoint(), fd, 60, new THREE.Color(1.4, 0.55, 0.12), 9); g.fx.emberRise(e.hitPoint(), 20); }
        else { g.blood.spray(e.hitPoint(), fd, 2.4); g.blood.spray(e.hitPoint(), fd.clone().negate(), 0.8); }
        this.bladeBlood.uBlood.value = Math.min(1, this.bladeBlood.uBlood.value + 0.3); e.wound?.(e.hitPoint(), fd, 3, true); }
      g.fx.flash(e.hitPoint(), 3, 0.25, 0xffb060); g.hitstop(0.16); g.fx.addShake(0.8); g.slowmo(0.35, 0.5);
      e.finisherHit(this);
      this.flame = Math.min(100, this.flame + 20);
    }
    if (this.t > 1.25) { this.setState('move'); this.anim.stop(0.2); this.finTarget = null; }
  }

  // ---------- receiving hits ----------
  receive(hit) {
    if (!this.alive || this.state === 'finisher' || this.state === 'cutscene' || this.state === 'ember') return 'none';
    const g = this.game, D = g.diff;
    if (this.iframe) { g.onDodged(hit); return 'dodged'; }
    if (this.y > 1.3 && !hit.shock) return 'none';          // high in the air: ground blows pass under
    const front = facingAttacker(this, hit.from.pos);
    const sinceTap = this.time - this.guardPressT;
    const canDefend = front && !hit.unblockable && !this.airborne && (this.state === 'guard' || sinceTap <= D.parryWindow);
    if (canDefend && sinceTap <= D.parryWindow) {
      const perfect = sinceTap <= D.perfectWindow;
      this.post = Math.min(this.maxPost, this.post + (perfect ? 0 : hit.post * 0.25)); this.lastPostHit = this.time;
      this.flame = Math.min(100, this.flame + (perfect ? 28 : 15));
      if (this.state !== 'guard') this.setState('guard', null);
      this.anim.play(CLIPS.parry, { blend: 0.02 });
      this.guardPressT = -9;
      if (perfect) this.riposteT = this.time;
      g.onParry(hit, perfect);
      hit.from.onParried(perfect, hit);
      return perfect ? 'perfect' : 'parry';
    }
    if (canDefend && this.state === 'guard') {
      this.spend(hit.post * 0.9 + 6);
      this.post += hit.post * 0.7; this.lastPostHit = this.time;
      this.vel.set(hit.dir.x * 3, 0, hit.dir.z * 3);
      const hp = this.rig.weapon.userData.tip.getWorldPosition(new THREE.Vector3()).lerp(this.pos.clone().setY(1.3), 0.6);
      g.fx.sparkBurst(hp, hit.dir.clone().negate(), 14); sfx.block(); g.hitstop(0.05); g.fx.addShake(0.3);
      if (this.st <= 0 || this.post >= this.maxPost) {
        this.post = this.maxPost * 0.4; this.st = Math.max(this.st, 0);
        this.setState('stagger', 'stagger', { blend: 0.04 }); sfx.postureBreak(); g.hud.toast('Guard broken');
        return 'guardbreak';
      }
      this.anim.play(CLIPS.blockHit, { blend: 0.03 });
      return 'blocked';
    }
    const dmg = hit.dmg * D.dmgTaken;
    this.hp -= dmg; this.lastBlow = hit; this.post = Math.min(this.maxPost, this.post + hit.post * 0.4); this.lastPostHit = this.time;
    g.fx.ashBurst(this.pos.clone().setY(1.2 + this.y), 8, new THREE.Color(0.45, 0.1, 0.08), 3);
    g.blood.spray(this.pos.clone().setY(1.15 + this.y), hit.dir, 0.45 + hit.weight * 0.2);
    if (this.wounds) {   // open a wound on the side the blow came from
      const at = this.pos.clone().addScaledVector(hit.dir, -0.22).setY(this.y + 0.95 + Math.random() * 0.5);
      at.x += (Math.random() - 0.5) * 0.25; at.z += (Math.random() - 0.5) * 0.25;
      this.wounds.add(at, hit.dir, Math.min(1.4, hit.weight || 1), false);
    }
    sfx.playerHurt(); g.hitstop(0.07); g.fx.addShake(0.45 + hit.weight * 0.1); g.hud.damageFlash();
    if (navigator.vibrate && g.vibrate) try { navigator.vibrate(40); } catch (e) { }
    if (this.hp <= 0) { this.hp = 0; this.root.visible = true; this.die(); return 'killed'; }
    if (!this.armor || hit.weight >= 2.5) {
      const k = hit.knock || 2.5 + hit.weight;
      this.vel.set(hit.dir.x * k, 0, hit.dir.z * k);
      // he recoils the way the blow drives him: rocked back by heavy hits, doubled over by thrusts, twisted by side blows
      const fr = hit.from?.pos, cu = hit.from?.cur;
      let clip = 'hurt';
      if ((hit.weight || 1) >= 2.2) clip = 'hurtHeavy';
      else if (cu && /thrust|bite/.test(cu.name || '')) clip = 'hurtGut';
      else if (fr) clip = (fr.x - this.pos.x) * -Math.cos(this.yaw) + (fr.z - this.pos.z) * Math.sin(this.yaw) > 0 ? 'hurtB' : 'hurtA';
      this.setState('hurt', clip, { blend: 0.03 }); this.anim.speed = 1.25;   // a touch quicker so control returns on time
      if (this.airborne) this.vy = Math.min(this.vy, 0);
    }
    return 'hit';
  }

  die() {
    this.alive = false; this.vel.set(0, 0, 0);
    // fall the way the killing blow sends him: thrown back by a heavy hit, otherwise to the knees and down, or twisted aside
    const h = this.lastBlow, r = Math.random();
    const clip = h && (h.weight || 1) >= 2 ? 'deathBack' : r < 0.5 ? 'deathFwd' : r < 0.8 ? 'deathSide' : 'deathBack';
    if (clip === 'deathBack' && h?.dir) this.yaw = Math.atan2(-h.dir.x, -h.dir.z);
    this.setState('dead', clip, { blend: 0.05 });
    sfx.death(); this.game.onPlayerDeath();
    setTimeout(() => { if (!this.alive) { this.game.blood.pool(this.pos.x, this.pos.z, 1.5); sfx.thud(); } }, 900);
  }

  updateCape(dt) {
    const c = this.rig.J.cape; if (!c) return;
    const fwd = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    const target = 0.12 + Math.max(0, fwd) * 0.1 + Math.sin(this.time * 2.3) * 0.04 + (this.vy < -1 ? 0.6 : 0);
    c.rotation.x += (Math.min(1.1, target) - c.rotation.x) * Math.min(1, dt * 6);
  }
}
