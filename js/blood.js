// Blood: sprays that fly under gravity, drops that land as wet stains, pools that spread under the fallen,
// and blood that builds up along the blade from the tip.
import * as THREE from 'three';

const BLOOD = new THREE.Color(0.12, 0.008, 0.005);

// four irregular splat shapes on one 2x2 sheet, drawn once
function splatSheet() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S * 2; const g = cv.getContext('2d');
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4; k++) {
    const ox = (k % 2) * S, oy = Math.floor(k / 2) * S, cx = ox + S / 2, cy = oy + S / 2;
    g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip();
    const blob = (x, y, rad, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.72, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); };
    if (k === 3) {   // a pool: one big soft-edged body with lobes
      blob(cx, cy, S * 0.36, 1); for (let i = 0; i < 9; i++) { const a = r() * 6.283, d = S * (0.15 + r() * 0.16); blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * (0.1 + r() * 0.1), 1); }
    } else {          // a splash: a core, satellite drops and a few streaks thrown one way
      blob(cx, cy, S * (0.14 + r() * 0.06), 1);
      for (let i = 0; i < 14; i++) { const a = r() * 6.283, d = S * (0.08 + r() * 0.3); blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * (0.015 + r() * 0.05), 0.95); }
      const da = r() * 6.283;
      for (let i = 0; i < 5; i++) { const a = da + (r() - 0.5) * 0.7; for (let s = 0; s < 8; s++) { const d = S * (0.12 + s * 0.04); blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * 0.028 * (1 - s / 9), 0.95); } }
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
}

