// The Elderwood: a giant old forest in the Sanctum's painted style. Trunks as wide as houses, light falling through the leaves,
// a stream crossed on a fallen log, a grove of glowing mushrooms, and the Heartwood clearing under the Elder Tree.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { World } from './world.js';
import { stoneMat } from './sanctum.js';
import { Warden } from './enemies.js';
import { buildMagic, updateSpirits } from './elderwood_fx.js';

const LITE = matchMedia('(pointer: coarse)').matches;   // tablets get a slightly lighter forest
const rand = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function tex(url, rep = 1, srgb = true) { const t = new THREE.TextureLoader().load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t; }
function paint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function clean(g) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.color) paint(g, new THREE.Color(1, 1, 1));
  return g;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- the walkable ground: clearings joined by forest paths ----------
// [x, z, radius]; the path runs north (towards -z) from the arrival glade to the Heartwood
export const NODES = [
  [0, 2, 11],      // 0 arrival glade (the way home stands at its south edge)
  [-3, -22, 4.6],
  [-10, -46, 13],  // 2 the Mossy Hollow
  [-4, -69, 4.6],
  [4, -82, 4],     // 4 the stream's south bank
  [4, -102, 4],    // 5 the north bank
  [12, -124, 14],  // 6 the Mushroom Grove
  [8, -150, 4.6],
  [0, -166, 4.4],  // 8 the thorn gate
  [0, -194, 21],   // 9 the Heartwood
];
export const STREAM_Z = -92, STREAM_W = 4.2, LOG_X = 4, GATE_Z = -171.5;
const SHAPES = [];
NODES.forEach(([x, z, r]) => SHAPES.push({ c: true, x, z, r }));
for (let i = 0; i < NODES.length - 1; i++) {
  const [ax, az, ar] = NODES[i], [bx, bz, br] = NODES[i + 1];
  SHAPES.push({ c: false, ax, az, bx, bz, r: i === 4 ? 1.35 : Math.min(ar, br, 4.6) });   // 4 → 5 is the fallen log
}
function shapeD(s, x, z, out) {
  if (s.c) { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (out) { out.x = s.x; out.z = s.z; } return d - s.r; }
  const vx = s.bx - s.ax, vz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz)));
  const qx = s.ax + vx * t, qz = s.az + vz * t; if (out) { out.x = qx; out.z = qz; } return Math.hypot(x - qx, z - qz) - s.r;
}
// signed distance to the edge of the walkable ground (negative inside); the stream cuts the banks apart
export function sdWalk(x, z) {
  let d = 1e9; for (const s of SHAPES) d = Math.min(d, shapeD(s, x, z));
  const sd = Math.abs(z - STREAM_Z) - STREAM_W;                 // the water
  if (sd < 0 && Math.abs(x - LOG_X) > 1.35) d = Math.max(d, -sd);
  return d;
}

// ---------- tree shapes ----------
function trunkGeo(R, H, rnd, roots = 6, reach = 1e9) {
  const parts = [];
  const seg = 12, rings = 9, g = new THREE.CylinderGeometry(R * 0.5, R, H, seg, rings, true); g.translate(0, H / 2, 0);
  const p = g.attributes.position, uv = g.attributes.uv, lean = [(rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06], ph = rnd() * 6;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = y / H;
    const bump = 1 + 0.08 * Math.sin(a * 5 + ph + t * 6) + 0.05 * Math.sin(a * 9 - t * 11) + (t < 0.12 ? (0.12 - t) * 3.5 : 0);   // flared foot
    p.setXYZ(i, x * bump + lean[0] * y, y, z * bump + lean[1] * y);
    uv.setXY(i, uv.getX(i) * Math.max(2, Math.round(R * 2)), y / 6);
  }
  g.computeVertexNormals(); parts.push(paint(clean(g), new THREE.Color(1, 1, 1)));
  // roots: tapered limbs reaching out and down into the moss
  for (let k = 0; k < roots; k++) {
    // each root leaves the trunk above the flare and arches down into the ground further out
    const a = k / roots * Math.PI * 2 + rnd() * 0.6, r0 = R * (0.3 + rnd() * 0.12);
    const out = Math.min(R * (1.7 + rnd() * 0.9), reach), S = new THREE.Vector3(Math.cos(a) * R * 0.6, R * (0.7 + rnd() * 0.5), Math.sin(a) * R * 0.6);
    const E = new THREE.Vector3(Math.cos(a) * out, -0.35, Math.sin(a) * out), dir = S.clone().sub(E), len = dir.length();
    const rg = new THREE.CylinderGeometry(r0, r0 * 0.22, len, 8, 4, true);
    const rp = rg.attributes.position, ru = rg.attributes.uv;
    for (let i = 0; i < rp.count; i++) { ru.setXY(i, ru.getX(i) * 2, (rp.getY(i) + len / 2) / 6); const t = rp.getY(i) / len + 0.5; rp.setX(i, rp.getX(i)); rp.setZ(i, rp.getZ(i)); rp.setY(i, rp.getY(i) + Math.sin(t * Math.PI) * 0); }
    rg.translate(0, len / 2, 0);
    // a slight arch: push the middle of the root upwards and out
    for (let i = 0; i < rp.count; i++) { const t = rp.getY(i) / len; rp.setX(i, rp.getX(i) + Math.sin(t * Math.PI) * r0 * 0.9); }
    rg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    rg.translate(E.x, E.y, E.z);
    rg.computeVertexNormals(); parts.push(paint(clean(rg), new THREE.Color(0.95, 0.95, 0.95)));
  }
  return mergeGeometries(parts);
}
function canopyGeo(R, H, rnd) {   // stacked leafy masses at the crown
  const parts = [], n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const s = R * (3.2 + rnd() * 2.2), g = new THREE.IcosahedronGeometry(s, 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j), k = 1 + (Math.sin(x * 0.7 + y) * Math.cos(z * 0.6)) * 0.12; p.setXYZ(j, x * k, y * k * 0.62, z * k); }
    const a = rnd() * 6.28, r = R * 1.6 * rnd();
    g.translate(Math.cos(a) * r, H * (0.82 + rnd() * 0.16), Math.sin(a) * r);
    g.computeVertexNormals();
    const c = new THREE.Color().setHSL(0.24 + rnd() * 0.07, 0.42 + rnd() * 0.15, 0.2 + rnd() * 0.1);
    parts.push(paint(clean(g), c));
  }
  return mergeGeometries(parts);
}

