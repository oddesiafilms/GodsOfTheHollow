// Poses and clips. Every value is a rotation offset in radians [x, y, z] from the neutral pose.
// x: negative swings a limb forward/up, y: positive turns toward the character's left, z: roll.
// `lift` is a hips offset [unused, up/down, forward/back] in meters.

// ---------- Key poses (humanoid, right-handed sword) ----------
export const P = {
  ready: { chest: [0.06, -0.15, 0], head: [0, 0.12, 0], rSh: [-0.5, 0.1, 0.12], rEl: [-1.05, 0, 0], rHand: [0.85, 0, 0], lSh: [-0.3, 0, -0.18], lEl: [-0.7, 0, 0] },
  relaxed: { rSh: [-0.15, 0, 0.08], rEl: [-0.35, 0, 0], rHand: [1.1, 0, 0], lSh: [-0.1, 0, -0.08], lEl: [-0.25, 0, 0] },

  windHighR: { chest: [-0.05, -0.75, 0.05], spine: [0, -0.3, 0], head: [0, 0.7, 0], rSh: [-2.7, 0.1, -0.65], rEl: [-0.7, 0, 0], rHand: [0.2, 0, 0], lSh: [-0.9, 0, -0.35], lEl: [-0.9, 0, 0] },
  strikeLowL: { chest: [0.3, 0.75, 0], spine: [0.1, 0.35, 0], head: [-0.15, -0.6, 0], rSh: [-1.0, 0.95, 0.55], rEl: [-0.1, 0, 0], rHand: [0.5, 0, 0], lSh: [-0.2, 0, -0.55], lEl: [-0.4, 0, 0], lift: [0, -0.06, 0.08] },

  windL: { chest: [0, 0.85, 0], spine: [0, 0.3, 0], head: [0, -0.8, 0], rSh: [-1.35, 1.25, 0.65], rEl: [-1.7, 0, 0], rHand: [0.9, 0, 0], lSh: [-0.6, 0, -0.2], lEl: [-0.6, 0, 0] },
  strikeR: { chest: [0.12, -0.85, 0], spine: [0, -0.3, 0], head: [0, 0.75, 0], rSh: [-1.45, -0.95, -0.4], rEl: [-0.1, 0, 0], rHand: [1.4, 0, 0], lSh: [-0.5, 0, -0.5], lEl: [-0.6, 0, 0], lift: [0, -0.05, 0.06] },

  overUp: { chest: [-0.3, 0, 0], spine: [-0.1, 0, 0], head: [-0.15, 0, 0], rSh: [-3.0, 0, 0.15], rEl: [-0.9, 0, 0], rHand: [1.35, 0, 0], lSh: [-2.8, 0, -0.2], lEl: [-1.0, 0, 0] },
  overDown: { chest: [0.5, 0, 0], spine: [0.25, 0, 0], head: [-0.3, 0, 0], rSh: [-1.15, 0, 0.25], rEl: [-0.05, 0, 0], rHand: [0.55, 0, 0], lSh: [-1.2, 0, -0.25], lEl: [-0.15, 0, 0],
    rHip: [-0.75, 0, 0], rKnee: [0.7, 0, 0], lHip: [0.45, 0, 0], lKnee: [0.6, 0, 0], lift: [0, -0.16, 0.12] },

  thrustBack: { chest: [0, -0.55, 0], spine: [0, -0.2, 0], head: [0, 0.6, 0], rSh: [-0.75, -0.35, -0.2], rEl: [-1.9, 0, 0], rHand: [2.6, 0.8, 0], lSh: [-1.0, 0, -0.4], lEl: [-0.8, 0, 0], lift: [0, -0.05, -0.08] },
  thrustOut: { chest: [0.18, 0.35, 0], spine: [0.08, 0.15, 0], head: [-0.1, -0.35, 0], rSh: [-1.55, 0.05, 0.15], rEl: [-0.05, 0, 0], rHand: [1.3, -0.6, 0], lSh: [-0.3, 0, -0.7], lEl: [-0.3, 0, 0],
    rHip: [-0.85, 0, 0], rKnee: [0.5, 0, 0], lHip: [0.55, 0, 0], lKnee: [0.35, 0, 0], lift: [0, -0.14, 0.22] },

  sweepWind: { chest: [0.15, -1.15, 0], spine: [0.1, -0.45, 0], head: [0, 1.0, 0], rSh: [-1.0, -1.0, -0.6], rEl: [-0.5, 0, 0], rHand: [1.4, 0, 0], lSh: [-0.9, 0.4, -0.4], lEl: [-1.0, 0, 0],
    rHip: [-0.2, 0, 0], rKnee: [0.5, 0, 0], lHip: [-0.2, 0, 0], lKnee: [0.5, 0, 0], lift: [0, -0.14, 0] },
  sweepOut: { chest: [0.25, 1.2, 0], spine: [0.1, 0.5, 0], head: [0, -1.0, 0], rSh: [-1.3, 1.2, 0.7], rEl: [0, 0, 0], rHand: [1.5, 0, 0], lSh: [-0.2, 0, -0.9], lEl: [-0.3, 0, 0],
    rHip: [-0.2, 0, 0], rKnee: [0.5, 0, 0], lHip: [-0.2, 0, 0], lKnee: [0.5, 0, 0], lift: [0, -0.16, 0] },

  riseLow: { chest: [0.35, -0.4, 0], spine: [0.15, -0.2, 0], rSh: [0.45, -0.2, -0.35], rEl: [-0.3, 0, 0], rHand: [-0.2, 0, 0], lSh: [-0.6, 0, -0.3], lEl: [-0.5, 0, 0], lift: [0, -0.1, -0.1] },
  riseHigh: { chest: [-0.3, 0.3, 0], spine: [-0.1, 0.1, 0], head: [-0.2, -0.3, 0], rSh: [-2.7, 0.2, -0.1], rEl: [-0.2, 0, 0], rHand: [0.3, 0, 0], lSh: [-0.3, 0, -0.6], lEl: [-0.3, 0, 0], lift: [0, 0.02, -0.05] },

  block: { chest: [0.12, 0.1, 0], head: [0.1, -0.1, 0], rSh: [-1.35, 0.35, 0.35], rEl: [-1.35, 0, 0], rHand: [1.15, 1.45, 0], lSh: [-0.9, 0, -0.35], lEl: [-1.5, 0, 0],
    rHip: [-0.35, 0, 0], rKnee: [0.45, 0, 0], lHip: [0.15, 0, 0], lKnee: [0.35, 0, 0], lift: [0, -0.07, 0] },
  parryFlick: { chest: [0.05, -0.35, 0], head: [0.1, 0.2, 0], rSh: [-1.75, -0.2, -0.1], rEl: [-1.0, 0, 0], rHand: [1.1, 1.3, 0.3], lSh: [-0.6, 0, -0.5], lEl: [-1.2, 0, 0],
    rHip: [-0.35, 0, 0], rKnee: [0.45, 0, 0], lHip: [0.15, 0, 0], lKnee: [0.35, 0, 0], lift: [0, -0.07, 0] },

  tuck: { chest: [0.9, 0, 0], spine: [0.5, 0, 0], head: [0.5, 0, 0], rSh: [-1.2, 0, 0.3], rEl: [-1.6, 0, 0], rHand: [1.0, 0, 0], lSh: [-1.2, 0, -0.3], lEl: [-1.6, 0, 0],
    rHip: [-1.7, 0, 0], rKnee: [2.0, 0, 0], lHip: [-1.7, 0, 0], lKnee: [2.0, 0, 0], lift: [0, -0.35, 0] },

  hurtA: { hips: [0, 0.15, 0.08], chest: [-0.15, 0.5, 0.3], spine: [0, 0.15, 0.12], head: [-0.2, 0.45, 0.25], rSh: [-0.7, 0, -1.0], rEl: [-0.5, 0, 0], lSh: [0.1, 0, 0.5], lEl: [-0.5, 0, 0], lHip: [-0.25, 0, 0], lKnee: [0.35, 0, 0], lift: [0, -0.05, 0] },
  hurtB: { hips: [0, -0.15, -0.08], chest: [-0.15, -0.5, -0.3], spine: [0, -0.15, -0.12], head: [-0.2, -0.45, -0.25], lSh: [-0.7, 0, 1.0], lEl: [-0.5, 0, 0], rSh: [0.1, 0, -0.5], rEl: [-0.6, 0, 0], rHip: [-0.25, 0, 0], rKnee: [0.35, 0, 0], lift: [0, -0.05, 0] },
  hurtGut: { hips: [0.2, 0, 0], chest: [0.55, 0, 0], spine: [0.3, 0, 0], head: [0.25, 0, 0], rSh: [-0.5, 0, -0.3], rEl: [-0.4, 0, 0], lSh: [-1.0, 0, 0.35], lEl: [-1.5, 0, 0], rHip: [-0.35, 0, 0], rKnee: [0.6, 0, 0], lHip: [-0.2, 0, 0], lKnee: [0.45, 0, 0], lift: [0, -0.14, -0.12] },
  hurtHeavy: { chest: [-0.6, 0.15, 0], spine: [-0.25, 0, 0], head: [-0.6, 0.1, 0], rSh: [-1.3, 0, -0.9], rEl: [-0.3, 0, 0], lSh: [-1.1, 0, 0.9], lEl: [-0.3, 0, 0], rHip: [-0.5, 0, 0], rKnee: [0.6, 0, 0], lift: [0, -0.06, -0.3] },
  hurt: { chest: [-0.35, 0.25, 0.1], spine: [-0.15, 0, 0], head: [-0.4, 0.2, 0], rSh: [-0.2, 0, -0.4], rEl: [-0.6, 0, 0], rHand: [1.0, 0, 0], lSh: [0.1, 0, 0.3], lEl: [-0.4, 0, 0] },
  stagger: { chest: [0.7, 0, 0.15], spine: [0.35, 0, 0], head: [0.3, 0, 0], rSh: [0.25, 0, -0.2], rEl: [-0.2, 0, 0], rHand: [0.5, 0, 0], lSh: [0.1, 0, 0.2], lEl: [-0.3, 0, 0],
    rHip: [-0.4, 0, 0], rKnee: [0.7, 0, 0], lHip: [0.1, 0, 0], lKnee: [0.4, 0, 0], lift: [0, -0.12, 0] },
  kneel: { chest: [0.55, 0, 0], spine: [0.3, 0, 0], head: [0.4, 0, 0], rSh: [0.2, 0, -0.15], rEl: [-0.3, 0, 0], rHand: [0.6, 0, 0], lSh: [0.1, 0, 0.15], lEl: [-0.3, 0, 0],
    rHip: [-1.4, 0, 0], rKnee: [1.45, 0, 0], lHip: [0.2, 0, 0], lKnee: [1.6, 0, 0], lift: [0, -0.42, 0] },
  fallen: { hips: [-1.45, 0, 0], chest: [-0.1, 0, 0.1], head: [-0.2, 0.4, 0], rSh: [-2.5, 0, -0.5], rEl: [-0.2, 0, 0], lSh: [-2.6, 0, 0.5], lEl: [-0.3, 0, 0], rHip: [0.1, 0, 0], lHip: [-0.3, 0, 0], lKnee: [0.6, 0, 0], lift: [0, -0.78, -0.4] },
  buckle: { hips: [-0.3, 0, 0], chest: [-0.35, 0.1, 0], head: [-0.5, 0.2, 0], rSh: [-0.9, 0, -0.9], rEl: [-0.5, 0, 0], lSh: [-0.8, 0, 0.9], lEl: [-0.5, 0, 0], rHip: [-0.55, 0, 0], rKnee: [1.25, 0, 0], lHip: [-0.35, 0, 0], lKnee: [1.05, 0, 0], lift: [0, -0.32, -0.15] },
  fallingBack: { hips: [-0.6, 0, 0], chest: [-0.3, 0, 0], head: [-0.25, 0.2, 0], rSh: [-1.8, 0, -0.9], rEl: [-0.4, 0, 0], lSh: [-1.9, 0, 0.9], lEl: [-0.4, 0, 0], rHip: [-0.2, 0, 0], rKnee: [1.0, 0, 0], lHip: [-0.1, 0, 0], lKnee: [0.8, 0, 0], lift: [0, -0.66, -0.3] },
  reel: { chest: [-0.5, 0.1, 0], spine: [-0.3, 0, 0], head: [-0.55, 0.15, 0], rSh: [-0.5, 0, -0.8], rEl: [-0.5, 0, 0], lSh: [-0.4, 0, 0.8], lEl: [-0.5, 0, 0], rHip: [-0.45, 0, 0], rKnee: [0.35, 0, 0], lift: [0, -0.06, -0.3] },
  faceDown: { hips: [1.45, 0, 0], chest: [0.1, 0, 0], head: [0.15, -0.6, 0], rSh: [-0.4, 0, -1.0], rEl: [-0.5, 0, 0], lSh: [-1.8, 0, 0.6], lEl: [-0.3, 0, 0], rHip: [0.05, 0, 0], lHip: [-0.15, 0, 0], lKnee: [0.5, 0, 0], lift: [0, -0.8, 0.5] },
  toppling: { hips: [0.8, 0, 0.1], chest: [0.3, 0, 0], head: [0.3, -0.2, 0], rSh: [-1.0, 0, -0.6], rEl: [-0.6, 0, 0], lSh: [-1.2, 0, 0.6], lEl: [-0.5, 0, 0], rHip: [-0.9, 0, 0], rKnee: [1.4, 0, 0], lHip: [-0.9, 0, 0], lKnee: [1.4, 0, 0], lift: [0, -0.62, 0.3] },
  twist: { hips: [0.1, 0.5, 0.45], chest: [0.15, 0.6, 0.1], head: [0.1, 0.4, 0.2], rSh: [-1.0, 0, -0.6], rEl: [-0.7, 0, 0], lSh: [-0.3, 0, 0.9], lEl: [-0.4, 0, 0], lHip: [-0.4, 0, 0], lKnee: [0.8, 0, 0], rKnee: [0.4, 0, 0], lift: [0, -0.3, 0] },
  sideDown: { hips: [0.15, 0.4, 1.4], chest: [0.15, 0.3, 0.1], head: [0, 0.3, 0.3], rSh: [-1.2, 0, -0.3], rEl: [-0.8, 0, 0], lSh: [-0.5, 0, 0.6], lEl: [-0.4, 0, 0], lHip: [-0.6, 0, 0], lKnee: [1.0, 0, 0], rHip: [-0.2, 0, 0], rKnee: [0.4, 0, 0], lift: [0, -0.8, 0] },
  drink: { chest: [-0.1, 0, 0], head: [-0.4, 0, 0], lSh: [-2.1, 0, -0.55], lEl: [-1.9, 0, 0], rSh: [-0.25, 0, 0.1], rEl: [-0.4, 0, 0], rHand: [1.1, 0, 0] },
  flameGather: { chest: [0.45, 0, 0], spine: [0.2, 0, 0], head: [0.3, 0, 0], rSh: [-0.8, 0.6, 0.5], rEl: [-1.4, 0, 0], rHand: [1.0, 0, 0], lSh: [-0.8, -0.6, -0.5], lEl: [-1.4, 0, 0],
    rHip: [-0.3, 0, 0], rKnee: [0.6, 0, 0], lHip: [-0.3, 0, 0], lKnee: [0.6, 0, 0], lift: [0, -0.14, 0] },
  flameRelease: { chest: [-0.4, 0, 0], spine: [-0.15, 0, 0], head: [-0.4, 0, 0], rSh: [-1.0, -0.4, -1.3], rEl: [-0.1, 0, 0], rHand: [1.0, 0, 0], lSh: [-1.0, 0.4, 1.3], lEl: [-0.1, 0, 0] },
  plungeUp: { chest: [-0.2, 0, 0], rSh: [-2.9, 0, 0.1], rEl: [-0.4, 0, 0], rHand: [-1.4, 0, 0], lSh: [-2.8, 0, -0.1], lEl: [-0.6, 0, 0] },
  plungeDown: { chest: [0.75, 0, 0], spine: [0.3, 0, 0], head: [0.3, 0, 0], rSh: [-1.2, 0, 0.2], rEl: [0, 0, 0], rHand: [-1.7, 0, 0], lSh: [-1.2, 0, -0.2], lEl: [0, 0, 0],
    rHip: [-1.0, 0, 0], rKnee: [1.1, 0, 0], lHip: [0.3, 0, 0], lKnee: [1.0, 0, 0], lift: [0, -0.3, 0.1] },
  roarPose: { chest: [-0.45, 0, 0], spine: [-0.2, 0, 0], head: [-0.5, 0, 0], rSh: [-0.4, 0, -0.9], rEl: [-0.2, 0, 0], lSh: [-0.4, 0, 0.9], lEl: [-0.2, 0, 0], rHip: [-0.2, 0, 0], lHip: [0.2, 0, 0] },
};

