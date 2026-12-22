// Baked sky occlusion for the whole play area.
// At load, the static world is photographed straight down to get the height of everything (deck, walls, arches, roofs).
// From that height map we work out how much open sky each spot can see, and every surface's ambient light
// (the soft fill from the sky, not the sun) is scaled by it. Corners, the foot of walls, the space between buildings
// and anything under an arch or a roof fall into soft shadow, the way bounced light behaves in real places.
import * as THREE from 'three';

export const HF = { tHF: { value: null }, uHF: { value: new THREE.Vector4() }, uHFk: { value: 1 }, tDet: { value: null } };
// fine grain and pitting from a real rock photo, shown up close on every world surface
{
  const t = new THREE.TextureLoader().load('assets/tex/detail_rock.jpg');
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; HF.tDet.value = t;
}

// shader code shared by every lit material that opts in with USE_HFAO
const C = THREE.ShaderChunk;
C.common += `
#ifdef USE_HFAO
  varying vec3 vHfW;
  uniform sampler2D tHF; uniform vec4 uHF; uniform float uHFk;
#endif`;
C.common += `
#ifdef USE_HFGRIME
  uniform sampler2D tDet;
  float hfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hfNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hfHash(i), hfHash(i + vec2(1, 0)), f.x), mix(hfHash(i + vec2(0, 1)), hfHash(i + vec2(1, 1)), f.x), f.y); }
#endif`;
// dirt and moss: gathers where the sky is blocked, at the foot of walls and in the corners of the paving
C.alphamap_fragment += `
#ifdef USE_HFGRIME
  {
    vec3 gN = inverseTransformDirection(normalize(vNormal), viewMatrix);
    {   // close-up grain: two scales of real rock detail, the fine one fading out with distance
      vec3 an = abs(gN); vec2 duv = an.y > .6 ? vHfW.xz : (an.x > an.z ? vHfW.zy : vHfW.xy);
      float dfade = 1. - smoothstep(5., 16., length(vHfW - cameraPosition));
      float grain = (texture2D(tDet, duv * 1.6).r - .5) * dfade + (texture2D(tDet, duv * .43 + .37).r - .5) * .35;
      diffuseColor.rgb *= clamp(1. + grain * .6, .6, 1.4);
    }
    float gFlat = smoothstep(.35, .65, abs(gN.y));
    vec2 gD = normalize(gN.xz + 1e-4) * (1. - gFlat);
    vec2 gUV = (vHfW.xz + gN.xz * .3 - uHF.xy) * uHF.zw;
    if (gUV.x > 0. && gUV.x < 1. && gUV.y > 0. && gUV.y < 1.) {
      vec2 g1 = texture2D(tHF, gUV).rg, g2 = texture2D(tHF, gUV + gD * .9 * uHF.zw).rg;
      if (g2.g < g1.g - .3) g1 = g2;
      float above = vHfW.y - g1.g, occl = 1. - g1.r;
      float nz = hfNoise(vHfW.xz * 1.7 + vHfW.y * .9) * .6 + hfNoise(vHfW.xz * 5.3 - vHfW.y * 2.1) * .4;
      float low = (1. - smoothstep(0., mix(1.5, .5, gFlat), above)) * step(-.4, above);
      float grime = clamp(occl * 3.4 - .12 + (nz - .5) * .8, 0., 1.) * low;
      diffuseColor.rgb *= mix(1., .5, grime);
      float mClump = hfNoise(vHfW.xz * .45 + 7.3) * .7 + nz * .3;                       // moss grows in clumps, not as a tint
      float moss = smoothstep(.55, .8, occl * 1.9 + (mClump - .5) * 1.6) * low * smoothstep(.1, .7, gN.y + (1. - gFlat) * .6);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.5, .68, .3) + vec3(.012, .02, .004), moss * .8);
      // weathering on upright faces: soot and rain streaks running down from the tops, long and vertical
      float vert = 1. - gFlat;
      if (vert > .2) {
        vec2 tH = normalize(vec2(-gN.z, gN.x) + 1e-4);
        float s = dot(vHfW.xz, tH);
        float st = hfNoise(vec2(s * 2.6, vHfW.y * .07)) * .65 + hfNoise(vec2(s * 7.1 + 3., vHfW.y * .2)) * .35;
        float streak = smoothstep(.44, .74, st) * smoothstep(.4, 2.6, above) * vert;
        diffuseColor.rgb *= mix(1., .55, streak * .9);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, .95, .84), streak * .35);
      }
    }
  }
#endif`;
// close-up relief: the same rock detail bends the surface normal near the camera
C.clearcoat_normal_fragment_begin = `
#ifdef USE_HFGRIME
  {
    vec3 wN = inverseTransformDirection(normal, viewMatrix), an = abs(wN);
    float dfade = 1. - smoothstep(4., 14., length(vHfW - cameraPosition));
    if (dfade > 0.) {
      vec3 tu, tv; vec2 duv;
      if (an.y > .6) { duv = vHfW.xz; tu = vec3(1., 0., 0.); tv = vec3(0., 0., 1.); }
      else if (an.x > an.z) { duv = vHfW.zy; tu = vec3(0., 0., 1.); tv = vec3(0., 1., 0.); }
      else { duv = vHfW.xy; tu = vec3(1., 0., 0.); tv = vec3(0., 1., 0.); }
      vec3 dt = texture2D(tDet, duv * 1.6).rgb;
      vec3 off = (tu * (dt.b - .5) + tv * (dt.g - .5)) * 1.5 * dfade;
      normal = normalize(normal + (viewMatrix * vec4(off, 0.)).xyz);
    }
  }
#endif
` + C.clearcoat_normal_fragment_begin;
// characters get a soft rim of sky light on their silhouettes so they read against the dim, busy world
C.emissivemap_fragment += `
#if defined(USE_SKINNING) && defined(STANDARD)
  { float rimF = pow(1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.), 3.2);
    totalEmissiveRadiance += vec3(.62, .58, .54) * rimF * .2 * (.35 + diffuseColor.rgb); }
#endif`;
// leaves, grass and cloth melt away when the camera pushes into them, instead of filling the screen
C.alphatest_fragment = `
#if defined(USE_ALPHATEST) && defined(USE_HFAO)
  diffuseColor.a *= smoothstep(.8, 2.1, length(vHfW - cameraPosition));
#endif
` + C.alphatest_fragment;
C.project_vertex += `
#ifdef USE_HFAO
  vHfW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
C.aomap_fragment += `
#ifdef USE_HFAO
  {
    vec3 hfN = inverseTransformDirection(normal, viewMatrix);
    float hfFlat = smoothstep(.35, .65, abs(hfN.y));        // 1 for floors and ceilings, 0 for walls
    vec2 hfD = normalize(hfN.xz + 1e-4) * (1. - hfFlat);
    vec2 hfUV = (vHfW.xz + hfN.xz * .3 - uHF.xy) * uHF.zw;
    if (hfUV.x > 0. && hfUV.x < 1. && hfUV.y > 0. && hfUV.y < 1.) {
      vec2 hv = texture2D(tHF, hfUV).rg;
      // a wall face: step out from it and keep the lowest sample, which is the ground at its foot
      vec2 h2 = texture2D(tHF, hfUV + hfD * .9 * uHF.zw).rg, h3 = texture2D(tHF, hfUV + hfD * 1.8 * uHF.zw).rg;
      if (h2.g < hv.g - .3) hv = h2; if (h3.g < hv.g - .3) hv = h3;
      float above = vHfW.y - hv.y;
      float vis = mix(1., hv.r, 1. - smoothstep(.2, 3.2, above));       // open-sky view, strongest at ground level
      vis = mix(vis, .32, smoothstep(-.5, -1.8, above) * (1. - smoothstep(-14., -22., above)) * hfFlat);   // under an arch, a roof or the deck
      vis = mix(vis, 1., (1. - hfFlat) * smoothstep(-.5, -1.5, above));   // a wall face whose samples all landed on top of something: leave it lit
      float k = mix(1., vis * vis, uHFk);
      reflectedLight.indirectDiffuse *= k;
      reflectedLight.indirectSpecular *= mix(1., k, .8);
      reflectedLight.directDiffuse *= mix(1., k, .3);   // a little on the sunlight too: grounds things where they meet
    }
  }
