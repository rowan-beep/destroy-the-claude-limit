// The afterburner's flame: a volume of glowing gas, not a shell. For every pixel the shader walks the line
// of sight through the jet and adds up the light on the way, so the flame is bright where there is much of
// it to look through, clear at its edges, and a dazzling disc from right behind.
//
// After film of the real thing (F110, F100 and J79 class engines on the test stand; F-15, F-16, F-35,
// Su-30, F/A-18F and Typhoon taking off at dusk and at night; SR-71 and F-15E by day):
//  - the fire itself burns inside the nozzle; what stands behind the jet is thin glowing gas, a column about
//    as wide as the exit for most of its length, that frays and goes out instead of coming to a point;
//  - shock waves cross in it at even distances (about one exit diameter): a bright spot with a sharp front
//    where they meet, a cone opening out behind it to the edge and closing again on the next one. The jet
//    swells and narrows a little with them; downstream they blur and fade;
//  - its edge, where the gas mixes with the air, is violet;
//  - every engine has a colour of its own (PLUMES);
//  - it lights in stages: a thin streak on the axis first, then the whole width; by day it is faint against
//    the sky, at night the brightest thing there is;
//  - in a hard turn it bends: it leaves along the engine, and the air meeting the jet aslant carries it off.
//    Not by much: how far is what the air's push from the side does to a jet of that thrust (plumeCurve).
//
// The fire inside the nozzle is drawn by the nozzle itself (parts.ts burnerMaterial).

import * as THREE from 'three';

type RGB = readonly [number, number, number];

export interface PlumeLook {
  /** how far aft it can be seen (m) at full burner, low down */
  len: number;
  /** the burning gas, the crossing shocks, and the edge of the jet (linear) */
  flame: RGB;
  cell: RGB;
  edge: RGB;
  /** how much there is of each */
  flameK: number;
  cellK: number;
  edgeK: number;
  /** from one crossing of the shocks to the next, in exit radii */
  cellLen: number;
  /** the lit inside of the nozzle: the petals, the pipe, the fire at its end (linear) */
  lip: RGB;
  pipe: RGB;
  fire: RGB;
  /** it lights up what is near it blue, not orange */
  blue?: boolean;
}

const ORANGE = { lip: [1, 0.27, 0.05], pipe: [1, 0.46, 0.11], fire: [1, 0.82, 0.5] } as const;

/**
 * Each engine's flame. Colours are after film of the jet or of another with the same engine where there was
 * some; numbers are GUESSes by eye against it. (F-22, Rafale and X-15: GUESS, from a few small pictures.)
 */
