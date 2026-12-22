// Hit-feel effects: sparks, ash bursts, sword trails, flashes, shockwave rings.
import * as THREE from 'three';

let dotTex = null;
export function dot() {
  if (dotTex) return dotTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (dotTex = new THREE.CanvasTexture(cv));
}

class Pool {
  constructor(scene, n, { additive = true, size = 0.12 } = {}) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot(), vertexColors: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: additive ? 1 : 0.85 }));
    this.points.frustumCulled = false; scene.add(this.points);
  }
  emit(p, v, color, life, grav = 9, drag = 2) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.pos.set([p.x, p.y, p.z], k * 3); this.vel.set([v.x, v.y, v.z], k * 3);
    this.col.set([color.r, color.g, color.b], k * 3);
    this.life[k] = life; this.max[k] = life; this.grav[k] = grav; this.drag[k] = drag;
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      if (this.life[k] <= 0) { P[k * 3 + 1] = -999; continue; }
      const d = Math.max(0, 1 - this.drag[k] * dt);
      V[k * 3] *= d; V[k * 3 + 1] = V[k * 3 + 1] * d - this.grav[k] * dt; V[k * 3 + 2] *= d;
      P[k * 3] += V[k * 3] * dt; P[k * 3 + 1] += V[k * 3 + 1] * dt; P[k * 3 + 2] += V[k * 3 + 2] * dt;
      if (P[k * 3 + 1] < 0.02 && this.grav[k] > 0) { P[k * 3 + 1] = 0.02; V[k * 3 + 1] *= -0.3; V[k * 3] *= 0.6; V[k * 3 + 2] *= 0.6; }
      const f = this.life[k] / this.max[k];
      this.col[k * 3] *= 0.985 + 0.015 * f; this.col[k * 3 + 1] *= 0.97 + 0.03 * f; this.col[k * 3 + 2] *= 0.95 + 0.05 * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

