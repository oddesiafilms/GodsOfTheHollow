// The Elderwood's magic: pixies with sparkle trails, spirals of light round the trunks, will-o'-wisps that lead the way,
// drifting glowing seeds, little bark spirits that watch you pass, glowing bulb-lilies and flowers, ground mist,
// moss-hung branches with glowing pods, overgrown ruins with rune stones, a waterfall, and the Elder Tree's living veins.
// Everything that moves is animated on the GPU from a few shared uniforms, one draw call per kind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stoneMat } from './sanctum.js';

const LITE = matchMedia('(pointer: coarse)').matches;
const rand = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;
// point sprites: size in metres -> pixels (uPx carries the screen height), capped so close ones stay sane
const PSIZE = 'gl_PointSize = min(220., SIZE * 150. * uPx * (8. / max(.5, -mv.z)));';

function pts(geo, U, vs, fs, additive = true) {
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: vs, fragmentShader: fs });
  const p = new THREE.Points(geo, m); p.frustumCulled = false; p.userData.noHF = true; return p;
}
function attrGeo(n, attrs) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (const [k, size, fill] of attrs) { const a = new Float32Array(n * size); for (let i = 0; i < n; i++) fill(i, a, i * size); g.setAttribute(k, new THREE.BufferAttribute(a, size)); }
  return g;
}

