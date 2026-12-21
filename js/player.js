// The player: movement, the sword system, defense, healing and the Flame.
import * as THREE from 'three';
import { buildHumanoid, Animator } from './rig.js';
import { CLIPS, P, humanoidLoco } from './anims.js';
import { RULES, yawTo, angleDiff, turnToward, flatDist, inArc, facingAttacker } from './combat.js';
import { sfx } from './audio.js';

// Attack table. Times are in clip seconds; `speed` scales the clip.
//  active: [start, end] hit window · cancel: earliest dodge/next-attack cancel · combo: when the next chained attack may start
export const ATTACKS = {
  light1: { clip: 'light1', speed: 1.2, active: [0.15, 0.25], combo: 0.3, cancel: 0.34, dmg: 22, post: 12, range: 2.5, arc: 120, cost: 12, lunge: 1.6, weight: 1, next: 'light2' },
  light2: { clip: 'light2', speed: 1.2, active: [0.14, 0.24], combo: 0.3, cancel: 0.34, dmg: 22, post: 12, range: 2.5, arc: 120, cost: 12, lunge: 1.4, weight: 1, next: 'light3' },
  light3: { clip: 'light3', speed: 1.15, active: [0.22, 0.32], combo: 0.4, cancel: 0.44, dmg: 28, post: 18, range: 2.6, arc: 70, cost: 14, lunge: 1.6, weight: 1.4, next: 'light4' },
  light4: { clip: 'light4', speed: 1.1, active: [0.26, 0.38], combo: 0.6, cancel: 0.55, dmg: 34, post: 24, range: 3.1, arc: 45, cost: 16, lunge: 2.6, weight: 1.6, next: null },
  heavy:  { clip: 'heavyRelease', speed: 1.0, active: [0.07, 0.17], combo: 0.6, cancel: 0.5, dmg: 46, post: 42, range: 2.9, arc: 70, cost: 0, lunge: 1.4, weight: 2.4, armor: true, next: null },
  thrust: { clip: 'thrust', speed: 1.1, active: [0.21, 0.32], combo: 0.5, cancel: 0.45, dmg: 30, post: 20, range: 3.4, arc: 40, cost: 15, lunge: 3.2, weight: 1.5, next: 'light2' },
  sweep:  { clip: 'sweep', speed: 1.1, active: [0.24, 0.38], combo: 0.55, cancel: 0.5, dmg: 24, post: 16, range: 2.9, arc: 230, cost: 18, lunge: 0.6, weight: 1.3, next: 'light3' },
  rise:   { clip: 'rise', speed: 1.1, active: [0.16, 0.28], combo: 0.45, cancel: 0.42, dmg: 26, post: 20, range: 2.6, arc: 90, cost: 14, lunge: -1.2, weight: 1.3, next: 'light3' },
};

const RUN = 5.4, WALK_GUARD = 2.3, STRAFE = 3.8;

export class Player {
  constructor(game) {
    this.game = game;
    this.rig = buildHumanoid({ armor: 0x6f6c68, trim: 0xb08a48, cloth: 0x2f2620, capeColor: 0x5a1f18, helm: 'knight' });
    this.anim = new Animator(this.rig);
    this.root = this.rig.root; game.scene.add(this.root);
    this.trail = game.fx.trail(0xffe6b8);
    this.radius = 0.42;
    this.maxHp = 200; this.maxSt = 100; this.maxPost = 100;
    this.reset(new THREE.Vector3(0, 0, 0), Math.PI);
  }

  reset(pos, yaw) {
    this.pos = pos.clone(); this.yaw = yaw; this.vel = new THREE.Vector3();
    this.hp = this.maxHp; this.st = this.maxSt; this.post = 0; this.flame = 0; this.flasks = 3; this.maxFlasks = 3;
    this.state = 'move'; this.t = 0; this.atk = null; this.hitSet = new Set();
    this.lastStUse = -9; this.lastPostHit = -9; this.guardPressT = -9; this.buffer = null; this.bufferT = 0;
    this.charge = 0; this.phase = 0; this.alive = true; this.iframe = false; this.armor = false; this.speedMul = 1;
    this.finTarget = null; this.time = 0; this.lastStepPhase = 0;
    this.anim.stop(0);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
  }

