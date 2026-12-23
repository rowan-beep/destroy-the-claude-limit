// How a tracer round looks (drawn by combatRenderer.ts, updateTracers): a hot point of light with a soft glow round it and a short tail
// that thins and fades out behind. It is worked out in screen pixels as the distance to the line from the tail to the round, so both ends
// are always round, and a round flying straight away from the eye is a round dot (the old flat strip was cut off square there: a cube).

import * as THREE from 'three';

/** GUESS (by eye): the tail is this much of the round's flight, about one frame of a film camera (s) */
export const TRACER_TAIL = 0.022;
/** GUESS (by eye): the glow's radius round the burning tracer (m); its white-hot middle is about a quarter of that */
export const TRACER_GLOW = 0.17;
/** the glow is never drawn smaller than this radius, in pixels of a 1080-line picture, so distant rounds stay in sight */
export const TRACER_MIN_PX = 3.6;
/** the tracer burns out over the last part of the round's life (s) */
export const TRACER_FADE = 1;

/** Seconds of flight the tail reaches back: never past the muzzle. `port` is the muzzle velocity, `speed` the round's own through the air. */
export const tracerTail = (age: number, port: number, speed: number): number => Math.min(TRACER_TAIL, (Math.max(0, age) * port) / (speed || 1));
/** How brightly it still burns with `life` seconds left, 0..1 */
export const tracerBurn = (life: number): number => Math.min(1, Math.max(0, life / TRACER_FADE));

const VERT = /* glsl */ `
attribute vec3 iStart;
attribute vec3 iEnd;
attribute vec3 iColor;
uniform vec2 view;
varying vec3 vColor;
varying vec3 vP;
varying vec4 vEnds;
varying vec3 vR;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vColor = iColor;
  vec3 a = ( modelViewMatrix * vec4( iStart, 1.0 ) ).xyz;
  vec3 b = ( modelViewMatrix * vec4( iEnd, 1.0 ) ).xyz;
  // the part behind the eye is left out
  const float near = -0.6;
  if ( a.z > near && b.z > near ) {
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    vP = vec3( 0.0 ); vEnds = vec4( 0.0 ); vR = vec3( 1.0 );
  } else {
    if ( a.z > near ) a = mix( b, a, ( near - b.z ) / ( a.z - b.z ) );
    if ( b.z > near ) b = mix( a, b, ( near - a.z ) / ( b.z - a.z ) );
    vec4 ca = projectionMatrix * vec4( a, 1.0 ), cb = projectionMatrix * vec4( b, 1.0 );
    vec2 pa = ca.xy / ca.w * 0.5 * view, pb = cb.xy / cb.w * 0.5 * view;
    float px = projectionMatrix[ 1 ][ 1 ] * 0.5 * view.y, least = ${TRACER_MIN_PX.toFixed(1)} * max( 0.6, view.y / 1080.0 );
    float sa = ${TRACER_GLOW} * px / -a.z, sb = ${TRACER_GLOW} * px / -b.z;
    float ra = max( sa, least ), rb = max( sb, least );
    vec2 d = pb - pa;
    float len = length( d );
    vec2 u = len > 0.01 ? d / len : vec2( 1.0, 0.0 );
    float r = max( ra, rb );
    vec2 q = mix( pa - u * r, pb + u * r, position.x ) + vec2( -u.y, u.x ) * position.y * r;
    vec4 c = position.x > 0.5 ? cb : ca;
    gl_Position = vec4( q / ( 0.5 * view ) * c.w, c.zw );
    vP = vec3( q, 1.0 ) * c.w;
    vEnds = vec4( pa, pb );
    // (drawn larger than it is, a distant round is that much fainter)
    vR = vec3( ra, rb, mix( 0.6, 1.0, min( 1.0, sb / least ) ) );
  }
  #include <logdepthbuf_vertex>
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying vec3 vP;
varying vec4 vEnds;
varying vec3 vR;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vP.xy / vP.z, d = vEnds.zw - vEnds.xy;
  float l2 = dot( d, d ), t = l2 > 1e-4 ? clamp( dot( p - vEnds.xy, d ) / l2, 0.0, 1.0 ) : 1.0;
  // from the tail (0) to the round (1); seen end on there is no tail to see, only the round
  float k = mix( 1.0, t, smoothstep( 0.0, 4.0, sqrt( l2 ) / vR.y ) );
  float r = mix( vR.x, vR.y, t ) * ( 0.35 + 0.65 * k );
  float e = length( p - vEnds.xy - d * t ) / r;
  if ( e >= 1.0 ) discard;
  float s = 1.0 - e * e, tail = k * k;
  float glow = s * s * s * tail, core = exp( -e * e * 14.0 ) * tail;
  // (it covers part of what is behind it as well as adding light, or against a bright sky the orange would wash out to white)
  gl_FragColor = vec4( vColor * ( glow * 0.8 + core * 3.2 ) + vec3( 1.0, 0.85, 0.55 ) * vColor.r * core * core * core * 4.0, vColor.r * min( 0.9, glow * 0.7 + core ) ) * vR.z;
}
`;

export function tracerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { view: { value: new THREE.Vector2(1920, 1080) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
  });
}

const _port = new THREE.Vector4();
/** the picture's size in pixels, before each draw (the mesh's onBeforeRender) */
export function tracerView(this: THREE.Object3D, r: THREE.WebGLRenderer): void {
  r.getCurrentViewport(_port);
  ((this as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.view.value.set(_port.z, _port.w);
}