export function buildMagic(W, { sdWalk, NODES, STREAM_Z }) {
  const U = W.fxU = { uT: { value: 0 }, uDusk: { value: 0 }, uP: { value: new THREE.Vector3() }, uPx: { value: 1 } };
  const scene = W.scene, rnd = rand(404);
  // a point somewhere along the path, a fraction u of the way from the glade to the Heartwood
  const seg = []; let tot = 0;
  for (let i = 0; i < NODES.length - 1; i++) { const l = Math.hypot(NODES[i + 1][0] - NODES[i][0], NODES[i + 1][1] - NODES[i][1]); seg.push(l); tot += l; }
  const onPath = (u, spread = 3) => {
    let d = u * tot, i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
    const t = d / seg[i], a = NODES[i], b = NODES[i + 1];
    let x = a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 2 * spread, z = a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 2 * spread;
    return [x, z];
  };

  // ---------- pixies: tiny bright bodies looping figure-eights, flickering wings, sparkle trails; they gather round you ----------
  {
    const P = 46, T = LITE ? 10 : 16, n = P * T;
    const homes = []; for (let i = 0; i < P; i++) { const [x, z] = onPath(rnd(), 5); homes.push([x, 1.2 + rnd() * 2.6, z, rnd(), rnd()]); }
    const g = attrGeo(n, [
      ['aHome', 4, (i, a, o) => { const h = homes[Math.floor(i / T)]; a[o] = h[0]; a[o + 1] = h[1]; a[o + 2] = h[2]; a[o + 3] = h[3]; }],
      ['aK', 2, (i, a, o) => { a[o] = i % T; a[o + 1] = homes[Math.floor(i / T)][4]; }],
    ]);
    scene.add(pts(g, U, `attribute vec4 aHome; attribute vec2 aK; uniform float uT, uPx, uDusk; uniform vec3 uP; varying vec3 vC; varying float vA, vHead;
      vec3 path(float t, float s){ float w = .8 + s * .9; return vec3(sin(t * w + s * 40.) * 1.6, sin(t * w * 2. + s * 9.) * .45 + sin(t * 3.1 + s) * .15, sin(t * w * .5 + s * 20.) * 2.2); }
      void main(){ float s = aHome.w, k = aK.x * (16. / float(${T})), t = uT - k * .035;
        vec3 h = aHome.xyz; float d = distance(h.xz, uP.xz), near = smoothstep(9., 3., d) * .75;
        vec3 ring = uP + vec3(cos(s * 6.28 + t * .9) * 1.7, 1.5 + sin(t * 1.3 + s * 7.) * .5, sin(s * 6.28 + t * .9) * 1.7);
        vec3 p = mix(h + path(t, s), ring + path(t, s) * .25, near);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float head = step(k, .5); vHead = head;
        float SIZE = head > .5 ? .32 : .13 * (1. - k / 16.);
        ${PSIZE}
        vC = aK.y < .3 ? vec3(1., .55, .85) : aK.y < .55 ? vec3(.55, 1., .95) : aK.y < .8 ? vec3(1., .85, .45) : vec3(.75, .6, 1.);
        vA = (1. - k / 16.) * (head > .5 ? 1. : .55 * (.5 + .5 * sin(uT * 30. + k * 2. + s * 50.))) * (.75 + uDusk * .5);
        gl_Position = projectionMatrix * mv; }`,
      `varying vec3 vC; varying float vA, vHead; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d);
        float core = exp(-r * r * (vHead > .5 ? 90. : 40.)), halo = exp(-r * r * 9.) * .35;
        float wings = vHead > .5 ? exp(-pow(abs(d.y) * 5., 2.)) * smoothstep(.45, .1, abs(d.x)) * .25 : 0.;
        float a = (core + halo + wings) * vA; gl_FragColor = vec4(mix(vC, vec3(1.), core * .6) * 2. * a, a); }`));
  }

  // ---------- spirals of light streaming up the trunks beside the path ----------
  {
    const trees = W.trees.filter(t => sdWalk(t.x, t.z) < t.R + 5).sort(() => rnd() - 0.5).slice(0, 16), PER = 70, n = trees.length * PER;
    const g = attrGeo(n, [
      ['aTree', 4, (i, a, o) => { const t = trees[Math.floor(i / PER)]; a[o] = t.x; a[o + 1] = t.z; a[o + 2] = t.R; a[o + 3] = Math.floor(i / PER) * 1.37; }],
      ['aS', 1, (i, a, o) => { a[o] = (i % PER) / PER; }],
    ]);
    scene.add(pts(g, U, `attribute vec4 aTree; attribute float aS; uniform float uT, uPx, uDusk; varying float vA; varying vec3 vC;
      void main(){ float life = fract(aS + uT * .035 + aTree.w), y = life * 24., a = y * .55 + aTree.w * 3. + uT * .4;
        float r = aTree.z * (1. - .35 * y / 60.) + .7;
        vec3 p = vec3(aTree.x + cos(a) * r, .3 + y, aTree.y + sin(a) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .14; ${PSIZE}
        vA = sin(life * 3.14159) * (.55 + .45 * sin(aS * 300. + uT * 4.)) * (.6 + uDusk * .7);
        vC = mix(vec3(1., .85, .5), vec3(.5, .95, 1.), fract(aTree.w * .37));
        gl_Position = projectionMatrix * mv; }`,
      `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); float a = (exp(-r * r * 50.) + exp(-r * r * 8.) * .3) * vA; gl_FragColor = vec4(vC * 1.8 * a, a); }`));
  }

  // ---------- will-o'-wisps: blue flames ahead on the path that go out as you come near ----------
  {
    const n = 22, g = attrGeo(n, [['aW', 4, (i, a, o) => { const [x, z] = onPath((i + 0.5) / n, 1.5); a[o] = x; a[o + 1] = z; a[o + 2] = 0.9 + rnd() * 0.6; a[o + 3] = rnd(); }]]);
    scene.add(pts(g, U, `attribute vec4 aW; uniform float uT, uPx, uDusk; uniform vec3 uP; varying float vA, vF;
      void main(){ vec3 p = vec3(aW.x + sin(uT * .5 + aW.w * 9.) * .4, aW.z + sin(uT * 1.7 + aW.w * 20.) * .12, aW.y + cos(uT * .4 + aW.w * 7.) * .4);
        float d = distance(p.xz, uP.xz);
        vA = smoothstep(5., 9., d) * (1. - smoothstep(30., 45., d)) * (.5 + uDusk * .8); vF = aW.w;
        vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .55; ${PSIZE} gl_Position = projectionMatrix * mv; }`,
      `uniform float uT; varying float vA, vF; ${NOISE}
       void main(){ vec2 q = gl_PointCoord - .5; q.y = -q.y;
         float w = .16 * (1. - smoothstep(-.3, .42, q.y)) + .02, fl = vn(vec2(q.x * 8., q.y * 6. - uT * 5. + vF * 30.));
         float flame = smoothstep(w, 0., abs(q.x + sin(q.y * 9. + uT * 6. + vF * 20.) * .03 * (q.y + .3))) * smoothstep(-.42, -.2, q.y) * smoothstep(.45, .1, q.y) * (.6 + fl * .7);
         float glow = exp(-dot(q, q) * 14.) * .35, a = (flame + glow) * vA;
         gl_FragColor = vec4(mix(vec3(.25, .55, 1.), vec3(.85, .97, 1.), flame * flame) * 2.2 * a, a); }`));
  }

  // ---------- drifting seed spirits: soft glowing puffs with fine rays, pulsing as they float ----------
  {
    const n = 90, g = attrGeo(n, [['aH', 4, (i, a, o) => { const [x, z] = onPath(rnd(), 8); a[o] = x; a[o + 1] = 1 + rnd() * 6; a[o + 2] = z; a[o + 3] = rnd(); }]]);
    scene.add(pts(g, U, `attribute vec4 aH; uniform float uT, uPx, uDusk; varying float vA, vS;
      void main(){ float s = aH.w; vec3 p = aH.xyz + vec3(sin(uT * .13 + s * 30.) * 2.5, sin(uT * .3 + s * 11.) * .8, cos(uT * .11 + s * 20.) * 2.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .6 + s * .4; ${PSIZE}
        vA = (.45 + .25 * sin(uT * 1.4 + s * 40.)) * (.55 + uDusk * .8); vS = s; gl_Position = projectionMatrix * mv; }`,
      `uniform float uT; varying float vA, vS; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2., an = atan(q.y, q.x);
        float rays = pow(abs(cos(an * 7. + vS * 20. + uT * .3)), 40.) * smoothstep(1., .2, r) * smoothstep(0., .25, r);
        float tips = smoothstep(.12, 0., abs(r - .8)) * pow(abs(cos(an * 7. + vS * 20. + uT * .3)), 60.);
        float core = exp(-r * r * 40.);
        float a = (rays * .55 + tips + core * 1.2 + exp(-r * r * 4.) * .12) * vA;
        gl_FragColor = vec4(mix(vec3(.6, .95, 1.), vec3(1.), core) * 1.7 * a, a); }`));
  }

  // ---------- glowing bulb-lilies: thin stems that bow under a lit seed-bulb ----------
  {
    const items = []; for (let i = 0; i < 8000 && items.length < 420; i++) { const x = -70 + rnd() * 140, z = 30 - rnd() * 260, d = sdWalk(x, z); if (d < -0.3 || d > 6) continue; items.push([x, z]); }
    const stem = new THREE.CylinderGeometry(0.012, 0.022, 1, 4, 4); stem.translate(0, 0.5, 0);
    { const p = stem.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * 0.35); } }
    const bulb = new THREE.SphereGeometry(0.075, 8, 6); bulb.scale(1, 1.35, 1); bulb.translate(0.33, 0.97, 0);
    const sm = new THREE.MeshStandardMaterial({ color: 0x3c6a3a, roughness: 0.8 }), bm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sway = (s) => { s.uniforms.uT = U.uT; s.uniforms.uDusk = U.uDusk; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 wp = instanceMatrix * vec4(0., 0., 0., 1.); float sw = sin(uT * 1.2 + wp.x * .7 + wp.z * .5) * .08 * position.y; transformed.x += sw; transformed.z += sw * .7; }`); };
    sm.onBeforeCompile = sway;
    bm.onBeforeCompile = (s) => { sway(s); s.fragmentShader = 'uniform float uDusk, uT;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= 1.3 + uDusk * 1.4;\n#include <opaque_fragment>'); };
    const si = new THREE.InstancedMesh(stem, sm, items.length), bi = new THREE.InstancedMesh(bulb, bm, items.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    items.forEach(([x, z], i) => { const s = 0.5 + rnd() * 0.9; M.compose(new THREE.Vector3(x, W.groundY(x, z), z), q.setFromEuler(e.set(0, rnd() * 6.28, 0)), new THREE.Vector3(s, s * (0.8 + rnd() * 0.6), s));
      si.setMatrixAt(i, M); bi.setMatrixAt(i, M); const k = rnd(); bi.setColorAt(i, c.setHSL(k < 0.5 ? 0.5 + rnd() * 0.05 : k < 0.8 ? 0.76 + rnd() * 0.06 : 0.12, 0.9, 0.62)); });
    si.userData.noHF = bi.userData.noHF = true; scene.add(si); scene.add(bi);
  }

  // ---------- luminous flowers and moss-glow scattered along the edges ----------
  {
    const n = 1500, g = attrGeo(n, [['aF', 4, (i, a, o) => { let x, z; for (let k = 0; k < 30; k++) { x = -70 + rnd() * 140; z = 30 - rnd() * 260; const d = sdWalk(x, z); if (d > -0.5 && d < 7) break; } a[o] = x; a[o + 1] = W.groundY(x, z) + 0.08 + rnd() * 0.25; a[o + 2] = z; a[o + 3] = rnd(); }]]);
    scene.add(pts(g, U, `attribute vec4 aF; uniform float uT, uPx, uDusk; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(aF.xyz, 1.); float SIZE = .07 + aF.w * .05; ${PSIZE}
        vA = (.4 + .3 * sin(uT * (1. + aF.w) + aF.w * 60.)) * (.5 + uDusk * 1.2);
        vC = aF.w < .4 ? vec3(.55, .85, 1.) : aF.w < .7 ? vec3(1., .7, .9) : aF.w < .9 ? vec3(.8, .7, 1.) : vec3(1., .95, .6);
        gl_Position = projectionMatrix * mv; }`,
      `varying float vA; varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q), an = atan(q.y, q.x);
        float petal = smoothstep(.5, .2, r / (.65 + .35 * abs(cos(an * 2.5)))), a = (petal * .7 + exp(-r * r * 60.)) * vA;
        gl_FragColor = vec4(vC * 1.6 * a, a); }`));
  }

  // ---------- ground mist: soft upright veils drifting low over the moss and the stream ----------
  {
    const N = LITE ? 180 : 300, base = new THREE.PlaneGeometry(1, 1); base.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    const pos = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      let x, z;
      if (i < 50) { x = -60 + rnd() * 120; z = STREAM_Z + (rnd() - 0.5) * 6; }
      else for (let k = 0; k < 30; k++) { x = -60 + rnd() * 120; z = 30 - rnd() * 260; if (sdWalk(x, z) < 10) break; }
      pos.set([x, z, 4 + rnd() * 6, rnd()], i * 4);
    }
    g.setAttribute('aM', new THREE.InstancedBufferAttribute(pos, 4)); g.instanceCount = N;
    const m = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aM; uniform float uT; varying vec2 vUv; varying float vD, vS;
        void main(){ vec3 c = vec3(aM.x + sin(uT * .05 + aM.w * 6.) * 2., -.2, aM.y + cos(uT * .04 + aM.w * 5.) * 2.);
          vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
          vec3 wp = c + right * (position.x * aM.z * 1.5) + vec3(0., position.y * aM.z * .75, 0.);
          vUv = uv; vS = aM.w; vD = distance(cameraPosition, c); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`,
      fragmentShader: `uniform float uT, uDusk; varying vec2 vUv; varying float vD, vS; ${NOISE}
        void main(){ vec2 q = vUv - vec2(.5, .4);
          float blob = pow(smoothstep(.5, .0, length(q * vec2(1., 1.25))), 1.6) * smoothstep(0., .4, vUv.y);
          float n = vn(vUv * vec2(3., 2.) + vec2(uT * .04 + vS * 10., 0.)) * .6 + vn(vUv * 7. - vec2(uT * .07, 0.)) * .4;
          float a = blob * (.35 + n * .75) * smoothstep(3., 12., vD) * (1. - smoothstep(70., 120., vD)) * .1;
          vec3 c = mix(vec3(.75, .98, .92), vec3(.5, .62, 1.), uDusk);
          gl_FragColor = vec4(c, a); }`,
    });
    const mist = new THREE.Mesh(g, m); mist.frustumCulled = false; mist.userData.noHF = true; mist.renderOrder = 2; scene.add(mist);
  }

  // ---------- dust in the sunbeams ----------
  {
    const n = 700, g = attrGeo(n, [['aD', 4, (i, a, o) => { const [x, z] = onPath(rnd(), 7); a[o] = x; a[o + 1] = 0.5 + rnd() * 9; a[o + 2] = z; a[o + 3] = rnd(); }]]);
    scene.add(pts(g, U, `attribute vec4 aD; uniform float uT, uPx, uDusk; varying float vA;
      void main(){ vec3 p = aD.xyz + vec3(sin(uT * .2 + aD.w * 40.) * .6, sin(uT * .15 + aD.w * 30.) * .4, cos(uT * .17 + aD.w * 20.) * .6);
        vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .035; ${PSIZE}
        vA = (.5 + .5 * sin(uT * 2. + aD.w * 90.)) * (1. - uDusk * .7) * smoothstep(1., 5., -mv.z) * (1. - smoothstep(25., 40., -mv.z)); gl_Position = projectionMatrix * mv; }`,
      `varying float vA; void main(){ float r = length(gl_PointCoord - .5); float a = exp(-r * r * 30.) * vA; gl_FragColor = vec4(vec3(1., .92, .7) * 1.4 * a, a); }`));
  }

  // ---------- glowing moths that flutter round the lights ----------
  {
    const spots = [[5.5, -1.5, 1.4], [3.5, -116, 1.4], [0, -213, 6], [12, -124, 2], [-10, -46, 2]];
    const n = 60, g = attrGeo(n, [['aM', 4, (i, a, o) => { const s = spots[i % spots.length]; a[o] = s[0]; a[o + 1] = s[2]; a[o + 2] = s[1]; a[o + 3] = rnd(); }]]);
    scene.add(pts(g, U, `attribute vec4 aM; uniform float uT, uPx; varying float vA, vW;
      void main(){ float s = aM.w, t = uT * (1.2 + s);
        vec3 p = aM.xyz + vec3(cos(t + s * 30.) * (1.2 + s * 2.), sin(t * 2.3 + s * 7.) * .7 + .4, sin(t * .9 + s * 30.) * (1.2 + s * 2.));
        vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .13; ${PSIZE}
        vW = abs(sin(uT * 22. + s * 40.)); vA = 1.; gl_Position = projectionMatrix * mv; }`,
      `varying float vA, vW; void main(){ vec2 q = gl_PointCoord - .5; q.x /= max(.15, vW);
        float wing = smoothstep(.5, .2, length(q * vec2(1., 1.8))), body = exp(-dot(gl_PointCoord - .5, gl_PointCoord - .5) * 120.);
        float a = (wing * .6 + body) * vA; gl_FragColor = vec4(mix(vec3(.45, .85, 1.), vec3(1.), body) * 1.6 * a, a); }`));
  }

  buildSpirits(W, sdWalk, rnd);
  buildFlowers(W, sdWalk, rnd);
  buildTrunkVines(W, sdWalk, rnd);
  buildGiantShrooms(W, sdWalk, rnd);
  buildRuneTrunks(W, sdWalk, rnd);
  buildOrbs(W, rnd);
  buildBranches(W, sdWalk, rnd, onPath);
  buildRuins(W, sdWalk, rnd);
  buildWaterfall(W, STREAM_Z, rnd);
  buildElderVeins(W, rnd);
}