  get guarding() { return this.state === 'guard'; }
  get frozen() { return this.state === 'dead' || this.state === 'cutscene'; }

  spend(n) { this.st -= n; this.lastStUse = this.time; }
  canAct(cost = 1) { return this.st > 0 || cost === 0; }

  setState(s, clip = null, opts = {}) {
    this.state = s; this.t = 0;
    if (clip) this.anim.play(CLIPS[clip], opts);
    this.trail.active = false; this.iframe = false; this.armor = false;
  }

  // ---------- per frame ----------
  update(dt, inp) {
    this.time += dt; this.t += dt;
    const g = this.game;
    if (this.state !== 'dead') this.regen(dt);
    // input buffering: remember the last action pressed for a short time
    for (const a of ['attack', 'dodge', 'flame', 'heal']) if (inp.pressed[a]) { this.buffer = a; this.bufferT = 0.32; }
    this.bufferT -= dt; if (this.bufferT <= 0) this.buffer = null;
    if (inp.pressed.guard) this.guardPressT = this.time;

    const mv = this.moveVector(inp);
    switch (this.state) {
      case 'move': this.stMove(dt, inp, mv); break;
      case 'guard': this.stGuard(dt, inp, mv); break;
      case 'charge': this.stCharge(dt, inp, mv); break;
      case 'attack': this.stAttack(dt, inp, mv); break;
      case 'dodge': this.stDodge(dt, inp, mv); break;
      case 'hurt': if (this.t > 0.38) this.setState('move'); break;
      case 'stagger': if (this.t > 1.0) this.setState('move'); break;
      case 'heal': this.stHeal(dt, inp, mv); break;
      case 'flame': this.stFlame(dt); break;
      case 'finisher': this.stFinisher(dt); break;
      case 'dead': break;
      case 'cutscene': this.locomote(dt, { x: 0, z: 0, mag: 0 }, 0); break;
    }
    // integrate
    this.pos.addScaledVector(this.vel, dt);
    g.world.clamp(this.pos, this.radius);
    for (const e of g.enemies) if (e.alive && e.solid) {   // simple push-apart so bodies don't overlap
      const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, d = Math.hypot(dx, dz), m = this.radius + e.radius;
      if (d < m && d > 0.001) { const push = (m - d); this.pos.x += dx / d * push * 0.7; this.pos.z += dz / d * push * 0.7; e.pos.x -= dx / d * push * 0.3; e.pos.z -= dz / d * push * 0.3; }
    }
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    // dodge roll spins the body
    if (this.state === 'dodge') {
      const u = Math.min(1, this.t / 0.5);
      this.rig.body.rotation.x = u * Math.PI * 2; this.rig.body.position.y = Math.sin(u * Math.PI) * 0.25 + 0.05;
      this.rig.body.position.z = 0;
    } else { this.rig.body.rotation.x = 0; this.rig.body.position.y = 0; }
    this.updateCape(dt);
    // weapon trail markers
    this.trail._base = this.rig.weapon.userData.base.getWorldPosition(this.trail._base || new THREE.Vector3());
    this.trail._tip = this.rig.weapon.userData.tip.getWorldPosition(this.trail._tip || new THREE.Vector3());
  }

  regen(dt) {
    if (this.time - this.lastStUse > RULES.staminaDelay && this.state !== 'dodge' && this.state !== 'attack') {
      const r = RULES.staminaRegen * (this.state === 'guard' ? 0.45 : 1);
      this.st = Math.min(this.maxSt, this.st + r * dt);
    }
    if (this.time - this.lastPostHit > 1.2) this.post = Math.max(0, this.post - (this.state === 'guard' ? 14 : 24) * dt);
  }

  moveVector(inp) {
    const m = inp.move, cy = this.game.camYaw;
    // camera-relative: stick up = away from camera
    const fx = -Math.sin(cy), fz = -Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
    const x = fx * m.y - rx * m.x, z = fz * m.y - rz * m.x;
    const mag = Math.min(1, Math.hypot(m.x, m.y));
    return { x, z, mag, raw: m };
  }

