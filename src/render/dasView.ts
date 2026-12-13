// The F-35A's see-through view (the DAS, the six cameras round the jet, put on the helmet): in the
// cockpit, wherever the pilot looks, the middle of the view shows the world straight through the
// cockpit and the airframe, and the cockpit is still there round the edges.
//
// How: the cockpit is drawn over the world in its own pass (cockpitView.ts). While the view is on,
// the jet's own outside model (nose, intakes, wings, tail) is drawn in that pass too, from stand-ins
// that share its geometry and materials, and the real model is moved to a layer the world camera does
// not draw. The pass then starts with a mask: a full-screen quad that writes the nearest depth inside
// a circle in the middle of the screen (fading out through a dithered ring), so nothing in the pass is
// drawn there and the world shows through.

import * as THREE from 'three';
import { SHADOW_ONLY } from './layers';

/** the see-through circle: fully clear inside r0, the cockpit fully back from r1 (in half screen heights) */
export const DAS_R0 = 0.55;
export const DAS_R1 = 0.67;
/** Is the see-through view on? Only in the F-35A (the only jet with DAS), and while the pilot is alive. */
export function seeThroughOn(type: string, on: boolean, alive: boolean): boolean {
  return on && alive && type === 'F35A';
}

/**
 * the layer the real outside model waits on while its stand-ins are drawn in the cockpit pass: the
 * shadow-only layer, so the jet still casts its shadow on the ground
 */
export const DAS_HIDDEN_LAYER = SHADOW_ONLY;

/**
 * How much of the pixel at `d` (its distance from the screen centre in half screen heights) is
 * see-through: 1 inside the circle, 0 outside the ring, a smooth step between.
 */
export function dasClear(d: number, r0 = DAS_R0, r1 = DAS_R1): number {
  if (d <= r0) return 1;
  if (d >= r1) return 0;
  const t = (d - r0) / (r1 - r0);
  return 1 - t * t * (3 - 2 * t);
}

/** The 4x4 ordered-dither threshold (0..1) for a pixel: the fading ring's pattern. */
export function bayer4(x: number, y: number): number {
  const m = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return (m[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/**
 * The mask: drawn first in the cockpit pass, no colour, the nearest depth wherever the view is clear.
 * `reversedZ`: the renderer's depth runs 1 (near) to 0 (far).
 */
export function dasMask(reversedZ: boolean): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { aspect: { value: 1 }, r0: { value: DAS_R0 }, r1: { value: DAS_R1 } },
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        // the nearest depth the pass can hold (clip z -1, or +1 with the reversed buffer)
        gl_Position = vec4(position.xy, ${reversedZ ? '0.99999' : '-0.99999'}, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float aspect;
      uniform float r0;
      uniform float r1;
      varying vec2 vNdc;
      float bayer4(vec2 p) {
        int x = int(mod(p.x, 4.0));
        int y = int(mod(p.y, 4.0));
        int i = y * 4 + x;
        float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
        return (m[i] + 0.5) / 16.0;
      }
      void main() {
        float d = length(vec2(vNdc.x * aspect, vNdc.y));
        float clear = 1.0 - smoothstep(r0, r1, d);
        if (clear <= bayer4(floor(gl_FragCoord.xy))) discard;
        gl_FragColor = vec4(0.0);
      }`,
    depthTest: true,
    // (three.js turns every depth test round for the reversed buffer, ALWAYS into NEVER among them:
    // NEVER is what comes out as ALWAYS there)
    depthFunc: reversedZ ? THREE.NeverDepth : THREE.AlwaysDepth,
    depthWrite: true,
    colorWrite: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  // before everything else in the pass
  m.renderOrder = -1e9;
  m.name = 'das-mask';
  return m;
}

interface Pair {
  src: THREE.Mesh;
  copy: THREE.Mesh;
  layers: number;
}

/**
 * Stand-ins for a jet's outside model, in its own body frame: each frame they take the real meshes'
 * placement relative to the jet, their visibility and their morphs (gear, doors, control surfaces and
 * the nozzle all keep moving). The real meshes go to the hidden layer until `dispose()` puts them back.
 */
export class DasMirror {
  readonly group = new THREE.Group();
  private pairs: Pair[] = [];
  private inv = new THREE.Matrix4();

  constructor(readonly root: THREE.Object3D) {
    this.group.name = 'das-mirror';
    this.group.matrixAutoUpdate = false;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      // meshes, and the nav lights and strobes (points, sprites) and lines
      const any = o as unknown as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (!(any.isMesh || any.isPoints || any.isLine || any.isSprite)) return;
      // (shadow-only stand-ins are never drawn in the picture: they stay as they are)
      if (!m.layers.isEnabled(0)) return;
      const copy = m.clone(false) as THREE.Mesh;
      copy.matrixAutoUpdate = false;
      copy.castShadow = false;
      copy.receiveShadow = false;
      // (the stand-ins sit in the cockpit's small frame: never culled by stale bounds)
      copy.frustumCulled = false;
      copy.layers.set(0);
      this.group.add(copy);
      this.pairs.push({ src: m, copy, layers: m.layers.mask });
      m.layers.set(DAS_HIDDEN_LAYER);
    });
  }

  get count(): number {
    return this.pairs.length;
  }

  /** Copy the real meshes' placement (relative to the jet), visibility and morphs. */
  update(): void {
    this.root.updateMatrixWorld(true);
    this.inv.copy(this.root.matrixWorld).invert();
    for (const { src, copy } of this.pairs) {
      let vis = true;
      for (let o: THREE.Object3D | null = src; o; o = o.parent) {
        if (!o.visible) {
          vis = false;
          break;
        }
        if (o === this.root) break;
      }
      copy.visible = vis;
      if (!vis) continue;
      copy.matrix.multiplyMatrices(this.inv, src.matrixWorld);
      copy.material = src.material;
      copy.geometry = src.geometry;
      copy.renderOrder = src.renderOrder;
      const a = src.morphTargetInfluences, b = copy.morphTargetInfluences;
      if (a && b) for (let i = 0; i < a.length; i++) b[i] = a[i];
    }
    this.group.updateMatrixWorld(true);
  }

  /** Put the real meshes back on their own layers and drop the stand-ins. */
  dispose(): void {
    for (const { src, layers } of this.pairs) src.layers.mask = layers;
    this.pairs = [];
    this.group.removeFromParent();
    this.group.clear();
  }
}
