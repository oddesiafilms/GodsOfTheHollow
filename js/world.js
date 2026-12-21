// The Causeway of Ash: a ruined stone bridge over an abyss, ending in the Warden's plaza.
import * as THREE from 'three';
import { mat } from './rig.js';
import { dot } from './fx.js';

export const LAYOUT = {
  deckHalfW: 6.6, deckStart: 8, deckEnd: -95,
  plaza: { x: 0, z: -120, r: 26 },
  fogGateZ: -95.5,
  shrines: [{ id: 'start', x: 2.8, z: 3.5, name: 'Shrine of the Ferry' }, { id: 'mid', x: -3.2, z: -74, name: 'Shrine of the Causeway' }],
};

function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function stoneTexture(size = 512, tint = [92, 84, 76], seed = 7) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'), r = rand(seed);
  g.fillStyle = `rgb(${tint})`; g.fillRect(0, 0, size, size);
  // slabs
  const n = 4, s = size / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = (r() - 0.5) * 30, off = (y % 2) * s / 2;
    g.fillStyle = `rgb(${tint[0] + v},${tint[1] + v},${tint[2] + v * 0.9})`;
    g.fillRect(x * s + off + 2, y * s + 2, s - 4, s - 4);
    if (off) g.fillRect(-s / 2 + 2, y * s + 2, s / 2 - 4, s - 4);
  }
  // grime and speckle
  for (let i = 0; i < 9000; i++) {
    const v = r() * 60 - 30;
    g.fillStyle = `rgba(${40 + v},${36 + v},${32 + v},${r() * 0.35})`;
    g.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3);
  }
  // cracks
  g.strokeStyle = 'rgba(20,16,14,.55)'; g.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    let x = r() * size, y = r() * size; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
  // ash drifts
  for (let i = 0; i < 40; i++) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30 + r() * 50);
    gr.addColorStop(0, 'rgba(150,140,130,.25)'); gr.addColorStop(1, 'rgba(150,140,130,0)');
    g.save(); g.translate(r() * size, r() * size); g.fillStyle = gr; g.fillRect(-80, -80, 160, 160); g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class World {
  constructor(scene, quality) {
    this.scene = scene; this.obstacles = []; this.flames = []; this.time = 0; this.bossLocked = false;
    const stoneTex = stoneTexture();
    this.stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.92, metalness: 0.02 });
    this.stoneDark = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x9a948c, roughness: 0.95 });
    this.buildSky();
    this.buildLights(quality);
    this.buildCauseway();
    this.buildPlaza();
    this.buildDistant();
    this.buildProps();
    this.buildShrines();
    this.buildFogGate();
    this.buildParticles();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(400, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(-0.35, 0.12, -1).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
        void main(){ float h = vP.y;
          vec3 top = vec3(.08,.08,.10), mid = vec3(.30,.23,.19), hor = vec3(.55,.36,.24), low = vec3(.10,.08,.07);
          vec3 c = h > 0. ? mix(hor, mix(mid, top, smoothstep(.12,.7,h)), smoothstep(0.,.12,h)) : mix(hor*.7, low, smoothstep(0.,-.25,h));
          float s = max(dot(vP, sunDir), 0.);
          c += vec3(1.,.55,.25) * (pow(s, 60.) * .7 + pow(s, 8.) * .12);
          gl_FragColor = vec4(c, 1.); }`,
    });
    this.sky = new THREE.Mesh(geo, m); this.scene.add(this.sky);
    this.scene.fog = new THREE.FogExp2(0x6e5545, 0.016);
  }

  buildLights(quality) {
    this.hemi = new THREE.HemisphereLight(0xb8a490, 0x3a2c22, 1.4); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffb27a, 2.4);
    sun.position.set(-14, 22, -30); sun.castShadow = quality === 'high';
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
    this.scene.add(sun); this.scene.add(sun.target);
    const fill = this.fill = new THREE.DirectionalLight(0xa0a8c0, 0.95); fill.position.set(8, 10, 24); this.scene.add(fill); this.scene.add(fill.target);
  }

  followShadow(p) {   // keep the shadow camera centred on the player
    this.sun.position.set(p.x - 10, 20, p.z - 24);
    this.sun.target.position.set(p.x, 0, p.z);
    this.fill.position.set(p.x + 8, 10, p.z + 24); this.fill.target.position.set(p.x, 0, p.z);
  }

  addBox(w, h, d, x, y, z, material = this.stone, ry = 0, uvScale = 1) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    // scale UVs by face size so stone slabs stay a consistent size
    const pos = g.attributes.position, nrm = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
      const px = pos.getX(i) + x, py = pos.getY(i) + y, pz = pos.getZ(i) + z;
      if (ny > 0.5) uv.setXY(i, px / 4 * uvScale, pz / 4 * uvScale);
      else if (nx > 0.5) uv.setXY(i, pz / 4 * uvScale, py / 4 * uvScale);
      else uv.setXY(i, px / 4 * uvScale, py / 4 * uvScale);
    }
    const m = new THREE.Mesh(g, material); m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true; this.scene.add(m); return m;
  }

  buildCauseway() {
    const L = LAYOUT, len = L.deckStart - L.deckEnd, cz = (L.deckStart + L.deckEnd) / 2;
    this.addBox(L.deckHalfW * 2, 2, len, 0, -1, cz);
    // underside arches and piers dropping into the abyss
    for (let z = L.deckStart - 6; z > L.deckEnd; z -= 16) {
      this.addBox(10, 40, 4, 0, -22, z, this.stoneDark);
      this.addBox(L.deckHalfW * 2 + 0.6, 1.2, 4.4, 0, -1.6, z, this.stoneDark);
    }
    // parapets with broken gaps
    const r = rand(11);
    for (const side of [-1, 1]) {
      for (let z = L.deckStart - 1; z > L.deckEnd + 1; z -= 4) {
        if (r() < 0.22) continue;
        const h = 0.6 + r() * 0.6;
        this.addBox(0.5, h, 3.6, side * (L.deckHalfW - 0.25), h / 2, z - 2);
      }
      // pillars every 12m, some snapped off
      for (let z = L.deckStart - 6; z > L.deckEnd; z -= 12) {
        const broken = r() < 0.4, h = broken ? 1.5 + r() * 3 : 7.5;
        const x = side * (L.deckHalfW - 0.6);
        this.addBox(1.1, h, 1.1, x, h / 2, z);
        this.addBox(1.5, 0.5, 1.5, x, 0.25, z);
        if (!broken) { this.addBox(1.5, 0.5, 1.5, x, h, z); this.addStatue(x, h + 0.25, z, side); }
        this.obstacles.push({ x, z, r: 0.95 });
      }
    }
    // a toppled pillar lying across part of the bridge
    const tp = this.addBox(1.1, 1.1, 6.5, 2.2, 0.55, -40, this.stone, 0.5);
    this.obstacles.push({ x: 1.3, z: -41.2, r: 0.8 }, { x: 2.2, z: -40, r: 0.8 }, { x: 3.1, z: -38.8, r: 0.8 });
    tp.rotation.z = 0.05;
  }

  addStatue(x, y, z, side) {
    // hooded mourner statues facing the road, with backs to the far throne
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = -side * Math.PI / 2;
    const s = this.stoneDark;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 2.2, 8), s); body.position.y = 1.1; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), s); head.position.set(0, 2.35, 0.08); g.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.6, 8), s); hood.position.set(0, 2.6, -0.02); hood.rotation.x = -0.3; g.add(hood);
    g.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
    this.scene.add(g);
  }

  buildPlaza() {
    const P = LAYOUT.plaza;
    const g = new THREE.CylinderGeometry(P.r, P.r - 1, 2, 48, 1);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
    const m = new THREE.Mesh(g, this.stone); m.position.set(P.x, -1, P.z); m.receiveShadow = true; this.scene.add(m);
    const ring = new THREE.Mesh(new THREE.RingGeometry(8, 8.6, 48), new THREE.MeshBasicMaterial({ color: 0x6a5238, transparent: true, opacity: 0.5 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(P.x, 0.02, P.z); this.scene.add(ring);
    this.addBox(12, 36, 12, P.x, -20, P.z, this.stoneDark);
    // broken colonnade around the rim
    const r = rand(23);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const x = P.x + Math.sin(a) * (P.r - 1.6), z = P.z + Math.cos(a) * (P.r - 1.6);
      if (Math.cos(a) > 0.93) continue;                       // leave the entrance open
      const h = r() < 0.45 ? 2 + r() * 4 : 9;
      this.addBox(1.4, h, 1.4, x, h / 2, z, this.stone, a);
    }
    // the great gate behind the arena: two towers and an arch with a dark doorway
    const gz = P.z - P.r - 3;
    this.addBox(4, 22, 4, -9, 10, gz); this.addBox(4, 22, 4, 9, 10, gz);
    this.addBox(22, 4, 4, 0, 21, gz); this.addBox(14, 16, 2, 0, 8, gz - 1.2, this.stoneDark);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(8, 13), new THREE.MeshBasicMaterial({ color: 0x050403 }));
    door.position.set(0, 6.5, gz + 0.9); this.scene.add(door);
    for (const sx of [-1, 1]) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 8, 4), this.stoneDark);
      spire.position.set(sx * 9, 25, gz); spire.rotation.y = Math.PI / 4; this.scene.add(spire);
    }
    // braziers that light during the boss fight
    this.braziers = [];
    for (const [x, z] of [[-10, -108], [10, -108], [-12, -132], [12, -132]]) {
      this.addBox(0.8, 1.2, 0.8, x, 0.6, z, this.stoneDark);
      const fl = this.makeFlame(x, 1.4, z, 0.8, false);
      this.braziers.push(fl);
      this.obstacles.push({ x, z, r: 0.7 });
    }
  }

  buildDistant() {
    // silhouettes of the burned empire around the abyss
    const r = rand(5), dark = new THREE.MeshStandardMaterial({ color: 0x241c17, roughness: 1 });
    const towers = [[-60, -40], [-75, -110], [70, -60], [85, -140], [-45, -190], [40, -210], [-110, -20], [120, -100], [0, -260]];
    for (const [x, z] of towers) {
      const h = 30 + r() * 40, w = 6 + r() * 6;
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), dark); t.position.set(x, h / 2 - 25, z); this.scene.add(t);
      const s = new THREE.Mesh(new THREE.ConeGeometry(w * 0.7, h * 0.4, 4), dark); s.position.set(x, h - 25 + h * 0.2, z); s.rotation.y = Math.PI / 4; this.scene.add(s);
      if (r() < 0.6) { const w2 = new THREE.Mesh(new THREE.BoxGeometry(w * 3, h * 0.45, w * 0.8), dark); w2.position.set(x + w * 1.5, h * 0.22 - 25, z); this.scene.add(w2); }
    }
    // floor of the abyss: faint embers glowing through the haze
    const abyss = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshBasicMaterial({ color: 0x3a1a0c }));
    abyss.rotation.x = -Math.PI / 2; abyss.position.y = -45; this.scene.add(abyss);
  }

  buildProps() {
    // swords planted in the stone like grave markers, and torn banners: the road of the fallen
    const r = rand(77), steel = mat(0x6d6a66, { metal: 0.8, rough: 0.5 }), cloth = new THREE.MeshStandardMaterial({ color: 0x5a1d16, roughness: 1, side: THREE.DoubleSide });
    for (let i = 0; i < 26; i++) {
      const z = 2 - r() * 92, x = (r() - 0.5) * 10;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.set((r() - 0.5) * 0.4, r() * 3, (r() - 0.5) * 0.4);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.015), steel); b.position.y = 0.35; g.add(b);
      const cg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.04), steel); cg.position.y = 0.72; g.add(cg);
      g.traverse(o => { o.castShadow = true; }); this.scene.add(g);
    }
    for (let i = 0; i < 6; i++) {
      const z = -8 - i * 15, x = (i % 2 ? -1 : 1) * 5.6;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.4), mat(0x2a211b)); pole.position.set(x, 2.2, z); pole.castShadow = true; this.scene.add(pole);
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.2, 1, 6), cloth); ban.position.set(x, 2.9, z + 0.02); ban.castShadow = true;
      ban.userData.sway = r() * 6; this.scene.add(ban); (this.banners ||= []).push(ban);
    }
    // a collapsed cart and rubble near the first fight
    this.addBox(1.6, 0.9, 2.6, -3.6, 0.45, -20, this.stoneDark, 0.3);
    this.obstacles.push({ x: -3.6, z: -20, r: 1.3 });
    for (let i = 0; i < 30; i++) {
      const s = 0.2 + r() * 0.5;
      const rb = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), this.stone);
      rb.position.set((r() - 0.5) * 12, s * 0.4, 4 - r() * 95); rb.rotation.set(r() * 3, r() * 3, r() * 3);
      rb.castShadow = rb.receiveShadow = true; this.scene.add(rb);
    }
  }

  makeFlame(x, y, z, size = 0.5, lit = true) {
    const grp = new THREE.Group(); grp.position.set(x, y, z);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.18 * size, 0.7 * size, 8), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.95 }));
    core.position.y = 0.3 * size; grp.add(core);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.32 * size, 1.1 * size, 8), new THREE.MeshBasicMaterial({ color: 0xff6418, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    outer.position.y = 0.45 * size; grp.add(outer);
    const light = new THREE.PointLight(0xff8a3a, lit ? 6 * size : 0, 10 * size + 4, 1.6); light.position.y = 0.6 * size; grp.add(light);
    grp.visible = lit; this.scene.add(grp);
    const f = { grp, core, outer, light, size, lit, base: 6 * size };
    this.flames.push(f);
    return f;
  }
  setFlame(f, on) { f.lit = on; f.grp.visible = on; f.light.intensity = on ? f.base : 0; }

  buildShrines() {
    this.shrineObjs = [];
    for (const s of LAYOUT.shrines) {
      this.addBox(1.2, 0.5, 1.2, s.x, 0.25, s.z, this.stoneDark);
      this.addBox(0.6, 0.9, 0.6, s.x, 0.95, s.z, this.stone);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.25, 0.25, 10), mat(0x3a2c20, { metal: 0.5 })); bowl.position.set(s.x, 1.5, s.z); this.scene.add(bowl);
      const flame = this.makeFlame(s.x, 1.55, s.z, 0.7, s.id === 'start');
      this.obstacles.push({ x: s.x, z: s.z, r: 0.8 });
      this.shrineObjs.push({ ...s, flame, lit: s.id === 'start' });
    }
  }

  buildFogGate() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, op: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vU; uniform float t; uniform float op;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ vec2 p = vU*vec2(6.,4.); float v = n(p+vec2(t*.3,-t*.5))*.5 + n(p*2.1+vec2(-t*.4,t*.2))*.3 + n(p*4.3-t*.6)*.2;
          float edge = smoothstep(0.,.12,vU.x)*smoothstep(1.,.88,vU.x)*smoothstep(1.,.75,vU.y);
          vec3 c = mix(vec3(.55,.5,.45), vec3(1.,.8,.5), v*v);
          gl_FragColor = vec4(c, (0.35 + v*.5) * edge * op); }`,
    });
    this.fogGate = new THREE.Mesh(new THREE.PlaneGeometry(LAYOUT.deckHalfW * 2, 9), m);
    this.fogGate.position.set(0, 4.5, LAYOUT.fogGateZ); this.scene.add(this.fogGate);
    this.fogGate.visible = false;
  }
  setFogGate(on) { this.fogGate.visible = on; this.bossLocked = on; }

  buildParticles() {
    // Falling ash around the camera
    const N = 1400, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 25; pos[i * 3 + 2] = (Math.random() - 0.5) * 60; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ash = new THREE.Points(g, new THREE.PointsMaterial({ map: dot(), color: 0xbdb2a6, size: 0.08, transparent: true, opacity: 0.7, depthWrite: false }));
    this.ash.frustumCulled = false; this.scene.add(this.ash);
    // Rising embers
    const E = 160, ep = new Float32Array(E * 3);
    for (let i = 0; i < E; i++) { ep[i * 3] = (Math.random() - 0.5) * 50; ep[i * 3 + 1] = Math.random() * 18 - 4; ep[i * 3 + 2] = (Math.random() - 0.5) * 50; }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ map: dot(), color: 0xff8a3a, size: 0.14, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.embers.frustumCulled = false; this.scene.add(this.embers);
  }

  update(dt, center) {
    this.time += dt;
    const t = this.time;
    // ash drifts down and sideways, wrapped to a box around the player
    const a = this.ash.geometry.attributes.position, A = a.array;
    for (let i = 0; i < A.length; i += 3) {
      A[i] += (0.6 + Math.sin(t * 0.5 + i) * 0.3) * dt; A[i + 1] -= (0.9 + (i % 7) * 0.08) * dt; A[i + 2] += Math.cos(t * 0.3 + i) * 0.2 * dt;
      if (A[i + 1] < -1) A[i + 1] += 25;
      A[i] = center.x + ((A[i] - center.x + 30) % 60 + 60) % 60 - 30;
      A[i + 2] = center.z + ((A[i + 2] - center.z + 30) % 60 + 60) % 60 - 30;
    }
    a.needsUpdate = true;
    const e = this.embers.geometry.attributes.position, E = e.array;
    for (let i = 0; i < E.length; i += 3) {
      E[i] += Math.sin(t + i) * 0.4 * dt; E[i + 1] += (0.8 + (i % 5) * 0.2) * dt;
      if (E[i + 1] > 16) E[i + 1] = -6;
      E[i] = center.x + ((E[i] - center.x + 25) % 50 + 50) % 50 - 25;
      E[i + 2] = center.z + ((E[i + 2] - center.z + 25) % 50 + 50) % 50 - 25;
    }
    e.needsUpdate = true;
    for (const f of this.flames) if (f.lit) {
      const fl = 0.85 + Math.sin(t * 13 + f.grp.position.x) * 0.08 + Math.sin(t * 23 + f.grp.position.z) * 0.07;
      f.outer.scale.set(1, fl * 1.1, 1); f.core.scale.set(1, fl, 1); f.light.intensity = f.base * fl;
    }
    if (this.banners) for (const b of this.banners) b.rotation.y = Math.sin(t * 1.3 + b.userData.sway) * 0.25;
    if (this.fogGate.visible) { this.fogGate.material.uniforms.t.value = t; const u = this.fogGate.material.uniforms.op; u.value = Math.min(1, u.value + dt); }
    this.sky.position.copy(center);
  }

  // Keep a character on walkable ground
  clamp(p, r = 0.4) {
    const L = LAYOUT, P = L.plaza;
    if (p.z > L.deckEnd) {
      p.x = Math.max(-L.deckHalfW + 0.5 + r, Math.min(L.deckHalfW - 0.5 - r, p.x));
      p.z = Math.min(L.deckStart - 0.5 - r, p.z);
    } else {
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), max = P.r - 1.2 - r;
      if (d > max) {
        // allow the opening onto the causeway
        if (!(dz > 0 && Math.abs(p.x) < L.deckHalfW - 0.5 - r)) { p.x = P.x + dx / d * max; p.z = P.z + dz / d * max; }
      }
    }
    if (this.bossLocked && p.z > L.fogGateZ - 1 - r) p.z = L.fogGateZ - 1 - r;
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 0.0001) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; }
    }
  }
}