export const PLUMES = {
  /** F110-GE-129/132 (F-15EX, F-16C): salmon to lilac, the nozzle a blaze of orange */
  f110: { len: 9.5, flame: [1, 0.27, 0.1], cell: [1, 0.36, 0.13], edge: [0.8, 0.26, 0.62], flameK: 1, cellK: 1, edgeK: 1, cellLen: 2.1, ...ORANGE },
  /** F414 (F/A-18E, Gripen E): hardly any flame behind the glowing petals, a pale violet jet full of small shocks */
  f414: { len: 8, flame: [0.8, 0.26, 0.55], cell: [1, 0.36, 0.3], edge: [0.42, 0.26, 1], flameK: 0.55, cellK: 0.95, edgeK: 1.1, cellLen: 1.8, lip: [1, 0.24, 0.06], pipe: [1, 0.42, 0.12], fire: [1, 0.78, 0.5] },
  /** F135 (F-35A): the thickest: pink and violet, long shocks, the nozzle almost white */
  f135: { len: 12, flame: [1, 0.29, 0.24], cell: [1, 0.48, 0.28], edge: [0.66, 0.27, 0.95], flameK: 1.15, cellK: 1, edgeK: 1.3, cellLen: 2.6, lip: [1, 0.3, 0.07], pipe: [1, 0.58, 0.2], fire: [1, 0.9, 0.66] },
  /** F119 (F-22A): short, rose, out of a flat nozzle */
  f119: { len: 8.5, flame: [1, 0.24, 0.13], cell: [1, 0.4, 0.2], edge: [0.8, 0.26, 0.6], flameK: 0.9, cellK: 1, edgeK: 0.9, cellLen: 2.3, lip: [1, 0.2, 0.03], pipe: [0.8, 0.27, 0.05], fire: [0.75, 0.38, 0.12] },
  /** EJ200 (Typhoon): golden */
  ej200: { len: 8.5, flame: [1, 0.27, 0.04], cell: [1, 0.44, 0.1], edge: [0.95, 0.24, 0.3], flameK: 1.15, cellK: 0.9, edgeK: 0.8, cellLen: 2, lip: [1, 0.29, 0.04], pipe: [1, 0.52, 0.12], fire: [1, 0.86, 0.54] },
  /** M88 (Rafale): pale rose */
  m88: { len: 7.5, flame: [1, 0.3, 0.16], cell: [1, 0.46, 0.25], edge: [0.7, 0.28, 0.8], flameK: 0.85, cellK: 1, edgeK: 1, cellLen: 2, ...ORANGE },
  /** AL-41F (Su-35S, Su-57): blue-violet, inside and out, its shocks hardly to be seen */
  al41: { len: 9, flame: [0.3, 0.24, 1], cell: [0.52, 0.42, 1], edge: [0.42, 0.2, 1], flameK: 0.95, cellK: 0.4, edgeK: 0.9, cellLen: 2.2, lip: [0.3, 0.27, 1], pipe: [0.48, 0.5, 1], fire: [0.6, 0.62, 1], blue: true },
  /** WS-10C (J-20): rose-red */
  ws10: { len: 9, flame: [1, 0.2, 0.14], cell: [1, 0.36, 0.25], edge: [0.95, 0.26, 0.5], flameK: 1, cellK: 0.8, edgeK: 0.9, cellLen: 2.1, lip: [1, 0.27, 0.1], pipe: [1, 0.44, 0.24], fire: [1, 0.84, 0.7] },
  /** D-30F6 (MiG-31): two big rose-white fires */
  d30: { len: 11, flame: [1, 0.26, 0.18], cell: [1, 0.46, 0.32], edge: [0.95, 0.24, 0.55], flameK: 1.1, cellK: 0.8, edgeK: 0.9, cellLen: 2.1, lip: [1, 0.3, 0.12], pipe: [1, 0.5, 0.28], fire: [1, 0.86, 0.72] },
  /** J58 (SR-71A): a string of tight golden beads */
  j58: { len: 14, flame: [1, 0.22, 0.04], cell: [1, 0.37, 0.08], edge: [1, 0.2, 0.12], flameK: 0.55, cellK: 1.7, edgeK: 0.7, cellLen: 1.45, ...ORANGE },
  /** XLR99 (X-15): ammonia and oxygen: pale, clean and very bright */
  xlr99: { len: 11, flame: [1, 0.52, 0.24], cell: [1, 0.7, 0.42], edge: [0.9, 0.42, 0.4], flameK: 1.1, cellK: 1, edgeK: 0.7, cellLen: 2.6, ...ORANGE },
} satisfies Record<string, PlumeLook>;

/** the volume the flame is drawn in reaches this many exit radii out from the axis */
const BOUND = 1.75;
/** samples along the line of sight at most, near and far off; and how far apart (exit radii) where fewer do */
const STEPS = 52, STEPS_FAR = 12, STRIDE = 0.15;
/** how bright it looks against a noon sky, and how much more to an eye used to the dark. GUESS */
const DAY = 0.72, NIGHT = 1.5;
/** the most a flame turns by its tip (tangent), whatever the jet does */
const TURN = 0.4;
/** a jet of gas in air from the side: its drag, as a cylinder's. GUESS (published values run from about 1 to 3) */
const DRAG = 1.2;