// ---------- sprigs: little bark spirits with a leaf sprout and glowing eyes; they turn to watch you, and sink away if you come close ----------
function buildSpirits(W, sdWalk, rnd) {
  const body = new THREE.LatheGeometry([[0, 0], [0.11, 0.0], [0.13, 0.08], [0.12, 0.18], [0.09, 0.26], [0, 0.29]].map(([a, b]) => new THREE.Vector2(a, b)), 9);
  const head = new THREE.SphereGeometry(0.13, 10, 8); head.scale(1, 0.9, 0.95);
  const bark = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9, emissive: 0x14200c });
  const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.2, 0.9) }), leafM = new THREE.MeshStandardMaterial({ color: 0x7fd060, side: THREE.DoubleSide, emissive: 0x1c3a10 });
  const leaf = new THREE.CircleGeometry(0.07, 8); leaf.scale(0.6, 1.4, 1); leaf.translate(0, 0.1, 0);
  W.sprigs = [];
  const groups = [[-6, -12], [7, -30], [-17, -40], [-1, -58], [10, -77], [-2, -104], [22, -122], [4, -134], [14, -142], [-8, -180], [10, -188], [-14, -200]];
  for (const [gx, gz] of groups) {
    const n = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      let x = gx, z = gz; for (let k = 0; k < 20; k++) { x = gx + (rnd() - 0.5) * 6; z = gz + (rnd() - 0.5) * 6; const d = sdWalk(x, z); if (d > 0.6 && d < 4) break; }
      const s = 1.5 + rnd() * 1.0, g = new THREE.Group(); g.position.set(x, W.groundY(x, z), z); g.scale.setScalar(s);
      g.add(new THREE.Mesh(body, bark));
      const h = new THREE.Group(); h.position.y = 0.36; g.add(h);
      const hm = new THREE.Mesh(head, bark); h.add(hm);
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), eyeM); e.position.set(sx * 0.05, 0.02, 0.115); e.scale.z = 0.5; h.add(e); }
      const sp = new THREE.Mesh(leaf, leafM); sp.position.set(0, 0.11, 0); sp.rotation.set(-0.3, rnd() * 3, 0.2); h.add(sp);
      const sp2 = sp.clone(); sp2.rotation.set(-0.3, sp.rotation.y + 1.8, -0.4); h.add(sp2);
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.noHF = true; } });
      W.scene.add(g); W.sprigs.push({ g, h, x, z, base: g.position.y, s, ph: rnd() * 10, sink: 0, rattle: 0 });
    }
  }
}
export function updateSpirits(W, dt, p) {
  const t = W.time;
  for (const k of W.sprigs) {
    const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz);
    // watch the traveller from a distance; duck into the moss when they come too close, pop back up later
    const want = d < 2.6 ? 1 : 0; k.sink += (want - k.sink) * Math.min(1, dt * (want ? 6 : 0.8));
    k.g.position.y = k.base - k.sink * 0.5 * k.s;
    const yaw = Math.atan2(dx, dz); let a = yaw - k.h.rotation.y - k.g.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (d < 14) k.h.rotation.y += a * Math.min(1, dt * 3);
    // now and then the head clicks side to side
    k.rattle -= dt; if (k.rattle < -3 - (k.ph % 3)) k.rattle = 0.5;
    k.h.rotation.z = k.rattle > 0 ? Math.sin(t * 40 + k.ph) * 0.25 : Math.sin(t * 0.8 + k.ph) * 0.05;
  }
}

