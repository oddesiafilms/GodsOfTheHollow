// Gods of the Hollow · Stage 1 prototype: The Causeway of Ash
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Input } from './input.js';
import { bakeHFAO, applyHFAO, HFOPT } from './hfao.js';
import { Blood } from './blood.js';
// depth haze: clear air close by, thickening past ~20 m so the far city and hills fall back into the smoke
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
  'float fogD = max( vFogDepth - 34.0, 0.0 ); float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogD * fogD );');
import { World, LAYOUT, loadTerrainData } from './world.js';
import { loadKit } from './kit.js';
import { loadScans } from './scan.js';
import { loadChars } from './chars.js';
import { loadSkins } from './skin.js';
import { loadCreatures } from './creature.js';
import { FX } from './fx.js';
import { Player } from './player.js';
import { Footman, Hound, Warden, Gorgemaw, spawnCorpses } from './enemies.js';
import { Tokens, DIFFICULTY, yawTo, flatDist, angleDiff } from './combat.js';
import { HUD } from './hud.js';
import { CLIPS } from './anims.js';
import { LINES } from './story.js';
import { initAudio, sfx, setTension, setRiver, setWind, playMusic, stopMusic, ambientTick, setFire } from './audio.js';
import { LAYOUT as _L } from './world.js';
import { UI, store } from './ui.js';
import { Story, setObjective } from './story.js';
import { Elderwood } from './elderwood.js';
import { Sanctum, loadProps, WORLDS, getShards, addShard, makePortal, stoneMat } from './sanctum.js';

const Q = new URLSearchParams(location.search);
// which world this page load is: the Hollow Sanctum (the hub) unless a portal sent us elsewhere
const WORLD = Q.get('world') || 'sanctum', HUB = WORLD === 'sanctum';
// a LEVEL is any of the new worlds behind the portals (the causeway keeps its own older wiring)
const LEVELS = { elderwood: Elderwood }, LEVEL = !!LEVELS[WORLD];
if (WORLD !== 'causeway') HFOPT.grime = false;
const ENEMY_TYPES = { Footman, Hound, Warden, Gorgemaw };
// in the hub there is no story to play out yet: a quiet stand-in for Wenna's dialogue
const NO_STORY = { active: false, near: false, npc: null, rig: null, update() { }, camera() { }, talk(l, cb) { if (cb) cb(); }, talkAgain() { } };