class Trail {
  // A sword arc: the recent blade positions, smoothed into a curve, drawn as a streak that is brightest along the
  // edge the tip traced and fades quickly toward the hilt and along its tail (not a flat sheet).
  constructor(scene, color = 0xfff0d0, n = 12, sub = 4) {
    this.n = n; this.sub = sub; this.pts = [];
    const m = (n - 1) * sub + 1; this.m = m;
    const g = new THREE.BufferGeometry();
    this.posArr = new Float32Array(m * 2 * 3); this.uvArr = new Float32Array(m * 2 * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    g.setAttribute('uv2', new THREE.BufferAttribute(this.uvArr, 2));
    const idx = [];
    for (let i = 0; i < m - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 1 } },
      vertexShader: 'attribute vec2 uv2; varying vec2 vU; void main(){ vU = uv2; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 color; uniform float strength; varying vec2 vU;
        void main(){
          float age = clamp(vU.x, 0., 1.), v = clamp(vU.y, 0., 1.);                     // age 0 = now .. 1 = oldest; v 0 = hilt .. 1 = tip
          float tail = pow(max(1. - age, 0.), 2.2);
          float body = pow(v, 4.) * .45;                   // faint smear over the outer blade
          float edge = smoothstep(.8, .985, v) * (1. - smoothstep(.985, 1., v) * .6);   // the bright line the tip drew
          float a = clamp((body + edge * 1.1) * tail * strength, 0., 2.);
          gl_FragColor = vec4(mix(color * .9, vec3(1.), edge * (1. - age) * .5), a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.active = false; this.fade = 0;
    this._cb = Array.from({ length: n }, () => new THREE.Vector3()); this._ct = Array.from({ length: n }, () => new THREE.Vector3());
  }
  push(base, tip) {
    this.pts.unshift([base.clone(), tip.clone()]);
    if (this.pts.length > this.n) this.pts.pop();
  }
  update(dt, base, tip) {
    if (this.active && this.fade <= 0) this.pts.length = 0;   // new swing: don't bridge from the last one
    if (this.active && base) { this.push(base, tip); this.fade = 1; }
    else { this.fade -= dt * 6; if (this.pts.length) this.pts.pop(); }
    const P = this.posArr, U = this.uvArr, k = this.pts.length, f = Math.max(0, this.fade);
    // Catmull-Rom between samples so a fast swing draws a curve, not a fan of straight panes
    const cr = (p0, p1, p2, p3, t, out) => {
      const t2 = t * t, t3 = t2 * t;
      return out.set(
        0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3));
    };
    const b = new THREE.Vector3(), t = new THREE.Vector3(), total = Math.max(1, (k - 1) * this.sub);
    for (let i = 0; i < this.m; i++) {
      const seg = Math.floor(i / this.sub), s = (i % this.sub) / this.sub;
      if (k < 2 || seg >= k - 1 && !(seg === k - 1 && s === 0)) { U[i * 4 + 1] = U[i * 4 + 3] = 0; U[i * 4] = U[i * 4 + 2] = 1;
        const last = this.pts[k - 1]; if (last) { P.set([last[0].x, last[0].y, last[0].z], i * 6); P.set([last[1].x, last[1].y, last[1].z], i * 6 + 3); } continue; }
      const q = (j) => this.pts[Math.max(0, Math.min(k - 1, j))];
      cr(q(seg - 1)[0], q(seg)[0], q(seg + 1)[0], q(seg + 2)[0], s, b);
      cr(q(seg - 1)[1], q(seg)[1], q(seg + 1)[1], q(seg + 2)[1], s, t);
      P.set([b.x, b.y, b.z], i * 6); P.set([t.x, t.y, t.z], i * 6 + 3);
      const age = Math.min(1, i / total + (1 - f));
      U[i * 4] = age; U[i * 4 + 1] = 0; U[i * 4 + 2] = age; U[i * 4 + 3] = 1;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.uv2.needsUpdate = true;
    this.mesh.visible = k > 1 && f > 0;
  }
}

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.sparks = new Pool(scene, 600, { additive: true, size: 0.09 });
    this.dust = new Pool(scene, 700, { additive: false, size: 0.08 });
    this.glow = new Pool(scene, 300, { additive: true, size: 0.15 });
    this.trails = [];
    this.rings = []; this.flashes = [];
    this.shake = 0; this.shakeT = 0;
    const tex = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,220,150,.8)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      // star streaks
      g.strokeStyle = 'rgba(255,255,230,.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 64); g.lineTo(128, 64); g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
      return new THREE.CanvasTexture(cv);
    })();
    this.flashMat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  }
  trail(color) { const t = new Trail(this.scene, color); this.trails.push(t); return t; }

  sparkBurst(p, dir, n = 24, color = new THREE.Color(1, 0.78, 0.4), speed = 7) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.9 + 0.1, (Math.random() - 0.5)).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      if (dir) v.addScaledVector(dir, speed * 0.6);
      this.sparks.emit(p, v, color.clone().multiplyScalar(0.8 + Math.random() * 0.6), 0.3 + Math.random() * 0.45, 12, 1.5);
    }
  }
  ashBurst(p, n = 30, color = new THREE.Color(0.32, 0.29, 0.27), speed = 3) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      this.dust.emit(p, v, color.clone().multiplyScalar(0.7 + Math.random() * 0.6), 0.6 + Math.random() * 0.8, 1.5, 2.5);
    }
    for (let i = 0; i < n / 3; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(speed);
      this.glow.emit(p, v, new THREE.Color(1, 0.45, 0.15).multiplyScalar(0.5), 0.5 + Math.random() * 0.5, -0.5, 2);
    }
  }
  emberRise(p, n = 6) {
    for (let i = 0; i < n; i++) this.glow.emit(new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.6, p.y + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 0.6),
      new THREE.Vector3((Math.random() - 0.5) * 0.4, 1 + Math.random(), (Math.random() - 0.5) * 0.4), new THREE.Color(1, 0.5, 0.15), 0.8 + Math.random() * 0.6, -0.5, 1);
  }
  flash(p, scale = 1.6, life = 0.18, color = 0xffffff) {
    const s = new THREE.Sprite(this.flashMat.clone()); s.material.color.set(color);
    s.position.copy(p); s.scale.setScalar(scale); this.scene.add(s);
    this.flashes.push({ s, life, max: life, scale });
  }
  ring(p, maxR = 6, life = 0.5, color = 0xffa040, width = 0.5) {
    const g = new THREE.RingGeometry(0.8, 1, 48);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const r = new THREE.Mesh(g, m); r.rotation.x = -Math.PI / 2; r.position.set(p.x, 0.08, p.z); this.scene.add(r);
    this.rings.push({ r, life, max: life, maxR, width });
  }
  addShake(a) { this.shake = Math.min(1.2, Math.max(this.shake, a)); }

  update(dt) {
    this.sparks.update(dt); this.dust.update(dt); this.glow.update(dt);
    for (const t of this.trails) t.update(dt, t._base, t._tip);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.life -= dt; const u = Math.max(0, f.life / f.max);
      f.s.material.opacity = u; f.s.scale.setScalar(f.scale * (1.3 - u * 0.3));
      if (f.life <= 0) { this.scene.remove(f.s); f.s.material.dispose(); this.flashes.splice(i, 1); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const g = this.rings[i]; g.life -= dt; const u = 1 - Math.max(0, g.life / g.max);
      const R = 0.5 + u * g.maxR; g.r.scale.set(R, R, R); g.r.material.opacity = (1 - u) * 0.9;
      if (g.life <= 0) { this.scene.remove(g.r); g.r.geometry.dispose(); g.r.material.dispose(); this.rings.splice(i, 1); }
    }
    this.shake = Math.max(0, this.shake - dt * 3.2); this.shakeT += dt;
  }
  shakeOffset() {
    const s = this.shake * this.shake * 0.35, t = this.shakeT * 40;
    return new THREE.Vector3(Math.sin(t * 1.3) * s, Math.sin(t * 1.7 + 1) * s, Math.sin(t * 1.1 + 2) * s * 0.5);
  }
}
