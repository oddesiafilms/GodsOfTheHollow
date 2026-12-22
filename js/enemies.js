// Enemies: shared behaviour plus the Hollowed Footman, the Ash Hound and the Hollow Warden.
import * as THREE from 'three';
import { dressRig, SKINS } from './skin.js';
import { enableWounds } from './wounds.js';
import { buildHumanoid, buildHound, Animator, mat } from './rig.js';
import { CLIPS, HOUND_CLIPS, P, humanoidLoco, houndLoco, gaitRate } from './anims.js';
import { RULES, yawTo, angleDiff, turnToward, flatDist, inArc, facingAttacker } from './combat.js';
import { sfx, playMusic, stopMusic } from './audio.js';
import { setObjective } from './story.js';
import { CREATURES, buildCreatureRig, CHOUND_CLIPS, hound2Loco, houndFeed, gorgeLoco, GORGE_CLIPS, GORGE_POSES } from './creature.js';

const RED = new THREE.Color(1, 0.15, 0.08);

export class Enemy {
  constructor(game, spawn) {
    this.game = game; this.spawn = spawn;
    this.radius = 0.45; this.solid = true; this.hittable = true; this.reachBonus = 1; this.launchable = true; this.y = 0; this.vy = 0;
    this.alive = true; this.time = 0;
  }
  init(rig, clips) {
    this.rig = rig; this.anim = new Animator(rig); this.clips = clips;
    this.root = rig.root; this.game.scene.add(this.root);
    // wounds stay painted on the real (scanned) body where the blade landed
    const model = rig.skin?.model || (rig.isCreature ? rig.model : null), bones = rig.skin ? Object.values(rig.skin.bones) : rig.isCreature ? Object.values(rig.bones) : null;
    this.wounds = enableWounds(model, bones);
    if (this.wounds && rig.afterPose) { const ap = rig.afterPose, w = this.wounds; rig.afterPose = () => { ap(); w.update(); }; }
    if (rig.weapon) this.trail = this.game.fx.trail(0xff9a70);
    this.reset();
  }
  reset() {
    const s = this.spawn;
    this.pos = new THREE.Vector3(s.x, 0, s.z); this.yaw = s.yaw ?? 0; this.vel = new THREE.Vector3(); this.y = 0; this.vy = 0;
    this.hp = this.maxHp; this.post = 0; this.lastHit = -9; this.alive = true; this.hittable = true; this.solid = true;
    this.wounds?.clear(); this.lastBlow = null; this.deathAnim = null; this.poured = false; this.crumbled = false; this.restoreWeapon?.(); if (this.bladeBlood) this.bladeBlood.uBlood.value = 0;
    this.state = 'idle'; this.t = 0; this.cur = null; this.cool = 0; this.phase = Math.random() * 6; this.circleDir = Math.random() < 0.5 ? 1 : -1;
    this.root.visible = true; this.root.scale.setScalar(1); this.root.position.copy(this.pos);
    this.aggro = false; this.deathT = 0; this.anim.stop(0);
    if (this.trail) this.trail.active = false;
    this.setGlow(false);
  }
  get hp01() { return this.hp / this.maxHp; }
  hitPoint() { return this.pos.clone().setY(this.rig.height * 0.62); }
  // closest point of the body to p: long bodies (bodyHalf = half their length) are a line from tail to chest
  // find where the blade actually meets the body (a ray from the attacker's side into the scanned mesh) and open the wound there
  wound(p, dir, weight, stab) {
    if (!this.wounds || this.molten) return;   // the slag beast shows no cuts: its seams already glow
    const model = this.rig.skin?.model || this.rig.model;
    const rc = (Enemy._rc ||= new THREE.Raycaster()); rc.far = 2.5;
    let at = null;
    for (const dy of [0, 0.18, -0.18]) {
      rc.set(p.clone().addScaledVector(dir, -1.2).add(new THREE.Vector3(0, dy, 0)), dir);
      const h = rc.intersectObject(model, true)[0]; if (h) { at = h.point; break; }
    }
    this.wounds.add(at || p.clone().addScaledVector(dir, -0.18), dir, weight, stab);
  }
  near(p) {
    if (!this.bodyHalf) return this.pos;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), t = Math.max(-this.bodyHalf, Math.min(this.bodyHalf, (p.x - this.pos.x) * fx + (p.z - this.pos.z) * fz));
    return (this._np ||= new THREE.Vector3()).set(this.pos.x + fx * t, 0, this.pos.z + fz * t);
  }
  origin(a) { return a.from ? this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw) * a.from, 0, Math.cos(this.yaw) * a.from)) : this.pos; }
  get player() { return this.game.player; }
  distP() { return flatDist(this.pos, this.player.pos); }

  setState(s, clip = null, opts = {}) {
    this.state = s; this.t = 0;
    if (clip) this.anim.play(this.clips[clip], opts);
    if (this.trail) this.trail.active = false;
  }

  update(dt) {
    this.time += dt; this.t += dt;
    if (this.state === 'gone') return;
    // air time: launched, juggled or slammed back down
    if (this.y > 0 || this.vy > 0) {
      this.vy -= (this.state === 'air' ? 15 : 22) * dt; this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; const v = this.vy; this.vy = 0; if (this.state === 'air') this.land(v); }
      this.root.position.y = this.y;
    }
    if (this.hitFlash > 0) { this.hitFlash = Math.max(0, this.hitFlash - dt * 9); this.wounds?.flash(this.hitFlash); }
    if (this.state === 'dead') return this.stDead(dt);
    if (this.time - this.lastHit > RULES.postureRegenDelay && this.state !== 'broken' && this.state !== 'finished')
      this.post = Math.max(0, this.post - this.postRegen * dt);
    this.think(dt);
    this.pos.addScaledVector(this.vel, dt);
    // separation from other enemies
    for (const o of this.game.enemies) if (o !== this && o.alive && o.solid) {
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d = Math.hypot(dx, dz), m = this.radius + o.radius;
      if (d < m && d > 0.001) { this.pos.x += dx / d * (m - d) * 0.5; this.pos.z += dz / d * (m - d) * 0.5; }
    }
    if (!this.noClamp) this.game.world.clamp(this.pos, this.radius);
    this.root.position.set(this.pos.x, this.y, this.pos.z); this.root.rotation.y = this.yaw;
    // far beyond the haze: skip drawing (and shadow-casting) the whole body
    const cam = this.game.camera.position, far = (this.pos.x - cam.x) ** 2 + (this.pos.z - cam.z) ** 2 > 85 * 85;
    if (!this.lurking && this.root.visible === far) this.root.visible = !far;
    if (this.trail && this.rig.weapon) {
      this.trail._base = this.rig.weapon.userData.base.getWorldPosition(this.trail._base || new THREE.Vector3());
      this.trail._tip = this.rig.weapon.userData.tip.getWorldPosition(this.trail._tip || new THREE.Vector3());
    }
  }

  // ---------- movement helpers ----------
  locoBase(dt, speed01) { return humanoidLoco(this.phase, speed01, this.stance || P.ready, null, this.time); }
  // a footfall each half stride, heard louder the closer it is
  stepSound(kind, sp) {
    const k = Math.floor(this.phase / Math.PI);
    if (k === this._stepK) return; this._stepK = k;
    if (sp < 0.6) return;
    const d = this.distP(), near = Math.max(0, 1 - d / (kind === 'beast' ? 34 : 16));
    sfx.enemyStep(kind, near * near);
    if (kind === 'beast' && d < 14) { this.game.fx.addShake(0.18 * (1 - d / 14)); this.game.fx.ashBurst(this.pos.clone().setY(0.1), 6, undefined, 1.5); }
  }
  moveAnim(dt) {
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * gaitRate(sp, this.runSpeed); this.stepSound('man', sp);
    this.anim.update(dt, this.locoBase(dt, sp / this.runSpeed));
  }
  steer(dt, vx, vz, speed) {
    const l = Math.hypot(vx, vz) || 1, k = 1 - Math.exp(-dt * 8);
    this.vel.x += (vx / l * speed - this.vel.x) * k; this.vel.z += (vz / l * speed - this.vel.z) * k;
  }
  brake(dt, k = 8) { const f = Math.exp(-dt * k); this.vel.x *= f; this.vel.z *= f; }
  face(dt, rate) { this.yaw = turnToward(this.yaw, yawTo(this.pos, this.player.pos), rate * dt); }
  approach(dt, speed) { const p = this.player.pos; this.steer(dt, p.x - this.pos.x, p.z - this.pos.z, speed); this.face(dt, 6); }
  circle(dt, dist, speed) {
    const p = this.player.pos, dx = this.pos.x - p.x, dz = this.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
    const tx = -dz / d * this.circleDir, tz = dx / d * this.circleDir;       // tangent
    const rx = dx / d * (dist - d) * 0.8, rz = dz / d * (dist - d) * 0.8;   // pull to the ring
    this.steer(dt, tx + rx, tz + rz, speed); this.face(dt, 6);
    if (Math.random() < dt * 0.25) this.circleDir *= -1;
  }

  // ---------- attacks ----------
  beginAttack(name) {
    const a = this.attacks[name];
    this.cur = { ...a, name }; this.hitDone = false; this.tele = false; this.glinted = false; this.swung = false; this.shocked = false;
    this.setState('attack', a.clip, { blend: 0.12, speed: this.windSpeed(a) });
    this.atkYaw = this.yaw;
  }
  windSpeed(a) { return a.wind * this.speedMul * (this.game.diff.windMul || 1); }
  stAttack(dt) {
    const a = this.cur, ct = this.anim.t;
    if (ct >= a.active[0] - 0.02) this.anim.speed = a.speed * this.speedMul;
    const realToActive = (a.active[0] - ct) / this.windSpeed(a);
    if (ct < a.active[0]) this.face(dt, a.track ?? 3.5);
    if (a.red && !this.tele && realToActive < 0.55) { this.tele = true; this.telegraph(); }
    // golden glint: the "parry now" cue, just before a parryable blow lands
    if (!a.red && !a.shock && !this.glinted && realToActive < 0.26 && flatDist(this.origin(a), this.player.pos) < (a.range || 4) + 3) { this.glinted = true; this.glint(); }
    if (!this.swung && ct >= a.active[0] - 0.03) { this.swung = true; sfx.swing(this.swingWeight || 1); }
    // lunge during the strike
    const l0 = a.active[0] - 0.06, l1 = a.active[1];
    if (ct >= l0 && ct <= l1 && a.lunge) {
      const dur = (l1 - l0) / (a.speed * this.speedMul);
      let step = a.lunge / dur;
      const stop = flatDist(this.pos, this.player.pos) - (this.radius + this.player.radius + 0.3);
      if (!a.leap) step = Math.min(step, Math.max(0, stop) / dur);
      this.vel.set(Math.sin(this.yaw) * step, 0, Math.cos(this.yaw) * step);
    } else this.brake(dt, 10);
    if (this.trail) this.trail.active = ct >= a.active[0] - 0.03 && ct <= a.active[1] + 0.02;
    if (ct >= a.active[0] && ct <= a.active[1] && !this.hitDone) {
      if (a.shock && !this.shocked) { this.shocked = true; this.doShock(a); }
      else if (!a.shock && inArc(this.origin(a), this.yaw, this.player.pos, a.range, a.arc, this.player.radius)) {
        this.hitDone = true;
        const o = this.origin(a), dir = new THREE.Vector3(this.player.pos.x - o.x, 0, this.player.pos.z - o.z).normalize();
        const res = this.player.receive({ from: this, dmg: a.dmg, post: a.post, dir, weight: a.weight || 1, unblockable: !!a.red, knock: a.knock });
        if (this.state !== 'attack') return;   // got parried into recoil
        if (res === 'hit' || res === 'killed') this.onLanded(a);
      }
    }
    if (ct >= this.clips[a.clip].dur * 0.9) this.endAttack(a);
  }
  endAttack(a) {
    if (a.next && Math.random() < (a.nextChance ?? 1) && this.distP() < (this.attacks[a.next].range + 2.5)) return this.beginAttack(a.next);
    this.setState('recover'); this.cool = this.recoverTime();
    this.anim.stop(0.25);
  }
  recoverTime() { return 0.6 + Math.random() * 0.6; }
  onLanded() { if (this.bladeBlood) this.bladeBlood.uBlood.value = Math.min(1, this.bladeBlood.uBlood.value + 0.22); }
  doShock(a) {
    const g = this.game;
    const c = this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(a.shockAt || 2.5));
    g.fx.ring(c, a.shock, 0.5, 0xff6a30, 0.6); g.fx.ashBurst(c.clone().setY(0.3), 60, undefined, 6); g.fx.addShake(0.9); sfx.slam();
    if (flatDist(c, this.player.pos) < a.shock + this.player.radius) {
      const dir = new THREE.Vector3(this.player.pos.x - c.x, 0, this.player.pos.z - c.z).normalize();
      this.player.receive({ from: this, dmg: a.dmg, post: a.post, dir, weight: 2.6, unblockable: true, knock: 7 });
    }
    this.hitDone = true;
  }
  glint() {
    sfx.glint();
    const tip = this.rig.weapon ? this.rig.weapon.userData.tip.getWorldPosition(new THREE.Vector3()) : this.hitPoint();
    this.game.fx.flash(tip, 1.5 * (this.rig.scale || 1), 0.26, 0xffd36a);
  }
  telegraph() {
    sfx.telegraph();
    const tip = this.rig.weapon ? this.rig.weapon.userData.tip.getWorldPosition(new THREE.Vector3()) : this.hitPoint();
    this.game.fx.flash(tip, 2.4 * (this.rig.scale || 1), 0.45, 0xff2a10);
    this.setGlow(true); setTimeout(() => this.setGlow(false), 700);
  }
  setGlow(on) {
    if (!this.glowMats) {
      this.glowMats = [];
      // only the weapon glows (the scanned bodies keep their own materials, wounds and all)
      (this.rig.weapon || new THREE.Object3D()).traverse(o => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial && o.material.metalness > 0.85) {
        if (!o.material.userData.own) o.material = o.material.clone(); this.glowMats.push(o.material); } });
    }
    for (const m of this.glowMats) { m.emissive.copy(on ? RED : (this.baseGlow || new THREE.Color(0, 0, 0))); m.emissiveIntensity = on ? 2.5 : 1; }
  }

  // ---------- receiving ----------
  receive(hit) {
    if (!this.alive || !this.hittable || this.state === 'finished' || this.state === 'dead') return 'none';
    const D = this.game.diff;
    this.lastHit = this.time; this.lastBlow = hit; this.aggro = true;
    if (this.state === 'block' && !hit.unblockable && facingAttacker(this, hit.from.pos)) {
      this.post += hit.post * (hit.heavy ? 1.6 : 0.8) * D.enemyPosture;
      if (this.post >= this.maxPost) { this.breakPosture(); return 'broken'; }
      this.anim.play(CLIPS.blockHit, { blend: 0.03 }); this.t = Math.min(this.t, 0.3);
      return 'blocked';
    }
    // thrown into the air by a launcher, or hit while airborne
    if (hit.launch && this.launchable && this.state !== 'broken') {
      this.hp -= hit.dmg; this.post += hit.post * D.enemyPosture;
      if (this.hp <= 0) { this.vy = 6; this.y = 0.01; this.die(); return 'killed'; }
      this.setState('air', this.airClip || this.hurtClip || 'hurt', { blend: 0.03 }); this.vy = hit.launch; this.y = 0.01;
      this.vel.set(hit.dir.x * 0.6, 0, hit.dir.z * 0.6); this.game.tokens.release(this);
      return 'launched';
    }
    if (this.state === 'air') {
      this.hp -= hit.dmg; this.post += hit.post * D.enemyPosture * 0.5;
      if (hit.juggle) this.vy = Math.max(this.vy, hit.juggle);
      if (hit.slamDown) this.vy = -14;
      this.vel.set(hit.dir.x * 0.4, 0, hit.dir.z * 0.4);
      if (this.hp <= 0) { this.die(); return 'killed'; }
      return 'hit';
    }
    const brokenBonus = this.state === 'broken' ? 1.4 : 1;
    this.hp -= hit.dmg * brokenBonus; this.hitFlash = 1;
    if (this.state !== 'broken') this.post += hit.post * D.enemyPosture;
    if (this.hp <= 0) { this.die(); return 'killed'; }
    if (this.post >= this.maxPost && this.state !== 'broken') { this.breakPosture(); return 'broken'; }
    if (this.state !== 'broken') this.flinch(hit);
    return 'hit';
  }
  flinch(hit) {
    // light enemies are interrupted by hits unless they're already mid-swing
    const mid = this.state === 'attack' && this.anim.t >= this.cur.active[0];
    if (mid && !hit.heavy && !hit.knock) return;
    this.setState('hurt', this.reaction(hit), { blend: 0.03 });
    const k = hit.knock || (hit.heavy ? 3.5 : 1.6);
    this.vel.set(hit.dir.x * k, 0, hit.dir.z * k);
    this.game.tokens.release(this);
  }
  // pick the flinch that matches the blow (humanoids only; others use their one hurt clip)
  reaction(hit) {
    const C = this.clips;
    if (!C.hurtA || this.hurtClip !== undefined && this.hurtClip !== 'hurt') return this.hurtClip || 'hurt';
    if (hit.stab) return 'hurtGut';
    if (hit.heavy) return 'hurtHeavy';
    if (hit.sweep) {
      const side = hit.sweep.x * -Math.cos(this.yaw) + hit.sweep.z * Math.sin(this.yaw);   // + = the cut pushes toward its right
      if (Math.abs(side) > 0.35) return side > 0 ? 'hurtA' : 'hurtB';
    }
    return 'hurt';
  }
  onParried(perfect, hit) {
    this.post += (this.cur?.post || 20) * (perfect ? 2.0 : 1.1) * this.game.diff.enemyPosture;
    this.lastHit = this.time;
    if (this.post >= this.maxPost) { this.breakPosture(); return; }
    if (this.recoilsOn(perfect)) {
      this.setState('recoil', 'blockHit', { blend: 0.03 });
      this.vel.set(-hit.dir.x * 2.5, 0, -hit.dir.z * 2.5); this.recoilT = perfect ? 0.85 : 0.5;
      this.game.tokens.release(this);
    }
  }
  recoilsOn() { return true; }
  breakPosture() {
    this.post = this.maxPost; this.setState('broken', this.brokenClip || 'kneelBroken', { blend: 0.05 });
    this.vel.set(0, 0, 0); this.game.tokens.release(this);
    sfx.postureBreak(); this.game.fx.flash(this.hitPoint(), 2.2, 0.35, 0xffd27a);
  }
  land(v) {
    this.game.fx.ashBurst(this.pos.clone().setY(0.2), 26, undefined, 3); sfx.step(true); this.game.fx.addShake(0.2);
    if (v < -9) { this.hp -= 10; if (this.hp <= 0) return this.die(); }
    this.setState('downed', this.downClip || 'downed', { blend: 0.05 });
  }
  stDowned(dt) { this.brake(dt, 6); this.anim.update(dt, P.ready); if (this.t > 1.25) { this.setState('chase'); this.anim.stop(0.25); this.cool = 0.5; } }
  stAir(dt) { this.brake(dt, 1.5); this.anim.update(dt, P.ready); }
  stBroken(dt) {
    this.brake(dt, 6); this.anim.update(dt, P.ready);
    if (this.t > 2.6) { this.post = this.maxPost * 0.45; this.setState('recover', 'getUp', { blend: 0.1 }); this.cool = 0.9; }
  }
  beginFinished(player) { this.setState('finished'); this.vel.set(0, 0, 0); this.yaw = yawTo(this.pos, player.pos); }
  finisherHit(p) { if (p) this.lastBlow = { heavy: true, dir: new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)) }; this.hp = 0; this.die(); }
  die() {
    this.alive = false; this.hittable = false; this.solid = false; this.state = 'dead'; this.t = 0;
    // humans fall the way the last blow sends them: back from a stab or a heavy hit, spun aside by a sweep, else to the knees and down
    const h = this.lastBlow || {}, C = this.clips;
    let clip = this.deathClip || 'death';
    if (!this.deathClip && C.deathBack) {
      const r = Math.random();
      clip = h.heavy || h.stab ? (r < 0.75 ? 'deathBack' : 'deathFwd') : h.spin ? 'deathSide' : r < 0.4 ? 'deathFwd' : r < 0.7 ? 'deathSide' : 'deathBack';
      if (clip === 'deathBack' && h.dir) this.yaw = Math.atan2(-h.dir.x, -h.dir.z);   // face the blow, fall away from it
    }
    this.deathAnim = clip; this.poured = false; this.wDrop = null;
    this.anim.play(C[clip], { blend: 0.05 });
    this.game.tokens.release(this); this.game.onEnemyDeath(this);
  }
  // the dead let go: the blade slips from the hand, falls and settles flat on the stones
  dropWeapon(dt) {
    const w = this.rig.weapon; if (!w || this.isBoss || this.rig.isCreature) return;
    if (!this.wDrop) {
      if (this.t < 0.35) return;
      this.wParent = w.parent; this.rig.weaponDropped = true; this.game.scene.attach(w);
      const q0 = w.quaternion.clone(), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.random() * 6.28, 0, 'YXZ'));
      this.wDrop = { t: 0, y0: w.position.y, q0, q1, vx: (Math.random() - 0.5) * 1.2, vz: (Math.random() - 0.5) * 1.2, landed: false };
    }
    const d = this.wDrop; if (d.landed) return;
    d.t += dt; const u = Math.min(1, d.t / 0.45);
    w.position.y = Math.max(0.04, d.y0 * (1 - u * u)); w.position.x += d.vx * dt; w.position.z += d.vz * dt;
    w.quaternion.slerpQuaternions(d.q0, d.q1, u);
    if (u >= 1) { d.landed = true; sfx.enemyStep?.('man', Math.max(0, 1 - this.distP() / 16)); this.game.fx.ashBurst(w.position.clone(), 6, undefined, 1); }
  }
  restoreWeapon() {
    const w = this.rig.weapon; if (!w || !this.wDrop) return;
    (this.wParent || this.rig.J.rHand).attach(w); this.wDrop = null; this.rig.weaponDropped = false; w.visible = true;
  }
  stDead(dt) {
    this.dropWeapon(dt);
    this.anim.update(dt, P.ready); this.brake(dt, 6);
    this.pos.addScaledVector(this.vel, dt); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    if (this.wounds) {
      const dur = this.clips[this.deathAnim]?.dur || 1.2, G = this.game;
      // the body hits the stone: a thud of dust, then blood seeps out from under it
      if (!this.poured && this.t > dur * 0.62) {
        this.poured = true;
        const c = (this.rig.J.chest || this.rig.J.mid || this.rig.J.hips || this.root).getWorldPosition(new THREE.Vector3());
        G.fx.ashBurst(c.clone().setY(0.15), 14, new THREE.Color(0.36, 0.33, 0.3), 1.6); sfx.thud?.();
        if (!this.molten) G.blood.pool(c.x, c.z, (this.rig.isCreature ? 1.1 : 1.5) + Math.random() * 0.5); else G.fx.emberRise(c, 30);
      }
      // lie where they fell, then burn away to ash from creeping ember edges
      const keep = G.enemies.filter(x => x.state === 'dead').length > 6 ? 8 : 20;
      if (this.t > keep) {
        const u = Math.min(1, (this.t - keep) / 2.6); this.wounds.dissolve(0.02 + u);
        if (Math.random() < 0.35) { const p = this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.1 + Math.random() * 0.2, (Math.random() - 0.5) * 1.2)); G.fx.ashBurst(p, 2, new THREE.Color(0.22, 0.2, 0.19), 0.6); if (Math.random() < 0.2) G.fx.emberRise(p, 1); }
        if (!this.crumbled) { this.crumbled = true; sfx.crumble(); }
        if (u >= 1) { this.root.visible = false; this.state = 'gone'; if (this.wDrop && this.rig.weapon) this.rig.weapon.visible = false; }
      }
      return;
    }
    if (this.t > 1.1) {   // crumble to ash
      const u = Math.min(1, (this.t - 1.1) / 0.9);
      this.root.scale.set(1 + u * 0.1, 1 - u * 0.95, 1 + u * 0.1);
      if (Math.random() < 0.7) this.game.fx.ashBurst(this.pos.clone().setY(0.4 + Math.random() * this.rig.height * (1 - u)), 3, undefined, 1.2);
      if (!this.crumbled) { this.crumbled = true; sfx.crumble(); }
      if (u >= 1) { this.root.visible = false; this.state = 'gone'; }
    }
  }
}