/**
 * How sharply a flame curves (1/m) in air that crosses it at `cross` m/s. What decides it is the air's push from the
 * side against the momentum of the jet, which is its thrust: there is no load factor at which it starts.
 */
export function plumeCurve(cross: number, rho: number, radius: number, thrust: number): number {
  return (DRAG * 0.5 * rho * cross * cross * 2 * radius) / Math.max(1, thrust);
}

const VERT = /* glsl */ `
uniform float len;
uniform vec2 bend;
varying vec3 vP;
varying vec3 vEye;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  // (in exit radii: the mesh is scaled to the nozzle, and flattened with a flat one)
  // the bent flame lies in a leaning tube, a little wider than a straight one's. All the shader does is in the
  // tube's own frame, slid level by level so that it stands straight (a line of sight stays a straight line)
  vP = vec3( position.xy * ( ${BOUND.toFixed(2)} + 0.125 * length( bend ) ), position.z * len );
  vEye = ( inverse( modelViewMatrix ) * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  vEye.xy -= bend * ( vEye.z / len - 0.125 );
  vec4 mvPosition = modelViewMatrix * vec4( vP.xy + bend * ( position.z - 0.125 ), vP.z, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}
`;

const FRAG = /* glsl */ `
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float len;
uniform vec2 bend;
uniform float ab;
uniform float kick;
uniform float gain;
uniform float time;
uniform float cellLen;
uniform float steps;
uniform float root;
uniform vec3 cFlame;
uniform vec3 cCell;
uniform vec3 cEdge;
varying vec3 vP;
varying vec3 vEye;
#include <common>
#include <logdepthbuf_pars_fragment>
float h3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float vn( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
void main() {
  float B = ${BOUND.toFixed(2)} + 0.125 * length( bend );
  vec3 rd = normalize( vP - vEye );
  // where the line of sight enters and leaves the volume
  float a = dot( rd.xy, rd.xy ), b = dot( vEye.xy, rd.xy ), c = dot( vEye.xy, vEye.xy ) - B * B;
  float t0 = 0.0, t1 = 1e6;
  if ( a > 1e-6 ) {
    float d = b * b - a * c;
    if ( d <= 0.0 ) discard;
    d = sqrt( d );
    t0 = ( - b - d ) / a;
    t1 = ( - b + d ) / a;
  }
  float iz = 1.0 / ( abs( rd.z ) < 1e-5 ? 1e-5 : rd.z );
  float za = - vEye.z * iz, zb = ( len - vEye.z ) * iz;
  t0 = max( max( t0, min( za, zb ) ), 0.0 );
  t1 = min( t1, max( za, zb ) );
  if ( t1 <= t0 ) discard;
  // The far side of the tube is what is drawn, so that the eye may be right beside it or in it. Its depth is that
  // of the place where the line of sight enters: what stands in the flame shows through it, what is before it hides it
  {
    vec3 en = vEye + rd * t0;
    en.xy += bend * ( en.z / len - 0.125 );
    vec4 cl = projectionMatrix * modelViewMatrix * vec4( en, 1.0 );
    #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
      gl_FragDepth = log2( 1.0 + max( cl.w, 1e-4 ) ) * logDepthBufFC * 0.5;
    #elif defined( USE_REVERSED_DEPTH_BUFFER )
      gl_FragDepth = clamp( cl.z / max( cl.w, 1e-4 ), 0.0, 1.0 );
    #else
      gl_FragDepth = clamp( cl.z / max( cl.w, 1e-4 ) * 0.5 + 0.5, 0.0, 1.0 );
    #endif
  }
  float N = clamp( ceil( ( t1 - t0 ) / ${STRIDE} ), 8.0, steps );
  float dt = ( t1 - t0 ) / N;
  // (as long as it is in the world, not in the slid frame)
  float real = length( rd + vec3( bend * ( rd.z / len ), 0.0 ) );
  // (each pixel starts a little further on than the next: grain far too fine to see instead of bands)
  float t = t0 + dt * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float full = smoothstep( 0.05, 0.7, ab );
  float start = mix( 2.6, root, full );
  // (the gas goes the colour of the edge as it cools)
  float cool = max( cFlame.r, cFlame.b ) / max( cEdge.r, cEdge.b );
  vec3 e = vec3( 0.0 );
  for ( int i = 0; i < ${STEPS}; i ++ ) {
    if ( float( i ) >= N ) break;
    vec3 p = vEye + rd * t;
    t += dt;
    float u = p.z / len;
    // the axis: straight out of the nozzle, then over, by bend at the tip
    p.xy -= bend * ( u * u - u + 0.125 );
    float r = length( p.xy );
    // the air tears at it, more and more downstream; what is torn streams aft in long shreds
    float n = vn( vec3( p.xy * 1.5, p.z * 0.42 - time * 17.0 ) );
    float m = vn( vec3( p.xy * 3.6 + 9.0, p.z * 0.8 - time * 26.0 ) );
    float rag = ( n - 0.5 ) * 0.8 + ( m - 0.5 ) * 0.45;
    // the shocks: x runs 0..1 from one crossing to the next, a little shorter each time
    float s = p.z / cellLen * ( 1.0 + 0.25 * u ) + 0.42 + rag * 0.5 * u;
    float x = fract( s );
    float cone = 1.0 - abs( 2.0 * x - 1.0 );
    float fresh = exp( - 2.1 * u ) * ( 1.0 - smoothstep( 0.55, 0.95, u ) );
    // the jet: as wide as the exit, swelling between the crossings, its clean core eaten away from outside
    float R = 1.0 + 0.09 * cone * fresh - 0.1 * u;
    float q = r / R + rag * ( 0.12 + 0.75 * u );
    float out1 = 1.0 - smoothstep( 0.55 - 0.45 * u, 1.04 + 0.1 * u, q );
    float die = ( 1.0 - smoothstep( 0.3, 1.0, u + rag * 0.3 ) );
    die *= die * ( 1.0 - 0.6 * u );
    // the burning gas: a streak on the axis first, then all of it
    float w = mix( 0.3, 1.0, full );
    float flame = ( 1.0 - smoothstep( 0.35 * w, 1.02 * w, q ) ) * exp( - 2.3 * u ) * ( 1.0 - smoothstep( 0.6, 1.0, u ) ) * ( 0.65 + 0.7 * n );
    // the shocks: the sharp-fronted glow behind each crossing, and the thin cones between them
    float soft = 0.12 + 0.3 * u;
    float spot = ( 1.0 - smoothstep( - soft, soft, q - 0.62 * ( 1.0 - x * 1.7 ) ) ) * smoothstep( 0.0, 0.03 + 0.1 * u, x ) * exp( - 2.2 * x );
    float sheet = ( q - 0.2 - 0.74 * cone ) / ( 0.09 + 0.2 * u );
    sheet = exp( - sheet * sheet ) * ( 1.0 - 0.4 * cone );
    float shock = ( spot * 1.25 + sheet * 0.3 ) * fresh * out1 * smoothstep( 0.1, 0.6, ab );
    // the edge
    float k = ( q - 0.93 ) / ( 0.17 + 0.3 * u );
    float edge = ( exp( - k * k ) * 0.5 + out1 * 0.2 ) * die;
    vec3 burning = mix( cFlame, cEdge * cool, smoothstep( 0.25, 0.9, u ) * 0.75 );
    float in0 = smoothstep( 0.0, start, p.z );
    e += burning * in0 * ( flame * ( 0.4 + 0.6 * full ) + flame * kick * 1.6 ) + cCell * shock + cEdge * edge * ( 0.35 + 0.65 * full );
  }
  e *= dt * real * gain;
  // (looked at along the jet it dazzles, but keeps its colour)
  e /= 1.0 + 0.3 * max( e.r, max( e.g, e.b ) );
  gl_FragColor = vec4( e, 1.0 );
}
`;

