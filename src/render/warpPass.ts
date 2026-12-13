// Santa's sleigh warp, on the screen itself: a full-screen pass that bends the whole picture
// while the warp is up (the star streaks and the glow ring of warpFx.ts are in the scene, so
// they are bent with everything else).
//
//  - charging: the picture is sucked in toward the middle, harder as the charge builds
//  - engaging: a shock ripple races out from the centre with a flash, the view kicks wide
//  - warping: tunnel lens (the picture pulled toward the centre and twisted round it), radial
//    motion blur toward the centre whose colours split apart toward the edges (red outside,
//    blue inside), a deep blue vignette
//  - dropping out: the lens snaps back past straight and settles, with a flash and a burst of
//    colour fringes
// REDUCED EFFECTS: only the soft vignette. With the warp off the pass is skipped entirely.

import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { WarpState } from '../aircraft/sleighWarp';

export interface WarpPostParams {
  /** draw the pass at all (false at intensity 0: it is skipped, costing nothing) */
  enabled: boolean;
  /** strength of the tunnel 0..1 */
  k: number;
  /** charge built up 0..1 (charging only) */
  charge: number;
  /** the engage ripple's progress 0..1, or -1 */
  pulse: number;
  /** the drop-out snap's progress 0..1, or -1 */
  snap: number;
  /** REDUCED EFFECTS: the vignette only */
  gentle: boolean;
  /** degrees added to the camera's field of view (0 with REDUCED EFFECTS) */
  fov: number;
}

export const WARP_PULSE_TIME = 0.9;
export const WARP_SNAP_TIME = 0.7;

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** What the warp shows for its state, the time in that state (s) and its intensity 0..1. */
export function warpPostParams(state: WarpState, t: number, intensity: number, reduced: boolean): WarpPostParams {
  const i = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
  const off: WarpPostParams = { enabled: false, k: 0, charge: 0, pulse: -1, snap: -1, gentle: reduced, fov: 0 };
  if (i <= 0) return off;
  const k = i * i * (3 - 2 * i);
  const p: WarpPostParams = { ...off, enabled: true, k };
  let fov = 0;
  if (state === 'charging') {
    p.charge = Math.min(1, t);
    // the view narrows as the charge builds (the jump is about to happen)
    fov = -8 * smooth(0, 1, t);
  } else if (state === 'warping') {
    if (t < WARP_PULSE_TIME) p.pulse = t / WARP_PULSE_TIME;
    // the kick: from the charge's squeeze out past the cruise, then settling on it
    const a = smooth(0, 0.3, t);
    fov = -8 * (1 - a) + 38 * k * a + 16 * a * Math.exp(-2.5 * t);
  } else if (state === 'exiting') {
    if (t < WARP_SNAP_TIME) p.snap = t / WARP_SNAP_TIME;
    // the snap: back in a blink, a little past normal, then normal
    fov = 38 * k * Math.exp(-5 * t) - 7 * Math.sin(Math.PI * Math.min(1, t / 0.45)) * (1 - Math.min(1, t));
  }
  p.fov = reduced ? 0 : fov;
  return p;
}