// ======================= Hollowed Footman =======================
export class Footman extends Enemy {
  constructor(game, spawn) {
    super(game, spawn);
    this.maxHp = 95; this.maxPost = 70; this.postRegen = 9; this.runSpeed = 3.6; this.speedMul = 1; this.airClip = 'airHurt';
    this.attacks = {
      slash: { clip: 'light1', wind: 0.3, speed: 0.95, active: [0.15, 0.25], dmg: 24, post: 20, range: 2.3, arc: 110, lunge: 1.4, track: 3.5, next: 'back', nextChance: 0.45 },
      back: { clip: 'light2', wind: 0.42, speed: 0.95, active: [0.14, 0.24], dmg: 22, post: 18, range: 2.3, arc: 110, lunge: 1.0, track: 2.5 },
      thrust: { clip: 'light4', wind: 0.38, speed: 0.95, active: [0.26, 0.38], dmg: 28, post: 22, range: 2.9, arc: 35, lunge: 2.4, track: 3 },
      overhead: { clip: 'light3', wind: 0.3, speed: 0.9, active: [0.22, 0.32], dmg: 32, post: 26, range: 2.4, arc: 60, lunge: 1.2, track: 2.5, weight: 1.5 },
    };
    const rig = buildHumanoid({ armor: 0x4a4540, cloth: 0x332a22, under: 0x231d19, trim: 0x5a4a32, helm: spawn.hood ? 'hood' : 'knight', weapon: spawn.sergeant ? 'greatsword' : 'rusty', shield: true, eyes: 0xff7a2a, capeColor: 0x2c241f, cape: !spawn.hood });
    if (spawn.sergeant) {
      // the sergeant: a two-handed blade, slower and far heavier blows, harder to put down
      rig.weapon.scale.setScalar(0.78);
      this.maxHp = 150; this.maxPost = 100; this.runSpeed = 3.3; this.swingWeight = 1.8; this.reachBonus = 1.15;
      for (const a of Object.values(this.attacks)) { a.wind *= 1.12; a.dmg = Math.round(a.dmg * 1.45); a.post = Math.round(a.post * 1.4); a.range += 0.6; a.weight = Math.max(1.6, (a.weight || 1) * 1.4); a.speed *= 0.92; }
    }
    // the Tripo-made undead: hooded pilgrims, heavier sergeants, and the rank-and-file soldiers
    const want = spawn.hood ? 'undead_pilgrim' : spawn.sergeant ? 'undead_sergeant' : 'undead_footman';
    dressRig(rig, SKINS[want] ? want : 'undead_footman', { height: 1.8, yaw: -Math.PI / 2 });
    this.init(rig, CLIPS);
    this.stance = P.ready;
    this.bladeBlood = game.blood.coatBlade(rig.weapon);   // their blades redden as they cut you
  }
  think(dt) {
    const p = this.player, d = this.distP();
    switch (this.state) {
      case 'idle':
        this.brake(dt); this.anim.update(dt, this.spawn.kneel ? P.kneel : P.relaxed);
        if (d < 15 || this.aggro) { this.aggro = true; this.setState('chase'); this.anim.stop(0.4); }
        break;
      case 'chase': case 'circle': {
        if (!p.alive) { this.brake(dt); this.moveAnim(dt); break; }
        // react to the player's swings by raising the shield
        if (p.state === 'attack' && d < 3.2 && Math.random() < dt * 4 && this.cool <= 0) {
          if (Math.random() < 0.42) { this.setState('block', 'block', { blend: 0.08 }); this.blockT = 0.6 + Math.random() * 0.6; break; }
          this.cool = 0.4;
        }
        this.cool -= dt;
        const has = this.game.tokens.request(this);
        if (has && d > 2.0) this.approach(dt, d > 6 ? this.runSpeed : 2.4);
        else if (has) {
          this.brake(dt); this.face(dt, 6);
          if (this.cool <= 0) { const r = Math.random(); this.beginAttack(r < 0.45 ? 'slash' : r < 0.7 ? 'thrust' : 'overhead'); break; }
        } else this.circle(dt, 4.6, 2.0);
        this.moveAnim(dt);
        break;
      }
      case 'attack': this.stAttack(dt); this.anim.update(dt, this.locoBase(dt, 0)); break;
      case 'block':
        this.brake(dt); this.face(dt, 5); this.anim.update(dt, this.locoBase(dt, 0));
        if (this.t > this.blockT) { this.setState('chase'); this.anim.stop(0.15); this.cool = 0.25; }
        break;
      case 'recover':
        this.cool -= dt; this.face(dt, 3);
        if (this.t < 0.5) this.brake(dt); else this.steer(dt, this.pos.x - p.pos.x, this.pos.z - p.pos.z, 1.4);   // back off a little
        this.moveAnim(dt);
        if (this.cool <= 0) { this.game.tokens.release(this); this.setState('chase'); this.cool = 0.4 + Math.random() * 0.8; }
        break;
      case 'hurt': this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 0.42) { this.setState('chase'); this.cool = 0.3; } break;
      case 'recoil': this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > this.recoilT) { this.setState('chase'); this.anim.stop(0.2); this.cool = 0.5; } break;
      case 'broken': this.stBroken(dt); break;
      case 'finished': this.anim.update(dt, P.kneel); break;
      case 'air': this.stAir(dt); break;
      case 'downed': this.stDowned(dt); break;
    }
  }
}

