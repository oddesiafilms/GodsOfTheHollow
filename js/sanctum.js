// The Hollow Sanctum: the hub. A stone sanctuary on a floating island above a sea of clouds.
// Six portal arches stand in a ring; each opens on one world and its Crown Shard. Shards go on the crown at the centre.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { World } from './world.js';

// ---------- the six worlds ----------
// kind picks the moving glimpse drawn inside the portal (see GLIMPSE)
export const WORLDS = [
  { id: 'causeway', name: 'The Causeway of Ash', shard: 'Ember Shard', color: [1.0, 0.45, 0.15], kind: 5, open: true },
  { id: 'elderwood', name: 'The Elderwood', shard: 'Verdant Shard', color: [0.45, 1.0, 0.4], kind: 2, open: false },
  { id: 'frostmere', name: 'Frostmere', shard: 'Rime Shard', color: [0.6, 0.85, 1.0], kind: 1, open: false },
  { id: 'drowned', name: 'The Drowned Reach', shard: 'Tide Shard', color: [0.2, 0.85, 0.9], kind: 0, open: false },
  { id: 'lantern', name: 'Lantern Bloom', shard: 'Bloom Shard', color: [1.0, 0.5, 0.75], kind: 4, open: false },
  { id: 'skyisles', name: 'The Sky Isles', shard: 'Gale Shard', color: [1.0, 0.8, 0.38], kind: 3, open: false },
];
export function getShards() { try { return JSON.parse(localStorage.getItem('goth.shards') || '[]'); } catch (e) { return []; } }
export function addShard(id) { const s = getShards(); if (!s.includes(id)) s.push(id); try { localStorage.setItem('goth.shards', JSON.stringify(s)); } catch (e) { } return s; }

// ---------- props (Quaternius Fantasy Props MegaKit, CC0) ----------
export const PROPS = {};
export async function loadProps(url = 'assets/kit/megakit.glb') {
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
  const g = await gl.loadAsync(url);
  for (const o of g.scene.children) {
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material) { m.material.envMapIntensity = 0.6; } } });
    PROPS[o.name] = o;
  }
}
function prop(name, x, y, z, ry = 0, s = 1) {
  const src = PROPS[name]; if (!src) return null;
  const o = new THREE.Group(); o.add(SkeletonUtils.clone(src)); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); return o;   // wrapped: keeps the prop's own transform
}

