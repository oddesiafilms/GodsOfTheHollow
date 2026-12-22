// Wounds that stay where the blade landed. Each one is pinned to the nearest bone, so it moves with the body;
// the character's own material (cloned per enemy) paints a wet gash or a puncture around it.
import * as THREE from 'three';

const MAX = 10;
const BASE = new WeakMap();   // wound material -> the untouched original it was made from

export function enableWounds(model, bones) {
  if (!model || !bones?.length) return null;
  const uW = Array.from({ length: MAX }, () => new THREE.Vector4(0, -999, 0, 0));   // world position, size (0 = unused)
  const uD = Array.from({ length: MAX }, () => new THREE.Vector4(1, 0, 0, 0));      // cut direction, 1 = puncture
  const U = { uW: { value: uW }, uD: { value: uD }, uDis: { value: 0 }, uFlash: { value: 0 } };
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    // always start from the untouched original: soldiers cloned from one model share it
    const src = BASE.get(o.material) || o.material, prev = src.onBeforeCompile, prevKey = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
    const m = o.material = src.clone(); BASE.set(m, src);
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.uW = U.uW; sh.uniforms.uD = U.uD; sh.uniforms.uDis = U.uDis; sh.uniforms.uFlash = U.uFlash;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWoundP;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvWoundP = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform vec4 uW[${MAX}]; uniform vec4 uD[${MAX}]; uniform float uDis, uFlash; varying vec3 vWoundP; float woundAmt = 0., disEdge = 0.;
          float wHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float wNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          {
            float w = 0., core = 0.;
            for (int i = 0; i < ${MAX}; i++) {
              if (uW[i].w <= 0.) continue;
              vec3 dv = vWoundP - uW[i].xyz; vec3 dir = uD[i].xyz;
              float along = dot(dv, dir), across = length(dv - dir * along);
              float n = fract(sin(dot(floor(vWoundP * 90.), vec3(12.9898, 78.233, 37.719))) * 43758.5453) * .6
                      + fract(sin(dot(floor(vWoundP * 30.), vec3(39.34, 11.13, 83.17))) * 24634.634) * .4;
              // a slash is long and thin along the cut, a stab is a round hole
              float d = uD[i].w > .5 ? length(dv) / uW[i].w : length(vec2(along * .28, across * 1.6)) / uW[i].w;
              d += (n - .5) * .45;
              w = max(w, 1. - smoothstep(.55, 1., d)); core = max(core, 1. - smoothstep(.0, .45, d));
            }
            woundAmt = w;
            // burning away to ash: the body is eaten through by a creeping edge of embers
            if (uDis > 0.) {
              float dn = wNoise(vWoundP * 7.) * .65 + wNoise(vWoundP * 19.) * .35;
              if (dn < uDis) discard;
              disEdge = 1. - smoothstep(0., .028, dn - uDis);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.04, .035, .03), smoothstep(.16, 0., dn - uDis) * .95);   // charring ahead of the edge
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.11, .008, .005), vec3(.025, .001, .001), core), w * .93);
          }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .32, .06) * disEdge * 2.4 + vec3(1., .82, .62) * uFlash * .55 * diffuseColor.rgb * 3.;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .22, woundAmt);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0., woundAmt);');
    };
    m.customProgramCacheKey = () => prevKey + '|wounds';
  });
  const list = [], up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  return {
    // pin a wound to the bone nearest the hit
    add(p, dir, weight = 1, stab = false) {
      let best = null, bd = 1e9;
      for (const b of bones) { const d = b.getWorldPosition(tmp).distanceToSquared(p); if (d < bd) { bd = d; best = b; } }
      if (!best) return;
      const cut = stab ? dir.clone() : new THREE.Vector3().crossVectors(dir, up).normalize().add(new THREE.Vector3(0, (Math.random() - 0.5) * 0.8, 0)).normalize();
      best.getWorldQuaternion(q).invert();
      const w = { bone: best, local: best.worldToLocal(p.clone()), dir: cut.applyQuaternion(q), size: stab ? 0.035 + weight * 0.01 : 0.06 + weight * 0.025, stab };
      list.push(w); if (list.length > MAX) list.shift();
    },
    update() {
      for (let i = 0; i < MAX; i++) {
        const w = list[i];
        if (!w) { uW[i].w = 0; continue; }
        w.bone.localToWorld(tmp.copy(w.local)); uW[i].set(tmp.x, tmp.y, tmp.z, w.size);
        w.bone.getWorldQuaternion(q); const d = w.dir.clone().applyQuaternion(q); uD[i].set(d.x, d.y, d.z, w.stab ? 1 : 0);
      }
    },
    count: () => list.length,
    dissolve(v) { U.uDis.value = v; },
    flash(v) { U.uFlash.value = v; },
    clear() { list.length = 0; U.uDis.value = 0; U.uFlash.value = 0; },
  };
}