export const WarpShader = {
  name: 'WarpShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uK: { value: 0 },
    uCharge: { value: 0 },
    uPulse: { value: -1 },
    uSnap: { value: -1 },
    uGentle: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uK;
    uniform float uCharge;
    uniform float uPulse;
    uniform float uSnap;
    uniform float uGentle;
    uniform float uTime;
    uniform float uAspect;
    varying vec2 vUv;
    #define TAPS 10
    void main() {
      vec2 asp = vec2( uAspect, 1.0 );
      vec2 p = ( vUv - 0.5 ) * asp;
      float r = length( p );
      // the corner's radius: the picture's edge
      float rmax = length( 0.5 * asp );
      float rn = r / rmax;
      vec3 col;
      if ( uGentle > 0.5 ) {
        col = texture2D( tDiffuse, vUv ).rgb;
      } else {
        float k = uK;
        // tunnel lens: barrel distortion pulling the picture in toward the centre (the edges show what
        // was further out), partly zoomed back so the corners stay filled
        float barrel = 0.55 * k + 0.35 * uCharge * uCharge;
        float snapK = 0.0;
        if ( uSnap >= 0.0 ) {
          // dropping out: the lens springs back past straight into a pinch, and settles
          snapK = 1.0 - uSnap;
          barrel += -0.45 * exp( -4.0 * uSnap ) * sin( uSnap * 11.0 );
        }
        // the engage ripple: a ring racing out from the centre, bending the picture as it passes
        float ring = 0.0;
        if ( uPulse >= 0.0 ) {
          float d = ( rn - uPulse * 1.35 ) / ( 0.06 + 0.1 * uPulse );
          ring = exp( -d * d ) * ( 1.0 - uPulse );
        }
        float scale = 1.0 / ( 1.0 + max( barrel, 0.0 ) * 0.55 );
        float rs = rn * ( 1.0 + barrel * rn * rn ) * scale + ring * 0.06 * sin( ( rn - uPulse * 1.35 ) * 60.0 );
        // twisted round the centre, more toward the middle
        float twist = ( 0.32 * k + 0.25 * uCharge ) * ( 1.0 - smoothstep( 0.0, 1.0, rn ) ) * sin( uTime * 0.8 + 1.3 );
        float ang = atan( p.y, p.x ) + twist;
        vec2 dir = vec2( cos( ang ), sin( ang ) );
        vec2 uvc = dir * rs * rmax / asp;
        // radial motion blur toward the centre, longer toward the edges; the taps run red (outside) to
        // blue (inside), so the colours split apart where the streaks are long
        float blur = ( 0.2 * k + 0.12 * uCharge + 0.12 * snapK ) * smoothstep( 0.04, 0.75, rn );
        vec3 acc = vec3( 0.0 );
        vec3 wsum = vec3( 0.0 );
        for ( int i = 0; i < TAPS; i++ ) {
          float t = float( i ) / float( TAPS - 1 );
          vec3 w = vec3( 1.0 - t, 1.0 - abs( 2.0 * t - 1.0 ), t ) + 0.15;
          vec2 uvi = uvc * ( 1.0 - blur * t ) + 0.5;
          acc += texture2D( tDiffuse, clamp( uvi, 0.001, 0.999 ) ).rgb * w;
          wsum += w;
        }
        col = acc / wsum;
        // the ripple and the snap flash
        col += vec3( 0.55, 0.8, 1.0 ) * ring * 0.9;
        if ( uSnap >= 0.0 ) col += vec3( 1.0, 0.93, 0.8 ) * pow( snapK, 3.0 ) * 0.45;
        if ( uPulse >= 0.0 ) col += vec3( 0.7, 0.85, 1.0 ) * pow( 1.0 - uPulse, 4.0 ) * 0.35 * exp( -rn * 2.0 );
        // the tunnel: the light gathers toward the point ahead, the walls go dark and blue
        col *= mix( 1.0, 0.3 + 0.8 * exp( -rn * rn * 4.0 ), k );
      }
      // a deep blue vignette closing in
      float vig = ( uGentle > 0.5 ? 0.5 : 0.75 ) * uK;
      float e = smoothstep( 0.25, 1.05, rn );
      col = mix( col, col * vec3( 0.3, 0.4, 0.95 ), e * uK * 0.75 );
      col *= 1.0 - vig * e;
      gl_FragColor = vec4( col, 1.0 );
    }
  `,
};

/** The pass itself (in the renderer's chain, after the bloom). */
export class WarpPass extends ShaderPass {
  constructor() {
    super(WarpShader);
    this.enabled = false;
  }

  /** this frame's warp (off at intensity 0) */
  set(p: WarpPostParams, aspect: number, time: number): void {
    this.enabled = p.enabled;
    if (!p.enabled) return;
    const u = this.uniforms as unknown as typeof WarpShader.uniforms;
    u.uK.value = p.k;
    u.uCharge.value = p.charge;
    u.uPulse.value = p.pulse;
    u.uSnap.value = p.snap;
    u.uGentle.value = p.gentle ? 1 : 0;
    u.uTime.value = time;
    u.uAspect.value = aspect;
  }
}