  locomote(dt, mv, speed, { face = true, strafe = false } = {}) {
    const target = this.game.lockTarget;
    const tv = new THREE.Vector3(mv.x, 0, mv.z);
    if (tv.lengthSq() > 0.0001) tv.normalize();
    tv.multiplyScalar(speed * mv.mag);
    const k = 1 - Math.exp(-dt * 14);
    this.vel.x += (tv.x - this.vel.x) * k; this.vel.z += (tv.z - this.vel.z) * k;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let strafeDir = null;
    if (strafe && target) {
      this.yaw = turnToward(this.yaw, yawTo(this.pos, target.pos), dt * 12);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      if (sp > 0.1) strafeDir = { z: (this.vel.x * fx + this.vel.z * fz) / sp, x: (this.vel.x * fz - this.vel.z * fx) / sp };
    } else if (face && sp > 0.3) {
      this.yaw = turnToward(this.yaw, Math.atan2(this.vel.x, this.vel.z), dt * 13);
    }
    const s01 = Math.min(1, sp / RUN);
    this.phase += dt * (3.5 + sp * 1.55);
    // footsteps
    if (sp > 1 && Math.floor(this.phase / Math.PI) !== this.lastStepPhase) { this.lastStepPhase = Math.floor(this.phase / Math.PI); sfx.step(); }
    const stance = this.state === 'guard' ? P.block : P.ready;
    this.locoPose = humanoidLoco(this.phase, s01, stance, strafeDir, this.time);
    if (this.state === 'guard') Object.assign(this.locoPose, { rSh: P.block.rSh, rEl: P.block.rEl, rHand: P.block.rHand, lSh: P.block.lSh, lEl: P.block.lEl });
    this.anim.update(dt, this.locoPose);
  }

  animOnly(dt) { this.anim.update(dt, this.locoPose || P.ready); }
  brake(dt, k = 10) { const f = Math.exp(-dt * k); this.vel.x *= f; this.vel.z *= f; }

  // ---------- states ----------
  stMove(dt, inp, mv) {
    const locked = !!this.game.lockTarget;
    this.locomote(dt, mv, locked ? STRAFE + (mv.mag > 0.95 ? 0.8 : 0) : RUN, { strafe: locked });
    if (inp.held.guard) { this.setState('guard'); this.anim.play(CLIPS.block, { blend: 0.08 }); return this.checkParryTap(); }
    this.tryActions(inp, mv);
  }

  tryActions(inp, mv) {
    const b = this.buffer;
    if (!b) {
      if (inp.held.attack && this.state === 'move') return this.beginCharge();
      return false;
    }
    if (b === 'dodge' && this.canAct()) { this.buffer = null; this.beginDodge(mv); return true; }
    if (b === 'attack' && this.canAct()) { this.buffer = null; this.beginChargeOrAttack(inp, mv); return true; }
    if (b === 'flame') { this.buffer = null; if (this.flame >= 100) { this.beginFlame(); return true; } this.game.hud.toast('The Flame is not ready'); }
    if (b === 'heal') { this.buffer = null; if (this.flasks > 0) { this.beginHeal(); return true; } this.game.hud.toast('No flasks left'); }
    return false;
  }

  // Attack pressed: start charging; a quick release becomes a light (or directional) attack
  beginChargeOrAttack(inp, mv, fromCombo = null) {
    const fin = this.findFinisherTarget();
    if (fin) return this.beginFinisher(fin);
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
    if (!target && sp > RUN * 0.8) return 'thrust';       // running attack
    return 'light1';
  }

