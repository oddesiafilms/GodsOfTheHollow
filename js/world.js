// The Causeway of Ash: a great stone bridge across a burned gorge, from the ferry landing to the gates of the old capital.
import * as THREE from 'three';
import { mat } from './rig.js';
import { dot } from './fx.js';
import { KIT, placeKit, kitMaterials, kitGroup, cullChunks } from './kit.js';
import { SCAN, placeScan } from './scan.js';
import { buildDropped } from './rig.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const LAYOUT = {
  deckHalfW: 6.6, deckStart: 8, deckEnd: -95,
  landing: { halfW: 9.5, zMax: 19 },           // the ferry landing at the near end
  plaza: { x: 0, z: -120, r: 26 },
  fogGateZ: -95.5,
  shrines: [{ id: 'start', x: -5.2, z: 12.5, name: 'Shrine of the Ferry' }, { id: 'mid', x: -3.2, z: -74, name: 'Shrine of the Causeway' }],
  wenna: { x: 3.4, z: 16.2 },
  spawn: { x: 0, z: 12.6 },
  gorge: { near: 4.5, far: -91, floor: -42 },
  riverZ: x => 27 + Math.sin(x / 23) * 3,        // the ferry river on the near side
  emberZ: x => -44 + Math.sin(x / 37) * 14,      // the river of embers on the gorge floor
};

// Merge a group of static meshes into one mesh per material (fewer draw calls on phones and tablets)
function bakeStatic(scene, group) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse(o => { if (o.isMesh && o.visible && !o.isInstancedMesh) { (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(o); } });
  for (const [m, list] of byMat) {
    const geos = list.map(o => {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      g.morphAttributes = {};
      return g.applyMatrix4(o.matrixWorld);
    });
    const merged = mergeGeometries(geos, false); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m); mesh.castShadow = list[0].castShadow; mesh.receiveShadow = true; scene.add(mesh);
  }
  group.removeFromParent();
}

// ---------- noise ----------
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}
function fbm(x, z, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += vnoise(x * f, z * f) * a; f *= 2.03; a *= 0.5; } return s; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Ground height anywhere in the world, from the eroded heightmap baked offline (assets/terrain).
let TH = null;
export async function loadTerrainData(base = 'assets/terrain/') {
  try {
    const meta = await (await fetch(base + 'terrain_h.json')).json();
    const buf = await (await fetch(base + 'terrain_h.bin')).arrayBuffer();
    const u = new Uint16Array(buf), n = meta.n, f = new Float32Array(n * n), k = (meta.hi - meta.lo) / 65535;
    for (let i = 0; i < n * n; i++) f[i] = meta.lo + u[i] * k;
    TH = { n, size: meta.size, cz: meta.cz, h: f };
  } catch (e) { console.warn('terrain data missing, using procedural ground', e); }
}
export function heightAt(x, z) {
  if (!TH) return proceduralHeight(x, z);
  const { n, size, cz, h } = TH;
  const fx = Math.max(0, Math.min(n - 1.001, ((x + size / 2) / size) * n - 0.5));
  const fz = Math.max(0, Math.min(n - 1.001, ((z - cz + size / 2) / size) * n - 0.5));
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, i = iz * n + ix;
  const y = (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - tz) + (h[i + n] * (1 - tx) + h[i + n + 1] * tx) * tz;
  // the walkable landing and the gate courtyard sit exactly at deck level, blending out into the baked ground
  const Lw = LAYOUT.landing, P = LAYOUT.plaza;
  const kl = smooth(Lw.halfW + 6, Lw.halfW, Math.abs(x)) * smooth(Lw.zMax + 6, Lw.zMax, z) * smooth(LAYOUT.gorge.near - 3, LAYOUT.gorge.near + 1, z);
  const kp = smooth(P.r + 8, P.r + 1, Math.hypot(x - P.x, z - P.z));
  const k = Math.max(kl, kp);
  const yl = y * (1 - k) + Math.max(-0.05, Math.min(y, 0.0)) * k;
  // the ferry river cuts a proper channel with banks, deep enough to float the boat
  const dr = Math.abs(z - LAYOUT.riverZ(x)), carve = smooth(9, 3.5, dr);
  return carve > 0 ? Math.min(yl, yl * (1 - carve) + (-2.6) * carve) : yl;
}
function proceduralHeight(x, z) {
  const G = LAYOUT.gorge;
  const nearEdge = G.near + (fbm(x * 0.03, 3.1) - 0.5) * 9 * smooth(12, 40, Math.abs(x));
  const farEdge = G.far + (fbm(x * 0.03, 9.7) - 0.5) * 9 * smooth(14, 44, Math.abs(x));
  let h;
  if (z < nearEdge && z > farEdge) {
    // inside the gorge: steep cliffs falling to a rough floor, cut by the river of embers
    const inside = Math.min(nearEdge - z, z - farEdge);
    const floor = G.floor + fbm(x * 0.04, z * 0.04) * 9 - 3;
    const ember = Math.abs(z - LAYOUT.emberZ(x));
    const channel = -4 * (1 - smooth(3, 11, ember));
    const cliff = smooth(0, 9 + fbm(x * 0.1, z * 0.1) * 6, inside);
    const ledge = fbm(x * 0.12, z * 0.12) * 4;
    h = (0 - ledge * (1 - cliff)) * (1 - cliff) + (floor + channel) * cliff;
  } else if (z >= nearEdge) {
    // the near plateau: ferry landing, river, ruined village, hills beyond
    const d = Math.hypot(x / 1.4, z - 14);
    h = -0.06 + smooth(11, 60, d) * (fbm(x * 0.02, z * 0.02) * 26 + 2) + smooth(80, 200, Math.abs(x)) * 30;
    const rd = Math.abs(z - LAYOUT.riverZ(x));
    h = h * smooth(4, 14, rd) + (-2.6) * (1 - smooth(4, 14, rd));
    if (rd < 7) h = Math.min(h, -2.6 + rd * 0.35);
  } else {
    // the far side: courtyard before the gate, then the hill the capital stands on
    const P = LAYOUT.plaza, d = Math.hypot(x - P.x, z - P.z);
    h = -0.06 + smooth(30, 55, d) * fbm(x * 0.03, z * 0.03) * 8;
    h += smooth(-150, -230, z) * 24 + smooth(60, 200, Math.abs(x)) * 34;
    h += smooth(-150, -170, z) * fbm(x * 0.05, z * 0.05) * 4;
  }
  // mountains at the edge of the world
  const R = Math.hypot(x, z + 50);
  h += smooth(230, 330, R) * (60 + fbm(x * 0.012, z * 0.012) * 90);
  return h;
}