const c = (dur, keys, extra = {}) => ({ dur, keys, ...extra });
const R = P.ready;

// ---------- Clips ----------
// Timing notes live with the attacks (player.js / enemies.js) so animation and hit windows stay in sync.
export const CLIPS = {
  light1: c(0.6, [[0, R], [0.13, P.windHighR], [0.24, P.strikeLowL], [0.6, R]], { legs: 'base' }),
  light2: c(0.6, [[0, P.strikeLowL], [0.12, P.windL], [0.23, P.strikeR], [0.6, R]], { legs: 'base' }),
  light3: c(0.7, [[0, R], [0.18, P.overUp], [0.3, P.overDown], [0.7, R]]),
  light4: c(0.85, [[0, R], [0.2, P.thrustBack], [0.34, P.thrustOut], [0.85, R]]),
  heavyCharge: c(0.4, [[0, R], [0.4, P.overUp]]),
  heavyRelease: c(0.85, [[0, P.overUp], [0.12, P.overDown], [0.5, P.overDown], [0.85, R]]),
  thrust: c(0.8, [[0, R], [0.17, P.thrustBack], [0.27, P.thrustOut], [0.4, P.thrustOut], [0.8, R]]),   // chamber, drive, hold the extension, recover
  sweep: c(0.8, [[0, R], [0.2, P.sweepWind], [0.36, P.sweepOut], [0.8, R]]),
  rise: c(0.7, [[0, R], [0.14, P.riseLow], [0.26, P.riseHigh], [0.7, R]]),
  block: c(0.12, [[0, P.block], [0.12, P.block]], { loop: true }),
  parry: c(0.32, [[0, P.block], [0.06, P.parryFlick], [0.32, P.block]]),
  blockHit: c(0.3, [[0, P.parryFlick], [0.3, P.block]]),
  roll: c(0.55, [[0, P.tuck], [0.55, P.tuck]], { full: true }),
  hurt: c(0.4, [[0, P.hurt], [0.4, R]]),
  // kneeling before a shrine's flame
  restKneel: c(2.2, [[0, R], [0.5, P.kneel], [1.7, P.kneel], [2.2, R]], { full: true }),
  // reactions that follow the blow: spun by a side cut, doubled over by a stab, rocked back by a heavy hit
  hurtA: c(0.5, [[0, P.hurtA], [0.12, P.hurtA], [0.5, R]]),
  hurtB: c(0.5, [[0, P.hurtB], [0.12, P.hurtB], [0.5, R]]),
  hurtGut: c(0.6, [[0, P.hurtGut], [0.25, P.hurtGut], [0.6, R]]),
  hurtHeavy: c(0.65, [[0, P.hurtHeavy], [0.2, P.hurtHeavy], [0.65, R]]),
  stagger: c(1.0, [[0, P.hurt], [0.15, P.stagger], [1.0, P.stagger]], { full: true }),
  kneelBroken: c(2.2, [[0, P.stagger], [0.25, P.kneel], [2.2, P.kneel]], { full: true, hold: true }),
  death: c(1.4, [[0, P.hurt], [0.35, P.kneel], [0.8, P.kneel], [1.3, P.fallen], [1.4, P.fallen]], { full: true, hold: true }),
  // weighty deaths: a heavy drop with a small settle where the body meets the stone
  deathBack: c(1.5, [[0, P.hurt], [0.2, P.reel], [0.45, P.buckle], [0.7, P.fallingBack], [0.9, { ...P.fallen, lift: [0, -0.82, -0.6] }], [1.05, { ...P.fallen, lift: [0, -0.74, -0.62] }], [1.25, { ...P.fallen, lift: [0, -0.79, -0.62] }], [1.5, { ...P.fallen, lift: [0, -0.79, -0.62] }]], { full: true, hold: true }),
  deathFwd: c(1.8, [[0, P.hurt], [0.35, P.kneel], [0.85, P.kneel], [1.15, P.toppling], [1.36, { ...P.faceDown, lift: [0, -0.83, 0.55] }], [1.5, { ...P.faceDown, lift: [0, -0.76, 0.55] }], [1.8, { ...P.faceDown, lift: [0, -0.8, 0.55] }]], { full: true, hold: true }),
  deathSide: c(1.4, [[0, P.hurt], [0.3, P.twist], [0.82, { ...P.sideDown, lift: [0, -0.84, 0] }], [0.96, { ...P.sideDown, lift: [0, -0.76, 0] }], [1.15, P.sideDown], [1.4, P.sideDown]], { full: true, hold: true }),
  drink: c(1.0, [[0, R], [0.25, P.drink], [0.75, P.drink], [1.0, R]], { legs: 'base' }),
  flame: c(1.0, [[0, R], [0.35, P.flameGather], [0.45, P.flameRelease], [1.0, R]], { full: true }),
  finisher: c(1.3, [[0, R], [0.3, P.plungeUp], [0.48, P.plungeDown], [1.0, P.plungeDown], [1.3, R]], { full: true }),
  roar: c(1.8, [[0, P.relaxed], [0.5, P.roarPose], [1.4, P.roarPose], [1.8, P.ready]]),
  getUp: c(0.9, [[0, P.kneel], [0.9, R]], { full: true }),

  airHurt: c(0.4, [[0, P.hurt], [0.4, P.stagger]], { full: true, hold: true }),
  // ---- special moves ----
  riposte: c(0.66, [[0, P.parryFlick], [0.08, P.windL], [0.16, P.strikeR], [0.25, P.windHighR], [0.34, P.strikeLowL], [0.66, R]], { legs: 'base' }),
  launch: c(0.62, [[0, R], [0.12, P.riseLow], [0.24, P.riseHigh], [0.62, P.riseHigh]], { full: true }),
  airSpin: c(0.42, [[0, P.sweepWind], [0.15, P.sweepOut], [0.42, P.sweepOut]], { full: true }),
  airSlam: c(0.85, [[0, P.overUp], [0.18, P.overUp], [0.3, P.overDown], [0.6, P.overDown], [0.85, R]], { full: true }),
  flipSlam: c(0.95, [[0, R], [0.08, P.tuck], [0.42, P.tuck], [0.5, P.overUp], [0.6, P.overDown], [0.78, P.overDown], [0.95, R]], { full: true }),
  spin: c(0.62, [[0, P.sweepWind], [0.18, P.sweepWind], [0.32, P.sweepOut], [0.62, R]], { full: true }),
  crescent: c(1.0, [[0, P.strikeR], [0.3, P.sweepWind], [0.46, P.sweepOut], [0.7, P.sweepOut], [1.0, R]], { full: true }),
  emberSlash: c(0.6, [[0, P.windL], [0.12, P.windL], [0.2, P.strikeR], [0.6, R]], { legs: 'base' }),
  cyclone: c(0.4, [[0, P.sweepOut], [0.2, P.flameRelease], [0.4, P.sweepOut]], { loop: true, full: true }),
  flip: c(0.6, [[0, P.tuck], [0.6, P.tuck]], { full: true }),
  airIdle: c(0.3, [[0, P.riseHigh], [0.3, P.riseHigh]], { loop: true, full: true }),
  downed: c(1.2, [[0, P.fallen], [0.5, P.fallen], [1.2, P.kneel]], { full: true }),
  finSpin: c(1.3, [[0, R], [0.28, P.overUp], [0.45, P.overDown], [1.0, P.overDown], [1.3, R]], { full: true }),
  finThrust: c(1.3, [[0, R], [0.28, P.thrustBack], [0.42, P.thrustOut], [1.0, P.thrustOut], [1.3, R]], { full: true }),
};