export class Blood {
  constructor(scene) {
    this.scene = scene;
    // ---- flying drops ----
    const N = 700; this.N = N; this.di = 0;
    this.dp = new Float32Array(N * 3).fill(-999); this.dv = new Float32Array(N * 3); this.dl = new Float32Array(N); this.ds = new Float32Array(N);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.dp, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.ds, 1));
    this.drops = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsLib.fog, uCol: { value: BLOOD }, uPx: { value: 1 } },
      vertexShader: `attribute float size; uniform float uPx; varying float vS;
        #include <fog_pars_vertex>
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition; vS = size;
          gl_PointSize = clamp(size * uPx * 420. / -mvPosition.z, 1.5, 48.);
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uCol; varying float vS;
        #include <fog_pars_fragment>
        void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d) * 4.; if (r > 1.) discard;
          float a = (vS > .2 ? .35 : .95) * smoothstep(1., .55, r);       // big ones are a fine mist, small ones solid drops
          vec3 c = uCol * (1.3 - r * .5) + vec3(.06, .01, .01) * smoothstep(.5, 0., length(d - vec2(-.12, -.12)));
          gl_FragColor = vec4(c, a);
          #include <fog_fragment>
        }` }));
    this.drops.frustumCulled = false; scene.add(this.drops);
    // ---- stains and pools on the ground ----
    const M = 420; this.M = M; this.si = 0;
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.sVar = new Float32Array(M * 4);         // uv cell x, uv cell y, opacity, wetness
    pg.setAttribute('aVar', new THREE.InstancedBufferAttribute(this.sVar, 4));
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0.042, 0.004, 0.003), transparent: true, depthWrite: false, alphaMap: splatSheet(),
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    mat.userData.hf = true;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aVar; varying vec4 vVar;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvVar = aVar;\n#ifdef USE_ALPHAMAP\nvAlphaMapUv = (uv * .5) + aVar.xy * .5;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vVar;')
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vVar.z; diffuseColor.rgb *= mix(.55, 1.05, vVar.w);');
    };
    mat.customProgramCacheKey = () => 'blood-stain';
    this.stains = new THREE.InstancedMesh(pg, mat, M); this.stains.count = 0; this.stains.frustumCulled = false; this.stains.receiveShadow = true;
    this.stains.userData.noHF = true; scene.add(this.stains);
    this.sInfo = Array.from({ length: M }, () => ({ x: 0, z: 0, y: 0, rot: 0, size: 0, grow: 0, age: 1e9, big: false }));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.blades = [];
  }

  // a spray from a wound: n drops thrown along dir, plus a short mist
  spray(p, dir, amount = 1) {
    const n = Math.round(12 + amount * 18);
    for (let i = 0; i < n; i++) {
      const sp = 1.6 + Math.random() * 4.2 * (0.6 + amount * 0.4);
      const v = new THREE.Vector3(dir.x + (Math.random() - 0.5) * 1.1, 0.45 + Math.random() * 0.9, dir.z + (Math.random() - 0.5) * 1.1).normalize().multiplyScalar(sp);
      this.emit(p, v, 0.02 + Math.random() * 0.035);
    }
    for (let i = 0; i < 6; i++) this.emit(p, new THREE.Vector3(dir.x * 1.2 + (Math.random() - 0.5), 0.4 + Math.random() * 0.4, dir.z * 1.2 + (Math.random() - 0.5)), 0.28 + Math.random() * 0.2, 0.5);
  }
  emit(p, v, size, life = 2.5) {
    const k = this.di; this.di = (this.di + 1) % this.N;
    this.dp.set([p.x, p.y, p.z], k * 3); this.dv.set([v.x, v.y, v.z], k * 3); this.dl[k] = life; this.ds[k] = size;
  }
  // a stain on the ground; pool=true spreads slowly to its full size
  stain(x, z, size, pool = false, y = 0) {
    for (let g = 0; g < 8 && this.sInfo[this.si].perm; g++) this.si = (this.si + 1) % this.M;   // never write over the old stains
    const k = this.si; this.si = (this.si + 1) % this.M; this.stains.count = Math.max(this.stains.count, this.si === 0 ? this.M : this.si);
    const cell = pool ? 3 : Math.floor(Math.random() * 3);
    this.sVar.set([cell % 2, Math.floor(cell / 2), 0.92, 1], k * 4);
    Object.assign(this.sInfo[k], { x, z, y: y + 0.006 + (k % 7) * 0.0006, rot: Math.random() * 6.283, size, grow: pool ? 0 : 0.6, age: 0, big: pool, active: true });
    this.place(k);
  }
  place(k) {
    const s = this.sInfo[k], f = s.big ? 1 - Math.pow(1 - Math.min(1, s.grow), 2.2) : Math.min(1, s.grow);
    this._q.setFromAxisAngle(this._v.set(0, 1, 0), s.rot);
    this._m.compose(this._v.set(s.x, s.y, s.z), this._q, this._s.set(s.size * f, 1, s.size * f));
    this.stains.setMatrixAt(k, this._m); this.stains.instanceMatrix.needsUpdate = true;
  }
  pool(x, z, size) { this.stain(x, z, size, true); }
  // an old, dried stain that stays (under the long dead)
  oldStain(x, z, size) {
    this.stain(x, z, size, true); const k = (this.si + this.M - 1) % this.M, s = this.sInfo[k];
    s.perm = true; s.grow = 1; s.age = 100; this.place(k);
  }

  // the sword gets bloodier from the tip down with each wound it opens
  coatBlade(weapon) {
    const U = { uBlood: { value: 0 } };
    weapon.traverse(o => {
      if (!o.isMesh || !o.userData.isBlade) return;
      o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, sz = b.getSize(new THREE.Vector3());
      const ax = sz.x > sz.y ? (sz.x > sz.z ? 0 : 2) : (sz.y > sz.z ? 1 : 2), lo = b.min.getComponent(ax), hi = b.max.getComponent(ax);
      const tipHi = Math.abs(hi) > Math.abs(lo);
      const m = o.material = o.material.clone(); m.userData.own = true;
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uBlood = U.uBlood;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAlong; varying vec2 vCross;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vAlong = ${tipHi ? '' : '1. - '}(position[${ax}] - ${lo.toFixed(4)}) / ${(hi - lo).toFixed(4)};
            vCross = vec2(position[${(ax + 1) % 3}], position[${(ax + 2) % 3}]) * 40.;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBlood; varying float vAlong; varying vec2 vCross; float bl = 0.;')
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            float bn = fract(sin(dot(floor(vCross + vAlong * 60.), vec2(12.9898, 78.233))) * 43758.5453);
            float reach = 1. - uBlood * .85; bl = smoothstep(reach - .05, reach + .08, vAlong + (bn - .5) * .12) * step(.01, uBlood);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .005, .004), bl * .94);
            roughnessFactor = mix(roughnessFactor, .2, bl);`)
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .05, bl);');
      };
      m.customProgramCacheKey = () => 'bloodblade-' + ax + tipHi;
    });
    this.blades.push(U);
    return U;
  }

  update(dt, ground = () => 0) {
    const P = this.dp, V = this.dv;
    for (let k = 0; k < this.N; k++) {
      if (this.dl[k] <= 0) continue;
      this.dl[k] -= dt;
      const big = this.ds[k] > 0.2;
      V[k * 3 + 1] -= (big ? 1.2 : 9.8) * dt;
      const d = big ? Math.max(0, 1 - 2.5 * dt) : Math.max(0, 1 - 0.4 * dt);
      V[k * 3] *= d; V[k * 3 + 2] *= d; if (big) V[k * 3 + 1] *= d;
      P[k * 3] += V[k * 3] * dt; P[k * 3 + 1] += V[k * 3 + 1] * dt; P[k * 3 + 2] += V[k * 3 + 2] * dt;
      if (big) { this.ds[k] *= 1 + dt * 0.8; if (this.dl[k] < 2.0) { this.dl[k] = 0; P[k * 3 + 1] = -999; } continue; }
      const gy = ground(P[k * 3], P[k * 3 + 2]);
      if (P[k * 3 + 1] <= gy + 0.01 || this.dl[k] <= 0) {
        if (this.dl[k] > 0 && Math.random() < 0.38) this.stain(P[k * 3], P[k * 3 + 2], 0.06 + this.ds[k] * 5 + Math.random() * 0.12, false, gy);
        this.dl[k] = 0; P[k * 3 + 1] = -999;
      }
    }
    this.drops.geometry.attributes.position.needsUpdate = true; this.drops.geometry.attributes.size.needsUpdate = true;
    // stains: splashes spread in a blink, pools seep out over seconds, everything dries darker and dull, very old ones fade
    let touched = false;
    for (let k = 0; k < this.stains.count; k++) {
      const s = this.sInfo[k]; if (!s.active) continue;
      s.age += dt;
      if (s.grow < 1) { s.grow = Math.min(1, s.grow + dt * (s.big ? 0.22 : 6)); this.place(k); }
      const wet = Math.max(0, 1 - s.age / 70), op = s.perm ? 0.85 : s.age < 150 ? 0.92 : Math.max(0, 0.92 - (s.age - 150) / 30);
      if (Math.abs(this.sVar[k * 4 + 3] - wet) > 0.02 || this.sVar[k * 4 + 2] !== op) { this.sVar[k * 4 + 3] = wet; this.sVar[k * 4 + 2] = op; touched = true; }
      if (op <= 0) s.active = false;
    }
    if (touched) this.stains.geometry.attributes.aVar.needsUpdate = true;
  }
}