// ---------- limbs reaching out over the path, hung with green vines and strands of blossom, with glowing pods ----------
function strandTex(kind) {   // 0: leafy green vine, 1: a hanging chain of blossoms (white, tinted per strand)
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  if (kind === 0) {
    for (let i = 0; i < 5; i++) { const x0 = 10 + i * 11 + Math.random() * 4; g.strokeStyle = 'rgba(70,120,50,1)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, 0);
      for (let y = 0; y < 256; y += 6) { const x = x0 + Math.sin(y * 0.06 + i) * 4; g.lineTo(x, y); if (y % 14 === 0) { g.save(); g.fillStyle = `rgb(${80 + Math.random() * 50},${150 + Math.random() * 60},${60 + Math.random() * 30})`; g.translate(x, y); g.rotate((Math.random() - 0.5) * 2); g.beginPath(); g.ellipse(4, 0, 6, 3, 0, 0, 6.3); g.fill(); g.restore(); } } g.stroke(); }
  } else {
    for (let i = 0; i < 3; i++) { const x0 = 14 + i * 18; for (let y = 4; y < 250; y += 5) { const w = 9 * (1 - y / 300); const x = x0 + Math.sin(y * 0.05 + i) * 3;
      for (let k = 0; k < 3; k++) { const v = 200 + Math.random() * 55; g.fillStyle = `rgba(${v},${v},${v},1)`; g.beginPath(); g.arc(x + (Math.random() - 0.5) * w * 2, y + Math.random() * 4, 1.6 + Math.random() * 2.2, 0, 6.3); g.fill(); } } }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function taperTube(curve, r0, r1, seg = 24, rad = 7) {
  const tg = new THREE.TubeGeometry(curve, seg, 1, rad, false), p = tg.attributes.position, uv = tg.attributes.uv, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const u = uv.getX(i); curve.getPointAt(Math.min(1, u), c); v.fromBufferAttribute(p, i).sub(c).multiplyScalar(r0 + (r1 - r0) * u); p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z); }
  tg.computeVertexNormals(); return tg;
}
function buildBranches(W, sdWalk, rnd, onPath) {
  const parts = [], green = [], bloom = [], pods = [], trees = W.trees;
  const hues = [0.92, 0.8, 0.62, 0.07, 0.86, 0.55];
  for (let k = 0; k < 26; k++) {
    const [px, pz] = onPath((k + 0.3 + rnd() * 0.4) / 26, 0.5);
    const near = trees.map(t => ({ t, d: Math.hypot(t.x - px, t.z - pz) })).filter(o => o.d < 16).sort((a, b) => a.d - b.d);
    if (!near.length) continue;
    const A = near[0].t, h = 6 + rnd() * 6, dir = new THREE.Vector3(px - A.x, 0, pz - A.z).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
    const L = near[0].d - A.R + 2 + rnd() * 4, p0 = new THREE.Vector3(A.x, h, A.z).addScaledVector(dir, A.R * 0.75);
    const curve = new THREE.CatmullRomCurve3([p0,
      p0.clone().addScaledVector(dir, L * 0.3).add(new THREE.Vector3(0, 1.8 + rnd() * 1.5, 0)).addScaledVector(side, (rnd() - 0.5) * 2),
      p0.clone().addScaledVector(dir, L * 0.65).add(new THREE.Vector3(0, 1.2 + rnd(), 0)).addScaledVector(side, (rnd() - 0.5) * 3),
      p0.clone().addScaledVector(dir, L).add(new THREE.Vector3(0, -0.6 - rnd() * 1.5, 0)).addScaledVector(side, (rnd() - 0.5) * 3)]);
    const r0 = Math.min(A.R * 0.3, 0.9), tg = taperTube(curve, r0, 0.08, 28, 8);
    { const uv = tg.attributes.uv, len = curve.getLength(); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 6, uv.getY(i) * 2); }
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tg.attributes.position.count * 3).fill(0.9), 3));
    parts.push(tg.index ? tg.toNonIndexed() : tg);
    // a side twig or two
    for (let j = 0; j < 1; j++) { const u = 0.35 + rnd() * 0.4, b = curve.getPointAt(u), tw = new THREE.CatmullRomCurve3([b, b.clone().addScaledVector(side, (rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * 2)).add(new THREE.Vector3(0, 1 + rnd(), 0)), b.clone().addScaledVector(side, (rnd() < 0.5 ? -1 : 1) * 3).addScaledVector(dir, 1.5).add(new THREE.Vector3(0, 0.5, 0))]);
      const t2 = taperTube(tw, r0 * (1 - u) * 0.6 + 0.05, 0.03, 10, 5); t2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(t2.attributes.position.count * 3).fill(0.85), 3)); parts.push(t2.index ? t2.toNonIndexed() : t2); }
    const len = curve.getLength(), hue = hues[Math.floor(rnd() * hues.length)];
    for (let u = 0.25; u < 0.98; u += 0.8 / len) {
      const p = curve.getPointAt(u), r = r0 + (0.08 - r0) * u;
      const isBloom = rnd() < 0.45, w = 0.35 + rnd() * 0.45, hl = (isBloom ? 1.2 : 1.6) + rnd() * (isBloom ? 2.6 : 4), g = new THREE.PlaneGeometry(w, hl, 1, 4);
      g.translate(0, -hl / 2, 0); g.rotateY(rnd() * 3.14); g.translate(p.x + (rnd() - 0.5) * 0.4, p.y - r * 0.6, p.z + (rnd() - 0.5) * 0.4);
      if (isBloom) { const c = new THREE.Color().setHSL(hue + (rnd() - 0.5) * 0.04, 0.75, 0.68), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); bloom.push(g); }
      else green.push(g);
      if (rnd() < 0.15) { const pl = 0.8 + rnd() * 2.2; pods.push([p.x, p.y - pl, p.z, rnd()]); }
    }
  }
  if (parts.length) {
    for (const p of parts) for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) p.deleteAttribute(k);
    const m = new THREE.Mesh(mergeGeometries(parts), W.barkMat()); m.castShadow = m.receiveShadow = true; W.scene.add(m);
  }
  const sway = (s) => { s.uniforms.uT = W.fxU.uT; s.uniforms.uDusk = W.fxU.uDusk; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    { float hang = clamp(1. - uv.y, 0., 1.); vec4 wp = modelMatrix * vec4(position, 1.); transformed.x += sin(uT * .9 + wp.x * .4 + wp.z * .3) * .22 * hang * hang; transformed.z += cos(uT * .7 + wp.x * .3) * .16 * hang * hang; }`); };
  if (green.length) { const m = new THREE.MeshStandardMaterial({ map: strandTex(0), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, emissive: 0x0c1a08 }); m.onBeforeCompile = sway;
    const ms = new THREE.Mesh(mergeGeometries(green), m); ms.userData.noHF = true; ms.castShadow = false; W.scene.add(ms); }
  if (bloom.length) { const m = new THREE.MeshStandardMaterial({ map: strandTex(1), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true });
    m.onBeforeCompile = (s) => { sway(s); s.fragmentShader = 'uniform float uDusk;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor * (.18 + uDusk * .5);'); };
    const ms = new THREE.Mesh(mergeGeometries(bloom), m); ms.userData.noHF = true; ms.castShadow = false; W.scene.add(ms); }
  if (pods.length) {
    const U = W.fxU, g = attrGeo(pods.length * 2, [['aP', 4, (i, a, o) => { const p = pods[i >> 1]; a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = p[3] + (i & 1) * 10; }]]);
    W.scene.add(pts(g, U, `attribute vec4 aP; uniform float uT, uPx, uDusk; varying float vA, vGlow;
      void main(){ vec3 p = aP.xyz + vec3(sin(uT * .8 + aP.w * 20.) * .12, 0., cos(uT * .7 + aP.w * 13.) * .12);
        vGlow = step(9., aP.w); vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = vGlow > .5 ? .9 : .2; ${PSIZE}
        vA = (.7 + .3 * sin(uT * 1.5 + aP.w * 30.)) * (.6 + uDusk * .9); gl_Position = projectionMatrix * mv; }`,
      `varying float vA, vGlow; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q);
        float a = vGlow > .5 ? exp(-r * r * 14.) * .25 * vA : smoothstep(.5, .3, length(q * vec2(1.3, 1.))) * vA;
        gl_FragColor = vec4(mix(vec3(1., .7, .3), vec3(1., .95, .7), smoothstep(.3, 0., r)) * 1.8 * a, a); }`));
  }
}

// ---------- big bright flowers in beds along the path: blue, orange, pink, gold, violet ----------
function petalTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.translate(64, 64);
  for (let layer = 0; layer < 2; layer++) { const n = layer ? 12 : 14, L = layer ? 40 : 58;
    for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * Math.PI * 2 + layer * 0.2); const gr = g.createLinearGradient(0, 0, 0, -L); gr.addColorStop(0, `rgba(${layer ? 235 : 210},${layer ? 235 : 210},${layer ? 235 : 210},1)`); gr.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, -L / 2, L * 0.16, L / 2, 0, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(150,150,150,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -L + 6); g.stroke(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function buildFlowers(W, sdWalk, rnd) {
  const items = [];
  // beds: clusters hugging the path's edge
  for (let i = 0; i < 620; i++) {
    let x, z, d; for (let k = 0; k < 30; k++) { x = -60 + rnd() * 120; z = 30 - rnd() * 260; d = sdWalk(x, z); if (d > -0.8 && d < 3.5) break; }
    const n = 3 + Math.floor(rnd() * 6), hue = [0.6, 0.07, 0.93, 0.13, 0.78, 0.0, 0.55][Math.floor(rnd() * 7)];
    for (let j = 0; j < n; j++) items.push({ x: x + (rnd() - 0.5) * 1.8, z: z + (rnd() - 0.5) * 1.8, s: 0.22 + Math.pow(rnd(), 1.6) * 0.55, hue: hue + (rnd() - 0.5) * 0.04 });
  }
  const disc = new THREE.CircleGeometry(0.5, 16), mid = new THREE.CircleGeometry(0.12, 10);
  const pm = new THREE.MeshStandardMaterial({ map: petalTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
  pm.onBeforeCompile = (s) => { s.uniforms.uDusk = W.fxU.uDusk; s.fragmentShader = 'uniform float uDusk;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor * (.22 + uDusk * .55);'); };
  const cm = new THREE.MeshStandardMaterial({ color: 0xffc23a, emissive: 0x6a3a00, roughness: 0.6 });
  const pi = new THREE.InstancedMesh(disc, pm, items.length), ci = new THREE.InstancedMesh(mid, cm, items.length);
  const stem = new THREE.CylinderGeometry(0.012, 0.018, 1, 4); stem.translate(0, 0.5, 0);
  const si = new THREE.InstancedMesh(stem, new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9 }), items.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), off = new THREE.Matrix4().makeTranslation(0, 0, 0.012);
  items.forEach((it, i) => {
    const gy = W.groundY(it.x, it.z), y = gy + 0.08 + it.s * 0.75;
    M.compose(new THREE.Vector3(it.x, gy, it.z), q.identity(), new THREE.Vector3(1, y - gy, 1)); si.setMatrixAt(i, M);
    M.compose(new THREE.Vector3(it.x, y, it.z), q.setFromEuler(e.set(-Math.PI / 2 + (rnd() - 0.5) * 1.1, rnd() * 6.28, (rnd() - 0.5) * 0.6, 'YXZ')), new THREE.Vector3(it.s, it.s, it.s));
    pi.setMatrixAt(i, M); ci.setMatrixAt(i, M.clone().multiply(off));
    pi.setColorAt(i, c.setHSL(((it.hue % 1) + 1) % 1, 0.88, 0.58));
  });
  pi.castShadow = false; pi.userData.noHF = ci.userData.noHF = si.userData.noHF = true; W.scene.add(pi); W.scene.add(ci); W.scene.add(si);
}

// ---------- vines spiralling up the trunks beside the path ----------
function buildTrunkVines(W, sdWalk, rnd) {
  const parts = [];
  for (const t of W.trees) {
    if (sdWalk(t.x, t.z) > t.R + 7 || rnd() < 0.35) continue;
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const a0 = rnd() * 6.28, turns = 1.5 + rnd() * 2, Hh = 10 + rnd() * 16, pts3 = [];
      for (let j = 0; j <= 30; j++) { const u = j / 30, y = u * Hh, tt = y / 60, r = t.R * (1 - 0.5 * tt) * (1 + Math.max(0, (0.12 - tt) * 3.5)) * 1.1 + 0.12, a = a0 + u * turns * 6.28 * (k % 2 ? 1 : -1);
        pts3.push(new THREE.Vector3(t.x + Math.cos(a) * r, y + 0.1, t.z + Math.sin(a) * r)); }
      const g = taperTube(new THREE.CatmullRomCurve3(pts3), 0.3 + rnd() * 0.15, 0.07, 90, 6);
      const n2 = g.attributes.position.count, col = new Float32Array(n2 * 3), cc = new THREE.Color().setHSL(0.22 + rnd() * 0.06, 0.42, 0.2);
      for (let i = 0; i < n2; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n2 * 2), 2)); parts.push(g.index ? g.toNonIndexed() : g);
    }
  }
  if (!parts.length) return;
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); m.castShadow = false; m.userData.noHF = true; W.scene.add(m);
}

// ---------- giant glowing mushrooms: tall curving stems, broad caps, gills that shine underneath ----------
function gillTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.translate(128, 128);
  for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2; g.strokeStyle = `rgba(255,255,255,${0.5 + Math.random() * 0.5})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); g.lineTo(Math.cos(a) * 126, Math.sin(a) * 126); g.stroke(); }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.3, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,.35)'); g.fillStyle = gr; g.globalCompositeOperation = 'lighter'; g.beginPath(); g.arc(0, 0, 128, 0, 6.3); g.fill();
  return new THREE.CanvasTexture(c);
}
function buildGiantShrooms(W, sdWalk, rnd) {
  const spots = [];
  const ring = (cx, cz, n, r0, r1, h0, h1) => { for (let i = 0, k = 0; i < n * 30 && k < n; i++) { const a = rnd() * 6.28, r = r0 + rnd() * (r1 - r0), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, d = sdWalk(x, z);
    if (d < 1.2 || d > 10) continue; if (spots.some(s => Math.hypot(s.x - x, s.z - z) < 5)) continue; if (W.trees.some(t => Math.hypot(t.x - x, t.z - z) < t.R + 2)) continue;
    spots.push({ x, z, h: h0 + rnd() * (h1 - h0) }); k++; } };
  ring(12, -124, 14, 12, 26, 5, 13); ring(-10, -46, 5, 12, 22, 3, 6); ring(4, -92, 4, 6, 18, 3, 5); ring(0, -194, 7, 20, 30, 4, 9); ring(8, -150, 4, 4, 12, 2.5, 5);
  const stems = [], caps = [], gills = [];
  for (const s of spots) {
    const lean = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(s.h * 0.35), top = new THREE.Vector3(s.x, s.h, s.z).add(lean);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(s.x, -0.2, s.z), new THREE.Vector3(s.x, s.h * 0.4, s.z).addScaledVector(lean, 0.15), new THREE.Vector3(s.x, s.h * 0.75, s.z).addScaledVector(lean, 0.6), top]);
    const sr = 0.12 + s.h * 0.035, st = taperTube(curve, sr * 1.7, sr * 0.8, 20, 10);
    st.setAttribute('color', new THREE.BufferAttribute(new Float32Array(st.attributes.position.count * 3).fill(1), 3)); stems.push(st.index ? st.toNonIndexed() : st);
    const R = s.h * (0.32 + rnd() * 0.16), purple = s.z < -168, hue = purple ? 0.78 + rnd() * 0.05 : (rnd() < 0.7 ? 0.48 + rnd() * 0.04 : 0.05);
    const cap = new THREE.SphereGeometry(R, 28, 8, 0, 6.2832, 0, Math.PI * 0.44); cap.scale(1, 0.42, 1);
    { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x); p.setY(i, y + Math.sin(a * 5 + s.x) * R * 0.04 * (Math.hypot(x, z) / R)); } }
    cap.computeVertexNormals(); cap.translate(top.x, top.y - R * 0.12, top.z);
    const cc = new THREE.Color().setHSL(hue, 0.75, purple ? 0.34 : 0.27), n = cap.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const y = (cap.attributes.position.getY(i) - top.y) / R; const k = 0.75 + y * 0.8; col[i * 3] = cc.r * k; col[i * 3 + 1] = cc.g * k; col[i * 3 + 2] = cc.b * k; }
    cap.setAttribute('color', new THREE.BufferAttribute(col, 3)); caps.push(cap.index ? cap.toNonIndexed() : cap);
    const gl = new THREE.CircleGeometry(R * 0.96, 40); gl.rotateX(Math.PI / 2); gl.translate(top.x, top.y - R * 0.13, top.z);
    const gc = purple ? new THREE.Color(0.5, 0.22, 0.85) : new THREE.Color(0.12, 0.8, 0.5), gn = gl.attributes.position.count, ga = new Float32Array(gn * 3); for (let i = 0; i < gn; i++) { ga[i * 3] = gc.r; ga[i * 3 + 1] = gc.g; ga[i * 3 + 2] = gc.b; }
    gl.setAttribute('color', new THREE.BufferAttribute(ga, 3)); gills.push(gl.index ? gl.toNonIndexed() : gl);
    W.obstacles.push({ x: s.x, z: s.z, r: sr * 1.7 + 0.3 });
  }
  if (!spots.length) return;
  const stemM = new THREE.MeshStandardMaterial({ color: 0xa8c4b8, roughness: 0.7, emissive: 0x0a1a18, vertexColors: true });
  const capM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: 0x061412 });
  capM.onBeforeCompile = (s) => { s.uniforms.uDusk = W.fxU.uDusk; s.fragmentShader = 'uniform float uDusk;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * (.08 + uDusk * .3);'); };
  const gillM = new THREE.MeshBasicMaterial({ map: gillTex(), vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const a = new THREE.Mesh(mergeGeometries(stems), stemM), b = new THREE.Mesh(mergeGeometries(caps), capM), c = new THREE.Mesh(mergeGeometries(gills), gillM);
  a.castShadow = b.castShadow = true; a.receiveShadow = b.receiveShadow = true; for (const m of [a, b, c]) { m.userData.noHF = true; W.scene.add(m); }
  // the tallest light the ground beneath them
  spots.sort((p, q) => q.h - p.h).slice(0, 4).forEach(s => { const l = new THREE.PointLight(s.z < -168 ? 0xb060ff : 0x40f0c8, 10, 16, 1.5); l.position.set(s.x, s.h * 0.8, s.z); W.scene.add(l); });
}

// ---------- golden runes carved into the trunks around the Heartwood and the Hollow ----------
function runeBandTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round';
  g.lineWidth = 4; for (const x of [40, 216]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 492); g.stroke(); }
  // rune-like marks drawn stroke by stroke (no font needed): a stave with branches
  const glyph = (x, y) => { g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x, y + 14);
    for (let k = 0; k < 2; k++) { const yy = y - 12 + Math.random() * 20, d = Math.random() < 0.5 ? -1 : 1; g.moveTo(x, yy); g.lineTo(x + d * (7 + Math.random() * 6), yy + (Math.random() < 0.5 ? -8 : 8)); }
    if (Math.random() < 0.4) { g.moveTo(x - 7, y); g.lineTo(x + 7, y); } g.stroke(); };
  for (let y = 50; y < 480; y += 40) { if (Math.abs(y - 256) > 70) { glyph(74, y); glyph(182, y); } }
  // a rune circle in the middle
  g.lineWidth = 3; g.beginPath(); g.arc(128, 256, 56, 0, 6.3); g.stroke(); g.beginPath(); g.arc(128, 256, 44, 0, 6.3); g.stroke();
  g.beginPath(); for (let k = 0; k <= 5; k++) { const a = -Math.PI / 2 + k * 4 * Math.PI / 5, x = 128 + Math.cos(a) * 44, y = 256 + Math.sin(a) * 44; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.28; g.beginPath(); g.arc(128 + Math.cos(a) * 50, 256 + Math.sin(a) * 50, 3, 0, 6.3); g.fill(); }
  return new THREE.CanvasTexture(c);
}
function buildRuneTrunks(W, sdWalk, rnd) {
  const tex = runeBandTex(), m = W.runeTrunkMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.6, 1.8, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const centers = [[0, -194, 34, 9], [-10, -46, 26, 4], [12, -124, 28, 3]];
  for (const [cx, cz, rad, n] of centers) {
    const list = W.trees.filter(t => Math.hypot(t.x - cx, t.z - cz) < rad && sdWalk(t.x, t.z) < t.R + 9).sort(() => rnd() - 0.5).slice(0, n);
    for (const t of list) {
      const H = 60, y0 = 3 + rnd() * 2, h = 7 + rnd() * 3, th = Math.atan2(cx - t.x, cz - t.z), span = 0.75;
      const g = new THREE.CylinderGeometry(1, 1, h, 18, 8, true, th - span / 2, span); g.translate(0, y0 + h / 2, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), tt = y / H, r = t.R * (1 - 0.5 * tt) * (1 + Math.max(0, (0.12 - tt) * 3.5)) * 1.13 + 0.06; p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); }
      const mesh = new THREE.Mesh(g, m); mesh.position.set(t.x, 0, t.z); mesh.userData.noHF = true; W.scene.add(mesh);
    }
  }
  // a ring of glowing runes in the Heartwood's floor, beneath where the guardian stands
  const sl = new THREE.TextureLoader().load('assets/sanctum/seal_glow.png');
  const fm = W.floorRuneMat = new THREE.MeshBasicMaterial({ map: sl, color: new THREE.Color(1.4, 1.0, 0.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 });
  const f = new THREE.Mesh(new THREE.CircleGeometry(9, 64).rotateX(-Math.PI / 2), fm); f.position.set(0, 0.04, -198); f.userData.noHF = true; W.scene.add(f);
}