  stCharge(dt, inp, mv) {
    this.brake(dt, 12);
    this.animOnly(dt);
    this.charge += dt;
    if (this.charge > 0.22 && !this._chargeFx) { this._chargeFx = true; sfx.swing(0.5); }
    if (this.charge > 0.25) this.game.fx.emberRise(this.trail._tip, 1);
    if (this.game.lockTarget) this.yaw = turnToward(this.yaw, yawTo(this.pos, this.game.lockTarget.pos), dt * 8);
    else if (mv.mag > 0.3) this.yaw = turnToward(this.yaw, Math.atan2(mv.x, mv.z), dt * 6);
    if (inp.pressed.dodge) { this._chargeFx = false; return this.beginDodge(mv); }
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
    this.spend(a.cost);
    this.setState('attack', a.clip, { blend: name === 'heavy' ? 0.02 : 0.06, speed: a.speed });
    this.hitSet.clear(); this.swung = false; this.pendingMv = null;
    // aim: locked target, else the nearest enemy in front, else the stick
    const tgt = this.game.lockTarget || this.game.nearestEnemy(this.pos, 4.5, this.yaw, 100);
    if (tgt) this.yaw = yawTo(this.pos, tgt.pos);
    else if (mv && mv.mag > 0.3) this.yaw = Math.atan2(mv.x, mv.z);
    this.aimTarget = tgt;
  }

  stAttack(dt, inp, mv) {
    const a = this.atk, ct = this.t * a.speed;   // time in clip seconds
    this.animOnly(dt);
    // lunge toward the target during the windup and strike
    const lungeEnd = a.active[1];
    if (ct < lungeEnd) {
      let step = a.lunge / (lungeEnd / a.speed);
      const tgt = this.aimTarget;
      if (tgt && step > 0) { const d = flatDist(this.pos, tgt.pos) - (tgt.radius + this.radius + 0.5); step = Math.max(0, Math.min(step, d / (lungeEnd / a.speed))); }
      this.vel.set(Math.sin(this.yaw) * step, 0, Math.cos(this.yaw) * step);
      if (tgt && ct < a.active[0]) this.yaw = turnToward(this.yaw, yawTo(this.pos, tgt.pos), dt * 6);
    } else this.brake(dt, 14);
    this.armor = !!a.armor && ct < a.active[1] + 0.1;
    // swing sound and trail
    if (!this.swung && ct >= a.active[0] - 0.05) { this.swung = true; sfx.swing(a.weight); }
    this.trail.active = ct >= a.active[0] - 0.04 && ct <= a.active[1] + 0.03;
    if (ct >= a.active[0] && ct <= a.active[1]) this.checkHits(a);
    // chaining and cancels
    if (ct >= a.combo && this.buffer === 'attack' && a.next && this.canAct()) {
      this.buffer = null; return this.beginChargeOrAttack(inp, mv, a.next);
    }
    if (ct >= a.cancel && this.buffer === 'dodge' && this.canAct()) { this.buffer = null; return this.beginDodge(mv); }
    if (ct >= a.cancel && inp.held.guard) { this.setState('guard', 'block', { blend: 0.08 }); return this.checkParryTap(); }
    const end = CLIPS[a.clip].dur * 0.92;
    if (ct >= end) { this.setState('move'); this.anim.stop(0.18); }
  }

  checkHits(a) {
    const g = this.game;
    for (const e of g.enemies) {
      if (!e.alive || this.hitSet.has(e) || !e.hittable) continue;
      if (!inArc(this.pos, this.yaw, e.pos, a.range * (e.reachBonus || 1), a.arc, e.radius)) continue;
      this.hitSet.add(e);
      const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
      const res = e.receive({ from: this, dmg: a.dmg, post: a.post, dir, weight: a.weight, heavy: a.name === 'heavy' });
      const hp = e.hitPoint();
      if (res === 'blocked') {
        g.fx.sparkBurst(hp, dir.clone().negate(), 16); sfx.block(); g.hitstop(0.05); g.fx.addShake(0.25);
        if (a.name !== 'heavy') { this.setState('hurt', 'blockHit', { blend: 0.04 }); this.vel.set(-dir.x * 2.5, 0, -dir.z * 2.5); this.spend(8); }
      } else if (res === 'hit' || res === 'broken' || res === 'killed') {
        g.fx.ashBurst(hp, 18 + a.weight * 10); g.fx.sparkBurst(hp, dir, 6, new THREE.Color(1, 0.5, 0.2), 4);
        sfx.hitFlesh(a.weight);
        g.hitstop(0.045 + a.weight * 0.025); g.fx.addShake(0.18 + a.weight * 0.12);
        this.flame = Math.min(100, this.flame + 5 + a.weight * 2);
        if (res === 'broken') this.game.onPostureBreak(e);
      }
    }
  }