/** the volume: a short tube, closed at both ends, one long and one across (see VERT) */
let _tube: THREE.BufferGeometry | null = null;
function tube(): THREE.BufferGeometry {
  if (!_tube) {
    _tube = new THREE.CylinderGeometry(1.02, 1.02, 1, 24, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    _tube.deleteAttribute('uv');
    _tube.deleteAttribute('normal');
  }
  return _tube;
}

/** A flame for one nozzle, lying aft along +z from its own origin; `drivePlume` shapes it. `softRoot`: it fades in behind a nozzle you can see deep into. */
export function plumeMesh(look: PlumeLook, softRoot = false): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const c = (v: RGB, k: number) => ({ value: new THREE.Vector3(v[0] * k, v[1] * k, v[2] * k) });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      len: { value: 20 }, bend: { value: new THREE.Vector2() }, ab: { value: 0 }, kick: { value: 0 }, gain: { value: 1 }, time: { value: 0 }, cellLen: { value: look.cellLen }, steps: { value: STEPS }, root: { value: softRoot ? 1.6 : 0.4 },
      cFlame: c(look.flame, 0.32 * look.flameK), cCell: c(look.cell, 0.55 * look.cellK), cEdge: c(look.edge, 0.075 * look.edgeK),
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(tube(), mat);
  mesh.name = 'plume';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return mesh;
}