// ---------- floating glass orbs of light, drifting in the deep places ----------
function buildOrbs(W, rnd) {
  const spots = [[0, -194, 22, 26], [12, -124, 16, 16], [-10, -46, 14, 8], [4, -150, 6, 5]], list = [];
  for (const [x, z, r, n] of spots) for (let i = 0; i < n; i++) { const a = rnd() * 6.28, rr = rnd() * r; list.push([x + Math.cos(a) * rr, 1.5 + rnd() * 6, z + Math.sin(a) * rr, rnd()]); }
  const g = attrGeo(list.length, [['aO', 4, (i, a, o) => a.set(list[i], o)]]);
  W.scene.add(pts(g, W.fxU, `attribute vec4 aO; uniform float uT, uPx, uDusk; varying float vA; varying vec3 vC;
    void main(){ vec3 p = aO.xyz + vec3(sin(uT * .2 + aO.w * 30.) * .8, sin(uT * .5 + aO.w * 12.) * .45, cos(uT * .18 + aO.w * 22.) * .8);
      vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .32 + aO.w * .25; ${PSIZE}
      vA = .8 + uDusk * .5; vC = aO.w < .45 ? vec3(.4, 1., .9) : aO.w < .8 ? vec3(.8, .55, 1.) : vec3(1., .85, .5); gl_Position = projectionMatrix * mv; }`,
    `varying float vA; varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.;
      float rim = smoothstep(.75, .95, r) * smoothstep(1., .95, r), body = smoothstep(1., .0, r) * .18, core = exp(-r * r * 12.) * .9, spec = exp(-dot(q + vec2(.15, .15), q + vec2(.15, .15)) * 300.);
      float a = (rim * .9 + body + core + spec) * vA; gl_FragColor = vec4(mix(vC, vec3(1.), core * .5 + spec) * 1.7 * a, a); }`));
}

