// PITCH BLACK nights and night-vision goggles. A moonless, starless night
// on any map, in any mode: the sun, the sky and the haze go out, and the
// naked eye sees only real light sources (engine glow, afterburners, deck
// and runway lights, explosions). Night vision amplifies the faint
// starlight into a dark green, grainy picture; in the cockpit it is the
// round view of the goggle tube, outside the jet it fills the screen.

import * as THREE from 'three';
import { getSoftDotTexture } from './textures';

export const NIGHT = {
  /** the PITCH BLACK weather option */
  dark: false,
  /** the time of day is night: a moon and stars (PITCH BLACK over it puts them out) */
  moon: false,
  /** night-vision goggles on */
  nvg: false,
  /** looking through the goggles from the cockpit (the round tube view) */
  tube: false,
};

/** is it dark enough that lamps are what you see of things: night, or PITCH BLACK */
export const isNight = (): boolean => NIGHT.dark || NIGHT.moon;

/** Shared by every light-point material: how big a lamp far away is on a screen 1080 lines high (px), and whether it pales with distance. */
export const LIGHT_MIN_PX = { value: 2.4 };
const LIGHT_PALE = { value: 1 };
const LIGHT_MATS = new Set<THREE.PointsMaterial>();

/** Per frame: in a pitch-black night the lights are what the eye adapts to, so they burn brighter. */
export function updateLights(): void {
  LIGHT_MIN_PX.value = NIGHT.dark ? 3.4 : NIGHT.moon ? 3 : 2.4;
  LIGHT_PALE.value = isNight() ? 0 : 1;
  const k = NIGHT.dark ? 3 : NIGHT.moon ? 1.6 : 1;
  for (const m of LIGHT_MATS) m.color.setScalar(k);
}

/**
 * Lamps of runways, decks and jets, as the eye has them from far off: each a hard little point, however far away.
 * A point never grows into a ball of light: as soon as the lamp itself is big enough to be seen it fades out, and
 * what is left is the lamp (its glass) and the light it throws on what is round it.
 *  lens: how wide the lamp's glass is (m). minPx: how big the point is, over LIGHT_MIN_PX.
 *  reach: by day and at dusk a lamp pales where a disc this wide (m) would be smaller than its point (0: never).
 */
export function lampPoints(o: { lens: number; minPx?: number; reach?: number }): THREE.PointsMaterial {
  const mat = new THREE.PointsMaterial({
    size: o.lens, sizeAttenuation: true, vertexColors: true, map: getSoftDotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  LIGHT_MATS.add(mat);
  const px = { value: o.minPx ?? 1 }, reach = { value: o.reach ?? 0 };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { lightMinPx: LIGHT_MIN_PX, lightPale: LIGHT_PALE, lampPx: px, lampReach: reach });
    sh.vertexShader =
      'uniform float lightMinPx;\nuniform float lightPale;\nuniform float lampPx;\nuniform float lampReach;\nvarying float vLamp;\n' +
      sh.vertexShader.replace(
        '#include <fog_vertex>',
        `{
  // (scale is half the picture's height)
  float perM = scale * projectionMatrix[ 1 ][ 1 ] / max( - mvPosition.z, 0.01 );
  float dot0 = lightMinPx * lampPx * scale / 540.0;
  dot0 = max( dot0, 1.5 );
  gl_PointSize = dot0;
  vLamp = 1.0 - smoothstep( 0.8, 1.6, size * perM / dot0 );
  if ( lampReach > 0.0 ) vLamp *= mix( 1.0, clamp( lampReach * perM / dot0, 0.0, 1.0 ), lightPale );
}
#include <fog_vertex>`,
      );
    sh.fragmentShader = 'varying float vLamp;\n' + sh.fragmentShader.replace('#include <map_particle_fragment>', '#include <map_particle_fragment>\ndiffuseColor.a *= vLamp;');
  };
  mat.customProgramCacheKey = () => 'lamp-points';
  return mat;
}

export const NightShader = {
  name: 'NightShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    dark: { value: 0 },
    nvg: { value: 0 },
    tube: { value: 0 },
    time: { value: 0 },
    res: { value: new THREE.Vector2(1, 1) },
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
    uniform float dark;
    uniform float nvg;
    uniform float tube;
    uniform float time;
    uniform vec2 res;
    varying vec2 vUv;
    float hash( vec2 p ) {
      p = fract( p * vec2( 123.34, 456.21 ) );
      p += dot( p, p + 45.32 );
      return fract( p.x * p.y );
    }
    void main() {
      vec4 c = texture2D( tDiffuse, vUv );
      if ( nvg > 0.5 ) {
        // the tube's slightly soft picture
        vec2 px = 1.0 / res;
        vec3 s = c.rgb * 0.5;
        s += texture2D( tDiffuse, vUv + vec2( px.x, 0.0 ) ).rgb * 0.125;
        s += texture2D( tDiffuse, vUv - vec2( px.x, 0.0 ) ).rgb * 0.125;
        s += texture2D( tDiffuse, vUv + vec2( 0.0, px.y ) ).rgb * 0.125;
        s += texture2D( tDiffuse, vUv - vec2( 0.0, px.y ) ).rgb * 0.125;
        float lum = dot( s, vec3( 0.3, 0.59, 0.11 ) );
        // light amplification: a moonless night needs a lot of gain, daylight floods the tube
        float L = lum * mix( 2.2, 26.0, dark );
        L = L / ( 1.0 + 0.55 * L );
        // grain: fresh every frame, strongest in the dark parts
        float g = hash( floor( vUv * res / 1.6 ) + fract( time * 7.13 ) * 311.0 ) - 0.5;
        float g2 = hash( floor( vUv * res / 3.2 ) + fract( time * 3.71 ) * 173.0 ) - 0.5;
        L += ( g * 0.2 + g2 * 0.1 ) * ( 0.35 + 0.65 * ( 1.0 - clamp( L, 0.0, 1.0 ) ) );
        L = max( L, 0.0 );
        // dark green phosphor, washing toward pale green where it saturates
        vec3 col = vec3( 0.16, 0.38, 0.17 ) * L * 1.25;
        col = mix( col, vec3( 0.55, 0.78, 0.52 ), smoothstep( 0.75, 1.3, L ) * 0.6 );
        // scan of the tube: faint horizontal banding
        col *= 0.96 + 0.04 * sin( vUv.y * res.y * 1.4 + time * 30.0 );
        vec2 d = ( vUv - 0.5 ) * vec2( res.x / res.y, 1.0 );
        float r = length( d );
        if ( tube > 0.5 ) {
          // through the goggles: one round field of view, black around it
          col *= 1.0 - smoothstep( 0.4, 0.49, r );
          col *= 1.0 - 0.35 * smoothstep( 0.2, 0.45, r );
        } else {
          col *= 1.0 - 0.45 * smoothstep( 0.35, 0.95, r );
        }
        c.rgb = col;
      } else if ( dark > 0.5 ) {
        // the naked eye in a moonless night: only light sources show
        // (the lit scene is near black already; anything brighter than that is a light)
        // (by its brightest colour: cut one by one, a warm glow would end in a yellow and then a red ring;
        // and it comes in softly, or a light's edge on what it lights would look cut out)
        float top = max( c.r, max( c.g, c.b ) ), lit = max( top - 0.022, 0.0 );
        c.rgb *= 0.03 + 1.1 * lit * lit / ( ( lit + 0.07 ) * max( top, 0.001 ) );
      }
      gl_FragColor = c;
    }
  `,
};