  // ---------- guard and parry ----------
  checkParryTap() { /* parry is judged when a hit arrives; see receive() */ }
  stGuard(dt, inp, mv) {
    const locked = !!this.game.lockTarget;
    this.locomote(dt, mv, WALK_GUARD, { strafe: locked, face: !locked });
    if (!inp.held.guard) { this.setState('move'); this.anim.stop(0.12); return; }
    if (this.buffer === 'attack' && this.canAct()) { this.buffer = null; return this.beginChargeOrAttack(inp, mv); }
    if (this.buffer === 'dodge' && this.canAct()) { this.buffer = null; return this.beginDodge(mv); }
    if (inp.pressed.guard) this.anim.play(CLIPS.parry, { blend: 0.02 });
  }

  // ---------- dodge ----------
  beginDodge(mv) {
    this.spend(20);
    let dir = mv.mag > 0.2 ? Math.atan2(mv.x, mv.z) : this.yaw + Math.PI;     // no stick = backstep roll
    this.dodgeYaw = dir; this.setState('dodge', 'roll', { blend: 0.04 });
    this.yaw = dir; sfx.dodge();
  }
  stDodge(dt) {
    const u = this.t / 0.5;
    this.iframe = this.t >= RULES.dodgeIFrames[0] && this.t <= RULES.dodgeIFrames[1];
    const sp = u < 0.75 ? 9.2 * (1 - u * 0.6) : 2;
    this.vel.set(Math.sin(this.dodgeYaw) * sp, 0, Math.cos(this.dodgeYaw) * sp);
    this.animOnly(dt);
    if (this.t > 0.36 && this.buffer === 'attack' && this.canAct()) { this.buffer = null; this.rig.body.rotation.x = 0; return this.beginAttack('thrust', null); }
    if (this.t >= 0.55) { this.setState('move'); this.anim.stop(0.12); }
  }