// ---------- the Elderwood ----------
export class Elderwood {
  static skins = { treant: 'assets/chars/treant.glb' };
  constructor(scene, quality) {
    this.scene = scene; this.isLevel = true; this.id = 'elderwood';
    this.time = 0; this.windT = { value: 0 };
    this.obstacles = []; this.breakables = []; this.flames = []; this.braziers = []; this.shrineObjs = []; this.bossLocked = false;
    this.name = 'The Elderwood'; this.objective = 'Find the Heartwood and the Verdant Shard';
    this.spawn = { x: 0, z: 6, yaw: Math.PI };
    this.homePortal = { x: 0, z: 11.2, ry: Math.PI };
    this.sunDir = new THREE.Vector3(-0.35, 0.86, 0.37).normalize();
    this.buildSky(); this.buildLights(quality); this.buildGround(); this.buildStream(); this.buildTrees(); this.buildElderTree();
    this.buildUndergrowth(); this.buildMushrooms(); this.buildShafts(); this.buildShrines(); this.buildGate(); this.buildLife();
    buildMagic(this, { sdWalk, NODES, STREAM_Z });
    // the light changes as you go deeper: warm gold at the glade, a glowing blue dusk at the Heartwood
    this.MOOD = {
      gold: { sun: new THREE.Color(0xffd9a0), sunI: 3.4, sky: new THREE.Color(0xd4ecc4), gnd: new THREE.Color(0x4f6c3c), hemiI: 1.5, fog: new THREE.Color(0x6fc4b8), fogD: 0.0115, top: new THREE.Color(0xd8f2d0), shaft: new THREE.Color(1, 0.88, 0.6) },
      dusk: { sun: new THREE.Color(0xb090ff), sunI: 1.2, sky: new THREE.Color(0x7090e0), gnd: new THREE.Color(0x1a2238), hemiI: 0.85, fog: new THREE.Color(0x2b5582), fogD: 0.013, top: new THREE.Color(0x4458a8), shaft: new THREE.Color(0.6, 0.75, 1) },
    };
    this.dusk = 0;
    this.look = { exposure: 1.02, contrast: 1.0, saturation: 1.14, hemi: 1.15, sun: 3.4, fill: 0.4, bright: 0, env: 0.4, fogDensity: 0.0105, skyExp: 1.0, bloom: 0.85 };
    this.enemySpawns = [
      // the Mossy Hollow: hounds at their kill, a pilgrim watching
      { type: 'Hound', x: -13, z: -44, yaw: 0.4 }, { type: 'Hound', x: -8, z: -49, yaw: -0.3 }, { type: 'Hound', x: -15, z: -51, yaw: 0.9 },
      { type: 'Footman', x: -6, z: -40, yaw: 0, hood: true },
      { type: 'Footman', x: -4, z: -66, yaw: 0, kneel: true },
      // the Mushroom Grove
      { type: 'Footman', x: 8, z: -120, yaw: 0, hood: true }, { type: 'Footman', x: 16, z: -126, yaw: 0.3, kneel: true },
      { type: 'Footman', x: 13, z: -132, yaw: 0, sergeant: true }, { type: 'Hound', x: 18, z: -118, yaw: -0.6 },
      // before the gate
      { type: 'Footman', x: 6, z: -152, yaw: 0, hood: true }, { type: 'Footman', x: 2, z: -158, yaw: 0 },
    ];
  }
  inArena(p) { return p.z < GATE_Z - 3; }
  // the guardian: Thornheart, rooted before the Elder Tree until someone comes for the shard
  makeBoss(game) {
    return new Warden(game, { x: 0, z: -201, yaw: 0, look: { skin: 'treant', scale: 2.5, height: 4.6, name: 'Thornheart', title: 'The Hollowed Elder', hp: 1800, reach: 1.35, radius: 1.3, speed: 4.2, trail: 0x9be05a, trail2: 0xffa040,
      phase2: 'The heart... still burns. Root and ruin, rise.' } });
  }
  onBossDefeated() { this.heartLight.color.set(0x9be05a); }
  // the forest has claimed its dead: moss creeps over armour and cloth
  dressEnemy(e) {
    const moss = new THREE.Color(0x56763a);
    e.root.traverse(o => { if (!o.isMesh || !o.material) return; o.material = o.material.clone(); if (o.material.color) o.material.color.lerp(moss, 0.28); });
  }
  riverD(p) { return Math.abs(p.z - STREAM_Z); }

