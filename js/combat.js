// Shared combat rules: windows, helpers, and the attack-token system that keeps groups from mobbing the player.
import * as THREE from 'three';

export const RULES = {
  parryWindow: 0.18,        // seconds after tapping guard during which an incoming hit is parried
  perfectWindow: 0.07,      // first part of that window: perfect parry
  dodgeIFrames: [0.04, 0.32],
  frontArc: Math.cos(THREE.MathUtils.degToRad(80)),
  staminaRegen: 42, staminaDelay: 0.55,
  postureRegenDelay: 1.6,
  maxAttackers: 2,
};

export const DIFFICULTY = {
  story: { dmgTaken: 0.55, parryWindow: 0.42, perfectWindow: 0.16, enemyPosture: 0.8, windMul: 0.75, label: 'Story' },
  warrior: { dmgTaken: 1, parryWindow: 0.3, perfectWindow: 0.1, enemyPosture: 1, windMul: 0.87, label: 'Warrior' },
  ashborn: { dmgTaken: 1.35, parryWindow: 0.2, perfectWindow: 0.07, enemyPosture: 1.15, windMul: 1, label: 'Ashborn' },
};

export const tmpV = new THREE.Vector3();

export function yawTo(from, to) { return Math.atan2(to.x - from.x, to.z - from.z); }
export function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
export function turnToward(cur, target, maxStep) { const d = angleDiff(cur, target); return cur + Math.max(-maxStep, Math.min(maxStep, d)); }
export function flatDist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

// Is `target` inside the arc in front of an actor at pos/yaw?
export function inArc(pos, yaw, target, range, arcDeg, targetRadius = 0.4) {
  const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
  if (d > range + targetRadius) return false;
  if (d < 0.6) return true;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const dot = (dx * fx + dz * fz) / d;
  const half = THREE.MathUtils.degToRad(arcDeg / 2);
  // widen slightly for nearby targets so close hits feel fair
  const allow = half + Math.atan2(targetRadius, d);
  return dot >= Math.cos(Math.min(Math.PI, allow));
}

// Is the attacker in front of the defender (so a guard or parry can work)?
export function facingAttacker(def, atkPos) {
  const dx = atkPos.x - def.pos.x, dz = atkPos.z - def.pos.z, d = Math.hypot(dx, dz) || 1;
  return (dx * Math.sin(def.yaw) + dz * Math.cos(def.yaw)) / d > RULES.frontArc;
}

export class Tokens {
  constructor() { this.holders = new Set(); }
  request(e, force = false) {
    if (this.holders.has(e)) return true;
    for (const h of this.holders) if (!h.alive || h.state === 'broken') this.holders.delete(h);
    if (force || this.holders.size < RULES.maxAttackers) { this.holders.add(e); return true; }
    return false;
  }
  release(e) { this.holders.delete(e); }
  clear() { this.holders.clear(); }
}