// ======================= Ash Hound =======================
export class Hound extends Enemy {
  constructor(game, spawn) {
    super(game, spawn);
    this.maxHp = 60; this.maxPost = 40; this.postRegen = 10; this.runSpeed = 6.5; this.speedMul = 1; this.radius = 0.5;
    this.hurtClip = 'hurt'; this.brokenClip = 'stagger'; this.deathClip = 'death';
    this.attacks = {
      bite: { clip: 'bite', wind: 0.72, speed: 1.1, active: [0.37, 0.48], dmg: 18, post: 12, range: 1.9, arc: 80, lunge: 2.2, track: 5, next: 'bite', nextChance: 0.3 },
      pounce: { clip: 'pounce', wind: 0.7, speed: 1.0, active: [0.68, 0.95], dmg: 30, post: 20, range: 1.9, arc: 90, lunge: 6.0, leap: true, red: true, track: 4, weight: 1.6 },
    };
    // the scanned Tripo hound when it loaded, the old stand-in otherwise
    const real = CREATURES.hound ? buildCreatureRig('hound', 1.7) : null;
    this.real = !!real; if (real) { this.bodyHalf = 0.45; this.radius = 0.42; real.scale = 0.75; }   // scale here only sizes its warning flashes
    this.init(real || buildHound({ scale: 1.1 }), real ? CHOUND_CLIPS : HOUND_CLIPS);
  }
  beginAttack(name) { super.beginAttack(name); sfx.growl(Math.max(0.2, 1 - this.distP() / 20)); }
  locoBase(dt, s) { return this.real ? hound2Loco(this.phase, s, this.time) : houndLoco(this.phase, s, this.time); }
  moveAnim(dt) { const sp = Math.hypot(this.vel.x, this.vel.z); this.phase += dt * (4 + sp * 1.6); this.stepSound('paw', sp); this.anim.update(dt, this.locoBase(dt, sp / this.runSpeed)); }
  stBroken(dt) {
    this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0));
    if (this.t > 2.4) { this.post = this.maxPost * 0.4; this.setState('chase'); this.anim.stop(0.3); this.cool = 0.6; }
  }
  think(dt) {
    const p = this.player, d = this.distP();
    switch (this.state) {
      case 'idle':
        this.brake(dt); this.anim.update(dt, this.real ? houndFeed(this.phase, this.time + this.spawn.x) : this.locoBase(dt, 0));
        if (d < (this.game.mini?.alive ? 7 : 17) || this.aggro) { this.aggro = true; this.setState('howl', 'howl', { blend: 0.1 }); sfx.howl(Math.max(0.25, 1 - d / 30)); }
        break;
      case 'howl': this.brake(dt); this.face(dt, 4); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 1.1) { this.setState('chase'); this.anim.stop(0.2); this.cool = Math.random(); } break;
      case 'chase': {
        if (!p.alive) { this.brake(dt); this.moveAnim(dt); break; }
        this.cool -= dt;
        const has = this.game.tokens.request(this);
        if (has && this.cool <= 0 && d > 3.8 && d < 6.5 && Math.random() < dt * 1.4) { this.beginAttack('pounce'); break; }
        if (has && d < 2.2 && this.cool <= 0) { this.brake(dt); this.beginAttack('bite'); break; }
        if (has && d > 2.0) this.approach(dt, d > 7 ? this.runSpeed : 4.2);
        else this.circle(dt, has ? 3 : 5.5, 4.2);
        this.moveAnim(dt);
        break;
      }
      case 'attack': this.stAttack(dt); this.anim.update(dt, this.locoBase(dt, 0)); break;
      case 'recover':
        this.cool -= dt; this.steer(dt, this.pos.x - p.pos.x, this.pos.z - p.pos.z, 3.5); this.face(dt, 4); this.moveAnim(dt);
        if (this.cool <= 0) { this.game.tokens.release(this); this.setState('chase'); this.cool = 0.6 + Math.random(); }
        break;
      case 'hurt': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 0.38) { this.setState('chase'); this.cool = 0.4; } break;
      case 'recoil': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > this.recoilT) { this.setState('chase'); this.anim.stop(0.2); this.cool = 0.6; } break;
      case 'broken': this.stBroken(dt); break;
      case 'finished': this.anim.update(dt, this.locoBase(dt, 0)); break;
      case 'air': this.brake(dt, 1.5); this.anim.update(dt, this.locoBase(dt, 0)); break;
      case 'downed': this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 1.0) { this.setState('chase'); this.anim.stop(0.25); this.cool = 0.5; } break;
    }
  }
  recoverTime() { return 0.7 + Math.random() * 0.7; }
}