// ---------- Procedural locomotion ----------
// Cadence that keeps the planted foot still: the foot sweeps back at about LEG * stride-angle * rate,
// so the rate is chosen to match the ground speed (no skating). Slow walks take shorter, slower steps.
const STRIDE = 0.68, LEG = 0.94;
export function gaitRate(sp, run) {
  const s = Math.min(1, sp / run);
  if (s < 0.02) return 2.2;
  return Math.max(2.2, sp / (LEG * STRIDE * Math.sqrt(s)));
}
// speed01: 0 idle .. 1 full run. strafe: local move dir {x (left+), z (fwd+)}; stance: pose to hold arms in.
export function humanoidLoco(phase, speed01, stance = P.ready, strafe = null, t = 0) {
  const s = Math.min(1, speed01);
  const sw = Math.sin(phase), cw = Math.cos(phase);
  let fwd = 1, side = 0;
  if (strafe) { fwd = strafe.z; side = strafe.x; }
  const amp = STRIDE * Math.sqrt(s), kn = 0.55 * Math.sqrt(s) + 0.95 * s;
  const pose = { ...stance };
  pose.rHip = [-sw * amp * fwd, 0, -sw * 0.25 * side * s];
  pose.lHip = [sw * amp * fwd, 0, sw * 0.25 * side * s];
  // the swinging leg folds high (peaking just before it passes under the hip) so the foot clears the ground;
  // the planted leg stays nearly straight with a little give
  const fold = (c) => Math.pow(Math.max(0, c), 1.4) * kn;
  pose.rKnee = [fold(Math.cos(phase + 0.3)) + 0.1 * s + 0.05, 0, 0];
  pose.lKnee = [fold(Math.cos(phase + 0.3 + Math.PI)) + 0.1 * s + 0.05, 0, 0];
  const breathe = Math.sin(t * 1.8) * 0.02 * (1 - s);
  pose.chest = [(stance.chest?.[0] || 0) + 0.12 * s + breathe, (stance.chest?.[1] || 0) + sw * 0.12 * s, 0];
  pose.hips = [0.05 * s, -sw * 0.1 * s, 0];
  if (stance === P.relaxed || s > 0.5) {      // arms swing when running; the sword arm drops and pumps too
    const r = Math.min(1, (s - 0.5) * 2.5);
    pose.lSh = [(stance.lSh?.[0] || 0) + sw * 0.5 * s, 0, stance.lSh?.[2] || 0];
    if (stance !== P.block && stance.rSh) {
      pose.rSh = [stance.rSh[0] + (0.45 - sw * 0.35) * r, stance.rSh[1] * (1 - 0.4 * r), stance.rSh[2]];
      if (stance.rEl) pose.rEl = [stance.rEl[0] - 0.15 * r + cw * 0.1 * r, stance.rEl[1], stance.rEl[2]];
    }
  }
  pose.lift = [0, -Math.abs(cw) * 0.03 * s - 0.03 * s - 0.02 * (1 - s) + breathe * 0.5, 0];
  return pose;
}

