// The vapour lying on a jet that pulls hard, as a real volume: a ray is followed through the air over the
// jet's back and wings, and the jet's own map (vaporMap.ts) says how high the cloud stands at each spot and
// how much load it takes to form there. It is lit by the sun, shades itself, and ends at the metal.

import * as THREE from 'three';
import type { VaporMap } from './vaporMap';
import type { VaporLight } from './vaporLight';
import { takeDepth, VOLUME_GLSL, volumeUniforms } from './volume';

const VERT = /* glsl */ `
uniform vec3 uMin;
uniform vec3 uMax;
uniform vec3 uEye;
varying vec3 vRel;
varying vec3 vObj;
#include <common>
#include <fog_pars_vertex>
void main() {
  vObj = mix( uMin, uMax, position + 0.5 );
  vRel = mat3( modelMatrix ) * ( vObj - uEye );
  vec4 mvPosition = curveView( viewMatrix * vec4( vRel, 0.0 ) );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz, 1.0 );
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${VOLUME_GLSL}
uniform highp sampler2D uMap;
uniform vec4 uPlace;    // x0, z0, 1 / width, 1 / length of the map
uniform float uMirror;
uniform vec3 uMin;
uniform vec3 uMax;
uniform vec3 uEye;      // the camera and the sun in the jet's frame
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform float uLoad;
uniform float uTrans;
uniform float uShock;
uniform float uSigma;
uniform float uVeil;    // 0: full right up to its top, 1: thinning out upward into nothing
uniform vec2 uPulse;    // how much the load flickers now on the left and on the right
uniform float uTime;
uniform float uSeed;
uniform int uSteps;
uniform float uPixel;   // a pixel's width at one metre
varying vec3 vRel;
varying vec3 vObj;

vec4 mapAt( vec3 p ) {
  return textureLod( uMap, vec2( mix( p.x, abs( p.x ), uMirror ) - uPlace.x, p.z - uPlace.y ) * uPlace.zw, 0.0 );
}
// how high the cloud stands now: it swells as the load grows
float topAt( vec4 m ) { return m.g * ( 0.5 + 0.5 * uLoad + 0.55 * uTrans ); }

// the shock near Mach 1 stands across the wing, swept a little, with a curtain of cloud behind it
float curtain( vec3 p ) {
  float z = p.z - uShock - 0.3 * abs( p.x );
  return uTrans * smoothstep( -0.12, 0.2, z ) * ( 1.0 - smoothstep( 0.8, 3.6, z ) );
}

float densityAt( vec3 p, vec4 m, float lod, bool fine ) {
  float top = topAt( m ), h = p.y - m.r;
  if ( top < 0.012 || h > top * 1.25 || h < - 0.3 ) return 0.0;
  float hn = max( h, 0.0 ) / top;
  // the lumps, drawn out along the flow and running aft with it
  vec3 q = vec3( p.x, p.y * 1.15, ( p.z - uTime * 34.0 ) * 0.3 ) * 0.36 + vec3( uSeed, 0.0, uSeed * 1.7 );
  vec4 w = textureLod( volNoise, q * 0.37 + 0.3, lod );
  q += ( w.gba - 0.5 ) * 0.34;
  vec4 n = textureLod( volNoise, q, lod );
  // forming: first where the air is thinnest, then outward, with a ragged front
  // (it comes and goes: each side flickers by itself, and long soft surges run aft with the air)
  float surge = textureLod( volNoise, vec3( p.x * 0.05 + uSeed, 0.4, ( p.z - uTime * 70.0 ) * 0.045 ), 1.0 ).r - 0.5;
  float load = uLoad + mix( uPulse.x, uPulse.y, smoothstep( -0.8, 0.8, p.x ) ) + surge * ( 0.5 - 0.22 * uLoad ) * smoothstep( 0.0, 0.2, uLoad );
  float form = smoothstep( m.b - 0.08, m.b + 0.36, load + ( n.g - 0.5 ) * 0.1 );
  form = max( form, curtain( p ) );
  if ( form <= 0.0 ) return 0.0;
  // full over the skin, rounding off to its top; it begins as a thin even veil, not as patches
  float body = mix( 0.8, 1.0, form ) - hn * hn * 0.85;
  float f = 0.5, s = 0.5;
  if ( fine ) {
    f = textureLod( volNoise, vec3( q.x * 2.7, q.y * 2.4, q.z * 1.2 ) + ( n.gba - 0.5 ) * 0.14, lod + 1.8 ).g;
    // strands combed out along the flow
    s = textureLod( volNoise, vec3( q.x * 4.2, q.y * 3.2, q.z * 0.3 ) + 0.19, lod + 2.2 ).b;
  }
  float torn = min( m.a, 1.0 );
  float eat = ( ( 0.86 - n.r ) * 1.2 + ( 0.62 - f ) * 0.3 + ( 0.55 - s ) * 0.5 * torn ) * mix( 0.3, 1.2, torn ) * ( 0.5 + 0.6 * hn );
  float d = clamp( ( body - max( eat, -0.1 ) - 0.1 * m.a ) * mix( 1.25, 1.8, torn ), 0.0, 1.0 );
  // (thin rags where it is most torn)
  d = mix( clamp( ( 1.0 - hn * hn ) * 0.5, 0.0, 1.0 ), d, 0.35 + 0.65 * form ) * form;
  // the skin shows through between the strands, and the top thins out into the air
  if ( fine ) d *= mix( 1.0, smoothstep( 0.3, 0.68, s * 0.6 + n.r * 0.4 ), 0.45 );
  float up = 1.0 - min( hn, 1.0 );
  d *= mix( 1.0, up * up * ( 3.0 - 2.0 * up ), uVeil );
  return d * smoothstep( 0.0, 0.14, top ) * ( 1.0 - 0.9 * smoothstep( 0.65, 1.4, m.a ) );
}

void main() {
  vec3 dirW = normalize( vRel ), dir = normalize( vObj - uEye );
  vec3 inv = 1.0 / ( dir + vec3( equal( dir, vec3( 0.0 ) ) ) * 1e-5 );
  vec3 a = ( uMin - uEye ) * inv, b = ( uMax - uEye ) * inv, lo = min( a, b ), hi = max( a, b );
  vec2 uv = gl_FragCoord.xy / volRes;
  float t0 = max( max( lo.x, lo.y ), max( lo.z, 0.0 ) );
  float t1 = min( min( hi.x, hi.y ), min( hi.z, volSceneDist( uv, dirW ) ) );
  if ( t1 <= t0 ) discard;

  float mu = dot( dir, uSun );
  // droplets throw light forward (the glow round the sun) and some of it straight back
  float phase = 0.55 + 0.13 * min( volHG( mu, 0.62 ), 5.0 ) + 0.09 * volHG( mu, -0.3 );
  // the jet shades its own back when the sun is under it
  // (never all of it: sunlight comes in round the edges and is thrown about inside the cloud)
  float lit = 0.22 + 0.78 * smoothstep( -0.3, 0.22, uSun.y );
  float dither = volDither( gl_FragCoord.xy + 7.3 * uSeed );
  // (no finer than the picture can show)
  float least = 0.04 + 1.5 * uPixel * t0;
  float t = t0 + least * dither, T = 1.0, mean = 0.0;
  vec3 col = vec3( 0.0 );
  bool inside = false;
  // (only steps in the cloud count against the budget, not the hops through clear air; fewer steps are longer)
  int n = 0;
  float stride = clamp( 60.0 / float( uSteps ), 1.0, 1.7 );
  // (seen from above, the cloud may reach a little into the skin, so no gap shows beside the body. Seen from below it
  // starts clear of the skin: a wing is thinner than that, and the cloud would show on its underside)
  float sill = mix( -0.3, 0.1, smoothstep( -0.12, 0.02, dir.y ) );
  for ( int i = 0; i < 96; i ++ ) {
    if ( n >= uSteps || t >= t1 || T < 0.02 ) break;
    vec3 p = uEye + dir * t;
    vec4 m = mapAt( p );
    float top = topAt( m ), h = p.y - m.r;
    // clear air over the cloud, or the inside of the jet: on by as much as is surely empty
    float gap = h > top * 1.25 ? h - top * 1.25 : h < sill ? sill - h : top < 0.012 ? 0.12 : -1.0;
    if ( gap >= 0.0 ) {
      t += max( gap / ( abs( dir.y ) + 0.75 ), 0.025 + least * 0.4 );
      inside = false;
      continue;
    }
    // (steps grow along a ray that has gone a long way in thin mist, so it still gets to its end)
    float dt = max( clamp( top * 0.2, 0.035, 0.2 ), least ) * stride * ( 1.0 + 0.05 * stride * max( float( n ) - 8.0, 0.0 ) );
    // (each ray meets the cloud at its own depth in the first step, or the steps would show as rings)
    n ++;
    // (a step stands for the cloud from half a step before it to half a step after, the first from where the cloud
    // begins and the last to where it ends: or its thin parts would be stippled)
    // (and they shorten towards the skin, so that no ray goes through a thin veil in one step)
    dt = min( dt, max( ( t1 - t ) * 0.45, 0.02 ) );
    float len = dt;
    if ( ! inside ) {
      inside = true;
      t += dt * dither * 0.6;
      len = dt * ( dither * 0.6 + 0.5 );
    }
    if ( t + dt >= t1 ) {
      len += t1 - t - 0.5 * dt;
      dt = t1 - t;
    }
    float lod = max( 0.0, log2( max( uPixel * t, 1e-4 ) * 0.36 * 64.0 ) );
    float d = densityAt( p, m, lod, true );
    if ( d > 0.004 ) {
      // the cloud between here and the sun
      float s1 = 0.12 + 0.18 * top, s2 = 0.3 + 0.6 * top;
      vec3 p1 = p + uSun * s1, p2 = p + uSun * s2;
      float od = uSigma * ( densityAt( p1, mapAt( p1 ), lod + 1.0, false ) * ( s1 + s2 ) * 0.5 + densityAt( p2, mapAt( p2 ), lod + 1.5, false ) * s2 * 0.6 );
      // (light that is scattered on and on fills the shade of a cloud this small)
      float sun = ( exp( - od ) * 0.5 + exp( - od * 0.22 ) * 0.5 ) * lit;
      float up = clamp( h / max( top, 0.05 ), 0.0, 1.0 );
      vec3 L = uSunCol * ( sun * phase * 1.18 + 0.07 * lit * ( 1.0 - up ) ) + uAmbCol * mix( 1.15, 1.7, up );
      if ( volFireN > 0 ) L += volFireLight( dirW * t, vec3( 0.0, up * 2.0 - 1.0, 0.0 ), max( top, 0.1 ), uSigma * top * 0.7, dirW );
      float tr = exp( - uSigma * d * max( len, 0.0 ) );
      col += T * ( 1.0 - tr ) * L;
      mean += T * ( 1.0 - tr ) * t;
      T *= tr;
    }
    t += max( dt, 0.002 );
  }
  float alpha = 1.0 - T;
  if ( alpha < 0.004 ) discard;
  col /= alpha;
  mean /= alpha;
  // a shoulder: the brightest tops reach white without burning out
  vec3 over = max( col - 0.78, vec3( 0.0 ) );
  col = min( col, vec3( 0.78 ) ) + 0.24 * ( vec3( 1.0 ) - exp( - over / 0.24 ) );
  #ifdef USE_FOG
    col = mix( col, hazeColor( dirW * mean ), altitudeFogFactor( dirW * mean ) );
  #endif
  gl_FragColor = vec4( col, alpha * volBehindCloud( uv, mean ) );
}
`;

