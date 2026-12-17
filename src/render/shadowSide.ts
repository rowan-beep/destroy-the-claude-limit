// Two corrections for how three.js 0.186 draws the sun's shadows, for the air game only.

import * as THREE from 'three';
import { SHADOW_ONLY } from './layers';

/**
 * The sun's shadow margin: it moves every surface 0.3 m toward the sun (of the 3 km the light looks along; at 1.2 m,
 * wheels and low stores lose their shadow).
 *
 * three.js adds it with the wrong sign when the depth buffer is reversed (renderer.ts) and the shadows are the filtered
 * kind (PCF) the game uses. Surfaces were then moved AWAY from the sun, so whatever hung close UNDER a wing threw its
 * shadow on the top: missiles, tanks and pylons showed as dark bands. The sign is turned round here to make up for it,
 * not in three.js's shader, because the space game draws with that too.
 */
export function sunShadowBias(reversedDepth: boolean): number {
  return reversedDepth ? 0.0001 : -0.0001;
}

/**
 * three.js picks what throws a shadow by the PICTURE camera's layers, not the light's. The jets' simple bodies on the
 * SHADOW_ONLY layer (layers.ts) were so never drawn into the shadows: only weapons, pylons and wheels threw one.
 * With this, the picture's camera sees that layer while the shadows are drawn, and only then.
 */
export function castShadowOnly(r: { shadowMap: object }): void {
  const sm = r.shadowMap as { render(lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void };
  const render = sm.render;
  sm.render = (lights, scene, camera) => {
    const seen = camera.layers.mask;
    camera.layers.enable(SHADOW_ONLY);
    try {
      render.call(sm, lights, scene, camera);
    } finally {
      camera.layers.mask = seen;
    }
  };
}