export function houndLoco(phase, speed01, t = 0) {
  const s = Math.min(1, speed01), sw = Math.sin(phase), cw = Math.cos(phase);
  const a = 0.75 * s;
  return {
    fl: [-sw * a, 0, 0], br: [-sw * a * 0.9, 0, 0], fr: [sw * a, 0, 0], bl: [sw * a * 0.9, 0, 0],
    flK: [Math.max(0, cw) * 0.9 * s, 0, 0], brK: [-Math.max(0, cw) * 0.7 * s, 0, 0],
    frK: [Math.max(0, -cw) * 0.9 * s, 0, 0], blK: [-Math.max(0, -cw) * 0.7 * s, 0, 0],
    torso: [Math.sin(phase * 2) * 0.05 * s, 0, 0], neck: [0.15 + Math.sin(t * 2) * 0.04, 0, 0], head: [-0.1, 0, 0],
    jaw: [0.15 + Math.max(0, Math.sin(t * 3)) * 0.1, 0, 0], tail: [Math.sin(phase) * 0.2, Math.sin(t * 3) * 0.3, 0],
    lift: [0, -Math.abs(cw) * 0.06 * s - 0.08 * (1 - s), 0],
  };
}

const H = {
  crouch: { torso: [0.25, 0, 0], neck: [0.45, 0, 0], head: [-0.25, 0, 0], jaw: [0.6, 0, 0], fl: [-0.6, 0, 0], flK: [1.1, 0, 0], fr: [-0.6, 0, 0], frK: [1.1, 0, 0], bl: [0.7, 0, 0], blK: [-1.1, 0, 0], br: [0.7, 0, 0], brK: [-1.1, 0, 0], lift: [0, -0.22, -0.1] },
  lunge: { torso: [-0.2, 0, 0], neck: [-0.2, 0, 0], head: [0.1, 0, 0], jaw: [0.9, 0, 0], fl: [-1.3, 0, 0], flK: [0.2, 0, 0], fr: [-1.3, 0, 0], frK: [0.2, 0, 0], bl: [1.0, 0, 0], blK: [-0.3, 0, 0], br: [1.0, 0, 0], brK: [-0.3, 0, 0], lift: [0, 0.05, 0.25] },
  bite: { torso: [0.1, 0, 0], neck: [0.25, 0, 0], head: [0.2, 0, 0], jaw: [0.0, 0, 0], fl: [-0.4, 0, 0], flK: [0.4, 0, 0], fr: [-0.4, 0, 0], frK: [0.4, 0, 0], bl: [0.3, 0, 0], blK: [-0.4, 0, 0], br: [0.3, 0, 0], brK: [-0.4, 0, 0], lift: [0, -0.05, 0.15] },
  hurt: { torso: [-0.2, 0.2, 0.15], neck: [-0.4, 0, 0], head: [-0.3, 0.3, 0], jaw: [0.5, 0, 0], lift: [0, 0.03, -0.1] },
  down: { torso: [0, 0, 1.45], neck: [0.1, 0, 0], head: [0, 0, 0], jaw: [0.4, 0, 0], fl: [-0.3, 0, 0], fr: [0.4, 0, 0], bl: [0.5, 0, 0], br: [-0.3, 0, 0], lift: [0, -0.42, 0] },
};
export const HOUND_CLIPS = {
  bite: c(0.9, [[0, H.crouch], [0.32, H.crouch], [0.42, H.bite], [0.9, H.crouch]], { full: true }),
  pounce: c(1.25, [[0, H.crouch], [0.55, H.crouch], [0.7, H.lunge], [0.95, H.bite], [1.25, H.crouch]], { full: true }),
  hurt: c(0.4, [[0, H.hurt], [0.4, H.crouch]], { full: true }),
  blockHit: c(0.4, [[0, H.hurt], [0.4, H.crouch]], { full: true }),
  downed: c(1.0, [[0, H.down], [0.6, H.down], [1.0, H.crouch]], { full: true }),
  stagger: c(2.0, [[0, H.hurt], [0.3, H.down], [2.0, H.down]], { full: true, hold: true }),
  death: c(1.0, [[0, H.hurt], [0.4, H.down], [1.0, H.down]], { full: true, hold: true }),
  howl: c(1.2, [[0, H.crouch], [0.3, { neck: [-0.9, 0, 0], head: [-0.4, 0, 0], jaw: [0.9, 0, 0], torso: [-0.25, 0, 0], lift: [0, 0.05, 0] }], [1.0, { neck: [-0.9, 0, 0], head: [-0.4, 0, 0], jaw: [0.9, 0, 0], torso: [-0.25, 0, 0] }], [1.2, H.crouch]], { full: true }),
};