  buildSky() {
    const m = this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uExp: { value: 1 }, uSat: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uHaze: { value: new THREE.Color(0x9cb89a) }, uHazeAmt: { value: 0 },
        uTop: { value: new THREE.Color(0xd9ecc0) }, sunDir: { value: this.sunDir } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP; uniform float uExp, uSat; uniform vec3 uTint, uHaze, uTop, sunDir;
        void main(){ vec3 d = normalize(vP); vec3 c = mix(uHaze, uTop, smoothstep(0., .6, d.y));
          float s = max(dot(d, sunDir), 0.); c += vec3(1., .9, .6) * (pow(s, 200.) * 3. + pow(s, 8.) * .4);
          c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, uSat) * uTint * uExp; gl_FragColor = vec4(c, 1.); }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), m));
    this.scene.fog = new THREE.FogExp2(0x9cb89a, 0.0105);
  }
  buildLights(quality) {
    this.hemi = new THREE.HemisphereLight(0xd2e8b4, 0x3c4a2c, 1.15); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffe0a6, 3.4);
    sun.castShadow = quality === 'high'; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 20; sc.far = 240;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06;
    this.scene.add(sun); this.scene.add(sun.target);
    this.fill = new THREE.DirectionalLight(0x9fc4d8, 0.4); this.fill.position.set(30, 20, -40); this.scene.add(this.fill); this.scene.add(this.fill.target);
  }
  followShadow(p) {   // the sun's shadow box rides with the player, snapped so the leaf shadows don't swim
    const s = 2, x = Math.round(p.x / s) * s, z = Math.round(p.z / s) * s;
    this.sun.position.set(x + this.sunDir.x * 120, this.sunDir.y * 120, z + this.sunDir.z * 120); this.sun.target.position.set(x, 0, z);
  }

  buildGround() {
    const X0 = -110, X1 = 110, Z0 = -280, Z1 = 50, W = X1 - X0, D = Z1 - Z0;
    const g = new THREE.PlaneGeometry(W, D, 150, 225); g.rotateX(-Math.PI / 2); g.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv, rnd = rand(21);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), d = sdWalk(x, z);
      let y = d > 0.8 ? sstep(0.8, 16, d) * (2.2 + Math.sin(x * 0.11) * Math.cos(z * 0.07) * 1.6) + sstep(4, 30, d) * 3 : 0;
      const sd = Math.abs(z - STREAM_Z);
      if (sd < STREAM_W + 2.5) y = Math.min(y, -1.3 * sstep(STREAM_W + 2.5, STREAM_W - 0.6, sd) + (Math.abs(x - LOG_X) < 1.4 && sd < STREAM_W ? 0 : 0));
      p.setY(i, y); uv.setXY(i, x / 3.2, z / 3.2);
    }
    g.computeVertexNormals();
    // where the path's packed earth shows through the moss
    const cv = document.createElement('canvas'); cv.width = 220; cv.height = 330; const cx = cv.getContext('2d');
    cx.fillStyle = '#000'; cx.fillRect(0, 0, 220, 330); cx.filter = 'blur(3px)'; cx.fillStyle = '#fff'; cx.strokeStyle = '#fff'; cx.lineCap = 'round';
    const P = (x, z) => [(x - X0) / W * 220, (z - Z0) / D * 330];
    for (let i = 0; i < NODES.length - 1; i++) { const a = P(NODES[i][0], NODES[i][1]), b = P(NODES[i + 1][0], NODES[i + 1][1]); cx.lineWidth = 3.6; cx.beginPath(); cx.moveTo(...a); cx.lineTo(...b); cx.stroke(); }
    for (const [x, z, r] of NODES) { if (r < 8) continue; const c = P(x, z); cx.beginPath(); cx.arc(c[0], c[1], r * 0.45, 0, 6.3); cx.fill(); }
    const mask = new THREE.CanvasTexture(cv); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tex('assets/elderwood/moss.jpg'), roughness: 0.95 });
    const dirt = tex('assets/elderwood/dirt.jpg');
    m.onBeforeCompile = (s) => {
      s.uniforms.tDirt = { value: dirt }; s.uniforms.tMask = { value: mask }; s.uniforms.uMin = { value: new THREE.Vector2(X0, Z0) }; s.uniforms.uSize = { value: new THREE.Vector2(W, D) };
      s.vertexShader = 'varying vec2 vGW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGW = (modelMatrix * vec4(transformed, 1.)).xz;');
      s.fragmentShader = 'uniform sampler2D tDirt, tMask; uniform vec2 uMin, uSize; varying vec2 vGW;\n' + s.fragmentShader.replace('#include <map_fragment>', `
        vec4 mo = texture2D(map, vMapUv), di = texture2D(tDirt, vMapUv * .8);
        float br = texture2D(map, vMapUv * .09).g, msk = texture2D(tMask, (vGW - uMin) / uSize).r;
        msk = smoothstep(.3, .62, msk + (br - .3) * .7);
        diffuseColor *= mix(mo * (.85 + br * .5), di, msk);`);
    };
    const ground = new THREE.Mesh(g, m); ground.receiveShadow = true; this.scene.add(ground);
  }

  buildStream() {
    const g = new THREE.PlaneGeometry(220, STREAM_W * 2 + 3, 1, 1).rotateX(-Math.PI / 2);
    const m = this.waterMat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false,
      uniforms: { ...THREE.UniformsLib.fog, uT: { value: 0 }, uHW: { value: STREAM_W + 1.5 } },
      vertexShader: `varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `varying vec3 vW; uniform float uT, uHW;
        #include <fog_pars_fragment>
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          float e = abs(vW.z - ${STREAM_Z.toFixed(1)}) / uHW;
          vec2 q = vec2(vW.x * .35 - uT * 1.1, vW.z * 1.2);
          float r = vn(q) * .6 + vn(q * 2.3 + 7.) * .4;
          vec3 c = mix(vec3(.05, .2, .2), vec3(.12, .38, .34), e);
          c += vec3(.75, .9, .8) * smoothstep(.7, .95, r) * .45;            // glints on the ripples
          c = mix(c, vec3(.85, .92, .88), smoothstep(.86, 1., e + (r - .5) * .15) * .7);   // foam at the banks
          gl_FragColor = vec4(c, mix(.82, .35, smoothstep(.9, 1., e)));
          #include <fog_fragment>
        }`,
    });
    const w = new THREE.Mesh(g, m); w.position.set(0, -0.32, STREAM_Z); w.userData.noHF = true; this.scene.add(w);
    // the fallen giant you cross on, and stones along the banks
    const rnd = rand(31), parts = [];
    const log = new THREE.CylinderGeometry(1.05, 1.25, 26, 14, 4, false); const lu = log.attributes.uv, lp = log.attributes.position;
    for (let i = 0; i < lu.count; i++) lu.setXY(i, lu.getX(i) * 3, (lp.getY(i) + 13) / 6);
    log.rotateX(Math.PI / 2); log.translate(LOG_X, -0.95, STREAM_Z); parts.push(paint(clean(log), new THREE.Color(0.9, 0.88, 0.85)));
    for (const s of [-1, 1]) {   // its torn root plate and broken crown sticking out of the banks
      const k = new THREE.CylinderGeometry(1.6, 2.4, 1.6, 10, 1); k.rotateX(Math.PI / 2); k.translate(LOG_X + s * 0.3, -0.6, STREAM_Z + s * 13.4); parts.push(paint(clean(k), new THREE.Color(0.75, 0.7, 0.66)));
      for (let j = 0; j < 3; j++) { const b = new THREE.CylinderGeometry(0.12, 0.3, 2.4 + rnd() * 2, 6); b.rotateZ((rnd() - 0.5) * 2.2); b.rotateX(s * 0.5); b.translate(LOG_X + (rnd() - 0.5) * 2.4, 0.2, STREAM_Z + s * (5 + rnd() * 6)); parts.push(paint(clean(b), new THREE.Color(0.85, 0.85, 0.85))); }
    }
    const lm = new THREE.Mesh(mergeGeometries(parts), this.barkMat()); lm.castShadow = lm.receiveShadow = true; this.scene.add(lm);
    const sp = [];
    for (let i = 0; i < 60; i++) {
      const x = -70 + rnd() * 140, z = STREAM_Z + (rnd() < 0.5 ? -1 : 1) * (STREAM_W - 0.2 + rnd() * 1.6), s = 0.3 + rnd() * 0.9;
      if (Math.abs(x - LOG_X) < 2.5) continue;
      const g2 = new THREE.DodecahedronGeometry(s, 1); g2.scale(1.3, 0.6, 1); g2.translate(x, -0.25, z);
      const k = 0.55 + rnd() * 0.3; sp.push(paint(clean(g2), new THREE.Color(0.6 * k, 0.62 * k, 0.55 * k)));
    }
    const rm = new THREE.Mesh(mergeGeometries(sp), stoneMat()); rm.castShadow = rm.receiveShadow = true; this.scene.add(rm);
  }

  barkMat() {
    if (!this._bark) {
      const m = this._bark = new THREE.MeshStandardMaterial({ map: tex('assets/elderwood/bark.jpg'), vertexColors: true, roughness: 0.95 });
      m.map.repeat.set(1, 1);
    }
    return this._bark;
  }
  buildTrees() {
    const rnd = rand(5), trees = [];
    const tryTree = (x, z, R) => {
      const d = sdWalk(x, z); if (d < R + 1.4) return false;
      for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < t.R + R + 2.5) return false;
      trees.push({ x, z, R }); return true;
    };
    // giants close along the paths frame the way; more stand back into the haze
    for (let z = 40; z > -270; z -= 7) for (let x = -95; x < 95; x += 7) {
      const jx = x + (rnd() - 0.5) * 6, jz = z + (rnd() - 0.5) * 6, d = sdWalk(jx, jz);
      if (d > 60) continue;
      const R = d < 12 ? 1.8 + rnd() * 2.8 : 1.4 + rnd() * 2.0;
      if (rnd() < (d < 14 ? 0.8 : 0.35)) tryTree(jx, jz, R);
    }
    this.trees = trees;
    // build in chunks along the path so the camera can skip what is behind it
    const chunks = new Map();
    for (const t of trees) {
      const key = Math.floor(t.z / 60) + ':' + Math.floor(t.x / 60);
      if (!chunks.has(key)) chunks.set(key, { trunk: [], leaf: [] });
      const H = 52 + rnd() * 30, ch = chunks.get(key);
      const tg = trunkGeo(t.R, H, rnd, 5 + Math.floor(rnd() * 3), sdWalk(t.x, t.z) - 0.4); tg.translate(t.x, 0, t.z);
      const shade = 0.8 + rnd() * 0.3; const col = tg.attributes.color; for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * shade, col.getY(i) * shade, col.getZ(i) * shade);
      ch.trunk.push(tg);
      const cg = canopyGeo(t.R, H, rnd); cg.translate(t.x, 0, t.z); ch.leaf.push(cg);
      if (Math.hypot(t.x, t.z) > -1) this.obstacles.push({ x: t.x, z: t.z, r: t.R + 0.6 });
    }
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    leafMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vec3(.75, .9, .35) * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.) * .45;\n#include <opaque_fragment>'); };
    for (const ch of chunks.values()) {
      const tm = new THREE.Mesh(mergeGeometries(ch.trunk), this.barkMat()); tm.castShadow = tm.receiveShadow = true; this.scene.add(tm);
      const lm = new THREE.Mesh(mergeGeometries(ch.leaf), leafMat); lm.castShadow = true; lm.receiveShadow = false; lm.userData.noHF = true; this.scene.add(lm);
    }
  }
  buildElderTree() {
    // the oldest tree in the world, at the Heartwood's far side; a hollow glows at its foot
    const rnd = rand(99), x = 0, z = -226, R = 13, H = 140;
    const tg = trunkGeo(R, H, rnd, 9, R * 2.2); tg.translate(x, 0, z);
    const t = new THREE.Mesh(tg, this.barkMat()); t.castShadow = t.receiveShadow = true; this.scene.add(t);
    const cg = canopyGeo(R * 1.15, H, rnd); cg.translate(x, 0, z);
    const c = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })); c.castShadow = true; c.userData.noHF = true; this.scene.add(c);
    const hollow = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.45), fog: false }));
    hollow.scale.y = 1.8; hollow.position.set(x, 7.5, z + R * 1.05 + 0.4); this.scene.add(hollow);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex(), color: 0xff9a40, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
    halo.scale.setScalar(16); halo.position.set(x, 7.5, z + R * 1.05 + 1.5); this.scene.add(halo);
    this.heartLight = new THREE.PointLight(0xffa04a, 22, 34, 1.6); this.heartLight.position.set(x, 5, z + R + 4); this.scene.add(this.heartLight);
    this.obstacles.push({ x, z, r: R + 2 });
  }

  buildUndergrowth() {
    const rnd = rand(17);
    // ferns: seven fronds fanned out from a crown, crowded along every edge of the path
    const frond = new THREE.PlaneGeometry(0.45, 1.3, 1, 3); frond.translate(0, 0.65, 0);
    { const p = frond.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, y * y * 0.35); } }
    const fronds = [];
    for (let k = 0; k < 7; k++) { const f = frond.clone(); f.rotateX(-0.55 - rnd() * 0.3); f.rotateY(k / 7 * Math.PI * 2 + rnd() * 0.3); fronds.push(f); }
    const fern = mergeGeometries(fronds); fern.computeVertexNormals();
    { const n = fern.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }   // lit like a soft mound, not by each card
    const fm = new THREE.MeshStandardMaterial({ map: tex('assets/elderwood/fern.png'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
    fm.map.wrapS = fm.map.wrapT = THREE.ClampToEdgeWrapping; fm.map.repeat.set(1, 1);
    fm.onBeforeCompile = (s) => {   // a slow sway
      s.uniforms.uWind = this.windT;
      s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 wp = instanceMatrix * vec4(0., 0., 0., 1.); float sw = sin(uWind * 1.3 + wp.x * .4 + wp.z * .3) * .06 * position.y; transformed.x += sw; transformed.z += sw * .6; }`);
    };
    const items = [];
    for (let i = 0; i < 9000 && items.length < (LITE ? 1100 : 1700); i++) {
      const x = -90 + rnd() * 180, z = 40 - rnd() * 300, d = sdWalk(x, z);
      if (d < -0.6 || d > 9 || (d < 0 && rnd() < 0.6)) continue;
      items.push([x, z, 0.8 + rnd() * 1.1 + Math.max(0, d) * 0.05]);
    }
    const im = new THREE.InstancedMesh(fern, fm, items.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    items.forEach(([x, z, s], i) => {
      const y = this.groundY(x, z);
      M.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, rnd() * 6.28, 0)), new THREE.Vector3(s, s, s)); im.setMatrixAt(i, M);
      im.setColorAt(i, c.setHSL(0.25 + rnd() * 0.05, 0.5, 0.42 + rnd() * 0.18));
    });
    im.receiveShadow = true; im.castShadow = false; im.userData.noHF = true; this.scene.add(im);
    // leafy bushes (painted leaf cards on domes) where the forest closes in
    const bushes = [];
    for (let i = 0; i < 4000 && bushes.length < 260; i++) {
      const x = -90 + rnd() * 180, z = 40 - rnd() * 300, d = sdWalk(x, z);
      if (d < 0.8 || d > 14) continue;
      bushes.push({ x, y: this.groundY(x, z) - 0.15, z, s: 1.6 + rnd() * 1.8, ry: rnd() * 6 });
    }
    World.prototype.buildCardMounds.call(this, bushes, { tex: 'assets/elderwood/leaves.png', n: 50, rx: 0.6, ry: 0.42, base: 0.4, card: [0.34, 0.16], hue: [0.22, 0.07], sat: [0.35, 0.25], lit: [0.55, 0.2], shadow: false, seed: 4 });
    // mossy boulders and fallen limbs
    const parts = [];
    for (let i = 0; i < 2000 && parts.length < 140; i++) {
      const x = -80 + rnd() * 160, z = 40 - rnd() * 300, d = sdWalk(x, z);
      if (d < 0.6 || d > 20) continue;
      const s = 0.4 + rnd() * 1.6, g = new THREE.DodecahedronGeometry(s, 1); g.scale(1.2 + rnd() * 0.5, 0.55 + rnd() * 0.3, 1 + rnd() * 0.5); g.rotateY(rnd() * 6); g.translate(x, this.groundY(x, z), z);
      const k = 0.55 + rnd() * 0.25; parts.push(paint(clean(g), new THREE.Color(0.55 * k, 0.6 * k, 0.48 * k)));
    }
    // a few rocks inside the clearings give the fights something to move around
    for (const [x, z, n] of [[-10, -46, 3], [12, -124, 3], [0, -194, 4]]) for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, r = 5 + rnd() * 5, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = 0.6 + rnd() * 0.5;
      const g = new THREE.DodecahedronGeometry(s, 1); g.scale(1.3, 0.7, 1.1); g.translate(px, 0.1, pz); parts.push(paint(clean(g), new THREE.Color(0.5, 0.55, 0.44)));
      this.obstacles.push({ x: px, z: pz, r: s * 1.2 });
    }
    const rm = new THREE.Mesh(mergeGeometries(parts), stoneMat()); rm.castShadow = rm.receiveShadow = true; this.scene.add(rm);
    // grass tufts on the clearing floors
    const tuft = new THREE.BufferGeometry(), tp = [], tc = [];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2, ox = Math.cos(a) * 0.07, oz = Math.sin(a) * 0.07, b = a + 1.7, w = 0.035, h = 0.22 + (k % 3) * 0.06;
      tp.push(ox - Math.cos(b) * w, 0, oz - Math.sin(b) * w, ox + Math.cos(b) * w, 0, oz + Math.sin(b) * w, ox * 2.6, h, oz * 2.6);
      tc.push(0.16, 0.3, 0.1, 0.16, 0.3, 0.1, 0.44, 0.64, 0.24);
    }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tuft.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); tuft.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
    const gi = []; for (let i = 0; i < 20000 && gi.length < (LITE ? 3000 : 5000); i++) { const x = -60 + rnd() * 120, z = 30 - rnd() * 260, d = sdWalk(x, z); if (d > 3 || d < -40) continue; gi.push([x, z]); }
    const tim = new THREE.InstancedMesh(tuft, gm, gi.length);
    gi.forEach(([x, z], i) => { const s = 0.55 + rnd() * 0.7; M.compose(new THREE.Vector3(x, this.groundY(x, z), z), q.setFromEuler(e.set(0, rnd() * 6, 0)), new THREE.Vector3(s, s, s)); tim.setMatrixAt(i, M); tim.setColorAt(i, c.setHSL(0.25, 0.3, 0.55 + rnd() * 0.3)); });
    tim.receiveShadow = true; tim.userData.noHF = true; this.scene.add(tim);
  }
  groundY(x, z) {   // matches buildGround's shaping
    const d = sdWalk(x, z); let y = d > 0.8 ? sstep(0.8, 16, d) * (2.2 + Math.sin(x * 0.11) * Math.cos(z * 0.07) * 1.6) + sstep(4, 30, d) * 3 : 0;
    const sd = Math.abs(z - STREAM_Z); if (sd < STREAM_W + 2.5) y = Math.min(y, -1.3 * sstep(STREAM_W + 2.5, STREAM_W - 0.6, sd));
    return y;
  }

  buildMushrooms() {
    // the grove: glowing caps from finger-small to taller than a man, and a few giants that light the way
    const rnd = rand(55), items = [];
    const grove = (cx, cz, n, rmin, rmax) => {
      let placed = 0;
      for (let i = 0; i < n * 20 && placed < n; i++) {
        const a = rnd() * 6.28, r = rmin + rnd() * (rmax - rmin), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, d = sdWalk(x, z);
        if (d < -0.4 || d > 10) continue;
        items.push({ x, z, s: 0.25 + Math.pow(rnd(), 2.2) * (d > 1.5 ? 3.2 : 1.4), hue: rnd() }); placed++;
      }
    };
    grove(12, -124, 320, 6, 24); grove(-10, -46, 50, 10, 20); grove(0, -194, 70, 16, 28); grove(4, -150, 40, 2, 9);
    const stem = new THREE.CylinderGeometry(0.06, 0.09, 0.5, 7).translate(0, 0.25, 0);
    const cap = new THREE.SphereGeometry(0.28, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5); cap.scale(1, 0.62, 1); cap.translate(0, 0.48, 0);
    const sm = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.8 });
    const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0xffffff });
    this.mushU = { value: 1.6 };
    cm.onBeforeCompile = (s) => { s.uniforms.uGlow = this.mushU; s.fragmentShader = 'uniform float uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor * uGlow;'); };
    const si = new THREE.InstancedMesh(stem, sm, items.length), ci = new THREE.InstancedMesh(cap, cm, items.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    items.forEach((it, i) => {
      M.compose(new THREE.Vector3(it.x, this.groundY(it.x, it.z), it.z), q.setFromEuler(e.set((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3)), new THREE.Vector3(it.s, it.s * (0.8 + rnd() * 0.5), it.s));
      si.setMatrixAt(i, M); ci.setMatrixAt(i, M);
      c.setHSL(it.z < -168 ? 0.78 + it.hue * 0.06 : it.hue < 0.55 ? 0.5 + it.hue * 0.06 : 0.78 + (it.hue - 0.55) * 0.1, 0.85, 0.42); ci.setColorAt(i, c);
      if (it.s > 1.2) this.obstacles.push({ x: it.x, z: it.z, r: 0.15 * it.s + 0.2 });
    });
    si.castShadow = ci.castShadow = false; si.userData.noHF = ci.userData.noHF = true; this.scene.add(si); this.scene.add(ci);
    // their light pools on the moss
    for (const [x, z, col] of [[6, -116, 0x4fe0d0], [19, -129, 0xb070ff], [10, -136, 0x4fd8e8], [-14, -52, 0x60e0c0]]) {
      const l = new THREE.PointLight(col, 7, 14, 1.6); l.position.set(x, 1.4, z); this.scene.add(l);
    }
  }

  buildShafts() {
    // god rays: soft beams of sunlight slanting down through gaps in the canopy
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.25, 'rgba(0,0,0,0)'); v.addColorStop(0.8, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = v; g.fillRect(0, 0, 64, 256);
    const t = new THREE.CanvasTexture(cv);
    this.shaftMat = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1, 0.88, 0.6), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const rnd = rand(71), L = 44, axis = this.sunDir;
    const spots = [[2, 4], [-6, -8], [-12, -42], [-4, -52], [0, -78], [12, -118], [16, -132], [6, -142], [-6, -186], [6, -198], [0, -206], [-10, -24]];
    for (const [x, z] of spots) {
      const w = 2.5 + rnd() * 4, grp = new THREE.Group();
      for (let k = 0; k < 2; k++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, L), this.shaftMat); p.rotation.y = k * Math.PI / 2; grp.add(p); }
      grp.position.set(x, 0, z).addScaledVector(axis, L / 2 - 2);
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
      grp.traverse(o => o.userData.noHF = true); this.scene.add(grp);
    }
  }

  buildShrines() {
    // stone basins of ember, like the causeway's, overgrown
    for (const s of [{ id: 'start', name: 'The Arrival Glade', x: 5.5, z: -1.5 }, { id: 'grove', name: 'The Mushroom Grove', x: 3.5, z: -116 }]) {
      const prof = [[0, 0], [0.75, 0], [0.75, 0.15], [0.42, 0.25], [0.3, 0.75], [0.62, 0.9], [0.66, 1.05], [0.5, 1.02], [0, 0.95]].map(([a, b]) => new THREE.Vector2(a, b));
      const m = new THREE.Mesh(paint(clean(new THREE.LatheGeometry(prof, 10)), new THREE.Color(0.75, 0.78, 0.7)), stoneMat());
      m.position.set(s.x, 0, s.z); m.castShadow = m.receiveShadow = true; this.scene.add(m);
      const lit = s.id === 'start';
      const flame = this.makeFlame(s.x, 1.0, s.z, 0.42, lit);
      this.shrineObjs.push({ ...s, lit, flame });
      this.obstacles.push({ x: s.x, z: s.z, r: 0.85 });
    }
  }

  buildGate() {
    // a wall of thorns that closes behind you when the guardian wakes
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, op: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vU; uniform float t, op;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        void main(){
          float v = 0.;
          for (int i = 0; i < 7; i++) { float fi = float(i); float y = vU.y * 3. + fi * .9; float x = .5 + .45 * sin(y * 2.1 + fi * 1.7 + t * .2) * cos(fi);
            v = max(v, smoothstep(.04, .0, abs(vU.x - x)) * (.6 + .4 * sin(vU.y * 40. + fi))); }
          float glow = .35 + .25 * sin(t * 2. + vU.y * 6.);
          vec3 c = mix(vec3(.12, .2, .06), vec3(1., .62, .25) * glow * 2., smoothstep(.5, 1., v));
          float a = clamp(v * 1.2 + .25 * (1. - vU.y), 0., 1.) * op * smoothstep(1., .7, vU.y);
          gl_FragColor = vec4(c, a); }`,
    });
    const g = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), m); g.position.set(0, 3.5, GATE_Z); g.visible = false; g.userData.noHF = true;
    this.scene.add(g); this.fogGate = g;
  }
  setFogGate(on) { this.fogGate.visible = on; this.bossLocked = on; }

  buildLife() {
    // fireflies drift over the path; leaves spin down through the light
    const N = 420, pos = [], seed = [];
    for (let i = 0; i < N; i++) {
      let x, z; for (let k = 0; k < 20; k++) { x = -40 + Math.random() * 80; z = 20 - Math.random() * 250; if (sdWalk(x, z) < 6) break; }
      pos.push(x, 0.4 + Math.random() * 3, z); seed.push(Math.random(), Math.random(), Math.random(), Math.random());
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
    this.lifeU = { uT: { value: 0 }, uPx: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.lifeU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aSeed; uniform float uT, uPx; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uT * (.3 + aSeed.x * .4) + aSeed.y * 30.), sin(uT * (.5 + aSeed.z * .3) + aSeed.w * 20.) * .4, cos(uT * (.25 + aSeed.y * .3) + aSeed.x * 40.)) * 1.4;
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = 7. * uPx * (8. / max(1., -mv.z));
          vA = pow(.5 + .5 * sin(uT * (1.5 + aSeed.w * 2.) + aSeed.x * 60.), 3.); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float a = smoothstep(.5, .05, length(gl_PointCoord - .5)) * vA; gl_FragColor = vec4(vec3(.9, 1., .45) * 1.8 * a, a); }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts);
    // falling leaves near the camera
    const LN = 160, lp = new Float32Array(LN * 3), ls = new Float32Array(LN * 4);
    for (let i = 0; i < LN; i++) { ls.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aSeed', new THREE.BufferAttribute(ls, 4));
    this.leafU = { uT: { value: 0 }, uPx: { value: 1 }, uC: { value: new THREE.Vector3() } };
    const lm = new THREE.ShaderMaterial({
      uniforms: this.leafU, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aSeed; uniform float uT, uPx; uniform vec3 uC; varying vec3 vCol;
        void main(){ float life = fract(uT * (.04 + aSeed.w * .03) + aSeed.x);
          vec3 p = uC + vec3((aSeed.y - .5) * 40., 16. - life * 16., (aSeed.z - .5) * 40.) + vec3(sin(life * 12. + aSeed.x * 9.) * 1.2, 0., cos(life * 9. + aSeed.y * 7.) * 1.2);
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = 9. * uPx * (8. / max(1., -mv.z));
          vCol = mix(vec3(.75, .55, .18), vec3(.45, .62, .2), aSeed.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vCol; void main(){ vec2 d = gl_PointCoord - .5; d.x *= 2.2; if (length(d) > .5) discard; gl_FragColor = vec4(vCol, 1.); }`,
    });
    const lpts = new THREE.Points(lg, lm); lpts.frustumCulled = false; this.scene.add(lpts);
  }

  titleCam(cam, t) { cam.position.set(Math.sin(t * 0.04) * 6, 2.6, 6 + Math.cos(t * 0.04) * 3); cam.lookAt(-2, 3, -24); }

  update(dt, center) {
    this.time += dt; const t = this.time; this.windT.value += dt;
    // the mood follows how deep you are
    if (center) {
      const want = THREE.MathUtils.smoothstep(-center.z, 35, 175); this.dusk += (want - this.dusk) * Math.min(1, dt * 0.6);
      const k = this.dusk, A = this.MOOD.gold, B = this.MOOD.dusk;
      this.sun.color.copy(A.sun).lerp(B.sun, k); this.sun.intensity = A.sunI + (B.sunI - A.sunI) * k;
      this.hemi.color.copy(A.sky).lerp(B.sky, k); this.hemi.groundColor.copy(A.gnd).lerp(B.gnd, k); this.hemi.intensity = A.hemiI + (B.hemiI - A.hemiI) * k;
      this.scene.fog.color.copy(A.fog).lerp(B.fog, k); this.scene.fog.density = A.fogD + (B.fogD - A.fogD) * k;
      this.skyMat.uniforms.uHaze.value.copy(this.scene.fog.color); this.skyMat.uniforms.uTop.value.copy(A.top).lerp(B.top, k);
      this.shaftMat.color.copy(A.shaft).lerp(B.shaft, k);
      const U = this.fxU; U.uT.value = t; U.uDusk.value = k; U.uP.value.copy(center); U.uPx.value = (window.devicePixelRatio || 1) * innerHeight / 800 * 0.6;
      this.mushU.value = 1.2 + k * 1.8;
      updateSpirits(this, dt, center);
      if (this.runeMat) this.runeMat.opacity = 0.75 + 0.25 * Math.sin(t * 1.3);
      if (this.runeTrunkMat) this.runeTrunkMat.opacity = (0.55 + 0.3 * Math.sin(t * 0.9)) * (0.6 + k * 0.6);
      if (this.floorRuneMat) this.floorRuneMat.opacity = (0.4 + 0.25 * Math.sin(t * 1.1)) * (0.7 + k * 0.5);
    }
    this.waterMat.uniforms.uT.value = t; this.lifeU.uT.value = t; this.leafU.uT.value = t;
    const px = (window.devicePixelRatio || 1) * innerHeight / 800 * 0.6; this.lifeU.uPx.value = px; this.leafU.uPx.value = px;
    if (center) this.leafU.uC.value.set(center.x, 0, center.z);
    this.shaftMat.opacity = (0.2 + Math.sin(t * 0.3) * 0.04) * (1 - this.dusk * 0.5);
    this.heartLight.intensity = 22 * (0.85 + Math.sin(t * 1.3) * 0.15);
    if (this.fogGate.visible) { this.fogGate.material.uniforms.t.value = t; const u = this.fogGate.material.uniforms.op; u.value = Math.min(1, u.value + dt); }
    for (const f of this.flames) if (f.lit) {
      const fl = 0.85 + Math.sin(t * 13 + f.grp.position.x) * 0.08 + Math.sin(t * 23 + f.grp.position.z) * 0.07;
      this.setFrame(f.tex, t * 18 + f.ph); f.light.intensity = f.base * fl; f.halo.material.opacity = 0.42 * fl + 0.08;
    }
  }

  clamp(p, r = 0.4) {
    const q = { x: 0, z: 0 };
    if (sdWalk(p.x, p.z) > -r) {
      // push back onto the nearest walkable shape
      let best = null, bd = 1e9;
      for (const s of SHAPES) { const d = shapeD(s, p.x, p.z); if (d < bd) { bd = d; best = s; } }
      if (best && bd > -r) {
        shapeD(best, p.x, p.z, q); const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1, R = best.r - r;
        p.x = q.x + dx / d * R; p.z = q.z + dz / d * R;
      }
    }
    if (this.bossLocked && p.z > GATE_Z - 0.6 - r) p.z = GATE_Z - 0.6 - r;
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 0.0001) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; }
    }
  }
  smash() { }
}
for (const k of ['haloTex', 'setFlame', 'flipTex', 'setFrame', 'makeFlame']) Elderwood.prototype[k] = World.prototype[k];