  // ---------- heal ----------
  beginHeal() { this.flasks--; this.setState('heal', 'drink', { blend: 0.1 }); this.healed = false; }
  stHeal(dt, inp, mv) {
    this.locomote(dt, mv, 1.4, { face: true });
    if (!this.healed && this.t > 0.45) { this.healed = true; this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.45); sfx.heal(); this.game.fx.emberRise(this.pos, 20); }
    if (this.t > 1.0) { this.setState('move'); this.anim.stop(0.15); }
  }

  // ---------- Flame ----------
  beginFlame() { this.flame = 0; this.setState('flame', 'flame', { blend: 0.06 }); this.flamed = false; this.armor = true; }
  stFlame(dt) {
    this.brake(dt, 12); this.animOnly(dt); this.armor = true;
    if (this.t < 0.35) this.game.fx.emberRise(this.pos, 3);
    if (!this.flamed && this.t >= 0.38) {
      this.flamed = true; const g = this.game;
      sfx.flame(); g.fx.ring(this.pos, 7, 0.55, 0xff7a20); g.fx.ring(this.pos, 4.5, 0.4, 0xffd27a);
      g.fx.flash(this.pos.clone().setY(1.2), 5, 0.3, 0xffa040); g.fx.addShake(0.6); g.hitstop(0.08);
      for (let i = 0; i < 60; i++) g.fx.glow.emit(this.pos.clone().setY(1), new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize().multiplyScalar(9), new THREE.Color(1, 0.5, 0.15), 0.6, 0, 2);
      for (const e of g.enemies) if (e.alive && e.hittable && flatDist(e.pos, this.pos) < 5.5 + e.radius) {
        const dir = new THREE.Vector3(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize();
        const res = e.receive({ from: this, dmg: 40, post: 65, dir, weight: 2, unblockable: true, knock: 4 });
        if (res === 'broken') g.onPostureBreak(e);
      }
    }
    if (this.t > 0.95) { this.setState('move'); this.anim.stop(0.15); }
  }

  // ---------- finisher ----------
  findFinisherTarget() {
    for (const e of this.game.enemies) {
      if (!e.alive || e.state !== 'broken') continue;
      const d = flatDist(this.pos, e.pos);
      if (d < 3.2 + e.radius) return e;
    }
    return null;
  }
  beginFinisher(e) {
    this.finTarget = e; this.setState('finisher', 'finisher', { blend: 0.06 }); this.armor = true; this.iframe = true;
    this.yaw = yawTo(this.pos, e.pos); e.beginFinished(this);
    this.finDone = false; this.game.cinematicZoom(1.4);
    this._finStart = this.pos.clone();
  }
  stFinisher(dt) {
    this.animOnly(dt); this.iframe = true;
    const e = this.finTarget;
    // step in to striking distance
    const want = e.radius + this.radius + 0.55;
    const d = flatDist(this.pos, e.pos);
    if (this.t < 0.35 && d > want) { const s = Math.min((d - want) / 0.1, 8); this.vel.set(Math.sin(this.yaw) * s, 0, Math.cos(this.yaw) * s); }
    else this.brake(dt, 20);
    this.trail.active = this.t > 0.36 && this.t < 0.52;
    if (!this.finDone && this.t >= 0.48) {
      this.finDone = true; const g = this.game;
      sfx.finisher(); g.fx.ashBurst(e.hitPoint(), 70, undefined, 5); g.fx.sparkBurst(e.hitPoint(), null, 30, new THREE.Color(1, 0.55, 0.2), 6);
      g.fx.flash(e.hitPoint(), 3, 0.25, 0xffb060); g.hitstop(0.16); g.fx.addShake(0.8); g.slowmo(0.35, 0.5);
      e.finisherHit(this);
      this.flame = Math.min(100, this.flame + 20);
    }
    if (this.t > 1.25) { this.setState('move'); this.anim.stop(0.2); this.finTarget = null; }
  }

  // ---------- receiving hits ----------
  receive(hit) {
    if (!this.alive || this.state === 'finisher' || this.state === 'cutscene') return 'none';
    const g = this.game, D = g.diff;
    if (this.iframe) { g.onDodged(hit); return 'dodged'; }
    const front = facingAttacker(this, hit.from.pos);
    const sinceTap = this.time - this.guardPressT;
    const canDefend = front && !hit.unblockable && (this.state === 'guard' || sinceTap <= D.parryWindow);
    if (canDefend && sinceTap <= D.parryWindow) {
      const perfect = sinceTap <= D.perfectWindow;
      this.post = Math.min(this.maxPost, this.post + (perfect ? 0 : hit.post * 0.25)); this.lastPostHit = this.time;
      this.flame = Math.min(100, this.flame + (perfect ? 28 : 15));
      if (this.state !== 'guard') this.setState('guard', null);
      this.anim.play(CLIPS.parry, { blend: 0.02 });
      this.guardPressT = -9;     // one tap parries one hit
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
    // clean hit
    const dmg = hit.dmg * D.dmgTaken;
    this.hp -= dmg; this.post = Math.min(this.maxPost, this.post + hit.post * 0.4); this.lastPostHit = this.time;
    g.fx.ashBurst(this.pos.clone().setY(1.2), 14, new THREE.Color(0.45, 0.1, 0.08), 3);
    sfx.playerHurt(); g.hitstop(0.07); g.fx.addShake(0.45 + hit.weight * 0.1); g.hud.damageFlash();
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) { }
    if (this.hp <= 0) { this.hp = 0; this.die(); return 'killed'; }
    if (!this.armor || hit.weight >= 2.5) {
      const k = hit.knock || 2.5 + hit.weight;
      this.vel.set(hit.dir.x * k, 0, hit.dir.z * k);
      this.setState('hurt', 'hurt', { blend: 0.03 });
    }
    return 'hit';
  }

  die() {
    this.alive = false; this.setState('dead', 'death', { blend: 0.05 }); this.vel.set(0, 0, 0);
    sfx.death(); this.game.onPlayerDeath();
  }

  updateCape(dt) {
    const c = this.rig.J.cape; if (!c) return;
    const fwd = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    const target = 0.12 + Math.max(0, fwd) * 0.1 + Math.sin(this.time * 2.3) * 0.04;
    c.rotation.x += (Math.min(1.1, target) - c.rotation.x) * Math.min(1, dt * 6);
  }
}