// ---------- small helpers ----------
const rand = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function loadTex(url, rep = 1, srgb = true) {
  const t = new THREE.TextureLoader().load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t;
}
function paint(geo, c) {   // one flat colour on every vertex (for merged, vertex-coloured stonework)
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
function clean(geo) {   // same attribute set on everything so it all merges
  geo = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  return geo;
}
let STONE_MAT = null;
export function stoneMat() {
  if (!STONE_MAT) STONE_MAT = new THREE.MeshStandardMaterial({ map: loadTex('assets/sanctum/stone.jpg'), vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
  return STONE_MAT;
}

// ---------- the portal: arch of stone blocks + the living window inside ----------
const GLIMPSE = /* glsl */`
uniform float uT, uKind, uOpen, uW, uH; uniform vec3 uCol;
varying vec2 vP;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
// a drifting field of soft dots: density cells per unit, size in cell units, vel = how the field slides
float dots(vec2 uv, float dens, float size, vec2 vel, float t, float keep){
  uv += vel * t; vec2 g = floor(uv * dens), f = fract(uv * dens) - .5;
  vec2 o = vec2(h21(g + 3.1), h21(g + 7.7)) - .5;
  return smoothstep(size, 0., length(f - o * .6)) * step(1. - keep, h21(g)); }
vec3 scene(vec2 uv, float k, float t){
  vec3 c;
  if (k < .5) {            // the Drowned Reach: sunken towers, shafts of light, rising bubbles
    c = mix(vec3(.01, .07, .11), vec3(.12, .48, .58), uv.y);
    c += vec3(.35, .75, .75) * pow(max(0., sin((uv.x - uv.y * .35) * 16. + t * .5) * .5 + .5), 6.) * uv.y * .35;
    float cx = floor(uv.x * 6.), th = .18 + .38 * h21(vec2(cx, 2.)), w = .22 + .12 * h21(vec2(cx, 5.));
    float tw = step(uv.y, th) * step(abs(fract(uv.x * 6.) - .5), w) + step(uv.y, th + .1) * step(abs(fract(uv.x * 6.) - .5), w * .35);
    c = mix(c, vec3(.02, .13, .17), clamp(tw, 0., 1.) * .85);
    c += vec3(.6, .9, 1.) * (dots(uv, 9., .14, vec2(0., -.22), t, .5) + dots(uv * 1.7 + 3., 9., .1, vec2(0., -.3), t, .5)) * .8;
  } else if (k < 1.5) {    // Frostmere: blue peaks in a blizzard
    c = mix(vec3(.88, .92, .98), vec3(.5, .62, .8), uv.y);
    float m1 = .42 + .28 * fbm(vec2(uv.x * 2.5, 1.)), m2 = .22 + .16 * fbm(vec2(uv.x * 4. + 9., 2.));
    c = mix(c, vec3(.62, .72, .88) * (.85 + .25 * fbm(uv * 9.)), step(uv.y, m1));
    c = mix(c, vec3(.92, .96, 1.), step(uv.y, m2));
    c = mix(c, vec3(.95), fbm(vec2(uv.x * 3. - t * .6, uv.y * 6. + t * .2)) * .35);
    c += vec3(1.) * (dots(uv, 14., .16, vec2(.12, .4), t, .6) + dots(uv * 1.6 + 7., 10., .12, vec2(.18, .55), t, .5)) * .9;
  } else if (k < 2.5) {    // the Elderwood: vast trunks, light through leaves, fireflies
    c = mix(vec3(.04, .12, .06), vec3(.32, .52, .22), uv.y);
    c += vec3(.9, .8, .4) * pow(max(0., sin((uv.x + uv.y * .25) * 11. - t * .2) * .5 + .5), 8.) * .3;
    float x = uv.x * 3.5, ci = floor(x), w = .13 + .08 * h21(vec2(ci, 4.));
    float tr = smoothstep(w, w - .03, abs(fract(x) - .5 + .07 * sin(uv.y * 3. + ci)));
    c = mix(c, vec3(.09, .07, .04), tr * .92);
    c = mix(c, vec3(.05, .16, .05), smoothstep(.78, .84, uv.y + .12 * fbm(vec2(uv.x * 5., t * .05))));
    float ff = dots(uv + vec2(sin(t * .7 + uv.y * 5.) * .02, 0.), 8., .13, vec2(.03, -.05), t, .4);
    c += vec3(.9, 1., .4) * ff * (1.2 + sin(t * 4. + uv.x * 40.) * .6);
  } else if (k < 3.5) {    // the Sky Isles: golden air, cloud banks, islands with falling water
    c = mix(vec3(1., .74, .44), vec3(.36, .56, .9), smoothstep(.15, 1., uv.y));
    float s = length((uv - vec2(.72, .62)) * vec2(1., 1.3)); c += vec3(1., .85, .6) * (smoothstep(.07, .05, s) * .8 + exp(-s * 6.) * .45);
    for (int i = 0; i < 3; i++) {
      float fi = float(i); vec2 ic = vec2(.2 + fi * .3, .42 + .15 * h21(vec2(fi, 9.)) + sin(t * .4 + fi) * .015); float sz = .11 - fi * .02;
      vec2 d = uv - ic; float isl = step(-.03 * sz * 10., d.y) * step(d.y, .025) * step(abs(d.x), sz)
        + step(d.y, 0.) * step(abs(d.x), sz * (1. + d.y / (sz * 1.6))) * step(-sz * 1.6, d.y);
      c = mix(c, vec3(.32, .3, .45), clamp(isl, 0., 1.) * .9);
      c = mix(c, vec3(.95, .97, 1.), step(abs(d.x - sz * .4), .006) * step(d.y, -.02) * step(-.4, d.y) * .7);
    }
    float cl = smoothstep(.45, .7, fbm(vec2(uv.x * 3. + t * .03, uv.y * 7.)) + (.32 - uv.y) * 1.6);
    c = mix(c, mix(vec3(1., .85, .8), vec3(1.), uv.y * 2.), cl);
  } else if (k < 4.5) {    // Lantern Bloom: blossom valley at dusk, lanterns rising
    c = mix(vec3(1., .6, .45), vec3(.35, .2, .5), smoothstep(.1, 1., uv.y));
    float hl = .25 + .14 * fbm(vec2(uv.x * 3., 4.)); c = mix(c, vec3(.32, .2, .38), step(uv.y, hl));
    c = mix(c, vec3(.22, .13, .3), step(uv.y, .14 + .06 * fbm(vec2(uv.x * 6., 8.))));
    c = mix(c, vec3(1., .62, .8), smoothstep(.72, .78, uv.y + .15 * fbm(uv * 4.)) * .9);
    c += vec3(1., .6, .2) * dots(uv, 7., .15, vec2(.01, -.07), t, .45) * 1.8;
    c += vec3(1., .7, .85) * dots(uv * 1.4, 12., .09, vec2(-.06, .12), t, .4);
  } else if (k < 5.5) {    // the Causeway of Ash: the bridge, the dead city, embers in the smoke
    c = mix(vec3(.36, .12, .05), vec3(.3, .22, .2), smoothstep(0., .8, uv.y));
    float sp = step(uv.y, .45 + .2 * step(.6, h21(vec2(floor(uv.x * 14.), 1.))) * h21(vec2(floor(uv.x * 14.), 3.)));
    c = mix(c, vec3(.14, .08, .07), sp * .7);
    float br = step(abs(uv.y - .3), .03) + step(uv.y, .3) * step(.6, abs(fract(uv.x * 5.) - .5) * 2.) * step(.12, uv.y);
    c = mix(c, vec3(.08, .05, .04), clamp(br, 0., 1.));
    c += vec3(1., .4, .1) * (1. - uv.y) * (1. - uv.y) * .35;
    c = mix(c, vec3(.5, .45, .42), dots(uv, 12., .12, vec2(.05, .2), t, .5) * .7);
    c += vec3(1., .5, .15) * dots(uv * 1.3, 10., .1, vec2(-.03, -.15), t, .35) * 1.6;
  } else {                 // the Sanctum (the way home): warm gold light
    c = mix(vec3(.95, .7, .5), vec3(.32, .45, .78), smoothstep(.2, 1., uv.y));
    vec2 d = uv - vec2(.5, .42); float isl = step(abs(d.x), .3 + d.y * 2.) * step(d.y, 0.) * step(-.15, d.y) + step(abs(d.x), .3) * step(0., d.y) * step(d.y, .015);
    c = mix(c, vec3(.3, .26, .36), clamp(isl, 0., 1.) * .9);
    for (int i = 0; i < 6; i++) { float x = .26 + float(i) * .096; c = mix(c, vec3(.36, .3, .4), step(abs(uv.x - x), .012) * step(.015, d.y) * step(d.y, .07)); }
    c = mix(c, vec3(1., .9, .8), smoothstep(.5, .75, fbm(vec2(uv.x * 3. + t * .03, uv.y * 6.)) + (.3 - uv.y) * 2.) * .8);
    c += vec3(1., .9, .7) * dots(uv, 9., .12, vec2(0., -.08), t, .4) * .8;
  }
  return c;
}
void main(){
  vec2 uv = vec2(vP.x / uW + .5, vP.y / uH);
  float R = uW * .5, cy = uH - R;
  float d = vP.y < cy ? R - abs(vP.x) : R - length(vec2(vP.x, vP.y - cy));          // metres to the stone edge
  vec2 q = uv + .012 * vec2(fbm(uv * 5. + uT * .3), fbm(uv * 5. - uT * .3)) - .006;    // a shimmer, like looking through water
  vec3 c = scene(q, uKind, uT);
  // the edge: a ring of the world's light flowing around the stone
  float ang = atan(vP.x, vP.y - cy * .6);
  float flow = fbm(vec2(ang * 3. + uT * .7, d * 3. - uT * 1.6));
  float edge = exp(-d * 4.) * (.5 + flow), rim = exp(-d * 14.);
  c = pow(c, vec3(2.2));   // painted in display colour; the renderer works in linear light
  if (uOpen < .5) {        // sealed: the world sleeps behind a slow grey veil
    float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, .35) * .45;
    c = mix(c, vec3(.1, .11, .14), fbm(vec2(ang * 2. + uT * .15, d * 2.)) * .7);
    edge *= .4; rim *= .5;
  }
  c = c * smoothstep(-.05, .35, d) + uCol * (edge * 1.6 + rim * 2.2);
  gl_FragColor = vec4(c, 1.);
}`;

export function portalMaterial(color, kind, open, W, H) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { uT: { value: Math.random() * 50 }, uKind: { value: kind }, uOpen: { value: open ? 1 : 0 }, uW: { value: W }, uH: { value: H }, uCol: { value: new THREE.Color(...color) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: GLIMPSE,
  });
}

// Builds one arch with its window. Returns { group, mat, W, H } in arch space: opening centred on x = 0, floor at y = 0, faces +z.
export function makePortal({ color, kind, open = true, W = 3.2, H = 5.0, seed = 1 }) {
  const rnd = rand(seed * 977 + 13), grp = new THREE.Group(), parts = [];
  const stone = (g, tint = 1) => { const v = 0.82 + rnd() * 0.3; parts.push(paint(clean(g), new THREE.Color(0.82 * v * tint, 0.79 * v * tint, 0.76 * v * tint))); };
  const D = 0.95, PW = 0.85, R = W / 2, cy = H - R;
  // plinths and pillars: stacked, slightly uneven blocks
  for (const sx of [-1, 1]) {
    const px = sx * (R + PW / 2);
    stone(new THREE.BoxGeometry(PW + 0.35, 0.45, D + 0.35).translate(px, 0.225, 0), 0.85);
    let y = 0.45;
    while (y < cy - 0.05) {
      const h = Math.min(0.55 + rnd() * 0.3, cy - y);
      const g = new THREE.BoxGeometry(PW - rnd() * 0.06, h - 0.03, D - rnd() * 0.06);
      g.rotateY((rnd() - 0.5) * 0.05); g.translate(px + (rnd() - 0.5) * 0.04, y + h / 2, (rnd() - 0.5) * 0.04);
      stone(g); y += h;
    }
    stone(new THREE.BoxGeometry(PW + 0.18, 0.22, D + 0.18).translate(px, cy + 0.02, 0), 0.92);   // capital
  }
  // the arch: wedge blocks round a half circle, a taller keystone at the top
  const N = 9, ri = R, ro = R + 0.78;
  for (let i = 0; i < N; i++) {
    const a0 = Math.PI - i / N * Math.PI - 0.012, a1 = Math.PI - (i + 1) / N * Math.PI + 0.012;
    const key = i === (N - 1) / 2, ext = key ? 0.28 : rnd() * 0.06;
    const sh = new THREE.Shape();
    sh.moveTo(Math.cos(a0) * ri, Math.sin(a0) * ri); sh.lineTo(Math.cos(a0) * (ro + ext), Math.sin(a0) * (ro + ext));
    sh.lineTo(Math.cos(a1) * (ro + ext), Math.sin(a1) * (ro + ext)); sh.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri);
    sh.absarc(0, 0, ri, a1, a0, false);
    const g = new THREE.ExtrudeGeometry(sh, { depth: key ? D + 0.12 : D, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 3 });
    g.translate(0, cy, -(key ? D + 0.12 : D) / 2);
    stone(g, key ? 1.05 : 1);
  }
  // threshold slab (flush with the floor) and rubble at the feet
  stone(new THREE.BoxGeometry(W + 0.2, 0.05, D + 0.6).translate(0, 0.025, 0), 0.8);
  for (let i = 0; i < 5; i++) { const g = new THREE.DodecahedronGeometry(0.12 + rnd() * 0.18, 0); g.scale(1, 0.6, 1); g.translate((rnd() < 0.5 ? -1 : 1) * (R + PW + 0.2 + rnd() * 0.5), 0.05, (rnd() - 0.5) * 1.6); stone(g, 0.8); }
  const mesh = new THREE.Mesh(mergeGeometries(parts), stoneMat()); mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh);
  // the keystone's sigil, glowing in the world's colour
  const sig = new THREE.Mesh(new THREE.CircleGeometry(0.17, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(...color).multiplyScalar(open ? 2.2 : 0.5), fog: false }));
  sig.position.set(0, H + 0.42, D / 2 + 0.09); grp.add(sig);
  const sig2 = sig.clone(); sig2.position.z = -D / 2 - 0.09; sig2.rotation.y = Math.PI; grp.add(sig2);
  // the window
  const shp = new THREE.Shape(); shp.moveTo(-R, 0); shp.lineTo(R, 0); shp.lineTo(R, cy); shp.absarc(0, cy, R, 0, Math.PI, false); shp.lineTo(-R, 0);
  const mat = portalMaterial(color, kind, open, W, H);
  const win = new THREE.Mesh(new THREE.ShapeGeometry(shp, 24), mat); win.userData.noHF = true; grp.add(win);
  const light = new THREE.PointLight(new THREE.Color(...color), open ? 9 : 2.5, 11, 1.7); light.position.set(0, 2.2, 1.2); grp.add(light);
  return { group: grp, mat, W, H, light, D, PW };
}