// ---------- ruins: a broken arch over the path, rune stones in a ring, and a moss-grown statue holding a light ----------
function runeTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round';
  for (let k = 0; k < 4; k++) { const y0 = 30 + k * 55; g.beginPath(); let x = 64 + (Math.random() - 0.5) * 30, y = y0; g.moveTo(x, y); for (let j = 0; j < 4; j++) { x = 64 + (Math.random() - 0.5) * 60; y = y0 + j * 12; g.lineTo(x, y); } g.stroke(); }
  return new THREE.CanvasTexture(c);
}
function buildRuins(W, sdWalk, rnd) {
  const U = W.fxU, parts = [];
  const stone = (geo, k = 1) => { geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count, a = new Float32Array(n * 3); const v = (0.7 + rnd() * 0.2) * k; for (let i = 0; i < n; i++) { a[i * 3] = 0.72 * v; a[i * 3 + 1] = 0.76 * v; a[i * 3 + 2] = 0.66 * v; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const key of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(key)) geo.deleteAttribute(key); parts.push(geo); };
  // the broken arch, straddling the path out of the Mossy Hollow
  { const cx = -5.6, cz = -63, ry = -0.3, grp = new THREE.Group();
    const M = new THREE.Matrix4().makeRotationY(ry).setPosition(cx, 0, cz);
    for (const sx of [-1, 1]) { let y = 0; const H = sx < 0 ? 6.2 : 3.6; while (y < H) { const h = 0.7 + rnd() * 0.3; const g = new THREE.BoxGeometry(1.1 - rnd() * 0.1, h - 0.04, 1.1 - rnd() * 0.1); g.rotateY((rnd() - 0.5) * 0.1); g.translate(sx * 4.4, y + h / 2, 0); g.applyMatrix4(M); stone(g); y += h; } }
    for (let i = 0; i < 4; i++) { const a0 = Math.PI - i * 0.24, a1 = a0 - 0.22, sh = new THREE.Shape(); sh.moveTo(Math.cos(a0) * 3.9, Math.sin(a0) * 3.9); sh.lineTo(Math.cos(a0) * 5, Math.sin(a0) * 5); sh.lineTo(Math.cos(a1) * 5, Math.sin(a1) * 5); sh.lineTo(Math.cos(a1) * 3.9, Math.sin(a1) * 3.9);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); g.translate(0, 5.7, -0.5); g.applyMatrix4(M); stone(g); }
    // fallen pieces
    for (let i = 0; i < 3; i++) { const g = new THREE.BoxGeometry(1, 0.7, 1); g.rotateY(rnd() * 3); g.rotateZ(rnd() * 0.5); g.translate(cx + 5.5 + rnd() * 2, 0.3, cz + (rnd() - 0.5) * 3); stone(g, 0.9); }
    for (const sx of [-1, 1]) W.obstacles.push({ x: cx + Math.cos(ry) * sx * 4.4, z: cz - Math.sin(ry) * sx * 4.4, r: 0.85 }); }
  // the rune ring in the Mossy Hollow: standing stones whose marks glow when the wisps pass
  const runes = [];
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3, r = 10.5, x = -10 + Math.cos(a) * r, z = -46 + Math.sin(a) * r, h = 2.2 + rnd() * 1.4;
    if (sdWalk(x, z) < -9) continue;
    const g = new THREE.BoxGeometry(0.9, h, 0.5, 1, 3, 1); { const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const y = p.getY(j); p.setX(j, p.getX(j) * (1 - (y / h + 0.5) * 0.25)); } }
    g.rotateY(-a + Math.PI / 2); g.rotateZ((rnd() - 0.5) * 0.12); g.translate(x, h / 2 - 0.1, z); stone(g, 0.85);
    runes.push([x, z, h, -a + Math.PI / 2]); W.obstacles.push({ x, z, r: 0.6 }); }
  // the statue: a hooded keeper kneeling at the grove with a light cupped in her hands
  { const sx = 18.5, sz = -133, g1 = new THREE.LatheGeometry([[0, 0], [0.9, 0], [0.95, 0.3], [0.75, 0.9], [0.55, 1.6], [0.42, 2.1], [0, 2.3]].map(([a, b]) => new THREE.Vector2(a, b)), 12); g1.translate(sx, 0.5, sz); stone(g1, 0.95);
    const hood = new THREE.SphereGeometry(0.4, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65); hood.scale(1, 1.25, 1); hood.translate(sx, 2.75, sz); stone(hood, 0.95);
    const plinth = new THREE.CylinderGeometry(1.3, 1.5, 0.5, 10); plinth.translate(sx, 0.25, sz); stone(plinth, 0.8);
    for (const s of [-1, 1]) { const arm = new THREE.CylinderGeometry(0.12, 0.15, 0.9, 6); arm.rotateX(1.1); arm.rotateY(s * 0.4); arm.translate(sx + s * 0.28, 1.95, sz - 0.4); stone(arm, 0.95); }
    W.obstacles.push({ x: sx, z: sz, r: 1.5 });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.4) })); orb.position.set(sx, 1.85, sz - 0.85); W.scene.add(orb);
    const l = new THREE.PointLight(0x9fe8ff, 6, 12, 1.6); l.position.copy(orb.position); W.scene.add(l); W.statueOrb = orb; }
  const m = new THREE.Mesh(mergeGeometries(parts), stoneMat()); m.castShadow = m.receiveShadow = true; W.scene.add(m);
  // rune glyph panels on the stones (glowing, pulsing)
  const rm = new THREE.MeshBasicMaterial({ map: runeTex(), color: new THREE.Color(0.8, 2.6, 2.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  W.runeMat = rm;
  for (const [x, z, h, ry] of runes) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, h * 0.65), rm); p.position.set(x, h * 0.45, z); p.rotation.y = ry + Math.PI / 2; p.translateZ(0.27); W.scene.add(p); const p2 = p.clone(); p2.rotation.y += Math.PI; p2.position.set(x, h * 0.45, z); p2.translateZ(0.27); W.scene.add(p2); }
}