const BOX = new THREE.BoxGeometry(1, 1, 1);

/** the map as a texture (half floats: every graphics card smooths between their cells) */
export function mapTexture(m: VaporMap): THREE.DataTexture {
  const h = new Uint16Array(m.data.length);
  for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(m.data[i]);
  const t = new THREE.DataTexture(h, m.nx, m.nz, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The vapour over one jet's back (or over one tailplane or canard, on its pivot). */
export class VaporCloud {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly sunWorld = new THREE.Vector3(0, 1, 0);
  private inv = new THREE.Matrix4();
  private reach: number;

  /** `tex` is the map's texture: shared by all jets of the model, so it is not disposed with the cloud */
  constructor(map: VaporMap, tex: THREE.Texture, seed: number, private readonly steps: number, private readonly density = 1, veil = 0.3) {
    const w = map.nx * map.cell, l = map.nz * map.cell, half = map.cell / 2;
    const x1 = map.x0 + (map.nx - 1) * map.cell;
    const lo = new THREE.Vector3(map.mirror ? -x1 : map.x0, map.y0 - 0.1, map.z0);
    const hi = new THREE.Vector3(x1, map.y1 + map.most * 0.35, map.z0 + (map.nz - 1) * map.cell);
    this.reach = lo.distanceTo(hi) / 2;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...volumeUniforms(),
        uMap: { value: tex },
        uPlace: { value: new THREE.Vector4(map.x0 - half, map.z0 - half, 1 / w, 1 / l) },
        uMirror: { value: map.mirror ? 1 : 0 },
        uMin: { value: lo },
        uMax: { value: hi },
        uEye: { value: new THREE.Vector3() },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color(1, 1, 1) },
        uAmbCol: { value: new THREE.Color(0.4, 0.45, 0.55) },
        uLoad: { value: 0 },
        uTrans: { value: 0 },
        uShock: { value: 0 },
        uSigma: { value: 4 },
        uVeil: { value: veil },
        uPulse: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uSeed: { value: seed },
        uSteps: { value: steps },
        uPixel: { value: 0.001 },
      },
      transparent: true,
      // (drawn from inside its box, so it is there with the camera in it too; the ray itself stops at the metal)
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: true,
    });
    this.mesh = new THREE.Mesh(BOX, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.name = 'vapor-cloud';
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (r, _s, cam) => {
      takeDepth(r, cam);
      const u = mat.uniforms;
      this.inv.copy(this.mesh.matrixWorld).invert();
      const eye = (u.uEye.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld).applyMatrix4(this.inv);
      (u.uSun.value as THREE.Vector3).copy(this.sunWorld).transformDirection(this.inv);
      const rows = r.getRenderTarget()?.height ?? r.domElement.height;
      const px = 2 / (cam.projectionMatrix.elements[5] * rows);
      u.uPixel.value = px;
      // a jet that is small in the picture needs fewer steps
      const size = this.reach / Math.max(1, eye.length() * px);
      u.uSteps.value = Math.round(this.steps * 1.5 * Math.min(1, Math.max(0.35, size / 260)));
      mat.uniformsNeedUpdate = true;
    };
  }

  /** load and trans 0..1: pulling hard, and near Mach 1; shock is where the shock stands (m aft); left, right: the flicker */
  update(load: number, trans: number, shock: number, light: VaporLight, now: number, left = 0, right = 0): void {
    const u = this.mesh.material.uniforms;
    u.uLoad.value = load;
    u.uTrans.value = trans;
    u.uShock.value = shock;
    u.uTime.value = now % 4096;
    (u.uPulse.value as THREE.Vector2).set(left, right);
    // sheer when it has just formed, whiter at the end of the load, but never a solid blanket
    u.uSigma.value = this.density * (1.8 + 3.2 * Math.max(load, trans * 0.75));
    (u.uSunCol.value as THREE.Color).copy(light.sunCol);
    (u.uAmbCol.value as THREE.Color).copy(light.ambCol);
    this.sunWorld.copy(light.sunDir);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
  }
}