function canvasTex(size, paint) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  paint(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function slabTexture(seed = 7, tint = [92, 84, 76]) {
  return canvasTex(512, (g, size) => {
    const r = rand(seed);
    g.fillStyle = `rgb(${tint})`; g.fillRect(0, 0, size, size);
    const n = 4, s = size / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = (r() - 0.5) * 30, off = (y % 2) * s / 2;
      g.fillStyle = `rgb(${tint[0] + v},${tint[1] + v},${tint[2] + v * 0.9})`;
      g.fillRect(x * s + off + 2, y * s + 2, s - 4, s - 4);
      if (off) g.fillRect(-s / 2 + 2, y * s + 2, s / 2 - 4, s - 4);
    }
    for (let i = 0; i < 9000; i++) { const v = r() * 60 - 30; g.fillStyle = `rgba(${40 + v},${36 + v},${32 + v},${r() * 0.35})`; g.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3); }
    g.strokeStyle = 'rgba(20,16,14,.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) { let x = r() * size, y = r() * size; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 40; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30 + r() * 50); gr.addColorStop(0, 'rgba(150,140,130,.25)'); gr.addColorStop(1, 'rgba(150,140,130,0)'); g.save(); g.translate(r() * size, r() * size); g.fillStyle = gr; g.fillRect(-80, -80, 160, 160); g.restore(); }
  });
}
function groundTexture() {   // soft rock and soil grain, tinted by the terrain's vertex colours
  return canvasTex(512, (g, size) => {
    const r = rand(3);
    g.fillStyle = '#b0aaa2'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 26000; i++) { const v = r() * 90 - 45, a = r() * 0.3; g.fillStyle = `rgba(${150 + v},${145 + v},${138 + v},${a})`; const s = 1 + r() * 4; g.fillRect(r() * size, r() * size, s, s); }
    for (let i = 0; i < 60; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 20 + r() * 70); gr.addColorStop(0, `rgba(${r() < 0.5 ? '70,64,58' : '200,194,186'},.25)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(r() * size, r() * size); g.fillStyle = gr; g.fillRect(-90, -90, 180, 180); g.restore(); }
    g.strokeStyle = 'rgba(40,34,30,.35)'; g.lineWidth = 1;
    for (let i = 0; i < 50; i++) { let x = r() * size, y = r() * size; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  });
}

const NOISE_GLSL = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }`;

// the sculpted iron brazier (Tripo) when it loaded, else the Blender kit piece
function placeBrazier(scene, items) { return SCAN.brazier ? placeScan(scene, 'brazier', items) : placeKit(scene, 'brazier', items); }

export class World {
  constructor(scene, quality) {
    this.scene = scene; this.obstacles = []; this.flames = []; this.time = 0; this.bossLocked = false;
    const km = kitMaterials();
    this.stone = km.flag;   // the deck, plaza and loose blocks share the kit's flagstone surface
    this.stoneDark = km.stoneDark.clone(); this.stoneDark.vertexColors = false; this.stoneDark.onBeforeCompile = km.stoneDark.onBeforeCompile;
    this.wood = mat(0x3b2a1e, { rough: 0.95 });
    this.buildSky();
    this.buildLights(quality);
    this.buildTerrain();
    this.buildEmberRiver();
    this.buildFerryRiver();
    this.buildCauseway();
    this.buildPlaza();
    this.buildCapital();
    this.buildVillage();
    this.buildForest();
    this.buildProps();
    this.buildShrines();
    this.buildFogGate();
    this.buildMist();
    this.buildParticles();
    this.buildSmoke();
    this.buildCrows();
    if (false) this.buildLightShafts();   // flat light-shaft panels read as fake; retired
  }

  // ---------- sky, fog, light ----------
  buildSky() {
    // a real photographed overcast sky (Poly Haven, CC0), graded into the ashen world and hazed into the fog at the horizon
    const tex = new THREE.TextureLoader().load('assets/sky/overcast_sky.jpg'); tex.colorSpace = THREE.SRGBColorSpace;
    const m = this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { tSky: { value: tex }, uRot: { value: 0.91 }, uExp: { value: 0.85 }, uSat: { value: 0.55 }, uTint: { value: new THREE.Color(1.0, 0.9, 0.8) },
        uHaze: { value: new THREE.Color(0x75604f) }, uHazeAmt: { value: 0.65 }, sunDir: { value: new THREE.Vector3(-0.3, 0.38, -0.87).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP; uniform sampler2D tSky; uniform float uRot, uExp, uSat, uHazeAmt; uniform vec3 uTint, uHaze, sunDir;
        void main(){
          vec3 d = normalize(vP);
          float lon = atan(d.x, -d.z) + uRot, lat = asin(clamp(d.y, -1., 1.));
          vec2 uv = vec2(fract(.5 + lon / 6.2831853), .5 + lat / 3.14159265);
          vec3 c = texture2D(tSky, uv).rgb;
          if (d.y < 0.) c = texture2D(tSky, vec2(uv.x, .5)).rgb;   // below the horizon: the haze line
          c = mix(vec3(dot(c, vec3(.299,.587,.114))), c, uSat) * uTint * uExp;
          float s = max(dot(d, sunDir), 0.);
          c += vec3(1., .6, .32) * (pow(s, 40.) * .35 + pow(s, 6.) * .12) * uExp;
          c = mix(c, uHaze, uHazeAmt * (1. - smoothstep(0.0, 0.35, d.y)));
          gl_FragColor = vec4(c, 1.); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 24), m); this.scene.add(this.sky);
    this.scene.fog = new THREE.FogExp2(0x75604f, 0.0062);
  }
  buildLights(quality) {
    this.hemi = new THREE.HemisphereLight(0xb8a490, 0x3a2c22, 1.35); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffb27a, 2.5);
    sun.castShadow = quality === 'high'; sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 100;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
    this.scene.add(sun); this.scene.add(sun.target);
    const fill = this.fill = new THREE.DirectionalLight(0xa0a8c0, 0.9); this.scene.add(fill); this.scene.add(fill.target);
    // glow from the river of embers below the bridge
    this.emberLights = [];
    for (const x of [-30, 0, 30]) { const l = new THREE.PointLight(0xff5a18, 260, 70, 1.6); l.position.set(x, LAYOUT.gorge.floor + 6, LAYOUT.emberZ(x)); this.scene.add(l); this.emberLights.push(l); }
  }
  followShadow(p) {
    this.sun.position.set(p.x - 10, 11.5, p.z - 26); this.sun.target.position.set(p.x, 0, p.z);
    this.fill.position.set(p.x + 8, 10, p.z + 24); this.fill.target.position.set(p.x, 0, p.z);
  }

  // ---------- terrain ----------
  buildTerrain() {
    // one mesh from the baked heightmap; the look comes from the shared material textures, blended by baked masks
    const W = 760, N = 383, cz = -60;
    const g = new THREE.PlaneGeometry(W, W, N, N); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i) + cz; pos.setZ(i, z); pos.setY(i, heightAt(x, z)); }
    g.computeVertexNormals();
    const L = new THREE.TextureLoader(), T = (f, srgb = true) => { const t = L.load(f); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    const masks = L.load('assets/terrain/terrain_m.png'); masks.colorSpace = THREE.NoColorSpace; masks.flipY = false;   // rows run along +z, like the heightmap
    const tnorm = L.load('assets/terrain/terrain_n.jpg'); tnorm.colorSpace = THREE.NoColorSpace; tnorm.flipY = false;
    const U = {
      tMask: { value: masks }, tTN: { value: tnorm },
      tRock: { value: T('assets/tex/ph_cliff_c.jpg') }, tSoil: { value: T('assets/tex/ph_ground_c.jpg') }, tGravel: { value: T('assets/tex/ph_scree_c.jpg') },
      tRockN: { value: T('assets/tex/ph_cliff_n.jpg', false) },
      uSize: { value: W }, uCZ: { value: cz },
    };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; uniform sampler2D tMask, tTN, tRock, tSoil, tGravel, tRockN; uniform float uSize, uCZ; float vPud = 0.;
        vec3 tri(sampler2D t, vec3 p, vec3 n, float s){ vec3 b = pow(abs(n), vec3(4.)); b /= (b.x+b.y+b.z);
          return texture2D(t, p.zy/s).rgb*b.x + texture2D(t, p.xz/s).rgb*b.y + texture2D(t, p.xy/s).rgb*b.z; }`)
        .replace('#include <map_fragment>', `
          vec2 tuv = vec2((vWP.x + uSize*.5)/uSize, (vWP.z - uCZ + uSize*.5)/uSize);
          vec4 mk = texture2D(tMask, tuv);
          vec3 wn = normalize(texture2D(tTN, tuv).xyz*2.-1.);
          float far = smoothstep(60., 180., length(vWP - cameraPosition));
          vec3 soil = mix(texture2D(tSoil, vWP.xz/5.).rgb, texture2D(tSoil, vWP.xz/27.).rgb, .35 + far*.4);
          vec3 grav = mix(texture2D(tGravel, vWP.xz/4.).rgb, texture2D(tGravel, vWP.xz/19.).rgb, .3 + far*.4);
          vec3 ash = mix(soil, vec3(dot(soil, vec3(.333))) * vec3(.64, .6, .56), .45) * .68;   // charred earth under a dusting of ash
          vec3 rk = mix(tri(tRock, vWP, wn, 14.), tri(tRock, vWP, wn, 47.), .3 + far*.4);
          rk = mix(vec3(dot(rk, vec3(.299,.587,.114))), rk, .45) * .9;
          vec3 col = mix(soil, grav * vec3(.78, .72, .66), mk.g*.55);
          col = mix(col, ash, mk.b);
          col = mix(col, rk, max(smoothstep(.15,.6,mk.r), smoothstep(.8,.5,wn.y)));
          // the gorge floor is burnt black, glowing near the river of embers
          float deep = smoothstep(-18., -34., vWP.y);
          col = mix(col, col*vec3(.45,.38,.34), deep);
          float ez = abs(vWP.z - (-44. + sin(vWP.x/37.)*14.));
          col += vec3(.9,.28,.05) * (1.-smoothstep(5.,20.,ez)) * deep * .35;
          col = mix(vec3(dot(col, vec3(.299,.587,.114))), col, .7);
          col *= mix(1., mk.a, .8) * .5;
          // wet earth along the river: darker, mossy, glossy
          float dR = abs(vWP.z - (27. + sin(vWP.x / 23.) * 3.));
          float wet = (1. - smoothstep(4.5, 9., dR)) * step(-4., vWP.y);
          col = mix(col, col * vec3(.42, .46, .36), wet * .85);
          // rain puddles on flat open ground
          float pz = texture2D(tSoil, vWP.xz / 23.).g * .6 + texture2D(tGravel, vWP.xz / 9.).g * .4;
          float puddle = smoothstep(.43, .46, pz) * smoothstep(.96, .995, wn.y) * step(-2., vWP.y) * (1. - wet);
          vPud = max(wet * .25, puddle);
          col *= mix(1., .45, smoothstep(-1.1, -1.8, vWP.y));   // the riverbed under the water
          col = mix(col, col * .32, puddle * .9);
          diffuseColor.rgb *= col;`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          { vec2 tuv2 = vec2((vWP.x + uSize*.5)/uSize, (vWP.z - uCZ + uSize*.5)/uSize);
            vec3 wn2 = normalize(texture2D(tTN, tuv2).xyz*2.-1.);
            vec3 b = pow(abs(wn2), vec3(4.)); b /= (b.x+b.y+b.z);
            vec3 nX = texture2D(tRockN, vWP.zy/14.).xyz*2.-1., nY = texture2D(tRockN, vWP.xz/14.).xyz*2.-1., nZ = texture2D(tRockN, vWP.xy/14.).xyz*2.-1.;
            vec3 d = vec3(0., nX.y, nX.x)*b.x + vec3(nY.x, 0., nY.y)*b.y + vec3(nZ.x, nZ.y, 0.)*b.z;
            wn2 = normalize(wn2 + d * .9 * max(smoothstep(.2,.7,texture2D(tMask, tuv2).r), smoothstep(.8,.5,wn2.y)));
            normal = normalize((viewMatrix * vec4(normalize(mix(wn2, vec3(0.,1.,0.), vPud)), 0.)).xyz);
            roughnessFactor = max(roughnessFactor, min(1., length(fwidth(normal)) * 3.)); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n          roughnessFactor = mix(roughnessFactor, .34, vPud);');
    };
    this.terrain = new THREE.Mesh(g, m); this.terrain.receiveShadow = true; this.scene.add(this.terrain);
  }

  buildEmberRiver() {
    // a winding ribbon of molten rock along the gorge floor
    const seg = 160, pos = new Float32Array((seg + 1) * 2 * 3), uv = new Float32Array((seg + 1) * 2 * 2), idx = [];
    for (let i = 0; i <= seg; i++) {
      const x = -320 + i * 4, z = LAYOUT.emberZ(x), y = Math.min(heightAt(x, z), LAYOUT.gorge.floor) + 0.6;
      const dz = LAYOUT.emberZ(x + 1) - z, len = Math.hypot(1, dz), nx = -dz / len, nz = 1 / len;
      const w = 7 * (0.8 + fbm(x * 0.05, 1) * 0.6);
      pos.set([x + nx * w, y, z + nz * w, x - nx * w, y, z - nz * w], i * 6);
      uv.set([i * 0.4, 0, i * 0.4, 1], i * 4);
      if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    // molten rock: a real scanned dark rock forms the cooling crust; the light comes from the cracks between plates
    const crustT = new THREE.TextureLoader().load('assets/tex/ph_iron_c.jpg'); crustT.wrapS = crustT.wrapT = THREE.RepeatWrapping; crustT.colorSpace = THREE.SRGBColorSpace;
    const rockT = new THREE.TextureLoader().load('assets/tex/ph_cliff_c.jpg'); rockT.wrapS = rockT.wrapT = THREE.RepeatWrapping; rockT.colorSpace = THREE.SRGBColorSpace;
    this.emberMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, tCrust: { value: rockT }, tRust: { value: crustT } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      transparent: true,
      fragmentShader: `varying vec2 vU; varying vec3 vW; uniform float t; uniform sampler2D tCrust, tRust; ${NOISE_GLSL}
        vec2 eh2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
        // distance to the nearest and second-nearest plate centre: cracks run where they're equal
        vec2 ecell(vec2 x) {
          vec2 i = floor(x), f = fract(x); float d1 = 8., d2 = 8.;
          for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
            vec2 g = vec2(float(a), float(b)), o = eh2(i + g); o = .5 + .42 * sin(t * .12 + 6.283 * o);
            vec2 r = g + o - f; float d = dot(r, r);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
          }
          return vec2(sqrt(d1), sqrt(d2));
        }
        void main(){
          vec2 flow = vec2(-t * .16, 0.);
          vec2 q = vW.xz * .34 + flow;
          q += (vec2(n(q * .6), n(q * .6 + 5.2)) - .5) * .9;                 // warp so plates are ragged, not tiles
          vec2 c1 = ecell(q), c2 = ecell(q * 2.3 + 11.);
          float gap = c1.y - c1.x, gap2 = c2.y - c2.x;
          float crack = 1. - smoothstep(.0, .07, gap);                        // main seams between plates
          crack = max(crack, (1. - smoothstep(.0, .05, gap2)) * .45 * smoothstep(.35, .1, gap));   // finer cracks near the seams
          float bleed = exp(-gap * 11.) * .4;                                  // heat glowing into the plate edges
          // the middle of the stream runs hotter: the crust breaks up into open molten channels
          float mid = 1. - abs(vU.y - .5) * 2.;
          float open = smoothstep(.74, .88, n(q * .45 + vec2(t * .05, 0.)) + mid * .16);
          vec3 rock = texture2D(tCrust, vW.xz * .06 + flow * .7).rgb;
          float lum = dot(rock, vec3(.3, .59, .11));
          vec3 crust = vec3(lum) * vec3(.42, .36, .33) * .55;
          float heat = clamp(max(crack, open) + bleed * (1. - open), 0., 1.);
          float pulse = .9 + .2 * sin(t * 1.3 + vW.x * .15 + n(q * 2.) * 4.);
          vec3 lava = mix(vec3(.62, .08, .005), vec3(1., .42, .08), smoothstep(.55, 1., heat)) * pulse;
          vec3 c = mix(crust, lava * 1.15, heat);
          // ragged, soft banks: the stream thins into charred ash instead of ending on a straight line
          float jag = n(vW.xz * .25) * .3;
          float edge = smoothstep(.0, .3 + jag, vU.y) * smoothstep(1., .7 - jag, vU.y);
          c *= .45 + .55 * edge;
          gl_FragColor = vec4(c, smoothstep(.0, .45, edge)); }`,
    });
    this.scene.add(new THREE.Mesh(g, this.emberMat));
  }

  buildFerryRiver() {
    // flowing water: see-through and brown over the shallows, dark olive where it's deep, mirroring the overcast sky,
    // with two layers of ripples drifting downstream and a little foam where it meets the banks
    const g = new THREE.PlaneGeometry(700, 20, 280, 8); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) + LAYOUT.riverZ(x)); p.setY(i, -1.15); }
    const nT = new THREE.TextureLoader().load('assets/tex/water_n.jpg'); nT.wrapS = nT.wrapT = THREE.RepeatWrapping; nT.colorSpace = THREE.NoColorSpace;
    const m = this.waterMat = new THREE.MeshPhysicalMaterial({ color: 0x1f241c, roughness: 0.16, metalness: 0, transparent: true, envMapIntensity: 0.18, specularIntensity: 0.1 });
    const U = this.waterU = { uT: { value: 0 }, tWN: { value: nT } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vWW; uniform float uT; uniform sampler2D tWN;
          float rz(float x){ return 27. + sin(x / 23.) * 3.; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float dB = abs(vWW.z - rz(vWW.x));
          float deep = 1. - smoothstep(3.5, 7.2, dB);                       // 1 mid-channel, 0 at the banks
          vec3 shallowC = vec3(.16, .14, .1), deepC = vec3(.035, .045, .03);
          diffuseColor.rgb = mix(shallowC, deepC, deep);
          diffuseColor.a = mix(.62, .97, deep) * (1. - smoothstep(7.2, 8.8, dB));`)
        .replace('#include <normal_fragment_maps>', `
          vec2 fw = vWW.xz * vec2(.09, .12);
          vec3 n1 = texture2D(tWN, fw + vec2(uT * .09, 0.)).xyz * 2. - 1.;
          vec3 n2 = texture2D(tWN, fw * 2.3 + vec2(uT * .16, uT * .02)).xyz * 2. - 1.;
          vec3 wn = normalize(vec3((n1.xy + n2.xy * .6) * .3, 1.));
          normal = normalize((viewMatrix * vec4(wn.x, wn.z, wn.y, 0.)).xyz);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float foam = smoothstep(5.6, 6.3, dB) * (1. - smoothstep(6.3, 7.2, dB)) * smoothstep(.55, .8, texture2D(tWN, vWW.xz * .25 + vec2(uT * .2, 0.)).x);
          totalEmissiveRadiance += vec3(.55, .52, .48) * foam * .35;`);
    };
    const water = new THREE.Mesh(g, m); water.renderOrder = 1; this.scene.add(water);
    // stones in the current and along the banks
    const r = rand(404), inRiver = [[], [], []], banks = [[], []];
    for (let i = 0; i < 90; i++) {
      const x = (r() - 0.5) * 140, side = r() < 0.5 ? -1 : 1, off = r() < 0.35 ? (r() - 0.5) * 6 : side * (5 + r() * 3);
      const z = LAYOUT.riverZ(x) + off, y = heightAt(x, z);
      if (Math.abs(x - 3.4) < 3 && z < 29) continue;   // keep the jetty clear
      if (Math.abs(off) < 4) inRiver[i % 3].push({ x, y: Math.max(y, -2.4) - 0.1, z, s: 0.25 + r() * 0.5, ry: r() * 6.28, rx: (r() - 0.5) * 0.4 });
      else banks[i % 2].push({ x, y: y - 0.05, z, s: 2 + r() * 4, ry: r() * 6.28, rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5 });
    }
    this.boulders(inRiver, true);
    placeScan(this.scene, 'rock_07', banks[0], { shadow: true }); placeScan(this.scene, 'rock_09', banks[1].map(b => ({ ...b, s: b.s * 1.6 })), { shadow: true });
  }

  addBox(w, h, d, x, y, z, material = this.stone, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
      const px = pos.getX(i) + x, py = pos.getY(i) + y, pz = pos.getZ(i) + z;
      if (ny > 0.5) uv.setXY(i, px / 4, pz / 4); else if (nx > 0.5) uv.setXY(i, pz / 4, py / 4); else uv.setXY(i, px / 4, py / 4);
    }
    const m = new THREE.Mesh(g, material); m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true; this.scene.add(m); return m;
  }

  // ---------- the causeway ----------
  buildCauseway() {
    const L = LAYOUT, len = L.deckStart - L.deckEnd, cz = (L.deckStart + L.deckEnd) / 2;
    this.addBox(L.deckHalfW * 2, 2.2, len + 4, 0, -1.1, cz);
    // Blender-built bays: voussoir arches and coursed spandrels, standing on tall piers that reach the gorge floor
    const spans = [], piers = [], SP = 16;
    for (let z0 = L.deckStart - 2; z0 > L.deckEnd - SP - 6; z0 -= SP) {
      if (z0 > L.deckEnd - 6) spans.push({ x: 0, y: -0.15, z: z0 });
      const fl = Math.min(heightAt(0, z0), heightAt(5.5, z0), heightAt(-5.5, z0), heightAt(0, z0 - 2), heightAt(0, z0 + 2));
      for (let y = -15.1; y > fl - 2; y -= 4) (y > -24 ? piers : (this._plo ||= [])).push({ x: 0, y, z: z0, ry: (piers.length % 2) * Math.PI });
    }
    placeKit(this.scene, 'span', spans, { shadow: false });
    placeKit(this.scene, 'pier_lo', piers.concat(this._plo || []), { shadow: false });   // seen from far above: the light version is plenty
    const r = rand(11), par = [], pil = [], bro = [], sta = [];
    for (const side of [-1, 1]) {
      for (let z = L.deckStart - 1; z > L.deckEnd + 1; z -= 3.65) {
        if (r() < 0.2) continue;
        const sunk = r() < 0.15;
        par.push({ x: side * (L.deckHalfW - 0.3) + (r() - 0.5) * 0.08, y: sunk ? -0.25 : (r() - 0.5) * 0.04, z: z - 1.8, ry: (r() - 0.5) * 0.05, rz: sunk ? side * 0.08 : (r() - 0.5) * 0.025, rx: (r() - 0.5) * 0.02, sy: 0.9 + r() * 0.2 });
      }
      for (let z = L.deckStart - 6; z > L.deckEnd; z -= 12) {
        const broken = r() < 0.4, x = side * (L.deckHalfW - 0.7);
        if (broken) bro.push({ x, y: 0, z, ry: r() * 6.28 });
        else { pil.push({ x, y: 0, z, rx: (r() - 0.5) * 0.025, rz: (r() - 0.5) * 0.025, ry: (r() - 0.5) * 0.2 }); if (r() < 0.85) sta.push({ x, y: 7.54, z, ry: -side * Math.PI / 2 + (r() - 0.5) * 0.7, rz: (r() - 0.5) * 0.05, s: 1.6 + r() * 0.3 }); }
        this.obstacles.push({ x, z, r: 0.95 });
      }
    }
    placeKit(this.scene, 'parapet', par); placeKit(this.scene, 'pillar', pil); placeKit(this.scene, 'pillar_broken', bro);
    if (SCAN.gothic_statue) placeScan(this.scene, 'gothic_statue', sta); else placeKit(this.scene, 'statue', sta);
  }
  boulders(lists, shadow) {   // scanned boulders; kit-style items (kit rocks were ~2.5 m across)
    const names = ['namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05'], mul = [1.0, 0.9, 1.6];
    lists.forEach((l, k) => placeScan(this.scene, names[k], l.map(it => ({ ...it, s: (it.s ?? 1) * mul[k], rx: (it.rx || 0) * 0.3, rz: (it.rz || 0) * 0.3 })), { shadow }));
  }
  addStatue(x, y, z, side) { placeKit(this.scene, 'statue', [{ x, y, z, ry: -side * Math.PI / 2 }]); }

  // the courtyard's last battle, left where it fell: blades in the cracks, dropped shields, rubble, broken stores by the walls
  // (all kept to the ring outside the middle so the Warden fight has clear footing)
  plazaLitter(P, r) {
    const ring = (min, max) => { const a = r() * 6.283, d = min + r() * (max - min); return [P.x + Math.sin(a) * d, P.z + Math.cos(a) * d]; };
    const blades = new THREE.Group(); this.scene.add(blades);
    for (let i = 0; i < 16; i++) {
      const [x, z] = ring(9, P.r - 3); if (Math.abs(x) < 4 && z > P.z + 10) continue;   // keep the entrance clear
      const s = buildDropped(r() < 0.75 ? 'rusty' : 'sword');
      if (r() < 0.55) { s.position.set(x, -0.08 - r() * 0.12, z); s.rotation.set(Math.PI + (r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5); }   // driven into the cracks
      else { s.position.set(x, 0.03, z); s.rotation.set(Math.PI / 2, 0, r() * 6.28); }   // lying flat
      blades.add(s);
    }
    bakeStatic(this.scene, blades);
    const shields = [], rubble = [[], []], stores = [[], []];
    for (let i = 0; i < 8; i++) { const [x, z] = ring(8, P.r - 2.5); shields.push({ x, y: 0.02, z, rx: -1.35 + r() * 0.3, ry: r() * 6.28, s: 0.85 + r() * 0.2 }); }
    for (let i = 0; i < 34; i++) { const [x, z] = ring(7, P.r - 1); rubble[i % 2].push({ x, y: -0.06, z, s: 0.12 + r() * 0.26, ry: r() * 6.28, rx: r() * 0.6, rz: r() * 0.6 }); }
    for (let i = 0; i < 7; i++) { const a = (r() - 0.5) * 2.2 + (i % 2 ? Math.PI : 0), d = P.r - 2.2, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
      if (z > P.z + 12) continue; stores[i % 2].push({ x, y: 0, z, ry: r() * 6.28, rz: r() < 0.4 ? 1.4 : 0, s: 0.75 + r() * 0.2 }); }
    placeScan(this.scene, 'kite_shield', shields);
    placeScan(this.scene, 'rock_07', rubble[0]); placeScan(this.scene, 'rock_09', rubble[1]);
    this.breakable('wooden_barrels_01', stores[0], 0.6); this.breakable('wooden_crate_01', stores[1], 0.6);
    // ash and soot drifted against the walls, pillars and paving edges
    const drifts = [];
    for (let i = 0; i < 70; i++) { const [x, z] = ring(P.r - 5, P.r + 1); drifts.push([x, z, 2 + r() * 3.5, r()]); }
    for (const p of [...(this._pf || []), ...(this._pb || [])]) for (let k = 0; k < 2; k++) drifts.push([p.x + (r() - 0.5) * 1.6, p.z + (r() - 0.5) * 1.6, 1.4 + r() * 1.8, r()]);
    for (let i = 0; i < 26; i++) { const [x, z] = ring(4, P.r - 5); drifts.push([x, z, 1.5 + r() * 2.5, r() * 0.5]); }
    for (let i = 0; i < 120; i++) { const sx = r() < 0.5 ? -1 : 1, z = 6 - r() * 100; drifts.push([sx * (LAYOUT.deckHalfW - 0.6 - r() * 1.6), z, 1.6 + r() * 2.6, r()]); }
    for (let i = 0; i < 40; i++) drifts.push([(r() - 0.5) * 9, 6 - r() * 100, 1.2 + r() * 2, r() * 0.4]);
    this.ashDrifts(drifts, r);
  }
  // wooden stores that splinter when struck: each one is its own little draw so it can vanish
  breakable(name, items, obstacleR = 0) {
    this.breakables ||= [];
    for (const it of items) {
      const meshes = placeScan(this.scene, name, [it]);
      if (obstacleR) this.obstacles.push(it._ob = { x: it.x, z: it.z, r: obstacleR });
      this.breakables.push({ meshes, x: it.x, z: it.z, y: it.y || 0, r: 0.55 * (it.s ?? 1), ob: it._ob, broken: false });
    }
  }
  smash(b, dir, game) {
    b.broken = true; for (const m of b.meshes) m.visible = false;
    if (b.ob) b.ob.r = 0;
    const p = new THREE.Vector3(b.x, b.y + 0.5, b.z), wood = new THREE.Color(0.32, 0.22, 0.13);
    game.fx.ashBurst(p, 26, wood, 4); game.fx.sparkBurst(p, dir, 10, new THREE.Color(0.5, 0.34, 0.2), 5);
    game.fx.addShake(0.2); game.hitstop(0.04);
  }
  // soft grey-black drifts painted on the ground (one instanced draw)
  ashDrifts(list, r) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * 128, oy = Math.floor(c / 2) * 128;
      for (let k = 0; k < 90; k++) {   // many soft dabs make a ragged drift
        const a = r() * 6.283, d = Math.pow(r(), 0.7) * 44, x = ox + 64 + Math.cos(a) * d * (c === 3 ? 1.6 : 1), y = oy + 64 + Math.sin(a) * d * 0.8, rad = 6 + r() * 16;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${0.07 + r() * 0.08})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.3); g.fill();
      }
      for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(255,255,255,${r() * 0.25})`; g.fillRect(ox + 20 + r() * 88, oy + 20 + r() * 88, 1 + r() * 2, 1 + r() * 2); }   // grit
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const cell = new Float32Array(list.length * 2), uv = geo.attributes.uv;
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0.34, 0.325, 0.31), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.userData.hf = true;
    mat.onBeforeCompile = sh => {
      sh.uniforms.tAsh = { value: tex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; varying vec2 vAshUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvAshUv = uv * .5 + aCell;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tAsh; varying vec2 vAshUv;')
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n diffuseColor.a *= smoothstep(0., .7, texture2D(tAsh, vAshUv).a) * .6;');
    };
    const im = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0);
    list.forEach(([x, z, s, c], i) => {
      const y = Math.max(0, heightAt(x, z)) + 0.015;
      M.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(U, r() * 6.283), new THREE.Vector3(s, 1, s * (0.6 + r() * 0.5)));
      im.setMatrixAt(i, M); const k = Math.min(3, Math.floor(c * 4)); cell[i * 2] = (k % 2) * 0.5; cell[i * 2 + 1] = (k < 2 ? 0.5 : 0);
    });
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
    im.receiveShadow = true; im.renderOrder = 1; im.name = 'ashDrifts'; this.scene.add(im);
  }

  // ---------- the gate courtyard ----------
  buildPlaza() {
    const P = LAYOUT.plaza;
    // the paving is broken up at its edge: torn, uneven, with ground and rubble showing through
    const g = new THREE.CylinderGeometry(P.r, P.r + 0.5, 1, 96, 1);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x), rr = Math.hypot(x, z);
      if (rr > 1) { const k = 1 - 0.13 * (0.5 + 0.5 * Math.sin(a * 5 + 1.3)) * (0.5 + 0.5 * Math.sin(a * 13 + 0.4)) - 0.06 * fbm(a * 3, 4); pos.setX(i, x * k); pos.setZ(i, z * k); }
      uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
    }
    const edgeRocks = [[], [], []], rr0 = rand(29);
    for (let i = 0; i < 70; i++) { const a = rr0() * 6.283, d = P.r * (0.84 + rr0() * 0.2); edgeRocks[i % 3].push({ x: P.x + Math.cos(a) * d, y: 0, z: P.z + Math.sin(a) * d, s: 0.15 + rr0() * 0.35, ry: rr0() * 6, rx: rr0() * 0.5 }); }
    this.boulders(edgeRocks, false);
    const m = new THREE.Mesh(g, this.stone); m.position.set(P.x, -0.5, P.z); m.receiveShadow = true; this.scene.add(m);

    const r = rand(23);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const x = P.x + Math.sin(a) * (P.r - 1.6), z = P.z + Math.cos(a) * (P.r - 1.6);
      if (Math.cos(a) > 0.93) continue;
      (r() < 0.45 ? (this._pb ||= []) : (this._pf ||= [])).push({ x, y: 0, z, ry: a });
    }
    placeKit(this.scene, 'pillar', this._pf || []); placeKit(this.scene, 'pillar_broken', this._pb || []);
    // city wall with the great gate and its towers, all from the Blender kit
    const gz = P.z - P.r - 3;
    placeKit(this.scene, 'gatehouse', [{ x: 0, y: 0, z: gz }]);
    placeScan(this.scene, 'large_castle_door', [{ x: 0, y: 0, z: gz - 1.2, sx: 3.9, sy: 4.05, sz: 1.5 }], { shadow: false });
    const walls = [], towers = [];
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) (k < 2 ? walls : (this._wlo ||= [])).push({ x: sx * (19.2 + k * 12), y: 0, z: gz, ry: 0 });
      for (const tx of [37.2, 61.2, 79]) (tx < 40 ? towers : (this._tlo ||= [])).push({ x: sx * tx, y: 0, z: gz, ry: (r() - 0.5) * 0.04 });
    }
    placeKit(this.scene, 'wall', walls, { shadow: false }); placeKit(this.scene, 'tower', towers, { shadow: false });
    placeKit(this.scene, 'wall_lo', this._wlo, { shadow: false }); placeKit(this.scene, 'tower_lo', this._tlo, { shadow: false });
    this.braziers = [];
    for (const [x, z] of [[-10, -108], [10, -108], [-12, -132], [12, -132]]) {
      placeBrazier(this.scene, [{ x, y: 0, z, ry: x }]);
      this.braziers.push(this.makeFlame(x, 1.33, z, 0.8, false));
      this.obstacles.push({ x, z, r: 0.7 });
    }
    this.plazaLitter(P, r);
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2, d = P.r + 2 + r() * 16, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
      if (z > P.z + 20 && Math.abs(x) < 10) continue;
      const s = 0.5 + r() * 1.6;
      ((this._rk ||= [[], [], []])[i % 3]).push({ x, y: heightAt(x, z) + s * 0.15, z, s: s * 0.8, rx: r() * 0.4, ry: r() * 6.28, rz: r() * 0.4 });
    }
    this.boulders(this._rk, false);
  }

  // ---------- the burned capital on its hill ----------
  buildCapital() {
    const r = rand(91), km = kitMaterials(), dark = km.stoneDark.clone(), roofM = km.roof;
    dark.vertexColors = false; dark.color.set(0x55504a); dark.onBeforeCompile = km.stoneDark.onBeforeCompile;
    const kh = [[], [], []];
    const N = 340;
    const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dark, N);
    const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 1, 4), roofM, N);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    let n = 0;
    for (let i = 0; i < N * 3 && n < N; i++) {
      const x = (r() - 0.5) * 260, z = -158 - r() * 150;
      if (Math.abs(x) < 9 && z > -175) continue;
      if (z > -215 && Math.abs(x) < 110 && kh[0].length + kh[1].length + kh[2].length < 140) {   // the near streets get full Blender houses
        const y0 = Math.min(heightAt(x - 3, z - 3), heightAt(x + 3, z + 3), heightAt(x + 3, z - 3), heightAt(x - 3, z + 3));
        kh[Math.floor(r() * 3)].push({ x, y: y0 - 0.3, z, ry: (r() < 0.5 ? 0 : Math.PI / 2) + (r() - 0.5) * 0.3, s: 1 + r() * 0.35 });
        continue;
      }
      const y = heightAt(x, z), w = 4 + r() * 6, d = 4 + r() * 6, h = 4 + r() * 9 * (1 - Math.abs(x) / 200);
      const ry = r() < 0.5 ? 0 : Math.PI / 2 + (r() - 0.5) * 0.3;
      e.set(0, ry + Math.PI / 4, 0); q.setFromEuler(e);
      M.compose(p.set(x, y + h / 2 - 0.5, z), q, s.set(w, h, d)); houses.setMatrixAt(n, M);
      const burned = r() < 0.35;
      M.compose(p.set(x, y + h + (burned ? -2 : 1.3), z), q, s.set(w * 1.35, burned ? 0.01 : 2.8, d * 1.35)); roofs.setMatrixAt(n, M);
      n++;
    }
    houses.count = n; roofs.count = n; houses.receiveShadow = roofs.receiveShadow = true;
    this.scene.add(houses); this.scene.add(roofs);
    ['house_a_lo', 'house_b_lo', 'house_ruin_lo'].forEach((n, k) => placeKit(this.scene, n, kh[k], { shadow: false }));
    const cy = heightAt(0, -235);
    const cat = new THREE.Group(); cat.position.set(0, cy, -235);
    const add = (geo, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, dark); m.position.set(x, y, z); m.rotation.y = ry; cat.add(m); return m; };
    add(new THREE.BoxGeometry(26, 26, 60), 0, 13, 0);
    add(new THREE.CylinderGeometry(9, 10, 10, 8), 0, 30, -10);
    add(new THREE.SphereGeometry(9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 35, -10);
    for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(8, 48, 8), sx * 12, 24, 26); add(new THREE.ConeGeometry(6, 26, 4), sx * 12, 61, 26, Math.PI / 4); }
    add(new THREE.ConeGeometry(2, 30, 4), 0, 55, -10, Math.PI / 4);
    this.scene.add(cat);
    for (let i = 0; i < 9; i++) {
      const x = (r() - 0.5) * 180, z = -175 - r() * 120, y = heightAt(x, z);
      (this._ct ||= []).push({ x, y: y - 1, z, ry: r() * 6.28, s: 0.8 + r() * 0.6 });
    }
    placeKit(this.scene, 'tower_lo', this._ct, { shadow: false });
    this.smokeSources = [[-40, -200], [25, -185], [60, -240], [-80, -255], [0, -270]].map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 6, z));
  }

  // ---------- the ferry landing and the ruined riverside village ----------
  buildVillage() {
    const r = rand(57), wall = new THREE.MeshStandardMaterial({ color: 0x5a5048, roughness: 1 });
    const rz = LAYOUT.riverZ(3.4);
    // the ferry jetty, Wenna's boat and the lantern that marks the crossing (Blender kit)
    placeKit(this.scene, 'dock', [{ x: 3.4, y: 0.06, z: 18.6, ry: Math.PI }]);
    placeKit(this.scene, 'lantern_post', [{ x: 1.2, y: 0, z: 18.2, ry: Math.PI * 0.9 }]);
    this.makeFlame(1.2 + Math.cos(Math.PI * 0.9) * 0.75, 2.75, 18.2 - Math.sin(Math.PI * 0.9) * 0.75, 0.25, true);
    const boat = kitGroup('boat'); boat.position.set(7.4, -1.05, rz - 0.4); boat.rotation.y = Math.PI + 0.15;
    this.scene.add(boat); this.boat = boat;
    this.makeFlame(7.4 + 0.515, 0.95, rz - 0.4 + 3.41, 0.35, true);
    const spots = [[-16, 13], [-24, 19], [-15, 38], [17, 12], [26, 17], [19, 40], [-34, 12], [36, 13], [-28, 44], [30, 45], [-44, 22], [46, 24]];
    const vh = { house_ruin: [], house_a: [], house_b: [] };
    for (const [x, z] of spots) {
      if (Math.abs(z - LAYOUT.riverZ(x)) < 6) continue;
      const y0 = Math.min(heightAt(x - 3, z - 3), heightAt(x + 3, z + 3), heightAt(x + 3, z - 3), heightAt(x - 3, z + 3));
      const kind = r() < 0.55 ? 'house_ruin' : r() < 0.5 ? 'house_a' : 'house_b';
      vh[kind].push({ x, y: y0 - 0.25, z, ry: Math.atan2(-x, -z) + (r() - 0.5) * 0.5 });
      this.obstacles.push({ x, z, r: 3.6 });
    }
    for (const k in vh) placeKit(this.scene, k, vh[k], { shadow: false });
  }

  // ---------- dead trees on the plateaus and the gorge floor ----------
  buildForest() {
    // scanned dead trunks, stumps, fallen logs and root clusters
    const r = rand(33), trees = [], stumps = [[], []], logs = [], roots = [], branches = [];
    for (let i = 0; i < 2400 && trees.length < 420; i++) {
      const x = (r() - 0.5) * 520, z = 80 - r() * 260;
      if (Math.abs(x) < 12 && z > -100 && z < 22) continue;
      if (Math.hypot(x, z + 120) < 34) continue;
      if (Math.abs(z - LAYOUT.riverZ(x)) < 7 || Math.abs(z - LAYOUT.emberZ(x)) < 9) continue;
      const y = heightAt(x, z);
      if (y > 40) continue;
      const h = (y < -25 ? 3.5 : 2.6) + r() * 2.4, pick = r();
      if (pick < 0.62) trees.push({ x, y: y - 0.3, z, s: h, ry: r() * 6.28, rx: (r() - 0.5) * 0.15, rz: (r() - 0.5) * 0.15 });
      else if (pick < 0.8) stumps[i % 2].push({ x, y: y - 0.1, z, s: 0.8 + r() * 0.9, ry: r() * 6.28 });
      else if (pick < 0.9) logs.push({ x, y: y - 0.25, z, s: 0.8 + r() * 0.6, ry: r() * 6.28 });
      else if (pick < 0.95) roots.push({ x, y: y - 0.3, z, s: 0.6 + r() * 0.6, ry: r() * 6.28 });
      else branches.push({ x, y: y - 0.05, z, s: 1 + r(), ry: r() * 6.28 });
    }
    placeScan(this.scene, 'dead_quiver_trunk', trees, { shadow: false });
    placeScan(this.scene, 'tree_stump_01', stumps[0], { shadow: false, far: 140 }); placeScan(this.scene, 'tree_stump_02', stumps[1], { shadow: false, far: 140 });
    placeScan(this.scene, 'dead_tree_trunk_02', logs, { shadow: false, far: 150 }); placeScan(this.scene, 'root_cluster_01', roots, { shadow: false, far: 130 });
    placeScan(this.scene, 'dry_branches_medium_01', branches, { shadow: false, far: 110 });
  }

  buildProps() {
    const r = rand(77), steel = mat(0x6d6a66, { metal: 0.8, rough: 0.5 }), cloth = new THREE.MeshStandardMaterial({ color: 0x5a1d16, roughness: 1, side: THREE.DoubleSide });
    // the fallen: rusted blades driven into the cracks, shields dropped where their owners stopped
    const blades = new THREE.Group(); this.scene.add(blades);
    for (let i = 0; i < 26; i++) {
      const z = 2 - r() * 92, x = (r() - 0.5) * 10;
      const s = buildDropped(r() < 0.8 ? 'rusty' : 'sword'); s.position.set(x, -0.08 - r() * 0.12, z); s.rotation.set(Math.PI + (r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5);
      blades.add(s);
    }
    bakeStatic(this.scene, blades);   // ninety little pieces become a handful of draws
    const shields = [];
    for (let i = 0; i < 9; i++) shields.push({ x: (r() < 0.5 ? -1 : 1) * (LAYOUT.deckHalfW - 0.9 - r()), y: 0.02, z: 2 - r() * 92, rx: -1.35 + r() * 0.3, ry: r() * 6.28, s: 0.9 });
    placeScan(this.scene, 'kite_shield', shields);
    // war banners: real woven linen, dyed and torn
    const lin = new THREE.TextureLoader().load('assets/tex/ph_linen_c.jpg'); lin.colorSpace = THREE.SRGBColorSpace; lin.wrapS = lin.wrapT = THREE.RepeatWrapping; lin.repeat.set(1.5, 3);
    const tornA = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g2 = cv.getContext('2d'); g2.fillStyle = '#fff'; g2.beginPath(); g2.moveTo(0, 0); g2.lineTo(64, 0);
      let y = 170 + Math.random() * 40; for (let x = 64; x >= 0; x -= 4) { y += (Math.random() - 0.5) * 30; g2.lineTo(x, Math.min(255, Math.max(120, y + (x % 16 ? 0 : 40 * Math.random())))); } g2.closePath(); g2.fill();
      for (let k = 0; k < 6; k++) { g2.fillStyle = '#000'; g2.beginPath(); g2.arc(Math.random() * 64, 40 + Math.random() * 120, 2 + Math.random() * 6, 0, 6.3); g2.fill(); } return new THREE.CanvasTexture(cv); })();
    const cloth2 = new THREE.MeshStandardMaterial({ map: lin, color: 0x7a2418, alphaMap: tornA, alphaTest: 0.5, roughness: 1, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const z = -8 - i * 15, x = (i % 2 ? -1 : 1) * 5.6;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 4.4, 7), kitMaterials().wood); pole.position.set(x, 2.2, z); pole.castShadow = true; this.scene.add(pole);
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.2, 1, 6), cloth2); ban.position.set(x, 2.9, z + 0.02); ban.castShadow = true;
      ban.userData.sway = r() * 6; this.scene.add(ban); (this.banners ||= []).push(ban);
    }
    // rubble gathered against the parapets and under the pillars
    const rub = [[], [], []];
    for (let i = 0; i < 110; i++) { const side = r() < 0.5 ? -1 : 1; rub[i % 3].push({ x: side * (LAYOUT.deckHalfW - 0.7 - r() * 0.9), y: 0, z: 4 - r() * 100, s: 0.08 + r() * r() * 0.3, ry: r() * 6.28, rx: r() * 0.6, rz: r() * 0.6 }); }
    this.boulders(rub, false);
    // the ferry landing: barrels, crates and nets left by people who never came back
    this.breakable('wooden_barrels_01', [{ x: -2.6, y: 0, z: 18.4, ry: 2.6, s: 0.85 }, { x: 9.5, y: heightAt(9.5, 15), z: 15, ry: 0.7, s: 0.7 }]);
    this.breakable('wooden_crate_01', [{ x: 1.4, y: 0, z: 19.2, ry: 0.4 }, { x: 1.9, y: 0, z: 19.9, ry: 1.2 }, { x: 1.6, y: 0.4, z: 19.5, ry: 0.9 }, { x: -6.4, y: heightAt(-6.4, 17), z: 17, ry: 2.1 }]);
    this.obstacles.push({ x: -2.6, z: 18.4, r: 1.4 }, { x: 1.6, z: 19.5, r: 0.8 });
    // a toppled pillar lying across the left lane, broken into drums, with rubble around it
    placeKit(this.scene, 'pillar', [{ x: -3.2, y: 0.55, z: -18.6, rz: Math.PI / 2 - 0.04, ry: 0.35, rx: 0.02 }]);
    this.boulders([[{ x: -4.6, y: 0.1, z: -21.5, s: 0.35, ry: 1 }], [{ x: -2.2, y: 0.05, z: -17.2, s: 0.3, ry: 2 }], [{ x: -5.1, y: 0.05, z: -19.4, s: 0.5, ry: 0.4 }]], true);
    this.obstacles.push({ x: -3.6, z: -20, r: 1.3 }, { x: -2.4, z: -17.6, r: 0.9 }, { x: -4.6, z: -21.6, r: 0.9 });
    const rk = [[], [], []];
    for (let i = 0; i < 30; i++) {
      const s = 0.2 + r() * 0.5;
      rk[i % 3].push({ x: (r() - 0.5) * 12, y: s * 0.2, z: 4 - r() * 95, s: s * 0.6, rx: r() * 3, ry: r() * 3, rz: r() * 3 });
    }
    this.boulders(rk, true);
    rk.forEach(a => a.length = 0);
    for (let i = 0; i < 140; i++) {   // boulders on the gorge floor and the slopes
      const x = (r() - 0.5) * 300, z = 10 - r() * 110;
      if (Math.abs(x) < 9) continue;
      const y = heightAt(x, z), s = 0.7 + r() * r() * 1.8;
      rk[i % 3].push({ x, y: y - s * 0.25, z, s, rx: (r() - 0.5) * 0.5, ry: r() * 6.28, rz: (r() - 0.5) * 0.5 });
    }
    // rock outcrops breaking out of both gorge walls
    const GZ = LAYOUT.gorge;
    for (let i = 0; i < 160; i++) {
      const near = i % 2 === 0, x = (r() - 0.5) * 320;
      if (Math.abs(x) < 10) continue;
      const z = near ? GZ.near - 1 - r() * 9 : GZ.far + 1 + r() * 9, y = heightAt(x, z);
      if (y > -2 || y < GZ.floor + 3) continue;
      const s = 0.7 + r() * 0.9;
      (this._cl ||= [[], []])[i % 2].push({ x, y: y - 1.5 * s, z, s, rx: (r() - 0.5) * 0.3, ry: (near ? Math.PI : 0) + (r() - 0.5) * 0.8, rz: (r() - 0.5) * 0.3 });
    }
    this.boulders(rk, false);
    placeScan(this.scene, 'namaqualand_cliff_01', this._cl[0], { shadow: false }); placeScan(this.scene, 'namaqualand_cliff_02', this._cl[1], { shadow: false });
    // overgrowth: ferns and roots taking back the riverbanks, the village and the cracks in the bridge
    const ferns = [], roots = [], rootsS = [];
    for (let i = 0; i < 170; i++) {
      const x = (r() - 0.5) * 150, z = LAYOUT.riverZ(x) + (r() < 0.5 ? -1 : 1) * (6.5 + r() * 5);
      if (Math.abs(x - 3.4) < 3 && z < 30) continue;
      ferns.push({ x, y: heightAt(x, z) - 0.05, z, s: 0.9 + r() * 0.9, ry: r() * 6.28 });
    }
    for (let i = 0; i < 40; i++) {   // through the cracks along the parapets and at the feet of the pillars
      const side = r() < 0.5 ? -1 : 1, x = side * (LAYOUT.deckHalfW - 0.55 - r() * 0.5), z = 4 - r() * 100;
      ferns.push({ x, y: 0, z, s: 0.4 + r() * 0.35, ry: r() * 6.28 });
    }
    for (let i = 0; i < 60; i++) {
      const x = (r() - 0.5) * 220, z = 12 + r() * 60;
      if (Math.abs(z - LAYOUT.riverZ(x)) < 7 || (Math.abs(x) < 12 && z < 22)) continue;
      (i % 2 ? roots : rootsS).push({ x, y: heightAt(x, z) - 0.1, z, s: 0.8 + r() * 0.8, ry: r() * 6.28 });
    }
    // five light pink flowering bushes grown up against the bridge parapets: the one soft colour left in the ash
    const pink = [];
    [[-1, -11], [1, -26], [-1, -44], [1, -61], [-1, -79]].forEach(([side, z], i) => pink.push({ x: side * (LAYOUT.deckHalfW - 1.15), y: -0.04, z: z + (r() - 0.5) * 2, s: 1.05 + r() * 0.25, ry: r() * 6.28 }));
    // moss: soft cushions (packed from real scanned moss sprigs) along the foot of the parapets and in the cracks between the stones
    const moss = [];
    const cushion = (x, z, s, along) => moss.push({ x, y: -0.015, z, s, sx: along ? 0.8 : 1.6 + r(), sz: along ? 1.6 + r() * 1.2 : 0.8, ry: (r() - 0.5) * 0.5 });
    for (let z = 3; z > -92; z -= 2.4 + r() * 2.4) for (const side of [-1, 1]) if (r() < 0.7) {
      const x = side * (LAYOUT.deckHalfW - 1.38 - r() * 0.1);
      cushion(x, z, 0.75 + r() * 0.5, true); if (r() < 0.6) cushion(x - side * (0.35 + r() * 0.3), z + (r() - 0.5) * 1.2, 0.45 + r() * 0.3, true);
    }
    for (let i = 0; i < 40; i++) { const side = r() < 0.5 ? -1 : 1; cushion(side * (1.0 + r() * 3.8), 2 - r() * 92, 0.3 + r() * 0.35, r() < 0.5); }
    for (const p of pink) { cushion(p.x, p.z, 1.2, true); cushion(p.x - Math.sign(p.x) * 0.6, p.z + 0.7, 0.7, true); }
    this.mossCushions = this.buildCardMounds(moss, { tex: 'assets/tex/moss_clump.png', n: 20, rx: 0.42, ry: 0.07, base: 0.02, card: [0.2, 0.1], flat: 0.7, hue: [0.2, 0.05], sat: [0.25, 0.2], lit: [0.55, 0.15], rough: 0.95, seed: 515 });

    this.buildPinkBushes(pink);
    this.flowerCount = pink.length;
    placeScan(this.scene, 'fern_02', ferns, { shadow: false, far: 90 }); placeScan(this.scene, 'pine_roots', roots, { shadow: false, far: 110 }); placeScan(this.scene, 'single_root', rootsS, { shadow: false, far: 80 });
    // dry grass: real scanned grass clumps (Poly Haven, CC0) on crossed cards that sway in the wind
    const gtex = new THREE.TextureLoader().load('assets/tex/ph_drygrass.png'); gtex.colorSpace = THREE.SRGBColorSpace; gtex.anisotropy = 4;
    const gm = new THREE.MeshStandardMaterial({ map: gtex, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xa09484, roughness: 1 });
    gm.onBeforeCompile = sh => {
      sh.uniforms.uT = this.windT = { value: 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ip = vec4(0.); 
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3];
        #endif
        float bend = uv.y * uv.y; float g = sin(uT * 1.3 + ip.x * .08 + ip.z * .05) * .5 + .5;   // gusts roll across the ground
        transformed.x += bend * (sin(uT * 2.7 + ip.x + ip.z * 1.3) * .05 + g * .09);
        transformed.z += bend * cos(uT * 2.1 + ip.z) * .04;`);
    };
    const R = [[210, 770, 490, 907], [600, 780, 830, 877], [30, 895, 190, 1007], [250, 905, 500, 1007], [590, 885, 815, 1012]];
    const cards = R.map(([x0, y0, x1, y1]) => {
      const h = 0.62, wd = h * (x1 - x0) / (y1 - y0), g = new THREE.PlaneGeometry(wd, h); g.translate(0, h / 2, 0);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) ? x1 : x0) / 1024, 1 - (uv.getY(i) ? y0 : y1) / 1024);
      return g;
    });
    const items = cards.map(() => []);
    const G = 1100;
    for (let i = 0; i < G; i++) {
      let x, z; const u = r();
      if (u < 0.3) { x = (r() < 0.5 ? -1 : 1) * (LAYOUT.deckHalfW - 0.5 - r() * 0.9); z = 6 - r() * 100; }
      else if (u < 0.6) { x = (r() - 0.5) * 40; z = 6 + r() * 16; }
      else if (u < 0.8) { const a = r() * 6.28, d = 18 + r() * 12; x = Math.sin(a) * d; z = -120 + Math.cos(a) * d; }
      else { x = (r() - 0.5) * 120; z = 8 + r() * 50; if (Math.abs(z - LAYOUT.riverZ(x)) < 5) continue; }
      const y = z > LAYOUT.deckEnd && z < LAYOUT.deckStart && Math.abs(x) < LAYOUT.deckHalfW ? 0 : heightAt(x, z);
      items[i % cards.length].push({ x, y: y - 0.03, z, yaw: r() * 6.28, k: 0.6 + r() * 1.0 });
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    cards.forEach((geo, c) => {
      const list = items[c], A = new THREE.InstancedMesh(geo, gm, list.length), B = new THREE.InstancedMesh(geo, gm, list.length);
      list.forEach((it, i) => {
        e.set(0, it.yaw, 0); q.setFromEuler(e); M.compose(p.set(it.x, it.y, it.z), q, sc.set(it.k, it.k, it.k)); A.setMatrixAt(i, M);
        e.set(0, it.yaw + Math.PI / 2, 0); q.setFromEuler(e); M.compose(p, q, sc); B.setMatrixAt(i, M);
      });
      A.receiveShadow = B.receiveShadow = true; this.scene.add(A); this.scene.add(B);
    });
  }

  flipTex(name) {   // fluid-simulated flipbooks (tools/fluid.c): 8 x 4 frames
    this._flip ||= {};
    if (!this._flip[name]) { const t = new THREE.TextureLoader().load(`assets/tex/fx_${name}.png`); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / 8, 1 / 4); this._flip[name] = t; }
    const c = this._flip[name].clone(); c.repeat.set(1 / 8, 1 / 4); return c;
  }
  setFrame(tex, f) { f = Math.floor(f) % 32; tex.offset.set((f % 8) / 8, 1 - (Math.floor(f / 8) + 1) / 4); }
  makeFlame(x, y, z, size = 0.5, lit = true) {
    const grp = new THREE.Group(); grp.position.set(x, y, z);
    const tex = this.flipTex('fire');
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(1.8, 1.5, 1.25) }));
    const h = 3.0 * size; core.scale.set(h * 0.62, h, 1); core.center.set(0.5, 0.02); core.position.y = -0.02; grp.add(core);
    const outer = core;
    // the glow the fire throws into the smoky air around it
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xff6a24, opacity: 0.5 }));
    halo.scale.setScalar(5.5 * size + 1.2); halo.position.y = 0.55 * size; grp.add(halo);
    const light = new THREE.PointLight(0xff8a3a, lit ? 6 * size : 0, 10 * size + 4, 1.6); light.position.y = 0.6 * size; grp.add(light);
    grp.visible = lit; this.scene.add(grp);
    const f = { grp, core, outer, halo, light, size, lit, base: 6 * size, tex, ph: Math.random() * 32 };
    this.flames.push(f); return f;
  }
  // Soft round plants built from photo-cut cards around a dome, lit as one mound: pink flowering bushes and moss cushions.
  // opts: tex, n (cards), rx/ry (dome radius / height), base (dome centre height), card [min, extra], hue/sat/lit ranges
  buildCardMounds(items, o) {
    if (!items.length) return null;
    const rnd = rand(o.seed || 909), N = o.n, pos = [], nor = [], uv = [], idx = [];
    const C = new THREE.Vector3(0, o.base, 0), up = new THREE.Vector3(0, 1, 0), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const th = rnd() * 6.283, ph = Math.acos(1 - rnd() * 1.25);            // mostly the upper and outer part of the dome
      p.set(Math.sin(ph) * Math.cos(th) * o.rx, o.base + Math.cos(ph) * o.ry, Math.sin(ph) * Math.sin(th) * o.rx);
      n.copy(p).sub(C).normalize().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.7));
      if (o.flat) n.lerp(up, o.flat); n.normalize();
      t1.crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up, n).normalize(); t2.crossVectors(n, t1);
      const a = rnd() * 6.283, ca = Math.cos(a), sa = Math.sin(a), s = o.card[0] + rnd() * o.card[1];
      const u = t1.clone().multiplyScalar(ca).addScaledVector(t2, sa).multiplyScalar(s), v = t1.clone().multiplyScalar(-sa).addScaledVector(t2, ca).multiplyScalar(s);
      const b = pos.length / 3;
      for (const [k, l, uu, vv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
        const q = p.clone().addScaledVector(u, k).addScaledVector(v, l); q.y = Math.max(0.01, q.y);
        pos.push(q.x, q.y, q.z);
        const sn = q.clone().sub(C).normalize().addScaledVector(up, 0.35).normalize();   // a round normal: it shades as one mound
        nor.push(sn.x, sn.y, sn.z); uv.push(uu, vv);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const tex = new THREE.TextureLoader().load(o.tex); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: o.rough ?? 0.82, metalness: 0 });
    const im = new THREE.InstancedMesh(g, m, items.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), c = new THREE.Color();
    items.forEach((it, i) => {
      q.setFromEuler(e.set(it.rx || 0, it.ry || 0, it.rz || 0));
      sc.set(it.s * (it.sx ?? 1) * (0.95 + rnd() * 0.2), it.s * (0.85 + rnd() * 0.3), it.s * (it.sz ?? 1) * (0.95 + rnd() * 0.2));
      M.compose(new THREE.Vector3(it.x, it.y, it.z), q, sc); im.setMatrixAt(i, M);
      im.setColorAt(i, c.setHSL(o.hue[0] + rnd() * o.hue[1], o.sat[0] + rnd() * o.sat[1], o.lit[0] + rnd() * o.lit[1]));
    });
    im.castShadow = !!o.shadow; im.receiveShadow = true; this.scene.add(im);
    return im;
  }
  buildPinkBushes(items) {
    this.pinkBushes = this.buildCardMounds(items, { tex: 'assets/tex/pink_blossom.png', n: 44, rx: 0.5, ry: 0.34, base: 0.36, card: [0.3, 0.14], hue: [0.94, 0.04], sat: [0.35, 0.3], lit: [0.82, 0.12], shadow: true });
  }
  haloTex() {
    if (!this._halo) {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128); this._halo = new THREE.CanvasTexture(c);
    }
    return this._halo;
  }
  setFlame(f, on) { f.lit = on; f.grp.visible = on; f.light.intensity = on ? f.base : 0; }

  buildShrines() {
    this.shrineObjs = [];
    for (const s of LAYOUT.shrines) {
      placeBrazier(this.scene, [{ x: s.x, y: s.id === 'start' ? Math.max(0, heightAt(s.x, s.z)) - 0.05 : 0, z: s.z, ry: 0.3 }]);
      const flame = this.makeFlame(s.x, (s.id === 'start' ? Math.max(0, heightAt(s.x, s.z)) : 0) + 1.33, s.z, 0.7, s.id === 'start');
      this.obstacles.push({ x: s.x, z: s.z, r: 0.8 });
      this.shrineObjs.push({ ...s, flame, lit: s.id === 'start' });
    }
  }

  buildFogGate() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, op: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vU; uniform float t; uniform float op; ${NOISE_GLSL}
        void main(){ vec2 p = vU*vec2(6.,4.); float v = n(p+vec2(t*.3,-t*.5))*.5 + n(p*2.1+vec2(-t*.4,t*.2))*.3 + n(p*4.3-t*.6)*.2;
          float edge = smoothstep(0.,.12,vU.x)*smoothstep(1.,.88,vU.x)*smoothstep(1.,.75,vU.y);
          vec3 c = mix(vec3(.55,.5,.45), vec3(1.,.8,.5), v*v);
          gl_FragColor = vec4(c, (0.35 + v*.5) * edge * op); }`,
    });
    this.fogGate = new THREE.Mesh(new THREE.PlaneGeometry(LAYOUT.deckHalfW * 2, 9), m);
    this.fogGate.position.set(0, 4.5, LAYOUT.fogGateZ); this.scene.add(this.fogGate); this.fogGate.visible = false;
  }
  setFogGate(on) { this.fogGate.visible = on; this.bossLocked = on; }

  // drifting sheets of mist filling the gorge below the bridge
  buildMist() {
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, amt: { value: 1 }, col: { value: new THREE.Color(0x8a7462) } },
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec2 vU; varying vec3 vW; uniform float t, amt; uniform vec3 col; ${NOISE_GLSL}
        void main(){ vec2 p = vW.xz*.018 + vec2(t*.01, t*.004);
          float v = n(p)*.5 + n(p*2.3+3.)*.3 + n(p*5.1)*.2;
          float edge = smoothstep(0.,.15,vU.x)*smoothstep(1.,.85,vU.x)*smoothstep(0.,.2,vU.y)*smoothstep(1.,.8,vU.y);
          gl_FragColor = vec4(col, smoothstep(.35,.8,v) * .5 * edge * amt); }`,
    });
    for (const y of [-30, -21, -13]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(600, 86), this.mistMat); pl.rotation.x = -Math.PI / 2; pl.position.set(0, y, -43);
      pl.renderOrder = 2; this.scene.add(pl);
    }
  }

  buildParticles() {
    // Ash and burning cinders falling out of the sky, all moved on the graphics chip (no per-frame work here).
    // Every flake has a fixed seed; its place is worked out from time and wrapped into a box around the camera.
    this.fallU = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uPx: { value: 1 } };
    const mk = (n, glow, box, h, spd, size) => {
      const seed = new Float32Array(n * 4);
      for (let i = 0; i < n * 4; i++) seed[i] = Math.random();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true,
        uniforms: { ...THREE.UniformsLib.fog, ...this.fallU, uBox: { value: box }, uH: { value: h }, uSpd: { value: spd }, uSize: { value: size } },
        vertexShader: `attribute vec4 seed; uniform float uT, uBox, uH, uSpd, uSize, uPx; uniform vec3 uC; varying float vA, vHeat;
          #include <fog_pars_vertex>
          void main() {
            float sp = uSpd * (.6 + seed.w * .8);
            vec3 p = vec3(seed.x * uBox, seed.y * uH, seed.z * uBox);
            p.y = mod(p.y - uT * sp, uH) - 6.;
            p.x += uT * (.7 + seed.y * .5) + sin(uT * (.4 + seed.z) + seed.w * 40.) * 1.2;   // drifting on the wind
            p.z += cos(uT * (.3 + seed.x * .6) + seed.y * 30.) * 1.;
            p.x = uC.x + mod(p.x - uC.x + uBox * .5, uBox) - uBox * .5;
            p.z = uC.z + mod(p.z - uC.z + uBox * .5, uBox) - uBox * .5;
            p.y += uC.y * .0;
            vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
            gl_Position = projectionMatrix * mvPosition;
            ${glow ? 'vHeat = .55 + .45 * sin(uT * (3. + seed.x * 5.) + seed.z * 60.); vA = smoothstep(-6., 2., p.y);' : 'vHeat = 0.; vA = .55 + seed.x * .45;'}
            float s = uSize * (.5 + seed.w);
            gl_PointSize = clamp(s * uPx * 300. / -mvPosition.z, 1., 14. * uPx);
            vA *= smoothstep(1.2, 4.5, -mvPosition.z);   // nothing drifts right across the lens as a big blur
            #include <fog_vertex>
          }`,
        fragmentShader: `varying float vA, vHeat;
          #include <fog_pars_fragment>
          void main() {
            vec2 d = gl_PointCoord - .5; float r = dot(d, d) * 4.;
            ${glow
              ? 'float a = exp(-r * 3.) * vA; vec3 c = mix(vec3(1., .3, .05), vec3(1., .75, .35), vHeat) * (.6 + vHeat * .9); gl_FragColor = vec4(c * a, a);'
              : 'float a = smoothstep(1., .35, r) * vA * .75; gl_FragColor = vec4(vec3(.62, .58, .54), a);'}
            #include <fog_fragment>
          }`,
      });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts); return pts;
    };
    this.ash = mk(4200, false, 46, 24, 1.1, 0.085);          // grey ash, thick in the air
    this.embers = mk(2000, true, 44, 24, 0.75, 0.15);       // lava ash: cinders still glowing as they fall
    this.sparks = mk(320, true, 22, 12, 1.5, 0.08);         // a few close, bright ones right around you
    // dead leaves and ash flakes tumbling low over the ground in the gusts
    const LN = 160, lp = new Float32Array(LN * 3);
    for (let i = 0; i < LN; i++) { lp[i * 3] = (Math.random() - 0.5) * 40; lp[i * 3 + 1] = Math.random() * 2.5; lp[i * 3 + 2] = (Math.random() - 0.5) * 40; }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    this.leaves = new THREE.Points(lg, new THREE.PointsMaterial({ map: dot(), color: 0x5a4632, size: 0.07, transparent: true, opacity: 0.9, depthWrite: false }));
    this.leaves.frustumCulled = false; this.scene.add(this.leaves);
    // moths circling the lights
    const MN = 90, mp = new Float32Array(MN * 3);
    this.moths = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(mp, 3)), new THREE.PointsMaterial({ map: dot(), color: 0xffe0b0, size: 0.035, transparent: true, depthWrite: false }));
    this.moths.frustumCulled = false; this.scene.add(this.moths); this._mothSeed = Array.from({ length: MN }, () => [Math.random() * 6.28, 0.3 + Math.random() * 0.6, Math.random() * 6.28, 1 + Math.random() * 2]);
  }

  // smoke rising from the burning city
  buildSmoke() {
    this.smokeSprites = [];
    for (const s of this.smokeSources) for (let k = 0; k < 3; k++) {
      const tex = this.flipTex('smoke');
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: 0x6a625c, opacity: 0.85, fog: true }));
      const h = 70 + k * 25; sp.scale.set(h * 0.5, h, 1); sp.center.set(0.5, 0.0); sp.position.set(s.x + k * 6 - 6, s.y - 4, s.z + k * 3);
      this.scene.add(sp); this.smokeSprites.push({ sp, tex, ph: Math.random() * 32, sp2: 6 + k * 2 });
    }
  }

  // crows circling over the gorge
  buildCrows() {
    const bodyG = new THREE.ConeGeometry(0.08, 0.4, 4); bodyG.rotateX(Math.PI / 2);
    const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.12, 0, 0, -0.12, 0.55, 0, -0.05]), 3)); wingG.computeVertexNormals();
    const m = new THREE.MeshBasicMaterial({ color: 0x0c0a09, side: THREE.DoubleSide });
    this.crows = [];
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Group(); c.add(new THREE.Mesh(bodyG, m));
      const l = new THREE.Mesh(wingG, m), rr = new THREE.Mesh(wingG, m); rr.scale.x = -1; c.add(l); c.add(rr);
      c.scale.setScalar(1.6); this.scene.add(c);
      this.crows.push({ c, l, rr, cx: (Math.random() - 0.5) * 60, cz: -30 - Math.random() * 40, rad: 14 + Math.random() * 18, y: 14 + Math.random() * 16, sp: 0.15 + Math.random() * 0.12, ph: Math.random() * 6, dir: Math.random() < 0.5 ? 1 : -1 });
    }
  }

  // faint shafts of sunlight breaking through the smoke over the capital
  buildLightShafts() {
    this.shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, amt: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vU; uniform float t, amt; void main(){ float a = smoothstep(0.,.5,vU.x)*smoothstep(1.,.5,vU.x) * smoothstep(0.,.4,vU.y) * (1.-vU.y*.6); gl_FragColor = vec4(1.,.7,.4, a*(.09+.03*sin(t*.3+vU.y*3.))*amt); }',
    });
    const r = rand(5);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(10 + r() * 14, 170), this.shaftMat);
      s.position.set(-60 + r() * 120, 40, -190 - r() * 80); s.rotation.set(0, (r() - 0.5) * 0.6, -0.35 + (r() - 0.5) * 0.2);
      this.scene.add(s);
    }
  }

  update(dt, center) {
    if (this.windT) this.windT.value += dt;
    if (this.camera) cullChunks(this.camera.position);
    if (this.waterU) this.waterU.uT.value += dt;
    if (this.leaves && center) {   // leaves skitter downwind, swept up in each gust
      const a = this.leaves.geometry.attributes.position, T = this.windT ? this.windT.value : 0;
      for (let i = 0; i < a.count; i++) {
        let x = a.getX(i), y = a.getY(i), z = a.getZ(i);
        const gust = Math.max(0, Math.sin(T * 1.3 + x * .08 + z * .05)) ;
        x += dt * (0.6 + gust * 3.2); z += dt * Math.sin(T * 2 + i) * 0.6; y += dt * (Math.sin(T * 3 + i * 1.7) * 0.8 + gust * 0.6 - 0.35);
        const gy = Math.max(0, center.y || 0);
        if (y < gy + 0.03) y = gy + 0.03;
        if (x - center.x > 20 || y > gy + 4) { x = center.x - 20; y = gy + Math.random() * 1.5; z = center.z + (Math.random() - 0.5) * 40; }
        if (Math.abs(z - center.z) > 22) z = center.z + (Math.random() - 0.5) * 40;
        a.setXYZ(i, x, y, z);
      }
      a.needsUpdate = true;
    }
    if (this.moths && this.flames.length) {
      const a = this.moths.geometry.attributes.position, T = this.windT ? this.windT.value : 0;
      const lit = this.flames.filter(f => f.lit && f.grp.visible);
      for (let i = 0; i < a.count; i++) {
        const f = lit[i % Math.max(1, lit.length)]; if (!f) break;
        const [ph, rad, ph2, sp] = this._mothSeed[i], p = f.grp.position;
        a.setXYZ(i, p.x + Math.cos(T * sp + ph) * rad, p.y + 0.5 + Math.sin(T * sp * 1.3 + ph2) * 0.35, p.z + Math.sin(T * sp + ph) * rad);
      }
      a.needsUpdate = true;
    }
    this.time += dt; const t = this.time;
    this.fallU.uT.value = t; this.fallU.uC.value.copy(center);
    for (const s of this.smokeSprites) this.setFrame(s.tex, t * s.sp2 + s.ph);
    for (const f of this.flames) if (f.lit) {
      const fl = 0.85 + Math.sin(t * 13 + f.grp.position.x) * 0.08 + Math.sin(t * 23 + f.grp.position.z) * 0.07;
      this.setFrame(f.tex, t * 18 + f.ph); f.light.intensity = f.base * fl; f.halo.material.opacity = 0.42 * fl + 0.08;
    }
    for (const c of this.crows) {
      const ang = c.ph + t * c.sp * c.dir;
      c.c.position.set(c.cx + Math.cos(ang) * c.rad, c.y + Math.sin(t * 0.4 + c.ph) * 2, c.cz + Math.sin(ang) * c.rad);
      c.c.rotation.y = -ang * c.dir + (c.dir > 0 ? Math.PI : 0); c.c.rotation.z = 0.25 * c.dir;
      const flap = Math.sin(t * 9 + c.ph) * 0.6; c.l.rotation.z = flap; c.rr.rotation.z = -flap;
    }
    if (this.banners) for (const b of this.banners) b.rotation.y = Math.sin(t * 1.3 + b.userData.sway) * 0.25;
    if (this.fogGate.visible) { this.fogGate.material.uniforms.t.value = t; const u = this.fogGate.material.uniforms.op; u.value = Math.min(1, u.value + dt); }
    this.emberMat.uniforms.t.value = t; this.mistMat.uniforms.t.value = t; if (this.shaftMat) this.shaftMat.uniforms.t.value = t;
    for (const l of this.emberLights) l.intensity = 260 * (0.9 + Math.sin(t * 2 + l.position.x) * 0.1);
    if (this.boat) { this.boat.position.y = -1.12 + Math.sin(t * 1.2) * 0.05; this.boat.rotation.z = Math.sin(t * 0.9) * 0.03; }
    this.sky.position.copy(center);
  }

  // Keep a character on walkable ground: the landing, the deck and the courtyard
  clamp(p, r = 0.4) {
    const L = LAYOUT, P = L.plaza;
    if (p.z > L.deckStart - 0.5) {
      p.x = Math.max(-L.landing.halfW + r, Math.min(L.landing.halfW - r, p.x));
      p.z = Math.min(L.landing.zMax - r, p.z);
      if (p.z < L.deckStart + 0.5) p.x = Math.max(-L.deckHalfW + 0.5 + r, Math.min(L.deckHalfW - 0.5 - r, p.x));
    } else if (p.z > L.deckEnd) {
      p.x = Math.max(-L.deckHalfW + 0.5 + r, Math.min(L.deckHalfW - 0.5 - r, p.x));
    } else {
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), max = P.r - 1.2 - r;
      if (d > max && !(dz > 0 && Math.abs(p.x) < L.deckHalfW - 0.5 - r)) { p.x = P.x + dx / d * max; p.z = P.z + dz / d * max; }
    }
    if (this.bossLocked && p.z > L.fogGateZ - 1 - r) p.z = L.fogGateZ - 1 - r;
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 0.0001) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; }
    }
  }
}