#endif`;

export function bakeHFAO(renderer, scene, { region = { x0: -48, x1: 48, z0: -152, z1: 30 }, texel = 0.3, exclude = [] } = {}) {
  const W = Math.round((region.x1 - region.x0) / texel), H = Math.round((region.z1 - region.z0) / texel);
  // 1. heights: render world y from directly above
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
  const cam = new THREE.OrthographicCamera(region.x0, region.x1, -region.z0, -region.z1, 0.1, 400);
  cam.position.set(0, 200, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  // looking down with up = -z: screen x = world x, screen y = -world z
  const hm = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying float vY; void main() { vec4 p = vec4(position, 1.);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      vec4 w = modelMatrix * p; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0., 0., 1.); }',
  });
  const hidden = [];
  for (const r of exclude) if (r && r.visible) { r.visible = false; hidden.push(r); }
  scene.traverse(o => {
    if (!o.visible) return;
    const m = o.material, skip = o.isPoints || o.isSprite || o.isSkinnedMesh || o.isLine ||
      (o.isMesh && (!m || m.transparent || m.alphaTest > 0 || m.isShaderMaterial || o.userData.noHF || (o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters?.radius > 100)));
    if (skip && (o.isMesh || o.isPoints || o.isSprite || o.isLine)) { o.visible = false; hidden.push(o); }
  });
  const oldBg = scene.background, oldFog = scene.fog, oldOv = scene.overrideMaterial, oldTarget = renderer.getRenderTarget(), oldClear = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
  scene.background = null; scene.fog = null; scene.overrideMaterial = hm;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear();
  const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  renderer.render(scene, cam);
  renderer.shadowMap.autoUpdate = sm;
  const raw = new Uint16Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, raw);
  renderer.setRenderTarget(oldTarget); renderer.setClearColor(oldClear, oldA);
  scene.background = oldBg; scene.fog = oldFog; scene.overrideMaterial = oldOv;
  for (const o of hidden) o.visible = true;
  rt.dispose(); hm.dispose();
  // rows come back bottom-up: row 0 is screen bottom = the largest z
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[(H - 1 - y) * W + x] = THREE.DataUtils.fromHalfFloat(raw[(y * W + x) * 4]);
  // now row index grows with z from region.z0

  // 2. sky view from each spot: the highest horizon in 12 directions, out to 6 m
  const vis = new Float32Array(W * H), R = [0.45, 1.0, 1.8, 3.0, 4.5, 6.2].map(r => r / texel), D = 12;
  const dirs = Array.from({ length: D }, (_, i) => [Math.cos(i / D * 6.2832), Math.sin(i / D * 6.2832)]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const h0 = h[y * W + x]; let sum = 0;
    for (const [dx, dy] of dirs) {
      let best = 0;
      for (const r of R) {
        const sx = Math.round(x + dx * r), sy = Math.round(y + dy * r);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) break;
        const t = (h[sy * W + sx] - h0) / (r * texel);
        if (t > best) best = t;
      }
      sum += 1 - best / Math.sqrt(1 + best * best);   // 1 - sin(horizon angle)
    }
    vis[y * W + x] = sum / D;
  }
  // soften (two box passes) so it reads like light, not like a map
  const tmp = new Float32Array(W * H);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += vis[y * W + xx]; n++; } } tmp[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += tmp[yy * W + x]; n++; } } vis[y * W + x] = s / n; }
  }
  const data = new Uint16Array(W * H * 2);
  for (let i = 0; i < W * H; i++) { const v = Math.pow(vis[i], 2.2); data[i * 2] = THREE.DataUtils.toHalfFloat(v); data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(h[i]); }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  HF.tHF.value = tex; HF.uHF.value.set(region.x0, region.z0, 1 / (region.x1 - region.x0), 1 / (region.z1 - region.z0));
  HF.debug = { W, H, vis, h };
  applyHFAO(scene, exclude);
}

// opt every lit material in the scene in (keeps each material's own shader tweaks and program cache key);
// world surfaces also get dirt and moss, characters (under the excluded roots) only the soft shade
export const HFOPT = { grime: true };   // the painted hub keeps its surfaces clean: soft shadow only
export function applyHFAO(root, exclude = []) {
  const chars = new Set(); for (const r of exclude) r && r.traverse(o => chars.add(o));
  const done = new Set();
  root.traverse(o => {
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m || done.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) || m.userData.hf) continue;
      done.add(m); m.userData.hf = true;
      const grime = HFOPT.grime && !m.flatShading && !chars.has(o) && !o.isSkinnedMesh && !m.transparent;
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); Object.assign(sh.uniforms, HF); };
      m.customProgramCacheKey = () => (grime ? 'hfg|' : 'hf|') + key;
      m.defines = { ...(m.defines || {}), USE_HFAO: '', ...(grime ? { USE_HFGRIME: '' } : {}) };
      m.needsUpdate = true;
    }
  });
}