// ---------- islands ----------
function edgeR(a, R, s) { return R * (1 + 0.035 * Math.sin(3 * a + s) + 0.022 * Math.sin(7 * a + s * 2) + 0.013 * Math.sin(13 * a + s * 3)); }
function buildIsland(R, depth, seed, { grassTex = null, tufts = 0 } = {}) {
  const grp = new THREE.Group(), rnd = rand(seed), SEG = 72, RINGS = 12;
  // grassy top: a fan with a rounded lip
  const pos = [], col = [], uv = [], idx = [];
  pos.push(0, 0, 0); col.push(1, 1, 1); uv.push(0, 0);
  const K = 6;
  for (let k = 1; k <= K; k++) for (let i = 0; i < SEG; i++) {
    const a = i / SEG * Math.PI * 2, f = k / K, r = edgeR(a, R, seed) * (k === K ? 1 : f * 0.97);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, y = k === K ? -0.25 : (k === K - 1 ? -0.02 : 0);
    pos.push(x, y, z); uv.push(x / 6, z / 6);
    const g = 0.9 + rnd() * 0.2; col.push(g, g, g);
  }
  for (let i = 0; i < SEG; i++) idx.push(0, 1 + (i + 1) % SEG, 1 + i);
  for (let k = 1; k < K; k++) for (let i = 0; i < SEG; i++) {
    const a = 1 + (k - 1) * SEG + i, b = 1 + (k - 1) * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG;
    idx.push(a, b, d, a, d, c);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tg.setIndex(idx); tg.computeVertexNormals();
  const top = new THREE.Mesh(tg, new THREE.MeshStandardMaterial(grassTex ? { map: grassTex, vertexColors: true, roughness: 0.95 } : { color: 0x5f8a3c, vertexColors: true, roughness: 0.95, flatShading: true }));
  top.receiveShadow = true; grp.add(top);
  // rocky underside: layered rings narrowing to a point, flat-shaded strata
  const up = [], uc = [], ui = [];
  for (let j = 0; j <= RINGS; j++) {
    const t = j / RINGS, y = -0.2 - Math.pow(t, 1.25) * depth;
    for (let i = 0; i <= SEG; i++) {
      const a = i / SEG * Math.PI * 2;
      const lobe = 1 + 0.16 * Math.sin(a * 3 + seed + t * 4) * t + 0.1 * Math.sin(a * 5 - seed * 2 + t * 7) * t;
      const n = 1 + (rnd() - 0.5) * 0.18 * (j > 0 ? 1 : 0), prof = j === RINGS ? 0 : Math.pow(1 - t, 0.55) * (1 - 0.35 * t);
      const r = edgeR(a, R, seed) * prof * n * lobe * (j === 0 ? 1 : 0.97);
      up.push(Math.cos(a) * r, y + (j > 0 && j < RINGS ? (rnd() - 0.5) * depth * 0.04 : 0), Math.sin(a) * r);
      const band = 0.5 + 0.5 * Math.sin(y * 1.7 + seed), dk = 1 - t * 0.45;
      const c = new THREE.Color().setRGB(0.52, 0.42, 0.33).lerp(new THREE.Color(0.55, 0.53, 0.52), band).multiplyScalar(dk * (0.9 + rnd() * 0.2));
      if (j === 0) c.setRGB(0.36, 0.3, 0.22);
      uc.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) {
    const a = j * (SEG + 1) + i, b = a + 1, c = a + SEG + 1, d = c + 1; ui.push(a, c, b, b, c, d);
  }
  const ug = new THREE.BufferGeometry();
  ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3)); ug.setAttribute('color', new THREE.Float32BufferAttribute(uc, 3)); ug.setIndex(ui);
  ug.computeVertexNormals();
  const under = new THREE.Mesh(ug, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, map: loadTex('assets/sanctum/stone.jpg', 3) }));
  under.castShadow = true; under.userData.noHF = true; grp.add(under);
  return grp;
}
function lowTree(rnd, h) {   // a stylized tree for the far islands: a trunk and stacked leafy blobs
  const g = new THREE.Group();
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * h, 0.2 * h, h * 0.6, 6), new THREE.MeshStandardMaterial({ color: 0x5a4030, flatShading: true }));
  tr.position.y = h * 0.3; g.add(tr);
  const lm = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.26 + rnd() * 0.08, 0.45, 0.32), flatShading: true });
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(h * (0.42 - i * 0.08), 0), lm); b.position.set((rnd() - 0.5) * h * 0.3, h * (0.7 + i * 0.25), (rnd() - 0.5) * h * 0.3); g.add(b); }
  return g;
}