class Game {
  constructor() {
    this.canvas = document.getElementById('view');
    this.quality = store.get('goth.quality', 'high');
    this.diffKey = store.get('goth.diff', 'warrior');
    this.diff = DIFFICULTY[this.diffKey];
    // with post-processing on, the screen's own multisampling is never used, so don't pay for it
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.quality !== 'high', powerPreference: 'high-performance' });
    this.touchDevice = matchMedia('(pointer: coarse)').matches;
    this.resScale = 1; this.frameAvg = 16; this.resT = 0;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = this.touchDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 600);
    // soft reflections so armor and steel read as metal instead of black
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    // real light: the photographed overcast sky lights the world (replaces the studio room once it loads)
    new RGBELoader().load('assets/sky/overcast_1k.hdr', t => { t.mapping = THREE.EquirectangularReflectionMapping; this.scene.environment = pm.fromEquirectangular(t).texture; t.dispose(); });
    this.input = new Input(this.canvas);
    this.fx = new FX(this.scene, this.camera);
    this.blood = new Blood(this.scene);
    this.world = HUB ? new Sanctum(this.scene, this.quality) : LEVEL ? new LEVELS[WORLD](this.scene, this.quality) : new World(this.scene, this.quality); this.world.camera = this.camera;
    this.hud = new HUD();
    this.tokens = new Tokens();
    this.player = new Player(this);
    this.story = HUB || LEVEL ? NO_STORY : new Story(this);
    this.enemies = [];
    if (LEVEL) this.buildLevelExtras(); else if (!HUB) this.buildCausewayExtras();
    // the fallen: two lie in front of the feeding hounds, the rest along the causeway and in the courtyard
    if (!HUB && !LEVEL) spawnCorpses(this, [{ x: -2.3, z: -55.8, ry: 1.2 }, { x: 2.5, z: -58.7, ry: -0.6, pose: 1 }, { x: 4.4, z: -15, ry: 2.4 }, { x: -4.6, z: -38 },
      { x: 4.8, z: -71, pose: 2 }, { x: -3.6, z: -88 }, { x: 9, z: -110 }, { x: -11, z: -126, pose: 1 }]);
    // many lamps, few lights: every lit surface pays for every point light, so only the nearest few are real at any time
    this.setupLightPool(this.touchDevice ? 4 : 6);
    if (this.touchDevice && this.world.sun) this.world.sun.shadow.mapSize.set(1024, 1024);
    // soft sky shadow in corners, at wall feet and under arches, baked from the finished level
    try { const t0 = performance.now(); bakeHFAO(this.renderer, this.scene, { ...(HUB ? { region: { x0: -30, x1: 30, z0: -30, z1: 30 }, texel: 0.25 } : LEVEL ? (this.world.hfRegion || { region: { x0: -70, x1: 70, z0: -250, z1: 30 }, texel: 0.4 }) : {}), exclude: [this.player.root, ...this.enemies.map(e => e.root), this.story.npc?.root, this.story.rig?.root].filter(Boolean) }); this.hfaoMs = performance.now() - t0; }
    catch (e) { console.warn('sky shadow bake failed', e); }
    // cut-out leaves, grass and cloth get smooth edges from the multisampling
    this.scene.traverse(o => { const m = o.material; if (m && m.alphaTest > 0) { m.alphaToCoverage = true; m.needsUpdate = true; } });
    this.camYaw = 0; this.camPitch = 0.28; this.camDist = 5.4; this.camLook = new THREE.Vector3(); this.zoomT = 0;
    this.lockTarget = null; this.lockHold = -1; this.timeScale = 1; this.hitstopT = 0; this.slowT = 0;
    this.mode = 'title'; this.bossActive = false; this.bossDefeated = false; this.hints = new Set();
    this.checkpoint = HUB ? { id: 'start' } : LEVEL ? this.world.shrineObjs[0] : LAYOUT.shrines[0];
    this.setupComposer();
    this.applyQuality();
    this.ui = new UI(this);
    this.resize(); addEventListener('resize', () => this.resize());
    this.placeAtCheckpoint(true);
    this.last = performance.now();
    document.getElementById('loading').classList.add('hidden');
    requestAnimationFrame(t => this.loop(t));
    window.game = this;
    // arriving through a portal: straight into play, out of the dark
    if (Q.has('go')) {
      const fade = document.getElementById('fade'); fade.style.transition = 'none'; fade.classList.add('on');
      this.start(true);
      requestAnimationFrame(() => { fade.style.transition = ''; fade.classList.remove('on'); });
      // sound and full screen can only start from a touch: take the first one
      const wake = () => { initAudio(); if (matchMedia('(pointer: coarse)').matches) try { document.documentElement.requestFullscreen?.().catch(() => { }); } catch (e) { } removeEventListener('pointerdown', wake); };
      addEventListener('pointerdown', wake);
    }
  }

  setupLightPool(N) {
    const spots = [];
    this.scene.traverse(o => { if (!o.isPointLight) return; let d = 0, p = o.parent; while (p && p !== this.scene) { d++; p = p.parent; } if (d <= 2) spots.push(o); });
    for (const l of spots) { l.updateMatrixWorld(true); l.userData.wp = l.getWorldPosition(new THREE.Vector3()); }
    for (const l of spots) l.parent.remove(l);   // the lamp keeps flickering in code; a pooled light carries its glow
    this.lightSpots = spots; this.lightPool = []; this.poolT = 0;
    for (let i = 0; i < Math.min(N, spots.length); i++) { const L = new THREE.PointLight(0xffffff, 0, 10, 1.6); this.scene.add(L); this.lightPool.push({ L, src: null, fade: 0 }); }
  }
  updateLightPool(dt) {
    if (!this.lightPool || !this.lightPool.length) return;
    const p = this.mode === 'title' ? this.camera.position : this.player.pos;
    if ((this.poolT -= dt) <= 0) {
      this.poolT = 0.25;
      const want = this.lightSpots.filter(s => s.intensity > 0.01).map(s => ({ s, k: s.userData.wp.distanceTo(p) - s.distance * 0.35 })).sort((a, b) => a.k - b.k).slice(0, this.lightPool.length).map(o => o.s);
      for (const q of this.lightPool) if (q.src && !want.includes(q.src)) q.src = null;
      for (const s of want) if (!this.lightPool.some(q => q.src === s)) { const q = this.lightPool.find(q => !q.src); if (q) { q.src = s; q.fade = 0; } }
    }
    for (const q of this.lightPool) {
      const s = q.src;
      if (s) { q.fade = Math.min(1, q.fade + dt * 2.5); q.L.position.copy(s.userData.wp); q.L.color.copy(s.color); q.L.distance = s.distance; q.L.decay = s.decay; q.L.intensity = s.intensity * q.fade; }
      else q.L.intensity = 0;
    }
  }

  buildCausewayExtras() {
    this.spawnEnemies();
    // the way home: a portal back to the Sanctum at the back of the ferry landing
    this.addHomePortal({ x: 0, z: 17.4, ry: Math.PI }, 3.5); stoneMat().color.set(0x77726c);   // ashen stone, to match this world
  }
  buildLevelExtras() {
    const W = this.world;
    for (const s of W.enemySpawns) { const e = new ENEMY_TYPES[s.type](this, s); W.dressEnemy?.(e); this.enemies.push(e); }
    this.boss = W.makeBoss ? W.makeBoss(this) : null; if (this.boss) this.enemies.push(this.boss);
    this.addHomePortal(W.homePortal, 4);
  }
  addHomePortal(at, light) {
    const pt = this.homePortal = makePortal({ color: [1.0, 0.85, 0.55], kind: 6, open: true, seed: 9 });
    pt.group.position.set(at.x, 0, at.z); pt.group.rotation.y = at.ry; this.scene.add(pt.group);
    const sx = Math.cos(at.ry), sz = -Math.sin(at.ry);   // along the opening
    for (const s of [-1, 1]) this.world.obstacles.push({ x: at.x + sx * s * (pt.W / 2 + pt.PW / 2), z: at.z + sz * s * (pt.W / 2 + pt.PW / 2), r: 0.72 });
    this.homeAt = { x: at.x, z: at.z, sx, sz, nx: Math.sin(at.ry), nz: Math.cos(at.ry) };
    this.homeU = pt.mat.uniforms; pt.light.intensity = light;
  }
  // walk through a portal: fade to black, remember where we came from, load the other world
  travel(id) {
    if (this.traveling) return; this.traveling = true;
    sfx.shrine(); this.player.vel.set(0, 0, 0); this.player.setState('cutscene');
    document.getElementById('fade').classList.add('on');
    store.set('goth.from', WORLD);
    setTimeout(() => { const u = new URL(location.href); u.searchParams.set('world', id); u.searchParams.set('go', '1'); location.href = u.toString(); }, 900);
  }

  spawnEnemies() {
    const S = [
      // the first two: soldiers still keeping watch, one kneeling in prayer
      { T: Footman, x: -1.8, z: -24, yaw: 0, kneel: true },
      { T: Footman, x: 2.6, z: -30, yaw: 0.3, hood: true },
      // the beast that climbed out of the ember river, asleep across the causeway
      { T: Gorgemaw, x: 0, z: -46, yaw: 0 },
      // the hounds that feed on what it leaves
      { T: Hound, x: -2.4, z: -57, yaw: 0 },
      { T: Hound, x: 2.4, z: -60, yaw: 0 },
      { T: Footman, x: 0.2, z: -66, yaw: 0, sergeant: true },
      // last guard before the plaza
      { T: Footman, x: -2.2, z: -84, yaw: 0, hood: true },
      { T: Footman, x: 2.4, z: -87, yaw: 0, kneel: true },
      { T: Hound, x: 0, z: -89, yaw: 0 },
    ];
    for (const s of S) this.enemies.push(new s.T(this, s));
    this.boss = new Warden(this, { x: 0, z: -124, yaw: 0 });
    this.enemies.push(this.boss);
  }

  setupComposer() {
    // multisampled: smooth edges on everything the effects chain draws
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: location.search.includes('nomsaa') ? 0 : this.touchDevice ? 2 : 4 });   // tablets: 2x is nearly as smooth for half the cost
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // contact shadows: ground-truth ambient occlusion darkens wherever things meet (switchable in settings)
    this.gtao = new GTAOPass(this.scene, this.camera, innerWidth, innerHeight);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.5, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.gtao.blendIntensity = 0.85;
    this.composer.addPass(this.gtao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.55, 1.0);   // only things brighter than white bloom: fire, embers
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    // final colour grade, tuned against real photos (see setLook)
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uCon: { value: 1.0 }, uSat: { value: 1.0 }, uBri: { value: 0 }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3(0, 0, 0) }, uVig: { value: 0.25 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uCon, uSat, uBri, uVig; uniform vec3 uGain, uLift; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
          c = (c - .5) * uCon + .5 + uBri;
          c = mix(vec3(dot(c, vec3(.299,.587,.114))), c, uSat);
          c = uLift + c * (uGain - uLift);
          float lum = dot(c, vec3(.299,.587,.114));   // cool shadows, warm highlights
          c *= mix(vec3(.93, .97, 1.06), vec3(1.05, 1.0, .93), smoothstep(.15, .75, lum));
          float v = smoothstep(.95, .3, length(vUv - .5) * 1.25); c *= mix(1. - uVig, 1., v);
          gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }` });
    this.composer.addPass(this.grade);
    // contrast-adaptive sharpening: crisps edges and texture without halos, the last step before the screen
    this.sharpen = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2(1 / 1280, 1 / 800) }, uSharp: { value: 0.7 }, uT: { value: 0 }, uGrain: { value: 0.022 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uSharp, uT, uGrain; varying vec2 vUv;
        float gh(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
        void main(){
          vec3 a = texture2D(tDiffuse, vUv + vec2(0., -uPx.y)).rgb, b = texture2D(tDiffuse, vUv + vec2(-uPx.x, 0.)).rgb, c = texture2D(tDiffuse, vUv).rgb,
               d = texture2D(tDiffuse, vUv + vec2(uPx.x, 0.)).rgb, e = texture2D(tDiffuse, vUv + vec2(0., uPx.y)).rgb;
          vec3 mn = min(min(min(a, b), min(d, e)), c), mx = max(max(max(a, b), max(d, e)), c);
          vec3 amp = sqrt(clamp(min(mn, 1. - mx) / max(mx, vec3(1e-4)), 0., 1.));
          vec3 w = amp * (-1. / mix(8., 4.5, uSharp));
          vec3 o = clamp((c + (a + b + d + e) * w) / (1. + 4. * w), 0., 1.);
          // fine film grain, strongest in the mid-tones, fresh every frame (also breaks up banding in the haze)
          float l = dot(o, vec3(.3, .59, .11)), gr = gh(vUv / uPx + fract(uT * 7.3) * vec2(97., 57.)) - .5;
          o += gr * uGrain * (1. - abs(l - .45) * 1.4);
          gl_FragColor = vec4(clamp(o, 0., 1.), 1.); }` });
    this.composer.addPass(this.sharpen);
    // the look, tuned against real overcast photos with clear air fixed (tools/tune.py)
    this.setLook(this.world.look || {"exposure": 1.1125, "contrast": 0.98, "saturation": 0.87, "hemi": 1.55, "sun": 2.8, "bright": 0.0325, "env": 0.5125, "fogDensity": 0.0047, "haze": 0.3, "mist": 0.18, "shafts": 0.0, "fogL": 1.0, "skyExp": 1.05});
  }
  applyAO() { if (this.gtao) this.gtao.enabled = !!this.ao && this.quality === 'high'; }
  applyQuality() {
    this.applyAO();
    const hi = this.quality === 'high';
    this.setRes();
    this.world.sun.castShadow = hi;
    this.renderer.shadowMap.enabled = hi;
    this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }
  // render resolution: the screen's sharpness times a scale that follows the frame rate
  setRes() {
    const hi = this.quality === 'high';
    const cap = hi ? (this.maxSharp ? 3 : this.touchDevice ? 1.2 : 1.5) : 1;   // Max sharpness: every pixel the screen has
    const dpr = Math.min(devicePixelRatio || 1, cap) * this.resScale;
    this.renderer.setPixelRatio(dpr); this.composer.setPixelRatio(dpr);
    if (this.world?.fallU) this.world.fallU.uPx.value = dpr * innerHeight / 800;
    if (this.blood) this.blood.drops.material.uniforms.uPx.value = dpr * innerHeight / 800;
    if (this.sharpen) this.sharpen.uniforms.uPx.value.set(1 / (innerWidth * dpr), 1 / (innerHeight * dpr));
  }
  adaptRes(frameMs) {
    this.frameAvg += (Math.min(frameMs, 100) - this.frameAvg) * 0.05; this.resT += frameMs / 1000;
    if (this.resT < 1.5 || this.fixedRes) return;
    let s = this.resScale;
    if (this.frameAvg > 20) s = Math.max(0.6, s * 0.9);          // under ~48 fps: draw fewer pixels
    else if (this.frameAvg < 15.5 && this.resT > 4) s = Math.min(1, s * 1.06);   // steady 60: sharpen again
    else return;
    if (Math.abs(s - this.resScale) > 0.01) { this.resScale = s; this.setRes(); this.resize(); }
    this.resT = 0;
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio(); if (this.sharpen) this.sharpen.uniforms.uPx.value.set(1 / (w * pr), 1 / (h * pr));
    const touch = matchMedia('(pointer: coarse)').matches;
    document.getElementById('rotate').classList.toggle('hidden', !(touch && h > w && this.mode !== 'title'));
  }

  restart() {
    this.checkpoint = LEVEL ? this.world.shrineObjs[0] : LAYOUT.shrines[0]; this.bossDefeated = false; this.saidGate = false;
    for (const s of this.world.shrineObjs) if (s.id !== 'start') { s.lit = false; this.world.setFlame(s.flame, false); }
    this.respawn();
  }

  start(arrived = false) {
    initAudio();
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(true); });
    const fade = document.getElementById('fade'); fade.classList.add('on'); setTimeout(() => fade.classList.remove('on'), 60);
    const el = document.documentElement;
    if (matchMedia('(pointer: coarse)').matches) {
      try { el.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch (e) { }
    }
    document.getElementById('title').classList.add('hidden');
    this.hud.show(true);
    const touch = matchMedia('(pointer: coarse)').matches || Q.has('touch');
    document.getElementById('touch').classList.toggle('hidden', !touch);
    this.mode = 'play';
    this.resize();
    if (HUB) return this.hubStart(arrived);
    if (LEVEL) return this.levelStart(arrived);
    if (arrived && store.get('goth.from', '') === 'sanctum') { this.placeAtCheckpoint(true); }
    if (Q.has('boss')) { this.checkpoint = LAYOUT.shrines[1]; this.world.shrineObjs[1].lit = true; this.world.setFlame(this.world.shrineObjs[1].flame, true); this.respawn(); return; }
    // opening: wake on the ferry dock; Wenna explains what has happened and what to do
    const W = LAYOUT.wenna, p = this.player;
    p.yaw = Math.atan2(W.x - p.pos.x, W.z - p.pos.z);
    const begin = () => { setObjective('Cross the Causeway of Ash and reach the capital'); this.hint('move'); };
    if (Q.has('nocap')) { begin(); return; }
    p.setState('cutscene', 'kneelBroken'); p.anim.t = 1.6;
    this.camYaw = p.yaw + Math.PI;
    this.introWake = 1.4;
  }

  hubStart(arrived) {
    const n = getShards().length;
    setObjective(n >= 6 ? 'The crown is whole. The seal is waking' : `Crown Shards ${n} / 6 · Step through a portal`);
    if (!arrived) { this.hud.big('THE HOLLOW SANCTUM', 'Six doors. Six shards. Choose your road.', '', 4); this.hint('move'); }
  }

  pause(on) {
    if (on && this.mode !== 'play') return;
    if (!on && this.mode !== 'paused') return;
    this.mode = on ? 'paused' : 'play';
    if (!on) this.ui.closeAll();
    document.getElementById('pause').classList.toggle('hidden', !on);
    this.last = performance.now();
  }

  hint(key) {
    if (this.hints.has(key)) return; this.hints.add(key);
    const touch = !document.getElementById('touch').classList.contains('hidden');
    const H = {
      move: touch ? 'Left side: move · Right side: drag to look' : 'WASD to move · drag the mouse to look',
      lock: touch ? 'Enemies ahead. Tap LOCK to focus on one. Tap again to switch, hold to let go' : 'Enemies ahead. Press L to lock on. Tap to switch, hold to let go',
      parry: touch ? 'Gold glint on an attack? Tap GUARD to parry' : 'Gold glint on an attack? Tap K to parry',
      riposte: touch ? 'Perfect parry! Tap ATTACK now to riposte' : 'Perfect parry! Attack now to riposte',
      swipe: touch ? 'Swipe up on ATTACK near an enemy to launch them. Swipe down on it to Flip Slam' : 'Q near an enemy to launch them. Z to Flip Slam',
      dodgeSwipe: touch ? 'Swipe the screen to dodge. Swipe forward to roll into a slash' : '',
      vault: touch ? 'Locked on and close: push toward them + DODGE to vault over' : 'Locked on and close: push toward them + Space to vault over',
      broken: touch ? 'Posture broken! ATTACK for a finisher' : 'Posture broken! Attack for a finisher',
      red: 'Red flash: it cannot be parried. Dodge!',
      flame: touch ? 'Half Flame: tap ARTS for Ember Step. Full: hold it for Cinder Cyclone' : 'Half Flame: tap F for Ember Step. Full: hold F for Cinder Cyclone',
      heal: touch ? 'Low on health. Tap HEAL to drink.' : 'Low on health. Press R to drink.',
    };
    this.hud.toast(H[key], 3.4);
  }

  // ---------- events from actors ----------
  hitstop(t) { this.hitstopT = Math.max(this.hitstopT, t); }
  slowmo(scale, dur) { this.timeScale = scale; this.slowT = dur; }
  cinematicZoom(t) { this.zoomT = t; }
  onParry(hit, perfect) {
    const p = this.player.rig.weapon.userData.tip.getWorldPosition(new THREE.Vector3()).lerp(this.player.pos.clone().setY(1.4), 0.5);
    sfx.parry(perfect);
    this.fx.sparkBurst(p, hit.dir.clone().negate(), perfect ? 46 : 26, perfect ? new THREE.Color(1, 0.95, 0.7) : undefined, perfect ? 9 : 7);
    this.fx.flash(p, perfect ? 3.2 : 1.8, perfect ? 0.28 : 0.16);
    this.hitstop(perfect ? 0.12 : 0.07); this.fx.addShake(perfect ? 0.5 : 0.3);
    if (perfect) { this.slowmo(0.35, 0.25); this.hud.moveName('PERFECT PARRY'); setTimeout(() => this.hint('riposte'), 200); }
    if (navigator.vibrate && this.vibrate) try { navigator.vibrate(perfect ? [20, 30, 20] : 20); } catch (e) { }
  }
  onDodged() { }
  onPostureBreak(e) { this.hint('broken'); this.fx.addShake(0.4); }
  onEnemyDeath(e) {
    if (this.lockTarget === e) this.lockTarget = null;
    if (e === this.boss) this.onBossDefeated();
    if (e.isMini) e.felled = true;
  }
  onBossPhase2(b) {
    b.enterPhase2Visuals();
    if (LEVEL) { this.fx.ring(b.pos, 9, 0.8, 0xffa040); this.fx.addShake(1); if (b.look?.phase2) this.hud.say([{ who: b.name.toUpperCase(), text: b.look.phase2, dur: 3.2 }]); setTension(1); return; }
    for (const f of this.world.braziers) this.world.setFlame(f, true);
    this.fx.ring(b.pos, 9, 0.8, 0xff5a1a); this.fx.flash(b.hitPoint(), 6, 0.5, 0xff7a2a); this.fx.addShake(1);
    this.hud.say([{ who: 'THE HOLLOW WARDEN', text: 'The order... stands. No one... crosses.', dur: 3 }]);
    setTension(1);
  }
  onBossDefeated() {
    this.bossDefeated = true; this.bossActive = false; stopMusic(3); setTimeout(() => sfx.felled(true), 900);
    this.slowmo(0.25, 1.4);
    if (LEVEL) {
      const w = WORLDS.find(q => q.id === WORLD);
      setTimeout(() => {
        addShard(WORLD); this.world.setFogGate(false); setTension(0.2);
        this.hud.big(this.boss.name.toUpperCase() + ' FALLS', `The ${w.shard} is yours`, '', 5);
        setObjective('Return to the Sanctum through the portal at the glade');
        this.world.onBossDefeated?.(this);
      }, 1600);
      return;
    }
    setTimeout(() => {
      addShard('causeway');
      this.hud.big('WARDEN FALLEN', 'The Ember Shard is yours', '', 5);
      setObjective('Return to the Sanctum through the portal at the landing');
      this.world.setFogGate(false); setTension(0.2);
      this.hud.say([
        { who: 'WENNA GRAFT', text: 'Three hundred years at his post, and no one ever told him to stand down.', dur: 4 },
        { who: 'WENNA GRAFT', text: 'Did you notice? He faced the bridge, with his back to the city. Like he wasn\'t keeping enemies out. Like he was keeping something in.', dur: 6 },
        { text: 'The Ember Shard is yours. The portal at the ferry landing leads back to the Sanctum.', dur: 6 },
      ]);
    }, 1600);
  }
  onPlayerDeath() {
    this.lockTarget = null;
    setTimeout(() => this.hud.big('YOU FELL', '', 'death', 3), 900);
    setTimeout(() => this.respawn(), 4200);
  }

  placeAtCheckpoint(initial = false) {
    const c = this.checkpoint;
    if (HUB && c.id === 'start') {
      const a = this.world.arrive(Q.has('go') ? store.get('goth.from', '') : '');
      const pos = new THREE.Vector3(a.x, 0, a.z); this.player.reset(pos, a.yaw); this.player.wounds?.clear();
      this.camYaw = a.yaw + Math.PI; this.camPitch = 0.28; this.camLook.copy(pos).setY(1.5); return;
    }
    if (LEVEL && c.id === 'start') {
      const a = this.world.spawn, pos = new THREE.Vector3(a.x, 0, a.z); this.player.reset(pos, a.yaw); this.player.wounds?.clear();
      this.camYaw = a.yaw + Math.PI; this.camPitch = 0.28; this.camLook.copy(pos).setY(1.5); return;
    }
    const pos = c.id === 'start' ? new THREE.Vector3(LAYOUT.spawn.x, 0, LAYOUT.spawn.z) : new THREE.Vector3(c.x - 1.6, 0, c.z - 1.6);
    this.player.reset(pos, Math.PI); this.player.wounds?.clear();
    this.camYaw = 0; this.camPitch = 0.28;
    this.camLook.copy(pos).setY(1.5);
  }
  respawn() {
    this.placeAtCheckpoint();
    this.tokens.clear();
    for (const e of this.enemies) { if ((e === this.boss && this.bossDefeated) || (e.isMini && e.felled)) continue; e.reset(); }
    if (this.mini && this.mini.prevObjective) setObjective(this.mini.prevObjective);
    this.mini = null;
    if (this.bossDefeated && this.boss) { this.boss.state = 'gone'; this.boss.root.visible = false; this.boss.alive = false; }
    this.bossActive = false; this.world.setFogGate(false); this.world.fogGate.material.uniforms.op.value = 0; stopMusic(1.5);
    if (HUB) { this.hubStart(true); this.hud.clearCaptions(); this.lockTarget = null; return; }
    if (LEVEL) { if (!this.bossDefeated) setObjective(this.world.objective); this.hud.clearCaptions(); setTension(0); this.lockTarget = null; return; }
    if (!this.bossDefeated) setObjective('Cross the Causeway of Ash and reach the capital');
    if (!this.bossDefeated) for (const f of this.world.braziers) this.world.setFlame(f, false);
    this.hud.clearCaptions(); setTension(0);
    this.lockTarget = null;
  }

  // ---------- lock-on ----------
  pickTarget(dirSign = 0, anyAngle = false) {
    const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
    const camYawF = Math.atan2(fwd.x, fwd.z);
    let best = null, bestScore = Infinity;
    for (const e of this.enemies) {
      if (!e.alive || e === this.lockTarget || e.state === 'dormant') continue;
      const d = flatDist(e.pos, this.player.pos); if (d > 20) continue;
      const a = angleDiff(camYawF, yawTo(this.camera.position, e.pos));
      if (dirSign && Math.sign(-a) !== dirSign) continue;
      const score = Math.abs(a) * 8 + d;
      if ((anyAngle || Math.abs(a) < 1.3) && score < bestScore) { best = e; bestScore = score; }
    }
    return best;
  }
  nearestEnemy(pos, maxD, yaw, arcDeg) {
    let best = null, bd = maxD;
    for (const e of this.enemies) {
      if (!e.alive || !e.hittable) continue;
      const d = flatDist(e.pos, pos) - e.radius; if (d > bd) continue;
      if (Math.abs(angleDiff(yaw, yawTo(pos, e.pos))) > THREE.MathUtils.degToRad(arcDeg)) continue;
      best = e; bd = d;
    }
    return best;
  }

  // ---------- loop ----------
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const frameMs = now - this.last;
    let dt = Math.min(0.05, frameMs / 1000); this.last = now;
    if (this.frozen) dt = 0;   // test hook: hold the world still between filmed frames
    if (this.mode === 'play') this.adaptRes(frameMs);
    const inp = this.input.poll();
    if (this.mode === 'paused') { if (inp.pressed.pause && !this.ui.anyOpen) this.pause(false); this.render(); return; }
    if (this.mode === 'play' && inp.pressed.pause) { this.pause(true); return; }
    if (this.mode === 'title') { this.titleCam(dt); this.updateLightPool(dt); this.world.update(dt, this.player.pos); this.fx.update(dt); this.render(); return; }

    this.tick(dt, inp);
    this.render();
  }

  // Run the game forward without drawing (used by automated tests): fn(t) may change input each step
  simulate(seconds, fn = null) {
    const dt = 1 / 60;
    for (let t = 0; t < seconds; t += dt) { if (fn) fn(t); const inp = this.input.poll(); this.tick(dt, inp); }
  }

  tick(dt, inp) {
    // time control: hit-stop freezes the fight, slow-mo stretches it
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.timeScale = 1; }
    let sim = dt * this.timeScale;
    if (this.hitstopT > 0) { this.hitstopT -= dt; sim *= 0.03; }

    // the opening: stand up, then Wenna speaks
    if (this.introWake > 0) {
      this.introWake -= dt;
      if (this.introWake <= 0.6 && !this._stood) { this._stood = true; this.player.anim.play(CLIPS.getUp, { blend: 0.2, speed: 0.8 }); setTimeout(() => sfx.unsheath(), 1300); }
      if (this.introWake <= 0) this.story.talk(LINES.opening, () => { setObjective('Cross the Causeway of Ash and reach the capital'); this.hint('move'); });
    }
    this.story.update(dt, inp);
    if (this.story.active) inp = { ...inp, pressed: {}, held: {}, released: {}, move: { x: 0, y: 0 }, cam: { x: 0, y: 0 } };
    this.updateLock(inp);
    if (Q.has('god')) this.player.hp = this.player.maxHp;
    this.player.update(sim, inp);
    for (const e of this.enemies) e.update(sim);
    this.updateTriggers(dt, inp);
    this.world.update(sim, this.player.pos);
    { const p = this.player.pos, d = HUB ? 99 : LEVEL ? (this.world.riverD ? this.world.riverD(p) : 99) : Math.abs(p.z - _L.riverZ(p.x)); setRiver(Math.max(0, 1 - Math.max(0, d - 3) / 18));
      const T = this.world.windT ? this.world.windT.value : 0; setWind(Math.max(0, Math.sin(T * 1.3 + p.x * .08 + p.z * .05))); ambientTick(dt, this.bossActive || (this.mini && this.mini.alive && this.mini.engaged) ? 0 : 1);
      let fd = 99; for (const f of this.world.flames) if (f.lit !== false && f.grp.visible) fd = Math.min(fd, f.grp.position.distanceTo(p)); setFire(Math.max(0, 1 - fd / 9) ** 1.5); }
    this.world.followShadow(this.player.pos); this.updateLightPool(dt);
    this.fx.update(sim); this.blood.update(sim);
    this.updateCamera(dt, inp);
    this.hud.update(dt, this);
  }

  // LOCK: tap to lock on; while locked, tap to switch to the next enemy, hold to let go
  updateLock(inp) {
    if (inp.pressed.lock) {
      if (!this.lockTarget) { this.lockTarget = this.pickTarget(); if (!this.lockTarget) this.camYawSnap = true; this.lockHold = -1; }
      else this.lockHold = 0;
    }
    if (this.lockHold >= 0 && inp.held.lock) {
      this.lockHold += 1 / 60;
      if (this.lockHold > 0.45) { this.lockTarget = null; this.lockHold = -1; this.hud.toast('Lock released', 0.8); }
    }
    if (inp.released.lock && this.lockHold >= 0) {
      this.lockHold = -1;
      const n = this.pickTarget(0, true); if (n) this.lockTarget = n;
    }
    if (this.lockTarget && inp.lockSwipe) { const n = this.pickTarget(inp.lockSwipe); if (n) this.lockTarget = n; }
    const t = this.lockTarget;
    if (t && (!t.alive || flatDist(t.pos, this.player.pos) > 26)) this.lockTarget = null;
  }

  updateTriggers(dt, inp) {
    const p = this.player;
    if (HUB) return this.hubTriggers(dt, inp);
    if (this.homePortal) {   // the way back to the Sanctum
      this.homeU.uT.value += dt;
      const h = this.homeAt, dx = p.pos.x - h.x, dz = p.pos.z - h.z;
      if (p.alive && !this.traveling && Math.abs(dx * h.sx + dz * h.sz) < this.homePortal.W / 2 - 0.25 && Math.abs(dx * h.nx + dz * h.nz) < 0.3) return this.travel('sanctum');
    }
    if (LEVEL) return this.levelTriggers(dt, inp);
    if (p.pos.z < -12) this.hint('lock');
    if (p.pos.z < -33 && !document.getElementById('touch').classList.contains('hidden')) this.hint('dodgeSwipe');
    if (!this.hints.has('parry') && this.enemies.some(e => e.state === 'attack' && !e.isBoss && e.distP() < 4)) this.hint('parry');
    if (this.enemies.some(e => e.tele && e.state === 'attack' && e.distP() < 9)) this.hint('red');
    if (p.flame >= 50) this.hint('flame');
    if (this.hints.has('parry') && !this.hints.has('swipe') && p.pos.z < -45) this.hint('swipe');
    if (this.hints.has('swipe') && !this.hints.has('vault') && p.pos.z < -80) this.hint('vault');
    if (p.hp < p.maxHp * 0.35 && p.flasks > 0) this.hint('heal');
    // shrines
    let near = null;
    for (const s of this.world.shrineObjs) if (flatDist(p.pos, s) < 2.6) near = s;
    if (this.story.active) { /* dialogue owns the screen */ }
    else if (near && p.alive && !this.bossActive) {
      if (!near.lit) { near.lit = true; this.world.setFlame(near.flame, true); sfx.shrine(); this.hud.big('SHRINE KINDLED', near.name, '', 2.6); this.checkpoint = near; }
      this.hud.prompt('REST', 'Rest');
      if (inp.pressed.use) this.rest(near);
    } else if (this.story.near && p.alive && p.state === 'move') {
      this.hud.prompt('TALK', 'Talk');
      if (inp.pressed.use) this.story.talkAgain();
    } else this.hud.prompt(null);
    // boss arena
    if (!this.bossActive && !this.bossDefeated && p.alive && p.pos.z < LAYOUT.fogGateZ - 1.5 && this.boss.state === 'dormant') this.beginBoss();
    if (!this.bossDefeated && !this.saidGate && p.pos.z < -90) { this.saidGate = true; this.hud.say([{ who: 'WENNA GRAFT', text: 'His order was to hold this bridge. No one ever told him to stop.', dur: 3.8 }]); }
  }

  levelTriggers(dt, inp) {
    const p = this.player, W = this.world;
    if (!this.hints.has('parry') && this.enemies.some(e => e.state === 'attack' && !e.isBoss && e.distP() < 4)) this.hint('parry');
    if (this.enemies.some(e => e.tele && e.state === 'attack' && e.distP() < 9)) this.hint('red');
    if (p.flame >= 50) this.hint('flame');
    if (p.hp < p.maxHp * 0.35 && p.flasks > 0) this.hint('heal');
    let near = null;
    for (const s of W.shrineObjs) if (flatDist(p.pos, s) < 2.6) near = s;
    if (near && p.alive && !this.bossActive) {
      if (!near.lit) { near.lit = true; W.setFlame(near.flame, true); sfx.shrine(); this.hud.big('SHRINE KINDLED', near.name, '', 2.6); this.checkpoint = near; }
      this.hud.prompt('REST', 'Rest');
      if (inp.pressed.use) this.rest(near);
    } else this.hud.prompt(null);
    if (this.boss && !this.bossActive && !this.bossDefeated && p.alive && W.inArena(p.pos) && this.boss.state === 'dormant') this.beginBoss();
  }
  levelStart(arrived) {
    const W = this.world;
    setObjective(getShards().includes(WORLD) ? 'The shard is yours. The way home stands at the glade' : W.objective);
    this.hud.big(W.name.toUpperCase(), WORLDS.find(w => w.id === WORLD)?.shard || '', '', 3.6);
    this.hint('move');
  }

  hubTriggers(dt, inp) {
    const p = this.player, W = this.world;
    if (p.alive && !this.traveling) {
      const q = W.portalAt(p.pos);
      if (q && q.open) return this.travel(q.id);
    }
    const n = W.nearPortal(p.pos, 6.5);
    if (n !== this._nearP) {
      this._nearP = n;
      if (n) this.hud.toast(n.open ? `${n.name} · ${getShards().includes(n.id) ? n.shard + ' claimed' : 'Walk through to enter'}` : `${n.name} · The way is not yet open`, 2.6);
    }
    this.hud.prompt(null);
  }

  rest(s) {
    this.checkpoint = s; sfx.shrine();
    this.hud.big('RESTED', 'The road remembers. So do its dead.', '', 2.4);
    const p = this.player; p.hp = p.maxHp; p.flasks = p.maxFlasks; p.st = p.maxSt; p.post = 0; p.wounds?.clear();
    this.tokens.clear();
    for (const e of this.enemies) if (e !== this.boss) e.reset();
    this.fx.emberRise(p.pos, 30);
    // kneel before the flame for a breath, then rise
    if (p.alive && p.state === 'move') {
      p.yaw = Math.atan2(s.x - p.pos.x, s.z - p.pos.z); p.vel.set(0, 0, 0);
      p.setState('cutscene'); p.anim.play(CLIPS.restKneel, { blend: 0.2 });
      setTimeout(() => { if (p.state === 'cutscene' && !this.bossActive) { p.setState('move'); p.anim.stop(0.3); } }, 2100);
    }
  }

  beginBoss() {
    this.bossActive = true; this.world.setFogGate(true); playMusic('music_boss');
    this.lockTarget = null; this.player.setState('cutscene'); this.player.vel.set(0, 0, 0);
    this.introT = 3.4; this.boss.awaken(); setTension(0.8); setObjective('Defeat ' + this.boss.name);
    this.hud.big(this.boss.name.toUpperCase(), this.boss.title, '', 3.2);
  }
  endBossIntro() { if (this.player.state === 'cutscene') { this.player.setState('move'); this.player.anim.stop(0.2); this.lockTarget = this.boss; } }

  // ---------- camera ----------
  titleCam(dt) {
    this.titleT = (this.titleT || 0) + dt;
    if (this.world.titleCam) return this.world.titleCam(this.camera, this.titleT);
    const a = this.titleT * 0.05;
    this.camera.position.set(Math.sin(a) * 9 + 3, 3.2, 6 + Math.cos(a) * 4);
    this.camera.lookAt(0, 1.5, -14);
  }
  updateCamera(dt, inp) {
    if (this.debugCam) { this.camera.position.copy(this.debugCam.p); this.camera.lookAt(this.debugCam.t); return; }
    const p = this.player, t = this.lockTarget;
    if (this.story.active) { this.story.camera(this.camera, this.camLook, dt); return; }
    const intro = this.introT > 0; if (intro) { this.introT -= dt; if (this.introT <= 0) this.endBossIntro(); }
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.cam.y * 0.0035, -0.15, 0.95);
    if (t && !intro) {
      const want = Math.atan2(p.pos.x - t.pos.x, p.pos.z - t.pos.z);
      this.camYaw += angleDiff(this.camYaw, want) * Math.min(1, dt * 6);
      this.camPitch += (0.22 - this.camPitch) * Math.min(1, dt * 2);
    } else {
      this.camYaw -= inp.cam.x * 0.005;
      if (this.camYawSnap) {   // lock with nothing to lock = re-centre the camera behind the player
        const want = p.yaw + Math.PI; this.camYaw += angleDiff(this.camYaw, want) * Math.min(1, dt * 10);
        if (Math.abs(angleDiff(this.camYaw, want)) < 0.02) this.camYawSnap = false;
      }
    }
    let dist = this.bossActive || (this.mini && this.mini.alive) ? 6.8 : 5.4;
    if (this.zoomT > 0) { this.zoomT -= dt; dist *= 0.72; }
    // the beast wakes: swing round behind the player to face it, pulled back to take in its size
    const mi = this.miniIntroT > 0 && this.mini;
    if (mi) {
      this.miniIntroT -= dt; dist = 8.5;
      const want = Math.atan2(p.pos.x - this.mini.pos.x, p.pos.z - this.mini.pos.z);
      let d = want - this.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.camYaw += d * Math.min(1, dt * 4);
      this.camPitch += (0.2 - this.camPitch) * Math.min(1, dt * 3);
    }
    this.camDist += (dist - this.camDist) * Math.min(1, dt * 3);
    const look = p.pos.clone().setY(1.55);
    if (mi) look.lerp(this.mini.pos.clone().setY(2.2), 0.45);
    else if (t && !intro) look.lerp(t.pos.clone().setY(Math.min(2.4, t.rig.height * 0.6)), 0.28);
    if (intro) {
      // orbit the Warden while he rises
      const b = this.boss, u = 1 - this.introT / 3.4;
      const a = -0.9 + u * 1.2;
      const cp = b.pos.clone().add(new THREE.Vector3(Math.sin(a) * 9, 2.2 + u * 1.5, Math.cos(a) * 9));
      this.camera.position.lerp(cp, Math.min(1, dt * 3));
      this.camLook.lerp(b.pos.clone().setY(2.6), Math.min(1, dt * 4));
      this.camera.lookAt(this.camLook);
      return;
    }
    this.camLook.lerp(look, Math.min(1, dt * 10));
    const cp = this.camLook.clone().add(new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
      Math.sin(this.camPitch) * this.camDist + 0.25,
      Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist));
    cp.y = Math.max(0.4, cp.y);
    this.camera.position.copy(cp).add(this.fx.shakeOffset());
    this.camera.lookAt(this.camLook);
  }

  // every knob of the look in one place, so it can be tuned against real photos
  setLook(p = {}) {
    const W = this.world, s = W.skyMat.uniforms, g = this.grade.uniforms, C = (a) => new THREE.Color(a[0], a[1], a[2]);
    if (p.exposure != null) this.renderer.toneMappingExposure = p.exposure;
    if (p.fog) { this.scene.fog.color.copy(C(p.fog)); s.uHaze.value.copy(C(p.fog)); }
    if (p.fogDensity != null) this.scene.fog.density = p.fogDensity;
    if (p.fogL != null) { const c = new THREE.Color(0x75604f).multiplyScalar(p.fogL); this.scene.fog.color.copy(c); s.uHaze.value.copy(c); }
    if (p.mist != null) W.mistMat.uniforms.amt.value = p.mist; if (p.shafts != null && W.shaftMat) W.shaftMat.uniforms.amt.value = p.shafts;
    if (p.sun != null) W.sun.intensity = p.sun; if (p.sunColor) W.sun.color.copy(C(p.sunColor));
    if (p.hemi != null) W.hemi.intensity = p.hemi; if (p.fill != null) W.fill.intensity = p.fill;
    if (p.env != null) this.scene.environmentIntensity = p.env;
    if (p.skyExp != null) s.uExp.value = p.skyExp; if (p.skySat != null) s.uSat.value = p.skySat; if (p.skyTint) s.uTint.value.copy(C(p.skyTint)); if (p.haze != null) s.uHazeAmt.value = p.haze;
    if (p.contrast != null) g.uCon.value = p.contrast; if (p.saturation != null) g.uSat.value = p.saturation; if (p.bright != null) g.uBri.value = p.bright;
    if (p.gain) g.uGain.value.set(...p.gain); if (p.lift) g.uLift.value.set(...p.lift); if (p.vignette != null) g.uVig.value = p.vignette;
    if (p.bloom != null && this.bloom) this.bloom.strength = p.bloom;
    this.look = { ...(this.look || {}), ...p };
  }
  render() { if (this.sharpen) this.sharpen.uniforms.uT.value = performance.now() / 1000; if (this.quality === 'high') this.composer.render(); else this.renderer.render(this.scene, this.camera); }
}

Promise.all(HUB ? [loadChars(), loadSkins(), loadProps()] : LEVEL ? [loadChars(), loadSkins(), loadProps(), loadCreatures({ hound: 'assets/chars/ash_hound.glb' }), ...(LEVELS[WORLD].skins ? [loadSkins(LEVELS[WORLD].skins)] : [])] : [loadTerrainData(), loadKit(), loadScans(), loadChars(), loadSkins(), loadCreatures({ hound: 'assets/chars/ash_hound.glb', gorgemaw: 'assets/chars/gorgemaw.glb' })]).then(() => { try { new Game(); }
catch (e) {
  document.getElementById('loading').textContent = 'Could not start: ' + e.message;
  console.error(e);
} });
