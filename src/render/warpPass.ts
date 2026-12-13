// Santa's sleigh warp, on the screen itself: a full-screen pass that bends the whole picture
// while the warp is up (the star streaks and the glow ring of warpFx.ts are in the scene, so
// they are bent with everything else).
//
//  - charging: the picture is sucked in toward the middle and starts to swirl and shake, harder
//    as the charge builds
//  - engaging: the picture is punched in, two shock rings race out from the centre bending it as
//    they pass, with a flash; the view kicks wide
//  - warping: a breathing tunnel lens (the picture pulled toward the centre and twisted round it
//    like a whirlpool), waves of bent space running in toward the point ahead, walls wobbling out
//    of round, radial motion blur whose colours split apart toward the edges (red outside, blue
//    inside), a deep blue vignette
//  - dropping out: a ring collapses in from the edges, the lens snaps back hard past straight and
//    wobbles to rest, with a flash and a burst of colour fringes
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
    fov = -12 * smooth(0, 1, t);
  } else if (state === 'warping') {
    if (t < WARP_PULSE_TIME) p.pulse = t / WARP_PULSE_TIME;
    // the kick: from the charge's squeeze out past the cruise, then settling on it
    const a = smooth(0, 0.3, t);
    fov = -12 * (1 - a) + 44 * k * a + 16 * a * Math.exp(-2.5 * t) + 4 * k * a * Math.sin(t * 2.3);
  } else if (state === 'exiting') {
    if (t < WARP_SNAP_TIME) p.snap = t / WARP_SNAP_TIME;
    // the snap: back in a blink, a little past normal, then normal
    fov = 44 * k * Math.exp(-5 * t) - 9 * Math.sin(Math.PI * Math.min(1, t / 0.45)) * (1 - Math.min(1, t));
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
    // past the picture's edge: mirrored back in (no smeared edge pixels when it bends hard)
    vec2 mirrorUv( vec2 u ) { return 1.0 - abs( 1.0 - mod( u, 2.0 ) ); }
    void main() {
      vec2 asp = vec2( uAspect, 1.0 );
      vec2 p = ( vUv - 0.5 ) * asp;
      // the corner's radius: the picture's edge
      float rmax = length( 0.5 * asp );
      float rn0 = length( p ) / rmax;
      vec3 col;
      if ( uGentle > 0.5 ) {
        col = texture2D( tDiffuse, vUv ).rgb;
      } else {
        float k = uK;
        float c = uCharge;
        float T = uTime;
        // the charge rumbles: the picture shakes harder as it builds, and the engage kick jolts it
        float jolt = c * c * 0.016;
        if ( uPulse >= 0.0 ) jolt += 0.03 * pow( 1.0 - uPulse, 3.0 );
        p += jolt * vec2( sin( T * 61.0 ) + 0.5 * sin( T * 23.0 ), cos( T * 57.0 ) + 0.5 * cos( T * 29.0 ) );
        float rn = length( p ) / rmax;
        float ang = atan( p.y, p.x );

        // tunnel lens: barrel distortion pulling the picture in toward the centre (the edges show what
        // was further out), breathing in and out, partly zoomed back so the middle stays big
        float barrel = 0.85 * k + 0.6 * c * c + 0.22 * k * sin( T * 2.3 );
        float snapK = 0.0;
        if ( uSnap >= 0.0 ) {
          // dropping out: the lens springs back hard past straight into a pinch, and wobbles to rest
          snapK = 1.0 - uSnap;
          barrel += -0.85 * exp( -3.5 * uSnap ) * sin( uSnap * 12.0 );
        }
        // engaging: the picture is punched in, then two shock rings race out bending it as they pass
        float ringW = 0.0;
        float glow = 0.0;
        if ( uPulse >= 0.0 ) {
          float fade = 1.0 - uPulse;
          barrel += 0.9 * fade * fade * fade;
          float x1 = rn - uPulse * 1.45;
          float x2 = rn - uPulse * 1.1;
          float d1 = x1 / ( 0.05 + 0.12 * uPulse );
          float d2 = x2 / ( 0.04 + 0.1 * uPulse );
          float g1 = exp( -d1 * d1 ) * fade;
          float g2 = exp( -d2 * d2 ) * fade;
          ringW += g1 * sin( x1 * 70.0 ) + 0.6 * g2 * sin( x2 * 60.0 );
          // (the rings bend the picture from the start; they only light up once they have spread out)
          glow += ( g1 + 0.5 * g2 ) * smoothstep( 0.05, 0.4, uPulse );
        }
        // dropping out: a ring collapses in from the edges to the centre
        if ( uSnap >= 0.0 ) {
          float x3 = rn - 1.35 * ( 1.0 - uSnap );
          float d3 = x3 / 0.09;
          float g3 = exp( -d3 * d3 ) * snapK;
          ringW += 0.8 * g3 * sin( x3 * 55.0 );
          glow += 0.6 * g3;
        }
        float scale = 1.0 / ( 1.0 + max( barrel, 0.0 ) * 0.35 );
        float rs = rn * ( 1.0 + barrel * rn * rn ) * scale;
        // space itself ripples: waves run in toward the point ahead
        rs += ( 0.06 * k + 0.03 * c ) * smoothstep( 0.03, 0.35, rn ) * sin( rn * 17.0 + T * 7.0 );
        // the tunnel's walls wobble out of round, like jelly
        rs *= 1.0 + ( 0.14 * k + 0.07 * c ) * rn * sin( 3.0 * ang + T * 2.1 ) * sin( T * 1.3 + rn * 4.0 );
        rs *= 1.0 + ( 0.09 * k ) * rn * sin( 2.0 * ang - T * 1.7 );
        rs += 0.2 * ringW;
        // twisted round the centre like a whirlpool, hardest in the middle, with the twist itself rippling
        float vort = ( 1.0 * k + 0.55 * c ) * pow( 1.0 - smoothstep( 0.0, 1.4, rn ), 2.0 ) * ( 0.7 + 0.3 * sin( T * 0.9 ) );
        ang += vort + 0.12 * k * sin( rn * 9.0 - T * 4.0 + 2.0 * ang );
        vec2 uvc = vec2( cos( ang ), sin( ang ) ) * rs * rmax / asp;
        // radial motion blur toward the centre, longer toward the edges; the taps run red (outside) to
        // blue (inside), so the colours split apart where the streaks are long
        float blur = ( 0.17 * k + 0.1 * c + 0.14 * snapK + 0.12 * min( glow, 1.0 ) ) * smoothstep( 0.03, 0.7, rn );
        vec3 acc = vec3( 0.0 );
        vec3 wsum = vec3( 0.0 );
        for ( int i = 0; i < TAPS; i++ ) {
          float t = float( i ) / float( TAPS - 1 );
          vec3 w = vec3( 1.0 - t, 1.0 - abs( 2.0 * t - 1.0 ), t ) + 0.06;
          vec2 uvi = uvc * ( 1.0 - blur * t ) + 0.5;
          acc += texture2D( tDiffuse, mirrorUv( uvi ) ).rgb * w;
          wsum += w;
        }
        col = acc / wsum;
        // the shock rings glow, the snap and the engage flash
        col += vec3( 0.55, 0.8, 1.0 ) * min( glow, 1.0 ) * 0.3;
        if ( uSnap >= 0.0 ) col += vec3( 1.0, 0.93, 0.8 ) * pow( snapK, 3.0 ) * 0.45;
        if ( uPulse >= 0.0 ) col += vec3( 0.7, 0.85, 1.0 ) * pow( 1.0 - uPulse, 4.0 ) * 0.35 * exp( -rn * 2.0 );
        // the tunnel: the light gathers to a point ahead, the walls go dark and blue
        col *= mix( 1.0, 0.3 + 0.8 * exp( -rn * rn * 4.0 ), k );
        col += vec3( 0.55, 0.75, 1.0 ) * k * 0.3 * exp( -rn * rn * 40.0 );
      }
      // a deep blue vignette closing in
      float vig = ( uGentle > 0.5 ? 0.5 : 0.75 ) * uK;
      float e = smoothstep( 0.25, 1.05, rn0 );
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