// ---------- the Sanctum ----------
export class Sanctum {
  constructor(scene, quality) {
    this.scene = scene; this.isHub = true; this.time = 0;
    this.obstacles = []; this.breakables = []; this.flames = []; this.braziers = []; this.shrineObjs = []; this.bossLocked = false;
    this.windT = { value: 0 };
    this.fogGate = { visible: false, material: { uniforms: { op: { value: 0 }, t: { value: 0 } } } };
    this.shards = getShards();
    this.R = 26; this.walkR = 23.4; this.portalR = 15.2;
    this.buildSky(); this.buildLights(quality); this.buildClouds();
    this.buildIsland(); this.buildPortals(); this.buildCrown(); this.buildRim(); this.buildProps(); this.buildDistant(); this.buildMotes();
    this.spawn = { x: 0, z: 9.5, yaw: Math.PI };
    // the look: bright, saturated, painterly (main.js setLook)
    this.look = { exposure: 1.0, contrast: 1.08, saturation: 1.2, hemi: 1.25, sun: 3.0, fill: 0.55, bright: 0.0, env: 0.45, fogDensity: 0.0032, skyExp: 1.0 };
  }
  // where to stand when arriving: in front of the portal you came back through, or at the start
  arrive(from) {
    const p = this.portals.find(q => q.id === from);
    if (!p) return { x: this.spawn.x, z: this.spawn.z, yaw: this.spawn.yaw };
    const x = p.x + p.nx * 2.6, z = p.z + p.nz * 2.6;
    return { x, z, yaw: Math.atan2(p.nx, p.nz) };
  }