export interface PlumeState {
  /** burner, 0..1, and the flash of its lighting, 1..0 */
  ab: number;
  kick: number;
  /** the exit's radius now (m), and its width over its height */
  radius: number;
  aspect: number;
  /** 0 at sea level .. 1 at 12 km and above */
  thin: number;
  rocket: boolean;
  time: number;
  /** 0 by day .. 1 on a moonless night */
  dark: number;
  /** near enough to be looked at */
  near: boolean;
  /** how sharply it curves to the right and up (1/m, see plumeCurve); none: straight */
  curveX?: number;
  curveY?: number;
}

/**
 * Shape and drive a flame. In thin air the gas has further to spread before the air stops it: the shocks
 * draw apart, there are fewer of them, and the jet is longer and wider; a rocket's balloons.
 */
export function drivePlume(mesh: THREE.Mesh, look: PlumeLook, s: PlumeState): void {
  mesh.visible = s.ab > 0.01;
  if (!mesh.visible) return;
  const u = (mesh.material as THREE.ShaderMaterial).uniforms;
  const wide = 1 + s.thin * (s.rocket ? 1.3 : 0.14) + (s.rocket ? 0.15 : 0);
  mesh.scale.set(s.radius * s.aspect * wide, (s.radius / s.aspect) * wide, s.radius);
  u.len.value = (look.len * (0.4 + 0.6 * s.ab) * (1 + (s.rocket ? 0.15 : 0.35) * s.thin)) / s.radius;
  u.cellLen.value = look.cellLen * (1 + 0.9 * s.thin) * (0.85 + 0.15 * s.ab);
  // it leaves along the axis and curves evenly from there
  let bx = s.curveX ?? 0, by = s.curveY ?? 0;
  const L = u.len.value * s.radius, k = Math.min(1, TURN / Math.max(1e-6, Math.hypot(bx, by) * L)) * 0.5 * L * L;
  bx *= k;
  by *= k;
  (u.bend.value as THREE.Vector2).set(bx / mesh.scale.x, by / mesh.scale.y);
  u.ab.value = s.ab;
  u.kick.value = s.kick;
  u.gain.value = (DAY + NIGHT * s.dark ** 1.5) * (1 + 0.04 * Math.sin(s.time * 37) + 0.03 * Math.sin(s.time * 61.3));
  u.time.value = s.time;
  u.steps.value = s.near ? STEPS : STEPS_FAR;
}