// ======================= The Gorgemaw =======================
// A slag-fed beast that climbed out of the ember river onto the causeway. Mini-boss: claws and a bite you can parry,
// a charge and globs of molten slag you must dodge, and a roar that leaves its glowing heart open to the blade.
const SLAG_HOT = new THREE.Color(1, 0.45, 0.1);
export class Gorgemaw extends Enemy {
  constructor(game, spawn) {
    super(game, spawn);
    this.isMini = true; this.launchable = false; this.molten = true;
    this.maxHp = 1150; this.maxPost = 240; this.postRegen = 11; this.runSpeed = 5.4; this.speedMul = 1; this.radius = 1.15; this.bodyHalf = 1.7;
    this.name = 'Gorgemaw'; this.title = 'Risen from the Ember River';
    this.swingWeight = 2.4; this.hurtClip = 'hurt'; this.brokenClip = 'stagger'; this.deathClip = 'death';
    this.attacks = {
      claw: { clip: 'claw', wind: 0.75, speed: 1.0, active: [0.44, 0.58], dmg: 40, post: 30, range: 4.4, arc: 120, from: 1.4, lunge: 1.6, track: 3, weight: 2.2, next: 'bite', nextChance: 0.4 },
      bite: { clip: 'bite', wind: 0.78, speed: 1.0, active: [0.48, 0.64], dmg: 50, post: 34, range: 3.6, arc: 60, from: 2.2, lunge: 3.2, track: 3.2, weight: 2.4 },
      charge: { clip: 'charge', wind: 0.8, speed: 1.0, active: [0.78, 1.26], dmg: 52, post: 40, range: 2.6, arc: 160, from: 1.6, lunge: 15, leap: true, red: true, track: 2.4, weight: 2.8, knock: 8 },
      spit: { clip: 'spit', wind: 0.85, speed: 1.0, active: [0.64, 0.7], spit: true, red: true, track: 5 },
      roar: { clip: 'roar', wind: 0.75, speed: 1.0, active: [0.68, 0.8], dmg: 26, post: 40, shock: 5.6, shockAt: 0.6, red: true, track: 1, weight: 2.6 },
    };
    const rig = CREATURES.gorgemaw ? buildCreatureRig('gorgemaw', 6) : null;
    this.real = !!rig;
    if (!rig) { this.init(buildHound({ scale: 2.6 }), HOUND_CLIPS); return; }
    rig.scale = 1.6;   // sizes its warning flashes only
    this.globs = []; this.pools = [];
    const geo = new THREE.SphereGeometry(0.32, 12, 8);
    this.globMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.3, 0.3), toneMapped: false });
    // a splash of slag: a ragged puddle of cooling crust split by glowing cracks; uHeat falls as it cools
    this.poolMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uHeat: { value: 1 }, uSeed: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uHeat, uSeed, uT;
        float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y); }
        vec2 sc(vec2 x){ vec2 i = floor(x), f = fract(x); float d1 = 8., d2 = 8.;
          for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 g = vec2(float(a), float(b)), o = vec2(sh(i + g + uSeed), sh(i + g + uSeed + 7.)); vec2 r = g + o - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
          return vec2(sqrt(d1), sqrt(d2)); }
        void main(){
          float r = length(vP) / 1.25, a = atan(vP.y, vP.x);
          float rim = .78 + sn(vec2(a * 2.2, uSeed)) * .3;                                   // ragged splash outline
          float mask = 1. - smoothstep(rim - .12, rim, r); if (mask <= 0.) discard;
          vec2 wp = vP * 2.2 + (vec2(sn(vP * 1.7 + uSeed), sn(vP * 1.7 + uSeed + 3.)) - .5) * 1.1; vec2 c = sc(wp); float gap = c.y - c.x;
          float crack = (1. - smoothstep(.0, .055, gap)) + exp(-gap * 14.) * .3;
          float hot = clamp(crack * (.4 + uHeat * .9) + uHeat * uHeat * .5 * (1. - r), 0., 1.) * (.85 + .15 * sin(uT * 3. + vP.x * 4.));
          vec3 crust = vec3(.012, .01, .009) + vec3(.05, .012, .0) * uHeat * (1. - r);
          vec3 glow = mix(vec3(.7, .1, .01), vec3(1.4, .6, .15), hot) * 1.6;
          gl_FragColor = vec4(mix(crust, glow, hot * uHeat), mask * (.9 * min(1., uHeat * 3. + .35))); }`,
    });
    this.poolGeo = new THREE.CircleGeometry(1.25, 28).rotateX(-Math.PI / 2);
    this.globGeo = geo;
    this.init(rig, GORGE_CLIPS);
  }
  reset() {
    super.reset();
    this.state = 'dormant'; this.engaged = false; this.exposedT = 0; this.roarCd = 0; this.spitCd = 3; this.chargeCd = 4; this.cool = 1;
    if (this.rig?.heart) this.rig.heart.value = 0;
    for (const g of this.globs || []) g.mesh.removeFromParent(); for (const p of this.pools || []) p.mesh.removeFromParent();
    this.globs = []; this.pools = [];
    if (this.real) this.anim.apply(GORGE_POSES.sleep);
    // it waits below the causeway's edge, clinging to the gorge wall
    this.pos.x = this.spawn.x + 9.2; this.y = -3.4; this.noClamp = true; this.root.visible = false; this.lurking = true; this.hittable = false; this.solid = false;
    this.root.position.set(this.pos.x, this.y, this.pos.z);
  }
  locoBase(dt, s) { return this.real ? gorgeLoco(this.phase, s, this.time) : houndLoco(this.phase, s, this.time); }
  moveAnim(dt) { const sp = Math.hypot(this.vel.x, this.vel.z); this.phase += dt * (2.2 + sp * 0.9); this.stepSound('beast', sp); this.anim.update(dt, this.locoBase(dt, sp / this.runSpeed)); }
  hitPoint() { return this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 0.9, 1.5, Math.cos(this.yaw) * 0.9)); }
  mouth() { return this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 2.9, 1.7, Math.cos(this.yaw) * 2.9)); }
  recoilsOn(perfect) { return perfect && Math.random() < 0.6; }
  flinch(hit) {
    // a beast this size shrugs off most blows; only charged or heavy hits outside its swings make it flinch
    if (hit.heavy && this.state === 'recover' && Math.random() < 0.4) { this.setState('hurt', 'hurt', { blend: 0.05 }); this.vel.set(hit.dir.x, 0, hit.dir.z); }
  }
  receive(hit) {
    // while it pants after a roar, the molten heart is open: blows bite deep
    if (this.exposedT > 0 && hit.dmg) {
      hit = { ...hit, dmg: hit.dmg * 1.8, post: (hit.post || 0) * 1.5 };
      this.game.fx.sparkBurst(this.hitPoint(), hit.dir, 18, SLAG_HOT, 6);
    }
    return super.receive(hit);
  }
  finisherHit(p) {
    if (p) this.lastBlow = { heavy: true, dir: new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)) };
    this.hp -= this.maxHp * 0.18; this.post = 0;
    if (this.hp <= 0) { this.hp = 0; this.die(); return; }
    this.setState('recover'); this.anim.stop(0.3); this.cool = 1.4;
  }
  beginAttack(name) { super.beginAttack(name); this.spat = false; if (name !== 'roar' && name !== 'spit') sfx.growl(Math.max(0.3, 1 - this.distP() / 30), true); }
  awaken() {
    if (this.engaged) return;
    this.engaged = true; this.aggro = true; this.game.mini = this; this.game.miniIntroT = 2.6;
    this.setState('climb'); this.root.visible = true; this.lurking = false; this.yaw = -Math.PI / 2;
    const G = this.game; sfx.bossRoar(); setTimeout(() => G.fx.addShake(0.7), 1000); playMusic('music_battle', 0.4);
    G.hud.big(this.name.toUpperCase(), this.title, '', 3);
    this.prevObjective = document.getElementById('objText')?.textContent || ''; setObjective('Slay the Gorgemaw');
  }
  stBroken(dt) {
    this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0));
    if (this.t > 3.0) { this.post = this.maxPost * 0.35; this.setState('chase'); this.anim.stop(0.4); this.cool = 0.8; }
  }
  pick(d) {
    const enraged = this.hp01 < 0.65;
    if (enraged && this.roarCd <= 0 && d < 8) return 'roar';
    if (this.chargeCd <= 0 && d > 7 && d < 17 && Math.random() < 0.55) return 'charge';
    if (this.spitCd <= 0 && d > 5.5 && d < 20) return 'spit';
    if (d < 4.6) return Math.random() < 0.6 ? 'claw' : 'bite';
    return null;
  }
  think(dt) {
    const p = this.player, d = this.distP();
    this.updateSlag(dt);
    if (this.rig.heart) this.rig.heart.value += ((this.exposedT > 0 ? 1 : this.hp01 < 0.65 ? 0.25 : 0) - this.rig.heart.value) * Math.min(1, dt * 4);
    this.roarCd -= dt; this.spitCd -= dt; this.chargeCd -= dt;
    switch (this.state) {
      case 'dormant':
        this.brake(dt); this.anim.update(dt, GORGE_POSES.sleep);
        if (p.alive && (Math.hypot(p.pos.x - this.spawn.x, p.pos.z - this.spawn.z) < 12.5 || this.aggro)) this.awaken();
        break;
      case 'climb': {   // heave up over the parapet and crash down onto the stones
        const u = Math.min(1, this.t / 1.35), k = u * u * (3 - 2 * u);
        this.vel.set(0, 0, 0); this.vy = 0;
        this.pos.x = this.spawn.x + 9.2 - 7.4 * k; this.y = -3.4 * (1 - u) + Math.sin(u * Math.PI) * 1.8;
        this.anim.update(dt, u < 0.75 ? GORGE_POSES.rear : GORGE_POSES.charge);
        if (u < 0.5 && Math.random() < 0.5) this.game.fx.ashBurst(new THREE.Vector3(this.spawn.x + 6.6, 0.2, this.pos.z + (Math.random() - 0.5) * 3), 4, undefined, 2);
        if (u >= 1) {
          this.y = 0; this.noClamp = false; this.hittable = true; this.solid = true;
          const G = this.game; G.fx.addShake(0.9); G.fx.ring(this.pos, 7, 0.6, 0xffa040, 0.6); G.fx.ashBurst(this.pos.clone().setY(0.3), 60, undefined, 6); sfx.slam();
          this.setState('intro', 'intro', { blend: 0.15 }); this.t = 0.8; this.anim.t = 0.8;   // skip the sleeping start of the roar
        }
        break;
      }
      case 'intro': this.brake(dt); this.face(dt, 1.5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 2.7) { this.setState('chase'); this.anim.stop(0.3); this.cool = 0.5; } break;
      case 'chase': {
        if (!p.alive) { this.brake(dt); this.moveAnim(dt); break; }
        this.cool -= dt;
        const want = this.cool <= 0 ? this.pick(d) : null;
        if (want) { this.brake(dt, 8); this.beginAttack(want); if (want === 'roar') this.roarCd = 15; if (want === 'spit') this.spitCd = 7 + Math.random() * 3; if (want === 'charge') this.chargeCd = 8 + Math.random() * 3; break; }
        if (d > 4.2) this.approach(dt, d > 10 ? this.runSpeed : 3.4);
        else { this.brake(dt, 4); this.face(dt, 2.5); }
        this.moveAnim(dt);
        break;
      }
      case 'attack':
        this.stAttack(dt); this.anim.update(dt, this.locoBase(dt, 0));
        if (this.cur?.spit && !this.spat && this.anim.t >= this.cur.active[0]) { this.spat = true; this.spitSlag(); }
        if (this.state === 'attack' && this.cur?.name === 'roar' && this.anim.t >= 0.8 && !this.roared) { this.roared = true; sfx.bossRoar(); }
        // the charge tears up the causeway: dust and grit kicked out behind it, the ground shaking under the player
        if (this.state === 'attack' && this.cur?.name === 'charge' && this.anim.t >= this.cur.active[0] - 0.05 && this.anim.t <= this.cur.active[1]) {
          if (Math.random() < 0.7) this.game.fx.ashBurst(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.15, (Math.random() - 0.5) * 2)), 6, undefined, 2.5);
          this.game.fx.addShake(Math.max(0, 0.35 * (1 - this.distP() / 18)));
          if (Math.random() < 0.25) sfx.enemyStep('beast', Math.max(0, 1 - this.distP() / 30));
        }
        break;
      case 'recover':
        this.cool -= dt; this.brake(dt, 5); this.face(dt, 2); this.moveAnim(dt);
        if (this.cool <= 0) this.setState('chase');
        break;
      case 'exposed':
        this.brake(dt, 6); this.anim.update(dt, this.locoBase(dt, 0)); this.exposedT -= dt;
        if (Math.random() < dt * 14) this.game.fx.emberRise(this.hitPoint(), 1);
        if (this.exposedT <= 0) { this.exposedT = 0; this.setState('chase'); this.anim.stop(0.4); this.cool = 0.3; }
        break;
      case 'hurt': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 0.45) { this.setState('chase'); this.cool = 0.3; } break;
      case 'recoil': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > this.recoilT) { this.setState('chase'); this.anim.stop(0.2); this.cool = 0.5; } break;
      case 'broken': this.stBroken(dt); break;
      case 'finished': this.anim.update(dt, this.locoBase(dt, 0)); break;
      default: this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 1) this.setState('chase');
    }
  }
  endAttack(a) {
    this.roared = false;
    if (a.name === 'roar' && this.state === 'attack') {   // the roar spends it: it pants with the heart showing
      this.exposedT = 4.2; this.setState('exposed', 'exposed', { blend: 0.15 });
      if (!this.game.hints.has('heart')) { this.game.hints.add('heart'); this.game.hud.toast('Its heart is open. Strike now!', 2.6); }
      return;
    }
    super.endAttack(a);
  }
  recoverTime() { return 0.8 + Math.random() * 0.7; }
  // ---------- molten slag ----------
  spitSlag() {
    const p = this.player, G = this.game, from = this.mouth();
    const lead = new THREE.Vector3(p.vel.x, 0, p.vel.z).multiplyScalar(0.55);
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    sfx.flame(); G.fx.flash(from, 2.2, 0.25, 0xff8a2a);
    [0, -2.4, 2.4].forEach((o, i) => {
      const to = p.pos.clone().add(lead).addScaledVector(side, o + (Math.random() - 0.5) * 0.8).setY(0);
      G.world.clamp(to, 0.5);
      const mesh = new THREE.Mesh(this.globGeo, this.globMat); mesh.position.copy(from); G.scene.add(mesh);
      this.globs.push({ mesh, from: from.clone(), to, t: -i * 0.12, dur: 0.85 + flatDist(from, to) * 0.025 });
      G.fx.ring(to, 1.5, 0.9, 0xff3a10, 0.25);   // where it will land
    });
  }
  updateSlag(dt) {
    const G = this.game, p = this.player;
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const g = this.globs[i]; g.t += dt; if (g.t < 0) continue;
      const u = Math.min(1, g.t / g.dur);
      g.mesh.position.lerpVectors(g.from, g.to, u); g.mesh.position.y = g.from.y * (1 - u) + Math.sin(u * Math.PI) * 3.2;
      if (Math.random() < 0.7) G.fx.emberRise(g.mesh.position, 1);
      if (u >= 1) {
        g.mesh.removeFromParent(); this.globs.splice(i, 1);
        G.fx.ring(g.to, 2.0, 0.4, 0xff7a2a, 0.4); G.fx.flash(g.to.clone().setY(0.3), 2.4, 0.3, 0xff6a20);
        G.fx.sparkBurst(g.to.clone().setY(0.2), new THREE.Vector3(0, 1, 0), 20, SLAG_HOT, 6); G.fx.addShake(0.25); sfx.thud();
        if (p.alive && flatDist(g.to, p.pos) < 1.5 + p.radius && p.y < 0.6) {
          const dir = new THREE.Vector3(p.pos.x - g.to.x, 0, p.pos.z - g.to.z).normalize();
          p.receive({ from: this, dmg: 24, post: 20, dir, weight: 1.6, unblockable: true, knock: 4 });
        }
        const mesh = new THREE.Mesh(this.poolGeo, this.poolMat.clone()); mesh.material.uniforms.uSeed.value = Math.random() * 50; mesh.position.copy(g.to).setY(0.04); mesh.rotation.y = Math.random() * 6.28; G.scene.add(mesh);
        this.pools.push({ mesh, p: g.to, t: 4.5, tick: 0 });
      }
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const q = this.pools[i]; q.t -= dt; q.tick -= dt;
      q.mesh.material.uniforms.uHeat.value = Math.min(1, q.t / 4.5) ** 0.8; q.mesh.material.uniforms.uT.value = this.time;
      if (Math.random() < dt * 6) G.fx.emberRise(q.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.05, (Math.random() - 0.5) * 1.6)), 1);
      // standing in the slag burns
      if (q.tick <= 0 && p.alive && flatDist(q.p, p.pos) < 1.2 + p.radius * 0.5 && p.y < 0.3 && !p.iframe) {
        q.tick = 0.5; p.hp -= 7; G.fx.flash(p.pos.clone().setY(0.4), 1, 0.15, 0xff6a20); if (p.hp <= 0) { p.hp = 0; p.die?.(); }
      }
      if (q.t <= 0) { q.mesh.removeFromParent(); q.mesh.material.dispose(); this.pools.splice(i, 1); }
    }
  }
  die() {
    super.die();
    if (this.rig.heart) this.rig.heart.value = 0; stopMusic(3);
    const G = this.game; G.fx.flash(this.hitPoint(), 5, 0.5, 0xff7a2a); G.fx.addShake(0.8); sfx.bossRoar();
    setTimeout(() => { if (G.mini === this) { G.mini = null; G.hud.big('BEAST FELLED', 'Its ember heart warms your flask: +1 Flask', 'gold', 3.2); sfx.felled(false); if (this.prevObjective) setObjective(this.prevObjective);
      const p = G.player; if (!this.rewarded) { this.rewarded = true; p.bonusFlasks = (p.bonusFlasks || 0) + 1; p.maxFlasks += 1; setTimeout(() => sfx.reward(), 700); p.flasks = Math.min(p.maxFlasks, p.flasks + 1); } } }, 1600);
  }
}

// ======================= The Hollow Warden =======================
// The last captain of the causeway. He still holds the bridge under an order no one ever revoked.
export class Warden extends Enemy {
  constructor(game, spawn) {
    super(game, spawn);
    this.isBoss = true; this.launchable = false;
    this.maxHp = 1500; this.maxPost = 260; this.postRegen = 12; this.runSpeed = 4.6; this.speedMul = 1; this.radius = 0.95;
    this.name = 'The Hollow Warden'; this.title = 'Last Captain of the Causeway';
    this.swingWeight = 2.2;
    // other guardians reuse the Warden's fighting with their own body: spawn.look = { skin, scale, height, name, title, hp, reach }
    const L = this.look = spawn.look || null;
    const A = this.attacks = {
      cleave: { clip: 'light1', wind: 0.26, speed: 0.78, active: [0.15, 0.26], dmg: 42, post: 30, range: 4.3, arc: 130, lunge: 2.2, track: 2.4, weight: 2, next: 'back', nextChance: 0.7 },
      back: { clip: 'light2', wind: 0.4, speed: 0.78, active: [0.14, 0.25], dmg: 40, post: 28, range: 4.3, arc: 130, lunge: 1.6, track: 2.0, weight: 2, next: 'slam', nextChance: 0.45 },
      slam: { clip: 'light3', wind: 0.28, speed: 0.72, active: [0.22, 0.33], dmg: 56, post: 42, range: 4.4, arc: 60, lunge: 1.4, track: 1.8, weight: 2.6, final: true },
      thrust: { clip: 'light4', wind: 0.3, speed: 0.72, active: [0.26, 0.4], dmg: 46, post: 34, range: 5.8, arc: 30, lunge: 5.0, track: 2.6, weight: 2.2, final: true },
      sweep: { clip: 'sweep', wind: 0.27, speed: 0.78, active: [0.24, 0.4], dmg: 50, post: 30, range: 4.7, arc: 250, lunge: 0.8, track: 2.2, red: true, weight: 2.4, final: true },
      // phase two
      delayed: { clip: 'light3', wind: 0.13, speed: 0.85, active: [0.22, 0.33], dmg: 58, post: 44, range: 4.4, arc: 60, lunge: 1.6, track: 2.2, weight: 2.6, final: true },
      quake: { clip: 'light3', wind: 0.26, speed: 0.7, active: [0.22, 0.31], dmg: 50, post: 40, shock: 6.2, shockAt: 2.6, red: true, track: 1.6, weight: 2.8, final: true },
      c1: { clip: 'light1', wind: 0.28, speed: 0.85, active: [0.15, 0.26], dmg: 40, post: 28, range: 4.3, arc: 130, lunge: 2.0, track: 2.4, weight: 2, next: 'c2' },
      c2: { clip: 'light2', wind: 0.4, speed: 0.85, active: [0.14, 0.25], dmg: 40, post: 28, range: 4.3, arc: 130, lunge: 1.6, track: 2.2, weight: 2, next: 'c3' },
      c3: { clip: 'light1', wind: 0.4, speed: 0.85, active: [0.15, 0.26], dmg: 40, post: 28, range: 4.3, arc: 130, lunge: 1.6, track: 2.2, weight: 2, next: 'c4' },
      c4: { clip: 'light4', wind: 0.32, speed: 0.75, active: [0.26, 0.4], dmg: 48, post: 36, range: 5.8, arc: 30, lunge: 4.2, track: 2.4, weight: 2.3, final: true },
    };
    if (L) {
      this.name = L.name; this.title = L.title; this.maxHp = L.hp || this.maxHp; this.radius = L.radius || this.radius; this.runSpeed = L.speed || this.runSpeed;
      for (const a of Object.values(A)) { if (a.range) a.range *= L.reach; if (a.lunge) a.lunge *= L.reach; if (a.shock) a.shock *= L.reach; }
    }
    const rig = buildHumanoid({ scale: L ? L.scale : 1.75, bulk: 1.25, armor: 0x47413c, cloth: 0x2a1c17, under: 0x1c1512, trim: 0x8a6a34, helm: 'warden', weapon: 'greatsword', eyes: 0xff8a3a, capeColor: 0x3a1410 });
    if (L) {   // its own body: the blade stays as the unseen line of the claws (it carries the swing trail)
      dressRig(rig, L.skin, { height: L.height, yaw: L.yaw ?? -Math.PI / 2 });
      rig.weapon.traverse(o => { if (o.isMesh) o.visible = false; });
    }
    // the scanned undead sergeant, grown to the Warden's size, its rusted plate blackened by the fires he has stood in
    else if (dressRig(rig, SKINS.undead_sergeant ? 'undead_sergeant' : 'undead_footman', { height: 1.8 * 1.75, yaw: -Math.PI / 2 })) {
      rig.skin.model.traverse(o => {
        if (!o.isMesh || !o.material) return;
        const m = o.material = o.material.clone();
        m.color.multiply(new THREE.Color(0.5, 0.46, 0.44));
        if (m.roughness !== undefined) m.roughness = Math.max(0.35, m.roughness * 0.8);
        if (m.metalness !== undefined) m.metalness = Math.min(1, m.metalness + 0.15);
      });
      // two embers burn in the helm (placed in the rest pose, then carried by the head bone)
      const head = rig.skin.bones.Head;
      if (head) {
        rig.root.updateMatrixWorld(true);
        const hp = head.getWorldPosition(new THREE.Vector3()), ws = head.getWorldScale(new THREE.Vector3()).x;
        for (const sx of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.1, 0.25), toneMapped: false }));
          const at = hp.clone().add(new THREE.Vector3(sx * 0.03, 0.07, 0.152).multiplyScalar(1.75));
          head.add(eye); eye.position.copy(head.worldToLocal(at)); eye.scale.setScalar(1.75 / ws); (this.eyes ||= []).push(eye);
        }
      }
    }
    this.init(rig, CLIPS);
    this.stance = P.ready; this.reachBonus = L ? 1.25 * L.reach : 1.25;
    this.bladeBlood = L ? null : game.blood.coatBlade(rig.weapon);
    if (L && L.trail) this.trail.mat.uniforms.color.value.set(L.trail);
  }
  reset() { super.reset(); if (this._eyesHot && this.eyes) { for (const ey of this.eyes) { ey.material.color.setRGB(3.2, 1.1, 0.25); ey.scale.multiplyScalar(1 / 1.3); } this._eyesHot = false; } this.phase2 = false; this.speedMul = 1; this.baseGlow = new THREE.Color(0, 0, 0); this.state = 'dormant'; this.sinceRest = 0; this.chain = 0; this.dormantPose(); }
  dormantPose() { this.anim.apply(P.kneel); }
  recoilsOn(perfect) { return perfect && (this.cur?.final || Math.random() < 0.3); }
  flinch(hit) {
    // the Warden only staggers from heavy, charged blows during his recovery
    if (hit.heavy && (this.state === 'recover' || this.state === 'chase') && Math.random() < 0.5) {
      this.setState('hurt', 'hurt', { blend: 0.04 }); this.vel.set(hit.dir.x * 1.5, 0, hit.dir.z * 1.5);
    }
  }
  finisherHit() {
    this.hp -= this.maxHp * 0.2;
    this.post = 0;
    if (this.hp <= 0) { this.hp = 0; this.die(); return; }
    this.setState('recover', 'getUp', { blend: 0.15 }); this.cool = 1.2;
  }
  recoverTime() { return (this.phase2 ? 0.55 : 0.85) + Math.random() * 0.6; }
  pick(d) {
    const r = Math.random();
    if (this.phase2) {
      if (d > 6.5) return r < 0.6 ? 'thrust' : 'quake';
      if (d < 3) return r < 0.4 ? 'sweep' : r < 0.7 ? 'quake' : 'c1';
      return r < 0.3 ? 'c1' : r < 0.5 ? 'delayed' : r < 0.7 ? 'cleave' : r < 0.85 ? 'sweep' : 'quake';
    }
    if (d > 6.5) return 'thrust';
    if (d < 2.8) return r < 0.5 ? 'sweep' : 'cleave';
    return r < 0.55 ? 'cleave' : r < 0.75 ? 'slam' : r < 0.88 ? 'thrust' : 'sweep';
  }
  think(dt) {
    // phase two: embers stream off him and his eyes burn white-hot
    if (this.phase2 && this.alive) {
      if (Math.random() < dt * 18) this.game.fx.emberRise(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 2.2, (Math.random() - 0.5) * 1.4)), 1);
      if (this.eyes && !this._eyesHot) { this._eyesHot = true; for (const ey of this.eyes) { ey.material.color.setRGB(6, 3, 1); ey.scale.multiplyScalar(1.3); } }
    }
    this.thinkWarden(dt);
  }
  thinkWarden(dt) {
    const p = this.player, d = this.distP();
    switch (this.state) {
      case 'dormant': this.dormantPose(); this.brake(dt); break;
      case 'rise': this.brake(dt); this.anim.update(dt, P.ready); if (this.t > 1.0 && !this._roared) { this._roared = true; this.anim.play(CLIPS.roar, { blend: 0.2 }); sfx.bossRoar(); this.game.fx.addShake(0.6); } if (this.t > 2.9) { this.setState('chase'); this.anim.stop(0.3); this.cool = 0.6; } break;
      case 'roar':
        this.brake(dt); this.anim.update(dt, P.ready);
        if (this.t > 0.5 && !this._p2fx) { this._p2fx = true; this.game.onBossPhase2(this); }
        if (this.t > 1.9) { this.setState('chase'); this.anim.stop(0.3); this.cool = 0.3; this.hittable = true; }
        break;
      case 'chase': {
        if (!p.alive) { this.brake(dt); this.moveAnim(dt); break; }
        if (!this.phase2 && this.hp01 <= 0.5) { this.phase2 = true; this.setState('roar', 'roar', { blend: 0.15 }); sfx.bossRoar(); this.hittable = false; break; }
        this.cool -= dt;
        const want = this.cool <= 0 ? this.pick(d) : null;
        const rng = want ? (this.attacks[want].range || this.attacks[want].shockAt + 2) : 5;
        if (want && d < rng + 0.3) { this.beginAttack(want); break; }
        if (d > 3.4) this.approach(dt, d > 9 ? this.runSpeed : 2.4 * this.speedMul);
        else { this.circle(dt, 3.6, 1.6); }
        this.moveAnim(dt);
        if (Math.random() < dt * 0.5 && d < 2.0 && this.cool <= 0) this.beginAttack('sweep');
        break;
      }
      case 'attack': this.stAttack(dt); this.anim.update(dt, this.locoBase(dt, 0)); break;
      case 'recover':
        this.cool -= dt; this.brake(dt); this.face(dt, 1.5); this.moveAnim(dt);
        if (this.cool <= 0) { this.setState('chase'); this.cool = 0; }
        break;
      case 'hurt': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > 0.5) { this.setState('chase'); this.cool = 0.2; } break;
      case 'recoil': this.brake(dt, 5); this.anim.update(dt, this.locoBase(dt, 0)); if (this.t > this.recoilT) { this.setState('recover'); this.cool = 0.4; } break;
      case 'broken': this.stBroken(dt); break;
      case 'finished': this.anim.update(dt, P.kneel); break;
    }
  }
  stBroken(dt) {
    this.brake(dt, 6); this.anim.update(dt, P.ready);
    if (this.t > 3.0) { this.post = this.maxPost * 0.5; this.setState('recover', 'getUp', { blend: 0.15 }); this.cool = 0.8; }
  }
  awaken() { this.state = 'rise'; this.t = 0; this._roared = false; this.anim.play(CLIPS.getUp, { blend: 0.3, speed: 0.6 }); this.aggro = true; }
  enterPhase2Visuals() {
    this.speedMul = 1.18; this.baseGlow = new THREE.Color(0.9, 0.3, 0.05);
    // the greatsword catches fire
    const w = this.rig.weapon;
    w.traverse(o => { if (o.isMesh && o.material.metalness > 0.85) { if (!o.material.userData.own) o.material = o.material.clone(); o.material.emissive = new THREE.Color(1, 0.35, 0.05); o.material.emissiveIntensity = 1.6; } });
    this.glowMats = null; this.setGlow(false);
    this.trail.mat.uniforms.color.value.set(this.look?.trail2 ?? 0xff6a20);
  }
}

// ======================= the long dead =======================
// soldiers who fell on the causeway before you, left where they dropped (posed once, never updated)
export function spawnCorpses(game, list) {
  const poses = [P.fallen, P.faceDown, P.sideDown];
  const r = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (const c of list) {
    const rig = buildHumanoid({ armor: 0x4a4540, cloth: 0x332a22, under: 0x231d19, trim: 0x5a4a32, helm: 'knight', weapon: 'rusty', capeColor: 0x2c241f, cape: false });
    if (!dressRig(rig, c.skin || (r() < 0.5 ? 'undead_footman' : 'undead_pilgrim'), { height: 1.8, yaw: -Math.PI / 2 })) continue;
    const base = poses[c.pose ?? Math.floor(r() * 3)], pose = {};
    for (const k in base) pose[k] = base[k].map(v => v + (k === 'lift' ? 0 : (r() - 0.5) * 0.25));   // no two lie the same
    rig.root.position.set(c.x, 0, c.z); rig.root.rotation.y = c.ry ?? r() * 6.283; game.scene.add(rig.root);
    new Animator(rig).apply(pose);
    // rest the posed body on the stones: measure where its skin really lies and lift it to the ground
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    rig.skin.model.traverse(o => { if (o.isSkinnedMesh) { o.skeleton.update(); o.computeBoundingBox(); low = Math.min(low, o.boundingBox.clone().applyMatrix4(o.matrixWorld).min.y); } });
    if (isFinite(low)) { rig.root.position.y -= low + 0.03; rig.root.updateMatrixWorld(true); }
    if (rig.weapon) { rig.weapon.visible = r() < 0.4; }
    // they never move again: freeze each skinned body into plain geometry so it costs no skinning per frame
    const frozen = [];
    rig.skin.model.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const g = o.geometry.clone(), pos = g.attributes.position, nor = g.attributes.normal, src = o.geometry.attributes.position, sn = o.geometry.attributes.normal;
      const v = new THREE.Vector3(), w = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(src, i);
        if (sn) { w.fromBufferAttribute(sn, i).multiplyScalar(0.01).add(v); o.applyBoneTransform(i, w); }
        o.applyBoneTransform(i, v); pos.setXYZ(i, v.x, v.y, v.z);
        if (sn) { w.sub(v); const L = w.length(); if (L > 1e-8) { w.divideScalar(L); nor.setXYZ(i, w.x, w.y, w.z); } }
      }
      g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, o.material); o.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = false; m.receiveShadow = true; frozen.push([o, m]);
    });
    for (const [o, m] of frozen) { game.scene.add(m); o.visible = false; }
    game.blood.oldStain(c.x + (r() - 0.5) * 0.4, c.z + (r() - 0.5) * 0.4, 1.4 + r() * 0.8);
  }
}
