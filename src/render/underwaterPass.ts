// Under the water (the Jade sea only): what the view looks like once the camera has gone
// under the surface after a jet that hit the sea, and the fade to black that follows.
//
//  - the picture wobbles a little and turns blue-green, darker toward the edges
//  - shafts of sunlight slant down through the water, converging on the sun overhead (and
//    on the point opposite it when looking down), fainter the deeper the camera is
//  - the whole view fades to black (UNDERWATER.fade), above or below the water
// The distance fog itself is the scene's own (FOG_WATER, set by jadeSea.ts). Off (and
// skipped entirely) while the camera is above the water and nothing is fading.

import * as THREE from 'three';

/** Shared state: the sea writes the camera's depth, the game the player's fade to black. */
export const UNDERWATER = {
  /** how far the camera is under the surface (m); 0 above it */
  depth: 0,
  /** 0 clear .. 1 black */
  fade: 0,
};

/** Is there anything for the pass to do? */
export function underwaterActive(depth: number, fade: number): boolean {
  return depth > 0.01 || fade > 0.001;
}

export const UnderwaterShader = {
  name: 'UnderwaterShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    depth: { value: 0 },
    fade: { value: 0 },
    time: { value: 0 },
    aspect: { value: 1 },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Vector3(1, 1, 1) },
    projInv: { value: new THREE.Matrix4() },
    camRot: { value: new THREE.Matrix3() },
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
    uniform float depth;
    uniform float fade;
    uniform float time;
    uniform float aspect;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform mat4 projInv;
    uniform mat3 camRot;
    varying vec2 vUv;
    void main() {
      vec2 uv = vUv;
      float under = step( 0.01, depth );
      // the water bends the light a little, and it moves
      uv += under * vec2( sin( uv.y * 23.0 + time * 2.1 ) + sin( uv.y * 41.0 - time * 1.3 ) * 0.5, cos( uv.x * 19.0 + time * 1.7 ) ) * 0.0022;
      vec3 c = texture2D( tDiffuse, uv ).rgb;
      if ( under > 0.0 ) {
        // the view ray in the world
        vec4 vp = projInv * vec4( vUv * 2.0 - 1.0, 1.0, 1.0 );
        vec3 rd = normalize( camRot * normalize( vp.xyz / vp.w ) );
        // the sun bent down into the water (Snell: never lower than ~41 degrees from straight down)
        vec3 sh = vec3( sunDir.x, 0.0, sunDir.z );
        float hl = length( sh );
        vec3 s = normalize( vec3( 0.0, 1.0, 0.0 ) * 1.0 + ( hl > 1e-4 ? sh / hl : vec3( 0.0 ) ) * min( hl / 1.333, 0.66 ) );
        float ca = dot( rd, s );
        vec3 b1 = normalize( cross( s, abs( s.y ) < 0.99 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
        vec3 b2 = cross( s, b1 );
        vec3 pp = rd - s * ca;
        float ang = atan( dot( pp, b2 ), dot( pp, b1 ) );
        // streaks of light round that axis, drifting as the waves overhead move
        // (whole-number frequencies only, so they join up all the way round)
        float n = 0.5 + 0.22 * sin( ang * 7.0 + time * 0.35 ) + 0.16 * sin( ang * 13.0 - time * 0.5 + 1.7 ) + 0.12 * sin( ang * 29.0 + time * 0.8 + 0.4 );
        float shafts = pow( n, 3.0 ) * pow( abs( ca ), 2.0 ) * exp( -depth / 35.0 ) * smoothstep( -0.1, 0.4, sunDir.y );
        float lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = mix( c, vec3( lum ) * vec3( 0.35, 0.95, 1.0 ), 0.3 ) * vec3( 0.8, 1.0, 1.0 );
        c += vec3( 0.25, 0.6, 0.58 ) * sunColor * shafts * 0.5;
        vec2 cc = ( vUv - 0.5 ) * vec2( aspect, 1.0 );
        c *= 1.0 - 0.3 * smoothstep( 0.35, 1.1, length( cc ) );
      }
      c *= 1.0 - clamp( fade, 0.0, 1.0 );
      gl_FragColor = vec4( c, 1.0 );
    }
  `,
};
