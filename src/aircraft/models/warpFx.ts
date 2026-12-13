import * as THREE from 'three';

export interface WarpFx {
  /** add to the scene; follows the camera when update() gets its world position / quaternion */
  group: THREE.Group;
  /** intensity 0..1: 0 invisible, ramps up on engage, 1 while warping, back down on exit */
  update(dt: number, intensity: number, camPos: THREE.Vector3, camQuat: THREE.Quaternion): void;
  /** extra FOV in degrees for the camera at this intensity */
  fovKick(intensity: number): number;
  dispose(): void;
}

const STREAKS = 2200;
const DEPTH = 420; // how far ahead the tunnel reaches (world units)

const STREAK_VERT = /* glsl */ `
attribute vec4 aRand;   // x: angle seed, y: radius seed, z: depth seed, w: colour/size seed
attribute float aEnd;   // 0 = head (near camera), 1 = tail
uniform float uTime;
uniform float uI;
uniform float uDist;    // accumulated travel
varying vec4 vCol;
vec3 palette(float k) {
  if (k < 0.55) return vec3(1.0, 0.93, 0.72);        // white gold
  if (k < 0.70) return vec3(1.0, 0.78, 0.35);        // gold
  if (k < 0.82) return vec3(0.35, 0.95, 1.0);        // cyan
  if (k < 0.92) return vec3(1.0, 0.35, 0.9);         // magenta
  return vec3(0.45, 1.0, 0.6);                       // aurora green
}
void main() {
  float ang = aRand.x * 6.2831853 + uTime * 0.05 * (aRand.w - 0.5);
  // keep a clear hole in the middle, spread outward with a power curve
  float rad = 2.2 + pow(aRand.y, 1.6) * 46.0;
  float speedMul = 0.6 + aRand.w * 0.8;
  float d = mod(aRand.z * ${DEPTH.toFixed(1)} + uDist * speedMul, ${DEPTH.toFixed(1)});
  // d: distance ahead of the camera, the streak flows toward the camera as d shrinks
  d = ${DEPTH.toFixed(1)} - d;
  float dust = step(0.93, fract(aRand.w * 7.31));
  float len = (1.5 + aRand.w * 5.0 + uI * (14.0 + aRand.y * 40.0 * speedMul)) * (1.0 - 0.8 * dust);
  float z = d + aEnd * len;
  vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, -z);
  // gentle spiral sway so the tunnel feels alive
  p.xy += vec2(sin(uTime * 0.7 + z * 0.02), cos(uTime * 0.6 + z * 0.017)) * 1.5 * uI;
  vec3 c = palette(fract(aRand.w * 13.7 + aRand.x));
  float fadeFar = smoothstep(${DEPTH.toFixed(1)}, ${(DEPTH * 0.55).toFixed(1)}, d);
  float fadeNear = smoothstep(0.5, 5.0, d);
  float tail = mix(1.0, 0.0, aEnd);
  float tw = 0.75 + 0.25 * sin(uTime * (3.0 + aRand.y * 6.0) + aRand.x * 40.0);
  float a = fadeFar * fadeNear * tail * tw * uI * (0.55 + 0.7 * dust);
  vCol = vec4(c * (1.0 + dust), a);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const STREAK_FRAG = /* glsl */ `
varying vec4 vCol;
void main() { gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a); }`;

const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const GLOW_FRAG = /* glsl */ `
uniform float uTime;
uniform float uI;
uniform float uAspect;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vUv; p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float pulse = 0.85 + 0.15 * sin(uTime * 5.0) + 0.05 * sin(uTime * 13.0);
  // bright hot ring at the rim of the tunnel, soft core glow
  float ring = exp(-pow((r - (0.55 + 0.25 * (1.0 - uI))) * 3.2, 2.0));
  float core = exp(-r * r * 6.0) * 0.6;
  float vig = smoothstep(0.35, 1.5, r);
  // aurora ribbons: bands that swirl around the axis, stretched along radius
  float t = uTime * 0.35;
  float n = vnoise(vec2(a * 2.2 + t * 2.0 + r * 1.5, r * 3.0 - t * 3.0));
  float n2 = vnoise(vec2(a * 3.7 - t * 1.5, r * 5.0 + t * 4.0));
  float rib = smoothstep(0.45, 0.8, n) * smoothstep(0.2, 0.9, r) * (0.6 + 0.4 * n2);
  vec3 aur = mix(vec3(0.2, 1.0, 0.7), vec3(1.0, 0.3, 0.9), smoothstep(0.3, 0.7, n2));
  aur = mix(aur, vec3(0.3, 0.8, 1.0), 0.5 * sin(a * 3.0 + t) + 0.5) ;
  vec3 col = vec3(1.0, 0.82, 0.45) * (ring * 0.55 + core) * pulse
           + aur * rib * 0.38
           + vec3(0.25, 0.4, 1.0) * vig * 0.18;
  gl_FragColor = vec4(col * uI, 1.0);
}`;

export function createWarpFx(): WarpFx {
  const group = new THREE.Group();
  group.visible = false;
  group.frustumCulled = false;

  // streaks: one LineSegments, all motion in the vertex shader
  const pos = new Float32Array(STREAKS * 2 * 3); // positions unused by the shader but required for the draw count
  const rnd = new Float32Array(STREAKS * 2 * 4);
  const end = new Float32Array(STREAKS * 2);
  let s = 1234567;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < STREAKS; i++) {
    const a = rand(), b = rand(), c = rand(), d = rand();
    for (let k = 0; k < 2; k++) {
      const o = (i * 2 + k);
      rnd[o * 4] = a; rnd[o * 4 + 1] = b; rnd[o * 4 + 2] = c; rnd[o * 4 + 3] = d;
      end[o] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const streakMat = new THREE.ShaderMaterial({
    vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG,
    uniforms: { uTime: { value: 0 }, uI: { value: 0 }, uDist: { value: 0 } },
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const streaks = new THREE.LineSegments(geo, streakMat);
  streaks.frustumCulled = false;
  streaks.renderOrder = 9999;

  // full-screen glow ring + aurora ribbons (clip-space quad, ignores the camera)
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const glowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
    uniforms: { uTime: { value: 0 }, uI: { value: 0 }, uAspect: { value: 1.6 } },
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Mesh(quadGeo, glowMat);
  glow.frustumCulled = false;
  glow.renderOrder = 9998;

  group.add(glow, streaks);

  let time = 0, dist = 0;
  const ease = (x: number) => x * x * (3 - 2 * x);

  return {
    group,
    update(dt, intensity, camPos, camQuat) {
      const i = intensity < 0 ? 0 : intensity > 1 ? 1 : intensity;
      group.visible = i > 0.002;
      if (!group.visible) return;
      if (!(dt > 0)) dt = 0; else if (dt > 0.1) dt = 0.1;
      time += dt;
      dist += dt * (40 + 520 * ease(i)); // streak flow speed ramps with the warp
      group.position.copy(camPos);
      group.quaternion.copy(camQuat);
      streakMat.uniforms.uTime.value = time;
      streakMat.uniforms.uI.value = ease(i);
      streakMat.uniforms.uDist.value = dist;
      glowMat.uniforms.uTime.value = time;
      glowMat.uniforms.uI.value = ease(i);
    },
    fovKick(intensity) {
      const i = intensity < 0 ? 0 : intensity > 1 ? 1 : intensity;
      return 24 * ease(i) * (0.85 + 0.15 * Math.sin(time * 6));
    },
    dispose() {
      geo.dispose(); streakMat.dispose(); quadGeo.dispose(); glowMat.dispose();
    },
  };
}
