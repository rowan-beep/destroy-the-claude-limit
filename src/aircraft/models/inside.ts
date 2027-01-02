// The inside of a jet's skin.
//
// Most parts are thin sheets drawn from one side only (the other side is dropped, which is fast). Where such
// a sheet can be seen from behind - through a slot, over a canopy bow, past an open petal - nothing was
// drawn there, and the sky showed through the jet. Here the back of every such sheet gets a plain dark coat:
// no textures, no sun, only the light of sky and ground, so it costs next to nothing.

import * as THREE from 'three';

/** Backs closer to the eye than this (m) are not drawn: 0 outside; in the cockpit the pilot sits inside the skin. */
export const INSIDE_NEAR = { value: 0 };

/** how much of its own colour a part keeps on its back. GUESS: by eye, bare primed metal in shade */
const COAT = 0.5, COAT_MAX = 0.12;

/** how far the backs are pushed behind the fronts, square to the skin (m). GUESS: more than any sheet with its lining is thick */
const PUSH = 0.03;

/** Parts that are meant to be seen from one side only: set this in the material's userData. */
export const ONE_SIDED = 'oneSided';

const coated = (m: THREE.Material): boolean =>
  ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshLambertMaterial).isMeshLambertMaterial) &&
  m.side === THREE.FrontSide && !m.transparent && m.blending === THREE.NormalBlending && !m.userData[ONE_SIDED];

function coat(m: THREE.Material): void {
  const before = m.onBeforeCompile, key = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey.bind(m) : () => before.toString();
  m.side = THREE.DoubleSide;
  // (its shadow stays the one it had)
  m.shadowSide ??= THREE.BackSide;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.insideNear = INSIDE_NEAR;
    // what faces away from the eye is pushed back along the line of sight (on the screen it stays where it is):
    // at a thin edge the back would otherwise shimmer through the front
    sh.vertexShader = sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        float away = dot( normalize( transformedNormal ), normalize( mvPosition.xyz ) );
        mvPosition.xyz *= 1.0 + ${PUSH.toFixed(3)} * smoothstep( 0.0, 0.01, away ) / max( away, 0.25 ) / max( length( mvPosition.xyz ), 0.5 );
        gl_Position = projectionMatrix * mvPosition;
      }`,
    );
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float insideNear;\nvoid main() {').replace(
      '#include <logdepthbuf_fragment>',
      `#include <logdepthbuf_fragment>
      if ( ! gl_FrontFacing ) {
        if ( 1.0 / gl_FragCoord.w < insideNear ) discard;
        vec3 back = diffuse;
        #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
          back *= vColor.rgb;
        #endif
        back = min( back * ${COAT.toFixed(2)}, vec3( ${COAT_MAX.toFixed(2)} ) );
        #if NUM_HEMI_LIGHTS > 0
          // (as bright as the sky and the ground make it, without the sky's blue: in there it comes off other walls)
          back *= RECIPROCAL_PI * 0.5 * dot( hemisphereLights[ 0 ].skyColor + hemisphereLights[ 0 ].groundColor, vec3( 0.2126, 0.7152, 0.0722 ) );
        #else
          back *= 0.1;
        #endif
        gl_FragColor = vec4( back, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        return;
      }`,
    );
  };
  m.customProgramCacheKey = () => key() + '|inside-v1';
  m.userData.inside = true;
}

/** Coat the back of every one-sided part under `root`. */
export function coatInsides(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (coated(m)) coat(m);
  });
}