// ---------- a waterfall pouring off a mossy cliff into the stream, west of the log ----------
function buildWaterfall(W, STREAM_Z, rnd) {
  const x = -24, z = STREAM_Z - 5.5, H = 14, parts = [];
  for (let i = 0; i < 26; i++) { const s = 2 + rnd() * 3.5, g = new THREE.DodecahedronGeometry(s, 1); g.scale(1.2, 0.9 + rnd() * 0.6, 0.9); g.translate(x + (rnd() - 0.5) * 16, rnd() * H, z - 2.5 - rnd() * 3); g.deleteAttribute('uv');
    const ng = g.index ? g.toNonIndexed() : g; const n = ng.attributes.position.count, a = new Float32Array(n * 3); const k = 0.5 + rnd() * 0.25; for (let j = 0; j < n; j++) { a[j * 3] = 0.6 * k; a[j * 3 + 1] = 0.66 * k; a[j * 3 + 2] = 0.55 * k; }
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3)); ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); parts.push(ng); }
  const cliff = new THREE.Mesh(mergeGeometries(parts), stoneMat()); cliff.castShadow = cliff.receiveShadow = true; W.scene.add(cliff);
  const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: W.fxU,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uDusk; varying vec2 vUv; ${NOISE}
      void main(){ float s = vn(vec2(vUv.x * 14., vUv.y * 3. + uT * 2.6)) * .6 + vn(vec2(vUv.x * 30., vUv.y * 6. + uT * 4.)) * .4;
        float edge = smoothstep(0., .18, vUv.x) * smoothstep(1., .82, vUv.x);
        vec3 c = mix(vec3(.55, .78, .82), vec3(.95, 1., 1.), s); c = mix(c, vec3(.5, .7, 1.), uDusk * .4);
        gl_FragColor = vec4(c * (1.1 + uDusk * .4), (.55 + s * .4) * edge); }` });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(3.2, H, 1, 8), wm); fall.position.set(x, H / 2 - 0.4, z - 0.6); fall.userData.noHF = true; W.scene.add(fall);
  // spray and mist at the foot of the fall
  const g = attrGeo(160, [['aS', 4, (i, a, o) => { a[o] = x + (rnd() - 0.5) * 3; a[o + 1] = 0; a[o + 2] = z + (rnd() - 0.5) * 2; a[o + 3] = rnd(); }]]);
  W.scene.add(pts(g, W.fxU, `attribute vec4 aS; uniform float uT, uPx; varying float vA;
    void main(){ float life = fract(uT * (.5 + aS.w * .4) + aS.w * 10.);
      vec3 p = aS.xyz + vec3((aS.w - .5) * life * 3., life * 2.6 - life * life * 1.4, life * 2.5);
      vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .25 + life * .6; ${PSIZE} vA = (1. - life) * .3; gl_Position = projectionMatrix * mv; }`,
    `varying float vA; void main(){ float r = length(gl_PointCoord - .5); float a = smoothstep(.5, 0., r) * vA; gl_FragColor = vec4(vec3(.9, .97, 1.), a); }`, false));
}

// ---------- the Elder Tree's veins: light pulsing up through the bark ----------
function buildElderVeins(W, rnd) {
  const x = 0, z = -226, R = 13, H = 140, tubes = [];
  for (let k = 0; k < 12; k++) {
    const a0 = k / 12 * Math.PI * 2 + rnd() * 0.3, pts3 = [];
    for (let j = 0; j <= 20; j++) { const y = j * 2.4, t = y / H, r = R * (1 - 0.5 * t) * (1 + (t < 0.12 ? (0.12 - t) * 3.5 : 0)) * 1.02 + 0.08, a = a0 + y * 0.03 + Math.sin(y * 0.3 + k) * 0.06;
      pts3.push(new THREE.Vector3(x + Math.cos(a) * r, y + 0.3, z + Math.sin(a) * r)); }
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 60, 0.16, 5, false));
  }
  const m = new THREE.ShaderMaterial({ uniforms: W.fxU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uDusk; varying vec2 vUv;
      void main(){ float pulse = pow(.5 + .5 * sin(vUv.x * 40. - uT * 2.2), 6.), base = .25 + .15 * sin(uT + vUv.x * 9.);
        vec3 c = mix(vec3(1., .65, .25), vec3(.45, 1., .85), vUv.x) * (base + pulse * 1.6) * (.7 + uDusk * .8);
        gl_FragColor = vec4(c, 1.); }` });
  const v = new THREE.Mesh(mergeGeometries(tubes), m); v.userData.noHF = true; W.scene.add(v);
  // motes rising slowly around the old tree
  const g = attrGeo(260, [['aE', 4, (i, a, o) => { const an = rnd() * 6.28, r = R + 1 + rnd() * 10; a[o] = x + Math.cos(an) * r; a[o + 1] = z + Math.sin(an) * r; a[o + 2] = rnd(); a[o + 3] = rnd(); }]]);
  W.scene.add(pts(g, W.fxU, `attribute vec4 aE; uniform float uT, uPx, uDusk; varying float vA; varying vec3 vC;
    void main(){ float life = fract(uT * (.03 + aE.w * .03) + aE.z); vec3 p = vec3(aE.x + sin(uT * .3 + aE.w * 20.) * .8, life * 30., aE.y + cos(uT * .25 + aE.w * 20.) * .8);
      vec4 mv = modelViewMatrix * vec4(p, 1.); float SIZE = .12; ${PSIZE} vA = sin(life * 3.14) * (.6 + uDusk * .6); vC = mix(vec3(1., .75, .35), vec3(.55, 1., .85), aE.w); gl_Position = projectionMatrix * mv; }`,
    `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); float a = (exp(-r * r * 40.) + exp(-r * r * 6.) * .25) * vA; gl_FragColor = vec4(vC * 1.8 * a, a); }`));
}