  buildSky() {
    const sunDir = this.sunDir = new THREE.Vector3(0.72, 0.3, -0.62).normalize();
    this.horizon = new THREE.Color(0xf0c49c);
    const m = this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uExp: { value: 1 }, uSat: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uHaze: { value: this.horizon.clone() }, uHazeAmt: { value: 0 },
        uMid: { value: new THREE.Color(0x86ace6) }, uZen: { value: new THREE.Color(0x2f4f9a) }, sunDir: { value: sunDir } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP; uniform float uExp, uSat, uHazeAmt; uniform vec3 uTint, uHaze, uMid, uZen, sunDir;
        void main(){ vec3 d = normalize(vP); float y = d.y;
          vec3 c = mix(uHaze, uMid, smoothstep(-.02, .16, y)); c = mix(c, uZen, smoothstep(.16, .8, y));
          float s = max(dot(d, sunDir), 0.);
          c += vec3(1., .78, .5) * (pow(s, 900.) * 6. + pow(s, 14.) * .45 + pow(s, 3.) * .16);
          c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, uSat) * uTint * uExp;
          gl_FragColor = vec4(c, 1.); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 24), m); this.scene.add(this.sky);
    this.scene.fog = new THREE.FogExp2(this.horizon.getHex(), 0.0032);
  }
  buildLights(quality) {
    this.hemi = new THREE.HemisphereLight(0xc4d4f4, 0x7a6450, 1.25); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffd6a8, 3.0);
    sun.position.copy(this.sunDir).multiplyScalar(60); sun.target.position.set(0, 0, 0);
    sun.castShadow = quality === 'high'; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 10; sc.far = 120;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    this.scene.add(sun); this.scene.add(sun.target);
    const fill = this.fill = new THREE.DirectionalLight(0xa8bcff, 0.55); fill.position.set(-40, 25, 40); this.scene.add(fill); this.scene.add(fill.target);
  }
  followShadow() { }   // the whole island fits in one shadow map; the sun stays put

  buildClouds() {
    // a sea of cloud far below, lit warm on top, fading into the horizon
    const m = this.cloudMat = new THREE.ShaderMaterial({
      fog: false, depthWrite: true,
      uniforms: { uT: { value: 0 }, uLit: { value: new THREE.Color(1.0, 0.9, 0.82) }, uShade: { value: new THREE.Color(0.62, 0.62, 0.78) }, uHor: { value: this.horizon }, sunDir: { value: this.sunDir } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uT; uniform vec3 uLit, uShade, uHor, sunDir;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++){ s += a * vn(p); p = p * 2.07 + 13.7; a *= .5; } return s; }
        void main(){
          vec2 p = vW.xz * .012 + vec2(uT * .006, uT * .002);
          float n = fbm(p), n2 = fbm(p * 2.6 + 4.);
          float dens = smoothstep(.3, .8, n * .75 + n2 * .35);
          float lit = clamp(dens * 1.2 + (fbm(p + vec2(.03, .02)) - n) * 6., 0., 1.);
          vec3 c = mix(uShade, uLit, lit);
          float dist = length(vW.xz - cameraPosition.xz);
          c = mix(c, uHor * 1.02, smoothstep(60., 520., dist));
          gl_FragColor = vec4(c, 1.); }`,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1).rotateX(-Math.PI / 2), m);
    sea.position.y = -38; sea.userData.noHF = true; this.scene.add(sea);
    // soft cloud puffs drifting around and below the island
    const tex = new THREE.TextureLoader().load('assets/sanctum/cloud.png'); tex.colorSpace = THREE.SRGBColorSpace;
    const rnd = rand(42); this.puffs = [];
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, r = 38 + rnd() * 120, y = -32 + rnd() * 20 + (r > 90 ? 8 : 0);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.75 + rnd() * 0.25, color: new THREE.Color().setRGB(1, 0.93 + rnd() * 0.05, 0.9) }));
      const s = 18 + rnd() * 34; sp.scale.set(s * 1.8, s, 1); sp.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      sp.userData = { a, r, y, sp: (rnd() - 0.5) * 0.004 }; this.scene.add(sp); this.puffs.push(sp);
    }
  }

  buildIsland() {
    const grass = loadTex('assets/sanctum/grass.jpg', 1);
    const isl = buildIsland(this.R, 34, 3, { grassTex: grass }); this.scene.add(isl);
    // the plaza: rings of flagstones
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(19.5, 128).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: loadTex('assets/sanctum/plaza.jpg', 1), color: 0xcfc8bd, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    plaza.material.map.wrapS = plaza.material.map.wrapT = THREE.ClampToEdgeWrapping; plaza.material.map.repeat.set(1, 1);
    plaza.position.y = 0.005; plaza.receiveShadow = true; this.scene.add(plaza);
    // the crown seal at the centre: its spokes light up, one per shard
    const sm = this.sealMat = new THREE.MeshStandardMaterial({ map: loadTex('assets/sanctum/seal.jpg', 1), emissiveMap: loadTex('assets/sanctum/seal_glow.png', 1), emissive: 0xffffff, roughness: 0.6, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    sm.map.wrapS = sm.map.wrapT = sm.emissiveMap.wrapS = sm.emissiveMap.wrapT = THREE.ClampToEdgeWrapping; sm.map.repeat.set(1, 1); sm.emissiveMap.repeat.set(1, 1);
    const lit = WORLDS.map(w => this.shards.includes(w.id) ? 1 : 0), cols = WORLDS.map(w => new THREE.Color(...w.color));
    this.sealU = { uLit: { value: lit }, uCols: { value: cols }, uPulse: { value: 0 } };
    sm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.sealU);
      s.fragmentShader = 'uniform float uLit[6]; uniform vec3 uCols[6]; uniform float uPulse;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `
        { float g = texture2D(emissiveMap, vEmissiveMapUv).r; vec2 sp = vEmissiveMapUv * 2. - 1.; float r = length(sp);
          float th = atan(sp.x, sp.y); int i = int(mod(floor(th / 1.0471976 + .5) + 6., 6.));
          float spoke = smoothstep(.25, .3, r) * smoothstep(.92, .88, r);
          vec3 e = vec3(.9, .75, .45) * (.18 + .06 * uPulse);
          e = mix(e, uCols[i] * (1.6 + .4 * uPulse), uLit[i] * spoke);
          totalEmissiveRadiance = e * g; }`);
    };
    const seal = new THREE.Mesh(new THREE.CircleGeometry(4.9, 96).rotateX(-Math.PI / 2), sm); seal.position.y = 0.01; seal.receiveShadow = true; this.scene.add(seal);
    // each claimed shard lights a road of its colour from its portal to the crown
    this.roads = [];
    WORLDS.forEach((w, i) => {
      if (!this.shards.includes(w.id)) return;
      const th = i / WORLDS.length * Math.PI * 2, c = new THREE.Color(...w.color);
      const m = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(2.6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const len = this.portalR - 1.4 - 0.8, road = new THREE.Mesh(new THREE.PlaneGeometry(0.12, len).rotateX(-Math.PI / 2), m);
      road.position.set(Math.sin(th) * (1.4 + len / 2), 0.03, -Math.cos(th) * (1.4 + len / 2)); road.rotation.y = -th; this.scene.add(road);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.25, 24).rotateX(-Math.PI / 2), m); ring.position.set(Math.sin(th) * 4.0, 0.03, -Math.cos(th) * 4.0); this.scene.add(ring);
      this.roads.push(m);
    });
  }

  buildPortals() {
    this.portals = [];
    const N = WORLDS.length, R = this.portalR;
    WORLDS.forEach((w, i) => {
      const th = i / N * Math.PI * 2, x = Math.sin(th) * R, z = -Math.cos(th) * R;
      const pt = makePortal({ color: w.color, kind: w.kind, open: w.open, seed: i + 1 });
      pt.group.position.set(x, 0, z); pt.group.rotation.y = -th; this.scene.add(pt.group);
      const nx = -Math.sin(th), nz = Math.cos(th);   // facing the centre
      const sx = nz, sz = -nx;                       // along the opening
      const P = { ...w, x, z, nx, nz, sx, sz, th, W: pt.W, H: pt.H, mat: pt.mat, light: pt.light, got: this.shards.includes(w.id) };
      // the two pillars are solid
      for (const s of [-1, 1]) this.obstacles.push({ x: x + sx * s * (pt.W / 2 + pt.PW / 2), z: z + sz * s * (pt.W / 2 + pt.PW / 2), r: 0.72 });
      this.portals.push(P);
    });
  }
  // the portal whose window the point is inside (the player walks into it), or null
  portalAt(p) {
    for (const q of this.portals) {
      const dx = p.x - q.x, dz = p.z - q.z, lz = dx * q.nx + dz * q.nz, lx = dx * q.sx + dz * q.sz;
      if (Math.abs(lx) < q.W / 2 - 0.25 && Math.abs(lz) < 0.3) return q;
    }
    return null;
  }
  nearPortal(p, d = 5) {
    let best = null, bd = d;
    for (const q of this.portals) { const dd = Math.hypot(p.x - q.x, p.z - q.z); if (dd < bd) { best = q; bd = dd; } }
    return best;
  }

  buildCrown() {
    // the pedestal, and above it the empty crown, one socket for each shard
    const prof = [[0, 0], [1.15, 0], [1.15, 0.2], [0.98, 0.22], [0.98, 0.36], [0.66, 0.46], [0.44, 0.6], [0.38, 1.05], [0.5, 1.14], [0.62, 1.22], [0.62, 1.34], [0, 1.34]].map(([a, b]) => new THREE.Vector2(a, b));
    const lg = paint(clean(new THREE.LatheGeometry(prof, 10)), new THREE.Color(0.86, 0.83, 0.8));
    const ped = new THREE.Mesh(lg, stoneMat()); ped.castShadow = ped.receiveShadow = true; this.scene.add(ped);
    this.obstacles.push({ x: 0, z: 0, r: 1.25 });
    const crown = this.crown = new THREE.Group(); crown.position.y = 2.35; this.scene.add(crown);
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 });
    crown.add(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 8, 36).rotateX(Math.PI / 2), gold));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.16, 36, 1, true), gold); band.position.y = -0.08; crown.add(band);
    crown.add(new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 6, 36).rotateX(Math.PI / 2).translate(0, -0.16, 0), gold));
    this.sockets = [];
    WORLDS.forEach((w, i) => {
      const a = i / 6 * Math.PI * 2, x = Math.sin(a) * 0.55, z = -Math.cos(a) * 0.55;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 5), gold); prong.position.set(x, 0.2, z); crown.add(prong);
      const got = this.shards.includes(w.id), c = new THREE.Color(...w.color);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshStandardMaterial({ color: got ? c : 0x1c2028, emissive: got ? c.clone().multiplyScalar(1.1) : 0x000000, roughness: 0.15, metalness: 0.2 }));
      gem.scale.y = 1.5; gem.position.set(x * 1.02, 0.46, z * 1.02); crown.add(gem); this.sockets.push(gem);
    });
    this.crownLight = new THREE.PointLight(0xffd08a, 3, 9, 1.6); this.crownLight.position.y = 3.4; this.scene.add(this.crownLight);
  }

  buildRim() {
    // broken columns between the portals and standing stones at the island's edge
    const rnd = rand(77), parts = [];
    const add = (g, v = 1) => { const k = (0.78 + rnd() * 0.28) * v; parts.push(paint(clean(g), new THREE.Color(0.8 * k, 0.78 * k, 0.75 * k))); };
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * Math.PI * 2, r = 20.6, x = Math.sin(a) * r, z = -Math.cos(a) * r, h = 2.2 + rnd() * 2.6;
      add(new THREE.CylinderGeometry(0.62, 0.7, 0.4, 10).translate(x, 0.2, z), 0.85);
      let y = 0.4; while (y < h) { const s = Math.min(0.7 + rnd() * 0.4, h - y + 0.01); add(new THREE.CylinderGeometry(0.46, 0.48, s - 0.03, 10).rotateY(rnd()).translate(x, y + s / 2, z)); y += s; }
      const top = new THREE.CylinderGeometry(0.46, 0.46, 0.4, 10); top.rotateZ(0.25); top.translate(x, y + 0.05, z); add(top);   // a broken lip
      // a drum fallen at its foot
      const f = new THREE.CylinderGeometry(0.46, 0.46, 0.7, 10).rotateZ(Math.PI / 2).rotateY(rnd() * 3); f.translate(x + (rnd() - 0.5) * 2.4, 0.42, z + (rnd() - 0.5) * 2.4); add(f, 0.95);
      this.obstacles.push({ x, z, r: 0.9 });
      // two banners on poles beside each column (MegaKit), turned toward the centre
      this.banners = this.banners || [];
    }
    // rocks along the lip
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, r = edgeR(a, this.R, 3) * (0.94 + rnd() * 0.05), s = 0.25 + rnd() * 0.7;
      const g = new THREE.DodecahedronGeometry(s, 1); g.scale(1 + rnd() * 0.6, 0.45 + rnd() * 0.3, 1 + rnd() * 0.6); g.rotateY(rnd() * 3);
      g.translate(Math.cos(a) * r, -s * 0.12, Math.sin(a) * r);
      const k = 0.72 + rnd() * 0.25; parts.push(paint(clean(g), new THREE.Color(0.62 * k, 0.58 * k, 0.5 * k)));
    }
    const m = new THREE.Mesh(mergeGeometries(parts), stoneMat()); m.castShadow = m.receiveShadow = true; this.scene.add(m);
    // grass tufts on the green ring outside the plaza
    const tuft = new THREE.BufferGeometry(), tp = [], tc = [];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2, ox = Math.cos(a) * 0.07, oz = Math.sin(a) * 0.07, b = a + 1.7, w = 0.035;
      const tx = ox * 2.6, tz = oz * 2.6, h = 0.2 + (k % 3) * 0.05;
      tp.push(ox - Math.cos(b) * w, 0, oz - Math.sin(b) * w, ox + Math.cos(b) * w, 0, oz + Math.sin(b) * w, tx, h, tz);
      tc.push(0.2, 0.34, 0.12, 0.2, 0.34, 0.12, 0.46, 0.66, 0.26);
    }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tuft.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); tuft.computeVertexNormals();
    const tm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
    tm.onBeforeCompile = (s) => {   // a gentle breeze through the blades
      s.uniforms.uWind = this.windT;
      s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 wp = instanceMatrix * vec4(0., 0., 0., 1.); float sw = sin(uWind * 1.6 + wp.x * .3 + wp.z * .2) * .07 * position.y * 3.; transformed.x += sw; transformed.z += sw * .5; }`);
    };
    const NT = 4200, im = new THREE.InstancedMesh(tuft, tm, NT), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < NT * 3 && n < NT; i++) {
      const a = rnd() * Math.PI * 2, r = 19.3 + Math.pow(rnd(), 0.8) * (edgeR(a, this.R, 3) - 20.2);
      const s = 0.7 + rnd() * 1.1;
      M.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), q.setFromEuler(e.set(0, rnd() * 3, 0)), new THREE.Vector3(s, s * (0.7 + rnd() * 0.6), s));
      im.setMatrixAt(n, M); im.setColorAt(n, c.setHSL(0.25 + rnd() * 0.05, 0.35, 0.8 + rnd() * 0.3)); n++;
    }
    im.count = n; im.receiveShadow = true; im.userData.noHF = true; this.scene.add(im);
    // little flowers in the grass
    const fp = [], fc = [];
    for (let i = 0; i < 500; i++) {
      const a = rnd() * Math.PI * 2, r = 19.6 + rnd() * (edgeR(a, this.R, 3) - 20.5);
      fp.push(Math.cos(a) * r, 0.2 + rnd() * 0.12, Math.sin(a) * r);
      const k = rnd(); const col = k < 0.4 ? [1, 0.97, 0.9] : k < 0.7 ? [1, 0.85, 0.35] : [0.85, 0.6, 1.0]; fc.push(...col);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    this.scene.add(new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, sizeAttenuation: true })));
  }

  buildProps() {
    const rnd = rand(91), add = (o) => { if (o) this.scene.add(o); return o; };
    this.candles = [];
    const candleAt = (x, z, ry) => {   // a cluster of floor candles, each with its own small flame
      for (let k = 0; k < 4; k++) {
        const nm = rnd() < 0.5 ? 'Candle_1' : 'Candle_2', cx = x + (rnd() - 0.5) * 0.55, cz = z + (rnd() - 0.5) * 0.55, s = 1.1 + rnd() * 0.9;
        const o = add(prop(nm, cx, 0, cz, rnd() * 6, s)); if (!o) continue;
        const bb = new THREE.Box3().setFromObject(o); this.candles.push(this.smallFlame(cx, bb.max.y + 0.02, cz, 0.07 * s));
      }
    };
    for (const P of this.portals) {
      for (const s of [-1, 1]) {
        const d = P.W / 2 + 1.25, x = P.x + P.sx * s * d + P.nx * 0.95, z = P.z + P.sz * s * d + P.nz * 0.95;
        candleAt(x, z, 0);
      }
    }
    // tall candle stands around the seal, between the spokes
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * Math.PI * 2, r = 5.7, x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const o = add(prop('CandleStick_Stand', x, 0, z, -a, 1.0)); if (!o) continue;
      const bb = new THREE.Box3().setFromObject(o); this.candles.push(this.smallFlame(x, bb.max.y + 0.03, z, 0.09));
      this.obstacles.push({ x, z, r: 0.38 });
    }
    // banners beside each broken column
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * Math.PI * 2, r = 19.2;
      for (const s of [-1, 1]) {
        const aa = a + s * 0.14, x = Math.sin(aa) * r, z = -Math.cos(aa) * r;
        if (s > 0) { add(prop(rnd() < 0.5 ? 'Vase_2' : 'Vase_4', x, 0, z, rnd() * 6, 1.0)); this.obstacles.push({ x, z, r: 0.4 }); }
      }
    }
    // a pilgrim's corner by the start: a book stand, a bench, jars and a chest
    add(prop('BookStand', 2.6, 0, 10.6, Math.PI * 0.85, 1)); this.obstacles.push({ x: 2.6, z: 10.6, r: 0.4 });
    add(prop('Bench', -9.4, 0, 6.2, Math.PI / 2 - 0.55, 1)); this.obstacles.push({ x: -9.4, z: 6.2, r: 1.0 });
    add(prop('Bench', 9.4, 0, 6.2, -Math.PI / 2 + 0.55, 1)); this.obstacles.push({ x: 9.4, z: 6.2, r: 1.0 });
    add(prop('Vase_2', 11.6, 0, -11.9, 0.3)); add(prop('Vase_4', 12.3, 0, -11.2, 1)); this.obstacles.push({ x: 11.9, z: -11.5, r: 0.6 });
    add(prop('Vase_2', -12.3, 0, 11.4, 1.2)); this.obstacles.push({ x: -12.3, z: 11.4, r: 0.45 });
    add(prop('Chest_Armature', -12.4, 0, -11.0, 0.8, 1)); this.obstacles.push({ x: -12.4, z: -11.0, r: 0.6 });
    add(prop('Vase_Rubble_Medium', 0.5, 0, 17.4, 0.4));
  }
  smallFlame(x, y, z, s) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flameTex(), color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.set(s * 1.2, s * 2.4, 1); sp.center.set(0.5, 0.15); sp.position.set(x, y, z); this.scene.add(sp);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex(), color: 0xff9a40, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }));
    halo.scale.setScalar(s * 9); halo.position.set(x, y + s * 0.6, z); this.scene.add(halo);
    return { sp, halo, ph: Math.random() * 10, s };
  }
  flameTex() {   // a soft teardrop flame
    if (!this._ft) {
      const c = document.createElement('canvas'); c.width = 32; c.height = 64; const g = c.getContext('2d');
      const gr = g.createRadialGradient(16, 44, 1, 16, 40, 18); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.35, 'rgba(255,190,90,0.9)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(16, 2); g.quadraticCurveTo(30, 40, 16, 62); g.quadraticCurveTo(2, 40, 16, 2); g.fill();
      this._ft = new THREE.CanvasTexture(c); this._ft.colorSpace = THREE.SRGBColorSpace;
    }
    return this._ft;
  }

  buildDistant() {
    // other islands drifting in the haze
    const rnd = rand(5); this.isles = [];
    const spots = [[-0.6, 120, -6, 9], [0.45, 165, 8, 14], [1.3, 95, -14, 6], [2.0, 200, 14, 20], [2.7, 130, -9, 10], [3.5, 175, -2, 12], [4.3, 105, 3, 7], [5.2, 150, -4, 16], [5.85, 220, 22, 24]];
    for (const [a, r, y, R] of spots) {
      const g = buildIsland(R, R * 1.15, 10 + Math.round(a * 10));
      for (let k = 0; k < Math.round(R / 3); k++) { const t = lowTree(rnd, 2.5 + rnd() * 3); const aa = rnd() * 6.28, rr = rnd() * R * 0.75; t.position.set(Math.cos(aa) * rr, 0, Math.sin(aa) * rr); g.add(t); }
      g.position.set(Math.sin(a) * r, y, -Math.cos(a) * r); g.userData = { y, ph: rnd() * 6 }; g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.userData.noHF = true; } });
      this.scene.add(g); this.isles.push(g);
    }
  }

  buildMotes() {
    // each portal breathes its world out into the sanctum: bubbles, snow, fireflies, petals, embers, gold dust
    const N = 70, pos = [], seed = [], idx = [];
    this.portals.forEach((p, i) => { for (let k = 0; k < N; k++) { pos.push(0, 0, 0); seed.push(Math.random(), Math.random(), Math.random(), Math.random()); idx.push(i); } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); g.setAttribute('aI', new THREE.Float32BufferAttribute(idx, 1));
    const P = this.portals;
    this.moteU = {
      uT: { value: 0 }, uPx: { value: 1 },
      uO: { value: P.map(p => new THREE.Vector3(p.x, 0, p.z)) }, uN: { value: P.map(p => new THREE.Vector3(p.nx, 0, p.nz)) }, uS: { value: P.map(p => new THREE.Vector3(p.sx, 0, p.sz)) },
      uC: { value: P.map(p => new THREE.Color(...p.color)) }, uK: { value: P.map(p => p.kind) }, uOp: { value: P.map(p => p.open ? 1 : 0.25) },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.moteU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aSeed; attribute float aI; uniform float uT, uPx; uniform vec3 uO[6], uN[6], uS[6], uC[6]; uniform float uK[6], uOp[6];
        varying vec3 vC; varying float vA;
        void main(){ int i = int(aI + .5); float k = uK[i];
          float life = fract(uT * (.08 + aSeed.w * .07) + aSeed.x);
          vec3 p = uO[i] + uS[i] * (aSeed.y - .5) * 2.6 + vec3(0., .3 + aSeed.z * 3.6, 0.) + uN[i] * (life * 4.5 + .2);
          if (k < .5) p.y += life * 2.2;                      // bubbles rise
          else if (k < 1.5) p.y -= life * 1.6;                // snow falls
          else if (k < 2.5) p += vec3(sin(life * 9. + aSeed.x * 40.), cos(life * 7. + aSeed.y * 30.), sin(life * 5.)) * .35;   // fireflies wander
          else if (k < 3.5) p.y += sin(life * 6. + aSeed.y * 20.) * .3;   // gold motes bob
          else if (k < 4.5) p += vec3(sin(life * 5. + aSeed.y * 9.) * .5, -life * 1.2, 0.);   // petals flutter down
          else p.y += life * 1.6;                              // embers rise
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = (k < .5 ? 9. : k < 1.5 ? 7. : k < 2.5 ? 8. : 6.) * uPx * (8. / max(1., -mv.z));
          vA = sin(life * 3.14159) * uOp[i] * (k > 1.5 && k < 2.5 ? (.5 + .5 * sin(uT * 5. + aSeed.z * 50.)) : 1.);
          vC = (k < 1.5 && k > .5) ? vec3(1.) : (k > 3.5 && k < 4.5 ? vec3(1., .75, .85) : uC[i]);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float a = smoothstep(.5, .1, length(d)) * vA; gl_FragColor = vec4(vC * 1.6 * a, a); }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts);
  }

  titleCam(cam, t) {
    const a = 0.4 + t * 0.035;
    cam.position.set(Math.sin(a) * 30, 7.5 + Math.sin(t * 0.1) * 1.2, Math.cos(a) * 30);
    cam.lookAt(0, 1.8, 0);
  }

  update(dt, center) {
    this.time += dt; const t = this.time; this.windT.value += dt;
    for (const p of this.portals) p.mat.uniforms.uT.value += dt;
    this.cloudMat.uniforms.uT.value = t; this.moteU.uT.value = t;
    if (this.camera) this.moteU.uPx.value = (window.devicePixelRatio || 1) * innerHeight / 800 * 0.6;
    for (const s of this.puffs) { const u = s.userData; u.a += u.sp * dt; s.position.x = Math.cos(u.a) * u.r; s.position.z = Math.sin(u.a) * u.r; }
    for (const g of this.isles) g.position.y = g.userData.y + Math.sin(t * 0.25 + g.userData.ph) * 1.2;
    this.crown.rotation.y = t * 0.25; this.crown.position.y = 2.35 + Math.sin(t * 0.9) * 0.06;
    this.sealU.uPulse.value = 0.5 + 0.5 * Math.sin(t * 1.4);
    for (const m of this.roads) m.opacity = 0.6 + 0.3 * this.sealU.uPulse.value;
    for (const c of this.candles) { const f = 0.85 + Math.sin(t * 11 + c.ph) * 0.1 + Math.sin(t * 23 + c.ph * 2) * 0.06; c.sp.scale.y = c.s * 2.4 * f; c.halo.material.opacity = 0.3 * f; }
    for (const p of this.portals) p.light.intensity = (p.open ? 9 : 2.5) * (0.9 + Math.sin(t * 2 + p.th * 3) * 0.1);
  }

  clamp(p, r = 0.4) {
    const d = Math.hypot(p.x, p.z), max = this.walkR - r;
    if (d > max) { p.x *= max / d; p.z *= max / d; }
    // sealed portals are solid; open ones you walk into
    for (const q of this.portals) {
      if (q.open) continue;
      const dx = p.x - q.x, dz = p.z - q.z, lz = dx * q.nx + dz * q.nz, lx = dx * q.sx + dz * q.sz, m = 0.5 + r;
      if (Math.abs(lx) < q.W / 2 + 0.2 && Math.abs(lz) < m) { const nz = Math.sign(lz || 1) * m; p.x += q.nx * (nz - lz); p.z += q.nz * (nz - lz); }
    }
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 0.0001) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; }
    }
  }
  setFogGate() { } smash() { }
}
// borrow the shared fire helpers from the causeway world
for (const k of ['haloTex', 'setFlame', 'flipTex', 'setFrame']) Sanctum.prototype[k] = World.prototype[k];
